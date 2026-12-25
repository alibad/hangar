// Rules the browser half and the server half of the real-people kit share.

import { utcDay } from "./real-people";

/** A visitor's id: random, made by the browser after its person's first input. */
export const VISITOR_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** A feature name: lowercase words, so it is safe as a map key and a file name. */
export const FEATURE = /^[a-z][a-z0-9_]{0,39}$/;

/**
 * Input only a person makes. Crawlers that run a page's JavaScript never do these. The plain "scroll" event is left
 * out on purpose: a crawler's scrollTo fires it too.
 */
export const PERSON_INPUT_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

// Part of a referrer's host, or of a utm_source tag, and the channel it means. First match wins.
const HOSTS: [string, string][] = [
  ["google.", "google"], ["bing.", "bing"], ["reddit.com", "reddit"], ["facebook.", "facebook"], ["instagram.", "instagram"],
  ["twitter.", "twitter"], ["linkedin.", "linkedin"], ["lnkd.in", "linkedin"], ["youtube.", "youtube"], ["youtu.be", "youtube"],
];
const WHOLE_HOSTS: Record<string, string> = { "t.co": "twitter", "x.com": "twitter", "fb.com": "facebook", "fb.me": "facebook" };
const TAGS: [string, string][] = [
  ["google", "google"], ["bing", "bing"], ["reddit", "reddit"], ["facebook", "facebook"], ["instagram", "instagram"],
  ["twitter", "twitter"], ["linkedin", "linkedin"], ["youtube", "youtube"], ["newsletter", "email"], ["email", "email"],
];
const WHOLE_TAGS: Record<string, string> = { fb: "facebook", ig: "instagram", x: "twitter", yt: "youtube" };

export const SOURCES = ["google", "bing", "reddit", "facebook", "instagram", "twitter", "linkedin", "youtube", "email", "direct", "other"];

/** The channel a visit came from. A utm_source tag wins over the referrer; the site's own pages are not a source. */
export function sourceOf(href: string, referrer: string): string {
  let here: URL;
  try {
    here = new URL(href);
  } catch {
    return "other";
  }
  const tag = here.searchParams.get("utm_source")?.toLowerCase();
  if (tag) return WHOLE_TAGS[tag] ?? TAGS.find(([word]) => tag.includes(word))?.[1] ?? "other";
  let from = "";
  try {
    from = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    /* no referrer */
  }
  if (!from || from === here.hostname.toLowerCase().replace(/^www\./, "")) return "direct";
  return WHOLE_HOSTS[from] ?? HOSTS.find(([part]) => from.includes(part))?.[1] ?? "other";
}

/** Only the live site counts: not a local server, and not a preview deployment. www and bare both count. */
export function isLiveSite(hostname: string, siteUrl: string): boolean {
  try {
    const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
    const live = bare(new URL(siteUrl).hostname);
    return !/(^|\.)localhost$|^127\.|\.vercel\.app$/.test(live) && bare(hostname) === live;
  } catch {
    return false;
  }
}

// Every real browser's user agent starts with "Mozilla/". "node", "curl/7…" and a quoted string don't.
const SOFTWARE =
  /(?<!cu)bot\b|crawl|spider|slurp|headless|webindexer|externalagent|facebookexternalhit|lighthouse|pagespeed|google-(?:inspectiontool|pagerenderer|structured|read-aloud|site-verification)|mediapartners|adsbot|bingpreview|phantomjs|puppeteer|playwright|selenium|chatgpt|claude-?web|perplexity|ahrefs|semrush|bytespider|yandex(?!search|browser)|ia_archiver/i;

export function isSoftware(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  return !ua.startsWith("Mozilla/") || SOFTWARE.test(ua);
}

/** The month a visitor was first seen, as the server told their browser. */
export const isMonth = (v: unknown, now: number): v is string =>
  typeof v === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(v) && v <= utcDay(now).slice(0, 7);
