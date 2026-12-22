import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { briefFields, pilotRate, validateRecord } from "../src/lib/distribution-brief.ts";
import { distributionRecord } from "../src/lib/distribution-brief-store.ts";

const brief = Object.fromEntries(Object.keys(briefFields).map(key => [key, key]));
const pilot = { source: "Private pilot · week 1", reached: "5", activated: "3", returned: "2" };
const record = { revision: 0, brief, pilot };

test("preparation persists separately for a domain and a catalog-only product and rejects stale writes", t => {
  const dir = mkdtempSync(join(tmpdir(), "hangar-prep-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const db = join(dir, "test.sqlite");
  const result = distributionRecord(db, "notes.example", record);
  assert.deepEqual(result, { ...record, revision: 1 });
  assert.deepEqual(distributionRecord(db, "notes.example"), result);
  assert.equal(distributionRecord(db, "notes.example", record), null);
  assert.equal(distributionRecord(db, "product:local").pilot, null);
  assert.equal(distributionRecord(db, "product:local", { ...record, pilot: null }).revision, 1);
  assert.equal(distributionRecord(db, "notes.example", { ...result, pilot: null }).revision, 2);
  assert.equal(distributionRecord(db, "notes.example", result), null);
  assert.deepEqual(distributionRecord(db, "notes.example").brief, brief);
});

test("manual counts are nested, anonymous aggregates with explicit unknowns", () => {
  assert.deepEqual(validateRecord(record), record);
  for (const changes of [{ reached: "-1" }, { returned: "4" }, { source: " " }, { reached: "3.2" }, { activated: "", returned: "7" }, { activated: null }, { returned: "1e2" }]) {
    assert.equal(validateRecord({ ...record, pilot: { ...pilot, ...changes } }), null);
  }
  assert.ok(validateRecord({ ...record, pilot: { ...pilot, returned: "" } }));
  assert.equal(validateRecord({ ...record, brief: { ...brief, audience: "x".repeat(301) } }), null);
  assert.equal(validateRecord({ ...record, brief: {} }), null);
  assert.equal(validateRecord({ ...record, revision: -1 }), null);
});

test("rates use the appropriate denominator and preserve zero vs missing", () => {
  assert.equal(pilotRate("3", "5"), "60%");
  assert.equal(pilotRate("2", "3"), "66.7%");
  assert.equal(pilotRate("0", "5"), "0%");
  assert.equal(pilotRate("", "5"), "—");
  assert.equal(pilotRate("0", "0"), "—");
});
