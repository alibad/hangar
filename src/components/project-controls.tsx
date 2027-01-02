"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { mapPalette } from "@/lib/map-palette";
import { Archive, ArchiveRestore, AppWindow, ArrowDownUp, Combine, Eye, EyeOff, FileDiff, FolderOpen, PanelRightOpen, Play, Square, Star, Pause, X } from "lucide-react";
import { MenuAction, menuKeys } from "./menu-action";
import { ProjectEmblem } from "./project-identity";
import { useTheme } from "./theme-provider";
import HangarLoading from "./hangar-loading";
import "./project-controls.css";

export type ProjectChoice = { id: string; name: string; hidden?: boolean; hiddenByIsland?: string; attention?: string | null; sites: { dirty?: number; repo?: string }[]; risks?: { id: string; text: string }[]; members?: ProjectChoice[] };
export type ProjectMenuTarget = { project: ProjectChoice; x: number; y: number; inPane?: boolean };
type Attention = "focus" | "parked" | "hidden" | "discontinued" | null;
/** What runs in a project, as the engine reports it: listening ports and the targets it knows how to start. */
export type AppChoice = { repo: string; running: { port: number; by: string }[]; apps: { label: string; dir: string; targets: { id: string; label: string; ok: boolean; port?: number }[] }[]; jobs?: Record<string, { state?: string; port?: number }> };
export function ProjectContextMenu({ target, local, apps, onApp, onClose, onOpen, onAttention, onFolder, onSync, onCombine }: {
  target: ProjectMenuTarget; local: boolean; onClose: () => void;
  apps?: AppChoice[]; onApp?: (repo: string, body: Record<string, unknown>) => void;
  onOpen: (repo: string, tab: "work" | "repository") => void;
  onAttention: (project: ProjectChoice, attention: Attention) => void;
  onFolder: (repo: string) => void; onSync: (project: ProjectChoice) => void; onCombine: (project: ProjectChoice) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    const box = dialog.getBoundingClientRect();
    dialog.style.left = `${Math.max(8, Math.min(target.x, window.innerWidth - box.width - 8))}px`;
    dialog.style.top = `${Math.max(8, Math.min(target.y, window.innerHeight - box.height - 8))}px`;
    dialog.querySelector<HTMLButtonElement>("button")?.focus();
    return () => dialog.close();
  }, [target]);
  const run = (action: () => void) => { onClose(); action(); };
  const project = target.project, members = project.members;
  const nameOf = (repo: string) => members?.find(m => m.id === repo)?.name;
  const inRepo = (repo: string) => members ? ` in ${nameOf(repo)}` : "";
  const appItems = local && onApp ? (apps || []).flatMap(app => {
    const live = app.running;
    const runnable = app.apps.flatMap(a => a.targets.filter(t => t.ok).map(t => ({ key: `${a.dir}:${t.id}`, t, job: app.jobs?.[`${a.dir}:${t.id}`] || {} })))
      .filter(({ t, job }) => job.state !== "starting" && !((job.state === "running" && !!job.port && live.some(p => p.port === job.port)) || (t.port ? live.some(p => p.port === t.port) : live.length > 0)));
    return [
      ...live.map(x => <MenuAction key={`open-${app.repo}-${x.port}`} icon={<AppWindow size={16} />} label="Open the running app" hint={`Port ${x.port}${inRepo(app.repo)}`} onClick={() => run(() => onApp(app.repo, { action: "open", port: x.port, how: "window" }))} />),
      ...live.filter(x => x.by === "atlas").map(x => <MenuAction key={`stop-${app.repo}-${x.port}`} icon={<Square size={15} />} label="Stop the app" hint={`Port ${x.port}${inRepo(app.repo)}`} onClick={() => run(() => onApp(app.repo, { action: "stop", port: x.port }))} />),
      ...runnable.map(({ key, t }) => <MenuAction key={`run-${app.repo}-${key}`} icon={<Play size={16} />} label={`Run ${t.label.toLowerCase()}`} hint={`Starts it on this machine${inRepo(app.repo)}`} onClick={() => run(() => onApp(app.repo, { action: "start", target: t.id }))} />),
    ];
  }) : [];
  const dirty = project.sites.reduce((n, s) => n + (s.dirty || 0), 0);
  const risk = (...ids: string[]) => project.risks?.some(r => ids.includes(r.id));
  const push = risk("unpushed"), pull = risk("pull");
  const starred = project.attention === "focus" && !project.hidden, parked = project.attention === "parked" && !project.hidden, discontinued = project.attention === "discontinued";
  return <dialog ref={ref} className="project-menu" aria-label={`Actions for ${project.name}`} onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div role="menu" aria-label={`Project actions: ${project.name}`} onKeyDown={menuKeys}>
      <div className="project-menu-head"><ProjectEmblem id={project.id} name={project.name} size={28} /><span><b>{project.name}</b>{members && <small>{members.map(m => m.name).join(" + ")}</small>}</span></div>
      {!target.inPane && <MenuAction icon={<PanelRightOpen size={16} />} label="Open" hint="Where you left off, sessions and new work" onClick={() => run(() => onOpen(project.id, "work"))} />}
      <MenuAction icon={<FileDiff size={16} />} label="See changes" hint={dirty ? `${dirty} uncommitted ${dirty === 1 ? "file" : "files"}, commits and notes` : "Uncommitted files, commits and notes"} onClick={() => run(() => onOpen(project.sites.find(s => s.dirty)?.repo ?? project.id, "repository"))} />
      {project.sites.length > 0 && <MenuAction icon={<ArrowDownUp size={16} />} label="Pull and push" hint={push && pull ? "New commits here and on GitHub" : push ? "You have commits that are not on GitHub" : pull ? "GitHub has newer commits" : "Compare with GitHub and sync this project"} onClick={() => run(() => onSync(project))} />}
      {appItems.length > 0 && <><hr />{appItems}</>}
      <hr />
      {discontinued ? <MenuAction icon={<ArchiveRestore size={16} />} label="Bring back" hint="Back on the map and in your lists" onClick={() => run(() => onAttention(project, null))} /> : <>
      <MenuAction role="menuitemcheckbox" aria-checked={starred} icon={<Star size={16} />} label={starred ? "Remove from Focus" : "Add to Focus"} hint={starred ? "It stays on the map" : "Keep it at the top of World"} onClick={() => run(() => onAttention(project, starred ? null : "focus"))} />
      <MenuAction role="menuitemcheckbox" aria-checked={parked} icon={<Pause size={16} />} label={parked ? "Take out of Parked" : "Park for later"} hint={parked ? "Back with your other projects" : "Set it aside. It stays on the map"} onClick={() => run(() => onAttention(project, parked ? null : "parked"))} />
      {project.hidden ? <MenuAction icon={<Eye size={16} />} label="Put back on the map" hint="With its island and status as they were" onClick={() => run(() => onAttention(project, null))} />
        : <MenuAction className="is-away" icon={<EyeOff size={16} />} label="Take off the map" hint="Hides it from World. Nothing is deleted" onClick={() => run(() => onAttention(project, "hidden"))} />}
      <MenuAction className="is-away" icon={<Archive size={16} />} label="Mark as discontinued" hint="You’ve stopped this one. Nothing is deleted or shut down" onClick={() => run(() => onAttention(project, "discontinued"))} /></>}
      <hr />
      <MenuAction icon={<Combine size={16} />} label={members ? "Change its repositories" : "Combine with another repository"} hint={members ? `${members.length} repositories make up this project` : "When one project has several repositories"} onClick={() => run(() => onCombine(project))} />
      {local && (members ?? [project]).filter(r => r.sites.length > 0).map(r => <MenuAction key={r.id} icon={<FolderOpen size={16} />} label={members ? `Open the ${r.name} folder` : "Open its folder"} hint="In your file manager" onClick={() => run(() => onFolder(r.id))} />)}
    </div>
  </dialog>;
}

/** The tools sit inside Hangar's pane, so they take the pane's own background instead of drawing a second card. */
function panePalette(frame: HTMLIFrameElement | null) {
  const host = frame?.closest(".cw-inspector");
  const panel = host ? getComputedStyle(host).backgroundColor : "";
  return { ...mapPalette(), ...(panel && panel !== "rgba(0, 0, 0, 0)" ? { panel } : {}) };
}

export function RepositoryPane({ machine, repo, view, onClose, onSelect, onChanged }: {
  machine: string; repo?: string; view?: string; onClose: () => void; onSelect: (repo: string) => void; onChanged: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { theme, palette } = useTheme();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setReady(false); setError(""); }, [machine, repo, view]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || event.data?.source !== "atlas") return;
      if (event.data.type === "pane-ready") { setReady(true); frame.current?.contentWindow?.postMessage({ source: "hangar", type: "theme", night: theme === "dark", palette: panePalette(frame.current) }, window.location.origin); }
      if (event.data.type === "pane-select" && typeof event.data.repo === "string") onSelect(event.data.repo);
      if (event.data.type === "pane-changed") onChanged();
      if (event.data.type === "pane-close") onClose();
      if (event.data.type === "error") setError(String(event.data.message || "Repository tools are unavailable."));
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [theme, onSelect, onChanged, onClose]);
  useEffect(() => {
    if (!ready) return;
    // After the theme provider has applied the new palette to the document.
    const next = requestAnimationFrame(() => frame.current?.contentWindow?.postMessage({ source: "hangar", type: "theme", night: theme === "dark", palette: panePalette(frame.current) }, window.location.origin));
    return () => cancelAnimationFrame(next);
  }, [ready, theme, palette]);
  useEffect(() => { if (ready) return; const timer = setTimeout(() => setError("Repository tools did not load. Refresh Hangar and retry."), 20000); return () => clearTimeout(timer); }, [ready, machine, repo, view]);
  const query = new URLSearchParams({ embed: "hangar", pane: repo ? "repo" : "tools", ...(repo ? { repo } : { view: view || "changes" }), ...(machine !== "local" ? { remote: "1" } : {}) });
  return <div className="repository-pane">
    {!repo && <div className="repository-toolbar"><button disabled={!ready} onClick={() => frame.current?.contentWindow?.postMessage({ source: "hangar", type: "rescan" }, window.location.origin)}>Rescan projects</button></div>}
    {!ready && <div className={`repository-loading ${error ? "has-error" : ""}`}>{error ? <><p role="alert">{error}</p><button onClick={() => { setError(""); if (frame.current) frame.current.src = frame.current.src; }}>Retry</button></> : repo
      ? <HangarLoading label="Opening the repository" steps={["Reading the project card", "Checking changes on this machine", "Looking for apps that can run", "Collecting recent commits"]} shape="card" />
      : <HangarLoading label="Opening repository tools" steps={["Reading every project", "Checking what is waiting on you", "Looking for running apps"]} shape="rows" />}</div>}
    <iframe ref={frame} className={ready ? "is-ready" : ""} title={repo ? "Repository tools and notes" : "Hangar project tools"} src={`/api/world/${machine}/view/index.html?${query}`} allow="clipboard-write" />
  </div>;
}

export function RemoveProjectDialog({ project, busy, error, onClose, onConfirm }: { project: ProjectChoice; busy: boolean; error: string; onClose: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current; el?.showModal(); return () => el?.close(); }, []);
  return <dialog ref={ref} className="remove-project-dialog" aria-labelledby="remove-project-title" onCancel={e => { if (busy) e.preventDefault(); else onClose(); }}>
    <button className="project-dialog-close" aria-label="Cancel removal" disabled={busy} onClick={onClose}><X size={18} /></button>
    <EyeOff size={30} /><h2 id="remove-project-title">Move {project.name} off the map?</h2>
    <p>It will leave the map and the normal project list. Its files, GitHub repository, plans and sessions stay intact.</p>
    <p>You can bring it back from <strong>Off the map</strong>. Its category and work status are preserved.</p>
    {error && <p role="alert">{error}</p>}
    <div><button disabled={busy} onClick={onClose}>Keep project</button><button className="cw-primary" disabled={busy} onClick={onConfirm}>{busy ? "Removing…" : "Remove from world"}</button></div>
  </dialog>;
}
