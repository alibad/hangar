// Run from Hangar with Node 22. Only aggregate counts are returned.
// The Monday Dubai review ends on Thursday in the GA4 property's Pacific calendar.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createJiti } from "jiti";
import { assessmentQuery, summarizeAssessments } from "../src/lib/assessment-experiments.ts";

const day = 86400000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
export function windows(asOf) {
  const date = Date.parse(asOf + "T00:00:00Z");
  if (!Number.isFinite(date) || iso(date) !== asOf) throw Error("Expected a Dubai calendar date YYYY-MM-DD");
  const monday = date - ((new Date(date).getUTCDay() + 6) % 7) * day;
  const end = monday - 4 * day;
  const period = (offset, days) => ({ startDate: iso(end - (offset + days - 1) * day), endDate: iso(end - offset * day) });
  return { week: period(0, 7), prior: period(7, 7), context: period(0, 28) };
}

const paths = ["/assessments", "/reference/cognitive-profile/ravens-matrices", "/ravens-matrices"];
export function landingQuery(range) {
  const query = assessmentQuery(7);
  const host = query.dimensionFilter.andGroup.expressions[0];
  return { ...query, dateRanges: [range], metrics: [{ name: "sessions" }],
    dimensions: [{ name: "sessionSourceMedium" }, { name: "landingPage" }],
    dimensionFilter: { andGroup: { expressions: [host,
      { filter: { fieldName: "landingPage", inListFilter: { values: paths, caseSensitive: true } } }] } } };
}
function landingCounts(report) {
  const rows = report.rows || [];
  return { limited: !!(report.metadata?.subjectToThresholding || report.metadata?.dataLossFromOtherRow || report.rowCount > rows.length),
    sessions: rows.map(row => {
      const [source, path] = row.dimensionValues.map(x => x.value);
      if (!paths.includes(path)) throw Error("Unexpected landing page");
      return { path, source: /^[\w.() -]{1,80} \/ [\w.() -]{1,50}$/.test(source) ? source : "Other / unknown",
        sessions: Number(row.metricValues[0].value) };
    }) };
}

async function review(asOf) {
  const periods = windows(asOf);
  const jiti = createJiti(import.meta.url, { alias: { "@": resolve("src") } });
  const { googleToken } = await jiti.import("../src/lib/products.ts");
  const board = await fetch("http://127.0.0.1:8003/api/products", { signal: AbortSignal.timeout(25000) });
  if (!board.ok) throw Error("Local Hangar products unavailable");
  const props = (await board.json()).products.find(p => p.id === "inner-quest")?.usage.properties;
  if (props?.length !== 1 || !/^\d+$/.test(props[0].id)) throw Error("Check the Inner Quest property mapping");
  const {token, project} = await googleToken();
  async function run(body) {
    const res = await fetch("https://analyticsdata.googleapis.com/v1beta/properties/" + props[0].id + ":runReport", {
      method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json",
        ...(project ? { "x-goog-user-project": project } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw Error("GA4 read failed, HTTP " + res.status);
    const data = await res.json();
    if (data.metadata?.timeZone !== "America/Los_Angeles") throw Error("Check the GA4 reporting time zone");
    return data;
  }
  const results = {};
  for (const [label, range] of Object.entries(periods)) {
    const days = label === "context" ? 28 : 7;
    const report = await run({ ...assessmentQuery(days), dateRanges: [range] });
    const landing = await run(landingQuery(range));
    results[label] = { ...range, ...summarizeAssessments(report, days), landing: landingCounts(landing) };
  }
  return results;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const asOf = process.argv[2] || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  try { console.log(JSON.stringify(await review(asOf), null, 2)); }
  catch (e) { console.error("Assessment review unavailable.", e.message); process.exitCode = 1; }
}
