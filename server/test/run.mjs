// End-to-end checks against a local `wrangler dev`. Run: npm test (starts and stops the server itself).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
const sha256 = (u8) => createHash("sha256").update(u8).digest("hex");
const PORT = 8791, BASE = "http://127.0.0.1:" + PORT;
let pass = 0, failed = 0;
const ok = (c, name) => { if (c) pass++; else { failed++; console.log("FAIL:", name); } };
const call = async (method, path, { auth, body, raw, headers = {}, admin } = {}) => {
  const h = { ...headers };
  if (auth) h.authorization = "Bearer " + auth;
  if (admin) h["x-admin-key"] = admin;
  if (body && !raw) h["content-type"] = "application/json";
  if (raw && !("x-sha256" in h)) h["x-sha256"] = sha256(body); // a test can pass its own x-sha256 to simulate damage
  const r = await fetch(BASE + path, { method, headers: h, body: raw ? body : body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get("content-type") || "";
  return { status: r.status, headers: r.headers, data: ct.includes("json") ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
};
const jpeg = (n) => { const a = new Uint8Array(n); a[0] = 0xff; a[1] = 0xd8; a[2] = 0xff; a[n - 2] = 0xff; a[n - 1] = 0xd9; return a; };

const srv = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--var", "ADMIN_KEY:test-admin", "--var", "JOINS_PER_HOUR:5", "--var", "PHOTOS_PER_MINUTE:4", "--persist-to", "/tmp/lt-test-" + Date.now()], { stdio: ["ignore", "pipe", "pipe"] });
let log = ""; srv.stdout.on("data", (d) => (log += d)); srv.stderr.on("data", (d) => (log += d));
const stop = () => { try { srv.kill("SIGTERM"); } catch {} };
try {
  let up = false;
  for (let i = 0; i < 90 && !up; i++) { await new Promise((r) => setTimeout(r, 1000)); try { up = (await fetch(BASE + "/health")).ok; } catch {} }
  if (!up) throw new Error("server did not start\n" + log.slice(-2000));

  // create a family
  let r = await call("POST", "/v1/families", { body: { familyName: "The Hartwells", name: "Dana" } });
  ok(r.status === 400 && r.data.error === "terms", "create needs terms");
  r = await call("POST", "/v1/families", { body: { familyName: "The Hartwells", name: "Dana", agreed: true } });
  ok(r.status === 200 && r.data.auth, "create family");
  const dana = r.data.auth;
  r = await call("GET", "/v1/f/state", { auth: dana });
  ok(r.data.me.role === "organizer" && r.data.family.name === "The Hartwells" && /^[A-Z2-9]{9}$/.test(r.data.family.code), "state for organizer");
  ok(typeof r.data.question.text === "string" && r.data.question.text.length > 10, "weekly question present");
  const code = r.data.family.code, fid = r.data.family.id;

  // join
  r = await call("POST", "/v1/join", { body: { code: "ZZZZZZZZZ", name: "Sam", agreed: true } });
  ok(r.status === 404, "bad invite code rejected");
  r = await call("POST", "/v1/join", { body: { code: code.slice(0, 3) + "-" + code.slice(3, 6).toLowerCase() + " " + code.slice(6), name: "Sam", agreed: true } });
  ok(r.status === 200, "join with a loosely typed code");
  const sam = r.data.auth, samId = r.data.memberId;
  r = await call("POST", "/v1/join", { body: { code, name: "Grandma Ruth", agreed: true } });
  const ruth = r.data.auth, ruthId = r.data.memberId;
  r = await call("GET", "/v1/f/state", { auth: sam });
  ok(r.data.members.length === 3 && new Set(r.data.members.map((m) => m.ink)).size === 3, "three members, three inks");

  // internal routes are not reachable from outside
  r = await call("POST", "/v1/f/_join", { auth: sam, body: { name: "Sneak" } });
  ok(r.status === 404, "internal join blocked");
  r = await call("GET", "/v1/f/state", { auth: fid + ".nobody.token" });
  ok(r.status === 401, "bad token rejected");
  r = await call("GET", "/v1/f/state", { auth: sam.replace(/.$/, "0") + "1" });
  ok(r.status === 401, "tampered token rejected");

  // memories
  r = await call("POST", "/v1/f/memories", { auth: sam, body: { title: "", year: 2009 } });
  ok(r.status === 400, "memory needs a title");
  r = await call("POST", "/v1/f/memories", { auth: sam, body: { title: "Lake cabin, the canoe tipped", year: 2009, month: 7, story: "Dad said it could not tip." } });
  ok(r.status === 200 && r.data.id, "add memory");
  const mem = r.data.id;
  r = await call("POST", "/v1/f/memories", { auth: ruth, body: { title: "Moving into Elm Street", year: 1978 } });
  const mem2 = r.data.id;
  const thumb = jpeg(900), full = jpeg(50000), both = new Uint8Array(thumb.length + full.length); both.set(thumb); both.set(full, thumb.length);
  r = await call("POST", `/v1/f/memories/${mem}/photos`, { auth: dana, body: both, raw: true, headers: { "x-thumb-bytes": String(thumb.length), "x-photo-w": "1600", "x-photo-h": "1200", "content-type": "application/octet-stream" } });
  ok(r.status === 403, "only the author adds photos");
  r = await call("POST", `/v1/f/memories/${mem}/photos`, { auth: sam, body: both, raw: true, headers: { "x-thumb-bytes": String(thumb.length), "x-photo-w": "1600", "x-photo-h": "1200", "content-type": "application/octet-stream" } });
  ok(r.status === 200 && r.data.id, "add photo");
  const photo = r.data.id;
  r = await call("POST", `/v1/f/memories/${mem}/photos`, { auth: sam, body: new Uint8Array(2000), raw: true, headers: { "x-thumb-bytes": "900", "content-type": "application/octet-stream" } });
  ok(r.status === 400, "non-jpeg rejected");
  r = await call("POST", `/v1/f/memories/${mem}/photos`, { auth: sam, body: both, raw: true, headers: { "x-thumb-bytes": String(thumb.length), "content-type": "application/octet-stream", "x-sha256": sha256(both.slice(0, both.length - 10)) } });
  ok(r.status === 400 && r.data.error === "intact", "an upload that does not match its checksum is refused");
  r = await call("POST", `/v1/f/memories/${mem}/photos`, { auth: sam, body: both, raw: true, headers: { "x-thumb-bytes": String(thumb.length), "content-type": "application/octet-stream", "x-sha256": "" } });
  ok(r.status === 400 && r.data.error === "intact", "an upload with no checksum is refused");
  r = await call("GET", `/v1/f/memories/${mem}`, { auth: sam });
  ok(r.data.photos.length === 1, "refused uploads saved nothing");
  r = await call("GET", `/v1/f/photos/${photo}?size=thumb`, { auth: ruth });
  ok(r.status === 200 && r.data.length === 900 && r.headers.get("content-type") === "image/jpeg", "thumb comes back");
  r = await call("GET", `/v1/f/photos/${photo}`, { auth: ruth });
  ok(r.data.length === 50000, "full photo comes back");
  r = await call("GET", `/v1/f/photos/${photo}`, {});
  ok(r.status === 401, "photo needs sign-in");

  // sides and hearts
  r = await call("POST", `/v1/f/memories/${mem}/sides`, { auth: dana, body: { body: "I was in the canoe. He stood up." } });
  ok(r.status === 200, "add my side");
  const side = r.data.id;
  r = await call("POST", `/v1/f/memories/${mem}/heart`, { auth: ruth });
  ok(r.data.hearted === true && r.data.hearts === 1, "heart on");
  r = await call("GET", "/v1/f/memories", { auth: dana });
  ok(r.data.memories.length === 2 && r.data.memories[0].year === 2009 && r.data.memories[0].sides === 1 && r.data.memories[0].photos.length === 1, "list sorted newest year first with counts");
  r = await call("GET", `/v1/f/memories/${mem}`, { auth: ruth });
  ok(r.data.sideList.length === 1 && r.data.hearted === true, "memory detail");
  r = await call("PUT", `/v1/f/memories/${mem}`, { auth: dana, body: { title: "x", year: 2009 } });
  ok(r.status === 403, "only the author edits");
  r = await call("PUT", `/v1/f/memories/${mem}`, { auth: sam, body: { title: "Lake cabin: the canoe tipped", year: 2009, month: 7, day: 4, story: "Dad said it could not tip." } });
  ok(r.status === 200 && r.data.day === 4 && r.data.edited, "author edits");

  // word filter
  r = await call("POST", `/v1/f/memories/${mem}/sides`, { auth: ruth, body: { body: "watch porn here" } });
  ok(r.status === 400 && r.data.error === "words", "severe wording blocked");
  r = await call("POST", `/v1/f/memories/${mem}/sides`, { auth: ruth, body: { body: "That damn canoe. Grapes of wrath." } });
  ok(r.status === 200, "ordinary wording allowed");

  // weekly question
  r = await call("POST", "/v1/f/question/answer", { auth: ruth, body: { body: "A yellow kitchen on Elm Street." } });
  ok(r.status === 200, "answer the question");
  r = await call("POST", "/v1/f/question/answer", { auth: ruth, body: { body: "A yellow kitchen on Elm Street, with a radio." } });
  r = await call("GET", "/v1/f/question", { auth: sam });
  ok(r.data.answers.length === 1 && r.data.answers[0].body.includes("radio") && r.data.current, "one answer per person per week, editable");
  const answer = r.data.answers[0].id;
  r = await call("GET", "/v1/f/questions", { auth: sam });
  ok(r.data.weeks.length === 1 && r.data.weeks[0].answers === 1, "question archive");
  r = await call("GET", "/v1/f/question?week=2999-W01", { auth: sam });
  ok(r.status === 404, "future weeks hidden");

  // one person's pages
  r = await call("GET", `/v1/f/members/${ruthId}/added`, { auth: sam });
  ok(r.status === 200 && r.data.member.id === ruthId && r.data.words.some((w) => w.kind === "side" && w.openId === mem) && r.data.words.some((w) => w.kind === "answer" && w.body.includes("radio") && w.where.length > 10), "a person's page lists their sides and answers");
  r = await call("GET", `/v1/f/members/${samId}/added`, { auth: ruth });
  ok(r.status === 200 && Array.isArray(r.data.photos) && Array.isArray(r.data.memories) && r.data.memories.every((m) => m.authorId === samId), "a person's page lists their photos and memories");
  r = await call("GET", "/v1/f/members/nobody/added", { auth: sam });
  ok(r.status === 404, "a person's page needs a real member");

  // report: hides for the reporter, a second report holds it for everyone
  r = await call("POST", "/v1/f/report", { auth: sam, body: { kind: "side", targetId: side, reason: "unkind" } });
  ok(r.status === 200, "report a side");
  r = await call("GET", `/v1/f/memories/${mem}`, { auth: sam });
  ok(!r.data.sideList.some((s) => s.id === side), "reported item hidden for the reporter");
  r = await call("GET", `/v1/f/memories/${mem}`, { auth: ruth });
  ok(r.data.sideList.some((s) => s.id === side), "still visible to others after one report");
  await call("POST", "/v1/f/report", { auth: ruth, body: { kind: "side", targetId: side, reason: "unkind" } });
  r = await call("POST", `/v1/f/memories/${mem2}/sides`, { auth: sam, body: { body: "second" } });
  r = await call("GET", "/v1/f/reports", { auth: sam });
  ok(r.status === 403, "members cannot review reports");
  r = await call("GET", "/v1/f/reports", { auth: dana });
  ok(r.data.reports.length === 2 && r.data.reports[0].preview.includes("canoe"), "organizer sees reports with a preview");
  r = await call("GET", "/admin/reports", { admin: "test-admin" });
  ok(r.status === 200 && r.data.open.length === 2 && r.data.open[0].familyId === fid, "developer report index");
  r = await call("GET", "/admin/reports", { admin: "wrong" });
  ok(r.status === 404, "admin needs the key");
  r = await call("GET", `/admin/family/${fid}/reports`, { admin: "test-admin" });
  ok(r.data.reports.length === 2, "developer sees a family's open reports");
  r = await call("POST", `/v1/f/reports/${r.data.reports[0].id}/resolve`, { auth: dana, body: { action: "remove" } });
  ok(r.status === 200, "organizer removes reported item");
  r = await call("GET", `/v1/f/memories/${mem}`, { auth: ruth });
  ok(!r.data.sideList.some((s) => s.id === side), "removed for everyone");
  r = await call("GET", "/admin/reports", { admin: "test-admin" });
  ok(r.data.open.length === 0, "report index cleared when resolved");

  // bulletin boards
  r = await call("POST", "/v1/f/boards", { auth: dana, body: { title: "" } });
  ok(r.status === 400, "board needs a title");
  r = await call("POST", "/v1/f/boards", { auth: dana, body: { title: "Gram's best sleeping spots" } });
  ok(r.status === 200 && r.data.id && r.data.done === false, "start a board");
  const board = r.data.id;
  const pinHead = { "x-thumb-bytes": String(thumb.length), "x-photo-w": "1600", "x-photo-h": "1200", "x-caption": encodeURIComponent("The porch swing, again"), "content-type": "application/octet-stream" };
  r = await call("POST", `/v1/f/boards/${board}/pins`, { auth: ruth, body: both, raw: true, headers: pinHead });
  ok(r.status === 200 && r.data.id, "anyone pins a photo");
  const pin = r.data.id;
  r = await call("POST", `/v1/f/boards/${board}/pins`, { auth: sam, body: { caption: "Halfway through her own birthday toast" } });
  ok(r.status === 200, "pin a note without a photo");
  const notePin = r.data.id;
  r = await call("POST", `/v1/f/boards/${board}/pins`, { auth: sam, body: { caption: "" } });
  ok(r.status === 400, "an empty pin is refused");
  r = await call("GET", `/v1/f/pins/${pin}/photo?size=thumb`, { auth: sam });
  ok(r.status === 200 && r.data.length === 900, "pin thumb comes back");
  r = await call("GET", `/v1/f/pins/${pin}/photo`, { auth: sam });
  ok(r.data.length === 50000, "pin photo comes back");
  r = await call("GET", "/v1/f/favorites", { auth: dana });
  ok(r.data.week && r.data.week.when === "this" && r.data.week.item.kind === "memory" && r.data.week.item.id === mem && r.data.year.item.id === mem, "the hearted memory is the favorite of the week and year");
  await call("POST", `/v1/f/pins/${pin}/heart`, { auth: sam });
  r = await call("POST", `/v1/f/pins/${pin}/heart`, { auth: dana });
  ok(r.data.hearted === true && r.data.hearts === 2, "hearts on a pin");
  r = await call("GET", "/v1/f/favorites", { auth: dana });
  ok(r.data.week.item.kind === "pin" && r.data.week.item.id === pin && r.data.week.item.hearts === 2 && r.data.week.item.boardId === board && r.data.month.item.id === pin, "a pin with more hearts takes over as the favorite");
  r = await call("POST", `/v1/f/pins/${pin}/heart`, { auth: dana });
  ok(r.data.hearted === false && r.data.hearts === 1, "heart off");
  await call("POST", `/v1/f/pins/${pin}/heart`, { auth: dana });
  r = await call("GET", `/v1/f/boards/${board}`, { auth: dana });
  ok(r.data.pinList[0].hearts === 2 && r.data.pinList[0].hearted === true, "pin list carries hearts");
  r = await call("GET", `/admin/family/${fid}/verify`, { admin: "test-admin" });
  ok(r.status === 200 && r.data.checked === 2 && r.data.bad.length === 0, "every stored photo still matches its checksum");
  r = await call("GET", `/v1/f/pins/${notePin}/photo`, { auth: sam });
  ok(r.status === 404, "a note pin has no photo");
  r = await call("GET", `/v1/f/boards/${board}`, { auth: sam });
  ok(r.data.pinList.length === 2 && r.data.pinList[0].caption === "The porch swing, again" && r.data.pinList[0].hasPhoto && r.data.preview[0] === pin && r.data.authors.length === 2, "board detail with pins, preview and contributors");
  r = await call("DELETE", `/v1/f/pins/${pin}`, { auth: sam });
  ok(r.status === 403, "only the pinner or an organizer takes a pin down");
  r = await call("PUT", `/v1/f/boards/${board}`, { auth: sam, body: { title: "x" } });
  ok(r.status === 403, "only the starter renames a board");
  r = await call("POST", `/v1/f/boards/${board}/done`, { auth: sam });
  ok(r.status === 403 && r.data.error === "owner", "someone else cannot mark a board complete");
  r = await call("GET", "/v1/f/boards", { auth: ruth });
  ok(r.data.open.length === 1 && r.data.done.length === 0, "a refused completion leaves the board open");
  r = await call("POST", `/v1/f/boards/${board}/done`, { auth: dana });
  ok(r.status === 200, "the person who started a board marks it complete");
  r = await call("GET", "/v1/f/boards", { auth: ruth });
  ok(r.data.open.length === 0 && r.data.done.length === 1 && r.data.done[0].doneBy === r.data.done[0].authorId, "completed boards move to the archive");
  r = await call("POST", `/v1/f/boards/${board}/pins`, { auth: ruth, body: { caption: "late" } });
  ok(r.status === 400 && r.data.error === "done", "nothing new is pinned to a completed board");
  r = await call("POST", `/v1/f/boards/${board}/reopen`, { auth: ruth });
  ok(r.status === 403, "only the starter reopens");
  r = await call("POST", `/v1/f/boards/${board}/reopen`, { auth: dana });
  r = await call("GET", "/v1/f/boards", { auth: ruth });
  ok(r.data.open.length === 1 && r.data.done.length === 0, "a reopened board is open again");
  r = await call("POST", "/v1/f/report", { auth: sam, body: { kind: "pin", targetId: pin, reason: "private" } });
  r = await call("GET", `/v1/f/boards/${board}`, { auth: sam });
  ok(r.data.pinList.length === 1, "a reported pin is hidden for the reporter");
  r = await call("GET", "/v1/f/reports", { auth: dana });
  const pinReport = r.data.reports.find((x) => x.kind === "pin");
  ok(pinReport && pinReport.preview.includes("porch swing") && pinReport.boardId === board && pinReport.pinPhoto === pin, "organizer sees the pin report");
  r = await call("POST", `/v1/f/reports/${pinReport.id}/resolve`, { auth: dana, body: { action: "keep" } });
  r = await call("POST", "/v1/f/boards", { auth: ruth, body: { title: "Times Dad looked like a movie star" } });
  const board2 = r.data.id;
  await call("POST", `/v1/f/boards/${board2}/pins`, { auth: ruth, body: { caption: "1986, the sunglasses" } });
  r = await call("DELETE", `/v1/f/boards/${board2}`, { auth: sam });
  ok(r.status === 403, "only the starter or an organizer removes a board");
  r = await call("GET", "/v1/f/export", { auth: dana });
  ok(r.data.boards.length === 2 && r.data.boards[0].pins.length === 2, "export includes boards and pins");

  // block
  r = await call("POST", "/v1/f/block", { auth: ruth, body: { memberId: samId } });
  r = await call("GET", "/v1/f/memories", { auth: ruth });
  ok(r.data.memories.length === 1 && r.data.memories[0].id === mem2, "blocked member's memories hidden");
  r = await call("GET", `/v1/f/members/${samId}/added`, { auth: ruth });
  ok(r.data.blocked === true && !r.data.photos.length && !r.data.memories.length && !r.data.words.length, "a blocked person's page is empty");
  r = await call("DELETE", `/v1/f/block/${samId}`, { auth: ruth });
  r = await call("GET", "/v1/f/memories", { auth: ruth });
  ok(r.data.memories.length === 2, "unblock restores them");

  // move to a new device
  r = await call("POST", "/v1/f/login-code", { auth: sam, body: { memberId: ruthId } });
  ok(r.status === 403, "members cannot make codes for others");
  r = await call("POST", "/v1/f/login-code", { auth: dana, body: { memberId: ruthId } });
  ok(r.status === 200 && r.data.code, "organizer makes a sign-in code");
  const login = r.data.code;
  r = await call("POST", "/v1/signin", { body: { code: login } });
  ok(r.status === 200 && r.data.memberId === ruthId, "sign in on a new device");
  const ruth2 = r.data.auth;
  r = await call("GET", "/v1/f/state", { auth: ruth });
  ok(r.status === 401, "old device signed out");
  r = await call("POST", "/v1/signin", { body: { code: login } });
  ok(r.status === 404, "sign-in code works once");
  r = await call("POST", "/v1/join", { body: { code: login, name: "X", agreed: true } });
  ok(r.status === 404, "a sign-in code is not an invite");

  // invite code rotation
  r = await call("POST", "/v1/f/invite/new", { auth: dana });
  const code2 = r.data.code;
  r = await call("POST", "/v1/join", { body: { code, name: "Late", agreed: true } });
  ok(r.status === 404, "old invite code stops working");
  r = await call("POST", "/v1/join", { body: { code: code2, name: "Cousin Lee", agreed: true } });
  ok(r.status === 200, "new invite code works");
  const lee = r.data.auth, leeId = r.data.memberId;

  // export
  r = await call("GET", "/v1/f/export", { auth: dana });
  ok(r.data.memories.length === 2 && r.data.questions.length === 1 && r.data.memories[1].photos.length === 1, "export has memories, photos and answers");

  // organizer removes a member and their content
  await call("POST", "/v1/f/memories", { auth: lee, body: { title: "Lee's memory", year: 2020 } });
  r = await call("POST", `/v1/f/members/${leeId}/remove`, { auth: dana, body: { removeContent: true } });
  ok(r.status === 200, "organizer removes a member");
  r = await call("GET", "/v1/f/state", { auth: lee });
  ok(r.status === 401, "removed member is signed out");
  r = await call("GET", "/v1/f/memories", { auth: dana });
  ok(r.data.memories.length === 2, "their content went with them");

  // delete account: everything they added goes
  r = await call("DELETE", "/v1/f/me", { auth: sam });
  ok(r.status === 200, "delete account");
  r = await call("GET", "/v1/f/memories", { auth: dana });
  ok(r.data.memories.length === 1 && r.data.memories[0].id === mem2, "deleted member's memories are gone");
  r = await call("GET", `/v1/f/photos/${photo}`, { auth: dana });
  ok(r.status === 404, "their photos are gone");
  r = await call("GET", `/v1/f/boards/${board}`, { auth: dana });
  ok(r.status === 200 && r.data.pinList.length === 1 && r.data.pinList[0].id === pin, "their pins are gone, the board and other pins stay");
  r = await call("GET", "/v1/f/state", { auth: dana });
  ok(r.data.members.length === 2, "member list updated");

  // organizer leaves but keeps their memories; the next member becomes organizer
  await call("POST", "/v1/f/memories", { auth: dana, body: { title: "Dana's keepsake", year: 2001 } });
  r = await call("DELETE", "/v1/f/me?keep=1", { auth: dana });
  r = await call("GET", "/v1/f/state", { auth: ruth2 });
  ok(r.data.me.role === "organizer", "next member becomes organizer");
  r = await call("GET", "/v1/f/memories", { auth: ruth2 });
  ok(r.data.memories.some((m) => m.title === "Dana's keepsake"), "kept memories stay in the book");
  ok(r.status === 200 && (await call("GET", "/v1/f/state", { auth: ruth2 })).data.members.some((m) => m.gone && m.name === "Former member"), "former member shown without a name");

  // last member deletes: the family is gone, and the code with it
  r = await call("DELETE", "/v1/f/me", { auth: ruth2 });
  ok(r.data.familyDeleted === true, "last member deleting removes the family");
  r = await call("POST", "/v1/join", { body: { code: code2, name: "Ghost", agreed: true } });
  ok(r.status === 404, "invite code of a deleted family is dead");

  // limits: joins per hour for one family, photos per minute for one person (lowered for the test run)
  r = await call("POST", "/v1/families", { body: { familyName: "The Floods", name: "Host", agreed: true } });
  const host = r.data.auth;
  const floodCode = (await call("GET", "/v1/f/state", { auth: host })).data.family.code;
  let joined = 0, last = null;
  for (let i = 0; i < 6; i++) { last = await call("POST", "/v1/join", { body: { code: floodCode, name: "Guest " + i, agreed: true } }); if (last.status === 200) joined++; }
  ok(joined === 4 && last.status === 429 && last.data.error === "slow", "joins to one family are capped per hour");
  r = await call("POST", "/v1/f/memories", { auth: host, body: { title: "Burst", year: 2020 } });
  const burst = r.data.id; let saved = 0;
  for (let i = 0; i < 5; i++) { last = await call("POST", `/v1/f/memories/${burst}/photos`, { auth: host, body: both, raw: true, headers: { "x-thumb-bytes": String(thumb.length), "content-type": "application/octet-stream" } }); if (last.status === 200) saved++; }
  ok(saved === 4 && last.status === 429, "photos per person per minute are capped");
  r = await call("POST", "/v1/f/boards", { auth: host, body: { title: "Burst board" } });
  r = await call("POST", `/v1/f/boards/${r.data.id}/pins`, { auth: host, body: both, raw: true, headers: { "x-thumb-bytes": String(thumb.length), "content-type": "application/octet-stream" } });
  ok(r.status === 429, "the photo cap covers boards too");

  // the developer's admin API, which the hub calls
  r = await call("POST", "/v1/families", { body: { familyName: "The Reviews", name: "Owner", agreed: true } });
  const own = r.data.auth;
  const rv = (await call("GET", "/v1/f/state", { auth: own })).data.family;
  const ann = (await call("POST", "/v1/join", { body: { code: rv.code, name: "Ann", agreed: true } })).data.auth;
  const bo = (await call("POST", "/v1/join", { body: { code: rv.code, name: "Bo", agreed: true } })).data.auth;
  const cy = (await call("POST", "/v1/join", { body: { code: rv.code, name: "Cy", agreed: true } })).data.auth;
  const lake = (await call("POST", "/v1/f/memories", { auth: ann, body: { title: "Lake day", year: 2019, story: "We swam to the raft." } })).data.id;
  await call("POST", `/v1/f/memories/${lake}/photos`, { auth: ann, body: both, raw: true, headers: { "x-thumb-bytes": String(thumb.length), "content-type": "application/octet-stream" } });
  r = await call("GET", "/admin/overview", { admin: "test-admin" });
  ok(r.status === 200 && r.data.ok && r.data.families >= 2 && typeof r.data.openReports === "number" && /^\d{4}-W\d\d$/.test(r.data.week), "admin overview counts family books and reports");
  const openBefore = r.data.openReports;
  r = await call("GET", "/admin/overview", { admin: "nope" });
  ok(r.status === 404, "admin overview needs the key");
  await call("POST", "/v1/f/report", { auth: bo, body: { kind: "memory", targetId: lake, reason: "unkind", note: "Not okay" } });
  r = await call("GET", "/admin/queue", { admin: "test-admin" });
  const rep = r.data.reports.find((x) => x.familyId === rv.id);
  ok(r.status === 200 && rep && rep.kind === "memory" && rep.family === "The Reviews" && rep.author === "Ann" && rep.reporter === "Bo" && rep.held === false && rep.holdable && rep.photos === 1 && rep.preview.includes("raft"), "admin queue lists the report with who, what and whether it is held");
  r = await call("GET", `/admin/family/${rv.id}/thumb?reportId=${rep.id}&n=0`, { admin: "test-admin" });
  ok(r.status === 200 && r.data.length === 900, "admin can look at a reported picture");
  r = await call("GET", `/admin/family/${rv.id}/thumb?reportId=${rep.id}&n=4`, { admin: "test-admin" });
  ok(r.status === 404, "no picture past the last one");
  r = await call("GET", `/admin/family/${rv.id}/thumb?reportId=${rep.id}&n=0`, { admin: "nope" });
  ok(r.status === 404, "reported pictures need the key");
  r = await call("GET", `/v1/f/memories/${lake}`, { auth: cy });
  ok(r.status === 200, "one report leaves the memory visible to the rest of the family");
  r = await call("POST", `/admin/family/${rv.id}/hold`, { admin: "test-admin", body: { reportId: rep.id, held: true } });
  ok(r.status === 200 && r.data.held === true, "admin puts a reported memory on hold");
  r = await call("GET", "/v1/f/memories", { auth: cy });
  ok(!r.data.memories.some((m) => m.id === lake), "a held memory is hidden from the family");
  r = await call("GET", "/admin/queue", { admin: "test-admin" });
  ok(r.data.reports.find((x) => x.id === rep.id).held === true && r.data.reports.find((x) => x.id === rep.id).heldHere === true, "the queue shows the hold and that it came from the admin side");
  r = await call("POST", `/admin/family/${rv.id}/hold`, { admin: "test-admin", body: { reportId: rep.id, held: false } });
  ok(r.status === 200, "a hold placed by the admin can be lifted by the admin");
  r = await call("GET", "/v1/f/memories", { auth: cy });
  ok(r.data.memories.some((m) => m.id === lake), "off hold, the family sees it again");
  await call("POST", "/v1/f/report", { auth: own, body: { kind: "memory", targetId: lake, reason: "other" } });
  r = await call("POST", `/admin/family/${rv.id}/hold`, { admin: "test-admin", body: { reportId: rep.id, held: false } });
  ok(r.status === 403 && r.data.error === "family-hold", "a hold the family placed cannot be lifted without deciding the report");
  r = await call("GET", `/admin/family/${rv.id}/stats`, { admin: "test-admin" });
  ok(r.status === 200 && r.data.members === 4 && r.data.memories === 1 && r.data.photos === 1 && r.data.bytes === both.length && r.data.openReports === 2 && r.data.family === "The Reviews", "family totals without any content");
  r = await call("GET", "/admin/families", { admin: "test-admin" });
  ok(r.status === 200 && r.data.families.some((f) => f.familyId === rv.id && f.members === 4) && r.data.next === null, "a page of family totals");
  r = await call("POST", `/admin/family/${rv.id}/resolve`, { admin: "test-admin", body: { reportId: rep.id, action: "keep" } });
  ok(r.status === 200, "admin keeps the memory and closes the reports");
  r = await call("GET", "/admin/overview", { admin: "test-admin" });
  ok(r.data.openReports === openBefore, "closing clears every report on that memory");
  r = await call("GET", "/v1/f/memories", { auth: cy });
  ok(r.data.memories.some((m) => m.id === lake), "a kept memory is back for the family");
  r = await call("GET", `/admin/family/${"0".repeat(32)}/stats`, { admin: "test-admin" });
  ok(r.status === 404, "no totals for a family that does not exist");

  // the invite link: a page that never sees the code, and a look at the book before joining
  r = await fetch(BASE + "/j");
  let page = await r.text();
  ok(r.status === 200 && (r.headers.get("content-type") || "").includes("text/html") && page.includes("apps.apple.com") && page.includes("familyline://join/"), "invite page is served");
  r = await call("POST", "/v1/peek", { body: { code: rv.code, have: [] } });
  ok(r.status === 200 && r.data.name === "The Reviews" && r.data.people >= 1 && r.data.already === null, "an invite code shows which book it opens");
  r = await call("POST", "/v1/peek", { body: { code: rv.code.toLowerCase(), have: [rv.id] } });
  ok(r.status === 200 && r.data.already === rv.id, "a device that already has the book is told so");
  r = await call("POST", "/v1/peek", { body: { code: "ZZZZZZZZZ" } });
  ok(r.status === 404 && r.data.error === "code", "a wrong code shows nothing");

  // one person, more than one book
  r = await call("POST", "/v1/families", { body: { familyName: "The Lake House Crew", name: "Dana", agreed: true } });
  ok(r.status === 200 && r.data.familyId && r.data.familyId !== fid, "the same person can start a second book");
  const crew = r.data.auth, crewId = r.data.familyId, crewCode = (await call("GET", "/v1/f/state", { auth: r.data.auth })).data.family.code;
  r = await call("POST", "/v1/join", { body: { code: crewCode, name: "Dana", agreed: true, have: [fid, crewId] } });
  ok(r.status === 409 && r.data.error === "already", "joining a book this device already has is refused");
  r = await call("POST", "/v1/join", { body: { code: crewCode, name: "Sam", agreed: true, have: [fid] } });
  ok(r.status === 200 && r.data.familyId === crewId, "joining a second book works when the device does not have it");
  const samCrew = r.data.auth;
  r = await call("GET", "/v1/f/memories", { auth: samCrew });
  ok(r.status === 200 && r.data.memories.length === 0, "a second book starts empty and shows nothing from the first");
  r = await call("GET", "/v1/f/state", { auth: rv.id + "." + samCrew.split(".").slice(1).join(".") });
  ok(r.status === 401, "a key from one book does not open another");
  r = await call("GET", "/v1/f/state", { auth: crew });
  ok(r.status === 200 && r.data.members.filter((m) => !m.gone).length === 2, "each book keeps its own members");

  // CORS
  r = await fetch(BASE + "/v1/f/state", { method: "OPTIONS", headers: { origin: "capacitor://localhost", "access-control-request-method": "GET" } });
  ok(r.status === 204 && r.headers.get("access-control-allow-origin") === "capacitor://localhost", "preflight for the app origin");
  r = await fetch(BASE + "/health", { headers: { origin: "https://evil.example" } });
  ok(r.headers.get("access-control-allow-origin") !== "https://evil.example", "other origins not echoed");
} catch (e) {
  failed++; console.log("ERROR:", e.message);
} finally {
  stop();
}
console.log(`${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
