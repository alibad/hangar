# Local business app tours

The eight entries use their normal Next.js applications. Launch manifests select development servers on loopback. The client loads the shared player only for an explicit walkthrough or its existing tab session.

- AutoBounds, Hypotheses, MaterialSurf and SaaSassin share an ephemeral Firebase project named `demo-hangar`. The launcher starts Auth on 9598, Firestore on 9498, and its hub on 9497. It requires the Firebase CLI and Java 21 or newer. The scripts wait for the local seed data before serving requests. Authenticated products create disposable emulator identities through standard sign-up. SaaSassin and Hypotheses verify ID tokens and issue their own development-only session cookies. MaterialSurf uses its built-in taxonomy plus three fictional floor tiles. Never deploy these emulator rules.
- Yalla uses the supported local school preview. A two-page handout and two original lessons are generated in the private runtime directory on first launch. Its journal and edits remain in this separate local school.
- Common Mystery uses the app’s own studio preview on loopback with Supabase disabled. Treat design assets and screen captures as private.
- StoneCal computes signed-out estimates in the calculator. Human Quest MCP runs the product’s live proof against its in-memory DoneOS sandbox with cloud blob storage disabled.

To refresh one walkthrough, use the native folder and run `node verify.cjs "$RUN" material`, substituting the slug. The command opens Chrome with muted audio and checks all three tours. Media goes to the private runtime directory. Use `ROLES=0` for an overview-only capture. Chrome may need a warm retry during a large rebuild.
