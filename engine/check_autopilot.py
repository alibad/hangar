"""Run the autopilot restart proof in a fresh, disposable engine directory."""
import argparse
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path

from hangar_engine.config import machine_identity

ENGINE = Path(__file__).resolve().parent
VERIFIER = """import os
import sys
import time
from pathlib import Path

gate, expected = sys.argv[1:]
if gate != "-":
    gate = Path(gate)
    gate.write_text(str(os.getpid()))
    while not gate.with_suffix(".release").exists():
        time.sleep(0.1)
actual = Path("greeting.txt").read_text().strip()
print(f"Expected {expected!r}. Found {actual!r}.")
sys.exit(actual != expected)
"""


def prepare(data, live):
    stamp = datetime.now(timezone.utc).isoformat()
    (data / "machines").mkdir()
    (data / "machines" / f"{machine_identity()['id']}.json").write_text(
        json.dumps({"scannedAt": stamp, "sites": [], "roots": {}})
    )
    (data / "roots.json").write_text('{"roots": {}, "canonical": []}')
    definitions = []
    for name, title, expected, gated in [
        ("verified", "Greeting that passes", "Hello from Hangar", True),
        ("decision", "Greeting that needs a decision", "Owner text required", False),
        ("stale", "Greeting changed during verification", "Hello from Hangar", True),
    ]:
        if live and name == "stale":
            continue
        folder = data / "autopilot-repos" / name
        folder.mkdir(parents=True)
        (folder / "greeting.txt").write_text("Hello\n")
        (folder / "verify.py").write_text(VERIFIER)
        for argv in (["init", "-q"], ["add", "."], ["commit", "-qm", "Prepare disposable checkout"]):
            subprocess.run(["git", "-c", "core.hooksPath=/dev/null", "-c", "user.name=Hangar Pilot",
                            "-c", "user.email=pilot@example.invalid", "-c", "commit.gpgsign=false", *argv],
                           cwd=folder, check=True)
        definitions.append({
            "id": name, "repo": name, "title": title,
            "task": "Change greeting.txt to contain exactly one line: Hello from Hangar",
            "editable": ["greeting.txt"],
            "verify": [sys.executable, "verify.py", str(data / f"{name}.entered") if gated else "-", expected],
            "repair": name == "decision" and not live,
        })
    (data / "autopilot-workflows.json").write_text(json.dumps(definitions, indent=2))
    env = {**os.environ, "HANGAR_ENGINE_DATA_DIR": str(data), "HANGAR_ENGINE_WATCH": "0"}
    if not live:
        bin_dir = data / "bin"
        bin_dir.mkdir()
        fake = bin_dir / "codex"
        fake.write_text('#!/bin/sh\ncat >/dev/null\nprintf "Hello from Hangar\\n" > greeting.txt\n')
        fake.chmod(0o700)
        env["PATH"] = f"{bin_dir}{os.pathsep}{env['PATH']}"
    return env


def prepare_project(data, env):
    root = data / "project-source"
    source = root / "real-task"
    source.mkdir(parents=True)
    (source / "greeting.txt").write_text("Hello\n")
    (source / "verify.py").write_text(VERIFIER)
    git = ["git", "-c", "core.hooksPath=/dev/null", "-c", "user.name=Hangar Pilot",
           "-c", "user.email=pilot@example.invalid", "-c", "commit.gpgsign=false"]
    for argv in (["init", "-q", "-b", "main"], ["add", "."], ["commit", "-qm", "Prepare project task"]):
        subprocess.run([*git, *argv], cwd=source, check=True)
    (source / "greeting.txt").write_text("Unsaved local edit\n")
    (data / "roots.json").write_text(json.dumps({"roots": {"PILOT": str(root)}, "canonical": ["PILOT"]}))
    subprocess.run([sys.executable, str(ENGINE / "main.py"), "scan", "--local"],
                   env=env, stdout=subprocess.DEVNULL, check=True)
    return source


def check_project(data, port, source):
    project = next(row for row in request(port, "/api/atlas")["repos"] if row["name"] == source.name)
    ident = project["id"]
    approved = [{"id": "greeting", "title": "Check greeting",
                 "verify": [sys.executable, "verify.py", "-", "Hello from Hangar"]}]
    (data / "autopilot-projects.json").write_text(json.dumps({ident: approved}))
    original = request(port)
    assert original["projects"][0]["id"] == ident
    files = request(port, f"/api/autopilot?project={urllib.parse.quote(ident, safe='')}")
    assert files["files"] == ["greeting.txt", "verify.py"]
    run_id = uuid.uuid4().hex
    body = {"action": "start-project", "request": run_id, "project": ident, "verifier": "greeting",
            "editable": ["greeting.txt"], "base": files["base"], "task": "Update greeting.txt to Hello from Hangar"}
    for invalid in ({"base": "0" * 40}, {"verifier": "unapproved"}, {"editable": ["../greeting.txt"]}):
        try:
            request(port, payload={**body, **invalid})
        except urllib.error.HTTPError as error:
            assert error.code == 400
            error.close()
        else:
            raise AssertionError(f"Accepted an invalid project request: {invalid}")
    assert request(port, payload=body)["id"] == run_id
    assert request(port, payload=body)["id"] == run_id
    result = eventually(lambda: find_run(port, run_id, "verified"), seconds=220)
    worktree = Path(result["worktree"])
    assert result["head"] == files["base"] and result["attempts"] == 1
    assert result["receipt"]["exitCode"] == 0 and result["receipt"]["files"] == ["greeting.txt"]
    assert (worktree / "greeting.txt").read_text() == "Hello from Hangar\n"
    assert worktree == data / "autopilot-worktrees" / run_id / "checkout"
    assert (worktree / ".git").is_file()
    assert (source / "greeting.txt").read_text() == "Unsaved local edit\n"
    assert subprocess.check_output(["git", "worktree", "list"], cwd=source, text=True).count("\n") == 1
    assert request(port)["inbox"] == original["inbox"]
    print("Project task used a private linked worktree and the approved verifier. Unsaved source edits stayed in place.", flush=True)
    check_patch_review(port, run_id, source, worktree)


def check_patch_review(port, run_id, source, worktree):
    review_request = {"action": "review-patch", "id": run_id}

    def blocked(payload, message):
        try:
            request(port, payload=payload)
        except urllib.error.HTTPError as error:
            with error:
                assert error.code == 400 and message in json.load(error)["error"]
        else:
            raise AssertionError("The request should have been blocked.")

    patch = request(port, payload=review_request)
    assert patch["status"] == "blocked" and "overlaps" in patch["message"]
    assert patch["files"] == ["greeting.txt"] and "+Hello from Hangar" in patch["diff"]
    apply = {"action": "apply-patch", "id": run_id, "fingerprint": patch["fingerprint"], "targetHead": patch["targetHead"]}
    blocked(apply, "overlaps")
    assert (source / "greeting.txt").read_text() == "Unsaved local edit\n"
    (source / "greeting.txt").write_text("Hello\n")

    subprocess.run(["git", "switch", "-qc", "other"], cwd=source, check=True)
    assert "main branch" in request(port, payload=review_request)["message"]
    subprocess.run(["git", "switch", "-q", "main"], cwd=source, check=True)
    (worktree / "greeting.txt").write_text("Edited after verification\n")
    blocked(review_request, "changed after verification")
    blocked(apply, "changed after verification")
    (worktree / "greeting.txt").write_text("Hello from Hangar\n")

    git = ["git", "-c", "core.hooksPath=/dev/null", "-c", "user.name=Hangar Pilot",
           "-c", "user.email=pilot@example.invalid", "-c", "commit.gpgsign=false"]
    subprocess.run([*git, "commit", "--allow-empty", "-qm", "Main advanced"], cwd=source, check=True)
    blocked(apply, "since you opened this review")
    next_review = request(port, payload=review_request)
    assert next_review["status"] == "ready" and next_review["targetHead"] != patch["targetHead"]
    apply["targetHead"] = next_review["targetHead"]
    blocked({**apply, "fingerprint": "stale"}, "since you opened this review")

    (source / "note.txt").write_text("Unrelated staged change\n")
    subprocess.run([*git, "add", "note.txt"], cwd=source, check=True)
    index_before = subprocess.check_output([*git, "diff", "--cached", "--binary"], cwd=source)
    assert request(port, payload=apply)["status"] == "applied"
    assert request(port, payload=apply)["status"] == "present"
    assert request(port, payload=review_request)["status"] == "present"
    assert (source / "greeting.txt").read_text() == "Hello from Hangar\n"
    assert subprocess.check_output([*git, "diff", "--cached", "--binary"], cwd=source) == index_before
    assert subprocess.check_output([*git, "rev-parse", "HEAD"], cwd=source, text=True).strip() == apply["targetHead"]
    print("Reviewed and applied the verified patch once. Stale targets and overlapping edits were blocked, and unrelated staging was preserved.", flush=True)


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def request(port, path="/api/autopilot", payload=None):
    req = urllib.request.Request(
        f"http://127.0.0.1:{port}{path}",
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={"X-Hangar": "1", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=4) as response:
        return json.load(response)


def eventually(fn, seconds=30):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            result = fn()
            if result:
                return result
        except (urllib.error.URLError, ConnectionError):
            pass
        time.sleep(.15)
    raise AssertionError("Timed out waiting for the pilot state.")


def find_run(port, ident, state):
    runs = request(port)["runs"]
    for row in runs:
        if row["id"] == ident:
            if row["state"] == state:
                return row
            if row["state"] == "decision":
                raise AssertionError(row)
    return None


def check(data, env, port, live):
    log = (data / "engine.log").open("ab")
    processes = []

    def start():
        process = subprocess.Popen([sys.executable, "-u", str(ENGINE / "main.py"), "serve", "--port", str(port)],
                                   env=env, stdout=log, stderr=log)
        processes.append(process)
        eventually(lambda: request(port, "/api/status").get("protocol") == "hangar-engine-v1")
        return process

    def queue(name):
        ident = uuid.uuid4().hex
        body = {"action": "start", "workflow": name, "request": ident}
        assert request(port, payload=body)["id"] == ident
        return ident, body

    source = prepare_project(data, env)
    try:
        first = start()
        ident, submission = queue("verified")
        gate = data / "verified.entered"
        eventually(lambda: find_run(port, ident, "verifying"), seconds=190 if live else 30)
        verifier = eventually(lambda: gate.read_text().strip() if gate.exists() else "")
        first.kill()
        first.wait(timeout=5)
        second = start()
        assert first.pid != second.pid
        assert request(port, payload=submission)["id"] == ident
        assert find_run(port, ident, "verifying")["attempts"] == 1
        assert gate.read_text().strip() == verifier
        assert request(port)["inbox"] == []
        gate.with_suffix(".release").touch()
        verified = eventually(lambda: find_run(port, ident, "verified"))
        assert verified["attempts"] == 1
        assert verified["receipt"]["exitCode"] == 0 and verified["receipt"]["files"] == ["greeting.txt"]
        assert request(port)["inbox"] == []
        print(f"Restarted engine {first.pid} → {second.pid}. Verifier {verifier} stayed alive. "
              f"Work {ident} verified once with zero inbox items.", flush=True)

        blocked, _ = queue("decision")
        exception = eventually(lambda: find_run(port, blocked, "decision"), seconds=190 if live else 30)
        assert exception["attempts"] == (1 if live else 2)
        assert exception["receipt"]["exitCode"] == 1 and request(port)["inbox"] == [blocked]
        print(f"Failed verification left exactly one decision after {exception['attempts']} "
              f"attempt(s). Work {blocked}.", flush=True)

        if not live:
            stale, _ = queue("stale")
            stale_gate = data / "stale.entered"
            eventually(stale_gate.exists)
            (data / "autopilot-repos" / "stale" / "greeting.txt").write_text("Changed during the check\n")
            stale_gate.with_suffix(".release").touch()
            rejected = eventually(lambda: find_run(port, stale, "decision"))
            assert rejected["receipt"] is None and "Files changed during verification" in rejected["decision"]
            request(port, payload={"action": "acknowledge", "id": stale})
            assert request(port)["inbox"] == [blocked]
            print("A checkout change invalidated the in-flight receipt. Acknowledging that decision left the other one waiting.", flush=True)

        before_restart = request(port)
        second.kill()
        second.wait(timeout=5)
        start()
        assert request(port) == before_restart
        proof = {"liveCodex": live, "enginePids": [first.pid, second.pid], "verifierPid": int(verifier),
                 "verified": verified, "decision": exception, "inbox": request(port)["inbox"]}
        (data / "proof.json").write_text(json.dumps(proof, indent=2) + "\n")
        print(f"Receipts and decision persisted after another restart. Evidence: {data / 'proof.json'}", flush=True)
        check_project(data, port, source)
    finally:
        for process in processes:
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=5)
        log.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Use the signed-in Codex CLI instead of the deterministic fixture.")
    parser.add_argument("--data", type=Path, help="New directory in which to retain the repos and evidence.")
    args = parser.parse_args()
    data = args.data.resolve() if args.data else Path(tempfile.mkdtemp(prefix="hangar-autopilot-")).resolve()
    if args.data:
        data.mkdir(mode=0o700)
    print(f"Disposable pilot directory: {data}", flush=True)
    check(data, prepare(data, args.live), free_port(), args.live)


if __name__ == "__main__":
    main()
