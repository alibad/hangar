import test from "node:test";
import assert from "node:assert/strict";
import { assessmentQuery, completionRate, events, summarizeAssessments } from "../src/lib/assessment-experiments.ts";

const row = (source, name, count) => ({
  dimensionValues: [{ value: source }, { value: name }], metricValues: [{ value: String(count) }],
});

test("production session source and trial events only", () => {
  const q = assessmentQuery(28);
  assert.deepEqual(q.dimensions.map(x => x.name), ["sessionSourceMedium", "eventName"]);
  assert.equal(q.dateRanges[0].startDate, "27daysAgo");
  assert.equal(assessmentQuery(7).dateRanges[0].startDate, "6daysAgo");
  assert.deepEqual(q.dimensionFilter.andGroup.expressions[0].filter.inListFilter.values, ["www.innerquest.app", "innerquest.app"]);
  assert.equal(new Set(events).size, 28);
  assert.ok(events.every(name => name.length <= 40));
});
test("separates variants, sources and the non-experiment total", () => {
  const result = summarizeAssessments({ rows: [
    row("bing / organic", "raven_button_entered", 4), row("bing / organic", "raven_open_completed", 1),
    row("bing / organic", "ravens_matrices_completed", 6), row("bing / organic", "user_signup", 9),
    row("chatgpt.com / ai-assistant", "big_five_entry_featured_started", 2),
    row("person@example.org / mail", "raven_open_answered", 1),
  ] }, 28);
  assert.equal(result.sources.length, 3);
  assert.deepEqual(result.sources.find(x => x.source === "bing / organic").counts,
    { raven_button_entered: 4, raven_open_completed: 1, ravens_matrices_completed: 6 });
  assert.equal(JSON.stringify(result).includes("example.org"), false);
  assert.equal(result.sources.find(x => x.source.startsWith("chatgpt")).counts.big_five_entry_featured_started, 2);
});
test("empty, partial and boundary-crossing reports", () => {
  assert.deepEqual(summarizeAssessments({}, 7).sources, []);
  assert.equal(summarizeAssessments({rowCount: 5, rows: []}, 28).limited, true);
  assert.equal(completionRate(0,0), "—");
  assert.equal(completionRate(1,2), "—");
  assert.equal(completionRate(4,1), "25.0%");
});
