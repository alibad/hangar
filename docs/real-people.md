# Real people: one funnel, shown in two places

**Products → Real people** shows how far new people get in each product, from first visit to active member. The product's own admin page shows the same numbers, because both read the same report.

```
 person's browser ──► product's backend ──► GET /api/admin/funnel ──┬──► the product's admin page (admin sign-in)
                      (stores and counts)     real-people-funnel/1  └──► Hangar, Products → Real people (read-only key)
```

Each product keeps its own visitors and does its own counting. Hangar stores nothing and receives counts only: no ids, emails or addresses. The product's own admin also gets one unnamed row per person, so its numbers can open into the visits behind them.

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

A product without accounts, such as a plain website, shows the first three steps.

## Add the funnel to another product

[`kits/real-people`](../kits/real-people) is the whole thing: the browser tracker, the server, two stores and an admin view. Install it from this folder, choosing where visitors are kept:

```
node kits/real-people/install.mjs ../notes/src/lib/real-people --store firestore
node kits/real-people/install.mjs ../site/lib/real-people --store blob --js
```

| Store | For an app with | Needs |
| --- | --- | --- |
| `firestore` | firebase-admin on its server | security rules that deny browsers the `visitors` collection |
| `blob` | Vercel, and no server-side database | a private Blob store connected to the project |

`--js` writes plain JavaScript for a site without a TypeScript build. Then wire up five things in the app:

1. **Server.** `createPeople({ app, store, features, account, isAdmin, readKey })`. `features` lists what counts as use, in coarse names. `account` turns an ID token into `{ uid, createdAt, staff }` and gives null for an anonymous account. Leave it out if the app has no accounts.
2. **Routes.** `POST /api/people` calls `people.post(request)`, and `GET /api/admin/funnel` calls `people.report(request)`.
3. **Tracker.** `startPeople({ siteUrl })` once per page load, `personUsed("feature")` where the product is used, and `personSignedIn(uid, getToken)` when a real account is signed in.
4. **Admin page.** `<RealPeopleFunnel getToken={…} accent="…" />`. With the [admin kit](admin-kit.md), pass its parts as `ui={{ open, Section, Rows, Facts, DayBars }}` (kept in a `useMemo`) and every number opens the visits it counts.
5. **Privacy.** Say in the privacy policy that visits are counted this way. When an account is deleted, call `people.forget(uid)` on the server and `forgetPerson()` in the browser. If signing out clears the browser's storage, keep `PERSON_KEY`.

To change the kit, change it here, run `npm test`, then run `install.mjs` again on each app; it remembers the earlier choices. `--check` says whether an app's copy is current.

A change to the steps means a new schema version (`real-people-funnel/2`). Hangar names any product whose report it can't read instead of showing wrong numbers.
