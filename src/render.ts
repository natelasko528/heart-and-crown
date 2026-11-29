// Canvas renderer. Art is static painted sprites; every bit of motion here is coded.
import { State, Building, Company, getB, canPlace, yieldAt, unlockedB } from './sim/sim';
import { T, B, U, BType, CATHEDRAL_STAGES, STYLES } from './sim/data';
import { app, img } from './app';

export const TS = 64; // world pixels per tile
let cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, W = 0, H = 0, dpr = 1;
let atlas: HTMLImageElement | null = null; let frames: Record<string, number[]> = {};
const tex: Record<string, HTMLImageElement> = {}; const splats = new Map<string, HTMLCanvasElement>();
const TEX_IDS = ['tex_grass', 'tex_grass2', 'tex_grass3', 'tex_fertile', 'tex_fertile2', 'tex_water', 'tex_water2', 'tex_fog', 'tex_forest', 'tex_hill', 'tex_dirt'];

function load(src: string) { return new Promise<HTMLImageElement | null>(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
export async function initRender(canvas: HTMLCanvasElement) {
  cv = canvas; ctx = cv.getContext('2d')!; resize(); addEventListener('resize', resize);
  const [a, j] = await Promise.all([load('assets/atlas.webp'), fetch('assets/atlas.json').then(r => r.json()).catch(() => ({}))]);
  atlas = a; frames = j.frames ?? j;
  await Promise.all(TEX_IDS.map(async id => { const i = await load(img(id)); if (i) tex[id] = i; }));
}
function resize() { dpr = Math.min(3, devicePixelRatio || 1); const r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
export const viewSize = () => [W, H];
export function screenToTile(px: number, py: number): [number, number] { return [(px / app.cam.z + app.cam.x) / TS, (py / app.cam.z + app.cam.y) / TS]; }
export function centerOn(tx: number, ty: number, bias = 0.42) { app.cam.x = (tx + 0.5) * TS - W / app.cam.z / 2; app.cam.y = (ty + 0.5) * TS - H * bias / app.cam.z; clampCam(); }
export function clampCam() {
  const s = app.s; if (!s) return; const c = app.cam; c.z = Math.max(0.34, Math.min(1.5, c.z));
  const mw = s.w * TS, mh = s.h * TS, vw = W / c.z, vh = H / c.z, pad = 3 * TS;
  c.x = Math.max(-pad, Math.min(mw - vw + pad, c.x)); c.y = Math.max(-pad - 100 / c.z, Math.min(mh - vh + pad + 260 / c.z, c.y));
}
const h2 = (x: number, y: number, k = 0) => { let h = (x * 374761393 + y * 668265263 + k * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function region(x: number, y: number, k: number) { // smooth, patchy value for picking texture variants
  const f = (a: number, b: number) => h2(a, b, k); const gx = x / 5, gy = y / 5, xi = Math.floor(gx), yi = Math.floor(gy), u = gx - xi, v = gy - yi;
  return f(xi, yi) * (1 - u) * (1 - v) + f(xi + 1, yi) * u * (1 - v) + f(xi, yi + 1) * (1 - u) * v + f(xi + 1, yi + 1) * u * v;
}

// ---- which painting stands for a building ----
const FOUR = new Set(['farm', 'lumber', 'quarry', 'monastery', 'barracks', 'wall', 'tower']);
const THREE = new Set(['mine', 'market', 'granary', 'infirmary']);
export function buildingSprite(s: State, b: { type: BType; owner: number; stage?: number }, eraOverride?: number): string {
  const k = s.kingdoms[b.owner]; const era = eraOverride ?? k.era; let id: string = b.type;
  if (b.type === 'keep') { const st = STYLES.findIndex(x => x.color === k.color); id = st > 0 && !k.human ? `keepr${st}_${era < 2 ? 'a' : 'b'}` : `keep_${era}`; if (!frames[id]) id = `keep_${era}`; }
  else if (b.type === 'cottage') id = `cottage_${era}`;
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
function emit(id: string, x: number, y: number, o: Partial<P> = {}) { if (parts.length > 260) return; parts.push({ x, y, vx: 0, vy: 0, life: 0, max: 1, id, size: 20, grow: 0, rot: 0, spin: 0, a: 1, g: 0, ...o }); }
const cvis = new Map<number, { x: number; y: number; face: number; walk: number; shot: number }>();
const bvis = new Map<number, { done: boolean; pop: number; hp: number; hit: number }>();
let vis = new Uint8Array(0), terr = new Int8Array(0), visT = -1, lastN = -1;
let placeCache: { key: string; list: { x: number; y: number; v: number; ok: boolean }[]; best: number } = { key: '', list: [], best: 0 };
export let shake = 0; export const addShake = (v: number) => { shake = Math.max(shake, v); };

function spr(id: string, cx: number, by: number, w: number, o: { skew?: number; rot?: number; alpha?: number; sx?: number; sy?: number; clip?: number } = {}) {
  const f = frames[id]; if (!f || !atlas) { ctx.fillStyle = '#8a6a3c'; ctx.fillRect(cx - w / 3, by - w * 0.6, w / 1.5, w * 0.6); return; }
  const h = w; ctx.save(); ctx.translate(cx, by); if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  if (o.rot) ctx.rotate(o.rot); if (o.skew) ctx.transform(1, 0, o.skew, 1, 0, 0); if (o.sx || o.sy) ctx.scale(o.sx ?? 1, o.sy ?? 1);
  if (o.clip !== undefined) { const c = Math.max(0, Math.min(1, o.clip)); ctx.drawImage(atlas, f[0], f[1] + f[3] * (1 - c), f[2], f[3] * c, -w / 2, -h * c, w, h * c); }
  else ctx.drawImage(atlas, f[0], f[1], f[2], f[3], -w / 2, -h, w, h);
  ctx.restore();
}
function splat(id: string, tx: number, ty: number): HTMLCanvasElement | null {
  const t = tex[id]; if (!t) return null; const key = id + ':' + ((tx & 3) | ((ty & 3) << 2)); let c = splats.get(key); if (c) return c;
  const S = 160, tile = 80, pad = (S - tile) / 2, q = t.width / 4; c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) g.drawImage(t, (((tx + i) & 3)) * q, (((ty + j) & 3)) * q, q, q, pad + i * tile, pad + j * tile, tile, tile);
  g.globalCompositeOperation = 'destination-in';
  const m = document.createElement('canvas'); m.width = m.height = S; const mg = m.getContext('2d')!; mg.filter = `blur(${pad * 0.36}px)`; mg.fillStyle = '#000'; mg.beginPath(); mg.roundRect(pad * 0.74, pad * 0.74, S - pad * 1.48, S - pad * 1.48, pad * 0.95); mg.fill();
  g.drawImage(m, 0, 0); splats.set(key, c); return c;
}

let dimC: HTMLCanvasElement | null = null;
function dimSplat() { if (dimC) return dimC; const S = 96; dimC = document.createElement('canvas'); dimC.width = dimC.height = S; const g = dimC.getContext('2d')!; g.filter = 'blur(9px)'; g.fillStyle = '#140d06'; g.beginPath(); g.roundRect(20, 20, S - 40, S - 40, 20); g.fill(); return dimC; }
function recomputeVis(s: State) {
  const n = s.w * s.h; if (vis.length !== n) { vis = new Uint8Array(n); terr = new Int8Array(n); }
  vis.fill(0); terr.fill(0);
  const mark = (cx: number, cy: number, r: number) => { for (let y = Math.max(0, cy - r); y <= Math.min(s.h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(s.w - 1, cx + r); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 1) vis[y * s.w + x] = 1; };
  for (const b of s.buildings) {
    if (b.owner === 0) mark(b.x, b.y, b.type === 'tower' ? 6 : b.type === 'keep' ? 5 : 3);
    for (let y = Math.max(0, b.y - 2); y <= Math.min(s.h - 1, b.y + 2); y++) for (let x = Math.max(0, b.x - 2); x <= Math.min(s.w - 1, b.x + 2); x++) { const i = y * s.w + x; if (!terr[i]) terr[i] = b.owner + 1; }
  }
  for (const c of s.companies) if (c.owner === 0) mark(Math.floor(c.x), Math.floor(c.y), 4);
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
  const s = app.s; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#1a120b'; ctx.fillRect(0, 0, W, H); if (!s) return;
  if (visT !== s.tick && (s.tick % 2 === 0 || lastN !== s.buildings.length || visT < 0)) { recomputeVis(s); visT = s.tick; lastN = s.buildings.length; }
  const z = app.cam.z; shake = Math.max(0, shake - dt * 14);
  const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
  ctx.setTransform(dpr * z, 0, 0, dpr * z, (-app.cam.x * z + sx) * dpr, (-app.cam.y * z + sy) * dpr);
  ctx.imageSmoothingQuality = 'medium';
  const x0 = Math.max(0, Math.floor(app.cam.x / TS) - 1), y0 = Math.max(0, Math.floor(app.cam.y / TS) - 2), x1 = Math.min(s.w - 1, Math.ceil((app.cam.x + W / z) / TS) + 1), y1 = Math.min(s.h - 1, Math.ceil((app.cam.y + H / z) / TS) + 2);
  const detail = z > 0.5; const ex = (x: number, y: number) => s.explored[y * s.w + x] === 1;
  // 1. ground. One continuous meadow underneath everything; every other kind of ground is painted
  //    over it as a soft-edged patch that bleeds half a tile into its neighbours, so nothing reads as a square.
  const g = tex.tex_grass; const gq = g ? g.width / 4 : 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (g) ctx.drawImage(g, (x & 3) * gq, (y & 3) * gq, gq, gq, x * TS, y * TS, TS + 0.6, TS + 0.6); else { ctx.fillStyle = '#6fa84a'; ctx.fillRect(x * TS, y * TS, TS + 0.6, TS + 0.6); }
  }
  const SP = TS * 2, off = (SP - TS) / 2;
  // hide the repeat seams of the base texture with offset patches laid across them
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if ((x & 3) === 0) { const c = splat('tex_grass', x + 2, y + 1); if (c) ctx.drawImage(c, x * TS - SP / 2, y * TS - off, SP, SP); }
    if ((y & 3) === 0) { const c = splat('tex_grass', x + 1, y + 2); if (c) ctx.drawImage(c, x * TS - off, y * TS - SP / 2, SP, SP); }
  }
  // 2. layered patches, lowest first: meadow variants, fields, rock, forest floor, water, trodden earth
  const layers: [number, number, string][][] = [[], [], [], [], [], []];
  for (let y = Math.max(0, y0 - 1); y <= Math.min(s.h - 1, y1 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(s.w - 1, x1 + 1); x++) {
    if (!ex(x, y)) continue; const i = y * s.w + x, t = s.terrain[i];
    if (t === T.WATER || t === T.FORD) layers[4].push([x, y, 'tex_water']);
    else if (t === T.FERTILE) layers[1].push([x, y, 'tex_fertile']);
    else if (t === T.HILL) layers[2].push([x, y, 'tex_hill']);
    else if (t === T.FOREST) layers[3].push([x, y, 'tex_forest']);
    else { const rg = region(x, y, 3); if (rg < 0.4) layers[0].push([x, y, 'tex_grass2']); else if (rg > 0.62) layers[0].push([x, y, 'tex_grass3']); }
    if (s.bAt[i] && t !== T.HILL) layers[5].push([x, y, 'tex_dirt']);
  }
  layers.forEach((layer, li) => { ctx.globalAlpha = li === 0 ? 0.55 : li === 1 ? 0.92 : 1; for (const [x, y, id] of layer) { const c = splat(id, x, y); if (c) ctx.drawImage(c, x * TS - off + (h2(x, y, 11) - 0.5) * 14, y * TS - off + (h2(x, y, 12) - 0.5) * 14, SP, SP); } }); ctx.globalAlpha = 1;
  if (tex.tex_water2) for (const [x, y] of layers[4]) { const c = splat('tex_water2', x + 1, y + 2); if (!c) continue; ctx.globalAlpha = 0.3 + 0.25 * Math.sin(now * 1.3 + x * 0.9 + y * 1.3); ctx.drawImage(c, x * TS - off + Math.sin(now * 0.6 + y) * 2, y * TS - off, SP, SP); }
  ctx.globalAlpha = 1;
  // 3. borders of each realm's lands
  ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.setLineDash([2, 9]);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const o = terr[y * s.w + x]; if (!o || !ex(x, y)) continue; ctx.strokeStyle = s.kingdoms[o - 1].color + 'e6'; ctx.beginPath();
    if (x + 1 >= s.w || terr[y * s.w + x + 1] !== o) { ctx.moveTo((x + 1) * TS - 1.5, y * TS); ctx.lineTo((x + 1) * TS - 1.5, (y + 1) * TS); }
    if (x === 0 || terr[y * s.w + x - 1] !== o) { ctx.moveTo(x * TS + 1.5, y * TS); ctx.lineTo(x * TS + 1.5, (y + 1) * TS); }
    if (y + 1 >= s.h || terr[(y + 1) * s.w + x] !== o) { ctx.moveTo(x * TS, (y + 1) * TS - 1.5); ctx.lineTo((x + 1) * TS, (y + 1) * TS - 1.5); }
    if (y === 0 || terr[(y - 1) * s.w + x] !== o) { ctx.moveTo(x * TS, y * TS + 1.5); ctx.lineTo((x + 1) * TS, y * TS + 1.5); }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // 4. placement hints under the sprites
  if (app.place) drawPlacement(s, now);
  // 5. everything standing on the ground, back to front
  const byRow: Record<number, (Building | Company)[]> = {};
  for (const b of s.buildings) if (b.y >= y0 && b.y <= y1 && b.x >= x0 - 1 && b.x <= x1 + 1 && ex(b.x, b.y)) (byRow[b.y] ??= []).push(b);
  for (const c of s.companies) { const ty = Math.floor(c.y), tx = Math.floor(c.x); if (ty < y0 || ty > y1 || tx < 0 || ty < 0 || tx >= s.w || ty >= s.h) continue; if (c.owner !== 0 && !vis[ty * s.w + tx]) continue; (byRow[ty] ??= []).push(c); }
  for (const r of s.rubble) if (ex(r.x, r.y) && !s.bAt[r.y * s.w + r.x]) { const age = s.time - r.t; if (age < 90) { spr('rubble', (r.x + 0.5) * TS, (r.y + 0.95) * TS, TS * 1.1, { alpha: Math.min(1, (90 - age) / 30) }); if (detail && age < 40 && Math.random() < dt * 1.5) emit('fx_smoke', (r.x + 0.5) * TS, (r.y + 0.5) * TS, { vy: -14, vx: 5, max: 2.2, size: 16, grow: 16, a: 0.6 }); } }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!ex(x, y)) continue; const i = y * s.w + x, t = s.terrain[i], cx = (x + 0.5) * TS, by = (y + 0.98) * TS, r = h2(x, y, 1);
      if (t === T.FOREST) { const v = r < 0.34 ? 'forest' : r < 0.6 ? 'forest_2' : r < 0.82 ? 'forest_3' : r < 0.93 ? 'forest_5' : 'forest_4'; spr(frames[v] ? v : 'forest', cx + (h2(x, y, 2) - 0.5) * 8, by + 3, TS * (1.3 + r * 0.14), { skew: Math.sin(now * 0.9 + x * 1.7 + y) * 0.022 }); }
      else if (t === T.HILL && !s.bAt[i]) { const v = r < 0.45 ? 'hill' : r < 0.85 ? 'hill_2' : 'hill_3'; spr(frames[v] ? v : 'hill', cx, by, TS * 1.22); }
      else if (t === T.FORD) spr('ford', cx, by + 2, TS * 1.12);
      else if (!s.bAt[i] && detail) drawDecor(s, x, y, t, r, now);
    }
    const row = byRow[y]; if (!row) continue; row.sort((a, b) => a.y - b.y);
    for (const e of row) if ('type' in e && (e as Building).maxHp !== undefined && 'prog' in e) drawBuilding(s, e as Building, now, dt, detail); else drawCompany(s, e as Company, now, dt, detail);
  }
  // 6. particles
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life += dt; if (p.life >= p.max) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.rot += p.spin * dt; const k = p.life / p.max;
    ctx.globalAlpha = p.a * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85); const sz = p.size + p.grow * k;
    spr(p.id, p.x, p.y + sz / 2, sz, { rot: p.rot }); ctx.globalAlpha = 1;
  }
  // 7. fog of war: the unknown is old map parchment with a soft torn edge; known-but-unwatched land is dimmed
  const dm = dimSplat(); ctx.globalAlpha = 0.34; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (ex(x, y) && !vis[y * s.w + x]) ctx.drawImage(dm, x * TS - off, y * TS - off, SP, SP); ctx.globalAlpha = 1;
  const fq = tex.tex_fog ? tex.tex_fog.width / 4 : 0;
  for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) {
    const inside = x >= 0 && y >= 0 && x < s.w && y < s.h; if (inside && ex(x, y)) continue;
    let edge = false; for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < s.w && ny < s.h && ex(nx, ny)) { edge = true; break; } }
    if (edge) { const c = splat('tex_fog', x, y); if (c) { ctx.drawImage(c, x * TS - off, y * TS - off, SP, SP); continue; } }
    if (tex.tex_fog) ctx.drawImage(tex.tex_fog, (x & 3) * fq, (y & 3) * fq, fq, fq, x * TS, y * TS, TS + 0.6, TS + 0.6); else { ctx.fillStyle = '#3b2a1a'; ctx.fillRect(x * TS, y * TS, TS + 0.6, TS + 0.6); }
  }
  // 8. drifting cloud shadows
  ctx.fillStyle = 'rgba(20,20,40,0.07)';
  for (let i = 0; i < 5; i++) { const cw = 420 + i * 90, px = ((now * (9 + i * 2) + i * 700) % (s.w * TS + cw * 2)) - cw, py = (h2(i, 9) * s.h * TS + Math.sin(now * 0.05 + i) * 80); ctx.beginPath(); ctx.ellipse(px, py, cw / 2, cw / 4.2, 0, 0, 7); ctx.fill(); }
  // 9. selection & orders above everything
  drawOverlays(s, now);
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

function drawBuilding(s: State, b: Building, now: number, dt: number, detail: boolean) {
  const cx = (b.x + 0.5) * TS, by = (b.y + 0.98) * TS; const k = s.kingdoms[b.owner]; const w = TS * (SIZE[b.type] ?? 1.3);
  let v = bvis.get(b.id); const done = b.type === 'cathedral' ? true : b.prog >= 1;
  if (!v) { v = { done, pop: 0, hp: b.hp, hit: 0 }; bvis.set(b.id, v); }
  if (done && !v.done) { v.done = true; v.pop = 0.45; for (let i = 0; i < 7; i++) emit('fx_spark', cx + (Math.random() - 0.5) * w * 0.8, by - Math.random() * w * 0.8, { vy: -30, max: 0.7 + Math.random() * 0.5, size: 12 + Math.random() * 10, spin: 3 }); }
  if (b.hp < v.hp - 0.01) { v.hit = 0.25; if (b.type === 'keep' && b.owner === 0) addShake(3); if (Math.random() < 0.3) emit('fx_dust', cx + (Math.random() - 0.5) * 30, by - 20 - Math.random() * 20, { vy: -10, max: 0.6, size: 18, grow: 14, a: 0.7 }); } v.hp = b.hp; v.hit = Math.max(0, v.hit - dt); v.pop = Math.max(0, v.pop - dt);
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
  if (hurt < 0.6 && done) { const fl = 0.85 + Math.sin(now * 14 + b.id) * 0.15; spr('fire', cx - w * 0.14, by - w * 0.3, TS * 0.55 * fl, { sx: 1, sy: fl }); if (hurt < 0.3) spr('fire', cx + w * 0.18, by - w * 0.15, TS * 0.45 * fl); if (detail && Math.random() < dt * 3) emit('fx_smoke', cx, by - w * 0.6, { vy: -22, vx: 8, max: 1.8, size: 14, grow: 22, a: 0.7 }); }
  if (hurt < 0.999) bar(cx, by - w * 0.92, TS * 0.8, hurt, hurt > 0.5 ? '#4f9b46' : '#c8362f');
  // owner pip
  ctx.fillStyle = k.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx - TS * 0.36, by - TS * 0.12, b.type === 'keep' ? 7 : 4.5, 0, 7); ctx.fill(); ctx.stroke();
  if (b.type === 'keep' && (!k.human || app.cam.z < 0.6)) label(k.human ? 'Your keep' : k.name, cx, by + 14, k.color);
}
function bar(cx: number, y: number, w: number, f: number, col: string) { ctx.fillStyle = '#000a'; ctx.fillRect(cx - w / 2 - 1, y - 1, w + 2, 7); ctx.fillStyle = col; ctx.fillRect(cx - w / 2, y, w * Math.max(0, Math.min(1, f)), 5); }
function label(t: string, x: number, y: number, col: string) { const z = app.cam.z; ctx.font = `700 ${Math.round(13 / Math.max(0.6, z))}px Georgia,serif`; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#000c'; ctx.strokeText(t, x, y); ctx.fillStyle = '#fff'; ctx.fillText(t, x, y); void col; }

function drawCompany(s: State, c: Company, now: number, dt: number, detail: boolean) {
  let v = cvis.get(c.id); const wx = c.x * TS, wy = c.y * TS; if (!v) { v = { x: wx, y: wy, face: 1, walk: 0, shot: 0 }; cvis.set(c.id, v); }
  const dx = wx - v.x, dy = wy - v.y, d = Math.hypot(dx, dy); const moving = d > 0.6;
  if (d > TS * 3) { v.x = wx; v.y = wy; } else { const f = Math.min(1, dt * 9); v.x += dx * f; v.y += dy * f; }
  if (moving) { v.walk += d * 0.05 + dt * 2; if (Math.abs(dx) > 0.4) v.face = dx > 0 ? 1 : -1; if (detail && Math.random() < dt * 4) emit('fx_dust', v.x - v.face * 10, v.y + 6, { vy: -5, max: 0.5, size: 6, grow: 10, a: 0.45 }); }
  const k = s.kingdoms[c.owner]; const fighting = s.time - c.fight < 0.6; const size = TS * (c.type === 'siege' ? 1.0 : c.type === 'knights' ? 0.98 : 0.86);
  let lx = 0, ly = 0, rot = 0, bob = 0, sqy = 1;
  // who or what are we hitting? used to aim lunges, arrows and stones
  let tx = 0, ty = 0, hasT = false;
  if (fighting) {
    let bd = 1e9; for (const e of s.companies) if (e.owner !== c.owner && s.war[c.owner][e.owner]) { const dd = Math.hypot(e.x - c.x, e.y - c.y); if (dd < bd && dd < 4) { bd = dd; tx = e.x * TS; ty = e.y * TS; hasT = true; } }
    if ((!hasT || c.type === 'siege') && (c.order.kind === 'raid' || c.order.kind === 'assault')) { let bb = 1e9; for (const b of s.buildings) if (b.owner === c.order.k) { const dd = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (dd < bb && dd < 4.5) { bb = dd; tx = (b.x + 0.5) * TS; ty = (b.y + 0.4) * TS; hasT = true; } } }
  }
  if (moving) { bob = Math.abs(Math.sin(v.walk)) * (c.type === 'knights' ? 4.5 : 3); rot = Math.sin(v.walk) * (c.type === 'siege' ? 0.02 : 0.05); }
  else if (!fighting) { sqy = 1 + Math.sin(now * 2.2 + c.id) * 0.018; }
  if (fighting && hasT) {
    const ax = tx - v.x, ay = ty - v.y, al = Math.hypot(ax, ay) || 1; if (Math.abs(ax) > 2) v.face = ax > 0 ? 1 : -1; v.shot -= dt;
    if (c.type === 'archers') { sqy = 1 + Math.sin(now * 9) * 0.03; if (v.shot <= 0) { v.shot = 0.75; const sp = 320; emit('fx_arrows', v.x, v.y - 18, { vx: ax / al * sp, vy: ay / al * sp, max: Math.min(0.9, al / sp), size: 22, rot: Math.atan2(ay, ax) + Math.PI / 4, a: 1 }); } }
    else if (c.type === 'siege') { const cyc = (now * 0.7 + c.id * 0.3) % 1; rot = cyc < 0.15 ? -0.16 * (cyc / 0.15) : -0.16 * (1 - (cyc - 0.15) / 0.85); if (v.shot <= 0) { v.shot = 1.43; const T2 = Math.max(0.5, al / 260); emit('fx_stone', v.x, v.y - 30, { vx: ax / al * (al / T2), vy: ay / T2 - 0.5 * 420 * T2, g: 420, max: T2, size: 16, spin: 7 }); } }
    else { const l = Math.max(0, Math.sin(now * (c.type === 'knights' ? 7 : 9) + c.id)); lx = ax / al * l * 9; ly = ay / al * l * 9; if (detail && Math.random() < dt * 5) emit('fx_spark', v.x + ax * 0.5 + (Math.random() - 0.5) * 14, v.y + ay * 0.5 - 14, { max: 0.3, size: 10, spin: 9 }); if (al < TS * 1.6) spr('clash', v.x + ax * 0.5, v.y + ay * 0.5 + 6, 30 + Math.sin(now * 16) * 6, { alpha: 0.85, rot: Math.sin(now * 5) * 0.3 }); }
  }
  const sel = app.selC === c.id;
  // shadow / colour ring so the owner reads at a glance
  ctx.fillStyle = k.color + (sel ? 'ee' : '99'); ctx.strokeStyle = sel ? '#fff' : '#0006'; ctx.lineWidth = sel ? 3 : 1.5; ctx.beginPath(); ctx.ellipse(v.x, v.y + 8, size * (sel ? 0.5 + Math.sin(now * 5) * 0.03 : 0.42), size * 0.2, 0, 0, 7); ctx.fill(); ctx.stroke();
  spr(c.type, v.x + lx, v.y + 14 - bob + ly, size, { sx: v.face, sy: sqy, rot });
  const hf = c.hp / c.maxHp; if (hf < 0.999 || sel) bar(v.x, v.y - size * 0.82, size * 0.7, hf, hf > 0.5 ? '#4f9b46' : '#c8362f');
}

function drawPlacement(s: State, now: number) {
  const p = app.place!; const pc = placeTiles(s, p.type); const z = app.cam.z; const pulse = 0.3 + Math.sin(now * 4) * 0.08;
  const showV = !!B[p.type].out || p.type === 'cottage';
  for (const t of pc.list) {
    const q = showV && pc.best > 0 ? Math.max(0, t.v) / pc.best : 1; const x = t.x * TS, y = t.y * TS;
    ctx.fillStyle = showV ? `rgba(${Math.round(210 - 170 * q)},${Math.round(120 + 110 * q)},60,${pulse + 0.12})` : `rgba(70,220,90,${pulse})`;
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, TS - 6, TS - 6, 9); ctx.fill();
    if (showV && z > 0.48) { ctx.font = '700 17px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3.5; ctx.strokeStyle = '#000b'; const txt = p.type === 'cottage' ? (t.v > 0 ? '+' + t.v : t.v < 0 ? '' + t.v : '·') : Math.round(t.v * 60).toString(); ctx.strokeText(txt, x + TS / 2, y + TS / 2 + 6); ctx.fillStyle = '#fff'; ctx.fillText(txt, x + TS / 2, y + TS / 2 + 6); }
  }
  if (p.x >= 0) { const cx = (p.x + 0.5) * TS, by = (p.y + 0.98) * TS; ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(p.x * TS + 2, p.y * TS + 2, TS - 4, TS - 4, 9); ctx.stroke(); spr(buildingSprite(s, { type: p.type, owner: 0, stage: 1 }), cx, by - Math.abs(Math.sin(now * 3)) * 4, TS * (SIZE[p.type] ?? 1.3), { alpha: 0.82 }); }
}
function drawOverlays(s: State, now: number) {
  const c = s.companies.find(c => c.id === app.selC);
  if (c && c.owner === 0) { const v = cvis.get(c.id); const o = c.order; if (v && o.tx >= 0 && o.kind !== 'recall') { ctx.setLineDash([8, 8]); ctx.lineDashOffset = -now * 30; ctx.strokeStyle = o.kind === 'raid' || o.kind === 'assault' ? '#ff5240' : '#ffe27a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(v.x, v.y); ctx.lineTo((o.tx + 0.5) * TS, (o.ty + 0.5) * TS); ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc((o.tx + 0.5) * TS, (o.ty + 0.5) * TS, 10 + Math.sin(now * 5) * 2, 0, 7); ctx.stroke(); } }
  const b = app.selB ? getB(s, app.selB) : undefined;
  if (b) { ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 3.5; ctx.setLineDash([10, 6]); ctx.lineDashOffset = now * 20; ctx.beginPath(); ctx.roundRect(b.x * TS + 1, b.y * TS + 1, TS - 2, TS - 2, 10); ctx.stroke(); ctx.setLineDash([]); }
  if (app.order) { ctx.fillStyle = `rgba(255,82,64,${0.05 + Math.sin(now * 4) * 0.02})`; ctx.fillRect(app.cam.x, app.cam.y, W / app.cam.z, H / app.cam.z); }
  void U;
}
export function resetVisuals() { cvis.clear(); bvis.clear(); parts.length = 0; visT = -1; placeCache.key = ''; }
