"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, Check, Copy, Mail, Plus } from "lucide-react";
import { campaignLink } from "@/lib/product-distribution-shared";
import { SearchPicker } from "@/components/ui/search-picker";
import { BufferHandoff } from "./buffer-handoff";
import {
  campaignActive, campaignCopy, campaignReach, campaignStage, channels, decisions, feedbackProposal, usesBuffer,
  type AudienceRead, type Campaign, type CampaignCommand, type CampaignPlan, type CampaignResponse,
} from "@/lib/distribution-campaign-shared";

type Run = (command: CampaignCommand) => Promise<boolean>;
type ActionResponse = { campaign?: Campaign; draft?: string; error?: string };
const count = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function CopyText({ text, label }: { text: string; label: string }) {
  const [result, setResult] = useState("");
  return <button className="pr-more" type="button" onClick={() => {
    void navigator.clipboard.writeText(text).then(() => setResult("Copied")).catch(() => setResult("Select and copy the text"));
  }}>
    {result === "Copied" ? <Check size={14} /> : <Copy size={14} />}{result || label}
  </button>;
}

function PlanEditor({ initial, source, busy, onSave }: {
  initial: CampaignPlan; source?: Campaign["source"]; busy: boolean; onSave: (plan: CampaignPlan) => Promise<boolean>;
}) {
  const [plan, setPlan] = useState(initial);
  const [tags, setTags] = useState({ source: "", medium: "", campaign: "" });
  const [tagError, setTagError] = useState("");
  const change = (key: keyof CampaignPlan, value: string) => setPlan((previous) => ({ ...previous, [key]: value }));
  function tagUrl() {
    try {
      const url = campaignLink(plan.url, tags);
      if (!url || !url.startsWith("https://")) throw new Error();
      change("url", url);
      setTagError("");
    } catch {
      setTagError("Enter a public HTTPS link, source, medium and campaign.");
    }
  }
  return <form className="pr-campaign-form" onSubmit={(event) => { event.preventDefault(); void onSave(plan); }}>
    <div className="pr-campaign-columns">
      <label>Campaign name<input required maxLength={140} value={plan.title} onChange={(event) => change("title", event.target.value)} /></label>
      <SearchPicker label="Channel" disabled={!!source} value={plan.channel}
        options={channels.map((channel) => ({ id: channel, label: channel }))}
        onChange={(channel) => change("channel", channel)} />
      <label>Audience<input required readOnly={!!source} maxLength={300} value={plan.audience} onChange={(event) => change("audience", event.target.value)} /></label>
      <label>Outcome to measure<input required maxLength={180} value={plan.goal} onChange={(event) => change("goal", event.target.value)} /></label>
    </div>
    <label>Destination link<input type="url" required maxLength={1200} value={plan.url} onChange={(event) => change("url", event.target.value)} /></label>
    {!source && <details>
      <summary>Tag a website link</summary>
      <div className="pr-distribution-fields">
        {(["source", "medium", "campaign"] as const).map((field) => <label key={field}>{field}
          <input maxLength={80} value={tags[field]} onChange={(event) => setTags({ ...tags, [field]: event.target.value })} />
        </label>)}
      </div>
      <button type="button" className="pr-more" onClick={tagUrl}>Apply campaign tags</button>
      {tagError && <p role="alert">{tagError}</p>}
    </details>}
    {plan.channel === "Email" && <label>Subject<input required maxLength={160} value={plan.subject} onChange={(event) => change("subject", event.target.value)} /></label>}
    <label>Message<textarea rows={6} maxLength={plan.channel === "Email" ? 4000 : 8000} required value={plan.message} onChange={(event) => change("message", event.target.value)} /></label>
    <p>Use {"{{link}}"} to place the destination in the message. Otherwise Hangar adds it at the end.</p>
    <details><summary>Preview current edits</summary><div className="pr-campaign-preview">{campaignCopy(plan)}</div></details>
    <button className="pr-more pr-campaign-primary" disabled={busy}>Save draft</button>
  </form>;
}

function FeedbackForm({ contactId, busy, run, onDone }: { contactId?: string; busy: boolean; run: Run; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState(false);
  return <form className="pr-campaign-form" onSubmit={(event) => {
    event.preventDefault();
    void run({ action: "feedback", text: note, contactId, outcome }).then((saved) => {
      if (saved) onDone();
    });
  }}>
    <label>Feedback summary<textarea rows={3} required maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Summarize the behavior without personal details" /></label>
    <label className="pr-campaign-check"><input type="checkbox" checked={outcome} onChange={(event) => setOutcome(event.target.checked)} />This feedback shows the campaign outcome</label>
    <button className="pr-more pr-campaign-primary" disabled={busy}>Save feedback</button>
  </form>;
}

function Cohort({ campaign, audience, busy, run, draft }: {
  campaign: Campaign; audience?: AudienceRead; busy: boolean; run: Run; draft: { contact: string; url: string } | null;
}) {
  const [feedbackFor, setFeedbackFor] = useState<string | null>(null);
  const active = campaignActive(campaign);
  return <section className="pr-campaign-section" aria-label="Waitlist recipients">
    <h5>{audience?.status === "ready" ? `${audience.contacts.length} iPhone beta requests` : "iPhone beta requests"}</h5>
    <p>Source: Stack Quest’s retired website form. Check direct TestFlight invite history before contacting a recipient.</p>
    {audience?.message && <p role="status">{audience.message}</p>}
    <ul className="pr-campaign-audience">
      {audience?.contacts.map((contact, index) => {
        const state = campaign.contacts[contact.id] ?? "pending";
        const replied = campaign.feedback.some((entry) => entry.contactId === contact.id);
        const display = replied ? "Feedback logged" : state === "pending" ? "Pending" : state === "sent" ? "Sent" : "Skipped";
        return <li key={contact.id}>
          <div className="pr-campaign-recipient">
            <div><strong>{index + 1}. {contact.label}</strong>
              <p>{[contact.requestedAt ? date.format(new Date(contact.requestedAt)) : null, contact.priorMail ? "Earlier app mail on file" : contact.priorMail === null ? "App mail history unavailable" : null].filter(Boolean).join(" · ")}</p>
            </div>
            <small className="pr-campaign-status">{display}</small>
            {active && <div className="pr-campaign-actions">
              {state === "pending" && <>
                <button type="button" className="pr-more" disabled={busy} onClick={() => void run({ action: "draft", contactId: contact.id })}><Mail size={14} />Prepare email</button>
                <button type="button" className="pr-more" disabled={busy} onClick={() => void run({ action: "contact", contactId: contact.id, state: "sent" })}>Log sent</button>
                <button type="button" className="pr-more" disabled={busy} onClick={() => void run({ action: "contact", contactId: contact.id, state: "skipped" })}>Skip</button>
              </>}
              {state === "sent" && !replied && <button type="button" className="pr-more" onClick={() => setFeedbackFor(feedbackFor === contact.id ? null : contact.id)}>Log reply</button>}
              {state !== "pending" && !replied && <button type="button" className="pr-more" disabled={busy} onClick={() => void run({ action: "contact", contactId: contact.id, state: "pending" })}>Undo status</button>}
            </div>}
          </div>
          {draft?.contact === contact.id && state === "pending" && <p><a className="pr-more" href={draft.url}>Open in mail app <ArrowUpRight size={14} /></a> Send from your mail app, then log it here.</p>}
          {feedbackFor === contact.id && state === "sent" && !replied && <FeedbackForm contactId={contact.id} busy={busy} run={run} onDone={() => setFeedbackFor(null)} />}
        </li>;
      })}
    </ul>
  </section>;
}

function CampaignReview({ campaign, busy, run }: { campaign: Campaign; busy: boolean; run: Run }) {
  const [decision, setDecision] = useState<typeof decisions[number]>("Continue");
  const [evidence, setEvidence] = useState("");
  return <section className="pr-campaign-section" aria-label="Campaign review">
    <h5>Weekly decision</h5>
    {campaign.review && <div><strong>{campaign.review.decision}</strong><p>{campaign.review.evidence}</p></div>}
    {!!campaign.previousReviews?.length && <details><summary>Past decisions</summary>
      <ul>{[...campaign.previousReviews].reverse().map((entry) => <li key={entry.at}><strong>{entry.decision}</strong> · {date.format(new Date(entry.at))}<p>{entry.evidence}</p></li>)}</ul>
    </details>}
    {campaignActive(campaign) && <form className="pr-campaign-form" onSubmit={(event) => {
      event.preventDefault();
      void run({ action: "review", decision, evidence }).then((saved) => { if (saved) setEvidence(""); });
    }}>
      <SearchPicker label="Decision" value={decision}
        options={decisions.map((option) => ({ id: option, label: option }))}
        onChange={(option) => setDecision(option as typeof decisions[number])} />
      <label>Evidence and next action<textarea rows={3} required maxLength={1000} value={evidence} onChange={(event) => setEvidence(event.target.value)} /></label>
      <button className="pr-more pr-campaign-primary" disabled={busy}>Save review</button>
    </form>}
  </section>;
}

function ManualActivity({ campaign, busy, run }: { campaign: Campaign; busy: boolean; run: Run }) {
  const [reached, setReached] = useState(String(campaign.reached));
  const [adding, setAdding] = useState(false);
  function saveReach(event: FormEvent) {
    event.preventDefault();
    void run({ action: "reach", count: Number(reached) });
  }
  return <>
    <form className="pr-campaign-actions" onSubmit={saveReach}>
      <label>People reached<input type="number" min="0" max="1000000000" required value={reached} onChange={(event) => setReached(event.target.value)} /></label>
      <button className="pr-more" disabled={busy}>Record reach</button>
    </form>
    {adding ? <FeedbackForm busy={busy} run={run} onDone={() => setAdding(false)} /> : <button className="pr-more" type="button" onClick={() => setAdding(true)}>Log feedback</button>}
  </>;
}

export default function CampaignWorkspace({ host, landing, audience: suggestedAudience, repo, experiment, goal, onTools }: {
  host: string; landing: string; audience?: string; repo?: string; experiment?: string; goal?: string; onTools: () => void;
}) {
  const [data, setData] = useState<CampaignResponse | null>(null);
  const [id, setId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [section, setSection] = useState<"message" | "people" | "results" | null>(null);
  const [draft, setDraft] = useState<{ contact: string; url: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const endpoint = `/api/products/campaigns?host=${encodeURIComponent(host)}`;
  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    try {
      const response = await fetch(`${endpoint}&audience=1`, { cache: "no-store", signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setData(result);
    } catch (cause) {
      if (!signal?.aborted) setError((cause as Error).message || "Unable to load campaigns.");
    }
  }, [endpoint]);
  useEffect(() => {
    const request = new AbortController();
    void load(request.signal);
    return () => request.abort();
  }, [load]);

  const campaign = data?.campaigns.find((entry) => entry.id === id) ?? data?.campaigns[0];
  function updateCampaign(updated: Campaign, created = false) {
    setData((previous) => {
      const current = previous?.campaigns ?? [];
      return { ...previous, campaigns: created ? [updated, ...current] : current.map((entry) => entry.id === updated.id ? updated : entry) };
    });
    setId(updated.id);
    setEditing(false);
    setCreating(false);
  }
  const run: Run = async (command) => {
    setPending(true);
    setError("");
    setDraft(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json", "x-hangar": "1" },
        body: JSON.stringify({ id: campaign?.id, revision: campaign?.revision, ...command }),
      });
      const result: ActionResponse = await response.json();
      if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
      if (result.draft && command.action === "draft") setDraft({ contact: command.contactId, url: result.draft });
      if (result.campaign) updateCampaign(result.campaign, command.action === "create");
      if (command.action === "approve" && result.campaign?.source) setSection("people");
      return true;
    } catch (cause) {
      setError((cause as Error).message || "Unable to update this campaign.");
      return false;
    } finally {
      setPending(false);
    }
  };
  const active = campaign && campaignActive(campaign);
  const proposed = repo && /^[\w.-]+\/[\w.-]+$/.test(repo) ? `https://github.com/${repo}/issues/new` : null;
  const recipients = data?.audience?.status === "ready" ? data.audience.contacts.length : null;
  const primary = !campaign?.approvedAt ? (campaign?.plan.channel === "Email" ? "Review email" : "Review draft")
    : active && campaign.source ? "Open recipient list"
    : active ? (usesBuffer(campaign.plan.channel) ? "Open publishing draft" : "Open approved message")
    : "View results";
  const nextSection = !campaign?.approvedAt ? "message" : active && campaign.source ? "people" : active ? "message" : "results";
  function toggle(target: typeof nextSection) {
    setSection((previous) => previous === target ? null : target);
    setEditing(false);
    setDraft(null);
  }

  return <section className="pr-distribution-panel pr-campaign pr-week" aria-label="Outreach drafts">
    <div className="pr-campaign-header">
      <div><h4>{creating ? "New outreach draft" : "Outreach drafts"}</h4>
        <p>Save a message, who it’s for, where to share it, and what you’ll learn.</p></div>
      {data && <button type="button" className="pr-more" disabled={pending} onClick={() => {
        setCreating(!creating); setEditing(false); setDraft(null); setSection(null);
      }}><Plus size={15} />{creating ? "Cancel" : "New draft"}</button>}
    </div>
    {error && <div role="alert" className="pr-error">{error} <button type="button" className="pr-more" disabled={pending} onClick={() => void load()}>Reload</button></div>}
    {!data && !error && <p role="status">Reading campaigns…</p>}
    {creating ? <PlanEditor key="new" initial={{
      title: "", audience: suggestedAudience ?? "", channel: "Direct outreach", goal: goal && goal.length <= 180 ? goal : "", subject: "", message: "", url: landing,
    }} busy={pending} onSave={(plan) => run({ action: "create", plan })} /> : campaign ? <>
      {data && data.campaigns.length > 1 && <SearchPicker label="Outreach draft" value={campaign.id} disabled={pending}
        options={data.campaigns.map((entry) => ({ id: entry.id, label: entry.plan.title,
          detail: `${entry.plan.channel} · ${campaignStage(entry)}`, keywords: entry.plan.audience }))}
        onChange={(next) => { setId(next); setEditing(false); setDraft(null); setSection(null); }} />}
      <div className="pr-week-title">
        <h5>{campaign.plan.title}</h5>
        <span className="pr-campaign-status">{campaignStage(campaign)}</span>
      </div>
      <dl className="pr-week-facts">
        <div><dt>Who</dt><dd>{campaign.source && recipients !== null ? `${recipients} people who requested iPhone beta access` : campaign.plan.audience}</dd></div>
        <div><dt>Where</dt><dd>{campaign.plan.channel}</dd></div>
        <div><dt>What to measure</dt><dd>{campaign.plan.goal}</dd></div>
      </dl>
      <div className="pr-campaign-actions">
        <button type="button" className="pr-campaign-primary pr-more" aria-expanded={section === nextSection} onClick={() => toggle(nextSection)}>{primary}</button>
        {nextSection !== "message" && <button type="button" className="pr-more" aria-expanded={section === "message"} onClick={() => toggle("message")}>View message</button>}
        {campaign.source && nextSection !== "people" && <button type="button" className="pr-more" aria-expanded={section === "people"} onClick={() => toggle("people")}>See recipients</button>}
        {nextSection !== "results" && <button type="button" className="pr-more" aria-expanded={section === "results"} onClick={() => toggle("results")}>Outreach results</button>}
      </div>
      {section === "message" && <section className="pr-campaign-section" aria-label="Campaign message">
        {editing ? <PlanEditor key={campaign.id} initial={campaign.plan} source={campaign.source} busy={pending}
          onSave={(plan) => run({ action: "save", plan })} /> : <>
          <h5>{campaign.plan.subject || "Message"}</h5>
          <div className="pr-campaign-preview">{campaignCopy(campaign.plan)}</div>
          <a className="pr-more" href={campaign.plan.url} target="_blank" rel="noreferrer">Open destination <ArrowUpRight size={14} /></a>
          <div className="pr-campaign-actions">
            {!campaign.approvedAt ? <>
              <button type="button" className="pr-more pr-campaign-primary" disabled={pending} onClick={() => void run({ action: "approve" })}>Approve draft</button>
              <button type="button" className="pr-more" disabled={pending} onClick={() => setEditing(true)}>Edit draft</button>
              <p>Approval prepares the copy for handoff.</p>
            </> : active && <>
              <CopyText key={campaign.id} text={[campaign.plan.subject, campaignCopy(campaign.plan)].filter(Boolean).join("\n\n")} label="Copy approved message" />
              {!campaign.review && !campaign.bufferIdea && !campaignReach(campaign) && !campaign.feedback.length &&
                <button type="button" className="pr-more" disabled={pending} onClick={() => void run({ action: "reopen" })}>Reopen draft</button>}
            </>}
          </div>
          {active && usesBuffer(campaign.plan.channel) && <BufferHandoff campaign={campaign} onSaved={updateCampaign} onTools={onTools} />}
        </>}
      </section>}
      {section === "people" && campaign.source && <Cohort key={`recipients:${campaign.id}`} campaign={campaign}
        audience={data?.audience} busy={pending} draft={draft} run={run} />}
      {section === "results" && <section className="pr-campaign-section" aria-label="Campaign results">
        <dl className="pr-campaign-metrics">
          <div><dt>{campaign.source ? "Emails sent" : "People reached"}</dt><dd>{count.format(campaignReach(campaign))}</dd></div>
          <div><dt>{campaign.source ? "Replies" : "Feedback"}</dt><dd>{count.format(campaign.feedback.length)}</dd></div>
          <div><dt>Replies that met the goal</dt><dd>{count.format(campaign.feedback.filter((entry) => entry.outcome).length)}</dd></div>
        </dl>
        {active && !campaign.source && <ManualActivity key={`manual-activity:${campaign.id}`} campaign={campaign} busy={pending} run={run} />}
        {!!campaign.feedback.length && <section aria-label="Feedback and change proposals">
          <h5>Feedback and change proposals</h5>
          {campaign.feedback.map((note) => <details key={note.id}>
            <summary>{note.text.split("\n")[0].slice(0, 100)}</summary>
            <div className="pr-campaign-preview">{feedbackProposal(campaign, note)}</div>
            <div className="pr-campaign-actions">
              <CopyText text={feedbackProposal(campaign, note)} label="Copy issue draft" />
              {proposed && <a className="pr-more" href={proposed} target="_blank" rel="noreferrer">Open issue editor <ArrowUpRight size={14} /></a>}
            </div>
          </details>)}
        </section>}
        {campaign.approvedAt && <CampaignReview key={`review:${campaign.id}`} campaign={campaign} busy={pending} run={run} />}
      </section>}
    </> : data && <p>{experiment ?? "Choose one audience and what you want them to do, then save a draft."}</p>}
  </section>;
}
