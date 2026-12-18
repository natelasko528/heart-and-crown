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

interface Node { tile: number; cost: number; priority: number }

/** A* uses octile distance on open ground as the minimum remaining time.
 * A harbor is reached from any connected shore tile within melee range. */
export function landPath(s: State, sx: number, sy: number, tx: number, ty: number,
    type: UType, shore: boolean, buildingCost: (id: number) => number): number[] {
  const w = s.w, n = w * s.h, start = sy * w + sx;
  if (!walkable(s, sx, sy) || (!shore && !walkable(s, tx, ty)) || (sx === tx && sy === ty)) return [];
  const radius = shore ? 1 : 0;
  const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n);
  dist[start] = 0;
  // Immutable priorities keep the heap ordered when a cheaper path is discovered.
  const heap: Node[] = [{ tile: start, cost: 0, priority: 0 }];
  function push(tile: number, cost: number, x: number, y: number) {
    const dx = Math.max(0, Math.abs(x - tx) - radius), dy = Math.max(0, Math.abs(y - ty) - radius);
    const priority = cost + Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
    let i = heap.length;
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p].priority <= priority) break;
      heap[i] = heap[p]; i = p;
    }
    heap[i] = { tile, cost, priority };
  }
  function pop() {
    const best = heap[0], last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      while (2 * i + 1 < heap.length) {
        let child = 2 * i + 1;
        if (child + 1 < heap.length && heap[child + 1].priority < heap[child].priority) child++;
        if (last.priority <= heap[child].priority) break;
        heap[i] = heap[child]; i = child;
      }
      heap[i] = last;
    }
    return best;
  }
  const snow=snowCover(s);
  while (heap.length) {
    const {tile, cost} = pop();
    if (cost !== dist[tile]) continue;
    const x = tile % w, y = (tile / w) | 0;
    if (Math.abs(x - tx) <= radius && Math.abs(y - ty) <= radius) {
      const path: number[] = [];
      for (let i = tile; i !== start; i = prev[i]) path.push(i);
      return path.reverse();
    }
    const from = 1 / landSpeed(type, s.terrain[tile],snow);
    for (const [dx, dy] of N8) {
      const nx = x + dx, ny = y + dy, j = ny * w + nx;
      if (!canStep(s, x, y, nx, ny) || dist[j] <= cost) continue;
      // A centre-to-centre step spends half its length on each terrain.
      const step = (from + 1 / landSpeed(type, s.terrain[j],snow)) * (dx && dy ? Math.SQRT1_2 : .5);
      const next = cost + step + (s.bAt[j] ? buildingCost(s.bAt[j]) : 0);
      if (next >= dist[j]) continue;
      prev[j] = tile; dist[j] = next; push(j, next, nx, ny);
    }
  }
  return [];
}
