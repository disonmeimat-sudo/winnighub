import pg from "pg";
const { Pool } = pg;

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admins (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS matches (
      id BIGSERIAL PRIMARY KEY,
      home_team TEXT NOT NULL,
      away_team TEXT NOT NULL,
      competition TEXT NOT NULL DEFAULT '',
      kickoff TIMESTAMPTZ NOT NULL,
      pick TEXT NOT NULL DEFAULT '',
      odds TEXT NOT NULL DEFAULT '',
      is_vip BOOLEAN NOT NULL DEFAULT FALSE,
      is_published BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS matches_kickoff_idx ON matches (kickoff);
  `);
}

export async function listMatches({ publishedOnly = true } = {}) {
  const result = await pool.query(
    `SELECT * FROM matches ${publishedOnly ? "WHERE is_published = TRUE" : ""} ORDER BY kickoff ASC`
  );
  return result.rows;
}
