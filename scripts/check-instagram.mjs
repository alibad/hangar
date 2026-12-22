// Read-only check of a running local studio. Never talks to a social provider.
import assert from "node:assert/strict";
import { seriesCoverage } from "./instagram-series-audit.mjs";
import { createHash } from "node:crypto";
import { missing } from "./instagram-daily.mjs";

const api = "http://127.0.0.1:8003/api/products/instagram";
const get = (url, headers) => fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(30000) });
const response = await get(api);
assert.equal(response.status, 200);
assert.match(response.headers.get("cache-control"), /no-store/);
const data = await response.json();
assert.equal("token" in data, false, "The workspace must never return credentials.");
assert.equal((await get(api, { Origin: "https://example.org" })).status, 403);
const active = new Set(data.brands.map((x) => x.id));
assert.equal(active.size, data.brands.length);
const profiles = data.brands.filter((x) => x.account).map((x) => x.account.id);
assert.equal(profiles.length, new Set(profiles).size, "An account was assigned twice.");
const counts = {};
let videos = 0;
for (const story of data.stories) {
  assert(active.has(story.host));
  counts[story.state] = (counts[story.state] ?? 0) + 1;
  if (!story.media) continue;
  const url = api + "?" + new URLSearchParams({ video: story.id, v: story.media.hash });
  if (!videos) {
    const snippet = await get(url, { Range: "bytes=0-23" });
    assert.equal(snippet.status, 206);
    assert.equal((await snippet.arrayBuffer()).byteLength, 24);
    assert.equal((await get(url, { Range: "bytes=999999999-" })).status, 416);
    assert.equal((await get(url + "invalid")).status, 404);
  }
  const clip = await get(url);
  assert.equal(clip.status, 200);
  assert.equal(clip.headers.get("content-type"), "video/mp4");
  const bytes = Buffer.from(await clip.arrayBuffer());
  assert.equal(createHash("sha256").update(bytes).digest("hex"), story.media.hash);
  videos++;
}
if (data.review) {
  const coverage = seriesCoverage(data.review, data.stories);
  console.log({ series: coverage });
  if (process.argv.includes("--require-series"))
    assert.deepEqual(coverage.gaps, [], "Incomplete five-part series");
  const hosts = new Set(data.review.map((r) => r.host));
  assert.equal(hosts.size, data.review.length);
  const delivery = {};
  for (const r of data.review) {
    assert(active.has(r.host));
    assert(
      data.stories.some((p) => p.host === r.host && p.id === r.storyId),
      r.host,
    );
    delivery[r.delivery] = (delivery[r.delivery] ?? 0) + 1;
  }
  if (process.argv.includes("--review-count"))
    assert.equal(hosts.size, Number(process.argv[process.argv.indexOf("--review-count") + 1]));
  console.log({ enrolled: hosts.size, delivery, privateHolds: data.review.filter((r) => r.hold).length });
}
const gaps = data.brands
  .filter((b) => !data.review || data.review.some((x) => x.host === b.id))
  .filter((b) => !b.paused)
  .flatMap((b) => {
    const days = missing(data.stories.filter((s) => s.host === b.id));
    return days.length ? [{ app: b.name, days: days.length }] : [];
  });
console.log({
  apps: active.size,
  legacyMappings: profiles.length,
  counts,
  videos,
  gaps,
  lastRun: data.maintenance,
  errors: data.maintenanceErrors,
});
console.log(
  "Bio link holds",
  Object.entries(data.destinations ?? {})
    .filter(([, item]) => item.issue)
    .map(([id, item]) => [id, item.issue]),
);
