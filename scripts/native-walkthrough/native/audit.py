"""Cross-check each advertised tour against its actual browser reports, final script, voice clips and renders."""

from pathlib import Path
import json, sys, hashlib, subprocess, urllib.request, os

root = Path(sys.argv[1])
fast = "--fast" in sys.argv
apps = json.load(open("../apps.json"))
catalog = {
    a["id"]: a
    for a in json.load(
        urllib.request.urlopen("http://127.0.0.1:3370/catalog.json", timeout=10)
    )
}
assert set(catalog) == set(apps)
problems = {}
results = {}
summary = {
    "apps": len(apps),
    "roles": 0,
    "passed": 0,
    "chapters": 0,
    "audio": 0,
    "clips": 0,
    "films": 0,
}


def require(ok, msg):
    if not ok:
        problems.setdefault(id, []).append(msg)


def streamcheck(p):
    if fast:
        return True
    try:
        r = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "stream=codec_name,duration,width,height",
                    "-of",
                    "json",
                    p,
                ]
            )
        )
        v, a = r["streams"][:2]
        return (
            v["codec_name"] == "h264"
            and v["width"] == 1360
            and a["codec_name"] == "aac"
            and abs(float(v["duration"]) - float(a["duration"])) < 0.5
            and float(v["duration"]) > 1
        )
    except Exception:
        return False


for id, app in apps.items():
    g = json.load(open("guides/" + id + ".json"))
    d = root / "media" / id
    n = len(g["roles"]) + 1
    summary["roles"] += n
    summary["chapters"] += len(g["scenes"])
    assert n == len(catalog[id]["tours"])
    assert len(g["scenes"]) == (n - 1) * 2
    js = Path(json.load(open("launches/" + id + ".json"))["public"]) / "hq-tour.js"
    require(js.exists() and b"hq-app-tour" in js.read_bytes(), "bundle")
    for i, s in enumerate(g["scenes"]):
        for name in ["pre", "poster"]:
            p = d / f"{name}-{i}.jpg"
            require(p.exists() and p.stat().st_size > 4000, p.name)
        for j, l in enumerate(["en", "ar"]):
            stem = (
                l
                + "-"
                + hashlib.sha256(s["say"].split("|")[j].encode()).hexdigest()[:12]
            )
            sound = d / (stem + ".mp3")
            proof = d / (stem + ".identity.json")
            clip = d / f"scene-{i}-{l}.mp4"
            have = (
                sound.exists()
                and sound.stat().st_size > 1000
                and proof.exists()
                and stem.encode() in js.read_bytes()
            )
            require(have, stem)
            summary["audio"] += int(have)
            good = (
                have
                and clip.exists()
                and clip.stat().st_mtime
                > max(sound.stat().st_mtime, (d / f"poster-{i}.jpg").stat().st_mtime)
                and streamcheck(clip)
            )
            require(good, clip.name)
            summary["clips"] += int(good)
    for role in range(n):
        order = (
            list(range(len(g["scenes"])))
            if role == 0
            else [(role - 1) * 2, (role - 1) * 2 + 1]
        )
        f = d / f"verified-{role}.json"
        if f.exists():
            r = json.loads(f.read_text())
            for s in r["guide"]["scenes"]:
                s.pop("audio", None)
            verified = (
                r["steps"] == order
                and r["guide"]["scenes"] == g["scenes"]
                and r["guide"]["roles"] == g["roles"]
            )
            require(verified, "result " + str(role))
            summary["passed"] += int(verified)
        else:
            require(False, "test " + str(role))
        for l in ("en", "ar"):
            f = d / f"tour-{role}-{l}.mp4"
            vtt = f.with_suffix(".vtt")
            valid = (
                f.exists()
                and vtt.exists()
                and vtt.read_text().count(" --> ")
                == len(order) + (2 if role == 0 and "opening" in g else 0)
                and all(
                    (d / f"scene-{i}-{l}.mp4").exists()
                    and (d / f"scene-{i}-{l}.mp4").stat().st_mtime <= f.stat().st_mtime
                    for i in order
                )
                and streamcheck(f)
            )
            require(valid, f.name)
            summary["films"] += int(valid)
    results[id] = {
        "title": app[1],
        "paths": [s["path"] for s in g["scenes"]],
        "reports": n,
        "checks": len(g["scenes"]),
    }
print(json.dumps(summary))
for id, issues in problems.items():
    print(id, len(issues), *issues[:3])
if not fast:
    (root / "audit.json").write_text(
        json.dumps({"summary": summary, "issues": problems, "apps": results}, indent=2)
    )
if problems:
    sys.exit(1)
