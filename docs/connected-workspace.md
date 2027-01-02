# Connected workspace

Hangar ships its project engine in `engine/hangar_engine` and its 3D renderer in
`engine/world`. It runs independently: no private repository, sibling checkout,
Atlas process or Atlas installation is required.

## Local setup

Install Node 22+, Python 3.10+ and Git. Run `npm ci`, then `npm run dev` (or
`npm run build` and `npm start`). Opening World starts the bundled Python engine
on loopback port 7789 automatically. `node scripts/start-engine.mjs` starts it
explicitly. Set `HANGAR_ENGINE_PYTHON` to a Python executable if needed;
`HANGAR_ENGINE_PORT` changes the engine port.

The engine keeps running when Hangar restarts. After an update, Hangar notices that
the engine's Python files in the checkout differ from the code the running engine
reports in `/api/status`, asks it to stop (`POST /api/shutdown`, loopback only) and
starts a fresh one. It waits while a coding job is running, so no job is left
unobserved. Where a service manager runs the engine (a launchd service on a Mac),
Hangar gives it a few seconds to start the engine again before starting one
itself. If the engine comes back on the same old code, the service runs another
copy of the engine, and Hangar leaves it alone rather than stopping it again:
point the service at this checkout's `engine/main.py`. An engine from before 22 December 2026 cannot be asked to stop: stop
its `engine/main.py serve` process once by hand, or restart the computer.

The first scan discovers common code folders under your home directory. Review
`var/engine/roots.json` to choose roots, canonical root IDs, scan depth and GitHub
owners. Run `python engine/main.py scan --local` for local-only discovery, or
use Rescan in Repository tools (Everything waiting in the World menu) after changing roots. GitHub CLI (`gh auth
login`) adds your accessible GitHub inventory; an unavailable GitHub connection
leaves local discovery working.

All catalogs, machine paths, notes, plan associations, caches and session metadata
live under ignored `var/engine/`. Category preferences are in `var/islands.json`;
paired machines are in `var/fleet.json`. `HANGAR_ENGINE_DATA_DIR` overrides the
engine storage directory. Never commit runtime files.

Existing users can optionally run `node scripts/import-atlas.mjs <old-checkout>`
once to copy allowlisted catalog/preferences into private Hangar storage. It
never overwrites existing Hangar files and never copies credentials or live jobs.
The source remains untouched; it is not used at runtime.

## A second machine

Install this Hangar version on that machine and authenticate the coding agents
you want there. Then connect the two in Machines. Once connected, select the
other machine in the machine rail. Its bundled engine supplies its own map,
checkouts, apps, history and managed jobs; its Hangar supplies its model
catalogue and inference. Models are selected per request without changing
either host's global routing. Desktop-window actions are refused from another
machine; managed coding jobs return their output to the requesting Hangar.

### With Tailscale (the easy way)

[Tailscale](https://tailscale.com) is a private network between your own
devices. Machines walks through it and ticks each step off by itself:

1. **Tailscale on this computer.** Hangar reads `tailscale status`. If Tailscale
   is missing it links to the download (and gives the `winget` command on
   Windows); if you are signed out it says so. Hangar never installs it, signs
   in for you or changes its settings.
2. **Let my other computers see this one.** Off until you turn it on.
3. **Your other computers.** The computers signed in to the same Tailscale
   account are listed, with whether a Hangar answers on each. **Connect** adds
   that computer here and asks it to add this one, so each sees the other.

The page also gives the steps for the other computer, to copy or to email to
yourself.

What "let my other computers see this one" does: Hangar itself keeps listening
on loopback only. A second, small listener (the gate, port 8033) binds to this
machine's Tailscale address and nothing else. For every request it asks
Tailscale who owns the calling address and refuses anyone who is not a computer
signed in to **your own account**: no shared-in devices, no tagged servers, no
other member of the network. It passes on only what a paired Hangar asks for
(machine status, the model list, a prompt to a model, app tours, and the project
and session operations listed in `src/lib/fleet-policy.ts`), never the rest of
Hangar's API, and it forwards none of the caller's headers. Hangar connects out
to a Tailscale address only while Tailscale is up and still lists that address
as one of your computers. Tailscale encrypts the traffic between the two.

After a restart the gate opens again by itself. Hangar checks every 15 seconds
whether Tailscale is connected and opens the gate as soon as it is, so it does not
matter that Hangar usually starts before Tailscale has connected. The same check
reopens it when Tailscale comes back after sleep or a network change. Until
21 December 2026 Hangar looked only once, when it started, and a restarted
computer stayed disconnected until someone opened Machines on it.

For a computer to come back on its own after a restart, three things must start
without you: Hangar (the `scripts/start-console.ps1` scheduled task on Windows,
`./scripts/install-agents.sh` on a Mac), Tailscale (set it to start when you log
in), and a login. Hangar's scheduled task runs at logon, and on Windows Tailscale
connects only for a logged-in user unless
[Run unattended](https://tailscale.com/kb/1088/run-unattended) is on. A computer
left at the sign-in screen after a restart (after Windows Update, say) stays
disconnected until someone logs in.

To come back without a login on Windows, turn on Run unattended and let the
console run from two scheduled tasks that share `scripts/start-console.ps1`:
"BeTenshi Console" starts at startup whether anyone is signed in or not (it
stores the Windows password and runs hidden, in session 0), and "BeTenshi
Console (desktop)" starts at logon in the signed-in session. At sign-in the
hidden copy sees the desktop task, stops itself and frees the port, so windows
Hangar opens (Show in Explorer, Open Draw Things) are visible again. A signed-in
session cannot stop session-0 processes, so the hidden copy has to step aside on
its own, and it stops the project engine it started as it goes. After a sign-out
without a restart nothing runs until the next sign-in or restart.

BeTenshi runs a fixed build, not the dev server, so a pull changes nothing until
you apply it. To update, pull, then run
`powershell -ExecutionPolicy Bypass -File scripts\restart-console.ps1` from the
signed-in session. It builds while the old console keeps serving, then restarts
the desktop copy in a few seconds; if the build fails, the old console is left
running. The two builds alternate between `.next-a` and `.next-b`, and
`var/console-build.json` says which one is served and from which commit. A
restart of the computer builds too, when the checkout has moved on. With no good
build at all, the script starts the dev server so Hangar is still up.

Windows may ask once whether Node.js may accept connections; allow it for
private networks. If the other computer says "Hangar did not answer", check
that Hangar runs there, that step 2 is on there, and that "Allow incoming
connections" is on in Tailscale's preferences.

`node --test scripts/tailnet.test.mjs` covers the rules and the gate with a
made-up Tailscale. It cannot prove two real computers reach each other.

### App tours from another machine

App tours ([scripts/native-walkthrough](../scripts/native-walkthrough/README.md))
run inside local builds of the apps, so they live on one computer. A computer
without tours that is paired over Tailscale with one that has them gets the same
**Tours** button in the header and in Products. Nothing is copied or configured:
Hangar finds the paired computer that has tours and remembers it in
`var/tours-from.json`.

Every address in a tour is a loopback address: the library is `127.0.0.1:3370`,
and each app has a port of its own. Hangar opens those same loopback ports on the
computer you sit at and carries what arrives through the other computer's gate,
unchanged (`src/lib/tour-bridge.ts`). An app's port opens when its tour starts and
closes after 30 minutes without use. A port that another program already uses is
left alone, and the tour says which one it needs. The tour of Hangar itself plays in
the Hangar on the computer you sit at.

The gate asks Tailscale who is calling first, as for everything else. It then
connects only to the tour library and to the ports that library lists in
`/ports.json`. Phones are refused.

The computer with the tours has to be awake. While a tour is open, a Mac is kept
from falling asleep on its own, but a closed lid still puts it to sleep. The iPhone
and Android tours start on that computer's screen, so they are not offered from
another one. An SSH tunnel does not carry tours.

`node --test scripts/tour-bridge.test.mjs` covers the bridge and the gate.

### With an SSH tunnel

For a machine that cannot run Tailscale. With an already configured SSH host
alias, run:

```sh
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:18003:127.0.0.1:8003 your-host
```

In Machines, open **Use an SSH tunnel instead** and enter its name, SSH alias
and forwarded local port. Hangar verifies that a different machine answers
before saving the entry. SSH owns authentication and host-key verification; this
path does not install SSH, edit firewall rules or copy keys, and both services
remain on loopback. Closing the SSH tunnel makes the machine visibly
unavailable. A tunnel connects one direction: run it on each machine to see
both ways.

## Finding what to work on

The list beside World's map (**Find your next focus**) answers what to open next. It groups projects by the
strongest reason to open each one, and a project appears once:

1. **Waiting on you:** a session asked a question or is ready for review, or you left a "next" note.
2. **Running now:** an app or a coding job is up.
3. **This week**, **This month**, **Quiet for a month or more:** by the last session, commit or push.

Uncommitted files, pushes, pulls and pull requests show on the row and never move a project up, because most
projects have some. **Group by Island** keeps the same order inside each island. The star adds a project to Focus or
takes it out; in Focus, quiet projects offer **Park**.

Expand the list to fill the window: islands move to a rail on the left, `/` finds a project, the arrow keys move
between rows, and a project opens beside the list. Esc closes the project, then the list. The rules are in
`src/lib/explore.ts` (`node --test scripts/explore.test.mjs`), the view in `src/components/explore-panel.tsx`.

## What the states mean

- **Running app:** Hangar observed a listening process and matched it to a project.
- **Running coding job:** this Hangar engine started and still owns that process.
  At most two jobs run at once, and only one per checkout. Stop targets that job's
  process tree. Existing permission/sandbox settings remain in force.
- **Session history:** private Claude/Codex metadata. Successful edit operations
  match the deepest containing checkout; cwd is explicitly labeled as fallback.
  Shell edits and tools that do not emit structured file changes may be missed.
  State records the last observed turn, never inferred live process status.
- **Unobserved job:** The engine restarted while a job was active. Its process may
  remain alive; inspect it externally and explicitly acknowledge it before
  launching another writer in that checkout.
- **Plan link:** an explicitly chosen PlanQuest plan. Connect once with OAuth,
  search active plans, preview milestones and link the verified plan to a project.
  Hangar reads plan content but never writes milestone progress (Step back can add
  work records once you allow it). See
  [PlanQuest connection](planquest.md) for setup and agent tools.

Project Git state shows its scan age; ahead counts refer to the last fetch.
The map currently scopes to one selected machine at a time. There is no merged
cross-machine Git state, session migration or background command mailbox.

## Validation

`npm test` includes fleet boundary tests. `npx tsc --noEmit` checks types.
`scripts/check-connected-workspace.mjs` exercises the real viewer, project
selection, task composer, continuation, machine/model views, light mode and
320/390/1440px layouts. `scripts/check-fleet-transport.mjs` uses a temporary
second-node HTTP fixture to exercise pairing and forwarding without starting
an agent or model. The fixture is removed in `finally`.

Both browser scripts accept `HANGAR_URL`. The UI script accepts `PLAYWRIGHT_CORE`
and `CHROMIUM` paths. Captures are private under `var/fleet-qa/`.

A real local inference request through the fleet endpoint returned `READY` from
the already-running `local-gemma4` model on the local host. An actual second-machine SSH
connection and an authenticated coding-agent run still require end-to-end
verification on the intended machines. Fixtures do not substitute for those checks.

## Session organization

[Autopilot](autopilot-pilot.md) runs tasks in isolated worktrees. Verified results
stay in run history, and only tasks that need your input appear in the decision
inbox. Use Review diff and Apply to main in Autopilot run history to review and apply verified work, leaving unstaged edits in the local main checkout.

Sessions includes an archive review queue (seven idle days by default), unread
priority when Codex exposes a receipt, seven-day snoozing and reversible archives.
Nothing is archived on a timer. Missing read state stays unknown. Pinned sessions
and projects with active/unobserved Hangar jobs are protected. Idle means no
observed transcript/native activity or explicit Hangar open/review; visits in
other apps cannot all be observed.

Groups & sections mirrors native Codex sections and adds shared Hangar groups for
both agents. Suggestions first use native session titles to propose broad work topics across
repositories and agents. These are conservative local keyword rules, not an LLM
reading the full conversation. Ambiguous titles abstain; a single-project edit or
working-folder match is an explicitly labeled fallback. No transcript bodies are
stored for grouping or sent to a model. Claude custom titles are preserved. Accepting a
suggestion changes Hangar only. Explicit “Move in Codex too” and “Archive in Codex
too” actions use the native Codex app-server protocol. Claude grouping/archiving
is a Hangar overlay; its original transcripts remain untouched. New activity
resurfaces a Hangar-archived session. Metadata is private to the selected machine.

Step back (the first tab on Sessions) is the exception to "no transcript bodies":
it keeps your own messages, cut short and stored apart, and hands them to a reader
you pick so it can say what you are after and where you drifted. See
[Step back](step-back.md) for what it keeps and what leaves the machine.

Test runs are left out of the list until you show them: a session that ran in the
system temp folder and edited no project (a scripted `codex exec` or `claude -p`
probe, say). They never come up for archive review.

## Who changed what

A project's Work tab shows its last seven days on main as a picture: a lane for
Claude and one for Codex, a bar per session, a dot per commit, and a warm band
where two sessions worked on the project within two hours of each other (striped
when the two are different agents). The Sessions page opens with the same picture
for every project at once: a row per project on one shared clock, a Claude lane
over a Codex lane, collisions first, and a card for each time Claude and Codex
worked on the same project within two hours. The Sessions list shows what each
session committed beside its title. Arrows beside "last 7 days" step to earlier
weeks (the engine's `until=` ends the window at a given Unix second), and a project
opened from the board shows the board's week and day. `hangar_activity` gives
agents the same answer, for one project or, without `repo`, for all of them.

A commit is tied to a session by evidence, strongest first: the session printed
git's own `[main 1a2b3c4]` line for it within half an hour (the same line read days
later, in a log or a test file, is history); it printed the hash within five minutes
after the commit (a quiet `git commit -q`, then `git log`); the hash was among the
newest three lines of a longer `git log` it printed within two minutes after; its
`git push` moved the branch to the commit within five minutes after (the only trace
a merge leaves); or it edited the commit's files in the three hours before. A `Co-Authored-By: Claude` trailer rules
out Codex sessions for the last rule and still says Claude when no session is
found. The session index keeps only commit hashes and edit times from transcripts,
never message text. A Claude session's helper agents (its subagents and workflow
agents, kept under `<session>/subagents/`) count as the session: their edits and
commits are its work, and the session pane says how many it started. Edits made
through shell commands are not indexed, so their commits can show as "no session
found".

## Agents

`scripts/mcp-hangar.mjs` is the one MCP server Claude Code and Codex start for
Hangar. Besides the local AI stack it exposes the project world, read from the
bundled engine on loopback (`HANGAR_ENGINE_URL` overrides `127.0.0.1:7789`):

What you chose in World counts here too. A project you took off the map, one on an
island you hid, or one you marked Discontinued is left out of `hangar_pending`;
discontinued products are left out of `hangar_products`. Asked for by name they still
answer, and say so. An agent cannot bring them back; that stays with you.

| Tool | Answers |
| --- | --- |
| `hangar_pending` | What is waiting on you: uncommitted, not pushed, a pull needed, open pull requests. Your own repos by default; `scope: all` adds vendor copies and forks. |
| `hangar_brief` | One project: purpose, island, what needs you, folder and branch state, recent commits, running app, Hangar jobs, recent sessions. |
| `hangar_find` | Projects by name or description, with folders and what is waiting. |
| `hangar_sessions` | Recent Claude Code and Codex sessions, by project, agent and age, with where each opens and what each committed. Test runs in a temp folder are left out. |
| `hangar_activity` | Who changed what across every project (collisions between Claude and Codex first) or, with `repo`, in one project: each main-branch commit with the session that made it and why, and every stretch where two sessions (above all Claude and Codex) worked on it within two hours. |
| `hangar_stepback` | What you are really after across all your sessions, from the latest [Step back](step-back.md): your goals and the call you made on each, the next moves, the open questions and what waits on you. Read-only; a session calls it before sizeable work and names the goal the work serves. |
| `hangar_jobs`, `hangar_job` | The jobs Hangar ran and their steps; start, stop or acknowledge one (same limits as the task composer). |
| `hangar_open`, `hangar_note`, `hangar_apps`, `hangar_rescan` | Open a folder in an agent or editor; focus / park / hide and a next step; running apps and ports; rescan. |

The tools read the same engine the World and Sessions pages read, so an agent and
the owner see one answer. If the engine is not running the first call starts it
the way opening World does. Writes go through the engine's own checks: folders
are resolved by project id, jobs run fixed agent commands, and notes land in
Hangar's private metadata, never in a repo. Session history is evidence of past
work, not proof that a process is running.

## Identity and world navigation

The default palette is Hangar cobalt with basalt surfaces and warm portal light.
Existing explicit palette choices remain available. Foundry Island is the primary
logo in the app header, installation icons and world entrance. Its faceted blue
rock and warm doorway connect the identity to the actual island world. See
`docs/brand.md`.

Search dims unrelated buildings. Island chips focus a district; Home restores
the whole map; Expand gives the world more space. Live work highlights only jobs
observed by Hangar, including warm island beacons. Running apps have separate
labels. A failed 3D renderer offers the project list instead of a permanent spinner.
Keyboard search, focus states, reduced motion and light graphics remain supported.

## Project panes and actions

Selecting a project opens a pane in the current World or Projects view. Live work
holds jobs, sessions and PlanQuest; Repository restores Hangar's notes, district
assignment, checkout/editor actions, app controls, commits and Git changes. This
pane reuses Hangar's repository interface without starting a second WebGL renderer.
It is included in Hangar.

Right-click a building, project tile or explorer row, or use its visible actions
button. Focus marks important work; Park means relevant but later, on the same
category's island. Off the map hides irrelevant work from the map and ordinary
lists; the Off the map filter lets you restore it. Discontinued is for work you have
stopped: the project leaves the map, Focus and Parked and waits under its own
Discontinued filter, and Bring back returns it to its island. A product can be marked
from its card in Products or in Pick priorities. It then leaves the product lists and
totals for the Discontinued page, and takes its projects with it, except a repository
another product still uses. Nothing is shut down. These actions save
local Hangar metadata only: they never delete a checkout, GitHub repository or session.

On the Hangar host, the World page lists the projects in Focus above the map, latest
work first. Start or resume a Codex session from a row, take a project out of Focus, or
open Pick priorities to change many at once. Focus also decides what shows in the
Focus and Portfolio plan views in Products, the mobile app and Instagram Studio. There is
no separate list of pinned projects.

### One project, several repositories

A project can live in several repositories, such as an app and its website. Choose
Combine repositories in the World or Projects menu, or Combine with another repository in
a project's own menu, pick them, and name the project. The first one leads: its logo and
description stand for the project. The project then takes one building, one row and one
place in Focus and on its island. Its commits, changes and pull requests add up, and
sessions and running apps from every repository show under it. Buttons at the top of its
pane choose which repository Repo, Architecture, Timeline and a new session work on.

Change its repositories renames the project, changes which one leads, or separates them
again. Combining changes only how Hangar shows them: nothing moves on disk or on GitHub.
The choice is kept in `var/islands.json` with the island preferences, on each machine.

### Pull and push everything

Sync all, beside the counts above the map, asks GitHub about every main folder and lists
what would happen before anything does:

- **Get from GitHub** and **Send to GitHub** list each repository with its commits. Clear
  a checkbox to leave one out, or choose Only pull or Only push.
- **Needs you** lists what sync leaves alone, and why: both sides have new commits,
  uncommitted files touch what GitHub changed, a coding job is running there, or GitHub
  refused.
- Uncommitted files are counted with a link to them. Sync never commits for you.
- With several clones of one repository, Hangar works in the one whose folder has the
  repository's name, and then the one kept where most of your others are. A clone made for
  a check or a deploy is never pulled. A folder with another name shows it beside the
  project, so you can see which one a sync would change.
- Folders with no GitHub repository or tracked branch are listed at the end.

A pull only fast-forwards and never touches uncommitted files. A push sends the commits
you saw: if the folder has moved on since, it is skipped until you look again. There is no
forced push, rebase or merge commit. When it finishes, whatever could not be done comes
first, with the reason. Pull and push in a project's menu does the same for that project.

Everything waiting opens Repository tools, with Changes, Apps, All, Focus, Here, Not here,
Shipped, Parked, Off the map and Spare folders, including rescan and Hangar's checked
pull/push operations. History & replay exposes project arrivals by creation date (not historical code snapshots); Activity and Shipped
lenses remain available. Remote desktop and app-launch controls remain restricted
to their host; use Live work for managed remote coding jobs.

## Public source and handoff

Standard dev/start commands bind to loopback. Never expose the unauthenticated
local console on a LAN or public tunnel. Use the explicit SSH forwarding above.
Before publishing changes, run `node scripts/check-public-source.mjs origin/main`;
it checks every outgoing commit as well as the working tree and reports matching
file names without printing secret values. Manually review screenshots and prose.
Private `var/`, environment files and captures remain ignored.

Use `docs/second-machine-handoff.md` for the other machine. Production compilation,
automated tests and a disposable second-node fixture do not replace that physical
two-machine verification.

## Organize and inspect projects

Sort projects into islands presents the entire catalog, including hidden projects, with
purpose, current category and a persistent reviewed state. Filter by category,
select shown projects, and move irrelevant work off the map in bulk before sorting
anything. On the map, Needs review, Off the map and All projects are separate views.
Visibility, work status and category are independent: hiding or parking never
erases a chosen category. Hidden projects are excluded from map island counts.
The old age/origin/status buckets (Attic, Workshop, Borrowed, Vendor yard, Off the
map, Focus and Parked) no longer define islands. Unassigned projects are
Uncategorized; age, forks and local-only provenance do not imply irrelevance.
Existing purpose categories and name-based suggestions stay available for review.
Select projects, choose
or create a destination, inspect the preview and Apply category. Keep categories
marks reviewed without moving anything. Edit islands renames islands, moves
projects between them, and can take a whole island off the map and put it back; this never deletes files, sessions or plan links. Individually hidden
projects remain hidden when the island is restored.

Project panes include Architecture and Timeline. Architecture shows an
[Archify](https://github.com/tt-a1i/archify) drawing of the project. Nothing is
drawn until you press Draw: then Claude Code or Codex, signed in with your own
account, reads the checkout and replies with an Archify candidate. Hangar saves
it, runs Archify's checks (validation, source evidence pinned to the current
commit, a real-browser readability check) and sends the problems back for up to
two repairs. A drawing replaces the previous one only after it passes. The run
only reads: Claude gets reading tools only; Codex is asked to read only, but its
sandbox is not enforced on every platform. Drawings stay in local engine storage
(`var/engine/architecture/`) and open in a sandboxed frame with no network. Install
the skill once with `npx skills add tt-a1i/archify -g`; Node.js runs its checks.

Architecture also has **Dependencies** and **Change Impact**. On the machine
with the checkout, set `HANGAR_CBM_BIN` to the absolute path of the trusted
[Codebase Memory v0.12.1 binary](https://github.com/DeusData/codebase-memory-mcp/releases/tag/v0.12.1)
in Hangar's environment (for example in its ignored `.env.local`), then
restart Hangar and the project engine. Use the binary directly from the release.
Hangar calls its CLI without installing MCP hooks or changing agent clients.
Click **Build code index** on a clean checkout. Indexes stay in the engine's
private `code-graph` directory and are keyed to the local checkout. Each
connected machine enables indexing and builds its own baseline.

Dependencies starts at one tracked file. Select an incoming or outgoing file to
follow it, or open **Link evidence** to see the indexed commit's source around
a call site. Change Impact compares tracked edits with that commit and shows
possible callers up to two hops away. Refresh after editing or switching
commits. A new HEAD requires a fresh index. The graph reflects static analysis
and the indexer's language and file coverage. Inspect the code before relying
on a relationship.

The [twelve world styles](world-styles.md) share the project catalog. Choose
one with the World style button. Buildings uses islands, Airplanes uses a
single airport, and the graph views use categories and observed repository
topics.

To draw every project on this machine in one go, run
`node scripts/draw-architecture-all.mjs` (your own repos, two at a time, Claude by
default; `--provider codex`, `--include-vendor`, `--redraw`, `--only a,b`, and
`--out <folder>` to export copies under an index page). A drawing already at the
checkout's HEAD is skipped.

Timeline groups local Git history across refs into monthly chapters with commit
subjects and local tags. It includes up to 20,000 commits; absent remote history
needs a fetch. Both views require a checkout on the selected machine.

Run `python engine/selftest.py` for an isolated engine test: it copies only the
bundled source into a temporary directory, creates a synthetic repository and
checks discovery, HTTP, architecture, chronology and origin restrictions. No
Atlas checkout or service is consulted.
