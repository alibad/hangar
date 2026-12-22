const flags = new Set(process.argv.slice(2));
const endpoint = new URL("/api/products/seo", process.env.HANGAR_SEO_URL || "http://127.0.0.1:8003");
if (!["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname) || endpoint.username || endpoint.password) {
  throw new Error("Use a local Hangar address with HANGAR_SEO_URL.");
}

const saved = flags.has("--saved");
try {
  const response = await fetch(endpoint, { method: saved ? "GET" : "POST", headers: { "X-Hangar": "1" }, signal: AbortSignal.timeout(240_000) });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error ?? `HTTP ${response.status}`);
  }
  const report = await response.json();
  if (flags.has("--json")) console.log(JSON.stringify(report, null, 2));
  else if (!report) console.log("No saved SEO assessment. Run the command without --saved.");
  else {
    console.log(`SEO · ${report.sites.length} sites · ${report.checkedAt}`);
    if (report.inventoryNote) console.log(report.inventoryNote);
    if (!report.searchConsole.connected) console.log(`Search Console unavailable · ${report.searchConsole.message}`);
    for (const site of report.sites) {
      const issues = site.pages.flatMap((page) => page.checks.filter((check) => !check.pass).map((check) => `${page.path} ${check.label}`));
      const traffic = site.search.metrics ? ` · ${site.search.metrics.clicks} search clicks, ${site.search.metrics.impressions} impressions` : "";
      console.log(`${issues.length ? "REVIEW" : "PASS"}  ${site.host}${traffic}${issues.length ? ` · ${issues.join(", ")}` : ""}`);
    }
  }
} catch (error) {
  console.error(`SEO assessment failed at ${endpoint.origin}. ${error.message}`);
  process.exitCode = 1;
}
