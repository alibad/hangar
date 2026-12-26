"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FolderGit2, House, Laptop, Plus, RefreshCw, Sparkles } from "lucide-react";
import { active, attention, type ActivityBoard, type Portfolio } from "@/lib/mobile";
import type { ReelBoard } from "@/lib/instagram/reels";
import { AlertsNotice, Detail, Home } from "./home";
import { Mac } from "./mac";
import { Emblem } from "./marks";
import { Projects } from "./projects";
import Reels from "./reels";
import { Studio } from "./studio";
import { NewTask } from "./task";
import { CallContext, Sheet, Skeleton, type MobileCall } from "./ui";
import { useReport, type MobileRequest } from "./use-report";
import "./mobile.css";
import "./app.css";

const pages = { Home: House, Projects: FolderGit2, Studio: Sparkles, Mac: Laptop };
type Page = keyof typeof pages;
const names = Object.keys(pages) as Page[];
const isReels = (hash: string) => /^#reels(\/|$)/.test(hash);

export function MobileHeader({ title = "Hangar", host, stale, last, refresh, refreshing }: {
  title?: string; host?: string; stale?: boolean; last?: number; refresh?: () => void; refreshing?: boolean;
}) {
  const label = stale ? last ? "Reconnecting" : "Connecting" : host ?? "Connected";
  return <header>
    {!refresh && <img src="/icons/icon-192.png" alt="" width={30} height={30} />}
    <h1>{title}</h1>
    {refresh && <button className={"hx-link" + (stale ? "" : " is-on")} aria-label={label + ". Refresh"} onClick={refresh}><i />{label}<RefreshCw size={14} className={refreshing ? "hm-spin" : ""} /></button>}
  </header>;
}

export type { MobileRequest };
export default function MobileConsole({ request, call, phoneSettings, pairing, homePath = "/mobile", startOnConnect = false }: {
  request: MobileRequest; call: MobileCall; phoneSettings?: React.ReactNode; pairing?: React.ReactNode; homePath?: string; startOnConnect?: boolean;
}) {
  const feed = useReport<ActivityBoard>("activity", 8000, request);
  const portfolio = useReport<Portfolio>("portfolio", 45000, request);
  const reels = useReport<ReelBoard>("reels", 120000, request);
  const { data: report, refresh: refreshReport } = portfolio;
  useEffect(() => {
    if (!report?.loadingImages) return;
    const timer = setTimeout(() => void refreshReport(), 5000);
    return () => clearTimeout(timer);
  }, [report, refreshReport]);
  const [page, setPage] = useState<Page>("Home");
  const [picked, pick] = useState("");
  const [waiting, wait] = useState(false);
  const [task, ask] = useState<{ project?: string } | null>(null);
  const [reviewing, review] = useState(false);
  const [notice, note] = useState(startOnConnect);
  const [now, tick] = useState(0);
  const places = useRef<Partial<Record<Page, number>>>({});
  const rows = feed.data?.rows ?? [];
  const products = report?.products;
  const stale = !!feed.error || !feed.last || now - feed.last > 32000;
  const refresh = () => { void feed.refresh(true); void portfolio.refresh(true); void reels.refresh(true); };

  const change = (next: Page) => {
    if (next === page) return window.scrollTo({ top: 0, behavior: "smooth" });
    places.current[page] = window.scrollY;
    setPage(next);
    requestAnimationFrame(() => window.scrollTo(0, places.current[next] ?? 0));
  };
  const showJob = (id: string) => { ask(null); wait(true); pick("job:" + id); void feed.refresh(true); };
  const open = (id: string) => { wait(false); pick(id); };
  const latest = useRef(change);
  latest.current = change;
  useEffect(() => {
    const follow = () => {
      if (location.hash === "#connect") latest.current("Mac");
      if (isReels(location.hash)) review(true);
    };
    const fromNotification = (event: MessageEvent) => {
      if (!["hangar-activity", "hangar-reels"].includes(event.data) || event.origin !== location.origin) return;
      if (event.data === "hangar-reels") review(true); else { pick(""); ask(null); review(false); latest.current("Home"); }
      void feed.refresh(true);
    };
    if (phoneSettings) navigator.serviceWorker?.addEventListener("message", fromNotification);
    follow();
    window.addEventListener("hashchange", follow);
    const update = () => tick(Date.now());
    update();
    const timer = setInterval(update, 3000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("hashchange", follow);
      if (phoneSettings) navigator.serviceWorker?.removeEventListener("message", fromNotification);
    };
  }, []);
  const needs = rows.filter(attention).length, moving = rows.some(r => active(r) && !attention(r));
  const setup = useMemo(() => phoneSettings ?? pairing, [phoneSettings, pairing]);
  return <CallContext.Provider value={call}><main className="hm hx">
    <MobileHeader title={page === "Mac" ? feed.data?.host ?? "Mac" : page} host="Connected" stale={stale} last={feed.last} refresh={refresh} refreshing={feed.refreshing} />
    {feed.error && page === "Home" && <div role="alert" className="hm-alert">{feed.last ? "Your Mac is not answering. Showing the last update." : feed.error} <button onClick={refresh}>Retry</button></div>}
    <div className="hx-page" key={page}>
      {page === "Home" ? feed.data ? <Home rows={rows} products={products} reels={reels.data?.waiting ?? 0} onOpen={open} onReels={() => review(true)}
          notice={notice && <AlertsNotice onDismiss={() => note(false)} onOpen={() => { note(false); change("Mac"); requestAnimationFrame(() => document.getElementById("alerts")?.scrollIntoView({ block: "start" })); }} />} />
          : feed.error ? <p className="hm-empty">No activity available.</p> : <Skeleton rows={5} />
        : page === "Projects" ? <Projects portfolio={report} portfolioError={portfolio.error} rows={rows} onOpen={open} onTask={project => ask({ project })} />
        : page === "Studio" ? <Studio /> : <Mac settings={setup} />}
    </div>
    <nav aria-label="Main">{names.map((p, i) => {
      const Icon = pages[p];
      const tab = <button key={p} aria-current={page === p ? "page" : undefined} onClick={() => change(p)}>
        <span className="hm-nav-icon"><Icon size={22} />{p === "Home" && (needs > 0 ? <i aria-label={needs + " need you"} /> : moving && <i className="is-live" aria-label="Agents working" />)}</span>{p}</button>;
      return i === 2 ? [<button key="new" className="hx-new" aria-label="New task" onClick={() => ask({})}><span><Plus size={25} /></span></button>, tab] : tab;
    })}</nav>
    {task && <NewTask project={task.project} products={products} onClose={() => ask(null)} onJob={showJob} />}
    {picked && <Detail key={picked} item={rows.find(r => r.id === picked)} products={products} request={request} stale={stale} waiting={waiting}
      onClose={() => pick("")} onJob={showJob} refresh={() => void feed.refresh(true)} />}
    {reviewing && <Sheet full title="Reels" sub="Watch, then decide" onClose={() => { review(false); if (isReels(location.hash)) history.replaceState(null, "", homePath); void reels.refresh(true); }}>
      <Reels request={request} emblem={(host, name) => <Emblem product={products?.find(p => p.hosts.includes(host) || p.id === host) ?? { name }} />} /></Sheet>}
  </main></CallContext.Provider>;
}
