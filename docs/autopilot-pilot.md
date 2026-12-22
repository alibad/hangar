# Hangar autopilot pilot

Open **Sessions → Autopilot** on the local console. A successful local verification leaves a receipt in run history. An interrupted worker, invalidated checkout, or final verification failure leaves a decision in the inbox. Acknowledging a decision clears its badge and keeps the run and its evidence.

## Suggestions

Open a suggestion to see the original request, project evidence, proposed work and how to verify it. Suggestions are previews. They cannot submit a task, create a worktree, edit a project or send a notification.

**New read** asks before sending excerpts of recent requests and replies, filenames and Git summaries to your signed-in Codex reader. Step Back uses a rolling seven-day window. Only recent requests you wrote in a session linked to a project qualify. An earlier request in a newly active conversation still ages out. A read can produce fewer than ten suggestions. The latest preview stays in the private engine data directory.

**Recheck** compares each cited file, Git base and session timestamp locally. **Check first** flags possible overlap, missing evidence or a changed source. A match only establishes that the local evidence is unchanged. Check external facts again before acting. Paused and stopped goals and expired requests drop out of the list.

Run `python3 -B engine/check_autopilot_suggestions.py` for local fixture tests with the reader stubbed out.

## Start a project task

Choose a project and its verifier under **Start a project task**. Describe the change, select the committed files Codex may edit, and press **Start in worktree**. The worktree starts from the displayed commit and has private Git metadata. Find the verification receipt in run history. Use **Reload project files** if the project's HEAD moves while you compose.

In run history, open **Review diff** on a verified project run. After inspecting the diff, choose **Apply to main** to put the patch in the project's local main checkout as unstaged edits. If main changes the same files or has overlapping local edits, Hangar shows what needs attention in the review.

Each project needs a verifier approved on this machine. Store approved commands in `autopilot-projects.json` in the private engine data directory. Use the project ID from the local `/api/atlas` response as the key and give each verifier a title and an absolute executable. Commands run locally in the worktree. Some verifiers execute project code, so approve commands for projects you trust.

```json
{
  "project-id": [
    {
      "id": "patch-check",
      "title": "Git whitespace check",
      "verify": ["/usr/bin/git", "diff", "--check", "HEAD", "--"],
      "repair": false
    }
  ]
}
```

## Configure a disposable checkout

Use a signed-in Codex CLI and a local Hangar engine on macOS or Linux. Under the private engine data directory, create an independent, clean Git repository at `autopilot-repos/greeting`. Commit the initial files locally. The pilot accepts one active run at a time and requires a single worktree with no remote.

Place `autopilot-workflows.json` in the engine data directory, which defaults to `var/engine`. The engine reads the file on each submission. Update the absolute interpreter path for your machine. Keep the verifier outside the list of editable files and make it exit nonzero when the intended result is absent.

```json
[
  {
    "id": "greeting",
    "title": "Update the greeting",
    "repo": "greeting",
    "task": "Set greeting.txt to exactly Hello from Hangar.",
    "editable": ["greeting.txt"],
    "verify": ["/usr/bin/python3", "verify.py"],
    "repair": true
  }
]
```

Start `greeting.txt` with `Hello` followed by one final newline, save the following as `verify.py` in the root of the disposable repository, and commit both files before pressing **Run**.

```python
from pathlib import Path

expected = b"Hello from Hangar\n"
if Path("greeting.txt").read_bytes() != expected:
    raise SystemExit("greeting.txt must contain Hello from Hangar followed by one newline")
```

The coding step uses Codex's workspace-write sandbox. The locally configured verification argv runs directly on the same machine. Use a trusted verifier. With repair enabled, a normal verifier failure can trigger one additional coding attempt. The result binds to the base commit and current checkout fingerprint. New, staged, or out-of-scope file changes require inspection. The pilot leaves the resulting diff in the checkout.

A detached worker holds the execution lock while the local engine restarts. If the worker itself exits without a receipt, Hangar waits until the lock is released and creates one decision. Acknowledgment records that you saw the decision. Inspect the checkout and submit a new run after restoring it to an appropriate clean baseline.

## Verify locally

From the Hangar root, run the restart check with Python 3.10 or newer.

```sh
python3 engine/check_autopilot.py
python3 engine/check_autopilot.py --live
```

The first command uses a deterministic agent fixture. The second uses signed-in Codex for the disposable change. Both print the private evidence directory. The test kills and restarts an isolated HTTP engine while the verifier is in progress, repeats the submission to check that the ID is reused, and checks that success creates zero decisions. It then verifies that a final failed check creates exactly one decision and that the receipt and inbox survive another restart. The fixture also changes an editable file during verification to prove that a stale receipt is rejected.
