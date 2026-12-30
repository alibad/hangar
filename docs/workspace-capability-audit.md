# Workspace capability audit

The world is a navigation surface over the same repository tools. Visual integration
must not remove actions or hide prerequisites.

## Restored workflows

- Projects without any checkout expose **Clone on this machine** in their Live work
  pane. The user chooses a configured main code root and a new folder. Clone never
  overwrites an existing directory. The backend indexes the checkout before reporting
  completion; starting an agent is a separate action.
- **Start or continue coding** opens a task composer with resumable conversations,
  recorded purpose and next step, checkout state, and recent session evidence.
  Continuing sends the actual provider/session ID. New tasks have an editable draft;
  absent a recorded next step, the draft requests investigation before code changes.
- **Edit islands** opens Shape your islands: every island on the left, the open one on
  the right. Right-click an island or its label on the map to open it there. **Rename**
  sits beside the island's name (F2 or a double-click in the list also works) and changes
  only the name. Select projects and choose Move to…, or drag them onto an island; Add
  projects brings them in from elsewhere. An island or its projects can leave the map and
  come back. Changes save at once, and moves, renames and hiding offer Undo. Empty custom
  islands appear in management and on the map once they have a project. Files, sessions
  and plan links are never touched. Uncategorized is the holding area and keeps its name.
  Island operations now run in Hangar and persist to ignored `var/islands.json`.
  They use the existing project catalog but do not require the scanner's newer
  workspace endpoint or a scanner restart. Each connected machine owns its preferences.
- **Pull and push everything** (also **Sync all** beside the counts) asks GitHub about
  every main checkout and shows what each would get or send before anything happens.
  Diverged branches, uncommitted files that GitHub also changed, and active or unobserved
  Hangar jobs are left alone, with the reason per repository. No forced update, rebase, or
  merge commit is performed.
- **Combine repositories** shows several repositories as the one project they are, and
  separates them again. It changes only `var/islands.json`.
- Repository panes retain notes, checkout details, original Git controls and app tools.

## Remaining gaps

- The project engine and renderer now ship inside Hangar. The launcher never
  discovers a sibling checkout or connects to the old Atlas port. Private runtime
  data is in ignored `var/engine`. A clean-room test copies only bundled files and
  verifies synthetic discovery, rendering assets and project inspection.
- Python code changes still require restarting Hangar's bundled engine when no
  managed job or repository operation is running. An in-app safe update flow is
  not yet implemented.
- Task context is an evidence-based editable draft, not semantic certainty about what
  remains unfinished. It does not automatically choose linked PlanQuest milestones.
- Managed coding targets the main checkout; selecting a secondary checkout is not
  yet supported by this composer.
- Workspace operation history is bounded and in memory. It does not recover running
  clone/pull jobs after a backend restart. Do not restart during these operations.
- A physical second-machine acceptance test is still required. Local proxy fixtures
  do not establish that SSH, provider logins and permissions work on another computer.

## Validation

Disposable local workspaces exercise real Git clone, island create/assign/hide/restore,
bulk-pull results, and captured continuation payloads. Browser checks cover desktop
and narrow layouts. Test sessions capture requests without launching an agent.
Private workspace preferences, session contents, and screenshots stay outside source.
