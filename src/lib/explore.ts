/**
 * The World page's project list, sorted by what makes a project worth opening next. Pure functions over the world
 * document, the session library and what is running, so the list and its tests share one rule each.
 */
import type { SignalRepo, SignalSession, YourTurn } from "./project-signals";

export type ExploreRepo = Omit<SignalRepo, "sites"> & {
  description?: string; attention?: string | null; hiddenByIsland?: string; lastActivity?: string; openPRs?: number; onMachine?: boolean;
  sites: (SignalRepo["sites"][number] & { dirty?: number; commits?: { at: string; subject: string }[] })[];
  meaning?: { purpose?: string; next?: string };
  /** The repositories of a project that has several. */
  members?: { id: string; name: string }[];
};
export type ExploreScope = "visible" | "focus" | "parked" | "hidden" | "discontinued";
export type ExploreGroupBy = "activity" | "island";
export type ExploreBand = "you" | "live" | "week" | "month" | "quiet";

/** What a row says about where the project stands: something waiting on you, or the last thing that happened. */
export type ExploreNote<S extends SignalSession = SignalSession> = { kind: "ask" | "review" | "next" | "session" | "commit"; text: string; at: string; session?: S };
export type ExploreItem<R extends ExploreRepo = ExploreRepo, S extends SignalSession = SignalSession> = {
  repo: R; band: ExploreBand; note: ExploreNote<S> | null;
  /** The newest thing that happened in it, in milliseconds; 0 when nothing is recorded. */
  at: number;
  dirty: number; push: boolean; pull: boolean; prs: number;
  /** The newest session you can pick up again. */
  resume?: S;
};
export type ExploreGroup<R extends ExploreRepo = ExploreRepo, S extends SignalSession = SignalSession> = { id: string; name: string; hint: string; items: ExploreItem<R, S>[] };

const DAY = 86_400_000;
const time = (value?: string) => Date.parse(value || "") || 0;
const firstLine = (text = "") => text.split(/\r?\n/).map(line => line.trim()).find(Boolean) || "";

export const BANDS: { id: ExploreBand; name: string; hint: string }[] = [
  { id: "you", name: "Waiting on you", hint: "A question, a review or your own next step" },
  { id: "live", name: "Running now", hint: "An app or a coding job is up" },
  { id: "week", name: "This week", hint: "Worked on in the last 7 days" },
  { id: "month", name: "This month", hint: "Worked on in the last 30 days" },
  { id: "quiet", name: "Quiet for a month or more", hint: "" },
];

/** The projects one filter shows. Parked and focused projects stay on the map; hidden ones are only in Off the map, or in Discontinued. */
export const inScope = (repo: Pick<ExploreRepo, "hidden" | "attention">, scope: string) =>
  scope === "discontinued" ? repo.attention === "discontinued" : scope === "hidden" ? !!repo.hidden && repo.attention !== "discontinued" : !repo.hidden && (scope === "visible" || repo.attention === scope);

/** Sessions that say something about their projects, by project, newest first. One pass, however many projects there are. */
export function sessionsByProject<S extends SignalSession>(sessions: S[]) {
  const map = new Map<string, S[]>();
  for (const s of sessions) {
    if (s.archived || s.probe) continue;
    for (const p of s.projects) { const list = map.get(p.id); if (list) list.push(s); else map.set(p.id, [s]); }
  }
  for (const list of map.values()) list.sort((a, b) => time(b.activityAt) - time(a.activityAt));
  return map;
}

/** A session that touched more projects than this was a sweep, and says little about any one of them. */
const FOCUSED = 3;
const saidBy = (s: SignalSession) => {
  const title = s.title?.trim() || "";
  return firstLine(s.status?.detail) || (title && title !== "Unmatched session" && title !== s.projects.map(p => p.name).join(" · ") ? title : firstLine(s.summary));
};

/**
 * One project as the list shows it. What waits on you comes first (a question, then a review, then your own "next"
 * note), otherwise the newer of its last session and its last commit. Uncommitted files and pulls never decide where
 * a project goes: most projects have some, so they are facts on the row rather than a reason to open it.
 */
export function exploreItem<R extends ExploreRepo, S extends SignalSession & { canResume?: boolean }>(repo: R, sessions: S[], turn: Pick<YourTurn, "ask" | "review">, live: boolean, now: number): ExploreItem<R, S> {
  const asked = turn.ask.find(i => i.project?.id === repo.id), review = turn.review.find(i => i.project?.id === repo.id);
  const next = firstLine(repo.meaning?.next);
  const last = sessions.find(s => s.projects.length <= FOCUSED && saidBy(s)) || sessions.find(s => saidBy(s));
  const commit = repo.sites.flatMap(s => s.commits || []).reduce<{ at: string; subject: string } | null>((best, c) => c.subject && time(c.at) > time(best?.at) ? c : best, null);
  const at = Math.max(time(repo.lastActivity), time(sessions[0]?.activityAt), time(commit?.at));
  const note: ExploreNote<S> | null =
    asked ? { kind: "ask", text: asked.text, at: asked.at, session: asked.session as S | undefined }
    : review ? { kind: "review", text: review.text, at: review.at, session: review.session as S | undefined }
    : next ? { kind: "next", text: next, at: "" }
    : last && time(last.activityAt) >= time(commit?.at) ? { kind: "session", text: saidBy(last), at: last.activityAt, session: last }
    : commit ? { kind: "commit", text: commit.subject, at: commit.at } : null;
  const age = now - at;
  return {
    repo, note, at,
    band: asked || review || next ? "you" : live ? "live" : at && age < 7 * DAY ? "week" : at && age < 30 * DAY ? "month" : "quiet",
    dirty: repo.sites.reduce((n, s) => n + (s.dirty || 0), 0),
    push: !!repo.risks?.some(k => k.id === "unpushed" || k.id === "offmap"), pull: !!repo.risks?.some(k => k.id === "pull"), prs: repo.openPRs || 0,
    resume: [note?.session, ...sessions].find((s): s is S => !!s?.canResume),
  };
}

const URGENCY: Record<ExploreNote["kind"], number> = { ask: 0, review: 1, next: 2, session: 3, commit: 3 };
const byWorth = (a: ExploreItem, b: ExploreItem) =>
  (a.band === "you" && b.band === "you" ? URGENCY[a.note!.kind] - URGENCY[b.note!.kind] : 0) || b.at - a.at || a.repo.name.localeCompare(b.repo.name);

/** The list under its headings: by what makes each project worth opening, or by island. Empty headings are left out. */
export function exploreGroups<R extends ExploreRepo, S extends SignalSession>(items: ExploreItem<R, S>[], by: ExploreGroupBy, islands: { id: string; name: string }[]): ExploreGroup<R, S>[] {
  const sorted = [...items].sort(byWorth);
  if (by === "activity") return BANDS.map(b => ({ ...b, items: sorted.filter(i => i.band === b.id) })).filter(g => g.items.length);
  const order = (i: ExploreItem) => BANDS.findIndex(b => b.id === i.band);
  return islands.map(f => ({ id: f.id, name: f.name, hint: "", items: sorted.filter(i => i.repo.family === f.id).sort((a, b) => order(a) - order(b)) })).filter(g => g.items.length);
}

/** Islands with something to show, the fullest first; the unsorted pile is last because it is not a place yet. */
export function exploreIslands(repos: Pick<ExploreRepo, "family">[], islands: { id: string; name: string }[], keep = "") {
  const counts = new Map<string, number>();
  for (const r of repos) counts.set(r.family, (counts.get(r.family) || 0) + 1);
  return islands.filter(f => counts.has(f.id) || f.id === keep).map(f => ({ id: f.id, name: f.name, count: counts.get(f.id) || 0 }))
    .sort((a, b) => Number(a.id === "uncategorized") - Number(b.id === "uncategorized") || b.count - a.count || a.name.localeCompare(b.name));
}

/** "4h", "3d", "5w", "2y": short enough for a column. */
export function shortAgo(at: number, now: number) {
  if (!at) return "";
  const minutes = Math.max(0, Math.floor((now - at) / 60_000)), days = Math.floor(minutes / 1440);
  return minutes < 1 ? "now" : minutes < 60 ? `${minutes}m` : minutes < 1440 ? `${Math.floor(minutes / 60)}h` : days < 14 ? `${days}d` : days < 60 ? `${Math.floor(days / 7)}w` : days < 365 ? `${Math.floor(days / 30)}mo` : `${Math.floor(days / 365)}y`;
}
