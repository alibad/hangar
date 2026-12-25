import test from "node:test";
import assert from "node:assert/strict";
import { seriesCoverage } from "./instagram-series-audit.mjs";
const roster = [{ host: "one" }];
const complete = Array.from({ length: 5 }, (_, i) => ({
  host: "one",
  series: { title: "The one", episode: i + 1, size: 5 },
  media: { hash: String(i) },
  state: "Draft",
}));
test("a complete story is independent of delivery and enrollment outside the roster", () => {
  const more = [...complete, { host: "ignored", series: { title: "unrelated" }, media: { hash: "other" } }];
  assert.deepEqual(seriesCoverage(roster, more), { complete: 1, episodes: 5, gaps: [] });
  assert(more.slice(0, 5).every((p) => !p.release && p.state === "Draft"));
});
test("duplicate, missing, skipped, mixed stories and clips without an asset are flagged", () => {
  for (const change of [
    { state: "Skipped" },
    { series: complete[1].series },
    { media: complete[1].media },
    { media: null },
    { series: { ...complete[0].series, title: "Other" } },
  ]) {
    assert.deepEqual(seriesCoverage(roster, [{ ...complete[0], ...change }, ...complete.slice(1)]).gaps, [
      "one",
    ]);
  }
});

test("two volumes require distinct assets and complete playlists for each enrolled product", () => {
  const second = complete.map((s, i) => ({
    ...s,
    series: { ...s.series, volume: 2, title: "Sequel" },
    media: { hash: "new-" + i },
  }));
  const both = [...complete, ...second];
  assert.deepEqual(seriesCoverage(roster, both), { complete: 1, episodes: 10, gaps: [] });
  for (const broken of [
    both.slice(1),
    both.slice(0, -1),
    [...both, second[1]],
    [...both.slice(0, -1), { ...second[4], media: complete[0].media }],
    [...both.slice(0, -1), { ...second[4], series: { ...second[4].series, title: "Other" } }],
  ]) assert.deepEqual(seriesCoverage(roster, broken).gaps, ["one"]);
  const firstOnly = complete.map((s) => ({ ...s, host: "two" }));
  assert.deepEqual(seriesCoverage([...roster, { host: "two" }], [...both, ...firstOnly]).gaps, ["two"]);
});

test("a story that came over with a merged app is not asked of every app", () => {
  const extra = complete.map((s, i) => ({ ...s, series: { ...s.series, title: "From two", volume: 2, merged: "two" }, media: { hash: "m" + i } }));
  assert.deepEqual(seriesCoverage(roster, [...complete, ...extra]), { complete: 1, episodes: 5, gaps: [] });
});
