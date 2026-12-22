"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Users, X } from "lucide-react";
import type { SourceState } from "@/lib/products-shared";

const endpoint = "/api/products/analytics";
const google = "https://console.cloud.google.com";
type Connection = { configured: boolean; authorized: boolean; project?: string };
type Result = "connected" | "denied" | "failed" | null;

async function call<T>(action?: Record<string, unknown>): Promise<T> {
  const response = await fetch(endpoint, action ? {
    method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify(action), cache: "no-store",
  } : { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Google Analytics setup is unavailable.");
  return data as T;
}

export function ConnectAnalytics({ state, open, onOpen, onClose, onRefresh, result, distribution }: {
  state: SourceState; open: boolean; onOpen: () => void; onClose: () => void; onRefresh: () => void;
  result: Result; distribution: boolean;
}) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [handoff, setHandoff] = useState("");
  const [showSetup, setShowSetup] = useState(false);
  const project = connection?.project ? `?project=${encodeURIComponent(connection.project)}` : "";

  async function check() {
    setError("");
    try {
      const next = await call<Connection>();
      setConnection(next);
      if (next.authorized) { setMessage("Reading GA4 properties and people counts…"); onRefresh(); }
      else setMessage("Finish Google sign-in in your regular browser, then check here again.");
    } catch (cause) { setError((cause as Error).message); }
  }

  useEffect(() => {
    if (!open) return;
    let current = true;
    void call<Connection>().then((status) => { if (current) setConnection(status); })
      .catch((cause) => { if (current) setError((cause as Error).message); });
    return () => { current = false; };
  }, [open]);

  async function importClient(file: File | undefined) {
    if (!file) return;
    setWorking(true); setError(""); setMessage("");
    try {
      if (file.size > 7680) throw new Error("Choose a Google Desktop OAuth JSON under 8 KB.");
      const client = JSON.parse(await file.text());
      setConnection(await call<Connection>({ action: "import", client }));
      setShowSetup(false);
    } catch (cause) {
      setError(cause instanceof SyntaxError ? "Choose the JSON downloaded from Google Cloud." : (cause as Error).message);
    } finally { setWorking(false); }
  }

  async function connect() {
    setWorking(true); setError(""); setMessage(""); setHandoff("");
    try {
      const next = await call<{ opened: boolean; url?: string }>({ action: "connect", returnTo: distribution ? "distribution" : "products" });
      if (next.opened) setMessage("Finish Google sign-in in your regular browser, then select Check connection.");
      else {
        setHandoff(next.url || "");
        setMessage("Open the sign-in link in Safari or Chrome, then return here.");
      }
    } catch (cause) { setError((cause as Error).message); }
    finally { setWorking(false); }
  }

  if (state.state === "off" || (state.ok && !open)) return null;
  return <section className="pr-connect" aria-label="Google Analytics connection">
    <Users size={18} aria-hidden="true" />
    <div className="pr-connect-text">
      <b>{state.ok ? "Google Analytics connected" : "Connect Google Analytics"}</b>
      <span>{state.ok ? state.message : state.state === "signin" ? "Connect a Google account with read access to your GA4 properties." : state.message}</span>
    </div>
    {!open && <button type="button" className="pr-connect-copy" onClick={onOpen}>Set up Google Analytics</button>}
    <button type="button" className="pr-connect-close" aria-label="Hide Analytics setup" onClick={onClose}><X size={15} /></button>
    {open && <div className="pr-connect-setup">
      {result === "denied" && <p>Google did not grant access. Check the OAuth app’s Audience settings and use the account that has GA4 access.</p>}
      {result === "failed" && <p>The sign-in did not complete. Start it again from Hangar.</p>}
      {state.link && <a href={state.link} target="_blank" rel="noreferrer">{state.state === "enable" ? "Enable the required API" : "Open Google Analytics"} <ArrowUpRight size={13} /></a>}
      {!connection && !error && <p role="status">Checking local Google Analytics setup…</p>}
      {connection && (!connection.configured || showSetup) && <>
        <ol>
          <li>In Safari or Chrome, use <a href={`${google}/auth/overview/personal`} target="_blank" rel="noreferrer">Google Cloud’s Personal setup</a> with the Google account that can view your GA4 properties. Choose <strong>Desktop app</strong> and download the OAuth client JSON.</li>
          <li>In the same Cloud project, enable the <a href={`${google}/apis/library/analyticsadmin.googleapis.com${project}`} target="_blank" rel="noreferrer">Analytics Admin API</a> and <a href={`${google}/apis/library/analyticsdata.googleapis.com${project}`} target="_blank" rel="noreferrer">Analytics Data API</a>.</li>
          <li>Choose the JSON below, then open Google sign-in to grant read-only access.</li>
        </ol>
        <details><summary>Using an existing Google Cloud app?</summary>
          <p><a href={`${google}/auth/clients/create${project}`} target="_blank" rel="noreferrer">Create a Desktop OAuth client</a> in that project. If its audience is External and in Testing, add your Google account as a test user.</p>
        </details>
        <label className="pr-connect-upload">Desktop OAuth JSON<input type="file" accept=".json,application/json" disabled={working} onChange={(event) => {
          const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void importClient(file);
        }} /></label>
      </>}
      {connection?.configured && <div className="pr-connect-actions">
        <button type="button" className="pr-connect-copy" disabled={working} onClick={() => void connect()}>Open Google sign-in</button>
        <button type="button" className="pr-connect-copy" disabled={working} onClick={() => void check()}>Check connection</button>
        <button type="button" className="pr-more" onClick={() => setShowSetup((previous) => !previous)}>{showSetup ? "Hide client setup" : "Change OAuth client"}</button>
      </div>}
      {handoff && <a className="pr-connect-copy" href={handoff} target="_blank" rel="noreferrer">Open sign-in link <ArrowUpRight size={13} /></a>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>}
  </section>;
}
