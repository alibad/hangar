"use client";

import { useState } from "react";
import { ArrowRight, BellRing, CircleAlert, Clapperboard, Clock3, Radio, Square } from "lucide-react";
import { HandoffReview } from "@/components/claude-handoff";
import { active, agents, attention, type Activity, type Agent, type MobileProduct } from "@/lib/mobile";
import type { MobileRequest } from "./use-report";
import { Composer } from "./composer";
import { Find, Rows, State, WorkMark, match, time } from "./marks";
import { Confirm, Segments, Sheet, useCall } from "./ui";

export function Home({ rows, products, reels, onOpen, onReels, notice }: {
  rows: Activity[]; products?: MobileProduct[]; reels: number; onOpen: (id: string) => void; onReels: () => void; notice?: React.ReactNode;
}) {
  const [agent, pick] = useState<Agent | "all">("all");
  const [query, search] = useState("");
  const [limit, more] = useState(8);
  const shown = rows.filter(r => (agent === "all" || r.agent === agent) && match(query, r.title, r.project, r.summary, ...r.repos));
  const needed = shown.filter(attention).sort((a, b) => Number(!!b.transfer) - Number(!!a.transfer));
  const moving = shown.filter(r => active(r) && !attention(r));
  const past = shown.filter(r => !attention(r) && !active(r));
  return <>
    {notice}
    {!!reels && !query && <button type="button" className="hx-card is-link" onClick={onReels}>
      <span className="hx-tile is-reels"><Clapperboard /></span><span><b>{reels} {reels === 1 ? "Reel" : "Reels"} to review</b><small>Watch, then line up or send back</small></span><ArrowRight size={18} /></button>}
    {!!needed.length && <><h2><CircleAlert size={16} />Needs you <small>{needed.length}</small></h2><Rows products={products} rows={needed} onOpen={onOpen} /></>}
    {!!moving.length && <><h2><Radio size={17} />Working now <small>{moving.length}</small></h2><Rows products={products} rows={moving} onOpen={onOpen} /></>}
    <h2><Clock3 size={16} />Recent</h2>
    <Find value={query} set={q => { search(q); more(8); }} label="Search recent work" />
    <Segments label="Filter by agent" value={agent} onChange={a => { pick(a); more(8); }}
      options={[{ id: "all", label: "All" }, { id: "codex", label: "Codex" }, { id: "claude", label: "Claude" }, { id: "antigravity", label: "Antigravity" }]} />
    {past.length ? <Rows products={products} rows={past.slice(0, limit)} onOpen={onOpen} /> : <p className="hm-empty">{query || agent !== "all" ? "Nothing matches." : "Nothing recent. Tap + to start a task."}</p>}
    {limit < past.length && <button className="hm-more" onClick={() => more(n => n + 12)}>Show more</button>}
  </>;
}

export function AlertsNotice({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }) {
  return <section className="hx-card is-notice"><span className="hx-tile"><BellRing /></span>
    <span><b>Know when an agent needs you</b><small>Turn on alerts for this phone.</small></span>
    <span className="hx-pair"><button className="hx-button" onClick={onDismiss}>Not now</button><button className="hx-button is-main" onClick={onOpen}>Set up alerts</button></span></section>;
}

export function Detail({ item, products, request, stale, waiting, onClose, onJob, refresh }: {
  item?: Activity; products?: MobileProduct[]; request: MobileRequest; stale: boolean; waiting: boolean;
  onClose: () => void; onJob: (id: string) => void; refresh: () => void;
}) {
  const call = useCall();
  const [stopping, stop] = useState(false);
  const running = !!item && active(item);
  const job = item?.id.startsWith("job:") ? item.id.slice(4) : "";
  const replies = !!item && /^(job|codex|claude):/.test(item.id) && !running && !item.transfer && !item.continued && !["needs folder", "handed off"].includes(item.state);
  return <Sheet full title={item ? agents[item.agent] : "Task"} sub={item?.project} onClose={onClose}
    action={job && running && item?.state !== "stopping" ? <button className="hx-chip is-danger" onClick={() => stop(true)}><Square size={12} fill="currentColor" />Stop</button> : undefined}
    footer={replies ? <Composer pictures disabled={stale} placeholder={`Reply to ${agents[item.agent]}`}
      send={async (prompt, images) => { const { id } = await call<{ id: string }>("reply", { row: item.id, prompt, ...(images.length ? { images } : {}) }); onJob(id); }}
      note={stale ? "Reconnecting…" : undefined} /> : undefined}>
    {item ? <article>
      <div className="hm-agent"><WorkMark row={item} products={products} /><State row={item} /><small>{time(item.at)}</small></div>
      <h1>{item.title}</h1>
      {item.transfer && <HandoffReview key={item.origin || item.id} source={item.transfer} mobile request={request} blocked={stale || !!item.blocked} onJob={onJob} />}
      {item.continued && <button className="hx-button" onClick={() => onJob(item.continued!)}>View Codex task <ArrowRight size={16} /></button>}
      {item.state === "needs input" && <p className="hx-callout"><CircleAlert size={17} />{running ? "It is waiting for an answer in its own window on your Mac." : "It is waiting for you. Reply below to continue."}</p>}
      {item.summary && item.summary !== item.title && <p className="hx-text">{item.summary}</p>}
      {!!item.events.length && <><h2>{running ? "Happening now" : "Latest updates"}</h2><ol>{item.events.map((e, i) =>
        <li key={i}><small>{time(e.at)}</small>{e.tool && <b>{e.tool}</b>}{e.message && <p>{e.message}</p>}</li>)}</ol></>}
      {item.agent === "antigravity" && <p className="hm-note">Antigravity only shares a summary. Continue in its app.</p>}
      {running && !job && <p className="hm-note">Started on your Mac. You can reply here once it finishes.</p>}
    </article> : <p className="hx-text" role="status">{waiting ? "Started. The first update appears here in a few seconds…" : "This task is no longer in recent work."}</p>}
    {stopping && item && <Confirm danger title="Stop this task?" text="The agent stops where it is. Files it already changed stay changed." action="Stop task"
      onClose={() => stop(false)} onYes={async () => { await call("job", { id: job, action: "stop" }); refresh(); }} />}
  </Sheet>;
}
