"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, Box, Check, ChevronRight, Clapperboard, Copy, Download, Image as Picture, Images, LoaderCircle, MessageCircle, Music, RotateCcw, SquarePen, Trash2, X } from "lucide-react";
import { SearchPicker } from "@/components/ui/search-picker";
import type { LibraryCard, Make, StudioReport, StudioTool } from "@/lib/mobile-ops";
import { age } from "@/lib/products-shared";
import { Composer } from "./composer";
import { useMedia, usePosters } from "./media";
import { Find } from "./marks";
import { Confirm, Segments, Sheet, Skeleton, problem, useCall, useOp } from "./ui";

type Tool = StudioTool["id"];
const tools: { id: Tool; name: string; text: string; icon: typeof Picture }[] = [
  { id: "chat", name: "Chat", text: "Ask a private model", icon: MessageCircle },
  { id: "image", name: "Image", text: "Describe a picture", icon: Picture },
  { id: "voice", name: "Voice", text: "Turn words into speech", icon: AudioLines },
  { id: "video", name: "Video", text: "Describe a short clip", icon: Clapperboard },
];
const icons = { image: Picture, voice: AudioLines, video: Clapperboard, audio: Music, model: Box } as Record<string, typeof Picture>;
type Viewing = { id: string; kind: string; title: string; make?: Make };

export function Studio({ onStarted }: { onStarted?: () => void }) {
  const report = useOp<StudioReport>("studio");
  const [fast, hurry] = useState(false);
  const made = useOp<{ makes: Make[] }>("makes", undefined, fast ? 3000 : 20000);
  const [tool, use] = useState<Tool | null>(null);
  const [library, browse] = useState(false);
  const [viewing, view] = useState<Viewing | null>(null);
  const makes = made.data?.makes ?? [];
  const working = makes.some(m => m.state === "working");
  useEffect(() => hurry(working), [working]);
  const posters = usePosters(makes.filter(m => m.state === "done" && m.kind === "image").map(m => "make:" + m.id));
  const status = (id: Tool) => report.data?.tools.find(t => t.id === id);
  return <>
    <div className="hx-tools">{tools.map(t => { const s = status(t.id); return <button key={t.id} className={"hx-tool is-" + t.id} onClick={() => use(t.id)}>
      <span className="hx-tile"><t.icon /></span><b>{t.name}</b><small>{s && !s.ready ? s.service ? "Off · tap to start" : "Not on this Mac" : t.text}</small></button>; })}</div>
    <button className="hx-card is-link" onClick={() => browse(true)}><span className="hx-tile"><Images /></span><span><b>Library</b><small>Everything made on your Mac</small></span><ChevronRight size={18} aria-hidden="true" /></button>
    {report.error && <p role="alert" className="hx-error">{report.error}</p>}
    <h2>Made from your phone</h2>
    {!made.data ? made.error ? <p className="hm-empty">{made.error}</p> : <Skeleton rows={2} /> : !makes.length ? <p className="hm-empty">Pictures, voice and clips you make here appear in this list.</p> :
      <div className="hx-grid">{makes.map(m => { const Icon = icons[m.kind]; const poster = posters.get("make:" + m.id);
        return <button key={m.id} className={"hx-media is-" + m.state} onClick={() => view({ id: "make:" + m.id, kind: m.kind, title: m.prompt, make: m })}>
          {poster ? <img src={poster} alt="" /> : <span className="hx-media-icon">{m.state === "working" ? <LoaderCircle className="hm-spin" /> : m.state === "failed" ? <X /> : <Icon />}</span>}
          <span className="hx-media-text"><b>{m.prompt}</b><small>{m.state === "working" ? "Making…" : m.state === "failed" ? "Didn’t finish" : age(new Date(m.at).toISOString())}</small></span></button>; })}</div>}
    {tool === "chat" ? <Chat tool={status("chat")} refresh={report.refresh} onClose={() => use(null)} />
      : tool && <Maker kind={tool} tool={status(tool)} voices={report.data?.voices ?? []} refresh={report.refresh} onClose={() => use(null)} onMade={() => { use(null); hurry(true); void made.refresh(); onStarted?.(); }} />}
    {library && <Library onClose={() => browse(false)} />}
    {viewing && <Viewer {...viewing} make={makes.find(m => m.id === viewing.make?.id) ?? viewing.make} onClose={() => view(null)} onGone={() => { view(null); void made.refresh(); }} />}
  </>;
}

/** A stopped model is one tap from running. Nothing starts without that tap. */
function Wake({ tool, refresh }: { tool?: StudioTool; refresh: () => Promise<void> }) {
  const call = useCall();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  if (!tool || tool.ready) return null;
  if (!tool.service) return <p className="hx-callout">This Mac has no model for this yet. Add one in Models on your Mac.</p>;
  return <div className="hx-callout is-stack"><p><b>{tool.serviceName} is off.</b> Starting it uses memory on your Mac and can take a minute.</p>
    {error && <p role="alert" className="hx-error">{error}</p>}
    <button className="hx-button is-main" disabled={busy} onClick={async () => {
      wait(true); fail("");
      try {
        await call("service", { id: tool.service, action: "start" });
        for (let i = 0; i < 20; i++) {
          await refresh();
          const { tools: now } = await call<StudioReport>("studio");
          if (now.find(t => t.id === tool.id)?.ready) return void await refresh();
          await new Promise(done => setTimeout(done, 3000));
        }
        fail("It is still starting. Check it in Mac.");
      } catch (e) { fail(problem(e)); } finally { wait(false); }
    }}>{busy ? <><LoaderCircle size={17} className="hm-spin" />Starting…</> : "Start it"}</button></div>;
}

const ideas: Record<Exclude<Tool, "chat">, string> = { image: "A lighthouse at dusk, soft mist, warm window light", voice: "Type what should be said", video: "Slow drift over a calm sea at sunrise" };
function Maker({ kind, tool, voices, refresh, onClose, onMade }: {
  kind: Exclude<Tool, "chat">; tool?: StudioTool; voices: StudioReport["voices"]; refresh: () => Promise<void>; onClose: () => void; onMade: () => void;
}) {
  const call = useCall();
  const [shape, pick] = useState<"square" | "portrait" | "landscape">("square");
  const [voice, say] = useState("");
  const layer = useRef<HTMLDivElement>(null);
  const chosen = voices.some(v => v.id === voice) ? voice : voices[0]?.id ?? "";
  return <Sheet title={{ image: "Make a picture", voice: "Make a voice", video: "Make a clip" }[kind]} sub={tool?.model ?? undefined} onClose={onClose} body={layer} full={kind === "voice"}
    footer={<Composer large label="Make" disabled={!tool?.ready} placeholder={ideas[kind]} note="Runs on your Mac" send={async prompt => {
      if (prompt.length > 4000) throw Error("Keep it under 4,000 characters.");
      await call("make", { kind, prompt, ...(kind === "image" ? { shape } : {}), ...(kind === "voice" && chosen ? { voice: chosen } : {}) }); onMade();
    }} />}>
    <Wake tool={tool} refresh={refresh} />
    {kind === "image" && <><span className="hx-label">Shape</span><Segments label="Shape" value={shape} onChange={pick} options={(["square", "portrait", "landscape"] as const).map(id => ({ id, label: id[0].toUpperCase() + id.slice(1), icon: <i className={"hx-shape is-" + id} /> }))} /></>}
    {kind === "voice" && !!voices.length && <SearchPicker label="Voice" value={chosen} onChange={say} portalContainer={layer} options={voices.map(v => ({ id: v.id, label: v.name, detail: v.id === v.name ? undefined : v.id, icon: <AudioLines size={16} /> }))} />}
    {kind === "video" && <p className="hm-note">Clips take several minutes. You can lock your phone while it works.</p>}
  </Sheet>;
}

function Viewer({ id, kind, title, make, onClose, onGone }: Viewing & { onClose: () => void; onGone?: () => void }) {
  const call = useCall();
  const ready = !make || make.state === "done";
  const { file, progress, error, retry } = useMedia(ready && kind !== "model" ? id : null);
  const [removing, remove] = useState(false);
  const [note, say] = useState("");
  async function save() {
    if (!file) return;
    const ext = { "image/jpeg": "jpg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "video/quicktime": "mov" }[file.type] ?? file.type.split("/")[1];
    const item = new File([file.blob], `hangar-${id.slice(-6)}.${ext}`, { type: file.type });
    try {
      if (navigator.canShare?.({ files: [item] })) await navigator.share({ files: [item] });
      else { const a = document.createElement("a"); a.href = file.url; a.download = item.name; a.click(); }
    } catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) say("Could not save. Touch and hold the picture instead."); }
  }
  return <Sheet full title={{ image: "Picture", voice: "Voice", audio: "Audio", video: "Video", model: "3D model" }[kind] ?? "File"} onClose={onClose} footer={<div className="hx-pair">
    {make && make.state !== "working" && <button className="hx-button" onClick={() => remove(true)}><Trash2 size={17} />Remove</button>}
    {ready && kind !== "model" && <button className="hx-button is-main" disabled={!file} onClick={() => void save()}><Download size={17} />Save or share</button>}</div>}>
    <div className="hx-stage">
      {file ? file.type.startsWith("image/") ? <img src={file.url} alt={title} /> : file.type.startsWith("video/") ? <video src={file.url} controls playsInline /> : <audio src={file.url} controls />
        : make?.state === "failed" ? <p role="alert">{make.error}</p> : make?.state === "working" ? <><LoaderCircle className="hm-spin" /><p>Making it on your Mac…</p></>
        : kind === "model" ? <><Box /><p>3D models open in the Library on your Mac.</p></>
        : error ? <><p role="alert">{error}</p><button className="hx-button" onClick={retry}><RotateCcw size={16} />Try again</button></>
        : <><LoaderCircle className="hm-spin" /><p>{progress ? Math.round(progress * 100) + "%" : "Opening…"}</p></>}
    </div>
    {note && <p role="status" className="hx-error">{note}</p>}
    <p className="hx-text">{title}</p>
    {removing && make && <Confirm title="Remove from this list?" text={make.kind === "voice" ? "The recording is deleted from your Mac. This can’t be undone." : "The file stays in the Library on your Mac."} action="Remove" danger={make.kind === "voice"}
      onClose={() => remove(false)} onYes={async () => { await call("forget", { id: make.id }); onGone?.(); }} />}
  </Sheet>;
}

type Page = { items: LibraryCard[]; next: string | null; total: number | null };
function Library({ onClose }: { onClose: () => void }) {
  const call = useCall();
  const [kind, pick] = useState<"all" | "image" | "video" | "audio" | "model">("all");
  const [q, search] = useState("");
  const [page, set] = useState<Page | null>(null);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [viewing, view] = useState<LibraryCard | null>(null);
  const turn = useRef(0);
  async function load(cursor?: string) {
    const mine = ++turn.current;
    wait(true); fail("");
    try {
      const next = await call<Page>("library", { ...(kind === "all" ? {} : { kind }), ...(q.trim() ? { q: q.trim() } : {}), ...(cursor ? { cursor } : {}) });
      if (mine === turn.current) set(old => cursor && old ? { ...next, items: [...old.items, ...next.items] } : next);
    } catch (e) { if (mine === turn.current) fail(problem(e)); } finally { if (mine === turn.current) wait(false); }
  }
  useEffect(() => { const timer = setTimeout(() => void load(), q ? 300 : 0); return () => { clearTimeout(timer); turn.current++; }; }, [kind, q]);
  const posters = usePosters((page?.items ?? []).filter(i => i.poster || i.kind === "image").map(i => "library:" + i.id));
  return <Sheet full title="Library" sub={page?.total != null ? page.total.toLocaleString() + " items" : undefined} onClose={onClose}>
    <Find value={q} set={search} label="Search by name or prompt" />
    <Segments label="Kind" value={kind} onChange={pick} options={[{ id: "all", label: "All" }, { id: "image", label: "Images" }, { id: "video", label: "Video" }, { id: "audio", label: "Audio" }, { id: "model", label: "3D" }]} />
    {error && <p role="alert" className="hx-error">{error} <button onClick={() => void load()}>Retry</button></p>}
    {!page ? !error && <Skeleton /> : <div className="hx-grid">{page.items.map(i => { const Icon = icons[i.kind] ?? Picture; const poster = posters.get("library:" + i.id);
      return <button key={i.id} className="hx-media" onClick={() => view(i)}>{poster ? <img src={poster} alt="" /> : <span className="hx-media-icon"><Icon /></span>}
        <span className="hx-media-text"><b>{i.name}</b><small>{i.project ?? age(new Date(i.at).toISOString())}</small></span></button>; })}</div>}
    {page && !page.items.length && <p className="hm-empty">Nothing matches.</p>}
    {page?.next && <button className="hm-more" disabled={busy} onClick={() => void load(page.next!)}>{busy ? "Loading…" : "Show more"}</button>}
    {viewing && <Viewer id={"library:" + viewing.id} kind={viewing.kind} title={viewing.name} onClose={() => view(null)} />}
  </Sheet>;
}

type Message = { role: "user" | "assistant"; content: string; failed?: boolean };
const chatKey = "hangar-chat-v1";
function Chat({ tool, refresh, onClose }: { tool?: StudioTool; refresh: () => Promise<void>; onClose: () => void }) {
  const call = useCall();
  const [messages, set] = useState<Message[]>(() => { try { return JSON.parse(localStorage.getItem(chatKey) || "[]"); } catch { return []; } });
  const [writing, write] = useState<{ text: string; thinking: boolean } | null>(null);
  const [copied, copy] = useState(-1);
  const gone = useRef<AbortController | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => () => gone.current?.abort(), []);
  useEffect(() => { try { localStorage.setItem(chatKey, JSON.stringify(messages.slice(-60))); } catch { /* This chat lasts for the visit. */ } }, [messages]);
  useEffect(() => { const b = body.current; if (b && follow.current) b.scrollTop = b.scrollHeight; }, [messages, writing]);
  useEffect(() => {
    const b = body.current!;
    const watch = () => { follow.current = b.scrollHeight - b.scrollTop - b.clientHeight < 90; };
    b.addEventListener("scroll", watch, { passive: true });
    return () => b.removeEventListener("scroll", watch);
  }, []);
  async function ask(text: string) {
    const controller = new AbortController();
    gone.current = controller;
    follow.current = true;
    const said: Message[] = [...messages, { role: "user", content: text }];
    set(said); write({ text: "", thinking: false });
    let answer = "", failed = "";
    const context: { role: string; content: string }[] = [];
    let room = 90000;
    for (const m of [...said].reverse()) {
      if (m.failed) continue;
      room -= m.content.length;
      if (context.length && room < 0 || context.length === 39) break;
      context.unshift({ role: m.role, content: m.content.slice(0, 24000) });
    }
    try {
      await call("chat", { messages: context }, { signal: controller.signal, onPart: ((p: { text?: string; thinking?: boolean; error?: string }) => {
        if (controller.signal.aborted) return;
        if (p.error) failed = p.error;
        if (p.text) answer += p.text;
        write(now => ({ text: answer, thinking: !answer && (p.thinking || !!now?.thinking) }));
      }) as (part: never) => void });
    } catch (e) { if (!controller.signal.aborted) failed = problem(e); }
    if (gone.current !== controller) return;
    gone.current = null;
    write(null);
    set([...said, ...(answer.trim() ? [{ role: "assistant" as const, content: answer.trim() }] : []), ...(failed ? [{ role: "assistant" as const, content: failed, failed: true }] : [])]);
  }
  return <Sheet full title="Chat" sub={tool?.model ?? undefined} onClose={onClose} body={body}
    action={!!messages.length && <button className="hm-icon" aria-label="New chat" onClick={() => { gone.current?.abort(); gone.current = null; write(null); set([]); }}><SquarePen /></button>}
    footer={<Composer placeholder="Message" disabled={!tool?.ready} running={!!writing} onStop={() => gone.current?.abort()} send={async text => { void ask(text); }} />}>
    <Wake tool={tool} refresh={refresh} />
    {!messages.length && tool?.ready && <div className="hx-hello"><span className="hx-tile"><MessageCircle /></span><b>Ask anything</b><p>Answers come from the model on your Mac. Nothing goes to a cloud service.</p></div>}
    <div className="hx-chat" aria-live="polite" aria-busy={!!writing}>
      {messages.map((m, i) => <div key={i} className={"hx-said is-" + m.role + (m.failed ? " is-failed" : "")}><p>{m.content}</p>
        {m.role === "assistant" && !m.failed && <button className="hm-icon" aria-label="Copy answer" onClick={async () => { try { await navigator.clipboard.writeText(m.content); copy(i); setTimeout(() => copy(-1), 1500); } catch { /* Selecting the text still works. */ } }}>{copied === i ? <Check /> : <Copy />}</button>}</div>)}
      {writing && <div className="hx-said is-assistant">{writing.text ? <p>{writing.text}</p> : <span className="hx-dots" role="status" aria-label={writing.thinking ? "Thinking" : "Waiting for the model"}><i /><i /><i />{writing.thinking && "Thinking"}</span>}</div>}
    </div>
  </Sheet>;
}
