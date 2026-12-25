// What the funnel's numbers open into: the visits they count, one unnamed row per person. It draws with the app's copy
// of the admin kit, handed in as `ui`, so this kit works without that one too.

import type { ComponentType, ReactNode } from "react";
import { FUNNEL_STEPS, utcDay, windowStart, type FunnelPerson, type FunnelReport, type FunnelWindow } from "./real-people";

interface Detail { title: ReactNode; kicker?: string; value?: ReactNode; sub?: ReactNode; link?: { label: string; href: string }; body?: ReactNode }
interface Row { key: string; label: ReactNode; sub?: ReactNode; value?: ReactNode; note?: ReactNode; part?: number; onOpen?: () => void }

/** The parts of kits/admin the details are drawn with: `{ open, Section, Rows, Facts, DayBars }`. */
export interface FunnelUi {
  open: (detail: Detail) => void;
  Section: ComponentType<{ title: ReactNode; sub?: ReactNode; children: ReactNode }>;
  Rows: ComponentType<{ rows: Row[]; empty?: ReactNode; limit?: number }>;
  Facts: ComponentType<{ facts: { label: string; value: ReactNode; sub?: ReactNode; onOpen?: () => void }[] }>;
  DayBars: ComponentType<{ days: { date: string; value: number }[]; unit: string; onOpen?: (day: { date: string }) => void }>;
}

const fmt = (n: number) => n.toLocaleString("en");
const words = (name: string) => { const text = name.replace(/_/g, " "); return text.charAt(0).toUpperCase() + text.slice(1); };
const shortDate = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" });
const when = (ms: number) => new Date(ms).toLocaleString("en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const prettyPath = (path: string) => (path === "/" ? "Home page" : path);
const share = (part: number, whole: number) => {
  if (!whole) return "–";
  const p = (100 * part) / whole;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};
const NoRows = () => <p>This server only sends the counts. The visits behind them come with its next update.</p>;
const minutes = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} seconds` : ms < 5_400_000 ? `${Math.round(ms / 60_000)} minutes` : ms < 129_600_000 ? `${Math.round(ms / 3_600_000)} hours` : `${Math.round(ms / 86_400_000)} days`);

export function makeFunnelDrill(report: FunnelReport, w: FunnelWindow, { open, Section, Rows, Facts, DayBars }: FunnelUi) {
  const site = report.app.url.replace(/\/$/, "");
  const pageOf = (path: string) => `${site}${path}`;
  const all = report.people?.filter((p) => p.firstSeenAt >= windowStart(w.days, report.generatedAt));
  const range = `last ${w.days} days`;
  const at = (key: string) => FUNNEL_STEPS.findIndex((s) => s.key === key);
  const rowOf = (p: FunnelPerson, i: number) => ({
    key: `${p.firstSeenAt}-${i}`,
    label: `From ${words(p.source)}${p.landing && p.landing !== "other" ? `, landed on ${prettyPath(p.landing)}` : ""}`,
    sub: `${when(p.firstSeenAt)}${p.days.length > 1 ? `, came back on ${p.days.length - 1} later ${p.days.length === 2 ? "day" : "days"}` : ""}`,
    value: FUNNEL_STEPS[p.step].label,
    onOpen: () => person(p),
  });
  const visits = (rows: FunnelPerson[] | undefined, title = "Each person") => (
    <Section title={title} sub="Newest first. No names: a visit is counted without knowing who it is.">
      {rows ? <Rows rows={rows.map(rowOf)} limit={25} empty="Nobody in this range." /> : <NoRows />}
    </Section>
  );
  const split = (rows: FunnelPerson[], title: string, key: (p: FunnelPerson) => string, label: (k: string) => string) => {
    const groups = new Map<string, FunnelPerson[]>();
    for (const p of rows) groups.set(key(p), [...(groups.get(key(p)) ?? []), p]);
    const sorted = [...groups].sort((a, b) => b[1].length - a[1].length);
    return sorted.length ? (
      <Section title={title}>
        <Rows limit={8} rows={sorted.map(([k, part]) => ({ key: k, label: label(k), value: fmt(part.length), note: share(part.length, rows.length), part: part.length / sorted[0][1].length,
          onOpen: () => group({ kicker: title, title: label(k), rows: part }) }))} />
      </Section>
    ) : null;
  };
  const byDay = (rows: FunnelPerson[]) => {
    const n = new Map<string, number>();
    for (const p of rows) n.set(utcDay(p.firstSeenAt), (n.get(utcDay(p.firstSeenAt)) ?? 0) + 1);
    const days = w.daily.filter((d) => d.date >= (report.countedFrom ?? "")).map((d) => ({ date: d.date, value: n.get(d.date) ?? 0 }));
    return <Section title="By first visit"><DayBars unit="people" days={days} onOpen={(d) => day(d.date)} /></Section>;
  };

  function group(g: { kicker: string; title: string; rows: FunnelPerson[]; sub?: string; link?: Detail["link"] }) {
    const { rows } = g;
    open({
      kicker: g.kicker, title: g.title, value: fmt(rows.length), sub: g.sub ?? `${rows.length === 1 ? "person" : "people"}, ${range}`, link: g.link,
      body: (
        <>
          <Section title="How far they got">
            <Rows rows={FUNNEL_STEPS.map((s, i) => {
              const reached = rows.filter((p) => p.step >= i);
              return { key: s.key, label: s.label, value: fmt(reached.length), note: i ? share(reached.length, rows.length) : undefined, part: rows.length ? reached.length / rows.length : 0,
                onOpen: reached.length && reached.length < rows.length ? () => group({ kicker: g.title, title: s.label, rows: reached }) : undefined };
            })} />
          </Section>
          {visits(rows)}
        </>
      ),
    });
  }

  function person(p: FunnelPerson) {
    const after = (t: number | null) => (t ? `${minutes(Math.max(0, t - p.firstSeenAt))} after arriving` : "Didn't get here");
    const used = p.used.map((u) => ({ key: u, label: words(u), onOpen: () => feature(u) }));
    open({
      kicker: "One person", title: `Reached “${FUNNEL_STEPS[p.step].label}”`, sub: `First visit ${when(p.firstSeenAt)}`,
      link: p.landing && p.landing !== "other" ? { label: "Open the page they landed on", href: pageOf(p.landing) } : undefined,
      body: (
        <>
          <Facts facts={[
            { label: "Came from", value: words(p.source), onOpen: () => source(p.source) },
            { label: "Landed on", value: p.landing ? (p.landing === "other" ? "Another page" : prettyPath(p.landing)) : "Unknown", onOpen: p.landing ? () => landing(p.landing!) : undefined },
            { label: "Days here", value: fmt(Math.max(1, p.days.length)), sub: p.days.length > 1 ? `last ${shortDate(p.days[p.days.length - 1])}` : "one visit day" },
          ]} />
          <Section title="Their path">
            <Rows rows={[
              { key: "visited", label: "Visited", value: when(p.firstSeenAt), onOpen: () => day(utcDay(p.firstSeenAt)) },
              { key: "engaged", label: "Engaged", sub: after(p.engagedAt) },
              { key: "used", label: "Used a feature", sub: after(p.usedAt) },
              { key: "signedUp", label: "Signed up", sub: after(p.signedUpAt) },
              { key: "active", label: "Active member", sub: p.step >= 4 ? "Yes" : "Didn't get here" },
            ]} />
          </Section>
          <Section title="What they used"><Rows rows={used} empty="No feature yet." /></Section>
        </>
      ),
    });
  }

  function step(key: string) {
    const i = at(key);
    const s = w.steps[i];
    const before = i ? w.steps[i - 1] : null;
    const rows = all?.filter((p) => p.step >= i);
    const stopped = all?.filter((p) => p.step === i - 1);
    const next = w.steps[i + 1];
    open({
      kicker: "Real people", title: s.label, value: fmt(s.people), sub: s.means,
      body: (
        <>
          <Facts facts={[
            ...(before ? [{ label: `Of ${before.label.toLowerCase()}`, value: share(s.people, before.people), onOpen: () => step(before.key) },
              { label: `Stopped at ${before.label.toLowerCase()}`, value: fmt(before.people - s.people), onOpen: stopped ? () => group({ kicker: "Went no further", title: before.label, rows: stopped, sub: `reached this step and stopped, ${range}` }) : undefined }] : []),
            ...(next ? [{ label: "Went on", value: share(next.people, s.people), sub: `to ${next.label.toLowerCase()}`, onOpen: () => step(next.key) }] : []),
          ]} />
          {rows ? <>{byDay(rows)}{split(rows, "Where they came from", (p) => p.source, words)}{split(rows, "Where they landed", (p) => p.landing ?? "unknown", (k) => (k === "other" || k === "unknown" ? words(k) : prettyPath(k)))}</> : null}
          {visits(rows)}
        </>
      ),
    });
  }

  function source(key: string) {
    const row = w.sources.find((r) => r.source === key);
    if (all) return group({ kicker: "Channel", title: words(key), rows: all.filter((p) => p.source === key) });
    open({ kicker: "Channel", title: words(key), value: fmt(row?.visited ?? 0), sub: `people, ${range}`,
      body: <><Facts facts={[{ label: "Engaged", value: fmt(row?.engaged ?? 0) }, { label: "Used a feature", value: fmt(row?.used ?? 0) }, { label: "Signed up", value: fmt(row?.signedUp ?? 0) }]} /><NoRows /></> });
  }
  const landing = (key: string) => group({ kicker: "Landing page", title: key === "other" ? "Other pages" : prettyPath(key), rows: (all ?? []).filter((p) => p.landing === key), link: key === "other" ? undefined : { label: "Open the page", href: pageOf(key) } });
  function feature(key: string) {
    const n = w.features.find((f) => f.name === key)?.people ?? 0;
    if (all) return group({ kicker: "Feature", title: words(key), rows: all.filter((p) => p.used.includes(key)), sub: `people used it, ${range}` });
    open({ kicker: "Feature", title: words(key), value: fmt(n), sub: `people used it, ${range}`, body: <NoRows /> });
  }
  function day(date: string, length = 1) {
    const end = utcDay(Date.parse(`${date}T00:00:00Z`) + (length - 1) * 86_400_000);
    const rows = all?.filter((p) => { const d = utcDay(p.firstSeenAt); return d >= date && d <= end; });
    const title = length > 1 ? `Week of ${shortDate(date)}` : shortDate(date);
    if (rows) return group({ kicker: "New people", title, rows, sub: "whose first visit was then" });
    const counted = w.daily.filter((d) => d.date >= date && d.date <= end);
    open({ kicker: "New people", title, value: fmt(counted.reduce((n, d) => n + d.visited, 0)), sub: "whose first visit was then",
      body: <><Facts facts={[{ label: "Engaged", value: fmt(counted.reduce((n, d) => n + d.engaged, 0)) }]} /><NoRows /></> });
  }
  const cameBack = () => {
    const rows = all?.filter((p) => p.days.length > 1);
    open({ kicker: "Real people", title: "Came back", value: fmt(w.cameBack), sub: "people seen again on a later day",
      body: <>{rows ? split(rows, "Where they came from", (p) => p.source, words) : null}{visits(rows)}</> });
  };
  const leftOut = () =>
    open({ kicker: "Real people", title: "Left out of these numbers", sub: range, body: <Rows rows={[
      { key: "staff", label: "Staff browsers", sub: "Any browser an admin or moderator has signed in on.", value: fmt(w.leftOut.staff) },
      { key: "members", label: "Existing members", sub: "Already had an account at the first visit, so not new.", value: fmt(w.leftOut.existingMembers) },
      { key: "bots", label: "Bots and untouched pages", sub: "Never stored: a page nobody clicks, taps, types or scrolls on sends nothing." },
    ]} /> });
  return { step, source, feature, day, cameBack, leftOut };
}
