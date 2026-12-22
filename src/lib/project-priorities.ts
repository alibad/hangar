import config from "../../config/product-distribution.json";
import groups from "../../config/product-groups.json";
import type { Product } from "./products-shared";
import type { DistributionActivityConfig } from "./product-distribution-shared";
import { workspaceResponse } from "./workspace-response";

export type Priority = "focus" | "parked" | null;
export type PriorityProject = {
  id: string;
  name: string;
  fullName?: string | null;
  family: string;
  attention?: string | null;
  hidden?: boolean;
  sites?: { dirty?: number; logo?: { hash: string } }[];
  onMachine?: boolean;
  description?: string | null;
  meaning?: { purpose?: string | null; next?: string | null };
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
  project.attention === "focus" || project.attention === "parked" ? project.attention : null;

export function productPriority(projects: Pick<PriorityProject, "attention">[], fallback: Priority = null): Priority | "mixed" {
  if (!projects.length) return fallback;
  const focus = projects.some(project => priorityOf(project) === "focus");
  const parked = projects.some(project => priorityOf(project) === "parked");
  if (focus && parked) return "mixed";
  return focus ? "focus" : parked ? "parked" : null;
}

export const productDomain = (host: string | null) => host?.replace(/^www\./i, "").toLowerCase();

export const distributionPlans: Record<string, {
  name: string; aliases?: string[]; relatedRepos: string[]; landingPath: string; platforms: Record<string, string>;
  audience?: string; experiment?: string; activation?: string; returnAction?: string; firebaseActivity?: DistributionActivityConfig;
}> = config;

export function productRepositories(product: Product) {
  return [...new Set([...product.repos, ...product.sites.flatMap(site => site.repo ? [site.repo] : [])].map(name => name.toLowerCase()))];
}

export function productsByIsland(products: Product[], atlas: PriorityAtlas) {
  const sections = (atlas.islands?.filter(island => !island.hidden) ?? atlas.families).map(island => ({ ...island, products: [] as Product[] }));
  const byId = new Map(sections.map(section => [section.id, section]));
  const uncategorized = byId.get("uncategorized") ?? { id: "uncategorized", name: "Uncategorized", products: [] as Product[] };
  const unlinked = { id: "unlinked-products", name: "No linked World project", products: [] as Product[] };
  const projectIslands = new Map(atlas.repos.flatMap(project =>
    project.fullName && !project.hidden ? [[project.fullName.toLowerCase(), project.family] as const] : []));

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

export function productsForDistribution(products: Product[], host: string) {
  const plan = Object.hasOwn(distributionPlans, host) ? distributionPlans[host] : undefined;
  const group = groups.find(group => group.domain === host);
  return products.filter(product => productDomain(product.domain) === host ||
    group?.members.includes(product.id) || productRepositories(product).some(repo => plan?.relatedRepos.includes(repo)));
}

export function distributionOptions(products: Product[]) {
  const grouped = new Set<string>();
  const known = new Set([...Object.keys(distributionPlans), ...groups.map(group => group.domain)]);
  const apps = [...known].flatMap(id => {
    const plan = Object.hasOwn(distributionPlans, id) ? distributionPlans[id] : undefined;
    const group = groups.find(group => group.domain === id);
    const related = productsForDistribution(products, id);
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
    const related = productsForDistribution(products, id);
    const repos = related.flatMap(productRepositories);
    apps.push({ id, label: product.name, detail: id, image: product.icon, planned: false, keywords: repos.join(" "), repos,
      productIds: related.map(product => product.id) });
  }
  return apps;
}

export function productPriorityOptions(products: Product[]) {
  const apps = distributionOptions(products);
  const grouped = new Set(apps.flatMap(app => app.productIds));
  return [...apps, ...products.filter(product => !grouped.has(product.id)).map(product => ({
    id: `product:${product.id}`, label: product.name, detail: product.id, image: product.icon,
    keywords: product.repos.join(" "), repos: productRepositories(product), productIds: [product.id], planned: false,
  }))];
}

export async function savePriority(machine: string, repos: string[], products: { id: string; repos: string[] }[],
  attention: Priority, focusOnly = false) {
  await workspaceResponse(await fetch(`/api/world/${encodeURIComponent(machine)}/proxy/islands`, {
    method: "POST", headers: { "X-Hangar": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ action: "set-project-state", repos, products: products.map(product => product.id),
      productRepos: Object.fromEntries(products.map(product => [product.id, product.repos])), attention, focusOnly }),
  }));
  notifyPriorityChange(machine);
}

export function priorityProjectsFor(repos: string[], catalog: PriorityProject[]) {
  const names = new Set(repos);
  return catalog.filter(project => project.fullName && names.has(project.fullName.toLowerCase()));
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

export function productTargets<T extends { attention: Priority }>(products: Product[], logos: Map<string, T>, productAttention?: PriorityAtlas["productAttention"]) {
  const choices = productPriorityOptions(products);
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
