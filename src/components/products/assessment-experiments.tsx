"use client";

import { useEffect, useState } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { experiments, completionRate, type AssessmentReport, type SourceCounts } from "@/lib/assessment-experiments";
import "./assessment-experiments.css";

function Comparison({ index, row }: { index: number; row: SourceCounts }) {
  const test = experiments[index];
  const count = (prefix: string, step: string) => row.counts[prefix + step] ?? 0;
  return <table>
    <caption>{row.source}</caption>
    <thead><tr><th scope="col">Milestone</th>{test.arms.map(arm =>
      <th scope="col" key={arm.prefix}>{arm.label}</th>)}</tr></thead>
    <tbody>{Object.entries(test.steps).map(([step, label]) =>
      <tr key={step} className={step === "completed" || step === test.entry ? "ae-primary" : ""}>
        <th scope="row">{label}</th>{test.arms.map(arm =>
          <td key={arm.prefix}>{count(arm.prefix, step)}</td>)}</tr>)}</tbody>
    <tfoot><tr><th scope="row">Completion rate</th>{test.arms.map(({prefix}) =>
      <td key={prefix}>{completionRate(count(prefix, test.entry), count(prefix, "completed"))}</td>)}</tr></tfoot>
  </table>;
}

function Report() {
  const [days, setDays] = useState(28);
  const [index, setIndex] = useState(0);
  const [data, setData] = useState<AssessmentReport | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError("");
    fetch(`/api/products/assessment-experiments?days=${days}`, { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        const report = await res.json();
        if (!res.ok) throw Error(report.error || "GA4 unavailable.");
        if (!controller.signal.aborted) setData(report);
      }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [days, refresh]);
  const test = experiments[index];
  const rows = (data?.sources ?? []).filter(row => test.arms.some(arm =>
    Object.keys(test.steps).some(step => row.counts[arm.prefix + step])));
  const legacy = data?.sources.filter(row => row.counts.ravens_matrices_completed);
  return <>
    <div className="ae-tools">
      <div role="group" aria-label="Assessment">{experiments.map((x,i) =>
        <button type="button" key={x.label} aria-pressed={i === index} onClick={() => setIndex(i)}>{x.label}</button>)}</div>
      <div role="group" aria-label="Reporting period">{[7,28].map(n =>
        <button type="button" key={n} aria-pressed={n === days} onClick={() => setDays(n)}>{n} days</button>)}
        <button type="button" aria-label="Refresh experiment data" onClick={() => setRefresh(v => v+1)}><RefreshCw size={14} /></button></div>
    </div>
    {error ? <p role="alert">{error}</p> : !data ? <p role="status">Reading GA4…</p> : <>
      <p>GA4 session source / medium · Last {data.days} days including today ({data.zone}). Recent data may be incomplete.</p>
      {data.limited && <p role="status">GA4 flagged possible missing or grouped rows. Treat counts as partial.</p>}
      {index === 0 && !!legacy?.length && <div className="ae-history">
        <b>All Raven saves</b> · Includes users outside the trial
        {legacy.map(row => <div key={row.source}><span>{row.source}</span><strong>{row.counts.ravens_matrices_completed}</strong></div>)}
      </div>}
      {rows.length === 0 ? <p role="status">No {test.label} trial events reported for this period yet.</p> :
        rows.map(row => <Comparison key={row.source} row={row} index={index} />)}
      <p>{index === 0
        ? "Full saves per guest practice entry. The guide and sample are optional. New accounts are a subset of account actions. Signed-in returns include existing members."
        : "Completions per library trial view. Each group uses the same questionnaire."}</p>
      <p>Each step counts once per trial tab. Session changes, blocked tracking and period boundaries can separate steps. A dash means the rate is unavailable.</p>
    </>}
  </>;
}

export default function AssessmentExperiments({ expanded = false }: { expanded?: boolean }) {
  const [open, setOpen] = useState(expanded);
  return <details open={open} className="ae-report" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{expanded && "Inner Quest · "}Assessment experiments <ChevronDown size={16} aria-hidden="true" /></summary>
    {open && <Report />}
  </details>;
}
