import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const dbPath = resolve(process.env.DATABASE_PATH || "./data/winninghub.sqlite");
mkdirSync(dirname(dbPath), { recursive: true });
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    home_team TEXT NOT NULL,
    away_team TEXT NOT NULL,
    competition TEXT NOT NULL DEFAULT '',
    kickoff TEXT NOT NULL,
    pick TEXT NOT NULL DEFAULT '',
    odds TEXT NOT NULL DEFAULT '',
    is_vip INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

export function listMatches({ publishedOnly = true } = {}) {
  return db.prepare(`
    SELECT * FROM matches
    ${publishedOnly ? "WHERE is_published = 1" : ""}
    ORDER BY kickoff ASC
  `).all().map(row => ({
    ...row,
    is_vip: Boolean(row.is_vip),
    is_published: Boolean(row.is_published)
  }));
}