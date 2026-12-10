import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { pool, initDb, listMatches } from "./db.js";

const app = express();
const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const production = process.env.NODE_ENV === "production";

if (!JWT_SECRET || JWT_SECRET.length < 32) throw new Error("JWT_SECRET must be set to a random value of at least 32 characters.");
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters.");

const ready = (async () => {
  await initDb();
  const existing = await pool.query("SELECT id FROM admins WHERE email = $1", [ADMIN_EMAIL]);
  if (!existing.rowCount) {
    const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
    await pool.query("INSERT INTO admins (email, password_hash) VALUES ($1, $2)", [ADMIN_EMAIL, hash]);
    console.log("Created initial WinningHub admin account.");
  }
})();

app.disable("x-powered-by");
app.use(express.json({ limit: "30kb" }));
app.use(cookieParser());
app.use(async (_req, _res, next) => { try { await ready; next(); } catch (e) { next(e); } });
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  next();
});

const cookieOptions = { httpOnly: true, secure: production, sameSite: "strict", path: "/", maxAge: 8 * 60 * 60 * 1000 };
function requireAdmin(req, res, next) {
  try {
    const token = req.cookies.wh_admin;
    if (!token) return res.status(401).json({ error: "Please sign in." });
    req.admin = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.clearCookie("wh_admin", cookieOptions);
    return res.status(401).json({ error: "Your session has expired. Sign in again." });
  }
}
function cleanMatch(body) {
  const home_team = String(body.home_team || "").trim().slice(0, 80);
  const away_team = String(body.away_team || "").trim().slice(0, 80);
  const competition = String(body.competition || "").trim().slice(0, 100);
  const kickoff = String(body.kickoff || "").trim();
  const pick = String(body.pick || "").trim().slice(0, 180);
  const odds = String(body.odds || "").trim().slice(0, 30);
  const date = new Date(kickoff);
  if (!home_team || !away_team || !kickoff || Number.isNaN(date.getTime())) throw new Error("Home team, away team and a valid kickoff date are required.");
  return { home_team, away_team, competition, kickoff: date.toISOString(), pick, odds, is_vip: Boolean(body.is_vip), is_published: !(body.is_published === false || body.is_published === 0) };
}

app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok", app: "WinningHub", database: "connected" });
});
app.get("/api/matches", async (_req, res, next) => { try { res.json({ matches: await listMatches() }); } catch (e) { next(e); } });
app.post("/api/admin/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const result = await pool.query("SELECT * FROM admins WHERE email = $1", [email]);
    const admin = result.rows[0];
    if (!admin || !(await bcrypt.compare(password, admin.password_hash))) return res.status(401).json({ error: "Email or password is incorrect." });
    const token = jwt.sign({ id: admin.id, email: admin.email }, JWT_SECRET, { expiresIn: "8h" });
    res.cookie("wh_admin", token, cookieOptions);
    res.json({ email: admin.email });
  } catch (e) { next(e); }
});
app.post("/api/admin/logout", (_req, res) => { res.clearCookie("wh_admin", cookieOptions); res.json({ ok: true }); });
app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ email: req.admin.email }));
app.get("/api/admin/matches", requireAdmin, async (_req, res, next) => { try { res.json({ matches: await listMatches({ publishedOnly: false }) }); } catch (e) { next(e); } });
app.post("/api/admin/matches", requireAdmin, async (req, res) => {
  try {
    const m = cleanMatch(req.body);
    const result = await pool.query(
      "INSERT INTO matches (home_team, away_team, competition, kickoff, pick, odds, is_vip, is_published) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
      [m.home_team,m.away_team,m.competition,m.kickoff,m.pick,m.odds,m.is_vip,m.is_published]
    );
    res.status(201).json({ id: result.rows[0].id });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.put("/api/admin/matches/:id", requireAdmin, async (req, res) => {
  try {
    const m = cleanMatch(req.body);
    const result = await pool.query(
      "UPDATE matches SET home_team=$1,away_team=$2,competition=$3,kickoff=$4,pick=$5,odds=$6,is_vip=$7,is_published=$8,updated_at=NOW() WHERE id=$9",
      [m.home_team,m.away_team,m.competition,m.kickoff,m.pick,m.odds,m.is_vip,m.is_published,req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Match not found." });
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete("/api/admin/matches/:id", requireAdmin, async (req, res) => {
  try {
    const result = await pool.query("DELETE FROM matches WHERE id=$1", [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: "Match not found." });
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.use((err, _req, res, _next) => {
  console.error("WinningHub API error:", err);
  res.status(500).json({ error: "A server error occurred. Please try again." });
});

if (process.env.NODE_ENV !== "production" || process.env.RUN_LOCAL_SERVER === "true") {
  app.listen(PORT, () => console.log(`WinningHub server listening on port ${PORT}`));
}
export default app;
