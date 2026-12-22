# Drafted privacy answers (owner to confirm)

These describe the **iOS and Android apps** as built from this repository. Re-check them if ads, analytics, crash reporting, accounts, purchases or in-app multiplayer are ever added.

## Code evidence

- No analytics, advertising, crash-reporting or account library: `package.json` dependencies are Capacitor (core, app, haptics), three.js and `@vercel/functions` (server only, not in the app).
- Saves and settings stay in the web view's local storage and IndexedDB (`src/main.ts`, `src/settings.ts`, `public/privacy.html`).
- The only server call, `/api/room` in `src/online-wire.ts`, and WebRTC and the microphone (`src/online-voice.ts`) belong to multiplayer. The apps stop at a notice before any of it (`home()` in `src/online.ts`).
- The preflight's offline sessions fail on any request outside the bundled files. They do not prove what a real device sends with networking on: test that with a traffic monitor before release.
- Council letters: the player may copy a link and send it themselves (`src/saga-council.ts`). The app sends nothing.

## Apple: App Privacy

| Question | Draft answer |
| --- | --- |
| Do you or your third-party partners collect data from this app? | **No** (label: "Data Not Collected") |
| Tracking | No |
| Privacy policy URL | `https://heart-and-crown.vercel.app/privacy.html` |

Apple counts data as collected when it is sent off the device in a way you or partners can access ([definitions](https://developer.apple.com/app-store/app-privacy-details/)). Email a player chooses to send you is outside the app.

## Google Play: Data safety

| Question | Draft answer |
| --- | --- |
| Does your app collect or share any of the required user data types? | **No** |
| Encrypted in transit, deletion request | Not asked when nothing is collected |
| Privacy policy | `https://heart-and-crown.vercel.app/privacy.html` |

Google says data processed only on the device need not be declared, and the form and policy are still required ([Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)). Android's own backup of saves goes to the player's account under their device settings.

Other Play declarations (draft): Ads: **No**. App access: **all functionality available without special access**. Government, financial, health, news app: **No**. Data deletion: in the app, Settings, Delete all save data.
