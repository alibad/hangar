import test from "node:test";
import assert from "node:assert/strict";
import { reelBoard, reelBody, reelOperation, clipPart } from "../src/lib/instagram/reels.ts";
import { approveWeek, reviewEdit } from "../src/lib/instagram/store.ts";
import { seal, fromB64, randomId, maxFrame } from "../relay/wire.mjs";

const now = Date.parse("2026-12-25T10:00:00Z"); // 14:00 in Dubai
const hash = "a".repeat(64);
const brand = { id: "app.test", name: "App", handle: "app", revision: 2, link: "https://app.test", bio: "", audience: "", goal: "" };
const target = { host: "app.test", storyId: "one", handle: "app", delivery: "browser", composer: "x", destination: "" };
const reel = (id, extra) => ({ id, host: "app.test", revision: 1, hook: id, caption: "Caption", shot: "", format: "Reel",
  when: "2026-12-19T15:00:00.000Z", state: "Draft", media: { hash: id === "one" ? hash : id.padEnd(64, "0"), seconds: 9, kind: "" }, ...extra });
const release = (when, extra) => ({ state: "Approved", release: { mode: "timed", status: "queued", when, ...extra } });
const studio = (stories, t = target, b = brand) => ({ review: [t], brands: [b], stories, destinations: {} });

test("each account lists a few finished Reels in order, and only unblocked accounts are due", () => {
  const stories = [reel("late", { series: { title: "S", episode: 2, size: 5, volume: 3 } }), reel("early", { series: { title: "S", episode: 1, size: 5, volume: 3 } }),
    reel("brief", { media: undefined }), reel("one"), reel("extra"), reel("live", { state: "Published", url: "https://www.instagram.com/reel/a/" })];
  const board = reelBoard(studio(stories), now);
  assert.deepEqual(board.accounts[0].next.map(r => r.id), ["early", "late", "one"]);
  assert.equal(board.accounts[0].waiting, 4);
  assert.equal(board.accounts[0].slot, "2026-12-26T15:00:00.000Z", "tomorrow: today's 08:00 check has passed");
  assert.equal(board.accounts[0].check, "2026-12-26T04:00:00.000Z");
  assert.equal(board.accounts[0].live, 1);
  assert.equal(board.due, 1);
  assert.equal(reelBoard(studio([...stories, reel("x", release("2026-12-26T15:00:00.000Z"))]), now).due, 0);
  for (const [t, b] of [[{ ...target, hold: "Held" }, brand], [{ ...target, delivery: "none", handle: undefined }, brand], [target, { ...brand, handle: "other" }], [target, { ...brand, paused: true }]]) {
    const blocked = reelBoard(studio(stories, t, b), now);
    assert.equal(blocked.accounts[0].slot, null);
    assert.ok(blocked.accounts[0].blocker);
    assert.equal(blocked.due, 0);
  }
});

test("a content signoff returns for a posting decision once the account is ready", () => {
  const signed = [reel("one", { state: "Approved", release: { mode: "content", status: "ready" } })];
  const waiting = reelBoard(studio(signed, { ...target, delivery: "none", handle: undefined }), now).accounts[0];
  assert.equal(waiting.waiting, 0);
  assert.equal(waiting.decided[0].state, "content");
  const ready = reelBoard(studio(signed), now).accounts[0];
  assert.equal(ready.waiting, 1);
  assert.equal(ready.decided.length, 0);
});

test("a browser can send only the known Reel operations, with exact fields", () => {
  const base = { host: "app.test", id: "one", revision: 1, profileRevision: 2 };
  const schedule = { action: "schedule", ...base, hash, handle: "app", when: "2026-12-25T15:00:00.000Z" };
  const good = [schedule, { action: "clip", id: "one", hash, part: 0 }, { action: "content", ...base, hash },
    { action: "send-back", ...base, text: "Fix the date" }, { action: "undo", ...base, op: "review-cancel" }];
  for (const body of good) assert.deepEqual(reelBody(body), body);
  for (const bad of [null, [], "x", {}, { action: "toString" }, { ...schedule, mode: "now" }, { ...schedule, when: "now" }, { ...schedule, hash: "../x" },
    { ...schedule, revision: "1" }, { ...base, action: "review-approve" }, { ...good[3], text: " " }, { ...good[4], op: "review-dispatch" },
    { action: "clip", id: "../a", hash, part: 0 }, { action: "clip", id: "one", hash, part: -1 }])
    assert.equal(reelBody(bad), null);
});

test("decisions reuse the studio's own checks and never publish immediately", () => {
  const base = { host: "app.test", id: "one", revision: 1, profileRevision: 2 };
  const run = (body, p = reel("one"), t = target, others = []) => {
    const op = reelOperation(reelBody(body));
    return op.action === "review-week" ? approveWeek([p, ...others], brand, t, op, now)[0] : reviewEdit(p, brand, t, op, now);
  };
  const schedule = { action: "schedule", ...base, hash, handle: "app", when: "2026-12-26T15:00:00.000Z" };
  const approved = run(schedule);
  assert.equal(approved.release.mode, "timed");
  assert.equal(approved.release.when, schedule.when);
  assert.equal(run({ action: "undo", ...base, op: "review-cancel" }, approved).state, "Draft");
  assert.equal(run({ action: "content", ...base, hash }).release.status, "ready");
  const back = run({ action: "send-back", ...base, text: "Not approved" });
  assert.equal(back.state, "Revise");
  assert.equal(run({ action: "undo", ...base, op: "review-resolve" }, back).state, "Draft");
  assert.throws(() => run({ ...schedule, hash: "b".repeat(64) }));
  assert.throws(() => run({ ...schedule, handle: "other" }));
  assert.throws(() => run({ ...schedule, revision: 0 }));
  assert.throws(() => run(schedule, reel("one"), { ...target, hold: "Held" }));
  assert.throws(() => run({ ...schedule, when: "2026-12-25T15:00:00.000Z" }), /next check/);
  assert.throws(() => run(schedule, reel("one"), target, [reel("two", release(schedule.when))]), /already has a post/);
});

test("a full video part fits in one sealed relay frame", () => {
  const data = Buffer.alloc(clipPart, 255).toString("base64");
  const sealed = seal({ v: 1, dir: "response", id: randomId(), request: randomId(), challenge: randomId(), status: 200, data: { parts: 99, data } }, fromB64(randomId()));
  assert.ok(sealed.length < maxFrame - 36);
});
