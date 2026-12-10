import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const money = value => new Intl.NumberFormat("en-KE").format(value);
const plans = [
  { name: "Daily", price: 280, period: "24 hours", detail: "Access today's VIP selections" },
  { name: "Weekly", price: 800, period: "7 days", detail: "A full week of VIP insights", popular: true },
  { name: "Monthly", price: 2000, period: "30 days", detail: "Consistent access all month" }
];

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function dayLabel(date) {
  return new Intl.DateTimeFormat("en", { weekday: "long" }).format(new Date(date));
}
function timeLabel(date) {
  return new Intl.DateTimeFormat("en-KE", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" }).format(new Date(date));
}

function Header({ onAdmin }) {
  return <header className="topbar">
    <a className="brand" href="#"><span className="brand-mark">W</span> Winning<span>Hub</span></a>
    <nav><a href="#fixtures">Fixtures</a><a href="#vip">VIP Tickets</a><a href="#about">About</a></nav>
    <button className="button button-outline small" onClick={onAdmin}>Admin Login</button>
  </header>;
}

function MatchCard({ match }) {
  return <article className={`match-card ${match.is_vip ? "vip-card" : ""}`}>
    <div className="match-meta"><span>{match.competition || "Match insight"}</span>{match.is_vip && <span className="vip-tag">VIP</span>}</div>
    <div className="teams"><strong>{match.home_team}</strong><span className="versus">VS</span><strong>{match.away_team}</strong></div>
    <div className="match-bottom"><span><i className="dot" />{timeLabel(match.kickoff)}</span><span>{match.pick || "Insight coming soon"}</span></div>
    {match.odds && <div className="odds">Listed odds <b>{match.odds}</b></div>}
  </article>;
}

function App() {
  const [matches, setMatches] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adminOpen, setAdminOpen] = useState(false);
  const [tickerIndex, setTickerIndex] = useState(0);

  useEffect(() => {
    api("/api/matches").then(data => setMatches(data.matches)).catch(e => setError(e.message)).finally(() => setLoading(false));
  }, []);
  const filtered = useMemo(() => matches.filter(m => filter === "all" || (filter === "vip" ? m.is_vip : !m.is_vip)), [matches, filter]);
  const grouped = useMemo(() => filtered.reduce((acc, match) => {
    const day = dayLabel(match.kickoff);
    (acc[day] ||= []).push(match);
    return acc;
  }, {}), [filtered]);

  const announcements = [
    "Welcome to WinningHub — explore the latest match insights.",
    "VIP ticket plans are available daily, weekly and monthly.",
    "Always review the details and make responsible decisions."
  ];
  useEffect(() => {
    const timer = setInterval(() => setTickerIndex(i => (i + 1) % announcements.length), 4200);
    return () => clearInterval(timer);
  }, []);

  return <div className="app-shell">
    <Header onAdmin={() => setAdminOpen(true)} />
    <main>
      <section className="hero">
        <div className="hero-glow glow-one" /><div className="hero-glow glow-two" />
        <div className="hero-copy">
          <div className="eyebrow"><span className="pulse" /> YOUR MATCHDAY COMPANION</div>
          <h1>Make every<br /><span>matchday count.</span></h1>
          <p>Fixtures, match insights and curated VIP selections — all in one place.</p>
          <div className="hero-actions"><a className="button button-primary" href="#vip">Get VIP Tickets <b>↗</b></a><a className="text-link" href="#fixtures">Explore fixtures <span>↓</span></a></div>
          <div className="hero-proof"><span>✦</span> Clear insights. No guaranteed outcomes.</div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit orbit-a" /><div className="orbit orbit-b" />
          <div className="ball">⚽</div><div className="float-card float-top"><span className="mini-icon">✦</span><div><b>Match insights</b><small>Curated selections</small></div></div>
          <div className="float-card float-bottom"><span className="mini-icon pink">↗</span><div><b>VIP access</b><small>Choose your plan</small></div></div>
        </div>
      </section>

      <section className="stats-strip"><div><b>{matches.length.toString().padStart(2, "0")}</b><span>Published matches</span></div><div><b>7</b><span>Days of the week</span></div><div><b>3</b><span>VIP access plans</span></div><div><b>24/7</b><span>Browse anytime</span></div></section>

      <section className="section fixtures" id="fixtures">
        <div className="section-heading"><div><div className="eyebrow">THE LINEUP</div><h2>Upcoming fixtures</h2><p>Browse published matches and the latest available insights.</p></div>
          <div className="tabs"><button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All matches</button><button className={filter === "regular" ? "active" : ""} onClick={() => setFilter("regular")}>Regular</button><button className={filter === "vip" ? "active" : ""} onClick={() => setFilter("vip")}>VIP</button></div>
        </div>
        {loading ? <div className="empty-state">Loading fixtures…</div> : error ? <div className="empty-state">{error}</div> : Object.keys(grouped).length === 0 ? <div className="empty-state"><span>✦</span><h3>New fixtures are on the way</h3><p>Check back soon for the next published lineup.</p></div> :
          Object.entries(grouped).map(([day, items]) => <div className="day-group" key={day}><div className="day-heading"><h3>{day}</h3><span>{items.length} {items.length === 1 ? "match" : "matches"}</span></div><div className="match-grid">{items.map(m => <MatchCard key={m.id} match={m} />)}</div></div>)}
      </section>

      <section className="vip-section" id="vip"><div className="vip-intro"><div className="eyebrow">UNLOCK MORE</div><h2>Get VIP Tickets.</h2><p>Choose an access period that works for you. VIP access provides curated match insights — never a promise of winnings.</p></div>
        <div className="plans">{plans.map(plan => <article className={`plan-card ${plan.popular ? "popular" : ""}`} key={plan.name}>{plan.popular && <div className="popular-label">MOST POPULAR</div>}<div className="plan-name">{plan.name}</div><div className="plan-price"><small>KSh</small>{money(plan.price)}</div><div className="plan-period">per {plan.period}</div><p>{plan.detail}</p><a className={plan.popular ? "button button-primary" : "button button-dark"} href="mailto:hello@winninghub.example?subject=WinningHub%20VIP%20Ticket%20Enquiry">Get {plan.name} access <span>↗</span></a></article>)}</div>
        <p className="payment-note">Online payment is not enabled yet. Contact the site administrator to arrange access. Do not send money to unverified numbers.</p>
      </section>

      <section className="about-section" id="about"><div className="about-symbol">W</div><div><div className="eyebrow">ABOUT WINNINGHUB</div><h2>Good decisions start with clear information.</h2><p>WinningHub brings match schedules and editorial selections together in a clean, easy-to-use experience. Sports outcomes are uncertain. Nothing on this site guarantees a win or return.</p></div></section>
    </main>
    <footer><a className="brand" href="#"><span className="brand-mark">W</span> Winning<span>Hub</span></a><span>© {new Date().getFullYear()} WinningHub. All rights reserved.</span><span>18+ · Play responsibly.</span></footer>
    <div className="ticker"><span className="ticker-label">WINNINGHUB UPDATE</span><span key={tickerIndex} className="ticker-message">{announcements[tickerIndex]}</span><span className="ticker-spark">✦</span></div>
    {adminOpen && <AdminModal onClose={() => setAdminOpen(false)} onUpdated={() => api("/api/matches").then(d => setMatches(d.matches))} />}
  </div>;
}

function AdminModal({ onClose, onUpdated }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [matches, setMatches] = useState([]);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const blank = { home_team: "", away_team: "", competition: "", kickoff: "", pick: "", odds: "", is_vip: false, is_published: true };
  const [form, setForm] = useState(blank);

  async function loadAdmin() {
    const [me, data] = await Promise.all([api("/api/admin/me"), api("/api/admin/matches")]);
    setEmail(me.email); setMatches(data.matches); setSignedIn(true);
  }
  useEffect(() => { loadAdmin().catch(() => {}); }, []);
  async function login(e) {
    e.preventDefault(); setBusy(true); setError("");
    try { await api("/api/admin/login", { method: "POST", body: JSON.stringify({ email, password }) }); await loadAdmin(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  function edit(match) {
    setEditing(match.id);
    setForm({ ...match, kickoff: new Date(match.kickoff).toISOString().slice(0, 16) });
  }
  async function save(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const url = editing ? `/api/admin/matches/${editing}` : "/api/admin/matches";
      await api(url, { method: editing ? "PUT" : "POST", body: JSON.stringify(form) });
      const data = await api("/api/admin/matches"); setMatches(data.matches); setForm(blank); setEditing(null); onUpdated();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function remove(id) {
    if (!confirm("Delete this match permanently?")) return;
    try { await api(`/api/admin/matches/${id}`, { method: "DELETE" }); setMatches(await api("/api/admin/matches").then(d => d.matches)); onUpdated(); }
    catch (err) { setError(err.message); }
  }
  async function logout() { await api("/api/admin/logout", { method: "POST" }); setSignedIn(false); setPassword(""); }
  const set = (key, value) => setForm(old => ({ ...old, [key]: value }));

  return <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}><div className="admin-modal">
    <div className="modal-head"><div><div className="eyebrow">WINNINGHUB CONTROL ROOM</div><h2>Admin dashboard</h2></div><button className="close-button" onClick={onClose}>×</button></div>
    {!signedIn ? <form className="login-form" onSubmit={login}><p>Sign in to manage published fixtures and VIP selections.</p><label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="username" /></label><label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" /></label>{error && <div className="form-error">{error}</div>}<button className="button button-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button></form> :
      <><div className="admin-toolbar"><span>Signed in as <b>{email}</b></span><button className="button button-outline small" onClick={logout}>Sign out</button></div>
        <form className="match-form" onSubmit={save}><h3>{editing ? "Edit match" : "Add a match"}</h3><div className="form-grid"><label>Home team<input value={form.home_team} onChange={e => set("home_team", e.target.value)} required /></label><label>Away team<input value={form.away_team} onChange={e => set("away_team", e.target.value)} required /></label><label>Competition<input value={form.competition} onChange={e => set("competition", e.target.value)} placeholder="Premier League" /></label><label>Kickoff<input type="datetime-local" value={form.kickoff} onChange={e => set("kickoff", e.target.value)} required /></label><label>Selection / insight<input value={form.pick} onChange={e => set("pick", e.target.value)} placeholder="Editorial selection" /></label><label>Odds (optional)<input value={form.odds} onChange={e => set("odds", e.target.value)} /></label></div><div className="check-row"><label><input type="checkbox" checked={form.is_vip} onChange={e => set("is_vip", e.target.checked)} /> VIP match</label><label><input type="checkbox" checked={form.is_published} onChange={e => set("is_published", e.target.checked)} /> Published</label></div>{error && <div className="form-error">{error}</div>}<div className="form-actions"><button className="button button-primary" disabled={busy}>{editing ? "Save changes" : "Add match"}</button>{editing && <button type="button" className="button button-outline" onClick={() => { setEditing(null); setForm(blank); }}>Cancel</button>}</div></form>
        <div className="admin-list-head"><h3>Manage matches</h3><span>{matches.length} total</span></div>{matches.map(m => <div className="admin-match" key={m.id}><div><b>{m.home_team} vs {m.away_team}</b><small>{timeLabel(m.kickoff)} · {m.is_vip ? "VIP" : "Regular"} · {m.is_published ? "Published" : "Draft"}</small></div><div className="admin-actions"><button onClick={() => edit(m)}>Edit</button><button className="danger" onClick={() => remove(m.id)}>Delete</button></div></div>)}
      </>}
  </div></div>;
}

createRoot(document.getElementById("root")).render(<App />);