import test from "node:test";
import assert from "node:assert/strict";
import { syncGroups, syncSummary } from "../src/lib/sync-plan.ts";

const row = (name, state, extra = {}) => ({ repo: name, name, where: `CODE/${name}`, folder: name, state, ...extra });
const done = (name, action, status = "done") => ({ repo: name, name, where: name, folder: name, action, status, message: "" });

test("only clean pulls and pushes are offered, and everything else says why it waits", () => {
  const groups = syncGroups([row("b", "push"), row("a", "push", { dirty: 3 }), row("c", "pull"), row("d", "diverged"), row("e", "overlap", { dirty: 1 }), row("f", "failed"),
    row("g", "local"), row("h", "unlinked"), row("i", "detached"), row("j", "current"), row("k", "busy"), row("l", "othername"), row("m", "a state from a newer engine")]);
  const names = key => groups[key].map(r => r.name);
  assert.deepEqual(names("pull"), ["c"]);
  assert.deepEqual(names("push"), ["a", "b"]);
  assert.deepEqual(names("needs"), ["d", "e", "f", "k", "l", "m"]);
  assert.deepEqual(names("apart"), ["g", "h", "i"]);
  assert.deepEqual(names("current"), ["j"]);
  assert.deepEqual(names("uncommitted"), ["a", "e"]);
});

test("the last line counts what was done and what was left alone", () => {
  assert.equal(syncSummary([done("a", "pull"), done("b", "pull"), done("c", "push")]), "Pulled 2 projects and pushed 1.");
  assert.equal(syncSummary([done("a", "push"), done("b", "push", "failed")]), "Pushed 1 project. 1 was left alone.");
  assert.equal(syncSummary([done("a", "pull", "failed"), done("b", "pull", "skipped")]), "2 were left alone.");
  assert.equal(syncSummary([done("a", "pull", "current")]), "Everything was already up to date.");
});
