# Test Hangar on a second machine

Copy the prompt below into Codex or Claude Code on the other machine. The actual
machine names, credentials, paths and SSH aliases are intentionally not in this
repository. Keep receipts under ignored `var/`.

> Set up and verify the connected Hangar workspace on this machine. Read this
> repo's instructions and `docs/connected-workspace.md` first. Inspect existing
> checkouts, processes and configuration before changing anything. Preserve
> uncommitted work. Fetch and fast-forward Hangar's main branch; never reset,
> force-push or create duplicate checkouts. Hangar is self-contained: do not clone
> or require Atlas.
>
> Use Node 22+, Python 3.10+ and Git. Run `npm ci`, `npm test`,
> `npx tsc --noEmit`, `python engine/selftest.py` and `npm run build`.
> Use the machine's existing host profile; do not copy another machine's service
> registry, paths, credentials, catalog or model weights. Review local scan roots
> in `var/engine/roots.json`. GitHub CLI authentication is optional for local-only
> discovery. The bundled engine starts automatically when World opens.
>
> Start Hangar on loopback using `npm start`. Do not stop an existing listener
> without identifying its owner. Use different explicit ports for isolated tests.
> Verify Projects, World, Sessions, Machines and Models with actual local data.
> Check island selection, search, live-work lens, home/expand controls, dark/light
> themes and narrow layouts. Do not archive or regroup real sessions during tests.
> Check that a project opens a pane without leaving Projects, that Repository
> shows Hangar's full tools, and that building right-click and visible actions
> menus both work. Inspect Architecture, Timeline and replay. From the Tools menu,
> open Sort projects into islands and confirm the entire catalog is available without
> changing real categories, then open Everything waiting and verify its filters.
> The Engine room (under World in the nav) holds Services, Model settings,
> Requests, Usage and Storage as tabs. Test hiding
> and restoring only with disposable data; never delete a real checkout for QA.
>
> Connect the two machines in Machines. If Tailscale is installed and signed in
> to the owner's account on both, turn on "Let my other computers see this one"
> on each and press Connect on the machine it lists; do not install Tailscale or
> sign in on the owner's behalf. Otherwise locate an existing trusted SSH alias
> for the first machine. Ask the owner only if none exists or if SSH
> installation/admin access is needed. Keep SSH host-key checks enabled. Open a
> loopback-bound tunnel:
> `ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:18003:127.0.0.1:8003 your-host`.
> Add that forwarded port in Machines and verify the returned machine identity.
>
> Select the first machine. Verify its project map and model catalogue. With an
> already-running text model, send one short test prompt and confirm the result
> came from that exact machine/model. Do not load a large model without checking
> memory or stop someone else's services. Then use a disposable test repository
> to start one bounded read-only coding task through Hangar, inspect its output,
> verify completion, and continue the resulting session after it is indexed.
> Exercise stop with a separate disposable task only if needed. Do not weaken
> either agent's sandbox or permission settings. Confirm that disconnecting the
> tunnel shows unavailable state and never silently falls back to local execution.
>
> Architecture drawings: install the Archify skill once with
> `npx skills add tt-a1i/archify -g` (Chrome or Chromium lets Archify run its
> browser readability check; without one the drawing is kept and marked
> unchecked). Hangar's coding jobs use each agent's command-line sign-in, not the
> desktop app's: run `claude` and `codex` once in a terminal and confirm they
> answer without asking to log in. Then open a project, choose Architecture, press
> Draw with an agent that is signed in, watch the progress, and confirm the
> drawing appears with its commit and opens in a new tab. The run only reads the
> checkout; do not grant it write access.
>
> Report exact commits, passed checks, failures, and any steps that still require
> owner input. Keep all session transcripts, screenshots, model responses, SSH
> details and machine-specific config out of Git. Do not publish or deploy fixes
> without reporting the concrete change first.

## What needs real hardware verification

The local integration tests cover a temporary second-node fixture. They cannot
prove SSH reachability, authentication, installed models or agent permissions on
another physical machine. Those are the purpose of this handoff.

PlanQuest now supports OAuth, plan search, milestone previews and explicit project
links. Connect through a project's PlanQuest card on the Hangar host you browse.
Credentials remain on that host; a remote project receives only the selected
plan's title and URL. Test this after approving access; see `planquest.md`.
Hangar never marks milestones complete. The world scopes to one machine at a time;
there is no merged cross-machine filesystem view.
