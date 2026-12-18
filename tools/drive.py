"""Drives the real app in a browser against the local server: joins through the UI, adds a memory with a
photo through the UI, fills the rest of a sample family through the API, and takes screenshots.
Usage: python3 drive.py OUTDIR  (needs `wrangler dev` on 8787 and the app served on localhost:8788)"""
import hashlib, io, json, sys, pathlib, urllib.request, urllib.parse
from PIL import Image
from playwright.sync_api import sync_playwright
API, APP = "http://127.0.0.1:8787", "http://localhost:8788/index.html?api=http://127.0.0.1:8787"
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/lt/shots"); OUT.mkdir(parents=True, exist_ok=True)
PH = pathlib.Path("/tmp/lt/photos")
def call(method, path, body=None, auth=None, raw=None, headers=None):
    h = dict(headers or {})
    if auth: h["authorization"] = "Bearer " + auth
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    if body is not None and raw is None: h["content-type"] = "application/json"
    req = urllib.request.Request(API + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req) as r: return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e: raise SystemExit(f"{method} {path} -> {e.code} {e.read()[:200]}")
def photo(auth, mem, name):
    im = Image.open(PH / f"{name}.jpg").convert("RGB")
    def enc(maxside, q):
        c = im.copy(); c.thumbnail((maxside, maxside)); b = io.BytesIO(); c.save(b, "JPEG", quality=q); return b.getvalue(), c.size
    full, (w, h) = enc(1800, 84); thumb, _ = enc(560, 74)
    call("POST", f"/v1/f/memories/{mem}/photos", auth=auth, raw=thumb + full, headers={"content-type": "application/octet-stream", "x-thumb-bytes": str(len(thumb)), "x-photo-w": str(w), "x-photo-h": str(h), "x-sha256": hashlib.sha256(thumb + full).hexdigest()})
def memory(auth, title, year, month=None, day=None, story="", photos=()):
    m = call("POST", "/v1/f/memories", {"title": title, "year": year, "month": month, "day": day, "story": story}, auth)
    for p in photos: photo(auth, m["id"], p)
    return m["id"]

def pin(auth, board, name=None, caption=""):
    if not name: return call("POST", f"/v1/f/boards/{board}/pins", {"caption": caption}, auth)
    im = Image.open(PH / f"{name}.jpg").convert("RGB")
    def enc(maxside, q):
        c = im.copy(); c.thumbnail((maxside, maxside)); b = io.BytesIO(); c.save(b, "JPEG", quality=q); return b.getvalue(), c.size
    full, (w, h) = enc(1800, 84); thumb, _ = enc(560, 74)
    return call("POST", f"/v1/f/boards/{board}/pins", auth=auth, raw=thumb + full, headers={"content-type": "application/octet-stream", "x-thumb-bytes": str(len(thumb)), "x-photo-w": str(w), "x-photo-h": str(h), "x-caption": urllib.parse.quote(caption), "x-sha256": hashlib.sha256(thumb + full).hexdigest()})

ellen = call("POST", "/v1/families", {"familyName": "The Hartwell Family", "name": "Ellen", "agreed": True})["auth"]
code = call("GET", "/v1/f/state", auth=ellen)["family"]["code"]
tom = call("POST", "/v1/join", {"code": code, "name": "Tom", "agreed": True})["auth"]
ruth = call("POST", "/v1/join", {"code": code, "name": "Grandma Ruth", "agreed": True})["auth"]
lily = call("POST", "/v1/join", {"code": code, "name": "Lily", "agreed": True})["auth"]

errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 440, "height": 956}, device_scale_factor=3, is_mobile=True, has_touch=True)
    pg = ctx.new_page()
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" and "ERR_FAILED" not in m.text else None)  # ERR_FAILED is the offline test below
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(APP); pg.wait_for_selector(".welcome"); pg.wait_for_timeout(400); pg.screenshot(path=str(OUT / "p0-welcome.png"))
    # join through the UI, with the terms box left unticked first
    pg.click("text=Join with an invite code"); pg.fill("#code", code[:3] + "-" + code[3:6] + "-" + code[6:]); pg.fill("#name", "Sam")
    pg.click("text=Join the book"); pg.wait_for_selector(".problem"); assert "Tick the box" in pg.inner_text(".problem")
    pg.screenshot(path=str(OUT / "p0-join.png"))
    pg.check("#agree"); pg.click("text=Join the book"); pg.wait_for_selector(".tour"); pg.screenshot(path=str(OUT / "p0-tour-1.png"))
    # the first-run tour: five steps, Back works, nothing scrolls sideways, and it ends in the book
    assert "Step 1 of 5" in pg.inner_text(".tour") and "Welcome to" in pg.inner_text(".tour h1")
    seen = [pg.inner_text(".tour h1")]
    for n in range(2, 6):
        pg.click(".tour button:has-text('Next')"); pg.wait_for_timeout(150); assert ("Step %d of 5" % n) in pg.inner_text(".tour"); seen.append(pg.inner_text(".tour h1"))
        assert not pg.evaluate("document.documentElement.scrollWidth > innerWidth")
    assert len(set(seen)) == 5 and pg.locator(".tour button:has-text('Next')").count() == 0
    pg.screenshot(path=str(OUT / "p0-tour-5.png"))
    pg.click(".tour button:has-text('Back')"); pg.wait_for_timeout(150); assert "Step 4 of 5" in pg.inner_text(".tour")
    pg.click(".tour button:has-text('Next')"); pg.click(".tour button:has-text('Open the book')")
    pg.wait_for_selector(".empty"); assert pg.locator(".tour").count() == 0; pg.screenshot(path=str(OUT / "p0-empty.png"))
    # add a memory with a photo through the UI
    pg.click("text=Add the first memory"); pg.fill("#title", "The canoe tipped at the lake"); pg.select_option("#year", "2009"); pg.select_option("#month", "7"); pg.select_option("#day", "4")
    pg.set_input_files("#pick", [str(PH / "lake.jpg")]); pg.wait_for_selector(".thumbs .t img")
    pg.fill("#story", "Dad swore the canoe could not tip. We were maybe thirty feet from the dock when he stood up to wave at Mom. I still have the hat I lost that day, because a fisherman mailed it back to us in August.")
    pg.screenshot(path=str(OUT / "p0-compose.png"), full_page=True)
    pg.click("text=Add to the book"); pg.wait_for_selector("article.memory h2"); pg.wait_for_function("document.querySelector('.shots img') && document.querySelector('.shots img').naturalWidth > 0")
    sam = json.loads(pg.evaluate("localStorage.getItem('lt.books')"))["list"][0]["auth"]
    canoe = call("GET", "/v1/f/memories", auth=sam)["memories"][0]["id"]

    # the rest of the family, through the API
    call("POST", f"/v1/f/memories/{canoe}/sides", {"body": "For the record, I was waving at a heron, not at your mother. And the canoe was fine until Sam leaned the same way."}, tom)
    call("POST", f"/v1/f/memories/{canoe}/sides", {"body": "I watched the whole thing from the dock with the camera in my hand and was laughing too hard to take the picture. This one is from ten minutes before."}, ellen)
    call("POST", f"/v1/f/memories/{canoe}/sides", {"body": "I was five and I thought Dad was gone forever. He came up holding the cooler."}, lily)
    for a in (ellen, ruth, lily): call("POST", f"/v1/f/memories/{canoe}/heart", auth=a)
    m = memory(lily, "First snowman on Alder Street", 2016, 1, 23, "Sam built the bottom, I did the face, and Dad lent it his scarf and never got it back.", ["snow"])
    call("POST", f"/v1/f/memories/{m}/sides", {"body": "That scarf was a gift from your grandmother. I am still waiting."}, tom); call("POST", f"/v1/f/memories/{m}/heart", auth=ruth)
    m = memory(ellen, "Ruth turns 80", 2024, 3, 9, "We told her it was a quiet dinner. Forty people were hiding in the garage.", ["birthday", "kitchen"])
    call("POST", f"/v1/f/memories/{m}/sides", {"body": "I knew. Nobody in this family can keep a secret, and Tom parked the cars on the lawn."}, ruth)
    for a in (tom, lily, ruth): call("POST", f"/v1/f/memories/{m}/heart", auth=a)
    memory(tom, "Hatteras, the year of the jellyfish", 2009, 8, None, "Seven days, one umbrella, and Lily refusing to go past her ankles.", ["beach"])
    memory(lily, "Sunday pancakes", 2016, None, None, "Every Sunday the kitchen smelled like burnt butter and Dad sang the same two lines of the same song. I did not know that was the good part until I moved out.")
    m = memory(ruth, "Moving into Elm Street", 1978, 6, 12, "Your grandfather carried me over the threshold and then went straight back out for the lamp, because he did not trust the movers with it. We painted the kitchen yellow that same week.", ["house"])
    call("POST", f"/v1/f/memories/{m}/sides", {"body": "I learned to ride a bike on that driveway. The dent in the garage door is mine."}, ellen); call("POST", f"/v1/f/memories/{m}/heart", auth=ellen); call("POST", f"/v1/f/memories/{m}/heart", auth=lily)
    memory(ruth, "The yellow kitchen", 1978, None, None, "", ["kitchen"])
    call("POST", "/v1/f/question/answer", {"body": "Elm Street. Floor wax, and whatever your grandfather was burning on the stove."}, ruth)
    call("POST", "/v1/f/question/answer", {"body": "The apartment over the hardware store. It smelled like sawdust and coffee, and I thought every home did."}, tom)

    # bulletin boards, through the API
    b1 = call("POST", "/v1/f/boards", {"title": "Every time we ended up in the water"}, lily)["id"]
    pin(tom, b1, "lake", "The canoe. I maintain it was the heron."); pin(ellen, b1, "beach", "Hatteras, before the jellyfish"); pin(ruth, b1, None, "Your grandfather and the dock at Lake Erie, 1961. No photo survives, thank goodness.")
    b2 = call("POST", "/v1/f/boards", {"title": "Ruth's kitchen, through the years"}, ellen)["id"]
    k = pin(ruth, b2, "kitchen", "The yellow one, 1978")["id"]
    for a in (ellen, lily, tom, sam): call("POST", f"/v1/f/pins/{k}/heart", auth=a)
    pin(ellen, b2, "birthday", "Eighty candles"); pin(lily, b2, "house", "Where the kitchen was"); pin(tom, b2, None, "Still the only place I have ever liked brussels sprouts.")
    b3 = call("POST", "/v1/f/boards", {"title": "Things Dad says every single Thanksgiving"}, lily)["id"]
    pin(lily, b3, None, "Who wants to see how a real turkey is carved?"); pin(ellen, b3, None, "This is the best one yet. Every year."); pin(tom, b3, None, "I say it because it is true.")
    call("POST", f"/v1/f/boards/{b3}/done", auth=lily)

    def shot(page, name, full=False):
        page.wait_for_timeout(300)
        if full:
            page.evaluate("async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise(r => setTimeout(r, 80)); } scrollTo(0, 0); }")
        page.wait_for_function("[...document.querySelectorAll('img[data-photo]')].filter(i => i.getBoundingClientRect().top < innerHeight * (%s)).every(i => i.naturalWidth > 0)" % ("50" if full else "1.2"), timeout=15000)
        page.screenshot(path=str(OUT / name), full_page=full)
    # phone
    pg.goto(APP); pg.wait_for_selector(".print"); shot(pg, "p1-book.png"); shot(pg, "p1-book-full.png", True)
    pg.click("text=The canoe tipped at the lake"); pg.wait_for_selector("article.memory .side"); shot(pg, "p2-memory.png"); shot(pg, "p2-memory-full.png", True)
    pg.click("text=Heart this"); pg.wait_for_selector("text=Hearted")
    pg.click("text=Add your side"); pg.wait_for_selector("#sideText"); pg.fill("#sideText", "I did not lean."); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "p2-side-sheet.png")); pg.click("text=Add my side"); pg.wait_for_selector("text=I did not lean.")
    pg.click(".tabs >> text=This week"); pg.wait_for_selector(".ask h2"); pg.wait_for_selector(".favgrid .print"); shot(pg, "p3-week.png")
    assert pg.locator(".favgrid .print").count() == 1 and "The yellow one, 1978" in pg.inner_text(".favgrid") and "Favorite of this week, this month and this year" in pg.inner_text(".favgrid")
    pg.click(".favgrid .print >> nth=0"); pg.wait_for_selector(".pins .pin"); pg.click("text=Back"); pg.wait_for_selector(".ask h2")
    pg.fill("#answer", "The house on Alder Street. Cut grass and the garage."); pg.click("text=Share my answer"); pg.wait_for_selector("text=Save my answer"); shot(pg, "p3-week-answered.png", True)
    pg.click(".tabs >> text=Family"); pg.wait_for_selector(".people"); shot(pg, "p4-family.png", True)
    # boards on the phone: browse, start one, pin a photo through the UI, mark it complete
    pg.click(".tabs >> text=Boards"); pg.wait_for_selector(".bcard"); pg.wait_for_timeout(2900); shot(pg, "p8-boards.png")
    pg.click("text=Ruth's kitchen, through the years"); pg.wait_for_selector(".pins .pin")
    assert pg.get_attribute(".pin .hrt >> nth=1", "aria-pressed") == "false"; pg.click(".pin .hrt >> nth=1"); pg.wait_for_selector(".pin:nth-child(2) .hrt[aria-pressed='true']")
    shot(pg, "p8-board.png"); shot(pg, "p8-board-full.png", True)
    pg.click(".pin .shot >> nth=0"); pg.wait_for_function("document.querySelector('#sheet img') && document.querySelector('#sheet img').naturalWidth > 0"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "p8-pin-view.png")); pg.click("#sheet >> text=Close")
    # this board was started by someone else, so Sam can pin to it but cannot mark it complete
    assert pg.locator("text=Mark complete").count() == 0 and pg.locator("text=so only they can mark it complete").count() == 1 and pg.locator("text=Pin something").count() == 1
    pg.click("text=Back"); pg.wait_for_selector(".bcard"); pg.click("text=Start a board"); pg.wait_for_selector("#boardTitle"); pg.fill("#boardTitle", "Snow days on Alder Street"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "p8-board-new.png"))
    pg.click("text=Start the board"); pg.wait_for_selector("text=Nothing is pinned yet."); pg.click("text=Pin something"); pg.wait_for_selector("#pinCaption")
    pg.click("text=Pin it"); pg.wait_for_selector("#sheet .problem")
    pg.set_input_files("#pickOne", [str(PH / "snow.jpg")]); pg.wait_for_selector("#sheet img[src^='blob:']"); pg.fill("#pinCaption", "January 2016. The scarf never came back."); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "p8-pin-sheet.png"))
    pg.click("text=Pin it"); pg.wait_for_selector(".pins .pin"); assert pg.locator(".pins .pin").count() == 1
    pg.click("text=Mark complete"); pg.wait_for_selector("#sheet >> text=Not yet"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "p8-complete-sheet.png")); pg.click("#sheet >> text=Mark complete")
    pg.wait_for_selector("text=Reopen this board"); assert pg.locator("text=Pin something").count() == 0
    pg.click("text=Back"); pg.wait_for_selector("text=Completed boards (2)"); pg.click("text=Completed boards (2)"); pg.wait_for_selector(".bcard"); shot(pg, "p8-boards-done.png")
    pg.click("text=Snow days on Alder Street"); pg.wait_for_selector("text=Reopen this board"); pg.click("text=Reopen this board"); pg.wait_for_selector("text=Pin something")
    pg.route("**/v1/**", lambda r: r.abort()); pg.click(".tabs >> text=This week"); pg.wait_for_selector(".problem"); assert pg.locator("button:has-text('Try again')").count() == 1
    pg.wait_for_timeout(300); pg.screenshot(path=str(OUT / "p9-offline.png")); pg.unroute("**/v1/**"); pg.click("button:has-text('Try again')"); pg.wait_for_selector(".ask h2")
    pg.click(".tabs >> text=Family"); pg.wait_for_selector(".people")
    pg.click("text=Largest"); pg.click(".tabs >> text=Book"); pg.wait_for_selector(".print"); shot(pg, "p5-book-largest.png")
    pg.click(".tabs >> text=Family"); pg.click("text=Standard")
    # report and delete flows on the phone
    pg.click(".tabs >> text=Book"); pg.click("text=Ruth turns 80"); pg.wait_for_selector("article.memory"); pg.click("text=More"); pg.wait_for_selector("text=Report this memory"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "p6-more.png"))
    pg.click("text=Report this memory"); pg.wait_for_selector("#reason"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "p6-report.png")); pg.click("text=Send report"); pg.wait_for_selector(".print")
    assert pg.locator("text=Ruth turns 80").count() == 0, "reported memory should be hidden for the reporter"
    ctx.close()
    # tablet, as the organizer (sees the report to review)
    ctx = b.new_context(viewport={"width": 1032, "height": 1376}, device_scale_factor=2, has_touch=True)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(APP); pg.evaluate("(a) => localStorage.setItem('lt.creds', JSON.stringify({auth: a}))", ellen); pg.goto(APP)
    pg.wait_for_selector(".print"); shot(pg, "t1-book.png")
    pg.click("text=Moving into Elm Street"); pg.wait_for_selector("article.memory .side"); shot(pg, "t2-memory.png")
    pg.click(".rail button.nav:has-text(\"This week\")"); pg.wait_for_selector(".ask h2"); shot(pg, "t3-week.png")
    pg.click(".rail button.nav:has-text(\"Boards\")"); pg.wait_for_selector(".bcard"); shot(pg, "t7-boards.png")
    pg.click("text=Every time we ended up in the water"); pg.wait_for_selector(".pins .pin"); shot(pg, "t7-board.png"); pg.click(".rail-back >> text=Back")
    pg.click(".rail button.nav:has-text(\"Family\")"); pg.wait_for_selector("text=Reports to review"); shot(pg, "t4-family.png")
    pg.click("text=Review now"); pg.wait_for_selector("text=Keep it"); shot(pg, "t5-reports.png"); pg.click("text=Keep it"); pg.wait_for_selector("text=Nothing to review")
    pg.click(".rail >> text=Add a memory"); pg.wait_for_selector("#title"); shot(pg, "t6-compose.png")
    ctx.close()
    for name, size in (("air-portrait", {"width": 820, "height": 1180}), ("air-landscape", {"width": 1180, "height": 820})):
        ctx = b.new_context(viewport=size, device_scale_factor=2, has_touch=True)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(APP); pg.evaluate("(a) => localStorage.setItem('lt.creds', JSON.stringify({auth: a}))", ellen); pg.goto(APP)
        pg.wait_for_selector(".print"); shot(pg, f"t8-{name}-book.png")
        pg.click(".rail button.nav:has-text(\"Boards\")"); pg.wait_for_selector(".bcard"); pg.click("text=Ruth's kitchen, through the years"); pg.wait_for_selector(".pins .pin"); shot(pg, f"t8-{name}-board.png")
        pg.click("text=Pin something"); pg.wait_for_selector("#pinCaption"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / f"t8-{name}-sheet.png"))
        wide = pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1"); assert not wide, name + " scrolls sideways"
        ctx.close()
    # more than one book, on the phone. Sam's sign-in arrives the way a 1.0 install left it, under "lt.creds".
    ctx = b.new_context(viewport={"width": 430, "height": 932}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    books = lambda: json.loads(pg.evaluate("localStorage.getItem('lt.books')"))
    pg.goto(APP); pg.evaluate("(a) => localStorage.setItem('lt.creds', JSON.stringify({auth: a}))", sam); pg.goto(APP); pg.wait_for_selector(".print")
    assert pg.evaluate("localStorage.getItem('lt.creds')") is None and books()["list"][0]["auth"] == sam, "a 1.0 sign-in should carry over"
    pg.click(".top .switch"); pg.wait_for_selector("text=Your books"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "m1-books-one.png"))
    pg.click("text=Start a new book"); pg.wait_for_selector("#familyName"); assert pg.input_value("#name") == "Sam"
    pg.fill("#familyName", "The Lake House Crew"); pg.check("#agree"); pg.screenshot(path=str(OUT / "m2-start-another.png"))
    pg.click("text=Start the book"); pg.wait_for_selector(".tour"); assert "The Lake House Crew" in pg.inner_text(".tour h1")
    pg.click(".tour >> text=Skip"); pg.wait_for_selector(".empty"); assert len(books()["list"]) == 2
    # a friend's book, joined with its code
    poker = call("POST", "/v1/families", {"familyName": "Thursday Poker", "name": "Tom", "agreed": True})["auth"]
    pcode = call("GET", "/v1/f/state", auth=poker)["family"]["code"]
    memory(poker, "The night Tom lost to a pair of twos", 2024, 3, 14, "Nobody has let him forget it.", ["birthday"])
    pg.click(".top .switch"); pg.click("text=Join another book"); pg.wait_for_selector("#code"); pg.fill("#code", pcode); pg.check("#agree"); pg.screenshot(path=str(OUT / "m3-join-another.png"))
    pg.click("text=Join the book"); pg.wait_for_selector(".tour"); pg.click(".tour >> text=Skip"); pg.wait_for_selector("text=The night Tom lost"); assert len(books()["list"]) == 3
    assert pg.locator("text=The canoe tipped").count() == 0, "one book must not show another book's memories"
    # the same book twice is refused, and Back returns to the book that was open
    pg.click(".top .switch"); pg.click("text=Join another book"); pg.wait_for_selector("#code"); pg.fill("#code", code); pg.check("#agree"); pg.click("text=Join the book")
    pg.wait_for_selector(".problem"); assert "already in this book" in pg.inner_text(".problem"); pg.click("text=Back to Thursday Poker"); pg.wait_for_selector("text=The night Tom lost")
    # switch books, and the choice survives closing the app
    pg.click(".top .switch"); pg.wait_for_selector(".bookrow"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "m4-books-three.png"))
    assert not pg.evaluate("document.documentElement.scrollWidth > innerWidth")
    pg.click(".bookrow:has-text('The Hartwell Family')"); pg.wait_for_selector("text=The canoe tipped"); assert "Hartwell" in pg.inner_text(".top .switch")
    assert pg.locator("text=The night Tom lost").count() == 0
    pg.reload(); pg.wait_for_selector("text=The canoe tipped"); assert "Hartwell" in pg.inner_text(".top .switch")
    pg.click(".tabs >> text=Family"); pg.wait_for_selector(".card >> text=Your books"); pg.locator(".card:has-text('Your books')").scroll_into_view_if_needed(); pg.wait_for_timeout(200); pg.screenshot(path=str(OUT / "m5-family-books.png"))
    # leaving one book keeps the others
    pg.click(".card .bookrow:has-text('The Lake House Crew')"); pg.wait_for_selector(".empty"); pg.click(".tabs >> text=Family"); pg.click("text=Delete my account in this book")
    pg.wait_for_selector("text=Your other books are not touched"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "m6-delete-one.png"))
    pg.click("text=Delete my account and everything I added"); pg.wait_for_selector(".print"); left = books()["list"]
    assert len(left) == 2 and all(x["name"] != "The Lake House Crew" for x in left), "only the deleted book should go"
    assert call("GET", "/v1/f/state", auth=sam)["me"]["name"] == "Sam", "the other books must still work"
    ctx.close()
    # the same list on a tablet, from the name at the top of the rail
    ctx = b.new_context(viewport={"width": 1032, "height": 1376}, device_scale_factor=2, has_touch=True)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(APP); pg.evaluate("(a) => localStorage.setItem('lt.creds', JSON.stringify({auth: a}))", ellen); pg.goto(APP); pg.wait_for_selector(".print")
    pg.click(".rail .switch"); pg.wait_for_selector("text=Your books"); pg.wait_for_timeout(350); shot(pg, "t9-books.png"); ctx.close()
    # invite links: a new phone lands on the join screen for that book, with the code filled in
    ctx = b.new_context(viewport={"width": 430, "height": 932}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(APP + "#join=" + code[:3] + "-" + code[3:6] + "-" + code[6:]); pg.wait_for_selector("h2:has-text('Join The Hartwell Family')")
    assert pg.input_value("#code").replace("-", "") == code and "people are in it" in pg.inner_text(".main"); pg.screenshot(path=str(OUT / "m7-invite-link.png"))
    pg.fill("#name", "Nora"); pg.check("#agree"); pg.click("text=Join the book"); pg.wait_for_selector(".tour"); pg.click(".tour >> text=Skip"); pg.wait_for_selector(".print"); pg.close()
    # someone who already has the app: the link offers the new book, name filled in, other book untouched
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(APP + "#join=" + pcode); pg.wait_for_selector("h2:has-text('Join Thursday Poker')"); assert pg.input_value("#name") == "Nora"; pg.screenshot(path=str(OUT / "m8-invite-link-second-book.png"))
    pg.check("#agree"); pg.click("text=Join the book"); pg.wait_for_selector(".tour"); pg.click(".tour >> text=Skip"); pg.wait_for_selector("text=The night Tom lost")
    assert len(json.loads(pg.evaluate("localStorage.getItem('lt.books')"))["list"]) == 2; pg.close()
    # a link to a book this phone already has just opens that book
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(APP + "#join=" + code); pg.wait_for_selector("#toast:has-text('already in The Hartwell Family')"); pg.wait_for_selector(".print"); assert "Hartwell" in pg.inner_text(".top .switch") and pg.locator("#code").count() == 0
    # a bad link says so and leaves the code box for a retype
    pg.close(); pg = ctx.new_page(); pg.goto(APP + "#join=ZZZZZZZZZ"); pg.wait_for_selector(".problem"); assert "does not match" in pg.inner_text(".problem"); pg.click("text=Back to"); pg.wait_for_selector(".print")
    # the invite page itself
    pg.close(); pg = ctx.new_page(); pg.goto(API + "/j#" + code[:3] + "-" + code[3:6] + "-" + code[6:]); pg.wait_for_selector("#code"); assert pg.inner_text("#code").replace("-", "") == code
    assert pg.get_attribute("#open", "href") == "familyline://join/" + code and "apps.apple.com" in pg.get_attribute("a.sun", "href"); pg.screenshot(path=str(OUT / "m9-invite-page.png"), full_page=True)
    ctx.close()
    # delete account from the phone (Sam), keeping nothing
    ctx = b.new_context(viewport={"width": 430, "height": 932}, device_scale_factor=2, is_mobile=True)
    pg = ctx.new_page(); pg.goto(APP); pg.evaluate("(a) => localStorage.setItem('lt.creds', JSON.stringify({auth: a}))", sam); pg.goto(APP)
    pg.wait_for_selector(".print"); pg.click(".tabs >> text=Family"); pg.click("text=Delete my account"); pg.wait_for_selector("text=Delete my account and everything I added"); pg.wait_for_timeout(350); pg.screenshot(path=str(OUT / "p7-delete.png"))
    pg.click("text=Delete my account and everything I added"); pg.wait_for_selector(".welcome")
    left = call("GET", "/v1/f/memories", auth=ellen)["memories"]
    assert not any(x["title"].startswith("The canoe") for x in left), "Sam's memory should be deleted with the account"
    ctx.close(); b.close()
print("browser errors:", errors or "none"); print("shots:", len(list(OUT.glob("*.png"))))
