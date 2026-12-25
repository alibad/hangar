"use client";

import { useState } from "react";
import { ArrowUpRight, CalendarCheck, Eye, Film, Mail, Send, Undo2 } from "lucide-react";
import { ProductEmblem } from "@/components/products/product-surface";
import { SearchPicker } from "@/components/ui/search-picker";
import type { MobileRequest } from "@/app/mobile/use-report";
import type { Studio } from "@/lib/instagram/store";
import Picks from "./instagram-picks";

const request: MobileRequest = (_, init) => fetch("/api/mobile/reels", init);
const moment = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", weekday: "short", hour: "numeric", minute: "2-digit", hour12: true });
const at = (iso?: string) => iso ? moment.format(new Date(iso)).replace(/ ([ap]m)$/, (_, m: string) => " " + m.toUpperCase()) : "";
const often = [["day", "Every morning"], ["week", "Mondays"], ["off", "Off"]] as const;

/** Everything in the daily run, in order, with what each step last did. */
function Run({ data, run }: { data: Studio; run: (op: string, args?: Record<string, unknown>) => Promise<boolean> }) {
  const [sent, say] = useState("");
  const { mail } = data;
  const releases = data.stories.flatMap(p => p.release ? [p.release] : []);
  const lined = releases.filter(r => ["queued", "sending", "scheduled"].includes(r.status) && r.mode !== "content");
  const next = lined.map(r => r.when ?? "").filter(Boolean).sort()[0];
  const steps = [
    { icon: Film, time: "6:15 AM", name: "Prepare videos", last: data.maintenance ? `${at(data.maintenance)}${data.maintenanceErrors ? ` · ${data.maintenanceErrors} problems` : ""}` : "Not run yet", bad: !!data.maintenanceErrors },
    { icon: Mail, time: "9:00 AM", name: "Email you", last: !mail ? "Not set up" : mail.every === "off" ? "Off" : !mail.log ? "Nothing sent yet"
      : mail.log.status === "sent" ? "Sent " + at(mail.log.at) : mail.log.status === "sending" ? "Sending" : mail.log.detail ?? "", bad: mail?.log?.status === "failed" },
    { icon: CalendarCheck, time: "8:00 AM next day", name: "Hand picks to Instagram", last: lined.length ? `${lined.length} lined up` : "Nothing lined up", bad: false },
    { icon: Send, time: "7:00 PM", name: "Posted", last: next ? "Next " + at(next) : "Nothing due", bad: false },
  ];
  return <section className="it-run" aria-label="Daily schedule">
    <ol>{steps.map(({ icon: Icon, ...s }) => <li key={s.name} className={s.bad ? "is-bad" : ""}><Icon size={18} aria-hidden="true" /><div><small>{s.time}</small><b>{s.name}</b><small>{s.last}</small></div></li>)}</ol>
    {mail && <div className="it-mail"><span>Review email to <b>{mail.to}</b></span>
      <div role="group" aria-label="How often the email comes">{often.map(([id, label]) => <button key={id} aria-pressed={mail.every === id} onClick={() => void run("mail-every", { every: id })}>{label}</button>)}</div>
      <a href="/api/products/instagram?mail=preview" target="_blank" rel="noreferrer"><Eye size={15} />Preview</a>
      <button onClick={async () => { say(""); if (await run("mail-send", { mode: "now" })) say("Sent. Check your inbox."); }}><Send size={15} />Send one now</button>
      {sent && <span role="status">{sent}</span>}</div>}
  </section>;
}

/** Apps Hangar makes no posts for: the ones that help make videos, and the ones taken out. Each can come back. */
function Aside({ data, run }: { data: Studio; run: (op: string, args?: Record<string, unknown>) => Promise<boolean> }) {
  const all = data.aside ?? [], posting = data.brands.filter(b => data.review?.some(r => r.host === b.id));
  const nameOf = (id?: string) => data.brands.find(b => b.id === id)?.name ?? id;
  const groups = [
    { title: "Content tools", note: "They help make the videos. Nothing is posted for them.", apps: all.filter(a => a.as === "tool") },
    { title: "Not posted for", note: "Left out of the email, Picks and the accounts to create.", apps: all.filter(a => a.as !== "tool") },
  ];
  return <section className="it-aside" aria-label="Apps off the posting list">
    {groups.map(({ title, note, apps }) => apps.length > 0 && <div key={title}>
      <h4>{title}</h4><small>{note}</small>
      <ul>{apps.map(a => <li key={a.id}>
        <ProductEmblem name={a.name} sources={a.image ? [a.image] : []} />
        <div><b>{a.name}</b><small>{a.as === "merged" ? "Now part of " + nameOf(a.into) : a.bio}</small></div>
        {a.link && <a href={a.link} target="_blank" rel="noreferrer" aria-label={"Open " + a.name}><ArrowUpRight size={16} />Open</a>}
        {a.as !== "merged" && <button onClick={() => void run("aside", { host: a.id, as: "on" })} aria-label={"Bring back " + a.name}><Undo2 size={15} />Bring back</button>}
      </li>)}</ul>
    </div>)}
    <div className="it-out"><span>Take another app out</span>
      <SearchPicker label="App to take out" compact value="" placeholder="Choose an app" options={posting.map(b => ({ id: b.id, label: b.name, detail: b.id.replace(/^product:/, ""), image: b.image }))}
        onChange={host => { if (host) void run("aside", { host, as: "off" }); }} /></div>
  </section>;
}

export default function InstagramToday({ data, run }: { data: Studio; run: (op: string, args?: Record<string, unknown>) => Promise<boolean> }) {
  return <div className="it">
    <Run data={data} run={run} />
    <Picks request={request} onSaved={() => void run("read")} emblem={(host, name) => {
      const image = data.brands.find(b => b.id === host)?.image;
      return <ProductEmblem name={name} sources={image ? [image] : []} />;
    }} />
    <Aside data={data} run={run} />
  </div>;
}
