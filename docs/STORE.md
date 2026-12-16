# Hearth & Crown mobile release

**Ready for native build testing.** The game can be packaged locally for iPhone, iPad and Android. No signed binary, device test, account status, store approval or release date follows from this check.

## Reproduce the packaging check

Use Node 24 or later and npm on Linux or macOS. Run `npm ci` once in a clean checkout. With the locked dependencies installed, the following checks use local files.

```bash
node scripts/mobile-preflight.mjs
node scripts/mobile-preflight.mjs --smoke
```

The [preflight](../scripts/mobile-preflight.mjs) copies the build inputs and installed dependencies to a fresh temporary directory. Capacitor can rewrite plugin `Package.swift` files during sync, so the copy has its own dependencies. It runs the production TypeScript and Vite build, adds both platforms, sets the generated display versions from `package.json`, runs Capacitor sync and compares every web file with both copies byte for byte. It prints a SHA-256 digest of the sorted paths, lengths and contents. It checks the application ID, local web directory, plugin registrations, device families and SDK settings.

Add `--keep` to retain the temporary project at the printed path for inspection. Keep its `node_modules` with it because Swift Package Manager and Gradle reference local dependencies. The default run removes its temporary directory. The check generates fresh templates even if there are existing native projects in the checkout. Review any hand edits to those projects separately.

The optional [smoke test](../scripts/mobile-smoke.mjs) needs local Chrome or Chromium. Set `CHROME_PATH` if necessary. Each test starts in a fresh browser context with cache disabled and the browser offline. It intercepts requests, serves files from the generated project and fails on a missing or external HTTP resource. It loads the platform's Capacitor JavaScript bridge and simulates native responses. Both platforms use a Chromium HTTPS origin in this test. Actual WebView URL handling, native code, physical vibration, GPU performance and OS behavior remain unverified.

### Evidence from the initial sprint build

On 16 December 2026, the isolated Linux check of `f7c04ab` used Node 24.22.3, Capacitor 9.1.1, App 9.0.2 and Haptics 9.0.0. Each project contained all **399 web files, 45,107,542 bytes**. This measures the web payload before native compilation and compression. Later revisions should record their own digest and file count.

| Generated project | Settings found | Offline Chromium checks |
| --- | --- | --- |
| iOS and iPadOS | Swift Package Manager, deployment target 16.0, device families 1 and 2, both landscape orientations, all four iPad orientations | 390 × 844 in 2D and 1024 × 768 in 3D |
| Android | Minimum API 26, target and compile API 37, Java 21, no orientation lock | 412 × 915 in 3D and 960 × 600 in 2D |

All four sessions opened the bundled privacy policy, requested haptics through Settings, started seed 1739, saved on a simulated pause, resumed, reloaded and continued the same realm. Android Back returned through the privacy screens and requested minimization at the title. The build reported large JavaScript chunks and three CSS references resolved at runtime. The check found the three images in both projects.

The Linux environment lacked Xcode, the Android SDK, a Java compiler and physical devices. The Capacitor message about syncing Gradle during project creation does not establish that a Gradle build ran.

## Prepare the native projects

1. Confirm the seller, signing team and availability of the proposed identifier `com.hearthandcrown.game` with the owner. Set the chosen ID in [capacitor.config.ts](../capacitor.config.ts) before creating permanent projects. Keep `webDir` set to `dist` and omit `server.url`. [The native code path](../src/platform.ts) skips service worker registration. The web edition downloads its offline cache separately.
2. For first creation in a clean release checkout with the dependencies installed, run the commands below. Preserve existing projects and their settings. On subsequent builds use `npm run native:sync` and review the native changes.

```bash
npm run build
npx --no-install cap add ios
npx --no-install cap add android
npx --no-install cap sync
```

3. The raw templates start at version `1.0`, build 1. Match Xcode's marketing version and Android's `versionName` to the game's displayed version. Set a fresh Xcode build number and increasing Android `versionCode` for each upload. The preflight adjusts display versions only in its disposable projects.
4. Replace the default launcher and launch-screen assets before distribution. The existing `public/assets/img/app_icon.webp` source is 1254 × 1254. Prepare an opaque 1024 × 1024 [Xcode app icon](https://developer.apple.com/help/app-store-connect/manage-app-information/add-an-app-icon/), Android adaptive icons and platform launch screens. Check the crop on each device. The preflight leaves artwork unchanged.

### Apple build and review

- Confirm [Apple Developer Program enrollment](https://developer.apple.com/programs/enroll/), agreements and team permissions. Membership is USD 99 per year before regional differences or waivers. Verify the legal seller name and organization details.
- On a Mac use a compatible Xcode release and resolve the local Swift packages. [Apple's upload requirements](https://developer.apple.com/support/upcoming-requirements/) list Xcode 26 or later with iOS and iPadOS 26 SDKs or later. Recheck those minimums and the installed Capacitor toolchain before building. The deployment target determines the oldest OS that can run the game.
- Open `ios/App/App.xcodeproj` with `npx --no-install cap open ios`. Confirm the App target includes iPhone and iPad, orientation support, version and signing team. Build for both simulators and then physical hardware. For an unsigned simulator compilation on a Mac, run the following from the release checkout.

```bash
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

- For authorized distribution, archive the App scheme for a generic iOS device, validate the archive in Organizer and use [TestFlight](https://developer.apple.com/testflight/) before App Review. The first external testing build requires review. Supply a working support URL and reviewer contact. Explain how to start a realm offline, use both views, resume and access privacy information. Check [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) 1.5, 2.3.3, 2.5.2, 4.2 and 5.1.1.

### Google Play build and review

- Confirm [Play Console registration](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en), account type, identity and device verification. Registration costs USD 25 once. For [personal accounts created after 13 November 2023](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en), at least 12 testers must remain opted into a closed test continuously for the preceding 14 days before applying for production access. A new test cannot complete in a seven-day sprint.
- Use Android Studio with a JDK supporting Java 21 and SDK platform 37. Verify [Play's target API policy](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) before uploading. The published requirement for new phone and tablet apps and updates from 31 August 2026 is API 36 or higher. Check the final bundle's target and merged manifest.
- Open `android/` using `npx --no-install cap open android`. In that directory run `./gradlew :app:assembleDebug :app:lintDebug` after configuring the SDK. Inspect the build and lint results. Install the debug APK for early hardware testing. Repeat the tests on an optimized release candidate.
- For authorized distribution, use [Play App Signing and a protected upload key](https://developer.android.com/studio/publish/app-signing). Keep credentials and keys outside the repository. Generate a signed [Android App Bundle](https://developer.android.com/guide/app-bundle) in Android Studio or use `./gradlew :app:bundleRelease` with release signing configured. Verify the signer and bundle under `android/app/build/outputs/bundle/release/` before internal testing, then run the required closed test if applicable.

## Privacy, ratings and listing evidence

- **Trace the release build.** Inventory dependencies and inspect the merged Android manifest, Xcode privacy report and [Apple SDK requirements](https://developer.apple.com/support/third-party-SDK-requirements/). Android declares `INTERNET` and the Haptics plugin declares `VIBRATE`. An Internet permission alone establishes neither collection nor absence of traffic. Test launch, play, save, sharing, support links and recovery with networking enabled as well as in airplane mode.
- **Reconcile storage and sharing.** The game uses local storage for settings, controller preferences, checkpoints, history and recovery and IndexedDB for save coordination. The Hall can retain 12 recent results plus 48 earlier winning maps. Review [Android Auto Backup](https://developer.android.com/identity/data/autobackup) and iOS restoration on the signed builds. The Android template enables backup. A local deletion cannot guarantee removal of backups, exported links or recipients' copies. Council invitations are optional links with a story fragment and reply codes. People and services receiving a copied link can read it. Opening the web destination also contacts its host.
- **Check the policy and forms.** Compare the in-app privacy page to [the public policy](https://heart-and-crown.vercel.app/privacy.html). Verify public access, developer identity, monitored contact, purposes, retention, deletion and third parties. Match the [Google User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en). Answer [Apple App Privacy](https://developer.apple.com/app-store/app-privacy-details/) and [Google Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) separately from observed data flows, including SDKs and any applicable user-initiated sharing exceptions. Offline tests alone cannot substantiate a no-collection declaration.
- **Rate the actual content.** Review first-person and overhead combat, visible injuries and effects, attacks on settlements, story themes, frequency and optional exchanges between players. Complete [Apple's age rating](https://developer.apple.com/help/app-store-connect/manage-app-information/set-an-app-age-rating/) and [Google's IARC questionnaire](https://support.google.com/googleplay/android-developer/answer/9859655?hl=en) and review regional results. Confirm Play's target audience separately. Verify ads, purchases, tracking and account behavior for the submitted version. Follow [Apple's export compliance assessment](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance/) before setting an encryption flag.
- **Capture real gameplay.** Show the town, fleet, first-person view and a decision in the campaign. [Apple's specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) accept 1–10 screenshots per size. Include iPhone and 13-inch iPad sets, for example 1206 × 2622 and 2064 × 2752, and check the current required display slots. [Play's asset guide](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en) calls for a 512 × 512 32-bit PNG icon, 1024 × 500 feature graphic and 2–8 phone screenshots. Aim for three 1080 × 1920 gameplay shots and separate tablet captures. The [browser capture script](../scripts/store-shots.mjs) accelerates play and hides notifications, so use it for composition planning. Capture the final submitted UI on each target.

### Draft listing

**Hearth & Crown** · Games / Strategy · *Medieval kingdom strategy*

> Build a riverside kingdom and lead your armies through four ages.
>
> Choose a site for your harbor, send a barge upriver and decide when to spend the proceeds on a market or a stronger defense. Command from the map or take your general into the field.
>
> Capture rival keeps, complete the Great Cathedral or finish The Flowering. If the clock runs out, prestige decides the crown. Return to a favorite map to beat your best time.

## Hardware tests for the sprint

Record the revision, native build number, device, OS, Android WebView version where applicable, orientation and result. Run on an iPhone, iPad, Android phone and Android tablet. Test both views, portrait and landscape, plus tablet resizing.

| Test | Expected evidence |
| --- | --- |
| Clean installation with networking off before first launch | Title, policy, seed 1739, 2D and 3D maps, music and a saved realm load without a prior web visit. |
| Interruptions | Background briefly, then for 10 seconds. Audio stops, brief returns resume, longer absences stay paused. Force-stop after a checkpoint, reopen and verify the realm and position. |
| Controls | Check cutouts, home and gesture bars, controller reconnect, haptics toggles and screen readers. Android Back dismisses sheets, opens the map menu and minimizes only from the title. |
| Save integrity | Install an update over a previous save. Check Continue, canceled deletion, confirmed deletion, storage pressure and backup restoration. Use disposable test saves. |
| Long session | Run a full unaccelerated campaign, switch views during a busy battle and return from screen lock. Record crashes, memory pressure, thermal slowdown, battery use and audio interruptions. |

Keep the release in testing until these results, signing, listing assets and owner declarations are reviewed. See [QA.md](../QA.md) for complementary browser tests.
