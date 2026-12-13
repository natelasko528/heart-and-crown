// npx tsx scripts/waterways-check.ts [--full]
import assert from 'node:assert/strict';
import { newGame, canPlace } from '../src/sim/sim';
import { T } from '../src/sim/data';
import { waterRoute } from '../src/sim/navy';
import { banks } from '../src/sim/waterways';

let maps = 0, harbors = 0;
// Include the former missing-lumber starts and the tutorial harbor.
const seeds = new Set([64, 132, 288, 685, 1155, 1739, ...Array.from({length: 150}, (_, i) => i * 1129 + 13)]);
if (process.argv.includes('--full')) for (let i = 1; i <= 2000; i++) seeds.add(i);

for (const size of ['small', 'medium', 'large'] as const) for (const seed of seeds) {
  const s = newGame({size, seed, tutorial: false, difficulty: 1}), {w, h} = s;
  const sites = s.kingdoms.map(k => {
    const why = `${size} seed ${seed}, kingdom ${k.id}`;
    const claim: number[] = [];
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) claim.push((k.hy + dy) * w + k.hx + dx);
    for (const type of ['farm', 'lumber', 'quarry'] as const) {
      assert.ok(claim.some(i => !canPlace(s, k, type, i % w, Math.floor(i / w))), why + ' missing ' + type);
    }
    const dock = claim.find(i => !canPlace(s, k, 'harbor', i % w, Math.floor(i / w)));
    assert.ok(dock !== undefined, why + ' missing harbor site');
    if (k.human) {
      const x = dock % w, y = Math.floor(dock / w);
      if (size === 'small' && seed === 1739) assert.deepEqual([k.hx, k.hy, x, y], [5, 5, 5, 7]);
      assert.ok(s.explored.some((v, i) => v && (waterRoute(s, {x, y, owner: k.id}, i % w, Math.floor(i / w))?.length ?? 0) >= 3),
        why + ' cannot start a trade route within sight');
    }
    harbors++;
    return dock;
  });
  const wet = (i: number) => s.terrain[i] === T.WATER || s.terrain[i] === T.FORD;
  for (const water of [true, false]) {
    const goals = water ? sites : s.kingdoms.map(k => k.hy * w + k.hx);
    const reached = new Set([goals[0]]);
    for (const i of reached) for (const [dx, dy] of banks) {
      const x = i % w + dx, y = Math.floor(i / w) + dy, j = y * w + x;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      if (water ? wet(j) : s.terrain[j] !== T.WATER) reached.add(j);
    }
    assert.ok(goals.every(i => reached.has(i)), `${size} seed ${seed}, disconnected ${water ? 'harbors' : 'keeps'}`);
    if (water) assert.ok(s.terrain.every((_, i) => !wet(i) || reached.has(i)), `${size} seed ${seed}, isolated river`);
  }
  maps++;
}
console.log(`Verified connected rivers, reachable keeps and opening resources on ${maps} maps with ${harbors} starting claims.`);
