import type { CapacitorConfig } from '@capacitor/cli';

// Native shells (iOS / Android) for the store builds. See docs/STORE.md for the build steps.
// Phones, iPad and Android tablets are all supported: the page lays itself out for the window (phone column, tablet, desktop
// side panel), so no orientation is locked here; set it per device family in Info.plist / AndroidManifest.xml (docs/STORE.md).
// appId is the bundle identifier (iOS) and application id (Android). It can be changed freely until the first
// upload to App Store Connect / Google Play; after that it is permanent for that listing.
const config: CapacitorConfig = {
  appId: 'com.hearthandcrown.game',
  appName: 'Hearth & Crown',
  webDir: 'dist',               // `npm run build` output; the whole game ships inside the app and plays offline
  backgroundColor: '#1a120b',   // behind the web view while it starts: the same dark brown as the boot screen
  loggingBehavior: 'debug',     // console logging in debug builds only
  ios: {
    contentInset: 'never',      // the page lays itself out under the notch with env(safe-area-inset-*)
    scrollEnabled: false,       // a game, not a page: no rubber-banding of the whole web view
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    // edge-to-edge (Capacitor 9 default): index.html has viewport-fit=cover and pads the HUD and nav by
    // env(safe-area-inset-*), so the web view may draw under the status bar and the gesture bar
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover', style: 'DARK' },
  },
};

export default config;
