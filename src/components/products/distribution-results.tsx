"use client";

import { useEffect, useState } from "react";
import { campaignReach, campaignStage, type CampaignResponse } from "@/lib/distribution-campaign-shared";
import type { SeoReport } from "@/lib/product-seo-shared";
import type { DistributionRead } from "@/lib/product-distribution-shared";
import { workspaceResponse } from "@/lib/workspace-response";

type Instagram = { enrolled: boolean; drafts: number; scheduled: number; published: number; recorded: number; measured: number };

function useEvidence<T>(url: string | null) {
  const [result, set] = useState<T | null>();
  useEffect(() => {
    if (!url) return;
    const request = new AbortController();
    fetch(url, { signal: request.signal, cache: "no-store" }).then(workspaceResponse<T>)
      .then(value => { if (!request.signal.aborted) set(value); })
      .catch(() => { if (!request.signal.aborted) set(null); });
    return () => request.abort();
  }, [url]);
  return result;
}

export function DistributionResults({ host, hasDomain, seo, activity, loading, weekly, feedback, go }: {
  host: string; hasDomain: boolean; seo: SeoReport | null; activity?: DistributionRead; loading: boolean;
  weekly?: number | null; feedback: number | null; go: (to: "overview" | "instagram" | "usage" | "seo" | "tools") => void;
}) {
  const id = encodeURIComponent(host);
  const ig = useEvidence<Instagram>("/api/products/instagram?summary=" + id);
  const outreach = useEvidence<CampaignResponse>(hasDomain ? "/api/products/campaigns?host=" + id : null);
  const search = seo?.sites.find(site => site.host.replace(/^www\./, "") === host)?.search.metrics;
  const metrics = activity?.metrics;
  return <section className="db-panel" aria-label="Channel evidence">
    <header><div><small>Independent sources</small><h4>What the channels can prove</h4></div></header>
    <p>Use a different tagged link for each campaign. Link the visit to an account and its first action before crediting a channel. These totals cover different groups.</p>
    <dl className="db-evidence">
      <div><dt>Instagram · Studio</dt><dd>{ig === undefined ? "Checking posts…" : !ig ? "Instagram unavailable" : !ig.enrolled ? "Outside Studio" :
        <>{ig.drafts} drafts · {ig.scheduled} scheduled · {ig.published} confirmed published · {ig.recorded} manually recorded
          <small>{ig.measured} posts with metrics · Delivery alone doesn’t measure visits.</small></>}</dd>
        <dd><button className="dp-inline-action" onClick={() => go("instagram")}>Open Instagram</button></dd></div>
      {!hasDomain ? <div><dt>Campaigns</dt><dd>A website is needed for tracked campaign links.</dd></div> :
        !outreach?.campaigns.length ? <div><dt>Campaigns</dt><dd>{outreach === undefined ? "Reading campaigns…" : outreach ? "No saved campaigns" : "Campaigns unavailable"}</dd>
          <dd><button className="dp-inline-action" onClick={() => go("overview")}>Open campaigns</button></dd></div> :
        outreach.campaigns.map(c => <div key={c.id}><dt>{c.plan.channel}<small>{c.plan.title} · {campaignStage(c)}</small></dt>
          <dd>{campaignReach(c)} reached · {c.feedback.length} notes · {c.feedback.filter(f => f.outcome).length} outcome notes
            <small>Goal · {c.plan.goal}</small></dd><dd><button className="dp-inline-action" onClick={() => go("overview")}>Log feedback</button></dd></div>)}
      {hasDomain && <div><dt>Google Search<small>{seo && search ? seo.from + " – " + seo.through : "Search Console"}</small></dt>
        <dd>{search ? search.impressions.toLocaleString() + " impressions · " + search.clicks.toLocaleString() + " clicks" : "Search traffic unavailable"}</dd>
        <dd><button className="dp-inline-action" onClick={() => go("seo")}>Open SEO</button></dd></div>}
      <div><dt>GA4 · 7 days</dt><dd>{weekly == null ? "Active users unavailable" : weekly.toLocaleString() + " active users across mapped properties"}</dd>
        <dd><button className="dp-inline-action" onClick={() => go("usage")}>Check mapping</button></dd></div>
      <div><dt>App activity · 28 days</dt><dd>{metrics ? <>{metrics.started} started · {metrics.completed} completed · {metrics.repeat} repeated
        <small>Accounts completing on multiple UTC dates count as repeats. Seven-day return needs a separate check.</small></> :
        loading ? "Reading activity…" : activity?.message || "No mapped start, completion or repeat counts."}</dd>
        <dd><button className="dp-inline-action" onClick={() => go("usage")}>Explore usage</button></dd></div>
      <div><dt>GitHub feedback</dt><dd>{feedback == null ? "Inbox unavailable" : feedback + " open reports"}</dd>
        <dd><button className="dp-inline-action" onClick={() => go("usage")}>Read reports</button></dd></div>
      <div><dt>Paid acquisition</dt><dd>Spend and attributed purchases are unavailable here. Cost per customer needs both for the same campaign and period.</dd>
        {hasDomain && <dd><button className="dp-inline-action" onClick={() => go("tools")}>Tag a link</button></dd>}</div>
    </dl>
  </section>;
}
