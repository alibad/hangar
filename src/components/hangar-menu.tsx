"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, Archive, AudioLines, BarChart3, Box, Clapperboard, Compass, Flame, FolderGit2, Gauge, GitBranch, Globe2, HardDrive, Image, Images, Inbox, LayoutGrid, Layers, Mail, Megaphone, Mic, MessageSquare, Moon, Music, Network, Palette, Radio, Scale, ScanLine, Scissors, Server, Settings2, Star, Swords, Terminal, UserCheck, Video } from "lucide-react";
import { AdminMenu, useDetails, type Found, type MenuArea, type MenuItem } from "../../kits/admin/admin-kit";
import "../../kits/admin/admin-kit.css";
import "./hangar-menu.css";
import { makeProductsDrill } from "@/components/products/products-drill";
import { hostHasTab } from "@/lib/host";
import type { ConsoleTab } from "@/lib/labs";
import { openProject } from "@/lib/project-nav";
import { discontinuedProducts, watchPriorityChanges, type PriorityAtlas } from "@/lib/project-priorities";
import { showProductsPage, useProductsPage, type ProductsPage } from "@/lib/products-nav";
import type { ProductsResponse } from "@/lib/products-shared";

import { isHostedRuntime } from "@/lib/runtime";
import { ENGINE_ROOM_LINKS, KEYWORDS, PRIMARY_LINKS, WORKSTREAMS, type WorkstreamLink } from "@/lib/workstreams";

const ICONS: Record<string, typeof Server> = {
  world: Globe2, projects: Layers, sessions: Terminal, machines: Server, library: Images, models: Network, stack: Gauge, services: Settings2,
  "model-settings": Network, requests: Activity, usage: BarChart3, storage: HardDrive, "lab-audio": AudioLines, voices: Mic, "speech-recognition": ScanLine,
  "lab-music": Music, qwen: Image, video: Video, "lab-video": Clapperboard, "lab-forge": Flame, sam3: Scissors, "lab-3d": Box, llm: MessageSquare,
  arena: Swords, "lab-decide": Scale, "lab-process": GitBranch,
};
const PRODUCT_ITEMS: { page: ProductsPage; label: string; hint: string; icon: typeof Server; keywords?: string }[] = [
  { page: "attention", label: "Needs you", hint: "New feedback and failed builds first", icon: Inbox, keywords: "feedback issues bugs failed inbox" },
  { page: "people", label: "Real people", hint: "From first visit to active member, per app", icon: UserCheck, keywords: "funnel visitors users analytics signups" },
  { page: "all", label: "All products", hint: "Every app: feedback, people, releases", icon: LayoutGrid, keywords: "apps sites releases deployments vercel ga4" },
  { page: "quiet", label: "Quiet", hint: "Apps with nothing new", icon: Moon },
  { page: "discontinued", label: "Discontinued", hint: "Apps you’ve stopped", icon: Archive, keywords: "retired archived stopped sunset" },
  { page: "emails", label: "Emails", hint: "The Google Group each app writes to", icon: Mail, keywords: "email mail google group alerts notifications" },
  { page: "focus", label: "Focus", hint: "Your goals and this week's numbers", icon: Star, keywords: "goals priorities starred" },
  { page: "plan", label: "Portfolio plan", hint: "Who to put each app in front of", icon: Compass, keywords: "audience campaign" },
  { page: "distribution", label: "Distribution", hint: "Campaigns, search and Instagram", icon: Megaphone, keywords: "seo instagram marketing reach posts" },
];
const PRODUCTS = "products:";

/** What search and the counts need from Products and the World map. Both answer from what they already hold. */
function useCatalog() {
  const [products, setProducts] = useState<ProductsResponse | null>(null);
  const [atlas, setAtlas] = useState<PriorityAtlas | null>(null);
  useEffect(() => {
    if (isHostedRuntime()) return;
    const controller = new AbortController();
    const get = (url: string) => fetch(url, { cache: "no-store", signal: controller.signal }).then((r) => (r.ok ? r.json() : null));
    // Search still finds every page when these are away.
    void get("/api/products").then((d) => { if (d?.products) setProducts(d); }).catch(() => {});
    const readAtlas = () => void get("/api/world/local/proxy/atlas").then((d) => { if (d?.repos) setAtlas(d); }).catch(() => {});
    readAtlas();
    const unwatch = watchPriorityChanges("local", readAtlas);
    return () => { unwatch(); controller.abort(); };
  }, []);
  const projects = useMemo(() => atlas?.repos.filter((r) => !r.hidden) ?? [], [atlas]);
  const stopped = useMemo(() => discontinuedProducts(products?.products ?? [], products?.portfolio ?? { distribution: {}, groups: [] }, atlas), [products, atlas]);
  return { products, projects, stopped };
}

export default function HangarMenu({ active, onSelect, speechMode }: { active: ConsoleTab; onSelect: (tab: ConsoleTab) => void; speechMode: "tts" | "stt" }) {
  const productsPage = useProductsPage();
  const { products, projects, stopped } = useCatalog();
  const { open, leave } = useDetails();

  const item = (link: WorkstreamLink): MenuItem => {
    const Icon = ICONS[link.id] ?? Layers;
    const here = link.id.startsWith("lab-") || hostHasTab(link.id);
    return { key: link.id, label: link.label, hint: here ? link.hint : "Not on this machine", keywords: `${KEYWORDS[link.id] ?? ""} ${link.hint}`, icon: <Icon />, dim: !here };
  };
  const primary = (id: string) => item(PRIMARY_LINKS.find((l) => l.id === id)!);
  const all = (products?.products ?? []).filter((p) => !stopped.has(p.id));
  const counts: Partial<Record<ProductsPage, number>> = products ? { attention: all.filter((p) => p.attention > 0).length, all: all.filter((p) => !p.quiet).length, quiet: all.filter((p) => p.quiet).length, discontinued: stopped.size } : {};
  const product = (page: ProductsPage): MenuItem => {
    const { label, hint, icon: Icon, keywords } = PRODUCT_ITEMS.find((i) => i.page === page)!;
    return { key: PRODUCTS + page, label, hint, keywords: `products ${keywords ?? ""}`, icon: <Icon />, count: counts[page], alert: page === "attention" };
  };

  const areas: MenuArea[] = [
    { key: "world", label: "World", icon: <Globe2 />, groups: [{ items: ["world", "projects", "sessions", "machines", "library"].map(primary) }] },
    { key: "products", label: "Products", icon: <Inbox />, groups: [
      { label: "Every app", items: (["attention", "people", "all", "emails", "quiet", "discontinued"] as const).map(product) },
      { label: "Growth", items: (["focus", "plan", "distribution"] as const).map(product) },
    ] },
    { key: "studios", label: "Studios", icon: <Palette />, groups: WORKSTREAMS.map((g) => ({ label: g.label, items: g.links.map(item) })) },
    { key: "engine", label: "Engine", icon: <Radio />, groups: [
      { label: "Running", items: ENGINE_ROOM_LINKS.filter((l) => ["stack", "services", "requests"].includes(l.id)).map(item) },
      { label: "Models", items: [primary("models"), ...ENGINE_ROOM_LINKS.filter((l) => ["model-settings", "usage"].includes(l.id)).map(item)] },
      { label: "Files", items: ENGINE_ROOM_LINKS.filter((l) => l.id === "storage").map(item) },
    ] },
  ];
  const select = (key: string) => leave(() => {
    if (!key.startsWith(PRODUCTS)) return onSelect(key as ConsoleTab);
    onSelect("products");
    showProductsPage(key.slice(PRODUCTS.length) as ProductsPage);
    window.scrollTo({ top: 0 });
  });

  const find = (query: string): Found[] => {
    const q = query.toLowerCase();
    const drill = products && makeProductsDrill(products, open, leave);
    return [
      ...all.filter((p) => `${p.name} ${p.domain ?? ""}`.toLowerCase().includes(q)).slice(0, 6).map((p): Found => ({
        key: `p-${p.id}`, label: p.name, hint: `Product${p.domain ? `, ${p.domain}` : ""}`, icon: <Inbox />, run: () => drill?.product(p) })),
      ...(products?.inbox ?? []).filter((i) => i.title.toLowerCase().includes(q)).slice(0, 4).map((i): Found => ({
        key: i.url, label: i.title, hint: `Feedback, ${i.repo.split("/")[1]} #${i.number}`, icon: <MessageSquare />, run: () => window.open(i.url, "_blank", "noopener") })),
      ...projects.filter((r) => `${r.name} ${(r.members ?? [r]).map((one) => one.fullName ?? "").join(" ")}`.toLowerCase().includes(q)).slice(0, 6).map((r): Found => ({
        key: `r-${r.id}`, label: r.name, hint: `Project${r.members ? `, ${r.members.length} repositories` : r.fullName ? `, ${r.fullName}` : ""}`, icon: <FolderGit2 />, run: () => leave(() => openProject(r.id)) })),
    ];
  };

  const current = active === "products" ? PRODUCTS + productsPage : active === "speech" ? (speechMode === "tts" ? "voices" : "speech-recognition") : active;
  return <AdminMenu areas={areas} active={current} onSelect={select} find={find} storageKey="hangar-menu-folded" />;
}
