"""Approved project verifiers and private worktrees for Autopilot."""
import os
import re
import subprocess
from pathlib import Path

from . import config, work

SHA = re.compile(r"[a-f0-9]{40}(?:[a-f0-9]{24})?")
WORKFLOWS = ".github/workflows/"


def git(folder, *args, timeout=10, stdin=None, index=None):
    env = config.child_env(agent=True, extra={
        "GIT_OPTIONAL_LOCKS": "0", "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull,
    })
    if index is not None:
        env["GIT_INDEX_FILE"] = str(index)
    return subprocess.check_output(
        ["git", "-c", "core.hooksPath=/dev/null", "-C", str(folder), *args],
        input=stdin, stderr=subprocess.DEVNULL, timeout=timeout,
        env=env,
    )


def valid_file(path):
    return (isinstance(path, str) and 1 <= len(path) <= 512 and not path.startswith(WORKFLOWS)
            and not re.search(r"[\x00-\x1f\ud800-\udfff]", path)
            and all(part not in ("", ".", "..", ".git") for part in path.split("/")))


def valid_command(argv):
    return (isinstance(argv, list) and 1 <= len(argv) <= 20
            and all(isinstance(arg, str) and arg and "\0" not in arg for arg in argv)
            and Path(argv[0]).is_absolute())


def approvals():
    path = config.LOCAL / "autopilot-projects.json"
    raw = config.read_json(path) if path.exists() else {}
    if not isinstance(raw, dict):
        raise ValueError("Autopilot project approvals must be a local JSON object.")
    approved = {}
    for project, entries in raw.items():
        if not isinstance(entries, list) or not entries:
            raise ValueError("List the approved verifiers for each Autopilot project.")
        verifiers = {}
        for entry in entries:
            if not isinstance(entry, dict):
                raise ValueError("Each approved verifier must be an object.")
            ident, title, argv = (entry.get(key) for key in ("id", "title", "verify"))
            repair = entry.get("repair", False)
            if (not isinstance(ident, str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,63}", ident)
                    or ident in verifiers or not isinstance(title, str) or not title.strip()
                    or not valid_command(argv) or not isinstance(repair, bool)):
                raise ValueError("Give each verifier a unique ID, title, and an absolute command.")
            verifiers[ident] = {"id": ident, "title": title, "verify": argv, "repair": repair}
        approved[project] = verifiers
    return approved


def project_options(doc, overlay):
    options = []
    for ident, verifiers in approvals().items():
        try:
            repo, folder = work.checkout(doc, overlay, ident)
        except ValueError:
            continue
        options.append({
            "id": ident, "name": repo["name"], "path": str(folder),
            "verifiers": [{"id": item["id"], "title": item["title"],
                           "verify": item["verify"], "repair": item["repair"]} for item in verifiers.values()],
        })
    return options


def source_for(doc, overlay, ident):
    verifiers = approvals().get(ident)
    if not verifiers:
        raise ValueError("This project has no approved Autopilot verifier.")
    if not doc or not overlay:
        raise ValueError("Scan this machine before starting a project task.")
    repo, folder = work.checkout(doc, overlay, ident)
    source = folder.resolve()
    if Path(os.fsdecode(git(source, "rev-parse", "--show-toplevel").rstrip(b"\n"))).resolve() != source:
        raise ValueError("Git resolved this project to a different checkout.")
    return repo, source, verifiers


def committed_files(source, base):
    files = []
    for record in git(source, "ls-tree", "-rz", base).split(b"\0"):
        if not record:
            continue
        metadata, filename = record.split(b"\t", 1)
        path = os.fsdecode(filename)
        if metadata.startswith((b"100644 ", b"100755 ")) and valid_file(path):
            files.append(path)
    return files


def file_options(doc, overlay, project):
    _, source, _ = source_for(doc, overlay, project)
    base = git(source, "rev-parse", "--verify", "HEAD").decode().strip()
    return {"base": base, "files": committed_files(source, base)}


def task_fields(body):
    task = body.get("task")
    base, project, verifier, editable = (body.get(k) for k in ("base", "project", "verifier", "editable"))
    if not isinstance(task, str) or not task.strip() or len(task) > 4000:
        raise ValueError("Describe the task in 4,000 characters or fewer.")
    if not all(isinstance(value, str) and value for value in (project, verifier, base)) or not SHA.fullmatch(base):
        raise ValueError("Choose a project and verifier, then load the project files.")
    if (not isinstance(editable, list) or not 1 <= len(editable) <= 20
            or not all(valid_file(p) for p in editable) or len(set(editable)) != len(editable)):
        raise ValueError("Choose one to twenty tracked files for this task.")
    return {"task": task.strip(), "base": base, "project": project, "verifier": verifier, "editable": editable}


def task_policy(fields, doc, overlay):
    repo, source, verifiers = source_for(doc, overlay, fields["project"])
    chosen = verifiers.get(fields["verifier"])
    if not chosen:
        raise ValueError("Choose an approved verifier for this project.")
    head = git(source, "rev-parse", "--verify", "HEAD").decode().strip()
    if fields["base"] != head:
        raise ValueError("The project HEAD changed. Reload the project files before starting.")
    if not set(fields["editable"]).issubset(committed_files(source, head)):
        raise ValueError("An editable file is absent or outside the committed project files.")
    return {"title": fields["task"].splitlines()[0][:120], "task": fields["task"],
            "editable": fields["editable"], "verify": chosen["verify"], "repair": chosen["repair"],
            "source": str(source), "projectName": repo["name"], "fields": fields, "approval": chosen}


def worktree_path(ident):
    return config.LOCAL / "autopilot-worktrees" / ident / "checkout"


def create_worktree(ident, policy, head):
    fields = policy["fields"]
    if approvals().get(fields["project"], {}).get(fields["verifier"]) != policy["approval"]:
        raise ValueError("The project verifier approval changed. Review it and start a fresh task.")
    folder = worktree_path(ident)
    parent = folder.parent
    parent.mkdir(mode=0o700, parents=True)
    source = Path(policy["source"])
    mirror = parent / "source.git"
    fmt = git(source, "rev-parse", "--show-object-format").decode().strip()
    git(parent, "init", "--bare", "--template=", f"--object-format={fmt}", str(mirror))
    # Fetch the pinned commit into private Git metadata. The source's index,
    # uncommitted files, refs, hooks and remotes stay with the original checkout.
    git(mirror, "fetch", "--depth=1", "--no-tags", "--no-recurse-submodules", "--", str(source), head, timeout=90)
    git(mirror, "worktree", "add", "--detach", "--no-checkout", str(folder), head, timeout=60)
    git(folder, "sparse-checkout", "set", "--no-cone", "--stdin", stdin=b"/*\n!/.github/workflows/\n", timeout=60)
    git(folder, "reset", "--hard", head, timeout=60)
    return folder
