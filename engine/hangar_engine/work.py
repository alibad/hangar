"""Owner-started coding jobs. Fixed agent commands, overlay-resolved folders, no shell.

Only processes started by this server are controllable. Transcript history remains
separate: an old JSONL cannot establish that a process is alive.
"""
import collections
import hashlib
import os
import re
import subprocess
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from . import claude_limits, config, launch, local

_lock = threading.RLock()
_jobs = {}
_processes = {}
_loaded = False
MAX_ACTIVE = 2


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def command(provider, folder, prompt, session=None, read_dirs=None, sealed=False, handoff=False):
    """read_dirs makes a read-only job: no session is kept, and Claude gets only reading tools.
    Codex's sandbox is not enforced on every platform, so its read-only job relies on the task wording too.
    sealed is for a job that reads your own private notes rather than a project: Claude also runs without your MCP
    servers and settings, and its file tools stay inside the job's folders."""
    exe = launch.cli(provider)
    if not exe:
        raise ValueError(f"The {provider} CLI is not installed on this machine.")
    if os.name == "nt" and str(exe).lower().endswith((".cmd", ".bat")):
        exe = launch.bundled_cli(provider)
        if not exe:
            raise ValueError("Install the desktop agent's native executable to run managed jobs on Windows.")
    if provider == "codex" and read_dirs is not None:
        return [exe, "exec", "--json", "--ephemeral", "--sandbox", "read-only", "--skip-git-repo-check",
                *(["--ignore-user-config"] if sealed else []), "--cd", str(folder), "-"]
    if provider == "claude" and read_dirs is not None:
        return [exe, "--print", "--verbose", "--output-format", "stream-json", "--no-session-persistence"] + \
            (["--restricted", "--strict-mcp-config"] if sealed else []) + \
            ["--tools", "Read", "Grep", "Glob"] + [arg for d in read_dirs for arg in ("--add-dir", str(d))]
    if provider == "codex":
        if handoff:
            return [exe, "exec", "--sandbox", "workspace-write", "--json", "--cd", str(folder), "-"]
        return [exe, "--cd", str(folder), "exec", "resume", "--json", session, "-"] if session else [exe, "exec", "--json", "--cd", str(folder), "-"]
    if provider == "claude":
        return [exe, "--print", "--verbose", "--output-format", "stream-json"] + (["--resume", session] if session else [])
    raise ValueError("Choose Claude or Codex.")


def short(path, folder):
    """A path as the project sees it."""
    path, root = str(path or ""), str(folder or "")
    return path[len(root):].lstrip("\\/") if root and path.lower().startswith(root.lower()) else path


def step(block, folder):
    """One line a person can read for an assistant block: its words, or what a tool call did."""
    if block.get("type") == "text":
        return block.get("text", "")
    name, args = block.get("name", ""), block.get("input") or {}
    target = short(args.get("file_path") or args.get("path") or args.get("notebook_path") or "", folder)
    lines = {"Read": f"Read {target}", "Edit": f"Edited {target}", "MultiEdit": f"Edited {target}", "Write": f"Wrote {target}",
             "NotebookEdit": f"Edited {target}", "Grep": f"Searched for \"{args.get('pattern', '')}\"", "Glob": f"Looked for {args.get('pattern', '')}",
             "Bash": f"Ran {args.get('command', '')}", "WebFetch": f"Read {args.get('url', '')}", "WebSearch": f"Searched the web for {args.get('query', '')}",
             "TodoWrite": "Updated its plan", "Task": f"Asked a helper agent: {args.get('description', '')}"}
    return lines.get(name, f"Used {name}")[:300]


def sign_in_hint(text):
    """A plain next step when the agent's own command-line sign-in has lapsed."""
    if re.search(r"Failed to authenticate|OAuth access token|401\b.*(token|auth)|Not logged in|Please run /login", text or "", re.I):
        return "The agent's command-line sign-in has expired. Use Sign in in Hangar, or sign in again in a terminal, then try again."
    return None


def failure_hint(text):
    """A plain next step for failures the owner fixes on the machine, not in the task."""
    if re.search(r"unknown option|unexpected argument|unrecognized (option|argument)", text or "", re.I):
        return "This agent's command-line tool is too old for Hangar's options. Update Claude Code or Codex, then try again."
    return sign_in_hint(text)


def sign_in_failures():
    """Each agent whose most recent finished job failed on sign-in, with when that job ended; a later success clears it."""
    latest = {}
    for job in snapshot()["jobs"]:  # newest first
        if job.get("endedAt") and job["provider"] not in latest:
            latest[job["provider"]] = job
    return {p: job["endedAt"] for p, job in latest.items() if job["state"] == "failed" and sign_in_hint(" ".join(o["text"] for o in job["output"]))}


def signed_out():
    return list(sign_in_failures())


def checkout(doc, overlay, rid):
    """The project and its main checkout folder on this machine."""
    repo = next((r for r in doc["repos"] if r["id"] == rid), None)
    site = next((s for s in (repo or {}).get("sites", []) if s.get("role") in config.MAIN_ROLES), None)
    folder = local.site_path(overlay, site) if site else None
    if not folder or not folder.is_dir():
        raise ValueError("This project has no main checkout on this machine.")
    return repo, folder


def checkout_id(folder):
    return hashlib.sha256(os.fsencode(os.path.normcase(str(folder.resolve())))).hexdigest()


def note(jid, text):
    with _lock:
        if jid in _jobs:
            _jobs[jid]["output"].append({"at": now(), "text": text})
            config.write_json(config.LOCAL / "work-history.json", snapshot())


def snapshot():
    global _loaded
    with _lock:
        if not _loaded:
            _loaded = True
            history = config.read_json(config.LOCAL / "work-history.json", {}) or {}
            for job in history.get("jobs", [])[:40][::-1]:
                if not isinstance(job, dict) or not isinstance(job.get("id"), str):
                    continue
                job["output"] = collections.deque(job.get("output", [])[-120:], maxlen=120)
                if job.get("state") in ("running", "stopping"):
                    job["state"] = "unobserved"
                    job["output"].append({"at": now(), "text": "Hangar restarted. This process may still be running; inspect it before starting another job in this checkout."})
                _jobs[job["id"]] = job
        return {"jobs": [{**job, "output": list(job["output"])} for job in reversed(list(_jobs.values()))],
                "limit": MAX_ACTIVE, "observedAt": now()}


def start(doc, overlay, body):
    snapshot()
    provider, prompt = body.get("provider"), body.get("prompt")
    if provider not in ("claude", "codex") or not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 8000:
        raise ValueError("Choose an agent and enter a task (up to 8,000 characters).")
    repo, _ = checkout(doc, overlay, body.get("repo"))
    session = body.get("session")
    if session:
        from . import session_library
        valid = session_library.snapshot(doc, overlay)["sessions"]
        if not any(s["id"] == session and s["provider"] == provider and s["canResume"] and not s["archived"]
                   and any(p["id"] == repo["id"] for p in s["projects"]) for s in valid):
            raise ValueError("That session is not indexed for this project on this machine.")
    return begin(doc, overlay, repo["id"], provider, prompt.strip(), session)


def begin(doc, overlay, rid, provider, prompt, session=None, kind="code", read_dirs=None, on_finish=None, label=None, meta=None,
          folder=None, sealed=False):
    """Start a validated job. on_finish(job, reply) runs after the agent exits, with its final reply. meta adds fields
    the console reads (a review job names its review and the session it reviews). folder runs a read-only job that
    belongs to no project (a read across all of them) in a folder of Hangar's own instead of a checkout."""
    snapshot()
    if folder is not None:
        if read_dirs is None or config.LOCAL not in Path(folder).resolve().parents:
            raise ValueError("Only a read-only job in Hangar's own storage can run outside a project.")
        repo = {"id": "", "name": "Every project"}
    else:
        repo, folder = checkout(doc, overlay, rid)
    # A job that cannot sign in fails after it starts; say so before, with the way to fix it.
    from . import agents
    sign = next((a for a in agents.status()["agents"] if a["id"] == provider), None)
    if sign and sign.get("signedIn") is False:
        raise ValueError(f"{sign['name']} needs you to sign in on this machine first. Use Sign in in Hangar, then try again.")
    transfer = (meta or {}).get("handoff")
    folder_id = checkout_id(folder)
    if transfer and (provider != "codex" or session or transfer["checkout"] != folder_id):
        raise ValueError("The handoff needs a fresh Codex session in the original folder.")
    argv = command(provider, folder, prompt, session, read_dirs, sealed, handoff=bool(transfer))
    with _lock:
        if transfer and any(j.get("handoff", {}).get("origin") == transfer["origin"] for j in _jobs.values()):
            raise ValueError("This interruption already has a Codex job. Open it in Hangar jobs.")
        if len(_processes) >= MAX_ACTIVE:
            raise ValueError("Two jobs are already running. Stop or finish one before starting another.")
        # Starting two writers in the same checkout is never an implicit choice.
        if read_dirs is None and any((j["repo"] == repo["id"] or j.get("checkoutId") == folder_id)
                                     and j.get("kind", "code") == "code" and j["state"] in ("running", "stopping", "unobserved")
                                     for j in _jobs.values()):
            raise ValueError("This checkout has an active or unobserved Hangar job. Inspect it before starting another.")
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        process = subprocess.Popen(argv, cwd=folder, stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=config.child_env(agent=True),
                                   stderr=subprocess.STDOUT, creationflags=flags, start_new_session=os.name != "nt")
        jid = uuid.uuid4().hex
        job = {"id": jid, "repo": repo["id"], "project": repo["name"], "provider": provider,
               "prompt": label or prompt, "kind": kind, "checkoutId": folder_id, "state": "running", "startedAt": now(), "endedAt": None,
               "exitCode": None, "output": collections.deque(maxlen=120), "session": session, **(meta or {})}
        _jobs[jid] = job
        _processes[jid] = process
        try:
            config.write_json(config.LOCAL / "work-history.json", snapshot())
        except OSError:
            process.kill()
            process.wait()
            process.stdin.close()
            process.stdout.close()
            del _jobs[jid]
            del _processes[jid]
            raise ValueError("Could not save job state; the agent was stopped before receiving its task.")
        # Keep bounded history. Never discard a live process handle.
        for old in list(_jobs)[:-40]:
            if old not in _processes:
                del _jobs[old]

    def monitor():
        import json
        reply = ""
        watch_limit = provider == "claude" and kind == "code" and read_dirs is None
        limited = result_error = False
        try:
            try:
                process.stdin.write(prompt.encode("utf-8"))
                process.stdin.close()
            except OSError:
                pass
            for raw in iter(lambda: process.stdout.readline(128 * 1024), b""):
                line = raw.decode("utf-8", errors="replace").strip()
                if not line:
                    continue
                text = line[:2000]
                try:
                    event = json.loads(line)
                    if watch_limit:
                        limited = claude_limits.stream_limit(event, limited)
                        if event.get("type") == "result":
                            result_error = event.get("is_error") is True
                    if read_dirs is None and (event.get("thread_id") or event.get("session_id")):  # read-only runs keep no session
                        job["session"] = event.get("thread_id") or event.get("session_id")
                    item = event.get("item") or {}
                    if item.get("type") == "agent_message":
                        reply = item.get("text", "")
                        text = reply[:2000]
                    elif event.get("type") == "assistant":
                        text = "\n".join(step(b, folder) for b in event.get("message", {}).get("content", []) if b.get("type") in ("text", "tool_use"))[:2000]
                    elif item.get("type") == "command_execution":
                        text = f"Ran {item.get('command', '')}"[:300] if event.get("type") == "item.completed" else ""
                    elif item.get("type") == "file_change" and event.get("type") == "item.completed":
                        text = "Changed " + ", ".join(short(c.get("path", ""), folder) for c in item.get("changes", [])[:6])
                    elif item.get("type") == "web_search" and event.get("type") == "item.completed":
                        text = f"Searched the web for {item.get('query', '')}"[:300]
                    elif event.get("type") == "system" and event.get("subtype") == "init":
                        text = f"Started {event.get('model') or 'the agent'} in {short(event.get('cwd') or str(folder), folder) or 'the project folder'}"
                    elif event.get("type") == "result":
                        reply = str(event.get("result") or "")
                        text = (reply or str(event.get("subtype", "")))[:2000]
                    elif event.get("type") == "error" or item.get("type") == "error":
                        text = str(event.get("message") or item.get("message") or "The agent reported an error.")[:600]
                    else:
                        # Hooks, tool results, rate limits and turn markers say nothing a person needs to read.
                        text = ""
                except (ValueError, TypeError, AttributeError):
                    if watch_limit and claude_limits.notice(line):
                        limited = True
                    if len(line) > 600:  # a fragment of an event too large for one read, not a message
                        text = ""
                if text:
                    with _lock:
                        job["output"].append({"at": now(), "text": text})
        finally:
            code = process.wait()
            process.stdout.close()
            with _lock:
                job.update(state="stopped" if job["state"] == "stopping" else "completed" if code == 0 and not result_error else "failed",
                           exitCode=code, endedAt=now())
                if limited and job["state"] == "failed":
                    job["claudeLimit"] = True
                hint = code and failure_hint(" ".join(o["text"] for o in job["output"]))
                if hint:
                    job["output"].append({"at": now(), "text": hint})
                _processes.pop(jid, None)
                config.write_json(config.LOCAL / "work-history.json", snapshot())
            from . import session_index
            session_index.invalidate()
            if on_finish:
                on_finish(job, reply)
    threading.Thread(target=monitor, daemon=True).start()
    return {"id": jid, "started": True}


def stop(jid):
    with _lock:
        process = _processes.get(jid)
        if not process or process.poll() is not None:
            raise ValueError("That job is no longer running in this server.")
        _jobs[jid]["state"] = "stopping"
        if os.name == "nt":
            subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW, timeout=10)
        else:
            import signal
            os.killpg(process.pid, signal.SIGTERM)
    return {"stopping": True}


def acknowledge(jid):
    """Owner explicitly verified an unobserved process outside this server."""
    snapshot()
    with _lock:
        job = _jobs.get(jid)
        if not job or job["state"] != "unobserved":
            raise ValueError("Only an unobserved job can be acknowledged.")
        job.update(state="acknowledged", endedAt=now())
        job["output"].append({"at": now(), "text": "Owner confirmed this job is no longer running."})
        config.write_json(config.LOCAL / "work-history.json", snapshot())
    return {"acknowledged": True}
