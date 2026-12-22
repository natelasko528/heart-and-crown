# What only you can do

Everything else is prepared: the two app projects, icons, launch screens, screenshots, store text and draft answers. Do these in order.

## 1. Decide
- **Seller name.** Your own legal name, or a company's. It is shown publicly. A company account needs a free D-U-N-S number and can take weeks.
- **App ID.** It is set to `com.hearthandcrown.game`. Keep it or change it **now**; after the first upload it is permanent.
- **Price.** Free or paid. The app has no purchases or ads.
- **Support address.** Both stores publish a way to reach you. You need a web page for Apple's "Support URL". The privacy page (`https://heart-and-crown.vercel.app/privacy.html`) already shows a contact and can be used unless you want a separate page. Use an email address you are happy to make public.

## 2. Open the accounts
- **Apple Developer Program:** US$99 a year. [Enroll](https://developer.apple.com/programs/enroll/). Accept the agreements in App Store Connect (and banking and tax forms if the app is paid). For the EU, declare your [trader status](https://developer.apple.com/news/upcoming-requirements/?id=02212025a).
- **Google Play Console:** US$25 once. [Sign up](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en) and complete the identity and device checks.

## 3. Start the Google tester clock early
A new **personal** Google account must run a closed test with **at least 12 testers who stay opted in for 14 days in a row** before it may publish ([rule](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)). Ask about 15 friends with Android phones, so a dropout does not restart the clock. This is usually the longest wait.

## 4. Sign the apps (keep keys private; never put them in this repository)
- **Android:** someone creates an "upload key" once (Android Studio: Build, Generate Signed App Bundle). Keep the file and its passwords backed up. Accept "Play App Signing".
- **iPhone and iPad:** needs a Mac with Xcode (yours, a friend's, or a rented cloud Mac). Open the project, pick your team, then Product, Archive, Distribute.
- A developer can follow [the technical guide](../STORE.md).

## 5. Try it on real devices
Install through TestFlight (Apple) and internal testing (Google). On an iPhone, iPad and Android phone: play in airplane mode, rotate, lock the screen and return, close and reopen, and check your realm is still there. Nobody has done this yet.

## 6. Fill in the store pages
- Text: [listing.md](listing.md). Privacy forms: [privacy-answers.md](privacy-answers.md). Age rating: [age-rating.md](age-rating.md) (read the judgement call). Reviewer notes: [review-notes.md](review-notes.md).
- Screenshots: the project's shared files, `store/screenshots/` (iPhone, iPad, Android phone and tablet). Icon and banner: `docs/store/graphics/`.

## 7. Approve and submit
Read every answer yourself: you are the one declaring it. Then press Submit for review, and fix whatever the reviewers ask.

**Date to remember:** from April 2027 Apple requires apps built with the iOS 27 tools.
