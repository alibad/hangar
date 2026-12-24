"""Exercise the installed mobile apps. Only run on Hangar's dedicated devices."""

from pathlib import Path
from verify_role import validate
import sys, subprocess as sp, json, time, re, uuid, traceback

run = Path(sys.argv[1])
device = sys.argv[2]
android = device == "android"
out = run / "personas"
driver = out / "driver"
sim = (run / "ios-device").read_text().strip()
adb = ["adb", "-s", "emulator-5580"]


def command(*args, **kwargs):
    return sp.check_output(args, stderr=sp.DEVNULL, **kwargs).decode().strip()


def shell(*args):
    return command(*adb, "shell", "run-as", package, *args)


def read(name):
    if android:
        return shell("cat", "files/HangarGuide/" + name)
    return (folder / name).read_text()


def state():
    return json.loads(read("state.json"))


def log(*v):
    print(time.strftime("%H:%M:%S"), case, *v, flush=True)


def shot(stage):
    f = dest / (stage + ".png")
    if android:
        f.write_bytes(sp.check_output([*adb, "exec-out", "screencap", "-p"]))
    else:
        command("xcrun", "simctl", "io", sim, "screenshot", f)
    if not swift:
        try:
            (dest / (stage + ".txt")).write_text(read("visible.txt"))
        except:
            pass


def touch(x, y):
    log("tap", round(x, 3), round(y, 3))
    assert 0 < x < 1 and 0 < y < 1
    if android:
        command(
            *adb, "shell", "input", "tap", str(round(1080 * x)), str(round(2400 * y))
        )
    else:
        ioscmd(f"tap {x} {y}")


def ioscmd(action, attempt=0):
    uid = uuid.uuid4().hex
    tmp = driver / "send"
    tmp.write_text(f"{uid} {package} {action}")
    tmp.replace(driver / "command")
    for i in range(200):
        time.sleep(0.075)
        if (driver / "result").exists():
            got = (driver / "result").read_text()
            if got.startswith(uid):
                if got == uid + " inactive" and attempt < 5:
                    time.sleep(0.27)
                    return ioscmd(action, attempt + 1)
                assert got == uid + " ok", got
                return
    raise RuntimeError("XCTest did not reply")


def typetext(t):
    if android:
        command(*adb, "shell", "input", "text", t)
    else:
        ioscmd("type " + t)


def tap(label):
    for _ in range(21):
        try:
            s = read("visible.txt")
        except:
            s = ""
        for l in s.splitlines():
            m = re.match(r"\d+ Offset\(([\d.]+), ([\d.]+)\) (.*)", l)
            if m and re.match(label, m[3], re.I):
                x, y = float(m[1]), float(m[2])
                touch(
                    x / (1080 / 2.625 if android else 402),
                    y / (2400 / 2.625 if android else 874),
                )
                time.sleep(0.85)
                return
        time.sleep(0.25)
    raise RuntimeError("Missing " + label + " " + s[:360])


def wait(statuses, seconds=38):
    end = time.monotonic() + seconds
    old = None
    while time.monotonic() < end:
        s = state()
        assert s["run"] == token
        now = (s["index"], s["status"])
        if now != old:
            log(*now, s.get("depth", s.get("selected")), s["ms"])
            old = now
        if s["status"] in statuses:
            return s
        if s["status"] in ["error", "missing", "recoveryFailed", "closed"]:
            raise RuntimeError(s)
        time.sleep(0.25)
    raise RuntimeError(s)


def edit():
    if key == "handstand":
        if android:
            touch(0.87, 0.94)
        else:
            touch(0.70, 0.942)
        time.sleep(1.1)
        shot("away")
        if android:
            touch(0.45 if role == 1 else 0.635, 0.215)
        else:
            touch(0.42 if role == 1 else 0.68, 0.22)
        time.sleep(0.8)
    elif key == "stack":
        tap("Profile Tab")
        tap("Settings")
        shot("away")
        tap("2$" if role == 1 else "1$")
    elif key == "early":
        tap("Settings Tab")
        shot("away")
        tap("Male" if role == 1 else "Female")
    elif key == "doit":
        tap("Add work")
        shot("away")
        tap("Title")
        typetext("FirstDraft" if twice else "Draft" + str(role))
        time.sleep(0.8)
    elif key == "scribe":
        tap("New$|New conversation$")
        shot("away")
        touch(0.25, 0.41 if android else 0.468)
        time.sleep(0.9)
        if android:
            typetext("Note" + str(role))
        else:
            # The rich text editor accepts real key taps but exposes no XCTest text field.
            for x, y in [
                (0.70, 0.833),
                (0.85, 0.709),
                (0.45, 0.709),
                (0.25, 0.709),
                (0.13, 0.891),
                (0.05 if role == 1 else 0.15, 0.709),
            ]:
                touch(x, y)
        time.sleep(0.9)
    elif key == "inversion":
        tap("Train Train")
        tap("Search exercises")
        shot("away")
        tap("Search .*exercises")
        typetext("wall" if role == 1 else "plank")
        time.sleep(0.9)
    elif key == "yoga":
        tap("Poses Tab")
        shot("away")
        tap("Search poses")
        typetext("cobra" if role == 1 else "tree")
        time.sleep(0.8)
    elif key == "leela":
        if "Scrim" in read("visible.txt"):
            tap("Scrim")
        shot("away")
        tap("Arrows" if role == 1 else "Snakes")
        shot("toggle")
        tap("36$" if role == 1 else "35$")


def check():
    global folder, package, token
    package = (
        "fitquest.handstand"
        if swift and not android
        else (run / "mobile" / key / (device + ".id")).read_text().strip()
    )
    if swift and not android:
        sp.run(
            ["bash", "../open.sh", run, str(role), "en", "hidden"],
            check=True,
            timeout=120,
            stdout=sp.DEVNULL,
        )
    else:
        sp.run(
            [
                "python3",
                "open.py",
                run,
                key,
                device,
                str(role),
                "en",
                "hidden",
                "check",
            ],
            check=True,
            timeout=150,
            stdout=sp.DEVNULL,
        )
    if not android:
        folder = Path(
            command("xcrun", "simctl", "get_app_container", sim, package, "data")
        ) / ("Documents/HangarGuide" if swift else "tmp/HangarGuide")
    first = state()
    token = first["run"]
    assert (
        int(first["role"]) == role
        and first["index"] == 0
        and first["status"] == "playing"
    ), first
    time.sleep(0.85 if swift or android else 0.38)
    touch(0.048, 0.583 if key == "doit" else 0.435)
    if android:
        time.sleep(0.42)
        if state()["status"] in ["playing", "action"]:
            touch(0.048, 0.59)
    paused = wait(["takeover"], 4)
    time.sleep(0.97)
    shot("pause")
    edit()
    shot("changed")
    assert state() == paused
    if swift:
        touch(0.32, 0.837 if android else 0.83)
    else:
        tap("Resume$")
    resumed = wait(["playing", "action"], 16)
    assert paused["index"] == resumed["index"] and resumed["ms"] + 50 >= paused["ms"]
    if not swift:
        assert resumed["depth"] == 1
    else:
        assert (
            resumed["saved"] != resumed["selected"]
            and resumed["selected"] == (role - 1) * 2
        )
    shot("resumed")
    if twice:
        deadline = time.monotonic() + 18
        while time.monotonic() < deadline:
            s = state()
            if s["index"] == 1 and s["status"] == "playing":
                break
            time.sleep(0.16)
        assert s["index"] == 1 and s["status"] == "playing"
        touch(0.45, 0.293)
        second = wait(["takeover"], 5)
        time.sleep(1)
        tap("Title")
        typetext("NextDraft")
        time.sleep(0.8)
        shot("second")
        assert state() == second
        tap("Resume$")
        restored = wait(["playing", "action"], 16)
        assert restored["depth"] == 2 and restored["index"] == 1
        assert restored["ms"] + 50 >= second["ms"]
    end = wait(["complete"], 50)
    assert end["index"] == 1
    time.sleep(0.62)
    shot("complete")
    if swift:
        touch(0.32, 0.837 if android else 0.83)
    else:
        tap("My screen")
    back = wait(["returned"], 5)
    if twice:
        assert back["depth"] == 1
        time.sleep(0.8)
        shot("secondBack")
        tap("My screen")
        back = wait(["returned"], 5)
    if swift:
        assert back["selected"] == resumed["saved"]
    else:
        assert back["depth"] == 0
    time.sleep(0.8)
    shot("returned")
    if key == "leela":
        tap("Scrim")
        shot("board")
    if not swift:
        (dest / "events.json").write_text(
            json.dumps(
                [
                    o
                    for o in map(json.loads, read("events.jsonl").splitlines())
                    if o["run"] == token
                ],
                indent=2,
            )
        )
    validate(dest, [first, paused, resumed, end, back])
    (dest / "states.json").write_text(
        json.dumps([first, paused, resumed, end, back], indent=2)
    )
    log("DONE")


assert device in ("ios", "android")
if android:
    assert command(*adb, "emu", "avd", "name").splitlines()[0] == "Hangar_Mobile_Tours"
else:
    assert "Hangar • Mobile Tours (" + sim + ")" in command(
        "xcrun", "simctl", "list", "devices", "available"
    )
failed = []
for spec in sys.argv[3:]:
    twice = spec == "double-draft"
    if twice:
        spec = "doit1"
    key = spec.rstrip("123")
    swift = key == "handstand"
    for role in [int(spec[-1])] if key != spec else [1, 2, 3][: 3 if key == "early" else 2]:
        case = f"{device}-{key}-{role}"
        dest = (out / "double-draft" if twice else out) / case
        dest.mkdir(parents=True, exist_ok=True)
        for stale in ["states.json", "failure.png", "failure.txt", "events.json"]:
            (dest / stale).unlink(missing_ok=True)
        log("START")
        try:
            check()
        except Exception:
            traceback.print_exc()
            try:
                shot("failure")
            except:
                pass
            log("FAILED")
            failed.append(case)

if failed:
    raise SystemExit("Failed: " + ", ".join(failed))
