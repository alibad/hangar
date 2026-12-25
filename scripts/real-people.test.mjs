import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
// The app's imports leave out ".ts", which Node needs.
registerHooks({ resolve: (name, context, next) => next(/^\.[\w./-]*\/[\w-]+$/.test(name) ? `${name}.ts` : name, context) });
const { buildFunnelReport } = await import("../src/lib/real-people.ts");
const { isFunnelReport, readPeople } = await import("../src/lib/real-people-sources.ts");

const app = { id: "notes", name: "Notes", url: "https://notes.example", adminUrl: "https://notes.example/admin" };
const now = Date.parse("2026-12-24T12:00:00Z");
const report = buildFunnelReport(app, [{ firstSeenAt: now }, { firstSeenAt: now, engagedAt: now }, { firstSeenAt: now, staff: true }], now);
const source = { name: "Notes", report: "https://notes.example/api/admin/funnel", keyEnv: "FUNNEL_KEY_NOTES" };
const env = { FUNNEL_KEY_NOTES: "secret", HOME_TOKEN: "other" };
const answers = (status, body) => async () => new Response(JSON.stringify(body), { status });
const one = async (s, get, e = env) => (await readPeople({ "notes.example": s }, e, get))[0];

test("reads a product's own report with its key, and never follows a redirect", async () => {
  let asked;
  const got = await one(source, async (url, init) => { asked = { url: String(url), init }; return new Response(JSON.stringify(report)); });
  assert.deepEqual(got.report.windows[0].steps.map(s => s.people), [2, 1, 0, 0, 0]);
  assert.equal(asked.url, source.report);
  assert.equal(asked.init.headers.Authorization, "Bearer secret");
  assert.equal(asked.init.redirect, "error");
});

test("the key is sent only over https or to this machine, and only funnel keys can be named", async () => {
  const never = () => assert.fail("should not be asked");
  assert.match((await one({ ...source, report: "http://notes.example/x" }, never)).problem, /https/);
  assert.match((await one({ ...source, report: "nonsense" }, never)).problem, /https/);
  assert.match((await one({ ...source, keyEnv: "HOME_TOKEN" }, never)).problem, /FUNNEL_KEY_/);
  assert.match((await one(source, never, {})).problem, /FUNNEL_KEY_NOTES/);
});

test("a product that can't answer is named with what to do, and doesn't hide the others", async () => {
  assert.match((await one(source, answers(401, {}))).problem, /refused the key/);
  assert.match((await one(source, answers(404, {}))).problem, /Deploy/);
  assert.match((await one(source, answers(200, { schema: "real-people-funnel/2" }))).problem, /can't read/);
  const both = await readPeople({ a: source, b: { ...source, report: "https://down.example/" } }, env,
    async url => { if (String(url).includes("down")) throw new Error("offline"); return new Response(JSON.stringify(report)); });
  assert.ok(both[0].report);
  assert.match(both[1].problem, /could not be reached/);
});

test("a malformed report is refused rather than drawn", () => {
  assert.ok(isFunnelReport(report));
  for (const bad of [null, {}, { ...report, windows: [] }, { ...report, app: { ...app, adminUrl: "javascript:alert(1)" } }, { ...report, windows: [{ ...report.windows[0], steps: [] }] }])
    assert.ok(!isFunnelReport(bad));
});
