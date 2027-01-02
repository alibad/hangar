import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { flatRepos, joinProjects, MAX_GROUP, type RepoGroup, type SiteLike } from "./project-groups.ts";

export type Island = { id: string; name: string; repos: number; hidden?: boolean; custom?: boolean };
type Project = { id: string; family: string; name?: string; hidden?: boolean; hiddenByIsland?: string; notes?: Record<string, unknown>; sites?: SiteLike[]; risks?: { id: string; level?: string; text: string }[]; members?: Project[]; [key: string]: unknown };
/** Discontinued is a decision, not a pause: the project leaves the map and the working lists until you bring it back. */
type Attention = "focus" | "parked" | "discontinued";
const isAttention = (value: unknown): value is Attention => value === "focus" || value === "parked" || value === "discontinued";
export type WorldDocument = { repos: Project[]; families: Island[]; islands?: Island[]; stats?: Record<string, unknown>; productAttention?: Record<string, Attention>; productIslands?: Record<string, string>; [key: string]: unknown };
type Preferences = { version: 1; names?: Record<string, string>; custom: Record<string, string>; hidden: Record<string, boolean>; assignments: Record<string, string>; reviewed?: Record<string, boolean>; projectVisibility?: Record<string, boolean>; attention?: Record<string, Attention | null>; productAttention?: Record<string, Attention>; productIslands?: Record<string, string>; productRepos?: Record<string, string[]>; removalReview?: Record<string, boolean>; projects?: RepoGroup[] };
const empty = (): Preferences => ({ version: 1, custom: {}, hidden: {}, assignments: {}, reviewed: {} });
const owns = (value: object, key: string) => Object.hasOwn(value, key);
const validProductKey = (value: unknown): value is string => typeof value === "string" && /^(?!.*\.\.)[a-z0-9][a-z0-9_./:@=+-]{0,159}$/i.test(value);
const validRepoNames = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 300 &&
  value.every(name => typeof name === "string" && name.length <= 160 && /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/.test(name));
const validName = (value: unknown): value is string => typeof value === "string" && !!value.trim() && value.trim().length <= 60;
const validGroups = (value: unknown): value is RepoGroup[] => Array.isArray(value) && value.every(group => !!group && typeof group === "object" &&
  validName(group.name) && Array.isArray(group.repos) && group.repos.length >= 2 && group.repos.length <= MAX_GROUP && group.repos.every((id: unknown) => typeof id === "string"));
const validProductRepos = (value: unknown): value is Record<string, string[]> => !!value && typeof value === "object" &&
  !Array.isArray(value) && Object.entries(value).every(([key, names]) => validProductKey(key) && validRepoNames(names));

export class IslandInputError extends Error {}
export class IslandStorageError extends Error {}

// Old scanner buckets mixed age, provenance and attention with purpose. Keep
// these projects available for review, without pretending those are categories.
const legacyBuckets = new Set(["attic", "workshop", "borrowed", "vendor", "offmap", "focus", "parked", "hidden"]);

/** Overlay only organization. Repository metadata and individual hiding stay intact. */
export function organizeWorld(doc: WorldDocument, prefs: Preferences): WorldDocument {
  const islands = new Map((doc.islands || doc.families).filter(f => !legacyBuckets.has(f.id)).map(f => [f.id, { ...f, repos: 0 }]));
  for (const [id, name] of Object.entries(prefs.custom)) islands.set(id, { id, name, custom: true, repos: 0 });
  for (const [id, hidden] of Object.entries(prefs.hidden)) {
    const island = islands.get(id);
    if (island) island.hidden = hidden;
  }
  const inheritedAttention = new Map<string, Attention>();
  for (const [product, attention] of Object.entries(prefs.productAttention ?? {})) {
    if (!prefs.productRepos || !owns(prefs.productRepos, product)) continue;
    for (const name of prefs.productRepos[product]) {
      // A repository two products share stays in use while one of them does.
      if (attention === "focus" || !inheritedAttention.has(name) || inheritedAttention.get(name) === "discontinued") inheritedAttention.set(name, attention);
    }
  }
  const single = doc.repos.map(original => {
    const repo = { ...original };
    repo.organizationReviewed = !!(prefs.reviewed && owns(prefs.reviewed, repo.id) && prefs.reviewed[repo.id]);
    repo.removalReview = !!(prefs.removalReview && owns(prefs.removalReview, repo.id) && prefs.removalReview[repo.id]);
    const priorIsland = repo.hiddenByIsland || repo.family;
    const hiddenLegacyBucket = legacyBuckets.has(priorIsland) && (owns(prefs.hidden, priorIsland) ? prefs.hidden[priorIsland] : !!doc.islands?.find(f => f.id === priorIsland)?.hidden);
    // Upstream island hiding is reversible separately from individual hiding.
    if (repo.hiddenByIsland) { repo.hidden = false; repo.family = repo.hiddenByIsland; delete repo.hiddenByIsland; }
    if (hiddenLegacyBucket) repo.hidden = true;
    if (legacyBuckets.has(repo.family)) {
      const previous = repo.notes?.family;
      repo.family = typeof previous === "string" && islands.has(previous) ? previous : "uncategorized";
    }
    if (repo.family === "uncategorized" && !islands.has(repo.family)) islands.set(repo.family, { id: repo.family, name: "Uncategorized", repos: 0 });
    if (prefs.projectVisibility && owns(prefs.projectVisibility, repo.id)) repo.hidden = prefs.projectVisibility[repo.id];
    if (prefs.attention && owns(prefs.attention, repo.id)) repo.attention = prefs.attention[repo.id];
    else if (typeof repo.fullName === "string") {
      const inherited = inheritedAttention.get(repo.fullName.toLowerCase());
      if (inherited) repo.attention = inherited;
    }
    if (repo.attention === "discontinued") repo.hidden = true;
    const assigned = owns(prefs.assignments, repo.id) ? prefs.assignments[repo.id] : undefined;
    if (assigned && islands.has(assigned)) {
      repo.family = assigned;
      repo.notes = { ...repo.notes, family: assigned };
    }
    return repo;
  });
  // A project in several repositories counts, moves and hides as one.
  const repos = joinProjects(single, prefs.projects);
  for (const repo of repos) {
    const island = islands.get(repo.family);
    if (!island) continue;
    island.repos++;
    if (island.hidden && !repo.hidden) for (const one of [repo, ...(repo.members ?? [])]) { one.hidden = true; one.hiddenByIsland = island.id; }
  }
  for (const island of islands.values()) if (prefs.names && owns(prefs.names, island.id)) island.name = prefs.names[island.id];
  const all = [...islands.values()].sort((a, b) => b.repos - a.repos || a.name.localeCompare(b.name));
  const visibleCounts = new Map<string, number>();
  for (const repo of repos) if (!repo.hidden) visibleCounts.set(repo.family, (visibleCounts.get(repo.family) || 0) + 1);
  return { ...doc, repos, islands: all, families: all.filter(f => !f.hidden && visibleCounts.has(f.id)).map(f => ({ ...f, repos: visibleCounts.get(f.id)! })),
    productAttention: prefs.productAttention,
    productIslands: prefs.productIslands,
    stats: { ...doc.stats, repos: repos.filter(r => !r.hidden).length, hidden: repos.filter(r => r.hidden).length } };
}

function change(doc: WorldDocument, previous: Preferences, raw: unknown): { preferences: Preferences; island?: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new IslandInputError("Choose an island action.");
  const body = raw as Record<string, unknown>;
  const preferences = structuredClone(previous);
  preferences.reviewed ||= {};
  const world = organizeWorld(doc, preferences);
  const islands = world.islands!;
  // What is asked of a project is asked of every repository in it.
  const together = new Map(world.repos.flatMap(r => (r.members ?? [r]).map(member => [member.id, (r.members ?? [r]).map(m => m.id)] as const)));
  const everyRepo = (ids: Iterable<string>) => new Set([...ids].flatMap(id => together.get(id) ?? [id]));
  if (body.action === "combine-projects") {
    const repos = body.repos;
    if (!Array.isArray(repos) || new Set(repos).size !== repos.length || repos.some(id => typeof id !== "string" || !doc.repos.some(r => r.id === id))) throw new IslandInputError("Choose repositories from this world.");
    if (repos.length < 2 || repos.length > MAX_GROUP) throw new IslandInputError(`Choose 2 to ${MAX_GROUP} repositories for one project.`);
    if (!validName(body.name)) throw new IslandInputError("Name the project (up to 60 characters).");
    // A repository belongs to one project: it leaves the one it was in, and a project left with one repository is that repository again.
    const others = (preferences.projects ?? []).map(group => ({ ...group, repos: group.repos.filter(id => !repos.includes(id)) })).filter(group => group.repos.length > 1);
    if (others.length >= 300) throw new IslandInputError("The maximum of 300 combined projects has been reached.");
    preferences.projects = [...others, { name: body.name.trim(), repos: repos as string[] }];
    return { preferences };
  }
  if (body.action === "separate-project") {
    const groups = preferences.projects ?? [];
    if (typeof body.project !== "string" || !groups.some(group => group.repos.includes(body.project as string))) throw new IslandInputError("Choose a project made of several repositories.");
    preferences.projects = groups.filter(group => !group.repos.includes(body.project as string));
    return { preferences };
  }
  if (body.action === "set-project-state") {
    const products = body.products === undefined ? [] : body.products;
    if (!Array.isArray(products) || !products.every(validProductKey) || products.length > 300) throw new IslandInputError("Choose products from the portfolio.");
    if (!Array.isArray(body.repos) || (!body.repos.length && !products.length) || body.repos.length > 300 || body.repos.some(id => typeof id !== "string" || !doc.repos.some(r => r.id === id))) throw new IslandInputError("Choose indexed projects to update.");
    const visibility = owns(body, "hidden"), attention = owns(body, "attention");
    if ((!visibility && !attention) || (visibility && typeof body.hidden !== "boolean") || (attention && body.attention !== null && !isAttention(body.attention))) throw new IslandInputError("Choose visibility or a work status.");
    if (products.length && (!attention || visibility)) throw new IslandInputError("Choose a work status for the selected products.");
    if (body.focusOnly === true && (!attention || body.attention !== null || visibility)) throw new IslandInputError("Choose projects to take out of Focus.");
    if (body.discontinuedOnly === true && (body.focusOnly === true || !attention || body.attention !== null || visibility)) throw new IslandInputError("Choose projects to bring back.");
    const productRepos = body.productRepos;
    if (productRepos !== undefined && (!validProductRepos(productRepos) || Object.keys(productRepos).some(id => !products.includes(id)))) {
      throw new IslandInputError("Choose exact repository names for the selected products.");
    }
    if (visibility && body.hidden === false && flatRepos(world.repos).some(r => body.repos instanceof Array && body.repos.includes(r.id) && r.hiddenByIsland)) throw new IslandInputError("Restore the hidden island in Edit islands first.");
    preferences.projectVisibility ||= {};
    preferences.attention ||= {};
    const repos = new Set(body.repos);
    const linked = new Set(Object.values(productRepos ?? {}).flat());
    for (const repo of doc.repos) {
      if (typeof repo.fullName === "string" && linked.has(repo.fullName.toLowerCase())) repos.add(repo.id);
    }
    if (repos.size > 300) throw new IslandInputError("Choose up to 300 map projects.");
    const only: Attention | null = body.focusOnly === true ? "focus" : body.discontinuedOnly === true ? "discontinued" : null;
    const before = new Map(flatRepos(world.repos).map(repo => [repo.id, repo]));
    const broughtBack = new Set<string>();
    for (const id of everyRepo(repos)) {
      if (visibility) Object.defineProperty(preferences.projectVisibility, id, { value: body.hidden, enumerable: true, writable: true, configurable: true });
      const was = before.get(id);
      // Putting a discontinued project back on the map takes the mark off too.
      const revive = visibility && body.hidden === false && was?.attention === "discontinued";
      if (revive || (attention && (!only || was?.attention === only))) Object.defineProperty(preferences.attention, id, { value: revive ? null : body.attention, enumerable: true, writable: true, configurable: true });
      // The mark replaces "off the map", so bringing the project back puts it on the map.
      if (attention && body.attention === "discontinued" && was?.hidden && !was.hiddenByIsland) Object.defineProperty(preferences.projectVisibility, id, { value: false, enumerable: true, writable: true, configurable: true });
      if (was?.attention === "discontinued" && preferences.attention[id] !== "discontinued" && typeof was.fullName === "string") broughtBack.add(was.fullName.toLowerCase());
    }
    // A product is in use again as soon as one of its own projects is.
    for (const [id, names] of Object.entries(preferences.productRepos ?? {})) {
      if (preferences.productAttention?.[id] !== "discontinued" || !names.some(name => broughtBack.has(name))) continue;
      delete preferences.productAttention[id];
      delete preferences.productRepos![id];
    }
    if (products.length) {
      preferences.productAttention ||= {};
      preferences.productRepos ||= {};
      for (const id of products) {
        if (only && (!owns(preferences.productAttention, id) || preferences.productAttention[id] !== only)) continue;
        if (body.attention === null) {
          delete preferences.productAttention[id];
          delete preferences.productRepos[id];
        } else {
          Object.defineProperty(preferences.productAttention, id, { value: body.attention, enumerable: true, writable: true, configurable: true });
          if (productRepos && owns(productRepos, id)) {
            Object.defineProperty(preferences.productRepos, id, { value: productRepos[id], enumerable: true, writable: true, configurable: true });
          }
        }
      }
    }
    return { preferences };
  }
  if (body.action === "set-removal-review" || body.action === "confirm-hide-reviewed") {
    const repos = body.repos;
    if (!Array.isArray(repos) || !repos.length || repos.length > 300 || repos.some(id => typeof id !== "string" || !doc.repos.some(r => r.id === id))) {
      throw new IslandInputError("Choose indexed projects to review.");
    }
    const review = preferences.removalReview ??= {};
    if (body.action === "set-removal-review") {
      if (typeof body.queued !== "boolean") throw new IslandInputError("Choose whether to flag these projects for review.");
      for (const id of everyRepo(repos)) {
        if (body.queued) Object.defineProperty(review, id, { value: true, enumerable: true, writable: true, configurable: true });
        else delete review[id];
      }
    } else {
      if (repos.some(id => ![...everyRepo([id])].some(one => owns(review, one) && review[one]))) throw new IslandInputError("Flag these projects for review before confirming.");
      const visibility = preferences.projectVisibility ??= {};
      for (const id of everyRepo(repos)) {
        Object.defineProperty(visibility, id, { value: true, enumerable: true, writable: true, configurable: true });
        delete review[id];
      }
    }
    return { preferences };
  }
  if (body.action === "create-island") {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 60) throw new IslandInputError("Name the island (up to 60 characters).");
    const name = body.name.trim();
    if (islands.some(f => f.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new IslandInputError("An island already has that name.");
    if (Object.keys(preferences.custom).length >= 300) throw new IslandInputError("The maximum of 300 custom islands has been reached.");
    const island = `custom-${randomUUID()}`;
    preferences.custom[island] = name;
    if (body.repos !== undefined) {
      if (!Array.isArray(body.repos) || !body.repos.length || body.repos.length > 300 || body.repos.some(id => typeof id !== "string" || !doc.repos.some(r => r.id === id))) throw new IslandInputError("Choose indexed projects to move.");
      for (const id of everyRepo(body.repos)) {
        Object.defineProperty(preferences.assignments, id, { value: island, enumerable: true, writable: true, configurable: true });
        Object.defineProperty(preferences.reviewed, id, { value: true, enumerable: true, writable: true, configurable: true });
      }
    }
    return { preferences, island };
  }
  const island = typeof body.island === "string" ? islands.find(f => f.id === body.island) : undefined;
  if (body.action === "rename-island") {
    if (!island) throw new IslandInputError("Choose an existing category.");
    if (island.id === "uncategorized") throw new IslandInputError("Uncategorized is the holding area. Create a named category instead.");
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 60) throw new IslandInputError("Name the category (up to 60 characters).");
    const name = body.name.trim();
    if (islands.some(f => f.id !== island.id && f.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw new IslandInputError("A category already has that name.");
    preferences.names ||= {};
    Object.defineProperty(preferences.names, island.id, { value: name, enumerable: true, writable: true, configurable: true });
    return { preferences, island: island.id };
  }
  if (body.action === "hide-island" || body.action === "restore-island") {
    if (!island) throw new IslandInputError("Choose an island from this world.");
    preferences.hidden[island.id] = body.action === "hide-island";
    return { preferences, island: island.id };
  }
  if (body.action === "set-product-island") {
    if (!validProductKey(body.product)) throw new IslandInputError("Choose a product from the portfolio.");
    const assignments = preferences.productIslands ??= {};
    if (body.island === null) delete assignments[body.product];
    else {
      if (!island || island.hidden || island.id === "uncategorized") throw new IslandInputError("Choose a visible named island.");
      Object.defineProperty(assignments, body.product, { value: island.id, enumerable: true, writable: true, configurable: true });
    }
    return { preferences };
  }
  if (body.action === "assign-island") {
    if (!island || island.hidden) throw new IslandInputError("Choose a visible island.");
    if (!Array.isArray(body.repos) || !body.repos.length || body.repos.length > 300 || body.repos.some(id => typeof id !== "string" || !doc.repos.some(r => r.id === id))) throw new IslandInputError("Choose indexed projects to move.");
    for (const id of everyRepo(body.repos)) {
      Object.defineProperty(preferences.assignments, id, { value: island.id, enumerable: true, writable: true, configurable: true });
      Object.defineProperty(preferences.reviewed, id, { value: true, enumerable: true, writable: true, configurable: true });
    }
    return { preferences, island: island.id };
  }
  if (body.action === "review-projects") {
    if (!Array.isArray(body.repos) || !body.repos.length || body.repos.length > 300 || body.repos.some(id => typeof id !== "string" || !doc.repos.some(r => r.id === id))) throw new IslandInputError("Choose indexed projects to review.");
    for (const id of everyRepo(body.repos)) Object.defineProperty(preferences.reviewed, id, { value: true, enumerable: true, writable: true, configurable: true });
    return { preferences };
  }
  if (body.action === "reset-assignment") {
    if (typeof body.repo !== "string" || !doc.repos.some(r => r.id === body.repo)) throw new IslandInputError("Choose an indexed project.");
    for (const id of everyRepo([body.repo])) delete preferences.assignments[id];
    return { preferences };
  }
  throw new IslandInputError("Choose create, move, hide or restore.");
}

/** One writer per Hangar process, atomic disk replacement, no repository files. */
export function createIslandStore(file: string) {
  let queue = Promise.resolve();
  async function read(): Promise<Preferences> {
    let raw: unknown;
    try { raw = JSON.parse(await readFile(file, "utf8")); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return empty(); throw new IslandStorageError("Island preferences could not be read. The saved file has been left intact."); }
    const prefs = raw as Preferences;
    const recordOf = (value: unknown, kind: string) => !!value && typeof value === "object" && !Array.isArray(value) && Object.values(value).every(v => typeof v === kind);
    if (!prefs || prefs.version !== 1 || (prefs.names !== undefined && !recordOf(prefs.names, "string")) || !recordOf(prefs.custom, "string") || !recordOf(prefs.hidden, "boolean") || !recordOf(prefs.assignments, "string") || (prefs.reviewed !== undefined && !recordOf(prefs.reviewed, "boolean")) || (prefs.projectVisibility !== undefined && !recordOf(prefs.projectVisibility, "boolean")) || (prefs.attention !== undefined && (!prefs.attention || typeof prefs.attention !== "object" || Array.isArray(prefs.attention) || Object.values(prefs.attention).some(v => v !== null && !isAttention(v))))) throw new IslandStorageError("Island preferences use an unsupported format. The saved file has been left intact.");
    if (prefs.productAttention !== undefined && (!recordOf(prefs.productAttention, "string") ||
      Object.entries(prefs.productAttention).some(([key, value]) => !validProductKey(key) || !isAttention(value)))) throw new IslandStorageError("Product priorities use an unsupported format. The saved file has been left intact.");
    if (prefs.productIslands !== undefined && (!recordOf(prefs.productIslands, "string") ||
      !Object.keys(prefs.productIslands).every(validProductKey))) throw new IslandStorageError("Product islands use an unsupported format. The saved file has been left intact.");
    if (prefs.productRepos !== undefined && !validProductRepos(prefs.productRepos)) throw new IslandStorageError("Product links use an unsupported format. The saved file has been left intact.");
    if (prefs.removalReview !== undefined && !recordOf(prefs.removalReview, "boolean")) throw new IslandStorageError("Removal review uses an unsupported format. The saved file has been left intact.");
    if (prefs.projects !== undefined && !validGroups(prefs.projects)) throw new IslandStorageError("Combined projects use an unsupported format. The saved file has been left intact.");
    return prefs;
  }
  return {
    async apply(doc: WorldDocument) { return organizeWorld(doc, await read()); },
    async validate(doc: WorldDocument, body: unknown) { change(doc, await read(), body); },
    update(doc: WorldDocument, body: unknown) {
      const pending = queue.then(async () => {
        const result = change(doc, await read(), body);
        try {
          await mkdir(dirname(file), { recursive: true });
          const temp = `${file}.${randomUUID()}.tmp`;
          await writeFile(temp, JSON.stringify(result.preferences, null, 2), { mode: 0o600 });
          await rename(temp, file);
        } catch { throw new IslandStorageError("Island preferences could not be saved on this machine. Check that Hangar can write to its local storage, then retry."); }
        return { saved: true, island: result.island };
      });
      queue = pending.then(() => undefined, () => undefined);
      return pending;
    },
  };
}
