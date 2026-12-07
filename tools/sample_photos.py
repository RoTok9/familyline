"""Draws the illustrated sample pictures used for testing and store screenshots.
They are drawings, not real family photos, so nothing personal ships in the repo."""
import sys, pathlib
from playwright.sync_api import sync_playwright
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/lt/photos"); out.mkdir(parents=True, exist_ok=True)
G = '<filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .09 0"/></filter>'
def wrap(body, w=1600, h=1200): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><defs>{G}</defs>{body}<rect width="{w}" height="{h}" filter="url(#g)"/></svg>'
def person(x, y, s, shirt, skin="#E8B48C", hair="#3B2A20"):
    return f'<g transform="translate({x},{y}) scale({s})"><rect x="-34" y="0" width="68" height="110" rx="26" fill="{shirt}"/><circle cx="0" cy="-34" r="30" fill="{skin}"/><path d="M-30,-40 a30,30 0 0 1 60,0 q-30,-22 -60,0z" fill="{hair}"/></g>'
S = {}
S["lake"] = wrap(f'''<rect width="1600" height="1200" fill="#BFE0EA"/><circle cx="1250" cy="230" r="90" fill="#FFE9A8"/>
<path d="M0,520 L260,330 L480,500 L760,280 L1060,500 L1330,360 L1600,520 V700 H0z" fill="#5E8C6A"/><path d="M0,560 L300,440 L640,560 L980,430 L1600,580 V700 H0z" fill="#3F6E55"/>
<rect y="640" width="1600" height="560" fill="#3C86A8"/><path d="M0,720 h1600 M120,800 h500 M900,860 h560 M300,960 h700" stroke="#7FB6CE" stroke-width="10" stroke-linecap="round" opacity=".6"/>
<path d="M470,840 q330,120 680,0 q-40,90 -340,90 t-340,-90z" fill="#B5422C"/><path d="M470,840 q330,60 680,0" stroke="#7A2A1B" stroke-width="12" fill="none"/>
{person(700,740,1.1,"#F2C14E")}{person(900,750,1.0,"#2F5D8A","#D9A074","#6B4A2B")}<path d="M980,700 L1180,930" stroke="#6B4A2B" stroke-width="14" stroke-linecap="round"/>''')
S["house"] = wrap(f'''<rect width="1600" height="1200" fill="#CFE6F2"/><rect y="880" width="1600" height="320" fill="#7FAE6A"/>
<rect x="420" y="470" width="760" height="450" fill="#F1E3C6"/><path d="M360,490 L800,200 L1240,490z" fill="#8C3B2E"/><rect x="730" y="680" width="140" height="240" fill="#2F5D4A"/><circle cx="845" cy="805" r="9" fill="#F2C14E"/>
<rect x="500" y="560" width="150" height="150" fill="#A9D3E6" stroke="#fff" stroke-width="14"/><rect x="950" y="560" width="150" height="150" fill="#A9D3E6" stroke="#fff" stroke-width="14"/>
<rect x="1010" y="250" width="70" height="150" fill="#8C3B2E"/><circle cx="230" cy="700" r="150" fill="#3F7A4E"/><rect x="212" y="800" width="36" height="140" fill="#6B4A2B"/>
<rect x="1290" y="720" width="190" height="130" rx="20" fill="#C9772E"/><rect x="1270" y="800" width="230" height="70" rx="20" fill="#A85F1F"/><circle cx="1320" cy="880" r="34" fill="#222"/><circle cx="1450" cy="880" r="34" fill="#222"/>
{person(640,810,.9,"#C94F6D","#E8B48C","#C9A227")}{person(560,830,.7,"#2F5D8A")}''')
S["kitchen"] = wrap(f'''<rect width="1600" height="1200" fill="#F4D58D"/><rect y="820" width="1600" height="380" fill="#B9855A"/>
<rect x="150" y="150" width="380" height="300" fill="#BFE0EA" stroke="#fff" stroke-width="22"/><path d="M340,150 v300 M150,300 h380" stroke="#fff" stroke-width="14"/>
<rect x="760" y="130" width="660" height="230" fill="#E9F0E4"/><rect x="800" y="170" width="120" height="150" fill="#C94F6D"/><rect x="950" y="170" width="120" height="150" fill="#2F5D8A"/><rect x="1100" y="170" width="120" height="150" fill="#5E8C6A"/><rect x="1250" y="170" width="120" height="150" fill="#F2A65A"/>
<rect x="250" y="700" width="1100" height="60" rx="14" fill="#7A4E2D"/><rect x="330" y="760" width="40" height="300" fill="#5E3B20"/><rect x="1230" y="760" width="40" height="300" fill="#5E3B20"/>
<ellipse cx="800" cy="690" rx="190" ry="34" fill="#fff"/><path d="M640,680 q160,-190 320,0z" fill="#D98B3A"/><path d="M700,640 q100,-70 200,0" stroke="#A85F1F" stroke-width="10" fill="none"/>
<circle cx="480" cy="690" r="50" fill="#fff"/><circle cx="1120" cy="690" r="50" fill="#fff"/>{person(480,560,1.0,"#3F6E55","#D9A074","#DADADA")}{person(1120,560,1.0,"#B5422C")}''')
S["snow"] = wrap(f'''<rect width="1600" height="1200" fill="#DCE9F2"/><rect y="760" width="1600" height="440" fill="#fff"/><path d="M0,790 q400,-90 800,0 t800,0 V900 H0z" fill="#F3F8FB"/>
<g fill="#2F5D4A"><path d="M250,790 l110,-330 l110,330z"/><path d="M1180,800 l130,-400 l130,400z"/><path d="M1380,810 l90,-270 l90,270z"/></g>
<circle cx="800" cy="840" r="130" fill="#fff" stroke="#C9D9E4" stroke-width="8"/><circle cx="800" cy="650" r="95" fill="#fff" stroke="#C9D9E4" stroke-width="8"/><circle cx="800" cy="510" r="66" fill="#fff" stroke="#C9D9E4" stroke-width="8"/>
<circle cx="778" cy="498" r="8"/><circle cx="822" cy="498" r="8"/><path d="M800,515 l60,14 l-60,10z" fill="#F2A65A"/><rect x="745" y="430" width="110" height="26" fill="#222"/><rect x="765" y="370" width="70" height="66" fill="#222"/>
<path d="M705,640 l-150,-80 M895,640 l150,-80" stroke="#6B4A2B" stroke-width="12" stroke-linecap="round"/><path d="M735,575 h130 v34 h-130z" fill="#B5422C"/>
{person(480,820,1.0,"#C94F6D","#E8B48C","#3B2A20")}{person(1090,840,.8,"#F2C14E","#D9A074","#6B4A2B")}
<g fill="#fff">{''.join(f'<circle cx="{(i*197)%1600}" cy="{(i*131)%740}" r="{6+(i%3)*3}"/>' for i in range(60))}</g>''')
S["beach"] = wrap(f'''<rect width="1600" height="1200" fill="#9ED8EC"/><circle cx="330" cy="240" r="110" fill="#FFF3B0"/><rect y="560" width="1600" height="260" fill="#2E8FB3"/><path d="M0,640 h1600 M200,720 h900" stroke="#8FD0E3" stroke-width="12" stroke-linecap="round" opacity=".7"/>
<path d="M0,800 q400,-70 800,0 t800,0 V1200 H0z" fill="#F1DDA8"/>
<path d="M1150,980 L1150,560" stroke="#6B4A2B" stroke-width="16"/><path d="M880,600 q270,-260 540,0 q-135,-50 -270,0 q-135,-50 -270,0z" fill="#C94F6D"/><path d="M1015,575 q135,-130 135,25 M1285,575 q-135,-130 -135,25" stroke="#fff" stroke-width="10" fill="none"/>
<rect x="960" y="1000" width="380" height="50" rx="10" fill="#2F5D8A"/><rect x="430" y="900" width="170" height="140" rx="10" fill="#F2A65A"/><path d="M430,900 l40,-80 h90 l40,80z" fill="#D98B3A"/>
{person(700,860,1.0,"#F2C14E")}{person(840,890,.75,"#3F6E55","#D9A074","#C9A227")}''')
S["birthday"] = wrap(f'''<rect width="1600" height="1200" fill="#3B2F4A"/><g>{''.join(f'<path d="M{80+i*190},0 l70,150 l70,-150z" fill="{c}"/>' for i,c in enumerate(["#F2C14E","#C94F6D","#5EB0C9","#7FAE6A","#F2A65A","#C94F6D","#F2C14E","#5EB0C9"]))}</g>
<rect x="0" y="900" width="1600" height="300" fill="#7A4E2D"/><rect x="540" y="700" width="520" height="210" rx="20" fill="#F7E7D0"/><path d="M540,760 q65,60 130,0 t130,0 t130,0 t130,0 V700 H540z" fill="#C94F6D"/>
{''.join(f'<rect x="{600+i*80}" y="600" width="18" height="100" fill="#5EB0C9"/><path d="M{609+i*80},560 q22,26 0,44 q-22,-18 0,-44z" fill="#FFD166"/>' for i in range(6))}
<circle cx="800" cy="560" r="330" fill="#FFD166" opacity=".10"/>{person(330,760,1.25,"#2F5D8A","#E8B48C","#DADADA")}{person(1270,770,1.2,"#3F6E55","#D9A074","#3B2A20")}{person(1090,820,.8,"#F2A65A","#E8B48C","#C9A227")}''')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1600, "height": 1200})
    for name, svg in S.items():
        pg.set_content(f'<body style="margin:0">{svg}</body>'); pg.screenshot(path=str(out / f"{name}.jpg"), type="jpeg", quality=86)
    b.close()
print(sorted(x.name for x in out.iterdir()))
