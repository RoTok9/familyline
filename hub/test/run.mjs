// End-to-end checks for the hub against a local Family Line server. Run: npm test (starts and stops both servers itself).
import { spawn } from "node:child_process";
import { createHash, generateKeyPairSync, verify } from "node:crypto";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const sha256 = (u8) => createHash("sha256").update(u8).digest("hex");
const FL = "http://127.0.0.1:8792", HUB = "http://127.0.0.1:8793", KEY = "test-hub-key";
let pass = 0, failed = 0;
const ok = (c, name) => { if (c) pass++; else { failed++; console.log("FAIL:", name); } };
const jpeg = (n) => { const a = new Uint8Array(n); a[0] = 0xff; a[1] = 0xd8; a[2] = 0xff; a[n - 2] = 0xff; a[n - 1] = 0xd9; return a; };
const start = (dir, port, vars) => {
  const p = spawn("npx", ["wrangler", "dev", "--port", String(port), "--inspector-port", String(port + 1000), "--ip", "127.0.0.1", "--persist-to", "/tmp/hub-test-" + port + "-" + Date.now(), ...vars.flatMap((v) => ["--var", v])], { cwd: dir, stdio: ["ignore", "pipe", "pipe"] });
  p.log = ""; p.stdout.on("data", (d) => (p.log += d)); p.stderr.on("data", (d) => (p.log += d));
  return p;
};
const here = new URL(".", import.meta.url).pathname;

// A stand-in for Apple's App Store Connect API. It only answers requests whose token is signed by the test key, the way Apple checks the real one.
const ASC = "http://127.0.0.1:8794", APPLE_APP = "6846268507";
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const P8 = privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\r?\n/g, "");
const apple = { versionBuild: "bld-000008", newestRejected: false, calls: 0, goodTokens: 0, testers: { "grp-000001": [{ email: "rj@example.com", firstName: "RJ", state: "INSTALLED" }], "grp-000002": [{ email: "first@example.com", firstName: "Lee", lastName: "S", state: "INVITED" }] } };
const tokenOk = (auth) => {
  try {
    const [h, b, sig] = String(auth || "").replace(/^Bearer /, "").split(".");
    const head = JSON.parse(Buffer.from(h, "base64url")), body = JSON.parse(Buffer.from(b, "base64url")), t = Date.now() / 1000;
    return head.alg === "ES256" && head.kid === "TESTKEY123" && head.typ === "JWT" && body.iss === "test-issuer-id" && body.aud === "appstoreconnect-v1" && body.exp > t && body.exp - body.iat <= 1200 &&
      verify("sha256", Buffer.from(h + "." + b), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
  } catch { return false; }
};
const appleBuild = (n, uploaded) => ({ type: "builds", id: "bld-" + String(n).padStart(6, "0"), attributes: { version: String(n), uploadedDate: uploaded, processingState: "VALID", expired: false },
  relationships: { buildBetaDetail: { data: { type: "buildBetaDetails", id: "bbd-" + n } }, betaAppReviewSubmission: { data: n === 10 && !apple.newestRejected ? null : { type: "betaAppReviewSubmissions", id: "sub-" + n } } } });
const appleSrv = createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    apple.calls++;
    const send = (status, data) => { res.writeHead(status, { "content-type": "application/json" }); res.end(data === undefined ? "" : JSON.stringify(data)); };
    if (!tokenOk(req.headers.authorization)) return send(401, { errors: [{ title: "NOT_AUTHORIZED", detail: "bad token" }] });
    apple.goodTokens++;
    const u = new URL(req.url, ASC), p = u.pathname, body = raw ? JSON.parse(raw) : null;
    const builds = [appleBuild(10, "2026-12-15T04:03:00Z"), appleBuild(8, "2026-12-13T03:27:00Z"), appleBuild(7, "2026-12-13T02:46:00Z")];
    if (req.method === "GET" && p === `/v1/apps/${APPLE_APP}/appStoreVersions`) return send(200, { data: [{ type: "appStoreVersions", id: "ver-000001", attributes: { versionString: "1.0.0", appVersionState: "PREPARE_FOR_SUBMISSION", appStoreState: "PREPARE_FOR_SUBMISSION", releaseType: "MANUAL" }, relationships: { build: { data: { type: "builds", id: apple.versionBuild } } } }], included: [builds.find((b) => b.id === apple.versionBuild)] });
    if (req.method === "GET" && p === "/v1/builds" && u.searchParams.get("filter[app]") === APPLE_APP) return send(200, { data: builds, included: [
      { type: "buildBetaDetails", id: "bbd-10", attributes: { internalBuildState: "IN_BETA_TESTING", externalBuildState: apple.newestRejected ? "BETA_REJECTED" : "IN_BETA_TESTING" } }, { type: "buildBetaDetails", id: "bbd-8", attributes: { internalBuildState: "IN_BETA_TESTING", externalBuildState: "IN_BETA_TESTING" } },
      { type: "buildBetaDetails", id: "bbd-7", attributes: { internalBuildState: "IN_BETA_TESTING", externalBuildState: "BETA_REJECTED" } }, { type: "betaAppReviewSubmissions", id: "sub-10", attributes: { betaReviewState: "REJECTED" } },
      { type: "betaAppReviewSubmissions", id: "sub-8", attributes: { betaReviewState: "APPROVED" } }, { type: "betaAppReviewSubmissions", id: "sub-7", attributes: { betaReviewState: "REJECTED" } }] });
    if (req.method === "GET" && p === `/v1/apps/${APPLE_APP}/betaGroups`) return send(200, { data: [{ type: "betaGroups", id: "grp-000001", attributes: { name: "RJ", isInternalGroup: true } }, { type: "betaGroups", id: "grp-000002", attributes: { name: "Beta testers", isInternalGroup: false } }] });
    const g = p.match(/^\/v1\/betaGroups\/(grp-\d+)\/betaTesters$/);
    if (req.method === "GET" && g) return send(200, { data: (apple.testers[g[1]] || []).map((t, i) => ({ type: "betaTesters", id: "tst-" + i, attributes: t })) });
    if (req.method === "PATCH" && p === "/v1/appStoreVersions/ver-000001/relationships/build" && body.data.type === "builds") { apple.versionBuild = body.data.id; return send(204); }
    if (req.method === "POST" && p === "/v1/betaTesters") {
      const a = body.data.attributes, gid = body.data.relationships.betaGroups.data[0].id;
      if (apple.testers[gid].some((t) => t.email === a.email)) return send(409, { errors: [{ title: "ENTITY_ERROR", detail: "This tester is already in the group." }] });
      apple.testers[gid].push({ ...a, state: "INVITED" }); return send(201, { data: { type: "betaTesters", id: "tst-new", attributes: a } });
    }
    send(404, { errors: [{ detail: "not found: " + req.method + " " + p }] });
  });
});
await new Promise((r) => appleSrv.listen(8794, "127.0.0.1", r));
const flSrv = start(here + "../../server", 8792, ["ADMIN_KEY:" + KEY]);
const hubSrv = start(here + "..", 8793, ["FAMILYLINE_URL:" + FL, "FAMILYLINE_ADMIN_KEY:" + KEY, "ASC_API_URL:" + ASC, "ASC_KEY_ID:TESTKEY123", "ASC_ISSUER_ID:test-issuer-id", "ASC_KEY_P8:" + P8]);
const stop = () => { for (const s of [flSrv, hubSrv]) try { s.kill("SIGTERM"); } catch {} try { appleSrv.close(); } catch {} };

let jar = "";
const fl = async (method, path, { auth, body, raw, headers = {} } = {}) => {
  const h = { ...headers };
  if (auth) h.authorization = "Bearer " + auth;
  if (body && !raw) h["content-type"] = "application/json";
  if (raw) h["x-sha256"] = sha256(body);
  const r = await fetch(FL + path, { method, headers: h, body: raw ? body : body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const hub = async (method, path, body, { cookie = jar, headers = {} } = {}) => {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (method !== "GET" && !("content-type" in h)) h["content-type"] = "application/json";
  const r = await fetch(HUB + path, { method, headers: h, body: method === "GET" ? undefined : JSON.stringify(body || {}), redirect: "manual" });
  const ct = r.headers.get("content-type") || "";
  return { status: r.status, headers: r.headers, data: ct.includes("json") ? await r.json() : ct.startsWith("text/") ? await r.text() : new Uint8Array(await r.arrayBuffer()) };
};

try {
  let up = false;
  for (let i = 0; i < 120 && !up; i++) { await new Promise((r) => setTimeout(r, 1000)); try { up = (await fetch(FL + "/health")).ok && (await fetch(HUB + "/health")).ok; } catch {} }
  if (!up) throw new Error("servers did not start\n" + flSrv.log.slice(-1500) + "\n" + hubSrv.log.slice(-1500));

  // pages and the installable-app files
  let r = await hub("GET", "/health", null, { cookie: "" });
  ok(r.status === 200 && r.data.ok && r.data.apps.familyline === true, "health reports each app");
  r = await hub("GET", "/", null, { cookie: "" });
  ok(r.status === 200 && r.data.includes("Challenge Hub") && r.data === readFileSync(here + "../ui/index.html", "utf8"), "the page is served and matches hub/ui");
  ok((r.headers.get("content-security-policy") || "").includes("script-src 'self'") && r.headers.get("x-frame-options") === "DENY" && (r.headers.get("x-robots-tag") || "").includes("noindex"), "pages carry the safety headers");
  r = await hub("GET", "/hub.js", null, { cookie: "" });
  ok(r.status === 200 && r.data === readFileSync(here + "../ui/hub.js", "utf8"), "the script matches hub/ui (run tools/build_hub.py if not)");
  r = await hub("GET", "/hub.css", null, { cookie: "" });
  ok(r.status === 200 && r.data === readFileSync(here + "../ui/hub.css", "utf8"), "the styles match hub/ui");
  r = await fetch(HUB + "/manifest.webmanifest"); const man = await r.json();
  ok(man.display === "standalone" && man.icons.some((i) => i.sizes === "512x512") && man.start_url === "/", "the manifest makes it installable as a window app");
  r = await hub("GET", "/icon-192.png", null, { cookie: "" });
  ok(r.status === 200 && r.data[1] === 0x50 && r.data[2] === 0x4e, "icon is a PNG");
  r = await hub("GET", "/fonts/atkinson-hyperlegible-next-latin-400-normal.woff2", null, { cookie: "" });
  ok(r.status === 200 && r.data.length > 5000, "fonts are served from the hub itself");

  // sign-in
  r = await hub("GET", "/api/home", null, { cookie: "" });
  ok(r.status === 401 && r.data.error === "signin", "nothing without signing in");
  r = await hub("GET", "/api/app/familyline/queue", null, { cookie: "" });
  ok(r.status === 401, "no app data without signing in");
  r = await hub("GET", "/api/session", null, { cookie: "" });
  ok(r.data.signedIn === false && r.data.ready === true, "session check when signed out");
  r = await hub("POST", "/api/session", { key: "wrong" }, { cookie: "" });
  ok(r.status === 401 && r.data.error === "key" && !r.headers.get("set-cookie"), "wrong key is refused");
  r = await hub("POST", "/api/session", { key: KEY }, { cookie: "", headers: { origin: "https://evil.example" } });
  ok(r.status === 403, "sign-in from another site is refused");
  r = await hub("POST", "/api/session", { key: KEY }, { cookie: "", headers: { "content-type": "text/plain" } });
  ok(r.status === 403, "a form post from elsewhere is refused");
  r = await hub("POST", "/api/session", { key: KEY, window: "Test window" }, { cookie: "" });
  const sc = r.headers.get("set-cookie") || "";
  ok(r.status === 200 && /^hub=[0-9a-f]{64};/.test(sc) && sc.includes("HttpOnly") && sc.includes("SameSite=Strict") && !JSON.stringify(r.data).includes(KEY), "right key signs in with a cookie scripts cannot read");
  jar = sc.split(";")[0];
  r = await hub("GET", "/api/session");
  ok(r.data.signedIn === true && r.data.window === "Test window", "signed in, with the window's name");
  r = await hub("GET", "/api/home", null, { cookie: "hub=" + "a".repeat(64) });
  ok(r.status === 401, "a made-up cookie is refused");

  // a family with something reported
  const own = (await fl("POST", "/v1/families", { body: { familyName: "The Reviews", name: "Owner", agreed: true } })).data.auth;
  const fam = (await fl("GET", "/v1/f/state", { auth: own })).data.family;
  const ann = (await fl("POST", "/v1/join", { body: { code: fam.code, name: "Ann", agreed: true } })).data.auth;
  const bo = (await fl("POST", "/v1/join", { body: { code: fam.code, name: "Bo", agreed: true } })).data.auth;
  const cy = (await fl("POST", "/v1/join", { body: { code: fam.code, name: "Cy", agreed: true } })).data.auth;
  const lake = (await fl("POST", "/v1/f/memories", { auth: ann, body: { title: "Lake day", year: 2019, story: "We swam to the raft." } })).data.id;
  const thumb = jpeg(900), full = jpeg(50000), both = new Uint8Array(thumb.length + full.length); both.set(thumb); both.set(full, thumb.length);
  await fl("POST", `/v1/f/memories/${lake}/photos`, { auth: ann, body: both, raw: true, headers: { "x-thumb-bytes": String(thumb.length), "content-type": "application/octet-stream" } });
  await fl("POST", "/v1/f/report", { auth: bo, body: { kind: "memory", targetId: lake, reason: "unkind" } });

  // home
  r = await hub("GET", "/api/home");
  const a = r.data.apps[0];
  ok(r.status === 200 && a.id === "familyline" && a.up && a.connected && a.attention === 1 && a.oldest > 0 && a.facts[0][1] === 1 && r.data.window === "Test window", "home shows Family Line running with one report waiting");
  ok(r.data.recent.some((e) => e.text === "Signed in" && e.window === "Test window"), "home shows the latest activity");
  ok(a.store && a.store.number === "1.0.0" && a.store.state === "PREPARE_FOR_SUBMISSION" && a.store.build === "8" && a.needs.length === 1 && a.needs[0].tab === "reports", "home shows the App Store version and nothing waiting at Apple");

  // Family Line through the hub
  r = await hub("GET", "/api/app/familyline/queue");
  const rep = r.data.reports[0];
  ok(r.status === 200 && r.data.reports.length === 1 && rep.family === "The Reviews" && rep.kind === "memory" && rep.photos === 1 && !rep.held, "the report queue comes through the hub");
  r = await hub("GET", `/api/app/familyline/thumb?family=${fam.id}&report=${rep.id}&n=0`);
  ok(r.status === 200 && r.headers.get("content-type") === "image/jpeg" && r.data.length === 900, "a reported picture comes through the hub");
  r = await hub("GET", `/api/app/familyline/thumb?family=nope&report=${rep.id}&n=0`);
  ok(r.status === 400, "a malformed request is refused before it reaches the app");
  r = await hub("POST", "/api/app/familyline/hold", { familyId: fam.id, reportId: rep.id, held: true, label: "Memory in The Reviews" });
  ok(r.status === 200 && r.data.held === true, "hold works with just the sign-in");
  r = await fl("GET", "/v1/f/memories", { auth: cy });
  ok(!r.data.memories.some((m) => m.id === lake), "the held memory is hidden from the family");
  r = await hub("POST", "/api/app/familyline/hold", { familyId: fam.id, reportId: rep.id, held: true }, { headers: { origin: "https://evil.example" } });
  ok(r.status === 403, "another site cannot act through the hub");
  r = await hub("POST", "/api/app/familyline/decide", { familyId: fam.id, reportId: rep.id, action: "remove" });
  ok(r.status === 401 && r.data.error === "key", "deciding without the key is refused");
  r = await hub("POST", "/api/app/familyline/decide", { familyId: fam.id, reportId: rep.id, action: "remove", key: "wrong" });
  ok(r.status === 401, "deciding with a wrong key is refused");
  r = await fl("GET", `/v1/f/memories/${lake}`, { auth: ann });
  ok(r.status === 200, "a refused decision changed nothing");
  r = await hub("POST", "/api/app/familyline/decide", { familyId: fam.id, reportId: rep.id, action: "remove", key: KEY, label: "Memory in The Reviews" });
  ok(r.status === 200, "deciding with the key goes through");
  r = await fl("GET", `/v1/f/memories/${lake}`, { auth: ann });
  ok(r.status === 404, "the removed memory is gone");
  r = await hub("GET", "/api/app/familyline/queue");
  ok(r.data.reports.length === 0, "the queue is clear after the decision");
  r = await hub("GET", "/api/app/familyline/families?after=");
  ok(r.status === 200 && r.data.families.length === 1 && r.data.families[0].members === 4 && r.data.families[0].family === "The Reviews", "family totals come through the hub");
  const m2 = (await fl("POST", "/v1/f/memories", { auth: ann, body: { title: "Porch", year: 2020 } })).data.id;
  await fl("POST", `/v1/f/memories/${m2}/photos`, { auth: ann, body: both, raw: true, headers: { "x-thumb-bytes": String(thumb.length), "content-type": "application/octet-stream" } });
  r = await hub("POST", "/api/app/familyline/verify", { familyId: fam.id, label: "The Reviews" });
  ok(r.status === 200 && r.data.checked === 1 && r.data.bad.length === 0, "the stored-photo check runs through the hub");
  r = await hub("GET", "/api/app/familyline/nothing");
  ok(r.status === 404, "an operation the hub does not list is refused");
  r = await hub("GET", "/api/app/other/queue");
  ok(r.status === 404, "an app the hub does not know is refused");

  // the record
  r = await hub("GET", "/api/log");
  const texts = r.data.entries.map((e) => e.text);
  ok(texts.includes("Put on hold: Memory in The Reviews") && texts.includes("Removed for good: Memory in The Reviews") && texts.includes("Checked stored photos: The Reviews"), "the activity log records each action");
  ok(r.data.entries.find((e) => e.text.startsWith("Removed")).confirmed === 1 && r.data.entries.find((e) => e.text.startsWith("Put on hold")).confirmed === 0 && r.data.entries.every((e) => e.window === "Test window"), "the log shows which actions were confirmed with the key, and from which window");
  ok(!JSON.stringify(r.data).includes(KEY), "the key never appears in the log");

  // the App Store, through Apple's API
  r = await hub("GET", "/api/app/familyline/appstore", null, { cookie: "" });
  ok(r.status === 401, "no App Store data without signing in");
  r = await hub("GET", "/api/app/familyline/appstore");
  const st0 = r.data;
  ok(r.status === 200 && st0.version.number === "1.0.0" && st0.version.build === "8" && st0.version.release === "MANUAL" && st0.builds.length === 3 && st0.builds[0].number === "10" && st0.builds[0].external === "IN_BETA_TESTING" && st0.builds[2].review === "REJECTED", "the App Store version and builds come back tidy");
  ok(st0.groups.length === 2 && st0.groups[0].internal && !st0.groups[1].internal && st0.groups[1].testers[0].email === "first@example.com" && st0.groups[1].testers[0].state === "INVITED", "tester groups and their testers come back");
  ok(apple.goodTokens > 0 && apple.goodTokens === apple.calls, "every call to Apple carried a token Apple's check accepts");
  const before = apple.calls; await hub("GET", "/api/app/familyline/appstore");
  ok(apple.calls === before, "a second look within half a minute does not ask Apple again");
  r = await hub("POST", "/api/app/familyline/usebuild", { versionId: st0.version.id, buildId: "../x", label: "10" });
  ok(r.status === 400, "a malformed build id never reaches Apple");
  r = await hub("POST", "/api/app/familyline/usebuild", { versionId: st0.version.id, buildId: st0.builds[0].id, label: "10" });
  ok(r.status === 200 && apple.versionBuild === "bld-000010", "a build can be put on the App Store version");
  r = await hub("GET", "/api/app/familyline/appstore");
  ok(r.data.version.build === "10", "and the change shows straight away");
  r = await hub("POST", "/api/app/familyline/tester", { groupId: st0.groups[1].id, email: "new@example.com", label: "Beta testers" });
  ok(r.status === 401 && apple.testers["grp-000002"].length === 1, "adding a tester without the key is refused");
  r = await hub("POST", "/api/app/familyline/tester", { groupId: st0.groups[1].id, email: "not an email", key: KEY });
  ok(r.status === 400, "a bad email never reaches Apple");
  r = await hub("POST", "/api/app/familyline/tester", { groupId: st0.groups[1].id, email: "new@example.com", firstName: "Nia", key: KEY, label: "Beta testers" });
  ok(r.status === 200 && apple.testers["grp-000002"].some((t) => t.email === "new@example.com" && t.firstName === "Nia"), "adding a tester with the key goes to Apple");
  r = await hub("POST", "/api/app/familyline/tester", { groupId: st0.groups[1].id, email: "new@example.com", key: KEY, label: "Beta testers" });
  ok(r.status === 409 && r.data.message.includes("already in the group"), "Apple's own refusal is passed back in words");
  r = await hub("GET", "/api/log?limit=6");
  ok(r.data.entries.some((e) => e.text === "Set the App Store version to use build 10" && e.confirmed === 0) && r.data.entries.some((e) => e.text === "Added a tester to Beta testers: new@example.com" && e.confirmed === 1), "App Store actions are in the activity log");
  apple.newestRejected = true;
  await hub("POST", "/api/app/familyline/usebuild", { versionId: st0.version.id, buildId: st0.builds[1].id, label: "8" });
  r = await hub("GET", "/api/home");
  ok(r.data.apps[0].needs.some((n) => n.text === "Apple rejected build 10 in beta review" && n.tab === "store") && r.data.apps[0].attention === 1, "a beta review rejection shows up on the home screen");

  // sign out, then too many tries
  r = await hub("DELETE", "/api/session", {});
  ok(r.status === 200 && (r.headers.get("set-cookie") || "").includes("Max-Age=0"), "sign out clears the cookie");
  r = await hub("GET", "/api/home");
  ok(r.status === 401, "the old cookie no longer works");
  let last = null;
  for (let i = 0; i < 6; i++) last = await hub("POST", "/api/session", { key: "guess " + i }, { cookie: "" });
  ok(last.status === 429, "key tries are limited per hour");
  r = await hub("POST", "/api/session", { key: KEY }, { cookie: "" });
  ok(r.status === 429, "even the right key waits once the limit is hit");
} catch (e) {
  failed++; console.log("ERROR:", e.message);
} finally {
  stop();
}
console.log(`${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
