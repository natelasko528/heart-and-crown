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
const READY = 'Ready for offline play.';
const NO_CACHE = 'Offline play is unavailable. Check your connection and browser storage, then reopen the game.';
let offline = isNative() ? READY : 'Preparing offline play. Stay connected until the download finishes.';
export const offlineStatus = () => offline;
function reportOffline(message: string) {
  offline = message;
  const status = document.getElementById('offline-status');
  if (status) status.textContent = message;
}
/** Register dist/sw.js (production web builds only). An update found during a session waits for the next launch;
 *  at launch, while `idle()` says no realm is running, a waiting update takes over and the page reloads once. */
export function registerServiceWorker(idle: () => boolean) {
  if (isNative()) return;
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) { reportOffline('Offline play is unavailable in this browser or build.'); return; }
  const launched = performance.now();
  watchExtras();
  const takeOver = (reg: ServiceWorkerRegistration) => {
    const w = reg.waiting; if (!w || !navigator.serviceWorker.controller) return; // first install: nothing to replace
    if (performance.now() - launched > 15000 || !idle()) return;                  // too late for this launch: next one
    // Never reload a realm that has started while the worker was waiting for other windows.
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (idle()) location.reload(); }, { once: true });
    w.postMessage('hc-skip-waiting');
  };
  const go = async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
      takeOver(reg);
      // An update may still be downloading when register() resolves.
      const watchInstall = () => {
        const next = reg.installing;
        if (!next || !reg.active) return;
        next.addEventListener('statechange', () => {
          if (next.state === 'installed') takeOver(reg);
        });
      };
      if (reg.installing) watchInstall();
      else reg.addEventListener('updatefound', watchInstall, { once: true });
      // The map can already be playable during the initial precache. Wait for activation,
      // when all game files are present, before telling the player it is safe to go offline.
      const worker = reg.active ?? reg.installing ?? reg.waiting;
      if (!worker) { reportOffline(NO_CACHE); return; }
      const update = () => {
        if (worker.state === 'activated') { reportOffline(READY); keepUsed(); }
        else if (worker.state === 'redundant' && !reg.active) reportOffline(NO_CACHE);
      };
      worker.addEventListener('statechange', update);
      update();
    } catch { reportOffline(NO_CACHE); }
  };
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
}

// ---- offline extras: music, detailed miniatures and the 3D valley are saved as they are used, or all at once ----
let extras: { left: number; total: number; done: boolean; failed: boolean } | undefined, asked = false;
const mb = (bytes: number) => Math.max(1, Math.round(bytes / 1048576));
const tellWorker = (message: object) => { void navigator.serviceWorker?.getRegistration().then(reg => reg?.active?.postMessage(message)).catch(() => { }); };
/** Files fetched before the worker could see them: the first visit's art, models and music. */
function keepUsed() { tellWorker({ type: 'hc-keep', urls: performance.getEntriesByType('resource').map(e => e.name) }); }
function extrasText(): [string, string] {
  const e = extras;
  if (!e) return ['Music, detailed art and the 3D valley are saved as you use them.', 'Download everything for offline play'];
  if (e.left <= 0) return ['Everything is saved on this device (' + mb(e.total) + ' MB). It all plays offline.', ''];
  if (asked && !e.done) return ['Downloading… ' + mb(e.total - e.left) + ' of ' + mb(e.total) + ' MB.', ''];
  return [(e.failed ? 'The download stopped. Check your connection and storage. ' : '') + 'Music, detailed art and the 3D valley are saved as you use them.',
    'Download everything for offline play (' + mb(e.left) + ' MB)'];
}
function paintExtras() {
  const note = document.getElementById('offline-extras'), button = document.getElementById('offline-all');
  if (!note || !button) return;
  const [text, label] = extrasText();
  note.textContent = text; button.textContent = label; button.style.display = label ? '' : 'none';
}
/** The Settings row. Empty where there is no worker to save anything (the native app ships every file). */
export function offlineRow() {
  if (isNative() || !import.meta.env.PROD || !('serviceWorker' in navigator)) return '';
  tellWorker({ type: 'hc-status' });
  const [text, label] = extrasText();
  return `<h2>Offline play</h2><p id="offline-extras" aria-live="polite">${text}</p>
    <button class="btn" id="offline-all" style="width:100%${label ? '' : ';display:none'}">${label}</button>`;
}
function watchExtras() {
  performance.setResourceTimingBufferSize?.(1500);
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data?.type !== 'hc-offline') return;
    extras = e.data; if (extras!.done) asked = false;
    paintExtras();
  });
  navigator.serviceWorker.startMessages?.();
  document.addEventListener('visibilitychange', () => { if (document.hidden) keepUsed(); });
  document.addEventListener('click', e => {
    if (!(e.target as Element).closest?.('#offline-all')) return;
    asked = true;
    extras &&= { ...extras, done: false, failed: false };
    paintExtras();
    tellWorker({ type: 'hc-all' });
  });
}

// ---- page zoom: readable panels may be zoomed, but the map must never be left zoomed behind its own pinch ----------
export function resetZoomOnMap(screen: HTMLElement) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]'), view = window.visualViewport;
  if (!meta || !view) return;
  const open = meta.content;
  // A momentary ceiling of 1 returns the page to its natural size.
  const reset = () => { if (view.scale < 1.02) return; meta.content = open + ',maximum-scale=1'; setTimeout(() => { meta.content = open; }, 300); };
  document.addEventListener('touchstart', e => { if (e.target instanceof HTMLCanvasElement) reset(); }, { capture: true, passive: true });
  new MutationObserver(() => { if (!screen.classList.contains('on')) reset(); }).observe(screen, { attributes: true, attributeFilter: ['class'] });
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
  // A back/forward cache restoration may not emit another visibilitychange.
  addEventListener('pageshow', () => { if (!document.hidden) fg(); });
  if (!isNative()) return;
  try {
    void App.addListener('pause', bg); void App.addListener('resume', fg);
    // with a listener in place Android no longer closes the app on back: we decide (never just exit mid-game)
    void App.addListener('backButton', () => { if (!h.back()) void App.minimizeApp().catch(() => { }); });
  } catch (e) { console.warn('app lifecycle plugin unavailable', e); }
}
