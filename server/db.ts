import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Db = DatabaseSync

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','auditor')),
  must_change_password INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  department TEXT
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
CREATE TABLE IF NOT EXISTS bas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_id TEXT NOT NULL REFERENCES entities(id),
  year INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','final')),
  owner_id INTEGER NOT NULL REFERENCES users(id),
  ref_number TEXT UNIQUE,
  prior_json TEXT,              -- baseline from last year's BA: {source, baId?, fileName?, sections:{key:{impact,likelihood,priority,...}}}
  generation_state TEXT NOT NULL DEFAULT 'idle',   -- idle | running | done
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_autosave_at TEXT,
  finalised_by INTEGER REFERENCES users(id),
  finalised_at TEXT,
  UNIQUE (entity_id, year)
);
CREATE TABLE IF NOT EXISTS ba_sections (
  ba_id INTEGER NOT NULL REFERENCES bas(id),
  subcategory TEXT NOT NULL,
  definition TEXT NOT NULL DEFAULT '',
  example_scenario TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  existing_controls TEXT NOT NULL DEFAULT '',
  impact INTEGER,
  likelihood INTEGER,
  priority TEXT,
  priority_overridden INTEGER NOT NULL DEFAULT 0,
  rationale TEXT NOT NULL DEFAULT '',
  provenance_json TEXT NOT NULL DEFAULT '{}',
  reviewed INTEGER NOT NULL DEFAULT 0,
  gen_status TEXT NOT NULL DEFAULT 'pending',      -- pending | running | done | error
  gen_error TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (ba_id, subcategory)
);
CREATE TABLE IF NOT EXISTS ba_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ba_id INTEGER NOT NULL REFERENCES bas(id),
  category TEXT NOT NULL CHECK (category IN ('dsa','findings','prior')),
  original_name TEXT NOT NULL,
  safe_name TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  mime TEXT,
  size INTEGER NOT NULL,
  extracted_text TEXT,
  extracted_chars INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,                             -- ingested | failed
  error TEXT,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS source_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_id TEXT NOT NULL REFERENCES entities(id),
  year INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('dsa','findings')),
  original_name TEXT NOT NULL,
  storage_key TEXT NOT NULL,           -- object storage key: documents/<year>/<entity>/<kind>/<file>
  size INTEGER NOT NULL,
  extracted_text TEXT NOT NULL,
  uploaded_by INTEGER REFERENCES users(id),
  uploaded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_source_documents ON source_documents (entity_id, year, kind);
CREATE TABLE IF NOT EXISTS ba_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ba_id INTEGER NOT NULL REFERENCES bas(id),
  version_no INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  UNIQUE (ba_id, version_no)
);
CREATE TABLE IF NOT EXISTS ba_exports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ba_id INTEGER NOT NULL REFERENCES bas(id),
  version_no INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('docx','xlsx')),
  storage_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  user_id INTEGER,
  username TEXT,
  action TEXT NOT NULL,
  ba_id INTEGER,
  detail_json TEXT
);
CREATE TABLE IF NOT EXISTS ref_counters (
  year INTEGER PRIMARY KEY,
  last_seq INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ref_reservations (
  ref_number TEXT PRIMARY KEY,
  ba_id INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('reserved','used','voided')),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,                               -- word (excel template: placeholder, see docs)
  name TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 0,
  uploaded_by INTEGER,
  created_at TEXT NOT NULL
);

-- Read-only flat view for the risk dashboard / Tableau: one row per BA x subcategory.
DROP VIEW IF EXISTS v_ba_ratings;
CREATE VIEW v_ba_ratings AS
SELECT
  b.id AS ba_id, b.ref_number, b.entity_id, e.name AS entity_name, b.year, b.status,
  s.subcategory, s.impact, s.likelihood, (s.impact * s.likelihood) AS score,
  s.priority, s.priority_overridden, s.reviewed,
  b.finalised_at, b.updated_at AS last_updated, u.display_name AS owner
FROM bas b
JOIN entities e ON e.id = b.entity_id
JOIN ba_sections s ON s.ba_id = b.id
JOIN users u ON u.id = b.owner_id;
`

export function openDb(dbPath: string): Db {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
  db.exec(SCHEMA)
  return db
}

/** Run `fn` inside a transaction; commits on success, rolls back on throw. `fn` must be synchronous. */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export const nowIso = () => new Date().toISOString()
export const json = <T>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback
  try {
    return JSON.parse(s) as T
  } catch {
    return fallback
  }
}
