"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ArrowRight, AppWindow, Globe2, Maximize2, Minimize2, MoreHorizontal, Pencil, Search, SlidersHorizontal, Star, X } from "lucide-react";
import SidePane from "./side-pane";
import HangarLoading from "./hangar-loading";
import { jobRunning, type HangarJob } from "./hangar-jobs";
import { MenuButton } from "./menu-action";
import { ProjectEmblem } from "./project-identity";
import type { LibrarySession } from "./session-library";
import { SearchPicker } from "./ui/search-picker";
import { exploreGroups, exploreIslands, exploreItem, inScope, sessionsByProject, shortAgo, type ExploreGroupBy, type ExploreItem, type ExploreRepo, type ExploreScope } from "@/lib/explore";
import type { YourTurn } from "@/lib/project-signals";
import "./explore-panel.css";

const SCOPES: { id: ExploreScope; label: string; hint: string }[] = [
  { id: "visible", label: "All", hint: "Every project on the map" }, { id: "focus", label: "Focus", hint: "Starred projects" },
  { id: "parked", label: "Parked", hint: "Set aside for later" }, { id: "hidden", label: "Off the map", hint: "Moved off the map" },
  { id: "discontinued", label: "Discontinued", hint: "Projects you’ve stopped" },
];
const EMPTY: Record<ExploreScope, string> = {
  visible: "No projects here yet.", focus: "Nothing in Focus. Star a project to put it here.",
  parked: "Nothing parked. Park a project from its menu to set it aside.", hidden: "Nothing is off the map.",
  discontinued: "Nothing discontinued. Mark a project from its menu when you stop it for good.",
};
const GROUP_KEY = "hangar-explore-group";
type RunningApps = { repo: string; running: { port: number }[] };

/**
 * The World page's list of projects, beside the map or over the whole window. It answers "what do I open next": what
 * waits on you first, then what runs, then what you worked on last. The same rows serve both sizes; how much each one
 * says follows the room it has (explore-panel.css). Over the whole window a project opens beside the list, so the list
 * keeps its place while you look through projects.
 */
export default function ExplorePanel<R extends ExploreRepo>({ repos, islands, noun, scope, onScope, island, onIsland, query, onQuery, sessions, turn, jobs, apps, local, busy, selected,
  full, onFull, message, onDismiss, menu, width, onWidth, onOpen, onMenu, onContinue, onApp, onAttention, onEditIslands, onGrid }: {
  repos?: R[]; islands: { id: string; name: string }[]; noun: "island" | "group"; scope: string; onScope: (scope: ExploreScope) => void;
  island: string; onIsland: (id: string) => void; query: string; onQuery: (query: string) => void;
  sessions: LibrarySession[]; turn: YourTurn; jobs: HangarJob[]; apps: RunningApps[]; local: boolean; busy: boolean; selected: string | null;
  full: boolean; onFull: (full: boolean) => void; message: string; onDismiss: () => void; menu: ReactNode; width: number; onWidth: (width: number) => void;
  onOpen: (repo: R) => void; onMenu: (repo: R, x: number, y: number) => void; onContinue: (session: LibrarySession) => Promise<boolean>; onApp: (repo: R, port: number) => Promise<boolean>;
  onAttention: (repo: R, value: "focus" | "parked" | null) => Promise<boolean>; onEditIslands: (id?: string) => void; onGrid: () => void;
}) {
  const [by, setByState] = useState<ExploreGroupBy>("activity");
  useEffect(() => { try { if (localStorage.getItem(GROUP_KEY) === "island") setByState("island"); } catch { /* the default */ } }, []);
  const setBy = (next: ExploreGroupBy) => { setByState(next); try { localStorage.setItem(GROUP_KEY, next); } catch { /* kept for this visit */ } };
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(timer); }, []);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [undo, setUndo] = useState<{ repo: R; to: "focus" | "parked" | null } | null>(null);
  const [saved, setSaved] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const text = query.trim().toLowerCase();
  const matching = useMemo(() => (repos || []).filter(r => !text || [r.name, r.description, r.meaning?.purpose, ...(r.members ?? []).map(m => m.name)].join(" ").toLowerCase().includes(text)), [repos, text]);
  const pool = useMemo(() => matching.filter(r => inScope(r, scope)), [matching, scope]);
  const rail = useMemo(() => exploreIslands(pool, islands, island), [pool, islands, island]);
  const byProject = useMemo(() => sessionsByProject(sessions), [sessions]);
  // Jobs and apps are read every few seconds and rarely change: the rows follow what is running, not each reading.
  const runningKey = JSON.stringify([jobs.filter(jobRunning).map(j => [j.repo, j.provider]), apps.filter(a => a.running.length).map(a => [a.repo, a.running.map(x => x.port)])]);
  const running = useMemo(() => {
    const [work, live] = JSON.parse(runningKey) as [[string, string][], [string, number[]][]];
    return { agents: new Map(work), ports: new Map(live) };
  }, [runningKey]);
  const items = useMemo(() => pool.filter(r => !island || r.family === island).map(r => exploreItem(r, byProject.get(r.id) || [], turn, running.agents.has(r.id) || running.ports.has(r.id), now)), [pool, island, byProject, turn, running, now]);
  const groups = useMemo(() => exploreGroups(items, by, rail), [items, by, rail]);
  const names = useMemo(() => new Map(islands.map(f => [f.id, f.name])), [islands]);
  const you = items.filter(i => i.band === "you").length, live = items.filter(i => running.agents.has(i.repo.id) || running.ports.has(i.repo.id)).length;
  const limit = full ? 12 : 6;

  const change = async (repo: R, value: "focus" | "parked" | null) => {
    const before = repo.attention === "focus" || repo.attention === "parked" ? repo.attention : null;
    setUndo(null);
    if (await onAttention(repo, value)) { setSaved(true); if (!repo.hidden) setUndo({ repo: { ...repo, attention: value }, to: before }); }
  };
  const say = async (work: Promise<boolean>) => { setUndo(null); setSaved(await work); };
  // What worked has said its piece after a while; a problem stays until you close it.
  const dismiss = useRef(onDismiss); dismiss.current = onDismiss;
  useEffect(() => {
    if (!saved || !message) return;
    const timer = setTimeout(() => { setSaved(false); setUndo(null); dismiss.current(); }, 10_000);
    return () => clearTimeout(timer);
  }, [saved, message]);
  const step = (e: KeyboardEvent) => {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.altKey || e.ctrlKey || e.metaKey) return;
    const rows = [...(list.current?.querySelectorAll<HTMLButtonElement>(".ex-name") || [])];
    const at = rows.indexOf((e.target as HTMLElement).closest(".ex-row")?.querySelector(".ex-name") as HTMLButtonElement);
    const next = rows[at + (e.key === "ArrowDown" ? 1 : -1)];
    if (!next) { if (e.key === "ArrowUp" && full) { e.preventDefault(); search.current?.focus(); } return; }
    e.preventDefault(); next.focus();
  };

  const scopes = <div className="ex-scopes" role="group" aria-label="Which projects">{SCOPES.map(s =>
    <button key={s.id} title={s.hint} aria-pressed={scope === s.id} onClick={() => onScope(s.id)}>{s.label}<small>{matching.filter(r => inScope(r, s.id)).length}</small></button>)}</div>;
  const grouping = <div className="ex-by" role="group" aria-label="Group projects by">{([["activity", "Activity"], ["island", noun === "island" ? "Island" : "Group"]] as const).map(([id, label]) =>
    <button key={id} aria-pressed={by === id} onClick={() => setBy(id)}>{label}</button>)}</div>;
  const row = (item: ExploreItem<R, LibrarySession>) => <ExploreRow key={item.repo.id} item={item} now={now} place={island || by === "island" || item.repo.family === "uncategorized" ? "" : names.get(item.repo.family) || ""}
    agent={running.agents.get(item.repo.id)} ports={running.ports.get(item.repo.id) || []} local={local} busy={busy} selected={item.repo.id === selected} parkable={scope === "focus" && item.band === "quiet"}
    onOpen={() => onOpen(item.repo)} onMenu={(x, y) => onMenu(item.repo, x, y)} onContinue={session => void say(onContinue(session))} onApp={port => void say(onApp(item.repo, port))} onAttention={value => void change(item.repo, value)} />;

  return <SidePane className={`cw-explore ${full ? "is-full" : ""}`} label="Explore projects" resizeLabel="Resize side panel" width={width} onWidth={onWidth}>
    <header className="ex-head">
      <div className="ex-title"><h2>Find your next focus</h2>
        {repos && <p aria-live="polite">{items.length} {items.length === 1 ? "project" : "projects"}{you > 0 && <> · <b>{you} waiting on you</b></>}{live > 0 && ` · ${live} running`}</p>}</div>
      {full && <label className="ex-search"><Search size={15} aria-hidden="true" /><input ref={search} type="search" value={query} placeholder="Find a project" aria-label="Find a project" onChange={e => onQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Escape" && query) { e.preventDefault(); onQuery(""); }
          if (e.key === "ArrowDown") { e.preventDefault(); list.current?.querySelector<HTMLButtonElement>(".ex-name")?.focus(); }
          if (e.key === "Enter" && groups[0] && !e.nativeEvent.isComposing) onOpen(groups[0].items[0].repo);
        }} /><kbd>/</kbd></label>}
      <div className="cw-pane-actions">
        <MenuButton label="More for World" trigger={<MoreHorizontal size={17} />}>{menu}</MenuButton>
        <button className="cw-pane-expand" aria-label={full ? "Back to the map" : "Expand the project list"} title={full ? "Back to the map (Esc)" : "Expand the list"} onClick={() => onFull(!full)}>{full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
      </div>
    </header>
    <div className="ex-body">
      <nav className="ex-rail" aria-label={noun === "island" ? "Islands" : "Groups"}>
        <button aria-pressed={!island} onClick={() => onIsland("")}><span>All {noun}s</span><small>{pool.length}</small></button>
        {rail.map(f => <button key={f.id} aria-pressed={island === f.id} onClick={() => onIsland(f.id)} onContextMenu={e => { e.preventDefault(); onEditIslands(f.id); }}><span>{f.name}</span><small>{f.count}</small></button>)}
        <button className="ex-manage" onClick={() => onEditIslands()}><SlidersHorizontal size={14} aria-hidden="true" /><span>Edit {noun}s</span></button>
      </nav>
      <div className="ex-main">
        <div className="ex-bar">
          {scopes}
          <div className="ex-island"><SearchPicker compact label={noun === "island" ? "Island" : "Group"} value={island || "all"} onChange={id => onIsland(id === "all" ? "" : id)}
            options={[{ id: "all", label: `All ${noun}s`, detail: `${pool.length} projects`, icon: <Globe2 size={14} /> }, ...rail.map(f => ({ id: f.id, label: f.name, detail: `${f.count} ${f.count === 1 ? "project" : "projects"}` }))]} /></div>
          <div className="ex-grouping"><span aria-hidden="true">Group by</span>{grouping}</div>
        </div>
        <div className="ex-list" ref={list} onKeyDown={step}>
          {!repos && <HangarLoading label="Reading projects…" shape="rows" compact />}
          {groups.map(g => {
            const key = `${scope}|${island}|${by}|${g.id}`, all = !!text || open.has(key) || g.items.length <= limit + 2;
            return <section className="ex-group" key={g.id} aria-label={g.name}>
              <div className="ex-group-head"><h3>{g.name}<small>{g.items.length}</small></h3>
                {by === "island" && g.id !== "uncategorized" ? <button className="ex-edit" onClick={() => onEditIslands(g.id)} aria-label={`Edit ${g.name}`}><Pencil size={13} aria-hidden="true" />Edit</button>
                  : <p>{g.id === "quiet" && scope === "focus" ? "Still a focus? Park the ones that aren’t" : g.hint}</p>}</div>
              <ul>{(all ? g.items : g.items.slice(0, limit)).map(row)}</ul>
              {!all && <button className="ex-more" onClick={() => setOpen(current => new Set(current).add(key))}>Show {g.items.length - limit} more</button>}
            </section>;
          })}
          {repos && !items.length && <div className="ex-empty"><p>{text ? <>Nothing matches “{query.trim()}”{scope !== "visible" ? ` in ${SCOPES.find(s => s.id === scope)?.label}` : ""}.</> : island ? `Nothing from ${names.get(island) || `this ${noun}`} here.` : EMPTY[scope as ExploreScope]}</p>
            {(scope !== "visible" || !!text || !!island) && <button onClick={() => { onQuery(""); onIsland(""); onScope("visible"); }}>Show every project</button>}</div>}
          {!full && !!items.length && <button className="cw-text-button ex-grid" onClick={onGrid}>Open the project grid <ArrowRight size={15} /></button>}
        </div>
      </div>
    </div>
    {full && message && <div className="ex-toast" role="status"><span>{message}</span>
      {undo && <button disabled={busy} onClick={() => { const { repo, to } = undo; setUndo(null); setSaved(true); void onAttention(repo, to); }}>Undo</button>}
      <button className="ex-toast-close" aria-label="Dismiss message" onClick={() => { setUndo(null); setSaved(false); onDismiss(); }}><X size={15} /></button></div>}
  </SidePane>;
}

const agentName = (provider: string) => provider === "codex" ? "Codex" : "Claude";

/** One project: what it is, where it stands, what is loose or running, and how long ago you were there. The name is the
 *  row's button and covers the row; the other controls sit above it. */
function ExploreRow<R extends ExploreRepo>({ item, now, place, agent, ports, local, busy, selected, parkable, onOpen, onMenu, onContinue, onApp, onAttention }: {
  item: ExploreItem<R, LibrarySession>; now: number; place: string; agent?: string; ports: number[]; local: boolean; busy: boolean; selected: boolean; parkable: boolean;
  onOpen: () => void; onMenu: (x: number, y: number) => void; onContinue: (session: LibrarySession) => void; onApp: (port: number) => void; onAttention: (value: "focus" | "parked" | null) => void;
}) {
  const { repo, note, at, dirty, push, pull, prs, resume } = item;
  const purpose = (repo.meaning?.purpose || repo.description || "").replace(/&nbsp;|&#160;/g, " ").trim();
  const about = [place, purpose].filter(Boolean).join(" · ") || (repo.onMachine === false ? "Only on GitHub" : "No description yet");
  const label = !note ? "" : note.kind === "ask" ? "Asked you" : note.kind === "review" ? "Ready to review" : note.kind === "next" ? "Your next step" : note.kind === "commit" ? "Last commit" : `${agentName(note.session?.provider || "")} session`;
  const starred = repo.attention === "focus";
  const more = (e: MouseEvent<HTMLButtonElement>) => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.left, r.bottom + 4); };
  return <li className={`ex-row ${selected ? "is-selected" : ""}`} onContextMenu={e => { e.preventDefault(); onMenu(e.clientX, e.clientY); }}>
    <ProjectEmblem id={repo.id} name={repo.name} size={36} />
    <button className="ex-name" onClick={onOpen} aria-current={selected || undefined}><b>{repo.name}{repo.members && <span className="ex-repos" title={repo.members.map(m => m.name).join(" + ")}>{repo.members.length} repos</span>}</b><small title={about}>{about}</small></button>
    <span className={`ex-note is-${note?.kind || "none"}`} title={note ? `${label}: ${note.text}` : undefined}><span>{note?.text || "No sessions or commits recorded"}</span>{label && <small>{label}</small>}</span>
    <span className="ex-state">
      {agent && <span className="ex-chip is-agent" title={`${agentName(agent)} is working on it`}><i />{agentName(agent)}<span className="ex-wide"> working</span></span>}
      {ports.slice(0, 2).map((port, i) => local ? <button key={port} className={`ex-chip is-app ${i ? "ex-wide" : ""}`} title={`Open the app on port ${port}`} disabled={busy} onClick={() => onApp(port)}><AppWindow size={12} aria-hidden="true" />:{port}</button> : <span key={port} className={`ex-chip is-app ${i ? "ex-wide" : ""}`}>:{port}</span>)}
      {ports.length > 1 && <span className="ex-ports ex-tight" title={ports.map(p => `:${p}`).join(" ")}>+{ports.length - 1}</span>}
      {ports.length > 2 && <span className="ex-ports ex-wide" title={ports.map(p => `:${p}`).join(" ")}>+{ports.length - 2}</span>}
      {dirty > 0 && <span className="ex-fact is-dirty" title={`${dirty} uncommitted ${dirty === 1 ? "file" : "files"}`}><i /><span>{dirty} uncommitted</span></span>}
      {push && <span className="ex-fact is-push" title="Commits that are not on GitHub"><i /><span>to push</span></span>}
      {pull && <span className="ex-fact is-pull" title="GitHub has newer commits"><i /><span>to pull</span></span>}
      {prs > 0 && <span className="ex-fact is-pr" title={`${prs} open pull ${prs === 1 ? "request" : "requests"}`}><i /><span>{prs} {prs === 1 ? "PR" : "PRs"}</span></span>}
    </span>
    <span className="ex-when">{at > 0 && <time dateTime={new Date(at).toISOString()} title={`Last activity ${new Date(at).toLocaleString()}`}>{shortAgo(at, now)}</time>}
      <span className="ex-quick">
        {parkable && <button disabled={busy} title="Set it aside for later" aria-label={`Park ${repo.name}`} onClick={() => onAttention("parked")}>Park</button>}
        {local && resume && <button disabled={busy} title={`Open the ${agentName(resume.provider)} session “${resume.title}”`} aria-label={`Continue ${repo.name}`} onClick={() => onContinue(resume)}>Continue</button>}
      </span></span>
    <span className="ex-acts">
      {repo.hidden ? <button className="ex-back" disabled={busy} onClick={() => onAttention(null)}>{repo.attention === "discontinued" ? "Bring back" : "Put back"}</button>
        : <button className="ex-star" aria-pressed={starred} disabled={busy} title={starred ? "Remove from Focus" : "Add to Focus"} aria-label={`${starred ? "Remove" : "Add"} ${repo.name} ${starred ? "from" : "to"} Focus`} onClick={() => onAttention(starred ? null : "focus")}><Star size={16} /></button>}
      <button aria-label={`More actions for ${repo.name}`} title="More actions" onClick={more}><MoreHorizontal size={16} /></button>
    </span>
  </li>;
}
