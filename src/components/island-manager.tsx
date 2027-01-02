"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { ArrowLeft, Check, ChevronDown, Eye, EyeOff, Inbox, Loader2, Pencil, Plus, Search, X } from "lucide-react";
import { workspaceResponse } from "@/lib/workspace-response";
import HangarLoading from "./hangar-loading";
import { ProjectEmblem, useProject } from "./project-identity";
import type { Island, WorkspaceProject } from "./workspace-operations";
import "./island-manager.css";

/** Projects without an island. The store never renames it, so neither does this dialog. */
const UNSORTED = "uncategorized";
const NAME_LIMIT = 60;
/** The API takes 300 projects and 32 KB per request, so a large move goes in parts. */
const BATCH = 100;
type Notice = { text: string; undo?: () => Promise<Notice | void> };

const plural = (n: number, word = "project") => `${n} ${n === 1 ? word : `${word}s`}`;
const has = (text: string, query: string) => text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
const belongs = (project: WorkspaceProject, island: string) => project.family === island || project.hiddenByIsland === island;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

export default function IslandManager({ island: opened, machine, machineName, projects, onClose, onChanged }: {
  island?: string; machine: string; machineName: string; projects: WorkspaceProject[]; onClose: () => void; onChanged: () => void | Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null), rail = useRef<HTMLElement>(null), renameButton = useRef<HTMLButtonElement>(null);
  const [islands, setIslands] = useState<Island[] | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [notice, setNotice] = useState<Notice | null>(null);
  const [picked, setPicked] = useState(opened || "");
  // A phone shows one pane at a time: the islands, then the one you open.
  const [pane, setPane] = useState<"islands" | "island">(opened ? "island" : "islands");
  const [query, setQuery] = useState(""), [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false), [chosen, setChosen] = useState<string[]>([]);
  const [draft, setDraft] = useState<string | null>(null), [fresh, setFresh] = useState<string | null>(null);
  const [drag, setDrag] = useState<string[]>([]), [over, setOver] = useState("");
  const changed = useRef(onChanged); changed.current = onChanged;
  const endpoint = `/api/world/${machine}/proxy/islands`;

  const load = useCallback(async () => {
    setIslands((await workspaceResponse<{ islands: Island[] }>(await fetch(endpoint, { cache: "no-store" }))).islands);
  }, [endpoint]);
  const send = useCallback(async (body: Record<string, unknown>) =>
    workspaceResponse<{ island?: string }>(await fetch(endpoint, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(body) })), [endpoint]);
  const refresh = useCallback(async () => { await Promise.all([load(), changed.current()]); }, [load]);

  useEffect(() => { const d = dialog.current; d?.showModal(); return () => d?.close(); }, []);
  useEffect(() => { load().catch(e => setError((e as Error).message)); }, [load]);

  const named = (id: string) => islands?.find(i => i.id === id)?.name || id;
  // Match the map: an island is labelled with the projects the map shows.
  const shown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of projects) if (!p.hidden) counts.set(p.family, (counts.get(p.family) || 0) + 1);
    return counts;
  }, [projects]);
  const count = (i: Island) => i.hidden ? i.repos : shown.get(i.id) || 0;
  const unsorted = islands?.find(i => i.id === UNSORTED);
  const active = islands?.filter(i => !i.hidden && i.id !== UNSORTED) || [], hidden = islands?.filter(i => i.hidden) || [];
  const selected = islands?.find(i => i.id === picked) || (unsorted && !unsorted.hidden && unsorted.repos ? unsorted : active[0] || unsorted || hidden[0]);
  const id = selected?.id || "";

  const ready = !!islands;
  // Start on the open island, and return there when the control that did the work is gone.
  useEffect(() => {
    if (!ready || busy || (document.activeElement !== document.body && document.activeElement?.closest(".im-body"))) return;
    const row = rail.current?.querySelector<HTMLButtonElement>('[aria-current="true"]');
    row?.scrollIntoView({ block: "nearest" }); row?.focus({ preventScroll: true });
  }, [ready, busy]);
  // A message with nothing to undo has done its job once read.
  useEffect(() => { if (!notice || notice.undo) return; const timer = setTimeout(() => setNotice(null), 6000); return () => clearTimeout(timer); }, [notice]);

  const members = projects.filter(p => belongs(p, id)).sort((a, b) => Number(!!a.hidden) - Number(!!b.hidden) || byName(a, b));
  // Unsorted projects come first: they are the ones waiting for an island.
  const others = projects.filter(p => !belongs(p, id)).sort((a, b) => Number(b.family === UNSORTED) - Number(a.family === UNSORTED) || Number(!!a.hidden) - Number(!!b.hidden) || byName(a, b));
  const list = (adding ? others : members).filter(p => has(p.name, filter) || (adding && has(named(p.family), filter)));
  const picks = projects.filter(p => chosen.includes(p.id));
  const allShown = !!list.length && list.every(p => chosen.includes(p.id));
  const onMap = shown.get(id) || 0, off = members.length - onMap;

  const taken = (name: string, except = "") => !!islands?.some(i => i.id !== except && i.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase());
  const renaming = draft !== null && !!selected;
  const renameProblem = renaming && taken(draft, id) ? "Another island already has this name." : "";
  const freshProblem = fresh !== null && taken(fresh) ? "An island already has this name." : "";

  function open(next: string, select: string[] = []) {
    setPicked(next); setPane("island"); setDraft(null); setAdding(false); setFilter(""); setChosen(select);
  }
  async function run(work: () => Promise<Notice | void>) {
    setBusy(true); setError(""); setNotice(null);
    try { const done = await work(); await refresh(); setNotice(done || null); return true; }
    catch (e) { setError((e as Error).message); await refresh().catch(() => { /* the first message says what failed */ }); return false; }
    finally { setBusy(false); }
  }
  async function assign(target: string, ids: string[]) {
    for (let i = 0; i < ids.length; i += BATCH) await send({ action: "assign-island", island: target, repos: ids.slice(i, i + BATCH) });
  }

  function move(target: string, ids: string[], create = false) {
    const from = new Map<string, string[]>();
    for (const p of projects) if (ids.includes(p.id)) from.set(p.family, [...(from.get(p.family) || []), p.id]);
    // A hidden island takes no projects, so a move out of one can't be put back in one step.
    const reversible = ![...from.keys()].some(f => islands?.find(i => i.id === f)?.hidden);
    return run(async () => {
      const destination = create ? (await send({ action: "create-island", name: target })).island! : target;
      await assign(destination, ids);
      setChosen([]); setFilter(""); setAdding(false);
      return { text: `Moved ${ids.length === 1 ? projects.find(p => p.id === ids[0])?.name : plural(ids.length)} to ${create ? target.trim() : named(destination)}.`, undo: reversible ? async () => {
        for (const [family, repos] of from) {
          // Uncategorized leaves the list once it is empty; clearing the choice puts a project back there.
          await assign(family, repos).catch(async e => { if (family !== UNSORTED) throw e; for (const repo of repos) await send({ action: "reset-assignment", repo }); });
        }
        return { text: "Move undone." };
      } : undefined };
    });
  }
  function rename(event: FormEvent) {
    event.preventDefault();
    const name = draft?.trim() || "", before = selected?.name || "";
    if (!name || renameProblem || busy) return;
    if (name === before) { stopRenaming(); return; }
    void run(async () => {
      await send({ action: "rename-island", island: id, name });
      return { text: `Renamed ${before} to ${name}.`, undo: async () => { await send({ action: "rename-island", island: id, name: before }); return { text: `Renamed back to ${before}.` }; } };
    }).then(saved => { if (saved) stopRenaming(); });
  }
  function stopRenaming() { setDraft(null); requestAnimationFrame(() => renameButton.current?.focus()); }
  function startRenaming(island: Island) {
    if (island.id === UNSORTED || busy) return;
    if (island.id !== id) open(island.id); else setPane("island");
    setDraft(island.name);
  }
  function create(event: FormEvent) {
    event.preventDefault();
    const name = fresh?.trim() || "";
    if (!name || freshProblem || busy) return;
    void run(async () => {
      const made = (await send({ action: "create-island", name })).island!;
      setFresh(null); setQuery(""); open(made); setAdding(true);
      return { text: `Created ${name}.` };
    });
  }
  function visibility(show: boolean) {
    const name = selected!.name, body = (restore: boolean) => ({ action: restore ? "restore-island" : "hide-island", island: id });
    const text = (restore: boolean) => restore ? `${name} is back on the map.` : `${name} is off the map. Its files, sessions and plans are untouched.`;
    void run(async () => { await send(body(show)); setChosen([]); setAdding(false); return { text: text(show), undo: async () => { await send(body(!show)); return { text: text(!show) }; } }; });
  }
  function putOnMap() {
    const repos = picks.map(p => p.id), state = (off: boolean) => send({ action: "set-project-state", repos, hidden: off });
    void run(async () => { await state(false); setChosen([]); return { text: `${repos.length === 1 ? picks[0].name : plural(repos.length)} back on the map.`, undo: async () => { await state(true); return { text: "Off the map again." }; } }; });
  }

  const toggle = (project: string) => setChosen(ids => ids.includes(project) ? ids.filter(x => x !== project) : [...ids, project]);
  function railKeys(event: KeyboardEvent<HTMLElement>) {
    const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-row]")], at = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
    if (to !== undefined) { event.preventDefault(); rows[Math.max(0, Math.min(rows.length - 1, to))].focus(); }
    const island = event.key === "F2" && islands?.find(i => i.id === rows[at].dataset.row);
    if (island) { event.preventDefault(); startRenaming(island); }
  }
  /** Escape leaves the innermost step first, and closes the dialog only when there is none left. */
  const escape = (leave: () => void) => (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); leave(); } };

  const landing = (island: Island) => drag.length && !island.hidden && island.id !== id && !busy ? {
    onDragOver: (event: DragEvent) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; setOver(island.id); },
    onDragLeave: () => setOver(current => current === island.id ? "" : current),
    onDrop: (event: DragEvent) => { event.preventDefault(); setOver(""); setDrag([]); void move(island.id, drag); },
  } : {};
  const row = (island: Island) => <button key={island.id} type="button" className={`im-island${over === island.id ? " is-over" : ""}`} data-row={island.id} aria-current={island.id === id}
    aria-label={`${island.name}, ${plural(count(island))}`} onClick={() => open(island.id)} onDoubleClick={() => startRenaming(island)} {...landing(island)}>
    {island.id === UNSORTED ? <Inbox size={15} /> : island.hidden ? <EyeOff size={15} /> : null}<span>{island.name}</span><small>{count(island)}</small></button>;

  const matches = (island: Island) => has(island.name, query);
  const found = query.trim() ? projects.filter(p => has(p.name, query)).sort(byName) : [];
  const railEmpty = !!query.trim() && !islands?.some(matches) && !found.length;
  const targets = islands?.filter(i => !i.hidden && i.id !== id).sort((a, b) => Number(a.id === UNSORTED) - Number(b.id === UNSORTED) || byName(a, b)) || [];
  const restorable = picks.length > 0 && picks.every(p => p.hidden && !p.hiddenByIsland && p.attention !== "discontinued");

  return <dialog ref={dialog} className="island-manager" aria-labelledby="island-manager-title" data-pane={pane}
    onKeyDownCapture={e => { if (e.key === "Escape" && e.currentTarget.querySelector(".im-popup")) e.preventDefault(); /* the open menu closes, not the dialog */ }}
    onCancel={e => { if (e.target !== e.currentTarget) return; e.preventDefault(); if (busy) return; if (adding) { setAdding(false); setChosen([]); setFilter(""); } else onClose(); }}
    onMouseDown={e => { if (e.target === e.currentTarget && !busy && !chosen.length && !renaming) onClose(); }}>
    <div className="im-frame">
      <header className="im-header">
        <div><h2 id="island-manager-title">Shape your islands</h2><p>{machineName}{islands ? ` · ${plural(active.length + hidden.length, "island")} · ${plural(projects.length)}` : ""}</p></div>
        <button type="button" className="im-icon" aria-label="Close" disabled={busy} onClick={onClose}><X size={18} /></button>
      </header>

      {!islands && (error ? <div className="im-start"><p role="alert">{error}</p><button type="button" className="im-button" onClick={() => { setError(""); load().catch(e => setError((e as Error).message)); }}>Try again</button></div>
        : <div className="im-start"><HangarLoading label="Reading your islands" steps={["Listing islands", "Counting projects"]} /></div>)}

      {islands && <div className="im-body">
        <section className="im-rail">
          <label className="im-search"><Search size={15} /><input type="search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={query ? escape(() => setQuery("")) : undefined} placeholder="Find an island or project" aria-label="Find an island or project" /></label>
          <nav ref={rail} aria-label="Islands" onKeyDown={railKeys} className={drag.length ? "is-receiving" : undefined}>
            {unsorted && !unsorted.hidden && (unsorted.repos > 0 || id === UNSORTED) && matches(unsorted) && row(unsorted)}
            {active.filter(matches).map(row)}
            {hidden.some(matches) && <><h3>Off the map</h3>{hidden.filter(matches).map(row)}</>}
            {found.length > 0 && <><h3>Projects</h3>{found.slice(0, 20).map(p => <button key={p.id} type="button" className="im-island im-found" data-row={`project:${p.id}`} onClick={() => open(p.hiddenByIsland || p.family, [p.id])}><ProjectEmblem id={p.id} name={p.name} size={24} /><span>{p.name}<small>{named(p.hiddenByIsland || p.family)}</small></span></button>)}</>}
            {railEmpty && <p className="im-none">Nothing matches “{query.trim()}”.</p>}
          </nav>
          {fresh === null ? <button type="button" className="im-new" disabled={busy} onClick={() => setFresh(railEmpty ? query.trim() : "")}><Plus size={16} />New island</button>
            : <form className="im-create" onSubmit={create}><label htmlFor="im-new-name">New island</label>
              <input id="im-new-name" autoFocus value={fresh} maxLength={NAME_LIMIT} readOnly={busy} onChange={e => setFresh(e.target.value)} onKeyDown={escape(() => setFresh(null))} placeholder="A product, purpose or workstream" aria-describedby={freshProblem ? "im-new-problem" : undefined} aria-invalid={!!freshProblem} />
              {freshProblem && <p id="im-new-problem" className="im-problem">{freshProblem}</p>}
              <div><button type="button" className="im-button" disabled={busy} onClick={() => setFresh(null)}>Cancel</button><button className="im-button is-primary" disabled={busy || !fresh.trim() || !!freshProblem}>Create</button></div></form>}
        </section>

        {selected ? <section className="im-detail" aria-label={selected.name}>
          <div className="im-title">
            <button type="button" className="im-back" onClick={() => { setPane("islands"); setDraft(null); setAdding(false); setChosen([]); }}><ArrowLeft size={16} />Islands</button>
            {renaming ? <form className="im-rename" onSubmit={rename}>
              <input autoFocus value={draft} maxLength={NAME_LIMIT} readOnly={busy} onFocus={e => e.target.select()} onChange={e => setDraft(e.target.value)} onKeyDown={escape(stopRenaming)} aria-label="Island name" aria-describedby="im-rename-help" aria-invalid={!!renameProblem} />
              <button className="im-button is-primary" disabled={busy || !draft.trim() || !!renameProblem}>{busy ? "Saving…" : "Save"}</button><button type="button" className="im-button" disabled={busy} onClick={stopRenaming}>Cancel</button>
            </form> : <div className="im-heading"><h3 onDoubleClick={() => startRenaming(selected)}>{selected.name}</h3>
              {id !== UNSORTED && <button ref={renameButton} type="button" className="im-button" title="Rename (F2)" disabled={busy} onClick={() => startRenaming(selected)}><Pencil size={14} />Rename</button>}
              {selected.hidden ? <button type="button" className="im-button is-primary" disabled={busy} onClick={() => visibility(true)}><Eye size={15} />Put back on the map</button>
                : (id !== UNSORTED || members.length > 0) && <button type="button" className="im-button" disabled={busy} onClick={() => visibility(false)}><EyeOff size={14} />Take off the map</button>}</div>}
            <p id="im-rename-help" className={renameProblem ? "im-problem" : undefined}>{renaming ? renameProblem || "Only the name changes. Projects, folders and sessions stay where they are."
              : selected.hidden ? `This island is off the map with its ${plural(members.length)}. Nothing was deleted.`
              : id === UNSORTED ? members.length ? "These projects have no island yet. Select some and move them, or drag them onto an island." : "New projects wait here until you give them an island."
              : !members.length ? "No projects yet. The island appears on the map once it has one."
              : !onMap ? `Not on the map, because ${members.length === 1 ? "its project is" : `all ${members.length} of its projects are`} off the map.`
              : `${plural(onMap)} on the map${off ? ` · ${off} off the map` : ""}`}</p>
          </div>

          {(adding || members.length > 0) && <div className="im-tools">
            {adding ? <strong>Add projects</strong> : <label className="im-all"><input type="checkbox" checked={allShown} ref={el => { if (el) el.indeterminate = !allShown && picks.length > 0; }} disabled={busy || !list.length} onChange={() => setChosen(ids => allShown ? ids.filter(x => !list.some(p => p.id === x)) : [...new Set([...ids, ...list.map(p => p.id)])])} />Select all</label>}
            {(adding || members.length > 8) && <label className="im-search"><Search size={14} /><input key={String(adding)} type="search" autoFocus={adding} value={filter} onChange={e => setFilter(e.target.value)} onKeyDown={filter ? escape(() => setFilter("")) : undefined} placeholder={adding ? "Search every other project" : `Search ${plural(members.length)}`} aria-label={adding ? "Search projects to add" : `Search projects in ${selected.name}`} /></label>}
            {!adding && !selected.hidden && id !== UNSORTED && <button type="button" className="im-button im-add" disabled={busy} onClick={() => { setAdding(true); setChosen([]); setFilter(""); }}><Plus size={15} />Add projects</button>}
          </div>}

          <div className="im-projects" key={`${id}-${adding}`}>
            {list.map(p => <ProjectRow key={p.id} project={p} line={adding ? named(p.hiddenByIsland || p.family) : undefined} checked={chosen.includes(p.id)} busy={busy} reveal={chosen.length === 1 && chosen[0] === p.id && !adding} onToggle={() => toggle(p.id)}
              onDrag={adding ? undefined : on => setDrag(on ? (chosen.includes(p.id) ? chosen : [p.id]) : [])} />)}
            {!list.length && <div className="im-empty">{filter.trim() ? <p>Nothing matches “{filter.trim()}”.</p> : adding ? <p>Every project is already on this island.</p>
              : <><p>{id === UNSORTED ? "Every project has an island." : "This island is empty."}</p>{!selected.hidden && id !== UNSORTED && <button type="button" className="im-button is-primary" disabled={busy} onClick={() => setAdding(true)}><Plus size={15} />Add projects</button>}</>}</div>}
          </div>

          {adding ? <footer className="im-actions"><span>{chosen.length ? `${chosen.length} selected` : "Choose the projects that belong here"}</span>
            <button type="button" className="im-button" disabled={busy} onClick={() => { setAdding(false); setChosen([]); setFilter(""); }}>Cancel</button>
            <button type="button" className="im-button is-primary" disabled={busy || !chosen.length} onClick={() => void move(id, chosen)}>{busy ? <Loader2 size={15} className="im-spin" /> : null}{chosen.length ? `Add ${plural(chosen.length)}` : "Add projects"}</button></footer>
            : picks.length > 0 && <footer className="im-actions"><span>{picks.length} selected</span><button type="button" className="im-button is-quiet" disabled={busy} onClick={() => setChosen([])}>Clear</button>
              {restorable && <button type="button" className="im-button" disabled={busy} onClick={putOnMap}><Eye size={15} />Put on the map</button>}
              <MoveTo targets={targets} busy={busy} container={dialog} taken={taken} onMove={target => void move(target, chosen)} onCreate={name => void move(name, chosen, true)} /></footer>}
        </section> : <section className="im-detail"><div className="im-empty"><p>No islands yet. Create one to group your projects.</p></div></section>}
      </div>}

      {islands && <div className="im-notice" role="status" aria-live="polite">{notice && <p><Check size={15} /><span>{notice.text}</span>{notice.undo && <button type="button" disabled={busy} onClick={() => void run(notice.undo!)}>Undo</button>}<button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}><X size={14} /></button></p>}</div>}
      {islands && error && <div className="im-notice is-error" role="alert"><p><span>{error}</span><button type="button" aria-label="Dismiss" onClick={() => setError("")}><X size={14} /></button></p></div>}
    </div>
  </dialog>;
}

function ProjectRow({ project, line, checked, busy, reveal, onToggle, onDrag }: { project: WorkspaceProject; line?: string; checked: boolean; busy: boolean; reveal: boolean; onToggle: () => void; onDrag?: (on: boolean) => void }) {
  const known = useProject(project.id), row = useRef<HTMLLabelElement>(null);
  const detail = line ?? known?.purpose;
  // Coming from a search result, the project is already selected: bring it into view.
  useEffect(() => { if (reveal) row.current?.scrollIntoView({ block: "nearest" }); }, [reveal]);
  return <label ref={row} className={`im-project${checked ? " is-chosen" : ""}`} draggable={!!onDrag && !busy}
    onDragStart={e => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", project.name); onDrag?.(true); }} onDragEnd={() => onDrag?.(false)}>
    <input type="checkbox" checked={checked} disabled={busy} onChange={onToggle} /><ProjectEmblem id={project.id} name={project.name} size={32} />
    <span className="im-name"><b>{project.name}</b>{detail && <small title={detail}>{detail}</small>}</span>{project.hidden && !project.hiddenByIsland && <span className="im-chip">{project.attention === "discontinued" ? "Discontinued" : "Off the map"}</span>}</label>;
}

/** Pick the island to move to, or name a new one, without leaving the selection. */
function MoveTo({ targets, busy, container, taken, onMove, onCreate }: { targets: Island[]; busy: boolean; container: React.RefObject<HTMLDialogElement | null>; taken: (name: string) => boolean; onMove: (island: string) => void; onCreate: (name: string) => void }) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null), name = query.trim(), fresh = !!name && !taken(name);
  const create = () => { setOpen(false); onCreate(name); };
  return <Combobox.Root<Island> items={targets} value={null} autoHighlight itemToStringLabel={i => i.name} open={open} onOpenChange={next => { setOpen(next); if (next) setQuery(""); }} inputValue={query} onInputValueChange={setQuery}
    onValueChange={(target, details) => { if (target && details.reason === "item-press") { setOpen(false); onMove(target.id); } /* typing on the closed button also "selects"; never move on that */ }}>
    <Combobox.Trigger className="im-button is-primary" disabled={busy}>{busy ? <Loader2 size={15} className="im-spin" /> : null}Move to…<ChevronDown size={15} /></Combobox.Trigger>
    {/* The popup stays inside the modal dialog; anything outside it is inert. */}
    <Combobox.Portal container={container}><Combobox.Positioner side="top" align="end" sideOffset={8} collisionPadding={12} positionMethod="fixed" className="im-positioner"><Combobox.Popup className="im-popup" initialFocus={search}>
      <div className="im-search"><Search size={15} /><Combobox.Input ref={search} placeholder="Find or name an island" aria-label="Find or name an island" maxLength={NAME_LIMIT} onKeyDown={event => { if (event.key === "Enter" && fresh && !targets.some(i => has(i.name, name))) { event.preventDefault(); event.preventBaseUIHandler(); create(); } }} /></div>
      <Combobox.List className="im-options">{(island: Island) => <Combobox.Item key={island.id} value={island} className="im-option"><span>{island.name}</span><small>{island.repos}</small></Combobox.Item>}</Combobox.List>
      {fresh && <button type="button" className="im-option im-option-new" onClick={create}><Plus size={15} /><span>Create “{name}” and move</span></button>}
      {!targets.length && !name && <p className="im-none">Type a name to create the first island.</p>}
    </Combobox.Popup></Combobox.Positioner></Combobox.Portal>
  </Combobox.Root>;
}
