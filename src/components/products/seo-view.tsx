"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import type { SeoMetrics, SeoReport, SeoSite } from "@/lib/product-seo-shared";

const number = new Intl.NumberFormat();

function Metrics({ metrics }: { metrics: SeoMetrics }) {
  return <span>{number.format(metrics.clicks)} clicks · {number.format(metrics.impressions)} impressions
    {metrics.ctr != null && ` · ${(metrics.ctr * 100).toFixed(1)}% CTR`}
    {metrics.position != null && ` · position ${metrics.position.toFixed(1)}`}
  </span>;
}

function SiteAssessment({ site, searchConnected }: { site: SeoSite; searchConnected: boolean }) {
  const checks = site.pages.flatMap((page) => page.checks);
  const failures = checks.filter((check) => !check.pass).length;
  return <article className="pr-seo-site">
    <div className="pr-seo-site-head">
      <div><h4>{site.name}</h4><a href={`https://${site.host}`} target="_blank" rel="noreferrer">{site.host} <ArrowUpRight size={12} aria-hidden="true" /></a></div>
      <small className={failures ? "pr-seo-warn" : ""}>{checks.length - failures}/{checks.length} checks passed</small>
    </div>
    {site.search.metrics ? <p><Metrics metrics={site.search.metrics} /></p>
      : <p>{site.search.message ?? (searchConnected ? "Search metrics unavailable." : "Connect Search Console to read search traffic.")}</p>}
    {site.keywords.length > 0 && <ul className="pr-seo-keywords" aria-label={`Target keywords for ${site.name}`}>
      {site.keywords.map((keyword) => <li key={keyword.query}><b>{keyword.query}</b>
        {keyword.metrics ? <Metrics metrics={keyword.metrics} /> : site.search.state === "available" ? <small>No query data returned</small> : null}</li>)}
    </ul>}
    <details>
      <summary>Page checks{failures ? ` · ${failures} to review` : ""}</summary>
      {site.pages.map((page) => <section key={page.path}>
        <a href={page.url} target="_blank" rel="noreferrer">{page.path} · {page.title || "Page response"}</a>
        <ul>{page.checks.map((check) => <li key={check.label} className={check.pass ? "" : "pr-seo-warn"}>
          {check.pass ? "Pass" : "Review"} · {check.label}{!check.pass && check.detail ? ` · ${check.detail}` : ""}
        </li>)}</ul>
      </section>)}
    </details>
  </article>;
}

async function requestReport(method: "GET" | "POST", signal?: AbortSignal): Promise<SeoReport | null> {
  const response = await fetch("/api/products/seo", { method, cache: "no-store", signal, headers: { "X-Hangar": "1" } });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error ?? "SEO assessment is unavailable.");
  return result as SeoReport | null;
}

export default function ProductSeoView({ host, onReport }: { host: string; onReport: (report: SeoReport) => void }) {
  const [report, setReport] = useState<SeoReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const request = new AbortController();
    requestReport("GET", request.signal).then(setReport).catch((error: Error) => {
      if (!request.signal.aborted) setError(error.message);
    }).finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, []);
  async function run() {
    setError("");
    setRunning(true);
    try { const next = await requestReport("POST"); setReport(next); if (next) onReport(next); }
    catch (error) { setError((error as Error).message); }
    finally { setRunning(false); }
  }

  const selected = report?.sites.find(site => site.host.replace(/^www\./, "") === host);
  return <section className="pr-seo" aria-label="SEO assessment" aria-busy={loading || running}>
    <header className="pr-seo-head">
      <div><h3>SEO assessment</h3>
        <p>{report ? `${report.sites.length} sites checked · ${new Date(report.checkedAt).toLocaleString()}` : "Check public pages, sitemap and target search queries."}</p></div>
      <button type="button" className="pr-more" onClick={() => void run()} disabled={loading || running}>
        <RefreshCw size={14} aria-hidden="true" className={running ? "is-spinning" : ""} />{running ? "Checking sites…" : "Assess all sites"}
      </button>
    </header>
    {error && <p className="pr-error" role="alert">{error}</p>}
    {report && <>
      <p className="pr-note">{report.searchConsole.connected ? `Google Search data for ${report.from} to ${report.through}.`
        : <>{report.searchConsole.message} <a href="https://search.google.com/search-console/" target="_blank" rel="noreferrer">Open Search Console</a></>}</p>
      {report.inventoryNote && <p className="pr-note">{report.inventoryNote}</p>}
      {selected ? <SiteAssessment site={selected} searchConnected={report.searchConsole.connected} /> : <p>No assessment for {host}.</p>}
      <details><summary>Other assessed sites</summary>
        <div className="pr-grid">{report.sites.filter(site => site !== selected).map((site) => <SiteAssessment key={site.host} site={site} searchConnected={report.searchConsole.connected} />)}</div>
      </details>
      {report.skippedProducts.length > 0 && <details className="pr-note"><summary>{report.skippedProducts.length} products without a site in inventory</summary>{report.skippedProducts.join(", ")}</details>}
    </>}
  </section>;
}
