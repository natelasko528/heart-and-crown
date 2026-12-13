// npx tsx scripts/terrain-check.ts
import assert from 'node:assert/strict';
import { CADENCE, CHARGE, COMBAT, DT, T, TACT, U, type UType } from '../src/sim/data';
import {
  canReach, findPath, hurtBuilding, marchFactor, newGame, orderCompany, placeBuilding, step,
  terrainOf, terrainSpeed, type Company, type State,
} from '../src/sim/sim';

const close = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, `expected ${expected}, received ${actual}`);

function field() {
  const s = newGame({ seed: 4242, size: 'small', difficulty: 1, tutorial: false });
  s.companies = [];
  s.camps = [];
  s.terrain.fill(T.GRASS);
  for (const k of s.kingdoms) { k.ai.next = 1e9; k.autoAb = false; }
  return s;
}
function march(s: State, type: UType, from = 8, to = 19): Company {
  const hp = U[type].hp;
  const c: Company = { id: s.nextId++, owner: 0, type, x: from + .5, y: 14.5, hp, maxHp: hp, stance: 2,
    order: {kind: 'hold', tx: from, ty: 14, k: -1}, ab: 1000, path: [], repath: 0, fight: 0 };
  s.companies.push(c);
  orderCompany(s, c, { kind: 'move', tx: to, ty: 14, k: -1 });
  return c;
}
function tick(s: State, n: number) {
  for (let i = 0; i < n; i++) {
    step(s);
    for (const c of s.companies) {
      assert(c.x >= 0 && c.x < s.w && c.y >= 0 && c.y < s.h);
      assert.notEqual(terrainOf(s, c), T.WATER, 'a land company entered deep water');
    }
  }
}

// Timed marches through uniform terrain. The status shown by the HUD must match the simulation.
for (const [type, hill, forest, ford] of [
  ['militia', .55, .60, .50], ['archers', .55, .60, .50],
  ['knights', .40, .45, .50], ['siege', .35, .40, .35],
] as const) {
  for (const [terrain, speed] of [[T.GRASS, 1], [T.FERTILE, 1], [T.HILL, hill], [T.FOREST, forest], [T.FORD, ford]]) {
    const s = field(), c = march(s, type);
    s.terrain.fill(terrain);
    close(marchFactor(s, c), speed);
    tick(s, 15);
    close(c.x - 8.5, 15 * DT * U[type].speed * speed);
  }
  assert.equal(terrainSpeed(type, T.WATER), 0);
}

// A full mountain pass between two rivers has a predictable time penalty in both directions.
for (const dir of [1, -1]) {
  const s = field(), from = dir > 0 ? 8 : 17;
  const c = march(s, 'militia', from, from + 8 * dir);
  for (const y of [13, 15]) s.terrain.fill(T.WATER, y * s.w, (y + 1) * s.w);
  for (const n of [2, 3]) s.terrain[14 * s.w + from + n * dir] = T.HILL;
  tick(s, 30);
  close((c.x - from - .5) * dir, 30 * DT * U.militia.speed - 2 * (1 / .55 - 1));
  close(marchFactor(s, c), 1);
}

// Split the tick at the forest boundary, including a charge and the final tile of an order.
{
  const s = field(), c = march(s, 'knights', 8, 9);
  s.terrain[14 * s.w + 9] = T.FOREST;
  c.abOn = 6;
  tick(s, 1);
  close(c.x, 9 + (U.knights.speed * CHARGE.speed * DT - .5) * .45);
  const x = c.x;
  tick(s, 1);
  close(c.x - x, U.knights.speed * CHARGE.speed * DT * .45);
  tick(s, 4);
  assert.equal(Math.floor(c.x), 9);
  assert.equal(c.order.kind, 'hold');
}

// Both retreat paths must pay for the ground underfoot.
{
  const s = field(), c = march(s, 'militia');
  s.terrain[14 * s.w + 8] = T.HILL;
  c.route = s.time; c.mor = 0;
  tick(s, 1);
  close(c.x - 8.5, DT * U.militia.speed * TACT.routeSpeed * .55);
}
{
  const s = field(), archers = march(s, 'archers', 12), foe = march(s, 'militia', 13);
  s.terrain[14 * s.w + 12] = T.FOREST;
  foe.owner = 1;
  orderCompany(s, foe, { kind: 'hold', tx: 13, ty: 14, k: -1 });
  orderCompany(s, archers, { kind: 'attack', tt: 'c', id: foe.id, k: foe.owner, tx: 13, ty: 14 });
  tick(s, CADENCE.archers.windup + 2);
  close(12.5 - archers.x, DT * U.archers.speed * COMBAT.kiteSpeed * .60);
}

// The same short wood is fastest through on foot and fastest around for horses and engines.
{
  const s = field(), wood = 14 * s.w + 12, goal = 14 * s.w + 17;
  s.terrain[wood] = T.FOREST;
  for (const type of ['militia', 'knights', 'siege'] as const) {
    const path = findPath(s, 0, 8, 14, 17, 14, type);
    assert.equal(path[path.length - 1], goal);
    assert.equal(path.includes(wood), type === 'militia');
  }
  s.terrain[wood] = s.terrain[wood + 1] = T.HILL;
  const c = march(s, 'militia', 8, 17);
  for (let i = 0; i < 75; i++) { tick(s, 1); assert.notEqual(terrainOf(s, c), T.HILL); }
  assert.equal(c.order.kind, 'hold');
  assert.equal(Math.floor(c.x), 17);
  assert.equal(Math.floor(c.y), 14);
}

// Deep water blocks the goal, as well as a diagonal pinched between two shores.
// This also covers an old cached path that once led through the blocked corner.
{
  const s = field(), c = march(s, 'militia');
  for (const [x, y] of [[7, 14], [9, 14], [8, 13], [8, 15]]) s.terrain[y * s.w + x] = T.WATER;
  assert(!canReach(s, c, 9, 14));
  assert(!canReach(s, c, 9, 15));
  assert(!canReach(s, c, -1, 14));
  orderCompany(s, c, { kind: 'move', tx: 9, ty: 15, k: -1 });
  c.path = [15 * s.w + 9]; c.repath = 4;
  tick(s, 20);
  close(c.x, 8.5); close(c.y, 14.5);
  s.terrain[14 * s.w + 9] = T.FORD;
  assert(canReach(s, c, 9, 15));
  orderCompany(s, c, { kind: 'move', tx: 9, ty: 15, k: -1 });
  tick(s, 25);
  assert.equal(Math.floor(c.x), 9);
  assert.equal(Math.floor(c.y), 15);
}

// Only the northwest shore of the rival harbor is reachable. A raid must still land a hit.
{
  const s = field(), c = march(s, 'militia');
  for (let y = 0; y < s.h; y++) s.terrain[y * s.w + 16] = T.WATER;
  s.terrain[14 * s.w + 15] = s.terrain[15 * s.w + 15] = T.WATER;
  const b = placeBuilding(s, s.kingdoms[1], 'harbor', 16, 14, true)!;
  assert(!canReach(s, c, b.x, b.y));
  orderCompany(s, c, { kind: 'raid', tx: b.x, ty: b.y, id: b.id, k: b.owner });
  tick(s, 55);
  assert(b.hp < b.maxHp);
  assert.equal(Math.floor(c.x), 15); assert.equal(Math.floor(c.y), 13);
}

// Troops raised at the keep and emergency levies at a harbor need dry spawn points.
{
  const s = field(), k = s.kingdoms[0];
  s.terrain.fill(T.WATER, (k.hy + 1) * s.w, (k.hy + 2) * s.w);
  k.training.push({type: 'militia', t: DT});
  tick(s, 1);
  assert.equal(s.companies.length, 1);
  assert(Math.floor(s.companies[0].y) <= k.hy, 'recruits spawned across the river');
  s.terrain[14 * s.w + 16] = s.terrain[15 * s.w + 16] = T.WATER;
  const b = placeBuilding(s, k, 'harbor', 16, 14, true)!;
  hurtBuilding(s, b, b.hp / 2, 1);
  assert.equal(s.companies.length, 2);
  const levy = s.companies[1];
  assert.equal(levy.order.kind, 'guard');
  assert.notEqual(terrainOf(s, levy), T.WATER);
  assert.notEqual(s.terrain[levy.order.ty * s.w + levy.order.tx], T.WATER);
  tick(s, 10);
}

// An outlaw camp beside the water cannot roll a guard spawn into the river.
{
  const s = field();
  s.terrain[15 * s.w + 12] = T.WATER;
  s.camps = [{ id: s.nextId++, kind: 'camp', x: 12, y: 14, hp: 100, maxHp: 100, next: 1e9, gar: 0 }];
  tick(s, 5);
  assert.equal(s.companies.length, 1);
  assert.equal(s.companies[0].owner, -1);
  assert.equal(Math.floor(s.companies[0].y), 14);
}

console.log('Land movement checks passed for terrain speeds, route choices, shores, raids and spawns.');
