// Password + PIN hashing and secure tokens for SR CNC EXPERT (Phase 2).
//
// HASHING CHOICE — PBKDF2-SHA256 via WebCrypto SubtleCrypto (NOT bcryptjs).
// bcryptjs was tested first, as briefed: it bundles and verifies correctly in
// Node (cost 11: ~262 ms to hash, ~246 ms to verify on this machine). The
// problem is production, not bundling: Cloudflare Workers on the free plan
// allow ~10 ms of CPU time per request, and bcryptjs is pure JavaScript, so a
// single cost-11 hash (~250 ms of CPU) would blow the limit and the request
// would fail with a CPU-exceeded error. `wrangler pages dev` does not enforce
// the limit locally, so "it runs under wrangler" locally would be false
// proof. PBKDF2-SHA256 with 150,000 iterations runs through the platform's
// native, hardware-accelerated SubtleCrypto (async, not billed as JS CPU the
// way a pure-JS loop is) and is the standard Workers approach. Parameters
// (150k iterations, 16-byte random salt, 32-byte key, SHA-256) follow the
// OWASP recommendation for PBKDF2-HMAC-SHA256. bcryptjs is therefore NOT a
// dependency of this project; nothing here imports it.
//
// Stored format:  pbkdf2-sha256$150000$<salt base64url>$<key base64url>
// The same format is used for user passwords AND the 6-digit Admin PIN.
// The PIN is never stored raw, never logged, and never sent to the frontend.
// A PIN has only 1,000,000 possibilities, so it is additionally protected by
// strict server-side rate limiting (see src/lib/auth.ts) — hashing alone
// cannot save a short PIN from offline guessing if the hash ever leaked,
// which is why the hash lives only in D1 and is never returned by any API.
//
// Sessions are opaque random tokens: 32 bytes from crypto.getRandomValues,
// base64url-encoded (43 chars). Sessions expire 30 days after creation
// (sliding, see src/lib/auth.ts); logout deletes only that token.

const PBKDF2_ITERATIONS = 150_000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
const HASH_PREFIX = 'pbkdf2-sha256';

/** base64url encode a Uint8Array (no padding). */
export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** base64url decode to a Uint8Array. Accepts unpadded input. */
export function fromBase64Url(s: string): Uint8Array {
  const padded = s.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function randomBytes(n: number): Uint8Array {
  const buf = new Uint8Array(n);
  crypto.getRandomValues(buf);
  return buf;
}

/** SHA-256 hex digest (utility; used for non-secret fingerprints). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function pbkdf2(secret: string, salt: Uint8Array): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    KEY_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/** Hash a password or PIN. Returns the stored-format string. */
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await pbkdf2(secret, salt);
  return `${HASH_PREFIX}$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(key)}`;
}

/** Constant-time-ish comparison of two equal-length byte arrays. */
function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Verify a password/PIN against a stored hash. False on any malformed input. */
export async function verifySecret(secret: string, stored: string): Promise<boolean> {
  try {
    const parts = stored.split('$');
    if (parts.length !== 4 || parts[0] !== HASH_PREFIX) return false;
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > 1_000_000) return false;
    const salt = fromBase64Url(parts[2]);
    const expected = fromBase64Url(parts[3]);
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
      keyMaterial,
      expected.length * 8,
    );
    return bytesEqual(new Uint8Array(bits), expected);
  } catch {
    return false;
  }
}

/** Hash a user password (minimum 6 chars — enforced by the endpoint). */
export const hashPassword = (password: string): Promise<string> => hashSecret(password);

/** Verify a user password against its stored hash. */
export const verifyPassword = (password: string, stored: string): Promise<boolean> =>
  verifySecret(password, stored);

/** Hash the 6-digit Admin PIN (same KDF; rate limiting protects its short space). */
export const hashPin = (pin: string): Promise<string> => hashSecret(pin);

/** Verify the Admin PIN against its stored hash. */
export const verifyPin = (pin: string, stored: string): Promise<boolean> =>
  verifySecret(pin, stored);

/** New opaque session / unlock token: 32 random bytes, base64url (43 chars). */
export function newToken(): string {
  return toBase64Url(randomBytes(32));
}

/** New row id. */
export function newId(): string {
  return crypto.randomUUID();
}
