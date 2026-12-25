# Live tours in Hangar

Open [Tours](http://127.0.0.1:3370/) from the Hangar header or [Products](http://127.0.0.1:8003/#products). Expand a product for its direct link. Open [System Designer](http://127.0.0.1:3370/open/system), choose a role and press **Play live**. The first launch may take a minute while the local app compiles.

## Take over and come back

The guide runs in the app itself. Click a control, type, touch or scroll to take over. **Rejoin** restarts the current chapter in a new browser tab. Leave the original tab open to keep in-progress edits. Both tabs still use the app's normal storage. A saved change in one tab may affect the other. **Resume** reloads the current chapter in the same tab and may discard unsaved edits. **Reset tour** clears the selected tour checkpoint and returns to the start. The pause button stops playback in place. Closing the guide leaves the app open.

The guide keeps the active session in sessionStorage, stores preferences and a chapter checkpoint per app and role locally, and saves feedback in the browser until exported. It does not back up the app's data. Use sample accounts and avoid entering private information during a presentation.

English and Arabic narration use Ali’s local Narrate profile. Captions, chapters, full screen, minimized controls, film playback and downloads are available in the player. The app's own language settings are independent. The five motion recordings cover System Designer, Stack Quest, Early Set, Scribe Quest and Calendar Clarity. Other films cut between captured app states. Live mode drives real pages and controls in all cases.

## From another computer

A computer paired with this one over Tailscale plays the browser tours and films too, from its own Hangar and at the same addresses. Hangar carries the library and each app's port across. See [App tours from another machine](../../docs/connected-workspace.md#app-tours-from-another-machine).

An app whose page calls other local ports, such as a Firebase emulator or a local API, needs them listed in its launch file: `"ports": [19099, 18082]`. The broker answers `/ports.json` with every app's ports, and no other port is carried.

## Coverage on this Mac

The active walkthrough inventory includes 35 apps, 106 browser tours and 142 chapters. Each overview includes all of the app's chapters. Roles open shorter paths through relevant chapters. RTS AI Play is grouped under RTS AI. Cold Club, Queens Gymnastics and Sugar Rush QA were paused in the rollout list. Walkthrough Studio is outside the list.

These are local application builds. Five use the real Flutter web entry point. Calendar Clarity runs the current extension popup from `ccc/dist-tour` with sample data in memory that resets on reload; rebuild it with `npm run preview:tour` in `ccc`. Practice covers the creator and browser setup pages. The Leela board respects sign-in for gated actions. Some products use emulators, sample records, offline workspaces or local preview modes. For app-specific details see [Flutter](native/FLUTTER.md) and [business app setup](native/setup/README.md).

## Mobile apps

Open [Mobile apps](http://127.0.0.1:3370/?mobile=1) in the Hangar tour library. Stack Quest, Scribe Quest, Doit Quest, Handstand Quest, Yoga Quest, Inversion Quest, Leela Quest and Early Set each have an overview and two role tours on iPhone and Android. These run inside the installed development apps on dedicated virtual devices. Choose a platform, choose a role and press Play. Touch any app control to take over. Resume continues the current chapter and keeps your screen available. Choose **My screen** to return to your edits, or **Return** after a Handstand Quest tour. Close the guide to use the app without narration. A new launch restarts the selected development app. Use sample data and save any edits first.

## Start and check locally

Hangar starts the broker when its local var/native-tour-root file points to the prepared runtime. The broker binds to 127.0.0.1 on port 3370. Launch manifests use this Mac's checkouts and private builds. The script is also available directly from the Hangar repository.

```sh
bash scripts/native-walkthrough/start.sh --service
RUN="$(cat var/native-tour-root)"
cd scripts/native-walkthrough/native
node --check server.cjs
node --check launch.cjs
node verify-links.cjs
node verify-recovery.cjs
python3 audit.py "$RUN" --fast
```

The fast check compares the live catalog, scripts, per-role reports and media. Omit --fast to probe the media streams. To rebuild and exercise a changed tour, replace system below with its key from apps.json. The browser tests use installed Chrome and local Playwright. Run batches in small groups on this Mac.

```sh
node package.cjs
node verify.cjs "$RUN" system
node live.cjs "$RUN" system
```

The verifier advances a short audio clock to check the full control sequence. The live test uses the authored audio, checks takeover and rejoin, and requests an Arabic film and a download. For script changes use speech.py with the runtime path to generate missing clips, record.cjs with the runtime and app key for motion capture, then films.py with the runtime path. Keep recordings and the personal voice assets in the private runtime. Tests do not establish listening approval.

See [mobile setup and verification](native/device/mobile/README.md) for the dedicated simulator and emulator, the eight mobile app builds and the takeover checks.

## Film an app that shows its owner's data

Add `native/samples/<id>.cjs`. It gets the browser page before anything loads, and answers the app's requests with a made-up set. `verify.cjs` and `record.cjs` use it, so neither the pictures nor the film show real numbers or people. `samples/hangar.cjs` is an example.

## Open a film with a story

An overview film can start with a drawn scene that sets up the problem, and end with one that says where to begin. Add `"opening"` and `"closing"`, each with a `label` and a `say`, to the app's guide, and draw them in `native/openings/<id>.html`; `openings/system.html` is an example. The live tour does not show them, so its first chapter still has to say what the app is.

```sh
python3 speech.py "$RUN"
node opening.cjs "$RUN" system
python3 films.py "$RUN"
```

`opening.cjs` also saves a frame of the English opening as the overview's poster. The page picks the moment in `still(marks)`. Use `--poster` to save the poster without drawing the clips again.

## Show the tours in an app's own admin

`publish.cjs` copies an app's films, captions, narration and, for a static build, the guided app copy to a private Vercel Blob store. An app's admin reads them from there through a route that checks for an admin on every request. Each app has one folder, named by its key in apps.json, with a `manifest.json` that lists its tours. A new recording appears in the admin once it is published. The app itself is not changed or deployed.

An app with no admin page of its own can play its live tour on another site. `node copy.cjs <id>` makes a copy of the tour's pages that needs no server, from a built website or a Next.js source folder, as the app's launch file says under `copy` (the options are listed at the top of the script). The copy only looks around: it refuses anything but a read, never contacts the product, and opens outside links in a new tab. Run it before `publish.cjs`, which sends the copy with the films.

```sh
cd scripts/native-walkthrough/native
node publish.cjs --dry-run system
node publish.cjs system
```

Set it up once on the computer that records. Create a private store and a Vercel project with nothing else in it, and connect the two for development only. Then link `var/walkthrough-store` to that project and run `npm i @vercel/blob` there. The script asks the Vercel login for a short-lived credential each time and saves none.

An app can keep its files in its own Firebase bucket instead. Set `"firebase": "<bucket name>"` in its launch file, and the script writes to `walkthroughs/<id>/` there with a short-lived token from the `gcloud` login. It needs no Vercel login. Before the first publish, deploy storage rules that let only the app's admins read `walkthroughs/` and let nobody write. The script makes no public link and no download token.

A static build plays inside the admin page. The player finds its files through `window.hqTour`, which the published page sets. A web app can play its tour in the app itself: set `"inApp": true` in its launch file, and the script publishes the player as `tour.js`. The app loads that file from its admin route when a tour is open, so only an admin can start one. Use it only when the tour changes nothing in the account that is signed in. Any other app gets its films there, and its live tour keeps opening on the computer that runs it. Publish only recordings made with sample data.
