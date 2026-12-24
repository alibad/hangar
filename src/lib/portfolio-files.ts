import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { PortfolioData } from "./portfolio-data-shared";

export const emptyPortfolio = (): PortfolioData => ({
  distribution: {}, groups: [], editions: {}, monitoring: {}, seo: {}, starters: {}, tours: {}, operations: {}, outreach: {},
  campaigns: [], funnel: null, people: {}, brands: {}, rollout: {}, challenges: {}, pilots: [], marks: {}, accounts: { aliases: {}, observations: [] },
});

/** Which file in the portfolio folder holds each part. */
export const portfolioFiles: Record<keyof PortfolioData, string> = {
  distribution: "product-distribution.json",
  groups: "product-groups.json",
  editions: "product-editions.json",
  monitoring: "product-monitoring.json",
  seo: "product-seo.json",
  starters: "product-plan-starters.json",
  tours: "product-tours.json",
  operations: "product-operations.json",
  outreach: "product-outreach.json",
  campaigns: "product-campaigns.json",
  funnel: "product-funnel.json",
  people: "product-people.json",
  brands: "instagram-brands.json",
  rollout: "instagram-rollout.json",
  challenges: "instagram-challenges.json",
  pilots: "instagram-pilot.json",
  marks: "instagram-marks.json",
  accounts: "instagram-accounts.json",
};

const kindOf = (value: unknown) => Array.isArray(value) ? "list" : value && typeof value === "object" ? "object" : "other";

/**
 * Read one portfolio folder. A missing file leaves its part empty. A file that does not parse stops the read and is
 * named, because showing an empty portfolio would look like losing it. Unchanged files are not read twice.
 */
export function portfolioReader(folder: string) {
  const seen = new Map<string, { stamp: string; value: unknown }>();
  return (): PortfolioData => {
    const data = emptyPortfolio();
    for (const [part, name] of Object.entries(portfolioFiles) as [keyof PortfolioData, string][]) {
      const file = join(folder, name);
      let stamp: string;
      try { const { mtimeMs, size } = statSync(file); stamp = `${mtimeMs}:${size}`; }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        seen.delete(name);
        continue;
      }
      let saved = seen.get(name);
      if (saved?.stamp !== stamp) {
        let value: unknown;
        try { value = JSON.parse(readFileSync(file, "utf8")); }
        catch { throw new Error(`${file} is not valid JSON. Fix or remove it.`); }
        const expected = part === "funnel" ? "object" : kindOf(data[part]);
        if (kindOf(value) !== expected) throw new Error(`${file} should hold a JSON ${expected}.`);
        seen.set(name, saved = { stamp, value });
      }
      Object.assign(data, { [part]: saved.value });
    }
    data.accounts = { ...emptyPortfolio().accounts, ...data.accounts };
    return data;
  };
}
