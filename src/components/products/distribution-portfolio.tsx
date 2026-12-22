"use client";

import { ArrowUpRight, Check, ChevronDown, Code2, Compass, AudioLines, LayoutGrid, ListTodo, ScanLine, Search, Sparkles, X } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { matchesPickerOption, PickerMark, type PickerOption } from "@/components/ui/search-picker";
import type { Priority } from "@/lib/project-priorities";

export type PortfolioApp = PickerOption & { planned?: boolean; priority?: Priority | "mixed" };

const brands = {
  "stackquest.dev": { color: "#6c78ff", icon: Code2 },
  "innerquest.app": { color: "#a575ec", icon: Compass },
  "leela.quest": { color: "#d89c47", icon: LayoutGrid },
  "yogaquest.app": { color: "#28ab8b", icon: ScanLine },
  "doit.quest": { color: "#378edc", icon: ListTodo },
  "scribe-quest.com": { color: "#c576cb", icon: AudioLines },
  "plans.quest": { color: "#3b9add", icon: ListTodo },
};
const movement: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 };

function brandOf(id: string) {
  return Object.hasOwn(brands, id) ? brands[id as keyof typeof brands] : undefined;
}

export function appAccent(id: string): CSSProperties {
  return { "--dp-app": brandOf(id)?.color ?? "var(--hangar-primary)" } as CSSProperties;
}

export function AppMark({ app }: { app: PortfolioApp }) {
  const Icon = brandOf(app.id)?.icon;
  return <PickerMark option={Icon && !app.image ? { ...app, icon: <Icon size={21} /> } : app} />;
}

export function DistributionPortfolio({ apps, selected, onPick }: { apps: PortfolioApp[]; selected: string; onPick: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const [suggestions, setSuggestions] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const filtering = Boolean(query.trim());
  const expanded = all || filtering;
  const rank = (priority: PortfolioApp["priority"]) => priority === "focus" ? 0 : priority === "parked" ? 2 : 1;
  const shown = suggestions ? suggestions.flatMap((id) => apps.find((app) => app.id === id) ?? [])
    : apps.filter((app) => filtering ? matchesPickerOption(app, query) : all || app.id === selected ||
      (app.priority !== "parked" && (app.planned || app.priority === "focus"))).sort((a, b) => rank(a.priority) - rank(b.priority));

  function clearSuggestions() {
    request.current?.abort();
    request.current = null;
    setSuggestions(null);
    setBusy(false);
    setNotice("");
  }

  function changeQuery(value: string) {
    clearSuggestions();
    setQuery(value);
  }

  async function ask() {
    clearSuggestions();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      const response = await fetch("/api/products/suggest", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1" },
        body: JSON.stringify({ query: query.trim() }), signal: controller.signal,
      });
      const result = await response.json() as { ids?: string[]; error?: string };
      if (!response.ok) throw new Error(result.error || "ChatGPT suggestions are unavailable.");
      if (controller.signal.aborted) return;
      const known = [...new Set(result.ids ?? [])].filter((id) => apps.some((app) => app.id === id));
      setSuggestions(known.length ? known : null);
      setNotice(known.length ? "ChatGPT suggestions" : "ChatGPT found no related apps.");
    } catch (error) {
      if (!controller.signal.aborted) setNotice((error as Error).message || "ChatGPT suggestions are unavailable.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(results.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const direction = movement[event.key];
    if (event.key === "Escape") { input.current?.focus(); return; }
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : direction === undefined ? null : Math.max(0, Math.min(buttons.length - 1, index + direction));
    if (next === null) return;
    event.preventDefault();
    buttons[next]?.focus();
  }

  return <section className="dp-portfolio" aria-label="App portfolio">
    <div className="dp-portfolio-head">
      <h3>App portfolio</h3>
      <div className="dp-portfolio-controls">
        <form className="dp-search" role="search" onSubmit={(event) => {
          event.preventDefault();
          if (filtering && shown[0]) onPick(shown[0].id);
        }}>
          <Search size={16} aria-hidden="true" />
          <input ref={input} type="search" aria-label="Search apps" placeholder="Search apps…" value={query} maxLength={180}
            onChange={(event) => changeQuery(event.target.value)} onKeyDown={(event) => {
              if (event.key === "Escape" && query) { event.preventDefault(); changeQuery(""); }
              if (event.key === "ArrowDown") { event.preventDefault(); results.current?.querySelector("button")?.focus(); }
            }} />
          {filtering && <button type="button" aria-label="Clear app search" onClick={() => { changeQuery(""); input.current?.focus(); }}><X size={15} /></button>}
        </form>
        {filtering ? <button type="button" className="dp-portfolio-button" disabled={busy} onClick={() => void ask()}>
          <Sparkles size={15} aria-hidden="true" />{busy ? "Searching…" : "Ask ChatGPT"}
        </button> : <button type="button" className="dp-portfolio-button" aria-pressed={all} onClick={() => setAll(!all)}>
          {all ? "Planned apps" : `All apps (${apps.length})`} <ChevronDown size={14} aria-hidden="true" />
        </button>}
      </div>
    </div>
    {notice && <p className="dp-portfolio-notice" role="status">{notice}</p>}
    {shown.length ? <div ref={results} onKeyDown={navigate} className={`dp-apps${expanded ? " is-expanded" : ""}`} role="group" aria-label={expanded ? "Matching apps" : "Apps with distribution plans"}>
      {shown.map((app) => <button key={app.id} className="dp-app" style={appAccent(app.id)} aria-pressed={selected === app.id}
        type="button" onClick={() => onPick(app.id)}>
        <AppMark app={app} />
        <span className="dp-app-text"><strong>{app.label}</strong><small>{app.detail}{app.priority === "focus" ? " · Focus" : app.priority === "parked" ? " · Parked" : app.priority === "mixed" ? " · Mixed priorities" : ""}</small></span>
        {selected === app.id ? <Check className="dp-app-check" size={14} aria-hidden="true" /> : <ArrowUpRight className="dp-app-arrow" size={14} aria-hidden="true" />}
      </button>)}
    </div> : <p className="dp-portfolio-notice" role="status">No apps match “{query.trim()}”. Try an app name, domain, or Ask ChatGPT.</p>}
  </section>;
}
