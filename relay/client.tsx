import "../src/app/workspace-tokens.css";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, LoaderCircle, Plus, QrCode, Share, ShieldCheck, SquarePlus } from "lucide-react";
import { ThemeProvider } from "../src/components/theme-provider";
import MobileConsole from "../src/app/mobile/mobile-console";
import { Confirm, type MobileCall } from "../src/app/mobile/ui";
import { appPath, identity, connectPhone, finishSignIn, setupPhone, startSignIn } from "./phone.mjs";
import { Notifications, safariTab } from "./notifications";
import { notices } from "./wire.mjs";
import "../src/app/themes.css";
import "./shell.css";

type Phone = { id: string; key: string; code?: string; offer?: string; relay?: string; secret?: string; token?: string };
type Computer = { name: string; phone: Phone };
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const root = createRoot(document.getElementById("app")!);
const installed = matchMedia("(display-mode: standalone)").matches || !!(navigator as Navigator & { standalone?: boolean }).standalone;
const phoneBrowser = safariTab || /Android/.test(navigator.userAgent);
const invitation = location.hash.startsWith("#pair=") ? location.href : "";
let phone: Phone | null = null;
let connection: ReturnType<typeof connectPhone> | null = null;
let offered: InstallPrompt | null = null;
const listeners = new Set<() => void>();
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); offered = e as InstallPrompt; listeners.forEach(f => f()); });
window.addEventListener("appinstalled", () => { offered = null; listeners.forEach(f => f()); });

/** Hangar opens instantly, even before the Mac answers, and phones treat it as a real app. */
if (isSecureContext && "serviceWorker" in navigator) {
  const scope = appPath();
  void navigator.serviceWorker.register(scope === "/go" ? "/go-worker.js" : "/sw.js", { scope }).catch(() => {});
}

function Screen({ title, text, children, back }: { title: string; text?: React.ReactNode; children?: React.ReactNode; back?: () => void }) {
  return <ThemeProvider><main className="hm hx start">
    {back && <button className="hm-icon start-back" aria-label="Back" onClick={back}><ArrowLeft /></button>}
    <section aria-live="polite">
      <img src="/icons/icon-192.png" width="76" height="76" alt="" />
      <h1>{title}</h1>{text && <p>{text}</p>}{children}
    </section></main></ThemeProvider>;
}

function useInstall() {
  const [prompt, set] = useState(offered);
  useEffect(() => { const f = () => set(offered); listeners.add(f); f(); return () => { listeners.delete(f); }; }, []);
  return prompt && (async () => { await prompt.prompt(); await prompt.userChoice; offered = null; set(null); });
}
function Steps() {
  return <ol className="start-steps">
    <li><span><Share size={20} /></span><p>Tap <b>Share</b> in the browser bar</p></li>
    <li><span><SquarePlus size={20} /></span><p>Choose <b>Add to Home Screen</b></p></li>
    <li><span><Plus size={20} /></span><p>Tap <b>Add</b>, then open Hangar from its icon</p></li>
  </ol>;
}
function CopyCode() {
  const [state, set] = useState<"" | "done" | "manual">("");
  return <><button className="hx-button is-main" onClick={async () => { try { await navigator.clipboard.writeText(invitation); set("done"); } catch { set("manual"); } }}>
    {state === "done" ? <><Check size={18} />Copied. Paste it in the app</> : <><Copy size={18} />Copy setup code first</>}</button>
    {state === "manual" && <input aria-label="Setup link" readOnly value={invitation} onFocus={e => e.target.select()} />}</>;
}
function Install() {
  const install = useInstall();
  return <Screen title="Put Hangar on your phone" text="It opens full screen, like any other app, and can send you alerts.">
    {invitation && !install && <CopyCode />}
    {install ? <button className="hx-button is-main" onClick={() => void install()}>Install Hangar</button> : safariTab ? <Steps /> :
      <ol className="start-steps"><li><span>⋮</span><p>Open the browser menu</p></li><li><span><Plus size={20} /></span><p>Choose <b>Install app</b> or <b>Add to Home screen</b></p></li></ol>}
    <button className="start-quiet" onClick={() => invitation && phone ? link() : root.render(<Link />)}>Continue in the browser</button>
  </Screen>;
}

/** Google's own mark, drawn here because this page loads nothing from other sites. */
const Google = () => <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z"/><path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6l8-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z"/></svg>;

function Link({ note = "" }: { note?: string }) {
  const [client, know] = useState<string | null>(null);
  const [asked, ask] = useState(appPath() !== "/go");
  const [byCode, code] = useState(false);
  const [error, fail] = useState(note);
  const [busy, wait] = useState(false);
  useEffect(() => {
    if (appPath() !== "/go") return;
    fetch("/go/link").then(r => r.json()).then(d => know(typeof d.clientId === "string" ? d.clientId : null)).catch(() => {}).finally(() => ask(true));
  }, []);
  if (byCode || asked && !client) return <Paste note={error} back={client ? () => code(false) : undefined} />;
  return <Screen title="Welcome to Hangar" text="Sign in and your Mac connects to this phone. You only do this once.">
    <button className="hx-button start-google" disabled={!client || busy} onClick={() => { wait(true); fail(""); startSignIn(client!).catch(() => { wait(false); fail("This browser blocks saved data. Allow it and try again."); }); }}>
      {busy || !asked ? <LoaderCircle size={19} className="hm-spin" /> : <Google />}Continue with Google</button>
    {error && <p role="alert" className="hx-error">{error}</p>}
    <button className="start-quiet" onClick={() => code(true)}><QrCode size={17} />Use a code from my Mac</button>
    <p className="start-note"><ShieldCheck size={15} />Only the account you allowed on your Mac can connect.</p>
  </Screen>;
}

function Paste({ note, back }: { note?: string; back?: () => void }) {
  const [code, enter] = useState("");
  const [error, report] = useState(note ?? "");
  return <Screen title="Link with a code" back={back} text="On your Mac, open Hangar, then Mobile view, then Mac. Choose Pair a phone.">
    <ol className="start-steps"><li><span>1</span><p>Scan the QR code with your camera</p></li><li><span>2</span><p>Copy the setup code it opens</p></li><li><span>3</span><p>Paste it here</p></li></ol>
    <input aria-label="Setup code" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Paste setup code" value={code} onChange={e => enter(e.target.value)} />
    {error && <p role="alert" className="hx-error">{error}</p>}
    <button className="hx-button is-main" disabled={!code.trim()} onClick={() => {
      try { phone = setupPhone(code, location.origin); link(); } catch { report("That is not a full setup code. Copy it again from the page the camera opened."); }
    }}>Link this phone</button>
  </Screen>;
}

function Forget() {
  const [asking, ask] = useState(false);
  return <><button className="hx-button" onClick={() => ask(true)}>Unlink this phone</button>
    {asking && <Confirm danger title="Unlink this phone?" text="You will need to sign in or scan a code to use Hangar here again." action="Unlink" onClose={() => ask(false)} onYes={async () => { await connection!.forget(); }} />}</>;
}
function InstallCard() {
  const install = useInstall();
  if (installed || !phoneBrowser && !install) return null;
  return <section className="hx-panel"><b>Install Hangar</b><p className="hm-note">Full screen, with its own icon.</p>
    {install ? <button className="hx-button is-main" onClick={() => void install()}>Install</button> : <><Steps />
      {safariTab && <p className="hm-note">The app keeps its own sign-in, so link once more after you open it.</p>}</>}</section>;
}

function link() {
  if (!phone) return root.render(<Link />);
  render("connecting");
  connection = connectPhone(phone, render);
}
function choose(computers: Computer[]) {
  if (computers.length === 1) { phone = computers[0].phone; return link(); }
  root.render(computers.length ? <Screen title="Which computer?">{computers.map(c => <button key={c.phone.relay} className="hx-button" onClick={() => { phone = c.phone; link(); }}>{c.name}</button>)}</Screen>
    : <Link note="No computer is set up for this account yet." />);
}

let opened = false;
/** Once open, the app stays on screen through a dropped connection, with whatever was being typed. */
function render(state: string, detail?: unknown) {
  if (state === "paired") {
    const first = !opened && !!(phone?.code || phone?.secret) && !localStorage.getItem("hangar-welcomed");
    if (phone?.code) delete phone.code;
    if (opened) return;
    opened = true;
    try { localStorage.setItem("hangar-welcomed", "1"); } catch { /* Shown again next time. */ }
    root.render(<ThemeProvider><MobileConsole request={connection!.request} call={connection!.call as MobileCall} homePath={appPath()} startOnConnect={first} phoneSettings={<>
      <InstallCard />
      <div id="alerts"><Notifications call={connection!.notifications} /></div>
      {detail === false && <p role="alert" className="hx-callout">This browser could not save the link. Allow website data, or you will need to link again.</p>}
      <Forget />
      <details className="hm-credit"><summary>Connection credits</summary><pre>{notices}</pre></details>
    </>} /></ThemeProvider>);
    return;
  }
  if (state === "denied" || state === "revoked" || state === "refused") {
    opened = false;
    const known = phone;
    phone = null;
    return root.render(<Link key={state + Date.now()} note={state === "refused" ? String(detail || "Your Mac did not accept this sign-in.") : state === "revoked" ? "This phone was unlinked on your Mac."
      : known?.code ? "That code expired. Get a new one from your Mac." : "Your Mac does not recognise this phone any more. Link it again."} />);
  }
  if (opened) return;
  if (state === "waiting") return root.render(<Screen title="Check your Mac" text="Approve only if it shows the same six digits."><strong className="start-code">{phone?.code}</strong></Screen>);
  if (state === "offline") return root.render(<Screen title="Your Mac is not answering" text="Check that it is awake, online and running Hangar. This keeps trying."><button className="hx-button" onClick={() => location.reload()}>Try now</button></Screen>);
  root.render(<Screen title="Connecting to your Mac" text={<LoaderCircle className="hm-spin start-wait" aria-label="Connecting" />} />);
}

async function open() {
  let computers: Computer[] | null = null;
  try { computers = await finishSignIn(); }
  catch (e) { return root.render(<Link note={e instanceof Error ? e.message : "Sign-in did not finish."} />); }
  if (computers) return choose(computers);
  try { phone = identity(); } catch { phone = null; }
  if (phoneBrowser && !installed && (!phone || phone.offer)) return root.render(<Install />);
  link();
}
void open();
