// The real-people funnel: who counts as a person, what counts as engaging, and
// the one report format every app serves and Hangar reads.
//
// This file is the shared part. It imports nothing, so another app adopts the
// funnel by copying it unchanged, storing one VisitorRecord per browser, and
// answering GET /api/admin/funnel with buildFunnelReport(). Hangar needs only
// the FunnelReport type. See docs/real-people.md.

export const FUNNEL_SCHEMA = "real-people-funnel/1";

/** Seconds of attention (tab visible, recent input) that make a visitor engaged. */
export const ENGAGED_SECONDS = 30;
/** Attention stops counting this long after the last click, key, scroll or tap. */
export const IDLE_AFTER_SECONDS = 30;

export const FUNNEL_RANGES = [7, 30, 90] as const;
export type FunnelRange = (typeof FUNNEL_RANGES)[number];

export type FunnelStepKey = "visited" | "engaged" | "used" | "signedUp" | "active";

export const FUNNEL_STEPS: { key: FunnelStepKey; label: string; means: string }[] = [
  { key: "visited", label: "Visited", means: "Clicked, tapped, typed or scrolled on the live site. A page that only loaded doesn't count." },
  { key: "engaged", label: "Engaged", means: `Gave a page ${ENGAGED_SECONDS} seconds of attention, or went on to a second page.` },
  { key: "used", label: "Used a feature", means: "Did something the product is for, beyond reading." },
  { key: "signedUp", label: "Signed up", means: "Created an account after that first visit." },
  { key: "active", label: "Active member", means: "Used the account: finished a task, learned a phrase, joined in, or opened it on another day." },
];

/** One browser that a person used. All times are epoch ms, set by the server. */
export interface VisitorRecord {
  firstSeenAt: number;
  /** UTC days (YYYY-MM-DD) the person was here. */
  days?: string[];
  source?: string;
  engagedAt?: number;
  usedAt?: number;
  /** Features used, by event name. */
  used?: Record<string, boolean>;
  signedUpAt?: number;
  /** Signed-up visitors only: the account went on to do something. */
  active?: boolean;
  /** The owner or a teammate: never counted. */
  staff?: boolean;
  /** Already had an account at the first visit: not a new person. */
  existingMember?: boolean;
}

export interface FunnelStep {
  key: FunnelStepKey;
  label: string;
  means: string;
  people: number;
}

export interface FunnelDay {
  date: string;
  visited: number;
  engaged: number;
}

export interface FunnelSource {
  source: string;
  visited: number;
  engaged: number;
  used: number;
  signedUp: number;
}

export interface FunnelWindow {
  days: FunnelRange;
  /** Each step holds everyone who got at least that far, so it never grows. */
  steps: FunnelStep[];
  /** People seen again on a later day. */
  cameBack: number;
  daily: FunnelDay[];
  sources: FunnelSource[];
  features: { name: string; people: number }[];
  leftOut: { staff: number; existingMembers: number };
}

export interface FunnelReport {
  schema: typeof FUNNEL_SCHEMA;
  app: { id: string; name: string; url: string; adminUrl: string };
  generatedAt: number;
  /** First UTC day with a counted person; null until there is one. */
  countedFrom: string | null;
  windows: FunnelWindow[];
}

const DAY = 86_400_000;
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** How far someone got: an index into FUNNEL_STEPS. A later step implies the earlier ones. */
export function furthestStep(v: VisitorRecord): number {
  if (v.signedUpAt) return v.active ? 4 : 3;
  if (v.usedAt) return 2;
  return v.engagedAt ? 1 : 0;
}

function buildWindow(all: VisitorRecord[], days: FunnelRange, now: number): FunnelWindow {
  // Whole UTC days, today included, so the chart and the totals agree.
  const start = Date.parse(`${utcDay(now)}T00:00:00Z`) - (days - 1) * DAY;
  const inWindow = all.filter((v) => v.firstSeenAt >= start && v.firstSeenAt <= now);
  const staff = inWindow.filter((v) => v.staff).length;
  const existingMembers = inWindow.filter((v) => !v.staff && v.existingMember).length;
  const people = inWindow.filter((v) => !v.staff && !v.existingMember);

  const daily = new Map<string, FunnelDay>();
  for (let t = start; t <= now; t += DAY) daily.set(utcDay(t), { date: utcDay(t), visited: 0, engaged: 0 });
  const sources = new Map<string, FunnelSource>();
  const features = new Map<string, number>();
  const reached = FUNNEL_STEPS.map(() => 0);
  let cameBack = 0;

  for (const v of people) {
    const step = furthestStep(v);
    for (let i = 0; i <= step; i++) reached[i] += 1;
    if (new Set(v.days ?? []).size > 1) cameBack += 1;

    const day = daily.get(utcDay(v.firstSeenAt));
    if (day) {
      day.visited += 1;
      if (step >= 1) day.engaged += 1;
    }
    const key = v.source || "other";
    const row = sources.get(key) ?? { source: key, visited: 0, engaged: 0, used: 0, signedUp: 0 };
    row.visited += 1;
    if (step >= 1) row.engaged += 1;
    if (step >= 2) row.used += 1;
    if (step >= 3) row.signedUp += 1;
    sources.set(key, row);
    for (const [name, did] of Object.entries(v.used ?? {})) {
      if (did) features.set(name, (features.get(name) ?? 0) + 1);
    }
  }

  return {
    days,
    steps: FUNNEL_STEPS.map((s, i) => ({ ...s, people: reached[i] })),
    cameBack,
    daily: [...daily.values()],
    sources: [...sources.values()].sort((a, b) => b.visited - a.visited || a.source.localeCompare(b.source)),
    features: [...features.entries()]
      .map(([name, count]) => ({ name, people: count }))
      .sort((a, b) => b.people - a.people || a.name.localeCompare(b.name)),
    leftOut: { staff, existingMembers },
  };
}

/** Counts only: no ids, addresses or emails leave the app that owns them. */
export function buildFunnelReport(
  app: FunnelReport["app"],
  visitors: VisitorRecord[],
  now: number,
  /** First visit ever counted, when `visitors` holds only the longest window. */
  firstSeenAt?: number | null,
): FunnelReport {
  const first = firstSeenAt ?? visitors.reduce<number | null>((min, v) => (min === null || v.firstSeenAt < min ? v.firstSeenAt : min), null);
  return {
    schema: FUNNEL_SCHEMA,
    app,
    generatedAt: now,
    countedFrom: first ? utcDay(first) : null,
    windows: FUNNEL_RANGES.map((days) => buildWindow(visitors, days, now)),
  };
}
