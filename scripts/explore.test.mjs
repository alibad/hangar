import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const scratch = await mkdtemp(path.join(tmpdir(), "hangar-explore-test-"));
const source = await readFile(new URL("../src/lib/explore.ts", import.meta.url), "utf8");
await writeFile(path.join(scratch, "explore.mjs"), ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const { exploreGroups, exploreIslands, exploreItem, inScope, sessionsByProject, shortAgo } = await import(pathToFileURL(path.join(scratch, "explore.mjs")));
test.after(() => rm(scratch, { recursive: true, force: true }));

const NOW = Date.parse("2026-11-30T12:00:00Z");
const ago = days => new Date(NOW - days * 86_400_000).toISOString();
const quiet = { ask: [], review: [] };
const repo = (id, fields = {}) => ({ id, name: id, family: "quest", sites: [], ...fields });
const session = (key, fields = {}) => ({ key, id: key, provider: "claude", title: `Work ${key}`, activityAt: ago(1), archived: false, unread: false, status: null, canResume: true, projects: [{ id: "web", name: "web", evidence: "edit-tool" }], ...fields });
const item = (r, { sessions = [], turn = quiet, live = false } = {}) => exploreItem(r, sessions, turn, live, NOW);

test("a project lands under the strongest reason to open it", () => {
  const ask = { ask: [{ kind: "ask", key: "a", text: "Pick a colour", at: ago(3), project: { id: "web", name: "web" } }], review: [] };
  assert.equal(item(repo("web", { lastActivity: ago(90) }), { turn: ask, live: true }).band, "you");
  assert.equal(item(repo("web", { meaning: { next: "Ship the form" }, lastActivity: ago(90) })).band, "you");
  assert.equal(item(repo("web", { lastActivity: ago(90) }), { live: true }).band, "live");
  assert.equal(item(repo("web", { lastActivity: ago(6) })).band, "week");
  assert.equal(item(repo("web", { lastActivity: ago(8) })).band, "month");
  assert.equal(item(repo("web", { lastActivity: ago(31) })).band, "quiet");
  assert.equal(item(repo("web")).band, "quiet");
});

test("loose files, pulls and pull requests are shown but never move a project up", () => {
  const messy = item(repo("web", { lastActivity: ago(80), openPRs: 2, sites: [{ role: "canonical", rel: "web", dirty: 12 }, { role: "worktree", rel: "web-2", dirty: 3 }], risks: [{ id: "pull", text: "" }, { id: "unpushed", text: "" }] }));
  assert.equal(messy.band, "quiet");
  assert.deepEqual([messy.dirty, messy.push, messy.pull, messy.prs], [15, true, true, 2]);
});

test("the note is the newer of the last session and the last commit", () => {
  const web = repo("web", { sites: [{ role: "canonical", rel: "web", commits: [{ at: ago(4), subject: "Older" }, { at: ago(2), subject: "Newest commit" }] }] });
  assert.deepEqual([item(web).note.kind, item(web).note.text], ["commit", "Newest commit"]);
  assert.equal(item(web, { sessions: [session("s", { activityAt: ago(1) })] }).note.kind, "session");
  assert.equal(item(web, { sessions: [session("s", { activityAt: ago(3) })] }).note.kind, "commit");
  assert.equal(item(repo("web")).note, null);
});

test("a sweep across many projects does not speak for one of them", () => {
  const many = ["web", "a", "b", "c"].map(id => ({ id, name: id, evidence: "edit-tool" }));
  const sessions = [session("sweep", { activityAt: ago(1), projects: many }), session("own", { activityAt: ago(5) })];
  assert.equal(item(repo("web"), { sessions }).note.text, "Work own");
  assert.equal(item(repo("web"), { sessions: sessions.slice(0, 1) }).note.text, "Work sweep");
});

test("continue picks the session on the row, or the newest one that can resume", () => {
  const sessions = [session("new", { canResume: false }), session("old", { activityAt: ago(9) })];
  assert.equal(item(repo("web"), { sessions }).resume.key, "old");
  assert.equal(item(repo("web")).resume, undefined);
});

test("archived sessions and probes are left out, the rest are newest first", () => {
  const map = sessionsByProject([session("a", { activityAt: ago(5) }), session("b"), session("c", { archived: true }), session("d", { probe: true })]);
  assert.deepEqual(map.get("web").map(s => s.key), ["b", "a"]);
});

test("grouped by activity: headings in order, questions before reviews, empty headings gone", () => {
  const turn = { ask: [{ kind: "ask", key: "x", text: "?", at: ago(9), project: { id: "asked" } }], review: [{ kind: "review", key: "y", text: "ok", at: ago(1), project: { id: "review" } }] };
  const items = [repo("old", { lastActivity: ago(200) }), repo("review", { lastActivity: ago(1) }), repo("asked", { lastActivity: ago(9) }), repo("b", { lastActivity: ago(3) }), repo("a", { lastActivity: ago(2) })].map(r => item(r, { turn }));
  assert.deepEqual(exploreGroups(items, "activity", []).map(g => [g.id, g.items.map(i => i.repo.id)]), [["you", ["asked", "review"]], ["week", ["a", "b"]], ["quiet", ["old"]]]);
});

test("grouped by island: the rail's order, the strongest project first in each", () => {
  const items = [repo("a", { lastActivity: ago(1) }), repo("b", { family: "labs", lastActivity: ago(1) }), repo("c", { lastActivity: ago(60), meaning: { next: "Do it" } })].map(r => item(r));
  assert.deepEqual(exploreGroups(items, "island", [{ id: "labs", name: "Labs" }, { id: "quest", name: "Quest" }, { id: "none", name: "None" }]).map(g => [g.name, g.items.map(i => i.repo.id)]), [["Labs", ["b"]], ["Quest", ["c", "a"]]]);
});

test("islands: fullest first, the unsorted pile last, the chosen one kept when it empties", () => {
  const repos = [repo("a"), repo("b"), repo("c", { family: "uncategorized" }), repo("d", { family: "uncategorized" }), repo("e", { family: "uncategorized" }), repo("f", { family: "labs" })];
  const islands = [{ id: "uncategorized", name: "Uncategorized" }, { id: "labs", name: "Labs" }, { id: "quest", name: "Quest" }, { id: "gone", name: "Gone" }, { id: "none", name: "None" }];
  assert.deepEqual(exploreIslands(repos, islands, "gone").map(f => [f.id, f.count]), [["quest", 2], ["labs", 1], ["gone", 0], ["uncategorized", 3]]);
});

test("scopes match the map's filters", () => {
  const rows = [repo("a"), repo("b", { attention: "focus" }), repo("c", { attention: "parked" }), repo("d", { attention: "focus", hidden: true })];
  assert.deepEqual(["visible", "focus", "parked", "hidden"].map(s => rows.filter(r => inScope(r, s)).map(r => r.id).join("")), ["abc", "b", "c", "d"]);
});

test("short ages", () => {
  assert.deepEqual([0, 0.5 / 24, 5 / 24, 3, 20, 100, 800].map(d => shortAgo(NOW - d * 86_400_000, NOW)), ["now", "30m", "5h", "3d", "2w", "3mo", "2y"]);
  assert.equal(shortAgo(0, NOW), "");
});
