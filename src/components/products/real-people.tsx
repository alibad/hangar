"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, RefreshCw } from "lucide-react";
import type { PeopleResponse } from "@/app/api/products/people/route";
import type { FunnelRange } from "@/lib/real-people";
import type { PeopleReport } from "@/lib/real-people-sources";
import "./real-people.css";

const RANGES: FunnelRange[] = [7, 30, 90];
const share = (part: number, whole: number) => {
  if (!whole) return "–";
  const p = (100 * part) / whole;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};

function ProductFunnel({ report, range }: { report: PeopleReport; range: FunnelRange }) {
  const w = report.windows.find((x) => x.days === range) ?? report.windows[0];
  // A product without accounts has no signups to show, which is not the same as none so far.
  const steps = report.noAccounts ? w.steps.filter((s) => s.key !== "signedUp" && s.key !== "active") : w.steps;
  const top = w.steps[0].people;
  const { staff, existingMembers } = w.leftOut;
  return <article className="rp-card" aria-label={report.app.name}>
    <header>
      <span><b>{report.app.name}</b><small>{report.countedFrom ? `Counted since ${report.countedFrom}` : "Counting is on, nobody yet"}</small></span>
      <a className="pr-priorities" href={report.app.adminUrl} target="_blank" rel="noreferrer">{report.app.adminUrl === report.app.url ? "Open the site" : "Open its admin"}<ArrowUpRight size={14} aria-hidden="true" /></a>
    </header>
    <ol>{steps.map((s, i) => <li key={s.key} title={s.means}>
      <span>{s.label}</span><strong>{s.people.toLocaleString()}</strong>
      <div aria-hidden="true"><i style={{ width: s.people ? `max(4px, ${(100 * s.people) / top}%)` : 0 }} /></div>
      <small>{i ? `${share(s.people, steps[i - 1].people)} of ${steps[i - 1].label.toLowerCase()}` : "real people"}</small>
    </li>)}</ol>
    <p><b>{share(w.cameBack, top)}</b> came back on a later day ({w.cameBack.toLocaleString()}).{report.noAccounts && " It has no accounts, so the funnel ends at use."}</p>
    {w.sources.length > 0 && <ul className="rp-sources" aria-label="Where they came from">{w.sources.slice(0, 6).map((s) =>
      <li key={s.source}><b>{s.source}</b> {s.visited.toLocaleString()}<small>{share(s.engaged, s.visited)} engaged</small></li>)}</ul>}
    {w.features.length > 0 && <ul className="rp-sources rp-features" aria-label="What they did">{w.features.map((f) =>
      <li key={f.name}><b>{f.name}</b> {f.people.toLocaleString()}<small>{share(f.people, top)}</small></li>)}</ul>}
    <details><summary>What each step means</summary>
      <dl>{steps.map((s) => <div key={s.key}><dt>{s.label}</dt><dd>{s.means}</dd></div>)}</dl>
      <p>Left out: bots and page loads nobody touched, {staff} staff {staff === 1 ? "browser" : "browsers"}, and {existingMembers} from people who already had an account.</p>
    </details>
  </article>;
}

/** The Real people filter: one funnel per product, on the same definitions, read from each product's own backend. */
export default function RealPeople() {
  const [data, setData] = useState<PeopleResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<FunnelRange>(30);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const res = await fetch("/api/products/people", { cache: "no-store", signal });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || res.statusText);
      setData(body);
      setError("");
    } catch (e) {
      if (signal?.aborted) return;
      setError((e as Error).message);
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (!data) return error ? <p className="pr-error" role="alert"><AlertTriangle size={16} />{error}</p>
    : <div className="pr-loading" role="status"><RefreshCw size={18} className="is-spinning" />Asking each product…</div>;
  return <section className="rp" aria-label="Real people">
    <div className="rp-bar">
      <p>New people by how far they got. Bots, your own browsers and existing members are left out.</p>
      <div className="pr-filters" role="group" aria-label="Range">{RANGES.map((d) =>
        <button key={d} type="button" aria-pressed={range === d} onClick={() => setRange(d)}>{d} days</button>)}</div>
      <button type="button" className="pr-icon" onClick={() => void load()} disabled={loading} aria-label="Read the funnels again" title="Read again"><RefreshCw size={16} className={loading ? "is-spinning" : ""} /></button>
    </div>
    {error && <p className="pr-error" role="alert"><AlertTriangle size={16} />{error}</p>}
    {!data.products.length && <p className="rp-empty">No product is connected yet. List one in <code>product-people.json</code> in your portfolio folder; <code>docs/real-people.md</code> has the steps.</p>}
    <div className="rp-grid">{data.products.map((p) => "report" in p ? <ProductFunnel key={p.host} report={p.report} range={range} />
      : <article key={p.host} className="rp-card" aria-label={p.name}><header><span><b>{p.name}</b><small>{p.host}</small></span></header>
        <p className="rp-problem"><AlertTriangle size={16} aria-hidden="true" />{p.problem}</p></article>)}</div>
  </section>;
}
