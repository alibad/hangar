"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarClock, Check, ChevronRight, CircleAlert, LockKeyhole, Undo2, X } from "lucide-react";
import type { ReelAccount, ReelBoard, ReelCard, ReelDecision } from "@/lib/instagram/reels";
import { workspaceResponse } from "@/lib/workspace-response";
import { useReport, type MobileRequest } from "./use-report";

const evening = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const slotLabel = (at: string) => evening.format(new Date(at)) + " Dubai";
const tag = (handle: string | null) => handle ? "@" + handle.replace(/^@/, "") : "";
const reasons = ["Wrong or dated detail", "Weak opening", "Doesn’t look right", "Caption needs work"];
const decided: Record<ReelDecision["state"], string> = {
  scheduled: "Approved", content: "Approved, not posted", changes: "Sent back", attention: "Needs a check",
};

async function send<T>(request: MobileRequest, body: object, signal?: AbortSignal) {
  return workspaceResponse<T>(await request("reel", {
    method: "POST", cache: "no-store", signal, body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", "X-Hangar": "1" },
  }));
}

/** The video arrives in parts over the same private link as everything else, then plays from memory. */
function useClip(request: MobileRequest, { id, hash }: ReelCard) {
  const [url, show] = useState("");
  const [progress, report] = useState(0);
  const [error, fail] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let made = "";
    async function load() {
      const bytes: Uint8Array<ArrayBuffer>[] = [];
      for (let part = 0, parts = 1; part < parts; part++) {
        const reply = await send<{ parts: number; data: string }>(request, { action: "clip", id, hash, part }, controller.signal);
        if (controller.signal.aborted) return;
        parts = reply.parts;
        bytes.push(Uint8Array.from(atob(reply.data), c => c.charCodeAt(0)));
        report((part + 1) / parts);
      }
      if (controller.signal.aborted) return;
      made = URL.createObjectURL(new Blob(bytes, { type: "video/mp4" }));
      show(made);
    }
    show(""); report(0); fail("");
    load().catch(e => { if (!controller.signal.aborted) fail(e instanceof Error ? e.message : "Could not load the video."); });
    return () => { controller.abort(); if (made) URL.revokeObjectURL(made); };
  }, [request, id, hash, attempt]);
  return { url, progress, error, retry: () => retry(n => n + 1) };
}

function Review({ account, reel, request, busy, decide }: {
  account: ReelAccount; reel: ReelCard; request: MobileRequest; busy: boolean; decide: (body: Record<string, unknown>, done: string) => void;
}) {
  const clip = useClip(request, reel);
  const [step, go] = useState<"" | "approve" | "back">("");
  const [note, write] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (step) panel.current?.scrollIntoView({ block: "end" }); }, [step]);
  const base = { host: account.host, id: reel.id, revision: reel.revision, profileRevision: account.profileRevision };
  const unavailable = !clip.url || busy || (!account.blocker && !account.slot);
  return <section className="hr-review" aria-label={reel.hook}>
    <div className="hr-video">
      {clip.url ? <video src={clip.url} controls playsInline preload="auto" aria-label={reel.hook} />
        : clip.error ? <div role="alert"><CircleAlert size={20} /><p>{clip.error}</p><button className="hm-back" onClick={clip.retry}>Try again</button></div>
        : <div role="status"><p>Loading video · {Math.round(clip.progress * 100)}%</p><progress max={1} value={clip.progress} aria-label="Video loaded" /></div>}
    </div>
    {reel.series && <small>{reel.series}</small>}
    <h2>{reel.hook}</h2>
    <p className="hr-caption">{reel.caption}</p>
    <p className="hr-where">{account.blocker
      ? <><LockKeyhole size={16} /><span>{account.blocker} You can approve the content now. Nothing will be posted.</span></>
      : account.slot ? <><CalendarClock size={16} /><span>If you approve, this posts to <b>{tag(account.handle)}</b> on {slotLabel(account.slot)}.</span></>
      : <><CalendarClock size={16} /><span>The next four weeks are full for {tag(account.handle)}.</span></>}</p>
    {step === "" && <div className="hr-actions">
      <button disabled={busy} onClick={() => go("back")}><X size={18} />Not approved</button>
      <button className="is-main" disabled={unavailable} onClick={() => go("approve")}><Check size={18} />Approve</button>
    </div>}
    {step === "approve" && <div className="hm-panel hr-confirm" ref={panel} role="group" aria-label="Confirm approval">
      <strong>{account.blocker ? "Approve the content only?" : "Post this publicly?"}</strong>
      <p>{account.blocker ? "This saves your approval. You’ll be asked again before anything is posted."
        : `It goes to ${tag(account.handle)} on ${slotLabel(account.slot!)}. You can undo this here until ${account.check ? "it is handed to Instagram, " + slotLabel(account.check) : "it is posted"}.`}</p>
      <div className="hr-actions">
        <button disabled={busy} onClick={() => go("")}>Back</button>
        <button className="is-main" disabled={unavailable} onClick={() => account.blocker
          ? decide({ ...base, action: "content", hash: reel.hash }, "Content approved. Nothing will be posted yet.")
          : decide({ ...base, action: "schedule", hash: reel.hash, handle: account.handle, when: account.slot }, "Approved for " + slotLabel(account.slot!) + ".")}>
          {busy ? "Saving…" : account.blocker ? "Approve content" : "Yes, post it"}</button>
      </div>
    </div>}
    {step === "back" && <div className="hm-panel hr-confirm" ref={panel} role="group" aria-label="What should change">
      <strong>What should change?</strong>
      <div className="hr-reasons">{reasons.map(r => <button key={r} aria-pressed={note === r} onClick={() => write(r)}>{r}</button>)}</div>
      <textarea aria-label="Note" rows={3} maxLength={1000} placeholder="Add a note, or leave it blank" value={note} onChange={e => write(e.target.value)} />
      <div className="hr-actions">
        <button disabled={busy} onClick={() => go("")}>Back</button>
        <button className="is-main" disabled={busy} onClick={() => decide({ ...base, action: "send-back", text: note.trim() || "Not approved" }, "Sent back. It won’t be posted.")}>
          {busy ? "Saving…" : "Send back"}</button>
      </div>
    </div>}
  </section>;
}

function Decided({ account, busy, decide }: { account: ReelAccount; busy: boolean; decide: (body: Record<string, unknown>, done: string) => void }) {
  if (!account.decided.length) return null;
  return <><h2>Decided</h2><div className="hm-list">{account.decided.map(d => <div className="hm-row" key={d.id}>
    <span className="hm-center"><span className={"hm-meta" + (d.state === "attention" ? " hm-warn" : "")}>{decided[d.state]}{d.when && " · " + slotLabel(d.when)}</span>
      <b>{d.hook}</b>{d.detail && <span className="hm-caption">{d.detail}</span>}</span>
    {d.undo && <button className="hr-undo" disabled={busy} aria-label={"Undo: " + d.hook} onClick={() => decide({
      action: "undo", op: d.undo, host: account.host, id: d.id, revision: d.revision, profileRevision: account.profileRevision,
    }, "Back in your review list.")}><Undo2 size={16} />Undo</button>}
  </div>)}</div></>;
}

export default function Reels({ request, emblem }: { request: MobileRequest; emblem: (host: string, name: string) => React.ReactNode }) {
  const { data, error, refresh } = useReport<ReelBoard>("reels", 60000, request);
  const [host, open] = useState("");
  const [skipped, skip] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const [note, say] = useState<{ text: string; bad?: boolean }>({ text: "" });
  const top = useRef<HTMLDivElement>(null);
  const account = data?.accounts.find(a => a.host === host);

  async function decide(body: Record<string, unknown>, done: string) {
    if (busy) return;
    wait(true); say({ text: "" });
    try { await send(request, body); say({ text: done }); }
    catch (e) { say({ text: e instanceof Error ? e.message : "Check Hangar on your computer before trying again.", bad: true }); }
    await refresh(true);
    wait(false);
    top.current?.scrollIntoView({ block: "start" });
  }
  const choose = (next: string) => { open(next); skip([]); say({ text: "" }); window.scrollTo(0, 0); };

  if (!data) return error ? <p className="hm-empty">{error} <button className="hm-back" onClick={() => void refresh(true)}>Retry</button></p>
    : <div role="status" className="hm-loading"><p>Reading Reels…</p></div>;
  const status = <div ref={top}>{note.text && <p role={note.bad ? "alert" : "status"} className={note.bad ? "hm-alert" : "hm-note hm-on"}>{note.text}</p>}
    {error && <p role="alert" className="hm-alert">{error}</p>}</div>;

  if (account) {
    const reel = account.next.find(r => !skipped.includes(r.id)) ?? account.next[0];
    return <div className="hr">
      <button className="hm-back" onClick={() => choose("")}><ArrowLeft size={17} />All accounts</button>
      {status}
      <div className="hm-site">{emblem(account.host, account.name)}<div><strong>{account.name}</strong>
        <small>{[tag(account.handle) || "No Instagram account yet", account.waiting + " to review"].join(" · ")}</small></div></div>
      {reel ? <>
        <Review key={reel.id + reel.revision} account={account} reel={reel} request={request} busy={busy} decide={decide} />
        {account.next.length > 1 && <button className="hm-more" disabled={busy} onClick={() => {
          skip(ids => account.next.every(r => r.id === reel.id || ids.includes(r.id)) ? [] : [...ids, reel.id]);
          top.current?.scrollIntoView({ block: "start" });
        }}>Skip for now</button>}
      </> : <p className="hm-empty">Nothing left to review here.</p>}
      <Decided account={account} busy={busy} decide={decide} />
    </div>;
  }
  const groups = [["Ready to post", data.accounts.filter(a => !a.blocker)], ["Not connected yet", data.accounts.filter(a => a.blocker)]] as const;
  return <div className="hr">
    {status}
    <p className="hm-note">Nothing is posted until you approve it here or on your computer.</p>
    {groups.map(([title, accounts]) => !!accounts.length && <section key={title}>
      <h2>{title} <small>{accounts.length}</small></h2>
      <div className="hm-list">{accounts.map(a => {
        const lined = a.decided.filter(d => d.state === "scheduled").length;
        return <button className={"hm-row" + (!a.blocker && a.waiting && !lined ? " is-review" : "")} key={a.host} onClick={() => choose(a.host)}>
          {emblem(a.host, a.name)}
          <span className="hm-center"><b>{a.name}</b><span className="hm-caption">
            {[tag(a.handle), a.waiting + " to review", lined ? lined + " approved" : "", a.live ? a.live + " posted" : ""].filter(Boolean).join(" · ")}</span></span>
          <ChevronRight size={17} aria-hidden="true" />
        </button>;
      })}</div>
    </section>)}
    {!data.accounts.length && <p className="hm-empty">No finished Reels to review.</p>}
  </div>;
}
