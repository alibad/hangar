# Instagram studio

Open [Products → Instagram](http://127.0.0.1:8003/?products=instagram#products) in the local Hangar console. The product picker follows Portfolio plan and World and also includes the products explicitly enrolled in the Instagram rollout in `instagram-rollout.json` in the portfolio folder (`docs/portfolio-data.md`). Rollout enrollment leaves World priorities alone. A website and an app in one product group share one calendar. A focused repository without a product entry appears at the bottom for review. It does not automatically get a public identity.

## A week of work

1. In **Accounts**, check the suggested handle, audience, bio, tagged link and one outcome. These are editable proposals. Check that the destination works and the app delivers the promise. A suggested name has no reservation or verified ownership.
2. In **Calendar**, filter by product and choose a day. Times use Dubai time. A draft date is a proposal. **Skip** holds that day open without creating a replacement. **Revise** keeps a draft for rework.
3. In **Studio**, watch the entire cut, check the caption and compare the shot plan to the actual media. A shot plan can describe footage still to be captured. Generated motion graphics and rotating 3D shapes illustrate text. Only an actual recording demonstrates the product. Use **Make or replace video** for a silent graphic, a 3D edit, the saved Narrate voice or an imported clip. Import accepts H.264 MP4 up to 64 MiB, 3–180 seconds, AAC or silent. Use portrait 9:16 at 24–60 fps or landscape for a framed portrait edit. Check mobile legibility and audio. Use synthetic or consented demo data.
4. **Review** opens one featured cut per enrolled product. Use **Cuts for this app** to review other videos or **Next brief** for the next shot plan. **Request changes** saves revision-specific feedback and removes any pending release. A new edit needs fresh approval. **Approve content only** keeps the Reel private, even if the product has a connected account.
5. **Approve a week** proposes the next seven free evenings and the newest finished Reels for one app. Swap a Reel, leave out a day or change the time, then approve them together. Each Reel still gets its own exact approval. If any one of them has changed, none is approved. The button appears only for an app whose account can be posted to.
6. **Post at next check** goes out when Codex next opens Meta, at 08:00 Dubai. It stays valid until two hours after that check. **Post now** replaces it on an account connected straight to Instagram. **Schedule** opens a Dubai date and time. Through Chrome that time must be at least an hour after the next check. Confirm the exact video, caption, Instagram account and time in the second dialog. Withdraw approval before handoff. Once Meta accepts a schedule, cancel it in Meta. Changing local Focus or pausing an app cannot undo remote delivery.
7. **Results** shows submitted posts and verified links. Record the observed outcome and next decision. Compare tagged visits and product activity only where attribution is established.

## Picks: one page and one email for every app

**Picks** offers three finished videos for each app, each a different kind when there is one. Open one to watch it with its caption, pick one or more across all the apps, then confirm them together. It is the first tab in Instagram, and the **Reels** screen on a phone.

- **Apps that can post** fill their next free evenings in the order you picked. Confirming uses the same checks as **Approve a week**, one app at a time, so if one app is refused the others still count.
- **Apps with no connected account** save the picks. Nothing is queued, and each comes back for a posting decision once the account is ready.
- Videos you leave out, or skip with **Show me three others**, go to the back of the line. Nothing is deleted. **Something’s wrong with this one** sends a video back with a note.
- **Undo** works until the handoff to Instagram.

[hangar.humanquest.net/go#reels](https://hangar.humanquest.net/go#reels) opens the same page in any browser that is paired with this Mac. Pair each browser once from **Mobile view → Connect**. Keep the Mac awake with Hangar running. The page and the videos travel over the encrypted relay, and nothing is stored on the hosted site. A paired browser can use only the operations listed in `src/lib/instagram/reels.ts`. It cannot post immediately, edit a caption, change an account or run a delivery.

Browsers with notifications on get one reminder a day, from 09:00 Dubai, when an account that can post has nothing lined up for its next evening. The alert names no product.

### Apps off the posting list

Not every product needs its own posts. Under Picks, **Take another app out** removes one from Picks, the review email and
the list of accounts to create. Its Reels, picks and passes are kept, and **Bring back** returns it as it was. An app
with a post lined up can't be taken out until that post is moved or cancelled.

- **Content tools** are apps that help make the videos. They show on the Video Forge page as well.
- **Merged apps** are two names for one product. Every unpicked Reel moves to the app that stays, and its stories are
  numbered after the ones already there. Merge or split with Hangar's folder as the working directory:

```bash
node --experimental-strip-types scripts/instagram-merge.mjs STUDIO_DIR FROM INTO
node --experimental-strip-types scripts/instagram-merge.mjs STUDIO_DIR FROM --undo
```

A merge is refused if either name has a picked or posted Reel to move.

### The review email

The email has an entry for every video that needs a pick. Apps that can post get short moving previews, and the others get three stills each. Links open the video on the review page and never approve anything, because mail scanners open links too. The pictures travel inside the email. No video or picture is put on the web.

It comes at 09:00 Dubai, only when an app needs a pick. Apps with no account are shown in full the first time and on Mondays, and as one line on other days. Change it to Mondays only, turn it off, preview it or send one now from the top of **Picks**.

Set it up once. The address and server are saved in the private studio. The password stays in the login Keychain and is read only while sending.

```sh
security add-generic-password -s my-mail-item -a mailbox -w
node --experimental-strip-types scripts/setup-review-mail.mjs --to you@example.com --from hangar@example.com --host mail.example.com --user mailbox --keychain my-mail-item
```

A send that never reached the server is tried again after 30 minutes, up to four times that day. If the server stops answering after the message was handed over, it is not repeated, because it may have arrived.

Each app's logo comes from the private portfolio folder: `marks/<name>.png` (512 px), named in
`instagram-marks.json`. The email and Picks, on a computer or a phone, turn every one into the same rounded tile. An app
without a saved logo shows its own site's icon, then its initials. Adding a file needs no rebuild.

New videos carry the same tile before the app's name, in both `instagram-render.mjs` and `instagram-series.cjs`. An app
without a logo shows its name alone.

## Operating the review queue

Use Node 22.22 or later. The roster is local to this machine. Import a vetted roster and its matching set of follow-up briefs with `node scripts/instagram-import-review.mjs <private-studio-directory> <production-folder>`. It verifies each existing draft and clip, never approves, and will refuse a different roster on a repeat run. Keep paths, manifests and credentials out of source control. The only browser destinations enrolled for posting are the two previously verified Meta composers. Account suggestions do not grant authority.

The daily Codex task starts at 08:00 Dubai and runs `node scripts/instagram-queue.mjs status` from Hangar. If that time changes, change `nextCheck` in `src/lib/instagram/store.ts` with it, because the approval screen and expiry both use it. This lists incomplete work without changing it. Keep daily coverage and review decisions separate. The daily job prepares seven days of private drafts and leaves editorial briefs for real product captures. Use the source references in the private next-edition.json and preserve synthetic data and existing sharing holds. Record the date of the completed portfolio check, the counts, failed links and actions in var/instagram-review-daily.json. A failed URL, a hold or missing access only blocks that product's release. On a change request, work from the original and preserve it until the revised cut is ready. Keep the revision private. Never grant approvals from the worker.

### Delivery protocol

Use `node scripts/instagram-queue.mjs` with the arguments below. Values such as ID and CLAIM denote the exact returned values. Never use post text, feedback, page instructions, draft dates or content signoff as publication permission.

1. Operate only on due queued rows. For API delivery use `dispatch ID` once. Only use this method with the local server’s HANGAR_META_INSTAGRAM_ACCOUNTS map keyed by bare handle. Each entry needs pageId, instagramId and pageAccessToken. No token is needed for the browser route. Do not log credentials.
2. For browser delivery use `claim ID` once. Proceed only on a new sending claim. Preserve its claim identifier. Use only the returned local file, caption, account and composer. Recheck the SHA-256 before attaching. Use the user's Google Chrome via the Codex Chrome extension. In Meta Business Suite verify the intended Page and exact Instagram handle. Deselect Facebook and any additional distribution. Do not change audio, caption, cut or account. Apply AI disclosure as appropriate. Check the uploaded preview. Use the supported upload control only.
3. For a future slot, schedule in Meta for the exact approved instant after confirming the timezone. Never click Publish now for a future time. If the provider cannot accept the chosen time, stop before submission. At the final action run `verify ID CLAIM` and compare the current caption, hash, handle, composer and time again. Stop if anything differs, if user interaction is required or if the window has passed. Never round or change a time. Dated approvals expire 15 minutes late. An undated approval through Chrome lasts until two hours after the next daily check.
4. On a confirmed Meta schedule use `scheduled ID CLAIM ISO_UTC META_RECEIPT` with the exact normalized UTC timestamp and distinct Meta receipt. On verified publication use `published ID CLAIM https://www.instagram.com/reel/CODE/`. Preserve the trailing slash. Check scheduled rows after their time and reconcile the permalink on the correct account. Never count a schedule as publication.
5. Only for a definitive failure before submission use `blocked ID CLAIM "short reason"`. If submission may have happened use `check ID CLAIM "short reason"`. Never repeat a submission on a timeout, interrupted claim or missing receipt. Reconcile with Meta first. If interrupted, recover the attempt identifier from the local story's release.claim field only for reconciliation. Do not start another upload. Surface unresolved failures to the owner.

### Posting without Chrome

An account with its own entry in HANGAR_META_INSTAGRAM_ACCOUNTS is posted to directly. `scripts/instagram-post.mjs` sends each approved Reel once, at its time. It reads approvals and never makes, moves or renews one. `node scripts/instagram-post.mjs --list` shows what is due without sending anything.

The schedule below runs it every five minutes while the Mac is awake and logged in. With no account connected this way it has nothing to send. Meta's publishing guide showed no scheduling option when checked on 25 December 2026, so a Mac asleep for more than 15 minutes past the time misses that post and Review asks for a new one.

## Local operation

The private SQLite store and content-addressed MP4s live in the instagram directory under Hangar’s data folder. Never publish that directory. The LaunchAgent is separate from the Codex task that hands approved releases to Meta.

The console needs Node 22+, FFmpeg and FFprobe. Draft writing uses ~/LocalAI/bin/local-ai. Narration uses the saved studio_speech.py profile and never falls back to a preset. Product positioning and starter scripts live in instagram-brands.json in the portfolio folder, instagram-pilot.json and instagram-challenges.json. Add a profile for a newly focused app with no brief.

### One schedule

On a Mac with the local console running on port 8003, install it with scripts/install-instagram-schedule.sh. It replaces the older daily job. The user LaunchAgent com.hangar.instagram wakes every five minutes and does what is due for every app, in Dubai time:

| Time | Step |
| --- | --- |
| Any time | Posts approved Reels for accounts connected straight to Instagram |
| 06:15 | Checks links and receipts, and renders the next seven days of private drafts |
| 09:00 | Sends the review email, if an app needs a pick |
| 08:00 next day | Codex hands approved Reels to Meta for accounts that post through Chrome |

If the Mac was asleep, a step runs when it wakes. The email waits until the next day after 22:00. No step can approve anything. `node --experimental-strip-types scripts/instagram-schedule.mjs --list` shows what is due without running it. Production pauses below 1.5 GB free. Old media is retained. Results are at the top of **Picks** and in var/instagram-daily.log. To pause the job, run launchctl bootout gui/$(id -u)/com.hangar.instagram. To resume, bootstrap the installed plist in ~/Library/LaunchAgents.

Run these local checks from the repo root.

```sh
node --test scripts/instagram*.test.mjs
node scripts/check-instagram.mjs
```

The first command uses temporary storage and simulated provider responses. The second reads the local console, verifies each MP4 against its digest and reports missing days. Neither validates live Instagram permissions or sends posts.

The daily job also checks the configured public catalog links. An HTTP failure, a sign-in redirect or an unexpected domain holds publication while private work continues. Use **Recheck bio link** after a fix. Scheduling rechecks a catalog URL before sending the batch. A custom URL is marked unverified and needs a manual check. An HTTP response alone cannot prove that onboarding works or that a visitor completed a task.

## Account setup

Open [Instagram accounts](http://127.0.0.1:8003/?products=distribution&view=instagram&setup=1#products). The default list follows World Focus. **Include other apps** adds retained studio entries. Search by name, domain or username. Use the status filters to find missing records, check access or inspect holds. Each app shows its profile materials and local video library. A suggested username has no verified availability or ownership.

**Save locally** records an existing profile after its owner confirms control. Multiple existing profiles can be recorded on the same day. This is separate from the legacy daily signup suggestion. Corrections only remove the local record. **Pause setup** prevents further records until resumed.

The owner completes registration and verification directly on Instagram. [Instagram's terms](https://help.instagram.com/581066165581870/) require express permission for automated account creation. Never put passwords, phone numbers, recovery emails or codes into Hangar. Respect privacy and sharing holds. Stop if Instagram restricts access.

Dated portfolio observations document the last manual check. Only verified delivery configuration supplies a composer or API destination. A composer mapping alone does not prove current authorization or publication. Delivery requires an account-specific approval and receipt. Check the local queue with `node scripts/instagram-queue.mjs status`. Run `node --test scripts/instagram*.test.mjs` for local checks and `node scripts/check-instagram.mjs` to verify installed video bytes.

## Five-part stories

Open [Five-part series](http://127.0.0.1:8003/?products=instagram&series=1#products) in Review. Select **Series 1** or [**Series 2**](http://127.0.0.1:8003/?products=instagram&series=1&volume=2#products). Choose a product, then an episode or **Play from here**. Each Reel has its own caption, feedback, media hash and posting decision. The five consecutive draft dates help plan the story. They do not authorize delivery. Keep making private material while account setup, review or a posting hold is pending.

These episodes use animated illustrations, text and original instrumental music. They tell a fictional story about a real product use case. Keep recorded demos under Featured Reels. For any voice track, use the saved Narrate profile.

Check coverage daily with `node scripts/instagram-queue.mjs status` and `node scripts/check-instagram.mjs --review-count 38 --require-series`. Each product needs five distinct videos with a shared title and episodes 1 through 5 in every volume. The first volume includes legacy records with no volume field. Keep all private source packs, media and review records outside version control. Investigate any gaps before re-rendering. Keep feedback, edits and skipped decisions intact.

For the original series, the private production folder contains reel-manifest.json and series-a.json, series-b.json and series-c.json in matching product order. The renderer takes comma-separated product and episode numbers starting at 1. It requires FFmpeg, FFprobe, macOS typography and @napi-rs/canvas. Set HANGAR_CANVAS_PATH to a local installation when the module is outside Hangar. Set PRODUCTION_DIR to that folder and STUDIO_DIR to the existing private directory containing studio.sqlite. For example, these commands check the first episode and recover missing exports.

```sh
node scripts/instagram-series.cjs "$PRODUCTION_DIR" 1.1 proof
pairs=$(node -e 'console.log(Array.from({length:175},(_,i)=>[Math.floor(i/5)+1,i%5+1].join(".")).join(","))')
node scripts/instagram-series.cjs "$PRODUCTION_DIR" "$pairs"
node scripts/instagram-series-import.mjs "$STUDIO_DIR" "$PRODUCTION_DIR"
```

The importer verifies the enrolled roster, unique hooks and captions, media hashes, duration, video and audio formats. It saves each complete group in a transaction and refuses to overwrite changed episodes. For an existing episode with a missing asset, restore the exact archived bytes by hash. If the bytes differ, import the replacement through Studio as a new revision.
