# Hearth & Crown mobile release

**The iOS and Android projects are in the repository, with icons, launch screens, store text and screenshots prepared.** Nothing has been signed, run on a device, submitted or approved. Store requirements below were checked against the official pages on 22 December 2026.

What only the owner can do is listed in plain words in the [owner checklist](store/OWNER-CHECKLIST.md). Ready-to-paste text and questionnaire drafts are in [docs/store/](store/).

## Reproduce the packaging check

Use Node 24 or later and npm on Linux or macOS. Run `npm ci` once in a clean checkout. With the locked dependencies installed, the following checks use local files.

```bash
node scripts/mobile-preflight.mjs
node scripts/mobile-preflight.mjs --smoke
```

The [preflight](../scripts/mobile-preflight.mjs) copies the build inputs, the committed `ios/` and `android/` projects and the installed dependencies to a fresh temporary directory (Capacitor can rewrite plugin `Package.swift` files during sync, so the copy has its own dependencies). It runs the production build and `cap sync`, compares every web file with both copies byte for byte and prints a SHA-256 digest. It checks the application ID, versions, privacy manifest, backup rules, plugin registrations, device families and SDK settings. Add `--keep` to retain the temporary project.

The optional [smoke test](../scripts/mobile-smoke.mjs) needs local Chrome or Chromium. Set `CHROME_PATH` if necessary. Each test starts in a fresh browser context with cache disabled and the browser offline. It intercepts requests, serves files from the generated project and fails on a missing or external HTTP resource. It loads the platform's Capacitor JavaScript bridge and simulates native responses. Both platforms use a Chromium HTTPS origin in this test. Actual WebView URL handling, native code, physical vibration, GPU performance and OS behavior remain unverified.

### Latest evidence

On 22 December 2026 (Linux, Node 24.24.0, Capacitor 9.1.1) both shells matched all 447 web files (63,257,877 bytes), and four offline Chromium sessions with a simulated native bridge passed (iOS 390 × 844 2D and 1024 × 768 3D, Android 412 × 915 3D and 960 × 600 2D): title, privacy policy, haptics request, seed 1739, pause, resume and reload. This is not a device or WebView test. That machine had no Xcode or Android SDK; [the native workflow](../.github/workflows/native.yml) is what compiles the projects.

## The native projects

`ios/` (Swift Package Manager, iOS and iPadOS 16+) and `android/` (min API 26, compile and target API 37, Java 21) are committed. The identifier is `com.hearthandcrown.game` in [capacitor.config.ts](../capacitor.config.ts), Xcode and `android/app/build.gradle`. It can be changed only before the first upload, and in all three places.

```bash
npm ci
npm run native:sync      # build the game, set versions, copy it into both projects (Node 24+)
node scripts/native-art.mjs   # only after changing the icon art (needs a local Chrome for one title)
```

- **Versions** come from `package.json`. Android reads it at build time (`versionCode` for 1.2.3 is 10203). `native:sync` writes the marketing version into the Xcode project; commit that change. To upload the same version again set `HC_BUILD_NUMBER` to a higher whole number (for iOS when syncing, for Android when building).
- **Android signing** reads `android/keystore.properties` (ignored by git) with `storeFile` (relative to `android/`, or absolute), `storePassword`, `keyAlias` and `keyPassword`, or the variables `HC_KEYSTORE_FILE`, `HC_KEYSTORE_PASSWORD`, `HC_KEY_ALIAS`, `HC_KEY_PASSWORD`. With neither, release builds are unsigned.
- **iOS signing** is chosen in Xcode (Signing & Capabilities, automatic). No team ID, certificate or profile is committed.
- **Release builds** are minified with R8 using the rules Capacitor ships. Test a signed release build on a device before publishing: CI proves only that it builds.
- **Permissions**: `INTERNET` (the web view) and `VIBRATE` (haptics). No camera, microphone, location or notifications. Voice chat belongs to multiplayer, which the apps do not offer; they say so on the button. Enabling it natively would need microphone permissions and new privacy answers.
- **Backups**: Android backs up only the web view's storage (saved realms and settings) to the player's Google account or a new device ([backup rules](https://developer.android.com/identity/data/autobackup)).
- **CI** builds the debug APK, lint and the unsigned release bundle on Linux, and the iOS Simulator app on macOS, when native files change. Run it by hand from the Actions tab (`native`).

### Apple build and review

- Confirm [Apple Developer Program enrollment](https://developer.apple.com/programs/enroll/), agreements and team permissions. Membership is USD 99 per year before regional differences or waivers. Verify the legal seller name and organization details.
- On a Mac, uploads must be built with [Xcode 26 and the iOS 26 SDK or later](https://developer.apple.com/news/upcoming-requirements/?id=02212025a). **From April 2027 they must use the [iOS 27 SDK](https://developer.apple.com/news/?id=k1mtkt1k)**; move the CI runner and your Xcode then. Apps must target iOS 13 or later (this one targets 16).
- Run `npm run native:sync`, open `ios/App/App.xcodeproj` (`npx --no-install cap open ios`) and pick the signing team. Build for both simulators and then physical hardware. For an unsigned simulator compilation on a Mac, run the following from the release checkout.

```bash
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

- For authorized distribution, archive the App scheme for a generic iOS device, validate the archive in Organizer and use [TestFlight](https://developer.apple.com/testflight/) before App Review. The first external testing build requires review. Supply a working support URL and reviewer contact. Explain how to start a realm offline, use both views, resume and access privacy information. Check [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) 1.5, 2.3.3, 2.5.2, 4.2 and 5.1.1.

### Google Play build and review

- Confirm [Play Console registration](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en), account type, identity and device verification. Registration costs USD 25 once. For [personal accounts created after 13 November 2023](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en), at least 12 testers must remain opted into a closed test continuously for the preceding 14 days before applying for production access. A new test cannot complete in a seven-day sprint.
- Use Android Studio with a JDK supporting Java 21 and SDK platform 37. [Play requires API 36 or higher](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) for new apps and updates from 31 August 2026; this project targets 37. Check the final bundle's merged manifest.
- After `npm run native:sync`, open `android/` (`npx --no-install cap open android`). In that directory run `./gradlew :app:assembleDebug :app:lintDebug` after configuring the SDK. Inspect the build and lint results. Install the debug APK for early hardware testing. Repeat the tests on an optimized release candidate.
- For authorized distribution, use [Play App Signing and a protected upload key](https://developer.android.com/studio/publish/app-signing). Keep credentials and keys outside the repository. Generate a signed [Android App Bundle](https://developer.android.com/guide/app-bundle) in Android Studio or use `./gradlew :app:bundleRelease` with release signing configured. Verify the signer and bundle under `android/app/build/outputs/bundle/release/` before internal testing, then run the required closed test if applicable.

## Privacy, ratings and listing evidence

- **Trace the release build.** Inventory dependencies and inspect the merged Android manifest, Xcode privacy report and [Apple SDK requirements](https://developer.apple.com/support/third-party-SDK-requirements/). Android declares `INTERNET` and the Haptics plugin declares `VIBRATE`. An Internet permission alone establishes neither collection nor absence of traffic. Test launch, play, save, sharing, support links and recovery with networking enabled as well as in airplane mode.
- **Reconcile storage and sharing.** The game uses local storage for settings, controller preferences, checkpoints, history and recovery, and IndexedDB for save coordination. A local deletion cannot guarantee removal of device backups, exported links or recipients' copies. Council invitations are optional links the player copies and sends; they open the web version. Test that saves survive an update and low storage on a real iPhone, where the system can reclaim web view storage.
- **Check the policy and forms.** Compare the in-app privacy page to [the public policy](https://heart-and-crown.vercel.app/privacy.html). Verify public access, developer identity, monitored contact, purposes, retention, deletion and third parties. Match the [Google User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en). Answer [Apple App Privacy](https://developer.apple.com/app-store/app-privacy-details/) and [Google Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) separately from observed data flows, including SDKs and any applicable user-initiated sharing exceptions. Offline tests alone cannot substantiate a no-collection declaration.
- **Rate the actual content.** Drafted answers with the code behind each are in [age-rating.md](store/age-rating.md): [Apple's values](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/) and [Google's IARC questionnaire](https://support.google.com/googleplay/android-developer/answer/9859655?hl=en). The owner confirms them. Privacy drafts are in [privacy-answers.md](store/privacy-answers.md).
- **Encryption.** `Info.plist` sets `ITSAppUsesNonExemptEncryption` to false. Basis: the only encryption code (AES-GCM, SHA-256 and WebRTC in `src/online-wire.ts`) uses the operating system's web view, has no bundled cryptography library and is unreachable in the apps, which do not offer multiplayer (`home()` in `src/online.ts`). Elsewhere `crypto` only makes random identifiers. Apple says to set NO for apps with no encryption or [only exempt encryption](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations) ([key reference](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption), [overview](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance/)). Revisit before enabling multiplayer in the apps.
- **Privacy manifest.** `ios/App/App/PrivacyInfo.xcprivacy` declares no tracking, no collected data and no required-reason APIs: the app's Swift calls none, and Capacitor 9 stores its few values in files and ships its own empty manifest. Check Xcode's privacy report on the archive.
- **Screenshots.** [Apple](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) takes 1–10 per size, without transparency, and requires at least the medium Dynamic Island iPhone size (1206 × 2622 or 1179 × 2556) and, for an iPad app, the 13-inch size (2064 × 2752). The large iPhone size (1320 × 2868) is optional but used by the biggest phones. From April 2027 apps built with the iOS 27.1 SDK also need iPhone Duo screenshots. [Google Play](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en) needs a 512 × 512 icon, a 1024 × 500 feature graphic without transparency, 2–8 phone screenshots and, for tablets, at least four at 9:16 or 16:9. [The capture script](../scripts/store-shots.mjs) takes each size from the real build (its header says how). The pictures are browser renders of the same game code; compare them with the device before submitting.

Store text is in [listing.md](store/listing.md), review notes in [review-notes.md](store/review-notes.md), the icon and feature graphic in [store/graphics/](store/graphics/).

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
