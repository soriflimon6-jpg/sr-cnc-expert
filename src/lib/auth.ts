// Auth helpers for SR CNC EXPERT (Phase 2) — server-side only.
//
// Rules enforced here (never trust the client):
// - Sessions are opaque random tokens (see src/lib/crypto.ts newToken()).
//   The token is the sessions.id; last_seen_at is refreshed on each use.
//   Sessions never expire; logout deletes only that one token row.
// - Admin is recognised server-side by is_admin on the users row, checked
//   on EVERY admin endpoint. Knowing the PIN alone never grants Admin:
//   PIN unlock also requires a valid Admin session.
// - Admin identity (which email/username counts as Admin) comes from the
//   settings table allowlist (admin_emails / admin_usernames, comma
//   separated), seeded by migrations/0002_auth.sql. No Admin account is
//   seeded; the owner registers it fresh and it is recognised by the
//   allowlist at registration time.
// - Sensitive endpoints (login, first-password, PIN setup/unlock) are rate
//   limited on FAILED attempts only: 5 failures / 15 min / IP.

import type { Env } from './env';
import { clientIp, error, json } from './env';
import { newId, newToken } from './crypto';
import { clearAuthFailures, isAuthLimited, recordAuthFailure } from './rate-limit';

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

/** Create a new per-device session. Never invalidates other sessions. */
export async function createSession(
  env: Env,
  userId: string,
  deviceLabel?: string | null,
): Promise<string> {
  const token = newToken();
  await env.DB.prepare('INSERT INTO sessions (id, user_id, device_label) VALUES (?, ?, ?)')
    .bind(token, userId, deviceLabel ? deviceLabel.slice(0, 100) : null)
    .run();
  return token;
}

/**
 * Validate the Bearer token from the Authorization header against the
 * sessions table; refreshes last_seen_at. Returns the user or null.
 */
export async function getSession(env: Env, request: Request): Promise<PublicUser | null> {
  const auth = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(\S+)$/.exec(auth);
  if (!match) return null;
  const token = match[1];
  const row = await env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
  )
    .bind(token)
    .first<UserRow>();
  if (!row) return null;
  // Refresh last_seen_at (best-effort; a failure here must not break auth).
  try {
    await env.DB.prepare(`UPDATE sessions SET last_seen_at = datetime('now') WHERE id = ?`)
      .bind(token)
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

/** Rate-limit key for a sensitive endpoint: kind + client IP. */
export function sensitiveKey(request: Request, kind: string): string {
  return `${kind}:${clientIp(request)}`;
}

/**
 * If this key is already limited, return a 429 Response (with a
 * Retry-After header); otherwise null. Call BEFORE doing the work.
 */
export function sensitiveRateLimitResponse(request: Request, kind: string): Response | null {
  const key = sensitiveKey(request, kind);
  const { limited, retryAfterSeconds } = isAuthLimited(key, AUTH_LIMIT, AUTH_WINDOW_SECONDS);
  if (!limited) return null;
  return json(
    {
      error: 'Too many failed attempts. Try again later.',
      error_bn: 'অনেকবার ভুল চেষ্টা হয়েছে। ১৫ মিনিট পর আবার চেষ্টা করুন।',
    },
    429,
    { 'retry-after': String(retryAfterSeconds ?? AUTH_WINDOW_SECONDS) },
  );
}

/** Record one failed attempt; returns true when the key is now limited. */
export function recordSensitiveFailure(request: Request, kind: string): boolean {
  const key = sensitiveKey(request, kind);
  return recordAuthFailure(key, AUTH_LIMIT, AUTH_WINDOW_SECONDS).limited;
}

/** Clear the failure count after a success. */
export function clearSensitiveFailures(request: Request, kind: string): void {
  clearAuthFailures(sensitiveKey(request, kind));
}

/** Validate a 6-digit PIN string. */
export function isValidPin(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{6}$/.test(pin);
}

/** Shared validation helpers for the auth endpoints. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_RE = /^[A-Za-z0-9_.-]{3,30}$/;

export { newId };
