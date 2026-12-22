import json
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import url2pathname

from . import checkin, config, handoff, local, session_index, session_library, work


def clean(value, limit=160):
    return handoff._excerpt(value, limit) if isinstance(value, str) else ""


def projects(doc, overlay):
    roots = {}
    for repo in doc["repos"]:
        for site in repo.get("sites", []):
            folder = local.site_path(overlay, site)
            if folder and site.get("role") in config.MAIN_ROLES:
                roots[session_index.norm(folder)] = repo
    return roots


def antigravity(roots, database, now):
    if not database.is_file():
        return [], "No local Antigravity activity database."
    try:
        with closing(sqlite3.connect(database.as_uri() + "?mode=ro", uri=True, timeout=.3)) as db:
            db.row_factory = sqlite3.Row
            rows = db.execute("""SELECT conversation_id,title,step_count,last_modified_time,workspace_uris,status,killed
                                  FROM conversation_summaries ORDER BY last_modified_time DESC LIMIT 40""").fetchall()
    except sqlite3.Error:
        return [], "Antigravity’s local summaries are unavailable."
    result = []
    for row in rows:
        try:
            uris = json.loads(row["workspace_uris"])
            paths = [session_index.norm(url2pathname(urlsplit(u).path)) for u in uris
                     if isinstance(u, str) and u.startswith("file:///")] if isinstance(uris, list) else []
            at = session_library.stamp(row["last_modified_time"])
            timestamp = session_library.iso(at)
            steps = int(row["step_count"])
        except (ValueError, TypeError, OSError, OverflowError):
            continue
        repos = [roots[path] for path in paths if path in roots]
        status = str(row["status"]).removeprefix("CASCADE_RUN_STATUS_").lower()
        if row["killed"]:
            status = "stopped"
        active = status in {"running", "working", "in_progress"} and 0 <= now - at <= 300
        state = "working" if active else status if status in {"idle", "stopped", "failed", "completed"} else "last seen"
        if status in {"waiting_for_input", "waiting_for_user", "needs_input", "awaiting_user_input", "waiting_for_approval"}:
            state = "needs input"
        result.append({"id": "antigravity:" + str(row["conversation_id"]), "agent": "antigravity",
                       "title": clean(row["title"]) or (repos[0]["name"] if repos else "Antigravity conversation"),
                       "state": state, "at": timestamp, "source": "Antigravity summary",
                       "repos": [r["fullName"] for r in repos if r.get("fullName")],
                       "project": " · ".join(r["name"] for r in repos) or "Unmapped workspace",
                       "summary": f"{steps} recorded steps", "events": []})
    return result, None


def records(path):
    if not path or path.is_symlink():
        return
    for line in reversed(checkin._lines(path, tail=True, size=98304)):
        record = checkin._record(line)
        if not record or record.get("isSidechain") or record.get("isMeta"):
            continue
        yield record


def input_request(history):
    answered = set()
    for record in history:
        kind = record.get("type")
        msg = record.get("message")
        content = msg.get("content") if isinstance(msg, dict) else None
        blocks = [b for b in content if isinstance(b, dict)] if isinstance(content, list) else []
        payload = record.get("payload")
        event = payload.get("type") if isinstance(payload, dict) else None
        if kind == "user":
            results = [b.get("tool_use_id") for b in blocks if b.get("type") == "tool_result"]
            if not results:
                break
            answered.update(i for i in results if isinstance(i, str))
        if kind == "assistant" and any(b.get("type") == "tool_use" and b.get("name") in {"AskUserQuestion", "ExitPlanMode"}
                                       and isinstance(b.get("id"), str) and b["id"] not in answered for b in blocks):
            return record.get("timestamp") or True
        if kind == "event_msg" and event in {"task_started", "task_complete", "turn_aborted", "user_message"}:
            break
        if kind == "response_item" and event in {"function_call_output", "custom_tool_call_output"}:
            if isinstance(payload.get("call_id"), str):
                answered.add(payload["call_id"])
        if kind == "response_item" and event in {"function_call", "custom_tool_call"}:
            name = str(payload.get("name", "")).split(".")[-1]
            if name == "request_user_input_async" or (name == "request_user_input" and str(payload.get("call_id")) not in answered):
                return record.get("timestamp") or True
    return None


def mark_input(row, history, status=None):
    at = input_request(history)
    if at or (status and (status.get("category") == "blocked" or status.get("needsAction"))):
        row.update(state="needs input", inputAt=at if isinstance(at, str) else row["at"])


def recent_events(history):
    events = []
    for record in history:
        kind, payload = record.get("type"), record.get("payload")
        message = record.get("message")
        if kind == "assistant" and not isinstance(message, dict):
            continue
        if kind not in ("assistant", "response_item", "event_msg"):
            continue
        if kind != "assistant" and not isinstance(payload, dict):
            continue
        tools = []
        if kind == "assistant":
            content = message.get("content")
            if isinstance(content, list):
                tools = [b.get("name") for b in content if isinstance(b, dict) and b.get("type") == "tool_use"]
        elif kind == "response_item" and payload.get("type") in ("function_call", "custom_tool_call"):
            tools = [payload.get("name")]
        elif kind == "event_msg" and payload.get("type") == "item_completed":
            item = payload.get("item")
            if isinstance(item, dict) and item.get("type") == "FileChange" and item.get("status") == "completed":
                tools = ["Updated files"]
        text = clean(checkin._said(record, "agent"), 270)
        if text or tools:
            events.append({"at": record.get("timestamp"), "message": text, "tool": clean(tools[-1], 65) if tools else ""})
        if len(events) >= 5:
            break
    return events


def job_events(job):
    events = []
    for event in job["output"][-6:]:
        text = event["text"]
        if text.startswith("Ran "):
            text = "Ran a command"
        elif text.startswith(("Read ", "Edited ", "Changed ", "Wrote ", "Searched ", "Fetched ")):
            text = text.split(" ", 1)[0] + " project context"
        elif text.startswith(("{", "[")):
            continue
        events.append({"at": event["at"], "message": clean(text, 250), "tool": ""})
    return events


def snapshot(doc, overlay):
    now = time.time()
    roots = projects(doc, overlay)
    by_id = {r["id"]: r for r in doc["repos"]}
    data = session_library.snapshot(doc, overlay, now=now)
    entries = {(e["provider"], e["id"]): (Path(p), e) for p, e in session_index.collect()["files"].items()}
    jobs = work.snapshot()["jobs"]
    continued = {j["handoff"]["origin"]: j["id"] for j in jobs if j.get("handoff")}
    seen, result = set(), []
    limited = {s["id"]: s for s in data["sessions"] if s.get("claudeLimit") and not s.get("archived")}
    for job in jobs:
        sid = job.get("session")
        provider = job["provider"]
        if sid and (provider, sid) in entries:
            if provider == "claude" and job.get("claudeLimit"):
                continue
            transcript = entries[(provider, sid)][1]
            last = session_library.stamp(transcript.get("lastEventAt") or transcript.get("updatedAt"))
            if job["state"] in ("running", "stopping") or last <= session_library.stamp(job.get("endedAt")):
                seen.add((provider, sid))
        repo = by_id.get(job["repo"], {})
        task = job["prompt"].split("User task (authoritative):\n")[-1]
        row = {"id": "job:" + job["id"], "agent": provider, "title": clean(task) or job["project"],
               "state": job["state"], "at": job.get("endedAt") or job["startedAt"], "source": "Hangar job",
               "repos": [repo["fullName"]] if repo.get("fullName") else [], "project": job["project"],
               "summary": "From Claude" if job.get("handoff") else "Hangar job", "events": job_events(job)}
        if job["state"] == "running" and (provider, sid) in entries:
            mark_input(row, records(entries[(provider, sid)][0]))
        if job.get("claudeLimit") and job["state"] == "failed":
            linked = next((j["id"] for j in jobs if j.get("handoff", {}).get("job") == job["id"]), None)
            if linked:
                row.update(state="handed off", continued=linked)
            elif not any(j.get("session") == sid and j["provider"] == "claude" for j in jobs[:jobs.index(job)] if sid):
                row.update(state="limit", transfer={"job": job["id"]})
        result.append(row)
    counts = {}
    for item in data["sessions"]:
        agent, sid = item["provider"], item["id"]
        if item["archived"] or item.get("probe") or (agent, sid) in seen:
            continue
        is_limit = agent == "claude" and sid in limited
        if not is_limit and not item["working"] and counts.get(agent, 0) >= 14:
            continue
        counts[agent] = counts.get(agent, 0) + 1
        path, entry = entries.get((agent, sid), (None, {}))
        cwd = entry.get("cwd")
        repo = roots.get(session_index.norm(cwd)) if cwd else None
        repos = [by_id[p["id"]] for p in item["projects"] if p["id"] in by_id]
        if repo:
            repos = [repo]
        state = "working" if item["working"] else item.get("state")
        if state not in ("completed", "working", "interrupted") or state == "working" and not item["working"]:
            state = "last seen"
        history = list(records(path))
        row = {"id": agent + ":" + sid, "agent": agent, "title": clean(item["title"]),
               "repos": [r["fullName"] for r in repos if r.get("fullName")],
               "project": " · ".join(r["name"] for r in repos[:2]) or "Unmapped workspace",
               "summary": clean(item["summary"]), "state": state, "at": item["activityAt"],
               "source": "Indexed session", "events": recent_events(history)}
        if not is_limit and state != "interrupted":
            mark_input(row, history, item.get("status") if not item["working"] else None)
        if is_limit:
            linked = continued.get(item.get("limitOrigin"))
            if linked:
                row.update(state="handed off", continued=linked)
            elif not repo or not cwd or not (Path(cwd) / ".git").is_dir():
                row.update(state="needs folder", project="Choose project on desktop",
                           summary="Claude stopped outside a single original checkout. Open the intended project on your computer.")
            else:
                row.update(state="limit", transfer={"session": sid}, blocked=item["protected"] or item["working"],
                           origin=item.get("limitOrigin"))
        result.append(row)
    agy, error = antigravity(roots, Path.home() / ".gemini/antigravity/conversation_summaries.db", now)
    result.extend(agy)
    result.sort(key=lambda row: session_library.stamp(row["at"]), reverse=True)
    return {"rows": result, "antigravityError": error, "observedAt": datetime.now(timezone.utc).isoformat()}
