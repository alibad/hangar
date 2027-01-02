"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ClipboardList, Camera, ChartColumn, Megaphone, Activity, ArrowRight, ArrowUpRight, Check, Copy, Globe2, MessageSquare, Radio, Rocket, Settings2, Target, Users, ListChecks } from "lucide-react";
import { AppMark, appAccent, DistributionPortfolio } from "./distribution-portfolio";
import { campaignLink, type DistributionRead } from "@/lib/product-distribution-shared";
import { own } from "@/lib/portfolio-data-shared";
import { productsForDistribution, productDomain as keyOf, productPriority, type Priority, type PriorityAtlas } from "@/lib/project-priorities";
import { placeUrl, type ProductsResponse } from "@/lib/products-shared";
import type { SeoReport } from "@/lib/product-seo-shared";
import CampaignWorkspace from "./campaign-workspace";
import { BufferHandoff } from "./buffer-handoff";
import { UsageFeedbackView } from "./usage-feedback-view";
import { ReachWorkspace } from "./reach-workspace";
import { ResearchPilot } from "./research-pilot";
import { LearnerFeedbackView, ProductEvents, ProductUsers } from "./operations-view";
import type { ProductOperations } from "@/lib/product-operations-shared";
import { distributionPortfolio, ChannelBrief, PilotResults, PreparationView, usePreparation } from "./distribution-brief";
import { DoitFunnel } from "./doit-funnel";
import { DistributionResults } from "./distribution-results";
import ProductSeoView from "./seo-view";
import InstagramStudio from "./instagram-studio";
import "./distribution.css";
import "./product-operations.css";

const number = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const fields = ["source", "medium", "campaign"] as const;
const views = {
  preparation: { label: "Preparation", icon: ClipboardList },
  instagram: { label: "Instagram", icon: Camera },
  overview: { label: "Campaigns", icon: Rocket },
  seo: { label: "SEO", icon: Globe2 },
  measurement: { label: "Scorecard", icon: ChartColumn },
  results: { label: "Reach", icon: Radio },
  users: { label: "Users", icon: Users },
  events: { label: "Events", icon: ListChecks },
  usage: { label: "Usage & feedback", icon: Activity },
  tools: { label: "Tools", icon: Settings2 },
} as const;
type View = keyof typeof views;
const sections = [
  { label: "Preparation", icon: ClipboardList, pages: ["preparation"] },
  { label: "Instagram", icon: Camera, pages: ["instagram"] },
  { label: "Other channels", icon: Megaphone, pages: ["overview", "seo", "tools"] },
  { label: "Results", icon: ChartColumn, pages: ["measurement", "results", "users", "events", "usage"] },
] satisfies { label: string; icon: typeof Camera; pages: View[] }[];

function Tool({ name, description, href, action }: { name: string; description: string; href: string; action: string }) {
  return <article className="pr-distribution-panel pr-tool">
    <div className="pr-tool-title"><h4>{name}</h4><span>External tool</span></div>
    <p>{description}</p>
    <a href={href} target="_blank" rel="noreferrer">{action} <ArrowUpRight size={14} /></a>
  </article>;
}

function CampaignLink({ destination }: { destination: string }) {
  const [tags, setTags] = useState({ source: "", medium: "", campaign: "" });
  const [copied, setCopied] = useState(false);
  const link = campaignLink(destination, tags);
  return <section className="pr-distribution-panel" aria-label="Campaign link builder">
    <h4>Campaign link</h4>
    <p>Tag the website link before sharing it.</p>
    <div className="pr-distribution-fields">
      {fields.map((field) => <label key={field}>{field}<input value={tags[field]} onChange={(event) => {
        setTags({ ...tags, [field]: event.currentTarget.value });
        setCopied(false);
      }} maxLength={80} placeholder={{ source: "meetup", medium: "outreach", campaign: "first-lesson" }[field]} /></label>)}
    </div>
    {link && <div className="pr-distribution-copy">
      <input readOnly aria-label="Tagged campaign URL" value={link} onFocus={(event) => event.currentTarget.select()} />
      <button className="pr-more" type="button" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true)).catch(() => setCopied(false))}>
        {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy link"}
      </button>
    </div>}
  </section>;
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return <li><h4>{title}</h4>{children}</li>;
}

function AppSignals({ activity, loading, hasFeedback, open, onUsage }: {
  activity?: DistributionRead; loading: boolean; hasFeedback: boolean; open: number; onUsage: () => void;
}) {
  const metrics = activity?.metrics;
  return <section className="dp-signals" aria-label="App signals">
    <h4><Activity size={16} aria-hidden="true" /> Usage & feedback</h4>
    {metrics ? <>
      <p>Recorded app activity · last 28 days</p>
      <dl className="dp-signal-grid">
        {([["Accounts started", metrics.started], ["Accounts completed", metrics.completed], ["Completed on multiple days", metrics.repeat]] as const).map(([label, count]) =>
          <div key={label}><dt>{label}</dt><dd>{number.format(count)}</dd></div>)}
      </dl>
    </> : <p>{loading ? "Reading app activity…" : activity?.message ?? "No usage counts available."}</p>}
    <div className="dp-signal-feedback"><MessageSquare size={15} aria-hidden="true" /><span>{hasFeedback ? `${number.format(open)} open feedback ${open === 1 ? "report" : "reports"}` : "Feedback count unavailable"}</span></div>
    <button type="button" className="dp-inline-action" onClick={onUsage}>Explore usage and feedback <ArrowRight size={14} aria-hidden="true" /></button>
  </section>;
}

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

export default function ProductDistributionView({ data, priorities, productAttention, onAnalytics }: {
  data: ProductsResponse; priorities: ReadonlyMap<string, { attention: Priority }>; productAttention?: PriorityAtlas["productAttention"]; onAnalytics: () => void;
}) {
  const { portfolio } = data;
  const [host, setHost] = useState(() => {
    const apps = distributionPortfolio(data.products, portfolio);
    const first = apps[0]?.id ?? "";
    const product = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("product");
    if (product && new URLSearchParams(window.location.search).get("view") === "instagram") return product;
    if (!product) return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("view") === "instagram" ? Object.keys(portfolio.brands)[0] ?? first : first;
    return apps.find(option => option.id === product ||
      productsForDistribution(data.products, option.id, portfolio).some(item => item.sites.some(site => keyOf(site.domain) === product)))?.id ?? first;
  });
  const [view, updateView] = useState<View>(() => {
    if (typeof window === "undefined") return "preparation";
    const query = new URLSearchParams(window.location.search);
    if (query.get("campaign") === "1") return "overview";
    const value = query.get("view");
    return value && Object.hasOwn(views, value) ? value as View : "preparation";
  });
  const section = sections.find(item => (item.pages as View[]).includes(view))!;
  const prep = usePreparation(host, portfolio);
  const { brief } = prep;
  const [studioKey, resetStudio] = useState(0);
  const [openCampaign] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("campaign") === "1");
  const campaignTarget = useRef<HTMLDivElement>(null);
  const [seo, setSeo] = useState<SeoReport | null>(null);
  const [activity, setActivity] = useState<Record<string, DistributionRead> | null>(null);
  const [loadingActivity, setLoadingActivity] = useState(true);
  const [operations, setOperations] = useState<{ host: string; data?: ProductOperations; error?: string }>();
  const [operationsRetry, retryOperations] = useState(0);
  const operationsApp = own(portfolio.operations, host);
  const outreach = own(portfolio.outreach, host);
  const readingOperations = Boolean((operationsApp && view === "users") || (operationsApp?.events && view === "events"));
  const currentOperations = operations?.host === host ? operations : undefined;
  useEffect(() => {
    if (!readingOperations) return;
    const request = new AbortController();
    setOperations(undefined);
    read<ProductOperations>(`/api/products/operations?host=${encodeURIComponent(host)}`, request.signal)
      .then(data => { if (!request.signal.aborted) setOperations({ host, data }); })
      .catch(() => { if (!request.signal.aborted) setOperations({ host, error: "Could not read the product’s admin source. Check Hangar’s Google Cloud connection and retry." }); });
    return () => request.abort();
  }, [host, operationsRetry, readingOperations]);
  useEffect(() => {
    const request = new AbortController();
    read<SeoReport | null>("/api/products/seo", request.signal).then(setSeo).catch(() => undefined);
    read<Record<string, DistributionRead>>("/api/products/distribution", request.signal).then(setActivity).catch(() => undefined)
      .finally(() => { if (!request.signal.aborted) setLoadingActivity(false); });
    return () => request.abort();
  }, []);
  useEffect(() => {
    if (openCampaign) campaignTarget.current?.scrollIntoView({ block: "start" });
  }, [openCampaign]);

  const listed = distributionPortfolio(data.products, portfolio).map(app => ({ ...app,
    priority: productPriority(app.repos.flatMap(repo => priorities.get(repo) ?? []), productAttention?.[app.id] ?? null) })).filter(app => app.priority !== "discontinued");
  const plan = own(portfolio.distribution, host);
  const hasDomain = !!host && !host.startsWith("product:");
  const related = hasDomain ? productsForDistribution(data.products, host, portfolio) : data.products.filter(item => "product:" + item.id === host);
  const primary = related.find((product) => keyOf(product.domain) === host) ?? related[0];
  const feedback = [...new Map(related.flatMap((product) => product.feedback.where).map((place) => [`${place.repo}:${place.label ?? ""}`, place])).values()];
  const inspected = seo?.sites.find((site) => keyOf(site.host) === host);
  const checks = inspected?.pages.flatMap((page) => page.checks) ?? [];
  const search = inspected?.search.metrics;
  const eventRead = activity?.[host];
  const receiptsMapped = Boolean(plan?.firebaseActivity?.feedbackReceipts);
  const webRelease = primary?.releases.last;
  const landing = hasDomain ? new URL(plan?.landingPath ?? "/", `https://${host}`).href : "";
  const platforms = Object.entries(plan?.platforms ?? {});
  const usageProduct = related.find((product) => product.usage.week != null);
  const activeUsers = usageProduct?.usage.week;
  const app = listed.find(entry => entry.id === host) ?? { id: host, label: primary?.name ?? host, detail: host };
  const openFeedback = feedback.reduce((sum, place) => sum + place.open, 0);
  const campaigns = hasDomain ? <CampaignWorkspace key={`campaigns:${host}`} host={host} landing={landing} audience={brief.audience} goal={brief.activation}
    experiment={brief.experiment} repo={feedback[0]?.repo ?? primary?.repos[0] ?? plan?.relatedRepos[0]} onTools={() => setView("tools")} /> :
    <p>Link a public site to create tagged campaigns. You can still prepare an offer and record a private pilot in Results.</p>;

  function setView(next: View) {
    updateView(next);
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    url.searchParams.set("product", host);
    for (const key of ["setup", "series", "volume", "episode", "review", "picks"]) url.searchParams.delete(key);
    if (next === "instagram") url.searchParams.set("setup", "1");
    url.searchParams.delete("campaign");
    window.history.replaceState(window.history.state, "", url);
  }

  function pick(product: string, reviewing = false) {
    setHost(product);
    const url = new URL(window.location.href);
    url.searchParams.set("product", product);
    if (!reviewing) for (const key of ["setup", "series", "volume", "episode", "review", "picks"]) url.searchParams.delete(key);
    url.searchParams.delete("campaign");
    window.history.replaceState(window.history.state, "", url);
  }

  return <section className="pr-distribution dp" aria-label="Product distribution">
    {view !== "instagram" && <DistributionPortfolio apps={listed} selected={host} onPick={product => { if (product !== host) resetStudio(n => n + 1); pick(product); }} />}
    <div className="dp-workspace" style={appAccent(host)}>
      {view !== "instagram" && <header className="dp-hero">
        <div className="dp-hero-content">
          <AppMark app={app} />
          <div><h3 aria-live="polite">{app.label}</h3><p>{app.detail}</p></div>
        </div>
        {hasDomain && <a className="dp-site" href={landing} target="_blank" rel="noreferrer"><Globe2 size={16} aria-hidden="true" /> Website <ArrowUpRight size={14} aria-hidden="true" /></a>}
      </header>}
      <div className="dp-views db-nav" role="group" aria-label="Distribution sections">
        {sections.map(item => <button key={item.label} type="button" aria-pressed={section === item} onClick={() => setView(item.pages[0])}>
          <item.icon size={16} aria-hidden="true" />{item.label}</button>)}
      </div>
      {section.pages.length > 1 && <div className="dp-views db-subnav" role="group" aria-label={section.label}>
        {section.pages.map(key => {
          const { label, icon: Icon } = views[key];
          return <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}><Icon size={16} aria-hidden="true" />{label}</button>;
        })}
      </div>}
      <div className="dp-content">
      {view === "preparation" && <PreparationView key={host} prep={prep} instagram={() => setView("instagram")} channels={() => setView("overview")} results={() => setView("measurement")} />}
      {view === "overview" && <ChannelBrief key={host} brief={brief} />}
      {view === "instagram" && <InstagramStudio key={studioKey} host={host} onPick={pick} />}
      {view === "seo" && <ProductSeoView host={host} onReport={setSeo} />}
      {host === portfolio.funnelHost && (view === "measurement" || view === "results") && <DoitFunnel />}
      {view === "measurement" && <>
        <PilotResults key={host} prep={prep} />
        <DistributionResults key={"results:" + host} host={host} hasDomain={hasDomain} seo={seo} activity={eventRead}
          loading={loadingActivity} weekly={data.sources.analytics.ok ? activeUsers : null}
          feedback={data.sources.github.ok && feedback.length ? openFeedback : null} go={setView} />
      </>}
      {view === "overview" && <p className="db-caption">Choose direct outreach, email, community, WhatsApp, Facebook, blog or paid ads in a new campaign. Track search in SEO and build tagged links in Tools. Drafts stay private until reviewed.</p>}
      {view === "overview" && <div className="dp-overview">
        {outreach?.pilot && <ResearchPilot host={host} name={app.label} pilot={outreach.pilot} summary onOpen={() => setView("results")} />}
        {outreach?.reach && <ReachWorkspace reach={outreach.reach} key={`reach-overview:${host}`} host={host} landing={landing} mode="overview" onReach={() => setView("results")} onTools={() => setView("tools")} />}
        <div ref={campaignTarget}>{outreach?.reach || outreach?.pilot
          ? <details className="rw-previous" open={openCampaign || undefined}><summary>Saved outreach drafts</summary>{campaigns}</details>
          : campaigns}</div>
        <AppSignals activity={eventRead} loading={loadingActivity} hasFeedback={data.sources.github.ok && feedback.length > 0}
          open={openFeedback} onUsage={() => setView("usage")} />
        {brief.activation && <section className="dp-goal" aria-label="Product goal">
          <Target size={17} aria-hidden="true" />
          <div><h4>First useful action</h4><p>{brief.activation}</p></div>
          {brief.returnAction && <div><h4>Reason to return</h4><p>{brief.returnAction}</p></div>}
        </section>}
      </div>}
    {view === "results" && <>
    {outreach?.pilot && <ResearchPilot host={host} name={app.label} pilot={outreach.pilot} />}
    {outreach?.feedback && <LearnerFeedbackView feedback={outreach.feedback} />}
    {outreach?.reach && <ReachWorkspace reach={outreach.reach} key={`reach:${host}`} host={host} landing={landing} mode="reach" onTools={() => setView("tools")} />}
    <details className="rw-public-path" open={!outreach || undefined}><summary>Website, installs and return path</summary>
    <ol className="pr-distribution-path" aria-label="Distribution stages">
      <Step title="Discover">
        {hasDomain ? <a href={landing} target="_blank" rel="noreferrer">Landing page <ArrowUpRight size={12} /></a> : <p>Website not mapped</p>}
        <p>{checks.length ? `${checks.filter((check) => check.pass).length}/${checks.length} page checks passed` : "SEO assessment pending"}</p>
        <p>{search ? `${number.format(search.clicks)} Google Search clicks` : "Search traffic unavailable"}</p>
        <button type="button" className="pr-more" onClick={() => setView("seo")}>Open SEO <ArrowRight size={12} /></button>
      </Step>
      <Step title="Install or open">
        {platforms.length ? platforms.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noreferrer">{label} <ArrowUpRight size={12} /></a>) : <p>Store and app links pending</p>}
        {webRelease?.state === "ready" && <p>Web deployment ready {date.format(new Date(webRelease.at))}</p>}
        <p>Install attribution unavailable</p>
      </Step>
      <Step title="Activate">
        <p>{brief.activation || "Define the first useful action"}</p>
        {eventRead?.metrics && <p>{number.format(eventRead.metrics.completed)} accounts completed · last 28 days</p>}
        <button type="button" className="pr-more" onClick={() => setView("usage")}>See app usage <ArrowRight size={12} /></button>
      </Step>
      <Step title="Return">
        <p>{brief.returnAction || "Define a reason to come back"}</p>
        {eventRead?.metrics && <p>{number.format(eventRead.metrics.repeat)} accounts completed on multiple days · last 28 days</p>}
      </Step>
      <Step title="Hear feedback">
        {feedback.length ? <>
          <p>{feedback.reduce((total, place) => total + place.open, 0)} open · {feedback.reduce((total, place) => total + place.total, 0)} {receiptsMapped ? "labeled" : "filed"}</p>
          {feedback.map((place) => <a key={`${place.repo}:${place.label ?? ""}`} href={placeUrl(place)} target="_blank" rel="noreferrer">{place.repo.split("/")[1]} <ArrowUpRight size={12} /></a>)}
        </> : <p>Feedback inbox not mapped</p>}
        {eventRead?.feedbackReceipts && <p>{number.format(eventRead.feedbackReceipts.delivered)} delivery receipts</p>}
      </Step>
    </ol>
    </details>
    </>}
    {view === "users" && <ProductUsers key={host} host={host} admin={operationsApp?.users} feedbackAdmin={operationsApp?.feedback} data={currentOperations?.data}
      loading={readingOperations && !currentOperations} error={currentOperations?.error} retry={() => retryOperations(n => n + 1)} />}
    {view === "events" && <ProductEvents admin={operationsApp?.events} data={currentOperations?.data} summary={eventRead}
      loading={readingOperations && !currentOperations || !operationsApp?.events && loadingActivity}
      error={operationsApp?.events ? currentOperations?.error : undefined} retry={() => retryOperations(n => n + 1)} />}
    {view === "usage" && <UsageFeedbackView monitoring={own(portfolio.monitoring, host)} activity={eventRead} loading={loadingActivity} receiptsMapped={receiptsMapped}
      unavailable={!loadingActivity && activity === null} activeUsers={activeUsers} feedback={feedback}
      issues={[...new Map(related.flatMap((product) => product.feedback.latest).map((issue) => [`${issue.repo}#${issue.number}`, issue])).values()]
        .sort((a, b) => b.at.localeCompare(a.at))}
      github={data.sources.github} analytics={data.sources.analytics} onAnalytics={onAnalytics}
      propertyCount={new Set(related.flatMap((product) => product.usage.properties.map((property) => property.id))).size} />}
    {view === "tools" && <>
      {outreach?.reach && <ReachWorkspace reach={outreach.reach} key={`reach-tools:${host}`} host={host} landing={landing} mode="tools" />}
      <div className="pr-distribution-tools">
        <BufferHandoff />
        <Tool name="PostHog" description="See where people drop off between opening the app and completing their first useful action." href="https://posthog.com/docs/product-analytics/funnels" action="See how funnels work" />
        <Tool name="Customer.io" description="Manage recurring emails for audiences who opted in, with segments based on what people do in the app." href="https://docs.customer.io/messaging/segmentation/segments/" action="See audience segments" />
        <Tool name="Chatwoot" description="Give WhatsApp feedback and support conversations a shared inbox." href="https://www.chatwoot.com/hc/user-guide/articles/1677832735-how-to-setup-a-whats_app-channel" action="See WhatsApp setup" />
      </div>
      {hasDomain && <CampaignLink key={`link:${host}`} destination={landing} />}
    </>}
    </div>
    </div>
  </section>;
}
