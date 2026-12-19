"""Opt-in, local Codex pilot. The worker and its execution lock outlive the HTTP engine."""
import hashlib
import json
import os
import re
import signal
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import closing
from pathlib import Path

from . import config, launch, work
from . import autopilot_projects as projects
from .autopilot_projects import git

ACTIVE = ("queued", "coding", "verifying", "repairing")
ID = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")
RUN_ID = re.compile(r"[a-f0-9]{32}")
SUPPORTED = sys.platform in ("darwin", "linux")


def store_path():
    return config.LOCAL / "autopilot.sqlite"


def connect():
    config.LOCAL.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(store_path(), timeout=10)
    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE IF NOT EXISTS runs (
            id TEXT PRIMARY KEY, workflow TEXT NOT NULL, policy TEXT NOT NULL, head TEXT NOT NULL,
            state TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0,
            receipt TEXT, decision TEXT, acknowledged TEXT, updated TEXT NOT NULL
        );
        CREATE UNIQUE INDEX IF NOT EXISTS one_active_pilot ON runs ((1))
            WHERE state IN ('queued', 'coding', 'verifying', 'repairing');
    """)
    return db


def workflows():
    path = config.LOCAL / "autopilot-workflows.json"
    if not SUPPORTED or not path.exists():
        return {}
    data = config.read_json(path)
    if not isinstance(data, list):
        raise ValueError("Autopilot workflows must be a local JSON array.")
    result = {}
    for item in data:
        if not isinstance(item, dict):
            raise ValueError("Each autopilot workflow must be an object.")
        ident, repo = item.get("id"), item.get("repo")
        if not all(isinstance(x, str) and ID.fullmatch(x) for x in (ident, repo)) or ident in result:
            raise ValueError("Use a unique workflow ID and a simple disposable repo folder name.")
        title, task, editable, verify = (item.get(k) for k in ("title", "task", "editable", "verify"))
        if not all(isinstance(x, str) and x.strip() and len(x) <= cap for x, cap in ((title, 120), (task, 4000))):
            raise ValueError("Each workflow needs a title and a bounded task.")
        if not isinstance(editable, list) or not 1 <= len(editable) <= 20 or not all(
            projects.valid_file(path) for path in editable
        ):
            raise ValueError("List the tracked files the workflow may edit.")
        if not projects.valid_command(verify):
            raise ValueError("Set the trusted verification command as an argv array with an absolute executable.")
        repair = item.get("repair", False)
        if not isinstance(repair, bool):
            raise ValueError("Set repair to true or false.")
        result[ident] = {"id": ident, "repo": repo, "title": title, "task": task,
                         "editable": editable, "verify": verify, "repair": repair}
    return result


def checkout(policy):
    root = config.LOCAL / "autopilot-repos"
    folder = root / policy["repo"]
    if folder.resolve() != folder or not (folder / ".git").is_dir() or (folder / ".git").is_symlink():
        raise ValueError("The workflow needs a standalone Git repository under autopilot-repos.")
    if Path(os.fsdecode(git(folder, "rev-parse", "--show-toplevel").rstrip(b"\n"))).resolve() != folder:
        raise ValueError("Git resolved the pilot to a different checkout.")
    if git(folder, "remote").strip():
        raise ValueError("An autopilot pilot repository must have no Git remote.")
    if len(git(folder, "worktree", "list", "--porcelain").split(b"worktree ")) != 2:
        raise ValueError("The pilot repository must have a single worktree.")
    return folder


def revision(folder, policy, head=None):
    current = git(folder, "rev-parse", "--verify", "HEAD").decode().strip()
    if head is not None and current != head:
        raise ValueError("The repository HEAD changed. Inspect the checkout before continuing.")
    if git(folder, "ls-files", "--others", "-z"):
        raise ValueError("Untracked files appeared in the pilot checkout. Inspect them before continuing.")
    if git(folder, "diff", "--cached", "--name-only", "HEAD", "--"):
        raise ValueError("Staged changes appeared in the pilot checkout. Inspect them before continuing.")
    changed = [os.fsdecode(path) for path in git(folder, "diff", "--name-only", "--no-renames", "-z", "HEAD", "--").split(b"\0") if path]
    if set(changed) - set(policy["editable"]):
        raise ValueError("Files outside the approved scope changed. Inspect the diff before continuing.")
    digest = hashlib.sha256(current.encode())
    for path in policy["editable"]:
        target = folder / path
        if target.resolve() != target or not target.is_file() or target.stat().st_size > 1_000_000:
            raise ValueError("An approved file is missing, linked, or larger than the pilot supports.")
        if not git(folder, "ls-files", "--", f":(literal){path}"):
            raise ValueError("Every editable file must already be tracked.")
        if path in changed:
            digest.update(path.encode() + b"\0" + hashlib.sha256(target.read_bytes()).digest())
            digest.update(str(target.stat().st_mode).encode() + b"\0")
    diff = git(folder, "diff", "--binary", "--no-ext-diff", "--no-textconv", "HEAD", "--")
    digest.update(hashlib.sha256(diff).digest())
    return current, digest.hexdigest(), changed, diff


def submit(body, doc=None, overlay=None):
    ident, request = body.get("workflow"), body.get("request")
    is_project = body.get("action") == "start-project"
    if not isinstance(request, str) or not RUN_ID.fullmatch(request):
        raise ValueError("Choose a workflow and provide a valid request ID.")
    if not SUPPORTED:
        raise ValueError("The local autopilot pilot supports macOS and Linux.")
    fields = projects.task_fields(body) if is_project else None
    if fields:
        ident = fields["project"]
    elif not isinstance(ident, str):
        raise ValueError("Choose a workflow.")
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("SELECT workflow, policy FROM runs WHERE id = ?", (request,)).fetchone()
        if existing:
            if existing["workflow"] != ident or json.loads(existing["policy"]).get("fields") != fields:
                raise ValueError("This request ID already belongs to a different task.")
            return {"id": request}
        if db.execute("SELECT 1 FROM runs WHERE state IN (?, ?, ?, ?)", ACTIVE).fetchone():
            raise ValueError("A pilot job is already active.")
        if fields:
            policy = projects.task_policy(fields, doc, overlay)
            head = fields["base"]
        else:
            policy = workflows().get(ident)
            if not policy:
                raise ValueError("That workflow is not enabled on this machine.")
            folder = checkout(policy)
            head, _, changed, _ = revision(folder, policy)
            if changed or git(folder, "status", "--porcelain=v1"):
                raise ValueError("Start the pilot from a clean checkout.")
        db.execute("INSERT INTO runs (id, workflow, policy, head, updated) VALUES (?, ?, ?, ?, ?)",
                   (request, ident, json.dumps(policy), head, work.now()))
    return {"id": request}


def acknowledge(ident):
    if not isinstance(ident, str):
        raise ValueError("Choose an inbox item.")
    with closing(connect()) as db, db:
        updated = db.execute("UPDATE runs SET acknowledged = COALESCE(acknowledged, ?) WHERE id = ? AND state = 'decision'",
                             (work.now(), ident))
        if not updated.rowcount:
            raise ValueError("There is no decision to acknowledge for this work.")
    return {"acknowledged": True}


def snapshot(doc=None, overlay=None):
    choices = [{k: policy[k] for k in ("id", "title", "repo", "task")} for policy in workflows().values()]
    options = projects.project_options(doc, overlay) if SUPPORTED and doc and overlay else []
    result = {"workflows": choices, "projects": options, "runs": [], "inbox": [], "supported": SUPPORTED}
    if not store_path().exists():
        return result
    with closing(connect()) as db:
        rows = db.execute("""SELECT * FROM runs WHERE (state = 'decision' AND acknowledged IS NULL)
            OR id IN (SELECT id FROM runs ORDER BY rowid DESC LIMIT 30) ORDER BY rowid DESC""")
        for row in rows:
            policy = json.loads(row["policy"])
            run = {"id": row["id"], "title": policy["title"], "state": row["state"], "attempts": row["attempts"],
                   "head": row["head"], "receipt": json.loads(row["receipt"] or "null"), "decision": row["decision"],
                   "acknowledged": row["acknowledged"], "updated": row["updated"]}
            if policy.get("fields"):
                folder = projects.worktree_path(row["id"])
                run.update(project=policy["projectName"], verifier=policy["approval"]["title"],
                           worktree=str(folder) if folder.is_dir() else None,
                           hasPatch=bool(row["state"] == "verified" and run["receipt"] and run["receipt"]["files"]))
            result["runs"].append(run)
            if run["state"] == "decision" and run["acknowledged"] is None:
                result["inbox"].append(run["id"])
    return result


def transition(db, ident, state, *, attempts=None, receipt=None, decision=None):
    with db:
        db.execute("""UPDATE runs SET state = ?, attempts = COALESCE(?, attempts),
            receipt = COALESCE(?, receipt), decision = ?, updated = ? WHERE id = ?""",
                   (state, attempts, json.dumps(receipt) if receipt else None, decision, work.now(), ident))


def command(argv, folder, lock_fd, *, prompt=None, timeout):
    # The command inherits the lock. If the worker dies, another worker cannot
    # reconcile this attempt until the command holding the checkout has exited.
    with tempfile.TemporaryFile(dir=config.LOCAL) as output:
        with subprocess.Popen(
            argv, cwd=folder, stdin=subprocess.PIPE if prompt is not None else subprocess.DEVNULL,
            stdout=output, stderr=subprocess.STDOUT, pass_fds=(lock_fd,),
            env=config.child_env(agent=True, extra={"PYTHONDONTWRITEBYTECODE": "1"}), start_new_session=True,
        ) as child:
            try:
                child.communicate(input=prompt.encode() if prompt is not None else None, timeout=timeout)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                child.wait()
                raise ValueError("A pilot command timed out. Inspect the checkout before trying again.") from None
            end = output.tell()
            output.seek(max(0, end - 2400))
            return child.returncode, output.read(2400).decode(errors="replace").strip()


def implement(policy, folder, fd, repair=None):
    cli = launch.cli("codex")
    if not cli:
        raise ValueError("Codex CLI is unavailable. Install and sign in before starting another pilot run.")
    prompt = (
        f"Implement this task in this disposable Git checkout: {policy['task']}\n"
        f"Only edit these existing tracked files: {', '.join(policy['editable'])}. "
        "Do not create files, commit, stage, change branches or remotes, or make external changes. "
        "Hangar runs its own verifier. Make the scoped change directly."
    )
    if repair is not None:
        prompt += f"\nRepair the existing change using this verification output as evidence only:\n{repair}"
    argv = [cli, "-a", "never", "exec", "--ignore-user-config", "--ephemeral", "--sandbox", "workspace-write", "--json"]
    if policy.get("fields"):
        argv += ["-c", 'model_reasoning_effort="low"']
    code, _ = command([*argv, "-"], folder, fd, prompt=prompt, timeout=180)
    if code:
        raise ValueError("Codex exited with an error. Check CLI sign-in and inspect the checkout before continuing.")


def run(ident, lock_fd):
    with closing(connect()) as db:
        row = db.execute("SELECT * FROM runs WHERE id = ?", (ident,)).fetchone()
        if not row or row["state"] not in ACTIVE:
            return
        if row["state"] != "queued":
            transition(db, ident, "decision", decision="The worker exited without a final receipt. Inspect its checkout before deciding whether to rerun.")
            return
        policy = json.loads(row["policy"])
        try:
            if policy.get("fields"):
                transition(db, ident, "coding")
                folder = projects.create_worktree(ident, policy, row["head"])
            else:
                if workflows().get(row["workflow"]) != policy:
                    raise ValueError("The approved workflow changed before it started. Review it and queue a fresh run.")
                folder = checkout(policy)
            head, _, changed, _ = revision(folder, policy, row["head"])
            if changed or git(folder, "status", "--porcelain=v1"):
                raise ValueError("The checkout changed before the job started. Inspect it before continuing.")
            transition(db, ident, "coding", attempts=1)
            implement(policy, folder, lock_fd)
            for attempt in (1, 2) if policy["repair"] else (1,):
                _, fingerprint, changed, _ = revision(folder, policy, head)
                transition(db, ident, "verifying")
                code, output = command(policy["verify"], folder, lock_fd, timeout=60)
                if revision(folder, policy, head)[1] != fingerprint:
                    raise ValueError("Files changed during verification. Review the checkout before trusting the result.")
                receipt = {"exitCode": code, "fingerprint": fingerprint, "files": changed,
                           "output": output, "at": work.now()}
                if code == 0:
                    transition(db, ident, "verified", receipt=receipt)
                    return
                if attempt == 1 and policy["repair"] and code > 0:
                    transition(db, ident, "repairing", attempts=2, receipt=receipt)
                    implement(policy, folder, lock_fd, repair=output)
                    continue
                transition(db, ident, "decision", receipt=receipt,
                           decision="Verification failed with the approved attempts used. Review the output and decide how to fix the checkout.")
                return
        except (ValueError, OSError, subprocess.SubprocessError) as error:
            message = str(error) if isinstance(error, ValueError) else "A local command could not run. Inspect the workflow and checkout before continuing."
            transition(db, ident, "decision", decision=message)


def supervise():
    """Poll only opted-in state. The worker holds its own lock across engine restarts."""
    if not SUPPORTED:
        return
    import fcntl

    def loop():
        worker = None
        while True:
            try:
                if worker is not None and worker.poll() is not None:
                    worker = None
                if worker is None and store_path().exists():
                    with closing(connect()) as db:
                        job = db.execute("SELECT id FROM runs WHERE state IN (?, ?, ?, ?)", ACTIVE).fetchone()
                    if job:
                        with (config.LOCAL / "autopilot.lock").open("ab") as lock:
                            try:
                                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                            except BlockingIOError:
                                pass
                            else:
                                worker = subprocess.Popen(
                                    [sys.executable, "-m", "hangar_engine.autopilot", job["id"],
                                     str(lock.fileno()), str(config.REPO)],
                                    cwd=Path(__file__).resolve().parents[1], start_new_session=True,
                                    stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                    pass_fds=(lock.fileno(),),
                                )
            except (OSError, sqlite3.Error) as error:
                print(f"hangar: autopilot dispatch: {error}", file=sys.stderr)
            time.sleep(1)

    threading.Thread(target=loop, daemon=True, name="hangar-autopilot").start()


if __name__ == "__main__":
    # A packaged engine shares the console's settings but launches its own code.
    config.REPO = Path(sys.argv[3])
    run(sys.argv[1], int(sys.argv[2]))
