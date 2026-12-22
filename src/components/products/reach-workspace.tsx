"use client";

import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Check, CircleHelp, FileText, Film, Camera, Link2, Loader2, MessageCircle, Radio, RefreshCw, Search, ShieldCheck, Unplug } from "lucide-react";
import { SearchPicker } from "../ui/search-picker";
import type { Outreach } from "@/lib/portfolio-data-shared";
import { reachChannels, startingReachDraft, type Opportunity, type ReachChannel, type ReachProvider, type ReachState } from "@/lib/distribution-reach-shared";
import "./reach-workspace.css";

type Command = Record<string, unknown>;
type Reach = NonNullable<Outreach["reach"]>;
const formatDate = (date: string) => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(date));
const providerNames = { postiz: "Instagram via Postiz", whatsapp: "WhatsApp Business", syften: "Reddit feed via Syften" };
const providerInfo = {
  postiz: { description: "Read your connected Instagram accounts, then choose the account for this app. Posts and media stay in Hangar for review.", href: "https://docs.postiz.com/public-api/integrations/list", setup: "https://app.postiz.com", label: "Postiz API key", detail: "Postiz cloud · requires API access. Connect the professional Instagram account in Postiz first." },
  whatsapp: { description: "Verify an existing Meta Business account and select its WhatsApp number. This verifies account access; it does not connect an inbox or enable messaging.", href: "https://developers.facebook.com/docs/whatsapp/cloud-api/get-started", setup: "https://business.facebook.com/wa/manage/home/", label: "Meta access token", detail: "Requires access to the existing WhatsApp Business account (whatsapp_business_management). No phone registration, migration or paid setup is performed." },
  syften: { description: "Pull up to 20 stored matches for offline transcription from your Syften account. Review relevance here. This is a feed read, not a search of all Reddit.", href: "https://syften.com/documentation", setup: "https://syften.com/setup", label: "Syften API token", detail: "Requires a Syften plan with API access and matching community filters. Suggested filter: site:reddit.com offline transcri*" },
};
const ChannelIcon = ({ channel }: { channel: ReachChannel }) => channel === "Instagram" ? <Camera size={15} /> : channel === "WhatsApp" ? <MessageCircle size={15} /> : <Radio size={15} />;

function Connection({ provider, state, send, busy }: { provider: ReachProvider; state: ReachState; send: (command: Command) => Promise<boolean>; busy: boolean }) {
  const connection = state.connections[provider];
  const [token, setToken] = useState("");
  const [account, setAccount] = useState("");
  const [editing, setEditing] = useState(false);
  const info = providerInfo[provider];
  return <article className="rw-connection">
    <div className="rw-row"><h4>{provider === "postiz" ? <Camera size={18} /> : provider === "whatsapp" ? <MessageCircle size={18} /> : <Radio size={18} />}{providerNames[provider]}</h4>
      <span className={`rw-status ${connection && !connection.error ? "is-verified" : ""}`}>{connection?.error ? "Needs attention" : connection ? "Access verified" : "Not connected"}</span></div>
    <p>{info.description}</p>
    {connection && <>
      <small>Last verified {formatDate(connection.checkedAt)}{connection.error ? " · latest check failed" : ""}</small>
      {connection.error && <p role="alert" className="rw-error">{connection.error}</p>}
      {provider !== "syften" && (connection.accounts.length ? <SearchPicker label={provider === "postiz" ? "Instagram account for this app" : "WhatsApp number for this app"}
        value={connection.selected ?? ""} disabled={busy || !!connection.error}
        options={connection.accounts.map(a => ({ id: a.id, label: a.name, detail: `${a.detail}${a.disabled ? " · unavailable" : ""}`, icon: <ChannelIcon channel={a.channel} />, keywords: a.id }))}
        onChange={id => { if (!connection.accounts.find(a => a.id === id)?.disabled) void send({ action: "select", provider, account: id }); }} /> : <p>No {provider === "postiz" ? "Instagram accounts" : "WhatsApp numbers"} returned. Connect one in {provider === "postiz" ? "Postiz" : "Meta Business"}, then recheck.</p>)}
      <div className="rw-actions"><button type="button" disabled={busy} onClick={() => void send({ action: "check", provider })}><RefreshCw size={14} />{provider === "syften" ? "Refresh matches" : "Recheck access"}</button>
        <button type="button" disabled={busy} onClick={() => setEditing(!editing)}>Replace credential</button>
        <button type="button" disabled={busy} onClick={() => void send({ action: "disconnect", provider })}><Unplug size={14} />Disconnect locally</button></div>
    </>}
    {(!connection || editing) && <form onSubmit={e => { e.preventDefault(); void send({ action: "connect", provider, token, ...(provider === "whatsapp" ? { account } : {}) }).then(ok => { if (ok) { setToken(""); setEditing(false); } }); }}>
      {provider === "whatsapp" && <label>WhatsApp Business Account ID<input inputMode="numeric" value={account} onChange={e => setAccount(e.target.value)} required maxLength={30} autoComplete="off" /></label>}
      <label>{info.label}<input type="password" value={token} onChange={e => setToken(e.target.value)} required maxLength={2048} autoComplete="off" spellCheck={false} /></label>
      <small>{info.detail} Credentials stay on this machine and are never returned to the browser.</small>
      <div className="rw-actions"><button className="rw-primary" type="submit" disabled={busy || token.trim().length < 12}><ShieldCheck size={15} />Verify connection</button>
        <a href={info.setup} target="_blank" rel="noreferrer">Open provider <ArrowUpRight size={13} /></a></div>
    </form>}
    <a className="rw-help" href={info.href} target="_blank" rel="noreferrer"><CircleHelp size={13} />Connection requirements <ArrowUpRight size={12} /></a>
  </article>;
}

function DraftEditor({ reach, source, channel, state, host, landing, send, busy }: { reach: Reach; source: Opportunity; channel: ReachChannel; state: ReachState; host: string; landing: string; send: (command: Command) => Promise<boolean>; busy: boolean }) {
  const saved = state.drafts.find(x => x.sourceId === source.id && x.channel === channel);
  const bufferKey = `hangar:reach-edit:${host}:${source.id}:${channel}`;
  const [recovered] = useState<{ text?: string; asset?: string }>(() => {
    try {
      const raw = JSON.parse(sessionStorage.getItem(bufferKey) || "null");
      return raw && typeof raw.text === "string" && raw.text.length <= 8000 ? raw : {};
    } catch { return {}; }
  });
  const [text, setText] = useState(recovered.text ?? saved?.text ?? startingReachDraft(reach, source, channel, landing));
  const [asset, setAsset] = useState(reach.assets.some(a => a.id === recovered.asset) ? recovered.asset! : saved?.asset ?? "none");
  function edit(nextText: string, nextAsset: string) {
    setText(nextText); setAsset(nextAsset); setNotice("");
    try { sessionStorage.setItem(bufferKey, JSON.stringify({ text: nextText, asset: nextAsset })); } catch { /* Local draft save remains available when browser storage is disabled. */ }
  }
  const [preview, setPreview] = useState(false);
  const [notice, setNotice] = useState("");
  const dirty = text.trim() !== saved?.text || asset !== (saved?.asset ?? "none");
  const provider = channel === "Instagram" ? "postiz" : "whatsapp";
  const connection = state.connections[provider];
  const account = connection && !connection.error ? connection.accounts.find(a => a.id === connection.selected && !a.disabled) : undefined;
  const media = reach.assets.find(x => x.id === asset);
  const caption = reach.assetCaptions?.[asset];
  const phone = account?.phone?.replace(/\D/g, "");
  return <section className="rw-editor" aria-label={`${channel} draft`}>
    <div className="rw-row"><h4><ChannelIcon channel={channel} />{channel === "Reddit" ? "Contextual public reply" : channel === "Instagram" ? "Instagram creative draft" : "Requested WhatsApp reply"}</h4><span className="rw-status">{saved ? dirty ? "Unsaved changes" : "Saved locally" : "Starting copy · unsaved"}</span></div>
    <p>{channel === "Reddit" ? "Destination: the source thread. Disclose your role; check current rules and relevance before posting." : channel === "Instagram" ? `Audience: viewers of your own Instagram account${account ? ` · ${account.detail}` : " · choose an account in Connections"}. This adapts the need, without quoting or identifying the Reddit author.` : "Audience: someone who asks you for the demo on WhatsApp. No contact list is imported and no permission to message is inferred from Reddit."}</p>
    <div className="rw-segment" role="group" aria-label="Draft display"><button aria-pressed={!preview} onClick={() => setPreview(false)} type="button">Edit draft</button><button aria-pressed={preview} onClick={() => setPreview(true)} type="button">Preview</button></div>
    {!preview ? <>
      {reach.assets.length > 0 && channel !== "Reddit" && <SearchPicker label="Demo video" value={asset} options={reach.assets.map(x => ({ ...x, icon: x.id === "none" ? <FileText size={17} /> : <Film size={17} /> }))} onChange={id => edit(text, id)} />}
      {channel === "Instagram" && caption && <div><p>{caption.note}</p><button type="button" onClick={() => edit(caption.text.replaceAll("{{link}}", landing), asset)}>{caption.label}</button></div>}
      <label className="rw-copy-label">{channel === "Instagram" ? "Caption" : "Message"}<textarea value={text} onChange={e => edit(e.target.value, asset)} rows={9} maxLength={8000} /></label>
    </> : <div className={`rw-preview rw-preview-${channel.toLowerCase()}`}>
      <small>Editorial preview · {dirty ? "includes unsaved edits" : "saved draft"} · nothing sent</small>
      {channel === "Instagram" && <strong><Camera size={16} />{account?.detail ?? "Instagram account not selected"}</strong>}
      {channel !== "Reddit" && media?.url && <video controls preload="none" src={media.url} aria-label={media.label} />}
      <div className="rw-preview-copy">{text}</div>
      {channel === "Reddit" && <a href={source.url} target="_blank" rel="noreferrer">View original discussion <ArrowUpRight size={13} /></a>}
      {channel === "WhatsApp" && <p>Preview only. No inbox, webhook, contact or messaging window has been connected.</p>}
    </div>}
    {channel === "WhatsApp" && <div className="rw-inbound"><strong>Let people start the conversation</strong><p>{phone ? "This click-to-chat link opens your selected business number. It does not send a message." : "Verify and select your business number to build a real click-to-chat link."}</p>{phone && <input aria-label="WhatsApp inbound link" readOnly value={`https://wa.me/${phone}?text=${encodeURIComponent(reach.drafts.inbound)}`} />}</div>}
    <div className="rw-actions"><button type="button" className="rw-primary" disabled={busy || !text.trim() || !dirty} onClick={() => void send({ action: "draft", sourceId: source.id, channel, text, asset }).then(ok => { if (ok) { try { sessionStorage.removeItem(bufferKey); } catch { /* Browser storage may be disabled. */ } setNotice("Draft saved on this machine. Nothing published or sent."); } })}><Check size={15} />Save local draft</button><span className="rw-quiet"><ShieldCheck size={14} />Publishing & sending off</span></div>
    {notice && <p role="status">{notice}</p>}
  </section>;
}

export function ReachWorkspace({ reach, host, landing, mode, onReach, onTools }: { reach: Reach; host: string; landing: string; mode: "overview" | "reach" | "tools"; onReach?: () => void; onTools?: () => void }) {
  const [state, setState] = useState<ReachState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
  const [channel, setChannel] = useState<ReachChannel>("Reddit");
  const [query, setQuery] = useState("");
  const endpoint = `/api/products/reach?host=${encodeURIComponent(host)}`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal, cache: "no-store" }).then(async r => { const body = await r.json(); if (!r.ok) throw new Error(body.error); setState(body); }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [endpoint]);
  async function send(command: Command) {
    if (!state || busy) return false;
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", "x-hangar": "1" }, body: JSON.stringify({ ...command, revision: state.revision }) });
      const body = await response.json();
      if (body.state) setState(body.state);
      if (!response.ok) throw new Error(body.error || "Could not save. Your edits are still here.");
      setState(body); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Could not complete this request."); return false; }
    finally { setBusy(false); }
  }
  const active = state?.opportunities.filter(x => !state.skipped.includes(x.id)) ?? [];
  const source = state?.opportunities.find(x => x.id === selected) ?? active[0] ?? state?.opportunities[0];
  const filtered = state?.opportunities.filter(x => `${x.title} ${x.community} ${x.context}`.toLowerCase().includes(query.toLowerCase())) ?? [];
  return <section className={`rw rw-${mode}`} aria-label={mode === "tools" ? "Channel connections" : "Real audience opportunities"}>
    <header className="rw-heading"><div><span className="rw-eyebrow">{mode === "tools" ? "Accounts you actually own" : "Start with a real need"}</span><h3>{mode === "tools" ? "Channel connections" : "Find the conversation. Earn the next step."}</h3><p>{mode === "tools" ? "Verify access and map an account to this app. No posting, subscriptions or messaging are enabled." : "Read the source, assess the fit, then prepare a reply or creative draft. A discussion is evidence of a need, not a mailing list."}</p></div><span className="rw-safe"><ShieldCheck size={16} />Review mode</span></header>
    {error && <div className="rw-error" role="alert">{error}<button type="button" onClick={() => window.location.reload()}>Reload workspace</button></div>}
    {!state ? <p role="status">{error ? "Workspace unavailable." : <><Loader2 size={16} />Reading local workspace…</>}</p> : mode === "tools" ? <div className="rw-connections">{(["postiz", "whatsapp", "syften"] as ReachProvider[]).map(provider => <Connection key={provider} provider={provider} state={state} send={send} busy={busy} />)}</div> : mode === "overview" ? <>
      <div className="rw-summary"><div><strong>{active.length}</strong><span>sources to assess</span></div><div><strong>{state.drafts.length}</strong><span>local drafts</span></div><div><strong>{Object.values(state.connections).filter(c => !c.error && (c.provider === "syften" || !!c.selected)).length}/3</strong><span>channels configured</span></div></div>
      {source && <div className="rw-featured"><Radio size={19} /><div><small>{source.community} · {source.source} · checked {formatDate(source.observedAt)}</small><h4>{source.title}</h4><p>{source.context}</p></div><span className="rw-status">{source.fit}</span></div>}
      <div className="rw-actions"><button className="rw-primary" type="button" onClick={onReach}>Explore Reddit opportunities <ArrowRight size={15} /></button><button type="button" onClick={onTools}><Link2 size={15} />Connect Instagram & WhatsApp</button></div>
    </> : <>
      <div className="rw-source-note"><Radio size={17} /><div><strong>{state.feedCheckedAt ? `Syften feed last checked ${formatDate(state.feedCheckedAt)}` : "Researched sources · live feed not connected"}</strong><p>Snapshots were checked on November 24, 2026. Original posting dates are unverified where omitted. Older threads need a fresh relevance check.</p></div><button type="button" onClick={onTools}>Feed settings <ArrowRight size={14} /></button></div>
      <div className="rw-research-actions"><label className="rw-search"><Search size={15} /><input type="search" aria-label="Search Reddit opportunities" placeholder="Search sources and needs…" value={query} onChange={e => setQuery(e.target.value)} /></label><a href="https://www.reddit.com/search/?q=offline%20transcription&sort=new" target="_blank" rel="noreferrer">Search Reddit <ArrowUpRight size={14} /></a></div>
      {!state.opportunities.length && <p>No sourced discussions yet. Connect your feed to import matches.</p>}
      <div className="rw-layout"><div className="rw-opportunities" aria-label="Reddit sources">{filtered.length ? filtered.map(o => <button className="rw-opportunity" key={o.id} type="button" aria-pressed={source?.id === o.id} onClick={() => setSelected(o.id)}><span className="rw-row"><small>{o.community}</small><span className="rw-status">{state.skipped.includes(o.id) ? "Skipped" : o.fit}</span></span><strong>{o.title}</strong><p>{o.context}</p><small>{o.postedAt ? `Posted ${formatDate(o.postedAt)}` : "Posting date unverified"} · checked {formatDate(o.observedAt)}</small></button>) : <p>No matching sources.</p>}</div>
      {source && <div className="rw-detail"><div className="rw-source-detail"><div className="rw-row"><h4>{source.title}</h4><a href={source.url} target="_blank" rel="noreferrer">Original thread <ArrowUpRight size={14} /></a></div><p><strong>Why it matters:</strong> {source.reason}</p><p className="rw-caution">{source.caution}</p><div className="rw-actions"><button type="button" disabled={busy} onClick={() => void send({ action: "triage", sourceId: source.id, skipped: !state.skipped.includes(source.id) })}>{state.skipped.includes(source.id) ? "Keep for review" : "Skip outreach"}</button><span>{source.source} · {source.postedAt ? `posted ${formatDate(source.postedAt)}` : "posting date unverified"}</span></div></div>
        <div className="rw-segment" role="group" aria-label="Draft channel">{reachChannels.map(c => <button type="button" key={c} aria-pressed={channel === c} onClick={() => setChannel(c)}><ChannelIcon channel={c} />{c}</button>)}</div>
        <DraftEditor reach={reach} key={`${source.id}:${channel}`} source={source} channel={channel} state={state} host={host} landing={landing} send={send} busy={busy} />
      </div>}</div>
    </>}
    {busy && <p className="rw-progress" role="status"><Loader2 className="animate-spin" size={14} />Checking or saving…</p>}
  </section>;
}
