import sys
from pathlib import Path
import json, hashlib

exec(Path("speech.py").read_text().split("while True:")[0])
rows = json.load(open("device/handstand.json"))
folder = root / "media" / "handstand"
for r in rows:
    for i, lang in enumerate(("en", "ar")):
        text = r["say"].split("|")[i]
        speak("handstand", text, lang)
        r[lang] = lang + "-" + hashlib.sha256(text.encode()).hexdigest()[:12] + ".mp3"
(folder / "ios.json").write_text(json.dumps(rows, ensure_ascii=False))
