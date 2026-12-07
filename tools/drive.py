"""Drives the real app in a browser against the local server: joins through the UI, adds a memory with a
photo through the UI, fills the rest of a sample family through the API, and takes screenshots.
Usage: python3 drive.py OUTDIR  (needs `wrangler dev` on 8787 and the app served on localhost:8788)"""
import io, json, sys, pathlib, urllib.request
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
    call("POST", f"/v1/f/memories/{mem}/photos", auth=auth, raw=thumb + full, headers={"content-type": "application/octet-stream", "x-thumb-bytes": str(len(thumb)), "x-photo-w": str(w), "x-photo-h": str(h)})
def memory(auth, title, year, month=None, day=None, story="", photos=()):
    m = call("POST", "/v1/f/memories", {"title": title, "year": year, "month": month, "day": day, "story": story}, auth)
    for p in photos: photo(auth, m["id"], p)
    return m["id"]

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
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(APP); pg.wait_for_selector(".welcome"); pg.wait_for_timeout(400); pg.screenshot(path=str(OUT / "p0-welcome.png"))
    # join through the UI, with the terms box left unticked first
    pg.click("text=Join with an invite code"); pg.fill("#code", code[:3] + "-" + code[3:6] + "-" + code[6:]); pg.fill("#name", "Sam")
    pg.click("text=Join the book"); pg.wait_for_selector(".problem"); assert "Tick the box" in pg.inner_text(".problem")
    pg.screenshot(path=str(OUT / "p0-join.png"))
    pg.check("#agree"); pg.click("text=Join the book"); pg.wait_for_selector(".empty"); pg.screenshot(path=str(OUT / "p0-empty.png"))
    # add a memory with a photo through the UI
    pg.click("text=Add the first memory"); pg.fill("#title", "The canoe tipped at the lake"); pg.select_option("#year", "2009"); pg.select_option("#month", "7"); pg.select_option("#day", "4")
    pg.set_input_files("#pick", [str(PH / "lake.jpg")]); pg.wait_for_selector(".thumbs .t img")
    pg.fill("#story", "Dad swore the canoe could not tip. We were maybe thirty feet from the dock when he stood up to wave at Mom. I still have the hat I lost that day, because a fisherman mailed it back to us in August.")
    pg.screenshot(path=str(OUT / "p0-compose.png"), full_page=True)
    pg.click("text=Add to the book"); pg.wait_for_selector("article.memory h2"); pg.wait_for_function("document.querySelector('.shots img') && document.querySelector('.shots img').naturalWidth > 0")
    sam = json.loads(pg.evaluate("localStorage.getItem('lt.creds')"))["auth"]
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
    pg.click(".tabs >> text=This week"); pg.wait_for_selector(".ask h2"); shot(pg, "p3-week.png")
    pg.fill("#answer", "The house on Alder Street. Cut grass and the garage."); pg.click("text=Share my answer"); pg.wait_for_selector("text=Save my answer"); shot(pg, "p3-week-answered.png", True)
    pg.click(".tabs >> text=Family"); pg.wait_for_selector(".people"); shot(pg, "p4-family.png", True)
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
    pg.click(".rail button.nav:has-text(\"Family\")"); pg.wait_for_selector("text=Reports to review"); shot(pg, "t4-family.png")
    pg.click("text=Review now"); pg.wait_for_selector("text=Keep it"); shot(pg, "t5-reports.png"); pg.click("text=Keep it"); pg.wait_for_selector("text=Nothing to review")
    pg.click(".rail >> text=Add a memory"); pg.wait_for_selector("#title"); shot(pg, "t6-compose.png")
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
