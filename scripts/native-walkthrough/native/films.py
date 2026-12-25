"""Encode chapter films only from verified Chrome before/after captures and Narrate speech."""

from pathlib import Path
import json, hashlib, subprocess as sp, sys, time, datetime, os

root = Path(sys.argv[1])
os.nice(12)


def run(*args):
    sp.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostdin",
            "-y",
            "-loglevel",
            "error",
            "-threads",
            "1",
            "-filter_complex_threads",
            "1",
            "-filter_threads",
            "1",
            *map(str, args),
        ],
        check=True,
    )


def duration(file):
    return float(
        sp.check_output(
            [
                "ffprobe",
                "-loglevel",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "csv=p=0",
                file,
            ]
        )
    )


def tc(t):
    ms = round(t * 1000)
    return f"{ms//3600000:02d}:{ms//60000%60:02d}:{ms//1000%60:02d}.{ms%1000:03d}"


def render(src):
    id = src.stem
    d = root / "media" / id
    if not (d / "verified-0.json").is_file():
        return
    g = json.loads(src.read_text())
    motion = d / "motion" / "scenes.json"
    recorded = json.loads(motion.read_text()) if motion.exists() else []
    for no, lang in enumerate(("en", "ar")):
        ready = True
        for i, s in enumerate(g["scenes"]):
            phrase = s["say"].split("|")[no]
            voice = d / (
                lang + "-" + hashlib.sha256(phrase.encode()).hexdigest()[:12] + ".mp3"
            )
            before = d / f"pre-{i}.jpg"
            after = d / f"poster-{i}.jpg"
            out = d / f"scene-{i}-{lang}.mp4"
            if not all(f.exists() for f in [voice, before, after]):
                ready = False
                continue
            if out.exists() and out.stat().st_mtime > max(
                x.stat().st_mtime
                for x in (voice, before, after, *([motion] if recorded else []))
            ):
                continue
            sec = duration(voice) + 0.55
            tmp = out.with_suffix(".pending.mp4")
            print(id, i, lang, flush=True)
            # Film reflects both real states. Keep enough time to read the result after the action.
            cut = sec * 0.48
            frames = d / f"scene-{i}.frames"
            sequence = f"file '{before.name}'\nduration {cut}\nfile '{after.name}'\nduration {sec-cut}\nfile '{after.name}'\n"
            rate = 12
            if i < len(recorded):
                take = recorded[i]
                first, last = take["start"], take["end"]
                shots = take["frames"]
                if last > first and len(shots) > 3:
                    sequence = ""
                    for ix, shot in enumerate(shots):
                        start = shot["ms"] if ix else first
                        end = shots[ix + 1]["ms"] if ix + 1 < len(shots) else last
                        t = max(0.01, (end - start) * sec / (last - first))
                        sequence += f"file 'motion/{shot['name']}'\nduration {t:.5f}\n"
                    sequence += f"file 'motion/{shots[-1]['name']}'\n"
                    rate = 20
            frames.write_text(sequence)
            run(
                "-f",
                "concat",
                "-safe",
                0,
                "-i",
                frames,
                "-i",
                voice,
                "-vf",
                f"fps={rate},scale=1360:820:flags=fast_bilinear,format=yuv420p,setsar=1",
                "-af",
                "apad",
                "-t",
                sec,
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-crf",
                17,
                "-threads",
                2,
                "-c:a",
                "aac",
                "-b:a",
                "144k",
                "-movflags",
                "+faststart",
                tmp,
            )
            tmp.replace(out)
        if not ready:
            continue
        for role, idx in enumerate(
            [
                range(len(g["scenes"])),
                *[range(i * 2, i * 2 + 2) for i in range(len(g["roles"]))],
            ]
        ):
            out = d / f"tour-{role}-{lang}.mp4"
            vtt = out.with_suffix(".vtt")
            says = [g["scenes"][i]["say"] for i in idx]
            files = [d / f"scene-{i}-{lang}.mp4" for i in idx]
            # An overview can open and close with a drawn scene: see opening.cjs.
            if role == 0 and "opening" in g:
                ends = [(p, d / f"{p}-{lang}.mp4") for p in ("opening", "closing")]
                if not all(f.exists() for _, f in ends):
                    print(id, "needs opening.cjs", lang, flush=True)
                    continue
                files = [ends[0][1], *files, ends[1][1]]
                says = [g["opening"]["say"], *says, g["closing"]["say"]]
            if (
                out.exists()
                and vtt.exists()
                and out.stat().st_mtime > max(f.stat().st_mtime for f in files)
            ):
                continue
            concat = out.with_suffix(".list")
            concat.write_text("".join("file '" + f.name + "'\n" for f in files))
            tmp = out.with_suffix(".pending.mp4")
            run(
                "-f",
                "concat",
                "-safe",
                0,
                "-i",
                concat,
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                tmp,
            )
            mark = 0
            cc = "WEBVTT\n\n"
            for say, f in zip(says, files):
                end = mark + duration(f)
                cc += (
                    tc(mark)
                    + " --> "
                    + tc(end - 0.25)
                    + "\n"
                    + say.split("|")[no]
                    + "\n\n"
                )
                mark = end
            vtt.write_text(cc)
            tmp.replace(out)


while True:
    for g in sorted(Path("guides").glob("*.json")):
        try:
            render(g)
        except Exception as e:
            print(g, "ERROR", str(e)[:170], flush=True)
    if "--watch" not in sys.argv or (root / "stop-films").exists():
        break
    time.sleep(7)
