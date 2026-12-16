// The hub's screens. Plain JavaScript, no build step. Each app adds its own section below (Family Line is the first).
(() => {
  "use strict";
  const root = document.getElementById("app");
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const svg = (d, extra) => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (extra || "") + ">" + d + "</svg>";
  const ICON = {
    mark: '<svg width="34" height="34" viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="24" r="15" stroke="currentColor" stroke-width="2.5" opacity=".55"/><circle cx="24" cy="24" r="5" fill="currentColor"/><circle cx="24" cy="9" r="4" fill="#9FE8DA"/><circle cx="37" cy="31.5" r="4" fill="#F0A32B"/><circle cx="11" cy="31.5" r="4" fill="#8FB4FF"/></svg>',
    home: svg('<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>'),
    log: svg('<path d="M5 7h14M5 12h14M5 17h9"/>'),
    app: svg('<rect x="4.5" y="4.5" width="6" height="6" rx="1.5"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.5"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.5"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.5"/>'),
    ok: svg('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16 9.8"/>'),
    wait: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>'),
    back: svg('<path d="m14.5 6-6 6 6 6"/>'),
    key: svg('<circle cx="8" cy="14" r="4"/><path d="m11 11 8-8M16 6l2.5 2.5"/>', ' width="16" height="16"')
  };
  const APPNAME = { hub: "Hub", familyline: "Family Line" };
  const KIND = { memory: "Memory", side: "Side of a memory", answer: "Weekly answer", member: "Person", board: "Board", pin: "Board pin" };
  const REMOVES = {
    memory: "Deletes this memory with its photos and everyone's sides.", side: "Deletes this side of the memory.", answer: "Deletes this answer.",
    board: "Deletes this board and every pin on it.", pin: "Deletes this pin.", member: "Takes this person out of the family book. They can no longer open it. What they added stays."
  };
  const VSTATE = { PREPARE_FOR_SUBMISSION: "Not submitted yet", READY_FOR_REVIEW: "Ready to submit", WAITING_FOR_REVIEW: "Waiting for review", IN_REVIEW: "In review", PENDING_DEVELOPER_RELEASE: "Approved, waiting for you to release",
    PENDING_APPLE_RELEASE: "Approved, waiting for Apple to release", PROCESSING_FOR_DISTRIBUTION: "Approved, going live", READY_FOR_DISTRIBUTION: "Live on the App Store", READY_FOR_SALE: "Live on the App Store", REJECTED: "Sent back by Apple",
    METADATA_REJECTED: "Listing sent back by Apple", DEVELOPER_REJECTED: "Pulled back by you", INVALID_BINARY: "Build not accepted", ACCEPTED: "Accepted", WAITING_FOR_EXPORT_COMPLIANCE: "Waiting on export compliance" };
  const VTONE = { READY_FOR_DISTRIBUTION: "good", READY_FOR_SALE: "good", PENDING_DEVELOPER_RELEASE: "good", PENDING_APPLE_RELEASE: "good", ACCEPTED: "good", WAITING_FOR_REVIEW: "warn", IN_REVIEW: "warn", REJECTED: "bad", METADATA_REJECTED: "bad", INVALID_BINARY: "bad" };
  const TSTATE = { INVITED: "Invited", ACCEPTED: "Accepted", INSTALLED: "Installed", NOT_INVITED: "Not invited yet", REVOKED: "Removed" };
  const plain = (s) => { s = String(s || "").toLowerCase().replace(/_/g, " "); return s ? s[0].toUpperCase() + s.slice(1) : ""; };
  const vstate = (st) => VSTATE[st] || plain(st) || "Unknown";
  function buildState(b) {
    if (b.expired) return ["Expired", ""];
    if (b.processing && b.processing !== "VALID") return b.processing === "PROCESSING" ? ["Processing at Apple", ""] : ["Not accepted by Apple", "bad"];
    const e = b.external;
    if (e === "BETA_REJECTED" || b.review === "REJECTED") return ["Rejected in beta review", "bad"];
    if (e === "IN_BETA_TESTING") return ["Testers have it", "good"];
    if (e === "BETA_APPROVED" || e === "READY_FOR_BETA_TESTING") return ["Approved for testers", "good"];
    if (e === "WAITING_FOR_BETA_REVIEW" || b.review === "WAITING_FOR_REVIEW") return ["Waiting for beta review", "warn"];
    if (e === "IN_BETA_REVIEW" || b.review === "IN_REVIEW") return ["In beta review", "warn"];
    if (e === "READY_FOR_BETA_SUBMISSION") return ["Not sent to outside testers", ""];
    if (e === "MISSING_EXPORT_COMPLIANCE") return ["Needs export compliance", "warn"];
    if (e === "PROCESSING") return ["Processing at Apple", ""];
    return [plain(e) || "Uploaded", ""];
  }
  const narrow = () => window.matchMedia("(max-width: 760px)").matches;
  const many = (n, one, more) => n + " " + (n === 1 ? one : more);
  const ago = (ts) => {
    const m = Math.max(0, Date.now() - ts) / 60000;
    if (m < 1.5) return "just now";
    if (m < 60) return Math.round(m) + " minutes ago";
    if (m < 60 * 36) return many(Math.round(m / 60), "hour", "hours") + " ago";
    return many(Math.round(m / 1440), "day", "days") + " ago";
  };
  const when = (ts) => new Date(ts).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  const stamp = (ts) => new Date(ts).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const due = (created) => { const left = created + 86400000 - Date.now(); return { cls: left < 0 ? "bad" : left < 4 * 3600000 ? "warn" : "", text: left < 0 ? "Past the 24 hours" : "Decide by " + when(created + 86400000), short: left < 0 ? "Overdue" : "by " + when(created + 86400000) }; };
  const short = () => window.innerHeight < 700 && !narrow();
  const size = (b) => b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : b >= 1e6 ? (b / 1e6).toFixed(1) + " MB" : b >= 1e3 ? Math.round(b / 1e3) + " KB" : b + " B";
  const cap = (s) => { s = String(s || ""); return s ? s[0].toUpperCase() + s.slice(1) : s; };
  const rkey = (r) => r.familyId + ":" + r.id;

  const S = { ready: true, signedIn: null, window: "", err: "", busy: false, view: "home", tab: "reports", home: null, queue: null, pick: null, page: 0, decide: null, zoom: null,
    fams: null, famSort: "bytes", famPage: 0, verify: {}, store: null, storeErr: "", addTester: null, log: null, logTrail: [], toast: "", install: null, loadErr: "" };

  async function api(method, path, body) {
    let r, data = {};
    try {
      r = await fetch(path, { method, credentials: "same-origin", headers: method === "GET" ? {} : { "content-type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body || {}) });
      data = await r.json().catch(() => ({}));
    } catch (e) { return { ok: false, status: 0, data: { message: "The hub could not be reached. Check the connection and try again." } }; }
    if (r.status === 401 && data.error === "signin") { S.signedIn = false; render(); }
    return { ok: r.ok, status: r.status, data };
  }
  const fl = (method, op, body) => api(method, "/api/app/familyline/" + op, body);

  // ------------------------------------------------------------ loading
  async function load() {
    if (!S.signedIn) return;
    S.loadErr = "";
    const home = await api("GET", "/api/home");
    if (home.ok) { S.home = home.data; S.window = home.data.window; } else if (home.status !== 401) S.loadErr = home.data.message || "The hub could not load.";
    if (S.view === "familyline" && S.tab === "reports") {
      const q = await fl("GET", "queue");
      if (q.ok) { S.queue = { ...q.data, at: Date.now() }; if (S.pick && !q.data.reports.some((r) => rkey(r) === S.pick)) { S.pick = null; S.decide = null; } }
      else if (q.status !== 401) S.loadErr = "Family Line did not answer. Its key may not be set for the hub yet.";
    }
    if (S.view === "familyline" && S.tab === "families" && !S.fams) await loadFams();
    if (S.view === "familyline" && S.tab === "store") await loadStore(false);
    if (S.view === "activity" && !S.log) await loadLog(0);
    render();
  }
  async function loadFams() {
    let after = "", list = [], pages = 0, okAll = true;
    do {
      const r = await fl("GET", "families?after=" + after);
      if (!r.ok) { okAll = false; break; }
      list = list.concat(r.data.families); after = r.data.next; pages++;
    } while (after && pages < 20);
    if (okAll) S.fams = { list, capped: !!after, at: Date.now() }; else S.loadErr = "Family Line did not answer. Its key may not be set for the hub yet.";
  }
  async function loadStore(fresh) {
    const r = await fl("GET", "appstore" + (fresh ? "?fresh=1" : ""));
    if (r.ok) { S.store = r.data; S.storeErr = ""; } else if (r.status !== 401) { S.storeErr = r.data.message || "Apple did not answer."; S.storeSetup = r.data.error === "setup"; }
  }
  async function loadLog(before) {
    const r = await api("GET", "/api/log?limit=" + (narrow() ? 10 : short() ? 5 : 7) + (before ? "&before=" + before : ""));
    if (r.ok) S.log = r.data;
  }
  function toast(t) { S.toast = t; render(); clearTimeout(toast.t); toast.t = setTimeout(() => { S.toast = ""; render(); }, 3800); }

  // -------------------------------------------------------------- views
  const loading = (t) => '<section class="glass panel"><p class="empty">' + esc(t) + "</p></section>";
  const problem = (t) => (t ? '<p class="problem" role="alert">' + esc(t) + "</p>" : "");

  function vGate() {
    return '<main class="gate"><form class="glass sheen card" data-form="signin"><div class="mark">' + ICON.mark + "<h1>Challenge Hub</h1></div>" +
      '<p class="soft">One private place to look after every app we build.</p>' +
      (S.ready ? '<label class="field">Hub key<input type="password" id="key" autocomplete="current-password" required></label>' +
        '<label class="field">Name for this window<small>Shown in the activity log, so you can tell windows apart.</small><input type="text" id="window" maxlength="40" placeholder="Laptop app" autocomplete="off"></label>' +
        problem(S.err) + '<button class="btn" type="submit"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Signing in" : "Sign in") + "</button>" +
        '<p class="note">The key is asked again before anything is removed, so that step is always yours.</p>'
        : problem("The hub key has not been set on the server yet.")) + "</form></main>";
  }

  function attention() { return S.home ? S.home.apps.reduce((a, x) => a + (x.attention || 0), 0) : 0; }
  function statusChip(a) {
    if (a.up && a.connected) return '<span class="chip good">' + ICON.ok + "Running</span>";
    if (a.up) return '<span class="chip warn">' + ICON.wait + "Running, hub key not accepted</span>";
    return '<span class="chip bad">' + ICON.wait + "Not responding</span>";
  }
  function feed(entries) {
    if (!entries || !entries.length) return '<p class="empty">Nothing has happened here yet.</p>';
    return '<ul class="feed">' + entries.map((e) => '<li><span class="what">' + esc(e.text) + "</span><time>" + esc(stamp(e.ts)) + '</time><span class="meta"><span>' + esc(APPNAME[e.app] || e.app) + "</span><span>" + esc(e.window || "") + "</span>" +
      (e.confirmed && e.app !== "hub" ? '<span class="chip">' + ICON.key + "Key confirmed</span>" : "") + "</span></li>").join("") + "</ul>";
  }
  function vHome() {
    const h = S.home;
    if (!h) return S.loadErr ? problem(S.loadErr) : loading("Checking on everything");
    const total = attention(), all = h.apps.flatMap((a) => (a.needs || []).map((n) => ({ ...n, app: a }))), first = all[0];
    const oldest = Math.min(...h.apps.filter((x) => x.oldest).map((x) => x.oldest));
    const needs = total
      ? '<section class="glass sheen needs due"><div class="ring">' + ICON.wait + '</div><div class="grow"><p class="big">' + esc(first.text + " in " + first.app.name + (all.length > 1 ? ", and " + (all.length - 1) + " more" : "")) + "</p>" +
        (isFinite(oldest) ? '<p class="soft">' + esc(due(oldest).text) + ". Reports get an answer within 24 hours.</p>" : "") + '</div><button class="btn" data-act="open-app" data-app="' + first.app.id + '" data-tab="' + first.tab + '">Review</button></section>'
      : '<section class="glass sheen needs calm"><div class="ring">' + ICON.ok + '</div><div class="grow"><p class="big">Nothing needs you right now</p><p class="soft">Checked ' + esc(ago(h.now)) + ".</p></div></section>";
    const cards = h.apps.map((a) => '<section class="glass sheen appcard app-' + a.id + '"><div class="top"><div><h2>' + esc(a.name) + '</h2><p class="soft">' + esc(a.what) + "</p></div>" + statusChip(a) + "</div>" +
      (a.facts ? '<div class="facts">' + a.facts.map((f) => '<div class="fact"><b>' + esc(f[1]) + "</b><span>" + esc(f[0]) + "</span></div>").join("") + "</div>" : '<p class="soft facts">No numbers yet.</p>') +
      (a.store ? '<p class="soft storeline">App Store: version ' + esc(a.store.number) + ", " + esc(vstate(a.store.state).toLowerCase()) + (a.store.build ? ", build " + esc(a.store.build) : "") + ".</p>" : a.storeError ? '<p class="soft storeline">App Store: Apple did not answer just now.</p>' : "") +
      '<button class="btn" data-act="open-app" data-app="' + a.id + '">Open ' + esc(a.name) + "</button></section>").join("");
    return needs + '<div class="homegrid"><div class="apps">' + cards + '<p class="next">More apps plug in here as each one gets an admin connection.</p></div>' +
      '<section class="glass panel"><div class="ph"><h2>Latest activity</h2><button class="link" data-act="go" data-view="activity">All activity</button></div>' + feed(h.recent) + "</section></div>";
  }

  // ---- Family Line
  function label(r) { return KIND[r.kind] + " in " + r.family; }
  function vReports() {
    const q = S.queue;
    if (!q) return S.loadErr ? problem(S.loadErr) : loading("Fetching open reports");
    const list = q.reports;
    if (!list.length) return '<section class="glass sheen needs calm"><div class="ring">' + ICON.ok + '</div><div class="grow"><p class="big">No open reports</p><p class="soft">Checked ' + esc(ago(q.at)) + ". When someone reports something in a family book, it shows up here.</p></div></section>";
    const per = short() ? 5 : 6, pages = Math.ceil(list.length / per);
    S.page = Math.min(S.page, pages - 1);
    if (!S.pick && !narrow()) S.pick = rkey(list[0]);
    const pick = list.find((r) => rkey(r) === S.pick);
    const rows = list.slice(S.page * per, S.page * per + per).map((r) => { const d = due(r.created);
      return '<button class="row" data-act="pick" data-key="' + rkey(r) + '"' + (rkey(r) === S.pick ? ' aria-current="true"' : "") + '><span class="t"><span>' + esc(KIND[r.kind]) + "</span>" + (r.held ? '<span class="chip warn">On hold</span>' : "") + "</span>" +
        '<span class="s"><span class="who">' + esc(r.family) + ", " + esc(String(r.reason || "").toLowerCase()) + '</span><span class="when ' + d.cls + '">' + esc(d.short) + "</span></span></button>"; }).join("");
    const pager = pages > 1 ? '<div class="pager"><button class="btn quiet small" data-act="page" data-d="-1"' + (S.page ? "" : " disabled") + ">Previous</button><span>Page " + (S.page + 1) + " of " + pages + '</span><button class="btn quiet small" data-act="page" data-d="1"' + (S.page < pages - 1 ? "" : " disabled") + ">Next</button></div>" : "";
    return '<div class="split' + (pick ? " picked" : "") + '"><section class="glass listp"><div class="rows">' + rows + "</div>" + pager + (q.more ? '<p class="soft pager">Showing the first 25 family books with reports.</p>' : "") + "</section>" +
      (pick ? vReport(pick) : '<section class="glass detail"><p class="empty">Pick a report to look at it.</p></section>') + "</div>";
  }
  function vReport(r) {
    const d = due(r.created), k = rkey(r);
    let thumbs = "";
    for (let i = 0; i < r.photos; i++) thumbs += '<button data-act="zoom" data-n="' + i + '" aria-label="Open picture ' + (i + 1) + '"><img alt="Reported picture ' + (i + 1) + '" loading="lazy" src="/api/app/familyline/thumb?family=' + r.familyId + "&report=" + r.id + "&n=" + i + '"></button>';
    let state, hold = "";
    if (r.gone) state = '<span class="chip">Already gone</span><span class="soft">The family removed this themselves. The report can be closed.</span>';
    else if (r.kind === "member") state = '<span class="soft">This report is about a person, so there is nothing to put on hold.</span>';
    else if (r.held && r.heldHere) { state = '<span class="chip warn">On hold</span><span class="soft">Hidden from the family until this is decided. Held from the hub.</span>'; hold = '<button class="btn quiet" data-act="hold" data-held="0"' + (S.busy ? " disabled" : "") + ">Take off hold</button>"; }
    else if (r.held) state = '<span class="chip warn">On hold</span><span class="soft">The family put this on hold. It stays hidden until it is decided.</span>';
    else { state = '<span class="chip good">Visible to the family</span>'; hold = '<button class="btn" data-act="hold" data-held="1"' + (S.busy ? " disabled" : "") + ">Put on hold</button>"; }
    const dec = S.decide && S.decide.key === k ? S.decide : null;
    const explain = !dec || !dec.action ? "Choose what happens to it." : dec.action === "remove" ? REMOVES[r.kind] + " This cannot be undone." : r.gone ? "Closes every report about it." : "Leaves it in the book, takes it off hold, and closes every report about it.";
    const decide = dec ? '<form class="decide" data-form="decide"><h3>Decide this report</h3><div class="choice">' +
        (r.gone ? "" : '<button type="button" class="btn danger' + (dec.action === "remove" ? " on" : "") + '" aria-pressed="' + (dec.action === "remove") + '" data-act="choose" data-v="remove">Remove for good</button>') +
        '<button type="button" class="btn quiet go' + (dec.action === "keep" ? " on" : "") + '" aria-pressed="' + (dec.action === "keep") + '" data-act="choose" data-v="keep">' + (r.gone ? "Close the report" : "Keep it and close the report") + "</button></div>" +
        '<p class="explain">' + esc(explain) + '</p><label class="field">Hub key<small>Deciding asks for the key again, so it is always you.</small><input type="password" id="dkey" autocomplete="current-password" required></label>' + problem(S.err) +
        '<div class="acts"><button class="btn" type="submit"' + (dec.action && !S.busy ? "" : " disabled") + ">" + (S.busy ? "Working" : dec.action === "remove" ? "Remove for good" : dec.action === "keep" ? (r.gone ? "Close the report" : "Keep and close") : "Confirm") + '</button><button type="button" class="btn quiet" data-act="cancel-decide">Cancel</button></div></form>'
      : problem(S.err) + '<div class="acts">' + hold + '<button class="btn quiet" data-act="decide">Decide</button></div>';
    return '<section class="glass detail' + (dec ? " deciding" : "") + '"><button class="btn quiet small back" data-act="unpick">' + ICON.back + "All reports</button>" +
      '<div class="dhead"><h2>' + esc(label(r)) + '</h2><p class="soft">Reported ' + esc(ago(r.created)) + ' <span class="chip ' + d.cls + '">' + esc(d.text) + "</span></p></div>" +
      '<div class="dbody"><dl class="kv"><dt>Reason</dt><dd>' + esc(cap(r.reason)) + "</dd>" + (r.note ? "<dt>Their note</dt><dd>" + esc(r.note) + "</dd>" : "") + "<dt>Reported by</dt><dd>" + esc(r.reporter || "A former member") + "</dd>" +
      (r.kind === "member" ? "" : "<dt>Added by</dt><dd>" + esc(r.author || "A former member") + "</dd>") + (r.sameTarget > 1 ? "<dt>Reports on this</dt><dd>" + r.sameTarget + " open</dd>" : "") + "</dl>" +
      '<div class="quote">' + esc(r.preview) + "</div>" + (thumbs ? '<div class="thumbs">' + thumbs + "</div>" : "") + '</div><div class="dfoot">' + (dec ? "" : '<div class="statebar">' + state + "</div>") + decide + "</div></section>";
  }
  function vZoom() {
    const r = S.queue && S.queue.reports.find((x) => rkey(x) === S.pick);
    if (S.zoom == null || !r) return "";
    return '<div class="zoom" data-act="unzoom"><div class="glass box"><img alt="Reported picture ' + (S.zoom + 1) + '" src="/api/app/familyline/thumb?family=' + r.familyId + "&report=" + r.id + "&n=" + S.zoom + '">' +
      '<div class="zb"><span class="soft">Picture ' + (S.zoom + 1) + " of " + r.photos + '</span><span>' + (r.photos > 1 ? '<button class="btn quiet small" data-act="zoom" data-n="' + ((S.zoom + r.photos - 1) % r.photos) + '">Previous</button> <button class="btn quiet small" data-act="zoom" data-n="' + ((S.zoom + 1) % r.photos) + '">Next</button> ' : "") +
      '<button class="btn small" data-act="unzoom">Close</button></span></div></div></div>';
  }
  function vFamilies() {
    const f = S.fams;
    if (!f) return S.loadErr ? problem(S.loadErr) : loading("Counting family books");
    const sum = (k) => f.list.reduce((a, x) => a + (x[k] || 0), 0);
    const totals = [["Family books", f.list.length], ["People", sum("members")], ["Memories", sum("memories")], ["Photos", sum("photos")], ["Stored", size(sum("bytes"))]];
    const sorted = f.list.slice().sort((a, b) => S.famSort === "created" ? b.created - a.created : S.famSort === "lastActive" ? b.lastActive - a.lastActive : b.bytes - a.bytes);
    const per = short() ? 4 : 5, pages = Math.max(1, Math.ceil(sorted.length / per)), top = Math.max(1, ...f.list.map((x) => x.bytes));
    S.famPage = Math.min(S.famPage, pages - 1);
    const rows = sorted.slice(S.famPage * per, S.famPage * per + per).map((x) => { const v = S.verify[x.familyId];
      return '<div class="fam"><div><div class="name">' + esc(x.family) + '</div><div class="line">' + esc([many(x.members, "person", "people"), many(x.memories, "memory", "memories"), many(x.photos, "photo", "photos"), many(x.boards, "board", "boards")].join(", ")) + ". Active " + esc(ago(x.lastActive)) + ".</div></div>" +
        '<div class="size"><span class="num">' + esc(size(x.bytes)) + '</span><span class="track"><i data-w="' + Math.round((x.bytes / top) * 100) + '"></i></span></div>' +
        '<div>' + (x.openReports ? '<span class="chip warn">' + many(x.openReports, "report", "reports") + "</span> " : "") + '<button class="btn quiet small" data-act="verify" data-fid="' + x.familyId + '" data-name="' + esc(x.family) + '"' + (v === "busy" ? " disabled" : "") + ">" + (v === "busy" ? "Checking" : "Check photos") + "</button></div>" +
        (v && v !== "busy" ? '<div class="result ' + (v.bad ? "problem" : "soft") + '">' + esc(v.bad ? v.bad + " of " + v.checked + " stored photos no longer match what was uploaded." : v.checked ? "All " + v.checked + " stored photos match what was uploaded." : "No photos stored yet.") + "</div>" : "") + "</div>"; }).join("");
    const sortBtn = (k, t) => '<button aria-pressed="' + (S.famSort === k) + '" data-act="fam-sort" data-k="' + k + '">' + t + "</button>";
    return '<div class="totals">' + totals.map((t) => '<div class="glass fact"><b>' + esc(t[1]) + "</b><span>" + esc(t[0]) + "</span></div>").join("") + "</div>" +
      '<section class="glass famp"><div class="ph"><p class="soft">Totals only. What families write stays private. ' + esc(size(sum("bytes"))) + " of the 5 GB the free hosting plan holds" + (sum("bytes") > 3.5e9 ? ": time to move to the paid plan" : "") + '.</p><div class="tabs">' + sortBtn("bytes", "Most stored") + sortBtn("lastActive", "Last active") + sortBtn("created", "Newest") + "</div></div>" +
      '<div class="fams">' + (rows || '<p class="empty">No family books yet.</p>') + "</div>" +
      (pages > 1 ? '<div class="pager"><button class="btn quiet small" data-act="fam-page" data-d="-1"' + (S.famPage ? "" : " disabled") + ">Previous</button><span>Page " + (S.famPage + 1) + " of " + pages + '</span><button class="btn quiet small" data-act="fam-page" data-d="1"' + (S.famPage < pages - 1 ? "" : " disabled") + ">Next</button></div>" : "") +
      (f.capped ? '<p class="soft pager">Showing the first 500 family books.</p>' : "") + "</section>";
  }
  function vStore() {
    const d = S.store;
    if (!d) return S.storeErr ? (S.storeSetup ? '<section class="glass panel"><h2>Not connected to Apple yet</h2><p class="soft">Add the three Apple key secrets to the repository and the hub will show builds, review status and testers here.</p></section>' : problem(S.storeErr)) : loading("Asking Apple");
    const v = d.version, editable = v && /PREPARE_FOR_SUBMISSION|REJECTED|INVALID_BINARY/.test(v.state);
    const vcard = v ? '<section class="glass sheen vcard"><div class="top"><div><h2>Version ' + esc(v.number) + '</h2><p class="soft">' + (v.build ? "Uses build " + esc(v.build) + "." : "No build chosen yet.") + (v.release === "MANUAL" ? " Goes live only when you release it." : "") + '</p></div><span class="chip ' + (VTONE[v.state] || "") + '">' + esc(vstate(v.state)) + "</span></div>" +
        (v.state === "PREPARE_FOR_SUBMISSION" ? '<p class="soft note">Sending it to Apple for review happens on Apple\'s site, on your say-so.</p>' : "") + "</section>" : '<section class="glass vcard"><p class="soft">No App Store version yet.</p></section>';
    const per = short() ? 3 : 4;
    const builds = d.builds.slice(0, per).map((b) => { const st = buildState(b), cur = v && b.id === v.buildId, can = editable && !cur && !b.expired && (!b.processing || b.processing === "VALID") && st[1] !== "bad";
      return '<div class="item"><div><div class="name">Build ' + esc(b.number) + '</div><div class="line">Uploaded ' + esc(ago(b.uploaded)) + '</div></div><div class="tags"><span class="chip ' + st[1] + '">' + esc(st[0]) + "</span>" +
        (cur ? '<span class="chip">On the store version</span>' : can ? '<button class="btn quiet small" data-act="use-build" data-id="' + esc(b.id) + '" data-n="' + esc(b.number) + '"' + (S.busy ? " disabled" : "") + ">Use this build</button>" : "") + "</div></div>"; }).join("");
    const ext = d.groups.find((g) => !g.internal), add = S.addTester;
    const groups = d.groups.map((g) => '<div class="group"><h3>' + esc(g.name) + ' <span class="soft">' + (g.internal ? "your own team" : "outside testers") + "</span></h3>" +
      (g.testers.length ? g.testers.map((t) => '<div class="item"><div class="name mail">' + esc(t.email || t.name || "Someone") + '</div><span class="chip ' + (t.state === "INSTALLED" ? "good" : "") + '">' + esc(TSTATE[t.state] || plain(t.state) || "Added") + "</span></div>").join("") : '<p class="soft">Nobody yet.</p>') + "</div>").join("");
    const addForm = add ? '<form class="decide" data-form="tester"><h3>Add a tester to ' + esc(add.name) + '</h3><label class="field">Their email<input type="email" id="temail" autocomplete="off" required></label><label class="field">First name<small>Optional.</small><input type="text" id="tfirst" maxlength="50" autocomplete="off"></label>' +
        '<label class="field">Hub key<small>Apple emails them an invite, so this step asks for the key.</small><input type="password" id="tkey" autocomplete="current-password" required></label>' + problem(S.err) +
        '<div class="acts"><button class="btn" type="submit"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Working" : "Send the invite") + '</button><button type="button" class="btn quiet" data-act="cancel-tester">Cancel</button></div></form>'
      : (ext ? '<div class="acts"><button class="btn quiet" data-act="add-tester" data-id="' + esc(ext.id) + '" data-name="' + esc(ext.name) + '">Add a tester</button></div>' : "") + (S.err ? problem(S.err) : "");
    return '<div class="storegrid"><div class="storecol">' + vcard + '<section class="glass panel grow"><div class="ph"><h2>Builds</h2><span class="soft">Checked ' + esc(ago(d.at)) + '</span></div><div class="items">' + (builds || '<p class="empty">No builds yet.</p>') + "</div></section></div>" +
      '<section class="glass panel"><div class="ph"><h2>Testers</h2></div><div class="items grow">' + (groups || '<p class="empty">No tester groups yet.</p>') + "</div>" + addForm + "</section></div>";
  }
  function vActivity() {
    if (!S.log) return loading("Fetching the log");
    return '<section class="glass panel">' + feed(S.log.entries) + '<div class="pager"><button class="btn quiet small" data-act="log-newer"' + (S.logTrail.length ? "" : " disabled") + '>Newer</button><span></span><button class="btn quiet small" data-act="log-older"' + (S.log.more ? "" : " disabled") + ">Older</button></div></section>";
  }

  // --------------------------------------------------------------- frame
  function vShell() {
    const n = attention(), fa = S.home && S.home.apps.find((a) => a.id === "familyline"), flCount = fa && fa.attention ? '<span class="count">' + fa.attention + "</span>" : "";
    const cur = (v) => (S.view === v ? ' aria-current="page"' : "");
    const rail = '<nav class="glass rail" aria-label="Hub"><div class="mark">' + ICON.mark + "<span>Challenge Hub</span></div>" +
      '<button class="nav" data-act="go" data-view="home"' + cur("home") + ">" + ICON.home + '<span class="label">Home</span></button>' +
      '<p class="group">Apps</p><button class="nav app-familyline" data-act="open-app" data-app="familyline"' + cur("familyline") + '><span class="appdot"><i></i></span><span class="label">Family Line</span>' + flCount + "</button>" +
      '<p class="group">Record</p><button class="nav" data-act="go" data-view="activity"' + cur("activity") + ">" + ICON.log + '<span class="label">Activity</span></button>' +
      '<div class="foot"><p class="soft">This window</p><p><b>' + esc(S.window || "") + "</b></p>" + (S.install ? '<button class="btn small" data-act="install">Install as an app</button>' : "") + '<button class="btn quiet small" data-act="signout">Sign out</button></div></nav>';
    let title = "Home", sub = "Everything we run, in one place.", right = '<button class="btn quiet small" data-act="refresh">Check again</button>', stage = "", cls = "";
    if (S.view === "home") stage = vHome();
    if (S.view === "familyline") {
      title = "Family Line"; cls = "app-familyline"; sub = fa ? (fa.up ? "Server running" : "Server not responding") + (fa.facts ? ", week " + fa.facts[2][1] : "") + "." : "";
      const badge = (tab) => { const n = fa && (fa.needs || []).filter((x) => x.tab === tab).reduce((a, x) => a + x.count, 0); return n ? '<span class="count">' + n + "</span>" : ""; };
      right = '<div class="tabs"><button aria-pressed="' + (S.tab === "reports") + '" data-act="tab" data-tab="reports">Reports' + badge("reports") + '</button><button aria-pressed="' + (S.tab === "families") + '" data-act="tab" data-tab="families">Family books</button><button aria-pressed="' + (S.tab === "store") + '" data-act="tab" data-tab="store">App Store' + badge("store") + "</button></div>" + right;
      stage = (S.loadErr && (S.tab === "reports" ? S.queue : S.fams) ? problem(S.loadErr) : "") + (S.tab === "reports" ? vReports() : S.tab === "store" ? vStore() : vFamilies());
    }
    if (S.view === "activity") { title = "Activity"; sub = "Everything done through the hub, newest first."; stage = vActivity(); }
    const bottom = '<nav class="glass bottombar" aria-label="Hub"><button data-act="go" data-view="home"' + cur("home") + ">" + ICON.home + 'Home</button><button class="app-familyline" data-act="open-app" data-app="familyline"' + cur("familyline") + '>' + ICON.app + 'Family Line' + (n ? '<span class="count">' + n + "</span>" : "") + '</button><button data-act="go" data-view="activity"' + cur("activity") + ">" + ICON.log + "Activity</button></nav>";
    return '<div class="shell">' + rail + '<main class="main ' + cls + '"><header class="head"><div><h1>' + title + '</h1><p class="sub">' + esc(sub) + '</p></div><div class="right">' + right + '</div></header><div class="stage">' + stage + "</div></main></div>" + bottom + vZoom() +
      (S.toast ? '<div class="glass toast" role="status">' + esc(S.toast) + "</div>" : "");
  }

  function render() {
    // Keep whatever is being typed, and where the cursor is, across a redraw.
    const keep = {}; root.querySelectorAll("input[id]").forEach((i) => (keep[i.id] = i.value));
    const active = document.activeElement && document.activeElement.id;
    root.innerHTML = S.signedIn === null ? '<p class="boot">Opening the hub</p>' : S.signedIn ? vShell() : vGate();
    for (const id in keep) { const i = document.getElementById(id); if (i) i.value = keep[id]; }
    if (active) { const i = document.getElementById(active); if (i) i.focus(); }
    root.querySelectorAll("[data-w]").forEach((el) => (el.style.width = el.dataset.w + "%"));
  }

  // ------------------------------------------------------------- actions
  const picked = () => S.queue && S.queue.reports.find((r) => rkey(r) === S.pick);
  const ACT = {
    go(el) { S.view = el.dataset.view; S.err = ""; S.decide = null; S.zoom = null; if (S.view === "activity") { S.log = null; S.logTrail = []; S.logAt = 0; } render(); load(); },
    "open-app"(el) { S.view = el.dataset.app; if (el.dataset.tab) S.tab = el.dataset.tab; S.err = ""; S.zoom = null; render(); load(); },
    tab(el) { S.tab = el.dataset.tab; S.err = ""; S.decide = null; S.addTester = null; render(); load(); },
    refresh() { if (S.view === "familyline" && S.tab === "families") S.fams = null; if (S.view === "familyline" && S.tab === "store") { S.store = null; render(); loadStore(true).then(() => { render(); toast("Checked just now"); }); return; } if (S.view === "activity") { S.log = null; S.logTrail = []; S.logAt = 0; } render(); load().then(() => toast("Checked just now")); },
    pick(el) { S.pick = el.dataset.key; S.decide = null; S.err = ""; S.zoom = null; render(); },
    unpick() { S.pick = null; S.decide = null; S.err = ""; render(); },
    page(el) { S.page += Number(el.dataset.d); if (!narrow()) S.pick = null; S.decide = null; render(); },
    zoom(el, ev) { ev.stopPropagation(); S.zoom = Number(el.dataset.n); render(); },
    unzoom(el, ev) { if (ev.target.closest(".box") && !ev.target.closest("[data-act=unzoom].btn")) return; S.zoom = null; render(); },
    async hold(el) {
      const r = picked(); if (!r) return;
      S.busy = true; S.err = ""; render();
      const res = await fl("POST", "hold", { familyId: r.familyId, reportId: r.id, held: el.dataset.held === "1", label: label(r) });
      S.busy = false;
      if (!res.ok) { S.err = res.data.message || "That did not go through."; render(); return; }
      await load(); toast(el.dataset.held === "1" ? "On hold. The family no longer sees it." : "Off hold. The family sees it again.");
    },
    decide() { const r = picked(); if (r) { S.decide = { key: rkey(r), action: r.gone ? "keep" : null }; S.err = ""; render(); const i = document.getElementById("dkey"); if (i) i.focus(); } },
    choose(el) { if (S.decide) { S.decide.action = el.dataset.v; S.err = ""; render(); } },
    "cancel-decide"() { S.decide = null; S.err = ""; render(); },
    async "use-build"(el) {
      if (!S.store || !S.store.version) return;
      S.busy = true; S.err = ""; render();
      const res = await fl("POST", "usebuild", { versionId: S.store.version.id, buildId: el.dataset.id, label: el.dataset.n });
      S.busy = false;
      if (!res.ok) { S.err = res.data.message || "That did not go through."; render(); return; }
      await loadStore(true); render(); toast("The App Store version now uses build " + el.dataset.n);
    },
    "add-tester"(el) { S.addTester = { id: el.dataset.id, name: el.dataset.name }; S.err = ""; render(); const i = document.getElementById("temail"); if (i) i.focus(); },
    "cancel-tester"() { S.addTester = null; S.err = ""; render(); },
    "fam-sort"(el) { S.famSort = el.dataset.k; S.famPage = 0; render(); },
    "fam-page"(el) { S.famPage += Number(el.dataset.d); render(); },
    async verify(el) {
      const fid = el.dataset.fid; S.verify[fid] = "busy"; render();
      const res = await fl("POST", "verify", { familyId: fid, label: el.dataset.name });
      S.verify[fid] = res.ok ? { checked: res.data.checked, bad: res.data.bad.length } : null;
      if (!res.ok) toast("The check did not finish. Try again.");
      render();
    },
    async "log-older"() { const last = S.log.entries[S.log.entries.length - 1]; if (!last) return; S.logTrail.push(S.logAt || 0); S.logAt = last.id; await loadLog(S.logAt); render(); },
    async "log-newer"() { S.logAt = S.logTrail.pop() || 0; await loadLog(S.logAt); render(); },
    async install() { const e = S.install; S.install = null; render(); if (e) { e.prompt(); } },
    async signout() { await api("DELETE", "/api/session", {}); S.signedIn = false; S.home = S.queue = S.fams = S.log = null; S.err = ""; render(); }
  };
  root.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-act]");
    if (el && ACT[el.dataset.act] && !el.disabled) ACT[el.dataset.act](el, ev);
  });
  root.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const kind = ev.target.dataset.form;
    if (S.busy) return;
    if (kind === "signin") {
      S.busy = true; S.err = ""; render();
      const res = await api("POST", "/api/session", { key: document.getElementById("key").value, window: document.getElementById("window").value });
      S.busy = false;
      if (!res.ok) { S.err = res.data.message || "That did not work."; render(); return; }
      document.getElementById("key").value = "";
      S.signedIn = true; S.window = res.data.window; S.view = "home"; render(); load();
    }
    if (kind === "tester" && S.addTester) {
      const email = document.getElementById("temail").value.trim();
      S.busy = true; S.err = ""; render();
      const res = await fl("POST", "tester", { groupId: S.addTester.id, label: S.addTester.name, email, firstName: document.getElementById("tfirst").value, key: document.getElementById("tkey").value });
      S.busy = false;
      if (!res.ok) { S.err = res.data.message || "That did not go through. Nobody was invited."; render(); return; }
      for (const id of ["temail", "tfirst", "tkey"]) { const i = document.getElementById(id); if (i) i.value = ""; }
      S.addTester = null; await loadStore(true); render(); toast("Invite on its way to " + email);
    }
    if (kind === "decide") {
      const r = picked(), dec = S.decide;
      if (!r || !dec || !dec.action) return;
      S.busy = true; S.err = ""; render();
      const res = await fl("POST", "decide", { familyId: r.familyId, reportId: r.id, action: dec.action, key: document.getElementById("dkey").value, label: label(r) });
      S.busy = false;
      if (!res.ok) { S.err = res.data.message || "That did not go through. Nothing was changed."; render(); return; }
      const i = document.getElementById("dkey"); if (i) i.value = "";
      S.decide = null; S.pick = null; await load(); toast(dec.action === "remove" ? "Removed for good. The report is closed." : "Kept. The report is closed.");
    }
  });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && S.zoom != null) { S.zoom = null; render(); } });

  // A quiet check once a minute while the window is open, unless something is being typed or decided.
  setInterval(() => { if (S.signedIn && !document.hidden && !S.decide && !S.addTester && !S.busy && !(document.activeElement && document.activeElement.tagName === "INPUT")) load(); }, 60000);
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); S.install = e; if (S.signedIn) render(); });
  window.addEventListener("appinstalled", () => { S.install = null; render(); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

  (async () => {
    const r = await api("GET", "/api/session");
    S.signedIn = !!(r.ok && r.data.signedIn); S.ready = !r.ok || r.data.ready !== false; S.window = (r.data && r.data.window) || "";
    render(); load();
  })();
})();
