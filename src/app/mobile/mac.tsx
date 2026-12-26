"use client";

import { useState } from "react";
import { ChevronRight, HardDrive, Laptop, MemoryStick, Moon, ScrollText, Sun, Zap } from "lucide-react";
import AgentMark from "@/components/agent-mark";
import { useTheme } from "@/components/theme-provider";
import type { MacReport, MacService, UsageReport } from "@/lib/mobile-ops";
import { orcaNotice } from "@/lib/mobile-agent-preview";
import { Bar, Confirm, Segments, Sheet, Skeleton, Toggle, problem, short, size, useCall, useOp } from "./ui";

type Drives = { drives: { id: string; label: string; kind: string; total: number; free: number }[] };
type Machines = { machines: { id: string; name: string; online: boolean; memory: number | null; platform: string | null }[] };
const systems: Record<string, string> = { win32: "Windows", darwin: "Mac", linux: "Linux" };

export function Mac({ settings }: { settings?: React.ReactNode }) {
  const call = useCall();
  const { data, error, refresh } = useOp<MacReport>("mac", undefined, 12000);
  const drives = useOp<Drives>("storage");
  const machines = useOp<Machines>("machines", undefined, 60000);
  const { theme, toggle } = useTheme();
  const [busy, wait] = useState("");
  const [failed, fail] = useState("");
  const [stopping, stop] = useState<MacService | null>(null);
  const [logs, read] = useState<MacService | null>(null);
  async function change(s: MacService, action: "start" | "stop") {
    wait(s.id); fail("");
    try { await call("service", { id: s.id, action }); } catch (e) { fail(problem(e)); }
    finally { await refresh(); wait(""); }
  }
  const memory = data?.memory;
  return <>
    {error && !data && <p className="hm-empty" role="alert">{error}</p>}
    {!data ? !error && <Skeleton rows={4} /> : <>
      {memory && <section className="hx-panel"><div className="hx-line"><MemoryStick size={18} /><b>Memory</b><span className="hx-end"><b>{Math.round(memory.free)} GB</b> free of {Math.round(memory.total)}</span></div>
        <Bar value={1 - memory.free / memory.total} label="Memory in use" tone={memory.free / memory.total < 0.12 ? "warn" : undefined} /></section>}
      <h2>Agents</h2>
      <div className="hm-list">{data.agents.filter(a => a.installed).map(a => <div className="hm-row" key={a.id}><span className={"hm-mark hm-" + a.id}><AgentMark agent={a.id} /></span>
        <span className="hm-center"><b className="hx-one">{a.name}</b><span className="hm-caption">{a.signedIn === false ? "Signed out. Sign in on your Mac." : "Ready for tasks"}</span></span>
        <span className={"hm-state " + (a.signedIn === false ? "hm-warn" : "hm-on")}>{a.signedIn === false ? "Signed out" : "Ready"}</span></div>)}</div>
      <h2>Services</h2>
      {failed && <p role="alert" className="hx-error">{failed}</p>}
      <div className="hm-list">{data.services.map(s => <div className="hm-row" key={s.id}>
        <button className="hx-row-main" onClick={() => read(s)} aria-label={`${s.name} logs`}><span className="hm-center"><b className="hx-one">{s.name}</b>
          <span className="hm-caption">{busy === s.id ? "Working…" : s.healthy ? "Running" : s.status === "stopped" ? "Off" : s.status === "running" ? "Not answering" : s.status}</span></span></button>
        {s.core ? <span className="hx-badge">Always on</span> : <Toggle label={s.name} on={s.healthy || s.status === "running"} busy={busy === s.id} disabled={!!busy} onChange={on => on ? void change(s, "start") : stop(s)} />}
      </div>)}</div>
    </>}
    <Usage />
    {!!drives.data?.drives.length && <><h2><HardDrive size={17} />Storage</h2><section className="hx-panel">{drives.data.drives.map(d => <div className="hx-drive" key={d.id}>
      <div className="hx-line"><b className="hx-one">{d.label}</b><span className="hx-end">{size(d.free)} free</span></div><Bar value={1 - d.free / d.total} label={d.label + " in use"} tone={d.free / d.total < 0.1 ? "warn" : undefined} /></div>)}</section></>}
    {!!machines.data?.machines.length && <><h2><Laptop size={17} />Other computers</h2><div className="hm-list">{machines.data.machines.map(m => <div className="hm-row" key={m.id}><span className="hm-mark"><Laptop /></span>
      <span className="hm-center"><b className="hx-one">{m.name}</b><span className="hm-caption">{[m.platform && (systems[m.platform] ?? m.platform), m.memory && Math.round(m.memory) + " GB memory"].filter(Boolean).join(" · ") || "Asleep or offline"}</span></span>
      <span className={"hm-state " + (m.online ? "hm-on" : "")}>{m.online ? "Online" : "Offline"}</span></div>)}</div></>}
    <h2>This phone</h2>
    <Segments label="Appearance" value={theme} onChange={t => { if (t !== theme) toggle(); }} options={[{ id: "light", label: "Light", icon: <Sun size={16} /> }, { id: "dark", label: "Dark", icon: <Moon size={16} /> }]} />
    {settings}
    <details className="hm-credit"><summary>Open-source credits</summary><pre>{orcaNotice}</pre></details>
    {stopping && <Confirm danger title={`Stop ${stopping.name}?`} text="Anything using it on your Mac stops too." action="Stop" onClose={() => stop(null)} onYes={() => { const s = stopping; void change(s, "stop"); return Promise.resolve(); }} />}
    {logs && <Logs service={logs} onClose={() => read(null)} />}
  </>;
}

function Logs({ service, onClose }: { service: MacService; onClose: () => void }) {
  const { data, error, refresh } = useOp<{ lines: string[] }>("logs", { id: service.id });
  const lines = data?.lines.filter(Boolean) ?? [];
  return <Sheet full title={service.name} sub="Latest log lines" onClose={onClose} footer={<button className="hx-button" onClick={() => void refresh()}><ScrollText size={17} />Refresh</button>}>
    {error ? <p role="alert" className="hx-error">{error}</p> : !data ? <Skeleton rows={2} /> : lines.length ? <pre className="hx-log" tabIndex={0}>{lines.join("\n")}</pre> : <p className="hm-empty">Nothing logged yet.</p>}
  </Sheet>;
}

const weekday = (day: string) => new Date(day + "T12:00").toLocaleDateString(undefined, { weekday: "short" });
function Usage() {
  const { data, error } = useOp<UsageReport>("usage");
  const [picked, pick] = useState(6);
  if (error && !data) return <><h2><Zap size={17} />Agent usage</h2><p className="hx-panel hm-note">{error}</p></>;
  if (!data) return <><h2><Zap size={17} />Agent usage</h2><Skeleton rows={1} /></>;
  const most = Math.max(1, ...data.days.map(d => d.codex + d.claude));
  const day = data.days[picked];
  return <><h2><Zap size={17} />Agent usage <small>7 days</small></h2><section className="hx-panel hx-usage">
    <div className="hx-legend"><span><i className="is-codex" />Codex<b>{short(data.tokens.codex)}</b></span><span><i className="is-claude" />Claude<b>{short(data.tokens.claude)}</b></span></div>
    <div className="hx-chart" role="group" aria-label="Tokens per day">{data.days.map((d, i) => <button key={d.day} aria-pressed={i === picked} onClick={() => pick(i)} onMouseEnter={() => pick(i)} onFocus={() => pick(i)}
      aria-label={`${weekday(d.day)}: Codex ${short(d.codex)}, Claude ${short(d.claude)} tokens`}>
      <span className="hx-column">{!!d.claude && <i className="is-claude" style={{ height: d.claude / most * 100 + "%" }} />}{!!d.codex && <i className="is-codex" style={{ height: d.codex / most * 100 + "%" }} />}</span><small>{weekday(d.day)}</small></button>)}</div>
    <p className="hx-reading" aria-live="polite"><b>{weekday(day.day)}</b><span>Codex {short(day.codex)}</span><span>Claude {short(day.claude)}</span></p>
    <p className="hm-note">Tokens read and written. At API prices this week is about ${Math.round(data.cost).toLocaleString()}; subscriptions don’t bill that.</p>
    {!!data.projects.length && <details><summary>Top projects <ChevronRight size={15} /></summary>{data.projects.map(p => <div className="hx-drive" key={p.name}><div className="hx-line"><b className="hx-one">{p.name}</b><span className="hx-end">{short(p.tokens)}</span></div><Bar value={p.share} label={p.name + " share"} /></div>)}</details>}
  </section></>;
}
