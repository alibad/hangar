"""Run locally with python3 -B engine/check_autopilot_suggestions.py."""
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from hangar_engine import autopilot, autopilot_suggestions as suggestions, config, session_voice, work


class Suggestions(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / ".git/refs/heads").mkdir(parents=True)
        (self.root / ".git/HEAD").write_text("ref: refs/heads/main\n")
        (self.root / ".git/refs/heads/main").write_text("a" * 40)
        self.enterContext(mock.patch.object(config, "LOCAL", self.root))
        self.enterContext(mock.patch.object(work, "checkout", return_value=({}, self.root)))
        self.enterContext(mock.patch.object(suggestions, "git", return_value="abc"))
        self.submit = self.enterContext(mock.patch.object(autopilot, "submit", side_effect=AssertionError))
        self.begin = self.enterContext(mock.patch.object(work, "begin", side_effect=AssertionError))
        self.trace = self.root / "session.jsonl"
        self.trace.write_text("session")
        self.anchor = self.root / "map.ts"
        self.anchor.write_text("export {}")
        self.now = time.time()
        self.turn = {"k": "typed", "at": suggestions.session_library.iso(self.now), "text": "Check if search works on a phone"}
        self.session = {"key": "codex:s", "ref": "S01", "provider": "codex", "title": "Search",
                        "working": False, "projects": [{"id": "p", "name": "Map"}]}
        self.context = {"at": self.turn["at"], "total": 2, "sources": 1, "inputs": {"S01.1": (self.session, self.turn)},
                        "traces": {"codex:s": (str(self.trace), self.trace.stat().st_mtime_ns)},
                        "sessions": {"codex:s": {"projects": ["p"]}},
                        "repos": {"p": {"name": "Map", "folder": self.root, "edits": ["map.ts"],
                                        "anchors": {"map.ts": suggestions.evidence(self.root, "map.ts")}}}}
        self.proposal = {"title": "Test search", "why": "Missing check", "plan": "Add test", "verify": "Run suite",
                         "file": "map.ts", "repo": "p", "ref": "S01.1"}

    def test_codex_formats_and_machine_inputs(self):
        state = session_voice.fresh("codex", self.trace)
        def send(payload):
            record = {"type": "event_msg", "timestamp": self.turn["at"], "payload": payload}
            self.assertTrue(session_voice.want(json.dumps(record).encode()))
            session_voice.take(state, record)
        send({"type": "item_completed", "item": {"type": "UserMessage", "content": [{"type": "text", "text": "Find the map"}]}})
        for msg in ["Find the map", "Look for a second map", "Automation: scheduled", "<heartbeat>..."]:
            send({"type": "user_message", "message": msg})
        self.assertEqual([e["text"] for e in state["events"]], ["Find the map", "Look for a second map"])

    def test_turn_window_is_independent_of_session_activity(self):
        events = [self.turn | {"at": self.now - suggestions.WEEK - 10}, self.turn | {"at": self.now + 20},
                  self.turn | {"k": "proposed"}, self.turn | {"k": "ack"}, self.turn]
        facts = {"sessions": {"codex:s": self.session}, "voices": {"codex:s": {"events": events}}}
        self.assertEqual(list(suggestions.sources(facts, self.now, set())), ["S01.1"])
        self.assertFalse(suggestions.sources(facts, self.now, {"codex:s"}))
        events.append({"k": "stopped", "at": self.now})
        self.assertFalse(suggestions.sources(facts, self.now, set()))

    def test_local_recheck_never_runs_and_catches_changes(self):
        proposals = [self.proposal | change for change in ({"ref": "S99"}, {"repo": "other"}, {"file": "../bad"},
                                                          {"verify": ""}, {"command": "start-project"}, {})]
        suggestions.save(self.context, proposals)
        result = suggestions.view({}, {})
        self.assertEqual(len(result["items"]), 1)
        self.assertEqual(result["items"][0]["warning"], "")
        self.assertNotIn("command", result["items"][0])
        self.assertNotIn(str(self.root), json.dumps(result))
        self.trace.write_text("newer reply")
        self.assertIn("session changed", suggestions.view({}, {})["items"][0]["warning"])
        self.anchor.write_text("changed")
        self.assertIn("file changed", suggestions.view({}, {})["items"][0]["warning"])
        with mock.patch.object(suggestions.time, "time", return_value=self.now + suggestions.WEEK + 1):
            self.assertEqual(suggestions.view({}, {})["expired"], 1)
        self.begin.assert_not_called()
        self.submit.assert_not_called()

    def test_explicit_reader_and_failed_refresh(self):
        self.begin.side_effect = None
        with mock.patch.object(suggestions, "collect", return_value=self.context):
            suggestions.refresh({}, {})
            for _ in range(100):
                if self.begin.called:
                    break
                time.sleep(.01)
            args = self.begin.call_args.kwargs
            self.assertTrue(args["sealed"] and args["read_dirs"] == [args["folder"]])
            with self.assertRaises(ValueError):
                suggestions.refresh({}, {})
            args["on_finish"]({"state": "completed"}, json.dumps({"items": [self.proposal]}))
            self.assertFalse(args["folder"].exists())
            self.assertEqual(len(suggestions.view({}, {})["items"]), 1)
            with self.assertRaises(ValueError):
                suggestions.save(self.context, [self.proposal | {"file": "not-in-pack"}])
            self.assertEqual(len(suggestions.view({}, {})["items"]), 1)
            self.submit.assert_not_called()

    def test_pause_and_fresh_anchor_are_required(self):
        suggestions.save(self.context, [self.proposal])
        goal = {"id": "g", "sessions": ["codex:s"]}
        run = {"read": {"goals": [goal]}, "decisions": {"g": {"decision": "stop"}}}
        with mock.patch.object(suggestions.stepback, "read", return_value={"runs": [run]}):
            self.assertEqual(suggestions.view({}, {})["items"], [])
        link = self.root / "link.ts"
        link.symlink_to(self.anchor)
        for path in ("../map.ts", "link.ts", ".git/config", "/map.ts"):
            self.assertIsNone(suggestions.evidence(self.root, path))
        self.anchor.write_text("changed after reader started")
        with self.assertRaises(ValueError):
            suggestions.save(self.context, [self.proposal])

    def test_latest_reply_cannot_predate_request(self):
        def reply(at, text):
            return json.dumps({"type": "event_msg", "timestamp": at,
                               "payload": {"type": "task_complete", "last_agent_message": text}})
        self.trace.write_text("\n".join(["{}", reply(self.now - 10, "old"), reply(self.now - 1, "latest")]))
        self.assertEqual(suggestions.latest_reply(self.trace, self.now - 5, self.now), "latest")
        self.assertEqual(suggestions.latest_reply(self.trace, self.now, self.now), "")

    def test_reader_excerpts(self):
        self.assertEqual(suggestions.excerpt("# Files mentioned: source.md ## My request: Test the map"), "Test the map")
        self.assertNotIn("example-value", suggestions.excerpt("API key: example-value"))

    def test_moved_base_and_detached_head(self):
        suggestions.save(self.context, [self.proposal])
        self.assertEqual(suggestions.current_head(self.root), "a" * 40)
        (self.root / ".git/HEAD").write_text("f" * 40)
        self.assertEqual(suggestions.current_head(self.root), "f" * 40)
        self.assertIn("checkout moved", suggestions.view({}, {})["items"][0]["warning"])


if __name__ == "__main__":
    unittest.main()
