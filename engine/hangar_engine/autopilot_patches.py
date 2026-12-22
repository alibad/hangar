"""Review a verified Autopilot patch and apply it to the project's local main."""
import json
import stat
import subprocess
import tempfile
from contextlib import closing
from pathlib import Path

from . import autopilot, autopilot_projects as projects, config, work
from .autopilot_projects import git


def verified_patch(ident):
    if not autopilot.SUPPORTED or not isinstance(ident, str) or not autopilot.RUN_ID.fullmatch(ident):
        raise ValueError("Choose a verified project run.")
    with closing(autopilot.connect()) as db:
        row = db.execute("SELECT * FROM runs WHERE id = ? AND state = 'verified'", (ident,)).fetchone()
    if row is None:
        raise ValueError("Only verified project runs can be reviewed here.")
    policy = json.loads(row["policy"])
    receipt = json.loads(row["receipt"] or "null")
    if not policy.get("fields") or not receipt or receipt["exitCode"] != 0 or not receipt["files"]:
        raise ValueError("This run has no verified project patch.")

    folder = projects.worktree_path(ident)
    if folder.resolve() != folder or not (folder / ".git").is_file():
        raise ValueError("The verified worktree is no longer available.")
    base, fingerprint, files, patch = autopilot.revision(folder, policy, row["head"])
    if fingerprint != receipt["fingerprint"] or files != receipt["files"]:
        raise ValueError("The worktree changed after verification. Start a fresh run before applying it.")
    if b"\nGIT binary patch\n" in patch or len(patch) > 256 * 1024 or patch.count(b"\n") > 5000:
        raise ValueError("Review in Hangar requires a text patch of at most 256 KiB and 5,000 lines.")
    try:
        diff = patch.decode("utf-8")
    except UnicodeDecodeError:
        raise ValueError("Review in Hangar requires a UTF-8 text patch.") from None
    return policy, folder, patch, {"base": base, "fingerprint": fingerprint, "files": files, "diff": diff}


def same_file(source, verified):
    if source.resolve() != source or not source.is_file():
        return False
    a, b = source.stat(), verified.stat()
    return (a.st_size == b.st_size and (a.st_mode & stat.S_IXUSR) == (b.st_mode & stat.S_IXUSR)
            and source.read_bytes() == verified.read_bytes())


def main_head(source):
    try:
        branch = git(source, "symbolic-ref", "--quiet", "HEAD").strip()
    except subprocess.CalledProcessError:
        branch = None
    if branch != b"refs/heads/main":
        raise ValueError("Switch the project's main checkout to the main branch, then refresh the review.")
    return git(source, "rev-parse", "--verify", "HEAD").decode().strip()


def prepare(ident, doc, overlay):
    policy, folder, patch, review = verified_patch(ident)
    source = Path(policy["source"])
    review.update(project=policy["projectName"], status="blocked", targetHead=None)
    try:
        _, current = work.checkout(doc, overlay, policy["fields"]["project"])
        if current.resolve() != source or Path(git(source, "rev-parse", "--show-toplevel").decode().rstrip("\n")) != source:
            raise ValueError("The project's main checkout moved. Start a fresh run for the current checkout.")
        head = main_head(source)
        review["targetHead"] = head
        try:
            git(source, "merge-base", "--is-ancestor", review["base"], head)
        except subprocess.CalledProcessError:
            raise ValueError("Main no longer contains the verified base. Start a fresh run from main.") from None
        paths = [f":(literal){path}" for path in review["files"]]
        if git(source, "diff", "--cached", "--no-renames", "--name-only", head, "--", *paths):
            raise ValueError("The patch overlaps staged changes in main. Resolve them, then refresh the review.")
        if all(same_file(source / path, folder / path) for path in review["files"]):
            review["status"] = "present"
        else:
            if git(source, "diff", "--no-renames", "--name-only", review["base"], head, "--", *paths):
                raise ValueError("Main changed files in this patch after verification. Start a fresh run from main.")
            try:
                git(source, "apply", "--check", "--index", "--whitespace=nowarn", "-", stdin=patch)
            except subprocess.CalledProcessError:
                raise ValueError("The patch overlaps local changes or cannot apply cleanly. Resolve the overlap, then refresh the review.") from None
            review["status"] = "ready"
    except (OSError, subprocess.SubprocessError, ValueError) as error:
        review["message"] = str(error) if isinstance(error, ValueError) else "The main checkout is unavailable."
    return review, source, patch


def review(ident, doc, overlay):
    return prepare(ident, doc, overlay)[0]


def apply(body, doc, overlay):
    if not autopilot.SUPPORTED:
        raise ValueError("Autopilot runs on macOS and Linux.")
    import fcntl

    with (config.LOCAL / "autopilot-apply.lock").open("ab") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("Another Autopilot patch is applying. Refresh this review and try again.") from None
        result, source, patch = prepare(body.get("id"), doc, overlay)
        if result["fingerprint"] != body.get("fingerprint") or result["targetHead"] != body.get("targetHead"):
            raise ValueError("The patch or main changed since you opened this review. Refresh and review it again.")
        if result["status"] == "present":
            return {"status": "present"}
        if result["status"] != "ready":
            raise ValueError(result["message"])

        # --index checks the exact preimage. Give Git a private index so the
        # project keeps its existing staged changes and this patch is unstaged.
        with tempfile.TemporaryDirectory(dir=config.LOCAL) as directory:
            index = Path(directory) / "index"
            git(source, "read-tree", result["targetHead"], index=index)
            git(source, "update-index", "--", *result["files"], index=index)
            if git(source, "diff", "--cached", "--name-only", result["targetHead"], "--", index=index):
                raise ValueError("The affected files changed during apply. Refresh the review.")
            if main_head(source) != result["targetHead"]:
                raise ValueError("Main moved during apply. Refresh and review the patch again.")
            try:
                git(source, "apply", "--index", "--whitespace=nowarn", "-", stdin=patch, index=index)
            except subprocess.CalledProcessError:
                raise ValueError("The checkout changed or Git could not apply the patch. Refresh the review.") from None
    return {"status": "applied"}
