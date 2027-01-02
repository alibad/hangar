import type { Product } from "./products-shared";
import { own, type PortfolioData } from "./portfolio-data-shared";
import { workspaceResponse } from "./workspace-response";

export type Priority = "focus" | "parked" | "discontinued" | null;
export type PriorityProject = {
  id: string;
  name: string;
  fullName?: string | null;
  family: string;
  attention?: string | null;
  hidden?: boolean;
  hiddenByIsland?: string;
  sites?: { dirty?: number; logo?: { hash: string }; repo?: string }[];
  onMachine?: boolean;
  description?: string | null;
  meaning?: { purpose?: string | null; next?: string | null };
  /** The repositories of a project that has several; a list that matches repository names reads these. */
  members?: PriorityProject[];
};
export type PriorityAtlas = {
  repos: PriorityProject[];
  families: { id: string; name: string }[];
  islands?: { id: string; name: string; hidden?: boolean }[];
  productIslands?: Record<string, string>;
  productAttention?: Record<string, Exclude<Priority, null>>;
};

const eventName = "hangar:project-priorities-changed";
export const priorityOf = (project: Pick<PriorityProject, "attention">): Priority =>
  project.attention === "focus" || project.attention === "parked" || project.attention === "discontinued" ? project.attention : null;

export function productPriority(projects: Pick<PriorityProject, "attention">[], fallback: Priority = null): Priority | "mixed" {
  // A product you stopped stays stopped even when it shares a repository with one you didn't.
  if (!projects.length || fallback === "discontinued") return fallback;
  if (projects.every(project => priorityOf(project) === "discontinued")) return "discontinued";
  const focus = projects.some(project => priorityOf(project) === "focus");
  const parked = projects.some(project => priorityOf(project) === "parked");
  if (focus && parked) return "mixed";
  return focus ? "focus" : parked ? "parked" : null;
}

export const productDomain = (host: string | null) => host?.replace(/^www\./i, "").toLowerCase();

/** The plans and groups the owner wrote for their products; both are empty on a Hangar without a portfolio. */
export type Plans = Pick<PortfolioData, "distribution" | "groups">;

export function productRepositories(product: Product) {
  return [...new Set([...product.repos, ...product.sites.flatMap(site => site.repo ? [site.repo] : [])].map(name => name.toLowerCase()))];
}

export function productsByIsland(products: Product[], atlas: PriorityAtlas) {
  const sections = (atlas.islands?.filter(island => !island.hidden) ?? atlas.families).map(island => ({ ...island, products: [] as Product[] }));
  const byId = new Map(sections.map(section => [section.id, section]));
  const uncategorized = byId.get("uncategorized") ?? { id: "uncategorized", name: "Uncategorized", products: [] as Product[] };
  const unlinked = { id: "unlinked-products", name: "No linked World project", products: [] as Product[] };
  const projectIslands = new Map(atlas.repos.flatMap(project =>
    project.fullName && (!project.hidden || project.attention === "discontinued") ? [[project.fullName.toLowerCase(), project.family] as const] : []));

  for (const product of products) {
    const mainSite = product.sites.find(site => site.domain === product.domain && site.repo);
    const repos = [mainSite?.repo?.toLowerCase(), ...productRepositories(product)];
    const linked = repos.flatMap(repo => repo ? projectIslands.get(repo) ?? [] : []);
    const home = linked.find(id => id !== uncategorized.id && byId.has(id));
    // A site without a World project can have a home until a linked project takes over.
    const fallback = !linked.length ? atlas.productIslands?.[product.id] : undefined;
    const group = (home ? byId.get(home) : undefined) ?? (fallback ? byId.get(fallback) : undefined)
      ?? (linked.length ? uncategorized : unlinked);
    group.products.push(product);
  }

  return [...sections.filter(section => section.id !== uncategorized.id), uncategorized, unlinked].filter(section => section.products.length);
}

export function productsForDistribution(products: Product[], host: string, { distribution, groups }: Plans) {
  const plan = own(distribution, host);
  const group = groups.find(group => group.domain === host);
  return products.filter(product => productDomain(product.domain) === host ||
    group?.members.includes(product.id) || productRepositories(product).some(repo => plan?.relatedRepos.includes(repo)));
}

export function distributionOptions(products: Product[], plans: Plans) {
  const { distribution, groups } = plans;
  const grouped = new Set<string>();
  const known = new Set([...Object.keys(distribution), ...groups.map(group => group.domain)]);
  const apps = [...known].flatMap(id => {
    const plan = own(distribution, id);
    const group = groups.find(group => group.domain === id);
    const related = productsForDistribution(products, id, plans);
    if (!plan && !related.length) return [];
    for (const product of related) grouped.add(product.id);
    return [{
      id, label: group?.name ?? plan?.name ?? id, detail: id, planned: !!plan, productIds: related.map(product => product.id),
      image: related.find(product => productDomain(product.domain) === id && product.icon)?.icon ?? related.find(product => product.icon)?.icon,
      keywords: [plan?.audience, plan?.activation, ...(plan?.aliases ?? []), ...Object.keys(plan?.platforms ?? {}),
        ...related.flatMap(product => product.sites.map(site => site.domain ?? site.project)), ...(group?.members ?? [])].join(" "),
      repos: [...new Set([...(plan?.relatedRepos ?? []), ...(group?.repos ?? []), ...related.flatMap(productRepositories)])],
    }];
  });
  for (const product of products) {
    const id = productDomain(product.domain);
    if (!id || grouped.has(product.id) || apps.some(app => app.id === id)) continue;
    const related = productsForDistribution(products, id, plans);
    const repos = related.flatMap(productRepositories);
    apps.push({ id, label: product.name, detail: id, image: product.icon, planned: false, keywords: repos.join(" "), repos,
      productIds: related.map(product => product.id) });
  }
  return apps;
}

export function productPriorityOptions(products: Product[], plans: Plans) {
  const apps = distributionOptions(products, plans);
  const grouped = new Set(apps.flatMap(app => app.productIds));
  return [...apps, ...products.filter(product => !grouped.has(product.id)).map(product => ({
    id: `product:${product.id}`, label: product.name, detail: product.id, image: product.icon,
    keywords: product.repos.join(" "), repos: productRepositories(product), productIds: [product.id], planned: false,
  }))];
}

export async function savePriority(machine: string, repos: string[], products: { id: string; repos: string[] }[],
  attention: Priority, only?: "focus" | "discontinued") {
  await setProjectState(machine, { repos, products: products.map(product => product.id),
    productRepos: Object.fromEntries(products.map(product => [product.id, product.repos])), attention, focusOnly: only === "focus", discontinuedOnly: only === "discontinued" });
  notifyPriorityChange(machine);
}

async function setProjectState(machine: string, state: Record<string, unknown>) {
  await workspaceResponse(await fetch(`/api/world/${encodeURIComponent(machine)}/proxy/islands`, {
    method: "POST", headers: { "X-Hangar": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ action: "set-project-state", ...state }),
  }));
}

/** The changes that undo stopping a product: its own status, then each project's status and place off the map. */
export function restoreSteps(product: { id: string; repos: string[] }, was: Priority, projects: Pick<PriorityProject, "id" | "attention" | "hidden" | "hiddenByIsland">[]) {
  const steps: Record<string, unknown>[] = [{ repos: projects.map(project => project.id), products: [product.id], productRepos: { [product.id]: product.repos }, attention: was }];
  for (const attention of ["focus", "parked", "discontinued", null] as const) {
    const repos = projects.filter(project => (project.attention ?? null) === attention).map(project => project.id);
    if (attention !== was && repos.length) steps.push({ repos, attention });
  }
  const hidden = projects.filter(project => project.hidden && !project.hiddenByIsland && project.attention !== "discontinued").map(project => project.id);
  if (hidden.length) steps.push({ repos: hidden, hidden: true });
  return steps;
}

export async function restorePriority(machine: string, ...args: Parameters<typeof restoreSteps>) {
  try { for (const step of restoreSteps(...args)) await setProjectState(machine, step); }
  finally { notifyPriorityChange(machine); }
}

/** The repositories no other app uses, so stopping one app leaves a shared repository alone. */
export function ownRepos(app: { id: string; repos: string[] }, apps: { id: string; repos: string[] }[]) {
  const shared = new Set(apps.filter(other => other.id !== app.id).flatMap(other => other.repos));
  return app.repos.filter(repo => !shared.has(repo));
}

/** Ids of the products marked discontinued, by their own mark or because every project they have is. */
export function discontinuedProducts(products: Product[], plans: Plans, atlas: Pick<PriorityAtlas, "repos" | "productAttention"> | null) {
  const ids = new Set<string>(), seen = new Set<string>();
  if (!atlas) return ids;
  for (const app of productPriorityOptions(products, plans)) {
    const stopped = productPriority(priorityProjectsFor(app.repos, atlas.repos), atlas.productAttention?.[app.id] ?? null) === "discontinued";
    for (const id of app.productIds) {
      if (stopped && !seen.has(id)) ids.add(id);
      seen.add(id);
    }
  }
  return ids;
}

export function priorityProjectsFor(repos: string[], catalog: PriorityProject[]) {
  const names = new Set(repos);
  return catalog.filter(project => (project.members ?? [project]).some(repo => repo.fullName && names.has(repo.fullName.toLowerCase())));
}

export function notifyPriorityChange(machine: string) {
  window.dispatchEvent(new CustomEvent(eventName, { detail: machine }));
  try { localStorage.setItem(eventName, JSON.stringify({ machine, nonce: crypto.randomUUID() })); } catch { /* Same-tab refresh still works. */ }
}

export function watchPriorityChanges(machine: string, refresh: () => void) {
  const changed = (event: Event) => { if ((event as CustomEvent<string>).detail === machine) refresh(); };
  const otherTab = (event: StorageEvent) => {
    if (event.key !== eventName || !event.newValue) return;
    try { if (JSON.parse(event.newValue).machine === machine) refresh(); } catch { /* Ignore unrelated storage values. */ }
  };
  window.addEventListener(eventName, changed);
  window.addEventListener("storage", otherTab);
  return () => { window.removeEventListener(eventName, changed); window.removeEventListener("storage", otherTab); };
}

export function productTargets<T extends { attention: Priority }>(products: Product[], logos: Map<string, T>, plans: Plans, productAttention?: PriorityAtlas["productAttention"]) {
  const choices = productPriorityOptions(products, plans);
  const map = new Map<string, { option: typeof choices[number]; links: T[]; allFocused: boolean; inFocus: boolean }>();
  for (const option of choices) {
    const links = option.repos.flatMap(repo => logos.get(repo) ?? []);
    const status = productPriority(links, productAttention?.[option.id] ?? null);
    const target = { option, links, allFocused: links.length ? links.every(repo => repo.attention === "focus") : status === "focus",
      inFocus: status === "focus" || status === "mixed" };
    for (const id of option.productIds) if (!map.has(id)) map.set(id, target);
  }
  return map;
}
