"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import type { MobileOp } from "@/lib/mobile-ops";

/** One named request to the Mac, from src/lib/mobile-ops.ts. Long answers arrive in pieces through onPart. */
export type MobileCall = (name: MobileOp, args?: Record<string, unknown>, options?: { signal?: AbortSignal; onPart?: (part: never) => void }) => Promise<unknown>;
export const CallContext = createContext<MobileCall>(() => Promise.reject(Error("Reconnect to Hangar.")));
export function useCall() {
  const call = useContext(CallContext);
  return useCallback(<T,>(name: MobileOp, args?: Record<string, unknown>, options?: Parameters<MobileCall>[2]) => call(name, args, options) as Promise<T>, [call]);
}

/** The last answer stays while the app is open, so switching tabs never flashes an empty page. */
const answers = new Map<string, unknown>();
export function useOp<T>(name: MobileOp | null, args?: Record<string, unknown>, every = 0) {
  const call = useCall();
  const body = JSON.stringify(args ?? {});
  const key = name + body;
  const [, redraw] = useState(0);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const live = useRef(key);
  live.current = key;
  const refresh = useCallback(async () => {
    if (!name || document.hidden) return;
    wait(true);
    try {
      answers.set(key, await call<T>(name, JSON.parse(body)));
      if (live.current === key) fail("");
    } catch (e) { if (live.current === key) fail(problem(e)); }
    finally { if (live.current === key) { wait(false); redraw(n => n + 1); } }
  }, [call, name, body, key]);
  useEffect(() => {
    fail("");
    void refresh();
    const wake = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", wake);
    const timer = every ? setInterval(() => void refresh(), every) : undefined;
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", wake); };
  }, [refresh, every]);
  return { data: (answers.get(key) as T | undefined) ?? null, error, busy, refresh };
}
export const problem = (e: unknown) => e instanceof Error && e.message ? e.message : "Something went wrong. Try again.";

/** The phone's back gesture closes the top sheet instead of leaving the app. */
const open: { close: () => void }[] = [];
const queued: (() => void)[] = [];
let ignored = 0, listening = false;
function popped() {
  if (ignored) { if (!--ignored) queued.splice(0).forEach(run => run()); return; }
  open.pop()?.close();
}
export function useBack(close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!listening) { listening = true; window.addEventListener("popstate", popped); }
    const entry = { close: () => latest.current() };
    let gone = false;
    const push = () => { if (!gone) { open.push(entry); history.pushState({ sheet: true }, ""); } };
    const timer = setTimeout(() => ignored ? queued.push(push) : push());
    return () => {
      gone = true;
      clearTimeout(timer);
      const at = open.indexOf(entry);
      if (at >= 0) { open.splice(at, 1); ignored++; history.back(); }
    };
  }, []);
}

/** Follows the part of the screen the keyboard leaves free, so a composer is never hidden behind it. */
function useVisibleArea(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => {
      ref.current?.style.setProperty("top", view.offsetTop + "px");
      ref.current?.style.setProperty("height", view.height + "px");
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => { view.removeEventListener("resize", fit); view.removeEventListener("scroll", fit); };
  }, [ref]);
}

export function Sheet({ title, sub, onClose, children, footer, full, action, body }: {
  title: string; sub?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; full?: boolean; action?: ReactNode; body?: RefObject<HTMLDivElement | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useBack(onClose);
  useVisibleArea(ref);
  useEffect(() => {
    const dialog = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => { dialog.close(); before?.focus?.({ preventScroll: true }); };
  }, []);
  return <dialog ref={ref} className={"hx-sheet" + (full ? " is-full" : "")} aria-label={title}
    onCancel={e => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}
    onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className="hx-sheet-panel">
      <div className="hx-sheet-head">
        <div><h2>{title}</h2>{sub && <small>{sub}</small>}</div>
        {action}
        <button type="button" className="hm-icon" aria-label="Close" onClick={onClose}><X /></button>
      </div>
      <div className="hx-sheet-body" ref={body}>{children}</div>
      {footer && <div className="hx-sheet-foot">{footer}</div>}
    </div>
  </dialog>;
}

export function Confirm({ title, text, action, danger, onYes, onClose }: {
  title: string; text: ReactNode; action: string; danger?: boolean; onYes: () => Promise<unknown>; onClose: () => void;
}) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  return <Sheet title={title} onClose={onClose} footer={<div className="hx-pair">
    <button type="button" className="hx-button" onClick={onClose}>Cancel</button>
    <button type="button" className={"hx-button is-main" + (danger ? " is-danger" : "")} disabled={busy} onClick={async () => {
      wait(true); fail("");
      try { await onYes(); onClose(); } catch (e) { fail(problem(e)); wait(false); }
    }}>{busy ? "Working…" : action}</button>
  </div>}>
    <p className="hx-text">{text}</p>
    {error && <p role="alert" className="hx-error">{error}</p>}
  </Sheet>;
}

export function Segments<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { id: T; label: string; icon?: ReactNode; count?: number }[]; onChange: (id: T) => void;
}) {
  return <div className="hx-segments" role="group" aria-label={label}>{options.map(o =>
    <button type="button" key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.icon}{o.label}{!!o.count && <small>{o.count}</small>}</button>)}</div>;
}

export function Toggle({ label, on, busy, disabled, onChange }: { label: string; on: boolean; busy?: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} aria-busy={busy} disabled={disabled || busy}
    className="hx-toggle" onClick={() => onChange(!on)}><i /></button>;
}

export function Bar({ value, label, tone }: { value: number; label: string; tone?: "warn" }) {
  const share = Math.min(100, Math.max(0, Math.round(value * 100)));
  return <span className={"hx-bar" + (tone ? " is-" + tone : "")} role="img" aria-label={`${label}: ${share}%`}><i style={{ width: share + "%" }} /></span>;
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="hm-loading" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} aria-hidden="true"><i /><span /><span /></div>)}</div>;
}
export const size = (bytes: number) => bytes >= 1e12 ? (bytes / 1e12).toFixed(1) + " TB" : bytes >= 1e9 ? Math.round(bytes / 1e9) + " GB" : bytes >= 1e6 ? (bytes / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1e3)) + " KB";
export const short = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
