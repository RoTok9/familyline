/* Family Line: a family book everyone writes in. Plain JavaScript, no build step. */
(function () {
  "use strict";
  const LT = window.LT;
  const $ = (s, r) => (r || document).querySelector(s);
  const app = $("#app"), sheetEl = $("#sheet"), toastEl = $("#toast"), pick = $("#pick");
  const Cap = window.Capacitor;
  const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const Plug = (Cap && Cap.Plugins) || {};
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const INKS = ["spruce", "plum", "ocean", "rust", "gold", "berry", "slate", "moss"];
  const REASONS = [["unkind", "Unkind or hurtful"], ["private", "Shares something private"], ["explicit", "Explicit or inappropriate"], ["notmine", "Not theirs to share"], ["other", "Something else"]];
  const ICON = {
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
    week: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path d="M10 9.2a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9"/><path d="M12 14h0"/></svg>',
    family: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.3"/><path d="M2.5 20c.4-3.3 2.6-5.5 5.5-5.5s5.1 2.2 5.5 5.5"/><path d="M15 14.6c3-.6 5.7 1.4 6.2 4.9"/></svg>',
    board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><rect x="6.5" y="8" width="5" height="5"/><path d="M14.5 9h3M14.5 12.5h3M6.5 16.5h11"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    heart: '<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5S3.5 15.4 3.5 9.3A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 2.3C20.5 15.4 12 20.5 12 20.5z"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>'
  };

  const MAX_BOOKS = 12; // how many books one phone or tablet can keep
  const S = { creds: null, books: [], adding: false, invite: null, st: null, memories: null, tab: "book", stack: [], pre: "welcome", busy: false, err: "", week: null, draft: null, boards: null, pin: null, prefs: { size: "standard", remind: false } };

  // ------------------------------------------------------------ storage
  const store = {
    async get(k) { try { if (native && Plug.Preferences) return (await Plug.Preferences.get({ key: k })).value; return localStorage.getItem(k); } catch (e) { return null; } },
    async set(k, v) { try { if (native && Plug.Preferences) return await Plug.Preferences.set({ key: k, value: v }); localStorage.setItem(k, v); } catch (e) {} },
    async del(k) { try { if (native && Plug.Preferences) return await Plug.Preferences.remove({ key: k }); localStorage.removeItem(k); } catch (e) {} }
  };

  // ------------------------------------------------------------ server
  async function api(method, path, body, rawHeaders) {
    const h = {}, mine = S.creds;
    if (mine) h.authorization = "Bearer " + mine.auth;
    let b;
    if (rawHeaders) { b = body; Object.assign(h, rawHeaders); }
    else if (body) { h["content-type"] = "application/json"; b = JSON.stringify(body); }
    let r;
    try { r = await fetch(LT.api + path, { method, headers: h, body: b }); }
    catch (e) { throw new Error("Family Line can't be reached right now. Check your connection and try again."); }
    const data = await r.json().catch(() => ({}));
    if (S.creds !== mine) return new Promise(() => {}); // they opened another book while this was on its way
    if (r.status === 401 && mine && path.indexOf("/v1/f/") === 0) { await forgetBook(); render(); throw new Error("You were signed out of that book on this device. Sign in with a new code from someone in it."); }
    if (!r.ok) { const e = new Error(data.message || "That did not work. Try again."); e.code = data.error; throw e; }
    return data;
  }
  const photoCache = new Map();
  function photoUrl(id, size) {
    const k = id + ":" + size;
    if (!photoCache.has(k)) {
      photoCache.set(k, fetch(LT.api + (id.indexOf("pin:") === 0 ? "/v1/f/pins/" + id.slice(4) + "/photo" : "/v1/f/photos/" + id) + (size === "thumb" ? "?size=thumb" : ""), { headers: { authorization: "Bearer " + S.creds.auth } })
        .then((r) => { if (!r.ok) throw new Error("photo"); return r.blob(); }).then((b) => URL.createObjectURL(b)).catch((e) => { photoCache.delete(k); throw e; }));
    }
    return photoCache.get(k);
  }
  const seen = "IntersectionObserver" in window ? new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); fill(e.target); } }, { rootMargin: "700px" }) : null;
  function fill(img) { photoUrl(img.dataset.photo, img.dataset.size || "full").then((u) => { img.src = u; }).catch(() => { img.alt = "This photo could not be loaded."; }); }
  function hydrate() { document.querySelectorAll("img[data-photo]:not([data-on])").forEach((img) => { img.dataset.on = "1"; if (seen && img.dataset.size === "thumb") seen.observe(img); else fill(img); }); }

  // ------------------------------------------------------------ helpers
  const member = (id) => (S.st && S.st.members.find((m) => m.id === id)) || { id, name: "Former member", ink: "slate", gone: true };
  const who = (id) => { const m = member(id); return '<span class="who" data-ink="' + m.ink + '">' + esc(m.name) + "</span>"; };
  const isOrganizer = () => S.st && S.st.me.role === "organizer";
  const fmtCode = (c) => String(c || "").replace(/(.{3})(?=.)/g, "$1-");
  function stamp(m) { const y = "'" + String(m.year).slice(-2); const mo = m.month ? MONTHS[m.month - 1].slice(0, 3).toUpperCase() : ""; return m.month && m.day ? mo + " " + m.day + " " + y : m.month ? mo + " " + y : String(m.year); }
  function longDate(m) { return m.month && m.day ? MONTHS[m.month - 1] + " " + m.day + ", " + m.year : m.month ? MONTHS[m.month - 1] + " " + m.year : String(m.year); }
  function weekLabel(key) { const p = key.split("-W"); return "Week " + Number(p[1]) + ", " + p[0]; }
  function ago(ts) { const d = new Date(ts); return MONTHS[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear(); }
  let toastTimer;
  function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600); }
  function sheet(html) { sheetEl.innerHTML = '<div class="panel" role="dialog" aria-modal="true">' + html + "</div>"; sheetEl.hidden = false; const f = $("textarea, input, select, button", sheetEl); if (f && f.matches("textarea, input")) f.focus(); hydrate(); }
  function closeSheet() { sheetEl.hidden = true; sheetEl.innerHTML = ""; S.pin = null; }
  const problem = (msg) => (msg ? '<p class="problem" role="alert">' + esc(msg) + "</p>" : "");
  function applySize() {
    let base = window.innerWidth >= 820 ? 20 : 18; // a little larger on a tablet
    try { const t = document.createElement("span"); t.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden"; t.textContent = "x"; document.body.appendChild(t); const px = parseFloat(getComputedStyle(t).fontSize); t.remove(); if (px > 17) base = Math.min(30, Math.max(base, px + 1)); } catch (e) {}
    const mult = { standard: 1, large: 1.17, largest: 1.34 }[S.prefs.size] || 1;
    document.documentElement.style.fontSize = Math.round(base * mult) + "px";
  }

  // ------------------------------------------------------------ session
  async function boot() {
    try { S.prefs = Object.assign(S.prefs, JSON.parse((await store.get("lt.prefs")) || "{}")); } catch (e) {}
    applySize();
    await loadBooks();
    try { if (native && Plug.StatusBar) Plug.StatusBar.setStyle({ style: "DARK" }); } catch (e) {}
    render();
    if (S.creds) refresh();
    // An invite link opens the app here: familyline://join/CODE from the invite page, or the page's own address.
    try {
      if (native && Plug.App) { Plug.App.addListener("appUrlOpen", (e) => openInvite(e && e.url)); Plug.App.getLaunchUrl().then((r) => { if (r && r.url) openInvite(r.url); }).catch(() => {}); }
      else if (/[#&]join=/.test(location.hash)) openInvite(location.hash);
    } catch (e) {}
  }
  function codeFromLink(url) {
    const m = /^familyline:\/\/join\/?([A-Za-z0-9-]*)/i.exec(url) || /\/j\/?#([A-Za-z0-9-]+)/.exec(url) || /[#&]join=([A-Za-z0-9-]+)/.exec(url);
    const c = m ? m[1].replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12) : "";
    return c.length >= 6 ? c : "";
  }
  async function openInvite(url) {
    const code = codeFromLink(String(url || "")); if (!code) return;
    if (S.invite && S.invite.code === code && S.pre === "join") return; // the same link can be reported twice at launch
    if (S.creds && !canAdd()) return toast("This device already keeps " + MAX_BOOKS + " books.");
    closeSheet(); S.invite = { code, name: "", people: 0 }; S.err = ""; S.fresh = true; S.adding = !!S.creds; S.pre = "join"; render(); window.scrollTo(0, 0);
    try {
      const r = await api("POST", "/v1/peek", { code, have: S.books.map((b) => b.familyId) });
      if (!S.invite || S.invite.code !== code) return;
      if (r.already) {
        const b = S.books.find((x) => x.familyId === r.already); S.invite = null; S.adding = false; S.pre = "welcome";
        if (b && b !== S.creds) await openBook(b); else render();
        return toast("You are already in " + (r.name || "this book"));
      }
      S.invite.name = r.name; S.invite.people = r.people; render();
    } catch (e) { if (S.invite && S.invite.code === code) { S.invite.err = e.message; render(); } } // kept on the invite, since a refresh clears S.err
  }
  async function savePrefs() { await store.set("lt.prefs", JSON.stringify(S.prefs)); }

  // ------------------------------------------------------------ books on this device
  // One person can be in several books (their family, their in-laws, a group of friends). Each book is its own
  // membership with its own key, so the device keeps a short list and remembers which one is open.
  const bookOf = (c) => ({ auth: c.auth, familyId: c.familyId || String(c.auth).split(".")[0], name: c.name || "", me: c.me || "" });
  async function saveBooks() { await store.set("lt.books", JSON.stringify({ cur: S.creds ? S.creds.auth : null, list: S.books })); }
  async function loadBooks() {
    let saved = null, old = null;
    try { saved = JSON.parse((await store.get("lt.books")) || "null"); } catch (e) {}
    S.books = saved && Array.isArray(saved.list) ? saved.list.filter((b) => b && b.auth).map(bookOf) : [];
    S.creds = S.books.find((b) => saved && b.auth === saved.cur) || S.books[0] || null;
    // Version 1.0 kept a single sign-in under "lt.creds". Carry it over, and only remove the old copy once the new one is safely written.
    try { old = JSON.parse((await store.get("lt.creds")) || "null"); } catch (e) {}
    if (old && old.auth) {
      let b = S.books.find((x) => x.auth === old.auth);
      if (!b) { b = bookOf(old); S.books = S.books.filter((x) => x.familyId !== b.familyId).concat([b]); }
      S.creds = b; await saveBooks();
      let back = null; try { back = JSON.parse((await store.get("lt.books")) || "null"); } catch (e) {}
      if (back && Array.isArray(back.list) && back.list.some((x) => x && x.auth === old.auth)) await store.del("lt.creds");
    }
  }
  function clearBook() {
    photoCache.forEach((p) => p.then((u) => URL.revokeObjectURL(u)).catch(() => {})); photoCache.clear();
    S.st = null; S.memories = null; S.week = null; S.favs = null; S.boards = null; S.draft = null; S.pin = null; S.stack = []; S.tab = "book"; S.err = ""; S.busy = false;
  }
  async function forgetBook() {
    const gone = S.creds; S.books = S.books.filter((b) => b !== gone); clearBook(); S.tour = null; S.adding = false; S.pre = "welcome"; S.creds = S.books[0] || null;
    await saveBooks(); if (S.creds) refresh();
  }
  async function enter(creds) {
    const b = bookOf(creds); S.books = S.books.filter((x) => x.familyId !== b.familyId).concat([b]);
    clearBook(); S.creds = b; S.adding = false; S.invite = null; S.pre = "welcome"; await saveBooks(); render(); window.scrollTo(0, 0); await refresh();
  }
  async function openBook(b) {
    if (!b || b === S.creds) return;
    clearBook(); S.tour = null; S.adding = false; S.creds = b; await saveBooks(); render(); window.scrollTo(0, 0); await refresh();
  }
  async function refresh(quiet) {
    try {
      const [st, list] = await Promise.all([api("GET", "/v1/f/state"), api("GET", "/v1/f/memories")]);
      S.st = st; S.memories = list.memories; S.err = "";
      if (S.creds && (S.creds.name !== st.family.name || S.creds.me !== st.me.name)) { S.creds.name = st.family.name; S.creds.me = st.me.name; saveBooks(); }
    } catch (e) { if (!quiet) S.err = e.message; }
    render();
  }
  const canAdd = () => S.books.length < MAX_BOOKS;
  const bookName = (b) => b.name || (b === S.creds && S.st ? S.st.family.name : "A family book");
  function booksList() {
    return '<ul class="books">' + S.books.map((b, i) => '<li><button class="bookrow" data-act="book-open" data-i="' + i + '"' + (b === S.creds ? ' aria-current="true"' : "") + '><span class="n">' + esc(bookName(b)) + "</span>" + (b === S.creds ? "<small>Open now</small>" : '<small class="go">Open</small>') + "</button></li>").join("") + "</ul>";
  }
  const addButtons = (cls) => canAdd()
    ? '<button class="btn ' + cls + '" data-act="book-add" data-to="join">Join another book</button><button class="btn quiet ' + cls + '" data-act="book-add" data-to="start">Start a new book</button>'
    : '<p class="hint">One device can keep up to ' + MAX_BOOKS + " books.</p>";

  // ------------------------------------------------------------ views before sign-in
  // ------------------------------------------------------------ first-run tour (five short steps, shown once after starting or joining)
  function tourSteps() {
    const fam = S.st ? S.st.family.name : "your family book";
    return [
      { icon: ICON.book, title: "Welcome to " + fam, say: "So glad you\u2019re here! This is your family\u2019s own private book. Only the people you invite can see what\u2019s inside." },
      { icon: ICON.plus, title: "Share a memory", say: "Pick a photo or two and tell the story behind it. Everyone who was there can add how they remember it, so you get the whole story." },
      { icon: ICON.board, title: "Make a board for anything", say: "A board gathers photos around one idea, like \u201CGram\u2019s best sleeping spots\u201D or \u201CLake trips.\u201D Anyone in the family can pin to it." },
      { icon: ICON.week, title: "A new question every Monday", say: "Each week the whole family gets one fun question. Answer it, read what everyone else said, and it all stays in the book." },
      { icon: ICON.family, title: "Bring everyone in", say: "Your invite code is on the Family tab, ready to send to the people you love. Tap anyone\u2019s name there to see all their photos and posts." }
    ];
  }
  function viewTour() {
    const steps = tourSteps(), i = Math.min(S.tour.i, steps.length - 1), st = steps[i], last = i === steps.length - 1;
    const beads = steps.map((x, k) => (k ? "<b></b>" : "") + '<i class="' + (k === i ? "on" : k < i ? "done" : "") + '"></i>').join("");
    const firstMemory = last && S.tour.fresh && S.memories && !S.memories.length;
    return '<div class="welcome tour"><div class="inner"><div class="beads" aria-hidden="true">' + beads + '</div><p class="step">Step ' + (i + 1) + " of " + steps.length + '</p>' +
      '<div class="art">' + st.icon + "</div><h1>" + esc(st.title) + '</h1><p class="say">' + esc(st.say) + "</p></div>" +
      '<div class="inner stack">' + (last
        ? (firstMemory ? '<button class="btn wide first" data-act="tour-done" data-then="compose">Add the first memory</button><button class="btn wide quiet" data-act="tour-done">Open the book</button>' : '<button class="btn wide first" data-act="tour-done">Open the book</button>')
        : '<button class="btn wide first" data-act="tour-next">Next</button>') +
      '<div class="foot">' + (i ? '<button class="link" data-act="tour-back">Back</button>' : "<span></span>") + (last ? "" : '<button class="link" data-act="tour-done">Skip</button>') + "</div></div></div>";
  }

  function viewWelcome() {
    return '<div class="welcome"><div class="inner"><div class="mark">Family Line</div><div class="table"></div>' +
      '<div class="seats">' + INKS.slice(1, 7).map((i) => '<i data-ink="' + i + '"></i>').join("") + "</div>" +
      '<p class="say">A family book everyone writes in. Add a memory, and the people who were there add their side of it.</p></div>' +
      '<div class="inner stack"><button class="btn wide first" data-act="pre" data-to="start">Start a family book</button>' +
      '<button class="btn wide quiet" data-act="pre" data-to="join">Join with an invite code</button>' +
      '<button class="link" data-act="pre" data-to="signin">Already a member? Sign in with a code</button></div></div>';
  }
  function setupFrame(title, inner) {
    return '<div class="frame setup"><div class="top"><button class="back" data-act="pre" data-to="welcome">' + ICON.back + (S.adding ? "Back to " + esc(S.creds ? bookName(S.creds) : "your book") : "Back") + '</button><h1></h1></div><div class="main"><h2>' + title + "</h2>" + inner + "</div></div>";
  }
  const myName = () => { const n = S.adding ? (S.st ? S.st.me.name : S.creds && S.creds.me) : ""; return n ? ' value="' + esc(n) + '"' : ""; };
  const agreeBox = '<label class="check"><input type="checkbox" id="agree"><span>I agree to the <button type="button" class="link" style="display:inline;padding:0;min-height:0" data-act="open" data-url="terms.html">Terms</button> and the family rules: be kind, and only share what is yours to share. Hurtful or explicit content is not allowed and can be reported and removed.</span></label>';
  function viewStart() {
    return setupFrame(S.adding ? "Start a new book" : "Start a family book", '<p class="hint" style="margin-top:.5rem">' + (S.adding ? "For another side of the family, or for a group of friends. You will get an invite code to send them. Your other books stay just as they are." : "You will get an invite code to send to your family.") + "</p>" +
      '<label class="field">Your name<small>' + (S.adding ? "What the people in this book call you." : "What your family calls you.") + '</small><input type="text" id="name" maxlength="40" autocomplete="given-name" autocapitalize="words"' + myName() + "></label>" +
      '<label class="field">Name of the book<small>The title on the cover. For example, The Hartwell Family' + (S.adding ? " or The Lake House Crew" : "") + '.</small><input type="text" id="familyName" maxlength="60" autocapitalize="words"></label><div class="name-idea" data-for="familyName"></div>' + agreeBox + problem(S.err) +
      '<button class="btn wide" style="margin-top:1.3rem" data-act="create"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Starting your book" : "Start the book") + "</button>");
  }
  function viewJoin() {
    const inv = S.invite, named = inv && inv.name;
    const hint = named ? "You were invited to this book" + (inv.people ? ". " + inv.people + (inv.people === 1 ? " person is" : " people are") + " in it so far" : "") + ". Add your name to join." + (S.adding ? " Your other books stay just as they are." : "")
      : "Ask whoever invited you for the nine-letter code." + (S.adding ? " Your other books stay just as they are." : "");
    return setupFrame(named ? "Join " + esc(inv.name) : S.adding ? "Join another book" : "Join your family", '<p class="hint" style="margin-top:.5rem">' + hint + "</p>" +
      '<label class="field">Invite code<input type="text" id="code" maxlength="14" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="ABC-DEF-GHJ" style="font-family:var(--mono);letter-spacing:.08em"' + (inv ? ' value="' + esc(fmtCode(inv.code)) + '"' : "") + "></label>" +
      '<label class="field">Your name<small>' + (S.adding || named ? "What the people in this book call you." : "What your family calls you.") + '</small><input type="text" id="name" maxlength="40" autocomplete="given-name" autocapitalize="words"' + myName() + "></label>" + agreeBox + problem(S.err || (inv && inv.err) || "") +
      '<button class="btn wide" style="margin-top:1.3rem" data-act="join"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Joining" : "Join the book") + "</button>");
  }
  function viewSignin() {
    return setupFrame("Sign in with a code", '<p class="hint" style="margin-top:.5rem">' + (S.adding ? "For a book you already belong to on another phone or tablet. Make a sign-in code there from the Family tab, or ask an organizer in that book for one. It works once and lasts two days." : "For a new phone or tablet. An organizer in your family can make a sign-in code for you from the Family tab. It works once and lasts two days.") + "</p>" +
      '<label class="field">Sign-in code<input type="text" id="code" maxlength="14" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="ABC-DEF-GHJ" style="font-family:var(--mono);letter-spacing:.08em"></label>' + problem(S.err) +
      '<button class="btn wide" style="margin-top:1.3rem" data-act="signin"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? "Signing in" : "Sign in") + "</button>");
  }

  // ------------------------------------------------------------ frame
  function frame(inner, opts) {
    opts = opts || {};
    const tabs = [["book", "Book", ICON.book], ["boards", "Boards", ICON.board], ["week", "This week", ICON.week], ["family", "Family", ICON.family]];
    const dot = (t) => (t === "week" && S.st && !S.st.question.answered) || (t === "family" && S.st && S.st.openReports) ? '<span class="dot" aria-label="Something new"></span>' : "";
    const years = S.memories ? [...new Set(S.memories.map((m) => m.year))] : [];
    const count = (y) => S.memories.filter((m) => m.year === y).length;
    const switcher = (cls) => '<button class="switch ' + cls + '" data-act="books" aria-label="' + esc((S.st ? S.st.family.name : LT.name) + ". Your books") + '"><span>' + esc(S.st ? S.st.family.name : LT.name) + "</span>" + ICON.down + "</button>";
    const rail = '<nav class="rail" aria-label="Sections"><div class="name">' + switcher("in-rail") + "</div>" +
      tabs.map((t) => '<button class="nav" data-act="tab" data-tab="' + t[0] + '"' + (!S.stack.length && S.tab === t[0] ? ' aria-current="page"' : "") + ">" + t[2] + "<span>" + t[1] + dot(t[0]) + "</span></button>").join("") +
      '<button class="btn sun" data-act="compose">' + ICON.plus + "Add a memory</button>" +
      (years.length > 1 ? '<div class="years" aria-label="Jump to a year">' + years.map((y) => '<button data-act="year" data-year="' + y + '">' + y + "<span>" + count(y) + "</span></button>").join("") + "</div>" : "") + "</nav>";
    const top = opts.back
      ? '<div class="top"><button class="back" data-act="back">' + ICON.back + "Back</button><h1>" + esc(opts.title || "") + "</h1>" + (opts.right || "") + "</div>"
      : '<div class="top"><h1>' + (opts.title ? esc(opts.title) : switcher("in-top")) + "</h1>" + (opts.right || "") + "</div>";
    const bar = '<nav class="tabs" aria-label="Sections">' + tabs.map((t) => '<button data-act="tab" data-tab="' + t[0] + '"' + (!S.stack.length && S.tab === t[0] ? ' aria-current="page"' : "") + ">" + t[2] + "<span>" + t[1] + dot(t[0]) + "</span></button>").join("") + "</nav>";
    const fab = opts.fab ? '<button class="btn sun add-fab" data-act="compose">' + ICON.plus + "Add a memory</button>" : "";
    const railBack = opts.back ? '<p style="margin-bottom:1rem" class="rail-back"><button class="link" data-act="back">Back</button></p>' : "";
    return '<div class="frame has-rail">' + rail + top + '<main class="main">' + railBack + inner + "</main>" + bar + fab + "</div>";
  }

  // ------------------------------------------------------------ the book
  function printCard(m) {
    const a = member(m.authorId);
    const pens = m.sideAuthors.map((id) => '<i data-ink="' + member(id).ink + '"></i>').join("");
    const meta = '<div class="byline">' + who(m.authorId) + (m.sides ? '<span class="pens">' + pens + " " + m.sides + (m.sides === 1 ? " more side" : " more sides") + "</span>" : "") + (m.hearts ? "<span>" + m.hearts + (m.hearts === 1 ? " heart" : " hearts") + "</span>" : "") + "</div>";
    if (m.photos.length) {
      return '<button class="print" data-act="memory" data-id="' + m.id + '"><div class="shot"><img alt="" data-photo="' + m.photos[0].id + '" data-size="thumb">' +
        (m.photos.length > 1 ? '<span class="more">' + m.photos.length + " photos</span>" : "") + '<span class="stamp">' + esc(stamp(m)) + "</span></div><h3>" + esc(m.title) + "</h3>" + meta + "</button>";
    }
    return '<button class="print words" data-act="memory" data-id="' + m.id + '"><div style="margin:.4rem .5rem 0"><span class="stamp plain">' + esc(stamp(m)) + "</span></div><h3>" + esc(m.title) + "</h3>" +
      (m.story ? '<p class="excerpt" data-ink="' + a.ink + '">' + esc(m.story) + "</p>" : "") + '<div style="height:.6rem"></div>' + meta + "</button>";
  }
  function viewBook() {
    if (!S.memories) return frame(S.err ? problem(S.err) + '<p style="margin-top:1rem"><button class="btn" data-act="retry">Try again</button></p>' : '<p class="busy">Opening the book</p>');
    if (!S.memories.length) {
      return frame('<div class="empty"><h2>The first page is yours.</h2><p>Start with one photo and a few lines about what was happening. Your family can add their side of it.</p>' +
        '<div class="stack" style="max-width:22rem;margin:0 auto"><button class="btn wide sun" data-act="compose">' + ICON.plus + 'Add the first memory</button><button class="btn wide quiet" data-act="invite">Invite your family</button></div></div>');
    }
    const years = [...new Set(S.memories.map((m) => m.year))];
    let html = "";
    for (const y of years) {
      const ms = S.memories.filter((m) => m.year === y);
      html += '<div class="year" id="y' + y + '"><h2>' + y + "</h2><span>" + ms.length + (ms.length === 1 ? " memory" : " memories") + '</span></div><div class="prints">' + ms.map(printCard).join("") + "</div>";
    }
    const right = years.length > 1 ? '<button class="ghost" data-act="years">Years</button>' : "";
    return frame(html, { fab: true, right });
  }

  // ------------------------------------------------------------ one memory
  function viewMemory(p) {
    const m = p.data;
    if (!m) return frame(p.err ? problem(p.err) : '<p class="busy">Turning to the page</p>', { back: true });
    const mine = m.authorId === S.st.me.id;
    const shots = m.photos.length ? '<div class="shots">' + m.photos.map((ph) => '<img alt="Photo from ' + esc(m.title) + '" data-photo="' + ph.id + '" data-size="full"' + (ph.w && ph.h ? ' style="aspect-ratio:' + ph.w + "/" + ph.h + '"' : "") + ">").join("") + "</div>" : "";
    const sides = m.sideList.map((s) => '<div class="side" data-ink="' + member(s.authorId).ink + '">' + who(s.authorId) + "<p>" + esc(s.body) + "</p>" + (s.held ? '<span class="held">Waiting for an organizer to review</span>' : "") +
      '<div class="foot"><span class="hint">' + ago(s.created) + "</span>" + (s.authorId === S.st.me.id || isOrganizer() ? '<button class="link" data-act="side-remove" data-id="' + s.id + '">Remove</button>' : "") +
      (s.authorId !== S.st.me.id ? '<button class="link" data-act="report" data-kind="side" data-id="' + s.id + '">Report</button>' : "") + "</div></div>").join("");
    const body = '<article class="memory narrow">' + shots + "<h2>" + esc(m.title) + '</h2><p class="when"><span class="stamp plain">' + esc(longDate(m)) + "</span></p>" +
      (m.held ? '<p><span class="held">Reported. Hidden from the family until an organizer reviews it.</span></p>' : "") +
      (m.story ? '<p class="story">' + esc(m.story) + "</p>" : "") + '<div class="byline" style="margin:1rem 0 0">Added by <button class="link who-link" data-act="person" data-id="' + m.authorId + '">' + who(m.authorId) + "</button><span>" + ago(m.created) + "</span></div>" +
      '<div class="acts"><button class="btn small ' + (m.hearted ? "" : "quiet") + '" data-act="heart" aria-pressed="' + m.hearted + '">' + (m.hearted ? "Hearted" : "Heart this") + (m.hearts ? " (" + m.hearts + ")" : "") + "</button>" +
      (mine ? '<button class="btn small quiet" data-act="edit">Edit</button>' : "") + '<button class="btn small quiet" data-act="memory-more">More</button></div>' +
      '<section class="sides"><h3>' + (m.sideList.length ? "Other sides of this story" : "Were you there?") + '</h3><p class="hint">' + (m.sideList.length ? "Everyone remembers it a little differently." : "Add how you remember it. Every side is kept next to the original.") + "</p>" + sides +
      '<p style="margin-top:1.2rem"><button class="btn" data-act="side-add">Add your side</button></p></section></article>';
    return frame(body, { back: true, title: String(m.year) });
  }
  async function openMemory(id) {
    const p = { view: "memory", id, data: null };
    S.stack.push(p); render(); window.scrollTo(0, 0);
    try { p.data = await api("GET", "/v1/f/memories/" + id); } catch (e) { p.err = e.message; }
    render();
  }
  async function reloadMemory() {
    const p = S.stack[S.stack.length - 1];
    if (!p || p.view !== "memory") return;
    try { p.data = await api("GET", "/v1/f/memories/" + p.id); } catch (e) { S.stack.pop(); }
    render();
  }

  // ------------------------------------------------------------ add or edit a memory
  function yearOptions(sel) { const now = new Date().getFullYear(); let o = '<option value="">Choose a year</option>'; for (let y = now; y >= 1900; y--) o += '<option value="' + y + '"' + (sel == y ? " selected" : "") + ">" + y + "</option>"; return o; }
  function viewCompose() {
    const d = S.draft;
    const months = '<option value="">Month</option>' + MONTHS.map((n, i) => '<option value="' + (i + 1) + '"' + (d.month == i + 1 ? " selected" : "") + ">" + n + "</option>").join("");
    let days = '<option value="">Day</option>'; for (let i = 1; i <= 31; i++) days += '<option value="' + i + '"' + (d.day == i ? " selected" : "") + ">" + i + "</option>";
    const thumbs = d.kept.map((ph) => '<div class="t"><img alt="" data-photo="' + ph.id + '" data-size="thumb"><button data-act="photo-drop-kept" data-id="' + ph.id + '" aria-label="Remove this photo">×</button></div>').join("") +
      d.files.map((f, i) => '<div class="t"><img alt="" src="' + f.url + '"><button data-act="photo-drop" data-i="' + i + '" aria-label="Remove this photo">×</button></div>').join("");
    const n = d.kept.length + d.files.length;
    const body = '<div class="narrow"><label class="field">Title<small>A few words. "The canoe tipped at the lake."</small><input type="text" id="title" maxlength="120" value="' + esc(d.title) + '"></label>' +
      '<label class="field">When was it?<small>The year is enough if that is all you remember.</small></label><div class="row"><select id="year" aria-label="Year">' + yearOptions(d.year) + '</select><select id="month" aria-label="Month">' + months + '</select><select id="day" aria-label="Day">' + days + "</select></div>" +
      '<label class="field">Photos<small>Up to 8. ' + (n ? n + " added." : "A memory can also be just words.") + "</small></label>" + (n ? '<div class="thumbs">' + thumbs + "</div>" : "") +
      (n < 8 ? '<p style="margin-top:.7rem"><button class="btn quiet" data-act="photo-pick"' + (S.busy ? " disabled" : "") + ">" + (d.adding ? "Getting photos ready" : n ? "Add more photos" : "Choose photos") + "</button></p>" : "") +
      '<label class="field">The story<small>What was happening? Who was there?</small><textarea id="story" maxlength="8000">' + esc(d.story) + "</textarea></label>" + problem(S.err) +
      '<button class="btn wide" style="margin-top:1.3rem" data-act="save-memory"' + (S.busy ? " disabled" : "") + ">" + esc(S.busy ? d.progress || "Saving" : d.id ? "Save changes" : "Add to the book") + "</button></div>";
    return frame(body, { back: true, title: d.id ? "Edit memory" : "New memory" });
  }
  function startCompose(m) {
    S.err = "";
    S.draft = m ? { id: m.id, title: m.title, year: m.year, month: m.month || "", day: m.day || "", story: m.story || "", kept: m.photos.slice(), dropped: [], files: [] } : { title: "", year: "", month: "", day: "", story: "", kept: [], dropped: [], files: [] };
    S.stack.push({ view: "compose" }); render(); window.scrollTo(0, 0);
  }
  function readDraft() { const d = S.draft; for (const k of ["title", "year", "month", "day", "story"]) { const el = document.getElementById(k); if (el) d[k] = el.value; } }
  async function bitmap(file) {
    if (window.createImageBitmap) { try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) {} }
    return await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("That file is not a photo this device can read.")); i.src = URL.createObjectURL(file); });
  }
  // SHA-256 of what is about to be sent. The server recomputes it and refuses the upload if a single byte differs.
  const K256 = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  function sha256js(bytes) {
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const l = bytes.length, total = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(total), w = new Uint32Array(64);
    m.set(bytes); m[l] = 0x80;
    const dv = new DataView(m.buffer); dv.setUint32(total - 8, Math.floor(l / 0x20000000)); dv.setUint32(total - 4, (l << 3) >>> 0);
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = (w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10))) | 0; }
      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const t1 = (h + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
        const t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    return Array.prototype.map.call(H, (x) => x.toString(16).padStart(8, "0")).join("");
  }
  async function sha256Hex(blob) {
    const buf = await blob.arrayBuffer();
    try { if (window.crypto && crypto.subtle) return Array.prototype.map.call(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), (x) => x.toString(16).padStart(2, "0")).join(""); } catch (e) {}
    return sha256js(new Uint8Array(buf));
  }
  // Sends a prepared photo with its checksum. If it arrives damaged the server saves nothing, and it is sent once more.
  async function sendPhoto(path, f, extra) {
    const body = new Blob([f.thumb, f.full]);
    const head = Object.assign({ "content-type": "application/octet-stream", "x-thumb-bytes": String(f.thumb.size), "x-photo-w": String(f.w), "x-photo-h": String(f.h), "x-sha256": await sha256Hex(body) }, extra || {});
    try { return await api("POST", path, body, head); }
    catch (e) { if (e.code !== "intact") throw e; return await api("POST", path, body, head); }
  }
  function scaled(src, max, q) {
    const w0 = src.width, h0 = src.height, k = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return new Promise((ok) => c.toBlob((b) => ok({ blob: b, w: c.width, h: c.height }), "image/jpeg", q));
  }
  async function shrink(file) {
    const src = await bitmap(file);
    let full = await scaled(src, 1800, 0.82);
    if (full.blob.size > 1500000) full = await scaled(src, 1500, 0.7);
    const thumb = await scaled(src, 560, 0.72);
    if (src.close) src.close();
    return { full: full.blob, thumb: thumb.blob, w: full.w, h: full.h, url: URL.createObjectURL(thumb.blob) };
  }
  pick.addEventListener("change", async () => {
    const d = S.draft, files = [...pick.files]; pick.value = "";
    if (!d || !files.length) return;
    readDraft(); d.adding = true; S.busy = true; S.err = ""; render();
    for (const f of files) {
      if (d.kept.length + d.files.length >= 8) { S.err = "A memory holds up to 8 photos. The rest were left out."; break; }
      try { d.files.push(await shrink(f)); } catch (e) { S.err = e.message; }
    }
    d.adding = false; S.busy = false; render();
  });
  async function saveMemory() {
    readDraft();
    const d = S.draft;
    if (!d.title.trim()) { S.err = "Give this memory a title."; return render(); }
    if (!d.year) { S.err = "Choose the year this happened."; return render(); }
    S.busy = true; S.err = ""; d.progress = "Saving"; render();
    try {
      const payload = { title: d.title, year: Number(d.year), month: d.month ? Number(d.month) : null, day: d.month && d.day ? Number(d.day) : null, story: d.story };
      const saved = d.id ? await api("PUT", "/v1/f/memories/" + d.id, payload) : await api("POST", "/v1/f/memories", payload);
      d.id = saved.id;
      for (const id of d.dropped) await api("DELETE", "/v1/f/photos/" + id);
      d.dropped = [];
      while (d.files.length) {
        const f = d.files[0];
        d.progress = "Saving photo " + (d.kept.length + 1) + " of " + (d.kept.length + d.files.length); render();
        const up = await sendPhoto("/v1/f/memories/" + d.id + "/photos", f);
        d.kept.push({ id: up.id }); d.files.shift();
      }
      S.busy = false; S.draft = null;
      S.stack = S.stack.filter((v) => v.view !== "compose" && v.view !== "memory");
      await refresh(true);
      toast("Added to the book");
      openMemory(saved.id);
    } catch (e) { S.busy = false; S.err = e.message + (d.id ? " What you wrote is saved. Tap save again to finish the photos." : ""); render(); }
  }

  // ------------------------------------------------------------ bulletin boards
  function boardCard(b) {
    const strip = b.preview.length ? '<div class="strip">' + b.preview.map((id) => '<img alt="" data-photo="pin:' + id + '" data-size="thumb">').join("") + "</div>" : '<div class="strip none">' + (b.pins ? "Notes only so far" : "Nothing pinned yet") + "</div>";
    const pens = b.authors.map((id) => '<i data-ink="' + member(id).ink + '"></i>').join("");
    return '<button class="bcard" data-act="board-open" data-id="' + b.id + '">' + strip + "<h3>" + esc(b.title) + '</h3><div class="byline">' + who(b.authorId) + "<span>" + b.pins + (b.pins === 1 ? " pin" : " pins") + "</span>" + (pens ? '<span class="pens">' + pens + "</span>" : "") +
      (b.done ? "<span>Completed " + ago(b.doneAt) + "</span>" : "") + "</div></button>";
  }
  function viewBoards() {
    if (!S.boards) return frame(S.err ? problem(S.err) + '<p style="margin-top:1rem"><button class="btn" data-act="retry">Try again</button></p>' : '<p class="busy">Getting the boards</p>', { title: "Boards" });
    const start = '<button class="btn sun" data-act="board-new">' + ICON.plus + "Start a board</button>";
    const done = S.boards.done.length ? '<p style="margin-top:1.6rem"><button class="link" data-act="boards-done">Completed boards (' + S.boards.done.length + ")</button></p>" : "";
    if (!S.boards.open.length) {
      return frame('<div class="empty"><h2>Start a board about anything.</h2><p>Give it a title, like "Gram\'s best sleeping spots", and everyone pins photos and notes to it. When your board is finished, mark it complete and it moves to the archive.</p>' + start + done + "</div>", { title: "Boards" });
    }
    return frame('<p style="margin-bottom:1.1rem">' + start + '</p><div class="boards">' + S.boards.open.map(boardCard).join("") + "</div>" + done, { title: "Boards" });
  }
  function viewBoardsDone() {
    const list = (S.boards && S.boards.done) || [];
    return frame(list.length ? '<div class="boards">' + list.map(boardCard).join("") + "</div>" : '<div class="empty"><h2>No completed boards yet.</h2><p>When someone marks a board complete, it is kept here.</p></div>', { back: true, title: "Completed boards" });
  }
  function viewBoard(p) {
    const b = p.data;
    if (!b) return frame(p.err ? problem(p.err) : '<p class="busy">Getting the board</p>', { back: true });
    // Finishing or reopening a board is its starter's call. An organizer can only once the starter has left the family.
    const mine = b.authorId === S.st.me.id, canFinish = mine || (isOrganizer() && !!member(b.authorId).gone), canReopen = canFinish;
    const pins = b.pinList.map((x) => {
      const m = member(x.authorId), own = x.authorId === S.st.me.id;
      return '<div class="pin' + (x.hasPhoto ? "" : " note") + '" data-ink="' + m.ink + '">' + (x.hasPhoto ? '<button class="shot" data-act="pin-view" data-id="' + x.id + '" aria-label="Open this photo"' + (x.w && x.h ? ' style="aspect-ratio:' + x.w + "/" + x.h + '"' : "") + '><img alt="" data-photo="pin:' + x.id + '" data-size="thumb"></button>' : "") +
        (x.caption ? '<p class="cap">' + esc(x.caption) + "</p>" : "") + (x.held ? '<span class="held">Waiting for an organizer to review</span>' : "") + '<div class="foot">' + who(x.authorId) + '<button class="hrt" data-act="pin-heart" data-id="' + x.id + '" aria-pressed="' + x.hearted + '" aria-label="' + (x.hearted ? "Remove your heart" : "Heart this") + '">' + ICON.heart + (x.hearts ? "<span>" + x.hearts + "</span>" : "") + "</button>" +
        (own || isOrganizer() ? '<button class="link" data-act="pin-remove" data-id="' + x.id + '">Take down</button>' : "") + (!own ? '<button class="link" data-act="report" data-kind="pin" data-id="' + x.id + '">Report</button>' : "") + "</div></div>";
    }).join("");
    const state = b.done ? '<p style="margin:.8rem 0"><span class="held">Completed ' + ago(b.doneAt) + " by " + esc(member(b.doneBy).name) + "</span></p>" : "";
    const acts = b.done ? (canReopen ? '<button class="btn small quiet" data-act="board-reopen">Reopen this board</button>' : "")
      : '<button class="btn sun" data-act="pin-add">' + ICON.plus + 'Pin something</button>' + (canFinish ? '<button class="btn quiet" data-act="board-done">Mark complete</button>' : "");
    const body = '<div class="board"><h2>' + esc(b.title) + '</h2><div class="byline" style="margin:.4rem 0 0">Started by ' + who(b.authorId) + "<span>" + ago(b.created) + "</span></div>" + state + (b.held ? '<p><span class="held">Reported. Hidden from the family until an organizer reviews it.</span></p>' : "") +
      '<div class="acts">' + acts + '<button class="btn small quiet" data-act="board-more">More</button></div>' +
      (!b.done && !canFinish ? '<p class="hint" style="margin:.6rem 0 1rem">' + esc(member(b.authorId).name) + " started this board, so only they can mark it complete.</p>" : "") +
      (pins ? '<div class="pins">' + pins + "</div>" : '<div class="empty"><h2>Nothing is pinned yet.</h2><p>Be the first. A photo, a note, or both.</p></div>') + "</div>";
    return frame(body, { back: true, title: b.done ? "Completed board" : "Board" });
  }
  async function loadBoards() { try { S.boards = await api("GET", "/v1/f/boards"); S.err = ""; } catch (e) { S.err = e.message; } render(); }
  async function openBoard(id) {
    const p = { view: "board", id, data: null };
    S.stack.push(p); render(); window.scrollTo(0, 0);
    try { p.data = await api("GET", "/v1/f/boards/" + id); } catch (e) { p.err = e.message; }
    render();
  }
  async function reloadBoard() {
    const p = S.stack[S.stack.length - 1];
    if (!p || p.view !== "board") return;
    try { p.data = await api("GET", "/v1/f/boards/" + p.id); } catch (e) { S.stack.pop(); }
    render(); loadBoards();
  }
  function pinSheet() {
    const d = S.pin; if (!d) return;
    const keep = d;
    sheet("<h2>Pin to this board</h2>" + (d.file ? '<img alt="The photo you chose" src="' + d.file.url + '" style="width:100%;max-height:40vh;object-fit:contain;border-radius:.5rem;background:#E4E9E1;margin-top:.4rem">' : "") +
      '<p style="margin-top:.7rem"><button class="btn quiet" data-act="pin-pick"' + (d.busy ? " disabled" : "") + ">" + (d.busy ? "Getting the photo ready" : d.file ? "Choose a different photo" : "Choose a photo") + "</button></p>" +
      '<label class="field">Caption<small>Or pin a note with no photo.</small><textarea id="pinCaption" maxlength="300" style="min-height:5rem">' + esc(d.caption) + "</textarea></label>" + problem(d.err) +
      '<div class="stack"><button class="btn wide" data-act="pin-save"' + (d.busy ? " disabled" : "") + '>Pin it</button><button class="btn wide quiet" data-act="close">Cancel</button></div>');
    S.pin = keep;
  }
  const pickOne = $("#pickOne");
  pickOne.addEventListener("change", async () => {
    const f = pickOne.files[0]; pickOne.value = "";
    if (!S.pin || !f) return;
    S.pin.busy = true; S.pin.err = ""; pinSheet();
    try { const next = await shrink(f); if (S.pin) { if (S.pin.file) URL.revokeObjectURL(S.pin.file.url); S.pin.file = next; } } catch (e) { if (S.pin) S.pin.err = e.message; }
    if (S.pin) { S.pin.busy = false; pinSheet(); }
  });

  // ------------------------------------------------------------ this week
  function viewWeek() {
    const w = S.week;
    if (!w) return frame(S.err ? problem(S.err) + '<p style="margin-top:1rem"><button class="btn" data-act="retry">Try again</button></p>' : '<p class="busy">Getting this week\'s question</p>', { title: "This week" });
    const mineA = w.answers.find((a) => a.authorId === S.st.me.id);
    const answers = w.answers.map((a) => '<div class="side" data-ink="' + member(a.authorId).ink + '">' + who(a.authorId) + "<p>" + esc(a.body) + '</p><div class="foot"><span class="hint">' + ago(a.created) + "</span>" +
      (a.authorId === S.st.me.id || isOrganizer() ? '<button class="link" data-act="answer-remove" data-id="' + a.id + '">Remove</button>' : "") + (a.authorId !== S.st.me.id ? '<button class="link" data-act="report" data-kind="answer" data-id="' + a.id + '">Report</button>' : "") + "</div></div>").join("");
    const form = w.current ? '<label class="field">' + (mineA ? "Change your answer" : "Your answer") + '<textarea id="answer" maxlength="4000" placeholder="Take your time. A few sentences is plenty.">' + esc(S.answerDraft != null ? S.answerDraft : mineA ? mineA.body : "") + "</textarea></label>" + problem(S.err) +
      '<button class="btn" style="margin-top:.9rem" data-act="answer-save"' + (S.busy ? " disabled" : "") + ">" + (mineA ? "Save my answer" : "Share my answer") + "</button>" : "";
    const body = '<div class="narrow"><div class="ask"><div class="wk">' + esc(weekLabel(w.week)) + "</div><h2>" + esc(w.text) + "</h2></div>" +
      (w.current && !w.answers.length ? '<p class="hint" style="margin-top:1rem">Everyone in your family gets the same question this week. Be the first to answer.</p>' : "") + form +
      (answers ? '<section class="sides"><h3>' + (w.answers.length === 1 ? "1 answer" : w.answers.length + " answers") + "</h3>" + answers + "</section>" : "") +
      (w.current ? favorites() : "") +
      (w.current ? '<p style="margin-top:1.6rem"><button class="link" data-act="archive">Earlier questions and answers</button></p>' : "") + "</div>";
    return frame(body, w.current ? { title: "This week" } : { back: true, title: "Earlier question" });
  }
  async function loadWeek(key) {
    S.week = null; S.answerDraft = null; S.err = ""; render();
    try { S.week = await api("GET", "/v1/f/question" + (key ? "?week=" + key : "")); } catch (e) { S.err = e.message; }
    render();
    if (!key) { try { S.favs = await api("GET", "/v1/f/favorites"); render(); } catch (e) {} }
  }
  function favorites() {
    const f = S.favs; if (!f) return "";
    const names = { week: ["this week", "last week"], month: ["this month", "last month"], year: ["this year", "last year"] };
    const groups = []; // one card per picture, even when it wins more than one stretch
    for (const k of ["week", "month", "year"]) {
      if (!f[k]) continue;
      const it = f[k].item, label = names[k][f[k].when === "this" ? 0 : 1], g = groups.find((x) => x.it.kind === it.kind && x.it.id === it.id);
      if (g) g.labels.push(label); else groups.push({ it, labels: [label] });
    }
    const say = (l) => { const t = l.length === 1 ? l[0] : l.slice(0, -1).join(", ") + " and " + l[l.length - 1]; return "Favorite of " + t; };
    const cards = groups.map((g) => { const it = g.it; return '<button class="print fav" data-act="fav-open" data-kind="' + it.kind + '" data-id="' + (it.kind === "memory" ? it.id : it.boardId) + '"><div class="shot"><img alt="" data-photo="' + it.photo + '" data-size="thumb"></div><p class="won">' + esc(say(g.labels)) + "</p><h3>" + esc(it.title) + '</h3><div class="byline">' + who(it.authorId) + "<span>" + it.hearts + (it.hearts === 1 ? " heart" : " hearts") + "</span></div></button>"; }).join("");
    return '<section class="sides"><h3>Family favorites</h3><p class="hint">' + (cards ? "The most-hearted picture of the week, the month and the year." : "Heart the pictures you love. The family's favorite of the week, the month and the year shows up here.") + "</p>" + (cards ? '<div class="favgrid">' + cards + "</div>" : "") + "</section>";
  }

  function viewArchive(p) {
    const body = !p.data ? '<p class="busy">Looking back</p>' : !p.data.length ? '<div class="empty"><h2>No answers yet.</h2><p>Once your family starts answering the weekly question, every week is kept here.</p></div>'
      : '<div class="narrow list-links card">' + p.data.map((w) => '<button class="link" data-act="week-open" data-week="' + w.week + '">' + esc(w.text) + '<span class="hint">' + esc(weekLabel(w.week)) + ", " + w.answers + (w.answers === 1 ? " answer" : " answers") + "</span></button>").join("") + "</div>";
    return frame(body, { back: true, title: "Earlier questions" });
  }

  // ------------------------------------------------------------ family
  function viewFamily() {
    if (!S.st) return frame(S.err ? problem(S.err) + '<p style="margin-top:1rem"><button class="btn" data-act="retry">Try again</button></p>' : '<p class="busy">Finding your family</p>');
    const st = S.st, org = isOrganizer();
    const people = st.members.filter((m) => !m.gone).map((m) => '<li data-ink="' + m.ink + '"><button class="person" data-act="person" data-id="' + m.id + '"><span class="seat">' + esc(m.name.slice(0, 1).toUpperCase()) + '</span><span class="n">' + esc(m.name) + (m.id === st.me.id ? " (you)" : "") + "<small>" + (m.role === "organizer" ? "Organizer" : "Member") + (st.blocked.includes(m.id) ? ", blocked by you" : "") + '</small><small class="go">Photos and posts</small></span></button>' +
      (m.id !== st.me.id ? '<button class="btn small quiet" data-act="member" data-id="' + m.id + '">Options</button>' : "") + "</li>").join("");
    const size = [["standard", "Standard"], ["large", "Large"], ["largest", "Largest"]].map((s) => '<button data-act="size" data-size="' + s[0] + '" aria-pressed="' + (S.prefs.size === s[0]) + '">' + s[1] + "</button>").join("");
    const body = '<div class="narrow">' + problem(S.err) +
      '<div class="card"><h2 class="section-title">Invite your family</h2><p class="hint">Anyone with this code can join ' + esc(st.family.name) + '.</p><div class="code">' + esc(fmtCode(st.family.code)) + '</div><div class="row"><button class="btn" data-act="invite">Share the invite</button>' + (org ? '<button class="btn quiet" data-act="code-new">New code</button>' : "") + "</div></div>" +
      '<div class="card"><h2 class="section-title">In the family</h2><ul class="people">' + people + "</ul></div>" +
      (org && st.openReports ? '<div class="card"><h2 class="section-title">Reports to review</h2><p class="hint">' + st.openReports + (st.openReports === 1 ? " item was" : " items were") + ' reported by your family.</p><p style="margin-top:.7rem"><button class="btn" data-act="reports">Review now</button></p></div>' : "") +
      '<div class="card"><h2 class="section-title">Your books</h2><p class="hint">' + (S.books.length > 1 ? "Tap a book to open it. What you add goes only into the book that is open." : "You can be in more than one book: one for each side of the family, one for a group of friends. Each book is private to the people in it.") + "</p>" + (S.books.length > 1 ? booksList() : "") + '<div class="row" style="margin-top:.8rem">' + addButtons("") + "</div></div>" +
      '<div class="card"><h2 class="section-title">Text size</h2><div class="choices">' + size + "</div></div>" +
      '<div class="card"><h2 class="section-title">Weekly reminder</h2><p class="hint">' + (S.prefs.remind ? "On. You get a reminder each Monday evening when the new question is ready." : "Get a reminder each Monday evening when the new question is ready.") + '</p><p style="margin-top:.7rem"><button class="btn quiet" data-act="remind">' + (S.prefs.remind ? "Turn off the reminder" : "Turn on the reminder") + "</button></p></div>" +
      '<div class="card list-links"><button class="link" data-act="me-edit">Change my name or ink color</button><button class="link" data-act="my-code">Move to a new phone or tablet</button>' + (org ? '<button class="link" data-act="family-rename">Rename the family book</button>' : "") +
      '<button class="link" data-act="tour">How Family Line works</button><button class="link" data-act="open" data-url="terms.html">Terms and family rules</button><button class="link" data-act="open" data-url="privacy.html">Privacy</button><button class="link" data-act="open" data-url="support.html">Help and contact</button>' +
      '<button class="link" style="color:var(--warn)" data-act="delete">' + (S.books.length > 1 ? "Delete my account in this book" : "Delete my account") + "</button></div>" +
      '<p class="hint" style="margin-top:1.2rem;text-align:center">' + esc(LT.name) + " 1.1</p></div>";
    return frame(body, { title: "Family" });
  }
  // ------------------------------------------------------------ one person: everything they added
  function viewPerson(p) {
    const m = member(p.id), d = p.data, mine = p.id === S.st.me.id;
    if (!d) return frame(p.err ? problem(p.err) + '<p style="margin-top:1rem"><button class="btn" data-act="person-retry">Try again</button></p>' : '<p class="busy">Gathering their pages</p>', { back: true, title: m.name });
    const n = { photos: d.photos.length, memories: d.memories.length, words: d.words.length };
    const picks = [["photos", "Photos"], ["memories", "Memories"], ["words", "Words"]].map((t) => '<button data-act="person-show" data-show="' + t[0] + '" aria-pressed="' + (p.show === t[0]) + '">' + t[1] + '<span class="count">' + n[t[0]] + "</span></button>").join("");
    const none = (what) => '<div class="empty"><h2>' + (mine ? "You have not added any " + what + " yet." : esc(m.name) + " has not added any " + what + " yet.") + "</h2></div>";
    let body;
    if (d.blocked) body = '<div class="empty"><h2>You blocked ' + esc(m.name) + ".</h2><p>Unblock them from Options on the Family tab to see what they added.</p></div>";
    else if (p.show === "photos") body = n.photos ? '<div class="photogrid">' + d.photos.map((x) => '<button data-act="person-open" data-kind="' + x.kind + '" data-id="' + x.openId + '" aria-label="' + esc(x.title || "Photo") + '"><img alt="" data-photo="' + x.photo + '" data-size="thumb"></button>').join("") + "</div>" : none("photos");
    else if (p.show === "memories") body = n.memories ? '<div class="prints">' + d.memories.map(printCard).join("") + "</div>" : none("memories");
    else {
      const label = (w) => w.kind === "side" ? "On \u201C" + esc(w.where) + "\u201D" : w.kind === "note" ? "Pinned to \u201C" + esc(w.where) + "\u201D" : esc(w.where);
      const open = (w) => w.kind === "side" ? "Open the memory" : w.kind === "note" ? "Open the board" : "See every answer";
      body = n.words ? '<div class="narrow">' + d.words.map((w) => '<div class="side" data-ink="' + m.ink + '"><span class="hint">' + label(w) + "</span><p>" + esc(w.body) + '</p><div class="foot"><span class="hint">' + ago(w.created) + '</span><button class="link" data-act="person-open" data-kind="' + (w.kind === "side" ? "memory" : w.kind === "note" ? "board" : "week") + '" data-id="' + w.openId + '">' + open(w) + "</button></div></div>").join("") + "</div>" : none("sides, answers or notes");
    }
    const head = '<div class="person-head" data-ink="' + m.ink + '"><span class="seat">' + esc(m.name.slice(0, 1).toUpperCase()) + "</span><div><h2>" + esc(m.name) + (mine ? " (you)" : "") + '</h2><p class="hint">' + (m.gone ? "No longer in the family book" : (m.role === "organizer" ? "Organizer" : "Member") + (m.joined ? ", in the book since " + ago(m.joined) : "")) + "</p></div></div>";
    return frame(head + (d.blocked ? "" : '<div class="choices person-picks">' + picks + "</div>") + body, { back: true, title: m.name });
  }
  async function loadPerson(p) {
    p.err = ""; p.data = null; render();
    try { p.data = await api("GET", "/v1/f/members/" + p.id + "/added"); if (!p.data.photos.length && p.show === "photos") p.show = p.data.memories.length ? "memories" : p.data.words.length ? "words" : "photos"; }
    catch (e) { p.err = e.message || "That did not load."; }
    render();
  }
  function viewReports(p) {
    const body = !p.data ? '<p class="busy">Getting reports</p>' : !p.data.length ? '<div class="empty"><h2>Nothing to review.</h2><p>When someone in your family reports something, it shows up here.</p></div>'
      : '<div class="narrow">' + p.data.map((r) => '<div class="card"><p class="hint">' + esc((REASONS.find((x) => x[0] === r.reason) || ["", "Reported"])[1]) + ". Reported by " + esc(r.reporter || "a member") + ", " + ago(r.created) + '</p><p style="margin:.5rem 0"><strong>' + esc(r.author) + (r.kind === "member" ? " (member)" : r.kind === "pin" ? " pinned:" : r.kind === "board" ? " started the board:" : " wrote:") + "</strong> " + esc(r.kind === "member" ? "" : r.preview) + "</p>" + (r.pinPhoto ? '<img alt="The reported photo" data-photo="pin:' + r.pinPhoto + '" data-size="thumb" style="max-width:12rem;width:100%;border-radius:.4rem;display:block;margin:.4rem 0">' : "") + (r.note ? '<p class="hint">Note: ' + esc(r.note) + "</p>" : "") +
        '<div class="row" style="margin-top:.8rem"><button class="btn danger" data-act="report-resolve" data-id="' + r.id + '" data-action="remove">' + (r.kind === "member" ? "Remove member" : "Remove it") + '</button><button class="btn quiet" data-act="report-resolve" data-id="' + r.id + '" data-action="keep">Keep it</button></div></div>').join("") + "</div>";
    return frame(body, { back: true, title: "Reports" });
  }

  // ------------------------------------------------------------ render
  function render() {
    let html;
    if (!S.creds || S.adding) html = S.pre === "start" ? viewStart() : S.pre === "join" ? viewJoin() : S.pre === "signin" ? viewSignin() : viewWelcome();
    else if (S.tour && S.st) html = viewTour();
    else {
      const top = S.stack[S.stack.length - 1];
      if (top) html = top.view === "memory" ? viewMemory(top) : top.view === "compose" ? viewCompose() : top.view === "archive" ? viewArchive(top) : top.view === "week" ? viewWeek() : top.view === "reports" ? viewReports(top) : top.view === "board" ? viewBoard(top) : top.view === "boards-done" ? viewBoardsDone() : top.view === "person" ? viewPerson(top) : viewBook();
      else html = S.tab === "week" ? viewWeek() : S.tab === "family" ? viewFamily() : S.tab === "boards" ? viewBoards() : viewBook();
    }
    // keep what someone is typing when the screen redraws
    const keep = {}; app.querySelectorAll("input[id], textarea[id], select[id]").forEach((el) => { keep[el.id] = el.type === "checkbox" ? el.checked : el.value; });
    const active = document.activeElement && document.activeElement.id;
    app.innerHTML = html;
    for (const id in keep) { const el = document.getElementById(id); if (el && !S.fresh) { if (el.type === "checkbox") el.checked = keep[id]; else if (el.tagName !== "SELECT" || keep[id]) el.value = keep[id]; } }
    S.fresh = false;
    if (active && document.getElementById(active) && app.contains(document.getElementById(active))) document.getElementById(active).focus();
    hydrate();
  }
  function go(fn) { S.fresh = true; S.err = ""; fn(); render(); window.scrollTo(0, 0); }

  // ------------------------------------------------------------ actions
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
  async function run(label, fn) { if (S.busy) return; S.busy = true; S.err = ""; render(); try { await fn(); } catch (e) { S.err = e.message; } S.busy = false; render(); }
  async function shareText(text) {
    try { if (native && Plug.Share) { await Plug.Share.share({ text }); return; } if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(text); toast("Invite copied"); } catch (e) { sheet("<h2>Share this with your family</h2><p>" + esc(text) + '</p><div class="stack"><button class="btn wide" data-act="close">Done</button></div>'); }
  }
  const inviteText = () => "Join " + S.st.family.name + " on " + LT.name + ", our family book. Your invite code is " + fmtCode(S.st.family.code) + ". Tap to get the app, or to open it and join: " + (LT.join || LT.api + "/j") + "#" + fmtCode(S.st.family.code);
  async function setReminder(on) {
    const LN = Plug.LocalNotifications;
    if (!native || !LN) { S.prefs.remind = on; await savePrefs(); return on; }
    if (on) {
      const perm = await LN.requestPermissions();
      if (perm.display !== "granted") { toast("Allow notifications for Family Line in Settings to get the reminder."); return false; }
      await LN.schedule({ notifications: [{ id: 1, title: "This week's question is ready", body: "See what your family remembers, and add your answer.", schedule: { on: { weekday: 2, hour: 18, minute: 0 }, allowWhileIdle: true } }] });
    } else await LN.cancel({ notifications: [{ id: 1 }] });
    S.prefs.remind = on; await savePrefs(); return on;
  }

  const ACT = {
    pre(el) { go(() => { S.invite = null; if (S.adding && el.dataset.to === "welcome") { S.adding = false; S.pre = "welcome"; } else S.pre = el.dataset.to; }); },
    books() {
      sheet("<h2>Your books</h2>" + (S.books.length > 1 ? '<p>Tap a book to open it.</p>' : "<p>You can be in more than one book: one for each side of the family, one for a group of friends.</p>") + booksList() +
        '<div class="stack">' + addButtons("wide") + (canAdd() ? '<button class="link" data-act="book-add" data-to="signin">I have a sign-in code for another book</button>' : "") + '<button class="btn wide quiet" data-act="close">Close</button></div>');
    },
    "book-open"(el) { const b = S.books[Number(el.dataset.i)]; closeSheet(); if (b && b !== S.creds) openBook(b).then(() => toast("Now in " + bookName(b))); },
    "book-add"(el) { if (!canAdd()) return; closeSheet(); go(() => { S.invite = null; S.adding = true; S.pre = el.dataset.to; }); },
    open(el) { const url = LT.site + "/" + el.dataset.url; if (native && Plug.Browser) Plug.Browser.open({ url }); else window.open(url, "_blank"); },
    close() { closeSheet(); },
    tour() { closeSheet(); S.tour = { i: 0 }; render(); window.scrollTo(0, 0); },
    "tour-next"() { S.tour.i++; render(); window.scrollTo(0, 0); },
    "tour-back"() { S.tour.i = Math.max(0, S.tour.i - 1); render(); window.scrollTo(0, 0); },
    "tour-done"(el) { S.tour = null; if (el.dataset.then === "compose") return ACT.compose(el); render(); window.scrollTo(0, 0); },
    "name-idea"(el) { const f = $("#" + el.dataset.for); if (f) { f.value = el.dataset.v; nameIdea(f); } },
    retry() { S.err = ""; render(); refresh(); if (S.tab === "week") loadWeek(); if (S.tab === "boards") loadBoards(); },
    async create() {
      const name = val("name"), familyName = val("familyName"), agreed = $("#agree").checked;
      if (!name || !familyName) { S.err = "Add your name and a name for the book."; return render(); }
      if (!agreed) { S.err = "Tick the box to agree to the terms and family rules."; return render(); }
      await run("create", async () => { const c = await api("POST", "/v1/families", { name, familyName, agreed }); S.busy = false; S.tour = { i: 0, fresh: true }; await enter(c); });
    },
    async join() {
      const name = val("name"), code = val("code"), agreed = $("#agree").checked; if (S.invite) S.invite.err = "";
      if (!code || !name) { S.err = "Enter the invite code and your name."; return render(); }
      if (!agreed) { S.err = "Tick the box to agree to the terms and family rules."; return render(); }
      await run("join", async () => { const c = await api("POST", "/v1/join", { name, code, agreed, have: S.books.map((b) => b.familyId) }); S.busy = false; S.tour = { i: 0 }; await enter(c); });
    },
    async signin() {
      const code = val("code");
      if (!code) { S.err = "Enter your sign-in code."; return render(); }
      await run("signin", async () => { const c = await api("POST", "/v1/signin", { code }); S.busy = false; await enter(c); });
    },
    tab(el) { go(() => { S.stack = []; S.tab = el.dataset.tab; }); if (S.tab === "week") loadWeek(); else if (S.tab === "boards") loadBoards(); else refresh(true); },
    back() { go(() => { const v = S.stack.pop(); if (v && v.view === "compose") S.draft = null; }); const t = S.stack[S.stack.length - 1]; if (!t && S.tab === "week") loadWeek(); if (!t && S.tab === "boards") loadBoards(); },
    compose() { startCompose(null); },
    memory(el) { openMemory(el.dataset.id); },
    year(el) { if (S.stack.length || S.tab !== "book") { S.stack = []; S.tab = "book"; render(); } closeSheet(); const t = document.getElementById("y" + el.dataset.year); if (t) t.scrollIntoView({ block: "start" }); },
    years() { const ys = [...new Set(S.memories.map((m) => m.year))]; sheet('<h2>Jump to a year</h2><div class="yearpick">' + ys.map((y) => '<button data-act="year" data-year="' + y + '">' + y + "</button>").join("") + '</div><div class="stack"><button class="btn wide quiet" data-act="close">Close</button></div>'); },
    invite() { shareText(inviteText()); },
    edit() { const p = S.stack[S.stack.length - 1]; startCompose(p.data); },
    "photo-pick"() { readDraft(); pick.click(); },
    "photo-drop"(el) { readDraft(); const f = S.draft.files.splice(Number(el.dataset.i), 1)[0]; if (f) URL.revokeObjectURL(f.url); render(); },
    "photo-drop-kept"(el) { readDraft(); S.draft.kept = S.draft.kept.filter((p) => p.id !== el.dataset.id); S.draft.dropped.push(el.dataset.id); render(); },
    "save-memory"() { saveMemory(); },
    async heart() { const p = S.stack[S.stack.length - 1]; try { const r = await api("POST", "/v1/f/memories/" + p.id + "/heart"); p.data.hearted = r.hearted; p.data.hearts = r.hearts; const c = S.memories.find((m) => m.id === p.id); if (c) { c.hearted = r.hearted; c.hearts = r.hearts; } render(); } catch (e) { toast(e.message); } },
    "side-add"() { sheet('<h2>Your side of it</h2><p>How do you remember it? It is kept next to the original, in your ink.</p><textarea id="sideText" maxlength="4000" style="margin-top:.8rem"></textarea><div id="sheetErr"></div><div class="stack"><button class="btn wide" data-act="side-save">Add my side</button><button class="btn wide quiet" data-act="close">Cancel</button></div>'); },
    async "side-save"() { const p = S.stack[S.stack.length - 1], body = val("sideText"); if (!body) return; try { await api("POST", "/v1/f/memories/" + p.id + "/sides", { body }); closeSheet(); toast("Your side was added"); await reloadMemory(); refresh(true); } catch (e) { $("#sheetErr").innerHTML = problem(e.message); } },
    "side-remove"(el) { sheet('<h2>Remove this from the book?</h2><p>It will be gone for everyone.</p><div class="stack"><button class="btn wide danger" data-act="side-remove-yes" data-id="' + el.dataset.id + '">Remove it</button><button class="btn wide quiet" data-act="close">Keep it</button></div>'); },
    async "side-remove-yes"(el) { try { await api("DELETE", "/v1/f/sides/" + el.dataset.id); closeSheet(); toast("Removed"); await reloadMemory(); refresh(true); } catch (e) { closeSheet(); toast(e.message); } },
    "memory-more"() {
      const m = S.stack[S.stack.length - 1].data, mine = m.authorId === S.st.me.id;
      sheet("<h2>" + esc(m.title) + '</h2><div class="stack">' + (mine || isOrganizer() ? '<button class="btn wide danger" data-act="memory-remove">Remove this memory</button>' : "") +
        (!mine ? '<button class="btn wide quiet" data-act="report" data-kind="memory" data-id="' + m.id + '">Report this memory</button><button class="btn wide quiet" data-act="block" data-id="' + m.authorId + '">Block ' + esc(member(m.authorId).name) + "</button>" : "") + '<button class="btn wide quiet" data-act="close">Close</button></div>');
    },
    "memory-remove"() { sheet('<h2>Remove this memory?</h2><p>The photos, the story and every side of it will be gone for everyone. This cannot be undone.</p><div class="stack"><button class="btn wide danger" data-act="memory-remove-yes">Remove it</button><button class="btn wide quiet" data-act="close">Keep it</button></div>'); },
    async "memory-remove-yes"() { const p = S.stack[S.stack.length - 1]; try { await api("DELETE", "/v1/f/memories/" + p.id); closeSheet(); S.stack.pop(); toast("Removed from the book"); await refresh(true); } catch (e) { closeSheet(); toast(e.message); } },
    report(el) {
      sheet('<h2>Report this</h2><p>It is hidden for you right away. An organizer in your family reviews it, and we review reports within 24 hours.</p><label class="field">What is wrong?<select id="reason">' + REASONS.map((r) => '<option value="' + r[0] + '">' + r[1] + "</option>").join("") + '</select></label><label class="field">Anything to add? (optional)<input type="text" id="note" maxlength="500"></label><div id="sheetErr"></div><div class="stack"><button class="btn wide" data-act="report-send" data-kind="' + el.dataset.kind + '" data-id="' + el.dataset.id + '">Send report</button><button class="btn wide quiet" data-act="close">Cancel</button></div>');
    },
    async "report-send"(el) {
      try { await api("POST", "/v1/f/report", { kind: el.dataset.kind, targetId: el.dataset.id, reason: val("reason"), note: val("note") }); closeSheet(); toast("Reported. It is hidden for you."); if (el.dataset.kind === "memory") S.stack = S.stack.filter((v) => v.view !== "memory"); else if (el.dataset.kind === "answer") loadWeek(S.week && !S.week.current ? S.week.week : null); else if (el.dataset.kind === "board") { S.stack = S.stack.filter((v) => v.view !== "board"); loadBoards(); } else if (el.dataset.kind === "pin") await reloadBoard(); else await reloadMemory(); refresh(true); }
      catch (e) { $("#sheetErr").innerHTML = problem(e.message); }
    },
    block(el) { const m = member(el.dataset.id); sheet("<h2>Block " + esc(m.name) + "?</h2><p>You will not see anything " + esc(m.name) + ' adds to the book. They are not told. You can unblock them from the Family tab.</p><div class="stack"><button class="btn wide danger" data-act="block-yes" data-id="' + m.id + '">Block</button><button class="btn wide quiet" data-act="close">Cancel</button></div>'); },
    async "block-yes"(el) { try { await api("POST", "/v1/f/block", { memberId: el.dataset.id }); closeSheet(); S.stack = []; toast("Blocked"); await refresh(true); } catch (e) { closeSheet(); toast(e.message); } },
    async unblock(el) { try { await api("DELETE", "/v1/f/block/" + el.dataset.id); closeSheet(); toast("Unblocked"); await refresh(true); } catch (e) { closeSheet(); toast(e.message); } },
    async "answer-save"() { const body = val("answer"); if (!body) { S.err = "Write your answer first."; return render(); } S.answerDraft = body; await run("answer", async () => { await api("POST", "/v1/f/question/answer", { body }); toast("Your answer is in"); S.week = await api("GET", "/v1/f/question"); S.answerDraft = null; S.st.question.answered = true; }); },
    async "answer-remove"(el) { try { await api("DELETE", "/v1/f/answers/" + el.dataset.id); toast("Removed"); const wk = S.week; S.week = await api("GET", "/v1/f/question" + (wk && !wk.current ? "?week=" + wk.week : "")); refresh(true); } catch (e) { toast(e.message); } },
    async archive() { const p = { view: "archive", data: null }; S.stack.push(p); render(); window.scrollTo(0, 0); try { p.data = (await api("GET", "/v1/f/questions")).weeks; } catch (e) { p.data = []; toast(e.message); } render(); },
    "week-open"(el) { S.stack.push({ view: "week" }); loadWeek(el.dataset.week); window.scrollTo(0, 0); },
    person(el) { closeSheet(); const p = { view: "person", id: el.dataset.id, data: null, show: "photos" }; S.stack.push(p); window.scrollTo(0, 0); loadPerson(p); },
    "person-retry"() { loadPerson(S.stack[S.stack.length - 1]); },
    "person-show"(el) { const p = S.stack[S.stack.length - 1]; p.show = el.dataset.show; render(); },
    "person-open"(el) { const k = el.dataset.kind; if (k === "memory") openMemory(el.dataset.id); else if (k === "board") openBoard(el.dataset.id); else { S.stack.push({ view: "week" }); loadWeek(el.dataset.id); window.scrollTo(0, 0); } },
    member(el) {
      const m = member(el.dataset.id), org = isOrganizer(), blocked = S.st.blocked.includes(m.id);
      sheet("<h2>" + esc(m.name) + '</h2><div class="stack">' + (org ? '<button class="btn wide quiet" data-act="code-for" data-id="' + m.id + '">Make a sign-in code for their new device</button><button class="btn wide quiet" data-act="organizer" data-id="' + m.id + '">' + (m.role === "organizer" ? "Remove as organizer" : "Make an organizer") + "</button>" : "") +
        (blocked ? '<button class="btn wide quiet" data-act="unblock" data-id="' + m.id + '">Unblock</button>' : '<button class="btn wide quiet" data-act="block" data-id="' + m.id + '">Block</button>') + '<button class="btn wide quiet" data-act="report" data-kind="member" data-id="' + m.id + '">Report</button>' +
        (org ? '<button class="btn wide danger" data-act="member-remove" data-id="' + m.id + '">Remove from the family book</button>' : "") + '<button class="btn wide quiet" data-act="close">Close</button></div>');
    },
    async organizer(el) { try { await api("POST", "/v1/f/members/" + el.dataset.id + "/organizer"); closeSheet(); toast("Updated"); await refresh(true); } catch (e) { closeSheet(); toast(e.message); } },
    "member-remove"(el) { const m = member(el.dataset.id); sheet("<h2>Remove " + esc(m.name) + "?</h2><p>They are signed out and cannot come back without a new invite.</p><div class=\"stack\"><button class=\"btn wide danger\" data-act=\"member-remove-yes\" data-id=\"" + m.id + '" data-all="1">Remove them and everything they added</button><button class="btn wide danger" data-act="member-remove-yes" data-id="' + m.id + '">Remove them, keep what they added</button><button class="btn wide quiet" data-act="close">Cancel</button></div>'); },
    async "member-remove-yes"(el) { try { await api("POST", "/v1/f/members/" + el.dataset.id + "/remove", { removeContent: el.dataset.all === "1" }); closeSheet(); toast("Removed"); await refresh(true); } catch (e) { closeSheet(); toast(e.message); } },
    async "code-for"(el) { try { const r = await api("POST", "/v1/f/login-code", { memberId: el.dataset.id }); ACT.showCode(r); } catch (e) { closeSheet(); toast(e.message); } },
    async "my-code"() { try { const r = await api("POST", "/v1/f/login-code", {}); ACT.showCode(r); } catch (e) { toast(e.message); } },
    showCode(r) { sheet("<h2>Sign-in code for " + esc(r.name) + '</h2><p>On the new device, open Family Line and choose "Already a member? Sign in with a code". It works once, for the next two days, and signs the old device out.' + (S.books.length > 1 ? " This code is for " + esc(S.st.family.name) + " only. Make one in each of your books." : "") + '</p><div class="code">' + esc(fmtCode(r.code)) + '</div><div class="stack"><button class="btn wide" data-act="close">Done</button></div>'); },
    async "code-new"() { sheet('<h2>Make a new invite code?</h2><p>The old code stops working. People already in the book are not affected.</p><div class="stack"><button class="btn wide" data-act="code-new-yes">Make a new code</button><button class="btn wide quiet" data-act="close">Cancel</button></div>'); },
    async "code-new-yes"() { try { await api("POST", "/v1/f/invite/new"); closeSheet(); toast("New invite code ready"); await refresh(true); } catch (e) { closeSheet(); toast(e.message); } },
    size(el) { S.prefs.size = el.dataset.size; savePrefs(); applySize(); render(); },
    async remind() { const on = await setReminder(!S.prefs.remind); render(); toast(on ? "Reminder on" : "Reminder off"); },
    "me-edit"() { const me = S.st.me; sheet('<h2>Your name and ink</h2><label class="field">Your name<input type="text" id="meName" maxlength="40" value="' + esc(me.name) + '"></label><label class="field">Your ink color<small>Everything you write shows in this color.</small></label><div class="inks">' + INKS.map((i) => '<button data-act="ink" data-ink="' + i + '" aria-label="' + i + '" aria-pressed="' + (i === me.ink) + '"></button>').join("") + '</div><div id="sheetErr"></div><div class="stack"><button class="btn wide" data-act="me-save">Save</button><button class="btn wide quiet" data-act="close">Cancel</button></div>'); },
    ink(el) { sheetEl.querySelectorAll(".inks button").forEach((b) => b.setAttribute("aria-pressed", String(b === el))); },
    async "me-save"() { const ink = ($('.inks button[aria-pressed="true"]', sheetEl) || {}).dataset; try { await api("PUT", "/v1/f/me", { name: val("meName"), ink: ink && ink.ink }); closeSheet(); toast("Saved"); await refresh(true); } catch (e) { $("#sheetErr").innerHTML = problem(e.message); } },
    "family-rename"() { sheet('<h2>Rename the family book</h2><label class="field">Name of the book<input type="text" id="famName" maxlength="60" value="' + esc(S.st.family.name) + '"></label><div class="name-idea" data-for="famName"></div><div id="sheetErr"></div><div class="stack"><button class="btn wide" data-act="family-save">Save</button><button class="btn wide quiet" data-act="close">Cancel</button></div>'); },
    async "family-save"() { try { await api("PUT", "/v1/f/family", { name: val("famName") }); closeSheet(); toast("Saved"); await refresh(true); } catch (e) { $("#sheetErr").innerHTML = problem(e.message); } },
    async reports() { const p = { view: "reports", data: null }; S.stack.push(p); render(); window.scrollTo(0, 0); try { p.data = (await api("GET", "/v1/f/reports")).reports; } catch (e) { p.data = []; toast(e.message); } render(); },
    async "report-resolve"(el) { const p = S.stack[S.stack.length - 1]; try { await api("POST", "/v1/f/reports/" + el.dataset.id + "/resolve", { action: el.dataset.action }); toast(el.dataset.action === "remove" ? "Removed" : "Kept in the book"); p.data = (await api("GET", "/v1/f/reports")).reports; await refresh(true); } catch (e) { toast(e.message); } },
    "board-new"() { sheet('<h2>Start a board</h2><p>A board collects photos and notes around one idea. Everyone in the family can pin to it.</p><label class="field">Title<small>"Gram\'s best sleeping spots". "Times Dad looked like a movie star".</small><input type="text" id="boardTitle" maxlength="80"></label><div id="sheetErr"></div><div class="stack"><button class="btn wide" data-act="board-create">Start the board</button><button class="btn wide quiet" data-act="close">Cancel</button></div>'); },
    async "board-create"() { const title = val("boardTitle"); if (!title) { $("#sheetErr").innerHTML = problem("Give the board a title."); return; } try { const b = await api("POST", "/v1/f/boards", { title }); closeSheet(); toast("Board started"); await loadBoards(); openBoard(b.id); } catch (e) { $("#sheetErr").innerHTML = problem(e.message); } },
    "board-open"(el) { openBoard(el.dataset.id); },
    "boards-done"() { S.stack.push({ view: "boards-done" }); render(); window.scrollTo(0, 0); },
    "pin-add"() { S.pin = { caption: "", file: null, busy: false, err: "" }; pinSheet(); },
    "pin-pick"() { if (S.pin) { S.pin.caption = val("pinCaption"); pickOne.click(); } },
    async "pin-save"() {
      const d = S.pin, p = S.stack[S.stack.length - 1]; if (!d || d.busy) return;
      d.caption = val("pinCaption"); d.err = "";
      if (!d.file && !d.caption) { d.err = "Choose a photo or write a note to pin."; return pinSheet(); }
      d.busy = true; pinSheet();
      try {
        if (d.file) await sendPhoto("/v1/f/boards/" + p.id + "/pins", d.file, { "x-caption": encodeURIComponent(d.caption) });
        else await api("POST", "/v1/f/boards/" + p.id + "/pins", { caption: d.caption });
        closeSheet(); toast("Pinned"); await reloadBoard();
      } catch (e) { if (S.pin) { S.pin.busy = false; S.pin.err = e.message; pinSheet(); } }
    },
    "pin-view"(el) { const p = S.stack[S.stack.length - 1], x = p.data.pinList.find((y) => y.id === el.dataset.id); if (!x) return; sheet('<img alt="' + esc(x.caption || "Pinned photo") + '" data-photo="pin:' + x.id + '" data-size="full" style="width:100%;max-height:68vh;object-fit:contain;background:#E4E9E1;border-radius:.5rem"' + (x.w && x.h ? "" : "") + ">" + (x.caption ? '<p style="margin-top:.7rem;color:var(--ink)">' + esc(x.caption) + "</p>" : "") + '<p style="margin-top:.4rem">' + who(x.authorId) + '</p><div class="stack"><button class="btn wide" data-act="close">Close</button></div>'); },
    async "pin-heart"(el) { const p = S.stack[S.stack.length - 1]; try { const r = await api("POST", "/v1/f/pins/" + el.dataset.id + "/heart"); const x = p.data.pinList.find((y) => y.id === el.dataset.id); if (x) { x.hearted = r.hearted; x.hearts = r.hearts; } render(); } catch (e) { toast(e.message); } },
    "fav-open"(el) { if (el.dataset.kind === "memory") openMemory(el.dataset.id); else openBoard(el.dataset.id); },
    "pin-remove"(el) { sheet('<h2>Take this down?</h2><p>It comes off the board for everyone.</p><div class="stack"><button class="btn wide danger" data-act="pin-remove-yes" data-id="' + el.dataset.id + '">Take it down</button><button class="btn wide quiet" data-act="close">Leave it up</button></div>'); },
    async "pin-remove-yes"(el) { try { await api("DELETE", "/v1/f/pins/" + el.dataset.id); closeSheet(); toast("Taken down"); await reloadBoard(); } catch (e) { closeSheet(); toast(e.message); } },
    "board-done"() { sheet('<h2>Mark this board complete?</h2><p>It moves to Completed boards, where everyone can still look through it. Nothing new can be pinned unless it is reopened.</p><div class="stack"><button class="btn wide" data-act="board-done-yes">Mark complete</button><button class="btn wide quiet" data-act="close">Not yet</button></div>'); },
    async "board-done-yes"() { const p = S.stack[S.stack.length - 1]; try { await api("POST", "/v1/f/boards/" + p.id + "/done"); closeSheet(); toast("Moved to Completed boards"); await reloadBoard(); } catch (e) { closeSheet(); toast(e.message); } },
    async "board-reopen"() { const p = S.stack[S.stack.length - 1]; try { await api("POST", "/v1/f/boards/" + p.id + "/reopen"); toast("Board reopened"); await reloadBoard(); } catch (e) { toast(e.message); } },
    "board-more"() {
      const b = S.stack[S.stack.length - 1].data, mine = b.authorId === S.st.me.id;
      sheet("<h2>" + esc(b.title) + '</h2><div class="stack">' + (mine ? '<button class="btn wide quiet" data-act="board-rename">Rename this board</button>' : "") + (mine || isOrganizer() ? '<button class="btn wide danger" data-act="board-remove">Remove this board</button>' : "") +
        (!mine ? '<button class="btn wide quiet" data-act="report" data-kind="board" data-id="' + b.id + '">Report this board</button>' : "") + '<button class="btn wide quiet" data-act="close">Close</button></div>');
    },
    "board-rename"() { const b = S.stack[S.stack.length - 1].data; sheet('<h2>Rename this board</h2><label class="field">Title<input type="text" id="boardTitle" maxlength="80" value="' + esc(b.title) + '"></label><div id="sheetErr"></div><div class="stack"><button class="btn wide" data-act="board-rename-save">Save</button><button class="btn wide quiet" data-act="close">Cancel</button></div>'); },
    async "board-rename-save"() { const p = S.stack[S.stack.length - 1]; try { await api("PUT", "/v1/f/boards/" + p.id, { title: val("boardTitle") }); closeSheet(); toast("Saved"); await reloadBoard(); } catch (e) { $("#sheetErr").innerHTML = problem(e.message); } },
    "board-remove"() { sheet('<h2>Remove this board?</h2><p>The board and everything pinned to it will be gone for everyone. This cannot be undone.</p><div class="stack"><button class="btn wide danger" data-act="board-remove-yes">Remove it</button><button class="btn wide quiet" data-act="close">Keep it</button></div>'); },
    async "board-remove-yes"() { const p = S.stack[S.stack.length - 1]; try { await api("DELETE", "/v1/f/boards/" + p.id); closeSheet(); S.stack = S.stack.filter((v) => v.view !== "board"); toast("Board removed"); await loadBoards(); } catch (e) { closeSheet(); toast(e.message); } },
    delete() {
      const last = S.st.members.filter((m) => !m.gone).length === 1;
      sheet("<h2>Delete your account</h2><p>" + (S.books.length > 1 ? "This is for " + esc(S.st.family.name) + " only. Your other books are not touched. " : "") + (last ? "You are the only one in this book. Deleting your account deletes the whole family book for good." : "Your account on this and every device is deleted. Choose what happens to the memories, sides, answers and pins you added.") + ' This cannot be undone.</p><div class="stack"><button class="btn wide danger" data-act="delete-yes">Delete my account and everything I added</button>' + (last ? "" : '<button class="btn wide danger" data-act="delete-yes" data-keep="1">Delete my account, leave my memories for the family</button>') + '<button class="btn wide quiet" data-act="close">Cancel</button></div>');
    },
    async "delete-yes"(el) { try { await api("DELETE", "/v1/f/me" + (el.dataset.keep ? "?keep=1" : "")); closeSheet(); await forgetBook(); if (!S.books.length) await setReminder(false).catch(() => {}); render(); toast("Your account was deleted"); } catch (e) { closeSheet(); toast(e.message); } }
  };

  document.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-act]");
    if (el) { const fn = ACT[el.dataset.act]; if (fn) { ev.preventDefault(); fn(el); } return; }
    if (ev.target === sheetEl) closeSheet();
  });
  // A bare surname ("Tokarski", "The Tokarski") reads oddly on the cover, so offer the full title in one tap.
  function nameIdea(f) {
    const slot = document.querySelector('.name-idea[data-for="' + f.id + '"]'); if (!slot) return;
    const v = f.value.trim().replace(/\s+/g, " ");
    const base = v.replace(/^the\s+/i, "").replace(/['\u2019]s$/i, "");
    const idea = "The " + base + " Family";
    // For a second book, which is often a group of friends, only a bare surname gets the suggestion.
    const show = base && !/famil/i.test(v) && base.split(" ").length <= (S.adding ? 1 : 3) && idea.length <= 60;
    slot.innerHTML = show ? '<button type="button" class="btn small quiet" data-act="name-idea" data-for="' + f.id + '" data-v="' + esc(idea) + '">Use \u201C' + esc(idea) + '\u201D</button>' : "";
  }
  document.addEventListener("input", (ev) => { if (ev.target.id === "familyName" || ev.target.id === "famName") nameIdea(ev.target); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !sheetEl.hidden) closeSheet(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.creds && !S.stack.length && !S.busy) refresh(true); });
  window.addEventListener("resize", () => {});
  boot();
})();
