import { FUNNEL_SCHEMA, FUNNEL_STEPS, type FunnelReport } from "./real-people";
import type { PeopleSource } from "./portfolio-data-shared";

/**
 * Reads each product's real-people funnel from the product itself. Hangar keeps no copy and recounts nothing, so
 * this page and the product's own admin page always show the same numbers. See docs/real-people.md.
 */

/** A report can say its app has no accounts, so the last two steps mean nothing there. */
export type PeopleReport = FunnelReport & { noAccounts?: true };
export type PeopleAnswer = { host: string; name: string; report: PeopleReport } | { host: string; name: string; problem: string };

const KEY_NAME = /^FUNNEL_KEY_[A-Z0-9_]+$/;
const count = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
const list = (v: unknown, ok: (row: Record<string, unknown>) => boolean) =>
  Array.isArray(v) && v.every((row) => !!row && typeof row === "object" && ok(row as Record<string, unknown>));

export function isFunnelReport(value: unknown): value is PeopleReport {
  const r = value as FunnelReport | null;
  return !!r && typeof r === "object" && r.schema === FUNNEL_SCHEMA && Number.isFinite(r.generatedAt)
    && (r.countedFrom === null || typeof r.countedFrom === "string")
    && typeof r.app?.name === "string" && /^https:\/\//.test(r.app.adminUrl)
    && r.windows.length > 0 && list(r.windows, (w) => count(w.days) && count(w.cameBack)
      && Array.isArray(w.steps) && w.steps.length === FUNNEL_STEPS.length
      && list(w.steps, (s) => typeof s.key === "string" && typeof s.label === "string" && typeof s.means === "string" && count(s.people))
      && list(w.sources, (s) => typeof s.source === "string" && count(s.visited) && count(s.engaged) && count(s.signedUp))
      && list(w.features, (f) => typeof f.name === "string" && count(f.people))
      && list([w.leftOut], (l) => count(l.staff) && count(l.existingMembers)));
}

/** The key goes only to the address in the portfolio file: https, or this machine, and never through a redirect. */
function reportUrl(source: PeopleSource): URL | null {
  if (typeof source.report !== "string" || !URL.canParse(source.report)) return null;
  const url = new URL(source.report);
  return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) ? url : null;
}

async function read(host: string, source: PeopleSource, env: Record<string, string | undefined>, get: typeof fetch): Promise<PeopleAnswer> {
  const name = source.name || host;
  const no = (problem: string) => ({ host, name, problem });
  const url = reportUrl(source);
  if (!url) return no("The report address in product-people.json should start with https://.");
  if (!KEY_NAME.test(source.keyEnv ?? "")) return no("keyEnv in product-people.json should name a variable that starts with FUNNEL_KEY_.");
  const key = env[source.keyEnv]?.trim();
  if (!key) return no(`Add ${source.keyEnv} to .env.local and restart Hangar.`);
  try {
    const res = await get(url, { headers: { Authorization: `Bearer ${key}` }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (res.status === 401 || res.status === 403) return no(`${name} refused the key. Check that ${source.keyEnv} matches the one set there.`);
    if (res.status === 404) return no(`${name} doesn't serve the funnel yet. Deploy its updated backend.`);
    if (!res.ok) return no(`${name} answered ${res.status}. Try again in a minute.`);
    const report: unknown = await res.json();
    return isFunnelReport(report) ? { host, name, report } : no(`${name} sent a report this version of Hangar can't read.`);
  } catch {
    return no(`${name} could not be reached.`);
  }
}

export const readPeople = (sources: Record<string, PeopleSource>, env: Record<string, string | undefined> = process.env, get: typeof fetch = fetch) =>
  Promise.all(Object.entries(sources).map(([host, source]) => read(host, source, env, get)));
