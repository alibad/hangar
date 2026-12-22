"use client";

import { Activity, ArrowUpRight, MessageSquare, Radio } from "lucide-react";
import coverage from "../../../config/product-monitoring.json";
import type { DistributionRead } from "@/lib/product-distribution-shared";
import { placeUrl, type FeedbackIssue, type FeedbackPlace, type SourceState } from "@/lib/products-shared";

type Coverage = { admin: { label: string; url: string }; signals: string; feedback: string; feedbackRepos?: Record<string, string>; activity?: { labels: string[]; description: string } };
const mapped: Record<string, Coverage> = coverage;
const numbers = new Intl.NumberFormat();
const utcDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const practiceLabels = [
  "Accounts that started a session",
  "Accounts that finished a session",
  "Accounts that finished on multiple days",
  "Sessions completed",
];

function suggestedCheck(labels: string[]) {
  const kinds = labels.map((label) => label.toLowerCase());
  if (kinds.some((label) => /bug|crash|regression/.test(label))) return "Reproduce on the reported app version. Record the steps, expected behavior, and actual behavior before proposing a fix.";
  if (kinds.some((label) => /enhancement|feature/.test(label))) return "Find the task the person was trying to complete. Check for related reports and draft one acceptance criterion.";
  if (kinds.some((label) => /content|lesson|exercise/.test(label))) return "Open the reported lesson or screen, verify the source content, and check whether the same issue appears on web or mobile.";
  return "Identify the screen and what the person was trying to do. Link a related issue or record a concrete check before proposing a change.";
}

export function UsageFeedbackView({ host, activity, loading, unavailable, receiptsMapped, feedback, issues, github, analytics, activeUsers, propertyCount, onAnalytics }: {
  activity?: DistributionRead; loading: boolean; unavailable: boolean; receiptsMapped: boolean;
  host: string; feedback: FeedbackPlace[]; issues: FeedbackIssue[]; github: SourceState;
  analytics: SourceState; activeUsers?: number | null; propertyCount: number; onAnalytics: () => void;
}) {
  const config = Object.hasOwn(mapped, host) ? mapped[host] : undefined;
  const metrics = activity?.metrics;
  const labels = config?.activity?.labels ?? practiceLabels;
  const open = issues.filter((issue) => issue.open).slice(0, 5);
  const unreadRepos = Object.entries(config?.feedbackRepos ?? {}).filter(([repo]) => !feedback.some((place) => place.repo === repo));
  return <div className="pr-comms">
    <section className="pr-distribution-panel pr-comms-card dp-usage-metrics" aria-label="App usage">
      <h4><Activity size={16} aria-hidden="true" /> App usage{metrics && " · last 28 days"}</h4>
      {metrics ? <>
        <dl className="pr-comms-counts">
          {[metrics.started, metrics.completed, metrics.repeat, metrics.sessions].map((count, index) =>
            <div key={labels[index]}><dt>{labels[index]}</dt><dd>{numbers.format(count)}</dd></div>)}
        </dl>
        <p>{utcDate.formatRange(new Date(metrics.from), new Date(metrics.through))} (UTC)</p>
        <p>{config?.activity?.description ?? "From the app’s recorded practice events. Use the reports below to investigate what might be getting in people’s way."}</p>
      </> : <p>{loading ? "Reading app activity…" : unavailable ? "Hangar couldn’t read the app activity feed." : activity?.message ?? "Hangar has no live app activity feed mapped for this product."}</p>}
      {analytics.ok ? <p>{activeUsers != null ? `${numbers.format(activeUsers)} GA4 active users this week.` : propertyCount ? "GA4 is connected. Active-user counts are unavailable for this product." : "GA4 is connected. This product still needs a property mapping."}</p> : <>
        <p>{analytics.state === "off" ? analytics.message ?? "Google Analytics is off on this Hangar host." : "Connect Google Analytics for web and app usage trends."}</p>
        {analytics.state !== "off" && <button className="pr-more" type="button" onClick={onAnalytics}>Connect Google Analytics</button>}
      </>}
    </section>
    <section className="pr-distribution-panel pr-comms-card dp-feedback" aria-label="Feedback inbox">
      <h4><MessageSquare size={16} aria-hidden="true" /> Feedback inbox</h4>
      {config && <p>{config.feedback}</p>}
      {!github.ok && <p>The GitHub feedback source is unavailable.</p>}
      {github.ok && !feedback.length && <p>No GitHub feedback inbox is mapped for this app.</p>}
      {feedback.map((place) => <a key={`${place.repo}:${place.label ?? ""}`} href={placeUrl(place)} target="_blank" rel="noreferrer">
        {config?.feedbackRepos?.[place.repo] ?? place.repo.split("/").at(-1)} · {place.open} open <ArrowUpRight size={13} />
      </a>)}
      {unreadRepos.map(([repo, label]) => <a key={repo} href={`https://github.com/${repo}/issues`} target="_blank" rel="noreferrer">
        {label} · count unavailable <ArrowUpRight size={13} />
      </a>)}
      {receiptsMapped && <p>{activity?.feedbackReceipts
        ? `${numbers.format(activity.feedbackReceipts.delivered)} delivered · ${numbers.format(activity.feedbackReceipts.remaining)} with other delivery states`
        : loading ? "Reading feedback delivery receipts…" : "Feedback delivery receipts are unavailable."}</p>}
      {open.length > 0 && <ul className="pr-comms-feedback" aria-label="Recent open reports">
        {open.map((issue) => <li key={`${issue.repo}#${issue.number}`}>
          <a href={issue.url} target="_blank" rel="noreferrer">{issue.title} <ArrowUpRight size={13} /></a>
          <details><summary>Suggested next step</summary><p>{suggestedCheck(issue.labels)}</p></details>
        </li>)}
      </ul>}
    </section>
    <section className="pr-distribution-panel pr-comms-card dp-admin-monitoring" aria-label="Admin monitoring">
      <h4><Radio size={16} aria-hidden="true" /> Admin monitoring</h4>
      {config ? <>
        <p>{config.signals}</p>
        <a href={config.admin.url} target="_blank" rel="noreferrer">{config.admin.label} <ArrowUpRight size={13} /></a>
      </> : <p>No product admin console is mapped here yet.</p>}
    </section>
  </div>;
}
