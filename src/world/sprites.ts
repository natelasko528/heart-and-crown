import sheet from './sprites.json';
import { variant } from './kit';
import { app, assetUrl } from '../app';

type Page = { img: HTMLImageElement; ready: boolean; used: number; retryAt: number };
const loaded = new Map<number, Page>();
const atlas: Record<string, number[]> = sheet.atlas;
const slots = new Map<string, number[]>();
const size = sheet.size;
let expiry = 0, redraw = 0;

// One decoded sheet is ~6.6 MiB. Release inactive sheets after leaving a
// region, returning to the title or switching to the WebGL camera.
function expire() {
  const threshold = Date.now() - 30000;
  for (const [page, info] of loaded) if (info.used < threshold) loaded.delete(page);
  expiry = loaded.size ? window.setTimeout(expire, 15000) : 0;
}

function load(page: number, now: number) {
  const img = new Image();
  const info: Page = { img, ready: false, used: now, retryAt: Infinity };
  loaded.set(page, info);
  if (!expiry) expiry = window.setTimeout(expire, 15000);
  img.decoding = 'async';
  img.onerror = () => { info.retryAt = Date.now() + 15000; };
  img.onload = async () => {
    try { await img.decode(); } catch { /* Older browsers can still draw a loaded image. */ }
    if (loaded.get(page) !== info || !img.naturalWidth) return;
    info.ready = true;
    // A zoomed-out landscape may have baked the original art while waiting.
    window.clearTimeout(redraw);
    redraw = window.setTimeout(() => window.dispatchEvent(new Event('hc-miniatures')), 120);
  };
  img.src = assetUrl('miniatures/v' + page + '.webp');
  return info;
}

// Keep using the original atlas until each requested page finishes decoding.
export function miniature(id: string, x: number, y: number, unit?: number) {
  const coords = atlas[id];
  if (!coords) return;
  const [page, row] = coords, now = Date.now();
  const info = loaded.get(page);
  if (!info || info.retryAt <= now) { load(page, now); return; }
  info.used = now;
  if (!info.ready) return;
  const column = variant(app.s?.seed ?? 0, unit ?? Math.floor(x / 64), unit === undefined ? Math.floor((y - 23) / 64) : 37);
  const key = id + ':' + column;
  let rect = slots.get(key);
  if (!rect) { rect = [column * size, row * size, size, size]; slots.set(key, rect); }
  return { img: info.img, rect, key };
}
