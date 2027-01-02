import { NextRequest, NextResponse } from "next/server";
import { isHostedRuntime } from "@/lib/runtime";
import { readPortfolio } from "@/lib/portfolio-data";
import { portfolioView } from "@/lib/portfolio-data-shared";
import { productsReport } from "@/lib/products";
import { brandMark } from "@/lib/instagram/marks";
import { atlasBase } from "@/lib/fleet";
import { islandStore } from "@/lib/island-store";
import type { WorldDocument } from "@/lib/islands";
import { flatRepos } from "@/lib/project-groups";
import { withoutProducts, type Product } from "@/lib/products-shared";
import { discontinuedProducts, type Plans, type PriorityAtlas } from "@/lib/project-priorities";
import { workspaceResponse } from "@/lib/workspace-response";

export const dynamic = "force-dynamic";

async function stoppedProducts(products: Product[], plans: Plans) {
  try {
    const doc = await workspaceResponse<WorldDocument>(await fetch(`${await atlasBase()}/api/atlas`, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20_000) }));
    const world = await islandStore.apply(doc);
    return discontinuedProducts(products, plans, { repos: flatRepos(world.repos), productAttention: world.productAttention } as unknown as PriorityAtlas);
  } catch { return null; }
}

/**
 * GET                the Products board: feedback, users and releases per product (cached for an hour)
 * GET ?refresh=1     start reading GitHub, Vercel and Google Analytics again; answers at once with the last report
 * GET ?wait=1        wait for a fresh report when the last one is old (the MCP tool)
 * GET ?active=1      leave discontinued products out of the lists and totals, and give them in `discontinued`;
 *                    null there means the marks could not be read, so nothing was left out (the MCP tool)
 */
export async function GET(request: NextRequest) {
  if (isHostedRuntime()) {
    return NextResponse.json({ error: "Products reads this machine's GitHub, Vercel and Google sign-ins. Run Hangar locally.", available: false }, { status: 501 });
  }
  const params = request.nextUrl.searchParams;
  try {
    const report = await productsReport({ force: params.get("refresh") === "1", wait: params.get("wait") === "1" });
    const portfolio = readPortfolio();
    // A logo the owner saved is shown before the site's own icon, as in the review email.
    const products = report.products.map(p => ({ ...p, icon: (p.domain && brandMark(portfolio.marks, p.domain)) || p.icon }));
    const view = portfolioView(portfolio);
    const body = { ...report, products, portfolio: view };
    if (params.get("active") !== "1") return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
    const ids = await stoppedProducts(products, view);
    return NextResponse.json({ ...(ids ? withoutProducts(body, ids) : body), discontinued: ids && products.filter(p => ids.has(p.id)) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
