// Family Line server: one private Durable Object per family, plus a small
// directory that maps invite codes to families. No email, no passwords:
// a member is a random token held on their device.
import { DurableObject } from "cloudflare:workers";
import { weekKey, questionFor, weekIndex } from "./questions.js";

const ALLOWED_ORIGINS = ["capacitor://localhost", "ionic://localhost", "http://localhost", "http://localhost:8788", "http://127.0.0.1:8788"];
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const INKS = ["spruce", "plum", "ocean", "rust", "gold", "berry", "slate", "moss"];
const LIMITS = { name: 40, family: 60, title: 120, story: 8000, side: 4000, answer: 4000, note: 500, board: 80, caption: 300, pinsPerBoard: 300, boards: 500, photosPerMemory: 8, photoBytes: 1700000, thumbBytes: 160000, photosPerFamily: 12000, members: 500, joinsPerHour: 30, photosPerMinute: 10, writesPerHour: 240 };
// Severe terms only. A family writing "damn" in a story is fine. Extend with the BLOCKLIST variable.
const TABLES = { memory: "memories", side: "sides", answer: "answers", member: "members", board: "boards", pin: "pins" };
const DEFAULT_BLOCKLIST = ["porn", "pornography", "xxx", "nudes", "rape", "raping", "molest", "kill yourself", "kys"];

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...extra } });
const fail = (status, error, message) => json({ error, message }, status);
const now = () => Date.now();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const shaBytes = async (u8) => hex(await crypto.subtle.digest("SHA-256", u8));
function randCode(n = 9) {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return [...a].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}
const cleanCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
const text = (v, max) => String(v == null ? "" : v).replace(/\u0000/g, "").trim().slice(0, max);

function cors(req) {
  const o = req.headers.get("origin");
  const allow = o && ALLOWED_ORIGINS.includes(o) ? o : "capacitor://localhost";
  return { "access-control-allow-origin": allow, "vary": "origin", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "authorization,content-type,x-photo-w,x-photo-h,x-thumb-bytes,x-caption,x-sha256", "access-control-max-age": "86400" };
}
function withCors(res, req) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(cors(req))) h.set(k, v);
  h.delete("x-directory");
  return new Response(res.body, { status: res.status, headers: h });
}

const INVITE_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>You are invited | Family Line</title>
<script>
var code = (location.hash || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12);
var pretty = code.replace(/(.{3})(?=.)/g, "$1-");
var appLink = "familyline://join/" + code;
if (code) document.write('<meta name="apple-itunes-app" content="app-id=6846268507, app-argument=' + appLink + '">');
</script>
<style>
:root { --paper: #F3F5F0; --ink: #17251F; --soft: #55635C; --spruce: #1E4B3C; --stamp: #F0A32B; --line: #D5DBD2; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 18px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
header { background: var(--spruce); color: #fff; padding: 2rem 1.3rem 1.8rem; }
.in, main { max-width: 30rem; margin: 0 auto; }
header b { font-family: Georgia, "Times New Roman", serif; font-weight: 400; font-size: 1.4rem; }
h1 { font-family: Georgia, "Times New Roman", serif; font-weight: 400; font-size: 2.1rem; line-height: 1.12; margin: 1rem 0 0; }
header p { margin: 0.8rem 0 0; }
main { padding: 1.4rem 1.3rem 3rem; }
.card { background: #fff; border-radius: 1rem; padding: 1.2rem; box-shadow: 0 1px 0 var(--line); margin-bottom: 1rem; }
.card h2 { font-size: 1.05rem; margin: 0 0 0.3rem; }
.card p { margin: 0 0 0.9rem; color: var(--soft); }
.code { font: 700 1.7rem/1.2 ui-monospace, Menlo, Consolas, monospace; letter-spacing: 0.08em; margin: 0.2rem 0 0.9rem; color: var(--ink); }
a.btn, button.btn { display: block; width: 100%; text-align: center; text-decoration: none; font: 700 1.05rem/1.2 inherit; font-family: inherit; padding: 0.95rem 1rem; border-radius: 999px; border: 2px solid var(--spruce); background: var(--spruce); color: #fff; cursor: pointer; }
a.btn.sun { background: var(--stamp); border-color: var(--stamp); color: var(--ink); }
button.btn.quiet { background: #fff; color: var(--spruce); }
small { display: block; color: var(--soft); margin-top: 1.2rem; }
small a { color: var(--spruce); font-weight: 700; }
[hidden] { display: none !important; }
</style></head>
<body><header><div class="in"><b>Family Line</b><h1>You are invited to a family book</h1><p>A private book of photos and stories that everyone in it adds to. For iPhone and iPad.</p></div></header>
<main>
<div class="card"><h2>New to Family Line?</h2><p>Get the free app, then come back and tap this invite link again. It will open the app ready to join.</p><a class="btn sun" href="https://apps.apple.com/us/app/family-line-memory-book/id6846268507">Get Family Line on the App Store</a></div>
<div class="card" id="has"><h2>Already have the app?</h2><p>Open it straight to this book.</p><a class="btn" id="open" href="https://apps.apple.com/us/app/family-line-memory-book/id6846268507">Open in Family Line</a></div>
<div class="card" id="codecard"><h2>Your invite code</h2><p>If the app asks, choose "Join with an invite code" and enter:</p><div class="code" id="code"></div><button class="btn quiet" id="copy" type="button">Copy the code</button></div>
<small>Family Line is invite only. No ads, no strangers, no public profiles. <a href="https://rotok9.github.io/familyline/">About Family Line</a></small>
</main>
<script>
if (code) { document.getElementById("code").textContent = pretty; document.getElementById("open").href = appLink; }
else { document.getElementById("codecard").hidden = true; document.getElementById("has").hidden = true; }
document.getElementById("copy").addEventListener("click", function () {
  var b = this;
  (navigator.clipboard ? navigator.clipboard.writeText(pretty) : Promise.reject()).then(function () { b.textContent = "Copied"; }, function () { b.textContent = "Press and hold the code to copy it"; });
});
</script></body></html>`;

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
    try {
      return withCors(await route(req, env), req);
    } catch (e) {
      return withCors(fail(500, "server", "Something went wrong on our side. Try again in a moment."), req);
    }
  }
};

async function route(req, env) {
  const url = new URL(req.url);
  const p = url.pathname;
  const dir = env.DIRECTORY.get(env.DIRECTORY.idFromName("main"));
  const ip = req.headers.get("cf-connecting-ip") || "local";
  const family = (fid) => env.FAMILY.get(env.FAMILY.idFromName(fid));
  const blocklist = DEFAULT_BLOCKLIST.concat(String(env.BLOCKLIST || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  const inner = (path, method, body, headers = {}) => new Request("https://do" + path, { method, body: body == null ? undefined : typeof body === "string" ? body : JSON.stringify(body), headers: { "x-blocklist": JSON.stringify(blocklist), ...headers } });

  if (p === "/health") return json({ ok: true, week: weekKey() });

  if (p === "/v1/families" && req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    if (!b.agreed) return fail(400, "terms", "Agree to the terms and family rules to continue.");
    const lim = await (await dir.fetch(inner("/attempt", "POST", { ip, kind: "create", max: 8 }))).json();
    if (!lim.ok) return fail(429, "slow", "Too many new family books from this connection. Try again in an hour.");
    const fid = randHex(16);
    const code = randCode();
    const r = await family(fid).fetch(inner("/_init", "POST", { familyId: fid, familyName: b.familyName, name: b.name, code }));
    if (r.ok) await dir.fetch(inner("/register", "POST", { code, familyId: fid, kind: "invite" }));
    return r;
  }

  // The page an invite link opens. The code rides in the part of the link after "#", which browsers never send here.
  if (p === "/j" && req.method === "GET") return new Response(INVITE_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" } });

  // Someone holding an invite code may see which book it opens before they join (they could join and see everything anyway).
  if (p === "/v1/peek" && req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    const look = await (await dir.fetch(inner("/lookup", "POST", { code: cleanCode(b.code), kind: "invite", ip, as: "peek" }))).json();
    if (look.limited) return fail(429, "slow", "Too many tries. Wait an hour and check the code with your family.");
    if (!look.familyId) return fail(404, "code", "That invite code does not match a family book. Check it with whoever invited you.");
    const r = await (await family(look.familyId).fetch(inner("/_peek", "GET"))).json();
    return json({ name: r.name || "", people: r.people || 0, already: Array.isArray(b.have) && b.have.includes(look.familyId) ? look.familyId : null });
  }

  if ((p === "/v1/join" || p === "/v1/signin") && req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    const kind = p === "/v1/join" ? "invite" : "login";
    if (kind === "invite" && !b.agreed) return fail(400, "terms", "Agree to the terms and family rules to continue.");
    const look = await (await dir.fetch(inner("/lookup", "POST", { code: cleanCode(b.code), kind, ip }))).json();
    if (look.limited) return fail(429, "slow", "Too many tries. Wait an hour and check the code with your family.");
    if (!look.familyId) return fail(404, "code", kind === "invite" ? "That invite code does not match a family book. Check it with whoever invited you." : "That sign-in code is not valid or has expired. Ask for a new one.");
    // The app keeps several books on one device and says which ones it already has, so nobody joins the same book twice by accident.
    if (kind === "invite" && Array.isArray(b.have) && b.have.includes(look.familyId)) return fail(409, "already", "You are already in this book on this device. Open it from your list of books.");
    if (kind === "invite") return family(look.familyId).fetch(inner("/_join", "POST", { name: b.name }));
    const r = await family(look.familyId).fetch(inner("/_signin", "POST", { memberId: look.memberId }));
    if (r.ok) await dir.fetch(inner("/unregister", "POST", { code: cleanCode(b.code) }));
    return r;
  }

  if (p.startsWith("/v1/f/")) {
    const auth = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const [fid, mid, tok] = auth.split(".");
    if (!/^[0-9a-f]{32}$/.test(fid || "") || !mid || !tok) return fail(401, "auth", "Sign in again.");
    if (p.slice(5).startsWith("/_")) return fail(404, "missing", "Not found.");
    const headers = { "x-member": mid, "x-token": tok, "x-family": fid };
    for (const h of ["content-type", "x-photo-w", "x-photo-h", "x-thumb-bytes", "x-caption", "x-sha256"]) if (req.headers.get(h)) headers[h] = req.headers.get(h);
    const body = req.method === "GET" || req.method === "DELETE" ? undefined : await req.arrayBuffer();
    if (body && body.byteLength > LIMITS.photoBytes + LIMITS.thumbBytes + 1000) return fail(413, "large", "That photo is too large.");
    const r = await family(fid).fetch(new Request("https://do" + p.slice(5) + url.search, { method: req.method, headers: { "x-blocklist": JSON.stringify(blocklist), ...headers }, body }));
    // The family object asks the directory to index things through response headers.
    const todo = r.headers.get("x-directory");
    if (todo) await dir.fetch(inner("/batch", "POST", todo));
    return r;
  }

  if (p.startsWith("/admin/")) {
    const key = req.headers.get("x-admin-key") || "";
    if (!env.ADMIN_KEY || (await sha(key)) !== (await sha(env.ADMIN_KEY))) return fail(404, "missing", "Not found.");
    const fam = async (fid, path, method = "GET", body) => {
      const r = await family(fid).fetch(new Request("https://do" + path, { method, body, headers: { "x-admin": "1" } }));
      const todo = r.headers.get("x-directory");
      if (todo) await dir.fetch(inner("/batch", "POST", todo));
      return r;
    };
    const famJson = async (fid, path) => { try { const r = await fam(fid, path); return r.ok ? await r.json() : null; } catch (e) { return null; } };
    if (p === "/admin/reports") return dir.fetch(inner("/reports", "GET"));
    if (p === "/admin/overview") return json({ ok: true, week: weekKey(), now: now(), ...(await (await dir.fetch(inner("/overview", "GET"))).json()) });
    // Every open report, across families, oldest first. Capped so one call stays within the platform's limits.
    if (p === "/admin/queue") {
      const open = (await (await dir.fetch(inner("/reports", "GET"))).json()).open;
      const fids = [...new Set(open.map((r) => r.familyId))];
      const lists = await Promise.all(fids.slice(0, 25).map((fid) => famJson(fid, "/_admin-reports")));
      const reports = lists.filter(Boolean).flatMap((l) => l.reports).sort((a, b) => a.created - b.created);
      return json({ reports, families: fids.length, more: fids.length > 25 });
    }
    // Totals for a page of families. Counts only, never what a family wrote.
    if (p === "/admin/families") {
      const ids = (await (await dir.fetch(inner("/families", "POST", { after: url.searchParams.get("after") || "", limit: 25 }))).json()).ids;
      const rows = (await Promise.all(ids.map((fid) => famJson(fid, "/_admin-stats")))).filter(Boolean);
      return json({ families: rows, next: ids.length === 25 ? ids[ids.length - 1] : null });
    }
    const m = p.match(/^\/admin\/family\/([0-9a-f]{32})\/(reports|resolve|verify|hold|thumb|stats)$/);
    if (m) return fam(m[1], "/_admin-" + m[2] + url.search, req.method, req.method === "POST" ? await req.text() : undefined);
  }
  return fail(404, "missing", "Not found.");
}

// ---------------------------------------------------------------- Directory
export class Directory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY, familyId TEXT, kind TEXT, memberId TEXT, expires INTEGER);
      CREATE TABLE IF NOT EXISTS attempts(ip TEXT, kind TEXT, ts INTEGER);
      CREATE TABLE IF NOT EXISTS reports(familyId TEXT, reportId TEXT, created INTEGER, open INTEGER, PRIMARY KEY(familyId, reportId));`);
  }
  limited(ip, kind, max) {
    const since = now() - 3600000;
    this.sql.exec("DELETE FROM attempts WHERE ts < ?", since);
    const n = this.sql.exec("SELECT COUNT(*) c FROM attempts WHERE ip=? AND kind=?", ip, kind).one().c;
    if (n >= max) return true;
    this.sql.exec("INSERT INTO attempts VALUES(?,?,?)", ip, kind, now());
    return false;
  }
  apply(op) {
    if (op.op === "register") this.sql.exec("INSERT OR REPLACE INTO codes VALUES(?,?,?,?,?)", op.code, op.familyId, op.kind, op.memberId || null, op.expires || null);
    if (op.op === "unregister") this.sql.exec("DELETE FROM codes WHERE code=?", op.code);
    if (op.op === "forget") { this.sql.exec("DELETE FROM codes WHERE familyId=?", op.familyId); this.sql.exec("DELETE FROM reports WHERE familyId=?", op.familyId); }
    if (op.op === "report") this.sql.exec("INSERT OR REPLACE INTO reports VALUES(?,?,?,?)", op.familyId, op.reportId, now(), op.open ? 1 : 0);
  }
  async fetch(req) {
    const p = new URL(req.url).pathname;
    const b = req.method === "POST" ? await req.json() : {};
    if (p === "/attempt") return json({ ok: !this.limited(b.ip, b.kind, b.max) });
    if (p === "/register") { this.apply({ op: "register", ...b }); return json({ ok: true }); }
    if (p === "/unregister") { this.apply({ op: "unregister", ...b }); return json({ ok: true }); }
    if (p === "/batch") { for (const op of b) this.apply(op); return json({ ok: true }); }
    if (p === "/lookup") {
      if (this.limited(b.ip, b.as === "peek" ? "peek" : "lookup", b.as === "peek" ? 30 : 20)) return json({ limited: true });
      const row = this.sql.exec("SELECT * FROM codes WHERE code=? AND kind=?", b.code, b.kind).toArray()[0];
      if (!row || (row.expires && row.expires < now())) return json({});
      return json({ familyId: row.familyId, memberId: row.memberId });
    }
    if (p === "/reports") return json({ open: this.sql.exec("SELECT * FROM reports WHERE open=1 ORDER BY created").toArray() });
    if (p === "/overview") {
      const one = (q) => this.sql.exec(q).one();
      return json({ families: one("SELECT COUNT(DISTINCT familyId) c FROM codes WHERE kind='invite'").c, openReports: one("SELECT COUNT(*) c FROM reports WHERE open=1").c, oldestOpen: one("SELECT MIN(created) c FROM reports WHERE open=1").c });
    }
    if (p === "/families") return json({ ids: this.sql.exec("SELECT DISTINCT familyId FROM codes WHERE kind='invite' AND familyId > ? ORDER BY familyId LIMIT ?", String(b.after || ""), Math.min(Number(b.limit) || 25, 40)).toArray().map((r) => r.familyId) });
    return fail(404, "missing", "Not found.");
  }
}

// ------------------------------------------------------------------- Family
export class Family extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.ensure();
  }
  ensure() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS members(id TEXT PRIMARY KEY, name TEXT, ink TEXT, role TEXT, tokenHash TEXT, joined INTEGER, gone INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS memories(id TEXT PRIMARY KEY, authorId TEXT, title TEXT, year INTEGER, month INTEGER, day INTEGER, story TEXT, created INTEGER, edited INTEGER, held INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, memoryId TEXT, authorId TEXT, ord INTEGER, w INTEGER, h INTEGER, bytes BLOB, thumb BLOB, sha TEXT);
      CREATE TABLE IF NOT EXISTS sides(id TEXT PRIMARY KEY, memoryId TEXT, authorId TEXT, body TEXT, created INTEGER, held INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS hearts(memoryId TEXT, memberId TEXT, PRIMARY KEY(memoryId, memberId));
      CREATE TABLE IF NOT EXISTS answers(id TEXT PRIMARY KEY, week TEXT, authorId TEXT, body TEXT, created INTEGER, held INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY, reporterId TEXT, kind TEXT, targetId TEXT, reason TEXT, note TEXT, created INTEGER, open INTEGER DEFAULT 1, outcome TEXT);
      CREATE TABLE IF NOT EXISTS blocks(memberId TEXT, blockedId TEXT, PRIMARY KEY(memberId, blockedId));
      CREATE TABLE IF NOT EXISTS hidden(memberId TEXT, kind TEXT, targetId TEXT, PRIMARY KEY(memberId, kind, targetId));
      CREATE TABLE IF NOT EXISTS writes(memberId TEXT, ts INTEGER);
      CREATE TABLE IF NOT EXISTS uploads(memberId TEXT, ts INTEGER);
      CREATE INDEX IF NOT EXISTS photos_memory ON photos(memoryId, ord);
      CREATE INDEX IF NOT EXISTS sides_memory ON sides(memoryId, created);
      CREATE INDEX IF NOT EXISTS answers_week ON answers(week, created);
      CREATE TABLE IF NOT EXISTS boards(id TEXT PRIMARY KEY, authorId TEXT, title TEXT, created INTEGER, doneAt INTEGER, doneBy TEXT, held INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS pins(id TEXT PRIMARY KEY, boardId TEXT, authorId TEXT, caption TEXT, w INTEGER, h INTEGER, bytes BLOB, thumb BLOB, created INTEGER, held INTEGER DEFAULT 0, sha TEXT);
      CREATE TABLE IF NOT EXISTS pinhearts(pinId TEXT, memberId TEXT, PRIMARY KEY(pinId, memberId));
      CREATE INDEX IF NOT EXISTS pins_board ON pins(boardId, created);`);
  }
  q(s, ...a) { return this.sql.exec(s, ...a).toArray(); }
  one(s, ...a) { return this.q(s, ...a)[0]; }
  meta(k) { const r = this.one("SELECT v FROM meta WHERE k=?", k); return r ? r.v : null; }
  // A week keeps the wording it was answered under, even if the question list changes later.
  qText(week) { return this.meta("q:" + week) || questionFor(week, Number(this.meta("seed"))); }
  setMeta(k, v) { this.sql.exec("INSERT OR REPLACE INTO meta VALUES(?,?)", k, String(v)); }
  objectionable(s) {
    const low = " " + String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
    return this.blocklist.some((w) => low.includes(" " + w + " "));
  }
  nextInk() {
    const used = this.q("SELECT ink FROM members WHERE gone=0").map((r) => r.ink);
    return INKS.find((i) => !used.includes(i)) || INKS[used.length % INKS.length];
  }
  async addMember(name, role) {
    const id = randHex(6), token = randHex(24);
    this.sql.exec("INSERT INTO members VALUES(?,?,?,?,?,?,0)", id, name, this.nextInk(), role, await sha(token), now());
    return { memberId: id, token };
  }
  creds(c) { return { familyId: this.meta("id"), memberId: c.memberId, token: c.token, auth: this.meta("id") + "." + c.memberId + "." + c.token }; }
  publicMember(m) { return { id: m.id, name: m.gone ? "Former member" : m.name, ink: m.ink, role: m.role, joined: m.joined, gone: !!m.gone }; }
  // What this member is allowed to see.
  visible(me, kind, row) {
    if (!row) return false;
    if (row.held && me.role !== "organizer" && row.authorId !== me.id) return false;
    if (this.one("SELECT 1 x FROM blocks WHERE memberId=? AND blockedId=?", me.id, row.authorId)) return false;
    if (this.one("SELECT 1 x FROM hidden WHERE memberId=? AND kind=? AND targetId=?", me.id, kind, row.id)) return false;
    return true;
  }
  throttled(me) {
    const since = now() - 3600000;
    this.sql.exec("DELETE FROM writes WHERE ts < ?", since);
    if (this.one("SELECT COUNT(*) c FROM writes WHERE memberId=?", me.id).c >= LIMITS.writesPerHour) return true;
    this.sql.exec("INSERT INTO writes VALUES(?,?)", me.id, now());
    return false;
  }
  limit(key, envName) { const v = Number(this.env && this.env[envName]); return v > 0 ? v : LIMITS[key]; }
  // Photos per person per minute, across memories and boards.
  tooManyPhotos(me) {
    this.sql.exec("DELETE FROM uploads WHERE ts < ?", now() - 60000);
    if (this.one("SELECT COUNT(*) c FROM uploads WHERE memberId=?", me.id).c >= this.limit("photosPerMinute", "PHOTOS_PER_MINUTE")) return true;
    this.sql.exec("INSERT INTO uploads VALUES(?,?)", me.id, now());
    return false;
  }
  memoryCard(me, m) {
    const photos = this.q("SELECT id, w, h FROM photos WHERE memoryId=? ORDER BY ord", m.id);
    const sides = this.q("SELECT * FROM sides WHERE memoryId=?", m.id).filter((s) => this.visible(me, "side", s));
    return { id: m.id, authorId: m.authorId, title: m.title, year: m.year, month: m.month, day: m.day, story: m.story, created: m.created, edited: m.edited, held: !!m.held, photos,
      sides: sides.length, sideAuthors: [...new Set(sides.map((s) => s.authorId))],
      hearts: this.one("SELECT COUNT(*) c FROM hearts WHERE memoryId=?", m.id).c, hearted: !!this.one("SELECT 1 x FROM hearts WHERE memoryId=? AND memberId=?", m.id, me.id) };
  }

  async fetch(req) {
    const url = new URL(req.url);
    const p = url.pathname, M = req.method;
    this.blocklist = JSON.parse(req.headers.get("x-blocklist") || "[]");
    const dirOps = [];
    const out = (data, status = 200) => json(data, status, dirOps.length ? { "x-directory": JSON.stringify(dirOps) } : {});
    const body = async () => (M === "POST" || M === "PUT" ? await req.json().catch(() => ({})) : {});

    if (p === "/_peek" && M === "GET") return json({ name: this.meta("name") || "", people: this.meta("id") ? this.one("SELECT COUNT(*) c FROM members WHERE gone=0").c : 0 });

    // ---- no member yet
    if (p === "/_init" && M === "POST") {
      if (this.meta("id")) return fail(409, "exists", "This family book already exists.");
      const b = await body();
      const familyName = text(b.familyName, LIMITS.family), name = text(b.name, LIMITS.name);
      if (!familyName || !name) return fail(400, "missing", "Add your name and a name for your family book.");
      if (this.objectionable(familyName + " " + name)) return fail(400, "words", "Choose different wording for the names.");
      this.setMeta("id", b.familyId); this.setMeta("name", familyName); this.setMeta("code", b.code); this.setMeta("created", now());
      // DEMO_QUESTION is a local-only variable (wrangler dev --var) so store screenshots can show a chosen question this week.
      const demo = this.env && this.env.DEMO_QUESTION != null && this.env.DEMO_QUESTION !== "" ? Number(this.env.DEMO_QUESTION) : null;
      this.setMeta("seed", demo == null || !(demo >= 0) ? crypto.getRandomValues(new Uint32Array(1))[0] % 1000 : (((demo - weekIndex(weekKey())) % 60) + 60) % 60);
      return json(this.creds(await this.addMember(name, "organizer")));
    }
    if (!this.meta("id")) return fail(404, "gone", "This family book no longer exists.");
    if (p === "/_join" && M === "POST") {
      const b = await body();
      const name = text(b.name, LIMITS.name);
      if (!name) return fail(400, "missing", "Add your name so your family knows who you are.");
      if (this.objectionable(name)) return fail(400, "words", "Choose a different name.");
      if (this.one("SELECT COUNT(*) c FROM members WHERE gone=0").c >= LIMITS.members) return fail(400, "full", "This family book is full.");
      // A code that gets posted somewhere public cannot flood the book: only so many people can join in an hour.
      if (this.one("SELECT COUNT(*) c FROM members WHERE joined > ?", now() - 3600000).c >= this.limit("joinsPerHour", "JOINS_PER_HOUR")) return fail(429, "slow", "A lot of people joined this family book in the last hour. Try again later, or ask an organizer for a new invite.");
      return json(this.creds(await this.addMember(name, "member")));
    }
    if (p === "/_signin" && M === "POST") {
      const b = await body();
      const m = this.one("SELECT * FROM members WHERE id=? AND gone=0", b.memberId);
      if (!m) return fail(404, "code", "That sign-in code is no longer valid.");
      const token = randHex(24);
      this.sql.exec("UPDATE members SET tokenHash=? WHERE id=?", await sha(token), m.id);
      return json(this.creds({ memberId: m.id, token }));
    }
    if (req.headers.get("x-admin") === "1") return this.admin(p, M, await body(), out, dirOps, url);

    // ---- everything below needs a signed-in member
    const me = this.one("SELECT * FROM members WHERE id=? AND gone=0", req.headers.get("x-member"));
    if (!me || me.tokenHash !== (await sha(req.headers.get("x-token") || ""))) return fail(401, "auth", "Sign in again.");
    const organizer = me.role === "organizer";
    if (M !== "GET" && this.throttled(me)) return fail(429, "slow", "That is a lot at once. Give it a few minutes.");
    const seg = p.split("/").filter(Boolean);

    if (p === "/state" && M === "GET") {
      const week = weekKey();
      const answers = this.q("SELECT * FROM answers WHERE week=?", week).filter((a) => this.visible(me, "answer", a));
      return out({
        family: { id: this.meta("id"), name: this.meta("name"), code: this.meta("code"), created: Number(this.meta("created")) },
        me: this.publicMember(me),
        members: this.q("SELECT * FROM members ORDER BY joined").filter((m) => !m.gone || this.one("SELECT 1 x FROM memories WHERE authorId=? LIMIT 1", m.id)).map((m) => this.publicMember(m)),
        blocked: this.q("SELECT blockedId FROM blocks WHERE memberId=?", me.id).map((r) => r.blockedId),
        question: { week, text: this.qText(week), answers: answers.length, answered: answers.some((a) => a.authorId === me.id) },
        openReports: organizer ? this.one("SELECT COUNT(*) c FROM reports WHERE open=1").c : 0
      });
    }

    // ---- memories
    if (p === "/memories" && M === "GET") {
      const rows = this.q("SELECT * FROM memories ORDER BY year DESC, COALESCE(month,0) DESC, COALESCE(day,0) DESC, created DESC").filter((m) => this.visible(me, "memory", m));
      return out({ memories: rows.map((m) => this.memoryCard(me, m)) });
    }
    if (p === "/memories" && M === "POST") {
      const b = await body();
      const v = this.checkMemory(b);
      if (v.error) return fail(400, "check", v.error);
      const id = randHex(8);
      this.sql.exec("INSERT INTO memories VALUES(?,?,?,?,?,?,?,?,NULL,0)", id, me.id, v.title, v.year, v.month, v.day, v.story, now());
      return out(this.memoryCard(me, this.one("SELECT * FROM memories WHERE id=?", id)));
    }
    if (seg[0] === "memories" && seg[1]) {
      const m = this.one("SELECT * FROM memories WHERE id=?", seg[1]);
      if (!this.visible(me, "memory", m)) return fail(404, "missing", "That memory is not in the book anymore.");
      const mine = m.authorId === me.id;
      if (!seg[2] && M === "GET") {
        const sides = this.q("SELECT * FROM sides WHERE memoryId=? ORDER BY created", m.id).filter((s) => this.visible(me, "side", s)).map((s) => ({ id: s.id, authorId: s.authorId, body: s.body, created: s.created, held: !!s.held }));
        return out({ ...this.memoryCard(me, m), sideList: sides });
      }
      if (!seg[2] && M === "PUT") {
        if (!mine) return fail(403, "owner", "Only the person who added this memory can change it.");
        const v = this.checkMemory(await body());
        if (v.error) return fail(400, "check", v.error);
        this.sql.exec("UPDATE memories SET title=?, year=?, month=?, day=?, story=?, edited=? WHERE id=?", v.title, v.year, v.month, v.day, v.story, now(), m.id);
        return out(this.memoryCard(me, this.one("SELECT * FROM memories WHERE id=?", m.id)));
      }
      if (!seg[2] && M === "DELETE") {
        if (!mine && !organizer) return fail(403, "owner", "Only the person who added this memory, or an organizer, can remove it.");
        this.dropMemory(m.id);
        return out({ ok: true });
      }
      if (seg[2] === "photos" && M === "POST") {
        if (!mine) return fail(403, "owner", "Only the person who added this memory can add photos to it.");
        if (this.one("SELECT COUNT(*) c FROM photos WHERE memoryId=?", m.id).c >= LIMITS.photosPerMemory) return fail(400, "full", "A memory holds up to " + LIMITS.photosPerMemory + " photos.");
        if (this.one("SELECT COUNT(*) c FROM photos").c >= LIMITS.photosPerFamily) return fail(400, "full", "This family book has reached its photo limit.");
        const buf = new Uint8Array(await req.arrayBuffer());
        const bad = await this.notIntact(req, buf);
        if (bad) return bad;
        const tn = Number(req.headers.get("x-thumb-bytes")) || 0;
        const thumb = buf.slice(0, tn), full = buf.slice(tn);
        const isJpeg = (a) => a.length > 3 && a[0] === 0xff && a[1] === 0xd8 && a[2] === 0xff;
        if (!isJpeg(thumb) || !isJpeg(full) || thumb.length > LIMITS.thumbBytes || full.length > LIMITS.photoBytes) return fail(400, "photo", "That photo could not be saved. Try a different one.");
        if (this.tooManyPhotos(me)) return fail(429, "slow", "That is a lot of photos at once. Wait a minute, then add the rest.");
        const id = randHex(8), ord = (this.one("SELECT MAX(ord) o FROM photos WHERE memoryId=?", m.id).o ?? -1) + 1;
        this.sql.exec("INSERT INTO photos VALUES(?,?,?,?,?,?,?,?,?)", id, m.id, me.id, ord, Number(req.headers.get("x-photo-w")) || 0, Number(req.headers.get("x-photo-h")) || 0, full.buffer, thumb.buffer, await shaBytes(full));
        return out({ id, ord });
      }
      if (seg[2] === "sides" && M === "POST") {
        const b = await body(), t = text(b.body, LIMITS.side);
        if (!t) return fail(400, "missing", "Write your side of it first.");
        if (this.objectionable(t)) return fail(400, "words", "Some of that wording is not allowed here. Change it and try again.");
        const id = randHex(8);
        this.sql.exec("INSERT INTO sides VALUES(?,?,?,?,?,0)", id, m.id, me.id, t, now());
        return out({ id });
      }
      if (seg[2] === "heart" && M === "POST") {
        const has = this.one("SELECT 1 x FROM hearts WHERE memoryId=? AND memberId=?", m.id, me.id);
        if (has) this.sql.exec("DELETE FROM hearts WHERE memoryId=? AND memberId=?", m.id, me.id);
        else this.sql.exec("INSERT INTO hearts VALUES(?,?)", m.id, me.id);
        return out({ hearted: !has, hearts: this.one("SELECT COUNT(*) c FROM hearts WHERE memoryId=?", m.id).c });
      }
    }
    if (seg[0] === "photos" && seg[1]) {
      const ph = this.one("SELECT id, memoryId, authorId FROM photos WHERE id=?", seg[1]);
      const m = ph && this.one("SELECT * FROM memories WHERE id=?", ph.memoryId);
      if (!ph || !this.visible(me, "memory", m)) return fail(404, "missing", "That photo is not in the book anymore.");
      if (M === "GET") {
        const col = url.searchParams.get("size") === "thumb" ? "thumb" : "bytes";
        const row = this.one("SELECT " + col + " b FROM photos WHERE id=?", ph.id);
        return new Response(row.b, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable" } });
      }
      if (M === "DELETE") {
        if (ph.authorId !== me.id && !organizer) return fail(403, "owner", "Only the person who added this photo, or an organizer, can remove it.");
        this.sql.exec("DELETE FROM photos WHERE id=?", ph.id);
        return out({ ok: true });
      }
    }
    if (seg[0] === "sides" && seg[1] && M === "DELETE") {
      const s = this.one("SELECT * FROM sides WHERE id=?", seg[1]);
      if (!s) return out({ ok: true });
      if (s.authorId !== me.id && !organizer) return fail(403, "owner", "Only the person who wrote this, or an organizer, can remove it.");
      this.sql.exec("DELETE FROM sides WHERE id=?", s.id);
      return out({ ok: true });
    }

    // ---- bulletin boards: anyone starts one, everyone pins to it, and its starter marking it complete moves it to the archive
    if (p === "/boards" && M === "GET") {
      const all = this.q("SELECT * FROM boards").filter((b) => this.visible(me, "board", b)).map((b) => this.boardCard(me, b));
      return out({ open: all.filter((b) => !b.done).sort((a, b) => b.active - a.active), done: all.filter((b) => b.done).sort((a, b) => b.doneAt - a.doneAt) });
    }
    if (p === "/boards" && M === "POST") {
      const b = await body(), title = text(b.title, LIMITS.board);
      if (!title) return fail(400, "missing", "Give the board a title.");
      if (this.objectionable(title)) return fail(400, "words", "Some of that wording is not allowed here. Change it and try again.");
      if (this.one("SELECT COUNT(*) c FROM boards").c >= LIMITS.boards) return fail(400, "full", "This family book has reached its limit of boards.");
      const id = randHex(8);
      this.sql.exec("INSERT INTO boards VALUES(?,?,?,?,NULL,NULL,0)", id, me.id, title, now());
      return out(this.boardCard(me, this.one("SELECT * FROM boards WHERE id=?", id)));
    }
    if (seg[0] === "boards" && seg[1]) {
      const bd = this.one("SELECT * FROM boards WHERE id=?", seg[1]);
      if (!this.visible(me, "board", bd)) return fail(404, "missing", "That board is not here anymore.");
      const mine = bd.authorId === me.id;
      if (!seg[2] && M === "GET") return out({ ...this.boardCard(me, bd), pinList: this.pinsOf(me, bd.id) });
      if (!seg[2] && M === "PUT") {
        if (!mine) return fail(403, "owner", "Only the person who started this board can rename it.");
        const title = text((await body()).title, LIMITS.board);
        if (!title || this.objectionable(title)) return fail(400, "words", "Choose a different title for the board.");
        this.sql.exec("UPDATE boards SET title=? WHERE id=?", title, bd.id);
        return out({ ok: true });
      }
      if (!seg[2] && M === "DELETE") {
        if (!mine && !organizer) return fail(403, "owner", "Only the person who started this board, or an organizer, can remove it.");
        this.dropBoard(bd.id);
        return out({ ok: true });
      }
      // Finishing a board, or reopening it, belongs to the person who started it. An organizer steps in only once that person has left the family.
      const starterLeft = !this.one("SELECT 1 x FROM members WHERE id=? AND gone=0", bd.authorId), owns = mine || (organizer && starterLeft);
      if (seg[2] === "done" && M === "POST") {
        if (!owns) return fail(403, "owner", "Only the person who started this board can mark it complete.");
        if (!bd.doneAt) this.sql.exec("UPDATE boards SET doneAt=?, doneBy=? WHERE id=?", now(), me.id, bd.id);
        return out({ ok: true });
      }
      if (seg[2] === "reopen" && M === "POST") {
        if (!owns) return fail(403, "owner", "Only the person who started this board can reopen it.");
        this.sql.exec("UPDATE boards SET doneAt=NULL, doneBy=NULL WHERE id=?", bd.id);
        return out({ ok: true });
      }
      if (seg[2] === "pins" && M === "POST") {
        if (bd.doneAt) return fail(400, "done", "This board is complete. It has to be reopened before anything new is pinned.");
        if (this.one("SELECT COUNT(*) c FROM pins WHERE boardId=?", bd.id).c >= LIMITS.pinsPerBoard) return fail(400, "full", "This board is full. Mark it complete and start a new one.");
        const isPhoto = (req.headers.get("content-type") || "").includes("octet-stream");
        let caption, full = null, thumb = null;
        if (isPhoto) {
          if (this.one("SELECT COUNT(*) c FROM photos").c + this.one("SELECT COUNT(*) c FROM pins WHERE bytes IS NOT NULL").c >= LIMITS.photosPerFamily) return fail(400, "full", "This family book has reached its photo limit.");
          const buf = new Uint8Array(await req.arrayBuffer());
          const bad = await this.notIntact(req, buf);
          if (bad) return bad;
          const tn = Number(req.headers.get("x-thumb-bytes")) || 0;
          thumb = buf.slice(0, tn); full = buf.slice(tn);
          const isJpeg = (a) => a.length > 3 && a[0] === 0xff && a[1] === 0xd8 && a[2] === 0xff;
          if (!isJpeg(thumb) || !isJpeg(full) || thumb.length > LIMITS.thumbBytes || full.length > LIMITS.photoBytes) return fail(400, "photo", "That photo could not be saved. Try a different one.");
          try { caption = text(decodeURIComponent(req.headers.get("x-caption") || ""), LIMITS.caption); } catch (e) { caption = ""; }
          if (this.objectionable(caption)) return fail(400, "words", "Some of that wording is not allowed here. Change it and try again.");
          if (this.tooManyPhotos(me)) return fail(429, "slow", "That is a lot of photos at once. Wait a minute, then add the rest.");
        } else caption = text((await body()).caption, LIMITS.caption);
        if (!isPhoto && !caption) return fail(400, "missing", "Choose a photo or write a note to pin.");
        if (this.objectionable(caption)) return fail(400, "words", "Some of that wording is not allowed here. Change it and try again.");
        const id = randHex(8);
        this.sql.exec("INSERT INTO pins VALUES(?,?,?,?,?,?,?,?,?,0,?)", id, bd.id, me.id, caption, Number(req.headers.get("x-photo-w")) || 0, Number(req.headers.get("x-photo-h")) || 0, full ? full.buffer : null, thumb ? thumb.buffer : null, now(), full ? await shaBytes(full) : null);
        return out({ id });
      }
    }
    if (seg[0] === "pins" && seg[1]) {
      const pin = this.pinRow(seg[1]);
      const bd = pin && this.one("SELECT * FROM boards WHERE id=?", pin.boardId);
      if (!pin || !this.visible(me, "board", bd) || !this.visible(me, "pin", pin)) return fail(404, "missing", "That pin is not on the board anymore.");
      if (seg[2] === "photo" && M === "GET") {
        const col = url.searchParams.get("size") === "thumb" ? "thumb" : "bytes";
        const row = this.one("SELECT " + col + " b FROM pins WHERE id=?", pin.id);
        if (!row.b) return fail(404, "missing", "That pin has no photo.");
        return new Response(row.b, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable" } });
      }
      if (seg[2] === "heart" && M === "POST") {
        const has = this.one("SELECT 1 x FROM pinhearts WHERE pinId=? AND memberId=?", pin.id, me.id);
        if (has) this.sql.exec("DELETE FROM pinhearts WHERE pinId=? AND memberId=?", pin.id, me.id);
        else this.sql.exec("INSERT INTO pinhearts VALUES(?,?)", pin.id, me.id);
        return out({ hearted: !has, hearts: this.one("SELECT COUNT(*) c FROM pinhearts WHERE pinId=?", pin.id).c });
      }
      if (!seg[2] && M === "DELETE") {
        if (pin.authorId !== me.id && !organizer) return fail(403, "owner", "Only the person who pinned this, or an organizer, can take it down.");
        this.sql.exec("DELETE FROM pins WHERE id=?", pin.id); this.sweepHearts();
        return out({ ok: true });
      }
    }

    // ---- family favorites: the most-hearted picture of the week, month and year (or of the one before, until this one has a winner)
    if (p === "/favorites" && M === "GET") {
      const t = now(), d = new Date(t), y = d.getUTCFullYear(), mo = d.getUTCMonth(), DAY = 86400000;
      const w0 = Date.UTC(y, mo, d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      const spans = { week: [w0, w0 - 7 * DAY], month: [Date.UTC(y, mo, 1), Date.UTC(y, mo - 1, 1)], year: [Date.UTC(y, 0, 1), Date.UTC(y - 1, 0, 1)] };
      const res = {};
      for (const k of Object.keys(spans)) {
        const cur = this.favoriteBetween(me, spans[k][0], t + 1);
        const prev = cur ? null : this.favoriteBetween(me, spans[k][1], spans[k][0]);
        res[k] = cur ? { when: "this", item: cur } : prev ? { when: "last", item: prev } : null;
      }
      return out(res);
    }

    // ---- weekly question
    if (p === "/question" && M === "GET") {
      const week = /^\d{4}-W\d{2}$/.test(url.searchParams.get("week") || "") ? url.searchParams.get("week") : weekKey();
      if (weekIndex(week) > weekIndex(weekKey())) return fail(404, "missing", "That week has not started yet.");
      const answers = this.q("SELECT * FROM answers WHERE week=? ORDER BY created", week).filter((a) => this.visible(me, "answer", a)).map((a) => ({ id: a.id, authorId: a.authorId, body: a.body, created: a.created, held: !!a.held }));
      return out({ week, text: this.qText(week), current: week === weekKey(), answers });
    }
    if (p === "/questions" && M === "GET") {
      const seed = Number(this.meta("seed"));
      const weeks = this.q("SELECT week, COUNT(*) c FROM answers WHERE held=0 GROUP BY week ORDER BY week DESC");
      return out({ weeks: weeks.map((w) => ({ week: w.week, text: this.qText(w.week), answers: w.c })) });
    }
    if (p === "/question/answer" && M === "POST") {
      const b = await body(), t = text(b.body, LIMITS.answer), week = weekKey();
      if (!t) return fail(400, "missing", "Write your answer first.");
      if (this.objectionable(t)) return fail(400, "words", "Some of that wording is not allowed here. Change it and try again.");
      if (!this.meta("q:" + week)) this.setMeta("q:" + week, this.qText(week));
      const prior = this.one("SELECT id FROM answers WHERE week=? AND authorId=?", week, me.id);
      if (prior) this.sql.exec("UPDATE answers SET body=?, created=? WHERE id=?", t, now(), prior.id);
      else this.sql.exec("INSERT INTO answers VALUES(?,?,?,?,?,0)", randHex(8), week, me.id, t, now());
      return out({ ok: true });
    }
    if (seg[0] === "answers" && seg[1] && M === "DELETE") {
      const a = this.one("SELECT * FROM answers WHERE id=?", seg[1]);
      if (a && a.authorId !== me.id && !organizer) return fail(403, "owner", "Only the person who wrote this, or an organizer, can remove it.");
      if (a) this.sql.exec("DELETE FROM answers WHERE id=?", a.id);
      return out({ ok: true });
    }

    // ---- safety: report, hide, block
    if (p === "/report" && M === "POST") {
      const b = await body();
      const kind = ["memory", "side", "answer", "member", "board", "pin"].includes(b.kind) ? b.kind : null;
      const table = TABLES[kind];
      const target = kind && this.rowOf(kind, String(b.targetId));
      if (!target) return fail(400, "missing", "That item is no longer here.");
      const id = randHex(8);
      this.sql.exec("INSERT INTO reports VALUES(?,?,?,?,?,?,?,1,NULL)", id, me.id, kind, target.id, text(b.reason, 60) || "other", text(b.note, LIMITS.note), now());
      if (kind !== "member") {
        this.sql.exec("INSERT OR IGNORE INTO hidden VALUES(?,?,?)", me.id, kind, target.id);
        // An organizer's report, or a second person's, holds the item for everyone until it is reviewed.
        const n = this.one("SELECT COUNT(DISTINCT reporterId) c FROM reports WHERE kind=? AND targetId=? AND open=1", kind, target.id).c;
        if (organizer || n >= 2) this.sql.exec("UPDATE " + table + " SET held=1 WHERE id=?", target.id);
      }
      dirOps.push({ op: "report", familyId: this.meta("id"), reportId: id, open: true });
      return out({ ok: true, id });
    }
    if (p === "/block" && M === "POST") {
      const b = await body();
      if (b.memberId === me.id || !this.one("SELECT 1 x FROM members WHERE id=?", String(b.memberId))) return fail(400, "missing", "That person is not in this family book.");
      this.sql.exec("INSERT OR IGNORE INTO blocks VALUES(?,?)", me.id, String(b.memberId));
      return out({ ok: true });
    }
    if (seg[0] === "block" && seg[1] && M === "DELETE") {
      this.sql.exec("DELETE FROM blocks WHERE memberId=? AND blockedId=?", me.id, seg[1]);
      return out({ ok: true });
    }
    if (p === "/reports" && M === "GET") {
      if (!organizer) return fail(403, "organizer", "Only an organizer can review reports.");
      return out({ reports: this.q("SELECT * FROM reports WHERE open=1 ORDER BY created").map((r) => this.reportView(r)) });
    }
    if (seg[0] === "reports" && seg[2] === "resolve" && M === "POST") {
      if (!organizer) return fail(403, "organizer", "Only an organizer can review reports.");
      const b = await body();
      const done = this.resolve(seg[1], b.action === "remove" ? "remove" : "keep", dirOps);
      return done ? out({ ok: true }) : fail(404, "missing", "That report was already handled.");
    }

    // ---- family and profile
    if (p === "/me" && M === "PUT") {
      const b = await body(), name = text(b.name, LIMITS.name) || me.name, ink = INKS.includes(b.ink) ? b.ink : me.ink;
      if (this.objectionable(name)) return fail(400, "words", "Choose a different name.");
      this.sql.exec("UPDATE members SET name=?, ink=? WHERE id=?", name, ink, me.id);
      return out({ ok: true });
    }
    if (p === "/family" && M === "PUT") {
      if (!organizer) return fail(403, "organizer", "Only an organizer can rename the family book.");
      const b = await body(), name = text(b.name, LIMITS.family);
      if (!name || this.objectionable(name)) return fail(400, "words", "Choose a different name for the family book.");
      this.setMeta("name", name);
      return out({ ok: true });
    }
    if (p === "/invite/new" && M === "POST") {
      if (!organizer) return fail(403, "organizer", "Only an organizer can change the invite code.");
      const code = randCode();
      dirOps.push({ op: "unregister", code: this.meta("code") }, { op: "register", code, familyId: this.meta("id"), kind: "invite" });
      this.setMeta("code", code);
      return out({ code });
    }
    if (p === "/login-code" && M === "POST") {
      const b = await body(), target = b.memberId && b.memberId !== me.id ? this.one("SELECT * FROM members WHERE id=? AND gone=0", String(b.memberId)) : me;
      if (!target) return fail(404, "missing", "That person is not in this family book.");
      if (target.id !== me.id && !organizer) return fail(403, "organizer", "Only an organizer can make a sign-in code for someone else.");
      const code = randCode();
      dirOps.push({ op: "register", code, familyId: this.meta("id"), kind: "login", memberId: target.id, expires: now() + 48 * 3600000 });
      return out({ code, name: target.name, hours: 48 });
    }
    // ---- one person's pages: every photo, memory and word a member has added that this viewer may see
    if (seg[0] === "members" && seg[1] && seg[2] === "added" && M === "GET") {
      const who = this.one("SELECT * FROM members WHERE id=?", seg[1]);
      if (!who) return fail(404, "missing", "That person is not in this family book.");
      const res = { member: this.publicMember(who), photos: [], memories: [], words: [] };
      if (this.one("SELECT 1 x FROM blocks WHERE memberId=? AND blockedId=?", me.id, who.id)) return out({ ...res, blocked: true });
      const mems = new Map(this.q("SELECT * FROM memories").filter((m) => this.visible(me, "memory", m)).map((m) => [m.id, m]));
      const boards = new Map(this.q("SELECT * FROM boards").filter((b) => this.visible(me, "board", b)).map((b) => [b.id, b]));
      for (const ph of this.q("SELECT id, memoryId FROM photos WHERE authorId=? ORDER BY ord", who.id)) {
        const m = mems.get(ph.memoryId); if (m) res.photos.push({ photo: ph.id, kind: "memory", openId: m.id, title: m.title, created: m.created });
      }
      for (const x of this.q("SELECT id, boardId, authorId, caption, created, held, (bytes IS NOT NULL) hasPhoto FROM pins WHERE authorId=?", who.id)) {
        const bd = boards.get(x.boardId); if (!bd || !this.visible(me, "pin", x)) continue;
        if (x.hasPhoto) res.photos.push({ photo: "pin:" + x.id, kind: "board", openId: bd.id, title: x.caption || bd.title, created: x.created });
        else res.words.push({ kind: "note", id: x.id, openId: bd.id, where: bd.title, body: x.caption, created: x.created });
      }
      for (const sd of this.q("SELECT * FROM sides WHERE authorId=?", who.id)) {
        const m = mems.get(sd.memoryId); if (m && this.visible(me, "side", sd)) res.words.push({ kind: "side", id: sd.id, openId: m.id, where: m.title, body: sd.body, created: sd.created });
      }
      for (const a of this.q("SELECT * FROM answers WHERE authorId=?", who.id)) {
        if (this.visible(me, "answer", a)) res.words.push({ kind: "answer", id: a.id, openId: a.week, where: this.qText(a.week), body: a.body, created: a.created });
      }
      const newest = (a, b) => b.created - a.created;
      res.photos.sort(newest); res.words.sort(newest);
      res.photos = res.photos.slice(0, 400); res.words = res.words.slice(0, 300);
      res.memories = [...mems.values()].filter((m) => m.authorId === who.id).sort(newest).slice(0, 300).map((m) => this.memoryCard(me, m));
      return out(res);
    }
    if (seg[0] === "members" && seg[1] && M === "POST") {
      if (!organizer) return fail(403, "organizer", "Only an organizer can do that.");
      const t = this.one("SELECT * FROM members WHERE id=? AND gone=0", seg[1]);
      if (!t || t.id === me.id) return fail(400, "missing", "Choose another family member.");
      if (seg[2] === "remove") {
        const b = await body();
        if (b.removeContent) this.dropEverythingBy(t.id);
        this.sql.exec("UPDATE members SET gone=1, tokenHash='' WHERE id=?", t.id);
        return out({ ok: true });
      }
      if (seg[2] === "organizer") { this.sql.exec("UPDATE members SET role=? WHERE id=?", t.role === "organizer" ? "member" : "organizer", t.id); return out({ ok: true }); }
    }
    if (p === "/export" && M === "GET") {
      const name = (id) => { const m = this.one("SELECT name, gone FROM members WHERE id=?", id); return m ? (m.gone ? "Former member" : m.name) : ""; };
      const seed = Number(this.meta("seed"));
      return out({
        family: this.meta("name"), exported: new Date().toISOString(),
        memories: this.q("SELECT * FROM memories ORDER BY year, month, day").filter((m) => this.visible(me, "memory", m)).map((m) => ({ title: m.title, year: m.year, month: m.month, day: m.day, story: m.story, addedBy: name(m.authorId), photos: this.q("SELECT id FROM photos WHERE memoryId=? ORDER BY ord", m.id).map((x) => x.id),
          sides: this.q("SELECT * FROM sides WHERE memoryId=? ORDER BY created", m.id).filter((s) => this.visible(me, "side", s)).map((s) => ({ by: name(s.authorId), text: s.body })) })),
        boards: this.q("SELECT * FROM boards ORDER BY created").filter((b) => this.visible(me, "board", b)).map((b) => ({ title: b.title, startedBy: name(b.authorId), completed: b.doneAt ? new Date(b.doneAt).toISOString() : null, pins: this.pinsOf(me, b.id).map((x) => ({ by: name(x.authorId), caption: x.caption, photo: x.hasPhoto ? x.id : null })) })),
        questions: this.q("SELECT * FROM answers ORDER BY week, created").filter((a) => this.visible(me, "answer", a)).map((a) => ({ week: a.week, question: this.qText(a.week), by: name(a.authorId), answer: a.body }))
      });
    }
    if (p === "/me" && M === "DELETE") {
      // Deleting the account removes the profile and, unless the member asks to leave it, everything they added.
      const keep = url.searchParams.get("keep") === "1";
      if (!keep) this.dropEverythingBy(me.id);
      this.sql.exec("DELETE FROM hearts WHERE memberId=?", me.id);
      this.sql.exec("DELETE FROM pinhearts WHERE memberId=?", me.id);
      this.sql.exec("DELETE FROM blocks WHERE memberId=? OR blockedId=?", me.id, me.id);
      this.sql.exec("DELETE FROM hidden WHERE memberId=?", me.id);
      this.sql.exec("DELETE FROM writes WHERE memberId=?", me.id);
      this.sql.exec("DELETE FROM uploads WHERE memberId=?", me.id);
      this.sql.exec("UPDATE reports SET reporterId='' WHERE reporterId=?", me.id);
      if (keep) this.sql.exec("UPDATE members SET gone=1, name='', tokenHash='' WHERE id=?", me.id);
      else this.sql.exec("DELETE FROM members WHERE id=?", me.id);
      const left = this.q("SELECT * FROM members WHERE gone=0 ORDER BY joined");
      if (!left.length) {
        dirOps.push({ op: "forget", familyId: this.meta("id") });
        const res = out({ ok: true, familyDeleted: true });
        await this.ctx.storage.deleteAll();
        this.ensure();
        return res;
      }
      if (!left.some((m) => m.role === "organizer")) this.sql.exec("UPDATE members SET role='organizer' WHERE id=?", left[0].id);
      return out({ ok: true });
    }
    return fail(404, "missing", "Not found.");
  }

  checkMemory(b) {
    const title = text(b.title, LIMITS.title), story = text(b.story, LIMITS.story);
    const year = Math.floor(Number(b.year)), month = b.month ? Math.floor(Number(b.month)) : null, day = month && b.day ? Math.floor(Number(b.day)) : null;
    if (!title) return { error: "Give this memory a title." };
    if (!(year >= 1850 && year <= new Date().getUTCFullYear() + 1)) return { error: "Choose the year this happened." };
    if (month && !(month >= 1 && month <= 12)) return { error: "Choose a month from the list." };
    if (day && !(day >= 1 && day <= 31)) return { error: "Choose a day from the list." };
    if (this.objectionable(title + " " + story)) return { error: "Some of that wording is not allowed here. Change it and try again." };
    return { title, story, year, month, day };
  }
  rowOf(kind, id) {
    if (kind === "pin") return this.pinRow(id);
    return TABLES[kind] ? this.one("SELECT * FROM " + TABLES[kind] + " WHERE id=?", id) : null;
  }
  pinRow(id) { return this.one("SELECT id, boardId, authorId, caption, w, h, created, held, (bytes IS NOT NULL) hasPhoto FROM pins WHERE id=?", id); }
  pinsOf(me, boardId) {
    return this.q("SELECT id, boardId, authorId, caption, w, h, created, held, (bytes IS NOT NULL) hasPhoto FROM pins WHERE boardId=? ORDER BY created", boardId)
      .filter((x) => this.visible(me, "pin", x)).map((x) => ({ id: x.id, authorId: x.authorId, caption: x.caption, w: x.w, h: x.h, created: x.created, held: !!x.held, hasPhoto: !!x.hasPhoto,
        hearts: this.one("SELECT COUNT(*) c FROM pinhearts WHERE pinId=?", x.id).c, hearted: !!this.one("SELECT 1 x FROM pinhearts WHERE pinId=? AND memberId=?", x.id, me.id) }));
  }
  boardCard(me, b) {
    const pins = this.pinsOf(me, b.id);
    return { id: b.id, authorId: b.authorId, title: b.title, created: b.created, done: !!b.doneAt, doneAt: b.doneAt, doneBy: b.doneBy, held: !!b.held, pins: pins.length,
      preview: pins.filter((x) => x.hasPhoto).slice(-3).reverse().map((x) => x.id), authors: [...new Set(pins.map((x) => x.authorId))], active: pins.length ? pins[pins.length - 1].created : b.created };
  }
  dropBoard(id) { this.sql.exec("DELETE FROM pins WHERE boardId=?", id); this.sql.exec("DELETE FROM boards WHERE id=?", id); this.sweepHearts(); }
  sweepHearts() { this.sql.exec("DELETE FROM pinhearts WHERE pinId NOT IN (SELECT id FROM pins)"); }
  // The body must match the checksum the phone computed before sending, or nothing is saved.
  async notIntact(req, buf) {
    const want = (req.headers.get("x-sha256") || "").toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(want) || want !== (await shaBytes(buf))) return fail(400, "intact", "The photo did not arrive in one piece. Nothing was saved. Try again.");
    return null;
  }
  // Recomputes every stored photo's checksum. Used by the developer check to prove nothing has changed since upload.
  async verifyAll() {
    const bad = []; let checked = 0;
    for (const [table, kind] of [["photos", "photo"], ["pins", "pin"]]) {
      for (const r of this.q("SELECT id FROM " + table + " WHERE bytes IS NOT NULL")) {
        const row = this.one("SELECT bytes b, sha FROM " + table + " WHERE id=?", r.id);
        checked++;
        if (!row.sha || row.sha !== (await shaBytes(new Uint8Array(row.b)))) bad.push({ kind, id: r.id });
      }
    }
    return { checked, bad };
  }
  // The family's most-hearted picture in a stretch of time: a memory's first photo or a pinned photo.
  favoriteBetween(me, from, to) {
    let best = null;
    const better = (c) => { if (c.hearts > 0 && (!best || c.hearts > best.hearts || (c.hearts === best.hearts && c.created > best.created))) best = c; };
    for (const m of this.q("SELECT * FROM memories WHERE created >= ? AND created < ?", from, to)) {
      if (!this.visible(me, "memory", m)) continue;
      const ph = this.one("SELECT id FROM photos WHERE memoryId=? ORDER BY ord LIMIT 1", m.id);
      if (ph) better({ kind: "memory", id: m.id, photo: ph.id, title: m.title, authorId: m.authorId, created: m.created, hearts: this.one("SELECT COUNT(*) c FROM hearts WHERE memoryId=?", m.id).c });
    }
    for (const x of this.q("SELECT id, boardId, authorId, caption, created, held FROM pins WHERE created >= ? AND created < ? AND bytes IS NOT NULL", from, to)) {
      const bd = this.one("SELECT * FROM boards WHERE id=?", x.boardId);
      if (!this.visible(me, "board", bd) || !this.visible(me, "pin", x)) continue;
      better({ kind: "pin", id: x.id, photo: "pin:" + x.id, title: x.caption || bd.title, boardId: bd.id, boardTitle: bd.title, authorId: x.authorId, created: x.created, hearts: this.one("SELECT COUNT(*) c FROM pinhearts WHERE pinId=?", x.id).c });
    }
    return best;
  }
  // Everything a member added. A board they started stays only if other people pinned to it.
  dropEverythingBy(id) {
    for (const m of this.q("SELECT id FROM memories WHERE authorId=?", id)) this.dropMemory(m.id);
    this.sql.exec("DELETE FROM photos WHERE authorId=?", id);
    this.sql.exec("DELETE FROM sides WHERE authorId=?", id);
    this.sql.exec("DELETE FROM answers WHERE authorId=?", id);
    this.sql.exec("DELETE FROM pins WHERE authorId=?", id); this.sweepHearts();
    for (const b of this.q("SELECT id FROM boards WHERE authorId=?", id)) if (!this.one("SELECT COUNT(*) c FROM pins WHERE boardId=?", b.id).c) this.dropBoard(b.id);
  }
  dropMemory(id) {
    this.sql.exec("DELETE FROM photos WHERE memoryId=?", id);
    this.sql.exec("DELETE FROM sides WHERE memoryId=?", id);
    this.sql.exec("DELETE FROM hearts WHERE memoryId=?", id);
    this.sql.exec("DELETE FROM memories WHERE id=?", id);
  }
  reportView(r) {
    const t = this.rowOf(r.kind, r.targetId);
    const who = (id) => { const m = this.one("SELECT name FROM members WHERE id=?", id); return m ? m.name : ""; };
    return { id: r.id, kind: r.kind, targetId: r.targetId, reason: r.reason, note: r.note, created: r.created, reporter: who(r.reporterId),
      preview: t ? (r.kind === "member" ? t.name : (t.title ? t.title + ". " : "") + (t.story || t.body || t.caption || (r.kind === "pin" ? "A photo with no caption" : ""))).slice(0, 400) : "(already removed)", author: t ? who(r.kind === "member" ? t.id : t.authorId) : "",
      memoryId: r.kind === "memory" ? r.targetId : t && t.memoryId ? t.memoryId : null,
      boardId: r.kind === "board" ? r.targetId : t && t.boardId ? t.boardId : null, pinPhoto: r.kind === "pin" && t && t.hasPhoto ? r.targetId : null };
  }
  resolve(reportId, action, dirOps) {
    const r = this.one("SELECT * FROM reports WHERE id=? AND open=1", reportId);
    if (!r) return false;
    const table = r.kind === "member" ? null : TABLES[r.kind];
    if (table) {
      if (action === "remove") { if (r.kind === "memory") this.dropMemory(r.targetId); else if (r.kind === "board") this.dropBoard(r.targetId); else this.sql.exec("DELETE FROM " + table + " WHERE id=?", r.targetId); }
      else this.sql.exec("UPDATE " + table + " SET held=0 WHERE id=?", r.targetId);
    } else if (action === "remove") this.sql.exec("UPDATE members SET gone=1, tokenHash='' WHERE id=? AND role!='organizer'", r.targetId);
    for (const x of this.q("SELECT id FROM reports WHERE kind=? AND targetId=? AND open=1", r.kind, r.targetId)) {
      this.sql.exec("UPDATE reports SET open=0, outcome=? WHERE id=?", action, x.id);
      dirOps.push({ op: "report", familyId: this.meta("id"), reportId: x.id, open: false });
    }
    return true;
  }
  // What the admin app shows for one open report: the organizer's view plus whether the item is on hold and how many pictures there are to look at.
  adminThumbIds(r) {
    if (r.kind === "memory") return this.q("SELECT id FROM photos WHERE memoryId=? ORDER BY ord LIMIT 8", r.targetId).map((x) => ["photo", x.id]);
    if (r.kind === "pin") return this.q("SELECT id FROM pins WHERE id=? AND bytes IS NOT NULL", r.targetId).map((x) => ["pin", x.id]);
    if (r.kind === "board") return this.q("SELECT id FROM pins WHERE boardId=? AND bytes IS NOT NULL ORDER BY created LIMIT 8", r.targetId).map((x) => ["pin", x.id]);
    return [];
  }
  adminReportView(r) {
    const t = this.rowOf(r.kind, r.targetId);
    return { ...this.reportView(r), familyId: this.meta("id"), family: this.meta("name"), held: !!(t && t.held), holdable: r.kind !== "member" && !!t, gone: !t,
      heldHere: this.meta("adminhold:" + r.kind + ":" + r.targetId) === "1", photos: this.adminThumbIds(r).length,
      sameTarget: this.one("SELECT COUNT(*) c FROM reports WHERE kind=? AND targetId=? AND open=1", r.kind, r.targetId).c };
  }
  // Developer review, reached only with the ADMIN_KEY secret (the hub sends it; see hub/).
  async admin(p, M, b, out, dirOps, url) {
    if (!this.meta("id")) return fail(404, "missing", "Not found.");
    const openReport = (id) => this.one("SELECT * FROM reports WHERE id=? AND open=1", String(id));
    if (p === "/_admin-reports") return out({ family: this.meta("name"), reports: this.q("SELECT * FROM reports WHERE open=1 ORDER BY created").map((r) => this.adminReportView(r)) });
    if (p === "/_admin-verify") return out(await this.verifyAll());
    if (p === "/_admin-resolve" && M === "POST") {
      const r = openReport(b.reportId);
      if (r) this.sql.exec("DELETE FROM meta WHERE k=?", "adminhold:" + r.kind + ":" + r.targetId);
      return this.resolve(String(b.reportId), b.action === "remove" ? "remove" : "keep", dirOps) ? out({ ok: true }) : fail(404, "missing", "Already handled.");
    }
    // A hold hides the item from the family until the report is decided. Nothing is deleted, and a hold placed from the admin app can be lifted from it.
    if (p === "/_admin-hold" && M === "POST") {
      const r = openReport(b.reportId);
      if (!r) return fail(404, "missing", "Already handled.");
      const t = r.kind === "member" ? null : this.rowOf(r.kind, r.targetId);
      if (!t) return fail(400, "hold", "This report has nothing that can be put on hold.");
      const mark = "adminhold:" + r.kind + ":" + r.targetId;
      if (b.held) { if (!t.held) { this.sql.exec("UPDATE " + TABLES[r.kind] + " SET held=1 WHERE id=?", t.id); this.setMeta(mark, 1); } }
      else {
        if (t.held && this.meta(mark) !== "1" && !b.decided) return fail(403, "family-hold", "The family put this on hold. It stays held until the report is decided.");
        this.sql.exec("UPDATE " + TABLES[r.kind] + " SET held=0 WHERE id=?", t.id); this.sql.exec("DELETE FROM meta WHERE k=?", mark);
      }
      return out({ ok: true, held: !!b.held });
    }
    if (p === "/_admin-thumb") {
      const r = openReport(url.searchParams.get("reportId"));
      const pick = r ? this.adminThumbIds(r)[Number(url.searchParams.get("n")) || 0] : null;
      const row = pick ? this.one("SELECT thumb b FROM " + (pick[0] === "photo" ? "photos" : "pins") + " WHERE id=?", pick[1]) : null;
      if (!row || !row.b) return fail(404, "missing", "Not found.");
      return new Response(row.b, { headers: { "content-type": "image/jpeg", "cache-control": "private, no-store" } });
    }
    // Totals only. The admin app never lists what a family wrote or shows its pictures, apart from items under an open report.
    if (p === "/_admin-stats") {
      const c = (q) => this.one(q).c || 0;
      return out({ familyId: this.meta("id"), family: this.meta("name"), created: Number(this.meta("created")) || 0,
        members: c("SELECT COUNT(*) c FROM members WHERE gone=0"), memories: c("SELECT COUNT(*) c FROM memories"), boards: c("SELECT COUNT(*) c FROM boards"),
        photos: c("SELECT COUNT(*) c FROM photos") + c("SELECT COUNT(*) c FROM pins WHERE bytes IS NOT NULL"),
        bytes: c("SELECT COALESCE(SUM(LENGTH(bytes) + LENGTH(thumb)), 0) c FROM photos") + c("SELECT COALESCE(SUM(LENGTH(bytes) + LENGTH(thumb)), 0) c FROM pins WHERE bytes IS NOT NULL"),
        openReports: c("SELECT COUNT(*) c FROM reports WHERE open=1"),
        lastActive: Math.max(c("SELECT MAX(created) c FROM memories"), c("SELECT MAX(created) c FROM sides"), c("SELECT MAX(created) c FROM answers"), c("SELECT MAX(created) c FROM pins"), Number(this.meta("created")) || 0) });
    }
    return fail(404, "missing", "Not found.");
  }
}
