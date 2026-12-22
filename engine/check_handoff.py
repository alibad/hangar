import json
import os
import sqlite3
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

from hangar_engine import agents, claude_limits, config, desktop_sessions, handoff, launch, mobile, session_index, work


class ClaudeHandoff(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name).resolve()
        self.repo = base / "sample"
        self.repo.mkdir()
        self.sid = "claude-original"
        self.path = base / "claude/projects/sample" / (self.sid + ".jsonl")
        self.path.parent.mkdir(parents=True)
        self.doc = {"repos": [{"id": "sample", "name": "Sample", "sites": [
            {"root": "r", "rel": "sample", "role": "canonical"}]}]}
        self.overlay = {"roots": {"r": str(base)}}
        self.patch(mock.patch.dict(os.environ, CLAUDE_CONFIG_DIR=str(base / "claude"), CODEX_HOME=str(base / "codex"),
                                   GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1"))
        private = base / "engine"
        self.patch(mock.patch.multiple(config, LOCAL=private, SPINE=private / "spine", CACHE=private / "cache",
                                       MACHINES=private / "machines", ROOTS_FILE=private / "roots.json"))
        self.patch(mock.patch.object(desktop_sessions, "claude_app_records", return_value={}))
        self.patch(mock.patch.object(desktop_sessions, "app_ready", return_value=False))
        self.patch(mock.patch.object(agents, "status", return_value={"agents": []}))
        self.patch(mock.patch.multiple(session_index, _checked=0, _cache=None, _view=None))
        self.patch(mock.patch.multiple(work, _jobs={}, _processes={}, _loaded=False))
        self.git("init", "-q")
        self.file = self.repo / "feature.txt"
        self.file.write_text("existing user work")
        self.git("add", "feature.txt")
        self.file.write_text("unfinished work")
        self.append("user", "Fix the feature. API_KEY=super-private-value")
        self.append("assistant", [{"type": "tool_use", "id": "e", "name": "Edit", "input": {"file_path": "feature.txt"}},
                                  {"type": "tool_use", "id": "t", "name": "Bash", "input": {"command": "npm test"}}])
        self.append("user", [{"type": "tool_result", "tool_use_id": "e", "content": "do not copy me"},
                             {"type": "tool_result", "tool_use_id": "t", "is_error": True, "content": "private output"}])
        self.append("user", "Keep the existing layout.")
        self.append("assistant", [{"type": "thinking", "thinking": "private thinking"},
                                  {"type": "text", "text": "The parser still needs a fix."}])
        self.limit()

    def patch(self, patcher):
        self.addCleanup(patcher.stop)
        return patcher.start()

    def git(self, *args):
        return subprocess.check_output(["git", "--no-optional-locks", *args], cwd=self.repo)

    def append(self, kind, content, **extra):
        with self.path.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps({"type": kind, "message": {"content": content}, "sessionId": self.sid,
                                     "cwd": str(self.repo), **extra}) + "\n")

    def limit(self, **extra):
        self.append("assistant", "You've hit your session limit", error="rate_limit", uuid="limit-1",
                    isApiErrorMessage=True, **extra)

    def preview(self, **source):
        return handoff.request(self.doc, self.overlay, {"action": "preview-handoff", **(source or {"session": self.sid})})

    def start(self, preview, **source):
        return handoff.request(self.doc, self.overlay, {"action": "start-handoff", "fingerprint": preview["fingerprint"],
                                                       **(source or {"session": self.sid})})

    def wait(self, jid):
        for _ in range(200):
            job = next(j for j in work.snapshot()["jobs"] if j["id"] == jid)
            if job["state"] != "running":
                return job
            time.sleep(.015)
        self.fail("Agent fixture did not finish.")

    def test_phone_handoff_includes_only_short_updates_and_tool_names(self):
        self.doc["repos"][0]["fullName"] = "org/sample"
        with mock.patch.object(Path, "home", return_value=self.repo.parent):
            board = mobile.snapshot(self.doc, self.overlay)
        self.assertEqual(len(board["rows"]), 1)
        session = board["rows"][0]
        self.assertEqual(session["transfer"], {"session": self.sid})
        self.assertEqual(session["repos"], ["org/sample"])
        self.assertEqual(session["state"], "limit")
        self.assertTrue(any(event["tool"] == "Bash" for event in session["events"]))
        for private in ("super-private-value", "do not copy me", "private thinking", "private output",
                        "npm test", "feature.txt", str(self.repo)):
            self.assertNotIn(private, json.dumps(board))

    def test_notifications_only_for_unresolved_input(self):
        row = {"state": "completed", "at": "now"}
        mobile.mark_input(row, [], {"category": "blocked", "needsAction": "private reason"})
        self.assertEqual(row, {"state": "needs input", "inputAt": "now", "at": "now"})
        self.append("assistant", [{"type": "tool_use", "id": "q", "name": "AskUserQuestion"}], timestamp="now")
        self.assertEqual(mobile.input_request(mobile.records(self.path)), "now")
        self.append("user", [{"type": "tool_result", "tool_use_id": "q"}])
        self.assertIsNone(mobile.input_request(mobile.records(self.path)))
        call = {"type": "response_item", "timestamp": "now",
                "payload": {"type": "function_call", "name": "request_user_input", "call_id": "q"}}
        result = {"type": "response_item", "payload": {"type": "function_call_output", "call_id": "q"}}
        self.assertTrue(mobile.input_request([call]))
        self.assertIsNone(mobile.input_request([result, call]))
        call["payload"]["name"] = "functions.request_user_input_async"
        self.assertTrue(mobile.input_request([result, call]))
        for kind in ("turn_aborted", "user_message", "task_complete"):
            self.assertIsNone(mobile.input_request([{"type": "event_msg", "payload": {"type": kind}}, result, call]))

    def test_phone_antigravity_read_only_and_stale_status(self):
        db = self.repo.parent / "activity.sqlite"
        self.doc["repos"][0]["fullName"] = "org/sample"
        roots = mobile.projects(self.doc, self.overlay)
        self.assertTrue(mobile.antigravity(roots, db, time.time())[1])
        self.assertFalse(db.exists())
        connection = sqlite3.connect(db)
        with connection:
            connection.execute("""CREATE TABLE conversation_summaries
              (conversation_id,title,step_count,last_modified_time,workspace_uris,status,killed,body)""")
            for sid, at, status, killed in [("fresh", 1000, "RUNNING", 0), ("old", 50, "RUNNING", 0),
                                           ("idle", 950, "IDLE", 0), ("killed", 940, "RUNNING", 1),
                                           ("question", 930, "WAITING_FOR_INPUT", 0)]:
                connection.execute("INSERT INTO conversation_summaries VALUES (?,?,?,?,?,?,?,?)",
                                   (sid, sid, 5, at, json.dumps([self.repo.as_uri()]),
                                    "CASCADE_RUN_STATUS_" + status, killed, "private output"))
        connection.close()
        before = db.read_bytes()
        rows, error = mobile.antigravity(roots, db, 1050)
        self.assertIsNone(error)
        self.assertEqual([row["state"] for row in rows], ["working", "idle", "stopped", "needs input", "last seen"])
        self.assertTrue(all(row["repos"] == ["org/sample"] and "transfer" not in row for row in rows))
        self.assertNotIn("private output", json.dumps(rows))
        self.assertEqual(db.read_bytes(), before)

    def test_detection_requires_terminal_evidence(self):
        for text in ("You've hit your session limit · resets 6pm", "Weekly limit reached", "You’ve hit your usage limit",
                     "Claude AI usage limit reached", "Context window is full"):
            self.assertTrue(claude_limits.notice(text), text)
        for text in ("notLoaded", "OAuth access token expired", "Unexpected error", "90% of weekly limit used"):
            self.assertFalse(claude_limits.notice(text))
        for status in ("allowed", "allowed_warning", "rejected"):
            self.assertEqual(claude_limits.stream_limit({"type": "rate_limit_event", "rate_limit_info": {"status": status}}, False),
                             status == "rejected")
        self.assertFalse(claude_limits.stream_limit({"type": "result", "is_error": False, "result": "Session limit reached"}, True))
        self.assertFalse(claude_limits.assistant_limit({"type": "assistant", "message": {"content": "Weekly limit reached"}}))
        self.assertFalse(claude_limits.assistant_limit({"type": "assistant", "error": "authentication_failed"}))
        self.assertTrue(claude_limits.assistant_limit({"type": "assistant", "error": "rate_limit"}))

    def test_metadata_and_later_turn(self):
        entry = session_index.update_file(self.path, "claude")
        for text in ("private output", "super-private-value", "parser still needs", "Fix the feature"):
            self.assertNotIn(text, json.dumps(entry))
        del entry["claudeLimit"]
        session_index.backfill_limit(self.path, entry)
        self.assertTrue(entry["claudeLimit"])
        self.append("assistant", "helper", isSidechain=True)
        self.assertTrue(session_index.update_file(self.path, "claude", entry)["claudeLimit"])
        self.append("user", "I changed my mind.")
        self.limit(isSidechain=True)
        self.assertFalse(session_index.update_file(self.path, "claude", entry)["claudeLimit"])
        with self.assertRaises(ValueError):
            self.preview()

    def test_review_is_private_bounded_and_read_only(self):
        before = self.git("status", "--porcelain")
        preview = self.preview()
        self.assertEqual(work.snapshot()["jobs"], [])
        self.assertEqual(before, self.git("status", "--porcelain"))
        self.assertLessEqual(len(preview["prompt"]), 8000)
        for included in ("Fix the feature", "Keep the existing layout", "parser", "feature.txt", "npm test reported an error", "[redacted]"):
            self.assertIn(included, preview["prompt"])
        for excluded in ("private", "do not copy me", "unfinished work", str(self.path)):
            self.assertNotIn(excluded, preview["prompt"])
        with self.assertRaises(ValueError):
            self.start({"fingerprint": ""})

    def test_changed_checkout_and_session_block_launch(self):
        preview = self.preview()
        self.file.write_text("new user changes")
        with self.assertRaisesRegex(ValueError, "changed"):
            self.start(preview)
        preview = self.preview()
        (self.repo / "new.txt").write_text("a")
        with self.assertRaisesRegex(ValueError, "changed"):
            self.start(preview)
        preview = self.preview()
        (self.repo / "new.txt").write_text("b")
        with self.assertRaisesRegex(ValueError, "changed"):
            self.start(preview)
        preview = self.preview()
        self.git("add", "feature.txt")
        with self.assertRaisesRegex(ValueError, "changed"):
            self.start(preview)
        preview = self.preview()
        self.append("assistant", "Finished", uuid="completed")
        with self.assertRaises(ValueError):
            self.start(preview)
        self.assertFalse(work.snapshot()["jobs"])

    def test_nested_folder_and_linked_git_are_rejected(self):
        child = self.repo / "inner"
        child.mkdir()
        self.limit(cwd=str(child))
        with self.assertRaisesRegex(ValueError, "project root"):
            self.preview()
        (child / ".git").write_text("gitdir: ../.git/worktrees/fake")
        with self.assertRaisesRegex(ValueError, "Linked worktrees"):
            handoff._checkout(child)
        with self.assertRaisesRegex(ValueError, "changed project folders"):
            self.preview()

    def test_changed_folder_cannot_redirect_an_indexed_session(self):
        second = self.repo.parent / "another"
        second.mkdir()
        subprocess.check_call(["git", "init", "-q", str(second)])
        self.doc["repos"].append({"id": "another", "name": "Another", "sites": [
            {"root": "r", "rel": "another", "role": "canonical"}]})
        self.append("user", "Continue", cwd=str(second))
        self.limit(cwd=str(second))
        with self.assertRaisesRegex(ValueError, "changed project folders"):
            self.preview()

    def test_same_limit_from_sessions_and_jobs_has_one_origin(self):
        work._jobs["source"] = {"id": "source", "state": "failed", "repo": "sample", "provider": "claude",
                                "session": self.sid, "prompt": "Earlier job", "claudeLimit": True, "output": [],
                                "checkoutId": work.checkout_id(self.repo)}
        preview = self.preview(job="source")
        self.assertEqual(preview, self.preview())
        self.assertTrue(preview["prompt"].endswith("Keep the existing layout."))
        with mock.patch.object(work, "begin") as begin:
            self.start(preview, job="source")
            transfer = begin.call_args.kwargs["meta"]["handoff"]
        work._jobs["new"] = {"id": "new", "state": "completed", "repo": "sample", "provider": "codex",
                            "handoff": transfer, "output": []}
        with self.assertRaisesRegex(ValueError, "already"):
            self.start(preview)

    def test_archived_unobserved_and_wrong_source(self):
        with mock.patch.object(desktop_sessions, "claude_app_records", return_value={
                self.sid: {"archived": True, "own": "local_source", "title": "Old", "unread": False}}):
            with self.assertRaisesRegex(ValueError, "archived"):
                self.preview()
        work._jobs["other"] = {"id": "other", "state": "unobserved", "repo": "sample", "provider": "codex", "output": []}
        with self.assertRaisesRegex(ValueError, "active"):
            self.preview()
        with self.assertRaises(ValueError):
            self.preview(job="other")
        with self.assertRaises(ValueError):
            self.preview(session="../other")

    @unittest.skipIf(os.name == "nt", "POSIX fixture executables")
    def test_job_to_codex_once_in_place(self):
        first = self.repo.parent / "claude-fixture"
        second = self.repo.parent / "codex-fixture"
        first.write_text(f"#!{sys.executable}\nimport sys,json\nsys.stdin.read()\n"
                         "print(json.dumps(dict(type='result', is_error=True, result='Weekly limit reached')))\n")
        second.write_text(f"#!{sys.executable}\nimport sys,json,os\n"
                          "with open('../invocations','a') as f: print(json.dumps([sys.argv,os.getcwd(),sys.stdin.read()]),file=f)\n"
                          "print(json.dumps(dict(type='thread.started', thread_id='codex-fresh')))\n")
        first.chmod(0o700)
        second.chmod(0o700)
        self.patch(mock.patch.object(launch, "cli", side_effect=lambda p: str(first if p == "claude" else second)))
        source = work.start(self.doc, self.overlay, {"repo": "sample", "provider": "claude", "prompt": "Finish my task."})
        job = self.wait(source["id"])
        self.assertEqual(job["state"], "failed")
        self.assertTrue(job["claudeLimit"])
        preview = self.preview(job=job["id"])
        started = self.start(preview, job=job["id"])
        result = self.wait(started["id"])
        self.assertEqual(result["session"], "codex-fresh")
        self.assertEqual(result["handoff"]["job"], job["id"])
        self.assertEqual(result["prompt"], "Finish my task.")
        self.assertNotIn("Confirmed Claude edits", (config.LOCAL / "work-history.json").read_text())
        work._jobs.clear()
        work._loaded = False
        with self.assertRaisesRegex(ValueError, "already"):
            self.start(preview, job=job["id"])
        argv, folder, prompt = json.loads((self.repo.parent / "invocations").read_text())
        self.assertEqual(Path(folder), self.repo)
        self.assertEqual(argv[1:], ["exec", "--sandbox", "workspace-write", "--json", "--cd", folder, "-"])
        self.assertEqual(prompt, preview["prompt"])
        self.assertEqual(self.file.read_text(), "unfinished work")
        self.assertFalse((self.repo / ".git/worktrees").exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
