/**
 * Install screen, Google sign-in and reopening, on the real /go page with its real security policy.
 * Google, the website and the tunnel are all answered from this process. Nothing leaves the computer.
 */
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import WebSocket from "ws";
import { broker } from "../relay/broker.mjs";
import { createHost } from "../relay/host.mjs";
import { verifyOwner } from "../relay/owner.mjs";
import { randomId } from "../relay/wire.mjs";
import nextConfig from "../next.config.ts";

const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT || "playwright");
const engine = process.argv[2] || "chromium";
const site = "https://hangar.humanquest.net", relay = "https://demo-mac.tail00000.ts.net:8443";
const out = "screenshots/mobile-app/";
/** Waits for sheets to finish sliding. Endless spinners are ignored. */
const settle = page => page.evaluate(() => Promise.race([new Promise(done => setTimeout(done, 900)), new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))).then(() =>
  Promise.allSettled(document.getAnimations().filter(a => a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished)))]));
mkdirSync(out, { recursive: true });
const clientId = "1234567890-sample.apps.googleusercontent.com", owner = { clientId, emails: ["owner@example.com"] };
const { publicKey, privateKey } = await generateKeyPair("RS256");
const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: "k", alg: "RS256" }] });
const headers = (await nextConfig.headers()).find(h => h.source === "/go")?.headers ?? [];
const policy = headers.find(h => h.key === "Content-Security-Policy")?.value;
if (!policy) throw Error("The /go security policy was not found");

const dir = mkdtempSync(join(tmpdir(), "hangar-signin-")), token = randomId();
writeFileSync(join(dir, "owner.json"), JSON.stringify(owner));
const upstream = createServer((req, res) => { req.resume(); res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(req.url === "/api/mobile" ? { rows: [], observedAt: new Date().toISOString(), antigravityError: null, host: "Demo Mac" } : { rows: [], products: [], marketing: [], errors: [], accounts: [], waiting: 0, due: 0, projects: [], tools: [], voices: [], makes: [], agents: [], services: [], totals: {}, connection: {}, name: "Demo Mac", memory: { total: 128, free: 70 }, jobs: { running: 0, limit: 2 } })); });
upstream.listen(0, "127.0.0.1"); await once(upstream, "listening");
let origin;
const server = broker({ token, dir: "var/relay-preview/web", origin: () => origin });
server.listen(0, "127.0.0.1"); await once(server, "listening");
origin = "http://127.0.0.1:" + server.address().port;
const host = createHost({ dir, port: upstream.address().port, validate: () => null, settings: { origin, token }, verify: (t, o, more) => verifyOwner(t, o, { ...more, keys }) });
while (!host.manage("status").ready) await new Promise(done => setTimeout(done, 30));

let email = "owner@example.com";
const problems = [], check = (ok, what) => { console.log((ok ? "ok   " : "FAIL ") + what); if (!ok) problems.push(what); };
const types = { js: "text/javascript", css: "text/css", html: "text/html", png: "image/png", webmanifest: "application/manifest+json", txt: "text/plain" };
async function prepare(context) {
  await context.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.host === "accounts.google.com") {
      const ask = url.searchParams, jwt = await new SignJWT({ email, email_verified: true, nonce: ask.get("nonce") }).setProtectedHeader({ alg: "RS256", kid: "k" })
        .setIssuer("https://accounts.google.com").setAudience(ask.get("client_id")).setIssuedAt().setExpirationTime("1h").sign(privateKey);
      const back = ask.get("redirect_uri") + "#" + new URLSearchParams({ state: ask.get("state"), id_token: jwt });
      return route.fulfill({ contentType: "text/html", body: `<a id="back" href="${back.replace(/&/g, "&amp;")}">Continue</a>` });
    }
    if (url.origin !== site) return route.abort();
    if (url.pathname === "/go/link") {
      if (request.method() === "GET") return route.fulfill({ json: { clientId } });
      const known = await verifyOwner(request.postDataJSON().token, owner, { keys });
      return known ? route.fulfill({ json: { computers: [{ name: "Demo Mac", relay, key: host.publicKey() }] } }) : route.fulfill({ status: 403, json: { error: "This Google account has no Hangar to open." } });
    }
    const file = url.pathname === "/go" ? "var/relay-preview/branded/go.html" : [ "var/relay-preview/branded", "public" ].map(d => d + url.pathname).find(existsSync);
    if (!file) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ body: readFileSync(file), headers: { "content-type": types[file.split(".").pop()], ...(url.pathname === "/go" ? { "content-security-policy": policy } : {}) } });
  });
  await context.routeWebSocket(/.*/, ws => {
    if (!ws.url().startsWith(relay.replace("https", "wss") + "/")) return ws.close();
    const real = new WebSocket(origin.replace("http", "ws") + "/v1/phone", { origin }), early = [];
    real.on("open", () => early.splice(0).forEach(m => real.send(m)));
    real.on("message", d => { try { ws.send(String(d)); } catch {} });
    real.on("close", () => ws.close().catch(() => {}));
    ws.onMessage(m => real.readyState === 1 ? real.send(m) : early.push(m));
    ws.onClose(() => real.close());
  });
}
const iphone = playwright.devices["iPhone 15"], android = playwright.devices["Pixel 7"];
const browser = await playwright[engine].launch();
async function open(device, { app = false, dark = false } = {}) {
  const { defaultBrowserType: _, ...shape } = device;
  const context = await browser.newContext({ ...shape, deviceScaleFactor: 1, serviceWorkers: "block" });
  await prepare(context);
  if (app) await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  if (dark) await context.addInitScript(() => localStorage.setItem("bt-theme", "dark"));
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("console", m => { if (!page.posing && /Content Security Policy|Refused/.test(m.text())) problems.push("policy: " + m.text()); });
  page.on("pageerror", e => problems.push(e.message));
  return page;
}
/** WebKit reports Playwright's own screenshot styling as a policy violation, so those moments are not counted. */
const shot = async (page, name) => { await settle(page); page.posing = true; await page.screenshot({ path: `${out}${engine}-${name}.png` }); await page.evaluate(() => 0); page.posing = false; };
const google = page => page.getByRole("button", { name: "Continue with Google" }).click().then(() => page.locator("#back").click());

try {
  await Promise.all([(async () => {
    const page = await open(iphone);
    await page.goto(site + "/go");
    await page.getByRole("heading", { name: "Put Hangar on your phone" }).waitFor();
    check(await page.getByText("Add to Home Screen").isVisible(), "iPhone Safari shows how to install first");
    await shot(page, "install-iphone");
    await page.getByRole("button", { name: "Continue in the browser" }).click();
    await page.locator(".start-google:enabled").waitFor();
    check(await page.getByRole("button", { name: "Continue with Google" }).isEnabled(), "the browser can skip installing and sign in");
    await page.context().close();
  })(), (async () => {
    const page = await open(android);
    await page.goto(site + "/go");
    await page.getByRole("heading", { name: "Put Hangar on your phone" }).waitFor();
    await page.evaluate(() => { const e = new Event("beforeinstallprompt"); e.prompt = async () => { window.asked = true; }; e.userChoice = Promise.resolve({ outcome: "accepted" }); dispatchEvent(e); });
    await page.getByRole("button", { name: "Install Hangar" }).click();
    check(await page.evaluate(() => window.asked === true), "Android installs from one button");
    await page.context().close();
  })()]);

  const page = await open(iphone, { app: true });
  await page.goto(site + "/go");
  await page.getByRole("button", { name: "Continue with Google" }).waitFor();
  await shot(page, "signin");
  email = "someone@example.com";
  await google(page);
  await page.getByRole("alert").waitFor();
  check(/no Hangar/.test(await page.getByRole("alert").innerText()) && !host.manage("status").devices.length, "another Google account is refused and nothing is linked");
  await shot(page, "refused");
  email = "owner@example.com";
  await google(page);
  await page.getByRole("navigation").waitFor();
  check(host.manage("status").devices.length === 1 && host.manage("status").devices[0].name === "iPhone", "the owner's account links the phone");
  check(!page.url().includes("#"), "the sign-in answer is removed from the address");
  await shot(page, "linked");
  await page.reload();
  await page.getByRole("navigation").waitFor();
  check(host.manage("status").devices.length === 1, "reopening the app stays linked");
  host.manage("revoke", host.manage("status").devices[0].id);
  await page.getByRole("button", { name: "Continue with Google" }).waitFor({ timeout: 15000 });
  await shot(page, "unlinked");
  await google(page);
  await page.getByRole("navigation").waitFor();
  check(host.manage("status").devices.length === 1, "an unlinked phone is back with one sign-in");
  await page.context().close();

  const night = await open(iphone, { app: true, dark: true });
  await night.goto(site + "/go");
  await night.getByRole("button", { name: "Continue with Google" }).waitFor();
  await shot(night, "signin-dark");
  await night.getByRole("button", { name: /Use a code/ }).click();
  await shot(night, "code-dark");
} catch (e) { problems.push(e.message.split("\n").slice(0, 6).join("\n")); await browser.contexts().at(-1)?.pages()[0]?.screenshot({ path: out + engine + "-stuck.png" }).catch(() => {}); }
await browser.close(); host.stop(); server.shutdown();
console.log(problems.length ? "\n" + problems.join("\n") : "Install and sign-in finished with no problems.");
process.exit(problems.length ? 1 : 0);
