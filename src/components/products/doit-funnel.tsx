"use client";
import { useEffect, useState } from "react";
import type { DoitReport } from "@/app/api/products/distribution/doit/route";
import "./doit-funnel.css";

const windows = { history: "All signups", week: "First 7 days", recent: "New in 28 days" };
const pct = (a: number, b: number) => b ? (100*a/b).toFixed(1).replace(/\.0$/, "") + "%" : "—";
export function DoitFunnel() {
  const [data, setData] = useState<DoitReport | null>();
  const [range, select] = useState<keyof typeof windows>("history");
  const [all, include] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/products/distribution/doit", {signal:controller.signal, cache:"no-store"})
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (!controller.signal.aborted) setData(d); })
      .catch(() => { if (!controller.signal.aborted) setData(null); });
    return () => controller.abort();
  }, []);
  if (!data) return <p role="status">{data === undefined ? "Matching signups to tasks and checking Search Console…" : "Could not load the first-task report."}</p>;
  const { app, usage, google, play, apple } = data;
  const group = usage?.[all ? "all" : "filtered"];
  const counts = group?.[range];
  const {accounts = 0, tasks = 0, done = 0} = counts ?? {};
  const excluded = usage ? usage.all.history.accounts - usage.filtered.history.accounts : 0;
  return <section className="db-panel dq" aria-label={`${app.name} first task`}>
    <header><div><small>{app.name} · Firebase Auth + Firestore · {data.checkedAt.slice(0,10)} UTC</small>
      <h4>Where accounts stop before the first completion</h4></div></header>
    {!usage ? <p>Account or task history unavailable. No drop-off calculated.</p> : <>
      <div className="dq-filters">
        <div role="group" aria-label="Signup window">{(Object.keys(windows) as (keyof typeof windows)[]).map(k =>
          <button type="button" key={k} aria-pressed={range === k} onClick={() => select(k)}>{windows[k]}</button>)}</div>
        <label><input type="checkbox" checked={all} onChange={e=>include(e.target.checked)} /> Include {excluded} owner, review and test accounts</label>
      </div>
      <small>{range === "history" ? "Current accounts since " + (group?.from ?? "—") :
        range === "week" ? "First 168 hours after signup · only accounts at least 7 days old" :
        "Accounts created in the last 28 days · observed through today, including partial days"}</small>
      <div className="dq-bars">
        {([["Signed up", accounts],["Task recorded", tasks],["First completion", done]] as const).map(([label,n]) =>
          <div key={label}><span>{label}</span><strong>{n}</strong><div aria-hidden><i style={{width:accounts ? 100*n/accounts+"%" : 0}} /></div><span>{pct(n,accounts)}</span></div>)}
      </div>
      <p className="db-offer" aria-live="polite">{accounts ? <>
        <strong>{accounts-tasks} of {accounts}</strong> had no recorded task. {tasks ? <><strong>{tasks-done} of {tasks}</strong> with a task had no completion.</> : "No accounts reached the next step."}
      </> : "No eligible accounts for this window."}</p>
      <details><summary>How the counts fit together</summary>
        <p>Across all {usage.all.history.accounts} current accounts, {usage.all.history.tasks} had a task and {usage.all.history.done} recorded a completion. {usage.all.history.done - usage.filtered.history.done} of those completions were from excluded accounts, counted once per account.</p>
        <p>Hangar matches Firebase account IDs to stored work items and creation, start or completion events. A task can be completed without pressing Start. The first recorded completion of any task counts once. Deleted history, older versions, automated activity and unidentified testers can affect these counts.</p>
        <p>The local exclusion list covers the owner, reviewer accounts and example addresses. {usage.unmatched} task records or events lacked a current account match. {usage.invalid} records had missing task IDs or invalid dates.</p>
      </details>
    </>}
    <div className="dq-acq"><h4>Search and store reach</h4>
      <p>These providers report totals without Firebase account IDs. We can’t tell which visitors installed, signed up or completed a task.</p>
      <dl className="db-evidence">
        <div><dt>Google Search<small>{google && google.startDate+" – "+google.endDate}</small></dt>
          <dd>{google ? google.sites.map(s => <div key={s.host}><strong>{s.property?.replace("sc-domain:","") ?? s.host}</strong> · {s.totals ?
            s.totals.impressions+" impressions · "+s.totals.clicks+" clicks" : s.property ? "No totals returned" : "Property access missing"}</div>) : "Search Console unavailable"}
            {app.sitesNote && <small>{app.sitesNote}</small>}</dd>
          <dd><a className="dp-inline-action" href="https://search.google.com/search-console" target="_blank" rel="noreferrer">Search Console ↗</a></dd></div>
        <div><dt>Google Play<small>{play && "Snapshot · "+play.asOf}</small></dt><dd>{play ? <>
          <strong>{play.visitors28 ?? "—"} listing visitors → {play.uniqueInstallClicks28 ?? "—"} unique install clicks</strong> · {play.ctr28 ?? "—"} CTR · 28 days
          <small>{play.impressions28} device impressions · 28 days. A click does not confirm an install.</small>
          <small>{play.conversion90} listing conversion · 90 days</small>
          <small>28-day acquisitions · {play.acquisitions28 ?? "Unavailable"}  First opens · {play.opens28 ?? "Unavailable"}</small>
        </> : "No Play snapshot"}</dd><dd>{app.playUrl && <a className="dp-inline-action" target="_blank" rel="noreferrer" href={app.playUrl}>Play Console ↗</a>}</dd></div>
        <div><dt>App Store<small>{apple && apple.startDate+" – "+apple.endDate}</small></dt><dd>{apple ? <>
          {apple.impressions ?? "—"} impressions · {apple.views ?? "—"} page views<br/>{apple.first ?? "—"} first-time downloads · {apple.searchFirst ?? "—"} from search
          <small>Snapshot · {apple.asOf} · Dash means no reported value</small></> : "No Apple report available yet. Downloads are unknown."}</dd>
          <dd>{app.appleId && <a className="dp-inline-action" target="_blank" rel="noreferrer" href={`https://appstoreconnect.apple.com/analytics/app/${app.appleId}/overview`}>App Store Connect ↗</a>}</dd></div>
      </dl>
    </div>
  </section>;
}
