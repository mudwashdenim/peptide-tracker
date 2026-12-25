import { DatabaseSync } from "node:sqlite";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

// Every table with personal data carries user_id, and every query in store.ts filters on it.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
  timezone TEXT NOT NULL, weight_unit TEXT NOT NULL DEFAULT 'lb' CHECK (weight_unit IN ('lb','kg')),
  goal_kg REAL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS days (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL,
  weight_kg REAL, effects TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', PRIMARY KEY (user_id, date)
) STRICT;
CREATE TABLE IF NOT EXISTS vials (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  peptide TEXT NOT NULL COLLATE NOCASE, vial_mg REAL NOT NULL CHECK (vial_mg > 0),
  water_ml REAL NOT NULL CHECK (water_ml > 0), mixed_on TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS vials_user ON vials(user_id, peptide);
CREATE TABLE IF NOT EXISTS doses (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  peptide TEXT NOT NULL COLLATE NOCASE, date TEXT NOT NULL, dose_mg REAL NOT NULL CHECK (dose_mg > 0),
  site TEXT NOT NULL DEFAULT '', vial_id INTEGER REFERENCES vials(id) ON DELETE SET NULL
) STRICT;
CREATE INDEX IF NOT EXISTS doses_user ON doses(user_id, peptide, date);
CREATE TABLE IF NOT EXISTS programs (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  peptide TEXT NOT NULL COLLATE NOCASE, start_date TEXT NOT NULL,
  interval_days INTEGER NOT NULL CHECK (interval_days BETWEEN 1 AND 30), steps TEXT NOT NULL,
  UNIQUE (user_id, peptide)
) STRICT;
CREATE TABLE IF NOT EXISTS recovery (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT, made_at INTEGER, free_until INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, resets_at INTEGER NOT NULL) STRICT;
`;

export function openDb(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON;");
  db.exec(SCHEMA);
  if (path !== ":memory:") chmodSync(path, 0o600);
  return db;
}

const cache = globalThis as unknown as { trackerDb?: DatabaseSync };
export function db(): DatabaseSync {
  return (cache.trackerDb ??= openDb(process.env.DATABASE_PATH ?? resolve(/* turbopackIgnore: true */ process.cwd(), "data/tracker.db")));
}
