import { useSyncExternalStore } from "react";

// Which part of Products is showing. The menu and the page share it, so each part is a page of its own in the menu.

export const PRODUCT_VIEWS = ["plan", "people", "focus", "attention", "all", "quiet", "discontinued", "emails", "distribution"] as const;
export type ProductsPage = (typeof PRODUCT_VIEWS)[number];
const KEY = "hangar-products-filter";
const DEFAULT: ProductsPage = "attention";
// Parts that are an address of their own; the rest are only remembered.
const IN_URL: ProductsPage[] = ["plan", "people", "emails", "distribution"];

export const isProductsPage = (v: unknown): v is ProductsPage => PRODUCT_VIEWS.includes(v as ProductsPage);

let page: ProductsPage | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

function read(): ProductsPage {
  try {
    const asked = new URLSearchParams(window.location.search).get("products");
    // Links from before Distribution gathered them.
    if (asked === "instagram" || asked === "seo") return "distribution";
    if (isProductsPage(asked)) return asked;
    const stored = localStorage.getItem(KEY);
    if (isProductsPage(stored)) return stored;
  } catch { /* the default */ }
  return DEFAULT;
}
const subscribe = (l: () => void) => {
  const onPop = () => { page = null; tell(); };
  listeners.add(l);
  window.addEventListener("popstate", onPop);
  return () => { listeners.delete(l); window.removeEventListener("popstate", onPop); };
};
export const useProductsPage = () => useSyncExternalStore(subscribe, () => (page ??= read()), () => DEFAULT);

/** Show a part of Products. The page itself is opened by the caller. */
export function showProductsPage(next: ProductsPage) {
  const url = new URL(window.location.href);
  if (next !== (page ?? read())) for (const key of ["product", "view", "campaign", "setup", "episode", "series", "review", "picks"]) url.searchParams.delete(key);
  if (IN_URL.includes(next)) url.searchParams.set("products", next);
  else url.searchParams.delete("products");
  window.history.replaceState(window.history.state, "", url);
  try { localStorage.setItem(KEY, next); } catch { /* this visit only */ }
  page = next;
  tell();
}
