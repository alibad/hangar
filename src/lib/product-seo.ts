import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "@/lib/db";
import { assertPublicUrl } from "@/lib/forge/sources";
import { readPortfolio } from "@/lib/portfolio-data";
import { googleToken, productsReport, SEARCH_CONSOLE_SCOPE } from "@/lib/products";
import { inspectPage, isSitemap, sitemapLocations, type SeoDocument } from "./product-seo-checks";
import type { SeoMetrics, SeoReport, SeoSite } from "./product-seo-shared";

const REPORT_FILE = path.join(DATA_DIR, "product-seo.json");
const DAY = 86_400_000;
const MAX_BYTES = 2_500_000;
const SC_API = "https://www.googleapis.com/webmasters/v3/sites";
const siteKey = (host: string) => host.toLowerCase().replace(/^www\./, "");
const regexEscape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
type SiteInput = { name: string; host: string; pages: string[]; keywords: string[] };
type SearchSession = { headers: Record<string, string>; properties: string[] };

async function documentAt(address: string): Promise<SeoDocument> {
  const signal = AbortSignal.timeout(10_000);
  for (let redirects = 0; redirects < 5; redirects += 1) {
    const url = await assertPublicUrl(address);
    const response = await fetch(url, { redirect: "manual", signal, cache: "no-store", headers: { "User-Agent": "Hangar SEO audit/1.0" } });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      address = new URL(location, url).href;
      continue;
    }
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    let body = "";
    let bytes = 0;
    if (reader) {
      try {
        while (bytes < MAX_BYTES) {
          const { done, value } = await reader.read();
          if (done) break;
          const remaining = MAX_BYTES - bytes;
          body += decoder.decode(value.subarray(0, remaining), { stream: true });
          bytes += value.length;
        }
        body += decoder.decode();
      } finally {
        await reader.cancel().catch(() => undefined);
      }
    }
    return { url: url.href, status: response.status, body, contentType: response.headers.get("content-type") ?? "", robotsTag: response.headers.get("x-robots-tag") ?? "" };
  }
  throw new Error("Too many redirects");
}

async function searchSession(): Promise<SearchSession> {
  const { token, project } = await googleToken(SEARCH_CONSOLE_SCOPE);
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  if (project) headers["x-goog-user-project"] = project;
  const response = await fetch(SC_API, { headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    if (error?.error?.details?.some((detail: { reason?: string }) => detail.reason === "SERVICE_DISABLED")) {
      throw new Error("Enable the Search Console API in the Google Cloud project used by Hangar.");
    }
    throw new Error(`Search Console property access returned HTTP ${response.status}. Check the Google sign-in and property permissions.`);
  }
  const data = await response.json() as { siteEntry?: { siteUrl: string; permissionLevel: string }[] };
  return { headers, properties: (data.siteEntry ?? []).filter((entry) => entry.permissionLevel !== "siteUnverifiedUser").map((entry) => entry.siteUrl) };
}

function propertyFor(properties: string[], homepage: string): string | undefined {
  const url = new URL(homepage);
  const exact = properties.find((property) => property === `${url.origin}/`);
  if (exact) return exact;
  return properties.filter((property) => {
    if (!property.startsWith("sc-domain:")) return false;
    const domain = property.slice("sc-domain:".length);
    return url.hostname === domain || url.hostname.endsWith(`.${domain}`);
  }).sort((a, b) => b.length - a.length)[0];
}

async function searchMetrics(session: SearchSession, property: string, origin: string, startDate: string, endDate: string, query?: string): Promise<SeoMetrics | null> {
  const filters = [{ dimension: "page", operator: "includingRegex", expression: `^${regexEscape(origin)}/` }];
  if (query) filters.push({ dimension: "query", operator: "equals", expression: query.toLowerCase() });
  const response = await fetch(`${SC_API}/${encodeURIComponent(property)}/searchAnalytics/query`, {
    method: "POST", headers: session.headers, cache: "no-store", signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ startDate, endDate, type: "web", dataState: "final", rowLimit: 1, dimensionFilterGroups: [{ filters }] }),
  });
  if (!response.ok) throw new Error(`Search Console query returned HTTP ${response.status}.`);
  const { rows } = await response.json() as { rows?: SeoMetrics[] };
  const row = rows?.[0];
  return row ? { clicks: row.clicks, impressions: row.impressions, ctr: row.impressions ? row.ctr : null, position: row.impressions ? row.position : null } : null;
}

async function inspectSite(site: SiteInput, search: SearchSession | null, from: string, through: string): Promise<SeoSite> {
  const home = await documentAt(`https://${site.host}/`).catch(() => null);
  const origin = home?.status === 200 ? new URL(home.url).origin : `https://${site.host}`;
  const robots = await documentAt(`${origin}/robots.txt`).catch(() => null);
  const sitemaps = await Promise.all(sitemapLocations(robots, origin).map((url) => documentAt(url).catch(() => null)));
  const sitemap = sitemaps.find(isSitemap) ?? null;
  const pages = await Promise.all(site.pages.map(async (pagePath) => {
    const url = new URL(pagePath, origin).href;
    try {
      const document = pagePath === "/" && home ? home : await documentAt(url);
      return inspectPage(pagePath, document, robots, sitemap);
    } catch (error) {
      return { path: pagePath, url, title: "", checks: [{ label: "HTML response", pass: false, detail: error instanceof Error ? error.message : "Request failed" }] };
    }
  }));
  const keywords = site.keywords.map((query) => ({ query, metrics: null as SeoMetrics | null }));
  if (!search) return { name: site.name, host: site.host, pages, keywords, search: { state: "unavailable" } };
  const property = propertyFor(search.properties, `${origin}/`);
  if (!property) return { name: site.name, host: site.host, pages, keywords, search: { state: "unavailable", message: "No verified Search Console property for this site." } };
  try {
    const [total, ...queries] = await Promise.all([searchMetrics(search, property, origin, from, through),
      ...site.keywords.map((query) => searchMetrics(search, property, origin, from, through, query))]);
    const metrics = total ?? { clicks: 0, impressions: 0, ctr: null, position: null };
    return { name: site.name, host: site.host, pages, keywords: keywords.map((keyword, i) => ({ ...keyword, metrics: queries[i] })), search: { state: "available", property, metrics } };
  } catch (error) {
    return { name: site.name, host: site.host, pages, keywords, search: { state: "unavailable", property, message: (error as Error).message } };
  }
}

async function buildReport(): Promise<SeoReport> {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const end = Date.parse(`${today}T00:00:00Z`) - 3 * DAY;
  const from = new Date(end - 27 * DAY).toISOString().slice(0, 10);
  const through = new Date(end).toISOString().slice(0, 10);
  const [inventory, connection] = await Promise.allSettled([productsReport(), searchSession()]);
  const products = inventory.status === "fulfilled" ? inventory.value.products : [];
  const sites = new Map<string, SiteInput>();
  for (const [host, entry] of Object.entries(readPortfolio().seo)) sites.set(siteKey(host), { host, ...entry });
  for (const product of products) {
    const hosts = new Set([product.domain, ...product.sites.map((site) => site.domain)]);
    for (const host of hosts) {
      if (host && !sites.has(siteKey(host))) sites.set(siteKey(host), { name: product.name, host, pages: ["/"], keywords: [] });
    }
  }
  const inputs = [...sites.values()];
  const checked: SeoSite[] = [];
  for (let i = 0; i < inputs.length; i += 6) {
    checked.push(...await Promise.all(inputs.slice(i, i + 6).map((site) => inspectSite(site, connection.status === "fulfilled" ? connection.value : null, from, through))));
  }
  return {
    checkedAt: new Date().toISOString(), from, through, sites: checked,
    skippedProducts: products.filter((product) => !product.domain && ![...sites.values()].some((site) => site.name.toLowerCase() === product.name.toLowerCase())).map((product) => product.name),
    searchConsole: connection.status === "fulfilled" ? { connected: true } : { connected: false, message: (connection.reason as Error).message },
    inventoryNote: inventory.status === "rejected" || !inventory.value.sources.vercel.ok
      ? "Vercel inventory unavailable. Configured sites and any known product domains were checked."
      : inventory.value.stale ? "The domain inventory was cached. Each listed page was checked live." : undefined,
  };
}

export async function readSeoReport(): Promise<SeoReport | null> {
  try { return JSON.parse(await readFile(REPORT_FILE, "utf8")) as SeoReport; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}

let inflight: Promise<SeoReport> | null = null;
export function refreshSeoReport(): Promise<SeoReport> {
  inflight ??= buildReport().then(async (report) => {
    await mkdir(DATA_DIR, { recursive: true });
    const temp = `${REPORT_FILE}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, JSON.stringify(report), { mode: 0o600 });
      await rename(temp, REPORT_FILE);
    } finally { await rm(temp, { force: true }); }
    return report;
  }).finally(() => { inflight = null; });
  return inflight;
}
