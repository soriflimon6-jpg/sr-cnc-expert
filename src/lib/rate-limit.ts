// Best-effort per-IP rate limiting for the export endpoints.
// NOTE: Workers isolates do not share this in-memory map — this is a first
// line of defence only. Production hardening (later phase): Cloudflare Rate
// Limiting rules on /api/* in the dashboard, plus D1-backed abuse logging.

interface Bucket {
  count: number;
  windowStart: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
}

/**
 * Allow `limit` requests per `windowSeconds` per key (client IP).
 * Returns { allowed: false, retryAfterSeconds } when the bucket is full.
 */
export function checkRateLimit(key: string, limit: number, windowSeconds: number): RateLimitResult {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const b = buckets.get(key);
  if (!b || now - b.windowStart >= windowMs) {
    buckets.set(key, { count: 1, windowStart: now });
    return { allowed: true };
  }
  if (b.count < limit) {
    b.count += 1;
    return { allowed: true };
  }
  const retryAfterSeconds = Math.ceil((b.windowStart + windowMs - now) / 1000);
  return { allowed: false, retryAfterSeconds };
}

/** Prune stale buckets so the map cannot grow without bound. */
export function pruneBuckets(): void {
  const now = Date.now();
  for (const [k, b] of buckets) {
    if (now - b.windowStart > 10 * 60 * 1000) buckets.delete(k);
  }
}

// ---------------------------------------------------------------------------
// Failed-attempt limiting for sensitive endpoints (login, first-password,
// PIN setup/unlock). Unlike checkRateLimit above — which counts EVERY call —
// this counts ONLY failures, so legitimate users are never locked out by
// their own successful logins. Policy (Phase 2): 5 failed attempts per
// 15 minutes per key (kind + client IP). Same best-effort caveat as above:
// in-memory only, does not survive across Workers isolates; production
// hardening is Cloudflare Rate Limiting rules on /api/*.
// ---------------------------------------------------------------------------

interface FailBucket {
  count: number;
  windowStart: number;
}

const failBuckets = new Map<string, FailBucket>();

function failBucket(key: string, windowSeconds: number): FailBucket | null {
  const now = Date.now();
  const b = failBuckets.get(key);
  if (!b) return null;
  if (now - b.windowStart >= windowSeconds * 1000) {
    failBuckets.delete(key);
    return null;
  }
  return b;
}

/** True when `key` has already hit the failed-attempt limit in this window. */
export function isAuthLimited(key: string, limit = 5, windowSeconds = 900): {
  limited: boolean;
  retryAfterSeconds?: number;
} {
  const b = failBucket(key, windowSeconds);
  if (!b || b.count < limit) return { limited: false };
  const retryAfterSeconds = Math.ceil((b.windowStart + windowSeconds * 1000 - Date.now()) / 1000);
  return { limited: true, retryAfterSeconds: Math.max(1, retryAfterSeconds) };
}

/**
 * Record one failed attempt for `key`. Returns whether the key is now
 * limited (i.e. this failure was the one that hit the limit).
 */
export function recordAuthFailure(key: string, limit = 5, windowSeconds = 900): {
  limited: boolean;
  retryAfterSeconds?: number;
} {
  const now = Date.now();
  const b = failBucket(key, windowSeconds);
  if (!b) {
    failBuckets.set(key, { count: 1, windowStart: now });
    return { limited: false };
  }
  b.count += 1;
  if (b.count < limit) return { limited: false };
  const retryAfterSeconds = Math.ceil((b.windowStart + windowSeconds * 1000 - now) / 1000);
  return { limited: true, retryAfterSeconds: Math.max(1, retryAfterSeconds) };
}

// ---------------------------------------------------------------------------
// D1-backed attempt counting (audit fix #5).
// The in-memory maps above live per Workers isolate: a burst spread across
// isolates never hit 429 on live (6 failed logins -> all 401). The
// `auth_attempts` table (migrations/0004) is shared, so it is authoritative.
// The in-memory map is kept ONLY as an additional stricter fast path — a
// check is limited when EITHER store says so, so memory can never weaken
// the D1 check. If D1 is unavailable (e.g. the migration has not been
// applied yet), callers fall back to the in-memory map alone.
// first_attempt_at is epoch milliseconds (window start).
// ---------------------------------------------------------------------------

/** Split a combined "kind:key" string into its table columns. */
function splitAttemptKey(key: string): { kind: string; keyPart: string } {
  const idx = key.indexOf(':');
  if (idx < 0) return { kind: key, keyPart: '' };
  return { kind: key.slice(0, idx), keyPart: key.slice(idx + 1) };
}

interface AttemptRow {
  attempts: number;
  first_attempt_at: number;
}

async function readAttemptRow(
  db: D1Database,
  key: string,
  windowSeconds: number,
): Promise<AttemptRow | null> {
  const { kind, keyPart } = splitAttemptKey(key);
  const row = await db
    .prepare('SELECT attempts, first_attempt_at FROM auth_attempts WHERE kind = ? AND key = ?')
    .bind(kind, keyPart)
    .first<AttemptRow>();
  if (!row) return null;
  if (Date.now() - row.first_attempt_at >= windowSeconds * 1000) {
    // Window expired: drop the stale row; the caller starts a fresh window.
    await db
      .prepare('DELETE FROM auth_attempts WHERE kind = ? AND key = ?')
      .bind(kind, keyPart)
      .run();
    return null;
  }
  return row;
}

/** True when `key` has already hit the failed-attempt limit in this window (D1). */
export async function isAuthLimitedD1(
  db: D1Database,
  key: string,
  limit = 5,
  windowSeconds = 900,
): Promise<{ limited: boolean; retryAfterSeconds?: number }> {
  const row = await readAttemptRow(db, key, windowSeconds);
  if (!row || row.attempts < limit) return { limited: false };
  const retryAfterSeconds = Math.ceil(
    (row.first_attempt_at + windowSeconds * 1000 - Date.now()) / 1000,
  );
  return { limited: true, retryAfterSeconds: Math.max(1, retryAfterSeconds) };
}

/**
 * Count one attempt for `key` in D1 (used for failures AND for the
 * register rate limit, which counts every attempt). Returns the new
 * attempt count in the current window and the retry-after when the
 * window is exhausted.
 */
export async function incrementAttemptD1(
  db: D1Database,
  key: string,
  windowSeconds: number,
): Promise<{ attempts: number; retryAfterSeconds: number }> {
  const now = Date.now();
  const { kind, keyPart } = splitAttemptKey(key);
  const row = await readAttemptRow(db, key, windowSeconds);
  if (!row) {
    await db
      .prepare(
        'INSERT INTO auth_attempts (kind, key, attempts, first_attempt_at) VALUES (?, ?, 1, ?)',
      )
      .bind(kind, keyPart, now)
      .run();
    return { attempts: 1, retryAfterSeconds: windowSeconds };
  }
  const attempts = row.attempts + 1;
  await db
    .prepare('UPDATE auth_attempts SET attempts = ? WHERE kind = ? AND key = ?')
    .bind(attempts, kind, keyPart)
    .run();
  const retryAfterSeconds = Math.ceil(
    (row.first_attempt_at + windowSeconds * 1000 - now) / 1000,
  );
  return { attempts, retryAfterSeconds: Math.max(1, retryAfterSeconds) };
}

/** Record one failed attempt for `key` in D1. Returns whether now limited. */
export async function recordAuthFailureD1(
  db: D1Database,
  key: string,
  limit = 5,
  windowSeconds = 900,
): Promise<{ limited: boolean; retryAfterSeconds?: number }> {
  const { attempts, retryAfterSeconds } = await incrementAttemptD1(db, key, windowSeconds);
  if (attempts < limit) return { limited: false };
  return { limited: true, retryAfterSeconds };
}

/** Clear the D1 failure count for `key` (called on a successful auth). */
export async function clearAuthFailuresD1(db: D1Database, key: string): Promise<void> {
  const { kind, keyPart } = splitAttemptKey(key);
  await db
    .prepare('DELETE FROM auth_attempts WHERE kind = ? AND key = ?')
    .bind(kind, keyPart)
    .run();
}

/**
 * Generic D1-backed rate limit counting EVERY call (register: 10/hour/IP).
 * Returns { allowed:false, retryAfterSeconds } when the bucket is full.
 */
export async function checkRateLimitD1(
  db: D1Database,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const { attempts, retryAfterSeconds } = await incrementAttemptD1(db, key, windowSeconds);
  if (attempts <= limit) return { allowed: true };
  return { allowed: false, retryAfterSeconds };
}

/** Clear the failure count for `key` (called on a successful auth). */
export function clearAuthFailures(key: string): void {
  failBuckets.delete(key);
}
