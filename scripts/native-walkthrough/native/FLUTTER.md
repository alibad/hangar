# Hangar tours in the Flutter apps

Each build uses its normal `lib/main.dart`, app router and controls. The local build flag enables the Flutter semantics tree. The guide loads only on loopback after a walkthrough request or during an active tour in that tab. Closing the player leaves the app open.

## Local build and verification

On this Mac run the following from this directory. The static roots in `launches` point at Hangar's private runtime. Build or verify individual apps by listing only the desired IDs.

```sh
RUN=$(node -p "require('node:path').resolve(require('./launches/early.json').static,'../..')")
bash build-flutter.sh stack inversion early scribe doit
node launch.cjs "$RUN" stack inversion early scribe doit
node verify.cjs "$RUN" stack inversion early scribe doit
```

The builder uses the installed Flutter SDK and runs one release build at a time. Early Set reuses its 3D assets from the app's own site build. Doit requires Firebase CLI and Java 21. Its local package includes the Firebase browser modules matching the installed FlutterFire SDK so the emulator is configured before session restoration. Keep the ports reserved for these local apps.

The verification script uses a short audio clock for the live interaction tests. Narration production and video rendering are separate steps. Each successful overview writes the before and after images for each chapter. Check `media/<id>/verified-{0,1,2}.json` for the completed routes.

## What persists

- **Stack Quest** starts at System design for a new learner. Browser storage retains course choice and progress. The tour opens a lesson preview without submitting answers. Native store purchases are unavailable on web.
- **Inversion Quest** creates a local profile on a first visit and saves training data under its own origin. Cloud sync, native voice, native notifications and app shortcuts are unavailable in this build. The tour opens skills, training, progress and coaching screens without starting a camera session.
- **Early Set** uses the app's existing schedule and training log. The preview, planning and review actions do not start or save a workout.
- **Scribe Quest** uses its normal local workspace and browser storage. No recording, template insertion or upload is initiated. A blank draft is not saved. Typing starts the app's regular autosave.
- **Doit Quest** signs in anonymously against the local `demo-doit-hangar` project. Auth runs on port 19099 and Firestore on 18082 using the app's security rules. Emulator data is temporary. Work drafts and the calendar remain unsubmitted. The production API and connected integrations are disabled.

No app data needs clearing to replay a guide. Interrupting puts the viewer in control. Rejoining opens a separate tab so an in-progress draft can stay open.
