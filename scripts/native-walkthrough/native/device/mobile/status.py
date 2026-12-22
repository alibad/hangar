import sys, os, json
from pathlib import Path

sim = Path(sys.argv[1] + "/ios-device").read_text().strip()
base = (
    Path.home()
    / f"Library/Developer/CoreSimulator/Devices/{sim}/data/Containers/Data/Application"
)
for d in sorted(base.glob("*/tmp/HangarGuide/")):
    obj = json.loads((d / "config.json").read_text())
    state = (
        json.loads((d / "state.json").read_text())
        if (d / "state.json").exists()
        else {}
    )
    print(
        obj["title"].split("|")[0][:20],
        (
            state.get("index", -1),
            state.get("status"),
            state.get("ms"),
            state.get("run") == obj["run"],
        ),
    )
