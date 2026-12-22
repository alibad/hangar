import { load } from "cheerio/slim";
import robotsParser from "robots-parser";
import type { SeoPage } from "./product-seo-shared";

export type SeoDocument = { url: string; status: number; body: string; contentType: string; robotsTag: string };

export function sitemapLocations(robots: SeoDocument | null, origin: string): string[] {
  const declared = [...(robots?.body.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim) ?? [])];
  const paths = declared.flatMap((match) => {
    try {
      const url = new URL(match[1], origin);
      return url.origin === origin ? [url.href] : [];
    } catch { return []; }
  });
  return [...new Set(paths.length ? paths : [`${origin}/sitemap.xml`])].slice(0, 3);
}

export function isSitemap(document: SeoDocument | null): boolean {
  if (document?.status !== 200) return false;
  return load(document.body, { xml: true }).root().children("urlset, sitemapindex").length > 0;
}

function comparableUrl(url: string): string {
  const parsed = new URL(url);
  return `${parsed.origin}${parsed.pathname.replace(/\/$/, "")}${parsed.search}`;
}

export function inspectPage(path: string, page: SeoDocument, robots: SeoDocument | null, sitemap: SeoDocument | null): SeoPage {
  const html = page.status === 200 && /(?:text\/html|application\/xhtml\+xml)/i.test(page.contentType);
  if (!html) return { path, url: page.url, title: "", checks: [{ label: "HTML response", pass: false, detail: `HTTP ${page.status}${page.contentType ? ` · ${page.contentType}` : ""}` }] };

  const $ = load(page.body);
  const title = $("head title").first().text().trim().slice(0, 180);
  const description = $("head meta[name=description i]").first().attr("content")?.trim();
  const canonical = $("head link[rel~=canonical i]").map((_, element) => $(element).attr("href")?.trim() ?? "").get();
  let canonicalMatches = false;
  if (canonical.length === 1 && canonical[0]) {
    try { canonicalMatches = comparableUrl(new URL(canonical[0], page.url).href) === comparableUrl(page.url); }
    catch { /* malformed canonical */ }
  }
  const directives = $("meta[name=robots i], meta[name=googlebot i]").map((_, element) => $(element).attr("content") ?? "").get();
  const blocked = [...directives, page.robotsTag].some((value) => /(?:^|[\s,:])(?:noindex|none)(?:$|[\s,;])/i.test(value));
  const hasRobots = robots?.status === 200 && !/html/i.test(robots.contentType) && !/^\s*</.test(robots.body);
  const allowed = !hasRobots || robotsParser(robots.url, robots.body).isAllowed(page.url, "Googlebot") !== false;
  return { path, url: page.url, title, checks: [
    { label: "HTML response", pass: true },
    { label: "Page title", pass: !!title },
    { label: "Search description", pass: !!description },
    { label: "H1 text", pass: $("h1").toArray().some((element) => $(element).text().trim()) },
    { label: "Canonical matches served URL", pass: canonicalMatches, detail: canonical.length > 1 ? "Multiple canonical links" : canonical[0]?.slice(0, 200) },
    { label: "Crawl directives", pass: !blocked && allowed, detail: blocked ? "Noindex directive" : allowed ? undefined : "Blocked for Googlebot by robots.txt" },
    { label: "Robots file", pass: hasRobots, detail: hasRobots ? undefined : "No readable robots.txt" },
    { label: "XML sitemap", pass: isSitemap(sitemap), detail: sitemap?.url },
  ] };
}
