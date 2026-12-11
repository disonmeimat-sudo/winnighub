import pg from "pg";
const { Pool } = pg;
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  // Keep the per-serverless-instance connection footprint small.
  max: 3,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 8000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
  maxUses: 7500
});

pool.on("error", (error) => {
  // Never log DATABASE_URL or credentials.
  console.error("Unexpected idle PostgreSQL client error:", error.message);
});

export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admins (id BIGSERIAL PRIMARY KEY,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS matches (id BIGSERIAL PRIMARY KEY,home_team TEXT NOT NULL,away_team TEXT NOT NULL,competition TEXT NOT NULL DEFAULT '',kickoff TIMESTAMPTZ NOT NULL,pick TEXT NOT NULL DEFAULT '',odds TEXT NOT NULL DEFAULT '',is_vip BOOLEAN NOT NULL DEFAULT FALSE,is_published BOOLEAN NOT NULL DEFAULT TRUE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    ALTER TABLE matches ADD COLUMN IF NOT EXISTS match_day TEXT;
    CREATE INDEX IF NOT EXISTS matches_kickoff_idx ON matches(kickoff);
    CREATE TABLE IF NOT EXISTS yesterday_winnings (id BIGSERIAL PRIMARY KEY,title TEXT NOT NULL,details TEXT NOT NULL DEFAULT '',odds TEXT NOT NULL DEFAULT '',result TEXT NOT NULL DEFAULT 'Won',winning_date DATE NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE INDEX IF NOT EXISTS yesterday_winnings_date_idx ON yesterday_winnings(winning_date DESC);
    CREATE TABLE IF NOT EXISTS vip_payments (id BIGSERIAL PRIMARY KEY,reference TEXT NOT NULL UNIQUE,plan TEXT NOT NULL,amount NUMERIC(10,2) NOT NULL,phone TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'INITIATING',account_number SMALLINT CHECK(account_number IN (1,2)),provider_transaction_id TEXT UNIQUE,mpesa_receipt TEXT,provider_result TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    ALTER TABLE vip_payments ADD COLUMN IF NOT EXISTS account_number SMALLINT;
    CREATE TABLE IF NOT EXISTS vip_payment_router (id SMALLINT PRIMARY KEY CHECK(id=1),next_account SMALLINT NOT NULL CHECK(next_account IN (1,2)));
    INSERT INTO vip_payment_router(id,next_account) VALUES(1,1) ON CONFLICT(id) DO NOTHING;
  `);
}
export async function listMatches({publishedOnly=true}={}) {
  const r=await pool.query(`SELECT *, COALESCE(match_day, TRIM(TO_CHAR(kickoff, 'Day'))) AS match_day FROM matches ${publishedOnly?"WHERE is_published=TRUE":""} ORDER BY kickoff ASC`);
  return r.rows;
}
