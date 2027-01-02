"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, Archive, ArchiveRestore, ArrowRight, ArrowUpRight, Check, ChevronDown, FolderGit2, GitCommitHorizontal, Globe, Lock, Megaphone, MessageSquare, Play, Plus, RefreshCw, Rocket, Star, Target, Users, X } from "lucide-react";
import { age, placeUrl, withoutProducts, type FeedbackIssue, type Product, type ProductsResponse } from "@/lib/products-shared";
import { openProject } from "@/lib/project-nav";
import { TOURS_URL, useTours } from "@/lib/use-tours";
import { own } from "@/lib/portfolio-data-shared";
import { MAX_GOALS, emptyFocus, isoWeek, lastWeek, quarter, weekMonday, type FocusData, type Metric } from "@/lib/focus-board";
import { discontinuedProducts, ownRepos, priorityOf, productPriorityOptions, productTargets, productRepositories, productsByIsland, restorePriority, savePriority, watchPriorityChanges, type Plans,
  type Priority, type PriorityAtlas } from "@/lib/project-priorities";
import ProjectPriorityPicker from "../project-priority-picker";
import ProductDistributionView from "./distribution-view";
import PortfolioPlan from "./portfolio-plan";
import { ConnectAnalytics } from "./connect-analytics";
import { productArt } from "@/lib/product-art";
import { ProductSurface, ProductEmblem, Tile, compact, change } from "./product-surface";
import "./products.css";
import EmailsView from "./emails-view";
import RealPeople from "./real-people";
import { flatRepos } from "@/lib/project-groups";
import { showProductsPage, useProductsPage } from "@/lib/products-nav";
import { useProductsDrill, type Commit, type ProductsDrill } from "./products-drill";
import AssessmentExperiments from "./assessment-experiments";

const TITLES = { attention: "Needs you", people: "Real people", all: "All products", quiet: "Quiet products", discontinued: "Discontinued", emails: "Emails", focus: "Focus", plan: "Portfolio plan", distribution: "Distribution" } as const;
const INBOX_SHOWN = 6;
const INBOX_KEY = "hangar-products-inbox";

/** A repository as Hangar's World knows it: its project id, name, logo and whether it is checked out here. */
const noPlans: Plans = { distribution: {}, groups: [] };
type Logo = { id: string; name: string; hash?: string; here: boolean; dirty: number; attention: Priority };

/** The World's projects by owner/name, so a product can show its repositories' logos and open them as projects. */
function useRepoLogos(active: boolean) {
  const [logos, setLogos] = useState<Map<string, Logo>>(new Map());
  const [atlas, setAtlas] = useState<PriorityAtlas | null>(null);
  const [atlasError, setAtlasError] = useState("");
  const reload = useRef<() => void>(() => {});
  useEffect(() => {
    if (!active) return;
    let live = true;
    let version = 0;
    function load() {
      const request = ++version;
      fetch("/api/world/local/proxy/atlas", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((atlas: PriorityAtlas | null) => {
        if (!live || request !== version) return;
        if (!atlas?.repos) throw new Error("The World map is unavailable.");
        const next = new Map<string, Logo>();
        // Products name repositories, so a project in several of them counts as each one here.
        atlas = { ...atlas, repos: flatRepos(atlas.repos) };
        for (const r of atlas.repos) {
          if (r.fullName) next.set(r.fullName.toLowerCase(), { id: r.id, name: r.name, hash: r.sites?.find((s) => s.logo)?.logo?.hash, here: !!r.onMachine,
            attention: priorityOf(r), dirty: (r.sites ?? []).reduce((n, s) => n + (s.dirty || 0), 0) });
        }
        setLogos(next);
        setAtlas(atlas);
        setAtlasError("");
      }).catch(() => {
        if (live && request === version) setAtlasError("Could not refresh the World islands and project priorities.");
      });
    }
    reload.current = load;
    load();
    const unwatch = watchPriorityChanges("local", load);
    window.addEventListener("focus", load);
    return () => { live = false; unwatch(); window.removeEventListener("focus", load); reload.current = () => {}; };
  }, [active]);
  return { logos, atlas, atlasError, reload };
}
const logoUrl = (l: Pick<Logo, "id" | "hash">) => `/api/world/local/proxy/logo?repo=${encodeURIComponent(l.id)}&v=${encodeURIComponent(l.hash ?? "")}`;

/** A product's repositories, each opening its project in Hangar (or GitHub, when Hangar's map doesn't have it). */
/** Every repository a product names (its own and its sites'), as lower-case owner/name. */
const productRepos = productRepositories;

function ProductProjects({ product: p, logos }: { product: Product; logos: Map<string, Logo> }) {
  const repos = productRepos(p);
  if (!repos.length) return null;
  return <div className="pr-projects"><span className="pr-projects-label"><FolderGit2 size={14} aria-hidden="true" />{repos.length === 1 ? "Project" : `Projects · ${repos.length}`}</span>
    {repos.map((full) => {
      const known = logos.get(full), name = full.split("/")[1] ?? full;
      return known ? <span key={full} className="pr-project">
        <button type="button" onClick={() => openProject(known.id)} title={`Open ${known.name} in Hangar: its work, sessions, changes and apps`}>
          <span className="pr-emblem" style={{ width: 20, height: 20 }} aria-hidden="true">{known.hash ? <img src={logoUrl(known)} alt="" width={20} height={20} loading="lazy" /> : <b>{known.name.slice(0, 1).toUpperCase()}</b>}</span>
          <b>{known.name}</b>{!known.here && <small>GitHub only</small>}<ArrowRight size={13} aria-hidden="true" />
        </button>
        <a href={`https://github.com/${full}`} target="_blank" rel="noreferrer" aria-label={`${known.name} on GitHub`} title="On GitHub"><ArrowUpRight size={13} /></a>
      </span> : <span key={full} className="pr-project is-away"><a href={`https://github.com/${full}`} target="_blank" rel="noreferrer" title="Not on Hangar's map: open it on GitHub"><b>{name}</b><ArrowUpRight size={13} aria-hidden="true" /></a></span>;
    })}
  </div>;
}

function Emblem({ product, logos, size = 40 }: { product: Product; logos: Map<string, Logo>; size?: number }) {
  const sources = useMemo(() => {
    const { icon, logo, favicon } = productArt(product, logos);
    return [icon, logo && logoUrl(logo), favicon].filter((url): url is string => !!url);
  }, [product, logos]);
  return <ProductEmblem name={product.name} sources={sources} size={size} />;
}

function IssueRow({ issue, product, logos }: { issue: FeedbackIssue; product?: Product; logos: Map<string, Logo> }) {
  return <li>
    <a href={issue.url} target="_blank" rel="noreferrer" title={`${issue.repo} #${issue.number}`}>
      {product && <span className="pr-issue-product"><Emblem product={product} logos={logos} size={20} /><span>{product.name}</span></span>}
      <i className={issue.open ? "is-open" : "is-closed"} title={issue.open ? "Open" : "Closed"} aria-label={issue.open ? "Open" : "Closed"} />
      <span className="pr-issue-title">{issue.title || "(no title)"}</span>
      <small title={new Date(issue.at).toLocaleString()}>{age(issue.at)}</small>
      <ArrowUpRight size={14} aria-hidden="true" />
    </a>
  </li>;
}

function StarButton({ product: p, starred, onStar }: { product: Product; starred: boolean; onStar?: () => void }) {
  return <button type="button" className={`pr-star${starred ? " is-on" : ""}`} aria-pressed={starred} onClick={onStar} disabled={!onStar}
    aria-label={starred ? `Take ${p.name} out of Focus` : `Add ${p.name} to Focus`} title={starred ? "In Focus. Click to take it out." : "Add to Focus"}>
    <Star size={16} fill={starred ? "currentColor" : "none"} aria-hidden="true" />
  </button>;
}

/** A product's tours: a key in the tour library, when this computer can open it (its own or a paired computer's), or the
 *  address of the product's own walkthroughs page (an admin page with live tours and films), which opens from any machine. */
function tourLink(tour: string | undefined, library: boolean): string | undefined {
  if (!tour) return undefined;
  if (/^https?:\/\//.test(tour)) return tour;
  return library ? `${TOURS_URL}open/${encodeURIComponent(tour)}` : undefined;
}

function ProductCard({ product: p, drill, tour, logos, open, onToggle, starred, onStar, discontinued, onDiscontinue }: {
  discontinued: boolean; onDiscontinue?: () => void; product: Product; drill: ProductsDrill | null; tour?: string; logos: Map<string, Logo>; open: boolean; onToggle: () => void; starred: boolean; onStar?: () => void }) {
  const last = p.releases.last;
  return <ProductSurface product={p} onStat={drill ? { feedback: () => drill.productFeedback(p), people: () => drill.productPeople(p), releases: () => drill.productReleases(p) } : undefined} open={open} onToggle={onToggle} starred={starred}
    star={discontinued ? undefined : <StarButton product={p} starred={starred} onStar={onStar} />}
    status={discontinued ? <span className="pr-discontinued"><Archive size={13} aria-hidden="true" />Discontinued</span> : undefined}
    emblem={<Emblem product={p} logos={logos} />}>
    {open && <div className="pr-detail">
      {p.id === "inner-quest" && <AssessmentExperiments />}
      <div className="pr-detail-top">
        <ProductProjects product={p} logos={logos} />
        {tour && <a href={tour} className="pr-priorities" target="_blank" rel="noreferrer"><Play size={14} aria-hidden="true" />Explore {p.name} tours</a>}
        <button type="button" className="pr-priorities" disabled={!onDiscontinue} onClick={onDiscontinue} title={discontinued ? "Back in your product lists, with its projects on the map" : "Take it out of your lists and totals. Nothing is deleted or shut down."}>
          {discontinued ? <><ArchiveRestore size={14} aria-hidden="true" />Bring back</> : <><Archive size={14} aria-hidden="true" />Mark as discontinued</>}</button>
      </div>
      <section>
        <h4><MessageSquare size={14} />Feedback{p.feedback.total > 0 && <small>{p.feedback.open} open · {p.feedback.total} ever</small>}</h4>
        {p.feedback.latest.length ? <ul className="pr-issues">{p.feedback.latest.map((i) => <IssueRow key={i.url} issue={i} logos={logos} />)}</ul>
          : <p className="pr-none">{p.feedback.where.length ? "No reports yet." : "No feedback button sends reports to GitHub yet."}</p>}
        {p.feedback.where.length > 0 && <p className="pr-where"><span>Reports land in</span>{p.feedback.where.map((w) =>
          <a key={`${w.repo}${w.label ?? ""}`} className={w.public ? "is-public" : ""} href={placeUrl(w)} target="_blank" rel="noreferrer" title={w.public ? "Public repository: anyone can read these reports" : "Private repository"}>
            {w.public ? <Globe size={12} /> : <Lock size={12} />}{w.repo.split("/")[1]}{w.label ? ` · ${w.label}` : ""}<small>{w.open}</small>
          </a>)}</p>}
      </section>
      <section>
        <h4><Rocket size={14} />Releases<small>{p.releases.week} this week</small></h4>
        {last ? <p className={`pr-release is-${last.state}`}><i />{last.project} · {age(last.at)} ago{last.message && <span> · {last.message}</span>}</p> : <p className="pr-none">Not on Vercel.</p>}
        {p.releases.lastFailure && <p className="pr-release is-error"><i />Failed: {p.releases.lastFailure.project}{p.releases.lastFailure.target ? ` (${p.releases.lastFailure.target})` : ""} · {age(p.releases.lastFailure.at)} ago</p>}
        {p.sites.length > 0 && <ul className="pr-sites">{p.sites.map((s) => <li key={s.project}>{s.domain ? <a href={`https://${s.domain}`} target="_blank" rel="noreferrer">{s.domain}<ArrowUpRight size={12} /></a> : <span>{s.project}</span>}</li>)}</ul>}
      </section>
      <section>
        <h4><Users size={14} />People</h4>
        {p.usage.week != null ? <p className="pr-usage"><b>{p.usage.week.toLocaleString()}</b> this week{p.usage.previous != null && <span> · {p.usage.previous.toLocaleString()} the week before</span>}</p>
          : <p className="pr-none">{p.usage.properties.length ? "Not read yet." : "No Analytics property found."}</p>}
      </section>
    </div>}
  </ProductSurface>;
}

/** A number you type for this week. Saves when you leave the box or press Enter; empty clears it. */
function NumberTile({ label, value, previous, onSave }: { label: string; value?: number; previous?: number; onSave: (value: number | null) => void }) {
  const shown = value === undefined ? "" : String(value);
  const [draft, setDraft] = useState(shown), [bad, setBad] = useState(false);
  useEffect(() => { setDraft(shown); setBad(false); }, [shown]);
  const commit = () => {
    const clean = draft.replace(/[\s,]/g, "");
    if (clean === shown) return;
    if (clean && !/^\d{1,10}$/.test(clean)) { setBad(true); return; }
    onSave(clean ? Number(clean) : null);
  };
  const diff = value !== undefined && previous !== undefined ? value - previous : null;
  return <label className={`pf-tile is-typed${value === undefined ? " is-empty" : ""}${bad ? " is-bad" : ""}`}>
    <input inputMode="numeric" aria-label={label} aria-invalid={bad} value={draft} placeholder="–" onChange={(e) => { setDraft(e.target.value); setBad(false); }} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setDraft(shown); setBad(false); } }} />
    <small>{bad ? "Use a whole number" : label}</small>
    {diff !== null && diff !== 0 && <em className={diff > 0 ? "is-up" : "is-down"}>{diff > 0 ? "+" : "−"}{Math.abs(diff).toLocaleString()} on last week</em>}
  </label>;
}

function Known({ value, label, sub, tone, onOpen }: { value: string; label: string; sub?: ReactNode; tone?: string; onOpen?: () => void }) {
  return <button type="button" className={`pf-tile is-known${tone ? ` is-${tone}` : ""}`} onClick={onOpen} disabled={!onOpen}><b>{value}</b><small>{label}</small>{sub && <em>{sub}</em>}</button>;
}

/** One starred product: its goals, then what Hangar knows (building, people) beside what you type (marketing). */
function FocusCard({ product: p, logos, commits, drill, focus, change: act, onStar }: {
  product: Product; logos: Map<string, Logo>; commits: Map<string, Commit[]>; drill: ProductsDrill | null; focus: FocusData; change: (action: Record<string, unknown>) => Promise<boolean>; onStar?: () => void;
}) {
  const [goal, setGoal] = useState(""), [goalError, setGoalError] = useState("");
  const week = isoWeek(), before = lastWeek();
  const known = productRepos(p).map((r) => logos.get(r)).filter(Boolean) as Logo[];
  const here = known.filter((k) => k.here);
  const counted = here.filter((k) => commits.has(k.id));
  const made = counted.reduce((n, k) => n + (commits.get(k.id)?.length ?? 0), 0);
  const unsaved = here.reduce((n, k) => n + k.dirty, 0);
  const goals = focus.goals.filter((g) => g.product === p.id);
  const numbers = focus.weeks[p.id]?.[week] ?? {}, previous = focus.weeks[p.id]?.[before] ?? {};
  const delta = change(p.usage.week, p.usage.previous);
  const save = (metric: Metric, value: number | null) => void act({ action: "set-number", product: p.id, week, metric, value });
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!goal.trim()) { setGoalError("Write the goal first."); return; }
    if (await act({ action: "add-goal", product: p.id, text: goal })) setGoal("");
  };
  return <article className="pf-card" aria-label={p.name}>
    <header className="pf-head">
      <Emblem product={p} logos={logos} size={36} />
      <span className="pr-card-name"><b>{p.name}</b><small>{p.domain ?? "No site"}{known.length > 1 ? ` · ${known.length} projects` : ""}</small></span>
      {p.domain && <a className="pr-icon" href={`https://${p.domain}`} target="_blank" rel="noreferrer" aria-label={`Open ${p.domain}`} title={`Open ${p.domain}`}><ArrowUpRight size={15} /></a>}
      <StarButton product={p} starred onStar={onStar} />
    </header>

    {p.id === "inner-quest" && <AssessmentExperiments />}
    <section className="pf-goals" aria-label={`${p.name} goals`}>
      {goals.length > 0 && <ul>{goals.map((g) => <li key={g.id} className={g.done ? "is-done" : ""}>
        <button type="button" className="pf-check" aria-pressed={g.done} aria-label={g.done ? `Mark "${g.text}" not done` : `Mark "${g.text}" done`} onClick={() => void act({ action: "update-goal", id: g.id, done: !g.done })}>{g.done && <Check size={13} />}</button>
        <span>{g.text}</span>
        <button type="button" className="pf-x" aria-label={`Remove goal "${g.text}"`} title="Remove goal" onClick={() => void act({ action: "remove-goal", id: g.id })}><X size={14} /></button>
      </li>)}</ul>}
      {goals.length < MAX_GOALS && <form className="pf-add" onSubmit={add}>
        <Target size={15} aria-hidden="true" />
        <input aria-label={`New goal for ${p.name}`} aria-invalid={!!goalError} maxLength={140} value={goal} onChange={(e) => { setGoal(e.target.value); setGoalError(""); }} placeholder={goals.length ? "Another goal" : "A goal for this product"} />
        <button type="submit" aria-label="Add goal"><Plus size={15} /></button>
      </form>}
      {goalError && <p className="pf-error">{goalError}</p>}
    </section>

    <div className="pf-row"><span className="pf-label"><GitCommitHorizontal size={14} aria-hidden="true" />Building</span>
      <Known value={!here.length ? "–" : counted.length < here.length ? "…" : `${made}`} label={!known.length ? "no repository linked" : !here.length ? "not on this machine" : "commits, 7 days"}
        onOpen={() => drill?.commits(p.name, counted.map((k) => ({ repo: k.name, id: k.id, commits: commits.get(k.id) ?? [] })))} />
      <Known value={here.length ? `${unsaved}` : "–"} label="not saved to git" tone={unsaved > 9 ? "warn" : undefined}
        onOpen={() => drill?.unsaved(p.name, here.map((k) => ({ id: k.id, name: k.name, dirty: k.dirty })))} />
    </div>
    <div className="pf-row"><span className="pf-label"><Users size={14} aria-hidden="true" />People</span>
      <Known value={p.usage.week != null ? compact(p.usage.week) : "–"} label={p.usage.week != null ? "people this week" : p.usage.properties.length ? "not read yet" : "no Analytics yet"}
        sub={delta != null ? <span className={delta >= 0 ? "is-up" : "is-down"}>{delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}% on last week</span> : undefined} onOpen={() => drill?.productPeople(p)} />
      <Known onOpen={() => drill?.productFeedback(p)} value={`${p.feedback.week}`} label="new feedback" sub={p.feedback.open ? `${p.feedback.open} open` : undefined} tone={p.feedback.week ? "new" : undefined} />
    </div>
    <div className="pf-row"><span className="pf-label"><Megaphone size={14} aria-hidden="true" />Marketing</span>
      <NumberTile label="posts this week" value={numbers.posts} previous={previous.posts} onSave={(v) => save("posts", v)} />
      <NumberTile label="visits from posts" value={numbers.visits} previous={previous.visits} onSave={(v) => save("visits", v)} />
    </div>
    <ProductProjects product={p} logos={logos} />
  </article>;
}

function ProductIslandGrid({ products, atlas, gridClass, renderCard }: {
  products: Product[]; atlas: PriorityAtlas | null; gridClass: string; renderCard: (product: Product) => ReactNode;
}) {
  const islands = useMemo(() => atlas ? productsByIsland(products, atlas) : null, [products, atlas]);
  if (!islands) return <div className={gridClass}>{products.map(renderCard)}</div>;
  return <div className="pr-islands">{islands.map(island => <section className="pr-island" key={island.id} aria-label={island.name}>
    <h3>{island.name} <small>{island.products.length}</small></h3>
    <div className={gridClass}>{island.products.map(renderCard)}</div>
  </section>)}</div>;
}

/** The Focus filter: the products you starred, each with its goals and this week's numbers. */
function ProductFocus({ products, logos, atlas, drill, focus, change: act, onShowAll, onUnfocus }: {
  products: Product[]; logos: Map<string, Logo>; atlas: PriorityAtlas | null; drill: ProductsDrill | null; focus: FocusData; change: (action: Record<string, unknown>) => Promise<boolean>;
  onShowAll: () => void; onUnfocus?: (product: Product) => void;
}) {
  // Commits in the last 7 days on each starred product's repositories that are on this machine.
  const ids = useMemo(() => [...new Set(products.flatMap((p) => productRepos(p).map((r) => logos.get(r)).filter((k): k is Logo => !!k?.here).map((k) => k.id)))].sort().join(","), [products, logos]);
  const [commits, setCommits] = useState<Map<string, Commit[]>>(new Map());
  useEffect(() => {
    const controller = new AbortController();
    for (const id of ids ? ids.split(",") : []) {
      fetch(`/api/world/local/proxy/activity?repo=${encodeURIComponent(id)}&days=7`, { cache: "no-store", signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d) setCommits((m) => new Map(m).set(id, d.available ? d.commits ?? [] : [])); })
        .catch(() => { /* stays "…" */ });
    }
    return () => controller.abort();
  }, [ids]);
  const q = quarter(), monday = weekMonday().toLocaleDateString(undefined, { day: "numeric", month: "short" });
  if (!products.length) return <div className="pf-empty"><Star size={24} aria-hidden="true" /><b>Pick what matters now</b>
    <p>Star a product or focus its projects on the World map. Your goals and this week&apos;s numbers appear here.</p>
    <button type="button" onClick={onShowAll}>Show all products</button></div>;
  return <>
    <p className="pf-when"><b>{q.label}</b> · {q.weeksLeft} {q.weeksLeft === 1 ? "week" : "weeks"} left · week of {monday}
      <span className="pf-legend"><i className="is-known" aria-hidden="true" />read by Hangar <i className="is-typed" aria-hidden="true" />you type it</span></p>
    <ProductIslandGrid products={products} atlas={atlas} gridClass="pf-grid" renderCard={p => <FocusCard key={p.id} product={p} logos={logos} commits={commits} drill={drill} focus={focus} change={act}
      onStar={onUnfocus ? () => onUnfocus(p) : undefined} />} />
  </>;
}

export default function ProductsView({ active }: { active: boolean }) {
  // Everything the sources know; the page works with `data`, which leaves out what you discontinued.
  const [report, setReport] = useState<ProductsResponse | null>(null);
  const { logos, atlas, atlasError, reload: reloadAtlas } = useRepoLogos(active);
  const stopped = useMemo(() => discontinuedProducts(report?.products ?? [], report?.portfolio ?? noPlans, atlas), [report, atlas]);
  const data = useMemo(() => report && withoutProducts(report, stopped), [report, stopped]);
  const [error, setError] = useState<string | null>(null);
  const filter = useProductsPage();
  const drill = useProductsDrill(data);
  const [open, setOpen] = useState<string | null>(null);
  const [showExperiments, setShowExperiments] = useState(false);
  useEffect(() => {
    setShowExperiments(new URLSearchParams(window.location.search).get("experiment") === "inner-quest");
  }, []);
  const [inboxAll, setInboxAll] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(true);
  useEffect(() => { try { setInboxOpen(localStorage.getItem(INBOX_KEY) !== "closed"); } catch { /* open */ } }, []);
  const toggleInbox = () => { setInboxOpen(!inboxOpen); try { localStorage.setItem(INBOX_KEY, inboxOpen ? "closed" : "open"); } catch { /* kept for this visit */ } };
  const [hideConnect, setHideConnect] = useState(false);
  const [setupAnalytics, setSetupAnalytics] = useState(false);
  const [pickingPriorities, setPickingPriorities] = useState(false);
  const [analyticsResult, setAnalyticsResult] = useState<"connected" | "denied" | "failed" | null>(null);
  const tours = useTours();
  const productAttention = atlas?.productAttention;
  const poll = useRef<number | null>(null);
  const connectRef = useRef<HTMLDivElement>(null);
  // Goals and manually recorded numbers are saved independently of map priorities.
  const [focus, setFocus] = useState<FocusData>(emptyFocus());
  const [focusError, setFocusError] = useState("");
  const [stopNotice, setStopNotice] = useState<{ text: string; undo?: () => void } | null>(null);
  const [savingPriority, setSavingPriority] = useState(false);
  useEffect(() => {
    fetch("/api/focus", { cache: "no-store" }).then((r) => r.json()).then((d: FocusData & { error?: string }) => {
      if (d.error || !Array.isArray(d.starred)) { setFocusError(d.error || "Focus could not be read."); return; }
      setFocus(d);
    }).catch((e) => setFocusError((e as Error).message));
  }, []);
  const changeFocus = useCallback(async (action: Record<string, unknown>) => {
    setFocusError("");
    try {
      const res = await fetch("/api/focus", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(action) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      setFocus(j);
      return true;
    } catch (e) { setFocusError((e as Error).message); return false; }
  }, []);

  const load = useCallback(async (refresh = false) => {
    try {
      const res = await fetch(`/api/products${refresh ? "?refresh=1" : ""}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      setReport(j);
      setError(null);
      if (poll.current) window.clearTimeout(poll.current);
      if (j.refreshing) poll.current = window.setTimeout(() => void load(), 4000);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    try {
      const stored = query.get("products");
      const legacy = stored === "instagram" || stored === "seo";
      if (legacy) {
        const url = new URL(window.location.href);
        url.searchParams.set("products", "distribution");
        url.searchParams.set("view", stored);
        if (stored === "instagram" && !query.has("product")) url.searchParams.set("review", "1");
        window.history.replaceState(window.history.state, "", url);
      }
    } catch { /* default */ }
    const result = query.get("analytics");
    if (result === "connected" || result === "denied" || result === "failed") {
      setAnalyticsResult(result);
      setSetupAnalytics(true);
      const url = new URL(window.location.href);
      url.searchParams.delete("analytics");
      window.history.replaceState(window.history.state, "", url);
    }
    if (query.get("setup") === "analytics") setSetupAnalytics(true);
    void load(result === "connected");
    return () => { if (poll.current) window.clearTimeout(poll.current); };
  }, [load]);

  const openAnalytics = () => {
    setHideConnect(false);
    setSetupAnalytics(true);
    window.requestAnimationFrame(() => connectRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const byId = useMemo(() => new Map((data?.products ?? []).map((p) => [p.id, p])), [data]);
  const targets = useMemo(() => productTargets(data?.products ?? [], logos, data?.portfolio ?? noPlans, productAttention), [data, logos, productAttention]);
  const lists = useMemo(() => {
    const all = data?.products ?? [];
    return { focus: all.filter(p => targets.get(p.id)?.inFocus),
      attention: all.filter((p) => p.attention > 0), all: all.filter((p) => !p.quiet), quiet: all.filter((p) => p.quiet),
      discontinued: (report?.products ?? []).filter(p => stopped.has(p.id)) };
  }, [data, targets, report, stopped]);
  const shown = filter === "distribution" || filter === "plan" || filter === "people" || filter === "emails" ? [] : filter === "attention" && !lists.attention.length ? lists.all : lists[filter];
  const canSetPriority = atlas !== null && !atlasError && !savingPriority;
  async function star(p: Product, on: boolean) {
    const target = targets.get(p.id);
    if (!canSetPriority || !target) return;
    setSavingPriority(true);
    setFocusError("");
    try { await savePriority("local", target.links.map(repo => repo.id), [target.option], on ? "focus" : null, on ? undefined : "focus"); }
    catch (error) { setFocusError((error as Error).message); }
    finally { setSavingPriority(false); }
  }

  /** Stop a product, or bring it back. A repository another product uses keeps its own status. */
  async function discontinue(p: Product, stop: boolean) {
    const apps = productPriorityOptions(report?.products ?? [], report?.portfolio ?? noPlans);
    const app = apps.find(app => app.productIds.includes(p.id));
    if (!canSetPriority || !app) return;
    const target = { id: app.id, repos: ownRepos(app, apps) };
    const ids = target.repos.flatMap(repo => logos.get(repo)?.id ?? []);
    // What Undo puts back: every project's own status, and the ones that were already off the map.
    const was = atlas?.productAttention?.[app.id] ?? null;
    const projects = (atlas?.repos ?? []).flatMap(repo => repo.members ?? [repo]).filter(repo => ids.includes(repo.id));
    setSavingPriority(true); setFocusError(""); setStopNotice(null);
    try {
      await savePriority("local", ids, [target], stop ? "discontinued" : null, stop ? undefined : "discontinued");
      setOpen(null);
      setStopNotice({ text: stop ? `${p.name} is discontinued. It left your lists and totals.` : `${p.name} is back in your products.`,
        undo: stop ? () => void restorePriority("local", target, was, projects).then(() => setStopNotice(null), error => setFocusError((error as Error).message)) : undefined });
    } catch (error) { setFocusError((error as Error).message); }
    finally { setSavingPriority(false); }
  }

  if (!data || !report) {
    return <div className="pr">
      <header className="pr-head"><h2>Products</h2></header>
      {error ? <p className="pr-error"><AlertTriangle size={16} />{error}</p> : <div className="pr-loading"><RefreshCw size={18} className="is-spinning" />Reading GitHub, Vercel and Google Analytics…</div>}
    </div>;
  }

  const t = data.totals;
  const a = data.sources.analytics;
  const delta = change(t.usersWeek, t.usersPrevious);
  const inbox = inboxAll ? data.inbox : data.inbox.slice(0, INBOX_SHOWN);
  const broken = (["vercel", "github"] as const).filter((k) => !data.sources[k].ok);

  return <div className="pr">
    {showExperiments && byId.has("inner-quest") && <AssessmentExperiments expanded />}
    <header className="pr-head">
      <h2>{TITLES[filter]}</h2>
      <span className="pr-head-side">
        {tours?.listening && <a className="pr-priorities" href={TOURS_URL} target="_blank" rel="noreferrer" title={tours.from ? `Interactive walkthroughs, playing from ${tours.from.name}` : "Local interactive walkthroughs"}><Play size={15} aria-hidden="true" />Tour library</a>}
        <button type="button" className="pr-priorities" onClick={() => setPickingPriorities(true)}><Star size={15} aria-hidden="true" />Pick priorities</button>
        <small title={new Date(data.generatedAt).toLocaleString()}>{data.refreshing ? "Updating…" : `Updated ${age(data.generatedAt)} ago`}</small>
        <button type="button" className="pr-icon" onClick={() => { reloadAtlas.current(); void load(true); }} disabled={data.refreshing} aria-label="Read again" title="Refresh product data and World islands"><RefreshCw size={16} className={data.refreshing ? "is-spinning" : ""} /></button>
      </span>
    </header>

    {tours?.error && <p className="pr-error" role="status"><AlertTriangle size={16} />App tours are not available. {tours.error}</p>}
    {focusError && <p className="pr-error" role="status"><AlertTriangle size={16} />{focusError}</p>}
    {stopNotice && <p className="pr-notice" role="status"><Archive size={16} aria-hidden="true" /><span>{stopNotice.text}</span>
      {stopNotice.undo && <button type="button" onClick={stopNotice.undo}>Undo</button>}
      <button type="button" aria-label="Dismiss message" onClick={() => setStopNotice(null)}><X size={15} /></button></p>}
    {atlasError && ["all", "quiet", "discontinued", "attention", "focus"].includes(filter) && <p className="pr-error" role="status"><AlertTriangle size={16} />{atlasError}</p>}

    {(!hideConnect && (filter !== "distribution" && filter !== "plan" && filter !== "people" && filter !== "emails" || setupAnalytics)) && <div ref={connectRef}>
      <ConnectAnalytics state={a} open={setupAnalytics} result={analyticsResult} distribution={filter === "distribution"}
        onOpen={openAnalytics} onClose={() => { setHideConnect(true); setSetupAnalytics(false); }}
        onRefresh={() => void load(true)} />
    </div>}
    {(filter === "attention" || filter === "all") && <>
    <div className="pr-tiles">
      <Tile tone="new" icon={<MessageSquare size={18} />} value={`${t.feedbackWeek}`} label="new feedback this week" sub={`${t.feedbackOpen} open in all`} onClick={drill?.feedback} />
      <Tile tone="people" icon={<Users size={18} />} value={t.usersWeek != null ? compact(t.usersWeek) : "–"} label="people this week"
        sub={t.usersWeek != null ? (delta != null ? <span className={delta >= 0 ? "is-up" : "is-down"}>{delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}% on last week</span> : null) : "Connect Google Analytics"}
        onClick={t.usersWeek == null ? openAnalytics : drill?.people} />
      <Tile tone="release" icon={<Rocket size={18} />} value={`${t.releasesWeek}`} label="releases this week" onClick={drill?.releases} />
      <Tile tone={t.failedWeek ? "fail" : "ok"} icon={t.failedWeek ? <AlertTriangle size={18} /> : <Check size={18} />} value={`${t.failedWeek}`} label={t.failedWeek === 1 ? "failed build" : "failed builds"} onClick={drill?.failed} />
    </div>

    {broken.map((k) => <p key={k} className="pr-error"><AlertTriangle size={16} />{k === "vercel" ? "Vercel" : "GitHub"} did not answer: {data.sources[k].message}{data.sources[k].at && ` Showing what it said ${age(data.sources[k].at)} ago.`}</p>)}

    {filter === "attention" && data.inbox.length > 0 && <section className="pr-inbox" aria-label="Feedback this week">
      <h3><button type="button" className="pr-inbox-toggle" aria-expanded={inboxOpen} onClick={toggleInbox}>
        <MessageSquare size={16} aria-hidden="true" />Feedback this week<small>{data.inbox.length}</small><ChevronDown size={18} aria-hidden="true" /></button></h3>
      {inboxOpen && <>
        <ul className="pr-issues is-inbox">{inbox.map((i) => <IssueRow key={i.url} issue={i} product={byId.get(i.product)} logos={logos} />)}</ul>
        {data.inbox.length > INBOX_SHOWN && <button type="button" className="pr-more" onClick={() => setInboxAll(!inboxAll)}>{inboxAll ? "Show fewer" : `Show all ${data.inbox.length}`}</button>}
      </>}
    </section>}

    </>}
    {pickingPriorities && <ProjectPriorityPicker initialScope="products" products={report} onClose={() => setPickingPriorities(false)} />}
    {filter === "plan" ? <PortfolioPlan data={data} drill={drill} atlas={atlas} atlasError={atlasError} onPriorities={() => setPickingPriorities(true)} />
      : filter === "people" ? <RealPeople />
      : filter === "emails" ? <EmailsView products={data.products} />
      : filter === "distribution" ? <ProductDistributionView data={data} priorities={logos} productAttention={productAttention} onAnalytics={openAnalytics} /> : filter === "focus" ? <ProductFocus products={lists.focus} logos={logos} atlas={atlas} focus={focus} change={changeFocus} drill={drill} onShowAll={() => showProductsPage("all")} onUnfocus={canSetPriority ? p => void star(p, false) : undefined} />
      : filter === "discontinued" && !lists.discontinued.length ? <div className="pf-empty"><Archive size={24} aria-hidden="true" /><b>{atlas ? "Nothing discontinued" : "Reading the World map…"}</b>
        <p>Open a product and choose Mark as discontinued when you stop working on it.</p></div>
      : <ProductIslandGrid products={shown} atlas={atlas} gridClass="pr-grid" renderCard={p => {
          const starred = targets.get(p.id)?.allFocused ?? false;
          return <ProductCard key={p.id} product={p} drill={drill} logos={logos} tour={tourLink(own(data.portfolio.tours, p.id), !!tours?.listening)} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)}
            starred={starred} onStar={canSetPriority ? () => void star(p, !starred) : undefined}
            discontinued={stopped.has(p.id)} onDiscontinue={canSetPriority ? () => void discontinue(p, !stopped.has(p.id)) : undefined} />;
        }} />}
  </div>;
}
