"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarClock, Check, ChevronLeft, ChevronRight, CircleAlert, LockKeyhole, Play, RefreshCw, Search, Undo2, X } from "lucide-react";
import type { ReelAccount, ReelBoard, ReelCard, ReelDecision } from "@/lib/instagram/reels";
import { workspaceResponse } from "@/lib/workspace-response";
import { useReport, type MobileRequest } from "@/app/mobile/use-report";
import "./instagram-picks.css";

const evening = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const slotLabel = (at: string) => evening.format(new Date(at)).replace(/ ([ap]m)$/, (_, m: string) => " " + m.toUpperCase());
const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", weekday: "long" });
const tag = (handle: string | null) => handle ? "@" + handle.replace(/^@/, "") : "";
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const reasons = ["Wrong or dated detail", "Weak opening", "Doesn’t look right", "Caption needs work"];
const decided: Record<ReelDecision["state"], string> = {
  scheduled: "Lined up", content: "Saved for later", changes: "Sent back", attention: "Needs a check",
};
const stillBatch = 18;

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

/** Pictures come in small batches, the first apps first. They are kept while the page is open. */
const pictures = new Map<string, string>();
function useStills(request: MobileRequest, reels: ReelCard[]) {
  const [, redraw] = useState(0);
  const wanted = reels.map(r => r.id + " " + r.hash).join("|");
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      const missing = wanted ? wanted.split("|").map(x => x.split(" ")).filter(([, hash]) => !pictures.has(hash)) : [];
      while (missing.length && !controller.signal.aborted) {
        const shots = missing.splice(0, stillBatch).map(([id, hash]) => ({ id, hash }));
        const { stills } = await send<{ stills: Record<string, string> }>(request, { action: "stills", shots }, controller.signal);
        for (const [hash, data] of Object.entries(stills)) if (data) pictures.set(hash, "data:image/jpeg;base64," + data);
        if (!controller.signal.aborted) redraw(n => n + 1);
      }
    })().catch(() => {});
    return () => controller.abort();
  }, [request, wanted]);
}

/** Each app's logo, drawn the same way as in the email. The page's own picture shows until they arrive. */
const logos = new Map<string, string>();
function useLogos(request: MobileRequest, ready: boolean) {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!ready || logos.size) return;
    const controller = new AbortController();
    send<{ logos: Record<string, string> }>(request, { action: "logos" }, controller.signal).then(reply => {
      for (const [host, data] of Object.entries(reply.logos)) logos.set(host, "data:image/webp;base64," + data);
      if (!controller.signal.aborted) redraw(n => n + 1);
    }).catch(() => {});
    return () => controller.abort();
  }, [request, ready]);
}

function Dialog({ label, className, busy, close, children }: { label: string; className: string; busy?: boolean; close: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = panel.current, trigger = document.activeElement;
    dialog?.showModal();
    return () => { dialog?.close(); if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={panel} className={"ip-dialog " + className} aria-label={label}
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    onClick={e => { if (e.target === panel.current && !busy) close(); }}>{children}</dialog>;
}

function Player({ account, reel, request, picked, busy, toggle, move, sendBack, close }: {
  account: ReelAccount; reel: ReelCard; request: MobileRequest; picked: boolean; busy: boolean;
  toggle: () => void; move: (step: number) => void; sendBack: (text: string) => void; close: () => void;
}) {
  const clip = useClip(request, reel);
  const [returning, ask] = useState(false);
  const [note, write] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (returning) panel.current?.scrollIntoView({ block: "end" }); }, [returning]);
  const place = account.next.indexOf(reel);
  return <>
    <div className="ip-top"><div><b>{account.name}</b><small>{place + 1} of {account.next.length} · {reel.kind} · {Math.round(reel.seconds)} sec</small></div>
      <button className="ip-icon" onClick={close} aria-label="Close"><X size={20} /></button></div>
    <div className="ip-watch">
      <div className="ip-video">
        {clip.url ? <video src={clip.url} controls autoPlay playsInline aria-label={reel.hook} />
          : <>{pictures.has(reel.hash) && <img src={pictures.get(reel.hash)} alt="" />}
            <div className="ip-loading" role={clip.error ? "alert" : "status"}>{clip.error ? <><p>{clip.error}</p><button onClick={clip.retry}>Try again</button></>
              : <><p>Loading video · {Math.round(clip.progress * 100)}%</p><progress max={1} value={clip.progress} aria-label="Video loaded" /></>}</div></>}
      </div>
      <div className="ip-about">
        <h3>{reel.hook}</h3>
        <p className="ip-caption">{reel.caption}</p>
        {returning ? <div className="ip-return" ref={panel} role="group" aria-label="What should change">
          <b>What should change?</b>
          <div className="ip-reasons">{reasons.map(r => <button key={r} aria-pressed={note === r} onClick={() => write(r)}>{r}</button>)}</div>
          <textarea aria-label="Note" rows={2} maxLength={1000} placeholder="Add a note, or leave it blank" value={note} onChange={e => write(e.target.value)} />
          <div className="ip-pair"><button disabled={busy} onClick={() => ask(false)}>Keep it</button>
            <button className="ip-main" disabled={busy} onClick={() => sendBack(note.trim() || "Not approved")}>{busy ? "Saving…" : "Send back"}</button></div>
        </div> : <button className="ip-quiet" disabled={busy} onClick={() => ask(true)}>Something’s wrong with this one</button>}
      </div>
    </div>
    {!returning && <div className="ip-foot">
      <button className="ip-icon" aria-label="Previous video" disabled={account.next.length < 2} onClick={() => move(-1)}><ChevronLeft size={22} /></button>
      <button className={picked ? "ip-picked" : "ip-main"} aria-pressed={picked} disabled={busy} onClick={toggle}>{picked ? <><Check size={18} />Picked</> : "Pick this one"}</button>
      <button className="ip-icon" aria-label="Next video" disabled={account.next.length < 2} onClick={() => move(1)}><ChevronRight size={22} /></button>
    </div>}
  </>;
}

type Chosen = { account: ReelAccount; reels: ReelCard[] };
function Confirm({ chosen, busy, close, save }: { chosen: Chosen[]; busy: boolean; close: () => void; save: () => void }) {
  const heading = useId();
  const posting = chosen.filter(c => !c.account.blocker), saving = chosen.filter(c => c.account.blocker);
  const posts = posting.reduce((n, c) => n + c.reels.length, 0), kept = saving.reduce((n, c) => n + c.reels.length, 0);
  const row = (r: ReelCard, detail: string) => <li key={r.id}>{pictures.has(r.hash) ? <img src={pictures.get(r.hash)} alt="" /> : <i />}<span><b>{r.hook}</b><small>{detail}</small></span></li>;
  return <Dialog label="Confirm your picks" className="ip-confirm" busy={busy} close={close}>
    <div className="ip-top"><h3 id={heading}>{posts ? `Post ${plural(posts, "Reel")} publicly?` : `Save ${plural(kept, "Reel")} for later?`}</h3>
      <button className="ip-icon" disabled={busy} onClick={close} aria-label="Close"><X size={20} /></button></div>
    <div className="ip-list">
      {posting.map(({ account, reels }) => <section key={account.host}><h4>{account.name} <small>{tag(account.handle)}</small></h4>
        <ul>{reels.map((r, i) => row(r, slotLabel(account.evenings[i])))}</ul></section>)}
      {!!saving.length && <>{!!posts && <p className="ip-divide"><LockKeyhole size={15} />Saved only. These are not posted.</p>}
        {saving.map(({ account, reels }) => <section key={account.host}><h4>{account.name}</h4><ul>{reels.map(r => row(r, "Saved until this app has Instagram"))}</ul></section>)}</>}
    </div>
    {!!posts && <p className="ip-small">Times are in Dubai. You can undo a post here until {posting[0].account.check ? "it is handed to Instagram, from " + slotLabel(posting[0].account.check) : "it goes out"}.</p>}
    <div className="ip-pair"><button disabled={busy} onClick={close}>Go back</button>
      <button className="ip-main" disabled={busy} onClick={save}>{busy ? "Saving…" : posts ? `Yes, post ${posts === 1 ? "it" : "them"}` : "Save"}</button></div>
  </Dialog>;
}

function App({ account, emblem, picks, busy, open, toggle, pass, undo }: {
  account: ReelAccount; emblem: React.ReactNode; picks: string[]; busy: boolean;
  open: (id: string) => void; toggle: (id: string) => void; pass: () => void; undo: (d: ReelDecision) => void;
}) {
  return <article className="ip-app" id={"picks-" + account.host} aria-label={account.name}>
    <header>{emblem}<div><h3>{account.name}</h3>
      <small>{account.blocker ? account.handle ? tag(account.handle) + " · not connected yet" : "No Instagram account yet" : `${tag(account.handle)} · ${account.slot ? "next free " + slotLabel(account.slot) : "next four weeks are full"}`}</small></div></header>
    {!!account.next.length && <div className="ip-three">{account.next.map(r => {
      const at = picks.indexOf(r.id), when = account.evenings[at];
      const full = !account.blocker && at < 0 && picks.length >= account.evenings.length;
      return <div key={r.id} className={at < 0 ? "" : "is-picked"}>
        <button className="ip-poster" onClick={() => open(r.id)} aria-label={"Watch: " + r.hook}>
          {pictures.has(r.hash) ? <img src={pictures.get(r.hash)} alt="" /> : <span>{r.hook}</span>}</button>
        <small><Play size={10} fill="currentColor" aria-hidden="true" />{r.kind.split(" ")[0]} · {Math.round(r.seconds)}s</small>
        <button className="ip-pick" aria-pressed={at >= 0} aria-label={(at < 0 ? "Pick: " : "Picked: ") + r.hook} disabled={busy || full} onClick={() => toggle(r.id)}>
          {at < 0 ? "Pick" : <><Check size={16} />{when ? weekday.format(new Date(when)).slice(0, 3) : "Picked"}</>}</button>
      </div>;
    })}</div>}
    {account.waiting > account.next.length && !picks.length && <button className="ip-quiet" disabled={busy} onClick={pass}><RefreshCw size={15} />Show me three others</button>}
    {!!account.decided.length && <ul className="ip-decided">{account.decided.map(d => <li key={d.id} data-state={d.state}>
      <span><small>{decided[d.state]}{d.when && " · " + slotLabel(d.when)}</small><b>{d.hook}</b>{d.detail && <em>{d.detail}</em>}</span>
      {d.undo && <button disabled={busy} aria-label={"Undo: " + d.hook} onClick={() => undo(d)}><Undo2 size={15} />Undo</button>}</li>)}</ul>}
  </article>;
}

export type PickFocus = { host: string; id?: string };
/** A link from the email looks like #reels/app/video. It only opens the video: picking always takes a press here. */
export function pickFocus(hash: string): PickFocus | null {
  const [, host, id] = /^#reels\/([^/]+)(?:\/([\w-]+))?$/.exec(hash) ?? [];
  try { return host ? { host: decodeURIComponent(host), id } : null; } catch { return null; }
}

export default function Picks({ request, emblem, focus, onSaved }: {
  request: MobileRequest; emblem: (host: string, name: string) => React.ReactNode; focus?: PickFocus | null; onSaved?: () => void;
}) {
  const { data, error, refresh } = useReport<ReelBoard>("reels", 60000, request);
  const [picks, choose] = useState<Record<string, string[]>>({});
  const [watching, watch] = useState<PickFocus | null>(null);
  const [confirming, confirm] = useState(false);
  const [busy, wait] = useState(false);
  const [query, find] = useState("");
  const [notes, say] = useState<{ text: string; bad?: boolean }[]>([]);
  const top = useRef<HTMLDivElement>(null);
  const used = useRef<PickFocus | null>(null);
  const accounts = data?.accounts ?? [];
  // A refresh can take a video away. Only what is still on offer counts as picked.
  const pickedFor = (a: ReelAccount) => (picks[a.host] ?? []).filter(id => a.next.some(r => r.id === id));
  const chosen: Chosen[] = accounts.map(account => ({ account, reels: pickedFor(account).map(id => account.next.find(r => r.id === id)!) })).filter(c => c.reels.length);
  const total = chosen.reduce((n, c) => n + c.reels.length, 0);
  const due = (a: ReelAccount) => a.due || !!picks[a.host]?.length;
  const groups = [
    { key: "post", list: accounts.filter(a => !a.blocker && due(a)) },
    { key: "save", list: accounts.filter(a => a.blocker && due(a)) },
    { key: "set", list: accounts.filter(a => !due(a)) },
  ];
  useLogos(request, !!data);
  useStills(request, groups.flatMap(g => g.list.flatMap(a => a.next)));

  useEffect(() => {
    if (!focus || !data || used.current === focus) return;
    used.current = focus;
    const account = data.accounts.find(a => a.host === focus.host);
    if (!account) return;
    const card = document.getElementById("picks-" + account.host);
    card?.closest("details")?.setAttribute("open", "");
    card?.scrollIntoView({ block: "start" });
    if (!focus.id) return;
    if (account.next.some(r => r.id === focus.id)) watch(focus);
    else say([{ text: "You’ve already decided on that video, or it has changed. Here is what’s waiting for " + account.name + "." }]);
  }, [focus, data]);

  const toggle = (a: ReelAccount, id: string) => choose(all => {
    const mine = (all[a.host] ?? []).filter(x => a.next.some(r => r.id === x));
    return { ...all, [a.host]: mine.includes(id) ? mine.filter(x => x !== id) : !a.blocker && mine.length >= a.evenings.length ? mine : [...mine, id] };
  });
  async function act(body: object, done: string) {
    if (busy) return;
    wait(true); say([]);
    let ok = true;
    try { await send(request, body); if (done) say([{ text: done }]); }
    catch (e) { ok = false; say([{ text: e instanceof Error ? e.message : "Check Hangar on your computer before trying again.", bad: true }]); }
    await refresh(true);
    wait(false);
    if (ok) onSaved?.();
  }
  const base = (a: ReelAccount) => ({ host: a.host, profileRevision: a.profileRevision });
  async function save() {
    if (busy) return;
    wait(true);
    const results: { text: string; bad?: boolean }[] = [];
    let posts = 0, kept = 0;
    // One app at a time. If one is refused, the others still count and its picks stay on the page.
    for (const { account, reels } of chosen) {
      const passed = account.next.filter(r => !reels.includes(r)).map(r => r.id);
      const items = reels.map(({ id, revision, hash }) => ({ id, revision, hash }));
      try {
        await send(request, account.blocker ? { action: "keep", ...base(account), reels: items, passed }
          : { action: "pick", ...base(account), handle: account.handle, posts: items.map((x, i) => ({ ...x, when: account.evenings[i] })), passed });
        if (account.blocker) kept += reels.length; else posts += reels.length;
        choose(all => ({ ...all, [account.host]: [] }));
      } catch (e) { results.push({ text: account.name + ": " + (e instanceof Error ? e.message : "not saved. Try again."), bad: true }); }
    }
    if (posts + kept) results.unshift({ text: [posts && plural(posts, "Reel") + " lined up", kept && plural(kept, "Reel") + " saved for later"].filter(Boolean).join(", ") + "." });
    await refresh(true);
    say(results); confirm(false); wait(false);
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
    if (posts + kept) onSaved?.();
  }

  if (!data) return error ? <p className="ip-empty" role="alert">{error} <button onClick={() => void refresh(true)}>Retry</button></p>
    : <div className="ip" role="status"><p className="ip-small">Getting your videos…</p><div className="ip-ghost" /><div className="ip-ghost" /></div>;
  const matches = (a: ReelAccount) => `${a.name} ${a.host} ${a.handle ?? ""}`.toLowerCase().includes(query.trim().toLowerCase());
  const app = (a: ReelAccount) => <App key={a.host} account={a}
    emblem={logos.has(a.host) ? <img className="ip-logo" src={logos.get(a.host)} width={44} height={44} alt="" /> : emblem(a.host, a.name)} picks={pickedFor(a)} busy={busy}
    open={id => watch({ host: a.host, id })} toggle={id => toggle(a, id)}
    pass={() => void act({ action: "pass", ...base(a), ids: a.next.map(r => r.id) }, "")}
    undo={d => void act({ action: "undo", op: d.undo, ...base(a), id: d.id, revision: d.revision }, "Undone. It’s back among the choices.")} />;
  const [post, later, set] = groups.map(g => g.list.filter(matches));
  const evenings = new Set(post.map(a => a.slot));
  const open = watching && accounts.find(a => a.host === watching.host);
  const reel = open && open.next.find(r => r.id === watching.id);
  return <div className="ip" ref={top}>
    <p className="ip-lead">Pick one or more for each app. Nothing is posted until you confirm.</p>
    {notes.map((n, i) => <p key={i} role={n.bad ? "alert" : "status"} className={n.bad ? "ip-bad" : "ip-good"}>{n.bad ? <CircleAlert size={17} /> : <Check size={17} />}{n.text}</p>)}
    {error && <p role="alert" className="ip-bad"><CircleAlert size={17} />{error}</p>}
    {accounts.length > 6 && <label className="ip-search"><Search size={17} /><input type="search" placeholder="Find an app" aria-label="Find an app" value={query} onChange={e => find(e.target.value)} /></label>}
    {!!post.length && <section><h2>{evenings.size === 1 && post[0].slot ? "For " + weekday.format(new Date(post[0].slot)) : "Ready to post"} <small>{post.length}</small></h2>
      <div className="ip-grid">{post.map(app)}</div></section>}
    {!!later.length && <section><h2>Save for later <small>{later.length}</small></h2>
      <p className="ip-small">These apps can’t post to Instagram yet. Save what you like, and you’ll be asked again before anything is posted.</p>
      <div className="ip-grid">{later.map(app)}</div></section>}
    {!!set.length && <details open={!!query || (!post.length && !later.length)}><summary><Check size={17} />All set <small>{set.length}</small></summary><div className="ip-grid">{set.map(app)}</div></details>}
    {!post.length && !later.length && !set.length && <p className="ip-empty">{query ? "No app matches that." : "No finished videos are waiting."}</p>}
    {total > 0 && <div className="ip-bar" role="region" aria-label="Your picks"><span><b>{total} picked</b><small>{plural(chosen.length, "app")}</small></span>
      <button className="ip-main" disabled={busy} onClick={() => confirm(true)}><CalendarClock size={18} />Review and confirm</button></div>}
    {open && reel && <Dialog label={reel.hook} className="ip-player" busy={busy} close={() => watch(null)}>
      <Player key={reel.id} account={open} reel={reel} request={request} busy={busy} picked={pickedFor(open).includes(reel.id)}
        toggle={() => toggle(open, reel.id)} close={() => watch(null)}
        move={step => watch({ host: open.host, id: open.next[(open.next.indexOf(reel) + step + open.next.length) % open.next.length].id })}
        sendBack={text => { void act({ action: "send-back", ...base(open), id: reel.id, revision: reel.revision, text }, "Sent back with your note. It won’t be posted.").then(() => watch(null)); }} />
    </Dialog>}
    {confirming && !!chosen.length && <Confirm chosen={chosen} busy={busy} close={() => confirm(false)} save={() => void save()} />}
  </div>;
}
