# Hangar mobile verification

## Local checks

Run these commands from the checkout with Node 22 and the installed dependencies.

```sh
node_modules/.bin/tsc --noEmit --incremental false
node --experimental-strip-types --test scripts/mobile*.test.mjs scripts/products.test.mjs scripts/islands.test.mjs
node relay/build.mjs --preview
```

The preview build writes the standalone browser client to `var/relay-preview/web` and the branded files to `var/relay-preview/branded`. It leaves `public/go` and the running relay distribution alone. A static copy can show setup. A paired preview requires a separate loopback broker and temporary host, isolated from actual device storage. Use synthetic activity and disabled writes. Keep the broker’s exact origin checks. Never serve the checkout, catalog, device state or local endpoints from the static site.

## What to verify

- Compare desktop Products with both phone views at 390 and 320 CSS pixels. Check both themes, the focus indicator, search by repo and domain, empty results, cards, related sessions, Back and touch targets. Scroll to load all artwork.
- The phone includes quiet products in All so the entire catalog is searchable. Focus is read-only. Needs you includes desktop attention signals and work awaiting review. Opening a product exposes linked work and site campaigns.
- Check Codex, Claude and Antigravity filters. Review a synthetic handoff and check that starting work still requires a separate approval. Verify campaign outcomes, Connect settings, pairing and reconnect. Keep notifications off.
- The host resolves site icons and World logos and sends bounded WebP thumbnails inside the existing private portfolio response. The branded page and broker must permit data images in their image policies. The client needs no remote art origin. Keep the host, client and image policy in sync on release.

## Local verification on 2026-12-21

The scoped Next preview used the mobile page and a snapshot from the portfolio handler with the network gate stubbed. The standalone branded client used a temporary encrypted loopback relay. Both used synthetic activity. Chrome showed 41 decoded images and 15 matching desktop fallbacks across 56 products. The desktop component retained the 38 active and 18 quiet split. The sealed sample was about 142 KB. Type checking and 49 focused tests passed.

The production console, hosted site and device pairings were left in place. Physical iPhone Safari, Home Screen install and push delivery remain unverified. No real handoff or alert was sent.

## The full app: walkthroughs with made-up data

None of these touch the running Hangar, its phones, its agents or the internet. `PLAYWRIGHT` points at any installed copy of Playwright, because it is not a dependency here.

| Command | What it proves |
|---|---|
| `node scripts/mobile-demo.mjs` | Prints an address where you can use the app by hand against a pretend Mac |
| `node scripts/mobile-shots.mjs light` (or `dark`, `small`) | Home, reply, stop, new task, projects, push, chat, make, library and Mac at 390 and 320 pixels |
| `node --experimental-strip-types scripts/mobile-signin-shots.mjs chromium` (or `webkit`) | Install screen, Google sign-in, a refused account, reopening, unlinking, on the real `/go` page and security policy |

Do not start a second full Hangar to test the phone. Its startup runs the Video Forge loop, which can start models, and reopens the Tailscale gate.

## Google sign-in

1. Create a Google OAuth web client with the redirect address `https://hangar.humanquest.net/go`.
2. Run `node --experimental-strip-types relay/sign-in.mjs <client id> <email>` in the Hangar checkout and restart Hangar.
3. Set the printed value as `HANGAR_LINK` on the website and deploy it.

The Mac checks the account itself, so the website cannot let anyone in. A sign-in only works on the phone that asked for it.

## Local verification on 2026-12-26

All walkthroughs passed in Chromium, and sign-in also passed in WebKit. Read-only operations, picture delivery, upload and one chat ran against real local data. Not yet checked: a physical iPhone, sign-in inside an installed iOS app, a real agent task, push or service change from the phone, and real image, voice or video making.
