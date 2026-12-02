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
