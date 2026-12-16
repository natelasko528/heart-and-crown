import assert from 'node:assert/strict';
import { bannerMembers, shapes, standards, type Shape } from '../src/sim/banners';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { DT, T, U } from '../src/sim/data';
import { embark, landTroops, orderShip, queueShip, SHIPS } from '../src/sim/navy';
import { canReach, newGame, orderGroup, placeBuilding, step, trainCompany, trainingSeconds,
  type Company, type State } from '../src/sim/sim';

function field() {
  const s = newGame({seed: 4242, size: 'small', difficulty: 1, tutorial: false});
  s.terrain.fill(T.GRASS);
  s.explored.fill(1);
  s.companies = [];
  s.camps = [];
  for (const k of s.kingdoms) k.ai.next = 1e9;
  return {s, k: s.kingdoms[0]};
}
function company(s: State, x: number, y: number, type: Company['type'] = 'militia') {
  const c: Company = {id: s.nextId++, owner: 0, type, x: x + .5, y: y + .5, hp: U[type].hp, maxHp: U[type].hp,
    order: {kind: 'hold', tx: x, ty: y, k: -1}, path: [], repath: 0, fight: 0};
  s.companies.push(c);
  return c;
}
function ticks(s: State, n: number) {
  for (let i = 0; i < n; i++) step(s);
}
const copy = (s: State): State => JSON.parse(JSON.stringify(s));
const destinations = (army: Company[]) => army.map(c => [c.order.tx, c.order.ty]);

// Five companies marching east, then the same footprints turned north.
const offsets: Record<Shape, number[][]> = {
  Ranks: [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]],
  Line: [[0, 0], [0, -1], [0, 1], [0, -2], [0, 2]],
  Column: [[0, 0], [-1, 0], [-2, 0], [-3, 0], [-4, 0]],
  Wedge: [[0, 0], [-1, -1], [-1, 1], [-2, -2], [-2, 2]],
};
for (const shape of shapes) for (const north of [false, true]) {
  const {s, k} = field();
  standards(k).shape = shape;
  const army = Array.from({length: 5}, (_, i) => north ? company(s, 12 + i, 21) : company(s, 7, 12 + i));
  const kind = north ? 'amove' : 'move';
  orderGroup(s, army, kind, 14, 14);
  const expected = offsets[shape].map(([x, y]) => north ? [14 + y, 14 - x] : [14 + x, 14 + y]);
  const assigned = destinations(army);
  assert.deepEqual(new Set(assigned), new Set(expected), shape + ' ' + kind);
  assert(army.every(c => c.order.kind === kind));
  ticks(s, 120);
  assert(army.every(c => c.order.kind === 'hold'), shape + ' did not settle');
  assert.deepEqual(army.map(c => [Math.floor(c.x), Math.floor(c.y)]), assigned, shape);
}

// A diagonal march rotates the column. Default Ranks still puts spears
// in front of archers and siege regardless of selection order.
{
  const {s, k} = field();
  const army = [company(s, 8, 8, 'siege'), company(s, 7, 7, 'archers'), company(s, 6, 6)];
  standards(k).shape = 'Column';
  orderGroup(s, army, 'move', 14, 14);
  assert.deepEqual(destinations(army), [[12, 12], [13, 13], [14, 14]]);
  standards(k).shape = 'Ranks';
  orderGroup(s, army, 'amove', 14, 7);
  assert.deepEqual(destinations(army), [[13, 7], [14, 7], [15, 7]]);
  delete k.banners;
  orderGroup(s, army, 'amove', 14, 7);
  assert.deepEqual(destinations(army), [[13, 7], [14, 7], [15, 7]]);
  assert.equal(k.banners, undefined);
}

// An occupied slot, a camp, and a river closed by a neutral wall all
// require alternative positions. The map edge also needs a distinct slot per unit.
for (const shape of shapes) {
  const {s, k} = field();
  standards(k).shape = shape;
  for (let y = 0; y < s.h; y++) s.terrain[y * s.w + 15] = T.WATER;
  s.terrain[5 * s.w + 15] = T.FORD;
  placeBuilding(s, s.kingdoms[1], 'wall', 15, 5, true);
  placeBuilding(s, k, 'farm', 14, 13, true);
  s.camps = [{id: s.nextId++, kind: 'camp', x: 13, y: 14, hp: 420, maxHp: 420, next: 500, gar: 500}];
  const army = Array.from({length: 7}, (_, i) => company(s, 8, 11 + i));
  for (const [tx, ty] of [[14, 14], [0, 0]]) {
    orderGroup(s, army, 'move', tx, ty);
    const tiles = new Set<number>();
    for (const c of army) {
      const {tx: x, ty: y} = c.order, index = y * s.w + x;
      assert.equal(c.order.kind, 'move');
      assert(Math.max(Math.abs(x - tx), Math.abs(y - ty)) < army.length, shape + ' missed its new destination');
      assert(x < 15 && canReach(s, c, x, y) && !s.bAt[index] && s.terrain[index] !== T.WATER, shape);
      assert(x !== 13 || y !== 14);
      tiles.add(index);
    }
    assert.equal(tiles.size, army.length);
  }
}

// Train while the original member is aboard. A banner keeps the passenger's
// identity but gives land orders only to the new company until disembarkation.
{
  const {s, k} = field();
  for (let x = 6; x <= 20; x++) s.terrain[14 * s.w + x] = T.WATER;
  const dock = placeBuilding(s, k, 'harbor', 6, 14, true)!;
  assert.equal(queueShip(s, dock, 'barge'), '');
  ticks(s, SHIPS.barge.time / DT);
  const ship = s.ships![0];
  assert.equal(orderShip(s, ship, 'return'), '');
  step(s);
  const passenger = company(s, 6, 13), b = standards(k);
  const fallenId = s.nextId++;
  b.groups[0] = [passenger.id, fallenId];
  b.groups[2] = [passenger.id];
  b.shape = 'Wedge';
  b.join = 0;
  assert.deepEqual(bannerMembers(s, k, 0), [passenger]);
  assert.equal(embark(s, ship, passenger), '');
  assert.equal(ship.passenger, passenger);
  assert.deepEqual(bannerMembers(s, k, 0), []);
  k.rally = {x: 10, y: 19};
  assert.equal(trainCompany(s, k, 'militia'), '');
  ticks(s, Math.round(trainingSeconds(k) / DT) - 1);
  assert.equal(bannerMembers(s, k, 0).length, 0);
  step(s);
  const [recruit] = bannerMembers(s, k, 0);
  assert.deepEqual([recruit.order.kind, recruit.order.tx, recruit.order.ty], ['move', 10, 19]);
  assert.deepEqual(b.groups, [[passenger.id, recruit.id], [], [passenger.id]]);
  assert.equal(landTroops(s, ship, 14, 15), '');
  step(s);
  orderGroup(s, bannerMembers(s, k, 0), 'move', 11, 20);
  assert.equal(recruit.order.tx, 11);
  assert.equal(passenger.order.kind, 'hold');
  const resumed = copy(s);
  assert(looksLikeSave(resumed) && canResume(resumed));
  assert.deepEqual(resumed.kingdoms[0].banners, b);
  assert.deepEqual(bannerMembers(resumed, resumed.kingdoms[0], 2), []);
  for (const world of [s, resumed]) {
    ticks(world, 60);
    const realm = world.kingdoms[0];
    assert(!world.ships![0].passenger);
    assert.deepEqual(bannerMembers(world, realm, 0).map(c => c.id).sort(), [passenger.id, recruit.id].sort());
    assert.deepEqual(bannerMembers(world, realm, 2).map(c => c.id), [passenger.id]);
    assert.equal(realm.banners?.shape, 'Wedge');
  }
}

// A recruit joins only the chosen banner. An unassigned queue in an old
// save still produces an ordinary company without creating a banner.
for (const enabled of [false, true]) {
  const {s, k} = field();
  if (enabled) standards(k).join = 2;
  assert.equal(trainCompany(s, k, 'militia'), '');
  const saved = copy(s), realm = saved.kingdoms[0];
  assert(looksLikeSave(saved) && canResume(saved));
  ticks(saved, Math.round(trainingSeconds(realm) / DT));
  assert.equal(saved.companies.length, 1);
  if (enabled) assert.deepEqual(realm.banners?.groups, [[], [], [saved.companies[0].id]]);
  else assert.equal(realm.banners, undefined);
}

// Old saves need no banner data. Reject malformed groups and future IDs.
{
  const {s, k} = field();
  assert(looksLikeSave(s) && canResume(s));
  assert.deepEqual(standards(k), {groups: [[], [], []], shape: 'Ranks'});
  const b = standards(k);
  const c = company(s, 8, 12), enemy = company(s, 8, 13), lost = company(s, 8, 14);
  enemy.owner = 1;
  lost.hp = 0;
  b.groups[1] = [c.id, enemy.id, lost.id];
  assert.deepEqual(bannerMembers(s, k, 1), [c]);
  b.groups[1] = [c.id];
  assert(looksLikeSave(copy(s)));
  for (const bad of [null, {}, {...b, shape: 'unknown'}, {...b, join: -1}, {...b, join: 3}, {...b, join: .5},
    {...b, groups: [[], []]}, {...b, groups: [[], [], [], []]}, {...b, groups: [[], null, []]},
    ...[[0], [-1], [1.5], [s.nextId], ['1'], [c.id, c.id]].map(ids => ({...b, groups: [ids, [], []]}))]) {
    const broken = copy(s);
    Object.assign(broken.kingdoms[0], {banners: bad});
    assert(!looksLikeSave(broken), JSON.stringify(bad));
  }
}

console.log('Banner formations, obstacles, boarding and landing, recruit rally orders and checkpoint validation passed.');
