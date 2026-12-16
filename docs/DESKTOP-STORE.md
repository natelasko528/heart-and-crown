# Hearth & Crown on Windows and Mac

**Status** — Local prototype. The desktop project builds the game from source, stages an unsigned Windows x64 app, and provides separate Windows SDK and Mac App Store build paths. Neither store has been submitted to or certified. Windows installation, the universal Mac build, signing, sandbox behavior, and physical controllers remain unverified.

## Build and check

Use Node 24 with npm from the repository root. Install dependencies online. Electron downloads the runtime on first use. Each target uses the root game version. The desktop project has its own lockfile and writes to ignored `desktop/build/` and `desktop/out/` directories. It leaves the web build in `dist/` alone.

```sh
npm ci
npm --prefix desktop ci
npm --prefix desktop test
npm --prefix desktop run smoke
npm --prefix desktop run smoke -- 3d
npm --prefix desktop start
```

The test builds the Vite game and checks local file access, privacy content, script policy and missing store identity. Smoke needs a graphical desktop. It runs the staged app in a temporary profile, checks the Gamepad API and privacy page, creates a realm and Council invitation, reloads and continues. A 3D pass requires a rendered 3D world. On a Linux virtual display without a GPU, the QA-only command is `npm --prefix desktop run smoke -- 3d --enable-unsafe-swiftshader --use-angle=swiftshader`. Never ship these software-renderer flags. Run the root test suite separately before release.

## Runtime and privacy

- The game uses a [standard secure origin](https://www.electronjs.org/docs/latest/api/protocol) at `hearth://game/`. Only indexed game files are served. No local server, remote game URL, updater or service worker is required. The [renderer](https://www.electronjs.org/docs/latest/tutorial/security) runs in a sandbox without Node or preload scripts. The shell blocks external requests, downloads, new windows and unapproved navigation. The policy allows the built inline scripts by hash. The packaged [Electron fuses](https://www.electronjs.org/docs/latest/tutorial/fuses) require the integrity-checked ASAR and disable Node startup and inspection switches.
- The default [Electron session](https://www.electronjs.org/docs/latest/api/app#appgetpathname) keeps `hc_save_v1`, `hc_controller_v1`, other `hc_*` values and the `hc_coordination` IndexedDB database under the app's user data directory. The Windows base is normally `%APPDATA%\Hearth & Crown` subject to package redirection. On Mac expect the sandbox container under `~/Library/Containers/<bundle ID>/Data/Library/Application Support/`. Confirm the effective `sessionData` path on installed builds. Keep the app name, store identity and origin stable across upgrades. Web, phone and desktop profiles are separate. No cloud sync or automatic migration is provided.
- The Council link uses the public web game with a private fragment. The player chooses whether to copy and send it. Only sanitized clipboard writes are allowed programmatically. External policy and mail links are suppressed in the embedded view. Before submission, revise [privacy.html](../public/privacy.html) to describe the desktop runtime, optional sharing and actual deletion behavior. Provide readable support details and a working public policy URL. Verify runtime traffic, bundled licenses and SDK disclosures before answering privacy forms. Recheck Electron support and security updates before every release.

## Microsoft Store

1. Run `npm --prefix desktop run windows` to stage `desktop/out/Hearth & Crown-win32-x64/`. The preview executable uses the author from LICENSE and icons derived from the existing 512 px game icon. Review branding and the three logo sizes on Windows. Test the loose app on the intended OS range.
2. Reserve the title in Partner Center. Copy the exact [Product identity](https://learn.microsoft.com/en-us/windows/apps/publish/view-app-identity-details) fields into environment variables. Set `HC_MS_NAME` to Identity Name, `HC_MS_PUBLISHER` to Identity Publisher including `CN=`, and `HC_MS_DISPLAY` to PublisherDisplayName. Confirm the reserved display name matches **Hearth & Crown**. Set `HC_MS_MIN` and `HC_MS_MAX` to the lowest and highest tested OS versions in `10.0.xxxxx.0` form. The [manifest](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-manual-conversion) uses Windows.Desktop and the uap10 packaged classic app model requiring build 19041 or newer. It requests restricted `runFullTrust` for Electron's desktop process. Explain this capability for review and verify eligibility. No administrator elevation is requested.
3. In a Windows SDK developer shell with [MakeAppx.exe](https://learn.microsoft.com/en-us/windows/msix/package/create-app-package-with-makeappx-tool) on PATH, run `npm --prefix desktop run msix`. This rebuilds the folder and emits `desktop/out/HearthAndCrown-x64.msix` with the three-part game version plus a zero revision. Increment the version before updates. Only x64 is targeted.
4. For local sideload tests use a [trusted test signature](https://learn.microsoft.com/en-us/windows/msix/package/sign-app-package-using-signtool) matching the manifest publisher. Run the [Windows App Certification Kit](https://learn.microsoft.com/en-us/windows/uwp/debug-test-perf/windows-app-certification-kit). Microsoft [re-signs certified Store MSIX packages](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements). Keep certificates and passwords outside the project.

## Mac App Store

1. On a Mac with current Xcode, confirm Apple Developer Program membership, the registered macOS App ID, App Store Connect record and matching profiles. Set `HC_MAC_ID` to the actual bundle ID, `HC_MAC_TEAM` to the Team ID, `HC_MAC_BUILD` to a new integer and `HC_MAC_ICON` to an approved absolute .icns path.
2. Run `npm --prefix desktop run mas`. This selects Electron's [MAS runtime](https://www.electronjs.org/docs/latest/tutorial/mac-app-store-submission-guide) and targets a universal arm64 and x64 app inside `desktop/out/Hearth & Crown-mas-universal/`. It sets ElectronTeamID and writes draft signing entitlements to `desktop/build/parent.plist` and `child.plist`. No distribution signature or installer is produced.
3. Validate the parent sandbox and Team ID plus bundle ID application group against the provisioning profile. Confirm sandbox inheritance on helpers. Pass the reviewed entitlement files explicitly when signing. Inspect the final entitlements and signatures on every executable. There is no blanket network, USB, camera, microphone or user-file entitlement in these drafts. Test an Apple Development build on registered hardware, including the save path and controllers.
4. Review [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) 2.4.5, 2.5.2 and 4.2, [privacy manifests](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files) and [App Privacy](https://developer.apple.com/app-store/app-privacy-details/). Verify the current [upload requirements](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/). For distribution use Apple Distribution and the appropriate Mac Installer Distribution identity for the signed package. Validate with Apple's tools and use TestFlight for distribution tests. The distribution-signed app cannot be launched directly for local QA.

## Release acceptance

- Install on clean systems with networking disabled before first launch. Start both views, move the camera, enter first person with WebGL 2, verify 2D fallback without WebGL, play sound and open privacy. Confirm no unexpected external traffic, popups or permission prompts.
- Save a known seed, minimize for ten seconds, resume, quit and relaunch. Continue the same realm after an in-place update. Launch twice and check one active window. Try a Council invite without sending it and verify the public URL and manual copy fallback. Delete all save data in Settings and confirm the realm, settings and bindings are gone after relaunch.
- Follow the [controller guide](GAMEPAD-REFERENCES.md) on Windows and sandboxed macOS with Xbox and PlayStation devices over USB and Bluetooth. Record OS, build, hardware and transport. Check both sticks, triggers, remapping after restart, disconnect during movement and neutral reconnect. [Gamepad API](https://www.w3.org/TR/gamepad/) access alone cannot establish hardware compatibility.
- Check resizing, fullscreen, keyboard shortcuts, audio recovery, sleep/wake and high DPI. Capture actual store screenshots. Complete support, privacy, age rating, content rights, export compliance and review notes for each listing. Record signed-build results before claiming store readiness.
