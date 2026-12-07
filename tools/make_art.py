"""Builds the app icon and launch image from SVG. Run after changing the name or colors."""
import pathlib, base64
from playwright.sync_api import sync_playwright
from PIL import Image
root = pathlib.Path(__file__).resolve().parent.parent
font = base64.b64encode((root / "app/fonts/young-serif-latin-400-normal.woff2").read_bytes()).decode()
icon = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><rect width="1024" height="1024" fill="#1E4B3C"/>
<rect x="0" y="482" width="1024" height="60" fill="#F0A32B"/>
<g fill="#F3F5F0" stroke="#1E4B3C" stroke-width="30"><circle cx="236" cy="512" r="104"/><circle cx="512" cy="512" r="104"/><circle cx="788" cy="512" r="104"/></g></svg>'''
splash = f'''<html><head><style>@font-face{{font-family:YS;src:url(data:font/woff2;base64,{font})}}body{{margin:0;width:2732px;height:2732px;background:#1E4B3C;display:grid;place-items:center}}
div{{text-align:center}}h1{{font:400 280px YS;color:#fff;margin:0;letter-spacing:-2px}}i{{display:block;height:30px;border-radius:15px;background:#F0A32B;margin-top:60px}}</style></head><body><div><h1>Family Line</h1><i></i></div></body></html>'''
ios = root / "mobile/ios/App/App/Assets.xcassets"
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1024, "height": 1024}); pg.set_content(f'<body style="margin:0">{icon}</body>'); pg.screenshot(path=str(root / "store/art/icon-1024.png"))
    pg = b.new_page(viewport={"width": 2732, "height": 2732}); pg.set_content(splash); pg.wait_for_timeout(300); pg.screenshot(path=str(root / "store/art/splash-2732.png"))
    b.close()
Image.open(root / "store/art/icon-1024.png").convert("RGB").save(ios / "AppIcon.appiconset/AppIcon-512@2x.png")   # no alpha channel, as the App Store requires
sp = Image.open(root / "store/art/splash-2732.png").convert("RGB")
for n in ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"): sp.save(ios / "Splash.imageset" / n, optimize=True)
Image.open(root / "store/art/icon-1024.png").convert("RGB").resize((512, 512)).save(root / "site/icon.png")
print("art ready")
