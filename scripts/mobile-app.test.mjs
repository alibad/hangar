import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { setTimeout as sleep } from "node:timers/promises";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import nacl from "tweetnacl";
import WebSocket from "ws";
import { broker } from "../relay/broker.mjs";
import { createHost, hostIdentity } from "../relay/host.mjs";
import { ownerSettings, verifyOwner } from "../relay/owner.mjs";
import { setup } from "../relay/sign-in.mjs";
import { answer, b64url, frameOver, newPhone, packet, randomId, signInNonce, trustedFrame } from "../relay/wire.mjs";
import { opBody } from "../src/lib/mobile-ops.ts";
import { phoneProjects, usageReport } from "../src/lib/mobile-reports.ts";

const clientId = "1234567890-sample.apps.googleusercontent.com";
const owner = { clientId, emails: ["owner@example.com"] };
const { publicKey, privateKey } = await generateKeyPair("RS256");
const stranger = await generateKeyPair("RS256");
const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: "k", alg: "RS256" }] });
const verify = (token, o, options) => verifyOwner(token, o, { ...options, keys });
const mint = async (phone, claims = {}, { key = privateKey, issuer = "https://accounts.google.com", audience = clientId, at = Math.floor(Date.now() / 1000), life = 3600 } = {}) =>
  new SignJWT({ email: "owner@example.com", email_verified: true, nonce: await signInNonce(phone), ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "k" }).setIssuer(issuer).setAudience(audience).setIssuedAt(at).setExpirationTime(at + life).sign(key);

async function fixture(t, { withOwner = true } = {}) {
  const top = mkdtempSync(join(tmpdir(), "hangar-app-"));
  const dir = join(top, "var"), vault = join(top, "vault"), web = join(top, "web");
  for (const d of [dir, web]) mkdirSync(d);
  for (const f of ["app.js", "sw.js", "app.css", "index.html", "licenses.txt", "mobile.webmanifest", ...[32, 64, 192, 512].map(n => `icon-${n}.png`)]) writeFileSync(join(web, f), "static");
  if (withOwner) writeFileSync(join(dir, "owner.json"), JSON.stringify(owner));
  const seen = [];
  const upstream = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const body = JSON.parse(raw || "null");
    seen.push({ url: req.url, body });
    if (body?.name === "chat") {
      res.setHeader("content-type", "application/x-ndjson");
      res.on("close", () => seen.push({ closed: true }));
      if (body.args.slow) { res.write('{"text":"first"}\n'); return; }
      res.write('{"text":"Hel'); await sleep(20); res.write('lo"}\n{"text":" there"}\n');
      return res.end();
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: body?.name ?? true }));
  });
  upstream.listen(0, "127.0.0.1"); await once(upstream, "listening");
  let origin;
  const token = randomId();
  const server = broker({ token, dir: web, origin: () => origin });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
  const launch = () => createHost({ dir, vault, port: upstream.address().port, validate: () => null, settings: { origin, token }, verify });
  let host = launch();
  const ready = async () => { for (let i = 0; i < 200 && !host.manage("status").ready; i++) await sleep(20); assert.ok(host.manage("status").ready); };
  await ready();
  t.after(() => { host.stop(); server.shutdown(); server.close(); upstream.closeAllConnections(); upstream.close(); rmSync(top, { recursive: true, force: true }); });
  const connect = async () => {
    const ws = new WebSocket(origin.replace("http", "ws") + "/v1/phone", { origin });
    const [hello] = await once(ws, "message");
    const challenge = String(hello).slice(10);
    return { ws, send(phone, op, body, mark) {
      const { frame, request } = packet(phone, challenge, op, body);
      return new Promise(done => {
        const parts = [];
        const listen = raw => {
          const text = String(raw), view = answer(phone, challenge, text);
          if (view?.request === request) { if (view.status === 206) return parts.push(view.data); }
          else if (!["denied", "retry"].includes(text)) return;
          ws.off("message", listen); done(view ? { ...view, parts } : text);
        };
        ws.on("message", listen);
        ws.on("close", () => done("closed"));
        ws.send(mark ? mark(frame) : frame);
      });
    } };
  };
  const device = () => {
    const pair = nacl.box.keyPair(), id = b64url(pair.publicKey);
    return { id, key: b64url(nacl.box.before(Buffer.from(host.publicKey() ?? b64url(nacl.box.keyPair().publicKey), "base64url"), pair.secretKey)) };
  };
  return { dir, vault, seen, connect, device, manage: (...a) => host.manage(...a), publicKey: () => host.publicKey(), async restart() { host.stop(); host = launch(); await ready(); } };
}

test("the owner's Google account links a phone, and the link survives a cleaned checkout", { timeout: 15000 }, async t => {
  const f = await fixture(t);
  const phone = f.device();
  const link = await f.connect();
  const first = await link.send(phone, "signin", { token: await mint(phone.id), name: "iPhone" });
  assert.equal(first.status, 200);
  assert.deepEqual(first.data, { paired: true, v: 2 });
  const [d] = f.manage("status").devices;
  assert.equal(d.name, "iPhone"); assert.equal(d.email, "owner@example.com");
  assert.ok(!JSON.stringify(f.manage("status")).includes(phone.key));
  for (const place of [f.dir, f.vault]) for (const name of ["phones.json", "identity.json"]) assert.equal(statSync(join(place, name)).mode & 0o777, 0o600);
  const key = f.publicKey();
  rmSync(f.dir, { recursive: true });
  await f.restart();
  assert.equal(f.publicKey(), key);
  assert.equal((await (await f.connect()).send(phone, "hello")).status, 200);
  assert.ok(existsSync(join(f.dir, "phones.json")));
  f.manage("revoke", phone.id);
  await f.restart();
  assert.equal(f.manage("status").devices.length, 0);
  assert.equal(await (await f.connect()).send(phone, "hello"), "denied");
});

test("sign-in refuses other accounts, copied tokens, forged keys, wrong apps and stale tokens", { timeout: 15000 }, async t => {
  const f = await fixture(t);
  const phone = f.device();
  const now = Math.floor(Date.now() / 1000);
  const bad = {
    account: await mint(phone.id, { email: "someone@example.com" }),
    unverified: await mint(phone.id, { email_verified: false }),
    copied: await mint(f.device().id),
    forged: await mint(phone.id, {}, { key: stranger.privateKey }),
    audience: await mint(phone.id, {}, { audience: "other.apps.googleusercontent.com" }),
    issuer: await mint(phone.id, {}, { issuer: "https://example.com" }),
    stale: await mint(phone.id, {}, { at: now - 1200 }),
    expired: await mint(phone.id, {}, { at: now - 300, life: 60 }),
    empty: "", missing: undefined,
  };
  const link = await f.connect();
  for (const [name, token] of Object.entries(bad)) assert.equal((await link.send(phone, "signin", { token })).status, 403, name);
  assert.equal(f.manage("status").devices.length, 0);
  assert.equal(await link.send(phone, "call", { name: "mac" }), "denied");
  assert.equal(f.seen.length, 0);
  // Guessing is slowed down: twelve tries in ten minutes, then even a good token waits.
  for (let i = 0; i < 2; i++) await link.send(phone, "signin", { token: "" });
  assert.equal((await link.send(phone, "signin", { token: await mint(phone.id) })).status, 429);
});

test("without an allowed account, sign-in does not exist", { timeout: 10000 }, async t => {
  const f = await fixture(t, { withOwner: false });
  const phone = f.device();
  assert.equal(await (await f.connect()).send(phone, "signin", { token: await mint(phone.id) }), "denied");
  assert.equal(f.publicKey(), undefined);
  assert.equal(ownerSettings({ clientId: "x", emails: ["a@b.co"] }), null);
  assert.equal(ownerSettings({ clientId, emails: [] }), null);
  assert.equal(ownerSettings({ clientId, emails: ["*"] }), null);
});

test("answers stream in pieces, closing the app stops the model, and only linked phones may send large messages", { timeout: 15000 }, async t => {
  const f = await fixture(t);
  const phone = f.device();
  const link = await f.connect();
  await link.send(phone, "signin", { token: await mint(phone.id) });
  const chat = await link.send(phone, "call", { name: "chat", args: {} });
  assert.deepEqual(chat.parts, [{ text: "Hello" }, { text: " there" }]);
  assert.equal(chat.status, 200);
  assert.equal((await link.send(phone, "call", { name: "upload", args: { data: "a".repeat(66000) } })).status, 200);
  assert.ok(f.seen.every(r => r.closed || r.url === "/api/mobile/op"));
  const other = await f.connect();
  assert.equal(await other.send(f.device(), "hello", { pad: "a".repeat(9000) }), "closed");
  const before = f.seen.filter(r => r.closed).length;
  const slow = link.send(phone, "call", { name: "chat", args: { slow: true } });
  await sleep(150);
  link.ws.close();
  assert.equal(await slow, "closed");
  for (let i = 0; i < 100 && f.seen.filter(r => r.closed).length === before; i++) await sleep(20);
  assert.ok(f.seen.filter(r => r.closed).length > before);
});

test("a phone may only ask for listed things, in the listed shape", () => {
  const ok = (name, args) => assert.ok(opBody({ name, args }), name);
  const no = (name, args) => assert.equal(opBody({ name, args }), null, name + JSON.stringify(args)?.slice(0, 80));
  ok("mac"); ok("service", { id: "ollama", action: "stop" }); ok("task", { provider: "codex", repo: "gh:team/app", prompt: "Fix it" });
  ok("reply", { row: "claude:abc-123", prompt: "Yes" }); ok("media", { id: "library:abc", part: 0 }); ok("make", { kind: "image", prompt: "A boat", shape: "square" });
  no("shell"); no("constructor"); no("__proto__"); no("mac", { extra: 1 });
  no("service", { id: "../x", action: "stop" }); no("service", { id: "ollama", action: "delete" });
  no("task", { provider: "bash", repo: "a", prompt: "x" }); no("task", { provider: "codex", repo: "a b", prompt: "x" }); no("task", { provider: "codex", repo: "a", prompt: "  " });
  no("task", { provider: "codex", repo: "a", prompt: "x".repeat(7601) }); no("task", { provider: "codex", repo: "a", prompt: "x", images: ["../../etc"] });
  no("media", { id: "file:/etc/passwd", part: 0 }); no("media", { id: "make:../../x", part: 0 }); no("media", { id: "make:a", part: -1 });
  no("chat", { messages: [{ role: "system", content: "x" }] }); no("chat", { messages: [] }); no("chat", { messages: [{ role: "user", content: "x", name: "y" }] });
  assert.equal(opBody({ name: "mac", args: {}, url: "http://x" }), null);
  // The longest allowed chat still fits in one message.
  const room = Array.from({ length: 4 }, () => ({ role: "user", content: "a".repeat(24000) }));
  const phone = newPhone("#pair=" + randomId() + "." + randomId());
  assert.ok(!frameOver(packet(phone, randomId(), "call", { name: "chat", args: { messages: room } }).frame, trustedFrame));
});

test("projects name every checkout a push would touch, and usage covers exactly seven days", () => {
  const [p, away] = phoneProjects({ islands: [{ id: "h", name: "Home" }], repos: [
    { id: "far", name: "Far", sites: [] }, { id: "old", name: "Old", archived: true },
    { id: "app", name: "App", island: "h", sites: [
      { role: "canonical", branch: "main", dirty: 2, ahead: 1, commits: [{ at: "2026-12-01", subject: "One" }] },
      { role: "worktree", branch: "feat/x", ahead: 3 }, { role: "worktree", branch: "sent", ahead: 2, aheadOnRemote: true }, { role: "spare", branch: "behind", pull: { needed: true } }] },
  ] });
  assert.equal(p.id, "app"); assert.equal(p.island, "Home"); assert.equal(away.here, false);
  assert.deepEqual(p.push, ["main (1 commit)", "feat/x (3 commits)"]); assert.deepEqual(p.pull, ["behind"]);
  const row = (day, source, totalTokens) => ({ day, source, totalTokens, estimatedCost: 1, project: "/code/app" });
  const u = usageReport([row("2026-12-26", "codex", 30), row("2026-12-20", "claude", 10), row("2026-12-19", "codex", 999)], "now", new Date(2026, 11, 26, 9));
  assert.equal(u.days.length, 7); assert.deepEqual(u.tokens, { codex: 30, claude: 10 }); assert.equal(u.cost, 2); assert.equal(u.projects[0].share, 1);
});

test("a damaged identity file is restored from its copy", () => {
  const top = mkdtempSync(join(tmpdir(), "hangar-id-"));
  try {
    const a = hostIdentity(join(top, "a"), join(top, "b"));
    writeFileSync(join(top, "a", "identity.json"), "{broken");
    assert.equal(b64url(hostIdentity(join(top, "a"), join(top, "b")).publicKey), b64url(a.publicKey));
    assert.match(readFileSync(join(top, "a", "identity.json"), "utf8"), /secret/);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("the app opens offline from its own files and never stores anything else", async () => {
  const handlers = {}, kept = new Map();
  let online = true;
  const cache = { add: async r => { kept.set(new URL(r.url).pathname, "shell"); }, put: async (k, v) => { kept.set(k, v); }, match: async k => kept.get(k) };
  class Request { constructor(path) { this.url = "https://hangar.humanquest.net" + path; this.method = "GET"; } }
  const self = { addEventListener: (k, f) => { handlers[k] = f; }, registration: { scope: "https://hangar.humanquest.net/go" }, skipWaiting() {}, clients: { claim() {} } };
  runInNewContext(readFileSync("relay/sw.js", "utf8"), { self, URL, Request, AbortSignal, Promise, Response: { error: () => "error" }, location: { origin: "https://hangar.humanquest.net" },
    caches: { open: async () => cache }, fetch: async () => { if (!online) throw Error("offline"); return { ok: true, clone: () => "fresh" }; } });
  let work;
  handlers.install({ waitUntil: p => { work = p; } });
  await work;
  const get = path => { let reply; handlers.fetch({ request: new Request(path), waitUntil() {}, respondWith: p => { reply = p; } }); return reply; };
  assert.equal((await get("/go")).ok, true);
  assert.equal(get("/go/link"), undefined);
  assert.equal(get("/dashboard"), undefined);
  online = false;
  assert.equal(await get("/go"), "fresh");
  assert.deepEqual([...kept.keys()].sort(), ["/go", "/go/app.css", "/go/app.js", "/icons/icon-192.png"]);
});

test("setting up sign-in saves who may enter and prints only public details", () => {
  const top = mkdtempSync(join(tmpdir(), "hangar-setup-")), dir = join(top, "a"), vault = join(top, "b");
  try {
    const ask = { dir, vault, clientId, emails: ["Owner@Example.com"], name: "Desk" };
    assert.throws(() => setup(ask), /phone access/);
    assert.ok(!existsSync(join(vault, "owner.json")));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "funnel.json"), JSON.stringify({ node: "n1", origin: "https://desk.tail00000.ts.net:8443" }));
    assert.throws(() => setup({ ...ask, emails: ["owner@example.com", "not an email"] }), /email/);
    const link = setup(ask);
    assert.deepEqual(link.owner, owner);
    assert.equal(link.computers[0].key, b64url(hostIdentity(dir, vault).publicKey));
    assert.ok(!JSON.stringify(link).includes(JSON.parse(readFileSync(join(dir, "identity.json"), "utf8")).secret));
    assert.equal(statSync(join(vault, "owner.json")).mode & 0o777, 0o600);
  } finally { rmSync(top, { recursive: true, force: true }); }
});
