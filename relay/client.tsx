import "../src/app/workspace-tokens.css";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { ThemeProvider } from "../src/components/theme-provider";
import MobileConsole, { MobileHeader } from "../src/app/mobile/mobile-console";
import { appPath, identity, connectPhone, setupPhone } from "./phone.mjs";
import { Notifications, safariTab } from "./notifications";
import { notices } from "./wire.mjs";
import "../src/app/themes.css";
import "./shell.css";

const root = createRoot(document.getElementById("app")!);
function credentials() {
  try { return identity(); } catch { return null; }
}
const invitation = location.hash.startsWith("#pair=") ? location.href : "";
let phone: { id: string; key: string; code?: string; offer?: string; relay?: string } | null = credentials();
let connection: ReturnType<typeof connectPhone> | null = null;
function start() {
  if (!phone) return render("scan");
  render("connecting");
  connection = connectPhone(phone, render);
}

function Install() {
  const [copied, done] = useState(false);
  const [manual, fallback] = useState(false);
  return <div className="hp">
    <p>For notifications, pair inside the Home Screen app.</p>
    <button className="hp-main" onClick={async () => {
      try { await navigator.clipboard.writeText(invitation); done(true); } catch { fallback(true); }
    }}>{copied ? "Setup code copied" : "Copy setup code"}</button>
    {manual && <><p>Select the entire link and copy it.</p><input aria-label="Setup link" readOnly value={invitation} onFocus={e => e.target.select()} /></>}
    <ol><li>Tap Share → Add to Home Screen.</li><li>Leave Open as Web App on and tap Add.</li><li>Launch Hangar from its icon and paste the private setup code within five minutes.</li></ol>
    <button onClick={start}>Continue in Safari without alerts</button>
  </div>;
}

function Paste() {
  const [code, enter] = useState("");
  const [error, report] = useState("");
  return <div className="hp">
    <p>On your Mac, open Hangar → Mobile view → Connect → Pair a phone. Scan the QR with your iPhone and copy the setup code in Safari.</p>
    <input aria-label="Setup code" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
      placeholder="Touch and hold to paste" value={code} onChange={e => enter(e.target.value)} />
    <button className="hp-main" disabled={!code.trim()} onClick={() => {
      try { phone = setupPhone(code, location.origin); start(); }
      catch { report("Use the full setup link copied from Safari for this Mac."); }
    }}>Pair with Mac</button>
    {error && <p role="alert">{error}</p>}
    <p>Paste it here, then compare the six digits on both screens. Once paired, return here from this browser or Home Screen icon.</p>
  </div>;
}
const messages: Record<string, [string, string]> = {
  scan: ["Pair this phone", "On your computer, open Hangar → Mobile view → Connect. Choose Pair a phone and scan the QR code with Camera."],
  connecting: ["Contacting Hangar…", "Keep your computer awake and Hangar running."],
  waiting: ["Check the code on your Mac", "Approve only if both screens show these six digits. This page opens automatically after approval."],
  denied: ["Pair again", "This invitation or device is no longer valid. Scan a new code from Connect on your computer."],
  offline: ["Reconnecting…", "Hangar needs an internet connection on both devices. Check that your computer is awake."],
};

function render(state: string, saved = false) {
  if (state === "paired") {
    const justPaired = !!phone?.code;
    if (phone?.code) delete phone.code;
    root.render(<ThemeProvider><MobileConsole request={connection!.request} homePath={appPath()} startOnConnect={justPaired} phoneSettings={<>
      <Notifications call={connection!.notifications} />
      <section className="hm-panel"><strong>Paired browser</strong>
        <p>Hangar runs on your computer. Use Connect there to revoke this browser.</p>
        {!saved ? <p role="alert">Safari could not save this pairing. Keep this tab open and allow website data before pairing again.</p>
          : location.hostname.endsWith(".trycloudflare.com") ? <p>Saved for this link. If the Mac restarts, use a new QR code or switch to a stable address.</p>
          : <p>Pairing saved. Reopen {appPath() === "/go" ? "hangar.humanquest.net/go" : "Hangar"} in this browser or use the same Home Screen icon.</p>}
        <button className="hm-back" onClick={() => connection!.forget()}>Forget this computer</button>
        <details className="hm-credit"><summary>Relay credits</summary><pre>{notices}</pre></details>
      </section></>
    } /></ThemeProvider>);
    return;
  }
  const [title, text] = state === "install" ? ["Set up iPhone alerts", ""] : messages[state];
  root.render(<ThemeProvider><main className="hm">
    <MobileHeader />
    <article className="relay" aria-live="polite">
      <img className="relay-mark" src="/icons/icon-192.png" width="68" height="68" alt="" />
      <h1>{title}</h1>
      {state === "waiting" && <strong>{phone?.code}</strong>}
      {state === "install" ? <Install/> : (state === "scan" || state === "denied") && !safariTab ? <Paste/> : <p>{text}</p>}
      {state === "offline" && !phone?.offer && <button className="hm-back" onClick={() => location.reload()}>Reconnect now</button>}
    </article>
  </main></ThemeProvider>);
}
if (safariTab && invitation && phone?.offer) render("install");
else start();
