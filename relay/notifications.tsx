import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { fromB64 } from "./wire.mjs";
import { appPath } from "./phone.mjs";

type Service = (action: string, body?: unknown) => Promise<{
  enabled: boolean; matches?: boolean; publicKey: string; accepted?: number; issue?: boolean;
}>;
export const safariTab = (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) &&
  !(navigator as Navigator & { standalone?: boolean }).standalone &&
  !matchMedia("(display-mode: standalone)").matches;

const examples = [
  ["limit", "Claude limit"], ["approval", "Handoff ready"], ["input", "Needs input"],
  ["completed", "Job completed"], ["failed", "Job failed"], ["reels", "Reels to review"],
];

export function Notifications({ call }: { call: Service }) {
  const supported = isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const [busy, wait] = useState(false);
  const [worker, ready] = useState<ServiceWorkerRegistration>();
  const [s, set] = useState<Awaited<ReturnType<Service>>>();
  const [note, say] = useState("");
  const [retry, attempt] = useState(0);
  const [failed, fail] = useState(false);
  const denied = supported && Notification.permission === "denied";
  const enabled = s?.enabled && s.matches && !denied;

  useEffect(() => {
    if (!supported || safariTab) return;
    let active = true;
    async function check() {
      try {
        const scope = appPath();
        await navigator.serviceWorker.register(scope === "/go" ? "/go-worker.js" : "/sw.js", { scope });
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        const status = await call("status", { endpoint: sub?.endpoint });
        if (active) {
          ready(reg); set(status); fail(false);
          if (!status.matches && status.enabled) say("The subscription changed. Enable notifications again on this device.");
        }
      } catch {
        if (active) { fail(true); say("Could not check notifications. Reconnect to Hangar and try again."); }
      }
    }
    void check();
    return () => { active = false; };
  }, [call, supported, retry]);

  async function change(action: "on" | "off" | "test", kind = "test") {
    if (!worker || !s || busy) return;
    wait(true); say(""); fail(false);
    try {
      if (action === "on") {
        const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
        if (permission !== "granted") { say("Permission was not granted."); return; }
        let sub = await worker.pushManager.getSubscription();
        const key = fromB64(s.publicKey);
        if (sub && sub.options.applicationServerKey && String(new Uint8Array(sub.options.applicationServerKey)) !== String(key)) {
          await sub.unsubscribe();
          sub = null;
        }
        sub ||= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: new Uint8Array(key) });
        set({ ...await call("on", sub.toJSON()), matches: true });
        say("Ready. Send a test and check Notification Center.");
      } else if (action === "off") {
        await call("off");
        set({ ...s, enabled: false, matches: false, issue: false, accepted: undefined });
        say("Notifications are off for this device.");
        await (await worker.pushManager.getSubscription())?.unsubscribe();
      } else {
        set({ ...await call("test", { kind }), matches: true });
        say("The push service accepted the test. Check Notification Center and tap the alert to open Hangar.");
      }
    } catch (error) {
      fail(true);
      say(error instanceof Error && !(error instanceof DOMException) ? error.message : "Check notification permissions and your connection, then retry.");
    } finally { wait(false); }
  }

  return <section className="hp" aria-label="Notifications">
    <h2><Bell size={17}/>Notifications</h2>
    <div className="hm-panel">
      {safariTab ? <p>For iPhone alerts, scan a new QR code on your Mac. Copy the setup code in Safari and pair inside the Home Screen app.</p>
        : !supported ? <p>Web Push is unavailable here. On iPhone, use iOS 16.4 or later and open Hangar from its Home Screen icon.</p>
        : <>
          <strong className={enabled ? "hm-on" : ""}>{!s ? failed ? "Unavailable" : "Checking…" : enabled ? "On for this device" : "Off for this device"}</strong>
          <p>Claude limits, handoffs for review, requests for input, completed or failed jobs, and one daily reminder when Reels need your review. Project names and prompts stay off the Lock Screen.</p>
          {denied && <p className="hm-warn">Allow Hangar in Settings → Notifications, then reopen Connect.</p>}
          {s?.issue && <p className="hm-warn">The last push failed. Try a test.</p>}
          {note && <p role="status" className={failed ? "hm-warn" : ""}>{note}</p>}
          {failed && <button disabled={busy} onClick={() => { say(""); attempt(i => i + 1); }}>Check again</button>}
          {s && !denied && <button disabled={busy} className="hp-main" onClick={() => void change(enabled ? "test" : "on")}>
            {busy ? "Working…" : enabled ? "Send test alert" : "Enable notifications"}
          </button>}
          {enabled && <details className="hm-credit"><summary>Test each alert</summary>
            <p>Examples only. No agent starts and no handoff is approved.</p>
            {examples.map(([kind, label]) => <button key={kind} disabled={busy} onClick={() => void change("test", kind)}>{label}</button>)}
          </details>}
          {s?.enabled && <button disabled={busy} onClick={() => void change("off")}>Turn off notifications</button>}
          <p>Keep your Mac awake, online and running Hangar. New activity is checked every 15 seconds.</p>
        </>}
    </div>
  </section>;
}
