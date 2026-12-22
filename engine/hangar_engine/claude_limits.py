import hashlib
import json
import re


_NOTICE = re.compile(
    r"^(?:(?:API Error:\s*(?:429\s*)?)|(?:Error:\s*))?"
    r"(?:(?:you(?:['’]ve| have)? (?:hit|reached|exceeded) (?:your |the )?)"
    r"(?:(?:claude(?: code)? |5[- ]hour )?(?:session|weekly|usage|token|rate|daily|monthly|plan|model|context(?: window)?) )?limit"
    r"|(?:claude(?: code| ai)? )?(?:session|weekly|usage|token|rate|daily|monthly|context(?: window)?) limit (?:reached|exceeded)"
    r"|(?:prompt is too long|context window (?:is )?full))\b", re.I)


def notice(text):
    return isinstance(text, str) and bool(_NOTICE.match(text.strip()[:200]))


def origin(sid, record):
    marker = record.get("uuid") or record.get("timestamp") or record
    return hashlib.sha256(json.dumps([sid, marker], sort_keys=True).encode()).hexdigest()


def assistant_limit(event):
    if event.get("type") != "assistant" or event.get("isSidechain") or event.get("isMeta"):
        return False
    message = event.get("message") or {}
    if not isinstance(message, dict):
        return False
    error = event.get("error")
    if error in ("rate_limit", "rate_limit_error", "context_window_exceeded", "quota_exceeded"):
        return True
    if error or not (event.get("isApiErrorMessage") or message.get("model") == "<synthetic>"):
        return False
    content = message.get("content")
    return notice(content) or (isinstance(content, list) and any(
        isinstance(block, dict) and block.get("type") == "text" and notice(block.get("text")) for block in content))


def stream_limit(event, previous):
    kind = event.get("type")
    if kind == "rate_limit_event":
        info = event.get("rate_limit_info") or {}
        return isinstance(info, dict) and info.get("status") == "rejected"
    if kind == "assistant":
        return assistant_limit(event)
    if kind == "result":
        if event.get("is_error") is False or event.get("subtype") == "success" and not event.get("is_error"):
            return False
        if event.get("subtype") in ("error_max_turns", "error_max_budget_usd"):
            return False
        return notice(event.get("result")) or any(notice(e) for e in (event.get("errors") or [])) or previous
    if kind == "error":
        error = event.get("error") or {}
        return notice(event.get("message")) or (isinstance(error, dict) and (
            error.get("type") in ("rate_limit_error", "quota_exceeded", "context_window_exceeded")
            or notice(error.get("message"))))
    return previous
