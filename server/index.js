import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, listMatches } from "./db.js";

const app = express();
const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const production = process.env.NODE_ENV === "production";

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be set to a random value of at least 32 characters.");
}
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
  throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters.");
}

const existingAdmin = db.prepare("SELECT id FROM admins WHERE email = ?").get(ADMIN_EMAIL);
if (!existingAdmin) {
  const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  db.prepare("INSERT INTO admins (email, password_hash) VALUES (?, ?)").run(ADMIN_EMAIL, hash);
  console.log(`Created initial admin account for ${ADMIN_EMAIL}`);
}

app.disable("x-powered-by");
app.use(express.json({ limit: "30kb" }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  next();
});

const cookieOptions = {
  httpOnly: true,
  secure: production,
  sameSite: "strict",
  path: "/",
  maxAge: 8 * 60 * 60 * 1000
};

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
  if (!home_team || !away_team || !kickoff || Number.isNaN(date.getTime())) {
    throw new Error("Home team, away team and a valid kickoff date are required.");
  }
  return {
    home_team, away_team, competition, kickoff: date.toISOString(), pick, odds,
    is_vip: body.is_vip ? 1 : 0,
    is_published: body.is_published === false || body.is_published === 0 ? 0 : 1
  };
}

app.get("/api/health", (_req, res) => res.json({ status: "ok", app: "WinningHub" }));
app.get("/api/matches", (_req, res) => res.json({ matches: listMatches() }));

app.post("/api/admin/login", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const admin = db.prepare("SELECT * FROM admins WHERE email = ?").get(email);
  const valid = admin && await bcrypt.compare(password, admin.password_hash);
  if (!valid) return res.status(401).json({ error: "Email or password is incorrect." });
  const token = jwt.sign({ id: admin.id, email: admin.email }, JWT_SECRET, { expiresIn: "8h" });
  res.cookie("wh_admin", token, cookieOptions);
  res.json({ email: admin.email });
});

app.post("/api/admin/logout", (_req, res) => {
  res.clearCookie("wh_admin", cookieOptions);
  res.json({ ok: true });
});

app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ email: req.admin.email }));
app.get("/api/admin/matches", requireAdmin, (_req, res) => res.json({ matches: listMatches({ publishedOnly: false }) }));

app.post("/api/admin/matches", requireAdmin, (req, res) => {
  try {
    const m = cleanMatch(req.body);
    const result = db.prepare(`
      INSERT INTO matches (home_team, away_team, competition, kickoff, pick, odds, is_vip, is_published)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(m.home_team, m.away_team, m.competition, m.kickoff, m.pick, m.odds, m.is_vip, m.is_published);
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.put("/api/admin/matches/:id", requireAdmin, (req, res) => {
  try {
    const m = cleanMatch(req.body);
    const result = db.prepare(`
      UPDATE matches SET home_team=?, away_team=?, competition=?, kickoff=?, pick=?, odds=?,
      is_vip=?, is_published=?, updated_at=CURRENT_TIMESTAMP WHERE id=?
    `).run(m.home_team, m.away_team, m.competition, m.kickoff, m.pick, m.odds, m.is_vip, m.is_published, Number(req.params.id));
    if (!result.changes) return res.status(404).json({ error: "Match not found." });
    res.json({ ok: true });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.delete("/api/admin/matches/:id", requireAdmin, (req, res) => {
  const result = db.prepare("DELETE FROM matches WHERE id = ?").run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Match not found." });
  res.json({ ok: true });
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(__dirname, "../dist");
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.listen(PORT, () => console.log(`WinningHub server listening on port ${PORT}`));