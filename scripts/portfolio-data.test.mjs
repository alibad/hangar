import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { emptyPortfolio, portfolioFiles, portfolioReader } from "../src/lib/portfolio-files.ts";
import { brandBriefs, portfolioView } from "../src/lib/portfolio-data-shared.ts";
import { portfolioDir } from "./portfolio-dir.mjs";

const example = fileURLToPath(new URL("../config/portfolio.example", import.meta.url));
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), "hangar-portfolio-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("a Hangar without a portfolio reads as empty", t => {
  assert.deepEqual(portfolioReader(join(folder(t), "missing"))(), emptyPortfolio());
});

test("a changed file is read again, and a broken one is named instead of looking empty", t => {
  const dir = folder(t);
  cpSync(example, dir, { recursive: true });
  const read = portfolioReader(dir);
  assert.equal(read().groups[0].name, "Example Notes");
  assert.deepEqual(read().accounts, { aliases: {}, observations: [] });
  const groups = join(dir, portfolioFiles.groups);
  writeFileSync(groups, JSON.stringify([]));
  assert.deepEqual(read().groups, []);
  writeFileSync(groups, "[{");
  assert.throws(read, /product-groups\.json is not valid JSON/);
  writeFileSync(groups, "{}");
  assert.throws(read, /product-groups\.json should hold a JSON list/);
});

test("the pages get plans and links, never provider sources or unsent Instagram scripts", () => {
  const view = portfolioView({ ...emptyPortfolio(), challenges: { "notes.example": ["unsent"] },
    operations: { "notes.example": { links: { users: "https://notes.example/admin" }, source: { project: "private-project" } } } });
  assert.deepEqual(view.operations, { "notes.example": { users: "https://notes.example/admin" } });
  assert.doesNotMatch(JSON.stringify(view), /private-project|unsent/);
});

test("products enrolled later join the first set of brand briefs", () => {
  assert.deepEqual(brandBriefs({ brands: { a: ["A"] }, rollout: { b: { product: "b", brief: ["B"] } } }), { a: ["A"], b: ["B"] });
});

test("scripts look in the same folder as the console", () => {
  assert.equal(portfolioDir({ HANGAR_PORTFOLIO_DIR: "/data/mine" }), "/data/mine");
  assert.equal(portfolioDir({ HANGAR_DB_PATH: join("/data", "hangar.db") }), join("/data", "portfolio"));
});

test("no portfolio file is tracked, because this repository is public", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const tracked = execFileSync("git", ["ls-files", "config", "public/instagram", "scripts/native-walkthrough"], { cwd: root, encoding: "utf8" }).split("\n");
  const names = [...Object.values(portfolioFiles), "edition-campaigns.json", "apps.json"];
  assert.deepEqual(tracked.filter(file => !file.startsWith("config/portfolio.example/") &&
    (names.includes(file.split("/").at(-1)) || /^public\/instagram\/|\/native\/guides\//.test(file))), []);
});
