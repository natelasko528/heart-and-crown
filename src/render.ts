import { realmCloth } from './world/livery';
import { FieldVeil } from './field-veil';
import { sightOwners } from './sim/field-sight';
import { StructureChart } from './structure-chart';
import { drawGenerals } from './general-markers';
import { previewStudy, type StudyPreview } from './sim/studies';
import { marketNeighbors } from './sim/district';
import { baseYield } from './sim/missions';
import { view, active, homeZoom, unproject, project, anchor, centre, fail3D, updateCamera } from './world/view';
import { miniature } from './world/sprites';
import { castShadow, lightTerrain, terrainLayer, warmLandscape } from './world/flat-land';
import { coatRevision, releaseSnow, snowCoat, snowGround, snowSprite, startCoats } from './world/flat-snow';
import { prescaled, stamp, stampScale } from './world/stamp';
import { visualSnowCover } from './sim/snow';
import { drawTracks } from './snow-tracks';
import { paintStreets, streetPlan, type StreetPlan } from './world/streets';
import { battleTime, launchFraction } from './world/time';
import { drawFormation } from './world/flat-companies';
import { drawPlates, placePlates, rankScale, ringRadius, spaceRanks } from './world/company-layout';
import { poseSheet } from './world/pose-atlas';
import { atmosphere, flatLighting, glow } from './atmosphere';
import { skyAt } from './sky';
import { drawHarbor, drawShip } from './river-flat';
import { riverBed, riverLight, verticalCrossing } from './river-surface';
import { shipPose } from './world/river-motion';
import { riverOverlay } from './world/river-overlay';
import type { Ship } from './sim/navy';
import { battleFx } from './world/battle-fx';
import { cloudBanks, coverOpacity, firelight, hoist, porter, wildlifeGroup, shadow, wake, wind } from './world/flat-motion';
import { State, Building, Company, Camp, Site, foundingSite, reveal, getB, canPlace, yieldAt, unlockedB, hostile, canUpgradeNow, upgradeInfo } from './sim/sim';
import { battleState } from './sim/sim';
import { fieldBattles, type Battle } from './battle-report';
import { rangeOf, terrainOf, walled, abilityOn, onHillRanged } from './sim/sim'; // tactics on the map
import { DT, VOLLEY, TACT } from './sim/data';
import { COMBAT, RAID } from './sim/data';
import type { Project } from './sim/sim';
import { projLabel, ZONE } from './sim/projects';
import { T, B, U, BType, CATHEDRAL_STAGES, faceOf, TIERS } from './sim/data';
import { app, img, assetUrl } from './app';
import { sfx } from './audio';

export const TS = 64; // world pixels per tile
let cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, W = 0, H = 0, dpr = 1;
let atlas: HTMLImageElement | null = null; let frames: Record<string, number[]> = {};
const tex: Record<string, HTMLImageElement> = {}; const splats = new Map<string, HTMLCanvasElement>();
const TEX_IDS = ['tex_grass', 'tex_grass2', 'tex_grass3', 'tex_fertile', 'tex_fertile2', 'tex_fog', 'tex_forest', 'tex_hill', 'tex_dirt'];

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
  return new Promise((res, rej) => { const u = URL.createObjectURL(blob), i = new Image(); const t = setTimeout(() => { URL.revokeObjectURL(u); rej(new Error('decode timed out')); }, 20000);
    i.onload = () => { clearTimeout(t); URL.revokeObjectURL(u); res(i); }; i.onerror = () => { clearTimeout(t); URL.revokeObjectURL(u); rej(new Error('not an image')); }; i.src = u; });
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
  // Warm terrain, buildings and the packed animation sheets during setup.
  // None blocks map startup or requires loading the 3D renderer.
  if (!app.settings.three) {
    miniature('keep_0', 32, 64);
    miniature('cottage_0', 32, 64);
    poseSheet('companies');
    poseSheet('village-motion');
    warmLandscape(dropChunks);
  }
  void total;
}
// The backing store is capped at 2x: a 3x phone screen costs 2.25 times the fill for no visible gain on painted art.
// If frames run long the cap steps down by itself; after six seconds at full frame rate it tries one step back up. A step
// up that does not hold (slow again within ten seconds) sets a ceiling for the rest of the realm, so it cannot oscillate.
const SCALE_MAX = 2;
const MAX_PX = 3.2e6; let pxD = 2; // backing-store pixel budget: a big window on a 2x screen paints at fewer than 2 pixels per point (a 1440x900 window at 1.5x), so desktops and iPads keep their frame rate. Phones are far below it.
let denseOverview = false;
let lastProfile=app.settings.rendering;
let lowFx = false; let scaleCap = SCALE_MAX, scaleCeil = SCALE_MAX, slowFor = 0, fastFor = 0, probeUntil = 0, frameMs = 16, autoScale = true;
export function resetScale() { denseOverview = false; lowFx = false; lastFrameAt = 0; scaleCap = scaleCeil = SCALE_MAX; slowFor = fastFor = 0; probeUntil = 0; frameMs = 16; if (cv) resize(); }
function resize() {
  stillRealm=null;
  const r = cv.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return; pxD = Math.max(1, Math.sqrt(MAX_PX / (r.width * r.height))); const budget=app.settings.rendering==='battery'?1:app.settings.rendering==='quality'?2.25:SCALE_MAX;
  const d=Math.min(budget,scaleCap===SCALE_MAX?budget:scaleCap,devicePixelRatio||1,pxD,denseOverview?1:budget);
  // Hold the same world point under the centre when rotating or resizing.
  // A change to the backing resolution alone must never move the camera.
  const anchor = app.s && W > 0 && H > 0 && (W !== r.width || H !== r.height)
    ? screenToTile(W / 2, H / 2) : null;
  const fitOpening = anchor && active() && !view.field && app.cam.z === homeZoom() && r.height < H;
  const bw = Math.round(r.width * d), bh = Math.round(r.height * d); view.width=W = r.width; view.height=H = r.height; dpr = d;
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  if (fitOpening) app.cam.z = Math.min(app.cam.z, homeZoom());
  if (anchor) centerOn(anchor[0] - 0.5, anchor[1] - 0.5, 0.5);
  else clampCam();
}
function watchSize() {
  const later = () => { resize(); setTimeout(resize, 120); setTimeout(resize, 500); }; // iOS reports the new size late after a rotation or toolbar change
  addEventListener('resize', resize); addEventListener('orientationchange', later); addEventListener('pageshow', later);
  window.visualViewport?.addEventListener('resize', resize);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(cv);
}
let lastFrameAt = 0;
function watchFrameTime(_dt: number) {
  // own clock: the loop caps dt at 0.1 s, which would hide exactly the slowest frames; gaps over a second are the page being hidden
  const now = performance.now(), ms = now - lastFrameAt; lastFrameAt = now; if (ms <= 0 || ms > 1000) return; const dt = ms / 1000;
  frameMs += (ms - frameMs) * 0.08; if (!autoScale || !app.speed) return;
  slowFor = frameMs > 36 ? slowFor + dt : Math.min(0, slowFor + dt); // under about 28 frames a second (30 is normal in low-power mode); heavy late-game views sat at 25-29 fps at full scale
  fastFor = frameMs < 18 ? fastFor + dt : 0;                          // at the display's full rate
  if (slowFor > (farNow ? 1 : 1.5) && scaleCap > 1) { if (now < probeUntil) scaleCeil = scaleCap - 0.5; scaleCap = Math.max(1, scaleCap - (farNow ? 1 : 0.5)); /* zoomed out and slow: straight down a whole step */ slowFor = -2.5; fastFor = 0; frameMs = 20; resize(); }
  else if (slowFor > 1.5 && scaleCap <= 1 && !lowFx) { lowFx = true; slowFor = -3; fastFor = 0; frameMs = 30; } /* at one pixel per point and still slow: fewer particles, no cloud shadows, a slower veil first */
  else if (slowFor > 3 && scaleCap === 1 && lowFx && frameMs > 50) { scaleCap = 0.75; slowFor = -4; fastFor = 0; frameMs = 30; resize(); } /* only then, and only when it stays under 20 fps, a last step below one pixel per point */
  else if (fastFor > 6 && lowFx && scaleCap >= 1) { lowFx = false; fastFor = 0; } // full effects back once frames are fast again
  else if (fastFor > 6 && !farNow && scaleCap < scaleCeil && dpr < Math.min(devicePixelRatio || 1, pxD)) { /* no probing up while zoomed out: each step re-paints every chunk */ scaleCap = Math.min(scaleCeil, scaleCap + 0.5); fastFor = 0; slowFor = -2.5; probeUntil = now + 10000; resize(); }
}
export const renderDebug = { /** QA: median ms of n synchronous frames (battle FPS checks) */ benchDraw(n: number, tick?: () => void) { const t: number[] = []; let now = performance.now() / 1000; for (let i = 0; i < n; i++) { if (tick && i % 8 === 0) tick(); const a = performance.now(); now += 1 / 60; draw(1 / 60, now); ctx.getImageData(0, 0, 1, 1); t.push(performance.now() - a); } t.sort((x, y) => x - y); return +t[Math.floor(n / 2)].toFixed(2); }, get scale() { return dpr; }, get frameMs() { return frameMs; }, get chunks() { return [gChunks.size, fChunks.size, Math.round(chunkBytes / 1048576)]; }, get cap() { return [scaleCap, scaleCeil]; }, setScale(cap: number, auto = false) { lowFx = false; scaleCap = scaleCeil = cap; autoScale = auto; slowFor = fastFor = 0; resize(); } };
export const viewSize = () => [W, H];
export function screenToTile(px: number, py: number): [number, number] { return unproject(px,py); }
export function centerOn(tx: number, ty: number, bias = 0.42) {
  // A map jump can follow discovery on the same tick, including while
  // paused. Refresh bounds before the old frontier clamps the new focus.
  if (app.s && !active()) kbKey = krKey = '';
  if (app.s) clampZoom(app.s);
  anchor(tx+.5,ty+.5,W/2,H*bias);
  clampCam();
}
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
/** Width in CSS px of the column of cards down the left of a wide screen: the camera may pan that much further west, so a town near the rim clears the cards. */
function cardsW() { return document.documentElement.classList.contains('wide') ? Math.min(392, Math.max(314, W * .28)) + 14 : 0; }
function clampZoom(s: State) {
  const c = app.cam, big = W >= 600; // tablets and desktops: zoom in further, and never out to a small island in the fog
  if(active()){ c.z=Math.max(.55,Math.min(5,c.z)); return; }
  let lo = 0.34; if (big) lo = Math.max(lo, Math.min(1, 0.85 * fitKnown(s, W - (W >= 900 ? 390 : 0), H)));
  c.z = Math.max(lo, Math.min(big ? 2 : 1.5, c.z));
}
export function clampCam(rightInset = 0) {
  const s = app.s; if (!s) return; const c = app.cam, big = W >= 600;
  clampZoom(s);
  if(active()){
    const [x,y]=centre();
    anchor(Math.min(s.w,Math.max(0,x)),Math.min(s.h,Math.max(0,y)),W/2,H/2);
    return;
  }
  const mw = s.w * TS, mh = s.h * TS, vw = W / c.z, vh = H / c.z, pad = 3 * TS;
  // Private matches have a bottom rail, with no desktop side panel.
  // Leave room for a plate near each edge without exposing three empty
  // columns of scenery when jumping to a corner keep.
  const rail=s.multiplayer && big;
  const margin=rail?Math.min(pad,TS*.55+24/c.z):pad;
  const pw = !rail ? Math.max(rightInset, big ? panelW() : 0) / c.z : 0, lw = big && !rail ? cardsW() / c.z : 0;
  c.x = rail&&vw>mw ? (mw-vw)/2 : Math.max(-margin-lw,Math.min(mw-vw+margin+pw,c.x));
  c.y = Math.max(-pad - 100 / c.z, Math.min(mh - vh + pad + 260 / c.z, c.y));
  if (big) { const [x0, y0, x1, y1] = knownRect(s), mx = vw * 0.18, my = vh * 0.18; /* the explored land always keeps a good part of the view: at most 18% of it may be unexplored on each side */ if (x1 >= x0) { const lx = (x0 - 1) * TS - Math.max(mx, lw + vw * .06), hx = (x1 + 2) * TS + mx - vw + pw, ly = (y0 - 1) * TS - my, hy = (y1 + 2) * TS + my - vh; c.x = hx >= lx ? Math.max(lx, Math.min(hx, c.x)) : (lx + hx) / 2; c.y = hy >= ly ? Math.max(ly, Math.min(hy, c.y)) : (ly + hy) / 2; } }
  // Never slide far past the valley's west or east rim. Above and below, the bars and alerts cover
  // the margin, and a keep near the edge still needs to come clear of them.
  const rim = TS * .6, lo = -rim - lw, hi = mw - vw + rim + pw;
  c.x = hi >= lo ? Math.max(lo, Math.min(hi, c.x)) : (lo + hi) / 2;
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
  if (b.type === 'keep') { const st = faceOf(k); id = st > 0 && (!k.human || s.multiplayer) ? `keepr${st}_${era < 2 ? 'a' : 'b'}` : `keep_${era}`; if (!frames[id]) id = `keep_${era}`; }
  else if (FOUR.has(b.type)) id = era === 0 ? b.type : era === 1 ? b.type + '_e1' : era === 2 ? b.type + '_late' : b.type + '_e3';
  else if (THREE.has(b.type)) id = era <= 1 ? b.type : era === 2 ? b.type + '_late' : b.type + '_e3';
  else if (b.type === 'university') id = era >= 3 ? 'university_e3' : 'university';
  else if (b.type === 'cathedral') { const st = b.stage ?? CATHEDRAL_STAGES; id = st >= CATHEDRAL_STAGES ? 'cathedral' : st <= 1 ? 'cathedral_1' : st === 2 ? 'cathedral_2' : 'cathedral_3'; }
  return frames[id] ? id : frames[b.type] ? b.type : id;
}
const SIZE: Record<string, number> = { keep: 1.75, cathedral: 1.95, wall: 1.08, tower: 1.2, university: 1.45, market: 1.35, monastery: 1.4 };
// Drawn size of a building: all but the keep and walls stand a little back, so the lanes show between them.
const bulk = (type: string) => (SIZE[type] ?? 1.3) * (type === 'keep' || type === 'wall' ? 1 : .89);

// ---- particles & transient visuals (never saved) ----
interface P { x: number; y: number; vx: number; vy: number; life: number; max: number; id: string; size: number; grow: number; rot: number; spin: number; a: number; g: number; }
const parts: P[] = [];
// Respect live system changes, even if an old save has screen shake on.
const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
let reduced = false;
function emit(id: string, x: number, y: number, o: Partial<P> = {}) { if (reduced || !app.speed || parts.length > (lowFx ? 60 : 160) || (lowFx && Math.random() < 0.5)) return; /* thinned first when frames run slow, before the picture loses sharpness */ /* 160 is plenty on a phone; more only cost frames in big fights */ parts.push({ x, y, vx: 0, vy: 0, life: 0, max: 1, id, size: 20, grow: 0, rot: 0, spin: 0, a: 1, g: 0, ...o }); }
// per company on screen: drawn position and gait, plus what reading a fight needs (last hp seen, when it was last hurt, harm not yet shown as a "-N")
interface CompanyPose {
  x: number; y: number; face: number; walk: number; moving: number; scan: number; brace: number;
  fromX: number; fromY: number; toX: number; toY: number; tick: number;
  hp?: number; hurt?: number; acc?: number; accT?: number;
}
const cvis = new Map<number, CompanyPose>();
const bvis = new Map<number, { done: boolean; progress: number; hp: number; hit: number }>();
let previousTime = -1;
const chart=new StructureChart();
let streets:StreetPlan|undefined, streetsFor='';
let vis = new Uint8Array(0), terr = new Int8Array(0), visT = -1, lastN = -1;
type PlaceTile = { x: number; y: number; v: number; ok: boolean; recommended?: boolean; district?: 'local'|'frontier'; market?: ReturnType<typeof marketNeighbors> } & StudyPreview;
let placeCache: { key: string; list: PlaceTile[]; best: number } = { key: '', list: [], best: 0 };
export let shake = 0; export const addShake = (v: number) => { if (app.settings.shake !== false) shake = Math.max(shake, v); }; // off in Settings (reduced motion)

function spr(id: string, cx: number, by: number, w: number, o: { skew?: number; rot?: number; alpha?: number; sx?: number; sy?: number; clip?: number; unit?:number; snow?:number; cloth?:string } = {}) {
  const art=miniature(id,cx,by,o.unit);
  let source:CanvasImageSource|null|undefined=art?.img??atlas, f=art?.rect??frames[id]; if (!f || !source) { ctx.fillStyle = '#8a6a3c'; ctx.fillRect(cx - w / 3, by - w * 0.6, w / 1.5, w * 0.6); return; }
  const cloth=o.cloth&&art?realmCloth(art.img,art.rect,o.cloth):undefined;
  if(cloth){source=cloth;f=[0,0,cloth.width,cloth.height];}
  // Plain sprites already inherit the world matrix and the canopy's
  // alpha. Avoid pushing a full canvas state for each house and stone.
  const h = w;
  const key = (art?.key??id)+(cloth?o.cloth:''), snow = o.snow && cover > 0 ? cover * o.snow : 0;
  const shaped = !!(o.rot || o.skew || o.sx || o.sy || o.clip !== undefined);
  // A sprite is scaled once to its on-screen size, with its snow crust baked in. A faded one keeps the crust separate.
  const whole = !snow || (o.alpha === undefined && ctx.globalAlpha === 1);
  const crust = snow && whole ? snowCoat(key, source, f) : undefined, depth = crust ? Math.round(snow * 32) / 32 : 0;
  const paint = (g: CanvasRenderingContext2D, pw: number, ph: number) => {
    g.drawImage(source, f[0], f[1], f[2], f[3], 0, 0, pw, ph);
    if (/^market/.test(id)) { // calmer awnings
      g.globalCompositeOperation = 'saturation'; g.globalAlpha = .34; g.fillStyle = '#808080'; g.fillRect(0, 0, pw, ph);
      g.globalCompositeOperation = 'destination-in'; g.globalAlpha = 1; g.drawImage(source, f[0], f[1], f[2], f[3], 0, 0, pw, ph);
      g.globalCompositeOperation = 'source-over';
    }
    if (depth) { g.globalAlpha = depth; g.drawImage(crust!, 0, 0, pw, ph); }
  };
  const id2 = depth ? key + '*' + depth : key;
  if (whole && !shaped) {
    const alpha = ctx.globalAlpha; if (o.alpha !== undefined) ctx.globalAlpha = alpha * o.alpha;
    const done = stamp(ctx, id2, cx - w / 2, by - h, w, h, paint);
    ctx.globalAlpha = alpha;
    if (done) return;
  }
  const small = whole && o.clip === undefined ? prescaled(id2, w, h, paint) : undefined;
  const local = shaped || o.alpha !== undefined || !!snow;
  if (local) { ctx.save(); ctx.translate(cx, by); }
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  if (o.rot) ctx.rotate(o.rot); if (o.skew) ctx.transform(1, 0, o.skew, 1, 0, 0); if (o.sx || o.sy) ctx.scale(o.sx ?? 1, o.sy ?? 1);
  if (o.clip !== undefined) {
    // Feather just the top courses. The rest stays one atlas blit.
    const edge = Math.min(1, Math.max(0, o.clip)), fade = Math.min(.095, edge, 1 - edge);
    const base = edge - fade, opacity = ctx.globalAlpha;
    if (base > 0) ctx.drawImage(source, f[0], f[1] + f[3] * (1 - base), f[2], f[3] * base, -w / 2, -h * base, w, h * base);
    if (fade > 0) for (let i = 1; i <= 5; i++) {
      ctx.globalAlpha = opacity * (1 - i / 6);
      const top = base + i * fade / 5;
      ctx.drawImage(source, f[0], f[1] + f[3] * (1 - top), f[2], f[3] * fade / 5, -w / 2, -h * top, w, h * fade / 5);
    }
  }
  else if (small) ctx.drawImage(small, (local?0:cx)-w/2, (local?0:by)-h, w, h);
  else ctx.drawImage(source,f[0],f[1],f[2],f[3],(local?0:cx)-w/2,(local?0:by)-h,w,h);
  if(snow && !(small && depth)) snowSprite(ctx,key,source,f,w,snow);
  if (local) ctx.restore();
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
    h = (Math.imul(h, 31) + (e ? 1 : 0) + (!fog && inside && chart.footprints[i] ? 2 : 0) + (!fog && inside ? streets?.stamp[i] ?? 0 : 0)) | 0;
  }
  keyEmpty = fog ? all : !any; keyFull = fog && none; return h; // full: nothing known anywhere near, the chunk is solid parchment
}
function chunkCanvas(ch: Chunk, cx: number, cy: number, R: number) {
  // A newly created canvas starts at 300×150. Those pixels were never in our budget.
  const size = Math.round(CW * R), oldPixels = ch.c ? ch.c.width * ch.c.height : 0;
  ch.c ??= document.createElement('canvas'); chunkBytes += (size * size - oldPixels) * 4; ch.c.width = ch.c.height = size; ch.R = R;
  const g = ch.c.getContext('2d')!; g.setTransform(R, 0, 0, R, -cx * CW * R, -cy * CW * R); return g;
}
function buildGround(s: State, ch: Chunk, cx: number, cy: number, R: number) {
  const g=chunkCanvas(ch,cx,cy,R);
  if(!terrainLayer(g,s,cx*CT,cy*CT,CT,TS)){
    warmLandscape(dropChunks);
    starterGround(g,s,cx,cy);
  }
  for (let y = cy * CT; y < (cy + 1) * CT && y < s.h; y++)
    for (let x = cx * CT; x < (cx + 1) * CT && x < s.w; x++)
      if (x >= 0 && y >= 0) riverBed(g, s, x, y, TS, R);
  if(streets){
    g.save();g.scale(TS,TS);
    paintStreets(g,streets,cx*CT,cy*CT,(cx+1)*CT,(cy+1)*CT);
    g.restore();
  }
}
function starterGround(g:CanvasRenderingContext2D,s:State,cx:number,cy:number) {
  const ex=(x:number,y:number)=>s.explored[y*s.w+x]===1;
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
  // layered patches, lowest first: meadow variants, fields, rock, forest floor, trodden earth
  const layers: [number, number, string][][] = [[], [], [], [], []];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!ex(x, y)) continue; const i = y * s.w + x, t = s.terrain[i];
    if (t === T.WATER || t === T.FORD) continue;
    if (t === T.FERTILE) layers[1].push([x, y, 'tex_fertile']);
    else if (t === T.HILL) layers[2].push([x, y, 'tex_hill']);
    else if (t === T.FOREST) layers[3].push([x, y, 'tex_forest']);
    else { const rg = region(x, y, 3); if (rg < 0.4) layers[0].push([x, y, 'tex_grass2']); else if (rg > 0.62) layers[0].push([x, y, 'tex_grass3']); }
    if (chart.footprints[i] && t !== T.HILL) layers[4].push([x, y, 'tex_dirt']);
  }
  layers.forEach((layer, li) => { g.globalAlpha = li === 0 ? 0.55 : li === 1 ? 0.92 : 1; for (const [x, y, id] of layer) { const c = splat(id, x, y); if (c) g.drawImage(c, x * TS - off + (h2(x, y, 11) - 0.5) * 14, y * TS - off + (h2(x, y, 12) - 0.5) * 14, SP, SP); } });
}
// Unscouted land lies under cool valley mist, the same colours as the 3D bank.
// One seamless sheet (4 MiB), shared by every chunk at every zoom.
let mist: HTMLCanvasElement | undefined;
function mistSheet() {
  if (mist) return mist;
  const n = 256, small = document.createElement('canvas');
  small.width = small.height = n;
  const p = small.getContext('2d')!, im = p.createImageData(n, n);
  // Periodic value noise in a few octaves, so the sheet tiles without a seam.
  const wave = (u: number, v: number, f: number) => {
    const x = u * f, y = v * f, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
    const at = (c: number, r: number) => h2(c % f, r % f, f);
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, warp = wave(u, v, 4) - .5;
    const body = .5 * wave((u + warp * .12) % 1 + (warp < 0 ? 1 : 0), v, 5) + .3 * wave(u, v, 11) + .14 * wave(u, v, 23) + .06 * wave(u, v, 61);
    const lift = smooth((body - .28) / .5);
    im.data.set([38 + 50 * lift, 55 + 62 * lift, 63 + 66 * lift, 255], (y * n + x) * 4);
  }
  p.putImageData(im, 0, 0);
  mist = document.createElement('canvas');
  mist.width = mist.height = 4 * CW;
  const m = mist.getContext('2d')!;
  m.imageSmoothingQuality = 'high';
  m.drawImage(small, 0, 0, mist.width, mist.height);
  return mist;
}
function paintPaper(g: CanvasRenderingContext2D, cx:number, cy:number, x:number, y:number, w:number, h:number) {
  g.drawImage(mistSheet(), (cx & 3) * CW, (cy & 3) * CW, CW, CW, x, y, w, h);
}
function buildFog(s: State, ch: Chunk, cx: number, cy: number, R: number) {
  const g = chunkCanvas(ch, cx, cy, R);
  const ex = (x: number, y: number) => x >= 0 && y >= 0 && x < s.w && y < s.h && s.explored[y * s.w + x] === 1;
  // Keep the old soft shoreline of the fog, but only use it for opacity.
  // Unknown tiles beyond its edge must always be completely opaque.
  const mask = splat('tex_fog', 0, 0);
  for (let y = cy * CT - 1; y <= (cy + 1) * CT; y++) for (let x = cx * CT - 1; x <= (cx + 1) * CT; x++) {
    if (ex(x, y)) continue;
    let edge = false;
    for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) if (ex(x + dx, y + dy)) { edge = true; break; }
    if (!edge || !mask) g.fillRect(x * TS, y * TS, TS, TS);
    if (mask) g.drawImage(mask, (x - .5) * TS, (y - .5) * TS, 2 * TS, 2 * TS);
  }
  g.globalCompositeOperation = 'source-in';
  paintPaper(g,cx,cy,cx*CW,cy*CW,CW,CW);
  g.globalCompositeOperation = 'source-over';
}
let gBuiltAt = -1;
function getChunk(map: Map<string, Chunk>, s: State, cx: number, cy: number, R: number, fog: boolean): Chunk | null {
  const key = chunkKey(s, cx, cy, fog); lastKey = key; if (keyEmpty) return null;
  if (keyFull) return null; // drawn straight from the shared sheet
  const id = R + ':' + cx + ':' + cy; let ch = map.get(id);
  if (!ch || ch.key !== key) {
    // painting is spread over frames once the budget for this frame is spent: show the old picture, or the same
    // chunk at another resolution, rather than stall a pan or a pinch
    // Never mix two fog boundaries. A stale mask next to a refreshed
    // neighbour exposes a rectangular piece of the bank for several frames.
    if (!fog && performance.now() > buildUntil && gBuiltAt === frameNo) { if (ch && ch.c) { ch.used = frameNo; return ch; } for (const r2 of [2, 1.5, 1, 0.75, 0.5]) { const o = map.get(r2 + ':' + cx + ':' + cy); if (o && o.c) { o.used = frameNo; return o; } } }
    if (!ch) { ch = { c: null, key: 0, used: 0, empty: false, R }; map.set(id, ch); }
    (fog ? buildFog : buildGround)(s, ch, cx, cy, R); ch.key = key; if (!fog) gBuiltAt = frameNo;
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
    const X0 = Math.round(cx * CW * k + ox), X1 = Math.round((cx + 1) * CW * k + ox), Y0 = Math.round(cy * CW * k + oy), Y1 = Math.round((cy + 1) * CW * k + oy);
    const ch = getChunk(map, s, cx, cy, R, fog);
    if (keyFull) {
      paintPaper(g,cx,cy,X0,Y0,X1-X0,Y1-Y0);
      drew++;
      continue;
    }
    if (!ch || !ch.c) continue;
    if (ch.R !== R || ch.key !== lastKey) pending = true;
    g.drawImage(ch.c, X0, Y0, X1 - X0, Y1 - Y0); drew++;
  }
  trimChunks();
  return { pending, drew };
}
// ---- view layers. The chunks are composed into two screen-sized pictures at device resolution: the ground, and the
//      veil over it (dimmed unwatched land + parchment fog). A still or gently panning camera then costs two unscaled
//      copies a frame; the chunks are only re-composed when the view leaves the layer's margin, zooms, or its content changes.
const LM = 128; // spare device pixels around the screen that a pan can use before the layer is re-composed
interface Layer { calm?: boolean; c: HTMLCanvasElement | null; k: number; ox: number; oy: number; sig: number; ok: boolean; blank: boolean; at?: number; far?: boolean; baked?: boolean }
// zoomed out (z <= 0.6) the trees, hills, fords and the light on the water are baked into the ground layer, still, instead of
// being drawn (and swayed) one by one every frame: hundreds of sprites a frame on a slow phone, for detail too small to see move
const OVERVIEW_ZOOM = .6;
let farNow = false, cover=0, snowStep=0;
const groundL: Layer = { c: null, k: 0, ox: 0, oy: 0, sig: 0, ok: false, blank: false }, veilL: Layer = { c: null, k: 0, ox: 0, oy: 0, sig: 0, ok: false, blank: false };
let sigDim = false;
function regionSig(s: State, fog: boolean, k: number, ox: number, oy: number, vw: number, vh: number): number { // changes exactly when the picture would
  const x0 = Math.floor(-ox / k / TS) - 2, x1 = Math.floor((vw - ox) / k / TS) + 2, y0 = Math.floor(-oy / k / TS) - 2, y1 = Math.floor((vh - oy) / k / TS) + 2; let h = 17; sigDim = false;
  for (let y = Math.max(0, y0); y <= Math.min(s.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(s.w - 1, x1); x++) {
    const i = y * s.w + x, e = s.explored[i] === 1; let b = e ? 1 : 0; if (fog) { if (e && !vis[i]) { b |= 2; sigDim = true; } } else {
      // Ownership changes redraw the border, even when the building stays.
      b |= terr[i] << 3;
      if (chart.footprints[i]) b |= 4;
      b = (b + Math.imul(streets?.stamp[i] ?? 0, 8)) | 0;
    }
    h = (Math.imul(h, 31) + b + 1) | 0;
  }
  // Keep the river and meadow chunks stable as the weather changes.
  if(!fog)h=(Math.imul(h,67)+snowStep+(farNow&&snowStep?coatRevision*37:0))|0;
  return h;
}
function drawLayer(L: Layer, s: State, fog: boolean, camX: number, camY: number) {
  const bw = cv.width, bh = cv.height, k = app.cam.z * dpr, w = bw + 2 * LM, h = bh + 2 * LM, rx = Math.round(camX), ry = Math.round(camY);
  if (!L.c) L.c = document.createElement('canvas'); if (L.c.width !== w || L.c.height !== h) { L.c.width = w; L.c.height = h; L.ok = false; L.at = -Infinity; }
  if (!fog && L.calm !== calmBorders()) { L.calm = calmBorders(); L.ok = false; L.at = -Infinity; L.sig = NaN; }
  const same = L.k === k && Math.abs(rx - L.ox) <= LM && Math.abs(ry - L.oy) <= LM && (fog || !!L.far === farNow), fits = L.ok && same; const tnow = performance.now();
  // while chunks are still being painted (after a load or a jump) the partial picture is re-composed every 35 ms, not every frame;
  // the veil (fog and the dimming of unwatched land) changes with every step a company takes, so it is re-composed at most every 0.4 s while the view fits
  // Keep the old complete veil until the terrain underneath has caught up.
  const waitPending = (same && !L.ok && tnow - (L.at ?? 0) < 35) || (fog && fits && !groundL.ok);
  if (!waitPending && (!fits || ((!fog || tnow - (L.at ?? 0) > (farNow || lowFx ? 1200 : 400)) && regionSig(s, fog, k, L.ox + LM, L.oy + LM, w, h) !== L.sig))) { L.at = tnow;
    const g = L.c.getContext('2d')!; L.ox = rx; L.oy = ry; L.k = k; L.sig = regionSig(s, fog, k, rx + LM, ry + LM, w, h); const dim = sigDim;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    if (fog && dim && dimC) { g.setTransform(k, 0, 0, k, rx + LM, ry + LM); g.imageSmoothingEnabled = true; g.drawImage(dimC, 0, 0, s.w * TS, s.h * TS); }
    const r = paintChunks(g, fog ? fChunks : gChunks, s, fog, k, rx + LM, ry + LM, w, h); L.ok = !r.pending; L.blank = r.drew === 0 && !(fog && dim);
    if (!fog) {
      L.far = farNow; L.baked = farNow && !r.pending && r.drew > 0;
      if(snowStep&&!L.blank)snowGround(g,s,snowStep,k,rx+LM,ry+LM,TS);
      if (L.baked) bakeTerrain(g, s, k, rx + LM, ry + LM, w, h);
      if (!L.blank) paintBorders(g, s, k, rx + LM, ry + LM, w, h);
    } else if (!L.blank) paintMapEdge(g, s, k, rx + LM, ry + LM, w, h);
  }
  if (L.blank) return;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L.c, rx - L.ox - LM, ry - L.oy - LM); ctx.restore();
}
/** Phones keep the realm's edge to a faint line, and dash it only while you choose a building site. */
const calmBorders = () => !app.place && (innerWidth < 600 || innerHeight < 500);
// Both outlines are static while the layer is current, so they don't cost a
// map scan and dashed strokes on every animation frame.
function paintBorders(g: CanvasRenderingContext2D, s: State, k: number, ox: number, oy: number, vw: number, vh: number) {
  const x0 = Math.max(0, Math.floor(-ox / k / TS) - 1), x1 = Math.min(s.w - 1, Math.floor((vw - ox) / k / TS) + 1);
  const y0 = Math.max(0, Math.floor(-oy / k / TS) - 1), y1 = Math.min(s.h - 1, Math.floor((vh - oy) / k / TS) + 1);
  g.save(); g.setTransform(k, 0, 0, k, ox, oy);
  g.lineCap = 'round'; const calm = calmBorders(); g.setLineDash(calm ? [] : [4, 8]);
  for (let o = 1; o <= s.kingdoms.length; o++) {
    let any = false; g.beginPath();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (terr[y * s.w + x] !== o || s.explored[y * s.w + x] !== 1) continue; any = true;
      if (x + 1 >= s.w || terr[y * s.w + x + 1] !== o) { g.moveTo((x + 1) * TS - 1.5, y * TS); g.lineTo((x + 1) * TS - 1.5, (y + 1) * TS); }
      if (x === 0 || terr[y * s.w + x - 1] !== o) { g.moveTo(x * TS + 1.5, y * TS); g.lineTo(x * TS + 1.5, (y + 1) * TS); }
      if (y + 1 >= s.h || terr[(y + 1) * s.w + x] !== o) { g.moveTo(x * TS, (y + 1) * TS - 1.5); g.lineTo((x + 1) * TS, (y + 1) * TS - 1.5); }
      if (y === 0 || terr[(y - 1) * s.w + x] !== o) { g.moveTo(x * TS, y * TS + 1.5); g.lineTo((x + 1) * TS, y * TS + 1.5); }
    }
    if (any && calm) { g.lineWidth = 1.6; g.globalAlpha = .45; g.strokeStyle = s.kingdoms[o - 1].color; g.stroke(); g.globalAlpha = 1; }
    else if (any) {
      g.lineWidth = 4.8; g.strokeStyle = '#fff5cbcc'; g.stroke();
      g.lineWidth = 2.8; g.strokeStyle = s.kingdoms[o - 1].color; g.stroke();
    }
  }
  g.setLineDash([]);
  g.restore();
}
// The valley's rim: land fades into the mist instead of stopping at a ruled edge.
function paintMapEdge(g: CanvasRenderingContext2D, s: State, k: number, ox: number, oy: number, vw: number, vh: number) {
  const w = s.w * TS, h = s.h * TS, deep = 1.6 * TS;
  if (ox + deep * k <= 0 && oy + deep * k <= 0 && ox + (w - deep) * k >= vw && oy + (h - deep) * k >= vh) return;
  g.save();
  g.setTransform(k, 0, 0, k, ox, oy);
  const far = 4 * Math.max(vw, vh) / k;
  // [gradient from the rim inwards, the strip it fades, everything beyond the rim]
  for (const [ax, ay, bx, by, band, beyond] of [
    [0, 0, deep, 0, [0, 0, deep, h], [-far, -far, far, h + 2 * far]],
    [w, 0, w - deep, 0, [w - deep, 0, deep, h], [w, -far, far, h + 2 * far]],
    [0, 0, 0, deep, [0, 0, w, deep], [0, -far, w, far]],
    [0, h, 0, h - deep, [0, h - deep, w, deep], [0, h, w, far]],
  ] as [number, number, number, number, [number, number, number, number], [number, number, number, number]][]) {
    const fade = g.createLinearGradient(ax, ay, bx, by);
    fade.addColorStop(0, '#47626b'); fade.addColorStop(.35, '#47626bb0'); fade.addColorStop(1, '#47626b00');
    g.fillStyle = fade; g.fillRect(...band);
    // Past the rim the mist sheet already lies there; just close over any sprite that overhangs.
    g.fillStyle = '#47626ba0'; g.fillRect(...beyond);
  }
  g.restore();
}
function bakeTerrain(g: CanvasRenderingContext2D, s: State, k: number, ox: number, oy: number, vw: number, vh: number) {
  const x0 = Math.max(0, Math.floor(-ox / k / TS) - 1), x1 = Math.min(s.w - 1, Math.floor((vw - ox) / k / TS) + 1), y0 = Math.max(0, Math.floor(-oy / k / TS) - 1), y1 = Math.min(s.h - 1, Math.floor((vh - oy) / k / TS) + 2);
  const keep = ctx; ctx = g; g.setTransform(k, 0, 0, k, ox, oy); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium';
  try {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (s.explored[y * s.w + x] === 1 && !terrainSprite(s, x, y, 0, false) && !chart.footprints[y * s.w + x] && app.cam.z > 0.5) drawDecor(s, x, y, s.terrain[y * s.w + x], h2(x, y, 1), 0); // the tufts, stones and flowers too (still)
  } finally { ctx = keep; g.setTransform(1, 0, 0, 1, 0, 0); }
}
// a tree, hill or ford standing on tile (x, y); false when the tile has none
function terrainSprite(s: State, x: number, y: number, now: number, sway: boolean): boolean {
  const i = y * s.w + x, t = s.terrain[i], cx = (x + 0.5) * TS, by = (y + 0.98) * TS, r = h2(x, y, 1);
  if (t === T.FOREST) {
    const gust = sway && !lowFx ? wind(x, y, now) : 0;
    if (!lowFx) shadow(ctx, cx + 7 - gust, by - 11, 77, 29, .42);
    const v = r < 0.34 ? 'forest' : r < 0.6 ? 'forest_2' : r < 0.82 ? 'forest_3' : r < 0.93 ? 'forest_5' : 'forest_4';
    const xPos=cx+(h2(x,y,2)-.5)*8,width=TS*(1.3+r*.14);
    if(sway&&!lowFx)castShadow(ctx,v,xPos,by+3,width,1.07);
    spr(frames[v] ? v : 'forest', xPos, by + 3, width, { skew: gust * .032, snow:.92 });
    return true;
  }
  if (t === T.HILL && !chart.footprints[i]) {
    if (!lowFx) shadow(ctx, cx + 4, by - 10, 68, 25, .37);
    const v = r < .45 ? 'hill' : r < .85 ? 'hill_2' : 'hill_3';
    spr(frames[v] ? v : 'hill', cx, by, TS * 1.22, {snow:1});return true;
  }
  if (t === T.FORD) {
    const vertical = verticalCrossing(s, x, y), cy = (y + .5) * TS;
    shadow(ctx, cx + 4, cy + 9, vertical ? 48 : 98, vertical ? 105 : 48, .62);
    ctx.save();
    if (vertical) {
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI * .46);
      ctx.translate(-cx, -cy);
    }
    const height = vertical ? 48 : 70;
    spr('ford', cx, cy + height / 2, TS * 1.34, { sy: height / (TS * 1.34), snow:.44 });
    ctx.restore();
    return true;
  }
  return false;
}
function dropChunks() { warm = 8; groundL.ok = veilL.ok = false; groundL.at = veilL.at = -Infinity; for (const m of [gChunks, fChunks]) { for (const ch of m.values()) freeChunk(ch); m.clear(); } }
// known-but-unwatched land: two pixels a tile, stretched with smoothing, gives one soft-edged veil in a single draw
let dimC: HTMLCanvasElement | null = null, dimAny = false;
let memory:FieldVeil|undefined;
function buildDim(s: State) {
  if(!dimC)dimC=document.createElement('canvas');
  if(!memory||dimC.width!==2*s.w||dimC.height!==2*s.h){
    memory=new FieldVeil(s.w,s.h);
    dimC.width=2*s.w;dimC.height=2*s.h;
  }
  const changed=memory.update(s.explored,vis,app.settings.clarity?42:s.multiplayer?58:76);
  dimAny=memory.any;
  if(changed)dimC.getContext('2d')!.putImageData(memory.pixels,0,0);
}
// Project the same soft veil onto the orthographic map before drawing labels.
export function drawFieldVeil(s: State, g: CanvasRenderingContext2D) {
  if (!s.multiplayer || !dimAny || !dimC) return;
  const [x,y] = project(0,0), [u,v] = project(1,0), [a,b] = project(0,1);
  g.save();
  g.transform(u-x,v-y,a-x,b-y,x,y);
  g.imageSmoothingEnabled = true;
  g.drawImage(dimC,0,0,s.w,s.h);
  g.restore();
}

let viewMask = -1, viewSeat = -1, clearView=false;
function refreshVis(s: State) {
  const seat = app.onlineSeat, mask = sightOwners(s,seat);
  if(clearView!==app.settings.clarity){
    clearView=app.settings.clarity;
    // Refresh the cached dimming while paused, including the 2D veil.
    veilL.ok=false;veilL.at=-Infinity;visT=-1;
  }
  if (visT===s.tick && lastN===s.buildings.length && viewMask===mask && viewSeat===seat) return;
  viewMask=mask; viewSeat=seat; visT=s.tick; lastN=s.buildings.length;
  const n = s.w * s.h; if (vis.length !== n) { vis = new Uint8Array(n); terr = new Int8Array(n); }
  vis.fill(0); terr.fill(0);
  reveal(s, vis, seat);
  chart.update(s,seat,vis);
  // Re-plan the streets only when a building or newly scouted land could move them.
  let scouted = 0; for (let i = 0; i < n; i++) scouted += s.explored[i];
  const planned = [s.seed, chart.revision, scouted, s.buildings.length].join();
  if (planned !== streetsFor) { streetsFor = planned; streets = streetPlan(s, chart.buildings); }
  if (s.multiplayer) {
    // Drop concealed interpolated positions and accumulated damage immediately.
    for (const c of s.companies) if (c.owner !== seat && !isVisible(s,Math.floor(c.x),Math.floor(c.y))) cvis.delete(c.id);
    for (let i=dmgF.length-1;i>=0;i--) if (!cvis.has(dmgF[i].id)) dmgF.splice(i,1);
    veilL.at=-Infinity;
    battleT=-1;
  }
  for (const b of chart.buildings) {
    for (let y = Math.max(0, b.y - 2); y <= Math.min(s.h - 1, b.y + 2); y++) for (let x = Math.max(0, b.x - 2); x <= Math.min(s.w - 1, b.x + 2); x++) { const i = y * s.w + x; if (!terr[i]) terr[i] = b.owner + 1; }
  }
  if(s.multiplayer || !active())buildDim(s);
}
export const isVisible = (s: State, x: number, y: number) => vis[y * s.w + x] === 1;

// Keep the HUD suggestions and the highlighted map markers on the same
// plots. Break production ties with research bonuses, then proximity to home.
export function bestSite(s: State, sites: PlaceTile[]) {
  const k = s.kingdoms[app.onlineSeat];
  const distance = (t: PlaceTile) => Math.hypot(t.x - k.hx, t.y - k.hy);
  return sites.length ? sites.reduce((a, b) => b.v > a.v || (b.v === a.v && (b.gain && !a.gain || b.gain === a.gain && distance(b) < distance(a))) ? b : a) : undefined;
}

export function placeTiles(s: State, type: BType) {
  const k = s.kingdoms[app.onlineSeat];
  const key = [k.id, type, s.buildings.length, k.techs.length, Math.floor(s.time / 2)].join(':');
  if (placeCache.key === key) return placeCache;
  const list: PlaceTile[] = [], study = previewStudy(s, k, type);
  let best = 0;
  if (unlockedB(k, type)) for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    if (canPlace(s, k, type, x, y)) continue;
    const market = type==='market' ? marketNeighbors(s,k,x,y) : undefined;
    // Market tags rank nearby homes and usable plots. The actual current
    // income stays visible on the confirmation before a site is paid for.
    const v = market ? market.homes + market.plots : baseYield(s,k,{owner:k.id,type,x,y}).v;
    best = Math.max(best, v);
    list.push({ x, y, v, ok: true, market, district: foundingSite(s,type,x,y), ...study(x, y) });
  }
  if (list[0]?.district) {
    for (const district of ['local', 'frontier']) {
      const pick = bestSite(s, list.filter(tile => tile.district === district));
      if (pick) pick.recommended = true;
    }
  }
  placeCache = { key, list, best }; return placeCache;
}

let depthFrame=false;
function changeRenderer(s:State,depth:boolean){
  depthFrame=depth;
  // Never resume particles or play earlier damage after a view change.
  parts.length=dmgF.length=shake=0;
  cvis.clear();bvis.clear();visT=-1;previousTime=-1;
  cevSeen=s.cev?.length?s.cev[s.cev.length-1].t:0;
  if(depth){
    dropChunks();releaseSnow(s);
    for(const layer of [groundL,veilL]){
      if(layer.c)layer.c.width=layer.c.height=1;
      layer.c=null;
    }
  } else view.world?.leaveMap();
}
// A paused flat map has no simulated motion. Keep the pointer overlay at
// browser refresh speed without repainting thousands of unchanged sprites.
// Never delay an order, camera move, placement preview or selection change.
let stillRealm:State|null=null,stillAt=-1,stillKey='';
export function draw(dt: number, now: number, touchingMap = false) {
  if (!ctx) return;
  const s=app.s;
  if(s&&!app.speed&&!active()&&!depthFrame&&!s.multiplayer&&!app.place&&!app.order&&!app.hover&&!app.lasso&&!view.pending){
    const key=[s.tick,app.ui,app.cam.x,app.cam.y,app.cam.z,W,H,dpr,app.sel.join(','),app.selB,app.selE,
      app.settings.light,app.settings.weather,app.settings.rendering,app.settings.palette,app.settings.clarity].join('/');
    // The selection box lives above the canvas. While a finger is down,
    // leave the static map cached through the longest hold threshold.
    // The key changes immediately on pan, pinch, orders or a new selection.
    const maxAge=touchingMap?1:.08;
    if(stillRealm===s&&key===stillKey&&now>=stillAt&&now-stillAt<maxAge)return;
    stillAt=now;stillRealm=s;stillKey=key;
  }else stillRealm=null;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  if(s && active()!==depthFrame)changeRenderer(s,active());
  if(s && active()){
    try {
      refreshVis(s);
      updateCamera(dt);
      ctx.clearRect(0,0,W,H);
      ctx.save();
      try {
        view.world!.game({s,chart,g:ctx,time:now,dt,visible:isVisible,upgrade:upMark,sprite:buildingSprite,ping:pingAt,texts:floats,marks,sites:app.place?placeTiles(s,app.place.type):null});
      } finally {ctx.restore()}
      return;
    } catch(e){fail3D(e)}
  }
  ctx.fillStyle = s ? '#47626b' : '#1a120b'; ctx.fillRect(0, 0, W, H); if (!s) return;
  // Avoid painting the same large valley twice on resume (first at full
  // density, then again when adaptive scaling kicks in). The HUD stays native.
  const overview = autoScale && s.buildings.length > 80 && app.cam.z <= (denseOverview ? .68 : OVERVIEW_ZOOM);
  if (overview !== denseOverview || lastProfile!==app.settings.rendering) { lastProfile=app.settings.rendering; denseOverview = overview; resize(); }
  watchFrameTime(dt); frameNo++; buildUntil = performance.now() + (warm-- > 0 ? 60 : 7) /* the first frames of a realm may paint more, but never stall for long: chunks arrive over a few frames */; // the first frames of a realm may paint everything in view
  refreshVis(s);
  reduced = !!motionQuery?.matches;
  if (reduced) parts.length = 0;
  // The wall clock still drives camera movement and UI acknowledgements.
  // Scenery and combat share the exact interpolated simulation clock.
  const time = battleTime(s);
  const winter = s.time < s.kingdoms[app.onlineSeat].famineUntil;
  const prefs=s.multiplayer?{light:app.settings.light}:app.settings;
  const sky = skyAt(time, s.seed, prefs, winter);
  cover=visualSnowCover(s,s.multiplayer?undefined:app.settings.weather);
  snowStep=Math.round(32*cover);
  if(cover)startCoats();
  const elapsed = previousTime < 0 || !app.speed ? 0 : Math.max(0, Math.min(.35, time - previousTime));
  previousTime = time;
  const ambient = reduced ? 0 : time;
  lightTerrain(sky);
  const z = app.cam.z; shake = (reduced || !app.settings.shake || !app.speed) ? 0 : Math.max(0, shake - elapsed * 14);
  const sx = shake * .48 * Math.sin(time * 61), sy = shake * .39 * Math.cos(time * 83);
  stampScale(dpr * z);
  ctx.setTransform(dpr * z, 0, 0, dpr * z, (-app.cam.x * z + sx) * dpr, (-app.cam.y * z + sy) * dpr);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = z * dpr >= 1.1 ? 'low' : 'medium'; // mip-mapped scaling only matters (and only costs) when sprites are drawn well under their own size
  const x0 = Math.max(0, Math.floor(app.cam.x / TS) - 1), y0 = Math.max(0, Math.floor(app.cam.y / TS) - 2), x1 = Math.min(s.w - 1, Math.ceil((app.cam.x + W / z) / TS) + 1), y1 = Math.min(s.h - 1, Math.ceil((app.cam.y + H / z) / TS) + 2);
  const detail = z > 0.5 && !denseOverview; const ex = (x: number, y: number) => s.explored[y * s.w + x] === 1;
  // Cached ground, water and weather under the map objects.
  const camX = (-app.cam.x * z + sx) * dpr, camY = (-app.cam.y * z + sy) * dpr;
  farNow = z <= OVERVIEW_ZOOM; drawLayer(groundL, s, false, camX, camY); const baked = farNow && !!groundL.baked && !groundL.blank;
  // Blend into the static overview so pinching across its threshold never pops a canopy.
  const terrainFade = smooth((z - OVERVIEW_ZOOM) / .16);
  if (!baked && detail && !lowFx && !reduced && z > .75) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = s.terrain[y * s.w + x];
      if ((t === T.WATER || t === T.FORD) && ex(x, y)) riverLight(ctx, s, x, y, TS, ambient, sky);
    }
  }
  ctx.lineDashOffset = 0; ctx.lineCap = 'round';
  // Placement hints under the sprites.
  if (app.place) drawPlacement(s, ambient);
  // The roads' projects (sim/projects.ts): capture rings and their sprites, under the companies that stand on them
  if (s.proj) for (const p of s.proj) if (p.y >= y0 - 1 && p.y <= y1 + 1 && p.x >= x0 - 1 && p.x <= x1 + 1 && ex(p.x, p.y)) drawProject(s, p, ambient, false);
  // Everything standing on the ground, back to front.
  const landing = app.ship ? s.ships?.find(v=>v.id===app.ship)?.landing : undefined;
  const byRow: Record<number, (Building | Camp | Site)[]> = {};
  type Actor = ReturnType<typeof prepareCompany> | { ship: Ship; x: number; y: number };
  const actors: Actor[][] = [], hulls: {x:number,y:number}[][] = [];
  companyBadges.length = 0;
  // Discard dead unit/building poses without scanning the full realm every frame.
  if (frameNo % 180 === 0) {
    const companies = new Set(s.companies.map(c => c.id)), buildings = new Set(s.buildings.map(b => b.id));
    for (const id of cvis.keys()) if (!companies.has(id)) cvis.delete(id);
    for (const id of bvis.keys()) if (!buildings.has(id)) bvis.delete(id);
  }
  for (const b of chart.buildings) if (b.y >= y0 && b.y <= y1 && b.x >= x0 - 1 && b.x <= x1 + 1 && ex(b.x, b.y)) (byRow[b.y] ??= []).push(b);
  // Cull before computing cover. A hidden patrol must never give away its position.
  const inView = (unit: Company | Ship) => {
    const tx = Math.floor(unit.x), ty = Math.floor(unit.y);
    return ty >= y0 && ty <= y1 && tx >= x0 - 1 && tx <= x1 + 1 && tx >= 0 && tx < s.w
      && (unit.owner === app.onlineSeat || isVisible(s, tx, ty));
  };
  const ranks: ReturnType<typeof prepareCompany>[] = [];
  for (const c of s.companies) if (inView(c)) {
    const actor = prepareCompany(s, c, time, elapsed, detail);
    (actors[Math.floor(actor.y)] ??= []).push(actor);
    if (s.multiplayer && c.owner === app.onlineSeat) ranks.push(actor);
  }
  if (ranks.length > 1) spaceRanks(ranks, rank => rank.y);
  for (const ship of s.ships ?? []) if (inView(ship)) {
    const { x, y } = shipPose(s, ship, time);
    (actors[Math.floor(y)] ??= []).push({ x, y, ship });
    (hulls[Math.floor(y)] ??= []).push({x,y});
  }
  for (const cp of s.camps ?? []) if (cp.y >= y0 && cp.y <= y1 && cp.x >= x0 && cp.x <= x1 && ex(cp.x, cp.y)) (byRow[cp.y] ??= []).push(cp);
  for (const st of s.sites ?? []) if (st.y >= y0 && st.y <= y1 && st.x >= x0 && st.x <= x1 && ex(st.x, st.y)) (byRow[st.y] ??= []).push(st);
  for (const r of s.sackedVillages ?? []) {
    if (r.x < x0 || r.x > x1 || r.y < y0 || r.y > y1 || !ex(r.x,r.y) || chart.footprints[r.y*s.w+r.x]) continue;
    spr('rubble', (r.x+.5)*TS, (r.y+.95)*TS, TS*1.24);
    if (detail && time-r.t<40 && isVisible(s,r.x,r.y) && Math.random()<elapsed*1.5)
      emit('fx_smoke',(r.x+.5)*TS,(r.y+.5)*TS,{vy:-14,vx:5,max:2.2,size:16,grow:16,a:.6});
  }
  for (const r of s.rubble) {
    if (!isVisible(s,r.x,r.y) || r.x < x0 || r.x > x1 || r.y < y0 || r.y > y1 || !ex(r.x, r.y) || chart.footprints[r.y * s.w + r.x]) continue;
    const age = time - r.t;
    if (age >= 90) continue;
    spr('rubble', (r.x + .5) * TS, (r.y + .95) * TS, TS * 1.1, { alpha: Math.min(1, (90 - age) / 30) });
    if (detail && age < 40 && Math.random() < elapsed * 1.5) emit('fx_smoke', (r.x + .5) * TS, (r.y + .5) * TS, { vy: -14, vx: 5, max: 2.2, size: 16, grow: 16, a: .6 });
  }
  for (let y = y0; y <= y1; y++) {
    if (!baked) for (let x = x0; x <= x1; x++) {
      const i = y * s.w + x, t = s.terrain[i];
      if (!ex(x, y)) continue;
      if (t === T.FOREST || t === T.HILL) {
        const alpha = landing?.x===x && landing.y===y ? .24 : coverOpacity(actors, x, y, t === T.FOREST ? 1.4 : 1.22);
        ctx.globalAlpha = 1 - terrainFade * (1 - alpha);
        terrainSprite(s, x, y, ambient, !reduced);
        ctx.globalAlpha = 1;
      } else if (t === T.FORD) {
        // Fade the deck only for a passing hull. Troops use its solid surface.
        ctx.globalAlpha=1-terrainFade*(1-coverOpacity(hulls,x,y,1.12));
        terrainSprite(s, x, y, ambient, false);
        ctx.globalAlpha=1;
      }
      else if (!chart.footprints[i] && detail) drawDecor(s, x, y, t, h2(x, y, 1), ambient, elapsed, 1 - sky.daylight);
    }
    const row = byRow[y]; if (!row) continue;
    for (const e of row) {
      ctx.globalAlpha = coverOpacity(actors, e.x, e.y, 'prog' in e ? SIZE[e.type] ?? 1.3 : 1.45);
      if ('sk' in e) drawSite(s, e, ambient);
      else if ('gar' in e) drawCamp(s, e, ambient, elapsed, detail);
      else drawBuilding(s, e, ambient, elapsed, detail);
      ctx.globalAlpha = 1;
    }
  }
  for (const p of s.proj ?? []) if (p.x >= x0 - 1 && p.x <= x1 + 1 && p.y >= y0 - 1 && p.y <= y1 + 1 && ex(p.x, p.y)) {
    ctx.globalAlpha = coverOpacity(actors, p.x, p.y, 1.25);
    drawProject(s, p, ambient, true);
    ctx.globalAlpha = 1;
  }
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  flatLighting(ctx, sky);
  ctx.restore();
  if (sky.daylight < .98) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const row of Object.values(byRow)) for (const b of row) {
      if (!('prog' in b) || b.prog < 1 || b.hp < b.maxHp * .6 || !isVisible(s, b.x, b.y)) continue;
      const size = bulk(b.type);
      const flicker = b.type === 'keep' ? 0 : .06 * Math.sin(ambient * 5 + b.id);
      const intensity = (1 - sky.daylight) * (.87 + flicker) * coverOpacity(actors, b.x, b.y, size);
      glow(ctx, buildingSprite(s, b), (b.x + .5) * TS, (b.y + .98) * TS, size * TS, intensity);
    }
    ctx.restore();
  }
  ctx.save();
  ctx.setTransform(dpr,0,0,dpr,sx*dpr,sy*dpr);
  const crown=drawGenerals(s,ctx,isVisible,false,-1,1-sky.daylight);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  atmosphere(ctx, sky, time, winter, lowFx);
  ctx.restore();
  const homeCrests:{x:number,y:number,alpha:number,color:string}[]=[];
  // Heraldry is a navigation aid. Keep its house colour and crown distinct
  // from the night tint, while respecting foreground troops and the fog.
  for (const row of Object.values(byRow)) for (const b of row) {
    if (!('prog' in b) || b.type !== 'keep' || b.prog < 1) continue;
    const k=s.kingdoms[b.owner];
    if (!k) continue;
    ctx.globalAlpha=coverOpacity(actors,b.x,b.y,SIZE.keep??1.3);
    // At small scales the name plate is almost a full tile wide. Leave a
    // gap above it for the crest, including on a rival's keep.
    const bx=(b.x+.14)*TS, by=(b.y+(nameKeep(b.owner === app.onlineSeat) ? .42 : .86))*TS;
    if(s.multiplayer){
      homeCrests.push({x:(b.x+.5)*TS,y:(b.y+.05)*TS,alpha:ctx.globalAlpha,color:k.color});
      ctx.globalAlpha=1;
      continue;
    }
    const radius=14*Math.max(.85*z,1.15);
    if(!crown || Math.abs((bx-app.cam.x)*z-crown.cx)>crown.w/2+radius ||
        Math.abs((by-app.cam.y)*z-crown.cy)>crown.h/2+radius) keepShield(bx,by,k.color);
    ctx.globalAlpha=1;
  }
  if (!app.place) {
    siteLabels(s, ex);
    for (const p of s.proj ?? []) if (ex(p.x, p.y) && p.x >= x0 && p.x <= x1 && p.y >= y0 - 1 && p.y <= y1 + 1) {
      const t = projLabel(s, p);
      if (t) label(t, (p.x + .5) * TS, (p.y + .98) * TS + (p.kind === 'manuscript' ? 16 : ZONE * TS * .55 + 14), '#000');
    }
  }
  if(cover){
    ctx.save();
    ctx.setTransform(dpr,0,0,dpr,sx*dpr,sy*dpr);
    drawTracks(ctx,s,isVisible);
    ctx.restore();
  }
  // Keep the same draw order throughout an overlap, including across row boundaries.
  // The overview has static trees baked into the ground, underneath the entire army.
  for (const row of actors) if (row) {
    row.sort((a, b) => a.y - b.y);
    for (const actor of row) {
      if ('ship' in actor) drawShip(ctx, s, actor.ship);
      else drawCompany(s, actor, time, detail,1-sky.daylight);
    }
  }
  // Smoke and dust.
  const pvx0 = app.cam.x - 40, pvy0 = app.cam.y - 40, pvx1 = app.cam.x + W / z + 40, pvy1 = app.cam.y + H / z + 40;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life += elapsed; if (p.life >= p.max) { parts.splice(i, 1); continue; }
    p.x += p.vx * elapsed; p.y += p.vy * elapsed; p.vy += p.g * elapsed; p.rot += p.spin * elapsed;
    if (p.id === 'fx_smoke') p.x += elapsed * wind(p.x / TS, p.y / TS, time) * 7;
    const k = p.life / p.max;
    if (p.x < pvx0 || p.x > pvx1 || p.y < pvy0 || p.y > pvy1) continue; // off screen: moved on, not drawn
    ctx.globalAlpha = p.a * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85); const sz = p.size + p.grow * k;
    spr(p.id, p.x, p.y + sz / 2, sz, { rot: p.rot }); ctx.globalAlpha = 1;
  }
  if (!lowFx && !reduced && !farNow) cloudBanks(ctx, s.w * TS, s.h * TS, time);
  battleFx(s, ctx, isVisible, undefined, drawnPosition);
  const plates = s.multiplayer && app.sel.length > 1
    ? placePlates(companyBadges.filter(b => b.sel).map(({c,v,size,ry}) => ({
      c, x:(v.x-app.cam.x)*z, y:(v.y-app.cam.y-size*.74)*z-4, foot:(v.y-app.cam.y+8+ry)*z+6
    })), W, dt, reduced, crown) : [];
  if (plates.length || crown) {
    labelFrame = frameNo;
    labelBoxes = plates.map(({cx,cy,w,h}) => [cx/z+app.cam.x, cy/z+app.cam.y, (w+4)/z, (h+4)/z]);
    if(crown)labelBoxes.push([crown.cx/z+app.cam.x,crown.cy/z+app.cam.y,(crown.w+4)/z,(crown.h+4)/z]);
  }
  // Resolve the shield after company plates, and leave the front gate clear.
  for(const {x,y,alpha,color} of homeCrests){
    const pad=16*Math.min(1.6,Math.max(.85,1.15/z));
    for(const offset of [0,-.44,.44]){
      const bx=x+offset*TS;
      if(labelFrame===frameNo&&labelBoxes.some(([px,py,w,h])=>Math.abs(px-bx)<w/2+pad&&Math.abs(py-y)<h/2+pad))continue;
      if(companyBadges.some(b=>Math.abs(b.v.x-bx)<b.rx+pad&&y>b.v.y-b.size-pad&&y<b.v.y+b.ry+pad))continue;
      ctx.globalAlpha=alpha;
      keepShield(bx,y,color);
      ctx.globalAlpha=1;
      break;
    }
  }
  for (const badge of companyBadges) drawBadge(s, badge, ambient);
  if (plates.length) {
    ctx.save();
    ctx.setTransform(dpr,0,0,dpr,sx*dpr,sy*dpr);
    drawPlates(ctx, plates, s.kingdoms[app.onlineSeat].color);
    ctx.restore();
  }
  if (app.place) drawPlacement(s, ambient, true);
  drawLayer(veilL, s, true, camX, camY);
  drawOverlays(s, ambient);
  riverOverlay(s, ctx, isVisible);
  combatFx(s);
  drawBattleFx(s, elapsed, ambient);
  drawMissionFx(dt, ambient);
}

// Company tokens are painted once per colour and stretched to size: one blit each.
const TOKEN_W = 200, TOKEN_H = 116, TOKEN_R = 72, TOKEN_SQUASH = .48;
const tokens = new Map<string, HTMLCanvasElement>();
function token(fill: string, rim: string, foe: boolean, sel: boolean) {
  const key = fill + rim + foe + sel;
  let c = tokens.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = TOKEN_W; c.height = TOKEN_H;
  const g = c.getContext('2d')!, x = TOKEN_W / 2, y = TOKEN_H / 2;
  const path = (grow: number) => {
    const rx = TOKEN_R + grow, ry = TOKEN_R * TOKEN_SQUASH + grow * .7;
    g.beginPath();
    if (!foe) { g.ellipse(x, y, rx, ry, 0, 0, 7); return; }
    g.moveTo(x - rx * 1.2, y); g.lineTo(x, y - ry * 1.32); g.lineTo(x + rx * 1.2, y); g.lineTo(x, y + ry * 1.32); g.closePath();
  };
  g.lineJoin = 'round';
  path(12); g.fillStyle = '#0b060380'; g.fill();
  path(0); g.fillStyle = fill; g.fill();
  g.lineWidth = 13; g.strokeStyle = '#120a05'; g.stroke();
  g.lineWidth = 7.5; g.strokeStyle = rim; g.stroke();
  if (sel) { path(16); g.lineWidth = 11; g.strokeStyle = '#211103'; g.stroke(); g.lineWidth = 6; g.strokeStyle = rim; g.stroke(); }
  tokens.set(key, c);
  return c;
}

function drawDecor(s: State, x: number, y: number, t: number, r: number, now: number, elapsed = 0, moonlight = 0) {
  // Pick up moonlight on the small silhouettes before the common night
  // tint. The overview cache and anything behind cover stay untouched.
  function litDecor(id: string, x: number, y: number, size: number, rot = 0) {
    spr(id, x, y, size, {rot});
    if (moonlight > .01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      spr(id, x, y, size, {rot, alpha:moonlight});
      ctx.restore();
    }
  }
  const cx = (x + 0.5) * TS, by = (y + 0.9) * TS; const q = h2(x, y, 5); const ox = (h2(x, y, 6) - 0.5) * 22, oy = (h2(x, y, 8) - 0.5) * 14;
  if (t === T.WATER) {
    // Only playable vessels should look like boats on the river.
    if (q < .035) {
      const size = 19, phase = now * .37 + r * 6;
      const wx = cx + Math.sin(phase) * 10, wy = by - 8 + Math.cos(phase) * 3;
      if (!lowFx && app.cam.z > .7) {
        ctx.save(); ctx.translate(wx,wy-size*.21); ctx.scale(Math.cos(phase)<0?-1:1,1);
        wake(ctx, 0, 0, size, now + r * 2); ctx.restore();
      }
      if (!wildlifeGroup(ctx, 'duck', wx, wy - 3, r, now, moonlight)) litDecor('decor_14', wx, wy, size);
    } else if (q < .12) spr('decor_3', cx + ox, by + oy * .4, 30, { skew: wind(x,y,now) * .055 });
    return;
  }
  // Grass and seed heads sink into deeper drifts. Animals remain visible.
  if(cover && !(t===T.GRASS && q>=.085 && q<.132) && h2(x,y,41)<cover*.83)return;
  if(t===T.GRASS && q>.93){spr('decor_3',cx+ox,by+oy,29,{skew:wind(x,y,now)*.066});return}
  if (t === T.FERTILE) { if (q < 0.07) spr('decor_10', cx + ox, by + oy, 34); else if (q < 0.11) spr('decor_15', cx + ox, by + oy, 30, { skew: wind(x, y, now) * .055 }); return; }
  if (t !== T.GRASS || q >= .195) return;
  if (q < 0.05) spr('decor_1', cx + ox, by + oy, 30, { skew: wind(x, y, now) * .046 });
  else if (q < 0.085) spr('decor_2', cx + ox, by + oy, 30);
  else if (q < .132) {
    const kind=q<.105?'sheep':q<.12?'cow':'deer';
    if(!wildlifeGroup(ctx, kind, cx+ox, by+oy-6, r, now, moonlight))
      litDecor(kind==='sheep'?'decor_4':kind==='cow'?'decor_5':'decor_6',cx+ox,by+oy,42);
  }
  else if (q < 0.15) spr('decor_15', cx + ox, by + oy, 30, { skew: wind(x, y, now) * .055 });
  else if (q < 0.162) spr('decor_11', cx + ox, by + oy, 30);
  else if (q < 0.172) spr('decor_16', cx + ox * 0.4, by, 52, { skew: wind(x, y, now) * .025 });
  else if (q < 0.178) spr('decor_7', cx, by, 54);
  else if (q < 0.184) spr('decor_8', cx, by, 56);
  else if (q < 0.19) spr('decor_9', cx + ox * 0.5, by, 34);
  else if (q < 0.195) { litDecor('decor_12', cx, by, 34); if ((now + r * 1.65) % 1.65 < elapsed) emit('fx_smoke', cx - 4, by - 26, { vy: -12, vx: 4, max: 2, size: 8, grow: 12, a: 0.5 }); }
}

// which of your buildings can be upgraded right now (worked out a few times a second, not every frame)
// at most three marks, on the upgrades that would matter most and that you can pay for now (one per kind of building, the best placed first); worked out every few seconds
let upTick = -1; let upSet = new Set<number>();
function upMark(s: State, b: Building) {
  if (s.multiplayer) return false;
  if (Math.abs(s.tick - upTick) >= 25) { upTick = s.tick; const k = s.kingdoms[0], r = k.rates, spare = k.pop - r.need; const homesFull = k.pop >= r.popCap - 2 && (r.idle ?? 0) < 5; const best = new Map<string, [number, number]>();
    for (const o of s.buildings) { if (o.owner !== 0 || !TIERS[o.type] || (o.tier ?? 1) > 1 || o.up !== undefined || o.prog < 1) continue; if (o.type === 'cottage' && !homesFull) continue;
      const u = upgradeInfo(s, k, o); if (!u.opts.some(x => x.ok && (x.def.workers - u.cur!.workers <= spare || o.type === 'cottage'))) continue;
      const v = o.type === 'cottage' ? 0.01 : yieldAt(s, 0, o.type, o.x, o.y).v; const cur = best.get(o.type); if (!cur || v > cur[1]) best.set(o.type, [o.id, v]); }
    upSet = new Set([...best.values()].sort((a, c) => c[1] - a[1]).slice(0, 3).map(x => x[0])); }
  return upSet.has(b.id);
}
function drawBuilding(s: State, b: Building, now: number, dt: number, detail: boolean) {
  const cx = (b.x + 0.5) * TS, by = (b.y + 0.98) * TS; const k = s.kingdoms[b.owner]; const w = TS * bulk(b.type);
  if(b.owner!==app.onlineSeat&&!isVisible(s,b.x,b.y)){
    bvis.delete(b.id);
    if(b.type==='harbor')drawHarbor(ctx,s,b);
    else spr(buildingSprite(s,b),cx,by,w,{alpha:.82});
    if(b.type==='keep'&&nameKeep(false))label(k.name,cx,by+14,k.color);
    return;
  }
  const done = b.type === 'cathedral' || b.prog >= 1;
  const working = !done || b.up !== undefined || (b.type === 'cathedral' && b.stage < CATHEDRAL_STAGES && b.prog >= 0);
  let v = bvis.get(b.id);
  if (!v) {
    v = { done, progress: b.prog, hp: b.hp, hit: 0 };
    bvis.set(b.id, v);
  }
  if (done && !v.done) {
    v.done = true;
    if (b.owner === app.onlineSeat) sfx.built();
    for (let i = -2; i <= 2; i++) emit('fx_dust', cx + i * 10, by - 8, { vy: -8, vx: i * 6, max: .85, size: 9, grow: 15, a: .45 });
  }
  if (b.hp < v.hp - .01) {
    v.hit = .25;
    if (b.type === 'keep' && b.owner === app.onlineSeat) addShake(2.4);
  }
  v.hp = b.hp;
  v.hit = Math.max(0, v.hit - dt);
  const id = buildingSprite(s, b);
  const jx = reduced ? 0 : Math.sin(v.hit * 48) * v.hit * 5;
  const hurt = b.hp / b.maxHp;
  const close = detail && !lowFx && app.cam.z >= .9 && !app.place && !app.order;
  const localTime = now + h2(b.x, b.y) * 52;
  if (detail && !lowFx && b.type !== 'harbor') {
    shadow(ctx, cx + 4, by - w * .14, w * .98, w * .42, .5);
    if(done)castShadow(ctx,id,cx,by,w,b.type==='tower'?1.17:.84);
  }
  if (b.type === 'harbor') {
    drawHarbor(ctx, s, b);
    if (!done) bar(cx, by + 4, TS * .8, b.prog, '#d9a531');
  } else if (b.type === 'cathedral') {
    spr(id, cx + jx, by, w, {snow:hurt<.6?.3:.96});
    if (b.stage < CATHEDRAL_STAGES) bar(cx, by + 4, w * .7, (b.stage + Math.max(0, b.prog)) / CATHEDRAL_STAGES, b.prog < 0 ? '#8d8468' : '#d9a531');
  } else if (!done) {
    v.progress += (b.prog - v.progress) * (reduced ? 1 : 1 - Math.exp(-dt * 12));
    spr('site', cx, by, TS * 1.2, { alpha: 1 - v.progress * .7 });
    spr(id, cx, by, w, { clip: v.progress, alpha: .97 });
    bar(cx, by + 4, TS * .8, b.prog, '#d9a531');
  } else {
    spr(id, cx + jx, by, w, {snow:hurt<.6?.3:.96,cloth:b.type==='keep'&&b.owner===0&&!s.multiplayer?k.color:undefined});
    if (detail && hurt >= .6) {
      if ((b.type === 'cottage' || b.type === 'keep' || b.type === 'monastery' || b.type === 'infirmary' || b.type === 'university') && localTime % 1.45 < dt) {
        emit('fx_smoke', cx + w * .12, by - w * .68, { vx: 4, vy: -12, max: 2.85, size: 9, grow: 17, spin: .21, a: .49 });
      }
      if ((b.type === 'quarry' || b.type === 'mine' || b.type === 'lumber') && Math.random() < dt * .7) emit('fx_dust', cx + (Math.random() - .5) * 24, by - 14, { vy: -9, vx: 6, max: .9, size: 10, grow: 14, a: .5 });
      if (b.type === 'market' && Math.random() < dt * .22) emit('fx_coin', cx, by - w * .55, { vy: -19, max: 1, size: 10, spin: 3, a: .8 });
      if (b.type === 'monastery' && Math.random() < dt * .12) emit('fx_spark', cx, by - w * .8, { vy: -14, max: 1.1, size: 10, spin: 2, a: .7 });
    }
  }
  if (working) {
    const level = b.up !== undefined ? .49 : b.type === 'cathedral' ? (b.stage + b.prog) / CATHEDRAL_STAGES : v.progress;
    if (close) {
      hoist(ctx, cx - w * .32, by - 8, Math.min(w * .79, 24 + level * w * .6), localTime);
      porter(ctx, cx, by - 3, w * .45, localTime);
    }
    if (detail && Math.random() < dt * 3) emit('fx_dust', cx - 10, by - 13 - level * w * .45, { vy: -9, vx: 4, max: .8, size: 9, grow: 14, a: .53 });
  } else if (close && hurt >= .6 && (b.sick ?? 0) <= 0 && (b.type === 'market' || b.type === 'farm' || b.type === 'granary' || b.type === 'lumber' || b.type === 'mine')) {
    porter(ctx, cx, by - 3, w * .52, localTime);
  }
  if (hurt < .6 && done) {
    const fx = cx - w * .14, fy = by - w * .28;
    const fl = firelight(ctx, fx, fy, 58, localTime);
    spr('fire', fx, fy, TS * .52, { sy: .6 + fl * .48, skew: wind(b.x, b.y, now) * .1 });
    if (hurt < .3) spr('fire', cx + w * .18, by - w * .15, TS * .46, { sy: fl });
    if (detail && Math.random() < dt * 3) {
      emit('fx_smoke', fx, fy - 16, { vy: -22, vx: 8, max: 1.8, size: 14, grow: 22, a: .7 });
    }
  }
  if (hurt < 0.999) bar(cx, by - w * 0.92, TS * 0.8, hurt, hurt > 0.5 ? '#4f9b46' : '#c8362f');
  // economy marks: plague in a cottage, an upgrade under way, an upgrade that can be bought right now
  if ((b.sick ?? 0) > 0) { ctx.save(); const alpha = ctx.globalAlpha; ctx.globalAlpha *= 0.45 + Math.sin(now * 3 + b.id) * 0.12; ctx.fillStyle = '#7ccf3c'; ctx.beginPath(); ctx.ellipse(cx, by - w * 0.38, w * 0.44, w * 0.38, 0, 0, 7); ctx.fill(); ctx.globalAlpha = alpha; ctx.strokeStyle = '#3f8f1c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, by - 2, w * 0.4, w * 0.16, 0, 0, 7); ctx.stroke(); ctx.restore(); if (detail && Math.random() < dt * 1.5) emit('fx_smoke', cx, by - w * 0.6, { vy: -10, max: 1.4, size: 10, grow: 12, a: 0.45 }); }
  if (b.up !== undefined && done) {
    if (!close) spr('site', cx, by + 2, TS * .9, { alpha: .75 });
    bar(cx, by + 4, TS * .8, b.up, '#6ab8ff');
  }
  else if (b.owner === app.onlineSeat && done && TIERS[b.type] && !app.place && !app.order && !app.sel.length && upMark(s, b)) { const ux = cx + w * 0.3, uy = by - w * 0.78 - Math.abs(Math.sin(now * 2.4 + b.id)) * 3, z = Math.max(1, 0.8 / Math.max(0.5, app.cam.z));
    ctx.fillStyle = '#f3c95a'; ctx.strokeStyle = '#5b3d12'; ctx.lineWidth = 2 * z; ctx.beginPath(); ctx.arc(ux, uy, 9 * z, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3b2708'; ctx.beginPath(); ctx.moveTo(ux, uy - 6 * z); ctx.lineTo(ux + 5 * z, uy); ctx.lineTo(ux + 2 * z, uy); ctx.lineTo(ux + 2 * z, uy + 5 * z); ctx.lineTo(ux - 2 * z, uy + 5 * z); ctx.lineTo(ux - 2 * z, uy); ctx.lineTo(ux - 5 * z, uy); ctx.closePath(); ctx.fill(); }
  if (b.type !== 'keep' && (b.owner !== app.onlineSeat || app.cam.z < .9 || app.selB === b.id)) { ctx.fillStyle = k.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx - TS * 0.36, by - TS * 0.12, 4.5, 0, 7); ctx.fill(); ctx.stroke(); }
  if (b.type === 'keep' && nameKeep(b.owner === app.onlineSeat)) {
    // At overview zoom the name can sit directly across the defenders.
    // The shield above the gate remains available for orientation.
    const general=s.generals?.[app.onlineSeat];
    const crowded=s.multiplayer && (
      (general && general.hp>0 && Math.abs(general.x-b.x-.5)*TS*app.cam.z<65 && Math.abs(general.y-b.y-1)*TS*app.cam.z<65) ||
      (app.sel.length && s.companies.some(c=>
        c.owner===app.onlineSeat && Math.abs(c.x-b.x-.5)<1.8 && Math.abs(c.y-b.y-1)<1.1 && app.sel.includes(c.id))));
    if(!crowded)label(b.owner === app.onlineSeat ? 'Your keep' : k.name, cx, by + 14, k.color);
  }
}
function nameKeep(human: boolean) { return !human || (!app.place && app.cam.z < .6); }
function keepShield(x: number, y: number, color: string) {
  const scale = Math.min(1.6, Math.max(0.85, 1.15 / app.cam.z));
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-10, -9); ctx.quadraticCurveTo(0, -13, 10, -9);
  ctx.bezierCurveTo(10, 3, 9, 8, 0, 12); ctx.bezierCurveTo(-9, 8, -10, 3, -10, -9);
  ctx.strokeStyle = '#311d0f'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = color; ctx.fill();
  ctx.strokeStyle = '#ffda80'; ctx.lineWidth = 1.65; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6, -5); ctx.lineTo(-2.6, -1.5); ctx.lineTo(0, -6.5);
  ctx.lineTo(2.6, -1.5); ctx.lineTo(6, -5); ctx.lineTo(4, 2); ctx.lineTo(-4, 2);
  ctx.closePath(); ctx.fillStyle = '#fff0bb'; ctx.fill(); ctx.fillRect(-4, 3, 8, 1.5);
  ctx.restore();
}
function bar(cx: number, y: number, w: number, f: number, col: string) { ctx.fillStyle = '#000a'; ctx.fillRect(cx - w / 2 - 1, y - 1, w + 2, 7); ctx.fillStyle = col; ctx.fillRect(cx - w / 2, y, w * Math.max(0, Math.min(1, f)), 5); }
/** A name on the map: white on a solid dark plate (about 15:1), so it reads over grass, snow and fields alike. */
function plate(ctx2: CanvasRenderingContext2D, txt: string, x: number, y: number, size: number) { const w = ctx2.measureText(txt).width + size * 0.8, h = size * 1.4; ctx2.fillStyle = '#1a120bdd'; ctx2.beginPath(); roundRect(ctx2, x - w / 2, y - size * 1.02, w, h, size * 0.4); ctx2.fill(); }
function label(t: string, x: number, y: number, col: string) {
  const z = app.cam.z, size = Math.round(13 / Math.max(0.6, z));
  ctx.font = `700 ${size}px Georgia,serif`;
  // Withhold a clipped name while the Signal or Squads shortcut covers it.
  // Use bounds measured by the HUD so rendering never forces DOM layout.
  if(app.s?.multiplayer && app.onlineShortcut){
    const [px,py]=project(x/TS,y/TS);
    const {left,bottom}=app.onlineShortcut;
    if(py-size*z<bottom && px+(ctx.measureText(t).width+size)*z/2>left)return;
  }
  ctx.textAlign = 'center'; plate(ctx, t, x, y, size); ctx.lineWidth = 3; ctx.strokeStyle = '#000c'; ctx.strokeText(t, x, y); ctx.fillStyle = '#fff'; ctx.fillText(t, x, y); void col; }

interface Badge {
  c: Company; v: CompanyPose; size: number; rx: number; ry: number;
  hurt: boolean; sel: boolean; foeOfMine: boolean;
}
const companyBadges: Badge[] = [];
export function drawnPosition(c: Company): [number, number] | undefined {
  const v = cvis.get(c.id);
  if (v) return [v.x / TS, v.y / TS];
}
function smooth(t: number) {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
}
function prepareCompany(s: State, c: Company, time: number, dt: number, detail: boolean) {
  const wx = c.x * TS, wy = c.y * TS;
  let v = cvis.get(c.id);
  if (!v) {
    v = { x: wx, y: wy, face: 1, walk: c.id, moving: 0, scan: -1, brace: 0,
      fromX: wx, fromY: wy, toX: wx, toY: wy, tick: s.tick };
    cvis.set(c.id, v);
  }
  // Interpolate samples rather than accelerating and stopping at each
  // simulation tick. Keep stride and wheel travel locked to ground distance.
  const snap = reduced || Math.abs(s.tick - v.tick) > 1 || Math.hypot(wx-v.x, wy-v.y) > TS;
  if (s.tick !== v.tick) {
    v.fromX = v.toX; v.fromY = v.toY;
    v.tick = s.tick;
  }
  v.toX = wx; v.toY = wy;
  if (snap) { v.fromX = wx; v.fromY = wy; }
  const dx = wx - v.fromX, dy = wy - v.fromY;
  const fraction = Math.min(1, Math.max(0, (time - s.time) / DT));
  const x = v.fromX + dx * fraction, y = v.fromY + dy * fraction;
  const step = snap ? 0 : Math.hypot(x - v.x, y - v.y);
  v.x = x; v.y = y;
  noteHurt(c, v, time);
  const mounted = c.type === 'knights', siege = c.type === 'siege';
  const attack = battleState(s, c, time);
  const moving = !snap && dx * dx + dy * dy > .04;
  const f = snap ? 1 : 1 - Math.exp(-dt * 19);
  v.brace += ((attack.braced ? 1 : 0) - v.brace) * f;
  v.moving += ((moving ? 1 : 0) - v.moving) * f;
  v.walk = (v.walk + step * (mounted ? .14 : siege ? .147 : .23)) % (Math.PI * 2);
  if (moving) {
    if (Math.abs(dx) > .42) v.face = Math.sign(dx);
    if (detail && !lowFx && Math.random() < step * (mounted ? .16 : .08))
      emit('fx_dust', v.x - v.face * 10, v.y + 6, { vy: -5, max: .48, size: 7, grow: 9, a: .39 });
  } else if (!attack.target && v.scan < time) {
    if(c.order.heading!==undefined&&Math.abs(Math.sin(c.order.heading))>.2)v.face=Math.sign(Math.sin(c.order.heading));
    // Stagger idle lookouts. The previous scan ran once per unit per frame.
    v.scan = time + .6 + (c.id % 9) * .047;
    let best = 6.5 * 6.5;
    for (const e of s.companies) {
      if (e.owner === c.owner || !hostile(s, c.owner, e.owner)) continue;
      const dd = (e.x - c.x) ** 2 + (e.y - c.y) ** 2;
      if (dd < best && Math.abs(e.x - c.x) > .15) {
        best = dd; v.face = Math.sign(e.x - c.x);
      }
    }
  }
  return { c, v, attack, mounted, siege, x: v.x / TS, y: v.y / TS, gap: Infinity };
}
function drawCompany(s: State, actor: ReturnType<typeof prepareCompany>, time: number, detail: boolean, night:number) {
  const { c, v, attack, mounted, siege } = actor;
  const now = reduced ? 0 : time;
  const hurt = !reduced && app.cam.z >= .5 && v.hurt !== undefined && time - v.hurt < .18;
  const out = c.owner < 0, k = out ? null : s.kingdoms[c.owner];
  const ranged = c.type === 'archers' || c.type === 'brigands';
  const size = TS * (siege ? 1.1 : mounted ? 1.08 : .98);
  const foeOfMine = c.owner !== app.onlineSeat && hostile(s, app.onlineSeat, c.owner);
  const sprite = c.type === 'bandits' ? 'militia' : c.type === 'brigands' ? 'archers' : c.type;
  let lx = 0, ly = 0, rot = 0, bob = 0, sqy = 1;
  const stride = Math.sin(v.walk) * v.moving;
  bob = Math.abs(stride) * (mounted ? 2.65 : siege ? .42 : 1.42);
  rot = stride * (mounted ? .025 : siege ? .007 : .016);
  if (!siege) sqy += (1 - v.moving) * Math.sin(now * 2.38 + c.id) * .009;
  if (attack.braced) sqy -= .035;
  if (attack.target) {
    const ax = attack.target.x * TS - v.x, ay = attack.target.y * TS - v.y;
    const d = Math.hypot(ax, ay) || 1;
    if (Math.abs(ax) > 2) v.face = Math.sign(ax);
    // Arcs in battle-fx leave early in windup and arrive on the strike.
    // Foot and mounted companies instead step in over the last third.
    const p = attack.progress;
    let offset = 0;
    if (siege || ranged) {
      const release = launchFraction(c.type)!;
      const t = attack.phase === 'windup' ? p - release : 1;
      const pull = t < 0 ? smooth(1 + t / release) : 1 - smooth(t / .12);
      const recoil = t < 0 ? 0 : smooth(t / .1) * (1 - smooth(t / .52));
      offset = (siege ? -3.4 : -2) * recoil;
      rot += (recoil * (siege ? -.082 : -.045) + pull * .031) * v.face;
      sqy -= pull * .037;
    } else {
      const press = attack.phase === 'windup' ? -.29 * smooth(p / .59) + 1.29 * smooth((p - .65) / .35)
        : attack.phase === 'strike' ? 1 - .66 * smooth(p) : .34 * (1 - smooth(p));
      offset = press * Math.min(d * .28, attack.braced ? 4 : mounted ? 12 : 8.5);
      rot += press * .06 * ax / d;
      sqy -= Math.abs(press) * .029;
    }
    lx = ax / d * offset;
    ly = ay / d * offset;
  }
  const sel = c.owner === app.onlineSeat && app.sel.includes(c.id), eyed = app.selE === c.id, pz = 1 / Math.max(0.55, app.cam.z);
  // Leave clear ground between neighbouring gold rims at a shared post.
  const scale = rankScale(actor.gap), z = app.cam.z;
  const grouped = s.multiplayer && sel && app.sel.length > 1;
  const fitted = ringRadius(size*.42*z, TS*z, actor.gap)/z;
  const rx = grouped || !sel ? fitted : size*(.52+Math.sin(now*5)*.03);
  const ry = sel && !grouped ? size*.25 : rx*(.2/.42);
  if (sel && def0(c).range > 1.5) { const rg = rangeOf(s, c); ctx.strokeStyle = '#ffffff40'; ctx.lineWidth = 1.5 * pz; ctx.setLineDash([5, 7]); ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, rg * TS, rg * TS * 0.86, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); } // bowshot, faintly
  // A solid token under every company: house colour, light rim, dark halo.
  // Friends stand on a disc, foes on a red-edged diamond.
  const stamp = token(out ? '#1a1414' : k?.color ?? '#2b2320', sel ? (grouped ? '#fff9dc' : '#ffd24a') : foeOfMine ? '#ff3b2e' : '#e9f2ff', foeOfMine, sel);
  const tw = rx * TOKEN_W / TOKEN_R, th = ry * TOKEN_H / (TOKEN_R * TOKEN_SQUASH);
  ctx.drawImage(stamp, v.x - tw / 2, v.y + 8 - th / 2, tw, th);
  if (eyed) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2.5 * pz; ctx.setLineDash([6, 5]); ctx.lineDashOffset = now * 18; ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, rx + 7 * pz, ry + 5 * pz, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (hurt) { ctx.strokeStyle = c.owner === app.onlineSeat ? '#ff5a4a' : '#fff2c0'; ctx.lineWidth = 4 * pz; ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, rx + 3 * pz, ry + 2 * pz, 0, 0, 7); ctx.stroke(); lx -= v.face * 2.8 * (1 - smooth((time - v.hurt!) / .18)); }
  if (reduced) { lx = ly = rot = bob = 0; sqy = 1; }
  if (scale < 1) {
    ctx.save();
    ctx.translate((v.x+lx)*(1-scale),(v.y+7+ly)*(1-scale));
    ctx.scale(scale,scale);
  }
  if (detail && !lowFx) shadow(ctx, v.x + lx + 2, v.y + ly + 5, size * .9, size * .37, .45);
  if (!drawFormation(ctx, s.seed, c, v, attack, time, v.x + lx, v.y + 7 + ly, k?.color ?? '#24191b', reduced, detail && !lowFx, actor.gap, z*dpr<=1.2,!s.multiplayer,detail && !lowFx && sel && app.sel.length<=6)) {
    if (out) sprDark(sprite, v.x + lx, v.y + 14 - bob + ly, size, v.face, sqy, rot, c.id);
    else spr(sprite, v.x + lx, v.y + 14 - bob + ly, size, { sx: v.face, sy: sqy, rot, unit:c.id });
  }
  if (scale < 1) ctx.restore();
  companyBadges.push({ c, v, size:size*scale, rx, ry, hurt, sel, foeOfMine });
}
function drawBadge(s: State, badge: Badge, now: number) {
  const { c, v, size, rx, ry, hurt, sel, foeOfMine } = badge;
  const crowded = s.multiplayer && sel && app.sel.length > 1;
  const pz = 1 / Math.max(.55, app.cam.z), out = c.owner < 0;
  const compact = W < 600 || app.cam.z < .78;
  // pennant over foreign troops: red = at war with you, white = at peace, black = outlaws
  if (c.owner !== app.onlineSeat) { const px = v.x + size * 0.3, py = v.y - size * .62, h = (compact ? 13 : 18) * Math.max(1, pz * .8), w = h * .74, fl = Math.sin(now * 6 + c.id) * 2;
    ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py + h * 0.55); ctx.lineTo(px, py - h * 0.6); ctx.stroke();
    ctx.fillStyle = out ? '#141010' : foeOfMine ? '#e2352a' : '#fbf8ee'; ctx.strokeStyle = out ? '#e8e0d0' : '#2a1c12'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py - h * 0.6); ctx.lineTo(px + w, py - h * 0.35 + fl); ctx.lineTo(px, py - h * 0.08); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (out) { ctx.fillStyle = '#e8e0d0'; ctx.beginPath(); ctx.arc(px + w * 0.33, py - h * 0.35 + fl * 0.3, 2.2, 0, 7); ctx.fill(); } }
  // health: on every company in a fight (or hurt, or selected), thick enough to read on a phone; yours green to red, theirs gold to red
  const hf = c.hp / c.maxHp;
  if (!crowded && (hf < 0.999 || sel || s.time - c.fight < 4)) {
    const bw = size * (compact ? .59 : .72), bh = (compact ? 4.2 : 5.6) * pz, bx = v.x - bw / 2;
    const row=v.y-size*.84;
    const byy=s.multiplayer && labelFrame===frameNo
      ? labelSpot(v.x,row+bh,bw+4*pz,bh+9*pz)-bh : row;
    ctx.fillStyle = '#000c'; ctx.fillRect(bx - 1.5, byy - 1.5, bw + 3, bh + 3); ctx.fillStyle = c.owner === app.onlineSeat ? (hf > 0.5 ? '#5fbf4f' : hf > 0.25 ? '#e0a92e' : '#e2352a') : (hf > 0.5 ? '#e0c04a' : '#e2352a'); ctx.fillRect(bx, byy, bw * Math.max(0, Math.min(1, hf)), bh);
    if (hurt) { ctx.fillStyle = '#fff8'; ctx.fillRect(bx + bw * hf, byy, Math.min(bw * (1 - hf), 6), bh); }
    // nerve: a thin pale bar under the health bar while it is shaken
    if (c.mor !== undefined && c.mor < (compact && !sel ? 55 : 99)) { const mh = 3 * Math.max(1, pz * 0.9); ctx.fillStyle = '#000b'; ctx.fillRect(bx - 1, byy + bh + 1, bw + 2, mh + 2); ctx.fillStyle = c.mor < 40 ? '#ff9a4a' : '#bfe3ff'; ctx.fillRect(bx, byy + bh + 2, bw * c.mor / 100, mh); } }
  if (sel || app.selE === c.id) tacticsMarks(s, c, v, size, rx, pz);
}
// ---- tactics on the map: the ground under a company (a small mark at its ring), a shield wall, a charge, "Flanked!", a rout, a volley's target
// labels over companies this frame: one that would overlap another is moved up until it is clear
let labelBoxes: [number, number, number, number][] = [], labelFrame = -1;
function labelSpot(x: number, y: number, w: number, h: number): number {
  if (labelFrame !== frameNo) { labelFrame = frameNo; labelBoxes = []; }
  for (let i = 0; i < 4; i++) { const hit = labelBoxes.find(b => Math.abs(b[0] - x) < (b[2] + w) / 2 && Math.abs(b[1] - y) < (b[3] + h) / 2); if (!hit) break; y = hit[1] - (hit[3] + h) / 2 - 1; }
  labelBoxes.push([x, y, w, h]); return y;
}
function tacticsMarks(s: State, c: Company, v: { x: number; y: number }, size: number, rx: number, pz: number) {
  if (app.cam.z < 0.45) return; const t = terrainOf(s, c), ranged = U[c.type].range > 1.5;
  const mark = t === T.HILL && ranged ? ['▲', '#ffd24a'] : t === T.FOREST ? ['♣', '#9fe08a'] : t === T.FORD ? ['≈', '#8fd0ff'] : null;
  if (mark) drawTxt(mark[0], v.x + rx + 4 * pz, v.y + 8, 15, mark[1], pz);
  const ly0 = v.y - size * 1.09;
  const lab: [string, number, string] | null = c.route !== undefined ? ['Routing', 12, '#ffb0a6'] : c.flank !== undefined && s.time - c.flank < 1.4 ? ['Flanked!', 13, '#ff6a5a'] : walled(s, c) ? [s.time - (c.fortHit ?? -9) < 2 ? `Shield wall · −${Math.round((1 - TACT.wallFort) * 100)}% arrows` : `Shield wall · −${Math.round((1 - TACT.wallTaken) * 100)}% harm`, 11, '#e6efff'] : c.type === 'knights' && abilityOn(s, c) ? ['Charge!', 12, '#ffd24a'] : c.type === 'siege' && abilityOn(s, c) ? ['Fire pots', 11, '#ffb070'] : null;
  if (lab) {
    const [full, px, color] = lab;
    const text = W < 600 ? full.split(' · ')[0] : full;
    const ly = labelSpot(v.x, ly0, text.length * px * 0.55 * pz, px * 1.25 * pz);
    drawTxt(text, v.x, ly, px, color, pz);
  }
}
// Projectiles, charge trails and impact particles are shared with 3D. Only
// the local screen shake remains here.
let cevSeen = 0;
function combatFx(s: State) {
  if (!s.cev?.length) return;
  for (const e of s.cev) {
    if (e.t <= cevSeen || s.time - e.t > .4 || !app.speed || app.cam.z < .45) continue;
    if (!isVisible(s, Math.floor(e.x), Math.floor(e.y))) continue;
    if (Math.abs((e.x * TS - app.cam.x) * app.cam.z - W / 2) > W / 2 + TS ||
        Math.abs((e.y * TS - app.cam.y) * app.cam.z - H / 2) > H / 2 + TS) continue;
    if (e.k === 'shock') addShake(e.o === app.onlineSeat ? 4 : 2);
  }
  cevSeen = s.cev[s.cev.length - 1].t;
}
const def0 = (c: Company) => U[c.type];
// Reuse the same local force snapshot across the map and HUD.
let battles: Battle[] = [], battleT = -1;
export function currentBattles(s: State): Battle[] {
  if (battleT !== s.tick) {
    battleT = s.tick;
    battles = fieldBattles(s, app.onlineSeat);
    if (s.multiplayer) for (const b of battles)
      b.foes = b.foes.filter(c => isVisible(s,Math.floor(c.x),Math.floor(c.y)));
  }
  return battles;
}
// "-N": harm a company took over the last second, rising from it (summed, not per blow, so it can be read on a phone)
const dmgF: { id:number; x: number; y: number; life: number; text: string; col: string }[] = [];
function noteHurt(c: Company, v: NonNullable<ReturnType<typeof cvis.get>>, now: number) {
  const delta = (v.hp ?? c.hp) - c.hp;
  v.hp = c.hp;
  if (delta > 0.01) {
    if (v.hurt === undefined || now - v.hurt > 0.45) v.hurt = now;
    v.acc = (v.acc ?? 0) + delta;
    v.accT ??= now;
  }
  // Flush the last hit even when the next frame brings no fresh damage.
  if (v.accT === undefined || now - v.accT < 0.9) return;
  const inspecting = app.sel.includes(c.id) || app.selE === c.id;
  const compact = W < 600 || app.cam.z < .7;
  if (v.acc && v.acc >= 1 && dmgF.length < (compact ? 3 : 10) && (!compact || inspecting)) {
    dmgF.push({ id:c.id, x: v.x, y: v.y - TS * 1.1, life: 0, text: '-' + Math.round(v.acc), col: c.owner === app.onlineSeat ? '#ff9888' : '#ffe08a' });
  }
  v.acc = 0; v.accT = undefined;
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
  for (let i = dmgF.length - 1; i >= 0; i--) { const f = dmgF[i]; f.life += dt; if (f.life > 1.3) { dmgF.splice(i, 1); continue; } if (!on(f.x, f.y)) continue; const k = f.life / 1.3; ctx.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3; drawTxt(f.text, f.x, f.y - (reduced ? 8 : 26 * k) * pz, 15, f.col, pz); }
  ctx.globalAlpha = 1;
  if (z >= 0.45) for (const b of s.buildings) if (b.supp !== undefined && b.supp > s.time && (b.type === 'keep' || b.type === 'tower') && on((b.x + 0.5) * TS, (b.y + 0.5) * TS) && isVisible(s, b.x, b.y)) drawTxt(W < 600 ? 'Suppressed' : `Heads down · −${Math.round((1 - VOLLEY.suppFire) * 100)}% fire`, (b.x + 0.5) * TS, (b.y - 0.55) * TS, 13, '#ffd24a', pz); // a volley swept the wall-walk: it shoots half as hard
  // over each fight of yours in view: the health of your surviving local companies
  if (z >= 0.45) { const bars: [number, number, number, string][] = [];
    for (const bt of currentBattles(s)) { if (!bt.mine.length) continue; let top = 1e9, sx = 0, n = 0; for (const c of bt.mine) { const v = cvis.get(c.id); if (v) { top = Math.min(top, v.y); sx += v.x; n++; } } for (const c of bt.foes) { const v = cvis.get(c.id); if (v) top = Math.min(top, v.y); }
      if (!n || !on(sx / n, top)) continue;
      const y = labelSpot(sx / n, top - TS * 1.05, 96 * pz, 23 * pz);
      bars.push([sx / n, y, bt.health / 100, `Your HP ${bt.health}%`]); }
    const compact = W < 600;
    const w = (compact ? 58 : 92) * pz, h = (compact ? 4 : 9) * pz;
    if (bars.length) { ctx.fillStyle = '#000b'; ctx.beginPath(); for (const [x, y] of bars) roundRect(ctx, x - w / 2 - 2 * pz, y - 2 * pz, w + 4 * pz, h + 4 * pz, 4 * pz); ctx.fill(); // beginPath first: without it the fill took the last cloud shadow's ellipse along (the hard dark ellipse)
      ctx.fillStyle = '#352d26'; for (const [x, y] of bars) ctx.fillRect(x - w / 2, y, w, h); ctx.fillStyle = '#4f8fff'; for (const [x, y, f] of bars) ctx.fillRect(x - w / 2, y, w * f, h); ctx.fillStyle = '#fff'; for (const [x, y, f] of bars) ctx.fillRect(x - w / 2 + w * f - pz, y - 2 * pz, 2 * pz, h + 4 * pz);
      if (!compact) for (const [x, y, f, t] of bars) drawTxt('⚔ ' + t, x, y - 8 * pz, 12, f > 0.5 ? '#fff3d3' : '#ffb0a6', pz); } }
  // aiming a volley: the reach of each ready archer company, so the spot can be chosen
  if (app.order && app.order.kind === 'volley') for (const c of s.companies) if (c.owner === app.onlineSeat && app.sel.includes(c.id) && c.type === 'archers' && (c.ab ?? 0) <= s.time) { const v = cvis.get(c.id); if (!v) continue; const r = (VOLLEY.reach + (onHillRanged(s, c) ? TACT.hillRange : 0)) * TS;
    ctx.fillStyle = 'rgba(255,210,74,0.07)'; ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 3 * pz; ctx.setLineDash([10 * pz, 7 * pz]); ctx.lineDashOffset = -now * 30; ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, r, r * 0.86, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.setLineDash([]); }
  // your assault waiting for its trebuchets says so, and how many are in place
  const waiting = s.companies.filter(c => c.owner === app.onlineSeat && c.form !== undefined && s.time - c.form < 1);
  if (waiting.length) { const k0 = waiting[0].order.k, tk = s.kingdoms[k0], keep = tk ? getB(s, tk.keepId) : undefined; const eng = s.companies.filter(c => c.owner === app.onlineSeat && c.type === 'siege' && c.order.kind === 'assault' && c.order.k === k0);
    const inPlace = keep ? eng.filter(e => Math.hypot(keep.x + 0.5 - e.x, keep.y + 0.5 - e.y) <= COMBAT.formUp + 1.5).length : 0; let top = 1e9, sx = 0; for (const c of waiting) { const v = cvis.get(c.id); sx += v ? v.x : c.x * TS; top = Math.min(top, v ? v.y : c.y * TS); }
    if (on(sx / waiting.length, top)) drawTxt(W < 600 ? `Forming up ${inPlace}/${eng.length}` : `Forming up · trebuchets ${inPlace}/${eng.length}`, sx / waiting.length, top - TS * 1.15 - Math.abs(Math.sin(now * 2)) * 3, 13, '#fff', pz); }
  // a workplace in looters' hands: no work, and the seconds left before the goods are gone
  for (const b of s.buildings) if (b.loot !== undefined && (b.seized ?? 0) > s.time && s.explored[b.y * s.w + b.x]) { const x = (b.x + 0.5) * TS, y = b.y * TS; if (on(x, y)) drawTxt(`Looting ${Math.max(1, Math.ceil(RAID.secs - b.loot))}s`, x, y - TS * 0.35, 13, b.owner === app.onlineSeat ? '#ffb0a6' : '#fff3d3', pz); }
}
// outlaws wear the same gear as honest soldiers, darkened: the painting is tinted once and kept
const darkC = new Map<string, HTMLCanvasElement>();
function sprDark(id: string, cx: number, by: number, w: number, face: number, sy: number, rot: number, unit: number) {
  const art = miniature(id, cx, by, unit);
  const f = art?.rect ?? frames[id], source = art?.img ?? atlas;
  if (!f || !source) return;
  const key = art?.key ?? id;
  let c = darkC.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = f[2]; c.height = f[3];
    const g = c.getContext('2d')!;
    g.drawImage(source, f[0], f[1], f[2], f[3], 0, 0, f[2], f[3]);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(32,16,24,.38)';
    g.fillRect(0, 0, f[2], f[3]);
    darkC.set(key, c);
  }
  ctx.save(); ctx.translate(cx, by); if (rot) ctx.rotate(rot); ctx.scale(face, sy); ctx.drawImage(c, -w / 2, -w, w, w); ctx.restore();
}
// outlaw lairs: a bandit camp (bedrolls, a fire, a black banner) or a ruined tower where brigands squat
// places worth finding (sim/sites.ts): a free village with a pale banner (or its trading partner's colours), a ruined abbey,
// a wayside shrine, a cache of goods. A gold ring marks what a company can walk onto.
function drawSite(s: State, v: Site, now: number) {
  const cx = (v.x + 0.5) * TS, by = (v.y + 0.98) * TS, pz = 1 / Math.max(0.55, app.cam.z);
  const col = v.sk === 'village' && v.friend !== undefined ? s.kingdoms[v.friend].color : '#ffd24a';
  ctx.strokeStyle = col; ctx.lineWidth = 2.5 * pz; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -now * 8; ctx.beginPath(); ctx.ellipse(cx, by - 8, TS * 0.62, TS * 0.3, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  if (v.sk === 'village') { spr('cottage_1', cx - TS * 0.22, by - 4, TS * 0.9,{snow:.96}); spr('cottage_0', cx + TS * 0.26, by + 2, TS * 0.82,{snow:.96});
    if(v.friend!==undefined && app.cam.z>.85 && isVisible(s,v.x,v.y))porter(ctx,cx,by,TS*.54,now+v.id);
    const px = cx - TS * 0.48, py = by - TS * 1.05, fl = Math.sin(now * 4 + v.id) * 3; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px, by - 6); ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = v.friend !== undefined ? s.kingdoms[v.friend].color : '#f4ecd8'; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 24, py + 8 + fl); ctx.lineTo(px, py + 18); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  else if (v.sk === 'abbey') spr('decor_7', cx, by, TS * 1.35);
  else if (v.sk === 'shrine') spr('decor_9', cx, by, TS * 1.05);
  else if (v.res === 'gold') {
    spr('decor_12', cx, by, TS);
    spr('fx_coin', cx, by - TS * .35, TS * .38);
  } else spr(v.res === 'stone' ? 'quarry' : v.res === 'iron' ? 'mine' : 'decor_10', cx, by, TS);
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
function siteLabels(s: State, ex: (x: number, y: number) => boolean) {
  for(const r of s.sackedVillages??[]) if (ex(r.x,r.y)) label('Ruins of '+r.name, (r.x+.5)*TS,(r.y+.98)*TS+14,'#000');
  if (s.sites) for (const v of s.sites) if (ex(v.x, v.y) && (app.cam.z < 0.95 || v.sk === 'village')) {
    const busy=v.sk==='village'&&s.companies.some(c=>c.owner===0&&Math.abs(c.x-v.x-.5)<1&&c.y>v.y+.9&&c.y<v.y+2.8);
    label(v.name,(v.x+.5)*TS+(busy?TS*.94:0),(v.y+.98)*TS+14,'#000');
  }
}
function drawCamp(s: State, cp: Camp, now: number, dt: number, detail: boolean) {
  const cx = (cp.x + 0.5) * TS, by = (cp.y + 0.98) * TS, eyed = app.selE === cp.id, pz = 1 / Math.max(0.55, app.cam.z);
  ctx.fillStyle = '#1a141488'; ctx.strokeStyle = '#ff3b2e'; ctx.lineWidth = 2.5 * pz; ctx.beginPath(); ctx.ellipse(cx, by - 8, TS * 0.62, TS * 0.3, 0, 0, 7); ctx.fill(); ctx.stroke();
  if (eyed) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2.5 * pz; ctx.setLineDash([6, 5]); ctx.lineDashOffset = now * 18; ctx.beginPath(); ctx.ellipse(cx, by - 8, TS * 0.72, TS * 0.38, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (cp.kind === 'ruin') spr('decor_8', cx, by, TS * 1.5);
  else { spr('decor_12', cx - 6, by, TS * 1.25,{snow:.85}); const fl = firelight(ctx, cx + TS * .34, by - 2, 47, now + cp.id); spr('fire', cx + TS * .34, by - 2, TS * .42, { sy: .48 + .6 * fl }); if (detail && Math.random() < dt * 1.2) emit('fx_smoke', cx + TS * 0.34, by - TS * 0.4, { vy: -18, vx: 6, max: 2, size: 10, grow: 16, a: 0.5 }); }
  // the black banner
  const px = cx - TS * 0.42, py = by - TS * 0.95, fl = Math.sin(now * 5 + cp.id) * 3; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px, by - 6); ctx.lineTo(px, py); ctx.stroke();
  ctx.fillStyle = '#141010'; ctx.strokeStyle = '#e8e0d0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 26, py + 9 + fl); ctx.lineTo(px, py + 20); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#e8e0d0'; ctx.beginPath(); ctx.arc(px + 9, py + 10 + fl * 0.3, 3, 0, 7); ctx.fill();
  if (cp.kind === 'camp' && cp.hp < cp.maxHp - 0.5) bar(cx, by - TS * 1.12, TS * 0.8, cp.hp / cp.maxHp, cp.hp / cp.maxHp > 0.5 ? '#4f9b46' : '#c8362f');
  if (app.cam.z < 0.75 || eyed) {
    const ship = app.ship && s.ships?.find(v=>v.id===app.ship);
    const atBank = ship && Math.abs(ship.x*TS-cx)<TS*1.6 && Math.abs(ship.y*TS-by-14)<TS*.9;
    label(cp.kind === 'camp' ? 'Bandit camp' : 'Ruins', cx, atBank ? by-TS*1.15 : by+14, '#000');
  }
  // a price on its head: a gold badge over the camp while the bounty runs
  if (s.bounty && s.bounty.camp === cp.id) { const bx = cx + TS * 0.32, byy = by - TS * 1.3 - Math.abs(Math.sin(now * 2.5)) * 4; ctx.fillStyle = '#f3c95a'; ctx.strokeStyle = '#5b3d12'; ctx.lineWidth = 2.5 * pz; ctx.beginPath(); ctx.arc(bx, byy, 13 * pz, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = `800 ${Math.round(11 * pz)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = '#3b2708'; ctx.fillText(String(s.bounty.gold), bx, byy + 4 * pz); label('Bounty', bx, byy - 17 * pz, '#000'); }
}

type PlacementSite = Pick<PlaceTile, 'x' | 'y' | 'v' | 'gain' | 'district' | 'recommended'>;
const yieldBadges = new Map<string, HTMLCanvasElement>();

// Both maps pass projected tile centres in CSS pixels. Rasterize once per
// backing resolution and blit at an integer pixel, even during a pinch.
export function placementLabels(g: CanvasRenderingContext2D, type: BType, sites: PlacementSite[], unit: number, stride: number, goal: boolean) {
  // A single checked farm and its own rate take precedence in a short map strip.
  if(type==='farm' && H<360 && app.place && app.place.x>=0)return null;
  const markers = type === 'farm' && !goal && sites.length > 8 && stride < 82 ? farmMarkers(sites) : null;
  const width = Math.max(30, Math.min(58, Math.floor(Math.min(unit, stride * 1.25)) - 4));
  const compact = width < 48;
  return (tile: PlacementSite, featured: boolean, x: number, y: number) => {
    if (x < width / 2 || x > W - width / 2 || y < app.hudTop + 16 || y > Math.min(H,app.hudBottom) - 12) return;
    if (markers?.(g, tile, x, y)) return;
    const frontier = tile.district === 'frontier';
    const prefix = ''; // near and far plots differ by colour; the panel says which in words
    const rate = type === 'market' ? tile.v : type === 'cottage' ? (tile.v > 0 ? '+' : '') + tile.v : Math.round(tile.v * 60);
    const star = !!(tile.gain && compact && tile.district);
    const text = prefix + rate + (tile.gain && !star ? '✦' : '');
    const key = [dpr, width, featured, text, star].join('/');
    let c = yieldBadges.get(key);
    if (!c) {
      if (yieldBadges.size >= 128) yieldBadges.clear();
      c = document.createElement('canvas');
      c.width = Math.round(width * dpr); c.height = Math.round(34 * dpr);
      const ink = frontier ? '#ffe4a8' : tile.district ? '#e0fff2' : '#fff7d7';
      const b = c.getContext('2d')!, cx = width / 2;
      b.scale(dpr, dpr);
      b.font = 'bold ' + (compact ? 15 : 16) + 'px Arial,sans-serif';
      b.textAlign = 'center'; b.textBaseline = 'alphabetic'; b.lineJoin = 'round';
      if (featured) {
        const w = Math.min(width - 1, Math.ceil(b.measureText(text).width) + (compact ? 6 : 9));
        b.beginPath(); roundRect(b, cx - w / 2, 9.5, w, 20, 5);
        b.fillStyle = frontier ? '#572d11' : tile.district ? '#113d34' : '#1e3715'; b.fill();
        b.strokeStyle = ink; b.lineWidth = 1; b.stroke();
        if (!star) {
          b.beginPath(); b.moveTo(cx-5, 9); b.lineTo(cx, 4); b.lineTo(cx+5, 9);
          b.strokeStyle = '#241b0f'; b.lineWidth = 2; b.stroke();
          b.fillStyle = ink; b.fill();
        }
      } else {
        b.lineWidth = 3.5; b.strokeStyle = '#130f09f5';
        b.strokeText(text, cx, 25, width - 6);
      }
      b.fillStyle = ink; b.fillText(text, cx, 25, width - 6);
      if (star) {
        b.strokeStyle = '#241b0f'; b.lineWidth = 2; b.strokeText('✦', cx, 13);
        b.fillStyle = '#ffe06c'; b.fillText('✦', cx, 13);
      }
      yieldBadges.set(key, c);
    }
    const left = Math.round(x * dpr - c.width / 2);
    const top = Math.round((y - 20) * dpr);
    g.drawImage(c, left / dpr, top / dpr, c.width / dpr, c.height / dpr);
  };
}

export function selectedSite(g: CanvasRenderingContext2D, x: number, y: number, sites:PlacementSite[]) {
  g.save();
  const p=app.place;
  if(p?.type==='farm' && H<360 && x>0 && x<W){
    const site=sites.find(t=>t.x===p.x && t.y===p.y);
    if(site && site.district){
      const name=site.district==='frontier'?'Farther out':'Near keep';
      const text=name+' · '+Math.round(site.v*60);
      g.font='700 13px system-ui,sans-serif';
      const w=Math.ceil(g.measureText(text).width)+20;
      const left=x+w+6<W?x:x-w;
      g.beginPath();roundRect(g,left,y-11,w,22,6);
      g.fillStyle='#312412';g.fill();g.lineWidth=1.5;g.strokeStyle='#ffdb56';g.stroke();
      g.fillStyle='#fff2cb';g.textBaseline='middle';g.textAlign='center';
      g.fillText(text,left+w/2+(left===x?3:-3),y);
    }
  }
  g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2);
  g.fillStyle = '#ffdb56'; g.fill(); g.strokeStyle = '#29190c'; g.lineWidth = 1.5; g.stroke();
  g.beginPath(); g.moveTo(x - 3.5, y); g.lineTo(x - 1, y + 2.5); g.lineTo(x + 3.5, y - 2.5);
  g.lineWidth = 2; g.lineCap = g.lineJoin = 'round'; g.stroke();
  g.restore();
}

// In a dense field, show each district/rate once, anchored to the first
// visible plot. Other plots keep the same marker, with sprouts for higher
// yields and a gold research star. Hovering or selecting reveals the amount.
function farmMarkers(sites: PlacementSite[]) {
  const rate = (tile: PlacementSite) => Math.round(tile.v * 60);
  const group = (tile: PlacementSite) => (tile.district ?? '') + rate(tile) + (tile.gain ?? '');
  const shown = new Set<string>();
  let base = Infinity;
  for (const tile of sites) {
    base = Math.min(base, rate(tile));
    if (tile.recommended) shown.add(group(tile));
  }
  return (g: CanvasRenderingContext2D, tile: PlacementSite, x: number, y: number) => {
    if (tile.recommended || (app.hover?.x === tile.x && app.hover.y === tile.y)) return false;
    const key = group(tile), repeated = shown.has(key);
    shown.add(key);
    if (!repeated) return false;
    const frontier = tile.district === 'frontier';
    g.save(); g.translate(x, y);
    g.lineWidth = 1.5; g.lineJoin = 'round'; g.strokeStyle = '#141108ec';
    g.fillStyle = frontier ? '#ffcf72' : '#c9f7bd';
    g.beginPath();
    if (tile.gain) {
      g.fillStyle = '#ffe06c';
      g.moveTo(0,-7); g.lineTo(2,-2); g.lineTo(7,0); g.lineTo(2,2);
      g.lineTo(0,7); g.lineTo(-2,2); g.lineTo(-7,0); g.lineTo(-2,-2); g.closePath();
    } else if (rate(tile) > base) {
      g.moveTo(0,4); g.quadraticCurveTo(-6,3,-6,-3); g.quadraticCurveTo(-2,-3,0,0);
      g.quadraticCurveTo(1,-5,6,-5); g.quadraticCurveTo(6,2,1,4); g.closePath();
    } else if (frontier) {
      g.moveTo(0,-4); g.lineTo(4,0); g.lineTo(0,4); g.lineTo(-4,0); g.closePath();
    } else g.arc(0,0,2.5,0,Math.PI*2);
    g.stroke(); g.fill(); g.restore();
    return true;
  };
}

function drawPlacement(s: State, now: number, labels = false) {
  const p = app.place!; const pc = placeTiles(s, p.type); const z = app.cam.z; const pulse = 0.3 + Math.sin(now * 4) * 0.08;
  const showV = !!B[p.type].out || p.type === 'cottage'; const g = app.goal?.type === p.type && app.goal.within < 99 ? app.goal : null;
  if (g && !labels) { ctx.save(); ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeStyle = '#ffe28a'; ctx.beginPath(); ctx.arc((g.near[0] + 0.5) * TS, (g.near[1] + 0.5) * TS, g.within * TS, 0, 7); ctx.stroke(); ctx.restore(); }
  if (g && labels) label(g.label, (g.near[0] + 0.5) * TS, (g.near[1] + 1.75) * TS, '#000');
  // Only rank unequal yields. Keep a quest's gold target unambiguous.
  // A selected quarry must sit above the hill sprite, below nearby yield labels.
  if (labels && p.x >= 0) {
    const cx = (p.x + 0.5) * TS, by = (p.y + 0.98) * TS;
    ctx.beginPath();
    roundRect(ctx, p.x * TS + 2, p.y * TS + 2, TS - 4, TS - 4, 9);
    ctx.fillStyle = p.type === 'quarry' ? '#102c30' : '#12252bd6'; ctx.fill();
    ctx.strokeStyle = '#29190c'; ctx.lineWidth = 5 / z; ctx.stroke();
    ctx.strokeStyle = '#ffdb56'; ctx.lineWidth = 2.6 / z; ctx.stroke();
    if (p.type === 'harbor') drawHarbor(ctx, s, { x: p.x, y: p.y, owner: app.onlineSeat, prog: 1, id: 0 }, true);
    // Keep the quarry on its high-contrast plinth and preview the same
    // era and site variant as the completed building.
    else if (p.type === 'quarry') spr(buildingSprite(s,{type:p.type,owner:app.onlineSeat,stage:1}),cx,by-TS*.10,TS*.86);
    else spr(buildingSprite(s, { type: p.type, owner: app.onlineSeat, stage: 1 }), cx, by - Math.abs(Math.sin(now * 3)) * 4, TS * (SIZE[p.type] ?? 1.12), { alpha: 1 });
  }
  const unit = TS * z;
  const badge = labels && showV ? placementLabels(ctx, p.type, pc.list, unit, unit, !!g) : null;
  if (labels) {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const rank = showV && !g && pc.best > 0 && pc.list.some(t => t.v < pc.best - 1e-6);
  const x0 = app.cam.x, y0 = app.cam.y, x1 = x0 + W / z, y1 = y0 + H / z;
  for (const t of pc.list) {
    const x = t.x * TS, y = t.y * TS;
    if (x + TS < x0 || y + TS < y0 || x > x1 || y > y1) continue;
    const best = !g && (t.district ? t.recommended : rank && t.v >= pc.best - 1e-6);
    const chosen = t.x === p.x && t.y === p.y;
    if (labels) {
      if (!badge || z <= .48 || chosen) continue;
      badge(t, !!best, (x + TS / 2 - x0) * z, (y + TS / 2 - y0) * z);
      continue;
    }
    const q = showV && pc.best > 0 ? Math.max(0, t.v) / pc.best : 1;
    const gl = g && Math.hypot(t.x - g.near[0], t.y - g.near[1]) < g.within;
    ctx.fillStyle = gl ? `rgba(255,205,60,${pulse + 0.14})` : showV ? `rgba(${Math.round(210 - 170 * q)},${Math.round(120 + 110 * q)},60,${best ? pulse * .85 : pulse * .38})` : `rgba(70,220,90,${g ? pulse * 0.45 : pulse})`;
    ctx.beginPath(); roundRect(ctx, x + 3, y + 3, TS - 6, TS - 6, 9); ctx.fill();
    if (gl || (best && !chosen)) {
      ctx.strokeStyle = gl ? '#7a4a00' : '#123514'; ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = gl ? '#fff3b0' : t.district === 'frontier' ? '#ffdc8a' : '#bbffb5'; ctx.lineWidth = 2; ctx.stroke();
    } else if (showV && !chosen) {
      ctx.strokeStyle = t.district === 'frontier' ? '#ffda8b9c' : '#cff6b680';
      ctx.lineWidth = 1 / z; ctx.stroke();
    }
  }
  if (labels) {
    if (p.x >= 0) selectedSite(ctx, ((p.x + .5) * TS - x0) * z, ((p.y + .81) * TS - y0) * z, pc.list);
    ctx.restore();
  }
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
  for (const c of s.companies) if (c.owner === app.onlineSeat && app.sel.includes(c.id)) { const v = cvis.get(c.id), o = c.order; if (!v || o.tx < 0) continue;
    let gx = (o.tx + 0.5) * TS, gy = (o.ty + 0.5) * TS; const red = o.kind === 'raid' || o.kind === 'assault' || o.kind === 'attack' || o.kind === 'amove', blue = o.kind === 'guard' || o.kind === 'recall';
    if (o.kind === 'attack' && o.tt === 'c') { const e = s.companies.find(e => e.id === o.id), ev = e && cvis.get(e.id); if (ev) { gx = ev.x; gy = ev.y + 6; } }
    if (o.kind === 'recall') { gx = (s.kingdoms[app.onlineSeat].hx + 0.5) * TS; gy = (s.kingdoms[app.onlineSeat].hy + 1.5) * TS; }
    const col = red ? '#ff4a3a' : blue ? '#6ab8ff' : o.kind === 'patrol' ? '#ffe27a' : '#7dff6a'; const far = Math.hypot(gx - v.x, gy - v.y) > TS * 0.45;
    if (o.kind === 'hold' && !far) continue;
    if (o.tt==='general' && Math.hypot(gx-v.x,gy-v.y)<TS*1.12) continue;
    if (far) { ctx.setLineDash([8 * pz, 7 * pz]); ctx.lineDashOffset = -now * 30; ctx.strokeStyle = '#0008'; ctx.lineWidth = 5 * pz; ctx.beginPath(); ctx.moveTo(v.x, v.y + 6);
      // the road they will take: along the found path when there is one
      const pts: number[] = c.path.length > 1 && c.path.length < 80 && c.tgt === undefined ? c.path : []; for (let i = 1; i < pts.length - 1; i += 2) ctx.lineTo((pts[i] % s.w + 0.5) * TS, (Math.floor(pts[i] / s.w) + 0.5) * TS);
      ctx.lineTo(gx, gy); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 2.5 * pz; ctx.stroke(); ctx.setLineDash([]); }
    destMark(gx, gy, col, now, red, pz);
    if (o.kind === 'patrol' && o.px !== undefined && o.py !== undefined) { const qx = (o.px + 0.5) * TS, qy = (o.py + 0.5) * TS; ctx.setLineDash([3 * pz, 8 * pz]); ctx.strokeStyle = col; ctx.lineWidth = 2.5 * pz; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(qx, qy); ctx.stroke(); ctx.setLineDash([]); destMark(qx, qy, col, now, false, pz); } }
  // the first end of a patrol beat, while the second is being chosen
  if (app.order && app.order.kind === 'patrol' && app.order.x !== undefined) destMark((app.order.x + 0.5) * TS, (app.order.y! + 0.5) * TS, '#ffe27a', now, false, pz);
  // rally banner
  { const home = s.kingdoms[app.onlineSeat], r = home.rally; if (r && home.alive) { const x = (r.x + 0.5) * TS, y = (r.y + 0.7) * TS, fl = Math.sin(now * 5) * 2; ctx.strokeStyle = '#2a1c12'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 34); ctx.stroke(); ctx.fillStyle = home.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y - 34); ctx.lineTo(x + 20, y - 27 + fl); ctx.lineTo(x, y - 19); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
  // order pings
  for (let i = marks.length - 1; i >= 0; i--) { const m = marks[i], a = (performance.now() - m.t) / 650; if (a >= 1) { marks.splice(i, 1); continue; } ctx.globalAlpha = 1 - a; ctx.strokeStyle = MARK_COL[m.kind]; ctx.lineWidth = 4 * pz; ctx.beginPath(); ctx.ellipse(m.x, m.y, (8 + a * 34) * pz, (5 + a * 22) * pz, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
  // drag-box
  if (app.lasso) { const L = app.lasso, z = app.cam.z, x = Math.min(L.x0, L.x1) / z + app.cam.x, y = Math.min(L.y0, L.y1) / z + app.cam.y, w = Math.abs(L.x1 - L.x0) / z, h = Math.abs(L.y1 - L.y0) / z; ctx.fillStyle = '#ffffff22'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * pz; ctx.setLineDash([8 * pz, 6 * pz]); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
    if (w < 8 && h < 8) { ctx.beginPath(); ctx.arc(x, y, 26 * pz, 0, 7); ctx.stroke(); } }
  const b = app.selB ? getB(s, app.selB) : undefined;
  if (b) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 3.5; ctx.setLineDash([10, 6]); ctx.lineDashOffset = now * 20; ctx.beginPath(); roundRect(ctx, b.x * TS + 1, b.y * TS + 1, TS - 2, TS - 2, 10); ctx.stroke(); ctx.setLineDash([]); }
  if (app.hover && !app.lasso && (app.place?.x !== app.hover.x || app.place.y !== app.hover.y)) { const h = app.hover; ctx.strokeStyle = app.place ? (h.ok ? '#8dff7a' : '#ff6a5a') : '#fff'; ctx.globalAlpha = app.place ? 0.9 : 0.75; ctx.lineWidth = 3; ctx.beginPath(); roundRect(ctx, h.x * TS + 2, h.y * TS + 2, TS - 4, TS - 4, 9); ctx.stroke(); ctx.globalAlpha = 1; } // mouse hover: the tile under the pointer
  if (app.order && app.order.kind === 'amove') { ctx.fillStyle = `rgba(255,82,64,${0.05 + Math.sin(now * 4) * 0.02})`; ctx.fillRect(app.cam.x, app.cam.y, W / app.cam.z, H / app.cam.z); }
  void U;
}
// ---- missions: a line of text that rises from a tile ("+36 food a minute") and a ring that marks where to act ----
type FloatLine = { x: number; y: number; life: number; text: string; col: string; res?: string; sum?: number; n?: number; what?: string };
const floats: FloatLine[] = []; let pingAt: { x: number; y: number; until: number } | null = null;
/** A line rising from a tile. Gains of one resource that land within about a second share a plate: "4 farms +288 food a minute". */
export function floatText(tx: number, ty: number, text: string, col = '#b9f29a', what?: string) {
  const x = (tx + 0.5) * TS;
  const m = /^([+−])(\d+) (\w+) a minute$/.exec(text);
  if (m && what) {
    const res = m[1] + m[3], old = floats.find(f => f.res === res && f.life < 1.1);
    if (old) {
      old.n!++; old.sum! += +m[2]; old.life = Math.min(old.life, .4);
      if (old.what !== what) old.what = 'Buildings';
      old.text = `${old.n} ${old.what!.toLowerCase()} ${m[1]}${old.sum} ${m[3]} a minute`;
      return;
    }
  }
  if (floats.length > 12) floats.shift();
  const y = (ty + 0.2) * TS - floats.filter(f => Math.abs(f.x - x) < 4 && f.life < 0.6).length * 22;
  floats.push({ x, y, life: 0, text, col, ...(m && what ? { res: m[1] + m[3], sum: +m[2], n: 1, what } : {}) });
  for (let i = 0; i < 6; i++) emit('fx_spark', x + (Math.random() - 0.5) * 44, y + 24 - Math.random() * 30, { vy: -34, max: 0.8 + Math.random() * 0.5, size: 12 + Math.random() * 8, spin: 3 });
}
// The corner map floats over the game canvas; plates step aside rather than slide under it.
let covered: [number, number, number, number] | null = null, coveredAt = -1e9;
export function mapCorner(): [number, number, number, number] | null {
  const now = performance.now();
  if (now - coveredAt > 500) {
    coveredAt = now; covered = null;
    const el = document.querySelector<HTMLElement>('.mm-tray');
    if (el && cv) {
      const r = el.getBoundingClientRect(), c = cv.getBoundingClientRect();
      if (r.width && r.height) covered = [r.left - c.left, r.top - c.top, r.width, r.height];
    }
  }
  return covered;
}
/** Where a plate of this size centred at (x, y) CSS px should sit to stay clear of the corner map. */
export function clearOfMap(x: number, y: number, w: number, h: number) {
  const m = mapCorner();
  if (!m || x + w / 2 < m[0] - 4 || x - w / 2 > m[0] + m[2] + 4 || y + h / 2 < m[1] || y - h / 2 > m[1] + m[3] + 4) return x;
  return m[0] + m[2] / 2 > W / 2 ? m[0] - w / 2 - 6 : m[0] + m[2] + w / 2 + 6;
}
export function ping(tx: number, ty: number, secs = 7) { pingAt = { x: tx, y: ty, until: performance.now() + secs * 1000 }; }
function drawMissionFx(dt: number, now: number) {
  const z = app.cam.z;
  if (pingAt) { if (performance.now() > pingAt.until) pingAt = null; else { const cx = (pingAt.x + 0.5) * TS, cy = (pingAt.y + 0.5) * TS, ph = (now * 1.2) % 1; ctx.lineWidth = 4 / Math.max(0.6, z); ctx.strokeStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(cx, cy, TS * 0.62, 0, 7); ctx.stroke(); ctx.globalAlpha = 1 - ph; ctx.beginPath(); ctx.arc(cx, cy, TS * (0.62 + ph * 0.9), 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    const by = cy - TS * 0.8 - Math.abs(Math.sin(now * 4)) * 10; ctx.fillStyle = '#ffd24a'; ctx.strokeStyle = '#000c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, by + 14); ctx.lineTo(cx - 12, by - 6); ctx.lineTo(cx + 12, by - 6); ctx.closePath(); ctx.stroke(); ctx.fill(); } }
  const font = Math.round((W < 600 ? 14 : 16) / Math.max(.7, z));
  const top = app.cam.y + (app.hudTop + 18) / z;
  let shown = 0;
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i];
    f.life += dt;
    if (f.life > 2.6) { floats.splice(i, 1); continue; }
    if (app.place) continue; // keep live yields clear of income notices
    if (shown >= (W < 600 ? 2 : 4)) continue;
    const k = f.life / 2.6, y = f.y - (reduced ? 16 : 46 * (1 - (1 - k) ** 2));
    if (y < top) continue;
    ctx.font = `700 ${font}px system-ui,sans-serif`;
    const hw = ctx.measureText(f.text).width / 2 + font * .48;
    let x = Math.max(app.cam.x + hw, Math.min(app.cam.x + W / z - hw, f.x));
    x = app.cam.x + clearOfMap((x - app.cam.x) * z, (y - app.cam.y) * z, hw * 2 * z, font * 1.58 * z) / z;
    const baseline = labelSpot(x, y, hw * 2, font * 1.58);
    if (baseline < top) continue;
    shown++;
    ctx.globalAlpha = k < .75 ? 1 : (1 - k) / .25;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4 / Math.max(.7, z); ctx.strokeStyle = '#000d';
    plate(ctx, f.text, x, baseline, font);
    ctx.strokeText(f.text, x, baseline);
    ctx.fillStyle = f.col;
    ctx.fillText(f.text, x, baseline);
    ctx.globalAlpha = 1;
  }
}
export function resetVisuals() {
  floats.length = marks.length = dmgF.length = parts.length = 0;
  pingAt = null; shake = cevSeen = 0; battleT = visT = -1; battles = [];
  upTick = -25; upSet.clear(); kbKey = krKey = placeCache.key = '';
  dropChunks(); resetScale(); cvis.clear(); bvis.clear(); previousTime = -1;
}
if(typeof window!=='undefined') window.addEventListener('hc-miniatures',()=>{groundL.ok=false;groundL.at=-Infinity;});
