import path from "node:path";
import { DATA_DIR } from "@/lib/db";
import { portfolioReader } from "./portfolio-files";

/**
 * Your products' plans, groups, outreach and Instagram briefs. They live beside Hangar's databases, outside the
 * checkout, so they cannot be committed: this repository is public. See docs/portfolio-data.md.
 */
export const PORTFOLIO_DIR = process.env.HANGAR_PORTFOLIO_DIR || path.join(DATA_DIR, "portfolio");

export const readPortfolio = portfolioReader(PORTFOLIO_DIR);
