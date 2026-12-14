// npx tsx scripts/coasts-check.ts
import assert from 'node:assert/strict';
import { T } from '../src/sim/data';
import { genMap } from '../src/sim/mapgen';
import { banks } from '../src/sim/waterways';

const seeds = [1, 64, 132, 288, 685, 1155, 1739, 4242, 13579, 9821, 78632, 98238];
for (const w of [28, 34, 42, 56]) {
  let water = 0, interior = 0;
  for (const seed of seeds) {
    const count = w === 28 ? 3 : 4;
    const { terrain, starts } = genMap(seed, w, w, count);
    const why = w + 'x' + w + ' seed ' + seed;
    const index = (x: number, y: number) => y * w + x;
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < w;
    const wet = (i: number) => terrain[i] === T.WATER || terrain[i] === T.FORD;
    const harbor = (x: number, y: number) => terrain.findIndex((t, i) => t === T.WATER &&
      Math.max(Math.abs(i % w - x), Math.abs(Math.floor(i / w) - y)) === 2);
    const sites = starts.map(([x, y]) => harbor(x, y));
    assert.ok(sites.every(i => i !== -1), why + ' missing opening harbor');
    if (w === 28 && seed === 1739) assert.equal(sites[0], index(5, 7));
    if (seed === 1739) assert.deepEqual(genMap(seed, w, w, count).terrain, terrain, why + ' nondeterministic');

    // Check every dry landing and every sail-able tile, not just the capitals.
    for (const bySea of [false, true]) {
      const canEnter = bySea ? wet : (i: number) => terrain[i] !== T.WATER;
      const queue = new Set([bySea ? sites[0] : index(...starts[0])]);
      for (const i of queue) for (const [dx, dy] of banks) {
        const x = i % w + dx, y = Math.floor(i / w) + dy;
        if (inside(x, y) && canEnter(index(x, y))) queue.add(index(x, y));
      }
      const missed = terrain.findIndex((_, i) => canEnter(i) && !queue.has(i));
      assert.equal(missed, -1, why + ' disconnected ' + (bySea ? 'water' : 'land') + ' at ' + missed);
    }

    let coast = 0, inland = 0, open = 0;
    for (let i = 0; i < terrain.length; i++) {
      if (!wet(i)) continue;
      water++;
      const x = i % w, y = Math.floor(i / w);
      if (terrain[i] === T.FORD) {
        const bank = (dx: number, dy: number) => {
          let u = x + dx, v = y + dy;
          while (inside(u, v) && terrain[index(u, v)] === T.FORD) { u += dx; v += dy; }
          return inside(u, v) && !wet(index(u, v));
        };
        assert.ok((bank(0, -1) && bank(0, 1)) || (bank(-1, 0) && bank(1, 0)), why + ' ungrounded bridge');
      }
      const edge = Math.min(x, y, w - x - 1, w - y - 1);
      if (edge === 0) coast++;
      else if (banks.every(([dx, dy]) => wet(index(x + dx, y + dy)))) {
        open++;
        if (edge >= w * .3) inland++;
      }
    }
    assert.ok(coast >= w / 3, why + ' missing open coast');
    assert.ok(inland >= w && open >= terrain.length * .04, why + ' missing broad inland water');
    interior += open;
  }
  console.log(w + 'x' + w, seeds.length, 'maps, mean navigable tiles', Math.round(water / seeds.length),
    'including', Math.round(interior / seeds.length), 'surrounded by water');
}
