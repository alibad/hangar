import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  approveWeek,
  claimRelease,
  dateInDubai,
  deadline,
  earliest,
  isDue,
  nextCheck,
  openStudio,
  releaseReceipt,
  reset,
  reviewEdit,
  weekPlan,
} from "../src/lib/instagram/store.ts";
import { dueNow, postDue } from "./instagram-post.mjs";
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
  const direct = { ...t, delivery: "api" };
  assert.equal(claim(approved(post, direct), direct, now + 900000).release.status, "sending");
  assert.equal(claim(approved(post, direct), direct, now + 900001).release.status, "blocked");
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

test("post now through Chrome lasts until the next daily check, and no longer", () => {
  const at = (time) => Date.parse("2026-12-25T" + time + ":00+04:00");
  assert.equal(nextCheck(at("07:59")), at("08:00"));
  assert.equal(nextCheck(at("08:00")), at("08:00") + 86400000);
  const evening = { ...reviewEdit(p, b, t, post, at("20:00")), revision: 2 };
  const check = at("08:00") + 86400000;
  assert.equal(isDue(evening.release, check), true);
  assert.equal(claimRelease(evening, b, t, [], check + 1800000).release.status, "sending");
  assert.equal(claimRelease(evening, b, t, [], check + 7200001).release.status, "blocked");
  // A dated post keeps its 15 minutes, whichever way it is sent.
  const when = new Date(now + 3600000).toISOString();
  assert.equal(deadline(approved({ ...post, mode: "timed", when }).release), Date.parse(when) + 900000);
});

const reel = (id, volume, episode, extra = {}) => ({
  ...p,
  id,
  media: { hash: "hash-" + id },
  when: "2027-01-01T15:00:00.000Z",
  series: { title: "Story", volume, episode, size: 5 },
  ...extra,
});
const library = [
  reel("old", 1, 1),
  reel("c1", 3, 1),
  reel("c2", 3, 2),
  reel("d1", 4, 1),
  reel("d2", 4, 2),
  reel("skipped", 4, 3, { state: "Skipped" }),
  reel("no-video", 4, 4, { media: undefined }),
  reel("copy", 4, 5, { media: { hash: "hash-d1" } }),
  reel("elsewhere", 4, 1, { host: "other.org" }),
];
const itemsFor = (plan, stories = library) =>
  plan.days.slice(0, plan.ready.length).map((when, i) => {
    const story = stories.find((x) => x.id === plan.ready[i]);
    return { id: story.id, revision: story.revision, hash: story.media.hash, when };
  });

test("a proposed week uses free evenings and the newest finished Reels, once each", () => {
  const plan = weekPlan(library, b.id, "browser", now);
  assert.deepEqual(plan.ready, ["d1", "c1", "d2", "c2", "old"]);
  assert.equal(plan.days.length, 7);
  assert.equal(new Set(plan.days.map((d) => dateInDubai(Date.parse(d)))).size, 7);
  for (const day of plan.days) {
    assert.match(day, /T15:00:00\.000Z$/);
    assert.ok(Date.parse(day) >= earliest("browser", now));
  }
  // Tomorrow is already taken, and that video is not offered again.
  const booked = { ...reviewEdit(library[3], b, t, { ...post, hash: "hash-d1", mode: "timed", when: plan.days[0] }, now) };
  const later = weekPlan([...library.filter((x) => x.id !== "d1"), booked], b.id, "browser", now);
  assert.ok(!later.days.includes(plan.days[0]));
  assert.ok(!later.ready.includes("d1") && !later.ready.includes("copy"));
});

test("approving a week gives every Reel its own exact approval", () => {
  const items = itemsFor(weekPlan(library, b.id, "browser", now));
  const rows = approveWeek(library, b, t, { handle: "test", items }, now);
  assert.equal(rows.length, 5);
  rows.forEach((row, i) => {
    assert.equal(row.state, "Approved");
    assert.deepEqual(
      [row.release.mode, row.release.status, row.release.when, row.release.hash, row.release.handle],
      ["timed", "queued", items[i].when, items[i].hash, "test"],
    );
    assert.equal(claimRelease({ ...row, revision: 2 }, b, t, [], now).release.status, "sending");
  });
});

test("a week is refused when anything in it is wrong, and nothing is saved", () => {
  const root = mkdtempSync(join(tmpdir(), "week-test-"));
  const db = openStudio(root);
  try {
    for (const row of library) db.save({ ...row, revision: 0 }, "seed");
    const items = itemsFor(weekPlan(db.all(), b.id, "browser", now), db.all());
    const approve = (change, target = t, brand = b, handle = "test") =>
      db.tx(() =>
        approveWeek(db.all(), brand, target, { handle, items: change(structuredClone(items)) }, now).forEach((row) =>
          db.save(row, "review-week"),
        ),
      );
    const last = (fields) => (rows) => rows.with(-1, { ...rows.at(-1), ...fields });
    for (const change of [
      () => [],
      () => "all",
      (rows) => [...rows, ...rows],
      last({ revision: 9 }),
      last({ hash: "other" }),
      last({ when: items[0].when }),
      last({ when: new Date(now + 180000).toISOString() }),
      last({ when: new Date(now + 40 * 86400000).toISOString() }),
      last({ id: db.all().find((x) => x.id === "elsewhere").id }),
      last({ id: "skipped", hash: "hash-skipped" }),
    ])
      assert.throws(() => approve(change));
    assert.throws(() => approve((x) => x, { ...t, hold: "private" }));
    assert.throws(() => approve((x) => x, { ...t, delivery: "unverified" }));
    assert.throws(() => approve((x) => x, t, { ...b, paused: true }));
    assert.throws(() => approve((x) => x, t, b, "someone.else"));
    assert.equal(db.all().filter((x) => x.release).length, 0);
    approve((x) => x);
    assert.equal(db.all().filter((x) => x.release?.status === "queued").length, 5);
    assert.throws(() => approve((x) => x));
  } finally {
    db.close();
    rmSync(root, { recursive: true });
  }
});

test("the poster sends only due direct approvals, in order, and carries on after a failure", async () => {
  const direct = { ...t, delivery: "api" };
  const at = (minutes) => new Date(now + minutes * 60000).toISOString();
  const row = (id, when, target = direct) => ({
    ...reviewEdit({ ...p, id }, b, target, { ...post, mode: "timed", when }, now),
    revision: 2,
  });
  const rows = [
    row("second", at(6)),
    row("first", at(5)),
    row("later", at(60)),
    row("chrome", at(5), t),
    { ...approved({ ...post, mode: "content" }, direct), id: "private" },
    { ...row("sending", at(5)), state: "Sending" },
  ];
  const time = now + 7 * 60000;
  assert.deepEqual(dueNow(rows, time).map((x) => x.id), ["first", "second"]);
  assert.deepEqual(dueNow(rows, now), []);
  const sent = [];
  const results = await postDue(
    rows,
    async (id) => {
      sent.push(id);
      if (id === "first") throw Error("offline");
      return { release: { status: "published" } };
    },
    time,
  );
  assert.deepEqual(sent, ["first", "second"]);
  assert.deepEqual(results.map((x) => x.status), ["failed", "published"]);
});
