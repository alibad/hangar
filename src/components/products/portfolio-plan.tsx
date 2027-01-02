"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronDown, Compass, FolderGit2, Search, Target } from "lucide-react";
import { openProject } from "@/lib/project-nav";
import { own, type DistributionPlan, type PlanStarter } from "@/lib/portfolio-data-shared";
import { priorityProjectsFor, productPriority, productPriorityOptions, type PriorityAtlas, type PriorityProject } from "@/lib/project-priorities";
import type { CampaignSummary } from "@/lib/distribution-campaign-shared";
import type { DistributionRead } from "@/lib/product-distribution-shared";
import type { ProductsResponse } from "@/lib/products-shared";
import { workspaceResponse } from "@/lib/workspace-response";
import type { ProductsDrill } from "./products-drill";
import { AppMark, appAccent } from "./distribution-portfolio";
import "./portfolio-plan.css";

type App = ReturnType<typeof productPriorityOptions>[number];
type Entry = {
  app: App; projects: PriorityProject[]; priority: "focus" | "mixed";
  campaign?: CampaignSummary; starter?: PlanStarter; plan?: DistributionPlan; recruiting: boolean; learners: boolean;
  purpose?: string | null; openFeedback: number | null; activity?: DistributionRead;
};

const distributionUrl = (app: App, hasCampaign: boolean) =>
  `/?products=distribution&product=${encodeURIComponent(app.id)}${hasCampaign ? "&campaign=1" : ""}#products`;

function PlanBody({ entry }: { entry: Entry }) {
  const { app, projects, campaign, starter, plan, purpose, openFeedback, activity, recruiting, learners } = entry;
  const hasDomain = !app.id.startsWith("product:");
  const audience = (recruiting ? plan?.audience : campaign?.audience) ?? starter?.audience ?? plan?.audience ?? "Choose one person who has the problem this project addresses.";
  const channel = (recruiting ? starter?.channel : campaign?.channel) ?? starter?.channel ?? "One-to-one walkthrough";
  const next = starter?.next ?? plan?.experiment ?? (openFeedback && openFeedback > 0
    ? "Read one open report, reproduce the problem, and use it to choose the workflow for a short tester interview."
    : "Confirm the main workflow and watch one intended user try it before preparing outreach.");
  const measure = starter?.measure ?? campaign?.goal ?? plan?.activation ?? "One observed attempt and a clear reason to continue, revise, or stop.";
  return <>
    <dl className="pp-facts">
      <div><dt>Audience</dt><dd>{audience}</dd></div>
      <div><dt>Channel</dt><dd>{channel}</dd></div>
      <div className="pp-next"><dt>Next move</dt><dd>{next}</dd></div>
      <div><dt>Measure</dt><dd>{measure}</dd></div>
      {(plan?.returnAction || purpose) && <div><dt>{plan?.returnAction ? "After the first use" : "Product purpose"}</dt><dd>{plan?.returnAction ?? purpose}</dd></div>}
    </dl>
    <ul className="pp-evidence" aria-label="Available evidence">
      {campaign && <li>{recruiting && `Saved ${campaign.channel} outreach · `}{campaign.title} · {campaign.stage}{campaign.reached > 0 ? ` · ${campaign.reached} reached · ${campaign.outcomes} outcomes logged` : " · No reach logged"}</li>}
      {activity?.metrics && <li>{activity.metrics.completed.toLocaleString()} accounts completed an in-app action · 28 days</li>}
      {openFeedback !== null && <li>{openFeedback.toLocaleString()} open feedback {openFeedback === 1 ? "report" : "reports"}</li>}
    </ul>
    <footer className="pp-actions">
      {entry.priority === "focus" && <a href={`/?products=distribution&view=instagram&product=${encodeURIComponent(app.id)}#products`}>Instagram <ArrowRight size={15} /></a>}
      {recruiting || learners ? <a href={`/?products=distribution&product=${app.id}&view=results#products`}>{recruiting ? "Find and log testers" : "Review existing learner feedback"} <ArrowRight size={15} /></a>
        : <a href={distributionUrl(app, !!campaign)}>{campaign ? "Open outreach draft" : "Open distribution workspace"} <ArrowRight size={15} /></a>}
      {!hasDomain && projects[0] && <button type="button" onClick={() => openProject(projects[0].id)}>Open map project <ArrowRight size={15} /></button>}
    </footer>
  </>;
}

function titleStatus(entry: Entry, campaignsLoading: boolean) {
  if (entry.priority === "mixed") return "Mixed priorities";
  if (entry.recruiting) return "Research pilot";
  if (entry.campaign) return entry.campaign.stage;
  if (campaignsLoading) return "Reading campaigns…";
  return entry.starter || entry.plan ? "Proposed experiment" : "Needs a brief";
}

export default function PortfolioPlan({ data, drill, atlas, atlasError, onPriorities }: {
  data: ProductsResponse; drill: ProductsDrill | null; atlas: PriorityAtlas | null; atlasError: string; onPriorities: () => void;
}) {
  const [campaigns, setCampaigns] = useState<CampaignSummary[] | null>(null);
  const [campaignError, setCampaignError] = useState("");
  const [activity, setActivity] = useState<Record<string, DistributionRead>>({});
  const [query, setQuery] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const get = async <T,>(url: string) => workspaceResponse<T>(await fetch(url, { cache: "no-store", signal: controller.signal }));
    void get<{ campaigns: CampaignSummary[] }>("/api/products/campaigns?portfolio=1")
      .then(response => setCampaigns(response.campaigns)).catch(error => { if (!controller.signal.aborted) setCampaignError(error.message); });
    void get<Record<string, DistributionRead>>("/api/products/distribution").then(setActivity).catch(() => undefined);
    return () => controller.abort();
  }, []);

  const { entries, projectOnly, focused } = useMemo(() => {
    const visible = atlas?.repos.filter(project => !project.hidden) ?? [];
    const active = visible.filter(project => project.attention === "focus");
    const allCampaigns = new Map(campaigns?.map(campaign => [campaign.host, campaign]));
    const entries = productPriorityOptions(data.products, data.portfolio).flatMap((app): Entry[] => {
      if (productPriority(priorityProjectsFor(app.repos, atlas?.repos ?? []), atlas?.productAttention?.[app.id] ?? null) === "discontinued") return [];
      const projects = priorityProjectsFor(app.repos, visible);
      const priority = productPriority(projects, atlas?.productAttention?.[app.id] ?? null);
      if (priority !== "focus" && priority !== "mixed") return [];
      const related = data.products.filter(product => app.productIds.includes(product.id));
      const feedback = new Map(related.flatMap(product => product.feedback.where.map(place => [`${place.repo}:${place.label ?? ""}`, place.open] as const)));
      return [{
        app, projects, priority, campaign: allCampaigns.get(app.id), activity: activity[app.id],
        starter: own(data.portfolio.starters, app.id),
        plan: own(data.portfolio.distribution, app.id),
        recruiting: !!own(data.portfolio.outreach, app.id)?.pilot, learners: !!own(data.portfolio.outreach, app.id)?.feedback,
        purpose: projects.find(project => project.meaning?.purpose)?.meaning?.purpose ?? projects.find(project => project.description)?.description,
        openFeedback: data.sources.github.ok && feedback.size > 0 ? [...feedback.values()].reduce((sum, count) => sum + count, 0) : null,
      }];
    }).sort((a, b) => a.app.label.localeCompare(b.app.label));
    const covered = new Set(entries.flatMap(entry => entry.projects.map(project => project.id)));
    return { entries, projectOnly: active.filter(project => !covered.has(project.id)).sort((a, b) => a.name.localeCompare(b.name)), focused: active };
  }, [data, atlas, campaigns, activity]);

  // In the order the starters are written, not the order the entries are sorted.
  const queue = Object.entries(data.portfolio.starters).filter(([, starter]) => starter.first).flatMap(([id]) =>
    entries.filter(entry => entry.app.id === id && entry.priority === "focus" && entry.campaign?.stage !== "Stopped"));
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...values: (string | null | undefined)[]) => terms.every(term => values.join(" ").toLowerCase().includes(term));
  const shown = entries.filter(entry => matches(entry.app.label, entry.app.detail, entry.app.keywords, ...entry.app.repos) &&
    (terms.length > 0 || !queue.includes(entry)));
  const shownProjects = projectOnly.filter(project => matches(project.name, project.fullName, project.meaning?.purpose, project.description));
  const loading = !campaigns && !campaignError;

  const entryRow = (entry: Entry) => {
    const product = data.products.find(p => entry.app.productIds.includes(p.id));
    return { key: entry.app.id, label: entry.app.label, sub: entry.campaign?.title ?? entry.app.detail, value: titleStatus(entry, loading), onOpen: product && drill ? () => drill.product(product) : undefined };
  };

  return <section className="pp" aria-label="Portfolio plan">
    <header className="pp-hero">
      <div><p>See what to put in front of people, what to measure, and which focused projects still need a decision.</p></div>
      <div className="pp-counts">
        <button type="button" disabled={!atlas} onClick={() => drill?.list("Products in Focus", "starred, or their projects are", entries.map(entryRow), "Pick priorities to add one.")}><span>Products in Focus</span><b>{atlas ? entries.length : "–"}</b></button>
        <button type="button" disabled={!atlas || !campaigns} onClick={() => drill?.list("Products with campaigns", "have a saved campaign", entries.filter(entry => entry.campaign).map(entryRow), "No campaign is saved yet.")}><span>Products with campaigns</span><b>{atlas && campaigns ? entries.filter(entry => entry.campaign).length : "–"}</b></button>
        <button type="button" disabled={!atlas} onClick={() => drill?.projects(focused)}><span>Map projects in Focus</span><b>{atlas ? focused.length : "–"}</b></button>
      </div>
    </header>
    {atlasError && <p className="pr-error" role="alert">{atlasError}</p>}
    {!atlas && !atlasError && <p role="status">Reading your Focus list from World…</p>}
    {campaignError && <p className="pr-error" role="alert">Saved campaigns are unavailable. Showing proposed plans from the product configuration.</p>}
    {atlas && <>
      {queue.length > 0 && !terms.length && <section aria-label="Suggested starting order">
        <div className="pp-section-head"><h4><Compass size={18} aria-hidden="true" /> Suggested starting order</h4><p>Review the saved drafts before outreach.</p></div>
        <div className="pp-top-grid">{queue.map(entry => <article className="pp-card" style={appAccent(entry.app.id)} key={entry.app.id}>
          <header className="pp-app"><AppMark app={entry.app} /><div><h5>{entry.app.label}</h5><small>{entry.app.detail}</small></div>
            <span className="pp-state">{titleStatus(entry, loading)}</span></header>
          <PlanBody entry={entry} />
        </article>)}</div>
      </section>}
      <div className="pp-section-head pp-list-head">
        <h4><Target size={18} aria-hidden="true" /> {queue.length && !terms.length ? "More focused products" : "Focused products"}</h4>
        <label className="dp-search pp-search"><Search size={16} aria-hidden="true" />
          <input type="search" placeholder="Search your Focus list…" aria-label="Search your Focus list" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <button type="button" className="pr-more" onClick={onPriorities}>Pick priorities</button>
      </div>
      {shown.length ? <div className="pp-list">{shown.map(entry => <details key={entry.app.id} className="pp-row" style={appAccent(entry.app.id)}>
        <summary className="pp-app"><AppMark app={entry.app} /><div><h5>{entry.app.label}</h5>
          <small>{entry.campaign?.title ?? entry.app.detail}</small></div>
          <span className="pp-state">{titleStatus(entry, loading)}</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <div className="pp-expanded"><PlanBody entry={entry} /></div>
      </details>)}</div> : <p className="pp-empty">{terms.length ? "No focused products match your search." : "Pick priorities to add products to this plan."}</p>}
      {shownProjects.length > 0 && <details className="pp-projects" open={terms.length > 0 || undefined}>
        <summary><FolderGit2 size={18} aria-hidden="true" /> {shownProjects.length} focused map {shownProjects.length === 1 ? "project" : "projects"} outside the product list <ChevronDown size={16} aria-hidden="true" /></summary>
        <ul>{shownProjects.map(project => <li key={project.id}><div><b>{project.name}</b><small>{project.fullName ?? "Local project"}</small>
          <p>{project.meaning?.purpose ?? project.description}</p>
          <p><strong>Next</strong> · {project.meaning?.next ?? "Confirm which product it supports or choose a standalone milestone."}</p></div>
          <button type="button" className="pr-more" onClick={() => openProject(project.id)}>Open project <ArrowRight size={14} /></button></li>)}</ul>
      </details>}
    </>}
  </section>;
}
