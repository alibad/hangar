import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { DATA_DIR } from "@/lib/db";
import { fleetGuard } from "@/lib/fleet";
import { readPortfolio } from "@/lib/portfolio-data";
import { googleToken, CLOUD_PLATFORM_SCOPE, SEARCH_CONSOLE_SCOPE } from "@/lib/products";
import type { FirstTaskFunnel } from "@/lib/portfolio-data-shared";
import { cohort, type Account, type TaskMark } from "@/lib/doit-cohort";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const file = async (name: string) => JSON.parse(await readFile(join(DATA_DIR, "doit", name + ".json"), "utf8"));
type Auth = Awaited<ReturnType<typeof googleToken>>;
async function query(url: string, auth: Auth, body?: object) {
  const r = await fetch(url, {
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
    headers: { Authorization: "Bearer " + auth.token, "Content-Type": "application/json",
      ...(auth.project ? { "x-goog-user-project": auth.project } : {}) },
    signal: AbortSignal.timeout(20000), cache: "no-store",
  });
  if (!r.ok) throw Error("Provider read failed");
  return r.json();
}
async function accounts(auth: Auth, project: string) {
  const excluded: string[] = await file("excluded");
  if (!Array.isArray(excluded) || excluded.some(x => !/^[a-f0-9]{64}$/.test(x))) throw Error("Invalid filters");
  const list: Account[] = [];
  let token = "";
  do {
    const params = new URLSearchParams({ maxResults: "1000", fields: "users(localId,createdAt),nextPageToken" });
    if (token) params.set("nextPageToken", token);
    const result = await query("https://identitytoolkit.googleapis.com/v1/projects/" + project + "/accounts:batchGet?" + params, auth);
    if (!Array.isArray(result.users)) throw Error("Incomplete account list");
    for (const u of result.users) list.push({ id: u.localId, joined: Number(u.createdAt),
      excluded: excluded.includes(createHash("sha256").update(u.localId).digest("hex")) });
    token = result.nextPageToken;
    if (list.length > 5000 || (token && !result.users.length)) throw Error("Incomplete account list");
  } while (token);
  return list;
}
async function marks(auth: Auth, project: string, events: boolean) {
  const collectionId = events ? "executionEvents" : "workItems";
  const keys = events ? ["type", "createdAt", "workItemId"] : ["createdAt", "completedAt"];
  const rows = await query("https://firestore.googleapis.com/v1/projects/" + project + "/databases/(default)/documents:runQuery", auth, {
    structuredQuery: { from: [{ collectionId, allDescendants: true }], select: { fields: keys.map(fieldPath => ({ fieldPath })) }, limit: 5001 },
  });
  if (!Array.isArray(rows) || rows.length > 5000 || rows.some(row => row.error)) throw Error("Incomplete ledger");
  const result: TaskMark[] = [];
  for (const { document } of rows) {
    if (!document) continue;
    const match = document.name.match(/\/documents\/users\/([^/]+)\/(workItems|executionEvents)\/([^/]+)$/);
    if (!match) continue;
    const fields = document.fields ?? {};
    const kind = fields.type?.stringValue;
    if (events && !["created", "started", "completed"].includes(kind)) continue;
    const ref = { id: match[1], task: events ? fields.workItemId?.stringValue : match[3] };
    result.push({ ...ref, at: Date.parse(fields.createdAt?.timestampValue), done: events && kind === "completed" });
    if (!events && fields.completedAt) result.push({ ...ref, at: Date.parse(fields.completedAt.timestampValue), done: true });
  }
  return result;
}
async function activation(project: string) {
  const auth = await googleToken(CLOUD_PLATFORM_SCOPE);
  const [people, items, events] = await Promise.all([accounts(auth, project), marks(auth, project, false), marks(auth, project, true)]);
  return cohort(people, [...items, ...events], Date.now());
}
async function search(hosts: string[]) {
  const auth = await googleToken(SEARCH_CONSOLE_SCOPE);
  const base = "https://www.googleapis.com/webmasters/v3/sites";
  const available = (await query(base, auth)).siteEntry.filter((s: {permissionLevel: string}) => s.permissionLevel !== "siteUnverifiedUser")
    .map((s: {siteUrl: string}) => s.siteUrl);
  const today = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Los_Angeles"}).format(new Date());
  const date = (offset: number) => new Date(Date.parse(today) - offset * 86400000).toISOString().slice(0,10);
  const startDate = date(30), endDate = date(3);
  const sites = await Promise.all(hosts.map(async host => {
    const property = ["sc-domain:" + host, "https://" + host + "/", "https://www." + host + "/"].find(x => available.includes(x));
    if (!property) return { host, property: null, totals: null };
    const data = await query(base + "/" + encodeURIComponent(property) + "/searchAnalytics/query", auth,
      {startDate, endDate, type:"web", dataState:"final"}).catch(() => null);
    const row = data?.rows?.[0];
    const totals = Number.isInteger(row?.clicks) && Number.isInteger(row?.impressions)
      ? { clicks: Number(row.clicks), impressions: Number(row.impressions) } : null;
    return { host, property, totals };
  }));
  return { startDate, endDate, sites };
}
// Keep the signing key out of the console. Only look for the one snapshot
// already requested, on local views, until both reports arrive.
async function readApple(appId?: string) {
  const existing = await file("apple").catch(() => null);
  if (existing?.complete) return existing;
  const marker = await file("pending").catch(() => null);
  if (!appId || marker?.appId !== appId || !(Date.parse(marker.until) > Date.now())) return existing;
  await promisify(execFile)(process.execPath, ["scripts/doit-apple.mjs"], {
    cwd: process.cwd(), timeout: 45000, env: { ...process.env, DOIT_APPLE_ID: appId, DOIT_REPORT_DIR: join(DATA_DIR, "doit") }
  }).catch(() => null);
  return file("apple").catch(() => existing);
}
async function report(app: FirstTaskFunnel) {
  const [usage, google, play, apple] = await Promise.all([
    activation(app.project).catch(() => null), search(app.sites).catch(() => null),
    file("play").then(p => app.playPackage && p.packageName === app.playPackage ? {
      visitors28: p.visitors28, uniqueInstallClicks28: p.uniqueInstallClicks28, ctr28: p.ctr28,
      asOf: p.asOf, impressions28: p.impressions28, conversion90: p.conversion90,
      acquisitions28: p.acquisitions28, opens28: p.opens28,
    } : null).catch(() => null),
    readApple(app.appleId).then(a => app.appleId && a?.appId === app.appleId ? {
      asOf: a.asOf, startDate: a.startDate, endDate: a.endDate, impressions: a.impressions,
      views: a.views, first: a.first, searchFirst: a.searchFirst,
    } : null).catch(() => null),
  ]);
  const { name, sitesNote, playUrl, appleId } = app;
  return { app: { name, sitesNote, playUrl, appleId }, checkedAt: new Date().toISOString(), usage, google, play, apple };
}
export type DoitReport = Awaited<ReturnType<typeof report>>;
let cache: { until: number; data: Promise<DoitReport> } | undefined;
export async function GET(request: Request) {
  const denied = fleetGuard(request);
  if (denied) return denied;
  const app = readPortfolio().funnel;
  if (!app) return Response.json({ error: "No product is set up for this report." }, { status: 404 });
  if (!cache || Date.now() >= cache.until) cache = { until: Date.now() + 600000, data: report(app) };
  const data = await cache.data;
  if ((!data.usage || !data.google) && cache) cache.until = Math.min(cache.until, Date.now() + 60000);
  return Response.json(data, {headers:{"Cache-Control":"no-store"}});
}
