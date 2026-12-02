-- SR CNC EXPERT — D1 migration 0002: Auth + Admin recognition (Phase 2)
-- Additive only. No default Admin password or PIN anywhere, and NO admin
-- account is seeded: the owner registers the Admin account fresh and it is
-- recognised by the allowlist below at registration time.
--
-- settings: generic key/value store for Admin-controlled configuration.
--   admin_emails    — comma-separated Gmails recognised as Admin
--                     (seeded with the owner's Gmail from the Muse app)
--   admin_usernames — comma-separated usernames recognised as Admin
--                     (seeded with the owner's username from the Muse app)
--   admin_pin_hash  — PBKDF2 hash of the 6-digit Admin PIN. NOT seeded:
--                     it is created by POST /api/admin/pin-setup (first time
--                     only) and never stored or returned in raw form.
-- admin_unlocks: short-lived (30 min) unlock tokens issued by
--   POST /api/admin/pin-unlock. Admin panel endpoints require BOTH a valid
--   Admin session AND an unexpired unlock token (x-admin-unlock header).

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES ('admin_emails', 'soriflimon6@gmail.com');
INSERT OR IGNORE INTO settings (key, value) VALUES ('admin_usernames', 'srlimonsharif');

CREATE TABLE IF NOT EXISTS admin_unlocks (
  token      TEXT PRIMARY KEY,  -- opaque random token (see src/lib/crypto.ts)
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,    -- ISO 8601 UTC, 30 minutes after issue
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_unlocks_user ON admin_unlocks(user_id);
CREATE INDEX IF NOT EXISTS idx_admin_unlocks_expires ON admin_unlocks(expires_at);
