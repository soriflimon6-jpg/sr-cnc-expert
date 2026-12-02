// Auth helpers for SR CNC EXPERT (Phase 2) — server-side only.
//
// Rules enforced here (never trust the client):
// - Sessions are opaque random tokens (see src/lib/crypto.ts newToken()).
//   The token is the sessions.id; last_seen_at is refreshed on each use.
//   Sessions EXPIRE 30 days after creation (sessions.expires_at, ISO 8601
//   UTC); getSession deletes an expired row and returns null, and each
//   authenticated use slides the expiry to now + 30 days (capped at 30
//   days). Logout deletes only that one token row (per-device model).
// - Admin is recognised server-side by is_admin on the users row, checked
//   on EVERY admin endpoint. Knowing the PIN alone never grants Admin:
//   PIN unlock also requires a valid Admin session.
// - Admin identity (which email/username counts as Admin) comes from the
//   settings table allowlist (admin_emails / admin_usernames, comma
//   separated), seeded by migrations/0002_auth.sql. The owner's Admin
//   account itself is PRE-SEEDED passwordless by migrations/0004
//   (soriflimon6@gmail.com / srlimonsharif) so nobody can register that
//   identity first; registration refuses allowlisted identities (409).
//   The owner activates it via the first-PIN bootstrap
//   (functions/api/admin/pin-setup.ts, no PIN set yet only) and then
//   POST /api/auth/first-password. RESIDUAL RISK: the bootstrap is
//   first-come-wins — the owner must set PIN + password immediately on
//   receiving the unlisted URL, before sharing it.
// - Sensitive endpoints (login, first-password, PIN setup/unlock) are rate
//   limited on FAILED attempts only: 5 failures / 15 min / IP, counted in
//   D1 (auth_attempts, migrations/0004) so the limit holds across Workers
//   isolates. The in-memory map is only an additional stricter fast path.
//   Register is limited on EVERY attempt: 10 / hour / IP (D1-backed).

import type { Env } from './env';
import { clientIp, error, json } from './env';
import { newId, newToken } from './crypto';
import {
  checkRateLimit,
  checkRateLimitD1,
  clearAuthFailures,
  clearAuthFailuresD1,
  isAuthLimited,
  isAuthLimitedD1,
  recordAuthFailure,
  recordAuthFailureD1,
} from './rate-limit';

export interface PublicUser {
  id: string;
  displayName: string;
  username: string;
  email: string | null;
  phone: string | null;
  isAdmin: boolean;
  createdAt: string;
}

interface UserRow {
  id: string;
  email: string | null;
  username: string;
  display_name: string;
  phone: string | null;
  password_hash: string | null;
  is_admin: number;
  created_at: string;
}

export function publicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    displayName: row.display_name,
    username: row.username,
    email: row.email,
    phone: row.phone,
    isAdmin: row.is_admin === 1,
    createdAt: row.created_at,
  };
}

/** Parse a JSON request body. Returns null when the body is not valid JSON. */
export async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await request.json();
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Settings (D1 `settings` table, key/value strings)
// ---------------------------------------------------------------------------

export async function getSetting(env: Env, key: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?')
    .bind(key)
    .first<{ value: string }>();
  return row?.value ?? null;
}

export async function setSetting(env: Env, key: string, value: string): Promise<void> {
  await env.DB.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  )
    .bind(key, value)
    .run();
}

export interface AdminAllowlist {
  emails: string[];
  usernames: string[];
}

/** Read the Admin allowlist from settings (lowercased, comma separated). */
export async function getAdminAllowlist(env: Env): Promise<AdminAllowlist> {
  const parse = (raw: string | null): string[] =>
    (raw ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  const [emailsRaw, usernamesRaw] = await Promise.all([
    getSetting(env, 'admin_emails'),
    getSetting(env, 'admin_usernames'),
  ]);
  return { emails: parse(emailsRaw), usernames: parse(usernamesRaw) };
}

/** True when this email or username is on the Admin allowlist. */
export async function isAdminIdentity(
  env: Env,
  email?: string | null,
  username?: string | null,
): Promise<boolean> {
  const list = await getAdminAllowlist(env);
  if (email && list.emails.includes(email.trim().toLowerCase())) return true;
  if (username && list.usernames.includes(username.trim().toLowerCase())) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Identifier handling (matches the Muse app's forgiving forms, v8.6)
// ---------------------------------------------------------------------------

/**
 * Normalise a login identifier: trim, lowercase. Forgiving rule — if it
 * contains '@' but no '.' after the '@', append '.com'
 * (so `soriflimon6@gmail` finds `soriflimon6@gmail.com`).
 */
export function normalizeIdentifier(raw: string): string {
  const id = raw.trim().toLowerCase();
  const at = id.lastIndexOf('@');
  if (at >= 0 && !id.slice(at + 1).includes('.')) return `${id}.com`;
  return id;
}

/** Find a user by username OR email (one field), after normalisation. */
export async function findUserByIdentifier(env: Env, rawIdentifier: string): Promise<UserRow | null> {
  const identifier = normalizeIdentifier(rawIdentifier);
  if (!identifier) return null;
  if (identifier.includes('@')) {
    return env.DB.prepare('SELECT * FROM users WHERE lower(email) = ?')
      .bind(identifier)
      .first<UserRow>();
  }
  return env.DB.prepare('SELECT * FROM users WHERE lower(username) = ?')
    .bind(identifier)
    .first<UserRow>();
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

/** Session lifetime: 30 days, sliding on each authenticated use. */
export const SESSION_TTL_DAYS = 30;

/** ISO 8601 UTC timestamp `days` from now. */
function isoInDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

/** Create a new per-device session. Never invalidates other sessions. */
export async function createSession(
  env: Env,
  userId: string,
  deviceLabel?: string | null,
): Promise<string> {
  const token = newToken();
  await env.DB.prepare(
    'INSERT INTO sessions (id, user_id, device_label, expires_at) VALUES (?, ?, ?, ?)',
  )
    .bind(token, userId, deviceLabel ? deviceLabel.slice(0, 100) : null, isoInDays(SESSION_TTL_DAYS))
    .run();
  return token;
}

/**
 * Validate the Bearer token from the Authorization header against the
 * sessions table; refreshes last_seen_at AND slides expires_at to now +
 * 30 days (capped at 30 days from now). An expired session is deleted
 * and treated as signed out. A legacy row with expires_at NULL (created
 * before migrations/0004) is treated as valid once and given an expiry
 * on this refresh. Returns the user or null.
 */
export async function getSession(env: Env, request: Request): Promise<PublicUser | null> {
  const auth = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/.exec(auth);
  if (!match) return null;
  const token = match[1];
  const row = await env.DB.prepare(
    `SELECT u.*, s.expires_at AS session_expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
  )
    .bind(token)
    .first<UserRow & { session_expires_at: string | null }>();
  if (!row) return null;
  if (row.session_expires_at && row.session_expires_at <= new Date().toISOString()) {
    // Expired: delete the row so the token can never be reused.
    try {
      await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(token).run();
    } catch {
      // ignore
    }
    return null;
  }
  // Refresh last_seen_at + slide the expiry (best-effort; a failure here
  // must not break auth).
  try {
    await env.DB.prepare(
      `UPDATE sessions SET last_seen_at = datetime('now'), expires_at = ? WHERE id = ?`,
    )
      .bind(isoInDays(SESSION_TTL_DAYS), token)
      .run();
  } catch {
    // ignore
  }
  return publicUser(row);
}

/** Bearer token string, if present (used by logout). */
export function bearerToken(request: Request): string | null {
  const auth = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/.exec(auth);
  return match ? match[1] : null;
}

type AuthResult = { user: PublicUser } | { response: Response };

/** Require a signed-in user. Returns { user } or { response } (401). */
export async function requireUser(env: Env, request: Request): Promise<AuthResult> {
  const user = await getSession(env, request);
  if (!user) {
    return {
      response: error(
        'Sign in required.',
        'সাইন ইন করা নেই — অনুগ্রহ করে সাইন ইন করুন।',
        401,
      ),
    };
  }
  return { user };
}

/**
 * Require a signed-in ADMIN user (server-side is_admin check).
 * Returns { user } or { response } (401 when not signed in, 403 otherwise).
 */
export async function requireAdmin(env: Env, request: Request): Promise<AuthResult> {
  const checked = await requireUser(env, request);
  if ('response' in checked) return checked;
  if (!checked.user.isAdmin) {
    return {
      response: error(
        'Admin only.',
        'শুধুমাত্র অ্যাডমিন এই কাজটি করতে পারবেন।',
        403,
      ),
    };
  }
  return checked;
}

// ---------------------------------------------------------------------------
// Admin PIN unlock (second lock: Admin session + unexpired unlock token)
// ---------------------------------------------------------------------------

export interface AdminUnlock {
  token: string;
  userId: string;
  expiresAt: string;
}

/**
 * Verify the x-admin-unlock header: token must exist in admin_unlocks,
 * belong to this Admin user, and not be expired. Expired rows are deleted.
 */
export async function verifyAdminUnlock(
  env: Env,
  request: Request,
  user: PublicUser,
): Promise<AdminUnlock | null> {
  const token = request.headers.get('x-admin-unlock');
  if (!token) return null;
  const row = await env.DB.prepare(
    'SELECT token, user_id AS userId, expires_at AS expiresAt FROM admin_unlocks WHERE token = ? AND user_id = ?',
  )
    .bind(token, user.id)
    .first<{ token: string; userId: string; expiresAt: string }>();
  if (!row) return null;
  if (row.expiresAt <= new Date().toISOString()) {
    await env.DB.prepare('DELETE FROM admin_unlocks WHERE token = ?').bind(token).run();
    return null;
  }
  return row;
}

/**
 * Require Admin + a valid unexpired unlock token.
 * Returns { user } or { response } (401/403).
 */
export async function requireAdminUnlocked(env: Env, request: Request): Promise<AuthResult> {
  const checked = await requireAdmin(env, request);
  if ('response' in checked) return checked;
  const unlock = await verifyAdminUnlock(env, request, checked.user);
  if (!unlock) {
    return {
      response: error(
        'Admin PIN unlock required.',
        'অ্যাডমিন পিন দিয়ে আনলক করুন — তারপর এই কাজটি করা যাবে।',
        403,
      ),
    };
  }
  return checked;
}

// ---------------------------------------------------------------------------
// Sensitive-endpoint rate limiting (failed attempts only)
// ---------------------------------------------------------------------------

const AUTH_LIMIT = 5; // failed attempts
const AUTH_WINDOW_SECONDS = 900; // 15 minutes
const REGISTER_LIMIT = 10; // registration attempts
const REGISTER_WINDOW_SECONDS = 3600; // 1 hour

/** Rate-limit key for a sensitive endpoint: kind + client IP. */
export function sensitiveKey(request: Request, kind: string): string {
  return `${kind}:${clientIp(request)}`;
}

function rateLimit429(retryAfterSeconds: number): Response {
  return json(
    {
      error: 'Too many failed attempts. Try again later.',
      error_bn: 'অনেকবার ভুল চেষ্টা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন।',
    },
    429,
    { 'retry-after': String(retryAfterSeconds) },
  );
}

/**
 * If this key is already limited, return a 429 Response (with a
 * Retry-After header); otherwise null. Call BEFORE doing the work.
 * D1-backed (authoritative across Workers isolates); the in-memory map
 * is an additional stricter fast path, and the fallback when D1 is
 * unavailable (e.g. migrations/0004 not applied yet).
 */
export async function sensitiveRateLimitResponse(
  env: Env,
  request: Request,
  kind: string,
): Promise<Response | null> {
  const key = sensitiveKey(request, kind);
  try {
    const d1 = await isAuthLimitedD1(env.DB, key, AUTH_LIMIT, AUTH_WINDOW_SECONDS);
    if (d1.limited) return rateLimit429(d1.retryAfterSeconds ?? AUTH_WINDOW_SECONDS);
  } catch {
    // D1 unavailable — fall through to the in-memory check.
  }
  const { limited, retryAfterSeconds } = isAuthLimited(key, AUTH_LIMIT, AUTH_WINDOW_SECONDS);
  if (!limited) return null;
  return rateLimit429(retryAfterSeconds ?? AUTH_WINDOW_SECONDS);
}

/**
 * Record one failed attempt (D1 + in-memory); returns true when the key
 * is now limited. A D1 failure is swallowed — the in-memory record still
 * applies — so a D1 outage never silently disables limiting.
 */
export async function recordSensitiveFailure(
  env: Env,
  request: Request,
  kind: string,
): Promise<boolean> {
  const key = sensitiveKey(request, kind);
  let d1Limited = false;
  try {
    d1Limited = (await recordAuthFailureD1(env.DB, key, AUTH_LIMIT, AUTH_WINDOW_SECONDS)).limited;
  } catch {
    // D1 unavailable — the in-memory record below still applies.
  }
  const memLimited = recordAuthFailure(key, AUTH_LIMIT, AUTH_WINDOW_SECONDS).limited;
  return d1Limited || memLimited;
}

/** Clear the failure count after a success (D1 + in-memory). */
export async function clearSensitiveFailures(
  env: Env,
  request: Request,
  kind: string,
): Promise<void> {
  const key = sensitiveKey(request, kind);
  try {
    await clearAuthFailuresD1(env.DB, key);
  } catch {
    // ignore — the in-memory clear below still applies.
  }
  clearAuthFailures(key);
}

/**
 * Register rate limit: 10 attempts / hour / IP, counting EVERY attempt
 * (not just failures). D1-backed with the in-memory map as fallback.
 * Returns a 429 Response when limited, otherwise null. Call FIRST in
 * the register handler, before any validation or hashing.
 */
export async function registerRateLimitResponse(env: Env, request: Request): Promise<Response | null> {
  const key = `register:${clientIp(request)}`;
  try {
    const d1 = await checkRateLimitD1(env.DB, key, REGISTER_LIMIT, REGISTER_WINDOW_SECONDS);
    if (!d1.allowed) {
      return json(
        {
          error: 'Too many registrations. Try again later.',
          error_bn: 'অনেকবার রেজিস্টার করার চেষ্টা হয়েছে। ১ ঘণ্টা পর আবার চেষ্টা করুন।',
        },
        429,
        { 'retry-after': String(d1.retryAfterSeconds ?? REGISTER_WINDOW_SECONDS) },
      );
    }
    return null;
  } catch {
    // D1 unavailable — fall back to the in-memory bucket.
    const mem = checkRateLimit(key, REGISTER_LIMIT, REGISTER_WINDOW_SECONDS);
    if (mem.allowed) return null;
    return json(
      {
        error: 'Too many registrations. Try again later.',
        error_bn: 'অনেকবার রেজিস্টার করার চেষ্টা হয়েছে। ১ ঘণ্টা পর আবার চেষ্টা করুন।',
      },
      429,
      { 'retry-after': String(mem.retryAfterSeconds ?? REGISTER_WINDOW_SECONDS) },
    );
  }
}

// ---------------------------------------------------------------------------
// Password policy (audit fix #4): minimum 8 characters, reject common
// passwords and passwords equal to the username / email local part.
// Shared by register and first-password so the rule cannot drift.
// ---------------------------------------------------------------------------

const COMMON_PASSWORDS = new Set([
  '123456', '12345678', '123456789', '1234567890', '12345', '1234', '123123',
  '111111', '11111111', '000000', '00000000', '88888888', '654321', '123321',
  'password', 'password1', 'passw0rd', 'qwerty', 'qwerty123', 'qazwsx',
  '1q2w3e4r', '123qwe', 'abc123', 'admin', 'admin123', 'letmein', 'welcome',
  'login', 'master', 'sunshine', 'princess', 'shadow', 'superman', 'michael',
  'football', 'monkey', 'dragon', 'iloveyou',
]);

export interface PasswordCheck {
  ok: boolean;
  error?: string;
  errorBn?: string;
}

/**
 * Validate a new password. `username` / `email` are the account's own
 * identifiers (for the equality check); pass null when unknown.
 */
export function validatePassword(
  password: string,
  username?: string | null,
  email?: string | null,
): PasswordCheck {
  const weak: PasswordCheck = {
    ok: false,
    error: 'Password must be at least 8 characters and not a common or easily guessed password.',
    errorBn: 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে এবং সহজ/সাধারণ পাসওয়ার্ড (যেমন 123456, password) দেওয়া যাবে না।',
  };
  if (password.length < 8) return weak;
  if (COMMON_PASSWORDS.has(password.toLowerCase())) return weak;
  const lower = password.toLowerCase();
  if (username && lower === username.trim().toLowerCase()) return weak;
  if (email) {
    const local = email.trim().toLowerCase().split('@')[0];
    if (local && lower === local) return weak;
  }
  return { ok: true };
}

/** Validate a 6-digit PIN string. */
export function isValidPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{6}$/.test(pin);
}

/** Shared validation helpers for the auth endpoints. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_RE = /^[A-Za-z0-9_.-]{3,30}$/;

export { newId };
