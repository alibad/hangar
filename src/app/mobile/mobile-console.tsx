"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity as Pulse, ArrowLeft, ArrowRight, ChevronRight, CircleAlert, CircleCheck, Clock3, FolderGit2, Inbox, MessageSquare, Rocket, Star, Users, Megaphone, Moon, Radio, RefreshCw, Search, ShieldCheck, Smartphone, Sun, Triangle } from "lucide-react";
import AgentMark from "@/components/agent-mark";
import { HandoffReview } from "@/components/claude-handoff";
import { useTheme } from "@/components/theme-provider";
import { active, agents, attention, productWork, type Activity, type ActivityBoard, type Agent, type Marketing, type MobileProduct, type Portfolio } from "@/lib/mobile";
import { agentListPreview, orcaNotice } from "@/lib/mobile-agent-preview";
import { age } from "@/lib/products-shared";
import { workspaceResponse } from "@/lib/workspace-response";
import { ProductEmblem, ProductSurface, Tile, compact } from "@/components/products/product-surface";
import "./mobile.css";

const pages = { Activity: Pulse, Products: Inbox, Marketing: Megaphone, Connect: Smartphone };
type Page = keyof typeof pages;
const filters = ["all", "codex", "claude", "antigravity"] as const;
const time = (at?: string) => at ? new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
const amount = (n: number | null) => n == null ? "—" : n.toLocaleString();
const match = (q: string, ...parts: string[]) => parts.join(" ").toLowerCase().includes(q.trim().toLowerCase());

function useReport<T>(path: "activity" | "portfolio", delay: number, request: MobileRequest) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [last, setLast] = useState(0);
  const current = useRef<AbortController | null>(null);
  const refresh = useCallback(async (force = false) => {
    if (document.hidden || (current.current && !force)) return;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setRefreshing(true);
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const result = await workspaceResponse<T>(await request(path, { cache: "no-store", signal: controller.signal }));
      if (current.current === controller) { setData(result); setLast(Date.now()); setError(""); }
    } catch {
      if (current.current === controller) setError("Could not refresh " + path + ".");
    } finally {
      clearTimeout(timer);
      if (current.current === controller) { current.current = null; setRefreshing(false); }
    }
  }, [path, request]);
  useEffect(() => {
    const resume = () => { if (!document.hidden) void refresh(true); };
    const offline = () => setError("Offline. Reconnect before approving.");
    resume();
    const timer = setInterval(() => void refresh(), delay);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      clearInterval(timer); current.current?.abort(); current.current = null;
    };
  }, [delay, refresh]);
  return { data, error, refresh, refreshing, last };
}

function Mark({ agent }: { agent: Agent }) {
  return <span className={"hm-mark hm-" + agent} aria-hidden="true">
    {agent === "antigravity" ? <Triangle size={19} /> : <AgentMark agent={agent} />}
  </span>;
}

function State({ row }: { row: Activity }) {
  const label = row.state === "working" ? "Recent activity" : row.state === "limit" ? "Limit reached"
    : row.state === "needs folder" ? "Desktop" : row.state === "completed" && row.source === "Indexed session" ? "Turn ended" : row.state;
  return <span className={"hm-state " + (attention(row) ? "hm-warn" : active(row) ? "hm-on" : "")}>{label}</span>;
}

function Rows({ rows, onOpen, products }: { rows: Activity[]; products?: MobileProduct[]; onOpen: (id: string) => void }) {
  return <div className="hm-list">{rows.map(row =>
    <button key={row.id} className={"hm-row" + (attention(row) ? " is-review" : active(row) ? " is-active" : "")} onClick={() => onOpen(row.id)}>
      <WorkMark row={row} products={products} />
      <span className="hm-center">
        <span className="hm-meta">{agents[row.agent]}<span>·</span>{age(row.at)}<State row={row} /></span>
        <b>{row.transfer ? row.project : row.title}</b>
        <span className="hm-caption">{row.state === "needs folder" ? row.project : row.transfer ? (row.title === row.project ? row.summary : row.title) :
          [row.project !== row.title ? row.project : "", agentListPreview(row, active(row))].filter(Boolean).join(" · ")}</span>
      </span>
      <ChevronRight size={17} aria-hidden="true" />
    </button>)}</div>;
}

function WorkMark({ row, products }: { row: Activity; products?: MobileProduct[] }) {
  const product = products?.find(p => p.image && productWork(p, [row]).length);
  if (!product) return <Mark agent={row.agent} />;
  return <span className="hm-workmark"><Emblem product={product}/><Mark agent={row.agent} /></span>;
}

function Stream({ rows, products, onOpen, error }: { rows: Activity[]; products?: MobileProduct[]; onOpen: (id: string) => void; error?: string | null }) {
  const [filter, pick] = useState<Agent | "all">("all");
  const [query, search] = useState("");
  const [limit, more] = useState(8);
  const shown = rows.filter(r => (filter === "all" || r.agent === filter) && match(query, r.title, r.project, r.summary, ...r.repos));
  const needed = shown.filter(attention).sort((a, b) => Number(!!b.transfer) - Number(!!a.transfer));
  const moving = shown.filter(r => active(r) && !attention(r));
  const past = shown.filter(r => !attention(r) && !active(r));
  return <>
    <div className="pr-filters hm-agents" role="group" aria-label="Filter by agent">{filters.map(a => <button key={a} aria-pressed={filter === a} onClick={() => { pick(a); more(8); }}>
      {a === "all" ? "All" : agents[a]}</button>)}</div>
    <Find value={query} set={search} label="Search recent work" />
    {error && filter === "antigravity" && <p className="hm-empty">{error}</p>}
    {!!needed.length && <><h2><CircleAlert size={16} />Needs you <small>{needed.length}</small></h2><Rows products={products} rows={needed} onOpen={onOpen} /></>}
    {!!moving.length && <><h2><Radio size={17} />In motion <small>{moving.length}</small></h2><Rows products={products} rows={moving} onOpen={onOpen} /></>}
    {!!past.length && <><h2><Clock3 size={16} />Recent <small>{past.length}</small></h2><Rows products={products} rows={past.slice(0, limit)} onOpen={onOpen} />
      {limit < past.length && <button className="hm-more" onClick={() => more(n => n + 12)}>Show more</button>}</>}
    {!shown.length && <p className="hm-empty">No matching activity.</p>}
  </>;
}

function Find({ value, set, label }: { value: string; set: (q: string) => void; label: string }) {
  return <label className="hm-search"><Search size={17} /><input type="search" placeholder={label} aria-label={label}
    value={value} onChange={e => set(e.target.value)} /></label>;
}

function Campaigns({ items, products }: { items: Marketing[]; products?: MobileProduct[] }) {
  return <>{items.map(m => {
    const product = products?.find(p => p.hosts.includes(m.host));
    return <section className="hm-campaign" key={m.host}>
      <div className="hm-site">
        {product ? <Emblem product={product}/> : <span className="hm-mark"><Megaphone /></span>}
        <div><strong>{product?.name ?? m.host}</strong>{product && <small>{m.host}</small>}</div>
      </div>
      {m.drafts != null && <div className="hm-counts" aria-label="Instagram">
        <span><b>{m.drafts}</b>Drafts</span><span><b>{m.scheduled}</b>Scheduled</span><span><b>{m.published}</b>Published</span>
      </div>}
      {m.campaign.map((c, i) => <details key={i}>
        <summary><small>{c.channel} · {c.stage}</small><b>{c.title}</b></summary>
        <p>{c.goal}</p><small>{c.reached} reached · {c.outcomes} outcomes recorded</small>
      </details>)}
    </section>;
  })}</>;
}

function Emblem({ product }: { product: MobileProduct }) {
  const src = product.image;
  return <ProductEmblem name={product.name} sources={src?.startsWith("data:image/webp;base64,") ? [src] : []} />;
}

function Products({ data, rows, onOpen }: { data: Portfolio; rows: Activity[]; onOpen: (id: string) => void }) {
  const [q, search] = useState("");
  const [filter, select] = useState<"All" | "Focus" | "Needs you">("All");
  const [open, expand] = useState("");
  const t = data.totals;
  const products = data.products.map(p => {
    const related = productWork(p, rows);
    const review = related.filter(attention).length;
    const moving = related.filter(r => active(r) && !attention(r)).length;
    return { p, related, review, moving };
  }).filter(({ p }) => match(q, p.name, p.island ?? "", ...p.repos, ...p.hosts));
  const lists = {
    All: products,
    Focus: products.filter(({ p }) => p.focused),
    "Needs you": products.filter(({ p, review }) => p.needs || review || p.failed || p.fresh),
  };
  const groups = new Map<string, typeof products>();
  for (const item of lists[filter]) {
    const { p } = item;
    const name = p.island ?? "Portfolio";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(item);
  }
  return <>
    {t && !q && <div className="pr-tiles" aria-label="Last 7 days">
      <Tile tone="new" icon={<MessageSquare size={16} />} value={amount(t.fresh)} label="New feedback" />
      <Tile tone="people" icon={<Users size={16} />} value={t.users == null ? "—" : compact(t.users)} label="People" />
      <Tile tone="release" icon={<Rocket size={16} />} value={amount(t.releases)} label="Releases" />
    </div>}
    {!!t?.failed && <p className="hm-alert"><CircleAlert size={16}/>{t.failed} failed builds this week</p>}
    <Find value={q} set={search} label="Find a product, domain or repo" />
    <div className="pr-filters" role="group" aria-label="Which products">
      {(Object.keys(lists) as (keyof typeof lists)[]).map(name => <button key={name} aria-pressed={filter === name} className={name === "Focus" ? "is-focus" : ""}
        onClick={() => select(name)}>{name === "Focus" && <Star size={14} />}{name}<small>{lists[name].length}</small></button>)}
    </div>
    {filter === "Needs you" && groups.size > 0 && <p className="hm-note">Reviews, failed builds, new feedback, public repos and recently updated products.</p>}
    {[...groups].map(([island, items]) => <section className="hm-island" key={island}>
      <h2>{island} <small>{items.length}</small></h2>
      {items.map(({ p, related, review, moving }) => {
        const expanded = open === p.id;
        const campaigns = data.marketing.filter(m => p.hosts.includes(m.host));
        return <ProductSurface key={p.id} product={p} starred={!!p.starred} open={expanded} onToggle={() => expand(expanded ? "" : p.id)}
          emblem={<Emblem product={p}/>}
          end={<>{p.starred && <Star className="hm-star" size={16} fill="currentColor" aria-label="In focus" />}<ChevronRight className="hm-arrow" size={17} /></>}
          status={!!(review || moving) && <span className="hm-work">
            {!!review && <span className="hm-warn"><CircleAlert size={14}/>{review} to review</span>}
            {!!moving && <span className="hm-on"><Radio size={15}/>{moving} active</span>}
          </span>}>
          {expanded && <div className="hm-detail">
            <p className="hm-note">{p.repos.join(" · ") || "No linked repository"}</p>
            <div className="hm-numbers">{[["People", p.users], ["Releases", p.releases], ["Failed", p.failed], ["Open reports", p.open]].map(([k, v]) =>
              <div key={k}><strong>{amount(v as number | null)}</strong><small>{k}</small></div>)}</div>
            <p className="hm-note">Last 7 days · {time(data.at ?? undefined)} · Dashes mean unavailable.</p>
            {!!related.length && <Rows rows={related} onOpen={onOpen} />}
            {!!campaigns.length && <Campaigns items={campaigns} products={[p]} />}
          </div>}
        </ProductSurface>;
      })}
    </section>)}
    {!groups.size && <p className="hm-empty">No matching products.</p>}
  </>;
}

function PortfolioTab({ data, rows, marketing, onOpen }: { data: Portfolio; rows: Activity[]; marketing: boolean; onOpen: (id: string) => void }) {
  const [q, search] = useState("");
  const items = data.marketing.filter(m => match(q, m.host, ...m.campaign.flatMap(c => [c.title, c.channel, c.goal, c.stage]), ...data.products.filter(p => p.hosts.includes(m.host)).map(p => p.name)));
  return <>
    {data.errors.map(e => <p key={e} className="hm-note">{e}</p>)}
    {marketing ? <>
      <Find value={q} set={search} label="Find a campaign or domain" />
      {items.some(m => m.campaign.length) && <h2><Megaphone size={17}/>Saved campaigns <small>{items.reduce((n, m) => n + m.campaign.length, 0)}</small></h2>}
      <p className="hm-note">Instagram posts · Read-only</p>
      <Campaigns products={data.products} items={items.filter(m => m.campaign.length)} />
      {items.some(m => !m.campaign.length) && <h2>Other Instagram sites</h2>}
      <Campaigns products={data.products} items={items.filter(m => !m.campaign.length)} />
      {!items.length && <p className="hm-empty">No matching sites.</p>}
    </> : <Products data={data} rows={rows} onOpen={onOpen} />}
  </>;
}

function Connect({ data, controls, remote }: { data: Portfolio | null; controls?: React.ReactNode; remote?: boolean }) {
  const c = data?.connection;
  return <>
    {controls}
    {!remote && c && <details className="hm-credit">
    <summary>Optional Tailscale access</summary>
    <h2><ShieldCheck size={17} />{c.status}</h2>
    <div className="hm-panel">
      <b>Use your phone</b>
      <p>Connect Tailscale on this computer and your phone with the same account. Keep this computer awake with Hangar running.</p>
      <p>In Machines on desktop, turn on “Let my other computers see this one”. Return here for the private address.</p>
      {c.url && <><strong className="hm-address">{c.url}</strong><p>{c.phones} mobile devices online. Open this address on your phone and add it to your Home Screen.</p></>}
      <p>Turn off sharing in Machines to disconnect. Phone access includes recent activity, product reports, campaign counts and reviewed handoffs.</p>
    </div>
    </details>}
    <h2><Radio size={17}/>Activity sources</h2>
    <div className="hm-panel">
      <div className="hm-agent"><Mark agent="codex"/><Mark agent="claude"/>Codex and Claude</div><p>Hangar reports jobs directly. Indexed conversations show recent turns, tool names and short updates. A recent turn can be idle.</p>
      <div className="hm-agent"><Mark agent="antigravity"/>Antigravity</div><p>Read-only local summaries show the last status, recorded steps and update time. No terminal controls.</p>
    </div>
    <details className="hm-credit"><summary>Open-source credits</summary><pre>{orcaNotice}</pre></details>
  </>;
}

export function MobileHeader({ host, stale, last, refresh, refreshing }: {
  host?: string; stale?: boolean; last?: number; refresh?: () => void; refreshing?: boolean;
}) {
  const { theme, toggle } = useTheme();
  return (
    <header>
      <div className="hm-brand"><img src="/icons/icon-192.png" alt="" width={32} height={32} />Hangar</div>
      {refresh && <span className={"hm-connection" + (!stale ? " hm-on" : "")}><i />{host && <span>{host} · </span>}{stale ? last ? "Stale" : "Connecting" : "Connected"}</span>}
      <button className="hm-icon" onClick={toggle} aria-label="Switch theme">{theme === "dark" ? <Sun /> : <Moon />}</button>
      {refresh && <button className="hm-icon" aria-label="Refresh" onClick={refresh}><RefreshCw className={refreshing ? "hm-spin" : ""} /></button>}
    </header>
  );
}

function Loading({ children }: { children: React.ReactNode }) {
  return <div role="status" className="hm-loading"><p>{children}</p>
    {[1, 2, 3].map(i => <div key={i} aria-hidden="true"><i/><span/><span/></div>)}
  </div>;
}

export type MobileRequest = (path: "activity" | "portfolio" | "handoff", options: RequestInit) => Promise<Response>;
export default function MobileConsole({ request, phoneSettings, pairing, homePath = "/mobile", startOnConnect = false }: {
  request: MobileRequest; phoneSettings?: React.ReactNode; pairing?: React.ReactNode; homePath?: string; startOnConnect?: boolean;
}) {
  const feed = useReport<ActivityBoard>("activity", 8000, request);
  const portfolio = useReport<Portfolio>("portfolio", 45000, request);
  const { data: report, refresh: refreshReport } = portfolio;
  useEffect(() => {
    if (!report?.loadingImages) return;
    const timer = setTimeout(() => void refreshReport(), 5000);
    return () => clearTimeout(timer);
  }, [report, refreshReport]);
  const [page, setPage] = useState<Page>(startOnConnect ? "Connect" : "Activity");
  const [picked, pick] = useState("");
  const [now, tick] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const before = useRef(0);
  const rows = feed.data?.rows || [];
  const item = rows.find(r => r.id === picked);
  const stale = !!feed.error || !feed.last || now - feed.last > 32000;
  const work = page === "Activity" || !!picked;
  const refresh = () => { void feed.refresh(true); void portfolio.refresh(true); };
  useEffect(() => {
    const connect = () => { if (location.hash === "#connect") setPage("Connect"); };
    const fromNotification = (event: MessageEvent) => {
      if (event.data !== "hangar-activity" || event.origin !== location.origin) return;
      history.replaceState(null, "", homePath);
      setPage("Activity"); pick(""); setWaiting(false); window.scrollTo(0, 0);
      void feed.refresh(true);
    };
    if (phoneSettings) navigator.serviceWorker?.addEventListener("message", fromNotification);
    connect();
    window.addEventListener("hashchange", connect);
    const timer = setInterval(() => tick(Date.now()), 3000);
    const wake = () => tick(Date.now());
    const back = () => { pick(""); setWaiting(false); requestAnimationFrame(() => window.scrollTo(0, before.current)); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("popstate", back);
    return () => {
      clearInterval(timer); document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("popstate", back); window.removeEventListener("hashchange", connect);
      if (phoneSettings) navigator.serviceWorker?.removeEventListener("message", fromNotification);
    };
  }, []);
  const open = (id: string) => {
    before.current = window.scrollY; history.pushState({ detail: true }, "", homePath === "/go" ? homePath : "#detail");
    pick(id); window.scrollTo(0, 0);
  };
  const showJob = (id: string) => {
    setWaiting(true); pick("job:" + id); window.scrollTo(0, 0); void feed.refresh(true);
  };
  const change = (next: Page) => {
    if (picked || location.hash === "#connect") history.replaceState(null, "", homePath);
    setPage(next); pick(""); setWaiting(false); window.scrollTo(0, 0);
  };
  const error = work ? feed.error : portfolio.error || feed.error;
  return <main className="hm">
    <MobileHeader host={feed.data?.host} stale={stale} last={feed.last} refresh={refresh} refreshing={feed.refreshing || portfolio.refreshing}/>
    {error && <div role="alert" className="hm-alert">{error} <button onClick={refresh}>Retry</button></div>}
    {!error && stale && feed.last > 0 && <p role="status" className="hm-alert">Waiting for a fresh update.</p>}
    <div hidden={!!picked}>
      <div className="hm-title"><h1>{page}</h1>
        {page === "Activity" && feed.data && <small>{rows.filter(attention).length} to review · {rows.filter(r => active(r) && !attention(r)).length} active</small>}
        {page === "Marketing" && portfolio.data && <small>{portfolio.data.marketing.length} sites</small>}
        {page === "Connect" && <small><ShieldCheck size={15}/>Private access</small>}{page === "Products" && portfolio.data?.at && <small>Last 7 days · {age(portfolio.data.at)} ago</small>}</div>
      {page === "Activity" ? feed.data ? <Stream products={portfolio.data?.products} rows={rows} onOpen={open} error={feed.data.antigravityError} /> :
        feed.error ? <p className="hm-empty">No activity available.</p> : <Loading>Reading recent activity…</Loading>
        : page === "Connect" ? <Connect data={portfolio.data} controls={phoneSettings ?? pairing} remote={!!phoneSettings} />
        : !portfolio.data ? portfolio.error ? <p className="hm-empty">No report available.</p> : <Loading>Reading local reports…</Loading> :
          <PortfolioTab key={page} data={portfolio.data} rows={rows} marketing={page === "Marketing"} onOpen={open} />}
    </div>
    {picked && <article>
      <button className="hm-back" onClick={() => history.back()}><ArrowLeft size={17} />{page}</button>
      {item ? <>
        <div className="hm-agent"><WorkMark row={item} products={portfolio.data?.products} />{agents[item.agent]}<State row={item} /></div>
        <h1>{item.title}</h1>
        <p className="hm-project"><FolderGit2 size={16} />{item.project}</p>
        <p className="hm-note">{item.source} · {time(item.at)}</p>
        {item.transfer && <HandoffReview key={item.origin || item.id} source={item.transfer} mobile request={request}
          blocked={stale || !!item.blocked} onJob={showJob} />}
        {item.continued && <button className="hm-back" onClick={() => showJob(item.continued!)}>View Codex job <ArrowRight size={16} /></button>}
        <p className="hm-panel">{item.summary}</p>
        {item.events.length > 0 && <><h2>Latest updates</h2><ol>{item.events.map((e, i) =>
          <li key={i}><small>{time(e.at)}</small>{e.tool && <b>{e.tool}</b>}{e.message && <p>{e.message}</p>}</li>)}</ol></>}
        {item.agent === "antigravity" && <p className="hm-note">Antigravity shares a summary here. Detailed steps stay in the app.</p>}
      </> : <p className="hm-panel" role="status">{waiting ? "Codex accepted. Looking for the new job…" : "This session is no longer in recent activity."}</p>}
    </article>}
    {feed.last > 0 && work && <footer><CircleCheck size={14} />Last checked {time(new Date(feed.last).toISOString())}</footer>}
    <nav aria-label="Mobile navigation">{(Object.keys(pages) as Page[]).map(p => {
      const Icon = pages[p];
      return <button key={p} aria-label={p} aria-current={page === p ? "page" : undefined} onClick={() => change(p)}><span className="hm-nav-icon"><Icon size={20} />{p === "Activity" && rows.some(attention) && <i aria-label="Needs review"/>}</span>{p}</button>;
    })}</nav>
  </main>;
}
