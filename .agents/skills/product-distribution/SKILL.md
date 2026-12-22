---
name: product-distribution
description: Run Hangar's app distribution workflow. Use for a launch, ongoing marketing, web and app store acquisition, campaign measurement, activation and repeat use, customer feedback, or weekly portfolio review.
---

# Product distribution

Open **Products → Portfolio plan** to review your current Focus list, saved campaign status, proposed experiments, and focused map projects without a product entry. Open the campaign or the distribution workspace for the chosen product. In **Products → Distribution**, search by app name, domain or known alias to find more apps. The app's public surfaces, audience, first useful action and planned experiment come from `product-distribution.json` in the portfolio folder (`docs/portfolio-data.md`). The board combines the saved SEO assessment, product usage and mapped feedback inboxes. Prefer observed source data when a plan and a provider report differ.

Read the latest World priorities before choosing what to ship. **Pick priorities**
sets Focus or Parked on the linked map projects and saves choices for products
without a map link. Confirmed app, site and supporting surfaces are grouped in
`product-groups.json` in the portfolio folder (`docs/portfolio-data.md`). Work from Focus first and leave
Parked products out of new outreach until Ali brings them back. Treat unmarked
or mixed priorities as undecided and keep any unapproved outreach as a draft.

For Instagram Reels, open **Products → Instagram** and follow the
[Instagram studio guide](../../../docs/instagram-studio.md). Use Calendar for
the whole portfolio and Studio for the actual video, caption and proposed time.
Inspect the public link and check the media against the shot plan. Draft dates
and suggested handles do not establish a reservation or publication. Schedule
only a specifically approved batch for the verified account. Reconcile each
receipt in Results before recording a post as live or retrying a submission.
The local daily job prepares private drafts and checks outcomes only.

Start audience discovery in **Reach**. Inspect the real Reddit source, its age,
fit and community context before preparing a channel-specific local draft.
Research snapshots are not new leads and do not imply permission to DM. Use
**Tools → Channel connections** to verify Postiz Instagram accounts, existing
Meta WhatsApp Business numbers, or a Syften stored-match feed. Map a returned
account to the selected product. No outbound operation is enabled in the Reach
review workspace. See [the connection and verification guide](../../../docs/distribution-reach.md)
for provider requirements and local checks. Do not infer that a token is
connected merely because a credential field has been filled.

For Inner Quest and System Designer, start with existing users who have agreed
to give feedback. Open **Users** for the read-only profile and follow the
original report or conversation for the scope of any follow-up. A resolution
notification is scoped to that report. Use **Reach** for the invitation draft,
and log consenting Values Wheel volunteers and observations in the same view.
Use **Events** for mapped app milestones. Journal entries and other private
content stay in Inner Quest.

Use **Overview → Outreach drafts** to save an audience, channel, destination,
message, and outcome. Review the exact copy before enabling handoff. For the
Stack Quest access update, review the masked signup cohort and check earlier
TestFlight contact. Prepare one addressed draft, then record the send after it
happens. For a separate Buffer workflow, save approved copy to Buffer Ideas. Connect
Buffer under **Tools** with a key from Buffer's API settings. Add media, pick
the brand's channels and schedule in Buffer. Record measured reach in Hangar.
Use **Reach** to review search traffic and the public path to the app.
Log audience replies and label those that show the intended outcome. Review any
generated change proposal against the original feedback before opening an issue.
The weekly decision and feedback record are saved in Hangar. Reopen unused drafts
for edits and create a new campaign when changing copy after outreach.

Use **Usage & feedback** to see what people did and the reports that can explain
where they got stuck. Stack Quest reads its existing Firestore practice events.
Google Analytics has a separate read-only connection. Follow **Admin monitoring**
to the product’s existing console for detail. The `lifecycle-email` skill defines
typed usage events and routes selected milestones to the project’s Google Group.
The `admin-console` skill shows how to reuse product admin views. See
[usage monitoring](references/usage-monitoring.md).

1. **Choose the audience and the test.** Write one audience, one recent problem they actually experience, one promise, one channel and the action that would earn another round. Recruit directly while the audience or promise is still uncertain.
2. **Verify the public path.** Check the live landing page, store availability by country and web app where applicable. Follow a new visitor through the install or open button and one useful action. Use the sibling [Product SEO skill](../product-seo/SKILL.md) for technical discovery and search visibility.
3. **Use a campaign link.** Tag the website URL with the source, medium and campaign. Use native store campaign mechanisms for store attribution where configured. Track website visitors, store conversions and app activity in their own sources. Use a common cohort only when verified attribution connects the data.
4. **Measure activation and return.** Pick a meaningful in-app action and a repeat window before sharing. Record the time window, measurement source, coverage and denominator. Stack Quest's Firebase read measures accounts starting and completing sessions and completing on distinct UTC days during 28 days. It does not establish first-ever activation, day-seven retention, or campaign attribution.
5. **Close the loop.** Make feedback available in the app and on the site. Triage feedback in the mapped inbox, bring reproducible problems into a draft PR with local verification, and follow up where the person requested a reply. Draft social and email content from real evidence. Apply channel-specific consent and review before sending or publishing.

For a weekly review, record one decision per experiment: continue, revise or stop. Include the affected app, audience, evidence, and next action. An unavailable metric stays unavailable. Read [tool choices](references/tools.md) when evaluating an integration or selecting a measurement source.
