// Loading. The #boot overlay is inline in index.html, so it paints before any script or art has arrived.
// Once the title screen is up it shrinks to a slim bar while the map art finishes loading behind it; if the
// player is quicker than the download, it comes back full-screen until the realm can be drawn. If the art cannot
// be had, it comes back full-screen with the reason and a retry button, and no realm starts.
import { assetUrl } from './app';
const root = document.documentElement, el = document.getElementById('boot'), bar = document.getElementById('boot-bar'), msg = document.getElementById('boot-msg'), btn = document.getElementById('boot-retry') as HTMLButtonElement | null;
let ready = false, failed = false, frac = 0; const waiting: (() => void)[] = []; let resolveReady: () => void = () => { }; const readyP = new Promise<void>(r => { resolveReady = r; });
const say = (t: string) => { if (msg) msg.textContent = t; };
const mode = (m: '' | 'mini' | 'err') => { if (el) el.className = m; if (btn) btn.hidden = m !== 'err'; };
export function bootProgress(f: number) { frac = Math.max(frac, f); if (bar) bar.style.width = Math.round(6 + frac * 94) + '%'; }
/** The app is running: stand down the inline "it never loaded" fallback (index.html). */
export function bootAlive() { (window as any).__hcUp = true; if (el && el.className === 'err' && !failed) mode(''); }
export function bootTitleUp() { if (!failed && !ready) mode(waiting.length ? '' : 'mini'); }
export function bootReady() {
  ready = true; failed = false; bootProgress(1); root.classList.remove('booting'); if (el) { el.className = 'done'; setTimeout(() => el.remove(), 500); } resolveReady();
  for (const f of waiting.splice(0)) f();
}
/** Run now if the map art is in, otherwise show the loading screen and run the moment it is. */
export function whenReady(fn: () => void) { if (ready) { fn(); return; } waiting.length = 0; waiting.push(fn); if (!failed) { mode(''); say('Unrolling the map…'); } }
/** A request stalled or failed and is being tried again. */
export function bootSlow() { if (!failed) say('Connection trouble. Still trying…'); }
/** The map art could not be downloaded after every retry: say so and offer to try again. Nothing starts meanwhile. */
export function bootFailed(retry: () => void) {
  failed = true; mode('err'); say('The map could not be downloaded. Check your connection, then try again.');
  if (btn) { btn.textContent = 'Tap to retry'; btn.onclick = () => { failed = false; mode(waiting.length ? '' : 'mini'); say(waiting.length ? 'Unrolling the map…' : 'Raising the realm…'); retry(); }; }
}

// ---- warm the art the HUD and sheets will ask for, so icons do not pop in one by one on a phone connection ----
const kept: HTMLImageElement[] = []; // holding the images keeps them in the memory cache
function fetchAll(names: string[], lanes: number) {
  let i = 0; const next = (): Promise<void> => { const n = names[i++]; if (!n) return Promise.resolve(); return new Promise<void>(res => { const im = new Image(); im.decoding = 'async'; im.onload = im.onerror = () => res(); im.src = assetUrl('assets/img/' + n); kept.push(im); }).then(next); };
  return Promise.all(Array.from({ length: lanes }, next));
}
export async function preloadArt() {
  let list: [string, number][]; try { list = await (await fetch(assetUrl('assets/preload.json'), { cache: 'force-cache' })).json(); } catch { return; } // absent in dev: art then loads on demand as before
  // first: everything on the top bar and the nav (resource icons, HUD and nav icons, the steward) and the new-realm screen
  const skip = /^(tex_|saga_|app_icon|screen_(?!newgame))/, first = /^(ico_|ui_|advisor|screen_newgame|diff_|size_)/, late = /^(ev_|era_|card_|cal_)/; // Load large narrative and ending plates on demand.
  const names = list.filter(([n]) => !skip.test(n)); const pick = (f: (n: string) => boolean) => names.filter(([n]) => f(n)).sort((a, b) => a[1] - b[1]).map(([n]) => n);
  await fetchAll(pick(n => first.test(n)), 4);                                  // alongside the map art
  await readyP; await fetchAll(pick(n => !first.test(n) && !late.test(n)), 4); // every icon and card the sheets use
  const conn = (navigator as any).connection; if (conn && conn.saveData) return;
  await new Promise(r => setTimeout(r, 8000)); await fetchAll(pick(n => late.test(n)), 1); // the big pictures (events, ages), one at a time, well clear of start-up
}
