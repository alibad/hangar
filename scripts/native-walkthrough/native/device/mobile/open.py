import sys, os, subprocess as sp, shutil, json, uuid, time
from pathlib import Path

run = Path(sys.argv[1])
key, platform = sys.argv[2:4]
d = run / "mobile" / key
identifier = (d / (platform + ".id")).read_text().strip()
sim = (run / "ios-device").read_text().strip()
adb = ["adb", "-s", "emulator-5580"]


def cmd(*args, **kw):
    return sp.check_output(args, **kw).decode().strip()


def ios(*args, **kw):
    return cmd("xcrun", "simctl", *args, **kw)


def android(*args, **kw):
    return cmd(*adb, *args, **kw)


def shell(*args, **kw):
    return android("shell", "run-as", identifier, *args, **kw)


def ready(show):
    if platform == "ios":
        if "Hangar • Mobile Tours (" + sim + ")" not in ios(
            "list", "devices", "available"
        ):
            raise RuntimeError("Dedicated Hangar simulator unavailable.")
        ios("bootstatus", sim, "-b")
        if show:
            cmd("/bin/bash", Path(__file__).resolve().parents[1] / "show.sh", sim)
        app = d / "Runner.app"
        mark = d / "ios.installed"
        if (
            not mark.exists()
            or mark.stat().st_mtime
            < (app / "_CodeSignature/CodeResources").stat().st_mtime
            or sp.call(
                ["xcrun", "simctl", "get_app_container", sim, identifier],
                stdout=sp.DEVNULL,
                stderr=sp.DEVNULL,
            )
            != 0
        ):
            ios("install", sim, app)
            mark.touch()
    else:
        devices = cmd("adb", "devices")
        if "emulator-5580\tdevice" not in devices:
            if "emulator-5580\t" in devices:
                raise RuntimeError("Device is already starting, retry shortly.")
            sp.Popen(
                [
                    "emulator",
                    "@Hangar_Mobile_Tours",
                    "-port",
                    "5580",
                    "-no-snapshot",
                    "-no-boot-anim",
                    "-memory",
                    "4096",
                    "-gpu",
                    "host",
                ],
                start_new_session=True,
                stdout=sp.DEVNULL,
                stderr=sp.DEVNULL,
            )
            android("wait-for-device", timeout=130)
            for _ in range(90):
                if android("shell", "getprop", "sys.boot_completed") == "1":
                    break
                time.sleep(1)
            else:
                raise RuntimeError("Emulator boot timed out")
        if android("emu", "avd", "name").splitlines()[0] != "Hangar_Mobile_Tours":
            raise RuntimeError("Port 5580 is occupied by another emulator.")
        app = d / "tour.apk"
        mark = d / "android.installed"
        if (
            not mark.exists()
            or mark.stat().st_mtime < app.stat().st_mtime
            or not android("shell", "pm", "path", identifier)
        ):
            android("install", "--no-incremental", "-r", "-t", app)
            mark.touch()
        if show:
            android("shell", "input", "keyevent", "KEYCODE_WAKEUP")


def folder():
    return Path(ios("get_app_container", sim, identifier, "data")) / "tmp/HangarGuide"


def launch(role, lang, check, start=0):
    guid = json.loads((d / "guide.json").read_text())
    if role not in range(len(guid["roles"]) + 1) or lang not in ["ar", "en"]:
        raise ValueError("Unknown tour or language")
    chapters = len(guid["scenes"])
    for i, s in enumerate(guid["scenes"]):
        s["number"] = i
    if role:
        guid["scenes"] = guid["scenes"][2 * role - 2 : role * 2]
    guid.update(
        lang=int(lang == "ar"),
        role=role,
        check=check,
        run=uuid.uuid4().hex,
        start=start,
        startPaused="--paused" in sys.argv,
    )
    config = json.dumps(guid).encode()
    if platform == "ios":
        dest = folder()
        dest.mkdir(parents=True, exist_ok=True)
        shutil.copytree(d / "audio", dest, dirs_exist_ok=True)
        (dest / "config.json").write_bytes(config)
        if "prepare-only" in sys.argv:
            return
        print(
            ios(
                "launch",
                "--terminate-running-process",
                "--stdout=" + str(run / "log" / ("app-" + key + ".out")),
                "--stderr=" + str(run / "log" / ("app-" + key + ".err")),
                sim,
                identifier,
            ),
            flush=True,
        )
    else:
        android("shell", "am", "force-stop", identifier)
        shell("mkdir", "-p", "files/HangarGuide")
        for i in range(chapters * 2):
            f = d / "audio" / f"{i//2}-{i%2}.wav"
            android(
                "shell",
                "-T",
                "run-as",
                identifier,
                "sh",
                "-c",
                "'cat > files/HangarGuide/" + f.name + "'",
                input=f.read_bytes(),
            )
        android(
            "shell",
            "-T",
            "run-as",
            identifier,
            "sh",
            "-c",
            "'cat > files/HangarGuide/config.json'",
            input=config,
        )
        launch = android(
            "shell", "cmd", "package", "resolve-activity", "--brief", identifier
        ).splitlines()[-1]
        print(android("shell", "am", "start", "-n", launch), flush=True)
    for _ in range(110):
        try:
            data = json.loads(
                (dest / "state.json").read_text()
                if platform == "ios"
                else shell("cat", "files/HangarGuide/state.json", stderr=sp.DEVNULL)
            )
            if data["run"] == guid["run"] and data["status"] not in [
                "opening",
                "waiting",
            ]:
                print(data, flush=True)
                if guid["startPaused"]:
                    if (data["status"] != "paused" or data["ms"] != 0
                            or data["index"] != start or data["acted"]):
                        raise RuntimeError("Guide did not hold the requested starting position")
                    return
                if data["status"] not in ("playing", "action", "takeover", "complete"):
                    raise RuntimeError("Guide failed to start: " + data["status"])
                return
        except (OSError, ValueError, sp.CalledProcessError):
            pass
        time.sleep(0.4)
    raise RuntimeError("No tour launch acknowledgement")


if __name__ == "__main__":
    ready("hidden" not in sys.argv)
    launch(
        int(sys.argv[4]),
        sys.argv[5],
        "check" in sys.argv,
        int(os.environ.get("START", "0")),
    )
