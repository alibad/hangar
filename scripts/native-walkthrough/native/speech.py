import hashlib, json, os, subprocess, sys, tempfile, time
from pathlib import Path

root = Path(sys.argv[1])
studio = Path.home() / ".codex/skills/narrate-video/scripts/studio_speech.py"


def speak(key, phrase, lang):
    d = root / "media" / key
    d.mkdir(exist_ok=True, parents=True)
    name = lang + "-" + hashlib.sha256(phrase.encode()).hexdigest()[:12]
    out = d / (name + ".mp3")
    if out.exists():
        return
    print(key, name, flush=True)
    with tempfile.TemporaryDirectory(dir=d) as t:
        f = Path(t) / name
        f.with_suffix(".txt").write_text(phrase)
        subprocess.run(
            [
                "python3",
                studio,
                f.with_suffix(".txt"),
                f.with_suffix(".wav"),
                "--language",
                lang,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-loglevel",
                "error",
                "-i",
                f.with_suffix(".wav"),
                "-af",
                "loudnorm=I=-17:TP=-2:LRA=9",
                "-ar",
                "44100",
                "-b:a",
                "160k",
                f.with_suffix(".mp3"),
            ],
            check=True,
        )
        for file in Path(t).iterdir():
            file.replace(d / file.name)


while True:
    for f in sorted(Path("guides").glob("*.json")):
        try:
            data = json.loads(f.read_text())
            scenes = data["scenes"] + [
                data[p] for p in ("opening", "closing") if p in data
            ]
            for i, l in enumerate(["en", "ar"]):
                for scene in scenes:
                    speak(f.stem, scene["say"].split("|")[i], l)
        except Exception as e:
            print(f.stem, "ERROR", e, flush=True)
    if "--watch" not in sys.argv or (root / "stop-voice").exists():
        break
    time.sleep(4)
