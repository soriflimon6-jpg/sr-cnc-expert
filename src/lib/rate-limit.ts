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

/** Clear the failure count for `key` (called on a successful auth). */
export function clearAuthFailures(key: string): void {
  failBuckets.delete(key);
}
