# Hearth & Crown: App Store and Google Play

Where the game stands for store submission, what is left for the owner, and how to build the native apps.
Requirements were checked on 8 December 2026 against Apple's App Review Guidelines, Google Play's target API
policy, the Capacitor 9 docs and web.dev's install criteria. Check them again just before you submit; they change.

## 1. Done in the code

| Area | State | Where |
|---|---|---|
| Offline play | The whole game plays with no connection after the first visit (precaching service worker, update applied only at a launch, never mid-game). Native apps carry every file inside the app. Verified in headless Chrome: load, go offline, reload, start a new realm. | `src/sw.js`, `vite.config.ts`, `src/platform.ts` |
| Installable web app | Manifest has id, scope, start_url, description, categories, theme and background colours, 192/512 icons, a maskable icon with the art inside the safe circle, four portrait screenshots. Chrome reports no installability errors. | `public/manifest.webmanifest`, `scripts/make-icons.mjs` |
| iPhone home screen | apple-touch-icon (180 px), apple-mobile-web-app-capable/title, black-translucent status bar, dark launch background (`#1a120b`). | `index.html` |
| Notch and home indicator | `viewport-fit=cover`; the HUD pads by `env(safe-area-inset-top)`, the bottom nav, title and full-screen pages by `env(safe-area-inset-bottom)`. Checked at 390x844 with a simulated 47 px notch and 34 px home indicator. | `index.html` |
| Native shell config | `capacitor.config.ts`: appId `com.hearthandcrown.game`, webDir `dist`, edge-to-edge (SystemBars `insetsHandling: 'native'`). Packages: @capacitor/core, cli, app, haptics, ios, android 9.x. | `capacitor.config.ts`, `package.json` |
| Backgrounding | Saves at once, pauses the realm and suspends all audio on `visibilitychange`, `pagehide` and the Capacitor App `pause` event. Back within 5 s it carries on; later it stays paused and says so. | `src/platform.ts`, `src/main.ts`, `src/audio.ts` |
| Android back button | Closes the open sheet / placement / order / selection, steps back through pages, opens the in-game menu on the bare map, never leaves a realm. On the title screen the app goes to the background (it is not killed). | `src/main.ts` `androidBack` |
| Haptics | Long-press selection box: Taptic Engine / vibrator through @capacitor/haptics in the app, `navigator.vibrate` on the web; can be switched off. | `src/platform.ts` |
| Settings | Sound, music volume, effects volume, vibration, screen shake (off by default with the system's reduce-motion setting), Delete all save data (asks twice). Saved in `hc_settings`. | `src/settings.ts` |
| Privacy | `public/privacy.html` (also shown inside the app, offline too), linked from the title screen and Menu > About and privacy. Written from a code scan: no accounts, ads, analytics, tracking or third-party SDKs; only `hc_*` keys in local storage. | `public/privacy.html` |
| About / credits | Version (from package.json), credits, licence. | `src/settings.ts` `aboutHtml` |
| Save robustness | A damaged save, one from another version, one of the wrong shape, or one the simulation cannot run (tried on a copy first) never crashes: it is set aside as `hc_save_v1_unreadable` and the title screen says why. Verified with 7 broken saves. | `src/main.ts` |
| Secrets | Repo and history scanned for API keys (OpenAI `sk-`, AWS, GitHub, Google): none. `OPENAI_API_KEY` is only read from the environment by the art script, never stored, never shipped. | |

Store-review notes:

- **Apple 4.2 (Minimum Functionality)** asks that an app be "beyond a repackaged website" with "lasting entertainment
  value". Hearth & Crown is a complete game bundled in the app (no remote URL is loaded: there is no `server.url` in
  `capacitor.config.ts`, keep it that way), plays offline, saves locally, uses native haptics and lifecycle. Low risk.
  In App Review notes, say: "A complete offline strategy game; all content is in the app bundle; no account needed."
- **Apple 2.5.2** (no downloaded code): the service worker is never registered inside the native app
  (`registerServiceWorker` returns early when `isNative()`), so every update ships through App Review.
- **Google Play target API**: since 31 August 2026 new apps and updates must target Android 16 (API 36) or higher.
  Capacitor 9's template targets and compiles against API 37 and has minSdk 26, so it complies as generated.

## 2. The owner must do

Accounts and identity
- [ ] **Apple Developer Program** membership (USD 99 a year). Enrol as an organisation if you want a company name
      as the seller (needs a D-U-N-S number); otherwise your legal name is shown.
- [ ] **Google Play Console** account (one-time USD 25, identity verification). New *personal* accounts must run a
      closed test with at least 12 testers for 14 days before production access; check the current rule in Console.
- [ ] **Bundle id**: `com.hearthandcrown.game` is a placeholder in `capacitor.config.ts`. Use a reverse domain you
      control. It is permanent after the first upload, on both stores.
- [ ] **Contact and support**: Apple requires a Support URL; both stores need a contact email. Consider adding the
      email to the Contact section of `public/privacy.html` too.
- [ ] **Credits**: `aboutHtml` in `src/settings.ts` says "the Hearth & Crown developer"; put your name or studio.

Signing
- [ ] iOS: in Xcode, Signing & Capabilities, choose your team; automatic signing creates the certificate and profile.
- [ ] Android: create an upload key (`keytool -genkey -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`),
      keep it and its passwords out of git (back it up), and enrol in Play App Signing when creating the app.

Art
- [ ] **1024x1024 app icon** for iOS (no transparency) and the 512x512 Play icon. The repo only holds a 512 px
      `app_icon.webp`; the art manifest generated it at 1024, so regenerate it at 1024 (`npm run art` with the raw kept)
      or upscale carefully. Then generate the native icon and splash sets (see 3.3).
- [ ] **Play feature graphic**, 1024x500 PNG/JPEG (required).
- [ ] **Screenshots** (from the real build, see `scripts/store-shots.mjs`):
  - App Store, iPhone 6.9": 1320x2868 portrait: `VW=440 VH=956 DPR=3`. 1 to 10 shots. (Apple scales these down for
    smaller iPhones.) If the app is offered on iPad, also 13" iPad 2064x2752; simpler: ship iPhone-only (3.2).
  - Google Play phone: 2 to 8 shots, each side 320 to 3840 px, 9:16 works well: `VW=360 VH=640 DPR=3` (1080x1920),
    or `VW=390 VH=844 DPR=3` (1170x2532).

Listings and questionnaires
- [ ] **Privacy policy URL**: `https://heart-and-crown.vercel.app/privacy.html` once this branch is deployed.
- [ ] **Apple App Privacy** ("nutrition label"): *Data Not Collected*.
- [ ] **Google Play Data safety**: no data collected, no data shared; no account; data deletion: in-app (Settings).
- [ ] **Age rating**, suggested: battles between small armies, buildings burn, no blood or gore, no chat, no purchases.
      Apple: *Infrequent/Mild Cartoon or Fantasy Violence*, which gives 9+. Google Play (IARC questionnaire):
      expect PEGI 7 / ESRB Everyone 10+ (Fantasy Violence). Answer the questionnaires honestly; these are guesses.
- [ ] **Category**: Games > Strategy (secondary: Simulation).
- [ ] **Export compliance** (Apple): the app uses no non-exempt encryption; set `ITSAppUsesNonExemptEncryption` NO (3.2).
- [ ] **Ads / in-app purchases**: none; answer "no" in both consoles.

Listing text (drafts)

- Name: **Hearth & Crown** (Apple subtitle, 30 chars max: *Medieval kingdom strategy*)
- Short description (Play, 80 chars max): *Raise a hamlet into a kingdom. Outbuild, outthink or outfight rival courts.*
- Apple keywords (100 chars max): `medieval,strategy,kingdom,castle,city builder,rts,offline,town,empire,knights,siege`
- Full description:

  > Raise a hamlet into a kingdom.
  >
  > Hearth & Crown is a medieval strategy game made for your phone. Lay out your town where it matters: farms on
  > good soil, quarries on hills, markets where the roads meet. Study through four ages, from the Dark Age to the
  > Renaissance, and choose your road to victory.
  >
  > Three ways to win:
  > - The sword: storm every rival keep.
  > - The spire: finish the Great Cathedral before anyone else.
  > - The book: complete The Flowering of learning.
  > If no one has won when the reign's time runs out, the chroniclers crown the most prestigious realm.
  >
  > Rival courts with their own ambitions: merchants who would rather sign a trade pact, warlords who name their
  > price before they march, and builders racing you to the last cathedral stone. Make peace, send gifts, buy time,
  > or raise companies of spearmen, archers and knights and command them on the map.
  >
  > - Short sessions or long reigns: a game lasts 30 minutes to an hour or more, and saves itself.
  > - A three-minute tutorial that teaches by doing, and a mission tracker that always shows the next step.
  > - Three difficulties, three map sizes and seeded maps.
  > - Plays fully offline. No account, no ads, no in-app purchases, no tracking.
  > - Painted art and a live-synthesised medieval score.

## 3. Building the native apps

The `ios/` and `android/` projects are not in the repo: the Capacitor 9 CLI needs Node 24 or later and this repo's
CI machine has Node 22, so they could not be generated and checked here. Generate them once on your machine; then
commit them (they hold your signing settings, icons and Info.plist / manifest edits).

### 3.1 Tools

- Node 24+ (Capacitor 9 requirement; `node -v`).
- iOS: a Mac with Xcode 27+ (deployment target iOS 16). Swift Package Manager is the default; no CocoaPods needed.
- Android: Android Studio 2026.1.4+ with an Android SDK for API 37, and a JDK (Android Studio's bundled one is fine).

### 3.2 First time

```bash
npm ci
npm run build                      # tsc + vite build -> dist/
npx cap add ios                    # macOS only
npx cap add android
npx cap sync
```

Then, once:

- **iOS** (`ios/App/App/Info.plist`, or in Xcode's target settings):
  - Display name `Hearth & Crown`; version 1.0.0, build 1.
  - iPhone portrait, iPad any orientation: `UISupportedInterfaceOrientations` = `UIInterfaceOrientationPortrait`;
    `UISupportedInterfaceOrientations~ipad` = portrait, portrait upside down, landscape left and right. A phone held
    on its side shows a "turn your phone upright" card; tablets and desktops lay out for their width (see below).
  - `ITSAppUsesNonExemptEncryption` = `NO`.
  - iPad is supported (Targeted Device Family = iPhone, iPad). From 600 px wide the game uses the full window: a
    tablet in portrait keeps the bottom sheets with wrapped build cards, and 900 px and wider (iPad landscape, iPad Pro,
    desktop) puts the sheets in a side panel with the map beside it. Mouse, trackpad and keyboard work (see QA.md).
    The store needs 13" iPad shots (2064x2752, and 2752x2064 if you show landscape): `VW=1032 VH=1376 DPR=2`.
- **Android** (`android/app/src/main/AndroidManifest.xml` and `android/app/build.gradle`):
  - On the `MainActivity` element: `android:screenOrientation="unspecified"` (the manifest says orientation "any"; tablets,
    foldables and Chromebooks rotate freely, and a phone on its side shows the "turn your phone upright" card). Use
    `sensorPortrait` if you would rather lock phones, since Android 16 ignores locks on large screens anyway.
  - `versionCode 1`, `versionName "1.0.0"`; raise `versionCode` for every upload.
  - Confirm `targetSdkVersion` / `compileSdkVersion` are 36 or higher (the Capacitor 9 template uses 37).
- **Icons and splash**: put a 1024x1024 `assets/icon-only.png` (and optionally `icon-foreground.png` /
  `icon-background.png` for Android adaptive icons) and a 2732x2732 `assets/splash.png` / `splash-dark.png` in an
  `assets/` folder at the repo root, then
  `npx @capacitor/assets generate --iconBackgroundColor '#1a120b' --splashBackgroundColor '#1a120b'`.

### 3.3 Every release

```bash
npm version patch                  # or minor; the About page shows package.json's version
npm run build && npx cap sync
```

- iOS: `npx cap open ios`, set the build number, Product > Archive, then Distribute App > App Store Connect.
  Test with TestFlight first.
- Android: `cd android && ./gradlew bundleRelease` (configure signing with your upload key in
  `android/app/build.gradle` or via Android Studio's Build > Generate Signed App Bundle), then upload
  `android/app/build/outputs/bundle/release/app-release.aab` to an internal or closed testing track first.

### 3.4 Before each submission, check on a real phone

- Fresh install, airplane mode: the game starts and a new realm plays.
- Start a realm, switch to another app for 10 s, come back: paused, with a note; nothing was lost. Kill the app from
  the app switcher and reopen: Continue your reign works.
- Android: back closes sheets, opens the menu, never quits a realm; on the title screen it sends the app to the background.
- The HUD clears the notch / camera cut-out; the nav clears the home indicator / gesture bar.
- Settings > Delete all save data removes the realm and settings.
- Menu > About and privacy > Read the privacy policy opens with no connection.

## 4. Web version (Vercel)

The web build keeps working without any native plugin (`@capacitor/*` calls are guarded). `vercel.json` serves
`sw.js` and the manifest with no-cache headers so updates arrive. The service worker is not used in `vite dev`.
