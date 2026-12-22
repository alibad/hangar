import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { reviewEdit, claimRelease, releaseReceipt, reset, openStudio } from "../src/lib/instagram/store.ts";
const b = { id: "example.org", handle: "test", revision: 0 };
const t = { host: b.id, handle: b.handle, delivery: "browser", composer: "https://business.facebook.com" };
const p = {
  host: b.id,
  id: "local",
  revision: 1,
  media: { hash: "abc" },
  caption: "Private",
  state: "Draft",
};
const now = Date.now();
const post = { action: "review-approve", mode: "now", hash: "abc", handle: "test" };
const approved = (body = post, target = t) => ({ ...reviewEdit(p, b, target, body, now), revision: 2 });
const queued = approved();
const claim = (row = queued, target = t, at = now) => claimRelease(row, b, target, [], at);
test("private signoff cannot release, even on an available account", () => {
  for (const target of [
    t,
    { ...t, delivery: "none" },
    { ...t, hold: "private" },
    { ...t, delivery: "unverified" },
    { ...t, delivery: "unverified", ownerConfirmed: true },
  ]) {
    const content = approved({ ...post, mode: "content" }, target);
    assert.equal(content.release.status, "ready");
    assert.throws(() => claim(content, target));
    if (target !== t) assert.throws(() => approved(post, target));
  }
});
test("feedback and edits revoke release, a resolved note never authorizes posting", () => {
  const revise = reviewEdit(queued, b, t, { action: "review-feedback", text: "Change title" });
  assert.equal(revise.feedback[0].revision, 2);
  assert.equal(revise.state, "Revise");
  assert.equal(revise.release, undefined);
  assert.throws(() => reviewEdit(revise, b, t, post));
  assert.equal(reviewEdit(revise, b, t, { action: "review-resolve" }).state, "Draft");
  assert.equal(reset(queued).release, undefined);
  assert.equal(reviewEdit(queued, b, t, { action: "review-cancel" }).state, "Draft");
});
test("stale version, hash, account, route, caption, hold, paused and missed window stop delivery", () => {
  for (const change of [{ revision: 3 }, { media: { hash: "x" } }, { caption: "replaced" }])
    assert.throws(() => claim({ ...queued, ...change }));
  for (const change of [{ handle: "else" }, { delivery: "api" }, { composer: "else" }, { hold: "private" }])
    assert.throws(() => claim(queued, { ...t, ...change }));
  assert.throws(() => claimRelease(queued, { ...b, paused: true }, t, []));
  assert.throws(() => approved({ ...post, handle: "other" }));
  assert.throws(() => approved({ ...post, hash: "other" }));
  assert.equal(claim(queued, t, now + 900001).release.status, "blocked");
  assert.equal(
    claimRelease(queued, b, t, [{ ...p, id: "other", state: "Published" }], now).release.status,
    "blocked",
  );
});
test("timed approval checks Dubai offset, scheduling receipt and permalink", () => {
  for (const when of ["2040-12-01T12:00", new Date(now).toISOString()])
    assert.throws(() => approved({ ...post, mode: "timed", when }));
  const when = new Date(now + 3600000).toISOString();
  const timed = approved({ ...post, mode: "timed", when });
  const sent = claim(timed);
  const body = { claim: sent.release.claim, status: "scheduled", when, receipt: "remote-1" };
  assert.throws(() => releaseReceipt(sent, { ...body, when: "other" }, []));
  const scheduled = releaseReceipt(sent, body, []);
  assert.equal(scheduled.state, "Scheduled");
  assert.throws(() =>
    releaseReceipt(scheduled, { ...body, status: "published", url: "https://example.com/" }, []),
  );
  const published = releaseReceipt(
    scheduled,
    { ...body, status: "published", url: "https://www.instagram.com/reel/abc/" },
    [],
  );
  assert.equal(published.state, "Published");
  assert.throws(() => claim(published));
  assert.throws(() =>
    claim(approved({ ...post, mode: "timed", when }, { ...t, delivery: "api" }), { ...t, delivery: "api" }),
  );
});
test("attempt is exclusive, unknown result cannot requeue and changing profile revokes permission", () => {
  const root = mkdtempSync(join(tmpdir(), "review-test-"));
  const db = openStudio(root);
  try {
    db.save({ ...p, revision: 0 }, "seed");
    const row = db.save(reviewEdit(p, b, t, post, now), "approved");
    const sent = db.tx(() => db.save(claim(row), "claim"));
    assert.throws(() => db.tx(() => db.save(claim(row), "again")));
    assert.throws(() => releaseReceipt(sent, { claim: "wrong", status: "blocked" }, []));
    const check = releaseReceipt(sent, { claim: sent.release.claim, status: "check", detail: "timeout" }, []);
    assert.throws(() => claim(check));
    assert.throws(() => reviewEdit(check, b, t, { action: "review-cancel" }));
    const p2 = db.save({ ...p, id: "two", revision: 0 }, "seed");
    db.save(reviewEdit(p2, b, t, post), "approved");
    db.tx(() => db.profile(b));
    assert.equal(db.all().find((x) => x.id === "two").release, undefined);
  } finally {
    db.close();
    rmSync(root, { recursive: true });
  }
});

test("daily routine respects enrollment, retains editorial plans and excludes paused products", async () => {
  const { maintain } = await import("./instagram-daily.mjs");
  const data = {
    brands: [b, { ...b, id: "removed" }, { ...b, id: "paused", paused: true }].map((x) => ({
      ...x,
      bio: "test",
    })),
    review: [t, { host: "paused" }],
    inactive: [],
    stories: Array.from({ length: 7 }, (_, i) => ({
      ...p,
      id: String(i),
      media: undefined,
      format: "Editorial brief",
      when: new Date(Date.now() + (i + 1) * 86400000).toISOString(),
    })),
  };
  const calls = [];
  const result = await maintain(async (body) => {
    calls.push(body.action);
    return data;
  });
  assert.deepEqual(calls, ["prepare", "links", "heartbeat"]);
  assert.equal(result.errors, 0);
});
