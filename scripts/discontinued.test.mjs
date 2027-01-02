import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { build } from "esbuild";
import { createIslandStore } from "../src/lib/islands.ts";
import { joinRepos } from "../src/lib/project-groups.ts";
import { inScope } from "../src/lib/explore.ts";
import { withoutProducts } from "../src/lib/products-shared.ts";

const { outputFiles } = await build({ entryPoints: [new URL("../src/lib/project-priorities.ts", import.meta.url).pathname], bundle: true, write: false, format: "esm", platform: "node" });
const { discontinuedProducts, ownRepos, productPriority, restoreSteps } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);

const document = () => ({ families: [{ id: "product", name: "Product", repos: 3 }], repos: [
  { id: "web", family: "product", fullName: "Me/App-Web" }, { id: "app", family: "product", fullName: "Me/App" }, { id: "off", family: "product", fullName: "Me/Off", hidden: true },
] });
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "hangar-discontinued-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return createIslandStore(join(dir, "islands.json"));
}
const byId = async (store, doc) => Object.fromEntries((await store.apply(doc)).repos.map(r => [r.id, r]));
const mark = (repos, attention, more = {}) => ({ action: "set-project-state", repos, attention, ...more });

test("a discontinued project leaves the map for its own list, and comes back where it was", async t => {
  const store = await fixture(t), doc = document();
  await store.update(doc, mark(["web", "off"], "discontinued"));
  let world = await store.apply(doc);
  assert.equal(world.stats.repos, 1);
  for (const id of ["web", "off"]) {
    const repo = world.repos.find(r => r.id === id);
    assert.ok(repo.hidden && inScope(repo, "discontinued"));
    for (const scope of ["visible", "focus", "parked", "hidden"]) assert.equal(inScope(repo, scope), false, scope);
  }
  await store.update(doc, mark(["web", "off"], null));
  let repos = await byId(store, doc);
  assert.ok(!repos.web.hidden && !repos.off.hidden);
  assert.equal(repos.web.family, "product");
  // "Put back on the map", from a screen that only knows visibility, takes the mark off too.
  await store.update(doc, mark(["web"], "discontinued"));
  await store.update(doc, { action: "set-project-state", repos: ["web"], hidden: false });
  repos = await byId(store, doc);
  assert.ok(!repos.web.hidden && repos.web.attention === null);
});

test("a discontinued product takes its projects along, and one of them brings it back", async t => {
  const store = await fixture(t), doc = document();
  const product = { products: ["app.example.com"], productRepos: { "app.example.com": ["me/app-web", "me/app"] } };
  await store.update(doc, mark([], "discontinued", product));
  let world = await store.apply(doc);
  assert.equal(world.productAttention["app.example.com"], "discontinued");
  assert.equal(world.repos.filter(r => r.attention === "discontinued").length, 2);
  await store.update(doc, mark(["app"], "focus"));
  world = await store.apply(doc);
  assert.deepEqual(world.productAttention, {});
  assert.deepEqual(world.repos.map(r => r.attention), ["discontinued", "focus", undefined]);
  // Bringing the product back never touches a project that is in Focus.
  await store.update(doc, mark([], "discontinued", { products: ["app.example.com"], productRepos: { "app.example.com": ["me/app-web"] } }));
  await store.update(doc, mark([], null, { ...product, discontinuedOnly: true }));
  const repos = await byId(store, doc);
  assert.equal(repos.web.attention, null);
  assert.equal(repos.app.attention, "focus");
});

test("a project of several repositories is discontinued only when all of them are", () => {
  const repo = (id, attention) => ({ id, name: id, family: "product", attention, hidden: attention === "discontinued" });
  assert.equal(joinRepos("App", [repo("a", "discontinued"), repo("b", null)]).attention, null);
  assert.equal(joinRepos("App", [repo("a", "discontinued"), repo("b", "parked")]).attention, "parked");
  assert.equal(joinRepos("App", [repo("a", "discontinued"), repo("b", "discontinued")]).attention, "discontinued");
});

const product = (id, repos, week) => ({ id, name: id, domain: `${id}.com`, icon: null, sites: [], repos, publicRepos: [], feedback: { week, open: week, total: week, latest: [], where: [] },
  releases: { last: null, week, failed: 0, lastFailure: null }, usage: { week: week * 10, previous: week, properties: [] }, attention: 0, quiet: false });

test("a discontinued product leaves the lists and totals, and a shared repository stays in use", () => {
  const products = [product("one", ["me/one", "me/shared"], 2), product("two", ["me/two", "me/shared"], 3)], plans = { distribution: {}, groups: [] };
  const apps = products.map(p => ({ id: p.domain, repos: p.repos }));
  assert.deepEqual(ownRepos(apps[0], apps), ["me/one"]);
  const repos = [{ id: "1", fullName: "me/one", attention: "discontinued" }, { id: "2", fullName: "me/two" }, { id: "s", fullName: "me/shared", attention: "focus" }];
  assert.equal(discontinuedProducts(products, plans, { repos }).size, 0);
  const stopped = discontinuedProducts(products, plans, { repos, productAttention: { "one.com": "discontinued" } });
  assert.deepEqual([...stopped], ["one"]);
  assert.equal(productPriority([repos[0]]), "discontinued");
  const totals = { feedbackWeek: 5, feedbackOpen: 5, usersWeek: 50, usersPrevious: 5, releasesWeek: 5, failedWeek: 0 };
  const live = withoutProducts({ products, inbox: [{ product: "one" }, { product: "two" }], totals }, stopped);
  assert.deepEqual(live.products.map(p => p.id), ["two"]);
  assert.equal(live.inbox.length, 1);
  assert.deepEqual(live.totals, { feedbackWeek: 3, feedbackOpen: 3, usersWeek: 30, usersPrevious: 3, releasesWeek: 3, failedWeek: 0 });
});

test("Undo puts every project back exactly where it was", async t => {
  const store = await fixture(t), doc = document();
  await store.update(doc, mark(["web"], "focus"));
  const state = async () => (await store.apply(doc)).repos.map(r => [r.id, r.attention ?? null, !!r.hidden]);
  const before = await state(), projects = (await store.apply(doc)).repos.map(r => ({ id: r.id, attention: r.attention, hidden: r.hidden }));
  const product = { id: "app.example.com", repos: ["me/app-web", "me/app", "me/off"] };
  await store.update(doc, mark([], "discontinued", { products: [product.id], productRepos: { [product.id]: product.repos } }));
  for (const step of restoreSteps(product, null, projects)) await store.update(doc, { action: "set-project-state", ...step });
  assert.deepEqual(await state(), before);
  assert.deepEqual((await store.apply(doc)).productAttention, {});
});
