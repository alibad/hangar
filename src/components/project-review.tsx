"use client";

import { useEffect, useRef, useState } from "react";
import { Archive, ArrowRight, Check, Eye, EyeOff, Flag, Pause, Search, X } from "lucide-react";
import { workspaceResponse } from "@/lib/workspace-response";
import { inScope } from "@/lib/explore";
import { notifyPriorityChange } from "@/lib/project-priorities";
import type { Island } from "./workspace-operations";
import "./project-review.css";

type Site = { rel?: string; dirty?: number };
type Project = {
  id: string; name: string; fullName?: string; description?: string; meaning?: { purpose?: string };
  family: string; hidden?: boolean; hiddenByIsland?: string; attention?: string | null; kind?: string;
  organizationReviewed?: boolean; removalReview?: boolean; lastActivity?: string; openPRs?: number; sites: Site[];
  risks?: { id: string; text: string }[];
};
type Scope = "visible" | "unreviewed" | "hidden" | "discontinued" | "all" | "removal";
const scopes: [Scope, string][] = [
  ["visible", "On the map"], ["unreviewed", "Needs categorizing"], ["removal", "Flagged for removal"],
  ["hidden", "Off the map"], ["discontinued", "Discontinued"], ["all", "All projects"],
];

function workSignals(project: Project) {
  const changed = project.sites.reduce((sum, site) => sum + (site.dirty ?? 0), 0);
  return [
    changed ? `${changed} changed ${changed === 1 ? "file" : "files"}` : "",
    project.risks?.find(risk => risk.id === "unpushed")?.text,
    project.openPRs ? `${project.openPRs} open ${project.openPRs === 1 ? "PR" : "PRs"}` : "",
  ].filter(Boolean);
}

function ProjectEvidence({ project }: { project: Project }) {
  const work = workSignals(project);
  const last = project.lastActivity ? new Date(project.lastActivity) : null;
  return <div className="pr-evidence">
    <small>{project.sites.length ? `${project.sites.length} local ${project.sites.length === 1 ? "checkout" : "checkouts"}` : "No local checkout"}
      {" · "}{last && Number.isFinite(last.valueOf()) ? `Last activity ${last.toLocaleDateString(undefined, { dateStyle: "medium" })}` : "Activity date unavailable"}</small>
    {work.length > 0 && <strong>{work.join(" · ")}</strong>}
  </div>;
}

export default function ProjectReview({ projects, islands, machine, mode, onClose, onChanged, onInspect }: {
  projects: Project[]; islands: Island[]; machine: string; mode: "categories" | "removal";
  onClose: () => void; onChanged: () => Promise<void>; onInspect: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>(mode === "removal" && projects.some(project => project.removalReview) ? "removal" : "visible");
  const [category, setCategory] = useState("");
  const [target, setTarget] = useState("");
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const confirmation = useRef<HTMLElement>(null);

  useEffect(() => {
    const trigger = document.activeElement;
    const panel = dialog.current;
    panel?.showModal();
    search.current?.focus();
    return () => {
      panel?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  useEffect(() => { if (confirming.length) confirmation.current?.focus(); }, [confirming]);

  const removalView = mode === "removal" || scope === "removal";
  const pending = projects.filter(p => !p.hidden && !p.organizationReviewed).length;
  const queued = projects.filter(p => p.removalReview).length;
  const offMap = projects.filter(p => inScope(p, "hidden")).length;
  const islandNames = new Map(islands.map(i => [i.id, i.name]));
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = projects.filter(project => {
    if (category && project.family !== category) return false;
    if (scope === "visible" && project.hidden) return false;
    if (scope === "unreviewed" && (project.hidden || project.organizationReviewed)) return false;
    if ((scope === "hidden" || scope === "discontinued") && !inScope(project, scope)) return false;
    if (scope === "removal" && !project.removalReview) return false;
    const fields = [project.name, project.fullName, project.description, project.meaning?.purpose, islandNames.get(project.family),
      ...project.sites.map(site => site.rel)].join(" ").toLowerCase();
    return terms.every(term => fields.includes(term));
  });
  const selection = new Set(selected);
  const chosen = projects.filter(p => selection.has(p.id));
  const toFlag = chosen.filter(p => !p.hidden && !p.removalReview).map(p => p.id);
  const toKeep = chosen.filter(p => p.removalReview).map(p => p.id);
  const toHide = chosen.filter(p => !p.hidden && p.removalReview).map(p => p.id);
  const confirmedProjects = projects.filter(project => confirming.includes(project.id));
  const destination = islands.find(i => i.id === target);

  function showScope(value: Scope) {
    setScope(value);
    setSelected([]);
    setConfirming([]);
    setCategory("");
    setQuery("");
    setMessage("");
  }

  async function save(body: Record<string, unknown>, success: string) {
    setBusy(true);
    setMessage("");
    try {
      const result = await workspaceResponse<{ island?: string }>(await fetch(`/api/world/${encodeURIComponent(machine)}/proxy/islands`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(body),
      }));
      await onChanged();
      if (body.action === "set-project-state" || body.action === "confirm-hide-reviewed" || body.action === "set-removal-review") notifyPriorityChange(machine);
      if (body.action === "create-island") {
        setTarget(result.island || "");
        setName("");
      } else {
        setSelected([]);
        setConfirming([]);
      }
      if (body.action === "set-removal-review" && body.queued) showScope("removal");
      setMessage(success);
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className="project-review" aria-labelledby="project-review-title" onCancel={event => {
    event.preventDefault();
    if (busy) return;
    if (confirming.length) setConfirming([]);
    else onClose();
  }}>
    <header>
      <div>
        <h2 id="project-review-title">{mode === "removal" ? "Repository review" : "Review project categories"}</h2>
        <p>{projects.length} projects · {queued} flagged for removal · {offMap} off the map{mode === "categories" ? ` · ${pending} need categorizing` : ""}</p>
        {mode === "removal" && <p>Flag candidates now. Come back to review them and decide which to keep or hide from Hangar.</p>}
      </div>
      <button type="button" disabled={busy} aria-label="Close project review" onClick={onClose}><X size={22} /></button>
    </header>

    <div className="pr-layout">
      <section className="pr-catalog">
        <div className="pr-tools">
          <label><Search size={17} /><input ref={search} value={query} onChange={event => setQuery(event.target.value)}
            placeholder="Search project, owner/repo or path" aria-label="Search projects" /></label>
          <div className="pr-scopes" role="group" aria-label="Project view">
            {scopes.filter(([value]) => mode === "categories" || value !== "unreviewed").map(([value, label]) =>
              <button type="button" key={value} aria-pressed={scope === value} disabled={busy} onClick={() => showScope(value)}>
                {label}{value === "removal" && ` (${queued})`}
              </button>)}
          </div>
        </div>
        {!removalView && <div className="pr-category-filter" aria-label="Filter review by category">
          <button type="button" aria-pressed={!category} onClick={() => setCategory("")}>All categories</button>
          {islands.filter(i => i.repos > 0).map(i => <button type="button" key={i.id} aria-pressed={category === i.id} onClick={() => setCategory(i.id)}>
            {i.name} <small>{i.repos}</small>
          </button>)}
        </div>}
        <div className="pr-selection">
          <span aria-live="polite">{selected.length} selected · {visible.length} shown</span>
          <button type="button" disabled={busy || !visible.some(p => !selection.has(p.id)) || selected.length >= 300}
            onClick={() => setSelected(ids => [...new Set([...ids, ...visible.map(p => p.id)])].slice(0, 300))}>Select shown</button>
          <button type="button" disabled={busy || !selected.length} onClick={() => setSelected([])}>Clear</button>
        </div>
        <div className="pr-table">
          <table>
            <thead><tr><th>Choose</th><th>Project</th><th>Category</th><th>Review</th></tr></thead>
            <tbody>{visible.map(p => <tr key={p.id} className={selection.has(p.id) ? "is-selected" : ""}>
              <td><input type="checkbox" disabled={busy || (selected.length >= 300 && !selection.has(p.id))}
                aria-label={`Select ${p.fullName || p.name}`} checked={selection.has(p.id)}
                onChange={() => setSelected(ids => ids.includes(p.id) ? ids.filter(id => id !== p.id) : [...ids, p.id])} /></td>
              <td>
                <button type="button" className="pr-project-name" onClick={() => { onClose(); onInspect(p.id); }}>{p.name}<ArrowRight size={13} /></button>
                <small className="pr-repo-path">{p.fullName || p.sites[0]?.rel || "Local project"}</small>
                {!removalView && <p>{p.meaning?.purpose || p.description}</p>}
                <ProjectEvidence project={p} />
                <small>{[p.attention === "discontinued" ? "Discontinued" : p.hidden ? "Off the map" : "", p.attention === "focus" ? "Focus" : p.attention === "parked" ? "Parked" : "",
                  p.kind === "fork" ? "Fork" : p.kind === "vendor" ? "Third-party code" : p.kind === "orphan" ? "Local only" : ""].filter(Boolean).join(" · ")}</small>
              </td>
              <td>{islandNames.get(p.family) || p.family}</td>
              <td>{p.removalReview ? <span className="pr-reviewed"><Flag size={14} />Flagged</span>
                : !removalView && (p.organizationReviewed ? <span className="pr-reviewed"><Check size={14} />Categorized</span> : "To categorize")}</td>
            </tr>)}</tbody>
          </table>
          {!visible.length && <p>{scope === "removal" && !queued ? "No flagged repositories yet. Open On the map to pick candidates." : "No matching projects."}</p>}
        </div>
      </section>

      <aside className="pr-destination">
        <section className="pr-relevance">
          <h3>Removal review</h3>
          {chosen.length > 0 && <p>{chosen.length} selected{chosen.length > 1 ? ` · ${chosen.slice(0, 2).map(p => p.name).join(", ")}${chosen.length > 2 ? "…" : ""}` : ` · ${chosen[0].name}`}</p>}
          <button type="button" disabled={busy || !toFlag.length} onClick={() => void save(
            { action: "set-removal-review", repos: toFlag, queued: true }, `${toFlag.length} flagged for removal review.`)}>
            <Flag size={16} />Flag selected for removal review
          </button>
          <button type="button" disabled={busy || !toKeep.length} onClick={() => void save(
            { action: "set-removal-review", repos: toKeep, queued: false }, `${toKeep.length} kept. Review flags cleared.`)}>
            <Check size={16} />Keep selected
          </button>
          <button type="button" disabled={busy || !toHide.length} onClick={() => setConfirming(toHide)}>
            <EyeOff size={16} />Review before hiding{toHide.length > 0 ? ` (${toHide.length})` : ""}
          </button>
          {confirming.length > 0 && <section ref={confirmation} tabIndex={-1} className="pr-confirmation" aria-labelledby="pr-confirm-title">
            <h3 id="pr-confirm-title">Hide {confirming.length} from Hangar?</h3>
            <p>You can restore these from Off the map. This only changes their visibility in Hangar.</p>
            <ul>{confirmedProjects.map(project => <li key={project.id}>
              <b>{project.fullName || project.sites[0]?.rel || project.name}</b><ProjectEvidence project={project} />
            </li>)}</ul>
            <button type="button" className="cw-primary" disabled={busy || confirmedProjects.length !== confirming.length} onClick={() => void save(
              { action: "confirm-hide-reviewed", repos: confirming }, `${confirming.length} moved off the map. Restore them from Off the map.`)}>
              <EyeOff size={16} />Confirm hide {confirming.length}
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming([])}>Cancel</button>
          </section>}
          <button type="button" disabled={busy || !chosen.some(p => p.hidden && !p.hiddenByIsland)} onClick={() => void save(
            { action: "set-project-state", repos: chosen.filter(p => p.hidden && !p.hiddenByIsland).map(p => p.id), hidden: false }, "Selected projects are back on the map.")}>
            <Eye size={16} />Bring selected back
          </button>
          {islands.filter(i => chosen.some(p => p.hiddenByIsland === i.id)).map(i =>
            <button type="button" key={i.id} disabled={busy} onClick={() => void save({ action: "restore-island", island: i.id }, "Island restored.")}>
              Restore {i.name} island ({i.repos} projects)
            </button>)}
        </section>
        {message && <p className="pr-review-message" role="status">{message}</p>}
        {!removalView && <>
          <section className="pr-relevance">
            <h3>Work status</h3>
            <button type="button" disabled={busy || !selected.length} onClick={() => void save(
              { action: "set-project-state", repos: selected, attention: "parked" }, "Selected projects parked.")}><Pause size={16} />Park for later</button>
            <button type="button" disabled={busy || !selected.length} onClick={() => void save(
              { action: "set-project-state", repos: selected, attention: "discontinued" }, "Selected projects marked discontinued.")}><Archive size={16} />Mark as discontinued</button>
            <button type="button" disabled={busy || !chosen.some(p => p.attention)} onClick={() => void save(
              { action: "set-project-state", repos: selected, attention: null }, "Work status cleared.")}>Clear work status</button>
          </section>
          <h3>Assign a category</h3>
          <div className="pr-island-choices">{islands.filter(i => !i.hidden).map(i => <button type="button" disabled={busy} key={i.id}
            aria-pressed={target === i.id} onClick={() => setTarget(i.id)}><span>{i.name}</span><small>{i.repos}</small></button>)}</div>
          <form onSubmit={event => { event.preventDefault(); void save({ action: "create-island", name }, "Category created. Select projects, then apply it."); }}>
            <label>New category<input value={name} onChange={event => setName(event.target.value)} maxLength={60} placeholder="Product, purpose or workstream" /></label>
            <button disabled={busy || !name.trim()}>Create category</button>
          </form>
          <button type="button" className="cw-primary" disabled={busy || !selected.length || !destination || destination.hidden}
            onClick={() => void save({ action: "assign-island", island: target, repos: selected }, "Category applied.")}>Apply category</button>
          <button type="button" disabled={busy || !selected.length} onClick={() => void save(
            { action: "review-projects", repos: selected }, "Current categories marked reviewed.")}>Keep categories · mark reviewed</button>
        </>}
      </aside>
    </div>
  </dialog>;
}
