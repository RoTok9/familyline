"""Pre-submission check for the App Store. Run before every build: python3 tools/preflight.py [--live]
It looks for the things Guideline 2.1 (App Completeness) rejections are made of: placeholders, dead buttons,
missing pages, missing permission text, wrong asset sizes, and with --live, a server or website that is not up."""
import json, pathlib, plistlib, re, struct, sys, urllib.request
ROOT = pathlib.Path(__file__).resolve().parent.parent
bad, good = [], []
def check(ok, what): (good if ok else bad).append(what)
def png(path):
    b = path.read_bytes()[:26]; w, h = struct.unpack(">II", b[16:24]); return w, h, b[25]  # colour type 2 = RGB (no alpha)

app = (ROOT / "app/app.js").read_text(); css = (ROOT / "app/app.css").read_text(); cfg = (ROOT / "app/config.js").read_text()
site = {p.name: p.read_text() for p in (ROOT / "site").glob("*.html")}
listing = (ROOT / "store/LISTING.md").read_text()

# 1. nothing unfinished that a reviewer could see
check(not any("SUPPORT_EMAIL" in t for t in site.values()), "support address is set on the website pages (tools/set_support.sh)")
words = re.compile(r"lorem ipsum|coming soon|\bTBD\b|\bTODO\b|\bFIXME\b|example\.com|under construction", re.I)
hits = [n for n, t in {**site, "app.js": app, "config.js": cfg}.items() if words.search(t)]
check(not hits, "no placeholder wording in the app or website" + (": " + ", ".join(hits) if hits else ""))
check("paste the invite code" not in listing and "sample family" in listing.lower(), "App Review notes point the reviewer at the sample family (its code lives in App Store Connect, not in this public repo)")

# 2. every button does something
acts = set(re.findall(r'data-act="([a-z0-9-]+)"', app)); handlers = set(re.findall(r'^\s{4}(?:async )?"?([a-z0-9-]+)"?\(', app[app.index("const ACT = {"):], re.M))
dead = sorted(acts - handlers)
check(len(acts) > 40 and not dead, f"every button in the app has an action ({len(acts)} checked)" + (": missing " + ", ".join(dead) if dead else ""))
pages = set(re.findall(r'data-url="([a-z]+\.html)"', app))
check(pages <= set(site), "every page the app links to exists on the website" + (": missing " + ", ".join(sorted(pages - set(site))) if not pages <= set(site) else ""))

# 3. the iOS project
plist = plistlib.load(open(ROOT / "mobile/ios/App/App/Info.plist", "rb"))
for k in ("NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "UILaunchStoryboardName", "UIApplicationSceneManifest"):
    check(k in plist and (not isinstance(plist[k], str) or len(plist[k]) > 10), "Info.plist has " + k)
check(plist.get("ITSAppUsesNonExemptEncryption") is False, "export compliance flag is set")
check(len(plist.get("UISupportedInterfaceOrientations~ipad", [])) == 4, "iPad supports all four orientations")
proj = (ROOT / "mobile/ios/App/App.xcodeproj/project.pbxproj").read_text()
check((ROOT / "mobile/ios/App/App/PrivacyInfo.xcprivacy").exists() and "PrivacyInfo.xcprivacy in Resources" in proj, "privacy manifest is in the app bundle")
check('TARGETED_DEVICE_FAMILY = "1,2"' in proj, "the app targets iPhone and iPad")
ids = {json.load(open(ROOT / "mobile/capacitor.config.json"))["appId"], *re.findall(r"PRODUCT_BUNDLE_IDENTIFIER = ([\w.]+);", proj), *re.findall(r"bundle_identifier: ([\w.]+)", (ROOT / "codemagic.yaml").read_text()), *re.findall(r"Bundle id: `([\w.]+)`", listing)}
check(len(ids) == 1, "one bundle id everywhere: " + ", ".join(sorted(ids)))
w, h, ct = png(ROOT / "mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")
check((w, h, ct) == (1024, 1024, 2), "app icon is 1024 x 1024 with no transparency")

# 4. the store listing
def field(name, limit):
    m = re.search(name + r" \(\d+ max\):[^`\n]*`([^`]+)`", listing); check(bool(m) and len(m.group(1)) <= limit, f"{name} fits Apple's limit of {limit}")
field("Name", 30); field("Subtitle", 30)
for head, limit in (("Promotional text", 170), ("Keywords", 100)):
    m = re.search(r"## " + head + r"[^\n]*\n\n`([^`]+)`", listing); check(bool(m) and len(m.group(1)) <= limit, f"{head} fits Apple's limit of {limit}")
m = re.search(r"## Description[^\n]*\n\n```\n(.*?)\n```", listing, re.S); check(bool(m) and len(m.group(1)) <= 4000, "Description fits Apple's limit of 4000")
shots = list((ROOT / "store/app-store").glob("*.png"))
check(sum(1 for s in shots if s.name.startswith("iphone") and png(s)[:2] == (1320, 2868)) >= 3, "at least three iPhone 6.9 inch screenshots at 1320 x 2868")
check(sum(1 for s in shots if s.name.startswith("ipad") and png(s)[:2] == (2064, 2752)) >= 3, "at least three iPad 13 inch screenshots at 2064 x 2752")

# 5. with --live: the server and the pages a reviewer will open are really up
if "--live" in sys.argv:
    api = re.search(r'api: "([^"]+)"', cfg).group(1); web = re.search(r'site: "([^"]+)"', cfg).group(1)
    def up(url):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"user-agent": "familyline-preflight"}), timeout=20) as r: return r.status == 200
        except Exception: return False
    check(up(api + "/health"), "server answers at " + api)
    for page in ("index.html", "support.html", "privacy.html", "terms.html"): check(up(web + "/" + page), "website page is live: " + page)

for g in good: print("  ok   ", g)
for b in bad: print("  FIX  ", b)
print(f"\n{len(good)} ok, {len(bad)} to fix" + ("" if "--live" in sys.argv else "  (run with --live once the server and website are deployed)"))
sys.exit(1 if bad else 0)
