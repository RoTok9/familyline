// The hub: one private window for looking after every app we build.
// It serves its own pages, keeps the sign-in, and passes requests on to each app's admin API
// with that app's key. The keys live here as secrets and never reach the browser.
//
// Adding an app: give it an entry in APPS with a `call` that reaches its admin API, list the
// operations the hub may pass on in its `ops`, and add its screens in ui/hub.js.
import { DurableObject } from "cloudflare:workers";
import { ASSETS } from "./assets.js";

const SESSION_DAYS = 90;
const now = () => Date.now();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s))));
const same = async (a, b) => !!a && !!b && (await sha(a)) === (await sha(b));
const text = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const FID = /^[0-9a-f]{32}$/, RID = /^[0-9a-f]{8,32}$/;

const SECURITY = {
  "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow",
  "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });
const fail = (status, error, message) => json({ error, message }, status);

// ------------------------------------------------------- App Store Connect
// Apple's API takes a short-lived token signed with the team's API key. The key is a hub secret; nothing here sends it anywhere but Apple.
const ASC_ID = /^[0-9a-zA-Z-]{6,64}$/, EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[a-zA-Z]{2,24}$/;
const b64u = (x) => btoa(typeof x === "string" ? x : String.fromCharCode(...new Uint8Array(x))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
let ascJwt = null, ascCache = new Map();
const ascReady = (env) => !!(env.ASC_KEY_ID && env.ASC_ISSUER_ID && env.ASC_KEY_P8);
async function ascToken(env) {
  const kid = String(env.ASC_KEY_ID).trim(), t = Math.floor(now() / 1000);
  if (ascJwt && ascJwt.kid === kid && ascJwt.exp - 120 > t) return ascJwt.jwt;
  const der = Uint8Array.from(atob(String(env.ASC_KEY_P8).replace(/-----[A-Z ]+-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64u(JSON.stringify({ alg: "ES256", kid, typ: "JWT" })), body = b64u(JSON.stringify({ iss: String(env.ASC_ISSUER_ID).trim(), iat: t, exp: t + 900, aud: "appstoreconnect-v1" }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head + "." + body));
  ascJwt = { kid, exp: t + 900, jwt: head + "." + body + "." + b64u(sig) };
  return ascJwt.jwt;
}
async function asc(env, method, path, body) {
  const r = await fetch((env.ASC_API_URL || "https://api.appstoreconnect.apple.com") + path, { method, headers: { authorization: "Bearer " + (await ascToken(env)), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error((data.errors && data.errors[0] && (data.errors[0].detail || data.errors[0].title)) || "Apple answered " + r.status); e.status = r.status; throw e; }
  return data;
}
// One tidy picture of an app at Apple: the App Store version, recent builds, and who is testing.
async function ascSummary(env, appId, maxAge) {
  const hit = ascCache.get(appId);
  if (hit && now() - hit.at < maxAge) return hit.data;
  const [versions, builds, groups] = await Promise.all([
    asc(env, "GET", `/v1/apps/${appId}/appStoreVersions?limit=3&include=build`),
    asc(env, "GET", `/v1/builds?filter[app]=${appId}&sort=-uploadedDate&limit=8&include=buildBetaDetail,betaAppReviewSubmission`),
    asc(env, "GET", `/v1/apps/${appId}/betaGroups?limit=20`)
  ]);
  const inc = (res, type, id) => (res.included || []).find((x) => x.type === type && x.id === id);
  const rel = (item, name) => (item.relationships && item.relationships[name] && item.relationships[name].data) || null;
  const v = (versions.data || [])[0];
  const vb = v && rel(v, "build") ? inc(versions, "builds", rel(v, "build").id) : null;
  const version = v ? { id: v.id, number: v.attributes.versionString, state: v.attributes.appVersionState || v.attributes.appStoreState || "", release: v.attributes.releaseType || "", buildId: vb ? vb.id : null, build: vb ? vb.attributes.version : null } : null;
  const list = (builds.data || []).map((b) => {
    const d = rel(b, "buildBetaDetail") ? inc(builds, "buildBetaDetails", rel(b, "buildBetaDetail").id) : null, s = rel(b, "betaAppReviewSubmission") ? inc(builds, "betaAppReviewSubmissions", rel(b, "betaAppReviewSubmission").id) : null;
    return { id: b.id, number: b.attributes.version, uploaded: Date.parse(b.attributes.uploadedDate) || 0, processing: b.attributes.processingState || "", expired: !!b.attributes.expired,
      internal: d ? d.attributes.internalBuildState || "" : "", external: d ? d.attributes.externalBuildState || "" : "", review: s ? s.attributes.betaReviewState || "" : "" };
  });
  const testers = await Promise.all((groups.data || []).map((g) => asc(env, "GET", `/v1/betaGroups/${g.id}/betaTesters?limit=50`).catch(() => ({ data: [] }))));
  const data = { at: now(), version, builds: list, groups: (groups.data || []).map((g, i) => ({ id: g.id, name: g.attributes.name, internal: !!g.attributes.isInternalGroup,
    testers: (testers[i].data || []).map((t) => ({ email: t.attributes.email || "", name: [t.attributes.firstName, t.attributes.lastName].filter(Boolean).join(" "), state: t.attributes.state || "" })) })) };
  ascCache.set(appId, { at: now(), data });
  return data;
}
// Anything at Apple that is waiting on the developer: a rejected version, or the newest submitted build rejected in beta review.
function ascNeeds(sum) {
  const out = [];
  if (sum.version && /REJECTED|INVALID_BINARY/.test(sum.version.state)) out.push("Apple sent version " + sum.version.number + " back");
  for (const b of sum.builds) {
    if (b.external === "BETA_REJECTED" || b.review === "REJECTED") { out.push("Apple rejected build " + b.number + " in beta review"); break; }
    if (["IN_BETA_TESTING", "BETA_APPROVED", "READY_FOR_BETA_TESTING", "WAITING_FOR_BETA_REVIEW", "IN_BETA_REVIEW"].includes(b.external) || b.review) break;
  }
  return out;
}

// ------------------------------------------------------------------ the apps
const APPS = {
  familyline: {
    name: "Family Line", what: "Family memories app", appleId: "6846268507",
    call(env, path, init = {}) {
      const headers = { ...(init.headers || {}), "x-admin-key": env.FAMILYLINE_ADMIN_KEY || "" };
      // In production the hub reaches the Family Line server through a service binding. FAMILYLINE_URL is for local runs.
      if (env.FAMILYLINE_URL) return fetch(env.FAMILYLINE_URL + path, { ...init, headers });
      return env.FAMILYLINE.fetch(new Request("https://familyline" + path, { ...init, headers }));
    },
    async up(env) { try { const r = await this.call(env, "/health"); return r.ok; } catch (e) { return false; } },
    // What the home screen shows for this app: whether it is up, a few numbers, and anything waiting on the developer.
    async summary(env) {
      let out;
      try {
        const r = await this.call(env, "/admin/overview");
        if (!r.ok) out = { up: await this.up(env), connected: false, needs: [] };
        else {
          const o = await r.json();
          out = { up: true, connected: true, oldest: o.oldestOpen || null, needs: o.openReports ? [{ text: o.openReports === 1 ? "1 report waiting" : o.openReports + " reports waiting", tab: "reports", count: o.openReports }] : [],
            facts: [["Family books", o.families], ["Open reports", o.openReports], ["Week", String(o.week || "").replace(/^\d+-W/, "")]] };
        }
      } catch (e) { out = { up: false, connected: false, needs: [] }; }
      if (ascReady(env)) {
        try {
          const sum = await ascSummary(env, this.appleId, 600000);
          out.store = sum.version ? { number: sum.version.number, state: sum.version.state, build: sum.version.build } : null;
          for (const t of ascNeeds(sum)) out.needs.push({ text: t, tab: "store", count: 1 });
        } catch (e) { out.storeError = true; }
      }
      out.attention = out.needs.reduce((a, n) => a + n.count, 0);
      return out;
    },
    // op -> how to pass it on. `confirm` operations need the hub key typed again, so only its holder can do them.
    ops: {
      "GET overview": { to: () => "/admin/overview" },
      "GET queue": { to: () => "/admin/queue" },
      "GET families": { to: (q) => "/admin/families?after=" + encodeURIComponent(FID.test(q.get("after") || "") ? q.get("after") : "") },
      "GET thumb": { to: (q) => FID.test(q.get("family") || "") && RID.test(q.get("report") || "") ? `/admin/family/${q.get("family")}/thumb?reportId=${q.get("report")}&n=${Number(q.get("n")) || 0}` : null, raw: true },
      "POST hold": { to: (q, b) => FID.test(b.familyId || "") ? `/admin/family/${b.familyId}/hold` : null, body: (b) => ({ reportId: String(b.reportId || ""), held: !!b.held }),
        log: (b) => (b.held ? "Put on hold: " : "Took off hold: ") + text(b.label, 140) },
      "POST verify": { to: (q, b) => FID.test(b.familyId || "") ? `/admin/family/${b.familyId}/verify` : null, method: "GET", log: (b) => "Checked stored photos: " + text(b.label, 140) },
      // App Store Connect, through Apple's API with the team key.
      "GET appstore": { run: async (env, app, q) => ascSummary(env, app.appleId, q.get("fresh") ? 0 : 30000) },
      "POST usebuild": { run: async (env, app, q, b) => {
          if (!ASC_ID.test(b.versionId || "") || !ASC_ID.test(b.buildId || "")) return null;
          await asc(env, "PATCH", `/v1/appStoreVersions/${b.versionId}/relationships/build`, { data: { type: "builds", id: b.buildId } });
          ascCache.delete(app.appleId); return { ok: true };
        }, log: (b) => "Set the App Store version to use build " + text(b.label, 20) },
      "POST tester": { confirm: true, run: async (env, app, q, b) => {
          const email = text(b.email, 254);
          if (!EMAIL.test(email) || !ASC_ID.test(b.groupId || "")) return null;
          await asc(env, "POST", "/v1/betaTesters", { data: { type: "betaTesters", attributes: { email, ...(text(b.firstName, 50) ? { firstName: text(b.firstName, 50) } : {}), ...(text(b.lastName, 50) ? { lastName: text(b.lastName, 50) } : {}) }, relationships: { betaGroups: { data: [{ type: "betaGroups", id: b.groupId }] } } } });
          ascCache.delete(app.appleId); return { ok: true };
        }, log: (b) => "Added a tester to " + text(b.label, 60) + ": " + text(b.email, 254) },
      "POST decide": { confirm: true, to: (q, b) => FID.test(b.familyId || "") ? `/admin/family/${b.familyId}/resolve` : null, body: (b) => ({ reportId: String(b.reportId || ""), action: b.action === "remove" ? "remove" : "keep" }),
        log: (b) => (b.action === "remove" ? "Removed for good: " : "Kept and closed the report: ") + text(b.label, 140) }
    }
  }
};

// ------------------------------------------------------------------- worker
export default {
  async fetch(req, env) {
    let res;
    try { res = await route(req, env); } catch (e) { res = fail(500, "server", "Something went wrong in the hub. Try again in a moment."); }
    const h = new Headers(res.headers);
    for (const [k, v] of Object.entries(SECURITY)) h.set(k, v);
    return new Response(res.body, { status: res.status, headers: h });
  }
};

function cookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : "";
}

async function route(req, env) {
  const url = new URL(req.url), p = url.pathname, M = req.method;
  const state = env.STATE.get(env.STATE.idFromName("main"));
  const st = async (path, body) => (await state.fetch(new Request("https://state" + path, { method: "POST", body: JSON.stringify(body || {}) }))).json();
  const ip = req.headers.get("cf-connecting-ip") || "local";
  const hubKey = env.HUB_KEY || env.FAMILYLINE_ADMIN_KEY || "";

  if (p === "/health") return json({ ok: true, apps: Object.fromEntries(await Promise.all(Object.entries(APPS).map(async ([id, a]) => [id, await a.up(env)]))) });

  if (M === "GET" && ASSETS[p]) {
    const a = ASSETS[p];
    const body = a.b64 ? Uint8Array.from(atob(a.body), (c) => c.charCodeAt(0)) : a.body;
    return new Response(body, { headers: { "content-type": a.type, "cache-control": a.b64 ? "public, max-age=86400" : "no-cache" } });
  }
  if (!p.startsWith("/api/")) return fail(404, "missing", "Not found.");

  // Anything that changes something must come from the hub's own pages.
  if (M !== "GET") {
    const o = req.headers.get("origin");
    if ((o && o !== url.origin) || !(req.headers.get("content-type") || "").includes("application/json")) return fail(403, "origin", "Not allowed.");
  }
  const body = M === "GET" ? {} : await req.json().catch(() => ({}));
  const tok = cookie(req, "hub");
  const session = /^[0-9a-f]{64}$/.test(tok) ? await st("/session-check", { hash: await sha(tok) }) : { ok: false };
  const setCookie = (value, age) => `hub=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Strict` + (url.protocol === "https:" ? "; Secure" : "");

  if (p === "/api/session") {
    if (M === "GET") return json({ signedIn: !!session.ok, window: session.label || "", ready: !!hubKey });
    if (M === "POST") {
      if (!hubKey) return fail(503, "setup", "The hub key is not set on the server yet.");
      if (!(await st("/attempt", { who: ip, kind: "signin", max: 6 })).ok || !(await st("/attempt", { who: "*", kind: "signin-all", max: 60 })).ok) return fail(429, "slow", "Too many tries. Wait an hour, then try again.");
      if (!(await same(body.key, hubKey))) return fail(401, "key", "That key does not match.");
      const token = randHex(32), label = text(body.window, 40) || "This window";
      await st("/session-new", { hash: await sha(token), label, expires: now() + SESSION_DAYS * 86400000 });
      await st("/log", { app: "hub", window: label, text: "Signed in", confirmed: 1 });
      return json({ signedIn: true, window: label }, 200, { "set-cookie": setCookie(token, SESSION_DAYS * 86400) });
    }
    if (M === "DELETE") {
      if (session.ok) { await st("/session-end", { hash: await sha(tok), all: !!body.all }); await st("/log", { app: "hub", window: session.label, text: body.all ? "Signed out every window" : "Signed out" }); }
      return json({ signedIn: false }, 200, { "set-cookie": setCookie("", 0) });
    }
  }
  if (!session.ok) return fail(401, "signin", "Sign in to the hub.");

  if (p === "/api/home" && M === "GET") {
    const apps = await Promise.all(Object.entries(APPS).map(async ([id, a]) => ({ id, name: a.name, what: a.what, ...(await a.summary(env)) })));
    return json({ now: now(), window: session.label, apps, recent: (await st("/log-read", { limit: 5 })).entries });
  }
  if (p === "/api/log" && M === "GET") return json(await st("/log-read", { limit: Number(url.searchParams.get("limit")) || 10, before: Number(url.searchParams.get("before")) || 0 }));

  const m = p.match(/^\/api\/app\/([a-z0-9-]+)\/([a-z]+)$/);
  const app = m && APPS[m[1]], op = app && app.ops[M + " " + m[2]];
  if (!op) return fail(404, "missing", "Not found.");
  if (op.confirm) {
    if (!(await st("/attempt", { who: ip, kind: "confirm", max: 20 })).ok) return fail(429, "slow", "Too many tries. Wait an hour, then try again.");
    if (!(await same(body.key, hubKey))) return fail(401, "key", "That key does not match. Nothing was changed.");
  }
  if (op.run) {
    if (!ascReady(env)) return fail(503, "setup", "The Apple key has not been added to the hub yet.");
    let done;
    try { done = await op.run(env, app, url.searchParams, body); } catch (e) { return fail(e.status === 401 || e.status === 403 ? 502 : e.status >= 400 && e.status < 500 ? 409 : 502, "apple", e.status === 401 ? "Apple did not accept the hub's key." : String(e.message || "Apple did not answer.").slice(0, 300)); }
    if (!done) return fail(400, "missing", "Something was missing from that request.");
    if (op.log) await st("/log", { app: m[1], window: session.label, text: op.log(body), confirmed: op.confirm ? 1 : 0 });
    return json(done);
  }
  const to = op.to(url.searchParams, body);
  if (!to) return fail(400, "missing", "Something was missing from that request.");
  const method = op.method || M;
  const r = await app.call(env, to, method === "GET" ? { method } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(op.body ? op.body(body) : {}) });
  if (r.ok && op.log) await st("/log", { app: m[1], window: session.label, text: op.log(body), confirmed: op.confirm ? 1 : 0 });
  if (op.raw) return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/octet-stream", "cache-control": "private, no-store" } });
  return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

// -------------------------------------------------------------------- state
// Sign-ins (only a hash of each token), a limit on key tries, and the activity log.
export class HubState extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, label TEXT, created INTEGER, expires INTEGER);
      CREATE TABLE IF NOT EXISTS attempts(who TEXT, kind TEXT, ts INTEGER);
      CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, app TEXT, window TEXT, text TEXT, confirmed INTEGER DEFAULT 0);`);
  }
  async fetch(req) {
    const p = new URL(req.url).pathname, b = await req.json().catch(() => ({}));
    const out = (d) => new Response(JSON.stringify(d), { headers: { "content-type": "application/json" } });
    if (p === "/attempt") {
      this.sql.exec("DELETE FROM attempts WHERE ts < ?", now() - 3600000);
      if (this.sql.exec("SELECT COUNT(*) c FROM attempts WHERE who=? AND kind=?", b.who, b.kind).one().c >= b.max) return out({ ok: false });
      this.sql.exec("INSERT INTO attempts VALUES(?,?,?)", b.who, b.kind, now());
      return out({ ok: true });
    }
    if (p === "/session-new") {
      this.sql.exec("DELETE FROM sessions WHERE expires < ?", now());
      this.sql.exec("INSERT OR REPLACE INTO sessions VALUES(?,?,?,?)", b.hash, b.label, now(), b.expires);
      this.sql.exec("DELETE FROM sessions WHERE hash NOT IN (SELECT hash FROM sessions ORDER BY created DESC LIMIT 10)");
      return out({ ok: true });
    }
    if (p === "/session-check") { const r = this.sql.exec("SELECT label, expires FROM sessions WHERE hash=?", b.hash).toArray()[0]; return out(r && r.expires > now() ? { ok: true, label: r.label } : { ok: false }); }
    if (p === "/session-end") { if (b.all) this.sql.exec("DELETE FROM sessions"); else this.sql.exec("DELETE FROM sessions WHERE hash=?", b.hash); return out({ ok: true }); }
    if (p === "/log") {
      this.sql.exec("INSERT INTO log(ts, app, window, text, confirmed) VALUES(?,?,?,?,?)", now(), String(b.app || "hub"), String(b.window || ""), String(b.text || "").slice(0, 200), b.confirmed ? 1 : 0);
      this.sql.exec("DELETE FROM log WHERE id NOT IN (SELECT id FROM log ORDER BY id DESC LIMIT 2000)");
      return out({ ok: true });
    }
    if (p === "/log-read") {
      const limit = Math.min(Number(b.limit) || 10, 50);
      const rows = b.before ? this.sql.exec("SELECT * FROM log WHERE id < ? ORDER BY id DESC LIMIT ?", b.before, limit + 1).toArray() : this.sql.exec("SELECT * FROM log ORDER BY id DESC LIMIT ?", limit + 1).toArray();
      return out({ entries: rows.slice(0, limit), more: rows.length > limit });
    }
    return out({ ok: false });
  }
}
