# Your portfolio data

This repository is public. What you write about your own products is not part of it: plans, groups, outreach drafts, Instagram briefs, admin links and logos live in the **portfolio folder**, beside Hangar's databases.

- The folder is `portfolio/` in Hangar's data folder, usually `~/hangar/portfolio`. A machine that still uses the older data folder has it in `~/betenshi/portfolio`. Set `HANGAR_PORTFOLIO_DIR` to keep it somewhere else.
- Run `node scripts/portfolio-dir.mjs` to print the path on this machine.
- Every file is optional. Without any, Products still lists what GitHub, Vercel and Google Analytics return.
- Hangar reads a file again when it changes. No rebuild is needed.
- Each machine has its own folder. Hangar has no accounts yet, so copy the folder to share it with another of your machines.

Start from the made-up product in [`config/portfolio.example`](../config/portfolio.example):

```sh
cp -r config/portfolio.example "$(node scripts/portfolio-dir.mjs)"
```

| File | What it holds |
| --- | --- |
| `product-groups.json` | Sites and repositories that belong to one product |
| `product-people.json` | Products that serve the [real-people funnel](real-people.md) |
| `product-editions.json` | Several products served by one Vercel project |
| `product-distribution.json` | Audience, experiment, store links and activity source for each domain |
| `product-plan-starters.json` | The next move and its measure. `"first": true` puts a product in the suggested starting order |
| `product-monitoring.json` | Admin page and feedback notes |
| `product-seo.json` | Extra pages and search terms to check |
| `product-outreach.json` | Reach sources and drafts, research pilots, feedback emails |
| `product-campaigns.json` | Campaigns listed before they are first saved |
| `product-operations.json` | Admin links and the read-only sources behind Users and Events |
| `product-funnel.json` | The one product with a first-task report |
| `product-tours.json` | Which live tour belongs to which product: a key in this Mac's tour library, or the address of the product's own walkthroughs page, such as `"notes": "https://notes.example/admin/walkthroughs/"` |
| `instagram-*.json` | Profiles, challenges, scripts, account notes and logo names |
| `marks/*.png` | Profile pictures named in `instagram-marks.json` |

The tour player keeps its list and scripts in `scripts/native-walkthrough/apps.json` and `scripts/native-walkthrough/native/guides/`. Git ignores both.

## Before you publish

`node scripts/check-public-source.mjs origin/main` stops on these files, and on any sentence from this machine's portfolio folder that appears in an outgoing commit.
