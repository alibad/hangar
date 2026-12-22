"""Synchronize real Maestro touches with the active simulator app in QA."""

import json, os, time, subprocess as sp, sys, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory

run = Path(sys.argv[1])
sim = (run / "ios-device").read_text().strip()
assert "Hangar • Mobile Tours (" + sim + ")" in sp.check_output(
    ["xcrun", "simctl", "list", "devices", "available"], text=True
)


def check(key):
    swift = key == "handstand"
    package = (
        "fitquest.handstand"
        if swift
        else (run / "mobile" / key / "ios.id").read_text().strip()
    )
    data = token = None

    def prepare():
        nonlocal data, token
        if swift:
            sp.run(
                [
                    "curl",
                    "-fsS",
                    "-H",
                    "Content-Type: text/plain",
                    "-H",
                    "Origin: http://127.0.0.1:3370",
                    "--data",
                    "launch",
                    "http://127.0.0.1:3370/device/handstand?platform=ios&tour=0&lang=en",
                ],
                check=True,
            )
        else:
            sp.run(
                [
                    "python3",
                    "open.py",
                    run,
                    key,
                    "ios",
                    "0",
                    "en",
                    "hidden",
                    "check",
                    "prepare-only",
                ],
                check=True,
            )
        data = Path(
            sp.check_output(
                ["xcrun", "simctl", "get_app_container", sim, package, "data"],
                text=True,
            ).strip()
        ) / ("Documents/HangarGuide" if swift else "tmp/HangarGuide")
        token = json.loads(
            (data / ("state.json" if swift else "config.json")).read_text()
        )["run"]

    if not swift:
        prepare()
    evidence = run / "log" / (key + "-ios-events.jsonl")
    events = []
    resumed = []

    # A constantly animating training preview can keep XCTest waiting after
    # the tap. Sample the first acknowledgement before the chapter advances.
    def observe_resume():
        end = time.monotonic() + 30
        while time.monotonic() < end:
            state = json.loads((data / "state.json").read_text())
            if state["run"] == token and state["status"] == "playing":
                resumed.append(state)
                return
            time.sleep(0.05)

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            step = self.path.strip("/")
            if step not in ("playing", "takeover", "resumed", "complete"):
                return self.send_error(404)
            if step == "playing" and swift and not token:
                prepare()
            limit = time.monotonic() + 15
            while time.monotonic() < limit:
                if (data / "state.json").exists():
                    s = (
                        resumed[0]
                        if step == "resumed" and resumed
                        else json.loads((data / "state.json").read_text())
                    )
                    if s["run"] == token and s["status"] == (
                        "playing" if step == "resumed" else step
                    ):
                        events.append(s)
                        print(s, flush=True)
                        if step == "takeover":
                            time.sleep(1.2)
                        if (
                            json.loads((data / "state.json").read_text()) != s
                            and step == "takeover"
                        ):
                            return self.send_error(409)
                        if step == "takeover":
                            threading.Thread(target=observe_resume, daemon=True).start()
                        self.send_response(200)
                        self.end_headers()
                        self.wfile.write(b"OK")
                        return
                time.sleep(0.09)
            self.send_error(408)

    with HTTPServer(("127.0.0.1", 0), Handler) as server, TemporaryDirectory() as tmp:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        folder = Path(tmp)
        for step in ["playing", "takeover", "resumed"]:
            (folder / (step + ".js")).write_text(
                'if(http.get("http://127.0.0.1:%d/%s").status != 200) throw new Error("Lost checkpoint")'
                % (server.server_port, step)
            )
        flow = folder / "check.yaml"
        start = "" if swift else "- launchApp:\n    stopApp: true"
        touch = "32%,94%" if swift else "6%,52%"
        resume = "33%,83%" if swift else "74%,83%"
        flow.write_text(
            f"""appId: {package}
---
{start}
- runScript: playing.js
- tapOn:
    point: "{touch}"
- runScript: takeover.js
- takeScreenshot: "{run}/log/{key}-ios-manual"
- tapOn:
    point: "{resume}"
- runScript: resumed.js
- takeScreenshot: "{run}/log/{key}-ios-playing"
"""
        )
        sp.run(
            ["maestro", "--device", sim, "test", flow],
            check=True,
            env={**os.environ, "MAESTRO_CLI_NO_ANALYTICS": "1"},
        )
        server.shutdown()
    assert (
        len(events) == 3
        and events[1]["index"] == events[2]["index"]
        and abs(events[1]["ms"] - events[2]["ms"]) < 100
    )
    for _ in range(160):
        s = json.loads((data / "state.json").read_text())
        if s["status"] == "complete" and s["run"] == token and s["index"] == 3:
            events.append(s)
            evidence.write_text("".join(json.dumps(e) + "\n" for e in events))
            sp.run(
                [
                    "xcrun",
                    "simctl",
                    "io",
                    sim,
                    "screenshot",
                    run / "log" / (key + "-ios-complete.png"),
                ],
                check=True,
            )
            print(key, "passed", flush=True)
            return
        time.sleep(0.4)
    raise RuntimeError(s)


for key in sys.argv[2:]:
    check(key)
