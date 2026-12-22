import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { approve, canSend, openStudio, recordReel, reset, slot, dateInDubai } from "../src/lib/instagram/store.ts";
import { postiz } from "../src/lib/instagram/postiz.ts";
import { week } from "../src/lib/instagram/plan.ts";
import { readClip, ingest } from "../src/lib/instagram/media.ts";
import { missing, maintain } from "./instagram-daily.mjs";
import { localRequestAllowed } from "../src/lib/fleet-policy.ts";
const account = { id: "ig-test", label: "Test", kind: "instagram-standalone", profile: "test" };
const b = { id: "test.example", revision: 0, account, bio: "Example" };
const draft = {
  id: "1",
  host: b.id,
  revision: 1,
  when: slot(1),
  media: { hash: "abc" },
  caption: "Test caption",
  state: "Draft",
};
const prepared = { ...approve(draft, b), revision: 2 };
test("one-week pack has a separate hook and editorial plan for every brand and day", () => {
  const load = (n) => JSON.parse(readFileSync(new URL("../config/portfolio.example/instagram-" + n + ".json", import.meta.url)));
  const all = Object.entries(load("brands")).flatMap(([id, source]) => {
    const rows = week({ name: source[0] }, source, load("challenges")[id] ?? [], []);
    assert.equal(rows.length, 7);
    assert.ok(rows.every((row) => row.length === 4 && row.every(Boolean)));
    assert.ok(source[1].length <= 150);
    assert.equal(new URL(source[2]).protocol, "https:");
    return rows;
  });
  assert.equal(new Set(all.map((x) => x[0])).size, all.length);
});
test("revision conflicts, rollback, private storage and remapping revoke approval", () => {
  const dir = mkdtempSync(join(tmpdir(), "ig-test-"));
  const db = openStudio(dir);
  try {
    const p = db.seed(b.id, slot(1), ["one", "two", "three", "four"]);
    const brand = db.profile(b);
    const video = db.save({ ...p, media: draft.media }, "render");
    const approved = db.save(approve(video, brand), "approve");
    assert.throws(() => db.save(video, "stale"), /changed/);
    assert.throws(() =>
      db.tx(() => {
        db.set("token", "private");
        throw Error("rollback");
      }),
    );
    assert.equal(db.get("token"), undefined);
    assert.equal(statSync(join(dir, "studio.sqlite")).mode & 0o777, 0o600);
    assert.equal(canSend(approved, b, [account]).id, account.id);
    db.profile({ ...brand, account: undefined });
    assert.equal(db.all()[0].state, "Draft");
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("locked receipts, changed revisions, wrong app, pause, expired dates, missing clips and account drift block writes", () => {
  for (const state of ["Sending", "Scheduled", "Published", "Check Postiz", "Failed"])
    assert.throws(() => reset({ ...prepared, state }));
  for (const x of [
    { state: "Draft" },
    { revision: 9 },
    { host: "other" },
    { media: null },
    { remote: "x" },
    { when: slot(-1) },
  ])
    assert.throws(() => canSend({ ...prepared, ...x }, b, [account]));
  assert.throws(() => approve({ ...draft, media: null }, b));
  assert.throws(() => canSend(prepared, { ...b, paused: true }, [account]));
  assert.throws(() => canSend(prepared, b, [{ ...account, profile: "different" }]));
  assert.equal(reset(prepared).approved, undefined);
});
test("a Reel link records the existing video draft without making it eligible for provider scheduling", () => {
  const recorded = recordReel(draft, "https://instagram.com/reel/Demo_A/?igsh=tracking");
  assert.equal(recorded.url, "https://www.instagram.com/reel/Demo_A/");
  assert.equal(recorded.state, "Recorded");
  assert.equal(recorded.media, draft.media);
  assert.throws(() => reset(recorded), /already with Postiz|reconciliation/);
  assert.throws(() => canSend(recorded, b, [account]), /approval/);
  assert.throws(() => recordReel(prepared, recorded.url), /video draft/);
  assert.throws(() => recordReel({ ...draft, media: undefined }, recorded.url), /video draft/);
  assert.throws(() => recordReel(draft, "https://www.instagram.com.example.net/reel/Demo_A/"), /published Instagram/);
});
test("Postiz protocol uses an explicit schedule, a verified channel, AI disclosure, and a matching receipt", async () => {
  const calls = [];
  const client = postiz("private", async (url, o) => {
    calls.push(url);
    assert.equal(o.headers.Authorization, "private");
    assert.equal(o.redirect, "error");
    if (url.endsWith("/integrations"))
      return Response.json(
        ["instagram-standalone", "instagram", "x", "instagram"].map((identifier, i) => ({
          identifier,
          disabled: i === 1,
          reconnectSuggested: i === 3,
          name: "Test",
          profile: "test",
          id: "ig-test",
        })),
      );
    if (url.endsWith("/upload")) {
      assert.equal(o.body.get("adjust"), "false");
      assert.equal(o.body.get("file").type, "video/mp4");
      return Response.json({ id: "asset", path: "https://uploads.postiz.com/asset.mp4" });
    }
    if (url.endsWith("/posts")) {
      const v = JSON.parse(o.body);
      assert.equal(v.type, "schedule");
      assert.equal(v.date, draft.when);
      assert.equal(v.posts[0].settings.made_with_ai, true);
      assert.equal(v.posts[0].settings.__type, account.kind);
      assert.equal(v.posts[0].value[0].content, draft.caption);
      return Response.json([{ postId: "post1", integration: account.id }]);
    }
    if (url.includes("/posts?"))
      return Response.json({
        posts: [
          {
            id: "post1",
            integration: { id: account.id },
            state: "PUBLISHED",
            releaseURL: "https://www.instagram.com/reel/abc/",
          },
        ],
      });
    return Response.json([
      { label: "Saves", data: [{ total: "0", date: "2026-12-17" }] },
      { label: "Missing", data: [] },
    ]);
  });
  assert.deepEqual(await client.accounts(), [account]);
  const media = await client.upload(new Uint8Array([1, 2]));
  const remote = await client.schedule(prepared, account, media);
  const receipt = await client.status({ ...prepared, remote, state: "Scheduled" });
  assert.equal(receipt.state, "Published");
  assert.equal(receipt.metrics.length, 1);
  assert.equal(receipt.metrics[0].value, 0);
  assert.equal(calls.length, 5);
});
test("missing or ambiguous delivery never becomes published and wrong receipts are rejected", async () => {
  const client = postiz("private", async () => Response.json({ posts: [] }));
  assert.equal((await client.status({ ...prepared, state: "Check Postiz" })).state, "Check Postiz");
  await assert.rejects(client.schedule(prepared, account, {}), /Receipt/);
  await assert.rejects(postiz("key", async () => new Response("", { status: 403 })).accounts());
});
test("daily upkeep fills missing Dubai days only and never approves, uploads or schedules", async () => {
  const now = Date.parse("2026-12-17T20:10:00Z");
  assert.equal(dateInDubai(now), "2026-12-18");
  assert.equal(missing([], now)[0], "2026-12-19T19:00:00+04:00");
  const stories = Array.from({ length: 6 }, (_, i) => ({ ...draft, when: slot(i + 1) }));
  let ops = [];
  const result = await maintain(async (x) => {
    ops.push(x.action);
    return {
      brands: [b, { ...b, id: "paused", paused: true }],
      stories: x.action === "write" ? [...stories, { ...draft, media: undefined, when: x.when }] : stories,
      inactive: [],
    };
  });
  assert.deepEqual(ops, ["prepare", "links", "write", "render", "heartbeat"]);
  assert.equal(result.rendered, 1);
});
test("local access only, no cross-origin write or arbitrary media path", async () => {
  const req = (host, origin, marker) =>
    new Request("http://127.0.0.1:8003", { method: "POST", headers: { host, origin, "X-Hangar": marker } });
  const good = req("127.0.0.1:8003", "http://127.0.0.1:8003", "1");
  assert.ok(localRequestAllowed(good, false));
  assert.ok(!localRequestAllowed(good, true));
  assert.ok(!localRequestAllowed(req("127.0.0.1:8003", "https://evil.example", "1"), false));
  assert.ok(!localRequestAllowed(req("127.0.0.1:8003", "http://127.0.0.1:8003", ""), false));
  await assert.rejects(readClip(".", "../private"));
  await assert.rejects(ingest(".", Buffer.from("not video"), "bad"));
});

test("bio checks block login pages, failed sites and untrusted redirects without following them", async () => {
  const { inspectDestination } = await import("../src/lib/instagram/destinations.ts");
  const url = "https://sample.example/";
  const check = (f) => inspectDestination(url, f);
  const html = () => new Response("<html></html>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
  assert.equal((await check(html)).issue, undefined);
  assert.match((await check(() => new Response("", { status: 500 }))).issue, /500/);
  assert.match((await check(() => Response.redirect("https://vercel.com/login"))).issue, /sign in/);
  let attempts = 0;
  assert.match(
    (
      await check(() => {
        attempts++;
        return Response.redirect("https://other.example");
      })
    ).issue,
    /outside/,
  );
  assert.equal(attempts, 1);
  assert.equal(
    (
      await check((u) =>
        u.hostname.startsWith("www.") ? html() : Response.redirect("https://www.sample.example/"),
      )
    ).issue,
    undefined,
  );
});
