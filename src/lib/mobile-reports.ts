import type { UsageRow } from "./assistant-usage-data";
import type { LibraryCard, PhoneProject, UsageReport } from "./mobile-ops";

/** Small, phone-sized views of the desktop's large documents. Pure, so each one is tested without a running Hangar. */
type Site = {
  role?: string; branch?: string; dirty?: number; ahead?: number; behind?: number; lastCommit?: string; lastSession?: string | null;
  commits?: { at: string; subject: string }[]; rel?: string;
  pull?: { needed?: boolean } | null; aheadOnRemote?: unknown; spare?: { commitsElsewhere?: unknown } | null;
};
type Repo = {
  id: string; name: string; fullName?: string | null; description?: string | null; homepage?: string | null; url?: string | null; pushedAt?: string | null;
  archived?: boolean; hidden?: boolean; focus?: boolean; family?: string | null; island?: string | null; sites?: Site[];
};
export type World = { repos: Repo[]; islands?: { id: string; name: string; hidden?: boolean }[] };
const main = ["canonical", "orphan", "vendor"];
const web = (v?: string | null) => (v && /^https:\/\//.test(v) ? v : null);

export function phoneProjects(world: World): PhoneProject[] {
  const islands = new Map((world.islands ?? []).map(i => [i.id, i.name]));
  return world.repos.filter(r => !r.archived && !r.hidden).map(r => {
    const site = r.sites?.find(s => main.includes(s.role ?? ""));
    const at = [site?.lastSession, site?.lastCommit, r.pushedAt].filter((x): x is string => !!x).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
    const island = islands.get(r.island ?? r.family ?? "") ?? null;
    return {
      id: r.id, name: r.name, full: r.fullName ?? null, about: (r.description ?? "").slice(0, 160), island: island === "Uncategorized" ? null : island,
      focus: !!r.focus, here: !!site, branch: site?.branch ?? null, dirty: site?.dirty ?? 0, ahead: site?.ahead ?? 0, behind: site?.behind ?? 0,
      at, url: web(r.url), site: web(r.homepage),
      // The same choice gitops.targets makes, so the phone names exactly what will move.
      push: (r.sites ?? []).filter(s => (s.ahead ?? 0) > 0 && !s.aheadOnRemote && !s.spare?.commitsElsewhere).map(s => `${s.branch ?? "a branch"} (${s.ahead} ${s.ahead === 1 ? "commit" : "commits"})`),
      pull: (r.sites ?? []).filter(s => s.pull?.needed).map(s => s.branch ?? "a branch"),
      commits: (site?.commits ?? []).slice(0, 4).map(c => ({ at: c.at, subject: c.subject.slice(0, 140) })),
    };
  }).sort((a, b) => Number(b.focus) - Number(a.focus) || Number(b.here) - Number(a.here) || Date.parse(b.at ?? "0") - Date.parse(a.at ?? "0"));
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function usageReport(rows: UsageRow[], at: string, now = new Date()): UsageReport {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i);
    return { day: dayKey(d), codex: 0, claude: 0 };
  });
  const byDay = new Map(days.map(d => [d.day, d]));
  const tokens = { codex: 0, claude: 0 };
  const projects = new Map<string, number>();
  let cost = 0;
  for (const r of rows) {
    const day = byDay.get(r.day);
    if (!day) continue;
    day[r.source] += r.totalTokens;
    tokens[r.source] += r.totalTokens;
    cost += r.estimatedCost;
    const name = r.project.split("/").filter(Boolean).at(-1) || "Other";
    projects.set(name, (projects.get(name) ?? 0) + r.totalTokens);
  }
  const all = tokens.codex + tokens.claude;
  return { days, tokens, cost, at, projects: [...projects].sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([name, n]) => ({ name, tokens: n, share: all ? n / all : 0 })) };
}

type Media = { id: string; kind: string; name: string; project?: string | null; mtime: number; size?: number | null; poster?: boolean; prompt?: string | null };
export const libraryCard = (m: Media): LibraryCard => ({
  id: m.id, kind: m.kind, name: (m.prompt || m.name).slice(0, 140), project: m.project ?? null, at: m.mtime, size: m.size ?? null, poster: !!m.poster,
});
