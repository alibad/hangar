"use client";

import { useEffect, useState } from "react";
import { ArrowRight, PencilLine } from "lucide-react";
import { brandBriefs, own, type PortfolioView } from "@/lib/portfolio-data-shared";
import type { Product } from "@/lib/products-shared";
import { productPriorityOptions } from "@/lib/project-priorities";
import { briefFields, pilotFields, pilotRate, validateRecord, type DistributionRecord, type Brief, type Pilot } from "@/lib/distribution-brief";
import { workspaceResponse } from "@/lib/workspace-response";

export function distributionPortfolio(products: Product[], portfolio: PortfolioView) {
  const options = productPriorityOptions(products, portfolio);
  const ids = new Set(options.map(option => option.id));
  for (const [id, [label, description]] of Object.entries(brandBriefs(portfolio))) {
    if (ids.has(id)) continue;
    options.push({ id, label, detail: id + " · Instagram profile", planned: false, keywords: description, repos: [], productIds: [], image: null });
  }
  return options;
}

function suggestedBrief(host: string, portfolio: PortfolioView): Brief {
  const plan = own(portfolio.distribution, host);
  const brand = own(brandBriefs(portfolio), host);
  const starter = own(portfolio.starters, host);
  return {
    offer: brand?.[1] ?? "",
    audience: plan?.audience ?? starter?.audience ?? "",
    problem: brand?.[3] ?? "",
    promise: "",
    action: "",
    activation: plan?.activation ?? "",
    returnAction: plan?.returnAction ?? "",
    experiment: plan?.experiment ?? (starter ? [starter.next, starter.measure].join(" ") : ""),
    ...plan?.brief,
  };
}

export function usePreparation(host: string, portfolio: PortfolioView) {
  const url = "/api/products/preparation?product=" + encodeURIComponent(host);
  const [loaded, setLoaded] = useState<{ url: string; record?: DistributionRecord; error?: string }>();
  const [retry, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal, cache: "no-store" }).then(workspaceResponse<DistributionRecord>)
      .then(record => { if (!controller.signal.aborted) setLoaded({ url, record }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ url, error: "Preparation unavailable. Showing suggestions only." }); });
    return () => controller.abort();
  }, [url, retry]);
  const current = loaded?.url === url ? loaded : undefined;
  const record = current?.record;
  const brief = record?.brief ?? suggestedBrief(host, portfolio);
  async function save(change: { brief: Brief } | { pilot: Pilot }) {
    if (!record) throw new Error("Wait for preparation to load.");
    const body = validateRecord({ ...record, ...change });
    if (!body) throw new Error("Describe the group and dates. Each count must fit within the preceding group.");
    const result = await workspaceResponse<DistributionRecord>(await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(body),
    }));
    setLoaded(previous => previous?.url === url ? { url, record: result } : previous);
  }
  return { brief, record, save, notice: !current ? <p role="status">Loading preparation…</p> : current.error ?
    <p role="alert">{current.error} <button className="pr-more" onClick={() => reload(n => n + 1)}>Retry</button></p> : null };
}

type Preparation = ReturnType<typeof usePreparation>;

function Fields<T extends Brief | Pilot>({ value, labels, save, close }: {
  value: T; labels: Record<keyof T, readonly [string, string]>; save: (value: T) => Promise<void>; close: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <form className="db-form" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try { await save(draft); close(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }}>
    <fieldset disabled={busy} className="db-grid">
      {(Object.keys(labels) as (keyof T & string)[]).map(key => {
        const [label, placeholder] = labels[key];
        const change = (next: string) => setDraft({ ...draft, [key]: next });
        return <label key={key}>{label}{placeholder ?
          <textarea value={String(draft[key])} required={key === "source"} placeholder={placeholder} rows={3}
            maxLength={key === "audience" ? 300 : 1200} onChange={event => change(event.target.value)} /> :
          <input type="number" min="0" max="999999999" placeholder="Unknown" value={String(draft[key])} onChange={event => change(event.target.value)} />}</label>;
      })}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <div className="db-buttons"><button className="pr-more" type="submit" disabled={busy}>{busy ? "Saving…" : "Save in Hangar"}</button>
      <button className="pr-more" type="button" disabled={busy} onClick={close}>Cancel</button></div>
  </form>;
}

export function PreparationView({ prep, instagram, channels, results }: {
  prep: Preparation; instagram: () => void; channels: () => void; results: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const { brief, record, notice } = prep;
  return <section className="db-panel" aria-label="Preparation">
    <header><div><small>{record?.brief ? "Saved in Hangar · Private" : "Suggested starting point · Private"}</small>
      <h4>What we’re selling</h4></div>
      {!edit && <button className="pr-more" disabled={!record} onClick={() => setEdit(true)}><PencilLine size={15} />Edit brief</button>}</header>
    {notice}
    {edit ? <Fields value={brief} labels={briefFields} save={brief => prep.save({ brief })} close={() => setEdit(false)} /> :
      <>
        <p className="db-offer">{brief.offer || briefFields.offer[1]}</p>
        <dl className="db-grid">{(Object.keys(briefFields) as (keyof Brief)[]).filter(key => key !== "offer").map(key =>
          <div key={key}><dt>{briefFields[key][0]}</dt><dd className={brief[key] ? "" : "db-unset"}>{brief[key] || briefFields[key][1]}</dd></div>)}</dl>
        <div className="db-buttons"><button className="pr-more" onClick={instagram}>Instagram <ArrowRight size={14} /></button>
          <button className="pr-more" onClick={channels}>Other channels <ArrowRight size={14} /></button>
          <button className="pr-more" onClick={results}>Measure results <ArrowRight size={14} /></button></div>
      </>}
    <p>The brief guides new drafts. Saving keeps existing campaigns, account settings and approvals unchanged.</p>
  </section>;
}

export function ChannelBrief({ brief }: { brief: Brief }) {
  return <details className="db-context"><summary>From Preparation · {brief.promise || brief.offer || "Define the offer"}</summary>
    <p>Audience · {brief.audience || "Choose an audience in Preparation."}</p>
    <p>Call to action · {brief.action || "Choose the next step in Preparation."}</p>
    <p>Measure · {brief.activation || brief.experiment || "Define the first useful action."}</p>
  </details>;
}

export function PilotResults({ prep }: { prep: Preparation }) {
  const [edit, setEdit] = useState(false);
  const { record, brief } = prep;
  const pilot = record?.pilot ?? { source: "", reached: "", activated: "", returned: "" };
  return <section className="db-panel" aria-label="Pilot results">
    <header><div><small>One group · Manual counts</small><h4>Did people come back?</h4></div>
      {!edit && <button className="pr-more" disabled={!record} onClick={() => setEdit(true)}>{record?.pilot ? "Update counts" : "Record counts"}</button>}</header>
    {prep.notice}
    <p>{brief.experiment || "Set the pilot target and time window in Preparation."}</p>
    {edit ? <>
      <p>Update one group over time. Count each person once. Leave unknowns blank until the return window closes.</p>
      <Fields value={pilot} labels={pilotFields} save={pilot => prep.save({ pilot })} close={() => setEdit(false)} />
    </> : <>
      <p><strong>{pilot.source || "No group recorded"}</strong></p>
      <dl className="db-counts">
        <div><dt>Reached</dt><dd>{pilot.reached || "—"}</dd><small>Distinct people</small></div>
        <div><dt>Activated</dt><dd>{pilot.activated || "—"}</dd><small>{pilotRate(pilot.activated, pilot.reached)} of reached</small></div>
        <div><dt>Returned</dt><dd>{pilot.returned || "—"}</dd><small>{pilotRate(pilot.returned, pilot.activated)} of activated</small></div>
      </dl>
      <p>Activation · {brief.activation || "Define in Preparation"}</p><p>Return · {brief.returnAction || "Define in Preparation"}</p>
    </>}
  </section>;
}
