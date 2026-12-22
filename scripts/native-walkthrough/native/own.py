import json
from pathlib import Path


def guide(id, heading, one, two, rows):
    data = {"title": heading, "roles": [one, two], "scenes": []}
    for path, target, label, say, *action in rows:
        s = dict(path=path, target=target, label=label, say=say)
        if action:
            if type(action[0]) == dict:
                s.update(action[0])
            else:
                s.update(click=True, expect=action[0])
        data["scenes"].append(s)
    Path("guides/" + id + ".json").write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    )
