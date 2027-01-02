"use client";

import { Archive, Check, Circle, Layers2, Pause, Search, Sparkles, Star, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { matchesPickerOption, PickerMark, SearchPicker, type PickerOption } from "./ui/search-picker";
import { ownRepos, priorityOf, priorityProjectsFor, productPriority, productPriorityOptions, savePriority, type Priority, type PriorityAtlas } from "@/lib/project-priorities";
import type { ProductsResponse } from "@/lib/products-shared";
import "./project-priority-picker.css";

type Scope = "products" | "projects";
type Catalog = Pick<ProductsResponse, "products" | "portfolio">;
type Status = Priority | "mixed";
type Row = PickerOption & { projectIds: string[]; islands: string[]; priority: Status; repos?: string[]; scopeDetail?: string };
const statusText = { focus: "Focus", parked: "Parked", discontinued: "Discontinued", mixed: "Mixed", unset: "Unmarked" } as const;
const filters = [["all", "All"], ["focus", "Focus"], ["parked", "Parked"], ["discontinued", "Discontinued"], ["unset", "Unmarked"]] as const;

async function get<T>(url: string, signal: AbortSignal) {
  const res = await fetch(url, { cache: "no-store", signal });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Hangar could not load this list.");
  return data as T;
}

export default function ProjectPriorityPicker({ machine = "local", initialScope, products, onClose }: {
  machine?: string; initialScope: Scope; products?: Catalog; onClose: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const resultList = useRef<HTMLDivElement>(null);
  const suggestionRequest = useRef<AbortController | null>(null);
  const [scope, setScope] = useState<Scope>(initialScope);
  const [atlas, setAtlas] = useState<PriorityAtlas | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(products ?? null);
  const [loadError, setLoadError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [query, setQuery] = useState("");
  const [island, setIsland] = useState("all");
  const [filter, setFilter] = useState<(typeof filters)[number][0]>("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [suggested, setSuggested] = useState<string[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const prefix = `/api/world/${encodeURIComponent(machine)}/proxy`;

  useEffect(() => {
    const trigger = document.activeElement;
    const panel = dialog.current;
    panel?.showModal();
    input.current?.focus();
    return () => { panel?.close(); if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void get<PriorityAtlas>(`${prefix}/atlas`, controller.signal).then(setAtlas).catch(error => {
      if (!controller.signal.aborted) setLoadError(error.message);
    });
    return () => controller.abort();
  }, [prefix]);
  useEffect(() => {
    if (machine !== "local" || products) return;
    const controller = new AbortController();
    void get<ProductsResponse>("/api/products", controller.signal).then(setCatalog).catch(error => {
      if (!controller.signal.aborted) setCatalogError(error.message);
    });
    return () => controller.abort();
  }, [machine, products]);
  useEffect(() => () => suggestionRequest.current?.abort(), []);

  const rows = useMemo<Row[]>(() => {
    if (!atlas) return [];
    const areas = new Map((atlas.islands ?? atlas.families).map(area => [area.id, area.name]));
    if (scope === "products") {
      return (catalog ? productPriorityOptions(catalog.products, catalog.portfolio) : []).map(app => {
        const linked = priorityProjectsFor(app.repos, atlas.repos);
        const focused = linked.filter(project => project.attention === "focus").length;
        return { ...app, detail: [app.detail, ...new Set(linked.map(project => areas.get(project.family)).filter(Boolean))].join(" · "),
          scopeDetail: focused > 0 && focused < linked.length ? `${focused} of ${linked.length} in Focus` : undefined,
          priority: productPriority(linked, atlas.productAttention?.[app.id] ?? null), projectIds: linked.map(project => project.id), islands: linked.map(project => project.family) };
      }).sort((a, b) => a.label.localeCompare(b.label));
    }
    return atlas.repos.map(project => {
      const pictured = project.sites?.find(site => site.logo);
      return { id: project.id, label: project.name, priority: priorityOf(project), projectIds: [project.id], islands: [project.family],
        detail: [project.members ? project.members.map(repo => repo.name).join(" + ") : project.fullName, areas.get(project.family), project.hidden && project.attention !== "discontinued" ? "Off the map" : null].filter(Boolean).join(" · "),
        image: pictured ? `${prefix}/logo?repo=${encodeURIComponent(pictured.repo ?? project.id)}&v=${encodeURIComponent(pictured.logo!.hash)}` : null };
    }).sort((a, b) => a.label.localeCompare(b.label));
  }, [atlas, catalog, prefix, scope]);

  const selection = new Set(selected);
  const chosen = rows.filter(row => selection.has(row.id));
  const allProjectIds = [...new Set(chosen.flatMap(row => row.projectIds))];
  const productTargets = chosen.flatMap(row => row.repos ? [{ id: row.id, repos: row.repos }] : []);
  const productOnly = chosen.filter(row => !row.projectIds.length).length;
  const shown = rows.filter(row => (island === "all" || row.islands.includes(island)) && (filter === "all" || filter === (row.priority ?? "unset")) &&
    (suggested ? suggested.includes(row.id) : matchesPickerOption(row, query)));
  const selectable = shown;
  const canSave = chosen.length > 0 && allProjectIds.length <= 300 && productTargets.length <= 300;
  const loading = !atlas || (scope === "products" && !catalog);
  const readError = loadError || (scope === "products" ? catalogError : "");

  function resetSuggestions() {
    suggestionRequest.current?.abort();
    setSuggested(null); setAsking(false); setNotice("");
  }

  async function ask() {
    resetSuggestions();
    const controller = new AbortController();
    suggestionRequest.current = controller;
    setAsking(true);
    try {
      const res = await fetch("/api/products/suggest", { method: "POST", headers: { "X-Hangar": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ query: query.trim() }), signal: controller.signal });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "ChatGPT is unavailable.");
      if (controller.signal.aborted) return;
      const known = (Array.isArray(data.ids) ? data.ids : []).filter((id: string) => rows.some(row => row.id === id));
      setSuggested(known.length ? known : null);
      setNotice(known.length ? "ChatGPT suggestions. Select the ones you want." : "ChatGPT found no matching products.");
    } catch (error) { if (!controller.signal.aborted) setNotice((error as Error).message); }
    finally { if (!controller.signal.aborted) setAsking(false); }
  }

  async function save(priority: Priority) {
    if (saving || !canSave) return;
    setError(""); setNotice(""); setSaving(true);
    try {
      // Stopping a product, or bringing one back, leaves alone a repository that another product uses.
      const targets = productTargets.map(target => {
        const row = chosen.find(row => row.id === target.id);
        return priority === "discontinued" || row?.priority === "discontinued"
          ? { ...target, repos: ownRepos(target, rows.flatMap(other => other.repos && (other.id === target.id || !selection.has(other.id)) ? [{ id: other.id, repos: other.repos }] : [])) } : target;
      });
      const projectIds = atlas && scope === "products" ? [...new Set(targets.flatMap(target => priorityProjectsFor(target.repos, atlas.repos).map(project => project.id)))] : allProjectIds;
      await savePriority(machine, projectIds, targets, priority);
      setAtlas(value => {
        if (!value) return value;
        const productAttention = { ...value.productAttention };
        for (const { id } of productTargets) if (priority) productAttention[id] = priority; else delete productAttention[id];
        return { ...value, productAttention, repos: value.repos.map(project => projectIds.includes(project.id) ? { ...project, attention: priority, hidden: priority === "discontinued" || (project.attention === "discontinued" ? false : project.hidden) } : project) };
      });
      setSelected([]);
      const count = chosen.length;
      setNotice(`${count} ${scope === "products" ? (count === 1 ? "product" : "products") : (count === 1 ? "project" : "projects")} updated · ${statusText[priority ?? "unset"]}`);
      input.current?.focus();
    } catch (error) { setError((error as Error).message); }
    finally { setSaving(false); }
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const options = Array.from(resultList.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const current = options.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    event.preventDefault();
    if (event.key === "ArrowUp" && current === 0) { input.current?.focus(); return; }
    const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1
      : Math.min(options.length - 1, current + (event.key === "ArrowDown" ? 1 : -1));
    options[next]?.focus();
  }

  function toggle(id: string) {
    setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  }

  return <dialog ref={dialog} className="priority-picker" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <div className="priority-panel">
      <header><div><h2 id={titleId}>Pick priorities</h2><p>Choose what’s in Focus, what can wait and what you’ve stopped. You can prioritize products with or without a map link.</p></div>
        <button type="button" className="priority-close" aria-label="Close priorities" disabled={saving} onClick={onClose}><X size={21} /></button>
      </header>
      <div className="priority-controls">
        {machine === "local" && <div className="priority-tabs" role="group" aria-label="List to prioritize">
          {([["products", "Products"], ["projects", "Map projects"]] as const).map(([id, label]) =>
            <button key={id} type="button" aria-pressed={scope === id} disabled={saving} onClick={() => {
              if (scope === id) return;
              setScope(id); setSelected([]); setFilter("all"); setQuery(""); setIsland("all"); resetSuggestions(); input.current?.focus();
            }}>{label}</button>)}
        </div>}
        <div className="priority-search">
          <label><Search size={18} aria-hidden="true" /><input ref={input} type="search" maxLength={180} value={query}
            aria-label="Search priorities" placeholder={scope === "products" ? "Search products, domains or islands…" : "Search repositories or islands…"}
            onChange={event => { setQuery(event.target.value); resetSuggestions(); }}
            onKeyDown={event => {
              if (event.key === "ArrowDown") { event.preventDefault(); resultList.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus(); }
              if (event.key === "Enter" && selectable[0]) { event.preventDefault(); toggle(selectable[0].id); }
            }} /></label>
          {scope === "products" && query.trim() && <button type="button" disabled={asking || loading || !!readError} onClick={() => void ask()}><Sparkles size={15} />{asking ? "Searching…" : "Ask ChatGPT"}</button>}
        </div>
        <div className="priority-filters"><div className="priority-filter" role="group" aria-label="Filter by priority">
          {filters.map(([id, label]) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label}<small>{id === "all" ? rows.length : rows.filter(row => (row.priority ?? "unset") === id).length}</small>
          </button>)}
        </div>{atlas && <SearchPicker compact label="Island" value={island} onChange={setIsland} disabled={saving} portalContainer={dialog}
          options={[{ id: "all", label: "All islands", icon: <Layers2 size={16} /> }, ...(atlas.islands ?? atlas.families).map(area => ({ id: area.id, label: area.name }))]} />}</div>
        <div className="priority-selection"><span>{shown.length} shown</span>
          <button type="button" disabled={saving || !selectable.length || selectable.every(row => selection.has(row.id))}
            onClick={() => setSelected(old => [...new Set([...old, ...selectable.map(row => row.id)])])}>Select shown</button>
          <button type="button" disabled={saving || !selected.length} onClick={() => setSelected([])}>Clear selection</button>
        </div>
      </div>
      <div ref={resultList} className="priority-results" role="group" aria-label="Matching priorities" onKeyDown={move}>
        {readError ? <p role="alert">{readError}</p> : loading ? <p role="status">Reading {scope === "products" ? "products and map projects" : "the map"}…</p>
          : shown.length ? shown.map(row => <button key={row.id} type="button" className="priority-row" aria-pressed={selection.has(row.id)}
            disabled={saving} onClick={() => toggle(row.id)}>
            <PickerMark option={row} /><span className="sp-text"><strong>{row.label}</strong><small>{row.detail}</small></span>
            {!row.projectIds.length && <span className="priority-badge" title="This product has no linked repository on the World map">Product only</span>}
            <span className={`priority-badge is-${row.priority ?? "unset"}`}>{row.scopeDetail ?? statusText[row.priority ?? "unset"]}</span>
            <span className="priority-check" aria-hidden="true">{selection.has(row.id) ? <Check size={16} /> : <Circle size={15} />}</span>
          </button>) : <p>No matches. Try a different search or filter.</p>}
      </div>
      <footer>
        <div className="priority-summary">
          <strong aria-live="polite">{chosen.length ? `${chosen.length} selected · ${allProjectIds.length} map ${allProjectIds.length === 1 ? "project" : "projects"}` : "Select rows to update"}</strong>
          {chosen.length > 0 && <small>{chosen.slice(0, 4).map(row => row.label).join(", ")}{chosen.length > 4 ? ` and ${chosen.length - 4} more` : ""}{productOnly > 0 ? ` · ${productOnly} product-only` : ""}</small>}
          {notice && <small role="status">{notice}</small>}
          {(error || allProjectIds.length > 300) && <small role="alert">{error || "Apply changes to up to 300 map projects at a time."}</small>}
        </div>
        <div className="priority-actions">
          <button type="button" disabled={saving || !canSave} onClick={() => void save(null)}><Layers2 size={15} />Clear status</button>
          <button type="button" disabled={saving || !canSave} onClick={() => void save("parked")}><Pause size={15} />Park for later</button>
          <button type="button" disabled={saving || !canSave} onClick={() => void save("discontinued")}><Archive size={15} />Discontinue</button>
          <button type="button" className="priority-primary" disabled={saving || !canSave} onClick={() => void save("focus")}><Star size={15} />Focus now</button>
        </div>
      </footer>
    </div>
  </dialog>;
}
