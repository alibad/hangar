"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { workspaceResponse } from "@/lib/workspace-response";
import { flatRepos, likelyTogether, MAX_GROUP } from "@/lib/project-groups";
import { ProjectEmblem } from "./project-identity";
import "./sync-dialog.css";

type Repo = { id: string; name: string; fullName?: string; hidden?: boolean; description?: string; sites: { rel: string }[]; members?: Repo[] };

/**
 * One project in several repositories: a site and its API, an app and its content. Pick them here and Hangar shows one
 * project, with their sessions, changes and running apps together. Nothing moves on disk or on GitHub.
 */
export default function ProjectCombine({ machine, projects, start, onClose, onSaved }: {
  machine: string; projects: Repo[]; start?: string; onClose: () => void; onSaved: (message: string, project: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null), find = useRef<HTMLInputElement>(null);
  const opened = projects.find(p => p.id === start), was = opened?.members ? opened : undefined;
  const [name, setName] = useState(opened?.name || "");
  const [named, setNamed] = useState(!!was);
  const [chosen, setChosen] = useState<string[]>(() => (opened?.members ?? (opened ? [opened] : [])).map(r => r.id));
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { const d = dialog.current, from = document.activeElement; d?.showModal(); find.current?.focus(); return () => { d?.close(); if (from instanceof HTMLElement && from.isConnected) from.focus(); }; }, []);

  const repos = useMemo(() => new Map(flatRepos(projects).map(r => [r.id, r])), [projects]);
  const inside = useMemo(() => new Map(projects.flatMap(p => p.members ? p.members.map(m => [m.id, p.name] as const) : [])), [projects]);
  const picked = chosen.flatMap(id => repos.get(id) ?? []);
  const text = query.trim().toLowerCase();
  const pool = useMemo(() => likelyTogether(chosen.flatMap(id => repos.get(id) ?? []), [...repos.values()].filter(r => !chosen.includes(r.id) && (!r.hidden || !!text)))
    .filter(r => !text || `${r.name} ${r.fullName || ""} ${inside.get(r.id) || ""}`.toLowerCase().includes(text)), [chosen, repos, inside, text]);
  const where = (r: Repo) => r.fullName || r.sites[0]?.rel || "On this machine";
  const put = (ids: string[]) => { setChosen(ids); setError(""); if (!named) setName(repos.get(ids[0])?.name || ""); };

  async function save(body: Record<string, unknown>, message: string, project: string) {
    setBusy(true); setError("");
    try {
      await workspaceResponse(await fetch(`/api/world/${encodeURIComponent(machine)}/proxy/islands`, { method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(body) }));
      await onSaved(message, project);
      onClose();
    } catch (e) { setError(/create, move, hide or restore/i.test((e as Error).message) ? "That machine’s Hangar is older and can’t combine projects yet. Update it first." : (e as Error).message); setBusy(false); }
  }
  const same = !!was && was.name === name.trim() && was.members!.map(r => r.id).join() === chosen.join();
  return <dialog ref={dialog} className="sync-dialog combine-dialog" aria-labelledby="combine-title" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }} onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <header className="sd-head"><div><h2 id="combine-title">{was ? `Repositories in ${was.name}` : "Combine repositories into one project"}</h2>
      <p>For a project split over several repositories, like a website and its app.</p></div>
      <button type="button" className="sd-close" aria-label="Close" disabled={busy} onClick={onClose}><X size={18} /></button></header>
    <div className="sd-body">
      {error && <div className="sd-error" role="alert"><p>{error}</p></div>}
      <label className="cb-name">Project name<input value={name} maxLength={60} disabled={busy} placeholder="What you call it" onChange={e => { setName(e.target.value); setNamed(true); }} /></label>
      {picked.length > 0 && <><h3 className="cb-title">In this project</h3>
        <ul className="cb-in">{picked.map((r, i) => <li key={r.id}><div><ProjectEmblem id={r.id} name={r.name} size={28} /><span className="sd-what"><b>{r.name}</b><small>{where(r)}</small></span>
          {i === 0 ? <span className="cb-main" title="The project uses its logo and description, and new work starts in it">Main</span> : <button type="button" className="cb-lead" disabled={busy} onClick={() => put([r.id, ...chosen.filter(id => id !== r.id)])}>Make main</button>}
          <button type="button" className="cb-out" aria-label={`Take ${r.name} out`} title="Take it out" disabled={busy} onClick={() => put(chosen.filter(id => id !== r.id))}><X size={15} /></button></div></li>)}</ul></>}
      <h3 className="cb-title">{picked.length ? "Add a repository" : "Choose the first repository"}</h3>
      <label className="cb-find"><Search size={15} aria-hidden="true" /><input ref={find} type="search" value={query} placeholder="Find a repository" aria-label="Find a repository" disabled={busy} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter" && text && pool[0] && !e.nativeEvent.isComposing) { e.preventDefault(); put([...chosen, pool[0].id]); setQuery(""); } }} /></label>
      <ul className="cb-pool">{pool.slice(0, text ? 40 : 12).map(r => <li key={r.id}><button type="button" disabled={busy || chosen.length >= MAX_GROUP} onClick={() => { put([...chosen, r.id]); setQuery(""); find.current?.focus(); }}>
        <ProjectEmblem id={r.id} name={r.name} size={28} /><span className="sd-what"><b>{r.name}</b><small>{inside.has(r.id) && inside.get(r.id) !== was?.name ? `Now in ${inside.get(r.id)}` : where(r)}</small></span><Plus size={16} aria-hidden="true" /></button></li>)}</ul>
      {!pool.length && <p className="cb-note">No repository matches “{query.trim()}”.</p>}
      <p className="cb-note">Their sessions, changes and running apps show together under one project. Nothing moves on disk or on GitHub, and you can separate them again.</p>
    </div>
    <footer>
      {was && <button type="button" className="sd-again" disabled={busy} onClick={() => void save({ action: "separate-project", project: was.id }, `${was.name} is ${was.members!.length} separate projects again.`, was.id)}>Separate them again</button>}
      {!was && <button type="button" className="sd-again" disabled={busy} onClick={onClose}>Cancel</button>}
      <button type="button" className="is-main" disabled={busy || picked.length < 2 || !name.trim() || same} onClick={() => void save({ action: "combine-projects", name: name.trim(), repos: chosen }, `${name.trim()} is one project now, with ${picked.length} repositories.`, chosen[0])}>
        {busy ? "Saving…" : was ? "Save" : picked.length < 2 ? "Pick two or more" : `Combine ${picked.length} repositories`}</button>
    </footer>
  </dialog>;
}
