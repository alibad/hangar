import type { Product } from "./products-shared";

// Both renderers try the site's chosen artwork, then the first World logo, then the favicon.
export function productArt(product: Product, logos: ReadonlyMap<string, { id: string; hash?: string }>) {
  const repos = [...product.sites.flatMap(s => s.repo ? [s.repo] : []), ...product.repos];
  const logo = repos.map(repo => logos.get(repo.toLowerCase())).find(l => l?.hash);
  const favicon = product.domain && !product.domain.endsWith(".vercel.app") ? `https://${product.domain}/favicon.ico` : null;
  return { icon: product.icon, logo, favicon };
}
