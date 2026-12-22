"""Open a repo's folder in a coding agent (Claude Code, Codex) or an editor on this machine.

Agents open through their desktop apps' own links, so a new session starts in that folder:
claude://code/new?folder=... and codex://threads/new?path=... . A command-line install is the fallback.
The folder always comes from this machine's overlay and the starting prompt from INTENTS or APPLY_CLEANUP, both
written here, never from a request.
"""
import os
import plistlib
import re
import shlex
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote, urlencode

from . import config

# What a session is asked first, by what is waiting on the repo. Each one looks and proposes; none changes anything.
INTENTS = {
    "commit": "Look at the uncommitted changes in this repo and suggest how to commit them. Don't commit anything until I say so.",
    "push": "Some commits here are on no remote branch yet. Show me what they are and whether they are ready to push. Don't push until I say so.",
    "pull": "GitHub has newer commits than this folder. Show me what changed there and whether a fast-forward pull is safe. Don't pull until I say so.",
    "prs": "List this repo's open pull requests on GitHub with a line on each, and say which ones need me.",
    "issues": ("Read this repo's open GitHub issues (gh issue list, then gh issue view for each). Give me one line per issue and say "
               "which you can resolve. Then resolve them one at a time, smallest first, with a commit per issue that mentions it "
               "(Fixes #N). Don't push, comment on or close issues until I say so."),
}
# What a Claude session in the app is asked after Clean up queued sessions for it: the one starting prompt that
# changes something. You chose the sessions in Hangar; the app still decides whether each archive needs your approval.
APPLY_CLEANUP = ("Apply Hangar's clean-up. Call Hangar's hangar_cleanup tool for the sessions I archived in Hangar's Clean up, "
                 "then archive each one in this app with your session archive tool, several at a time. I already chose them in "
                 "Hangar, so don't ask me about each one. Skip any the app won't archive (pinned, open on screen or still "
                 "working), then tell me how many were archived and which stayed.")
NAMES = {"claude": "Claude Code", "codex": "Codex", "code": "VS Code", "cursor": "Cursor", "github": "GitHub Desktop",
         "folder": {"win32": "Explorer", "darwin": "Finder"}.get(sys.platform, "Files")}


# Launched programs never write into Hangar's own output: under `atlas.py mcp` that output is the MCP protocol.
QUIET = {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}


class LaunchError(Exception):
    pass


def _protocol(scheme):
    """True when a desktop app has registered this URL scheme (Windows)."""
    if sys.platform != "win32":
        return False
    import winreg
    for hive, key in ((winreg.HKEY_CURRENT_USER, rf"Software\Classes\{scheme}"), (winreg.HKEY_CLASSES_ROOT, scheme)):
        try:
            winreg.CloseKey(winreg.OpenKey(hive, key))
            return True
        except OSError:
            continue
    return False


def _mac_app(name):
    return sys.platform == "darwin" and (Path("/Applications") / f"{name}.app").exists()


def agent_app_ready(provider):
    if _protocol(provider) or _mac_app("Claude" if provider == "claude" else "Codex"):
        return True
    if provider != "codex" or sys.platform != "darwin":
        return False
    # Codex also ships as ChatGPT.app. Match the bundle and its registered scheme.
    try:
        with Path("/Applications/ChatGPT.app/Contents/Info.plist").open("rb") as file:
            bundle = plistlib.load(file)
    except (OSError, ValueError, plistlib.InvalidFileException):
        return False
    return bundle.get("CFBundleIdentifier") == "com.openai.codex" and any(
        "codex" in entry.get("CFBundleURLSchemes", []) for entry in bundle.get("CFBundleURLTypes", [])
    )


def _version_key(p):
    return tuple(int(x) for x in re.findall(r"\d+", p.name)) or (0,)


def bundled_cli(name):
    """The copy of the claude or codex command a desktop app keeps for itself, newest first."""
    home = Path.home()
    local = Path(os.environ.get("LOCALAPPDATA", home / "AppData" / "Local"))
    found = []
    if name == "claude":
        for base in local.glob("Claude-Data/claude_*/claude-code"):
            for ver in sorted(base.iterdir(), key=_version_key, reverse=True):
                found += sorted(ver.glob("*/claude.exe")) + sorted(ver.glob("claude.exe"))
        found += [home / ".local" / "bin" / "claude.exe", home / ".local" / "bin" / "claude", home / ".claude" / "local" / "claude"]
    elif name == "codex":
        found += sorted(local.glob("OpenAI/Codex/bin/*/codex.exe"), key=lambda p: p.stat().st_mtime, reverse=True)
    return next((str(p) for p in found if p.is_file()), None)


def cli(name):
    return shutil.which(name) or (shutil.which(f"{name}.cmd") if sys.platform == "win32" else None) or bundled_cli(name)


def available():
    """What this machine can open a folder with: agents first, then editors, then the file manager."""
    apps = []
    for aid in ("claude", "codex"):
        if agent_app_ready(aid):
            apps.append({"id": aid, "name": NAMES[aid], "kind": "agent", "how": "app"})
        elif shutil.which(aid):
            apps.append({"id": aid, "name": NAMES[aid], "kind": "agent", "how": "cli"})
    if shutil.which("code") or shutil.which("code.cmd"):
        apps.append({"id": "code", "name": NAMES["code"], "kind": "editor", "how": "cli"})
    cursor_exe = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "cursor" / "Cursor.exe"
    if shutil.which("cursor") or (sys.platform == "win32" and cursor_exe.is_file()) or _mac_app("Cursor"):
        apps.append({"id": "cursor", "name": NAMES["cursor"], "kind": "editor", "how": "cli"})
    apps.append({"id": "folder", "name": NAMES["folder"], "kind": "folder", "how": "os"})
    # GitHub Desktop registers x-github-client://, which opens a folder on this machine as a repository.
    if _protocol("x-github-client") or _mac_app("GitHub Desktop"):
        apps.append({"id": "github", "name": NAMES["github"], "kind": "editor", "how": "app"})
    return apps


def link(app_id, folder, intent=None, prompt=None):
    """The desktop-app link that starts a new session in this folder, with a starting prompt from INTENTS, or the
    prompt a caller in this engine wrote."""
    prompt = prompt or INTENTS.get(intent or "")
    if app_id == "claude":
        return "claude://code/new?" + urlencode([("folder", str(folder))] + ([("q", prompt)] if prompt else []))
    if app_id == "codex":
        return "codex://threads/new?" + urlencode([("path", str(folder))] + ([("prompt", prompt)] if prompt else []))
    raise LaunchError(f"No app link for {app_id}.")


def _open_os(target):
    if sys.platform == "win32":
        os.startfile(target)  # noqa: S606 - a link built above, or a folder this machine's overlay resolved
    elif sys.platform == "darwin":
        subprocess.Popen(["open", target], **QUIET)
    else:
        subprocess.Popen(["xdg-open", target], **QUIET)


def _terminal(folder, cmd):
    """Run an agent's command line in a new terminal window, in that folder."""
    if sys.platform == "win32":
        subprocess.Popen(cmd, cwd=folder, creationflags=subprocess.CREATE_NEW_CONSOLE, env=config.child_env(agent=True))
    elif sys.platform == "darwin":
        line = f"cd {shlex.quote(folder)} && {shlex.join(cmd)}"
        line = line.replace("\\", "\\\\").replace('"', '\\"')
        subprocess.Popen(["osascript", "-e", f'tell application "Terminal" to do script "{line}"'], **QUIET)
    else:
        term = shutil.which("x-terminal-emulator") or shutil.which("gnome-terminal")
        if not term:
            raise LaunchError("No terminal found to start it in.")
        subprocess.Popen([term, "--", *cmd] if term.endswith("gnome-terminal") else [term, "-e", shlex.join(cmd)], cwd=folder, env=config.child_env(agent=True), **QUIET)


def open_in(app_id, folder, intent=None, prompt=None):
    """Open folder with app_id (claude, codex, code, cursor, folder). Raises LaunchError when that is not possible.
    prompt is a starting prompt written in this engine, for an agent; it wins over intent."""
    folder = str(folder)
    if not Path(folder).is_dir():
        raise LaunchError("That folder is not on this machine any more.")
    app = next((a for a in available() if a["id"] == app_id), None)
    if not app:
        raise LaunchError(f"{NAMES.get(app_id, app_id)} is not installed on this machine.")
    try:
        if app["kind"] == "agent" and app["how"] == "app":
            _open_os(link(app_id, folder, intent, prompt))
        elif app["kind"] == "agent":
            prompt = prompt or INTENTS.get(intent or "")
            _terminal(folder, [cli(app_id) or app_id] + ([prompt] if prompt else []))
        elif app_id == "cursor" and _mac_app("Cursor") and not shutil.which("cursor"):
            subprocess.Popen(["open", "-a", "Cursor", folder], **QUIET)
        elif app_id == "github":
            _open_os("x-github-client://openLocalRepo/" + quote(str(folder), safe=""))
        elif app_id in ("code", "cursor"):
            exe = shutil.which(app_id) or shutil.which(f"{app_id}.cmd") or str(Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "cursor" / "Cursor.exe")
            # Editors start terminals and agents of their own: they get the same clean environment.
            subprocess.Popen([exe, folder], close_fds=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), env=config.child_env(agent=True), **QUIET)
        else:
            _open_os(folder)
    except OSError as e:
        raise LaunchError(f"Could not start {app['name']}: {e}") from e
    return app
