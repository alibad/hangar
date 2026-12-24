# Real people: one funnel, shown in two places

**Products → Real people** shows how far new people get in each product, from first visit to active member. The product's own admin page shows the same numbers, because both read the same report.

```
 person's browser ──► product's backend ──► GET /api/admin/funnel ──┬──► the product's admin page (admin sign-in)
                      (stores and counts)     real-people-funnel/1  └──► Hangar, Products → Real people (read-only key)
```

Each product keeps its own visitors and does its own counting. Hangar stores nothing and receives counts only: no ids, emails or addresses.

## What counts

| Step | Someone who… |
| --- | --- |
| Visited | clicked, tapped, typed or scrolled on the live site |
| Engaged | gave it 30 seconds of attention, or opened a second page |
| Used a feature | did something the product is for |
| Signed up | made an account after that first visit |
| Active member | used the account |

Bots, untouched page loads, staff browsers and existing members are left out. A bot that fakes real mouse or keyboard input can still slip through.

## Connect a product

1. Give the product a random key, for example from `openssl rand -hex 32`, as its `FUNNEL_READ_KEY`.
2. Put the same key in Hangar's `.env.local` under a name that starts with `FUNNEL_KEY_`. Restart Hangar.
3. List the product in `product-people.json` in the [portfolio folder](portfolio-data.md). [The example](../config/portfolio.example/product-people.json) shows the fields.

## Add the funnel to another product

Copy `src/lib/real-people.ts` unchanged. It holds the steps, the thresholds and the report, and imports nothing. Then the product needs three things of its own:

1. A small browser tracker that sends each step once, and nothing before the first real input.
2. A store with one record per browser (`VisitorRecord`), written by its backend.
3. `GET /api/admin/funnel`, which answers `buildFunnelReport(...)` to an admin or to the read key.

A change to the steps means a new schema version (`real-people-funnel/2`). Hangar names any product whose report it can't read instead of showing wrong numbers.
