import test from "node:test";
import assert from "node:assert/strict";
import { accountRows, libraryId, metaObservation, worldLogo } from "../src/lib/instagram/portfolio.ts";

test("library identities stay stable when public domains change", () => {
  const accounts = { aliases: { "notes.example": "product:notes", "new.example": "old.example" } };
  for (const [site, id] of [["notes.example", "product:notes"], ["new.example", "old.example"], ["same.example", "same.example"]]) {
    assert.equal(libraryId(site, accounts), id);
    assert.equal(libraryId(id, accounts), id);
  }
  assert.equal(libraryId("notes.example"), "notes.example");
});
test("suggestions and ownership evidence alone cannot establish publishing access", () => {
  const ids = ["new", "saved", "known", "private", "broken", "browser", "api", "paused"];
  const data = {
    brands: ids.map((id) => ({ id, handle: "suggestion", paused: id === "paused" })),
    destinations: {},
    stories: [
      { host: "new", media: {}, state: "Draft" },
      { host: "new", media: {}, state: "Skipped" },
    ],
    setup: { entries: [{ host: "saved", handle: "owner" }] },
    review: [
      { host: "known", delivery: "unverified", handle: "known.handle", hold: "Check access" },
      { host: "private", hold: "Private screening", delivery: "none" },
      { host: "broken", handle: "broken", delivery: "browser" },
      { host: "browser", delivery: "browser", composer: "https://business.facebook.com/", handle: "works" },
      { host: "api", delivery: "api", handle: "api" },
    ],
  };
  const rows = accountRows(data);
  assert.deepEqual(
    rows.map((x) => x.status),
    ["missing", "verify", "verify", "held", "verify", "ready", "ready", "held"],
  );
  assert.equal(rows[0].clips.length, 1);
  assert.equal(rows[0].handle, undefined);
  const accounts = { observations: [{ host: "saved", handle: "owner", note: "Checked by hand" }] };
  assert.equal(metaObservation(accounts, "saved", "owner"), "Checked by hand");
  assert.equal(metaObservation(accounts, "saved", "another"), undefined);
  assert.equal(metaObservation(undefined, "saved", "owner"), undefined);
});
test("World's logo is found by repository, in order, skipping projects that have none", () => {
  const repos = [
    { id: "a", fullName: "me/plain", sites: [{ logo: null }] },
    { id: "b", fullName: "me/Studio", sites: [{}, { logo: { hash: "h1" } }] },
    { id: "c", fullName: "me/other", sites: [{ logo: { hash: "h 2" } }] },
    { id: "d", fullName: null, sites: [{ logo: { hash: "h3" } }] },
  ];
  assert.equal(worldLogo(repos, ["me/plain", "studio", "me/other"]), "/api/world/local/proxy/logo?repo=b&v=h1");
  assert.equal(worldLogo(repos, ["me/other"]), "/api/world/local/proxy/logo?repo=c&v=h%202");
  assert.equal(worldLogo(repos, ["you/studio", "plain"]), undefined);
});
