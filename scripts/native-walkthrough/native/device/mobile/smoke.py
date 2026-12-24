from open import *

dest = run / "log" / (key + "-" + platform)
dest.mkdir(exist_ok=True)


def shot(label):
    p = dest / (label + ".png")
    if platform == "ios":
        ios("io", sim, "screenshot", p, stderr=sp.DEVNULL)
    else:
        p.write_bytes(sp.check_output([*adb, "exec-out", "screencap", "-p"]))


def log(s):
    print(s, flush=True)
    with (dest / "test.log").open("a") as f:
        print(s, file=f)


def read(name):
    if platform == "ios":
        return (f / name).read_text()
    return shell("cat", "files/HangarGuide/" + name)


def get():
    return json.loads(read("state.json"))


def tap(x, y):
    android("shell", "input", "tap", str(x), str(y))


role = int(sys.argv[4])
language = sys.argv[5]
ready(False)
if platform == "ios":
    f = folder()
if "attach" not in sys.argv:
    try:
        launch(role, language, True)
    except Exception as err:
        shot("failed")
        try:
            log(read("controls.txt")[:850])
        except:
            pass
        raise
last = None
take = False
stop = time.time() + 115
while time.time() < stop:
    s = get()
    cur = (s["index"], s["status"])
    if cur != last:
        log(s)
        last = cur
        if cur[1] in ["action", "complete", "waiting", "missing", "error", "takeover"]:
            time.sleep(0.5)
            shot(f"{role}-{cur[0]}-{cur[1]}")
            if key != "handstand":
                (dest / f"{role}-{cur[0]}-{cur[1]}.txt").write_text(
                    read("controls.txt")
                )
    if cur[1] in ["missing", "error"]:
        sys.exit(1)
    if (
        platform == "android"
        and not take
        and cur[1] == "playing"
        and "observe" not in sys.argv
    ):
        time.sleep(1.4 if key == "handstand" else 0.51)
        tap(72, 1155)
        time.sleep(0.55)
        before = get()
        log(before)
        if before["status"] != "takeover":
            shot("no-takeover")
        assert before["status"] == "takeover"
        shot(f"{role}-takeover")
        time.sleep(1.2)
        assert get() == before
        if key == "handstand":
            tap(345, 2010)
        else:
            tap(798, 2043)
        time.sleep(0.4)
        for attempt in range(14):
            if get()["status"] in ("playing", "action", "missing"):
                break
            time.sleep(0.22)
        after = get()
        log(after)
        assert (
            after["status"] in ["playing", "action"]
            and after["index"] == before["index"]
        )
        assert after["ms"] >= before["ms"]
        take = True
    if cur[1] == "complete":
        total = len(json.loads((d / "guide.json").read_text())["scenes"])
        assert cur[0] == (total - 1 if role == 0 else 1)
        log("COMPLETE")
        sys.exit()
    time.sleep(0.22)
sys.exit("Tour timeout")
