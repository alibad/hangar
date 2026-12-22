import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { changeSignup, signupQueue, openStudio } from "../src/lib/instagram/store.ts";
const review = [
  { host: "connected", handle: "existing", delivery: "browser" },
  { host: "confirmed", handle: "direct", delivery: "api" },
  { host: "maybe", handle: "uncertain", delivery: "unverified" },
  { host: "paused", delivery: "none" },
  { host: "private", delivery: "none", hold: "Sharing hold" },
  { host: "first", delivery: "none" },
  { host: "second", delivery: "none" },
];
const brands = review.map((t) => ({ id: t.host, revision: 0, paused: t.host === "paused" }));
const before = Date.parse("2026-12-18T19:59:00Z");
const after = before + 60000;
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "ig-setup-"));
  const db = openStudio(dir);
  t.after(() => {
    db.close();
    rmSync(dir, { force: true, recursive: true });
  });
  db.set("review", review);
  const read = (now = before) => signupQueue(review, brands, db.get("signup-ledger"), now);
  function save(props = {}, now = before) {
    const q = read(now);
    changeSignup(
      db,
      review,
      brands,
      {
        action: "setup-record",
        created: true,
        host: q.today,
        setupRevision: q.revision,
        day: q.day,
        profileRevision: 0,
        handle: "@My.New_Account",
        ...props,
      },
      now,
    );
  }
  return { read, save, db };
}
test("only active unassigned apps, sharing holds last, no automatic skipped days", (t) => {
  const { read, save } = fixture(t);
  assert.deepEqual(read().queue, ["first", "second", "private"]);
  assert.equal(read(after + 86400000).today, "first");
  for (const host of ["paused", "private", "second", "maybe", "connected", "confirmed"])
    assert.throws(() => save({ host }));
});
test("Dubai date rollover, no second record, no credentials or publishing side effects", (t) => {
  const { db, read, save } = fixture(t);
  save();
  assert.equal(read().entries[0].handle, "my.new_account");
  assert.equal(read().today, undefined);
  assert.equal(read(after).today, "second");
  assert.throws(() => save({ host: "second", handle: "test2" }));
  assert.throws(() => save({ handle: "new", setupRevision: 0 }, after));
  assert.throws(() => save({ handle: "new", day: "2026-12-18" }, after));
  assert.throws(() => save({}, after));
  assert.deepEqual(db.get("review"), review);
  assert.equal(db.get("token"), undefined);
  assert.deepEqual(db.all(), []);
});
test("pause persists and correcting an entry does not consume another slot", (t) => {
  const { save, read } = fixture(t);
  save({ action: "setup-pause", paused: true });
  assert.equal(read(after).today, undefined);
  assert.throws(() => save({ host: "first" }));
  save({ action: "setup-pause", paused: false });
  save();
  save({ action: "setup-correct", host: "first" });
  assert.equal(read().today, undefined);
  assert.equal(read(after).today, "first");
});
test("explicit creation confirmation, fresh profile and a distinct valid handle required", (t) => {
  const { save, db } = fixture(t);
  for (const handle of [
    "",
    "A..b",
    "first.",
    "@EXISTING",
    "uncertain",
    "direct",
    "a/b",
    "a".repeat(31),
    "abc@a.com",
  ])
    assert.throws(() => save({ handle }));
  assert.throws(() => save({ created: false }));
  db.profile(brands.find((b) => b.id === "first"));
  assert.throws(() => save());
});

test("existing profiles can be logged in any order on one day, without changing delivery", (t) => {
  const { save, read, db } = fixture(t);
  save({ action: "setup-existing", host: "second", handle: "second.app" });
  save({ action: "setup-existing", host: "first", handle: "first.app" });
  assert.equal(read().entries.length, 2);
  assert.equal(read().lastDay, undefined);
  assert.equal(read().queue.includes("second"), false);
  assert.deepEqual(db.get("review"), review);
  assert.deepEqual(db.all(), []);
  assert.throws(() => save({ action: "setup-existing", host: "first", handle: "other" }));
  save({ action: "setup-correct", host: "first" });
  assert.throws(() => save({ action: "setup-existing", host: "first", handle: "@SECOND.APP" }));
});
test("recording rejects stale, reserved, held, unconfirmed and paused accounts", (t) => {
  const { save, db } = fixture(t);
  db.set("accounts", [{ profile: "@Reserved" }]);
  for (const args of [
    { host: "connected" },
    { host: "maybe" },
    { host: "private" },
    { host: "paused" },
    { host: "unknown" },
    { setupRevision: 2 },
    { created: false },
    { profileRevision: 3 },
    { handle: "reserved" },
  ])
    assert.throws(() => save({ action: "setup-existing", host: "second", ...args }));
  save({ action: "setup-pause", paused: true });
  assert.throws(() => save({ action: "setup-existing", host: "second" }));
});
test("a focused app can have a private record before enrollment", (t) => {
  const { db, read } = fixture(t);
  const app = { id: "new", revision: 0, focused: true };
  const body = {
    action: "setup-existing",
    host: app.id,
    profileRevision: 0,
    created: true,
    day: read().day,
    setupRevision: 0,
    handle: "app.name",
  };
  assert.throws(() => changeSignup(db, [], [{ ...app, focused: false }], body, before));
  changeSignup(db, [], [app], body, before);
  assert.equal(read().entries[0].host, "new");
  changeSignup(db, [], [app], { ...body, action: "setup-correct", setupRevision: 1 }, before);
  assert.equal(read().entries.length, 0);
});
