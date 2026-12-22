import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initialReach, redditUrl, startingReachDraft } from "../src/lib/distribution-reach-shared.ts";
import { openReachStore } from "../src/lib/distribution-reach-store.ts";
import { syftenOpportunities, verifyReachProvider } from "../src/lib/distribution-reach-providers.ts";
import { localRequestAllowed } from "../src/lib/fleet-policy.ts";

const plan = JSON.parse(readFileSync(new URL("../config/portfolio.example/product-outreach.json", import.meta.url), "utf8"))["notes.example"];

test("sources are real research snapshots, with unknown original dates made explicit", () => {
  const state = initialReach(plan);
  assert.equal(state.opportunities.length, 2);
  assert.equal(state.opportunities.find(x => x.id === "reddit-def456").fit, "Research");
  assert.ok(state.opportunities.every(x => redditUrl(x.url) && x.source === "Research snapshot"));
  assert.equal(state.opportunities[0].postedAt, "2026-01-01T00:00:00Z");
  assert.equal(state.opportunities[1].postedAt, undefined);
  assert.equal(initialReach().opportunities.length, 0);
  const [asked, launch] = state.opportunities;
  assert.match(startingReachDraft(plan.reach, asked, "Reddit", "https://notes.example/start"), /losing notes between apps[\s\S]*https:\/\/notes\.example\/start$/);
  assert.equal(startingReachDraft(plan.reach, launch, "Reddit", "https://notes.example/start"), plan.reach.drafts.research);
  for (const url of ["https://www.reddit.com.evil.test/r/a/comments/abc/", "http://reddit.com/r/a/comments/abc/", "https://u@reddit.com/r/a/comments/abc/", "https://reddit.com:8443/r/a/comments/abc/", "https://reddit.com/api/submit"]) assert.equal(redditUrl(url), null);
});

test("local drafts and credentials persist independently, with atomic stale-write rejection", () => {
  const dir = mkdtempSync(join(tmpdir(), "hangar-reach-"));
  const path = join(dir, "reach.sqlite");
  let store = openReachStore(path);
  try {
    const initial = initialReach(plan);
    const updated = store.save("notes.example", initial, { ...initial, drafts: [{ sourceId: initial.opportunities[0].id, channel: "Reddit", text: "Draft for this exact thread", updatedAt: new Date().toISOString() }] }, { provider: "postiz", value: { token: "test-secret-not-for-browser" } });
    assert.equal(updated.revision, 1);
    assert.throws(() => store.save("notes.example", initial, initial, { provider: "postiz", value: { token: "stale" } }), /changed/);
    store.close(); store = openReachStore(path);
    const state = store.load("notes.example", initial);
    assert.equal(state.drafts[0].text, "Draft for this exact thread");
    assert.equal(store.key("notes.example", "postiz").token, "test-secret-not-for-browser");
    assert.ok(!JSON.stringify(state).includes("secret"));
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.equal(store.key("other.example", "postiz"), null);
    store.save("notes.example", state, state, { provider: "postiz", value: null });
    assert.equal(store.key("notes.example", "postiz"), null);
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("Instagram verification uses only the documented read endpoint and distinguishes disabled accounts", async () => {
  const calls = [];
  const result = await verifyReachProvider("postiz", "private-test-key", undefined, async (url, options) => {
    calls.push({ url, options });
    return Response.json([{ id: "ig-1", name: "Test account", identifier: "instagram-standalone", profile: "test-account", disabled: false }, { id: "ig-2", name: "Disconnected", identifier: "instagram", disabled: true }, { id: "x-1", identifier: "x" }]);
  });
  assert.equal(calls[0].url, "https://api.postiz.com/public/v1/integrations");
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(calls[0].options.headers.Authorization, "private-test-key");
  assert.equal(result.accounts.length, 2);
  assert.equal(result.accounts[1].disabled, true);
});

test("WhatsApp reads business numbers without registering, migrating or messaging", async () => {
  let calls = 0;
  const fetcher = async (url, options) => {
    calls++;
    assert.match(url, /^https:\/\/graph.facebook.com\/v25.0\/1234567\/phone_numbers\?/);
    assert.equal(options.method, "GET");
    assert.equal(options.headers.Authorization, "Bearer private-test-token");
    return Response.json({ data: [{ id: "number1", display_phone_number: "+1 555 0100", verified_name: "Test business" }] });
  };
  await assert.rejects(verifyReachProvider("whatsapp", "private-test-token", "../messages", fetcher), /Account ID/);
  assert.equal(calls, 0);
  const result = await verifyReachProvider("whatsapp", "private-test-token", "1234567", fetcher);
  assert.equal(calls, 1);
  assert.equal(result.accounts[0].phone, "+1 555 0100");
});

test("provider errors and malformed success responses never become verified connections", async () => {
  for (const code of [401, 403, 429, 500]) {
    await assert.rejects(verifyReachProvider("postiz", "private-test-key", undefined, async () => new Response("secret echoed by upstream", { status: code })), error => !error.message.includes("secret"));
  }
  await assert.rejects(verifyReachProvider("postiz", "private-test-key", undefined, async () => Response.json({ success: true })), /unexpected/);
});

test("Syften only reads stored matches; invalid URLs and duplicates cannot enter the opportunity list", async () => {
  const url = "https://www.reddit.com/r/AiNoteTaker/comments/abc123/voice_notes/";
  const matches = [{ item: { backend: "reddit", item_url: url, title: "Voice notes", text: "Looking for offline transcription", timestamp: "2026-11-23T10:00:00Z" } }];
  const result = await verifyReachProvider("syften", "private-test-key", undefined, async (endpoint, options) => {
    assert.equal(endpoint, "https://syften.com/api/0.1/items/get");
    assert.equal(options.method, "POST");
    assert.equal(JSON.parse(options.body).limit, 20);
    return Response.json(matches);
  });
  const imported = syftenOpportunities([...result.matches, ...matches, { item: { backend: "reddit", item_url: "https://evil.test/" } }], "2026-11-24T00:00:00Z");
  assert.equal(imported.length, 1);
  assert.equal(imported[0].fit, "Unreviewed");
  assert.equal(imported[0].postedAt, "2026-11-23T10:00:00.000Z");
});

test("private connection routes require loopback, same origin and the Hangar mutation header", () => {
  const req = (headers) => new Request("http://localhost:8018/api/products/reach", { method: "POST", headers });
  assert.equal(localRequestAllowed(req({ host: "localhost:8018", "x-hangar": "1", origin: "http://localhost:8018" }), false), true);
  assert.equal(localRequestAllowed(req({ host: "localhost:8018", "x-hangar": "1", origin: "https://evil.test" }), false), false);
  assert.equal(localRequestAllowed(req({ host: "localhost:8018" }), false), false);
  assert.equal(localRequestAllowed(req({ host: "localhost:8018", "x-hangar": "1" }), true), false);
});
