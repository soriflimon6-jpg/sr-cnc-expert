-- SR CNC EXPERT — D1 migration 0003: uploads + generated-design provenance (Phase 4)
-- Additive only.
--
-- user_files: uploaded files stored as BLOBs in D1 (private by default).
--   kind: 'photo' | 'design' | 'learning' | 'backup' | 'personal-design'
--   design_id: the designs row created from a design file, if any.
--   metadata_json: parsed bounds / counts for design files (so the file list
--     can show measurements without loading the BLOB).
-- designs.provenance: how a design row came to be — 'measurement' |
--   'learned-style' | 'upload' (NULL for the 18 seeded designs).

CREATE TABLE IF NOT EXISTS user_files (
  id            TEXT PRIMARY KEY,
  user_id       TEXT REFERENCES users(id),
  kind          TEXT NOT NULL,
  filename      TEXT NOT NULL,
  mime          TEXT,
  size_bytes    INTEGER,
  data          BLOB,
  design_id     TEXT REFERENCES designs(id),
  visibility    TEXT NOT NULL DEFAULT 'private',
  metadata_json TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_user_files_user ON user_files(user_id);
CREATE INDEX IF NOT EXISTS idx_user_files_design ON user_files(design_id);

ALTER TABLE designs ADD COLUMN provenance TEXT;
