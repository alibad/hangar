/**
 * One project that lives in several repositories: a site and its API, an app and its content.
 * The world document lists such a project once. Its first repository leads: the project keeps that
 * repository's id, and every repository stays whole under `members` for whatever needs just one.
 * Pure functions, shared by the server, the page and the tests.
 */
export type RepoGroup = { name: string; repos: string[] };

export type SiteLike = { role?: string; repo?: string; index?: number; [key: string]: unknown };
type Risk = { id: string; level?: string; text: string };
type RepoLike = {
  id: string; name?: string; family?: string; hidden?: boolean; hiddenByIsland?: string; attention?: unknown;
  sites?: SiteLike[]; risks?: Risk[]; members?: RepoLike[]; [key: string]: unknown;
};

export const MAX_GROUP = 20;

/** Every repository on its own: a combined project gives way to the repositories in it. */
export const flatRepos = <R extends { members?: R[] }>(repos: readonly R[]): R[] => repos.flatMap(r => r.members ?? [r]);

/** Repository id to the id of the project that lists it. */
export const projectIds = (repos: readonly { id: string; members?: { id: string }[] }[]) =>
  new Map(repos.flatMap(r => (r.members ?? [r]).map(member => [member.id, r.id] as const)));

/** The repository and folder number a folder of a project stands for. */
export const siteTarget = (project: { id: string; sites: readonly { repo?: string; index?: number }[] }, site: number) => ({
  repo: project.sites[site]?.repo ?? project.id, site: project.sites[site]?.index ?? site,
});

/** Sessions, jobs and apps name repositories. Lists of projects need them under the project instead. */
export function underProject<S extends { projects: { id: string; name: string }[] }>(session: S, lead: ReadonlyMap<string, string>, names: ReadonlyMap<string, string>): S {
  if (!session.projects.some(p => { const id = lead.get(p.id); return id !== undefined && (id !== p.id || names.get(id) !== p.name); })) return session;
  const seen = new Map<string, S["projects"][number]>();
  for (const p of session.projects) {
    const id = lead.get(p.id) ?? p.id, known = seen.get(id) as (S["projects"][number] & { evidence?: string; files?: string[] }) | undefined;
    const next = { ...p, id, name: names.get(id) ?? p.name } as typeof known & object;
    if (!known) { seen.set(id, next); continue; }
    // An edit in either repository is an edit in the project.
    if (next.evidence === "edit-tool") known.evidence = next.evidence;
    if (known.files || next.files) known.files = [...(known.files ?? []), ...(next.files ?? [])];
  }
  return { ...session, projects: [...seen.values()] };
}

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const RECENCY = ["live", "recent", "quiet", "dormant", "unknown"], LEVEL = ["high", "medium", "low"];

/** One project from its repositories, the first leading: work adds up, dates take the latest, words come from the lead. */
export function joinRepos<R extends RepoLike>(name: string, repos: R[]): R {
  const lead = repos[0];
  const sum = (key: string) => {
    const known = repos.map(r => number(r[key])).filter(n => n !== null);
    return known.length ? known.reduce((a, b) => a + b, 0) : lead[key];
  };
  const latest = (key: string) => repos.map(r => text(r[key])).reduce((a, b) => (Date.parse(b) || 0) > (Date.parse(a) || 0) ? b : a, "") || lead[key];
  const first = (key: string) => repos.map(r => r[key]).find(value => text(value)) ?? lead[key];
  const best = (key: string, order: string[]) => order.find(value => repos.some(r => r[key] === value)) ?? lead[key];
  const risks = new Map<string, Risk[]>();
  for (const r of repos) for (const risk of r.risks ?? []) risks.set(risk.id, [...(risks.get(risk.id) ?? []), { ...risk, text: `${r.name}: ${risk.text}` }]);
  const meanings = repos.map(r => (r.meaning ?? {}) as Record<string, unknown>);
  const focus = repos.find(r => r.attention === "focus") ?? repos.find(r => r.attention && r.attention !== "discontinued")
    // Discontinued only when every repository is.
    ?? (repos.every(r => r.attention === "discontinued") ? lead : { attention: null });
  const sorted = repos.find(r => r.family && r.family !== "uncategorized") ?? lead;
  // The project stays on the map while any of its repositories does.
  const shared = { family: sorted.family, hidden: repos.every(r => r.hidden), attention: focus.attention ?? null,
    organizationReviewed: repos.some(r => r.organizationReviewed), removalReview: repos.some(r => r.removalReview) };
  const members = repos.map(r => ({ ...r, ...shared }));
  return {
    ...lead, ...shared, name, members,
    description: first("description"), homepage: first("homepage"), createdAt: repos.map(r => text(r.createdAt)).filter(Boolean).sort()[0] ?? lead.createdAt,
    lastActivity: latest("lastActivity"), lastSession: latest("lastSession"), pushedAt: latest("pushedAt"), recency: best("recency", RECENCY),
    commitCount: sum("commitCount"), sizeKB: sum("sizeKB"), openPRs: sum("openPRs"), openIssues: sum("openIssues"), copies: sum("copies"), sessions: sum("sessions"),
    onMachine: repos.some(r => r.onMachine), empty: repos.every(r => r.empty), archived: repos.every(r => r.archived),
    topics: [...new Set(repos.flatMap(r => Array.isArray(r.topics) ? r.topics as string[] : []))],
    meaning: Object.fromEntries([...new Set(meanings.flatMap(m => Object.keys(m)))].map(key => [key, meanings.map(m => m[key]).find(value => text(value)) ?? meanings[0][key] ?? ""])),
    sites: repos.flatMap(r => (r.sites ?? []).map((site, index) => ({ ...site, repo: r.id, repoName: r.name, index }))),
    risks: [...risks].map(([id, all]) => ({ id, level: LEVEL.find(level => all.some(r => r.level === level)) ?? all[0].level, text: all.map(r => r.text).join(". ") })),
  } as R;
}

/** Put each group's repositories together where its first one is; a group with fewer than two of them here changes nothing. */
export function joinProjects<R extends RepoLike>(repos: R[], groups: readonly RepoGroup[] = []): R[] {
  const byId = new Map(repos.map(r => [r.id, r]));
  const joined = new Map<string, R>(), absorbed = new Set<string>();
  for (const group of groups) {
    const here = group.repos.flatMap(id => absorbed.has(id) ? [] : byId.get(id) ?? []);
    if (here.length < 2) continue;
    joined.set(here[0].id, joinRepos(group.name, here));
    for (const r of here) absorbed.add(r.id);
  }
  return repos.flatMap(r => joined.get(r.id) ?? (absorbed.has(r.id) ? [] : [r]));
}

const words = (name: string) => name.toLowerCase().replace(/([a-z])([0-9])/g, "$1 $2").split(/[^a-z0-9]+/).filter(word => word.length > 2);
/** Repositories most like the ones already chosen first, by their names ("shop" and "shop-api", "shop_web" and "shopweb"), then by name. */
export function likelyTogether<R extends { name: string }>(chosen: readonly R[], others: readonly R[]): R[] {
  const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const score = (r: R) => Math.max(0, ...chosen.map(c => {
    const a = plain(c.name), b = plain(r.name), shared = words(c.name).filter(word => words(r.name).includes(word)).length;
    return (a.length > 3 && b.startsWith(a)) || (b.length > 3 && a.startsWith(b)) ? 10 : shared;
  }));
  return others.map(r => ({ r, score: score(r) })).sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name)).map(x => x.r);
}
