"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, ChevronRight, FileDiff, Loader2, RefreshCw, TriangleAlert, X } from "lucide-react";
import { workspaceResponse } from "@/lib/workspace-response";
import { syncGroups, syncSummary, type SyncFound, type SyncResult } from "@/lib/sync-plan";
import { ProjectEmblem, useRepoLabel } from "./project-identity";
import "./sync-dialog.css";

type Job<Row> = { id: string; action: string; state: string; error?: string; total?: number; results: Row[] };
type Snapshot = { jobs: Job<SyncFound | SyncResult>[] };
const POLL = 900;
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const keyOf = (row: { repo: string; where: string }) => `${row.repo}|${row.where}`;

/** The folder, when its name isn't simply the repository's: you should see which copy a sync would change. */
const named = (row: { folder: string; name: string }) => {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, ""), folder = row.folder.split("/").pop() ?? "";
  return plain(folder) === plain(row.name) ? "" : folder;
};

/**
 * Pull all and push all. It asks GitHub about every project first and shows what each one would get or send; nothing is
 * pulled or pushed until you press the button, and what couldn't be done comes back first, with the reason.
 */
export default function SyncDialog({ machine, machineName, repos, only, onClose, onChanged, onOpen, onUncommitted }: {
  machine: string; machineName: string; repos: string[]; only?: string; onClose: () => void; onChanged: () => void; onOpen: (repo: string) => void; onUncommitted: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const label = useRepoLabel();
  const [job, setJob] = useState<Job<SyncFound | SyncResult> | null>(null);
  const [found, setFound] = useState<SyncFound[] | null>(null);
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState("");
  const [look, setLook] = useState(0);
  const changed = useRef(onChanged); changed.current = onChanged;
  const asked = useRef(repos);
  const endpoint = `/api/world/${encodeURIComponent(machine)}/proxy/workspace`;
  useEffect(() => { const d = dialog.current, from = document.activeElement; d?.showModal(); return () => { d?.close(); if (from instanceof HTMLElement && from.isConnected) from.focus(); }; }, []);

  const read = useCallback((signal?: AbortSignal) => fetch(endpoint, { cache: "no-store", signal }).then(r => workspaceResponse<Snapshot>(r)), [endpoint]);
  const post = useCallback((body: unknown) => fetch(endpoint, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(body) })
    .then(r => workspaceResponse<{ job: Job<SyncFound | SyncResult> }>(r)).then(r => r.job), [endpoint]);

  // Look at every project as the window opens, or join the look already under way.
  useEffect(() => {
    let live = true;
    setError(""); setFound(null); setJob(null); setSkip(new Set());
    const running = (s: Snapshot) => s.jobs.findLast(j => j.state === "running");
    (async () => {
      const busy = running(await read());
      const started = busy ?? await post({ action: "check", repos: asked.current }).catch(async (e: Error) => { const other = running(await read()); if (other) return other; throw e; });
      if (live && !["check", "sync"].includes(started.action)) throw new Error("Hangar is still cloning or pulling a repository. Try again when it is done.");
      if (live) setJob(started);
    })().catch((e: Error) => live && setError(/clone or pull/i.test(e.message) ? `Hangar on ${machineName} is older and can’t do this yet. Update it, then try again.` : e.message));
    return () => { live = false; };
  }, [read, post, look, machineName]);

  const following = job?.state === "running" ? job.id : "";
  useEffect(() => {
    if (!following) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>, lost = 0;
    const poll = async () => {
      try {
        const next = (await read(controller.signal)).jobs.find(j => j.id === following);
        if (controller.signal.aborted) return;
        if (!next) { setJob(null); setError("Hangar restarted while this was running. Look again to see where things stand."); return; }
        lost = 0; setJob(next);
        if (next.state !== "running") {
          if (next.error) setError(next.error);
          if (next.action === "check") setFound(next.results as SyncFound[]);
          changed.current();
          return;
        }
      } catch (e) { if (controller.signal.aborted) return; if (++lost > 8) { setError((e as Error).message); return; } }
      timer = setTimeout(poll, POLL);
    };
    timer = setTimeout(poll, POLL / 3);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [following, read]);

  const checking = job?.action === "check" && job.state === "running", working = job?.action === "sync" && job.state === "running";
  const results = job?.action === "sync" && job.state !== "running" ? job.results as SyncResult[] : null;
  const groups = useMemo(() => found && syncGroups(found), [found]);
  const picked = (rows: SyncFound[]) => rows.filter(r => !skip.has(keyOf(r)));
  const pull = groups ? picked(groups.pull) : [], push = groups ? picked(groups.push) : [];
  const toggle = (rows: SyncFound[], on: boolean) => setSkip(current => { const next = new Set(current); for (const r of rows) if (on) next.delete(keyOf(r)); else next.add(keyOf(r)); return next; });
  const name = (row: { repo: string; name: string }) => label(row.repo, row.name);
  const run = async (what: { pull?: SyncFound[]; push?: SyncFound[] }) => {
    setError("");
    const ids = (rows: SyncFound[] = []) => rows.map(({ repo, where, head }) => ({ repo, where, head }));
    try { setJob(await post({ action: "sync", pull: ids(what.pull), push: ids(what.push) })); }
    catch (e) { setError((e as Error).message); }
  };
  const leave = (then: () => void) => { onClose(); then(); };

  const project = (row: SyncFound | SyncResult, children: ReactNode, side?: ReactNode) => <>
    <ProjectEmblem id={row.repo} name={row.name} size={28} />
    <span className="sd-what"><b>{name(row)}{named(row) && <small title={row.folder}>{named(row)}</small>}</b>{children}</span>{side}</>;
  const commits = (subjects: string[] = [], total = 0) => <small title={subjects.join("\n")}>{subjects[0] || ""}{total > 1 && subjects[0] ? `, and ${total - 1} more` : ""}</small>;
  const group = (id: "pull" | "push", rows: SyncFound[], title: string, note: string) => rows.length > 0 && <section className={`sd-group is-${id}`} aria-label={title}>
    <header>{id === "pull" ? <ArrowDown size={16} aria-hidden="true" /> : <ArrowUp size={16} aria-hidden="true" />}<h3>{title}<small>{rows.length}</small></h3><p>{note}</p>
      {rows.length > 1 && <button type="button" onClick={() => toggle(rows, picked(rows).length !== rows.length)}>{picked(rows).length === rows.length ? "Clear" : "Select all"}</button>}</header>
    <ul>{rows.map(row => <li key={keyOf(row)}><label>
      <input type="checkbox" checked={!skip.has(keyOf(row))} onChange={e => toggle([row], e.target.checked)} />
      {project(row, commits(id === "pull" ? row.incoming : row.outgoing, id === "pull" ? row.behind : row.ahead), <span className="sd-side">
        <b>{plural((id === "pull" ? row.behind : row.ahead) || 0, id === "pull" ? "new commit" : "commit")}</b>
        <small>{row.branch}{id === "push" && row.public ? " · public repository" : ""}</small></span>)}
    </label></li>)}</ul></section>;
  const reasons = (rows: SyncFound[]) => <ul>{rows.map(row => <li key={keyOf(row)}><button type="button" onClick={() => leave(() => onOpen(row.repo))} title={`Open ${name(row)}`}>
    {project(row, <small className="is-reason">{row.message}</small>, <ChevronRight size={15} aria-hidden="true" />)}</button></li>)}</ul>;

  const files = groups?.uncommitted.reduce((n, r) => n + (r.dirty || 0), 0) || 0;
  const failed = results?.filter(r => r.status !== "done" && r.status !== "current") || [], done = results?.filter(r => r.status === "done" || r.status === "current") || [];
  const nothing = !!groups && !groups.pull.length && !groups.push.length;
  return <dialog ref={dialog} className="sync-dialog" aria-labelledby="sync-title" onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget && !working) onClose(); }}>
    <header className="sd-head"><div><h2 id="sync-title">{only ? `Sync ${only}` : "Sync everything with GitHub"}</h2>
      <p>{results ? syncSummary(results) : working ? "Pulling and pushing what you picked." : groups ? nothing ? "Nothing to pull or push." : "This is what would happen. Nothing has been pulled or pushed yet." : `Looking at ${only || `every project on ${machineName}`}. This changes none of your files.`}</p></div>
      <button type="button" className="sd-close" aria-label="Close" onClick={onClose}><X size={18} /></button></header>
    <div className="sd-body" aria-live="polite">
      {error && <div className="sd-error" role="alert"><TriangleAlert size={16} aria-hidden="true" /><p>{error}</p><button type="button" onClick={() => setLook(n => n + 1)}>Look again</button></div>}
      {(checking || working || (!job && !error)) && <div className="sd-progress"><Loader2 size={18} aria-hidden="true" />
        <span>{working ? "Working" : "Asking GitHub"}{job?.total ? ` · ${job.results.length} of ${job.total}` : "…"}</span>
        <progress max={job?.total || 1} value={job?.total ? job.results.length : undefined} />
        {!only && <small>You can close this. It carries on, and opening it again shows where it is.</small>}</div>}
      {results && <>
        {failed.length > 0 && <section className="sd-group is-needs"><header><TriangleAlert size={16} aria-hidden="true" /><h3>Not done<small>{failed.length}</small></h3><p>These were left as they were.</p></header>
          <ul>{failed.map(row => <li key={`${row.action}-${keyOf(row)}`}><button type="button" onClick={() => leave(() => onOpen(row.repo))} title={`Open ${name(row)}`}>{project(row, <small className="is-reason">{row.message}</small>, <ChevronRight size={15} aria-hidden="true" />)}</button></li>)}</ul></section>}
        {done.length > 0 && <section className="sd-group is-done"><header><Check size={16} aria-hidden="true" /><h3>Done<small>{done.length}</small></h3></header>
          <ul>{done.map(row => <li key={`${row.action}-${keyOf(row)}`}><div>{project(row, <small>{row.message}</small>)}</div></li>)}</ul></section>}
      </>}
      {groups && !working && !results && <>
        {group("pull", groups.pull, "Get from GitHub", "Newer commits come down. Your own files stay as they are.")}
        {group("push", groups.push, "Send to GitHub", "Your commits go up. Apps that deploy from GitHub will deploy.")}
        {groups.needs.length > 0 && <section className="sd-group is-needs" aria-label="Needs you"><header><TriangleAlert size={16} aria-hidden="true" /><h3>Needs you<small>{groups.needs.length}</small></h3><p>Sync leaves these alone.</p></header>{reasons(groups.needs)}</section>}
        {files > 0 && <button type="button" className="sd-uncommitted" onClick={() => leave(only ? () => onOpen(groups.uncommitted[0].repo) : onUncommitted)}><FileDiff size={16} aria-hidden="true" />
          <span><b>{plural(files, "uncommitted file")} in {plural(new Set(groups.uncommitted.map(r => r.repo)).size, "repository", "repositories")}</b><small>Not part of a sync until you commit them. See the files</small></span><ChevronRight size={15} aria-hidden="true" /></button>}
        {groups.apart.length > 0 && <details className="sd-more"><summary>{plural(groups.apart.length, "folder")} not linked to GitHub</summary>{reasons(groups.apart)}</details>}
        {groups.current.length > 0 && <details className="sd-more" open={!!only && nothing}><summary>{plural(groups.current.length, "folder")} up to date</summary><p>{groups.current.map(name).sort((a, b) => a.localeCompare(b)).join(", ")}</p></details>}
      </>}
    </div>
    {(groups || results) && !working && !checking && <footer>
      <button type="button" className="sd-again" onClick={() => setLook(n => n + 1)}><RefreshCw size={14} aria-hidden="true" />Look again</button>
      {results || nothing ? <button type="button" className="is-main" onClick={onClose}>Close</button> : <>
        {groups!.pull.length > 0 && groups!.push.length > 0 && <>
          <button type="button" disabled={!pull.length} onClick={() => void run({ pull })}>Only pull {pull.length || ""}</button>
          <button type="button" disabled={!push.length} onClick={() => void run({ push })}>Only push {push.length || ""}</button></>}
        <button type="button" className="is-main" disabled={!pull.length && !push.length} onClick={() => void run({ pull, push })}>
          {pull.length && push.length ? `Pull ${pull.length} and push ${push.length}` : pull.length ? `Pull ${pull.length}` : push.length ? `Push ${push.length}` : "Nothing picked"}</button></>}
    </footer>}
  </dialog>;
}
