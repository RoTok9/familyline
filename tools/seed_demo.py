"""Creates the sample family App Review can join, on a live or local server, and prints its invite code.
Usage: python3 tools/sample_photos.py /tmp/lt/photos && python3 tools/seed_demo.py https://familyline.tokarskirj.workers.dev
Everything in it is fictional and the pictures are drawings. Put the printed code into the App Review notes."""
import hashlib, io, json, sys, pathlib, urllib.request, urllib.parse
from PIL import Image
API = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787").rstrip("/")
PH = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else "/tmp/lt/photos")
def call(method, path, body=None, auth=None, raw=None, headers=None):
    h = dict(headers or {})
    if auth: h["authorization"] = "Bearer " + auth
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    if body is not None and raw is None: h["content-type"] = "application/json"
    try:
        with urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers=h)) as r: return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e: raise SystemExit(f"{method} {path} -> {e.code} {e.read()[:200]}")
def jpeg(name):
    im = Image.open(PH / f"{name}.jpg").convert("RGB")
    def enc(side, q):
        c = im.copy(); c.thumbnail((side, side)); b = io.BytesIO(); c.save(b, "JPEG", quality=q); return b.getvalue(), c.size
    full, (w, h) = enc(1800, 84); thumb, _ = enc(560, 74)
    return thumb + full, {"content-type": "application/octet-stream", "x-thumb-bytes": str(len(thumb)), "x-photo-w": str(w), "x-photo-h": str(h), "x-sha256": hashlib.sha256(thumb + full).hexdigest()}
def memory(auth, title, year, month=None, day=None, story="", photos=()):
    m = call("POST", "/v1/f/memories", {"title": title, "year": year, "month": month, "day": day, "story": story}, auth)
    for p in photos:
        body, head = jpeg(p); call("POST", f"/v1/f/memories/{m['id']}/photos", auth=auth, raw=body, headers=head)
    return m["id"]
def pin(auth, board, name=None, caption=""):
    if not name: return call("POST", f"/v1/f/boards/{board}/pins", {"caption": caption}, auth)["id"]
    body, head = jpeg(name); head["x-caption"] = urllib.parse.quote(caption)
    return call("POST", f"/v1/f/boards/{board}/pins", auth=auth, raw=body, headers=head)["id"]

ellen = call("POST", "/v1/families", {"familyName": "The Hartwell Family", "name": "Ellen", "agreed": True})["auth"]
code = call("GET", "/v1/f/state", auth=ellen)["family"]["code"]
tom, ruth, lily, sam = (call("POST", "/v1/join", {"code": code, "name": n, "agreed": True})["auth"] for n in ("Tom", "Grandma Ruth", "Lily", "Sam"))
canoe = memory(sam, "The canoe tipped at the lake", 2009, 7, 4, "Dad swore the canoe could not tip. We were maybe thirty feet from the dock when he stood up to wave at Mom. I still have the hat I lost that day, because a fisherman mailed it back to us in August.", ["lake"])
call("POST", f"/v1/f/memories/{canoe}/sides", {"body": "For the record, I was waving at a heron, not at your mother. And the canoe was fine until Sam leaned the same way."}, tom)
call("POST", f"/v1/f/memories/{canoe}/sides", {"body": "I watched the whole thing from the dock with the camera in my hand and was laughing too hard to take the picture. This one is from ten minutes before."}, ellen)
call("POST", f"/v1/f/memories/{canoe}/sides", {"body": "I was five and I thought Dad was gone forever. He came up holding the cooler."}, lily)
for a in (ellen, ruth, lily): call("POST", f"/v1/f/memories/{canoe}/heart", auth=a)
m = memory(lily, "First snowman on Alder Street", 2016, 1, 23, "Sam built the bottom, I did the face, and Dad lent it his scarf and never got it back.", ["snow"])
call("POST", f"/v1/f/memories/{m}/sides", {"body": "That scarf was a gift from your grandmother. I am still waiting."}, tom)
m = memory(ellen, "Ruth turns 80", 2024, 3, 9, "We told her it was a quiet dinner. Forty people were hiding in the garage.", ["birthday", "kitchen"])
call("POST", f"/v1/f/memories/{m}/sides", {"body": "I knew. Nobody in this family can keep a secret, and Tom parked the cars on the lawn."}, ruth)
for a in (tom, lily, ruth): call("POST", f"/v1/f/memories/{m}/heart", auth=a)
memory(tom, "Hatteras, the year of the jellyfish", 2009, 8, None, "Seven days, one umbrella, and Lily refusing to go past her ankles.", ["beach"])
memory(lily, "Sunday pancakes", 2016, None, None, "Every Sunday the kitchen smelled like burnt butter and Dad sang the same two lines of the same song. I did not know that was the good part until I moved out.")
m = memory(ruth, "Moving into Elm Street", 1978, 6, 12, "Your grandfather carried me over the threshold and then went straight back out for the lamp, because he did not trust the movers with it. We painted the kitchen yellow that same week.", ["house"])
call("POST", f"/v1/f/memories/{m}/sides", {"body": "I learned to ride a bike on that driveway. The dent in the garage door is mine."}, ellen)
# These two answers were written for the "first home" question. Post them only when that is this family's question this week.
if call("GET", "/v1/f/question", auth=ellen)["text"].startswith("What is the first home you remember"):
    call("POST", "/v1/f/question/answer", {"body": "Elm Street. Floor wax, and whatever your grandfather was burning on the stove."}, ruth)
    call("POST", "/v1/f/question/answer", {"body": "The apartment over the hardware store. It smelled like sawdust and coffee, and I thought every home did."}, tom)
b1 = call("POST", "/v1/f/boards", {"title": "Every time we ended up in the water"}, lily)["id"]
pin(tom, b1, "lake", "The canoe. I maintain it was the heron."); pin(ellen, b1, "beach", "Hatteras, before the jellyfish"); pin(ruth, b1, None, "Your grandfather and the dock at Lake Erie, 1961. No photo survives, thank goodness.")
b2 = call("POST", "/v1/f/boards", {"title": "Ruth's kitchen, through the years"}, ellen)["id"]
k = pin(ruth, b2, "kitchen", "The yellow one, 1978")
for a in (ellen, lily, tom, sam): call("POST", f"/v1/f/pins/{k}/heart", auth=a)
pin(ellen, b2, "birthday", "Eighty candles"); pin(lily, b2, "house", "Where the kitchen was"); pin(tom, b2, None, "Still the only place I have ever liked brussels sprouts.")
b3 = call("POST", "/v1/f/boards", {"title": "Things Dad says every single Thanksgiving"}, lily)["id"]
pin(lily, b3, None, "Who wants to see how a real turkey is carved?"); pin(ellen, b3, None, "This is the best one yet. Every year."); pin(tom, b3, None, "I say it because it is true.")
call("POST", f"/v1/f/boards/{b3}/done", auth=ellen)
import os
if os.environ.get("SEED_AUTH_OUT"):  # for tools/store_shots.py on a local server only; never point this at the live family
    pathlib.Path(os.environ["SEED_AUTH_OUT"]).write_text(json.dumps({"code": code, "ellen": ellen, "tom": tom, "ruth": ruth, "lily": lily, "sam": sam}))
print("Sample family ready on", API)
print("Invite code for App Review:", code[:3] + "-" + code[3:6] + "-" + code[6:])
