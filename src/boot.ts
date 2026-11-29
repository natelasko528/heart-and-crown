// Loading. The #boot overlay is inline in index.html, so it paints before any script or art has arrived.
// Once the title screen is up it shrinks to a slim bar while the map art finishes loading behind it; if the
// player is quicker than the download, it comes back full-screen until the realm can be drawn.
const root = document.documentElement, el = document.getElementById('boot'), bar = document.getElementById('boot-bar'), msg = document.getElementById('boot-msg');
let ready = false, frac = 0; const waiting: (() => void)[] = []; let resolveReady: () => void = () => { }; const readyP = new Promise<void>(r => { resolveReady = r; });
export function bootProgress(f: number) { frac = Math.max(frac, f); if (bar) bar.style.width = Math.round(6 + frac * 94) + '%'; }
export function bootTitleUp() { el?.classList.add('mini'); }
export function bootReady() {
  ready = true; bootProgress(1); root.classList.remove('booting'); el?.classList.add('done'); setTimeout(() => el?.remove(), 500); resolveReady();
  for (const f of waiting.splice(0)) f();
}
/** Run now if the map art is in, otherwise show the loading screen and run the moment it is. */
export function whenReady(fn: () => void) { if (ready) { fn(); return; } if (!waiting.length) { el?.classList.remove('mini'); if (msg) msg.textContent = 'Unrolling the map…'; } waiting.length = 0; waiting.push(fn); }

// ---- warm the art the HUD and sheets will ask for, so icons do not pop in one by one on a phone connection ----
const kept: HTMLImageElement[] = []; // holding the images keeps them decoded-on-demand in the memory cache
function fetchAll(names: string[], lanes: number) {
  let i = 0; const next = (): Promise<void> => { const n = names[i++]; if (!n) return Promise.resolve(); return new Promise<void>(res => { const im = new Image(); im.decoding = 'async'; im.onload = im.onerror = () => res(); im.src = 'assets/img/' + n; kept.push(im); }).then(next); };
  return Promise.all(Array.from({ length: lanes }, next));
}
export async function preloadArt() {
  let list: [string, number][]; try { list = await (await fetch('assets/preload.json')).json(); } catch { return; } // absent in dev: art then loads on demand as before
  const skip = /^(tex_|app_icon|screen_(?!newgame))/, first = /^(screen_newgame|diff_|size_|ui_)/, late = /^(ev_|era_|card_|cal_)/; // ending screens load when an ending comes
  const names = list.filter(([n]) => !skip.test(n)); const pick = (f: (n: string, b: number) => boolean) => names.filter(([n, b]) => f(n, b)).sort((a, b) => a[1] - b[1]).map(([n]) => n);
  await fetchAll(pick(n => first.test(n)), 4);                       // the new-realm screen and the HUD frame, alongside the map art
  await readyP; await fetchAll(pick(n => !first.test(n) && !late.test(n)), 4); // every icon and card the sheets use
  const conn = (navigator as any).connection; if (conn && conn.saveData) return;
  await new Promise(r => setTimeout(r, 8000)); await fetchAll(pick(n => late.test(n)), 1); // the big pictures (events, ages), one at a time, well clear of start-up
}
