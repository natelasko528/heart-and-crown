// Canvas renderer. Art is static painted sprites; every bit of motion here is coded.
import { State, Building, Company, Camp, Site, getB, canPlace, yieldAt, unlockedB, hostile, canUpgradeNow, upgradeInfo } from './sim/sim';
import { companiesOf, weigh, fortFire } from './sim/sim'; // battles: who is fighting where, and who is winning
import { rangeOf, terrainOf, walled, abilityOn, onHillRanged } from './sim/sim'; // tactics on the map
import { VOLLEY, TACT } from './sim/data';
import { COMBAT } from './sim/data';
import type { Project } from './sim/sim';
import { projLabel, ZONE } from './sim/projects';
import { T, B, U, BType, CATHEDRAL_STAGES, STYLES, TIERS } from './sim/data';
import { app, img, assetUrl } from './app';
import { sfx } from './audio';

export const TS = 64; // world pixels per tile
let cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, W = 0, H = 0, dpr = 1;
let atlas: HTMLImageElement | null = null; let frames: Record<string, number[]> = {};
const tex: Record<string, HTMLImageElement> = {}; const splats = new Map<string, HTMLCanvasElement>();
const TEX_IDS = ['tex_grass', 'tex_grass2', 'tex_grass3', 'tex_fertile', 'tex_fertile2', 'tex_water', 'tex_water2', 'tex_fog', 'tex_forest', 'tex_hill', 'tex_dirt'];

// ---- critical art: the atlas, its frame table and the ground textures. Each is fetched with a stall watchdog (no bytes
//      for STALL_MS: abort) and retried with backoff; if any still fails initRender rejects, and the boot screen offers a
//      retry. A realm never starts with missing art.
const STALL_MS = 15000, TRIES = 3;
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
async function fetchOnce(url: string, onFrac?: (f: number) => void): Promise<Blob> {
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined, stall: (e: Error) => void = () => { };
  const watchdog = new Promise<never>((_, rej) => { stall = rej; });
  const kick = (ms = STALL_MS) => { clearTimeout(timer); timer = setTimeout(() => { ac?.abort(); stall(new Error('stalled: ' + url)); }, ms); };
  const work = (async () => {
    kick(); const res = await fetch(url, { cache: 'force-cache', signal: ac?.signal }); /* URLs are content-versioned, so any cached copy is the right one */ if (!res.ok) throw new Error(res.status + ' ' + url);
    const total = +(res.headers.get('content-length') || 0), body = res.body;
    if (!body || !body.getReader) { kick(60000); return await res.blob(); } // no streams: one generous deadline instead
    const rd = body.getReader(), parts: Uint8Array[] = []; let got = 0;
    for (;;) { kick(); const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) onFrac?.(Math.min(1, got / total)); }
    return new Blob(parts as BlobPart[], { type: res.headers.get('content-type') || '' });
  })();
  work.catch(() => { });
  try { return await Promise.race([work, watchdog]); } finally { clearTimeout(timer); }
}
function decode(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const u = URL.createObjectURL(blob), i = new Image(); const t = setTimeout(() => rej(new Error('decode timed out')), 20000);
    i.onload = () => { clearTimeout(t); res(i); }; i.onerror = () => { clearTimeout(t); URL.revokeObjectURL(u); rej(new Error('not an image')); }; i.src = u; });
}
async function critical<T>(path: string, use: (b: Blob) => Promise<T>, onFrac?: (f: number) => void, onRetry?: () => void): Promise<T> {
  const url = assetUrl(path);
  for (let n = 0; ; n++) {
    try { return await use(await fetchOnce(n ? url + (url.includes('?') ? '&' : '?') + 'r=' + n : url, onFrac)); } // a fresh URL, so a retry is never glued to the stalled request
    catch (e) { if (n + 1 >= TRIES) throw e; onRetry?.(); await pause(1000 * 2 ** n); }
  }
}
export async function initRender(canvas: HTMLCanvasElement, onProgress?: (f: number) => void, onRetry?: () => void) {
  if (!cv) { cv = canvas; ctx = cv.getContext('2d')!; resize(); watchSize(); }
  // atlas, frame table and textures load side by side; the atlas is most of the bytes. Called again to retry: what already arrived is kept.
  const part: Record<string, number> = {}, wt: Record<string, number> = { atlas: 6 }; let total = 6 + 1 + TEX_IDS.length;
  const prog = (k: string, f: number) => { part[k] = Math.max(part[k] ?? 0, f); let got = 0; for (const [key, v] of Object.entries(part)) got += v * (wt[key] ?? 1); onProgress?.(Math.min(1, got / total)); };
  if (atlas) prog('atlas', 1); if (frames.keep_0) prog('json', 1); for (const id of TEX_IDS) if (tex[id]) prog(id, 1);
  await Promise.all([
    atlas ? null : critical('assets/atlas.webp', decode, f => prog('atlas', f * 0.95), onRetry).then(i => { atlas = i; prog('atlas', 1); }),
    frames.keep_0 ? null : critical('assets/atlas.json', async b => { const j = JSON.parse(await b.text()); const f = j.frames ?? j; if (!f || !f.keep_0) throw new Error('frame table is incomplete'); return f; }, undefined, onRetry).then(f => { frames = f; prog('json', 1); }),
    ...TEX_IDS.map(id => tex[id] ? null : critical(`assets/img/${id}.webp`, decode, undefined, onRetry).then(i => { tex[id] = i; prog(id, 1); })),
  ]);
  void total;
}
// The backing store is capped at 2x: a 3x phone screen costs 2.25 times the fill for no visible gain on painted art.
// If frames run long the cap steps down by itself; after six seconds at full frame rate it tries one step back up. A step
// up that does not hold (slow again within ten seconds) sets a ceiling for the rest of the realm, so it cannot oscillate.
const SCALE_MAX = 2;
const MAX_PX = 3.2e6; let pxD = 2; // backing-store pixel budget: a big window on a 2x screen paints at fewer than 2 pixels per point (a 1440x900 window at 1.5x), so desktops and iPads keep their frame rate. Phones are far below it.
let lowFx = false; let scaleCap = SCALE_MAX, scaleCeil = SCALE_MAX, slowFor = 0, fastFor = 0, probeUntil = 0, frameMs = 16, autoScale = true;
export function resetScale() { scaleCap = scaleCeil = SCALE_MAX; slowFor = fastFor = 0; probeUntil = 0; frameMs = 16; if (cv) resize(); }
function resize() {
  const r = cv.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return; pxD = Math.max(1, Math.sqrt(MAX_PX / (r.width * r.height))); const d = Math.min(scaleCap, devicePixelRatio || 1, pxD);
  const bw = Math.round(r.width * d), bh = Math.round(r.height * d); W = r.width; H = r.height; dpr = d;
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; } clampCam();
}
function watchSize() {
  const later = () => { resize(); setTimeout(resize, 120); setTimeout(resize, 500); }; // iOS reports the new size late after a rotation or toolbar change
  addEventListener('resize', resize); addEventListener('orientationchange', later); addEventListener('pageshow', later);
  window.visualViewport?.addEventListener('resize', resize);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(cv);
}
let lastFrameAt = 0;
/** Melee and wall-hit sounds are asked for every frame by every company; one ask per cooldown is plenty. */
let clashAt = 0, hitAt = 0;
function clashSfx() { const t = performance.now(); if (t - clashAt < 250) return; clashAt = t; sfx.clash(); }
function hitSfx() { const t = performance.now(); if (t - hitAt < 300) return; hitAt = t; sfx.hit(); }
function watchFrameTime(_dt: number) {
  // own clock: the loop caps dt at 0.1 s, which would hide exactly the slowest frames; gaps over a second are the page being hidden
  const now = performance.now(), ms = now - lastFrameAt; lastFrameAt = now; if (ms <= 0 || ms > 1000) return; const dt = ms / 1000;
  frameMs += (ms - frameMs) * 0.08; if (!autoScale) return;
  slowFor = frameMs > 36 ? slowFor + dt : Math.min(0, slowFor + dt); // under about 28 frames a second (30 is normal in low-power mode); heavy late-game views sat at 25-29 fps at full scale
  fastFor = frameMs < 18 ? fastFor + dt : 0;                          // at the display's full rate
  if (slowFor > (farNow ? 1 : 1.5) && scaleCap > 1) { if (now < probeUntil) scaleCeil = scaleCap - 0.5; scaleCap = Math.max(1, scaleCap - (farNow ? 1 : 0.5)); /* zoomed out and slow: straight down a whole step */ slowFor = -2.5; fastFor = 0; frameMs = 20; resize(); }
  else if (slowFor > 1.5 && scaleCap <= 1 && !lowFx) { lowFx = true; slowFor = -3; fastFor = 0; frameMs = 30; } /* at one pixel per point and still slow: fewer particles, no cloud shadows, a slower veil first */
  else if (slowFor > 3 && scaleCap === 1 && lowFx && frameMs > 50) { scaleCap = 0.75; slowFor = -4; fastFor = 0; frameMs = 30; resize(); } /* only then, and only when it stays under 20 fps, a last step below one pixel per point */
  else if (fastFor > 6 && lowFx && scaleCap >= 1) { lowFx = false; fastFor = 0; } // full effects back once frames are fast again
  else if (fastFor > 6 && !farNow && scaleCap < scaleCeil && dpr < Math.min(devicePixelRatio || 1, pxD)) { /* no probing up while zoomed out: each step re-paints every chunk */ scaleCap = Math.min(scaleCeil, scaleCap + 0.5); fastFor = 0; slowFor = -2.5; probeUntil = now + 10000; resize(); }
}
export const renderDebug = { /** QA: median ms of n synchronous frames (battle FPS checks) */ benchDraw(n: number, tick?: () => void) { const t: number[] = []; let now = performance.now() / 1000; for (let i = 0; i < n; i++) { if (tick && i % 8 === 0) tick(); const a = performance.now(); now += 1 / 60; draw(1 / 60, now); ctx.getImageData(0, 0, 1, 1); t.push(performance.now() - a); } t.sort((x, y) => x - y); return +t[Math.floor(n / 2)].toFixed(2); }, get scale() { return dpr; }, get frameMs() { return frameMs; }, get chunks() { return [gChunks.size, fChunks.size, Math.round(chunkBytes / 1048576)]; }, get cap() { return [scaleCap, scaleCeil]; }, setScale(cap: number, auto = false) { scaleCap = scaleCeil = cap; autoScale = auto; slowFor = fastFor = 0; resize(); } };
export const viewSize = () => [W, H];
export function screenToTile(px: number, py: number): [number, number] { return [(px / app.cam.z + app.cam.x) / TS, (py / app.cam.z + app.cam.y) / TS]; }
export function centerOn(tx: number, ty: number, bias = 0.42) { app.cam.x = (tx + 0.5) * TS - W / app.cam.z / 2; app.cam.y = (ty + 0.5) * TS - H * bias / app.cam.z; clampCam(); }
/** Round 15: the box (in pixels at zoom 1) around everything the player has explored, padded by one tile each side; cached for two game seconds. */
let kbKey = '', kbW = 0, kbH = 0;
export function knownBox(s: State): [number, number] {
  const key = s.seed + ':' + Math.floor(s.time / 2); if (key === kbKey) return [kbW, kbH]; kbKey = key;
  let x0 = s.w, y0 = s.h, x1 = -1, y1 = -1; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.explored[y * s.w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  kbW = (Math.max(0, x1 - x0 + 1) + 2) * TS; kbH = (Math.max(0, y1 - y0 + 1) + 2) * TS; return [kbW, kbH];
}
/** The explored land's corners in tiles (x0, y0, x1, y1); x1 < x0 when nothing is explored. Cached with knownBox. */
let krKey = '', kr: [number, number, number, number] = [0, 0, -1, -1];
export function knownRect(s: State): [number, number, number, number] {
  const key = s.seed + ':' + Math.floor(s.time / 2); if (key === krKey) return kr; krKey = key;
  let x0 = s.w, y0 = s.h, x1 = -1, y1 = -1; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.explored[y * s.w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  kr = [x0, y0, x1, y1]; return kr;
}
/** Zoom that makes the explored land fill a window of this size. */
export function fitKnown(s: State, vw: number, vh: number) { const [bw, bh] = knownBox(s); return Math.min(vw / bw, vh / bh); }
/** Width in CSS px of the open right-hand panel on wide screens (0 when none): the camera may pan that much further east, so land behind the panel can be brought into the free map. */
function panelW() { const de = document.documentElement; if (!de.classList.contains('wide')) return 0; const b = document.getElementById('bottom'), open = (document.getElementById('sheet')?.childElementCount ?? 0) > 0 || (document.getElementById('cmd')?.childElementCount ?? 0) > 0 || document.getElementById('event')?.style.display !== 'none'; return b && open ? Math.max(0, W - (b.getBoundingClientRect().left - (document.getElementById('app')?.getBoundingClientRect().left ?? 0))) : 0; }
export function clampCam() {
  const s = app.s; if (!s) return; const c = app.cam; const big = W >= 600; // tablets and desktops: zoom in further, and never out to a small island in the fog
  let lo = 0.34; if (big) lo = Math.max(lo, Math.min(1, 0.85 * fitKnown(s, W - (W >= 900 ? 390 : 0), H)));
  c.z = Math.max(lo, Math.min(big ? 2 : 1.5, c.z));
  const mw = s.w * TS, mh = s.h * TS, vw = W / c.z, vh = H / c.z, pad = 3 * TS;
  const pw = big ? panelW() / c.z : 0; c.x = Math.max(-pad, Math.min(mw - vw + pad + pw, c.x)); c.y = Math.max(-pad - 100 / c.z, Math.min(mh - vh + pad + 260 / c.z, c.y));
  if (big) { const [x0, y0, x1, y1] = knownRect(s), mx = vw * 0.18, my = vh * 0.18; /* the explored land always keeps a good part of the view: at most 18% of it may be unexplored on each side */ if (x1 >= x0) { const lx = (x0 - 1) * TS - mx, hx = (x1 + 2) * TS + mx - vw + pw, ly = (y0 - 1) * TS - my, hy = (y1 + 2) * TS + my - vh; c.x = hx >= lx ? Math.max(lx, Math.min(hx, c.x)) : (lx + hx) / 2; c.y = hy >= ly ? Math.max(ly, Math.min(hy, c.y)) : (ly + hy) / 2; } }
}
const h2 = (x: number, y: number, k = 0) => { let h = (x * 374761393 + y * 668265263 + k * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function region(x: number, y: number, k: number) { // smooth, patchy value for picking texture variants
  const f = (a: number, b: number) => h2(a, b, k); const gx = x / 5, gy = y / 5, xi = Math.floor(gx), yi = Math.floor(gy), u = gx - xi, v = gy - yi;
  return f(xi, yi) * (1 - u) * (1 - v) + f(xi + 1, yi) * u * (1 - v) + f(xi, yi + 1) * (1 - u) * v + f(xi + 1, yi + 1) * u * v;
}

// ---- which painting stands for a building ----
const FOUR = new Set(['farm', 'lumber', 'quarry', 'monastery', 'barracks', 'wall', 'tower']);
const THREE = new Set(['mine', 'market', 'granary', 'infirmary']);
export function buildingSprite(s: State, b: { type: BType; owner: number; stage?: number; tier?: number }, eraOverride?: number): string {
  const k = s.kingdoms[b.owner]; const era = eraOverride ?? k.era; let id: string = b.type; const tier = b.tier ?? 1;
  // buildings with upgrade tiers wear the art of their tier, not of the age: tier 2 the late art, tier 3 the Renaissance art
  if (TIERS[b.type] && b.type !== 'cottage') { id = tier >= 3 ? b.type + '_e3' : tier === 2 ? b.type + '_late' : FOUR.has(b.type) && era >= 1 ? b.type + '_e1' : b.type; return frames[id] ? id : b.type; }
  if (b.type === 'cottage') { id = `cottage_${tier >= 3 ? 3 : tier === 2 ? 2 : Math.min(1, era)}`; return frames[id] ? id : 'cottage_0'; }
  if (b.type === 'keep') { const st = STYLES.findIndex(x => x.color === k.color); id = st > 0 && !k.human ? `keepr${st}_${era < 2 ? 'a' : 'b'}` : `keep_${era}`; if (!frames[id]) id = `keep_${era}`; }
  else if (FOUR.has(b.type)) id = era === 0 ? b.type : era === 1 ? b.type + '_e1' : era === 2 ? b.type + '_late' : b.type + '_e3';
  else if (THREE.has(b.type)) id = era <= 1 ? b.type : era === 2 ? b.type + '_late' : b.type + '_e3';
  else if (b.type === 'university') id = era >= 3 ? 'university_e3' : 'university';
  else if (b.type === 'cathedral') { const st = b.stage ?? CATHEDRAL_STAGES; id = st >= CATHEDRAL_STAGES ? 'cathedral' : st <= 1 ? 'cathedral_1' : st === 2 ? 'cathedral_2' : 'cathedral_3'; }
  return frames[id] ? id : frames[b.type] ? b.type : id;
}
const SIZE: Record<string, number> = { keep: 1.75, cathedral: 1.95, wall: 1.08, tower: 1.2, university: 1.45, market: 1.35, monastery: 1.4 };

// ---- particles & transient visuals (never saved) ----
interface P { x: number; y: number; vx: number; vy: number; life: number; max: number; id: string; size: number; grow: number; rot: number; spin: number; a: number; g: number; }
const parts: P[] = [];
function emit(id: string, x: number, y: number, o: Partial<P> = {}) { if (parts.length > (lowFx ? 60 : 160) || (lowFx && Math.random() < 0.5)) return; /* thinned first when frames run slow, before the picture loses sharpness */ /* 160 is plenty on a phone; more only cost frames in big fights */ parts.push({ x, y, vx: 0, vy: 0, life: 0, max: 1, id, size: 20, grow: 0, rot: 0, spin: 0, a: 1, g: 0, ...o }); }
// per company on screen: drawn position and gait, plus what reading a fight needs (last hp seen, when it was last hurt, harm not yet shown as a "-N")
const cvis = new Map<number, { x: number; y: number; face: number; walk: number; shot: number; hp?: number; hurt?: number; acc?: number; accT?: number }>();
const bvis = new Map<number, { done: boolean; pop: number; hp: number; hit: number }>();
let vis = new Uint8Array(0), terr = new Int8Array(0), visT = -1, lastN = -1;
let placeCache: { key: string; list: { x: number; y: number; v: number; ok: boolean }[]; best: number } = { key: '', list: [], best: 0 };
export let shake = 0; export const addShake = (v: number) => { if (app.settings.shake !== false) shake = Math.max(shake, v); }; // off in Settings (reduced motion)

// ---- sprites pre-scaled to the current zoom: drawing a big atlas frame scaled down, ~150 times a frame, was most of a battle frame's cost.
//      Each sprite is drawn once at its on-screen pixel size and then blitted nearly 1:1. Rebuilt lazily after the zoom has been still for a moment.
const sprC = new Map<string, HTMLCanvasElement>(); let sprK = 0, sprKAt = 0, sprBytes = 0;
function sprImg(id: string, f: number[], w: number): HTMLCanvasElement | null {
  const k = app.cam.z * dpr, now = performance.now(); if (Math.abs(k - sprK) > 1e-6) { sprK = k; sprKAt = now; sprC.clear(); sprBytes = 0; return null; } if (now - sprKAt < 250) return null; // pinching: draw straight from the atlas
  const px = Math.max(8, Math.round(w * k / 2) * 2); if (px > f[2]) return null; const key = id + '|' + px; let c = sprC.get(key);
  if (!c) { if (sprBytes > 24 * 1048576) { sprC.clear(); sprBytes = 0; } c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d')!; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(atlas!, f[0], f[1], f[2], f[3], 0, 0, px, px); sprC.set(key, c); sprBytes += px * px * 4; }
  return c;
}
function spr(id: string, cx: number, by: number, w: number, o: { skew?: number; rot?: number; alpha?: number; sx?: number; sy?: number; clip?: number } = {}) {
  const f = frames[id]; if (!f || !atlas) { ctx.fillStyle = '#8a6a3c'; ctx.fillRect(cx - w / 3, by - w * 0.6, w / 1.5, w * 0.6); return; }
  const h = w; ctx.save(); ctx.translate(cx, by); if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  if (o.rot) ctx.rotate(o.rot); if (o.skew) ctx.transform(1, 0, o.skew, 1, 0, 0); if (o.sx || o.sy) ctx.scale(o.sx ?? 1, o.sy ?? 1);
  if (o.clip !== undefined) { const c = Math.max(0, Math.min(1, o.clip)); ctx.drawImage(atlas, f[0], f[1] + f[3] * (1 - c), f[2], f[3] * c, -w / 2, -h * c, w, h * c); }
  else { const pre = sprImg(id, f, w); if (pre) ctx.drawImage(pre, -w / 2, -h, w, h); else ctx.drawImage(atlas, f[0], f[1], f[2], f[3], -w / 2, -h, w, h); }
  ctx.restore();
}
// ---- soft-edged masks. Computed per pixel (the exact falloff a Gaussian blur gives a straight edge) because
//      ctx.filter does nothing in WebKit, which left every iPhone with hard-edged squares. Same result in every engine.
function erf(x: number) { const sg = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return sg * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); }
function softMask(S: number, inset: number, radius: number, sigma: number, rgb: [number, number, number] = [0, 0, 0]): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!, im = g.createImageData(S, S), d = im.data;
  const half = S / 2 - inset, r = Math.min(radius, half), k = 1 / (sigma * Math.SQRT2);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const qx = Math.abs(x + 0.5 - S / 2) - (half - r), qy = Math.abs(y + 0.5 - S / 2) - (half - r);
    const dist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; // signed distance to the rounded square
    const i = (y * S + x) * 4; d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = Math.round(255 * 0.5 * (1 - erf(dist * k)));
  }
  g.putImageData(im, 0, 0); return c;
}
let splatMask: HTMLCanvasElement | null = null;
function splat(id: string, tx: number, ty: number): HTMLCanvasElement | null {
  const t = tex[id]; if (!t) return null; const key = id + ':' + ((tx & 3) | ((ty & 3) << 2)); let c = splats.get(key); if (c) return c;
  const S = 160, tile = 80, pad = (S - tile) / 2, q = t.width / 4; c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) g.drawImage(t, (((tx + i) & 3)) * q, (((ty + j) & 3)) * q, q, q, pad + i * tile, pad + j * tile, tile, tile);
  splatMask ??= softMask(S, pad * 0.74, pad * 0.95, pad * 0.36);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(splatMask, 0, 0); splats.set(key, c); return c;
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { // ctx.roundRect is missing before iOS 16 / Chrome 99
  if ((g as any).roundRect) { g.roundRect(x, y, w, h, r); return; }
  r = Math.min(r, w / 2, h / 2); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// ---- cached ground. The meadow, its seam patches and every layered patch are static until land is explored or a
//      building goes up or down, so they are painted once into chunk canvases and blitted each frame. The unknown
//      (parchment fog with its torn edge) is cached the same way; watched/unwatched dimming is one tiny scaled image.
const CT = 4, CW = CT * TS; // tiles per chunk side (one repeat of the 4x4-tile textures), world px per chunk
interface Chunk { c: HTMLCanvasElement | null; key: number; used: number; empty: boolean; R: number }
// Chunk canvases are held to a memory budget that suits older iPhones (Safari caps all canvases together at a few hundred MB);
// past it, the least recently drawn chunks are freed. Chunks drawn this frame are never freed.
const CHUNK_BUDGET = 48 * 1048576; let chunkBytes = 0;
function freeChunk(ch: Chunk) { if (ch.c) { chunkBytes -= ch.c.width * ch.c.height * 4; ch.c.width = ch.c.height = 0; ch.c = null; } }
function trimChunks() {
  if (chunkBytes <= CHUNK_BUDGET) return; const all: [Map<string, Chunk>, string, Chunk][] = [];
  for (const m of [gChunks, fChunks]) for (const [id, ch] of m) if (ch.used !== frameNo) all.push([m, id, ch]);
  all.sort((a, b) => a[2].used - b[2].used); for (const [m, id, ch] of all) { if (chunkBytes <= CHUNK_BUDGET * 0.85) break; freeChunk(ch); m.delete(id); }
}
const gChunks = new Map<string, Chunk>(), fChunks = new Map<string, Chunk>(); let frameNo = 0, buildUntil = 0, keyEmpty = false, keyFull = false, lastKey = 0, warm = 8;
const chunkRes = () => { const want = app.cam.z * dpr; return want <= 0.5 ? 0.5 : want <= 0.75 ? 0.75 : want <= 1 ? 1 : want <= 1.5 ? 1.5 : 2; }; // 2 is the textures' own resolution
function chunkKey(s: State, cx: number, cy: number, fog: boolean): number { // changes exactly when what the chunk shows changes
  let h = fog ? 7 : 3, any = false, all = true, none = true; const m = fog ? 3 : 1;
  for (let y = cy * CT - m; y < cy * CT + CT + m; y++) for (let x = cx * CT - m; x < cx * CT + CT + m; x++) {
    const inside = x >= 0 && y >= 0 && x < s.w && y < s.h, i = y * s.w + x, e = inside && s.explored[i] === 1; if (inside) any = true; if (e) none = false;
    if (!e && x >= cx * CT - 1 && x <= cx * CT + CT && y >= cy * CT - 1 && y <= cy * CT + CT) all = false;
    h = (Math.imul(h, 31) + (e ? 1 : 0) + (!fog && inside && s.bAt[i] ? 2 : 0)) | 0;
  }
  keyEmpty = fog ? all : !any; keyFull = fog && none; return h; // full: nothing known anywhere near, the chunk is solid parchment
}
function chunkCanvas(ch: Chunk, cx: number, cy: number, R: number) {
  const size = Math.round(CW * R); ch.c ??= document.createElement('canvas'); chunkBytes += (size * size - ch.c.width * ch.c.height) * 4; ch.c.width = ch.c.height = size; ch.R = R;
  const g = ch.c.getContext('2d')!; g.setTransform(R, 0, 0, R, -cx * CW * R, -cy * CW * R); return g;
}
function buildGround(s: State, ch: Chunk, cx: number, cy: number, R: number) {
  const g = chunkCanvas(ch, cx, cy, R), ex = (x: number, y: number) => s.explored[y * s.w + x] === 1;
  const x0 = Math.max(0, cx * CT - 1), y0 = Math.max(0, cy * CT - 1), x1 = Math.min(s.w - 1, cx * CT + CT), y1 = Math.min(s.h - 1, cy * CT + CT);
  // one continuous meadow underneath everything; every other kind of ground is painted over it as a soft-edged
  // patch that bleeds half a tile into its neighbours, so nothing reads as a square
  const gt = tex.tex_grass, gq = gt ? gt.width / 4 : 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (gt) g.drawImage(gt, (x & 3) * gq, (y & 3) * gq, gq, gq, x * TS, y * TS, TS + 0.6, TS + 0.6); else { g.fillStyle = '#6fa84a'; g.fillRect(x * TS, y * TS, TS + 0.6, TS + 0.6); }
  }
  const SP = TS * 2, off = (SP - TS) / 2;
  // hide the repeat seams of the base texture with offset patches laid across them
  for (let y = Math.max(0, y0 - 1); y <= Math.min(s.h - 1, y1 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(s.w - 1, x1 + 1); x++) {
    if ((x & 3) === 0) { const c = splat('tex_grass', x + 2, y + 1); if (c) g.drawImage(c, x * TS - SP / 2, y * TS - off, SP, SP); }
    if ((y & 3) === 0) { const c = splat('tex_grass', x + 1, y + 2); if (c) g.drawImage(c, x * TS - off, y * TS - SP / 2, SP, SP); }
  }
  // layered patches, lowest first: meadow variants, fields, rock, forest floor, water, trodden earth
  const layers: [number, number, string][][] = [[], [], [], [], [], []];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!ex(x, y)) continue; const i = y * s.w + x, t = s.terrain[i];
    if (t === T.WATER || t === T.FORD) layers[4].push([x, y, 'tex_water']);
    else if (t === T.FERTILE) layers[1].push([x, y, 'tex_fertile']);
    else if (t === T.HILL) layers[2].push([x, y, 'tex_hill']);
    else if (t === T.FOREST) layers[3].push([x, y, 'tex_forest']);
    else { const rg = region(x, y, 3); if (rg < 0.4) layers[0].push([x, y, 'tex_grass2']); else if (rg > 0.62) layers[0].push([x, y, 'tex_grass3']); }
    if (s.bAt[i] && t !== T.HILL) layers[5].push([x, y, 'tex_dirt']);
  }
  layers.forEach((layer, li) => { g.globalAlpha = li === 0 ? 0.55 : li === 1 ? 0.92 : 1; for (const [x, y, id] of layer) { const c = splat(id, x, y); if (c) g.drawImage(c, x * TS - off + (h2(x, y, 11) - 0.5) * 14, y * TS - off + (h2(x, y, 12) - 0.5) * 14, SP, SP); } });
}
function buildFog(s: State, ch: Chunk, cx: number, cy: number, R: number, solid = false) {
  const g = chunkCanvas(ch, cx, cy, R), ex = (x: number, y: number) => !solid && x >= 0 && y >= 0 && x < s.w && y < s.h && s.explored[y * s.w + x] === 1;
  const SP = TS * 2, off = (SP - TS) / 2, fq = tex.tex_fog ? tex.tex_fog.width / 4 : 0;
  // solid parchment first, each tile also bleeding softly into its neighbours, then the torn edge beside known land on top:
  // the edge ring fades toward what is known but never lets the meadow show through on its far side
  const edges: [number, number][] = [];
  for (let y = cy * CT - 2; y <= cy * CT + CT + 1; y++) for (let x = cx * CT - 2; x <= cx * CT + CT + 1; x++) {
    if (ex(x, y)) continue;
    let edge = false; for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) if (ex(x + dx, y + dy)) { edge = true; break; }
    if (edge) { edges.push([x, y]); continue; }
    if (tex.tex_fog) g.drawImage(tex.tex_fog, (x & 3) * fq, (y & 3) * fq, fq, fq, x * TS, y * TS, TS + 0.6, TS + 0.6); else { g.fillStyle = '#3b2a1a'; g.fillRect(x * TS, y * TS, TS + 0.6, TS + 0.6); }
    { const v = region(x, y, 9) - 0.5; g.fillStyle = v > 0 ? `rgba(255,236,196,${(v * 0.34).toFixed(3)})` : `rgba(24,12,4,${(-v * 0.5).toFixed(3)})`; g.fillRect(x * TS, y * TS, TS + 0.6, TS + 0.6); } // drifting light and shade over the unexplored land, like cloud on an old map
    if (!solid) { const c = splat('tex_fog', x, y); if (c) g.drawImage(c, x * TS - off, y * TS - off, SP, SP); }
  }
  for (const [x, y] of edges) { const c = splat('tex_fog', x, y); if (c) g.drawImage(c, x * TS - off, y * TS - off, SP, SP); else { g.fillStyle = '#3b2a1a'; g.fillRect(x * TS, y * TS, TS + 0.6, TS + 0.6); } }
}
const solidFog = new Map<number, Chunk>(); let gBuiltAt = -1, fBuiltAt = -1;
function getChunk(map: Map<string, Chunk>, s: State, cx: number, cy: number, R: number, fog: boolean): Chunk | null {
  const key = chunkKey(s, cx, cy, fog); lastKey = key; if (keyEmpty) return null;
  if (keyFull) { let f = solidFog.get(R); if (!f) { f = { c: null, key: 0, used: 0, empty: false, R }; buildFog(s, f, 0, 0, R, true); solidFog.set(R, f); } return f; } // every solid chunk is the same picture
  const id = R + ':' + cx + ':' + cy; let ch = map.get(id);
  if (!ch || ch.key !== key) {
    // painting is spread over frames once the budget for this frame is spent: show the old picture, or the same
    // chunk at another resolution, rather than stall a pan or a pinch
    if (performance.now() > buildUntil && (fog ? fBuiltAt : gBuiltAt) === frameNo) { if (ch && ch.c) { ch.used = frameNo; return ch; } for (const r2 of [2, 1.5, 1, 0.75, 0.5]) { const o = map.get(r2 + ':' + cx + ':' + cy); if (o && o.c) { o.used = frameNo; return o; } } }
    if (!ch) { ch = { c: null, key: 0, used: 0, empty: false, R }; map.set(id, ch); }
    (fog ? buildFog : buildGround)(s, ch, cx, cy, R); ch.key = key; if (fog) fBuiltAt = frameNo; else gBuiltAt = frameNo; // at least one chunk of each layer a frame, however late: on a slow phone the veil, painted last, never had budget left and re-composed forever
  }
  ch.used = frameNo; return ch;
}
// paint every chunk that touches a device-pixel rectangle (world point p lands at p * k + o) into g
function paintChunks(g: CanvasRenderingContext2D, map: Map<string, Chunk>, s: State, fog: boolean, k: number, ox: number, oy: number, vw: number, vh: number) {
  // the parchment must reach every edge the camera can show (it may look past the map by different amounts on each side); ground stops at the map
  const R = chunkRes(), lim = (v: number, n: number) => fog ? v : Math.max(-1, Math.min(Math.ceil((n + 3) / CT), v)); let pending = false, drew = 0;
  const cx0 = lim(Math.floor(-ox / k / CW), s.w), cx1 = lim(Math.floor((vw - ox) / k / CW), s.w), cy0 = lim(Math.floor(-oy / k / CW), s.h), cy1 = lim(Math.floor((vh - oy) / k / CW), s.h);
  g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'low'; // chunk edges are snapped to whole device pixels so neighbours meet without a hairline
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    if (!fog) { chunkKey(s, cx, cy, true); if (keyFull) continue; } // ground that solid fog will cover is neither painted nor drawn
    const ch = getChunk(map, s, cx, cy, R, fog); if (!ch || !ch.c) continue; if (ch.R !== R || (ch !== solidFog.get(R) && ch.key !== lastKey)) pending = true;
    const X0 = Math.round(cx * CW * k + ox), X1 = Math.round((cx + 1) * CW * k + ox), Y0 = Math.round(cy * CW * k + oy), Y1 = Math.round((cy + 1) * CW * k + oy);
    g.drawImage(ch.c, X0, Y0, X1 - X0, Y1 - Y0); drew++;
  }
  trimChunks();
  return { pending, drew };
}
// ---- view layers. The chunks are composed into two screen-sized pictures at device resolution: the ground, and the
//      veil over it (dimmed unwatched land + parchment fog). A still or gently panning camera then costs two unscaled
//      copies a frame; the chunks are only re-composed when the view leaves the layer's margin, zooms, or its content changes.
const LM = 128; // spare device pixels around the screen that a pan can use before the layer is re-composed
interface Layer { c: HTMLCanvasElement | null; k: number; ox: number; oy: number; sig: number; ok: boolean; blank: boolean; at?: number; far?: boolean; baked?: boolean }
// zoomed out (z <= 0.6) the trees, hills, fords and the light on the water are baked into the ground layer, still, instead of
// being drawn (and swayed) one by one every frame: hundreds of sprites a frame on a slow phone, for detail too small to see move
let farNow = false;
const groundL: Layer = { c: null, k: 0, ox: 0, oy: 0, sig: 0, ok: false, blank: false }, veilL: Layer = { c: null, k: 0, ox: 0, oy: 0, sig: 0, ok: false, blank: false };
let sigDim = false;
function regionSig(s: State, fog: boolean, k: number, ox: number, oy: number, vw: number, vh: number): number { // changes exactly when the picture would
  const x0 = Math.floor(-ox / k / TS) - 2, x1 = Math.floor((vw - ox) / k / TS) + 2, y0 = Math.floor(-oy / k / TS) - 2, y1 = Math.floor((vh - oy) / k / TS) + 2; let h = 17; sigDim = false;
  for (let y = Math.max(0, y0); y <= Math.min(s.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(s.w - 1, x1); x++) {
    const i = y * s.w + x, e = s.explored[i] === 1; let b = e ? 1 : 0; if (fog) { if (e && !vis[i]) { b |= 2; sigDim = true; } } else if (s.bAt[i]) b |= 4; h = (Math.imul(h, 31) + b + 1) | 0;
  }
  return h;
}
function drawLayer(L: Layer, s: State, fog: boolean, camX: number, camY: number) {
  const bw = cv.width, bh = cv.height, k = app.cam.z * dpr, w = bw + 2 * LM, h = bh + 2 * LM, rx = Math.round(camX), ry = Math.round(camY);
  if (!L.c) L.c = document.createElement('canvas'); if (L.c.width !== w || L.c.height !== h) { L.c.width = w; L.c.height = h; L.ok = false; }
  const same = L.k === k && Math.abs(rx - L.ox) <= LM && Math.abs(ry - L.oy) <= LM && (fog || !!L.far === farNow), fits = L.ok && same; const tnow = performance.now();
  // while chunks are still being painted (after a load or a jump) the partial picture is re-composed every 150 ms, not every frame;
  // the veil (fog and the dimming of unwatched land) changes with every step a company takes, so it is re-composed at most every 0.4 s while the view fits
  const waitPending = same && !L.ok && tnow - (L.at ?? 0) < 150;
  if (!waitPending && (!fits || ((!fog || tnow - (L.at ?? 0) > (farNow || lowFx ? 1200 : 400)) && regionSig(s, fog, k, L.ox + LM, L.oy + LM, w, h) !== L.sig))) { L.at = tnow;
    const g = L.c.getContext('2d')!; L.ox = rx; L.oy = ry; L.k = k; L.sig = regionSig(s, fog, k, rx + LM, ry + LM, w, h); const dim = sigDim;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    if (fog && dim && dimC) { g.setTransform(k, 0, 0, k, rx + LM, ry + LM); g.imageSmoothingEnabled = true; g.drawImage(dimC, 0, 0, s.w * TS, s.h * TS); }
    const r = paintChunks(g, fog ? fChunks : gChunks, s, fog, k, rx + LM, ry + LM, w, h); L.ok = !r.pending; L.blank = r.drew === 0 && !(fog && dim);
    if (!fog) { L.far = farNow; L.baked = farNow && !r.pending && r.drew > 0; if (L.baked) bakeTerrain(g, s, k, rx + LM, ry + LM, w, h); }
  }
  if (L.blank) return;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L.c, rx - L.ox - LM, ry - L.oy - LM); ctx.restore();
}
function bakeTerrain(g: CanvasRenderingContext2D, s: State, k: number, ox: number, oy: number, vw: number, vh: number) {
  const x0 = Math.max(0, Math.floor(-ox / k / TS) - 1), x1 = Math.min(s.w - 1, Math.floor((vw - ox) / k / TS) + 1), y0 = Math.max(0, Math.floor(-oy / k / TS) - 1), y1 = Math.min(s.h - 1, Math.floor((vh - oy) / k / TS) + 2);
  const keep = ctx; ctx = g; g.setTransform(k, 0, 0, k, ox, oy); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium';
  try {
    const SP = TS * 2, off = (SP - TS) / 2; if (tex.tex_water2) { g.globalAlpha = 0.42; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = s.terrain[y * s.w + x]; if ((t !== T.WATER && t !== T.FORD) || s.explored[y * s.w + x] !== 1) continue; const c = splat('tex_water2', x + 1, y + 2); if (c) g.drawImage(c, x * TS - off, y * TS - off, SP, SP); } g.globalAlpha = 1; }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (s.explored[y * s.w + x] === 1 && !terrainSprite(s, x, y, 0, false) && !s.bAt[y * s.w + x] && app.cam.z > 0.5) drawDecor(s, x, y, s.terrain[y * s.w + x], h2(x, y, 1), 0); // the tufts, stones and flowers too (still)
  } finally { ctx = keep; g.setTransform(1, 0, 0, 1, 0, 0); }
}
// a tree, hill or ford standing on tile (x, y); false when the tile has none
function terrainSprite(s: State, x: number, y: number, now: number, sway: boolean): boolean {
  const i = y * s.w + x, t = s.terrain[i], cx = (x + 0.5) * TS, by = (y + 0.98) * TS, r = h2(x, y, 1);
  if (t === T.FOREST) { const v = r < 0.34 ? 'forest' : r < 0.6 ? 'forest_2' : r < 0.82 ? 'forest_3' : r < 0.93 ? 'forest_5' : 'forest_4'; spr(frames[v] ? v : 'forest', cx + (h2(x, y, 2) - 0.5) * 8, by + 3, TS * (1.3 + r * 0.14), sway ? { skew: Math.sin(now * 0.9 + x * 1.7 + y) * 0.022 } : {}); return true; }
  if (t === T.HILL && !s.bAt[i]) { const v = r < 0.45 ? 'hill' : r < 0.85 ? 'hill_2' : 'hill_3'; spr(frames[v] ? v : 'hill', cx, by, TS * 1.22); return true; }
  if (t === T.FORD) { spr('ford', cx, by + 2, TS * 1.12); return true; }
  return false;
}
function dropChunks() { warm = 8; groundL.ok = veilL.ok = false; for (const m of [gChunks, fChunks]) { for (const ch of m.values()) freeChunk(ch); m.clear(); } }
// known-but-unwatched land: two pixels a tile, stretched with smoothing, gives one soft-edged veil in a single draw
let dimC: HTMLCanvasElement | null = null, dimAny = false;
function buildDim(s: State) {
  const w = s.w * 2, h = s.h * 2; if (!dimC) dimC = document.createElement('canvas'); if (dimC.width !== w || dimC.height !== h) { dimC.width = w; dimC.height = h; }
  const g = dimC.getContext('2d')!, im = g.createImageData(w, h), d = im.data; dimAny = false;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const i = y * s.w + x, on = s.explored[i] === 1 && !vis[i]; if (on) dimAny = true;
    for (let q = 0; q < 4; q++) { const j = ((y * 2 + (q >> 1)) * w + x * 2 + (q & 1)) * 4; d[j] = 20; d[j + 1] = 13; d[j + 2] = 6; d[j + 3] = on ? 104 : 0; } }
  g.putImageData(im, 0, 0);
}
function recomputeVis(s: State) {
  const n = s.w * s.h; if (vis.length !== n) { vis = new Uint8Array(n); terr = new Int8Array(n); }
  vis.fill(0); terr.fill(0);
  const mark = (cx: number, cy: number, r: number) => { for (let y = Math.max(0, cy - r); y <= Math.min(s.h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(s.w - 1, cx + r); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 1) vis[y * s.w + x] = 1; };
  for (const b of s.buildings) {
    if (b.owner === 0) mark(b.x, b.y, b.type === 'tower' ? 6 : b.type === 'keep' ? 5 : 3);
    for (let y = Math.max(0, b.y - 2); y <= Math.min(s.h - 1, b.y + 2); y++) for (let x = Math.max(0, b.x - 2); x <= Math.min(s.w - 1, b.x + 2); x++) { const i = y * s.w + x; if (!terr[i]) terr[i] = b.owner + 1; }
  }
  for (const c of s.companies) if (c.owner === 0) mark(Math.floor(c.x), Math.floor(c.y), 4);
  buildDim(s);
}
export const isVisible = (s: State, x: number, y: number) => vis[y * s.w + x] === 1;

export function placeTiles(s: State, type: BType) {
  const key = type + ':' + s.buildings.length + ':' + Math.floor(s.time / 2);
  if (placeCache.key === key) return placeCache;
  const k = s.kingdoms[0]; const list: { x: number; y: number; v: number; ok: boolean }[] = []; let best = 0;
  if (unlockedB(k, type)) for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { if (canPlace(s, k, type, x, y)) continue; const v = yieldAt(s, 0, type, x, y).v; best = Math.max(best, v); list.push({ x, y, v, ok: true }); }
  placeCache = { key, list, best }; return placeCache;
}

export function draw(dt: number, now: number) {
  if (!ctx) return;
  const s = app.s; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#1a120b'; ctx.fillRect(0, 0, W, H); if (!s) return;
  watchFrameTime(dt); frameNo++; buildUntil = performance.now() + (warm-- > 0 ? 60 : 7) /* the first frames of a realm may paint more, but never stall for long: chunks arrive over a few frames */; // the first frames of a realm may paint everything in view
  if (visT !== s.tick && (s.tick % 2 === 0 || lastN !== s.buildings.length || visT < 0 || frameNo % 30 === 0)) { recomputeVis(s); visT = s.tick; lastN = s.buildings.length; }
  const z = app.cam.z; shake = Math.max(0, shake - dt * 14);
  const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
  ctx.setTransform(dpr * z, 0, 0, dpr * z, (-app.cam.x * z + sx) * dpr, (-app.cam.y * z + sy) * dpr);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = z * dpr >= 1.1 ? 'low' : 'medium'; // mip-mapped scaling only matters (and only costs) when sprites are drawn well under their own size
  const x0 = Math.max(0, Math.floor(app.cam.x / TS) - 1), y0 = Math.max(0, Math.floor(app.cam.y / TS) - 2), x1 = Math.min(s.w - 1, Math.ceil((app.cam.x + W / z) / TS) + 1), y1 = Math.min(s.h - 1, Math.ceil((app.cam.y + H / z) / TS) + 2);
  const detail = z > 0.5; const ex = (x: number, y: number) => s.explored[y * s.w + x] === 1;
  // 1 + 2. ground, from the chunk cache (see buildGround), then the only part of it that moves: light on the water
  const camX = (-app.cam.x * z + sx) * dpr, camY = (-app.cam.y * z + sy) * dpr;
  farNow = z <= 0.6; drawLayer(groundL, s, false, camX, camY); const baked = farNow && !!groundL.baked && !groundL.blank;
  const SP = TS * 2, off = (SP - TS) / 2;
  if (tex.tex_water2 && !baked) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = s.terrain[y * s.w + x]; if ((t !== T.WATER && t !== T.FORD) || !ex(x, y)) continue; const c = splat('tex_water2', x + 1, y + 2); if (!c) continue; ctx.globalAlpha = 0.3 + 0.25 * Math.sin(now * 1.3 + x * 0.9 + y * 1.3); ctx.drawImage(c, x * TS - off + Math.sin(now * 0.6 + y) * 2, y * TS - off, SP, SP); }
  ctx.globalAlpha = 1;
  // a hard winter whitens your valley (one fill, cheap); snow falls in front of the sprites below
  const winter = s.kingdoms[0] && s.time < s.kingdoms[0].famineUntil; if (winter) { ctx.fillStyle = 'rgba(232,242,255,0.34)'; ctx.fillRect(x0 * TS, y0 * TS, (x1 - x0 + 1) * TS, (y1 - y0 + 1) * TS); }
  // 3. borders of each realm's lands: one path and one stroke per realm
  ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.setLineDash([2, 9]);
  for (let o = 1; o <= s.kingdoms.length; o++) {
    let any = false; ctx.beginPath();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (terr[y * s.w + x] !== o || !ex(x, y)) continue; any = true;
      if (x + 1 >= s.w || terr[y * s.w + x + 1] !== o) { ctx.moveTo((x + 1) * TS - 1.5, y * TS); ctx.lineTo((x + 1) * TS - 1.5, (y + 1) * TS); }
      if (x === 0 || terr[y * s.w + x - 1] !== o) { ctx.moveTo(x * TS + 1.5, y * TS); ctx.lineTo(x * TS + 1.5, (y + 1) * TS); }
      if (y + 1 >= s.h || terr[(y + 1) * s.w + x] !== o) { ctx.moveTo(x * TS, (y + 1) * TS - 1.5); ctx.lineTo((x + 1) * TS, (y + 1) * TS - 1.5); }
      if (y === 0 || terr[(y - 1) * s.w + x] !== o) { ctx.moveTo(x * TS, y * TS + 1.5); ctx.lineTo((x + 1) * TS, y * TS + 1.5); }
    }
    if (any) { ctx.strokeStyle = s.kingdoms[o - 1].color + 'e6'; ctx.stroke(); }
  }
  ctx.setLineDash([]);
  // 4. placement hints under the sprites
  if (app.place) drawPlacement(s, now);
  // 4b. the roads' projects (sim/projects.ts): capture rings and their sprites, under the companies that stand on them
  if (s.proj) for (const p of s.proj) if (p.y >= y0 - 1 && p.y <= y1 + 1 && p.x >= x0 - 1 && p.x <= x1 + 1 && ex(p.x, p.y)) drawProject(s, p, now, false);
  // 5. everything standing on the ground, back to front
  const byRow: Record<number, (Building | Company)[]> = {};
  for (const b of s.buildings) if (b.y >= y0 && b.y <= y1 && b.x >= x0 - 1 && b.x <= x1 + 1 && ex(b.x, b.y)) (byRow[b.y] ??= []).push(b);
  for (const c of s.companies) { const ty = Math.floor(c.y), tx = Math.floor(c.x); if (ty < y0 || ty > y1 || tx < 0 || ty < 0 || tx >= s.w || ty >= s.h) continue; if (c.owner !== 0 && !vis[ty * s.w + tx]) continue; (byRow[ty] ??= []).push(c); }
  if (s.camps) for (const cp of s.camps) if (cp.y >= y0 && cp.y <= y1 && ex(cp.x, cp.y)) (byRow[cp.y] ??= [] as any).push(cp as any);
  if (s.sites) for (const st of s.sites) if (st.y >= y0 && st.y <= y1 && ex(st.x, st.y)) (byRow[st.y] ??= [] as any).push(st as any); // villages, ruins and caches in the fog (diplomacy)
  for (const r of s.rubble) if (ex(r.x, r.y) && !s.bAt[r.y * s.w + r.x]) { const age = s.time - r.t; if (age < 90) { if (age < 0.4 && r.x >= x0 && r.x <= x1 && r.y >= y0 && r.y <= y1) sfx.collapse(); spr('rubble', (r.x + 0.5) * TS, (r.y + 0.95) * TS, TS * 1.1, { alpha: Math.min(1, (90 - age) / 30) }); if (detail && age < 40 && Math.random() < dt * 1.5) emit('fx_smoke', (r.x + 0.5) * TS, (r.y + 0.5) * TS, { vy: -14, vx: 5, max: 2.2, size: 16, grow: 16, a: 0.6 }); } }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!ex(x, y)) continue; const i = y * s.w + x, t = s.terrain[i];
      if (t === T.FOREST || t === T.HILL || t === T.FORD) { if (!baked) terrainSprite(s, x, y, now, true); }
      else if (!s.bAt[i] && detail && !baked) drawDecor(s, x, y, t, h2(x, y, 1), now);
    }
    const row = byRow[y]; if (!row) continue; row.sort((a, b) => a.y - b.y);
    for (const e of row) if ('sk' in e) drawSite(s, e as unknown as Site, now); else if ('gar' in e) drawCamp(s, e as unknown as Camp, now, dt, detail); else if ('type' in e && (e as Building).maxHp !== undefined && 'prog' in e) drawBuilding(s, e as Building, now, dt, detail); else drawCompany(s, e as Company, now, dt, detail);
  }
  siteLabels(s, ex);
  if (s.proj) for (const p of s.proj) if (p.x >= x0 - 1 && p.x <= x1 + 1 && p.y >= y0 - 1 && p.y <= y1 + 1 && ex(p.x, p.y)) drawProject(s, p, now, true); // the sprite above trees and roofs, so it is never hidden
  if (s.proj) for (const p of s.proj) if (ex(p.x, p.y) && p.y >= y0 - 1 && p.y <= y1 + 1) { const t = projLabel(s, p); if (t) label(t, (p.x + 0.5) * TS, (p.y + 0.98) * TS + (p.kind === 'manuscript' ? 16 : ZONE * TS * 0.55 + 14), '#000'); }
  if (winter && detail) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; const vw = (x1 - x0 + 1) * TS, vh = (y1 - y0 + 1) * TS; ctx.beginPath(); for (let i = 0; i < 46; i++) { const fx = x0 * TS + ((h2(i, 7, 3) * vw + Math.sin(now * 0.7 + i) * 18) % vw), fy = y0 * TS + ((h2(i, 9, 5) * vh + now * (22 + 14 * h2(i, 3, 1))) % vh), rr = 1.6 + 1.6 * h2(i, 1, 2); ctx.moveTo(fx + rr, fy); ctx.arc(fx, fy, rr, 0, 6.3); } ctx.fill(); }
  if (app.place) drawPlacement(s, now, true); // yield numbers again, above the sprites, so trees and haystacks cannot hide them
  // 6. particles
  const pvx0 = app.cam.x - 40, pvy0 = app.cam.y - 40, pvx1 = app.cam.x + W / z + 40, pvy1 = app.cam.y + H / z + 40;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life += dt; if (p.life >= p.max) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.rot += p.spin * dt; const k = p.life / p.max;
    if (p.x < pvx0 || p.x > pvx1 || p.y < pvy0 || p.y > pvy1) continue; // off screen: moved on, not drawn
    ctx.globalAlpha = p.a * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85); const sz = p.size + p.grow * k;
    spr(p.id, p.x, p.y + sz / 2, sz, { rot: p.rot }); ctx.globalAlpha = 1;
  }
  // 7. fog of war: known-but-unwatched land is dimmed; the unknown is old map parchment with a soft torn edge (cached chunks)
  drawLayer(veilL, s, true, camX, camY);
  // 8. drifting cloud shadows
  ctx.fillStyle = 'rgba(20,20,40,0.07)';
  if (!lowFx) for (let i = 0; i < 5; i++) { const cw = 420 + i * 90, px = ((now * (9 + i * 2) + i * 700) % (s.w * TS + cw * 2)) - cw, py = (h2(i, 9) * s.h * TS + Math.sin(now * 0.05 + i) * 80); ctx.beginPath(); ctx.ellipse(px, py, cw / 2, cw / 4.2, 0, 0, 7); ctx.fill(); }
  // 9. selection & orders above everything
  drawOverlays(s, now);
  combatFx(s); drawBattleFx(s, dt, now); // fights: damage numbers, keep and tower arrows, who-is-winning bars, "Forming up"
  drawMissionFx(dt, now);
}

function drawDecor(s: State, x: number, y: number, t: number, r: number, now: number) {
  const cx = (x + 0.5) * TS, by = (y + 0.9) * TS; const q = h2(x, y, 5); const ox = (h2(x, y, 6) - 0.5) * 22, oy = (h2(x, y, 8) - 0.5) * 14;
  if (t === T.WATER) { if (q < 0.035) spr('decor_14', cx + Math.sin(now * 0.3 + r * 9) * 9, by - 8 + Math.sin(now * 1.7 + r * 5) * 1.5, 34); else if (q < 0.055) spr('decor_13', cx + Math.sin(now * 0.2 + r * 7) * 10, by - 6 + Math.sin(now * 1.2 + r) * 1.5, 40, { rot: Math.sin(now * 0.9 + r * 3) * 0.05 }); else if (q < 0.12) spr('decor_3', cx + ox, by + oy * 0.4, 30, { skew: Math.sin(now * 1.4 + x) * 0.05 }); return; }
  if (t === T.FERTILE) { if (q < 0.07) spr('decor_10', cx + ox, by + oy, 34); else if (q < 0.11) spr('decor_15', cx + ox, by + oy, 30, { skew: Math.sin(now * 1.6 + x) * 0.05 }); return; }
  if (t !== T.GRASS) return;
  const hop = (sp: number) => Math.abs(Math.sin(now * sp + r * 20)) * (Math.sin(now * 0.37 + r * 50) > 0.6 ? 2.5 : 0);
  if (q < 0.05) spr('decor_1', cx + ox, by + oy, 30, { skew: Math.sin(now * 1.5 + x) * 0.04 });
  else if (q < 0.085) spr('decor_2', cx + ox, by + oy, 30);
  else if (q < 0.105) spr('decor_4', cx + ox + Math.sin(now * 0.12 + r * 30) * 6, by + oy - hop(5), 40);
  else if (q < 0.12) spr('decor_5', cx + ox + Math.sin(now * 0.08 + r * 30) * 4, by + oy, 42);
  else if (q < 0.132) spr('decor_6', cx + ox + Math.sin(now * 0.15 + r * 12) * 8, by + oy - hop(6), 42);
  else if (q < 0.15) spr('decor_15', cx + ox, by + oy, 30, { skew: Math.sin(now * 1.6 + x) * 0.05 });
  else if (q < 0.162) spr('decor_11', cx + ox, by + oy, 30);
  else if (q < 0.172) spr('decor_16', cx + ox * 0.4, by, 52, { skew: Math.sin(now * 0.9 + x) * 0.02 });
  else if (q < 0.178) spr('decor_7', cx, by, 54);
  else if (q < 0.184) spr('decor_8', cx, by, 56);
  else if (q < 0.19) spr('decor_9', cx + ox * 0.5, by, 34);
  else if (q < 0.195) { spr('decor_12', cx, by, 34); if (Math.random() < 0.02) emit('fx_smoke', cx - 4, by - 26, { vy: -12, vx: 4, max: 2, size: 8, grow: 12, a: 0.5 }); }
}

// which of your buildings can be upgraded right now (worked out a few times a second, not every frame)
// at most three marks, on the upgrades that would matter most and that you can pay for now (one per kind of building, the best placed first); worked out every few seconds
let upTick = -1; let upSet = new Set<number>();
function upMark(s: State, b: Building) {
  if (Math.abs(s.tick - upTick) >= 25) { upTick = s.tick; const k = s.kingdoms[0], r = k.rates, spare = k.pop - r.need; const homesFull = k.pop >= r.popCap - 2 && (r.idle ?? 0) < 5; const best = new Map<string, [number, number]>();
    for (const o of s.buildings) { if (o.owner !== 0 || !TIERS[o.type] || (o.tier ?? 1) > 1 || o.up !== undefined || o.prog < 1) continue; if (o.type === 'cottage' && !homesFull) continue;
      const u = upgradeInfo(s, k, o); if (!u.opts.some(x => x.ok && (x.def.workers - u.cur!.workers <= spare || o.type === 'cottage'))) continue;
      const v = o.type === 'cottage' ? 0.01 : yieldAt(s, 0, o.type, o.x, o.y).v; const cur = best.get(o.type); if (!cur || v > cur[1]) best.set(o.type, [o.id, v]); }
    upSet = new Set([...best.values()].sort((a, c) => c[1] - a[1]).slice(0, 3).map(x => x[0])); }
  return upSet.has(b.id);
}
function drawBuilding(s: State, b: Building, now: number, dt: number, detail: boolean) {
  const cx = (b.x + 0.5) * TS, by = (b.y + 0.98) * TS; const k = s.kingdoms[b.owner]; const w = TS * (SIZE[b.type] ?? 1.3);
  let v = bvis.get(b.id); const done = b.type === 'cathedral' ? true : b.prog >= 1;
  if (!v) { v = { done, pop: 0, hp: b.hp, hit: 0 }; bvis.set(b.id, v); }
  if (done && !v.done) { v.done = true; v.pop = 0.45; if (b.owner === 0) sfx.built(); for (let i = 0; i < 7; i++) emit('fx_spark', cx + (Math.random() - 0.5) * w * 0.8, by - Math.random() * w * 0.8, { vy: -30, max: 0.7 + Math.random() * 0.5, size: 12 + Math.random() * 10, spin: 3 }); }
  if (b.hp < v.hp - 0.01) { v.hit = 0.25; if (b.owner === 0) hitSfx(); if (b.type === 'keep' && b.owner === 0) addShake(3); if (Math.random() < 0.3) emit('fx_dust', cx + (Math.random() - 0.5) * 30, by - 20 - Math.random() * 20, { vy: -10, max: 0.6, size: 18, grow: 14, a: 0.7 }); } v.hp = b.hp; v.hit = Math.max(0, v.hit - dt); v.pop = Math.max(0, v.pop - dt);
  const id = buildingSprite(s, b); const sc = 1 + Math.sin((v.pop / 0.45) * Math.PI) * 0.14 * (v.pop > 0 ? 1 : 0); const jx = v.hit > 0 ? Math.sin(now * 70) * 2 : 0;
  if (b.type === 'cathedral') {
    spr(id, cx + jx, by, w, { sx: sc, sy: sc });
    if (b.prog >= 0 && b.stage < CATHEDRAL_STAGES) { if (detail && Math.random() < dt * 3) emit('fx_dust', cx + (Math.random() - 0.5) * w * 0.6, by - Math.random() * w * 0.6, { vy: -8, max: 0.8, size: 12, grow: 14, a: 0.6 }); bar(cx, by + 4, w * 0.7, (b.stage + b.prog) / CATHEDRAL_STAGES, '#d9a531'); }
    else if (b.prog === -1) bar(cx, by + 4, w * 0.7, b.stage / CATHEDRAL_STAGES, '#8d8468');
  } else if (!done) {
    spr('site', cx, by, TS * 1.2, { alpha: 1 - b.prog * 0.7 }); spr(id, cx, by, w, { clip: b.prog, alpha: 0.95 });
    const hx = cx + Math.sin(now * 9 + b.id) * 10; if (detail && Math.random() < dt * 4) emit('fx_dust', hx, by - 8 - b.prog * w * 0.5, { vy: -10, max: 0.5, size: 8, grow: 10, a: 0.6 });
    bar(cx, by + 4, TS * 0.8, b.prog, '#d9a531');
  } else {
    const sway = b.type === 'farm' ? Math.sin(now * 1.3 + b.x) * 0.012 : 0;
    spr(id, cx + jx, by, w, { sx: sc, sy: sc, skew: sway });
    if (detail) {
      const ph = (now * 0.8 + h2(b.x, b.y) * 10) % 1.6;
      if ((b.type === 'cottage' || b.type === 'keep' || b.type === 'monastery' || b.type === 'infirmary' || b.type === 'university') && ph < dt * 0.8 * 1.01) emit('fx_smoke', cx + w * 0.12, by - w * 0.78, { vx: 7, vy: -16, max: 2.4, size: 9, grow: 16, a: 0.55 });
      if (b.type === 'market' && Math.random() < dt * 0.35) emit('fx_coin', cx + (Math.random() - 0.5) * 20, by - w * 0.6, { vy: -26, max: 1, size: 14, spin: 6 });
      if ((b.type === 'quarry' || b.type === 'mine' || b.type === 'lumber') && Math.random() < dt * 0.7) emit('fx_dust', cx + (Math.random() - 0.5) * 24, by - 14, { vy: -9, vx: 6, max: 0.9, size: 10, grow: 14, a: 0.5 });
      if (b.type === 'monastery' && Math.random() < dt * 0.12) emit('fx_spark', cx, by - w * 0.85, { vy: -14, max: 1.1, size: 12, spin: 2, a: 0.8 });
    }
  }
  const hurt = b.hp / b.maxHp;
  if (hurt < 0.6 && done) { const fl = 0.85 + Math.sin(now * 14 + b.id) * 0.15; spr('fire', cx - w * 0.14, by - w * 0.3, TS * 0.55 * fl, { sx: 1, sy: fl }); if (hurt < 0.3) spr('fire', cx + w * 0.18, by - w * 0.15, TS * 0.45 * fl); if (detail && Math.random() < dt * 3) { emit('fx_smoke', cx, by - w * 0.6, { vy: -22, vx: 8, max: 1.8, size: 14, grow: 22, a: 0.7 }); sfx.burn(); } }
  if (hurt < 0.999) bar(cx, by - w * 0.92, TS * 0.8, hurt, hurt > 0.5 ? '#4f9b46' : '#c8362f');
  // economy marks: plague in a cottage, an upgrade under way, an upgrade that can be bought right now
  if ((b.sick ?? 0) > 0) { ctx.save(); ctx.globalAlpha = 0.45 + Math.sin(now * 3 + b.id) * 0.12; ctx.fillStyle = '#7ccf3c'; ctx.beginPath(); ctx.ellipse(cx, by - w * 0.38, w * 0.44, w * 0.38, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = '#3f8f1c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, by - 2, w * 0.4, w * 0.16, 0, 0, 7); ctx.stroke(); ctx.restore(); if (detail && Math.random() < dt * 1.5) emit('fx_smoke', cx, by - w * 0.6, { vy: -10, max: 1.4, size: 10, grow: 12, a: 0.45 }); }
  if (b.up !== undefined && done) { spr('site', cx, by + 2, TS * 0.9, { alpha: 0.75 }); bar(cx, by + 4, TS * 0.8, b.up, '#6ab8ff'); if (detail && Math.random() < dt * 3) emit('fx_dust', cx + (Math.random() - 0.5) * w * 0.5, by - Math.random() * w * 0.5, { vy: -9, max: 0.6, size: 9, grow: 10, a: 0.6 }); }
  else if (b.owner === 0 && done && TIERS[b.type] && upMark(s, b)) { const ux = cx + w * 0.3, uy = by - w * 0.78 - Math.abs(Math.sin(now * 2.4 + b.id)) * 3, z = Math.max(1, 0.8 / Math.max(0.5, app.cam.z));
    ctx.fillStyle = '#f3c95a'; ctx.strokeStyle = '#5b3d12'; ctx.lineWidth = 2 * z; ctx.beginPath(); ctx.arc(ux, uy, 9 * z, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3b2708'; ctx.beginPath(); ctx.moveTo(ux, uy - 6 * z); ctx.lineTo(ux + 5 * z, uy); ctx.lineTo(ux + 2 * z, uy); ctx.lineTo(ux + 2 * z, uy + 5 * z); ctx.lineTo(ux - 2 * z, uy + 5 * z); ctx.lineTo(ux - 2 * z, uy); ctx.lineTo(ux - 5 * z, uy); ctx.closePath(); ctx.fill(); }
  // owner pip
  ctx.fillStyle = k.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx - TS * 0.36, by - TS * 0.12, b.type === 'keep' ? 7 : 4.5, 0, 7); ctx.fill(); ctx.stroke();
  if (b.type === 'keep' && (!k.human || app.cam.z < 0.6)) label(k.human ? 'Your keep' : k.name, cx, by + 14, k.color);
}
function bar(cx: number, y: number, w: number, f: number, col: string) { ctx.fillStyle = '#000a'; ctx.fillRect(cx - w / 2 - 1, y - 1, w + 2, 7); ctx.fillStyle = col; ctx.fillRect(cx - w / 2, y, w * Math.max(0, Math.min(1, f)), 5); }
/** A name on the map: white on a solid dark plate (about 15:1), so it reads over grass, snow and fields alike. */
function plate(ctx2: CanvasRenderingContext2D, txt: string, x: number, y: number, size: number) { const w = ctx2.measureText(txt).width + size * 0.8, h = size * 1.4; ctx2.fillStyle = '#1a120bdd'; ctx2.beginPath(); roundRect(ctx2, x - w / 2, y - size * 1.02, w, h, size * 0.4); ctx2.fill(); }
function label(t: string, x: number, y: number, col: string) { const z = app.cam.z, size = Math.round(13 / Math.max(0.6, z)); ctx.font = `700 ${size}px Georgia,serif`; ctx.textAlign = 'center'; plate(ctx, t, x, y, size); ctx.lineWidth = 3; ctx.strokeStyle = '#000c'; ctx.strokeText(t, x, y); ctx.fillStyle = '#fff'; ctx.fillText(t, x, y); void col; }

function drawCompany(s: State, c: Company, now: number, dt: number, detail: boolean) {
  let v = cvis.get(c.id); const wx = c.x * TS, wy = c.y * TS; if (!v) { v = { x: wx, y: wy, face: 1, walk: 0, shot: 0 }; cvis.set(c.id, v); }
  const dx = wx - v.x, dy = wy - v.y, d = Math.hypot(dx, dy); const moving = d > 0.6;
  if (d > TS * 3) { v.x = wx; v.y = wy; } else { const f = Math.min(1, dt * 9); v.x += dx * f; v.y += dy * f; }
  noteHurt(c, v, now); const hurt = app.cam.z >= 0.5 && v.hurt !== undefined && now - v.hurt < 0.16; // a blow lands: the company flinches and its ring flashes
  if (moving) { v.walk += d * 0.05 + dt * 2; if (Math.abs(dx) > 0.4) v.face = dx > 0 ? 1 : -1; if (detail && Math.random() < dt * 4) emit('fx_dust', v.x - v.face * 10, v.y + 6, { vy: -5, max: 0.5, size: 6, grow: 10, a: 0.45 }); }
  const out = c.owner < 0, k = out ? null : s.kingdoms[c.owner]; const fighting = s.time - c.fight < 0.6; const size = TS * (c.type === 'siege' ? 1.1 : c.type === 'knights' ? 1.08 : 0.98);
  const foeOfMine = c.owner !== 0 && hostile(s, 0, c.owner), sprite = c.type === 'bandits' ? 'militia' : c.type === 'brigands' ? 'archers' : c.type, ranged = c.type === 'archers' || c.type === 'brigands';
  let lx = 0, ly = 0, rot = 0, bob = 0, sqy = 1;
  // who or what are we hitting? used to aim lunges, arrows and stones
  let tx = 0, ty = 0, hasT = false;
  if (fighting) {
    let bd = 1e9; for (const e of s.companies) if (hostile(s, c.owner, e.owner)) { const dd = Math.hypot(e.x - c.x, e.y - c.y) - (e.id === c.tgt ? 10 : 0); if (dd < bd && dd < 4) { bd = dd; tx = e.x * TS; ty = e.y * TS; hasT = true; } }
    if (!hasT && s.camps) for (const cp of s.camps) { const dd = Math.hypot(cp.x + 0.5 - c.x, cp.y + 0.5 - c.y); if (dd < 3.4 && c.order.id === cp.id) { tx = (cp.x + 0.5) * TS; ty = (cp.y + 0.4) * TS; hasT = true; } }
    if (!hasT && out && c.order.id) { const b = getB(s, c.order.id); if (b) { tx = (b.x + 0.5) * TS; ty = (b.y + 0.4) * TS; hasT = true; } }
    if ((!hasT || c.type === 'siege') && (c.order.kind === 'raid' || c.order.kind === 'assault')) { let bb = 1e9; for (const b of s.buildings) if (b.owner === c.order.k) { const dd = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (dd < bb && dd < 4.5) { bb = dd; tx = (b.x + 0.5) * TS; ty = (b.y + 0.4) * TS; hasT = true; } } }
  }
  if (moving) { bob = Math.abs(Math.sin(v.walk)) * (c.type === 'knights' ? 4.5 : 3); rot = Math.sin(v.walk) * (c.type === 'siege' ? 0.02 : 0.05); }
  else if (!fighting) { sqy = 1 + Math.sin(now * 2.2 + c.id) * 0.018; // idle troops turn to face the nearest threat
    let bd = 6.5, fx = 0; for (const e of s.companies) if (hostile(s, c.owner, e.owner)) { const dd = Math.hypot(e.x - c.x, e.y - c.y); if (dd < bd) { bd = dd; fx = e.x - c.x; } } if (Math.abs(fx) > 0.15) v.face = fx > 0 ? 1 : -1; }
  if (fighting && hasT) {
    const ax = tx - v.x, ay = ty - v.y, al = Math.hypot(ax, ay) || 1; if (Math.abs(ax) > 2) v.face = ax > 0 ? 1 : -1; v.shot -= dt;
    if (ranged) { sqy = 1 + Math.sin(now * 9) * 0.03; if (v.shot <= 0) { v.shot = 0.75; const sp = 320; emit('fx_arrows', v.x, v.y - 18, { vx: ax / al * sp, vy: ay / al * sp, max: Math.min(0.9, al / sp), size: 22, rot: Math.atan2(ay, ax) + Math.PI / 4, a: 1 }); sfx.arrows(); } }
    else if (c.type === 'siege') { const cyc = (now * 0.7 + c.id * 0.3) % 1; rot = cyc < 0.15 ? -0.16 * (cyc / 0.15) : -0.16 * (1 - (cyc - 0.15) / 0.85); if (v.shot <= 0) { v.shot = 1.43; const T2 = Math.max(0.5, al / 260); emit('fx_stone', v.x, v.y - 30, { vx: ax / al * (al / T2), vy: ay / T2 - 0.5 * 420 * T2, g: 420, max: T2, size: 16, spin: 7 }); sfx.trebuchet(); sfx.impact(T2); } }
    else { const l = Math.max(0, Math.sin(now * (c.type === 'knights' ? 7 : 9) + c.id)); lx = ax / al * l * 9; ly = ay / al * l * 9; if (detail && Math.random() < dt * 5) emit('fx_spark', v.x + ax * 0.5 + (Math.random() - 0.5) * 14, v.y + ay * 0.5 - 14, { max: 0.3, size: 10, spin: 9 }); if (al < TS * 1.6) { spr('clash', v.x + ax * 0.5, v.y + ay * 0.5 + 6, 30 + Math.sin(now * 16) * 6, { alpha: 0.85, rot: Math.sin(now * 5) * 0.3 }); clashSfx(); } }
  }
  const sel = c.owner === 0 && app.sel.includes(c.id), eyed = app.selE === c.id, pz = 1 / Math.max(0.55, app.cam.z);
  // the ring says whose they are and what they are to you: yours (blue; white and pulsing when selected), hostile (red), at peace (pale, dashed)
  const rx = size * (sel ? 0.52 + Math.sin(now * 5) * 0.03 : 0.42), ry = size * (sel ? 0.25 : 0.2);
  if (sel && def0(c).range > 1.5) { const rg = rangeOf(s, c); ctx.strokeStyle = '#ffffff40'; ctx.lineWidth = 1.5 * pz; ctx.setLineDash([5, 7]); ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, rg * TS, rg * TS * 0.86, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); } // bowshot, faintly
  ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, rx, ry, 0, 0, 7);
  if (c.owner === 0) { ctx.fillStyle = k!.color + (sel ? 'ee' : '99'); ctx.fill(); ctx.strokeStyle = sel ? '#fff' : '#0006'; ctx.lineWidth = sel ? 3.5 * pz : 1.5; ctx.stroke(); if (sel) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2 * pz; ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, rx + 4 * pz, ry + 3 * pz, 0, 0, 7); ctx.stroke(); } }
  else if (foeOfMine) { ctx.fillStyle = out ? '#1a1414cc' : k!.color + 'aa'; ctx.fill(); ctx.strokeStyle = '#ff3b2e'; ctx.lineWidth = 3 * pz; ctx.stroke(); }
  else { ctx.fillStyle = k!.color + '55'; ctx.fill(); ctx.strokeStyle = '#f4f0e6'; ctx.lineWidth = 2 * pz; ctx.setLineDash([5 * pz, 4 * pz]); ctx.stroke(); ctx.setLineDash([]); }
  if (eyed) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2.5 * pz; ctx.setLineDash([6, 5]); ctx.lineDashOffset = now * 18; ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, rx + 7 * pz, ry + 5 * pz, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (hurt) { ctx.strokeStyle = c.owner === 0 ? '#ff5a4a' : '#fff2c0'; ctx.lineWidth = 4 * pz; ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, rx + 3 * pz, ry + 2 * pz, 0, 0, 7); ctx.stroke(); lx += (Math.random() - 0.5) * 4; }
  if (out) sprDark(sprite, v.x + lx, v.y + 14 - bob + ly, size, v.face, sqy, rot); else spr(sprite, v.x + lx, v.y + 14 - bob + ly, size, { sx: v.face, sy: sqy, rot });
  // (a second, additive sprite draw for the flash cost ~10 fps in big fights: the ring flash and flinch are enough)
  // pennant over foreign troops: red = at war with you, white = at peace, black = outlaws
  if (c.owner !== 0) { const px = v.x + size * 0.3, py = v.y - size * 0.62 - bob, h = 20 * Math.max(1, pz * 0.8), w = 15 * Math.max(1, pz * 0.8), fl = Math.sin(now * 6 + c.id) * 2;
    ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py + h * 0.55); ctx.lineTo(px, py - h * 0.6); ctx.stroke();
    ctx.fillStyle = out ? '#141010' : foeOfMine ? '#e2352a' : '#fbf8ee'; ctx.strokeStyle = out ? '#e8e0d0' : '#2a1c12'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py - h * 0.6); ctx.lineTo(px + w, py - h * 0.35 + fl); ctx.lineTo(px, py - h * 0.08); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (out) { ctx.fillStyle = '#e8e0d0'; ctx.beginPath(); ctx.arc(px + w * 0.33, py - h * 0.35 + fl * 0.3, 2.2, 0, 7); ctx.fill(); } }
  // health: on every company in a fight (or hurt, or selected), thick enough to read on a phone; yours green to red, theirs gold to red
  const hf = c.hp / c.maxHp; if (hf < 0.999 || sel || s.time - c.fight < 4) { const bw = size * 0.72, bh = 6 * Math.max(1, pz * 0.9), bx = v.x - bw / 2, byy = v.y - size * 0.86 - bob;
    ctx.fillStyle = '#000c'; ctx.fillRect(bx - 1.5, byy - 1.5, bw + 3, bh + 3); ctx.fillStyle = c.owner === 0 ? (hf > 0.5 ? '#5fbf4f' : hf > 0.25 ? '#e0a92e' : '#e2352a') : (hf > 0.5 ? '#e0c04a' : '#e2352a'); ctx.fillRect(bx, byy, bw * Math.max(0, Math.min(1, hf)), bh);
    if (hurt) { ctx.fillStyle = '#fff8'; ctx.fillRect(bx + bw * hf, byy, Math.min(bw * (1 - hf), 6), bh); }
    // nerve: a thin pale bar under the health bar while it is shaken
    if (c.mor !== undefined && c.mor < 99) { const mh = 3 * Math.max(1, pz * 0.9); ctx.fillStyle = '#000b'; ctx.fillRect(bx - 1, byy + bh + 1, bw + 2, mh + 2); ctx.fillStyle = c.mor < 40 ? '#ff9a4a' : '#bfe3ff'; ctx.fillRect(bx, byy + bh + 2, bw * c.mor / 100, mh); } }
  tacticsMarks(s, c, v, size, rx, ry, pz, bob, now);
}
// ---- tactics on the map: the ground under a company (a small mark at its ring), a shield wall, a charge, "Flanked!", a rout, a volley's target
// labels over companies this frame: one that would overlap another is moved up until it is clear
let labelBoxes: [number, number, number, number][] = [], labelFrame = -1;
function labelSpot(x: number, y: number, w: number, h: number): number {
  if (labelFrame !== frameNo) { labelFrame = frameNo; labelBoxes = []; }
  for (let i = 0; i < 4; i++) { const hit = labelBoxes.find(b => Math.abs(b[0] - x) < (b[2] + w) / 2 && Math.abs(b[1] - y) < (b[3] + h) / 2); if (!hit) break; y = hit[1] - (hit[3] + h) / 2 - 1; }
  labelBoxes.push([x, y, w, h]); return y;
}
function tacticsMarks(s: State, c: Company, v: { x: number; y: number }, size: number, rx: number, ry: number, pz: number, bob: number, now: number) {
  if (app.cam.z < 0.45) return; const t = terrainOf(s, c), ranged = U[c.type].range > 1.5;
  const mark = t === T.HILL && ranged ? ['▲', '#ffd24a'] : t === T.FOREST ? ['♣', '#9fe08a'] : t === T.FORD ? ['≈', '#8fd0ff'] : null;
  if (mark) drawTxt(mark[0], v.x + rx + 4 * pz, v.y + 8, 15, mark[1], pz);
  if (walled(s, c)) { ctx.strokeStyle = '#cfd8e6'; ctx.lineWidth = 5 * pz; ctx.setLineDash([9 * pz, 4 * pz]); ctx.beginPath(); ctx.ellipse(v.x, v.y + 6, rx + 6 * pz, ry + 5 * pz, 0, Math.PI * 0.05, Math.PI * 0.95); ctx.stroke(); ctx.setLineDash([]); }
  if (c.type === 'knights' && abilityOn(s, c)) { if (Math.random() < 0.5) emit('fx_dust', v.x + (Math.random() - 0.5) * 30, v.y + 8, { vy: -8, vx: (Math.random() - 0.5) * 30, max: 0.6, size: 12, grow: 16, a: 0.6 }); }
  if (c.type === 'siege' && abilityOn(s, c)) { const tk = c.order.kind === 'assault' ? s.kingdoms[c.order.k] : null, kb = tk ? getB(s, tk.keepId) : undefined; if (kb && Math.hypot(kb.x + 0.5 - c.x, kb.y + 0.5 - c.y) < U.siege.range + 0.5) { spr('fire', (kb.x + 0.3 + (c.id % 3) * 0.2) * TS, (kb.y + 0.75) * TS, TS * (0.45 + Math.sin(now * 13 + c.id) * 0.05)); if (Math.random() < 0.3) emit('fx_smoke', (kb.x + 0.5) * TS, (kb.y + 0.3) * TS, { vy: -20, vx: 6, max: 1.6, size: 12, grow: 18, a: 0.5 }); } }
  if (c.route !== undefined) { const fx = v.x - size * 0.3, fy = v.y - size * 0.7 - bob; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fx, fy + 18); ctx.lineTo(fx, fy - 10); ctx.stroke(); ctx.fillStyle = '#fbf8ee'; ctx.fillRect(fx, fy - 10, 13, 9); }
  // one word over a company, the most urgent: Routing, then Flanked, then its ability (Shield wall, Charge, Fire pots)
  const ly0 = v.y - size * 1.08 - bob;
  const lab: [string, number, string] | null = c.route !== undefined ? ['Routing', 12, '#ffb0a6'] : c.flank !== undefined && s.time - c.flank < 1.4 ? ['Flanked!', 13, '#ff6a5a'] : walled(s, c) ? [s.time - (c.fortHit ?? -9) < 2 ? `Shield wall · −${Math.round((1 - TACT.wallFort) * 100)}% arrows` : `Shield wall · −${Math.round((1 - TACT.wallTaken) * 100)}% harm`, 11, '#e6efff'] : c.type === 'knights' && abilityOn(s, c) ? ['Charge!', 12, '#ffd24a'] : c.type === 'siege' && abilityOn(s, c) ? ['Fire pots', 11, '#ffb070'] : null;
  const ly = lab ? labelSpot(v.x, ly0, lab[0].length * lab[1] * 0.55 * pz, lab[1] * 1.25 * pz) : ly0; // a label that would overlap a neighbour's is lifted above it
  if (c.route !== undefined) drawTxt('Routing', v.x, ly, 12, '#ffb0a6', pz);
  else if (c.flank !== undefined && s.time - c.flank < 1.4) drawTxt('Flanked!', v.x, ly - Math.abs(Math.sin(now * 8)) * 3, 13, '#ff6a5a', pz);
  else if (walled(s, c)) drawTxt(s.time - (c.fortHit ?? -9) < 2 ? `Shield wall · −${Math.round((1 - TACT.wallFort) * 100)}% arrows` : `Shield wall · −${Math.round((1 - TACT.wallTaken) * 100)}% harm`, v.x, ly, 11, '#e6efff', pz); // what the wall is doing, in numbers
  else if (c.type === 'knights' && abilityOn(s, c)) drawTxt('Charge!', v.x, ly, 12, '#ffd24a', pz);
  else if (c.type === 'siege' && abilityOn(s, c)) drawTxt('Fire pots', v.x, ly, 11, '#ffb070', pz);
  if (c.abT && (c.owner === 0 || !hostile(s, 0, c.owner) ? true : isVisible(s, Math.floor(c.abT.x), Math.floor(c.abT.y)))) { const x = c.abT.x * TS, y = c.abT.y * TS, r = VOLLEY.radius * TS; ctx.strokeStyle = c.owner === 0 ? '#ffd24a' : '#ff4a3a'; ctx.lineWidth = 3 * pz; ctx.setLineDash([8 * pz, 6 * pz]); ctx.lineDashOffset = -now * 40; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.86, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
}
// a volley lands, a charge strikes: effects from the sim's combat events, each shown once
let cevSeen = 0;
function combatFx(s: State) {
  if (!s.cev) return; for (const e of s.cev) { if (e.t <= cevSeen) continue; if (app.cam.z < 0.45) continue; const x = e.x * TS, y = e.y * TS;
    if (e.k === 'shock') { addShake(e.o === 0 ? 5 : 3); for (let i = 0; i < 8; i++) emit('fx_spark', x + (Math.random() - 0.5) * 40, y - Math.random() * 30, { max: 0.5, size: 14, spin: 9, vy: -30 }); }
    if (e.k === 'volley') { const c = s.companies.find(cc => cc.owner === e.o && cc.abT && Math.hypot(cc.x - e.x, cc.y - e.y) < 0.6); if (c && c.abT) { const tx = c.abT.x * TS, ty = c.abT.y * TS; for (let i = 0; i < 14; i++) { const ox = (Math.random() - 0.5) * VOLLEY.radius * TS * 1.6, oy = (Math.random() - 0.5) * VOLLEY.radius * TS * 1.3; emit('fx_arrows', tx + ox - 120, ty + oy - 260, { vx: 120 / 0.9, vy: 260 / 0.9, max: 0.9, size: 22, rot: Math.atan2(260, 120) + Math.PI / 4, a: 1 }); } sfx.arrows(); } }
  }
  cevSeen = s.cev.length ? s.cev[s.cev.length - 1].t : cevSeen;
}
const def0 = (c: Company) => U[c.type];
// ---- battles the human realm is in: clusters of its companies that fought in the last 3 s, the foes around them, and the odds (shared with the HUD chip in ui.ts)
export interface Battle { x: number; y: number; mine: Company[]; foes: Company[]; share: number; key: number }
let battles: Battle[] = [], battleT = -1;
export function currentBattles(s: State): Battle[] {
  if (battleT === s.tick) return battles; battleT = s.tick; const out: Battle[] = []; const all = companiesOf(s, 0);
  for (const c of all) { if (s.time - c.fight >= 3) continue; let b = out.find(o => Math.hypot(o.x - c.x, o.y - c.y) < 4.5); if (!b) { b = { x: c.x, y: c.y, mine: [], foes: [], share: 0.5, key: 0 }; out.push(b); } b.mine.push(c); b.x = b.mine.reduce((a, m) => a + m.x, 0) / b.mine.length; b.y = b.mine.reduce((a, m) => a + m.y, 0) / b.mine.length; }
  for (const b of out) {
    for (const c of all) if (!b.mine.includes(c) && Math.hypot(c.x - b.x, c.y - b.y) < 3.5 && c.type !== 'siege') b.mine.push(c); // those standing with them count too
    b.foes = s.companies.filter(e => e.owner !== 0 && hostile(s, 0, e.owner) && Math.hypot(e.x - b.x, e.y - b.y) < 5);
    const near = { x: b.x, y: b.y, r: 4 }; const fo = b.foes.find(e => e.owner > 0)?.owner;
    b.share = weigh(s, b.mine, b.foes, fortFire(s, 0, near), fo !== undefined ? fortFire(s, fo, near) : 0).share; b.key = Math.round(b.x / 6) * 100 + Math.round(b.y / 6);
  }
  battles = out.filter(b => b.foes.length); return battles;
}
// "-N": harm a company took over the last second, rising from it (summed, not per blow, so it can be read on a phone)
const dmgF: { x: number; y: number; life: number; text: string; col: string }[] = [];
function noteHurt(c: Company, v: NonNullable<ReturnType<typeof cvis.get>>, now: number) {
  if (v.hp === undefined) { v.hp = c.hp; return; } const d = v.hp - c.hp; v.hp = c.hp; if (d <= 0.01) return;
  if (v.hurt === undefined || now - v.hurt > 0.45) v.hurt = now; v.acc = (v.acc ?? 0) + d; // under steady harm it pulses a couple of times a second if (v.accT === undefined) v.accT = now;
  if (now - (v.accT ?? now) >= 0.9) { if (v.acc >= 1 && dmgF.length < 12 && app.cam.z >= 0.5) dmgF.push({ x: v.x, y: v.y - TS * 0.9, life: 0, text: '-' + Math.round(v.acc), col: c.owner === 0 ? '#ff7a6a' : '#ffe08a' }); v.acc = 0; v.accT = now; }
}
// text is drawn once into a small canvas and reused: stroked text every frame was the dearest part of a big fight
const txtC = new Map<string, HTMLCanvasElement>();
function txtImg(t: string, px: number, col: string): HTMLCanvasElement {
  const key = t + '|' + px + '|' + col; let c = txtC.get(key); if (c) return c; if (txtC.size > 160) txtC.clear();
  c = document.createElement('canvas'); const g = c.getContext('2d')!; const f = `800 ${px}px system-ui,sans-serif`; g.font = f; const w = Math.ceil(g.measureText(t).width) + px; c.width = w * 2; c.height = Math.ceil(px * 1.6) * 2;
  g.scale(2, 2); g.font = f; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = px * 0.26; g.strokeStyle = '#000d'; g.lineJoin = 'round'; g.strokeText(t, w / 2, px * 0.8); g.fillStyle = col; g.fillText(t, w / 2, px * 0.8); txtC.set(key, c); return c;
}
function drawTxt(t: string, x: number, y: number, px: number, col: string, scale: number) { const c = txtImg(t, px, col); const w = c.width / 2 * scale, h = c.height / 2 * scale; ctx.drawImage(c, x - w / 2, y - h / 2, w, h); }
function drawBattleFx(s: State, dt: number, now: number) {
  const z = app.cam.z, pz = 1 / Math.max(0.55, z); const vx0 = app.cam.x - TS, vy0 = app.cam.y - TS, vx1 = app.cam.x + W / z + TS, vy1 = app.cam.y + H / z + TS; const on = (x: number, y: number) => x > vx0 && x < vx1 && y > vy0 && y < vy1;
  for (let i = dmgF.length - 1; i >= 0; i--) { const f = dmgF[i]; f.life += dt; if (f.life > 1.3) { dmgF.splice(i, 1); continue; } if (!on(f.x, f.y)) continue; const k = f.life / 1.3; ctx.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3; drawTxt(f.text, f.x, f.y - 26 * k * pz, 15, f.col, pz); }
  ctx.globalAlpha = 1;
  if (z >= 0.45) for (const b of s.buildings) if (b.supp !== undefined && b.supp > s.time && (b.type === 'keep' || b.type === 'tower') && on((b.x + 0.5) * TS, (b.y + 0.5) * TS) && isVisible(s, b.x, b.y)) drawTxt(`Heads down · −${Math.round((1 - VOLLEY.suppFire) * 100)}% fire`, (b.x + 0.5) * TS, (b.y - 0.55) * TS, 13, '#ffd24a', pz); // a volley swept the wall-walk: it shoots half as hard
  if (z >= 0.5) { // keeps and towers loose arrows at what they shoot, so their fire can be seen
    for (const b of s.buildings) if (b.shot !== undefined && s.time - b.shot < 0.25 && (b.type === 'keep' || b.type === 'tower') && Math.random() < dt * 2.2 && on((b.x + 0.5) * TS, (b.y + 0.5) * TS) && isVisible(s, b.x, b.y)) {
      let t: Company | null = null, bd = 4; for (const c of s.companies) if (hostile(s, b.owner, c.owner)) { const d = Math.hypot(c.x - b.x - 0.5, c.y - b.y - 0.5); if (d < bd) { bd = d; t = c; } }
      if (t) { const v = cvis.get(t.id); const x0 = (b.x + 0.5) * TS, y0 = (b.y + 0.1) * TS, x1 = v ? v.x : t.x * TS, y1 = (v ? v.y : t.y * TS) - 10, ax = x1 - x0, ay = y1 - y0, al = Math.hypot(ax, ay) || 1, sp = 340; emit('fx_arrows', x0, y0, { vx: ax / al * sp, vy: ay / al * sp, max: Math.min(0.9, al / sp), size: 20, rot: Math.atan2(ay, ax) + Math.PI / 4, a: 1 }); } } }
  // over each fight of yours in view: a tug-of-war bar, your blue against their red (all bars in one pass of each colour)
  if (z >= 0.45) { const bars: [number, number, number, string][] = [];
    for (const bt of currentBattles(s)) { if (!bt.mine.length) continue; let top = 1e9, sx = 0, n = 0; for (const c of bt.mine) { const v = cvis.get(c.id); if (v) { top = Math.min(top, v.y); sx += v.x; n++; } } for (const c of bt.foes) { const v = cvis.get(c.id); if (v) top = Math.min(top, v.y); }
      if (!n || !on(sx / n, top)) continue; bars.push([sx / n, top - TS * 1.05, bt.share, bt.share > 0.62 ? 'Winning' : bt.share > 0.53 ? 'Ahead' : bt.share >= 0.47 ? 'Even' : bt.share >= 0.38 ? 'Behind' : 'Losing']); }
    const w = 92 * pz, h = 9 * pz;
    if (bars.length) { ctx.fillStyle = '#000b'; ctx.beginPath(); for (const [x, y] of bars) roundRect(ctx, x - w / 2 - 2 * pz, y - 2 * pz, w + 4 * pz, h + 4 * pz, 4 * pz); ctx.fill(); // beginPath first: without it the fill took the last cloud shadow's ellipse along (the hard dark ellipse)
      ctx.fillStyle = '#e2352a'; for (const [x, y] of bars) ctx.fillRect(x - w / 2, y, w, h); ctx.fillStyle = '#4f8fff'; for (const [x, y, f] of bars) ctx.fillRect(x - w / 2, y, w * f, h); ctx.fillStyle = '#fff'; for (const [x, y, f] of bars) ctx.fillRect(x - w / 2 + w * f - pz, y - 2 * pz, 2 * pz, h + 4 * pz);
      for (const [x, y, f, t] of bars) drawTxt('⚔ ' + t, x, y - 8 * pz, 12, f >= 0.47 ? '#fff3d3' : '#ffb0a6', pz); } }
  // aiming a volley: the reach of each ready archer company, so the spot can be chosen
  if (app.order && app.order.kind === 'volley') for (const c of s.companies) if (c.owner === 0 && app.sel.includes(c.id) && c.type === 'archers' && (c.ab ?? 0) <= s.time) { const v = cvis.get(c.id); if (!v) continue; const r = (VOLLEY.reach + (onHillRanged(s, c) ? TACT.hillRange : 0)) * TS;
    ctx.fillStyle = 'rgba(255,210,74,0.07)'; ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 3 * pz; ctx.setLineDash([10 * pz, 7 * pz]); ctx.lineDashOffset = -now * 30; ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, r, r * 0.86, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); }
  // your assault waiting for its trebuchets says so, and how many are in place
  const waiting = s.companies.filter(c => c.owner === 0 && c.form !== undefined && s.time - c.form < 1);
  if (waiting.length) { const k0 = waiting[0].order.k, tk = s.kingdoms[k0], keep = tk ? getB(s, tk.keepId) : undefined; const eng = s.companies.filter(c => c.owner === 0 && c.type === 'siege' && c.order.kind === 'assault' && c.order.k === k0);
    const inPlace = keep ? eng.filter(e => Math.hypot(keep.x + 0.5 - e.x, keep.y + 0.5 - e.y) <= COMBAT.formUp + 1.5).length : 0; let top = 1e9, sx = 0; for (const c of waiting) { const v = cvis.get(c.id); sx += v ? v.x : c.x * TS; top = Math.min(top, v ? v.y : c.y * TS); }
    if (on(sx / waiting.length, top)) drawTxt(`Forming up · trebuchets ${inPlace}/${eng.length}`, sx / waiting.length, top - TS * 1.15 - Math.abs(Math.sin(now * 2)) * 3, 13, '#fff', pz); }
}
// outlaws wear the same gear as honest soldiers, darkened: the painting is tinted once and kept
const darkC = new Map<string, HTMLCanvasElement>();
function sprDark(id: string, cx: number, by: number, w: number, face: number, sy: number, rot: number) {
  const f = frames[id]; if (!f || !atlas) { spr(id, cx, by, w, { sx: face, sy, rot }); return; }
  let c = darkC.get(id); if (!c) { c = document.createElement('canvas'); c.width = f[2]; c.height = f[3]; const g = c.getContext('2d')!; g.drawImage(atlas, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(28,14,22,0.5)'; g.fillRect(0, 0, f[2], f[3]); darkC.set(id, c); }
  ctx.save(); ctx.translate(cx, by); if (rot) ctx.rotate(rot); ctx.scale(face, sy); ctx.drawImage(c, -w / 2, -w, w, w); ctx.restore();
}
// outlaw lairs: a bandit camp (bedrolls, a fire, a black banner) or a ruined tower where brigands squat
// places worth finding (sim/sites.ts): a free village with a pale banner (or its trading partner's colours), a ruined abbey,
// a wayside shrine, a cache of goods. A gold ring marks what a company can walk onto.
function drawSite(s: State, v: Site, now: number) {
  const cx = (v.x + 0.5) * TS, by = (v.y + 0.98) * TS, pz = 1 / Math.max(0.55, app.cam.z);
  const col = v.sk === 'village' && v.friend !== undefined ? s.kingdoms[v.friend].color : '#ffd24a';
  ctx.strokeStyle = col; ctx.lineWidth = 2.5 * pz; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -now * 8; ctx.beginPath(); ctx.ellipse(cx, by - 8, TS * 0.62, TS * 0.3, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  if (v.sk === 'village') { spr('cottage_1', cx - TS * 0.22, by - 4, TS * 0.9); spr('cottage_0', cx + TS * 0.26, by + 2, TS * 0.82);
    const px = cx - TS * 0.48, py = by - TS * 1.05, fl = Math.sin(now * 4 + v.id) * 3; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px, by - 6); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = v.friend !== undefined ? s.kingdoms[v.friend].color : '#f4ecd8'; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 24, py + 8 + fl); ctx.lineTo(px, py + 18); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  else if (v.sk === 'abbey') spr('decor_7', cx, by, TS * 1.35);
  else if (v.sk === 'shrine') spr('decor_9', cx, by, TS * 1.05);
  else spr(v.res === 'stone' ? 'quarry' : v.res === 'iron' ? 'mine' : v.res === 'gold' ? 'decor_13' : 'decor_10', cx, by, TS * (v.res === 'gold' ? 1.1 : 1));
}
// a road project: a manuscript (a drawn scroll on old stones), the marble hill (white stoneworks) or a border hold (an old tower flying
// its holder's colours); zones get a dashed ring in the holder's colour, a capture arc in the taker's, and pulse red while contested
function drawProject(s: State, p: Project, now: number, top: boolean) {
  const cx = (p.x + 0.5) * TS, cy = (p.y + 0.5) * TS, by = (p.y + 0.98) * TS, pz = 1 / Math.max(0.55, app.cam.z), col = p.owner >= 0 ? s.kingdoms[p.owner].color : '#ffd24a';
  if (p.kind === 'manuscript') { if (p.owner >= 0) return;
    if (!top) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2.5 * pz; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -now * 8; ctx.beginPath(); ctx.ellipse(cx, by - 8, TS * 0.62, TS * 0.3, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); return; }
    spr('rubble', cx, by, TS * 0.9); const yy = by - TS * 0.55 - Math.abs(Math.sin(now * 2 + p.id)) * 4;
    ctx.fillStyle = '#f3e6c4'; ctx.strokeStyle = '#6b4a1f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.rect(cx - 15, yy - 11, 30, 22); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c9a86a'; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + sx * 15, yy, 4, 11, 0, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 1.5; ctx.beginPath(); for (const ly of [-5, 0, 5]) { ctx.moveTo(cx - 9, yy + ly); ctx.lineTo(cx + 9, yy + ly); } ctx.stroke(); return; }
  const R = ZONE * TS, hot = !!p.cont;
  if (top) { if (p.kind === 'marble') spr(frames.quarry_e3 ? 'quarry_e3' : 'quarry', cx, by, TS * 1.25); else drawHoldTower(s, p, now, cx, by, col); return; }
  ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = hot ? '#c8362f' : col; ctx.beginPath(); ctx.ellipse(cx, cy, R, R * 0.62, 0, 0, 7); ctx.fill(); ctx.restore();
  ctx.strokeStyle = hot ? (Math.sin(now * 8) > 0 ? '#ff4a3a' : '#ffd24a') : col; ctx.lineWidth = 3.5 * pz; ctx.setLineDash([10, 7]); ctx.lineDashOffset = -now * 10; ctx.beginPath(); ctx.ellipse(cx, cy, R, R * 0.62, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  if (p.capBy !== undefined && p.cap) { ctx.strokeStyle = s.kingdoms[p.capBy].color; ctx.lineWidth = 7 * pz; ctx.beginPath(); ctx.ellipse(cx, cy, R, R * 0.62, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.cap)); ctx.stroke(); }
}
function drawHoldTower(s: State, p: Project, now: number, cx: number, by: number, col: string) {
  spr(frames.tower_e1 ? 'tower_e1' : 'tower', cx, by, TS * 1.25, { alpha: p.owner >= 0 ? 1 : 0.8 });
    const px = cx + TS * 0.28, py = by - TS * 1.25, fl = Math.sin(now * 4 + p.id) * 3; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px, py + 26); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = p.owner >= 0 ? col : '#2b2b2b'; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 22, py + 7 + fl); ctx.lineTo(px, py + 15); ctx.closePath(); ctx.fill(); ctx.stroke();
}
// names of found places, drawn above everything standing so a neighbour's roofs cannot hide them
function siteLabels(s: State, ex: (x: number, y: number) => boolean) { if (s.sites) for (const v of s.sites) if (ex(v.x, v.y) && (app.cam.z < 0.95 || v.sk === 'village')) label(v.name, (v.x + 0.5) * TS, (v.y + 0.98) * TS + 14, '#000'); }
function drawCamp(s: State, cp: Camp, now: number, dt: number, detail: boolean) {
  const cx = (cp.x + 0.5) * TS, by = (cp.y + 0.98) * TS, eyed = app.selE === cp.id, pz = 1 / Math.max(0.55, app.cam.z);
  ctx.fillStyle = '#1a141488'; ctx.strokeStyle = '#ff3b2e'; ctx.lineWidth = 2.5 * pz; ctx.beginPath(); ctx.ellipse(cx, by - 8, TS * 0.62, TS * 0.3, 0, 0, 7); ctx.fill(); ctx.stroke();
  if (eyed) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2.5 * pz; ctx.setLineDash([6, 5]); ctx.lineDashOffset = now * 18; ctx.beginPath(); ctx.ellipse(cx, by - 8, TS * 0.72, TS * 0.38, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (cp.kind === 'ruin') spr('decor_8', cx, by, TS * 1.5);
  else { spr('decor_12', cx - 6, by, TS * 1.25); const fl = 0.85 + Math.sin(now * 13 + cp.id) * 0.15; spr('fire', cx + TS * 0.34, by - 2, TS * 0.42 * fl); if (detail && Math.random() < dt * 1.2) emit('fx_smoke', cx + TS * 0.34, by - TS * 0.4, { vy: -18, vx: 6, max: 2, size: 10, grow: 16, a: 0.5 }); }
  // the black banner
  const px = cx - TS * 0.42, py = by - TS * 0.95, fl = Math.sin(now * 5 + cp.id) * 3; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px, by - 6); ctx.lineTo(px, py); ctx.stroke();
  ctx.fillStyle = '#141010'; ctx.strokeStyle = '#e8e0d0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 26, py + 9 + fl); ctx.lineTo(px, py + 20); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#e8e0d0'; ctx.beginPath(); ctx.arc(px + 9, py + 10 + fl * 0.3, 3, 0, 7); ctx.fill();
  if (cp.kind === 'camp' && cp.hp < cp.maxHp - 0.5) bar(cx, by - TS * 1.12, TS * 0.8, cp.hp / cp.maxHp, cp.hp / cp.maxHp > 0.5 ? '#4f9b46' : '#c8362f');
  if (app.cam.z < 0.75 || eyed) label(cp.kind === 'camp' ? 'Bandit camp' : 'Ruins', cx, by + 14, '#000');
  // a price on its head: a gold badge over the camp while the bounty runs
  if (s.bounty && s.bounty.camp === cp.id) { const bx = cx + TS * 0.32, byy = by - TS * 1.3 - Math.abs(Math.sin(now * 2.5)) * 4; ctx.fillStyle = '#f3c95a'; ctx.strokeStyle = '#5b3d12'; ctx.lineWidth = 2.5 * pz; ctx.beginPath(); ctx.arc(bx, byy, 13 * pz, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = `800 ${Math.round(11 * pz)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = '#3b2708'; ctx.fillText(String(s.bounty.gold), bx, byy + 4 * pz); label('Bounty', bx, byy - 17 * pz, '#000'); }
}

function drawPlacement(s: State, now: number, labels = false) {
  const p = app.place!; const pc = placeTiles(s, p.type); const z = app.cam.z; const pulse = 0.3 + Math.sin(now * 4) * 0.08;
  const showV = !!B[p.type].out || p.type === 'cottage'; const g = app.goal && app.goal.type === p.type ? app.goal : null;
  if (g && !labels) { ctx.save(); ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeStyle = '#ffe28a'; ctx.beginPath(); ctx.arc((g.near[0] + 0.5) * TS, (g.near[1] + 0.5) * TS, g.within * TS, 0, 7); ctx.stroke(); ctx.restore(); }
  if (g && labels) label(g.label, (g.near[0] + 0.5) * TS, (g.near[1] + 1.75) * TS, '#000');
  for (const t of pc.list) {
    const q = showV && pc.best > 0 ? Math.max(0, t.v) / pc.best : 1; const x = t.x * TS, y = t.y * TS;
    const gl = g && Math.hypot(t.x - g.near[0], t.y - g.near[1]) < g.within; // a tile that satisfies the objective: gold, with a bright edge
    ctx.fillStyle = gl ? `rgba(255,205,60,${pulse + 0.14})` : showV ? `rgba(${Math.round(210 - 170 * q)},${Math.round(120 + 110 * q)},60,${pulse + 0.12})` : `rgba(70,220,90,${g ? pulse * 0.45 : pulse})`;
    if (!labels) { ctx.beginPath(); roundRect(ctx, x + 3, y + 3, TS - 6, TS - 6, 9); ctx.fill(); if (gl) { ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 1; ctx.stroke(); } }
    if (labels && showV && z > 0.48 && !(t.x === p.x && t.y === p.y)) { ctx.font = '700 17px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3.5; ctx.strokeStyle = '#000b'; const txt = p.type === 'cottage' ? (t.v > 0 ? '+' + t.v : t.v < 0 ? '' + t.v : '·') : Math.round(t.v * 60).toString(); plate(ctx, txt, x + TS / 2, y + TS / 2 + 6, 17); ctx.strokeText(txt, x + TS / 2, y + TS / 2 + 6); ctx.fillStyle = '#fff'; ctx.fillText(txt, x + TS / 2, y + TS / 2 + 6); }
  }
  if (p.x >= 0 && !labels) { const cx = (p.x + 0.5) * TS, by = (p.y + 0.98) * TS; ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 4; ctx.beginPath(); roundRect(ctx, p.x * TS + 2, p.y * TS + 2, TS - 4, TS - 4, 9); ctx.stroke(); spr(buildingSprite(s, { type: p.type, owner: 0, stage: 1 }), cx, by - Math.abs(Math.sin(now * 3)) * 4, TS * (SIZE[p.type] ?? 1.3), { alpha: 0.82 }); }
}
// a short ring where an order was just given: green = march, red = attack, blue = guard / return
const marks: { x: number; y: number; kind: string; t: number }[] = [];
export function orderMark(fx: number, fy: number, kind: 'move' | 'atk' | 'guard') { marks.push({ x: fx * TS, y: fy * TS, kind, t: performance.now() }); if (marks.length > 6) marks.shift(); }
const MARK_COL: Record<string, string> = { move: '#7dff6a', atk: '#ff4a3a', guard: '#6ab8ff' };
function destMark(x: number, y: number, col: string, now: number, cross: boolean, pz: number) {
  ctx.strokeStyle = '#000a'; ctx.lineWidth = 5 * pz; ctx.beginPath(); ctx.ellipse(x, y, (11 + Math.sin(now * 5) * 2) * pz, (7 + Math.sin(now * 5) * 1.3) * pz, 0, 0, 7); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 3 * pz; ctx.stroke();
  if (cross) { ctx.beginPath(); for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + ax * 7 * pz, y + ay * 5 * pz); ctx.lineTo(x + ax * 19 * pz, y + ay * 13 * pz); } ctx.stroke(); }
  else { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y + 1 * pz); ctx.lineTo(x - 6 * pz, y - 13 * pz); ctx.lineTo(x + 6 * pz, y - 13 * pz); ctx.closePath(); ctx.fill(); }
}
function drawOverlays(s: State, now: number) {
  const pz = 1 / Math.max(0.55, app.cam.z);
  // where each selected company is going, and what it is going to do there
  for (const c of s.companies) if (c.owner === 0 && app.sel.includes(c.id)) { const v = cvis.get(c.id), o = c.order; if (!v || o.tx < 0) continue;
    let gx = (o.tx + 0.5) * TS, gy = (o.ty + 0.5) * TS; const red = o.kind === 'raid' || o.kind === 'assault' || o.kind === 'attack' || o.kind === 'amove', blue = o.kind === 'guard' || o.kind === 'recall';
    if (o.kind === 'attack' && o.tt === 'c') { const e = s.companies.find(e => e.id === o.id), ev = e && cvis.get(e.id); if (ev) { gx = ev.x; gy = ev.y + 6; } }
    if (o.kind === 'recall') { gx = (s.kingdoms[0].hx + 0.5) * TS; gy = (s.kingdoms[0].hy + 1.5) * TS; }
    const col = red ? '#ff4a3a' : blue ? '#6ab8ff' : o.kind === 'patrol' ? '#ffe27a' : '#7dff6a'; const far = Math.hypot(gx - v.x, gy - v.y) > TS * 0.45;
    if (o.kind === 'hold' && !far) continue;
    if (far) { ctx.setLineDash([8 * pz, 7 * pz]); ctx.lineDashOffset = -now * 30; ctx.strokeStyle = '#0008'; ctx.lineWidth = 5 * pz; ctx.beginPath(); ctx.moveTo(v.x, v.y + 6);
      // the road they will take: along the found path when there is one
      const pts: number[] = c.path.length > 1 && c.path.length < 80 && c.tgt === undefined ? c.path : []; for (let i = 1; i < pts.length - 1; i += 2) ctx.lineTo((pts[i] % s.w + 0.5) * TS, (Math.floor(pts[i] / s.w) + 0.5) * TS);
      ctx.lineTo(gx, gy); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 2.5 * pz; ctx.stroke(); ctx.setLineDash([]); }
    destMark(gx, gy, col, now, red, pz);
    if (o.kind === 'patrol' && o.px !== undefined && o.py !== undefined) { const qx = (o.px + 0.5) * TS, qy = (o.py + 0.5) * TS; ctx.setLineDash([3 * pz, 8 * pz]); ctx.strokeStyle = col; ctx.lineWidth = 2.5 * pz; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(qx, qy); ctx.stroke(); ctx.setLineDash([]); destMark(qx, qy, col, now, false, pz); } }
  // the first end of a patrol beat, while the second is being chosen
  if (app.order && app.order.kind === 'patrol' && app.order.x !== undefined) destMark((app.order.x + 0.5) * TS, (app.order.y! + 0.5) * TS, '#ffe27a', now, false, pz);
  // rally banner
  { const r = s.kingdoms[0].rally; if (r && s.kingdoms[0].alive) { const x = (r.x + 0.5) * TS, y = (r.y + 0.7) * TS, fl = Math.sin(now * 5) * 2; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 34); ctx.stroke(); ctx.fillStyle = s.kingdoms[0].color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y - 34); ctx.lineTo(x + 20, y - 27 + fl); ctx.lineTo(x, y - 19); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
  // order pings
  for (let i = marks.length - 1; i >= 0; i--) { const m = marks[i], a = (performance.now() - m.t) / 650; if (a >= 1) { marks.splice(i, 1); continue; } ctx.globalAlpha = 1 - a; ctx.strokeStyle = MARK_COL[m.kind]; ctx.lineWidth = 4 * pz; ctx.beginPath(); ctx.ellipse(m.x, m.y, (8 + a * 34) * pz, (5 + a * 22) * pz, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
  // drag-box
  if (app.lasso) { const L = app.lasso, z = app.cam.z, x = Math.min(L.x0, L.x1) / z + app.cam.x, y = Math.min(L.y0, L.y1) / z + app.cam.y, w = Math.abs(L.x1 - L.x0) / z, h = Math.abs(L.y1 - L.y0) / z; ctx.fillStyle = '#ffffff22'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * pz; ctx.setLineDash([8 * pz, 6 * pz]); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    if (w < 8 && h < 8) { ctx.beginPath(); ctx.arc(x, y, 26 * pz, 0, 7); ctx.stroke(); } }
  const b = app.selB ? getB(s, app.selB) : undefined;
  if (b) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 3.5; ctx.setLineDash([10, 6]); ctx.lineDashOffset = now * 20; ctx.beginPath(); roundRect(ctx, b.x * TS + 1, b.y * TS + 1, TS - 2, TS - 2, 10); ctx.stroke(); ctx.setLineDash([]); }
  if (app.hover && !app.lasso) { const h = app.hover; ctx.strokeStyle = app.place ? (h.ok ? '#8dff7a' : '#ff6a5a') : '#fff'; ctx.globalAlpha = app.place ? 0.9 : 0.75; ctx.lineWidth = 3; ctx.beginPath(); roundRect(ctx, h.x * TS + 2, h.y * TS + 2, TS - 4, TS - 4, 9); ctx.stroke(); ctx.globalAlpha = 1; } // mouse hover: the tile under the pointer
  if (app.order && app.order.kind === 'amove') { ctx.fillStyle = `rgba(255,82,64,${0.05 + Math.sin(now * 4) * 0.02})`; ctx.fillRect(app.cam.x, app.cam.y, W / app.cam.z, H / app.cam.z); }
  void U;
}
// ---- missions: a line of text that rises from a tile ("+36 food a minute") and a ring that marks where to act ----
const floats: { x: number; y: number; life: number; text: string; col: string }[] = []; let pingAt: { x: number; y: number; until: number } | null = null;
export function floatText(tx: number, ty: number, text: string, col = '#b9f29a') { if (floats.length > 12) floats.shift(); const x = (tx + 0.5) * TS, y = (ty + 0.2) * TS - floats.filter(f => Math.abs(f.x - (tx + 0.5) * TS) < 4 && f.life < 0.6).length * 22; floats.push({ x, y, life: 0, text, col }); for (let i = 0; i < 6; i++) emit('fx_spark', x + (Math.random() - 0.5) * 44, y + 24 - Math.random() * 30, { vy: -34, max: 0.8 + Math.random() * 0.5, size: 12 + Math.random() * 8, spin: 3 }); }
export function ping(tx: number, ty: number, secs = 7) { pingAt = { x: tx, y: ty, until: performance.now() + secs * 1000 }; }
function drawMissionFx(dt: number, now: number) {
  const z = app.cam.z;
  if (pingAt) { if (performance.now() > pingAt.until) pingAt = null; else { const cx = (pingAt.x + 0.5) * TS, cy = (pingAt.y + 0.5) * TS, ph = (now * 1.2) % 1; ctx.lineWidth = 4 / Math.max(0.6, z); ctx.strokeStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(cx, cy, TS * 0.62, 0, 7); ctx.stroke(); ctx.globalAlpha = 1 - ph; ctx.beginPath(); ctx.arc(cx, cy, TS * (0.62 + ph * 0.9), 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    const by = cy - TS * 0.8 - Math.abs(Math.sin(now * 4)) * 10; ctx.fillStyle = '#ffd24a'; ctx.strokeStyle = '#000c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, by + 14); ctx.lineTo(cx - 12, by - 6); ctx.lineTo(cx + 12, by - 6); ctx.closePath(); ctx.stroke(); ctx.fill(); } }
  for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i]; f.life += dt; if (f.life > 2.6) { floats.splice(i, 1); continue; }
    const k = f.life / 2.6, y = f.y - 46 * (1 - (1 - k) * (1 - k)); if (y < app.cam.y + (app.hudTop + 18) / z) continue; /* never under the top bars or their text */ ctx.globalAlpha = k < 0.75 ? 1 : (1 - k) / 0.25; ctx.font = `700 ${Math.round(16 / Math.max(0.7, z))}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 4 / Math.max(0.7, z); ctx.strokeStyle = '#000d'; const hw = ctx.measureText(f.text).width / 2 + 8 / z, fx = Math.max(app.cam.x + hw, Math.min(app.cam.x + W / z - hw, f.x)) /* round 7: a label near the edge of the screen stays whole */; plate(ctx, f.text, fx, y, Math.round(16 / Math.max(0.7, z))); ctx.strokeText(f.text, fx, y); ctx.fillStyle = f.col; ctx.fillText(f.text, fx, y); ctx.globalAlpha = 1; }
}
export function resetVisuals() { floats.length = 0; pingAt = null; dropChunks(); resetScale(); cvis.clear(); bvis.clear(); parts.length = 0; visT = -1; placeCache.key = ''; }
