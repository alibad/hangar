"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, ChevronRight, RefreshCw } from "lucide-react";
import type { PeopleResponse } from "@/app/api/products/people/route";
import { DayBars, Facts, Rows, Section, useDetails } from "../../../kits/admin/admin-kit";
import type { FunnelRange, FunnelWindow } from "@/lib/real-people";
import type { PeopleReport } from "@/lib/real-people-sources";
import "./real-people.css";

const RANGES: FunnelRange[] = [7, 30, 90];
const share = (part: number, whole: number) => {
  if (!whole) return "–";
  const p = (100 * part) / whole;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};

const words = (key: string) => { const text = key.replace(/_/g, " "); return text.charAt(0).toUpperCase() + text.slice(1); };
const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" });
const n = (value: number) => value.toLocaleString();

/** What each number opens. Hangar gets counts only, so the people themselves are one link away, in the app's admin. */
function useFunnelDrill(report: PeopleReport, w: FunnelWindow, steps: FunnelWindow["steps"]) {
  const { open } = useDetails();
  const { app } = report;
  const top = w.steps[0].people;
  const admin = app.adminUrl === app.url ? undefined : { label: `See each person in ${app.name}'s admin`, href: app.adminUrl };
  const kicker = `${app.name}, last ${w.days} days`;
  const field = { visited: "visited", engaged: "engaged", signedUp: "signedUp" } as const;

  function source(s: FunnelWindow["sources"][number]) {
    open({ kicker, title: words(s.source), value: n(s.visited), sub: `${share(s.visited, top)} of everyone new`, link: admin,
      body: <Section title="How far they got"><Rows rows={[["Visited", s.visited], ["Engaged", s.engaged], ...(report.noAccounts ? [] : [["Signed up", s.signedUp]])].map(([label, count]) => ({
        key: `${label}`, label, value: n(count as number), note: share(count as number, s.visited), part: s.visited ? (count as number) / s.visited : 0 }))} /></Section> });
  }
  function feature(f: FunnelWindow["features"][number]) {
    const used = w.steps.find((s) => s.key === "used")?.people ?? 0;
    open({ kicker, title: words(f.name), value: n(f.people), sub: "people used it", link: admin,
      body: <Facts facts={[{ label: "Of everyone new", value: share(f.people, top) }, { label: "Of those who used anything", value: share(f.people, used), onOpen: () => step("used") }]} /> });
  }
  /** The same number over the three ranges, so a jump or a stall shows. */
  const ranges = (pick: (x: FunnelWindow) => number) => {
    const max = Math.max(1, ...report.windows.map(pick));
    return <Section title="Over time"><Rows rows={report.windows.map((x) => ({ key: `${x.days}`, label: `Last ${x.days} days`, value: n(pick(x)), note: share(pick(x), x.steps[0].people), part: pick(x) / max }))} /></Section>;
  };
  function step(key: string) {
    const i = steps.findIndex((s) => s.key === key), s = steps[i], before = steps[i - 1], next = steps[i + 1];
    const by = field[key as keyof typeof field];
    const days = w.daily.filter((d) => d.date >= (report.countedFrom ?? ""));
    open({ kicker, title: s.label, value: n(s.people), sub: s.means, link: admin,
      body: <>
        <Facts facts={[
          ...(before ? [{ label: `Of ${before.label.toLowerCase()}`, value: share(s.people, before.people), onOpen: () => step(before.key) }, { label: `Stopped at ${before.label.toLowerCase()}`, value: n(before.people - s.people) }] : []),
          ...(next ? [{ label: "Went on", value: share(next.people, s.people), sub: `to ${next.label.toLowerCase()}`, onOpen: () => step(next.key) }] : []),
        ]} />
        {(key === "visited" || key === "engaged") && days.length > 0 && <Section title="By first visit"><DayBars unit="people" days={days.map((d) => ({ date: d.date, value: key === "visited" ? d.visited : d.engaged, solid: d.engaged }))} onOpen={(d) => onDay(d.date)} /></Section>}
        {by && <Section title="Where they came from"><Rows empty="Nobody yet." rows={w.sources.filter((x) => x[by] > 0).sort((a, b) => b[by] - a[by]).map((x) => ({ key: x.source, label: words(x.source), value: n(x[by]), note: share(x[by], s.people), part: x[by] / Math.max(1, s.people), onOpen: () => source(x) }))} /></Section>}
        {key === "used" && <Section title="What they used"><Rows empty="Nothing yet." rows={w.features.map((f) => ({ key: f.name, label: words(f.name), value: n(f.people), part: f.people / Math.max(1, s.people), onOpen: () => feature(f) }))} /></Section>}
        {ranges((x) => x.steps.find((y) => y.key === key)?.people ?? 0)}
      </> });
  }
  function onDay(date: string) {
    const d = w.daily.find((x) => x.date === date);
    if (d) open({ kicker: app.name, title: day(date), value: n(d.visited), sub: "new people that day", link: admin, body: <Facts facts={[{ label: "Engaged", value: n(d.engaged), sub: share(d.engaged, d.visited) }, { label: "Only visited", value: n(d.visited - d.engaged) }]} /> });
  }
  const cameBack = () => open({ kicker, title: "Came back", value: n(w.cameBack), sub: `${share(w.cameBack, top)} of new people were seen again on a later day`, link: admin, body: ranges((x) => x.cameBack) });
  const leftOut = () => open({ kicker, title: "Left out", sub: "Nobody here is in the numbers above.",
    body: <Rows rows={[
      { key: "staff", label: "Staff browsers", sub: "Any browser an admin has signed in on", value: n(w.leftOut.staff) },
      { key: "members", label: "Existing members", sub: "Already had an account at the first visit", value: n(w.leftOut.existingMembers) },
      { key: "bots", label: "Bots and untouched pages", sub: "Never stored, so there is no count" },
    ]} /> });
  return { step, source, feature, cameBack, leftOut };
}

function ProductFunnel({ report, range }: { report: PeopleReport; range: FunnelRange }) {
  const w = report.windows.find((x) => x.days === range) ?? report.windows[0];
  // A product without accounts has no signups to show, which is not the same as none so far.
  const steps = report.noAccounts ? w.steps.filter((s) => s.key !== "signedUp" && s.key !== "active") : w.steps;
  const top = w.steps[0].people;
  const { staff, existingMembers } = w.leftOut;
  const drill = useFunnelDrill(report, w, steps);
  return <article className="rp-card" aria-label={report.app.name}>
    <header>
      <span><b>{report.app.name}</b><small>{report.countedFrom ? `Counted since ${day(report.countedFrom)}` : "Counting is on, nobody yet"}</small></span>
      <a className="pr-priorities" href={report.app.adminUrl} target="_blank" rel="noreferrer">{report.app.adminUrl === report.app.url ? "Open the site" : "Open its admin"}<ArrowUpRight size={14} aria-hidden="true" /></a>
    </header>
    <ol>{steps.map((s, i) => <li key={s.key}><button type="button" onClick={() => drill.step(s.key)}>
      <span>{s.label}</span><strong>{n(s.people)}<ChevronRight size={16} aria-hidden="true" /></strong>
      <span className="rp-track" aria-hidden="true"><i style={{ width: s.people ? `max(4px, ${(100 * s.people) / top}%)` : 0 }} /></span>
      <small>{i ? `${share(s.people, steps[i - 1].people)} of ${steps[i - 1].label.toLowerCase()}` : "real people"}</small>
    </button></li>)}</ol>
    <ul className="rp-sources" aria-label="More numbers">
      <li><button type="button" onClick={drill.cameBack}><b>Came back</b> {n(w.cameBack)}<small>{share(w.cameBack, top)}</small></button></li>
      <li><button type="button" onClick={drill.leftOut}><b>Left out</b> {n(staff + existingMembers)}</button></li>
    </ul>
    {w.sources.length > 0 && <div><h4>Where they came from</h4><ul className="rp-sources">{w.sources.slice(0, 6).map((s) =>
      <li key={s.source}><button type="button" onClick={() => drill.source(s)}><b>{words(s.source)}</b> {n(s.visited)}<small>{share(s.engaged, s.visited)} engaged</small></button></li>)}</ul></div>}
    {w.features.length > 0 && <div><h4>What they did</h4><ul className="rp-sources">{w.features.map((f) =>
      <li key={f.name}><button type="button" onClick={() => drill.feature(f)}><b>{words(f.name)}</b> {n(f.people)}<small>{share(f.people, top)}</small></button></li>)}</ul></div>}
    {report.noAccounts && <p>It has no accounts, so the funnel ends at use.</p>}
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
