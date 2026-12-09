/// <reference types="vite/client" />
// Platform glue: offline play (service worker), the app being sent to the background, the Android back button and
// haptics. Works the same in a browser, as an installed web app and inside the Capacitor shell (iOS / Android);
// every native call is guarded, so the web build needs no native plugin.
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { app } from './app';

export const isNative = () => { try { return Capacitor.isNativePlatform(); } catch { return false; } };

// ---- offline play ------------------------------------------------------------------------------------------------
/** Register dist/sw.js (production web builds only). An update found during a session waits for the next launch;
 *  at launch, while `idle()` says no realm is running, a waiting update takes over and the page reloads once. */
export function registerServiceWorker(idle: () => boolean) {
  if (!import.meta.env.PROD || isNative() || !('serviceWorker' in navigator)) return;
  const launched = performance.now();
  const takeOver = (reg: ServiceWorkerRegistration) => {
    const w = reg.waiting; if (!w || !navigator.serviceWorker.controller) return; // first install: nothing to replace
    if (performance.now() - launched > 15000 || !idle()) return;                  // too late for this launch: next one
    // once the takeover is asked for, always reload: the new worker drops the old build's cache, so the old page must not stay
    let done = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!done) { done = true; location.reload(); } });
    w.postMessage('hc-skip-waiting');
  };
  const go = () => navigator.serviceWorker.register('sw.js', { scope: './' }).then(takeOver, e => console.warn('offline play unavailable', e));
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
}

// ---- haptics -----------------------------------------------------------------------------------------------------
/** A short tick under the finger, if the player has haptics on. Native: the Taptic Engine / vibrator; web: vibrate(). */
export function haptic(ms = 12) {
  if (app.settings.haptics === false) return;
  try { if (isNative()) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => { }); else navigator.vibrate?.(ms); } catch { /* not supported */ }
}

// ---- app lifecycle -----------------------------------------------------------------------------------------------
export interface Lifecycle {
  /** The app is going to the background (tab hidden, app switched away, screen locked). Save and pause. */
  background: () => void;
  /** It is back. */
  foreground: () => void;
  /** Android back button / gesture. Return true when it was handled; false lets the app go to the background. */
  back: () => boolean;
}
export function initLifecycle(h: Lifecycle) {
  let away = false;
  const bg = () => { if (away) return; away = true; try { h.background(); } catch (e) { console.error(e); } };
  const fg = () => { if (!away) return; away = false; try { h.foreground(); } catch (e) { console.error(e); } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) bg(); else fg(); });
  addEventListener('pagehide', bg);
  if (!isNative()) return;
  try {
    void App.addListener('pause', bg); void App.addListener('resume', fg);
    // with a listener in place Android no longer closes the app on back: we decide (never just exit mid-game)
    void App.addListener('backButton', () => { if (!h.back()) void App.minimizeApp().catch(() => { }); });
  } catch (e) { console.warn('app lifecycle plugin unavailable', e); }
}
