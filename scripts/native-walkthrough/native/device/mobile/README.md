# Running mobile walkthroughs on this Mac

From Hangar, use **Tours → Mobile apps**, or [open the mobile library](http://127.0.0.1:3370/?mobile=1). Choose a platform, choose the overview or a role and press Play. The first launch can take a minute. The Android window belongs to Hangar_Mobile_Tours. If Device Hub shows another device, select **Hangar • Mobile Tours**.

## Taking over

1. Touch the app to pause narration. Your tap still reaches the app. Use the app normally, including switching screens and editing fields.
2. Tap **Resume**. The guide returns to the interrupted chapter. In Flutter, a separate navigator in the running app keeps the screen you were using mounted. The guide can reopen the view it needs without closing your editor. Handstand Quest remembers the selected native tab.
3. Tap **My screen** in Flutter, or **Return** at the end of Handstand Quest, to go back to your work. Closing a resumed guide also returns to the saved screen. Closing during a takeover leaves the current screen open.

This protects in-session navigation. The regular app data is shared between screens. A change you save can affect the rest of the app. Use sample data and save any work before launching another tour. A new launch restarts the selected development app.

## Scope

* Stack Quest, Scribe Quest, Inversion Quest, Early Set, Doit Quest, Yoga Quest and Leela Quest run their own Flutter widget trees in arm64 debug hosts. The local entry point wraps the app, uses its accessibility tree to find and invoke controls, and plays narration through AVAudioPlayer or AAudio. Only the test entry points load the overlay.
* Leela opens the native board on a sample journey. Yoga skips onboarding on this install. Doit uses the demo-doit-hangar Auth and Firestore emulators and starts on Execute each time. Handstand Quest uses the Swift practice fixture and the Kotlin timer app. The iOS and Android chapters reflect their different features.
* The launcher targets one dedicated iOS simulator and one named Android emulator. It cannot install a release or change a connected phone. English and Arabic are narration and control options. The app's own interface can be in a different language.

## Local checks

Run these from this directory on the configured Mac. The runtime holds the local debug hosts, build outputs, audio, logs and simulator ID. Tests restart the selected simulator apps.

```sh
RUN=$(cat ../../../../../var/native-tour-root)
bash ../../../start.sh --service
node verify.cjs "$RUN"
bash batch.sh "$RUN" android stack early inversion scribe yoga leela doit handstand
python3 checkpoint.py "$RUN" early handstand
bash ios-check.sh "$RUN" stack inversion scribe yoga leela doit
node launch-check.cjs ios stack/1/en
node launch-check.cjs android stack/2/ar
```

The UI test intercepts launch requests and checks both languages across the catalog. The launch test goes through the running service. The device tests perform actual taps and save screenshots. Do not run multiple drivers on the same device at once.

### Check every persona

Run on the dedicated test installs only. These tests create sample notes, edit local preferences and use the in-app timer volume control. They do not modify system volume. Close other drivers on the same virtual device first. The iOS runner uses XCTest and Ruby's xcodeproj gem. The Android runner uses adb on the named Hangar emulator. The tap coordinates assume the configured 402 × 874 pt simulator and 1080 × 2400 emulator.

```sh
bash test-roles.sh "$RUN" android
bash test-roles.sh "$RUN" ios
python3 verify_role.py "$RUN"
# Repeat one role or both roles for an app
bash test-roles.sh "$RUN" ios scribe1 doit
# Interrupt both chapters and return to two different drafts
bash test-roles.sh "$RUN" android double-draft
```

Each English role test opens the installed app, interrupts playback, moves to another view, makes a change and resumes. It checks the run ID, chapter, playback position, completion and return state. Inspect the changed and returned screenshots in `$RUN/personas/<platform>-<app>-<role>/` for the exact text, selected control or board square. Check the completed screenshot for the intended destination. The separate catalog test covers the launch controls in both languages.

## Rebuild a local guide

Keep the matching SDK, native plugin registrations, app assets and debug host builds installed. These scripts use prebuilt local debug hosts and the existing private runtime. If native dependencies change, refresh the host from that app before repackaging. The Doit Android and Handstand Android hosts are separate local build trees under the runtime to keep build-tool changes out of release projects. The Doit simulator host uses the same Flutter engine version as the Early Set simulator host.

```sh
python3 prepare.py "$RUN" stack
python3 mobile.py "$RUN" stack
bash audio.sh "$RUN/mobile"
bash compile.sh "$RUN" stack
bash refresh.sh "$RUN" stack
```

When an app gains native plugins, build new debug hosts from its `tool/hangar/main.dart` and delete `$RUN/mobile/<key>/Runner.app` before `refresh.sh`, which otherwise keeps the old iOS host.

Early Set has six chapters and three roles. The others have four chapters and two roles.

Use the key for the target app. Recompile Doit for Android with `PLATFORM=android-arm64 bash compile.sh "$RUN" doit` before refresh. The separate Swift build uses `device/relink.sh` from the native directory. The Kotlin build uses `build-handstand.sh` after syncing the edited sources to its private host. Narration is prepared locally through the configured Narrate studio. No hosted workflow or store signing is involved.
