"""Takes the App Store screenshots from the real app, using the fictional Hartwell family and drawn pictures.
Needs a fresh local server and the app served locally:
  (cd server && npx wrangler dev --port 8787 --var DEMO_QUESTION:0 --persist-to /tmp/lt-shots) &
  python3 -m http.server 8788 --directory app &
  python3 tools/sample_photos.py /tmp/lt/photos
  SEED_AUTH_OUT=/tmp/lt/auth.json python3 tools/seed_demo.py http://127.0.0.1:8787
  python3 tools/store_shots.py /tmp/lt/auth.json
Writes store/app-store/*.png (iPhone 6.9 inch, iPad 13 inch) and store/app-store/iphone-6.3/*.png."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "store/app-store"; SMALL = OUT / "iphone-6.3"; SMALL.mkdir(parents=True, exist_ok=True)
APP = "http://localhost:8788/index.html?api=http://127.0.0.1:8787"
A = json.loads(pathlib.Path(sys.argv[1]).read_text())

def page(b, w, h, scale, who=None):
    ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=scale)
    pg = ctx.new_page(); pg.goto(APP)
    if who:
        pg.evaluate("(a) => localStorage.setItem('lt.creds', JSON.stringify({auth: a}))", A[who]); pg.goto(APP); pg.wait_for_selector(".print")
    pg.wait_for_timeout(900)
    return pg
def settle(pg):
    pg.wait_for_function("[...document.querySelectorAll('img[data-photo]')].filter(i => { const r = i.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }).every(i => i.naturalWidth > 0)", timeout=15000)
    pg.wait_for_timeout(500)
def shot(pg, name): settle(pg); pg.screenshot(path=str(OUT / (name + ".png")))
def tab(pg, label):
    sel = ".tabs button:has-text('%s')" % label if pg.locator(".tabs").is_visible() else ".rail button.nav:has-text('%s')" % label
    pg.click(sel); pg.wait_for_timeout(900)

with sync_playwright() as p:
    b = p.chromium.launch()
    # iPhone 6.9 inch: 440 x 956 points at 3x = 1320 x 2868
    pg = page(b, 440, 956, 3, "sam"); shot(pg, "iphone-1-book")
    pg.click(".print:has-text('The canoe tipped at the lake')"); pg.wait_for_selector("article.memory"); shot(pg, "iphone-2-memory")
    pg.click("button[data-act=side-add]"); pg.fill("#sideText", "I did not lean."); pg.wait_for_timeout(400); shot(pg, "iphone-6-your-side")
    pg = page(b, 440, 956, 3, "ellen"); tab(pg, "Boards"); pg.wait_for_selector(".bcard"); shot(pg, "iphone-5-boards")
    pg.click(".bcard:has-text('kitchen')"); pg.wait_for_selector(".pin"); shot(pg, "iphone-3-board")
    pg = page(b, 440, 956, 3, "lily"); tab(pg, "This week"); pg.wait_for_selector(".ask"); shot(pg, "iphone-4-week")
    tab(pg, "Family"); pg.click(".people .person:has-text('Ellen')"); pg.wait_for_selector(".photogrid"); shot(pg, "iphone-8-person")
    pg = page(b, 440, 956, 3); pg.wait_for_selector(".welcome"); shot(pg, "iphone-7-welcome")
    # iPad 13 inch: 1032 x 1376 points at 2x = 2064 x 2752
    pg = page(b, 1032, 1376, 2, "ellen"); shot(pg, "ipad-1-book")
    pg.click(".print:has-text('Moving into Elm Street')"); pg.wait_for_selector("article.memory"); shot(pg, "ipad-2-memory")
    pg = page(b, 1032, 1376, 2, "lily"); tab(pg, "Boards"); pg.click(".bcard:has-text('in the water')"); pg.wait_for_selector(".pin"); shot(pg, "ipad-3-board")
    tab(pg, "This week"); pg.wait_for_selector(".ask"); shot(pg, "ipad-4-week")
    pg.click(".rail .btn.sun"); pg.wait_for_selector("#title"); shot(pg, "ipad-5-add")
    b.close()
for f in sorted(OUT.glob("iphone-*.png")):  # App Store Connect's iPhone slot takes 1206 x 2622
    im = Image.open(f).convert("RGB"); im.save(f)
    w, h = im.size; nw = round(w * 2622 / h); r = im.resize((nw, 2622), Image.LANCZOS); x = (nw - 1206) // 2
    r.crop((x, 0, x + 1206, 2622)).save(SMALL / f.name)
for f in sorted(OUT.glob("ipad-*.png")): Image.open(f).convert("RGB").save(f)
print("screenshots ready:", len(list(OUT.glob('*.png'))), "+", len(list(SMALL.glob('*.png'))))
