import assert from "node:assert/strict";
import test from "node:test";
import { inspectPage, isSitemap, sitemapLocations } from "../src/lib/product-seo-checks.ts";

const origin = "https://example.com";
const page = (head, headers = {}) => ({ url: `${origin}/learn`, status: 200, body: `<html><head><title>Learn &amp; practice</title>${head}</head><body><h1>Learn</h1></body></html>`, contentType: "text/html", robotsTag: "", ...headers });
const robots = (body) => ({ url: `${origin}/robots.txt`, status: 200, contentType: "text/plain", robotsTag: "", body });
const sitemap = (body) => ({ url: `${origin}/sitemap.xml`, status: 200, contentType: "application/xml", robotsTag: "", body });
const healthyHead = '<meta name="description" content="Practice daily."><link rel="canonical" href="/learn/">';

test("SEO checks use the served URL, HTML metadata and XML sitemap", () => {
  const result = inspectPage("/learn", page(healthyHead), robots("User-agent: *\nDisallow: /private"), sitemap('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>'));
  assert.equal(result.title, "Learn & practice");
  assert.equal(result.checks.filter((check) => !check.pass).length, 0);
});

test("robots rules, noindex and canonical mismatches are reported independently", () => {
  const blocked = inspectPage("/learn", page('<link rel="canonical" href="/">'), robots("User-agent: Googlebot\nDisallow: /learn"), null);
  assert.equal(blocked.checks.find((check) => check.label === "Crawl directives").pass, false);
  assert.equal(blocked.checks.find((check) => check.label === "Canonical matches served URL").pass, false);
  const noindex = inspectPage("/learn", page(healthyHead, { robotsTag: "noindex, nofollow" }), robots("User-agent: *\nAllow: /"), null);
  assert.equal(noindex.checks.find((check) => check.label === "Crawl directives").detail, "Noindex directive");
});

test("robots can declare a same-origin sitemap and unrelated HTML is rejected", () => {
  assert.deepEqual(sitemapLocations(robots("Sitemap: https://elsewhere.example/sitemap.xml\nSitemap: /sitemaps/main.xml"), origin), [`${origin}/sitemaps/main.xml`]);
  assert.equal(isSitemap(sitemap("<!doctype html><title>Not found</title>")), false);
  assert.equal(isSitemap(sitemap("<sitemapindex><sitemap/></sitemapindex>")), true);
});
