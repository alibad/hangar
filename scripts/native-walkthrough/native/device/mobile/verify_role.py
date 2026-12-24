"""Validate a role run, including navigation beyond the guide's own status."""

import json
from pathlib import Path

# Require a real destination control, even if the guide says "complete".
DESTINATIONS = {
    "stack": ("Start +20 XP", "Build a cache"),
    "doit": ("Switch to input", "Create goal"),
    "scribe": ("Search your conversations", "Search templates"),
    "yoga": ("poses · compare variations", "Search classes"),
    "leela": ("Snakes", "Arrows"),
    "inversion": ("Road to freestanding", "Ask your coach"),
    "early": ("Push A", "Daily reminders", "Find equipment or exercise"),
}
RETURN_CONTROLS = {
    "stack": "Daily reminder",
    "doit": "Title",
    "scribe": "Insert template",
    "yoga": "Clear search",
    "leela": "Dismiss",
    "inversion": "Favorites",
    "early": "Daily reminders",
}


def validate(folder: Path, states):
    platform, key, number = folder.name.split("-")
    role = int(number)
    start, paused, resumed, end, returned = states
    assert len({state["run"] for state in states}) == 1
    assert all(int(state["role"]) == role for state in states)
    assert start["status"] == "playing" and start["index"] == 0
    assert paused["status"] == "takeover"
    assert resumed["status"] in ("playing", "action")
    assert resumed["index"] == paused["index"]
    assert resumed["ms"] + 50 >= paused["ms"]
    assert end["status"] == "complete" and end["index"] == 1
    assert returned["status"] == "returned"
    for stage in ("pause", "away", "changed", "resumed", "complete", "returned"):
        assert (folder / (stage + ".png")).stat().st_size > 4000, stage
    if key == "handstand":
        assert resumed["saved"] == returned["selected"] != resumed["selected"]
        return
    assert resumed["depth"] == 1 and returned["depth"] == 0
    events = json.loads((folder / "events.json").read_text())
    assert all(
        e["run"] == start["run"]
        and e["status"] not in ("error", "missing", "recoveryFailed")
        for e in events
    )
    assert [e["index"] for e in events if e["status"] == "action"] == [0, 1]
    expected = DESTINATIONS[key][role - 1]
    assert expected in (folder / "complete.txt").read_text(), expected
    assert (
        RETURN_CONTROLS[key] in (folder / "returned.txt").read_text()
    ), RETURN_CONTROLS[key]


if __name__ == "__main__":
    import sys

    base = Path(sys.argv[1]) / "personas"
    for device in ("android", "ios"):
        for app in [*DESTINATIONS, "handstand"]:
            for role in range(1, len(DESTINATIONS.get(app, (1, 2))) + 1):
                case = base / f"{device}-{app}-{role}"
                try:
                    validate(case, json.loads((case / "states.json").read_text()))
                except Exception as exc:
                    raise RuntimeError(f"{case.name} did not pass") from exc
    print(
        "All 34 mobile role runs passed. Review the changed and returned screenshots for field contents."
    )
