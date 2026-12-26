"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QrCode, ShieldCheck, Smartphone } from "lucide-react";
import QRCode from "qrcode";

type Status = {
  configured: boolean; ready: boolean; origin: string; phoneUrl?: string; temporary?: boolean; starting?: boolean;
  funnel?: boolean; auth?: string; issue?: string; autoStart?: boolean;
  signIn?: { emails: string[] } | null;
  devices?: { id: string; created: number; code: string; name?: string; email?: string; notifications?: boolean; accepted?: number; issue?: boolean }[];
  request?: { ref: string; code: string };
  offer?: { id: string; url?: string; until: number };
};

export default function PairPhone() {
  const [state, setState] = useState<Status>();
  const [busy, block] = useState(false);
  const [error, report] = useState("");
  const [local, setLocal] = useState(false);
  const [qr, setQr] = useState("");
  const [revoke, confirm] = useState("");
  const running = useRef(false);
  const sequence = useRef(0);
  const url = state?.offer?.url;
  useEffect(() => {
    setQr("");
    let active = true;
    if (url) QRCode.toDataURL(url, { margin: 4, width: 456, errorCorrectionLevel: "M" })
      .then(src => { if (active) setQr(src); }).catch(() => report("Could not draw this code. Try again."));
    return () => { active = false; };
  }, [url]);
  const send = useCallback(async (action = "status", id?: string) => {
    if (running.current && action === "status") return;
    const number = ++sequence.current;
    running.current = true;
    if (action !== "status") { block(true); report(""); }
    try {
      const response = await fetch("/api/mobile/pair", { method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Hangar": "1" }, body: JSON.stringify({ action, id }),
        signal: AbortSignal.timeout(40000) });
      const data = await response.json();
      if (number !== sequence.current) return;
      if (!response.ok) { report(data.error || "Refresh Connect to try again."); return; }
      setState(data);
      if (action !== "status") confirm("");
    } catch { if (number === sequence.current) report("Hangar is unavailable. Try again."); }
    finally { if (number === sequence.current) { running.current = false; block(false); } }
  }, []);
  useEffect(() => {
    if (!["127.0.0.1","localhost","[::1]"].includes(location.hostname)) return;
    setLocal(true);
    void send();
    const timer = setInterval(() => { if (!document.hidden) void send(); }, 2000);
    return () => clearInterval(timer);
  }, [send]);
  if (!local) return null;
  const offer = state?.offer;
  const request = state?.request;
  const button = (label: string, action: string, id?: string, primary = false) =>
    <button type="button" className={primary ? "hp-main" : ""} disabled={busy}
      onClick={() => void send(action, id)}>{label}</button>;
  return <section className="hp" aria-label="Pair a browser">
    <h2><QrCode size={18} />Link a phone</h2>
    <div className="hm-panel">
      {error && <p role="alert" className="hm-warn">{error}</p>}
      {!state ? <p>Checking relay…</p> : !state.configured ? <>
        <strong>Pair once in Safari</strong>
        <p>Keep the same address after a restart. Tailscale Funnel runs on this computer. Your phone only needs Safari.</p>
        <p>The pairing page is public. Only approved phones can use Hangar. Hangar restores the link at login until you stop it.</p>
        <p>Funnel publishes the computer’s DNS name in a certificate. Review who can use Funnel when Tailscale asks you to enable it.</p>
        {button("Start stable link", "funnel", undefined, true)}
        <details className="hm-credit">
          <summary>Use a Cloudflare Quick Tunnel instead</summary>
          <p>No time limit. When the tunnel stops or this computer restarts, the address changes and you’ll need to scan again.</p>
          {button(busy || state.starting ? "Opening link…" : "Start Quick Tunnel", "temporary")}
        </details>
      </> : <>
        <strong className={state.ready ? "hm-on" : "hm-warn"}>{state.ready ? "Relay connected" : state.auth ? "One-time setup required" : "Connecting to relay…"}</strong>
        {state.auth && <>
          <p>Review the HTTPS certificate and network permissions on Tailscale. Return here after enabling Funnel.</p>
          <a href={state.auth} target="_blank" rel="noreferrer noopener" className="hp-auth">Review Tailscale settings ↗</a>
        </>}
        {state.issue && <p role="status">{state.issue}</p>}
        {state.ready && <p className="hm-address">{state.phoneUrl || state.origin + "/mobile"}</p>}
        {state.phoneUrl?.endsWith("/go") && <p>Save this address for later. The QR code is only for pairing a new browser or Home Screen app.</p>}
        {state.funnel && state.autoStart && <p>Resumes at login. For iPhone alerts, add Hangar to your Home Screen and pair from the icon. Keep this Mac awake for alerts.</p>}
        {state.signIn && <p className="hm-on">Google sign-in is on for {state.signIn.emails.join(", ")}. Open the address on your phone and continue with Google. No code needed.</p>}
        {state.temporary && <p>Quick Tunnel · No time limit. A new tunnel or Mac restart requires a new scan.</p>}
        {request && offer ? <div aria-live="polite">
          <b>Does your phone show this code?</b>
          <strong className="hp-code">{request.code}</strong>
          <p>Approve only a matching code on your phone. It can see your projects, start agents that edit files, push code, and start or stop services.</p>
          {state.ready && button("Approve phone", "approve", request.ref, true)}
          {button("Decline", "cancel", offer.id)}
        </div> : offer ? <>
          {qr && state.ready && <img className="hp-qr" alt="Pairing QR code for your iPhone camera" width={228} height={228} src={qr}/>}
          <p>Scan in Camera → Safari → Copy setup code. Use Share → Add to Home Screen. Open Hangar from its icon and paste the code. Keep it private.</p>
          <p>Expires at {new Date(offer.until).toLocaleTimeString()}. After approval, turn on alerts under Mac on your phone.</p>
          {button("Cancel pairing", "cancel", offer.id)}
        </> : <>
          {state.ready && <p>For a new browser, scan a one-time code and compare six digits before approving.</p>}
          {state.ready && button("Pair a phone", "offer", undefined, true)}
        </>}
        {state.temporary && button("Stop Quick Tunnel", "stop")}
        {state.funnel && button(state.autoStart ? "Stop relay and turn off auto-start" : "Cancel setup", "stop")}
      </>}
    </div>
    {!!state?.devices?.length && <><h2><ShieldCheck size={17}/>Linked phones</h2>
      {state.devices.map(d => <div className="hm-panel" key={d.id}>
        <strong className="hm-agent"><Smartphone size={17}/>{d.name ?? "Browser"} · {d.email ?? d.code}</strong>
        <p>Added {new Date(d.created).toLocaleString()}</p>
        <p className={d.issue ? "hm-warn" : d.notifications ? "hm-on" : ""}>{d.issue ? "Notifications need attention" : d.notifications ? "Notifications on" : "Notifications off"}
          {d.accepted && <> · Last accepted by push service {new Date(d.accepted).toLocaleString()}</>}</p>
        {revoke === d.id ? <>{button("Confirm revocation","revoke",d.id,true)}<button onClick={() => confirm("")}>Cancel</button></>
          : <button onClick={() => confirm(d.id)}>Revoke access</button>}
      </div>)}</>}
  </section>;
}
