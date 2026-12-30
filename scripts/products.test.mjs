import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const scratch = await mkdtemp(path.join(tmpdir(), "hangar-products-test-"));
const source = await readFile(new URL("../src/lib/products-build.ts", import.meta.url), "utf8");
const exampleGroups = await readFile(new URL("../config/portfolio.example/product-groups.json", import.meta.url), "utf8");
await writeFile(path.join(scratch, "products-build.mjs"), ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const { buildProducts, orLast, primaryDomain, prettyName } = await import(pathToFileURL(path.join(scratch, "products-build.mjs")));
test.after(() => rm(scratch, { recursive: true, force: true }));

const NOW = Date.parse("2026-11-08T12:00:00Z");
const daysAgo = (n) => new Date(NOW - n * 86_400_000).toISOString();
const issue = (repo, n, days, open = true, labels = ["feedback"]) => ({ repo, number: n, title: `Report ${n}`, url: `https://github.com/${repo}/issues/${n}`, at: daysAgo(days), open, labels });
const project = (id, name, repo, domains, releasedDaysAgo = 3, state = "ready") => ({ id, name, repo, domains, production: { at: daysAgo(releasedDaysAgo), state, message: "Ship it" } });
const repo = (full, recent, extra = {}) => ({ repo: full, public: false, hasFeedback: true, open: recent.filter((i) => i.open).length, total: recent.length, recent, ...extra });
const config = (products = {}, extra = {}) => ({ vercelScope: "team", githubOwner: "me", sharedInbox: "me/inbox", hide: [], products, ...extra });
const base = { failures: [], releases: [], repos: [], properties: [], now: NOW };

test("shared deployment keeps separate audiences even when project aliases are incomplete", async () => {
  const editions = JSON.parse(await readFile(new URL("../config/portfolio.example/product-editions.json", import.meta.url), "utf8"));
  const sites = editions["shared-site"];
  const properties = sites.map(({ id, name, domain }, i) => ({ id, name, hosts: [domain], week: i + 1, previous: 0 }));
  const result = buildProducts({
    ...base, config: config({}, { editions }), properties,
    projects: [project("shared", "shared-site", null, [])],
    releases: [{ projectId: "shared", at: daysAgo(1), target: "production", state: "ready" }],
  });
  assert.equal(result.products.length, 3);
  for (const [index, site] of sites.entries()) {
    const product = result.products.find(p => p.id === site.id);
    assert.equal(product.domain, site.domain);
    assert.equal(product.usage.week, index + 1);
    assert.equal(product.releases.week, 1);
  }
});

test("primaryDomain prefers a custom domain without www", () => {
  assert.equal(primaryDomain(["www.coldclub.com", "coldclub.com", "cold-club.vercel.app"]), "coldclub.com");
  assert.equal(primaryDomain(["present.coldclub.com", "cc.vercel.app"]), "present.coldclub.com");
  assert.equal(primaryDomain(["only-this.vercel.app"]), "only-this.vercel.app");
  assert.equal(primaryDomain([]), null);
});

test("prettyName keeps names that are already cased", () => {
  assert.equal(prettyName("cold-club-web"), "Cold Club Web");
  assert.equal(prettyName("app:qatar-atlas"), "Qatar Atlas");
  assert.equal(prettyName("RTSAI-Web"), "RTSAI Web");
});

test("a configured product joins its sites and repositories, in the config's order", () => {
  const out = buildProducts({
    ...base,
    config: config({ rtsai: { name: "RTS AI", vercel: ["rtsai-web", "rtsai-play"], repos: ["RTSAI-Mod"] } }),
    projects: [project("p2", "rtsai-play", "me/RTSAI-WebGame", ["rtsai-play.vercel.app"]), project("p1", "rtsai-web", "me/RTSAI-Web", ["rtsai.net", "www.rtsai.net"])],
    repos: [repo("me/RTSAI-Web", [issue("me/RTSAI-Web", 1, 2)]), repo("me/RTSAI-Mod", [issue("me/RTSAI-Mod", 9, 20, false)])],
  });
  assert.equal(out.products.length, 1);
  const [p] = out.products;
  assert.equal(p.name, "RTS AI");
  assert.equal(p.domain, "rtsai.net");
  assert.deepEqual(p.sites.map((s) => s.project), ["rtsai-web", "rtsai-play"]);
  assert.deepEqual(p.repos.sort(), ["me/RTSAI-Mod", "me/RTSAI-Web", "me/RTSAI-WebGame"]);
  assert.equal(p.feedback.week, 1);
  assert.equal(p.feedback.open, 1);
  assert.equal(p.feedback.total, 2);
  assert.deepEqual(p.feedback.where.map((w) => [w.repo, w.open, w.total]), [["me/RTSAI-Web", 1, 1], ["me/RTSAI-Mod", 0, 1]]);
});

test("unlisted Vercel projects and feedback repositories become products of their own", () => {
  const out = buildProducts({
    ...base,
    config: config(),
    projects: [project("p1", "polytyper", "me/polytyper", ["polytyper.com"])],
    repos: [repo("me/ColdClubApp", [issue("me/ColdClubApp", 1, 1)]), repo("me/polytyper", [], { hasFeedback: false })],
  });
  assert.deepEqual(out.products.map((p) => p.id).sort(), ["coldclubapp", "polytyper"]);
  const poly = out.products.find((p) => p.id === "polytyper");
  assert.deepEqual(poly.feedback.where, [], "no feedback label means no feedback button sends there");
});

test("a group keeps both sites and their distinct reports under one product", () => {
  const [group] = JSON.parse(exampleGroups);
  const site = project("web", "notes-site", "me/notes-site", ["notes.example"]);
  const catalog = project("catalog", "notes-catalog", "me/notes-catalog", ["catalog.notes.example"]);
  const shared = { id: "123", name: "Notes", hosts: ["notes.example", "catalog.notes.example"], week: 10, previous: 6 };
  const out = buildProducts({ ...base, config: config({ "notes-catalog": { vercel: [catalog.name], ga4: [shared.id] } }, { groups: [group] }),
    projects: [catalog, site], repos: [repo("me/notes-ios", [issue("me/notes-ios", 1, 1)])], properties: [shared] });
  assert.deepEqual(out.products.map(p => p.name), ["Example Notes"]);
  const [product] = out.products;
  assert.equal(product.domain, "notes.example");
  assert.deepEqual(product.sites.map(s => s.domain), ["notes.example", "catalog.notes.example"]);
  assert.equal(product.usage.week, 10);
  assert.equal(product.feedback.open, 1);
  assert.deepEqual(product.repos.sort(), [...group.repos].sort());
});

test("two sites served by one project become one product that answers at both addresses", () => {
  const both = project("web", "boards", null, ["boards.example", "archive.example"]);
  const editions = { boards: [{ id: "boards", name: "Boards", domain: "boards.example" }, { id: "archive", name: "Archive", domain: "archive.example" }] };
  const out = buildProducts({ ...base, config: config({}, { editions, groups: [{ id: "boards", name: "Boards", members: ["boards", "archive"], repos: [] }] }),
    projects: [both], properties: [{ id: "1", name: "Boards", hosts: ["boards.example"], week: 2, previous: 0 }, { id: "2", name: "Archive", hosts: ["archive.example"], week: 3, previous: 0 }] });
  assert.deepEqual(out.products.map(p => [p.name, p.domain, p.usage.week]), [["Boards", "boards.example", 5]]);
});

test("the shared inbox is split by app: label, never shown as a product itself", () => {
  const out = buildProducts({
    ...base,
    config: config({ atlas: { name: "Qatar Atlas", vercel: ["qatar-atlas"], feedbackLabel: "app:qatar-atlas" } }),
    projects: [project("p1", "qatar-atlas", "me/qatar-atlas", ["qatar.humanquest.net"])],
    repos: [repo("me/inbox", [issue("me/inbox", 1, 1), issue("me/inbox", 2, 3)], {
      byLabel: {
        "app:qatar-atlas": { open: 1, total: 1, recent: [issue("me/inbox", 1, 1, true, ["feedback", "app:qatar-atlas"])] },
        "app:rtsai": { open: 1, total: 1, recent: [issue("me/inbox", 2, 3, true, ["feedback", "app:rtsai"])] },
      },
    })],
  });
  assert.ok(!out.products.some((p) => p.id === "inbox"));
  const atlas = out.products.find((p) => p.id === "atlas");
  assert.equal(atlas.feedback.week, 1);
  assert.deepEqual(atlas.feedback.where, [{ repo: "me/inbox", label: "app:qatar-atlas", open: 1, total: 1, public: false }]);
  assert.ok(out.products.some((p) => p.id === "rtsai" && p.feedback.week === 1), "a label no product claims still shows up");
  assert.equal(out.inbox.length, 2);
});

test("failures sort first, public feedback repositories are flagged, old silent products are quiet", () => {
  const out = buildProducts({
    ...base,
    config: config({}, { hide: ["junk"] }),
    projects: [
      project("a", "calm-site", "me/calm", ["calm.app"], 2),
      project("b", "broken-site", "me/broken", ["broken.app"], 9),
      project("c", "old-site", "me/old", ["old.app"], 90),
      project("d", "junk", null, ["junk.vercel.app"], 1),
    ],
    failures: [{ projectId: "b", at: daysAgo(1), state: "error", target: "production" }],
    releases: [{ projectId: "a", at: daysAgo(2), state: "ready", target: "production" }],
    repos: [repo("me/calm", [], { public: true, open: 0, total: 0 })],
  });
  assert.deepEqual(out.products.map((p) => p.id), ["broken-site", "calm-site", "old-site"]);
  assert.equal(out.products[0].releases.failed, 1);
  assert.equal(out.products[0].releases.lastFailure.project, "broken-site");
  assert.deepEqual(out.products[1].publicRepos, ["me/calm"]);
  assert.equal(out.products[1].releases.week, 1);
  assert.equal(out.products[2].quiet, true);
  assert.equal(out.totals.failedWeek, 1);
});

test("Analytics properties join by their web stream's domain or by id, and weeks are summed", () => {
  const out = buildProducts({
    ...base,
    config: config({ cold: { name: "Cold Club", vercel: ["cold-club-web"], ga4: ["999"] } }),
    projects: [project("p1", "cold-club-web", "me/cold_club_web", ["www.coldclub.com", "coldclub.com"])],
    properties: [
      { id: "111", name: "coldclub.com", hosts: ["coldclub.com"], week: 120, previous: 100 },
      { id: "999", name: "Cold Club app", hosts: [], week: 30, previous: 50 },
      { id: "222", name: "Someone else", hosts: ["else.com"], week: 5, previous: 5 },
    ],
  });
  const [p] = out.products;
  assert.equal(p.usage.week, 150);
  assert.equal(p.usage.previous, 150);
  assert.deepEqual(p.usage.properties.map((x) => x.id).sort(), ["111", "999"]);
  assert.equal(out.totals.usersWeek, 150);
});

test("without Analytics the people numbers stay unknown, not zero", () => {
  const out = buildProducts({ ...base, config: config(), projects: [project("p1", "site", "me/site", ["site.com"])] });
  assert.equal(out.products[0].usage.week, null);
  assert.equal(out.totals.usersWeek, null);
});

test("an unlinked card can use a saved island and a linked World project takes precedence", async () => {
  const module = await readFile(new URL("../src/lib/project-priorities.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(module, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText;
  const { createRequire } = await import("node:module");
  const require = createRequire(new URL("../src/lib/project-priorities.ts", import.meta.url));
  const lib = {};
  new Function("require", "exports", compiled)(id => require(id.startsWith("./") ? id + ".ts" : id), lib);
  const islands = [{ id: "side", name: "Side Projects" }, { id: "main", name: "Main" }];
  const atlas = { islands, productIslands: { solo: "side", grouped: "side" }, repos: [{ fullName: "me/app", family: "main" }] };
  const solo = { id: "solo", sites: [], repos: [] };
  const grouped = { id: "grouped", sites: [], repos: ["me/app", "me/mobile"], feedback: { total: 3 } };
  const result = lib.productsByIsland([solo, grouped], atlas);
  assert.deepEqual(result.map(s => s.id), ["side", "main"]);
  assert.equal(result[0].products[0], solo);
  assert.equal(result[1].products[0], grouped);
  islands[0].hidden = true;
  assert.equal(lib.productsByIsland([solo], atlas)[0].id, "unlinked-products");
});

test("a source that fails to answer keeps every product's last known site", () => {
  const good = { at: daysAgo(1), value: { projects: [project("p1", "plan", "me/plan", ["plans.test"])] } };
  const down = { status: "rejected", reason: new Error("offline") };
  const kept = orLast(down, good, daysAgo(0));
  assert.equal(kept, good);
  const [plan] = buildProducts({ ...base, config: config({ plan: { vercel: ["plan"] } }), projects: kept.value.projects }).products;
  assert.equal(plan.domain, "plans.test");
  assert.equal(orLast(down, undefined, daysAgo(0)), undefined);
  assert.deepEqual(orLast({ status: "fulfilled", value: 1 }, good, daysAgo(0)), { at: daysAgo(0), value: 1 });
});

test("the project review screen's styles never reach the Products page", async () => {
  // Both name their classes pr-. The review sheet stays loaded after a visit to World, and its .pr-islands
  // once boxed the whole product list into 270 pixels.
  const css = (file) => readFile(new URL(`../src/components/${file}`, import.meta.url), "utf8");
  const names = (text) => new Set(text.match(/\.pr-[a-z-]+/g));
  const review = names(await css("project-review.css"));
  for (const file of ["products/products.css", "products/product-surface.css"]) {
    assert.deepEqual([...names(await css(file))].filter((name) => review.has(name)), [], file);
  }
});
