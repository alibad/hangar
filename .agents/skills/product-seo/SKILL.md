---
name: product-seo
description: Run and interpret Hangar's portfolio SEO checks. Use for a product's search visibility, periodic SEO review, crawl and metadata checks, or target keyword performance across the app portfolio.
---

# Product SEO

Run `node scripts/check-product-seo.mjs` from the Hangar checkout with local Hangar running. Use `--saved --json` to capture the previous assessment and `--json` to run a new one with page and keyword evidence. The same results are visible in **Products → SEO**.

Use `product-seo.json` in the portfolio folder (`docs/portfolio-data.md`) to add priority sites, landing paths, and search terms. Choose a branded term and a few phrases a potential user would actually search. Sites discovered by Products also get a homepage check. Add terms based on product positioning or observed Search Console queries.

- Treat page checks as technical observations on the served site. A pass does not prove Google indexed or ranked the page.
- Use the report's completed Google Search Console window for clicks, impressions, CTR and average position. Distinguish unavailable data and queries with no returned rows. Use manual search only as a labeled spot check.
- Compare results against the previous run. Surface a material new technical issue, a fix that became visible, or a measurable search change with the affected page or query. Prioritize the requested app.
- Use Hangar's read-only Search Console access. When blocked, identify the missing permission or property and continue with the public checks.

Use the sibling [Product Distribution skill](../product-distribution/SKILL.md) when the question also covers store discovery, campaign attribution, activation or feedback.
