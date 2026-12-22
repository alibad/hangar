# Distribution review in Hangar

Open **Products → Distribution → Scribe Quest**. The existing app cards and the Overview, Usage & feedback, Reach and Tools tabs remain the navigation. Overview now begins with sourced audience work. The earlier coaching campaign remains a separate unapproved draft.

In **Reach**, select an actual Reddit discussion, read its fit and caution, and follow **Original thread** to inspect the source. The November 24 research snapshots are older discussions; no original posting date or current buying intent is claimed. The voice-note request is a possible fit. Another maker’s transcription launch is product research, not an outreach target. Skip outreach where appropriate.

Prepare a Reddit reply, Instagram caption or requested WhatsApp response. Each local draft retains its exact source and channel. Instagram and WhatsApp drafts can attach the existing Scribe Quest coaching or meeting walkthrough. The coaching-caption action produces copy for a coaching audience. Preview is editorial: it does not simulate delivery, recipients or engagement. Unsaved text and media choices are recovered in the same browser session. Saved drafts persist on this machine with optimistic revision checks.

## Connect real accounts

In **Tools → Channel connections**, enter credentials privately. No credentials are returned to the browser, saved in browser storage, or included in Git. Hangar stores them in its private, mode-600 `distribution-reach.sqlite` database beside its other local data. Disconnect removes the local credential and mapping; it does not revoke the provider’s token.

- **Instagram via Postiz cloud:** connect the professional account in Postiz, then enter its API key in Hangar. Verification calls only `GET https://api.postiz.com/public/v1/integrations`. Select a returned, available Instagram account for this product. Empty lists and disabled integrations are shown explicitly. No post is created and no video is uploaded. [Postiz API](https://docs.postiz.com/public-api/integrations/list).
- **WhatsApp Business:** use an existing WhatsApp Business Account ID and Meta token with account-management access. Hangar reads `GET https://graph.facebook.com/v25.0/{WABA}/phone_numbers` and offers the returned numbers. Selecting one creates a real inbound click-to-chat URL for review. This does not register or migrate a number, subscribe a webhook, read a conversation history, or connect an inbox. Outbound messaging remains unavailable. [Meta SDK account edge](https://github.com/facebook/facebook-nodejs-business-sdk/blob/main/src/objects/whats-app-business-account.js).
- **Reddit via Syften:** API access and configured community filters are required. The read operation `POST https://syften.com/api/0.1/items/get` imports at most 20 stored matches filtered for `site:reddit.com offline transcri*`. This is not a live search of all Reddit. The response is allowlisted to Reddit thread URLs and deduplicated, and incoming matches remain unreviewed. Refresh is manual. Direct public Reddit JSON was blocked from this Mac; no bypass or false live status is used. [Syften API](https://syften.com/documentation).

Accounts are not connected until their credentials pass a real provider check. A failed recheck removes their usable status; the last successful verification date stays visible. Provider subscriptions and any required Meta/Instagram setup are owner-controlled. No signup or purchase happens in Hangar.

## Verify locally

Run `node --test scripts/distribution-reach.test.mjs` for persistence, stale writes, credential isolation, provider contract parsing, URL filtering and loopback access. Run `node scripts/check-distribution-reach.mjs http://127.0.0.1:8003` against the running console to confirm the sources and that publish, send, schedule, upload and registration commands are rejected without changing state. Build with `npm run build`; no GitHub Actions workflow is required.

The new Reach API contains no outbound publishing or messaging operation. Existing campaign and Buffer functionality is separate and unchanged. No campaign was approved, no remote draft created, and no post, message, issue or email sent while demonstrating this flow.
