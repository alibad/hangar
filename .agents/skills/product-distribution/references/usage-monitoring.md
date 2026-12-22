# Usage monitoring and feedback

Start with the product's existing event registry, admin console and feedback
inbox. Map the useful action people came to do, whether they return to do it,
and the places where they can report friction. Keep the definitions specific to
the app. `product-monitoring.json` in the portfolio folder (`docs/portfolio-data.md`) records the existing admin links and
alert paths checked in source.

1. Use the `lifecycle-email` skill for the product event taxonomy and Google
   Group alerts. Use the `admin-console` skill for the product's authenticated
   monitoring pages. Hangar should link to those pages for detail. Use product
   event data for usage counts and mark missing data separately from a real zero.
2. Check the app's recorded events before adding new ones. For Stack Quest,
   recent practice starts, completions and completion on multiple days come from
   Firestore. GA4 can add trends across web and app once its streams and read
   connection are verified. Compare cohorts only when the events establish the
   connection.
3. Use the project’s team notifications for milestones and actionable failures.
   Record alert delivery separately when troubleshooting it. Keep customer
   onboarding and campaign emails in their own workflows.
4. Read feedback alongside usage. Inspect the reported surface, version and
   workflow. Verify the report, record a proposed change, and link it to the
   release that fixes it. Keep customer contact details and private attachments
   inside the original support system.
