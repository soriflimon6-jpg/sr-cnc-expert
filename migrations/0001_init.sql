-- SR CNC EXPERT — D1 schema, Phase 1 scaffold
-- Mirrors the tables of the current Muse app (slug sr-cnc-expert).
-- Auth tables are SCHEMA ONLY in Phase 1: no login code exists yet.
-- Password hashing (argon2/bcrypt) and Admin PIN setup are later-phase work
-- and must be implemented server-side, never in frontend code.
-- Units: design geometry is stored exactly as parsed from the source DXF.
-- The source DXFs are unitless ($INSUNITS = 0), so designs.units = 'unknown'
-- until the owner confirms a unit per file. Never assume mm or inch.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT UNIQUE,
  username      TEXT UNIQUE,
  display_name  TEXT NOT NULL,
  phone         TEXT,
  password_hash TEXT,              -- NULL until the owner sets a password (later phase)
  is_admin      INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS sessions (
  id          TEXT PRIMARY KEY,    -- opaque random token (never guessable, never a PIN)
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_label TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS designs (
  id                 TEXT PRIMARY KEY,   -- slug, e.g. 'almari150'
  slug               TEXT NOT NULL UNIQUE,
  name_bn            TEXT NOT NULL,
  name_en            TEXT NOT NULL,
  category           TEXT NOT NULL,      -- almari | dressing | kabinet | karniss | khat | showcase | wordoff
  category_bn        TEXT NOT NULL,
  category_en        TEXT NOT NULL,
  source_file        TEXT,               -- owner source filename, e.g. CNC_EXPERT_ALMARI150.dxf
  source_sha256      TEXT,               -- sha256 of the owner source file
  units              TEXT NOT NULL DEFAULT 'unknown', -- 'unknown' | 'mm' | 'inch'
  bounds_json        TEXT NOT NULL,      -- [minx, miny, maxx, maxy] in source units
  entity_counts_json TEXT NOT NULL,      -- {"POLYLINE": 989, ...} from the source DXF
  geometry_json      TEXT NOT NULL,      -- {"polylines":[{"closed":bool,"points":[[x,y],...]},...]}
  parent_id          TEXT REFERENCES designs(id),
  material           TEXT,
  thickness          REAL,               -- extrusion thickness for STL, in source units
  validation_json    TEXT,               -- geometry validation report (later phase)
  license_info       TEXT,
  visibility         TEXT NOT NULL DEFAULT 'public', -- 'public' | 'private'
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_designs_category ON designs(category);
CREATE INDEX IF NOT EXISTS idx_designs_visibility ON designs(visibility);

CREATE TABLE IF NOT EXISTS knowledge (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  skill        TEXT,                    -- skill this knowledge teaches, e.g. 'rose carving'
  source_type  TEXT,                    -- 'video' | 'guide' | 'dxf' | 'catalog'
  source_url   TEXT,
  source_title TEXT,
  status       TEXT NOT NULL DEFAULT 'candidate', -- 'candidate' | 'approved' | 'rejected' | 'learned' | 'tried'
  provenance   TEXT,                    -- where it came from, who added it
  notes        TEXT,
  created_by   TEXT REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_knowledge_status ON knowledge(status);
CREATE INDEX IF NOT EXISTS idx_knowledge_skill ON knowledge(skill);

CREATE TABLE IF NOT EXISTS learned_designs (
  id           TEXT PRIMARY KEY,
  design_id    TEXT NOT NULL REFERENCES designs(id) ON DELETE CASCADE,
  learned_from TEXT,                    -- source design/file the measurements came from
  ratios_json  TEXT,                    -- remembered proportions/measurements
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_learned_design ON learned_designs(design_id);

CREATE TABLE IF NOT EXISTS teaching_materials (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  url        TEXT,
  skill      TEXT,
  status     TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'tried' | 'learned'
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS projects (
  id              TEXT PRIMARY KEY,
  user_id         TEXT REFERENCES users(id),
  design_id       TEXT REFERENCES designs(id),
  name            TEXT NOT NULL,
  dimensions_json TEXT,                 -- {length, width, thickness, unit}
  status          TEXT NOT NULL DEFAULT 'draft',
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);

CREATE TABLE IF NOT EXISTS upload_requests (
  id         TEXT PRIMARY KEY,
  user_id    TEXT REFERENCES users(id),
  reason     TEXT,
  status     TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'approved' | 'rejected'
  decided_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  decided_at TEXT
);

CREATE TABLE IF NOT EXISTS activity (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id),
  action      TEXT NOT NULL,            -- e.g. 'design.published', 'knowledge.approved'
  detail_json TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_activity_user ON activity(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_action ON activity(action);
