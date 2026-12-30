"""Pull all and push all: look at every project first, then pull and push exactly what you saw.

Looking fetches each folder from GitHub, which updates what git knows about GitHub and none of your files. Acting uses
gitops: fast-forward pulls and plain pushes. A folder that needs a decision is never touched; it says why instead.
"""
import subprocess
from concurrent.futures import ThreadPoolExecutor, as_completed

from . import gitops, local

AT_ONCE = 8
SUBJECTS = 5


def _where(site):
    return f"{site['root']}:{site['rel']}"


def _unpushed(site):
    """The same rule as the map's "to push": commits no branch on GitHub holds yet."""
    return (site.get("ahead") or 0) > 0 and not site.get("aheadOnRemote") and not (site.get("spare") or {}).get("commitsElsewhere")


def folders(doc, ids=None):
    """The folders worth a look: each project's main one, and any other of its folders with commits GitHub doesn't have."""
    wanted = set(ids) if ids is not None else None
    out = []
    for repo in doc["repos"]:
        if repo.get("kind") == "vendor" or (wanted is not None and repo["id"] not in wanted):
            continue
        for site in repo.get("sites") or []:
            if site.get("role") in ("canonical", "orphan") or _unpushed(site):
                out.append((repo, site))
    return out


def _read(folder, *args):
    """Exactly what git printed, or None. Never takes the index lock, so it can't get in the way of work in the folder."""
    r = subprocess.run(["git", "--no-optional-locks", "-C", str(folder), *args], capture_output=True, text=True, encoding="utf-8", errors="replace",
                       timeout=60, env=gitops.ENV, stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return r.stdout if r.returncode == 0 else None


def _lines(folder, *args):
    return [line for line in (_read(folder, *args) or "").splitlines() if line.strip()]


def _changed(folder):
    """Paths with uncommitted changes. A new folder is one entry that ends with a slash."""
    text = _read(folder, "status", "--porcelain", "-z")
    if text is None:
        return None
    paths, entries = [], iter(text.split("\0"))
    for entry in entries:
        if entry:
            paths.append(entry[3:])
            if entry[0] in "RC":  # a rename names its old path next
                next(entries, None)
    return paths


def look(folder):
    """What a pull or push would do in one folder, after asking GitHub. `state` is one of: pull, push, current, or a reason to leave it."""
    dirty = _changed(folder)
    if dirty is None:
        return {"state": "failed", "message": "Git could not read this folder."}
    branch, remote, merge = gitops._tracking(folder)
    base = {"branch": branch, "dirty": len(dirty), "head": gitops._out(folder, "rev-parse", "HEAD")}
    if not branch:
        return {**base, "state": "detached", "message": "It is on a single commit, not on a branch."}
    if not remote or not merge:
        return {**base, "state": "unlinked", "message": f"{branch} is not linked to a branch on GitHub."}
    code, text = gitops._git(folder, "fetch", "--quiet", remote, timeout=60)
    if code:
        return {**base, "state": "failed", "message": "Could not reach GitHub: " + gitops._first_line(text, "fatal", "error", "ERROR")}
    counts = (_read(folder, "rev-list", "--left-right", "--count", "HEAD...@{u}") or "").split()
    if len(counts) != 2:
        return {**base, "state": "unlinked", "message": f"The branch {branch} was linked to is no longer on GitHub."}
    ahead, behind = map(int, counts)
    base.update(ahead=ahead, behind=behind)
    if behind:
        base["incoming"] = _lines(folder, "log", "--format=%s", f"-{SUBJECTS}", "HEAD..@{u}")
    if ahead:
        base["outgoing"] = _lines(folder, "log", "--format=%s", f"-{SUBJECTS}", "@{u}..HEAD")
    if ahead and behind:
        return {**base, "state": "diverged", "message": f"{ahead} here and {behind} on GitHub went different ways. It needs a merge or a rebase."}
    if behind:
        coming = [p for p in (_read(folder, "diff", "--name-only", "--no-renames", "-z", "HEAD", "@{u}") or "").split("\0") if p]
        clash = sorted({p for p in dirty if (any(c.startswith(p) for c in coming) if p.endswith("/") else p in coming)})
        if clash:
            more = f" and {len(clash) - 2} more" if len(clash) > 2 else ""
            return {**base, "state": "overlap", "message": f"Uncommitted changes touch files GitHub also changed ({', '.join(clash[:2])}{more}). Commit them first."}
        return {**base, "state": "pull"}
    if ahead:
        if merge != f"refs/heads/{branch}":
            return {**base, "state": "othername", "message": f"{branch} is linked to {merge.rsplit('/', 1)[-1]} on GitHub, a branch with another name."}
        return {**base, "state": "push"}
    return {**base, "state": "current"}


def _row(repo, site):
    return {"repo": repo["id"], "name": repo["name"], "where": _where(site), "folder": site["rel"], "role": site.get("role"),
            "public": repo.get("private") is False, "url": repo.get("url")}


def _each(jobs, one, report):
    """Run `one` over the jobs, several at a time, reporting each as it ends."""
    with ThreadPoolExecutor(max_workers=AT_ONCE) as pool:
        for done in as_completed([pool.submit(one, *job) for job in jobs]):
            report(done.result())


def check(doc, overlay, ids, busy, report):
    def one(repo, site):
        row = _row(repo, site)
        if site.get("role") == "orphan":
            return {**row, "state": "local", "dirty": site.get("dirty") or 0, "message": "It is only on this machine: there is no repository on GitHub yet."}
        folder = local.site_path(overlay, site)
        if not folder or not folder.is_dir():
            return {**row, "state": "failed", "message": "That folder is no longer here."}
        try:
            found = look(folder)
        except Exception as error:  # one odd folder never hides the others
            return {**row, "state": "failed", "message": str(error)}
        if repo["id"] in busy and found["state"] in ("pull", "push"):
            return {**row, **found, "state": "busy", "message": "An agent is working in it now."}
        return {**row, **found}
    _each(folders(doc, ids), one, report)


def chosen(doc, body):
    """The folders asked for, each found again in this machine's own index: a request never names a path."""
    known = {(repo["id"], _where(site)): (repo, site) for repo, site in folders(doc)}
    jobs = []
    for action in ("pull", "push"):
        rows = body.get(action) or []
        if not isinstance(rows, list):
            raise ValueError("Choose what to pull and push.")
        for row in rows:
            found = known.get((row.get("repo"), row.get("where"))) if isinstance(row, dict) else None
            if not found:
                raise ValueError("A chosen folder is no longer in Hangar's list. Look again.")
            head = row.get("head")
            jobs.append((action, *found, head if isinstance(head, str) else None))
    if not jobs or len(jobs) > 400:
        raise ValueError("Choose what to pull and push.")
    return jobs


def act(overlay, jobs, busy, report):
    def one(action, repo, site, head):
        row = {**_row(repo, site), "action": action}
        folder = local.site_path(overlay, site)
        if not folder or not folder.is_dir():
            return {**row, "status": "failed", "message": "That folder is no longer here."}
        if repo["id"] in busy:
            return {**row, "status": "skipped", "message": "An agent is working in it now."}
        # Push what you looked at, and nothing that was committed since.
        if action == "push" and head and gitops._out(folder, "rev-parse", "HEAD") != head:
            return {**row, "status": "skipped", "message": "It has new commits since you looked. Look again to see them first."}
        try:
            return {**row, **(gitops.pull if action == "pull" else gitops.push)(folder)}
        except Exception as error:
            return {**row, "status": "failed", "message": str(error)}
    _each(jobs, one, report)
