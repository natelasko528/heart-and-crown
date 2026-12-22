import {snowCover,snowSpeed} from './snow';
// Land movement uses the same travel times for planning and for every tick.
import { T, TACT, type UType } from './data';
import type { Company, State } from './sim';

// A wall blocks both the destination and a diagonal across its corner.
// Apply the ordinary land planner to a temporary terrain mask, keeping town streets open.
export function gateTerrain(s: State, owner: number, partner?: number): State {
  const terrain = s.terrain.slice();
  for (const b of s.buildings) {
    if (b.type === 'wall' && b.owner !== owner && b.owner !== partner) terrain[b.y * s.w + b.x] = T.WATER;
  }
  return { ...s, terrain };
}

export const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Fraction of flat-ground speed before orders, morale and active abilities. */
export function terrainSpeed(type: UType, terrain: number): number {
  const profile = type === 'knights' ? TACT.mounted : type === 'siege' ? TACT.siege : TACT;
  switch (terrain) {
    case T.HILL: return profile.hillSlow;
    case T.FOREST: return profile.forestSlow;
    case T.FORD: return profile.fordSlow;
    case T.WATER: return 0;
    default: return 1;
  }
}
export function landSpeed(type:UType,tile:number,cover:number){
  const pace=terrainSpeed(type,tile);
  return cover>0?pace*snowSpeed(cover,tile):pace;
}
export function marchFactor(s: State, c: Company) {
  return landSpeed(c.type,s.terrain[Math.floor(c.y)*s.w+Math.floor(c.x)],snowCover(s));
}

export function walkable(s: State, x: number, y: number) {
  return x >= 0 && y >= 0 && x < s.w && y < s.h && s.terrain[Math.floor(y) * s.w + Math.floor(x)] !== T.WATER;
}

/** A diagonal needs room on both sides, even when a company has been pushed off its path. */
export function canStep(s: State, x: number, y: number, nx: number, ny: number) {
  return Math.abs(nx - x) <= 1 && Math.abs(ny - y) <= 1 && walkable(s, nx, ny) &&
    (x === nx || y === ny || (s.terrain[y * s.w + nx] !== T.WATER && s.terrain[ny * s.w + x] !== T.WATER));
}

/** Spend a tick's flat-ground distance on a segment to the same or a neighbouring tile.
 * Split at both grid crossings so a fast charge cannot skip a strip of difficult ground. */
export function advanceLand(s: State, c: { x: number; y: number; type?: UType }, tx: number, ty: number, budget: number) {
  const dx = tx - c.x, dy = ty - c.y, length = Math.hypot(dx, dy);
  if (!length || budget <= 0) return;
  let x = Math.floor(c.x), y = Math.floor(c.y);
  if (!canStep(s, x, y, Math.floor(tx), Math.floor(ty))) return;
  const ux = dx / length, uy = dy / length;
  let crossX = ux === 0 ? Infinity : ((ux > 0 ? x + 1 : x) - c.x) / ux;
  let crossY = uy === 0 ? Infinity : ((uy > 0 ? y + 1 : y) - c.y) / uy;
  const snow=snowCover(s);
  let travelled = 0;
  for (;;) {
    const speed = landSpeed(c.type ?? 'militia', s.terrain[y * s.w + x],snow);
    const next = Math.min(length, crossX, crossY);
    if (!speed || travelled + budget * speed < next) {
      travelled += budget * speed;
      c.x += ux * travelled;
      c.y += uy * travelled;
      return;
    }
    if (next === length) { c.x = tx; c.y = ty; return; }
    budget -= (next - travelled) / speed;
    travelled = next;
    if (next === crossX) { x += Math.sign(dx); crossX = Infinity; }
    if (next === crossY) { y += Math.sign(dy); crossY = Infinity; }
  }
}

// Scratch space shared by every search, so a path costs no allocation: a tile's distance counts only while its stamp
// matches this search, and the open set is a binary heap held in three parallel arrays.
let dist = new Float64Array(0), prev = new Int32Array(0), seen = new Uint32Array(0), search = 0;
let heapTile = new Int32Array(1024), heapCost = new Float64Array(1024), heapKey = new Float64Array(1024), size = 0;
// Flat-ground time per tile for this search's troop and snow, indexed by terrain.
const pace = new Float64Array(Object.keys(T).length);
function grow() {
  const tiles = new Int32Array(size * 2), costs = new Float64Array(size * 2), keys = new Float64Array(size * 2);
  tiles.set(heapTile); costs.set(heapCost); keys.set(heapKey);
  heapTile = tiles; heapCost = costs; heapKey = keys;
}
// Immutable priorities keep the heap ordered when a cheaper path is discovered.
function push(tile: number, cost: number, priority: number) {
  if (size === heapTile.length) grow();
  let i = size++;
  while (i) {
    const p = (i - 1) >> 1;
    if (heapKey[p] <= priority) break;
    heapTile[i] = heapTile[p]; heapCost[i] = heapCost[p]; heapKey[i] = heapKey[p]; i = p;
  }
  heapTile[i] = tile; heapCost[i] = cost; heapKey[i] = priority;
}
/** Drop the top entry: the last one sifts down into its place. */
function pop() {
  if (!--size) return;
  const tile = heapTile[size], cost = heapCost[size], priority = heapKey[size];
  let i = 0;
  while (2 * i + 1 < size) {
    let child = 2 * i + 1;
    if (child + 1 < size && heapKey[child + 1] < heapKey[child]) child++;
    if (priority <= heapKey[child]) break;
    heapTile[i] = heapTile[child]; heapCost[i] = heapCost[child]; heapKey[i] = heapKey[child]; i = child;
  }
  heapTile[i] = tile; heapCost[i] = cost; heapKey[i] = priority;
}

/** A* uses octile distance on open ground as the minimum remaining time.
 * A harbor is reached from any connected shore tile within melee range. */
export function landPath(s: State, sx: number, sy: number, tx: number, ty: number,
    type: UType, shore: boolean, buildingCost: (id: number) => number): number[] {
  const w = s.w, n = w * s.h, start = sy * w + sx;
  if (!walkable(s, sx, sy) || (!shore && !walkable(s, tx, ty)) || (sx === tx && sy === ty)) return [];
  const radius = shore ? 1 : 0;
  if (dist.length < n) { dist = new Float64Array(n); prev = new Int32Array(n); seen = new Uint32Array(n); search = 0; }
  if (++search === 0xffffffff) { seen.fill(0); search = 1; }
  const snow=snowCover(s);
  for (let t = 0; t < pace.length; t++) pace[t] = 1 / landSpeed(type, t, snow);
  dist[start] = 0; seen[start] = search;
  size = 0; push(start, 0, 0);
  while (size) {
    const tile = heapTile[0], cost = heapCost[0];
    pop();
    if (cost !== dist[tile]) continue;
    const x = tile % w, y = (tile / w) | 0;
    if (Math.abs(x - tx) <= radius && Math.abs(y - ty) <= radius) {
      const path: number[] = [];
      for (let i = tile; i !== start; i = prev[i]) path.push(i);
      return path.reverse();
    }
    const from = pace[s.terrain[tile]];
    for (let d = 0; d < 8; d++) {
      const dx = N8[d][0], dy = N8[d][1], nx = x + dx, ny = y + dy, j = ny * w + nx;
      if (!canStep(s, x, y, nx, ny)) continue;
      const known = seen[j] === search ? dist[j] : Infinity;
      if (known <= cost) continue;
      // A centre-to-centre step spends half its length on each terrain.
      const step = (from + pace[s.terrain[j]]) * (dx && dy ? Math.SQRT1_2 : .5);
      const next = cost + step + (s.bAt[j] ? buildingCost(s.bAt[j]) : 0);
      if (next >= known) continue;
      prev[j] = tile; dist[j] = next; seen[j] = search;
      const ex = Math.max(0, Math.abs(nx - tx) - radius), ey = Math.max(0, Math.abs(ny - ty) - radius);
      push(j, next, next + Math.max(ex, ey) + (Math.SQRT2 - 1) * Math.min(ex, ey));
    }
  }
  return [];
}
