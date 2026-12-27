"use client";

import { useMemo } from "react";
import { Facts, Rows, Section, useDetails, type Detail, type Row } from "../../../kits/admin/admin-kit";
import { openProject } from "@/lib/project-nav";
import { age, placeUrl, type FeedbackIssue, type Product, type ProductsResponse } from "@/lib/products-shared";
import { change } from "./product-surface";

// What each number on Products opens into: the reports, releases and products it adds up.

const n = (value: number | null) => (value == null ? "–" : value.toLocaleString());
const signed = (delta: number | null) => (delta == null ? undefined : `${delta >= 0 ? "▲" : "▼"} ${Math.abs(delta)}%`);
const WORDS: Record<string, string> = { ready: "Live", error: "Failed", building: "Building", canceled: "Canceled", unknown: "Unknown" };

/** A commit as Atlas reports it. */
export type Commit = { sha?: string; hash?: string; subject?: string; message?: string; at?: string | number; date?: string | number; author?: string };

export function makeProductsDrill(data: ProductsResponse, open: (d: Detail) => void, leave: (then?: () => void) => void) {
  const { products, totals: t } = data;
  const byId = new Map(products.map((p) => [p.id, p]));
  const issueRow = (i: FeedbackIssue, name?: string): Row => ({
    key: i.url, label: i.title || "(no title)", sub: `${name ? `${name}, ` : ""}${i.repo.split("/")[1]} #${i.number}${i.labels.length ? `, ${i.labels.join(", ")}` : ""}`,
    value: i.open ? "Open" : "Closed", note: `${age(i.at)} ago`, href: i.url,
  });
  /** Products by one number, biggest first, each opening its own part. */
  const ranked = (pick: (p: Product) => number, onOpen: (p: Product) => void, note?: (p: Product) => string | undefined) => {
    const rows = products.filter((p) => pick(p) > 0).sort((a, b) => pick(b) - pick(a));
    const top = rows.length ? pick(rows[0]) : 1;
    return rows.map((p): Row => ({ key: p.id, label: p.name, sub: p.domain ?? undefined, value: n(pick(p)), note: note?.(p), part: pick(p) / top, onOpen: () => onOpen(p) }));
  };

  function productFeedback(p: Product) {
    const f = p.feedback;
    open({
      kicker: p.name, title: "Feedback", value: n(f.open), sub: "open reports",
      body: <>
        <Facts facts={[{ label: "New this week", value: n(f.week) }, { label: "Closed", value: n(f.total - f.open) }, { label: "Ever", value: n(f.total) }]} />
        <Section title="Newest reports"><Rows rows={f.latest.map((i) => issueRow(i))} empty={f.where.length ? "No reports yet." : "No feedback button sends reports to GitHub yet."} /></Section>
        <Section title="Where reports land"><Rows rows={f.where.map((w) => ({ key: `${w.repo}${w.label}`, label: `${w.repo}${w.label ? `, ${w.label}` : ""}`, sub: w.public ? "Public: anyone can read these" : "Private", value: n(w.open), note: `of ${n(w.total)}`, href: placeUrl(w) }))} empty="Nowhere yet." /></Section>
      </>,
    });
  }
  function productPeople(p: Product) {
    const u = p.usage;
    open({
      kicker: p.name, title: "People this week", value: n(u.week), sub: u.week == null ? (u.properties.length ? "Google Analytics has not been read yet." : "No Google Analytics property was found.") : "active users in the last 7 days, from Google Analytics",
      body: <>
        <Facts facts={[{ label: "The week before", value: n(u.previous) }, { label: "Change", value: signed(change(u.week, u.previous)) ?? "–" }]} />
        <Section title="Counted from"><Rows empty="No property." rows={u.properties.map((x) => ({ key: x.id, label: x.name, sub: `Property ${x.id.replace(/^properties\//, "")}`, href: `https://analytics.google.com/analytics/web/#/p${x.id.replace(/^properties\//, "")}/reports/intelligenthome` }))} /></Section>
      </>,
    });
  }
  function productReleases(p: Product) {
    const { last, lastFailure, week, failed } = p.releases;
    open({
      kicker: p.name, title: "Releases", value: n(week), sub: "went live in the last 7 days",
      body: <>
        <Facts facts={[{ label: "Failed builds", value: n(failed) }, { label: "Last deploy", value: last ? `${age(last.at)} ago` : "–", sub: last ? WORDS[last.state] : "not on Vercel" }]} />
        <Section title="Latest">
          <Rows empty="Not on Vercel." rows={[
            ...(last ? [{ key: "last", label: last.message ?? last.project, sub: `${last.project}, ${new Date(last.at).toLocaleString()}`, value: WORDS[last.state] }] : []),
            ...(lastFailure ? [{ key: "fail", label: `Failed: ${lastFailure.project}`, sub: `${lastFailure.target ?? "preview"}, ${new Date(lastFailure.at).toLocaleString()}`, value: "Failed" }] : []),
          ]} />
        </Section>
        <Section title="Sites"><Rows empty="No site." rows={p.sites.map((s) => ({ key: s.project, label: s.domain ?? s.project, sub: s.project, href: s.domain ? `https://${s.domain}` : undefined }))} /></Section>
      </>,
    });
  }
  function product(p: Product) {
    open({
      kicker: "Product", title: p.name, sub: p.domain ?? undefined, link: p.domain ? { label: `Open ${p.domain}`, href: `https://${p.domain}` } : undefined,
      body: <>
        <Facts facts={[
          { label: "Open feedback", value: n(p.feedback.open), sub: `${p.feedback.week} new this week`, onOpen: () => productFeedback(p) },
          { label: "People this week", value: n(p.usage.week), sub: signed(change(p.usage.week, p.usage.previous)), onOpen: () => productPeople(p) },
          { label: "Releases this week", value: n(p.releases.week), sub: p.releases.failed ? `${p.releases.failed} failed` : undefined, onOpen: () => productReleases(p) },
        ]} />
        <Section title="Newest reports"><Rows rows={p.feedback.latest.map((i) => issueRow(i))} empty="No reports yet." /></Section>
        <Section title="Repositories"><Rows empty="None linked." rows={p.repos.map((r) => ({ key: r, label: r, href: `https://github.com/${r}` }))} /></Section>
      </>,
    });
  }

  return {
    product, productFeedback, productPeople, productReleases,
    feedback: () => open({
      kicker: "Every product", title: "New feedback this week", value: n(t.feedbackWeek), sub: `${n(t.feedbackOpen)} open in all`,
      body: <>
        <Section title="By product"><Rows rows={ranked((p) => p.feedback.week, productFeedback)} empty="Nothing new this week." /></Section>
        <Section title="Open, by product"><Rows rows={ranked((p) => p.feedback.open, productFeedback)} empty="Nothing open." /></Section>
        <Section title="This week's reports"><Rows rows={data.inbox.map((i) => issueRow(i, byId.get(i.product)?.name))} empty="Nothing new this week." /></Section>
      </>,
    }),
    people: () => open({
      kicker: "Every product", title: "People this week", value: n(t.usersWeek), sub: "active users in 7 days, from Google Analytics",
      body: <>
        <Facts facts={[{ label: "The week before", value: n(t.usersPrevious) }, { label: "Change", value: signed(change(t.usersWeek, t.usersPrevious)) ?? "–" }]} />
        <Section title="By product" sub="Google Analytics counts visitors. Real people has the stricter funnel."><Rows rows={ranked((p) => p.usage.week ?? 0, productPeople, (p) => signed(change(p.usage.week, p.usage.previous)))} empty="Nobody counted this week." /></Section>
      </>,
    }),
    releases: () => open({
      kicker: "Every product", title: "Releases this week", value: n(t.releasesWeek), sub: "went live in the last 7 days",
      body: <Section title="By product"><Rows rows={ranked((p) => p.releases.week, productReleases, (p) => p.releases.last ? `last ${age(p.releases.last.at)} ago` : undefined)} empty="Nothing went live this week." /></Section>,
    }),
    failed: () => open({
      kicker: "Every product", title: "Failed builds", value: n(t.failedWeek), sub: "in the last 7 days, preview and production",
      body: <Section title="By product"><Rows rows={ranked((p) => p.releases.failed, productReleases, (p) => p.releases.lastFailure ? `last ${age(p.releases.lastFailure.at)} ago` : undefined)} empty="No build failed this week." /></Section>,
    }),
    commits: (name: string, made: { repo: string; id: string; commits: Commit[] }[]) => {
      const total = made.reduce((sum, r) => sum + r.commits.length, 0);
      open({
        kicker: name, title: "Commits", value: n(total), sub: "in the last 7 days, on this machine",
        body: made.length ? made.map((r) => <Section key={r.id} title={r.repo}>
          <Rows limit={20} empty="No commits this week." rows={r.commits.map((c, i) => {
            const at = c.at ?? c.date, time = at ? new Date(at) : null;
            return { key: `${c.sha ?? c.hash ?? i}`, label: c.subject ?? c.message ?? "Commit", sub: c.author, value: time && !Number.isNaN(+time) ? `${age(time.toISOString())} ago` : undefined };
          })} />
          <button type="button" className="adm-more" onClick={() => leave(() => openProject(r.id))}>Open {r.repo} in Projects</button>
        </Section>) : <p className="adm-empty">None of its repositories are on this machine.</p>,
      });
    },
    unsaved: (name: string, repos: { id: string; name: string; dirty: number }[]) => open({
      kicker: name, title: "Not saved to git", value: n(repos.reduce((sum, r) => sum + r.dirty, 0)), sub: "changed files, on this machine",
      body: <Section title="By project"><Rows empty="None of its repositories are on this machine." rows={repos.map((r) => ({ key: r.id, label: r.name, sub: "Open it in Projects to read the changes", value: n(r.dirty), onOpen: () => leave(() => openProject(r.id)) }))} /></Section>,
    }),
    projects: (repos: { id: string; name: string; fullName?: string | null }[]) => open({
      kicker: "Portfolio plan", title: "Map projects in Focus", value: n(repos.length), sub: "marked Focus on the World map",
      body: <Rows empty="None." rows={repos.map((r) => ({ key: r.id, label: r.name, sub: r.fullName ?? "Local project", onOpen: () => leave(() => openProject(r.id)) }))} />,
    }),
    list: (title: string, sub: string, rows: Row[], empty: string) => open({ kicker: "Portfolio plan", title, value: n(rows.length), sub, body: <Rows rows={rows} empty={empty} /> }),
  };
}
export type ProductsDrill = ReturnType<typeof makeProductsDrill>;

export function useProductsDrill(data: ProductsResponse | null) {
  const { open, leave } = useDetails();
  return useMemo(() => (data ? makeProductsDrill(data, open, leave) : null), [data, open, leave]);
}
