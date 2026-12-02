-- SR CNC EXPERT — D1 migration 0004: auth security hardening (audit fixes)
-- Additive only. MUST be applied remotely at deploy time
-- (`wrangler d1 migrations apply sr-cnc-expert --remote`) before the new
-- code goes live — the code below depends on all three parts.
--
-- 1. PRE-SEEDED ADMIN ACCOUNT (audit fix #1 — Admin identity squatting).
--    The owner's Admin account now exists from the start, passwordless:
--      email soriflimon6@gmail.com, username srlimonsharif,
--      display_name 'SR Limon Sharif', phone '01707067061', is_admin=1,
--      password_hash NULL.
--    Registration refuses allowlisted identities (409), so nobody can
--    register this email/username before the owner and steal Admin.
--    The owner activates the account by (a) setting the first Admin PIN
--    via the unauthenticated first-PIN bootstrap in
--    functions/api/admin/pin-setup.ts, then (b) setting the first
--    password via POST /api/auth/first-password with that PIN.
--    Idempotent: the INSERT only runs when no user holds that email or
--    username yet, so re-applying the migration (or a DB that already
--    has the owner registered) changes nothing.
--    RESIDUAL RISK (honest): the first-PIN bootstrap is first-come-wins
--    by design — anyone who reaches the URL before the owner could set
--    the first PIN. Mitigation is operational, not code: the URL is
--    unlisted until the owner has set the PIN + password, and the owner
--    must do both IMMEDIATELY on receiving the link, before sharing it.
--    There is no safer bootstrap without an out-of-band secret, and the
--    owner has no pre-shared secret on file. Once a PIN exists, the
--    bootstrap closes permanently (pin-setup requires an Admin session).
--
-- 2. SESSION EXPIRY (audit fix #3).
--    sessions.expires_at TEXT (ISO 8601 UTC, same convention as
--    admin_unlocks.expires_at) — 30 days from creation, sliding on each
--    authenticated use (see src/lib/auth.ts getSession). Existing rows
--    are backfilled to created_at + 30 days. Logout still deletes only
--    that one device's row.
--
-- 3. D1-BACKED AUTH-FAILURE COUNTING (audit fix #5).
--    auth_attempts(kind, key, attempts, first_attempt_at): the old
--    in-memory Map lived per Workers isolate, so a burst spread across
--    isolates never hit 429 on live. Failures are now counted in D1
--    (5 failures / 15 min per kind+IP for login / first-password /
--    PIN setup / PIN unlock; cleared on success). The same table backs
--    the register rate limit (kind 'register', 10 attempts / hour / IP,
--    counting every attempt, not just failures). The in-memory map is
--    kept only as an additional stricter fast path — it can never
--    weaken the D1 check. A Cloudflare Rate Limiting rule on
--    /api/auth/* remains the recommended production hardening
--    (dashboard step, no code).

-- 2. Session expiry -------------------------------------------------------
ALTER TABLE sessions ADD COLUMN expires_at TEXT;
UPDATE sessions SET expires_at = datetime(created_at, '+30 days')
  WHERE expires_at IS NULL;

-- 3. D1-backed attempt counting -------------------------------------------
CREATE TABLE IF NOT EXISTS auth_attempts (
  kind            TEXT NOT NULL,  -- 'login' | 'first-password' | 'pin-setup' | 'pin-unlock' | 'register'
  key             TEXT NOT NULL,  -- client IP for auth kinds (register: client IP)
  attempts        INTEGER NOT NULL DEFAULT 0,
  first_attempt_at INTEGER NOT NULL,  -- epoch milliseconds of window start
  PRIMARY KEY (kind, key)
);

-- 1. Pre-seeded Admin account ---------------------------------------------
INSERT INTO users (id, email, username, display_name, phone, password_hash, is_admin)
SELECT 'seed-admin-0001', 'soriflimon6@gmail.com', 'srlimonsharif',
       'SR Limon Sharif', '01707067061', NULL, 1
WHERE NOT EXISTS (
  SELECT 1 FROM users
  WHERE lower(email) = 'soriflimon6@gmail.com'
     OR lower(username) = 'srlimonsharif'
);
