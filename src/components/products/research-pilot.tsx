"use client";

import { ArrowUpRight, Clipboard, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { SearchPicker } from "@/components/ui/search-picker";
import type { ReachState, ResearchVolunteer } from "@/lib/distribution-reach-shared";
import type { ResearchPilot as Pilot } from "@/lib/portfolio-data-shared";
import { workspaceResponse } from "@/lib/workspace-response";

const outcomes: Record<ResearchVolunteer["outcome"], string> = {
  pending: "Opted in", completed: "Finished", "next-step": "Finished and named a next step", stuck: "Got stuck", withdrawn: "Withdrew",
};

export function ResearchPilot({ host, name, pilot, summary, onOpen }: {
  host: string; name: string; pilot: Pilot; summary?: boolean; onOpen?: () => void;
}) {
  const endpoint = `/api/products/reach?host=${encodeURIComponent(host)}`;
  const products = `/?products=distribution&product=${encodeURIComponent(host)}`;
  const [state, setState] = useState<ReachState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const [label, setLabel] = useState("");
  const [source, setSource] = useState("");
  const [optedIn, setOptedIn] = useState(false);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal, cache: "no-store" }).then(workspaceResponse<ReachState>).then(setState).catch(cause => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [endpoint, request]);

  const volunteers = state?.volunteers ?? [];
  const active = volunteers.filter(person => person.outcome !== "withdrawn");
  const completed = active.filter(person => person.outcome === "completed" || person.outcome === "next-step");
  const nextStep = completed.filter(person => person.outcome === "next-step").length;
  async function save(action: Record<string, unknown>) {
    if (!state || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await workspaceResponse<ReachState>(await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1" },
        body: JSON.stringify({ ...action, revision: state.revision }),
      }));
      setState(next);
      if (action.action === "add-volunteer") { setLabel(""); setSource(""); setOptedIn(false); }
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }

  function copy(key: string, text: string) {
    void navigator.clipboard.writeText(text).then(() => setCopied(key)).catch(() => setError("Copy is unavailable. Select the draft text to copy it."));
  }

  return <section className="rw rw-overview iq-pilot" aria-label={`${pilot.exercise} research pilot`}>
    <header className="rw-heading"><div><h4><Users size={17} /> {pilot.title}</h4>
      <p>{pilot.intro}</p>
    </div>{summary && <button type="button" className="rw-primary" onClick={onOpen}>Open recruitment plan</button>}</header>
    <div className="rw-summary" aria-label="Pilot progress">
      <div><strong>{state ? `${active.length} / ${pilot.goal}` : "—"}</strong><span>Volunteers opted in</span></div>
      <div><strong>{state ? completed.length : "—"}</strong><span>Finished the walkthrough</span></div>
      <div><strong>{state ? nextStep : "—"}</strong><span>Named a next step</span></div>
    </div>
    {error && <p className="rw-error" role="alert">{error} <button type="button" disabled={busy} onClick={() => { setError(""); setRequest(value => value + 1); }}>Reload</button></p>}
    {!summary && <>
      <div className="iq-sources">
        <article className="rw-source-detail">
          <h4>Find the original conversation</h4>
          <p>{pilot.context}</p>
          <a href={`${products}&view=users#products`}>Open {name} users <ArrowUpRight size={13} /></a>
          <a href={`${products}&view=usage#products`}>Open product feedback <ArrowUpRight size={13} /></a>
        </article>
        <article className="rw-preview">
          <strong>Email invitation · draft</strong><div className="rw-preview-copy">{pilot.invitation}</div>
          <div><button type="button" onClick={() => copy("email", pilot.invitation)}><Clipboard size={14} />{copied === "email" ? "Copied" : "Copy draft"}</button></div>
        </article>
      </div>
      <section className="rw-source-detail">
        <h4>Run the session</h4>
        <ol className="iq-session">{pilot.steps.map(step => <li key={step}>{step}</li>)}</ol>
        {pilot.links.map(({ label, url }) => <a key={url} href={url} target="_blank" rel="noreferrer">{label} <ArrowUpRight size={12} /></a>)}
      </section>
      <section className="rw-editor">
        <h4>Volunteers</h4>
        {state && !volunteers.length && <p>No volunteers are recorded yet.</p>}
        {!state && !error && <p role="status">Reading saved volunteers…</p>}
        {!!volunteers.length && <ul className="iq-volunteers">
          {volunteers.map(person => <li key={person.id}><div><strong>{person.label}</strong><small>{pilot.sources.find(entry => entry.id === person.source)?.label}</small></div>
            <SearchPicker compact label={`Outcome for ${person.label}`} value={person.outcome} disabled={busy}
              options={Object.entries(outcomes).map(([id, label]) => ({ id, label }))}
              onChange={outcome => void save({ action: "record-outcome", id: person.id, outcome })} />
            {person.outcome !== "withdrawn" && <details>
              <summary>Workflow observation{person.friction ? " · Saved" : ""}</summary>
              <form key={person.friction ?? ""} onSubmit={event => {
                event.preventDefault();
                void save({ action: "record-friction", id: person.id, friction: new FormData(event.currentTarget).get("friction") });
              }}>
                <label>What got in the way?<input name="friction" defaultValue={person.friction} maxLength={240}
                  placeholder="Example: The save button was hard to find" /></label>
                <button type="submit" disabled={busy}>Save observation</button>
              </form>
            </details>}
          </li>)}
        </ul>}
        <form className="iq-form" onSubmit={event => { event.preventDefault(); void save({ action: "add-volunteer", label, source, optedIn }); }}>
          <label>Name or alias <input value={label} onChange={event => setLabel(event.target.value)} maxLength={64} autoComplete="off" required /></label>
          <SearchPicker label="How they found the pilot" value={source} onChange={setSource}
            options={pilot.sources.map(item => ({ id: item.id, label: item.label, detail: item.detail }))} />
          <label className="iq-consent"><input type="checkbox" checked={optedIn} onChange={event => setOptedIn(event.target.checked)} required /> This person agreed to try the exercise</label>
          <button type="submit" className="rw-primary" disabled={!state || busy || !label.trim() || !source || !optedIn}>Log volunteer</button>
        </form>
      </section>
    </>}
  </section>;
}
