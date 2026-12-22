import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { portfolioDir } from "./portfolio-dir.mjs";

const config = portfolioDir();
const read = file => JSON.parse(readFileSync(join(config, file + ".json"), "utf8"));
const editions = read("product-editions")["chess-of-the-gnostics"];
const plans = read("edition-campaigns");
const catalogs = ["product-distribution", "product-plan-starters", "product-seo", "instagram-rollout", "instagram-pilot"];
const originals = new Map(catalogs.map(key => {
  const file = join(config, key + ".json");
  const empty = key === "instagram-pilot" ? "[]" : "{}";
  return [key, existsSync(file) ? readFileSync(file, "utf8").trimEnd() : empty];
}));
const data = Object.fromEntries(catalogs.map(key => [key, JSON.parse(originals.get(key))]));
const additions = new Map();

function add(key, domain, entry) {
  const target = data[key];
  const existing = Array.isArray(target) ? target.find(item => item.name === entry.name) : target[domain];
  if (existing) {
    if (!isDeepStrictEqual(existing, entry)) throw Error("Review existing " + key + " entry for " + domain);
    return;
  }
  if (Array.isArray(target)) target.push(entry);
  else target[domain] = entry;
  if (!additions.has(key)) additions.set(key, []);
  additions.get(key).push(Array.isArray(target) ? JSON.stringify(entry) : JSON.stringify(domain) + ": " + JSON.stringify(entry));
}

for (const plan of plans) {
  const { domain, bio, audience, experiment, activation, returnAction, landing, paths, keywords, items, series, action } = plan;
  const { id, name } = editions.find(site => site.domain === domain);
  const link = "https://" + domain + landing;
  const pages = ["", "/ar", "/tr"].flatMap(suffix => paths.map(path => (path === "/" ? "" : path) + suffix || "/"));
  add("product-distribution", domain, {
    name, relatedRepos: [], landingPath: landing, platforms: { Website: link },
    audience, experiment, activation, returnAction,
  });
  add("product-plan-starters", domain, { channel: "Instagram", next: experiment, measure: activation });
  add("product-seo", domain, { name, pages, keywords });
  add("instagram-rollout", domain, { product: id, brief: [name, bio, link, items[0][0], action] });
  add("instagram-pilot", domain, {
    name, series, for: audience, goal: activation, link,
    items: items.map(([hook, shot, caption, film]) => [hook, film ? "Walkthrough" : "Editorial brief", shot, caption]),
  });
}

for (const [key, rows] of additions) {
  const file = join(config, key + ".json");
  const original = originals.get(key);
  const prefix = original.slice(0, -1).trimEnd();
  const next = prefix + (prefix.length > 1 ? "," : "") + "\n  " + rows.join(",\n  ") + "\n" + original.at(-1) + "\n";
  if (!isDeepStrictEqual(JSON.parse(next), data[key])) throw Error("Unexpected catalog content in " + key);
  const temp = file + "." + process.pid;
  writeFileSync(temp, next, { flag: "wx" });
  renameSync(temp, file);
  console.log(key, rows.length);
}
