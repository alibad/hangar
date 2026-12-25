import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createGate, mobilePath } from "../src/lib/tailnet-gate.ts";
import { gateAllows, readTailnet } from "../src/lib/fleet-policy.ts";
import { handoffBody, productWork } from "../src/lib/mobile.ts";
import { agentListPreview } from "../src/lib/mobile-agent-preview.ts";

test("personal phones are distinct from trusted computers and foreign devices", () => {
  const node = (OS, n, options) => ({ OS, UserID: 1, HostName: OS, TailscaleIPs: ["100.80.1." + n], ...options });
  const input = { BackendState: "Running", Self: node("macOS", 1), User: { 1: { LoginName: "me" } },
    Peer: [node("iOS", 2), node("android", 3), node("windows", 4), node("iOS", 5, { UserID: 2 }),
      node("iOS", 6, { Tags: ["tag:guest"] }), node("iOS", 7, { ShareeNode: true }), node("tvOS", 8)] };
  const net = readTailnet(input);
  assert.deepEqual(net.phones.map(p => p.ip).sort(), ["100.80.1.2", "100.80.1.3"]);
  assert.deepEqual(net.devices.map(p => p.os), ["windows"]);
  assert.equal(readTailnet({ ...input, BackendState: "Stopped" }).self, null);
});

test("only a reviewed handoff can be started", () => {
  const preview = { action: "preview-handoff", session: "claude-session" };
  const start = { action: "start-handoff", job: "abcd1234", fingerprint: "e".repeat(64) };
  assert.deepEqual(handoffBody(preview), preview);
  assert.deepEqual(handoffBody(start), start);
  for (const bad of [null, [], {}, { ...preview, action: "start" }, { ...start, fingerprint: "" },
    { ...start, prompt: "do something" }, { ...start, session: "other-session" }, { ...preview, session: "../project" },
    { ...start, action: "stop" }, { ...start, provider: "codex" }, { ...preview, folder: "/" }])
    assert.equal(handoffBody(bad), null);
});

test("mobile scope is separate from the fleet API and blocks cross-origin approvals", async t => {
  const seen = [];
  const upstream = createServer((req, res) => {
    seen.push(req.url);
    res.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": "ignored" });
    res.end("{}");
  });
  await new Promise(resolve => upstream.listen(0, "127.0.0.1", resolve));
  let fresh = false;
  const gate = createGate({
    caller: async (_addr, check) => { fresh = check; return { name: "Owner", phone: true }; },
    upstream: { host: "127.0.0.1", port: upstream.address().port }, decide: gateAllows, pair: async () => assert.fail(),
  });
  await new Promise(resolve => gate.listen(0, "127.0.0.1", resolve));
  t.after(() => { gate.close(); upstream.close(); });
  const base = "http://127.0.0.1:" + gate.address().port;
  const post = { method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1", Origin: base }, body: "{}" };
  for (const path of ["/mobile", "/mobile.webmanifest", "/api/mobile/portfolio", "/api/mobile", "/icons/icon-192.png", "/_next/static/chunks/app/mobile/page-a.js"]) {
    const r = await fetch(base + path);
    assert.equal(r.status, 200, path);
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    assert.equal(r.headers.get("set-cookie"), null);
  }
  assert.equal(mobilePath("GET", "/api/mobile/reels") && mobilePath("POST", "/api/mobile/reels"), true);
  assert.equal(mobilePath("POST", "/api/products/instagram") || mobilePath("GET", "/api/products/instagram"), false);
  assert.equal((await fetch(base + "/api/mobile/handoff", post)).status, 200);
  assert.equal(fresh, true);
  assert.equal(seen.length, 7);
  for (const url of ["/", "/api/mobile?secret=1", "/api/products", "/api/world/local/proxy/sessions/library", "/api/fleet/local/status",
    "/_next/static/chunks/app/mobile/x.js.map", "/api/mobile/handoff"]) assert.equal((await fetch(base + url)).status, 403, url);
  for (const url of ["/api/world/local/proxy/work", "/api/fleet/pair", "/api/mobile", "/api/products/campaigns"])
    assert.equal((await fetch(base + url, post)).status, 403, url);
  for (const origin of ["", "https://foreign.test"]) {
    const r = await fetch(base + "/api/mobile/handoff", { ...post, headers: { ...post.headers, Origin: origin } });
    assert.equal(r.status, 403);
  }
  assert.equal(mobilePath("GET", "/_next/static/../outside.js"), false);
  assert.equal(seen.length, 7);
  assert.equal((await fetch(base + "/api/mobile", { headers: { "Sec-Fetch-Site": "cross-site" } })).status, 403);
});

test("mobile previews prefer tool in progress and join products by full repository name", () => {
  const row = { events: [{ tool: "Read", message: "" }, { message: "The tests\npassed." }], repos: ["me/One"] };
  assert.equal(agentListPreview(row, true), "Read");
  assert.equal(agentListPreview(row, false), "The tests passed.");
  assert.equal(productWork({ repos: ["me/one"] }, [row]).length, 1);
  assert.equal(productWork({ repos: ["other/one"] }, [row]).length, 0);
});
