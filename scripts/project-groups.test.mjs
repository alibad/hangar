import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createIslandStore } from "../src/lib/islands.ts";
import { flatRepos, joinProjects, likelyTogether, projectIds, siteTarget, underProject } from "../src/lib/project-groups.ts";

const repo = (id, name, extra = {}) => ({ id, name, fullName: `robin/${name}`, family: "uncategorized", sites: [{ role: "canonical", rel: name }], commitCount: 10, openPRs: 0, risks: [], ...extra });
const world = () => ({ families: [{ id: "garden", name: "Garden", repos: 1 }, { id: "kitchen", name: "Kitchen", repos: 1 }, { id: "uncategorized", name: "Uncategorized", repos: 2 }], repos: [
  repo("app", "planner", { family: "garden", lastActivity: "2026-01-02T00:00:00Z", description: "Plan the beds", risks: [{ id: "dirty", level: "low", text: "2 files" }] }),
  repo("web", "planner-web", { commitCount: 5, openPRs: 2, lastActivity: "2026-01-09T00:00:00Z", sites: [{ role: "canonical", rel: "web" }, { role: "worktree", rel: "web-2" }], risks: [{ id: "dirty", level: "high", text: "9 files" }] }),
  repo("api", "planner-api"),
  repo("pie", "pie-chart", { family: "kitchen" }),
] });

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "hangar-groups-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "islands.json");
  return { file, store: createIslandStore(file) };
}

test("two repositories become one project that adds up their work and keeps each one whole", () => {
  const { repos } = world();
  const joined = joinProjects(repos, [{ name: "Planner", repos: ["app", "web"] }]);
  assert.deepEqual(joined.map(r => r.name), ["Planner", "planner-api", "pie-chart"]);
  const [planner] = joined;
  assert.equal(planner.id, "app");
  assert.equal(planner.commitCount, 15);
  assert.equal(planner.openPRs, 2);
  assert.equal(planner.lastActivity, "2026-01-09T00:00:00Z");
  assert.equal(planner.description, "Plan the beds");
  assert.deepEqual(planner.risks, [{ id: "dirty", level: "high", text: "planner: 2 files. planner-web: 9 files" }]);
  assert.deepEqual(planner.members.map(r => [r.id, r.name, r.sites.length]), [["app", "planner", 1], ["web", "planner-web", 2]]);
  // Actions name a folder by number, so each folder remembers its repository and its number there.
  assert.deepEqual([0, 1, 2].map(i => siteTarget(planner, i)), [{ repo: "app", site: 0 }, { repo: "web", site: 0 }, { repo: "web", site: 1 }]);
  assert.deepEqual(siteTarget(repos[1], 1), { repo: "web", site: 1 });
  assert.deepEqual(flatRepos(joined).map(r => r.id), ["app", "web", "api", "pie"]);
  assert.equal(projectIds(joined).get("web"), "app");
});

test("a group that is mostly elsewhere, or that overlaps another, changes nothing it should not", () => {
  const { repos } = world();
  assert.deepEqual(joinProjects(repos, [{ name: "Half here", repos: ["app", "not-on-this-machine"] }]).map(r => r.name), repos.map(r => r.name));
  const twice = joinProjects(repos, [{ name: "First", repos: ["app", "web"] }, { name: "Second", repos: ["web", "api"] }]);
  assert.deepEqual(flatRepos(twice).map(r => r.id), ["app", "web", "api", "pie"]);
});

test("a session in either repository is one session of the project", () => {
  const joined = joinProjects(world().repos, [{ name: "Planner", repos: ["app", "web"] }]);
  const lead = projectIds(joined), names = new Map(joined.map(r => [r.id, r.name]));
  const both = { id: "s", projects: [{ id: "web", name: "planner-web", evidence: "working-directory", files: ["a"] }, { id: "app", name: "planner", evidence: "edit-tool", files: ["b"] }] };
  assert.deepEqual(underProject(both, lead, names).projects, [{ id: "app", name: "Planner", evidence: "edit-tool", files: ["a", "b"] }]);
  const other = { id: "o", projects: [{ id: "pie", name: "pie-chart" }] };
  assert.equal(underProject(other, lead, names), other);
  assert.equal(both.projects.length, 2, "the session itself stays as it was read");
});

test("the list to pick from starts with the repositories that sound alike", () => {
  const { repos } = world();
  assert.deepEqual(likelyTogether([repos[1]], [repos[3], repos[2], repos[0]]).map(r => r.name), ["planner", "planner-api", "pie-chart"]);
});

test("combined projects are saved, counted once, and moved, focused and hidden as one", async t => {
  const { file, store } = await fixture(t);
  const doc = world();
  await store.update(doc, { action: "combine-projects", name: "  Planner ", repos: ["app", "web"] });
  let seen = await createIslandStore(file).apply(doc);
  assert.deepEqual(seen.repos.map(r => r.name), ["Planner", "planner-api", "pie-chart"]);
  assert.equal(seen.repos[0].family, "garden", "a sorted repository places the project");
  assert.equal(seen.islands.reduce((n, island) => n + island.repos, 0), 3);

  await store.update(doc, { action: "assign-island", island: "kitchen", repos: ["app"] });
  await store.update(doc, { action: "set-project-state", repos: ["web"], attention: "focus" });
  seen = await store.apply(doc);
  assert.equal(seen.repos[0].family, "kitchen");
  assert.ok(seen.repos[0].members.every(r => r.family === "kitchen" && r.attention === "focus"));
  await store.update(doc, { action: "set-project-state", repos: ["app"], hidden: true });
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(saved.projectVisibility, { app: true, web: true });
  assert.equal((await store.apply(doc)).repos[0].hidden, true);
});

test("hiding an island hides a combined project with every repository in it", async t => {
  const { store } = await fixture(t);
  const doc = world();
  await store.update(doc, { action: "combine-projects", name: "Planner", repos: ["app", "web"] });
  await store.update(doc, { action: "hide-island", island: "garden" });
  const [planner] = (await store.apply(doc)).repos;
  assert.equal(planner.hiddenByIsland, "garden");
  assert.ok(planner.members.every(r => r.hidden));
  await assert.rejects(store.update(doc, { action: "set-project-state", repos: ["web"], hidden: false }), /Edit islands/);
});

test("a repository belongs to one project, and separating brings each one back with its place", async t => {
  const { file, store } = await fixture(t);
  const doc = world();
  await store.update(doc, { action: "combine-projects", name: "Planner", repos: ["app", "web"] });
  await store.update(doc, { action: "combine-projects", name: "Back end", repos: ["api", "web"] });
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).projects, [{ name: "Back end", repos: ["api", "web"] }]);
  // The first one leads, so choosing another one first renames nothing else.
  await store.update(doc, { action: "combine-projects", name: "Back end", repos: ["web", "api"] });
  assert.equal((await store.apply(doc)).repos.find(r => r.members).id, "web");
  await store.update(doc, { action: "separate-project", project: "api" });
  assert.deepEqual((await store.apply(doc)).repos.map(r => r.name), doc.repos.map(r => r.name));
});

test("a bad request or a damaged file never changes what was saved", async t => {
  const { file, store } = await fixture(t);
  const doc = world();
  await store.update(doc, { action: "combine-projects", name: "Planner", repos: ["app", "web"] });
  const before = await readFile(file, "utf8");
  for (const body of [{ name: "One", repos: ["app"] }, { name: "", repos: ["app", "web"] }, { name: "x".repeat(61), repos: ["app", "web"] }, { name: "Twice", repos: ["app", "app"] }, { name: "Unknown", repos: ["app", "nowhere"] }, { name: "None" }]) {
    await assert.rejects(store.update(doc, { action: "combine-projects", ...body }));
  }
  await assert.rejects(store.update(doc, { action: "separate-project", project: "pie" }));
  assert.equal(await readFile(file, "utf8"), before);
  await writeFile(file, JSON.stringify({ version: 1, custom: {}, hidden: {}, assignments: {}, projects: [{ name: "Planner", repos: "app" }] }));
  await assert.rejects(createIslandStore(file).apply(doc), /Combined projects/);
});
