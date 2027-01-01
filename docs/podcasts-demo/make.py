# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["pillow", "av<14"]
# ///
"""Makes the sketch's page from one transcribed episode and the shows' feeds: uv run make.py <shows.json>. The page stays on this computer: it holds an episode's words and plays the saved recording."""
import base64, io, json, sys, urllib.request
from datetime import datetime
from pathlib import Path
HERE = Path(__file__).resolve().parent; C = HERE.parents[2] / "spiritual ecology" / "collected"; sys.path.insert(0, str(C / "build")); import spoken
E = "The Case of the Man Who Grew Horns"; shows = json.load(open(sys.argv[1], encoding="utf-8")); ep = json.load(open(C/"audio/episodes.json", encoding="utf-8"))[E]
def art(u):
    from PIL import Image
    im = Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=30).read())).convert("RGB").resize((48, 48)); b = io.BytesIO(); im.save(b, "JPEG", quality=85)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
MINUTES = 9
def sound(path):
    "the first minutes, small enough for a page that holds everything"
    import av
    b = io.BytesIO(); src = av.open(str(path)); out = av.open(b, "w", format="mp3"); st = out.add_stream("libmp3lame", rate=24000); st.bit_rate = 40000; st.layout = "mono"; r = av.AudioResampler("s16p", "mono", 24000)
    for f in src.decode(audio=0):
        if f.time > MINUTES * 60: break
        for g in r.resample(f): out.mux(st.encode(g))
    out.mux(st.encode(None)); out.close(); return "data:audio/mpeg;base64," + base64.b64encode(b.getvalue()).decode()
def length(x):
    n = 0
    for p in str(x).split(":"): n = n*60 + int(p or 0)
    return f"{n//3600} h {n%3600//60} min" if n >= 3600 else f"{n//60} min"
items = sorted((i for s in shows for i in s["items"][:3]), key=lambda i: i["date"], reverse=True)[:12]
d = {"audio": sound(C/"audio"/f"{E}.mp3"),
     "episode": {"show": "The Emerald", "title": ep["title"], "date": datetime.strptime(ep["date"].strip(), "%a, %d %b %Y").strftime("%Y-%m-%d"), "len": length(ep["dur"]), "sum": "One of your spiritual ecology resources, from Story › Telling It Again."},
     "items": [{"show": i["show"], "title": i["title"], "date": i["date"], "len": length(i["dur"]), "sum": i["sum"]} for i in items], "shows": [{"show": s["show"], "eps": s["eps"], "art": art(s["art"])} for s in shows],
     "paras": [s for _, s in spoken.paragraphs(E) if s[-1][-1][2] < MINUTES * 60]}
(HERE/"index.html").write_text((HERE/"page.html").read_text(encoding="utf-8").replace("/*DATA*/null", json.dumps(d, ensure_ascii=False).replace("</", "<\\/")), encoding="utf-8", newline="\n"); print(sum(len(s) for p in d["paras"] for s in p), "words", len(d["paras"]), "paragraphs", d["episode"])
