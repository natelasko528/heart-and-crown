// ./node_modules/.bin/tsx scripts/straits-check.ts [--full]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MAP_SIZES, T, type MapSize } from '../src/sim/data';
import { genMap } from '../src/sim/mapgen';
import { queueShip, tradeRoute } from '../src/sim/navy';
import { canPlace, isDone, newGame, placeBuilding, step, yieldAt, type State } from '../src/sim/sim';
import { banks } from '../src/sim/waterways';

// Fingerprint the terrain and seating before adding the layout option.
// Both old setup records and explicit Classic selections must replay it.
const classic = createHash('sha256');
for (const { dim, rivals } of Object.values(MAP_SIZES)) for (let i = 0; i < 16; i++) {
  const map = genMap(i * 7919, dim, dim, rivals + 1);
  assert.deepEqual(genMap(i * 7919, dim, dim, rivals + 1, 'classic'), map);
  classic.update(JSON.stringify(map));
}
assert.equal(classic.digest('hex'), 'a97313e5bd5de639b4290a3fb26963d6cf72cb406f4f1f7dc4f113921dfdc948');

function geography(s: State, why: string) {
  const { w, h, terrain, kingdoms } = s;
  const wet = (i: number) => terrain[i] === T.WATER || terrain[i] === T.FORD;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;
  const visits = new Uint8Array(terrain.length);
  const fill = (start: number, allows: (i: number) => boolean) => {
    const queue = [start];
    visits[start] = 1;
    for (const i of queue) for (const [dx, dy] of banks) {
      const x = i % w + dx, y = Math.floor(i / w) + dy, j = y * w + x;
      if (!inside(x, y) || visits[j] || !allows(j)) continue;
      visits[j] = 1;
      queue.push(j);
    }
    return queue;
  };

  // Closing the crossings must leave a separate shore for each court.
  const seats = kingdoms.map(k => k.hx + w * k.hy);
  const shore = new Uint8Array(terrain.length);
  for (const [k, seat] of seats.entries()) {
    assert.equal(visits[seat], 0, why + ' two keeps on one shore');
    for (const i of fill(seat, j => !wet(j))) shore[i] = k + 1;
  }
  assert.ok(terrain.every((_, i) => wet(i) || visits[i]), why + ' stray islet');
  visits.fill(0);
  const land = (i: number) => terrain[i] !== T.WATER;
  fill(seats[0], land);
  assert.ok(terrain.every((_, i) => !land(i) || visits[i]), why + ' unreachable landing');
  visits.fill(0);
  const sea = fill(terrain.findIndex(t => t === T.WATER), wet);
  assert.ok(terrain.every((_, i) => !wet(i) || visits[i]), why + ' isolated water');
  let coast = 0, inner = 0;
  for (const i of sea) {
    const x = i % w, y = Math.floor(i / w);
    const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
    if (!edge) coast++;
    if (edge >= .3 * w && banks.every(([a, b]) => wet(i + a + w * b))) inner++;
  }
  assert.ok(coast >= w / 3 && inner >= 2 * w && sea.length >= w * h * .2, why + ' narrow water');

  visits.fill(0);
  const crossings = new Set<string>();
  const ford = (i: number) => terrain[i] === T.FORD;
  for (const i of sea) if (ford(i) && !visits[i]) {
    const span = fill(i, ford);
    const bank = (dx: number, dy: number) => {
      let x = i % w + dx, y = Math.floor(i / w) + dy;
      while (inside(x, y) && ford(y * w + x)) { x += dx; y += dy; }
      return inside(x, y) ? shore[y * w + x] : 0;
    };
    const vertical = span.every(j => j % w === i % w) && bank(0, 1) && bank(0, -1);
    const horizontal = span.every(j => Math.floor(j / w) === Math.floor(i / w)) && bank(1, 0) && bank(-1, 0);
    assert.ok(vertical || horizontal, why + ' floating crossing');
    const ends = vertical ? [bank(0, 1), bank(0, -1)] : [bank(1, 0), bank(-1, 0)];
    crossings.add(ends.sort().join('-'));
  }
  for (let k = 0; k < kingdoms.length; k++) {
    const next = (k + 1) % kingdoms.length;
    assert.ok(crossings.has([k + 1, next + 1].sort().join('-')), why + ' missing crossing ' + k);
  }
}

function openings(s: State, why: string) {
  return s.kingdoms.map(k => {
    const docks: [number, number][] = [];
    const local = {farm: 0, lumber: 0, quarry: 0}, frontier = {...local};
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
      const x = k.hx + dx, y = k.hy + dy;
      if (!canPlace(s, k, 'harbor', x, y)) docks.push([x, y]);
      const best = Math.abs(dx) + Math.abs(dy) <= 3 ? local : frontier;
      for (const type of ['farm', 'lumber', 'quarry'] as const) if (!canPlace(s, k, type, x, y))
        best[type] = Math.max(best[type], yieldAt(s, k.id, type, x, y).v);
    }
    const seat = why + ' court ' + k.id;
    assert.ok(local.farm >= 1.02 && local.lumber >= .6 && local.quarry >= .52, seat + ' local worksites');
    assert.ok(frontier.farm >= 1.02 && frontier.lumber >= 1 && frontier.quarry >= .52, seat + ' frontier worksites');
    assert.equal(docks.length, 2, seat + ' harbor count');
    assert.equal(Math.abs(docks[0][0] - docks[1][0]) + Math.abs(docks[0][1] - docks[1][1]), 1, seat);
    for (const [x, y] of docks) assert.ok(tradeRoute(s, {owner: k.id, x, y}).gold > 0, seat + ' no opening trade');
    return docks;
  });
}

const samples = process.argv.includes('--full') ? 2000 : 128;
for (const size of Object.keys(MAP_SIZES) as MapSize[]) {
  const positions = new Set<number>();
  for (let i = 0; i < samples; i++) {
    const seed = i * 7919, why = size + ' seed ' + seed;
    const s = newGame({size, seed, layout: 'straits', difficulty: 1, tutorial: false});
    const me = s.kingdoms[0];
    positions.add(me.hy * s.w + me.hx);
    assert.equal(s.layout, 'straits');
    if (i < 8) {
      const starts = s.kingdoms.map(k => [k.hx, k.hy]);
      assert.deepEqual(genMap(seed, s.w, s.h, starts.length, 'straits'), {terrain: s.terrain, starts}, why);
    }
    geography(s, why);
    const docks = openings(s, why);
    // Purchase both piers from starting funds, then alternate which launches
    // the barge. No additional resources, fog changes or instant construction.
    if (i < 8) {
      const piers = docks[0].map(([x, y]) => placeBuilding(s, me, 'harbor', x, y)!);
      assert.ok(piers.every(Boolean), why);
      while (s.time < 20 && !piers.every(isDone)) step(s);
      assert.ok(piers.every(isDone), why);
      const home = piers[i % 2];
      assert.equal(queueShip(s, home, 'barge'), '', why);
      while (s.time < 50 && !s.ships?.some(ship => ship.home === home.id && ship.earned)) step(s);
      assert.ok(s.ships?.some(ship => ship.home === home.id && ship.earned), why + ' no delivery');
    }
  }
  assert.ok(positions.size >= 32, size + ' repetitive seating');
  console.log(size, samples, 'Straits maps,', positions.size, 'starting positions, paid trade from both piers');
}
