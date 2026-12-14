// npx tsx scripts/waterways-check.ts [--full]
import assert from 'node:assert/strict';
import { newGame, canPlace, yieldAt } from '../src/sim/sim';
import { T } from '../src/sim/data';
import { waterRoute } from '../src/sim/navy';
import { banks } from '../src/sim/waterways';

let maps = 0, harbors = 0;
// Small 4 had a .2 timber start, small 86 an isolated quarry (.34 vs .52)
// and medium 119 a farm without fertile soil (.72 vs 1.02).
const seeds = new Set([4, 64, 86, 119, 132, 288, 685, 1155, 1739, ...Array.from({length: 150}, (_, i) => i * 1129 + 13)]);
if (process.argv.includes('--full')) for (let i = 1; i <= 2000; i++) seeds.add(i);

for (const size of ['small', 'medium', 'large', 'grand'] as const) for (const seed of seeds) {
  const s = newGame({size, seed, tutorial: false, difficulty: 1}), {w, h} = s;
  const sites = s.kingdoms.map(k => {
    const why = `${size} seed ${seed}, kingdom ${k.id}`;
    const claim: number[] = [];
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) claim.push((k.hy + dy) * w + k.hx + dx);
    const best = { farm: 0, quarry: 0, lumber: 0 };
    const quarries = new Set<string>();
    for (const i of claim) {
      const x = i % w, y = Math.floor(i / w);
      for (const type of ['farm', 'quarry', 'lumber'] as const) {
        if (canPlace(s, k, type, x, y)) continue;
        best[type] = Math.max(best[type], yieldAt(s, k.id, type, x, y).v);
        if (type === 'quarry') quarries.add(Math.abs(x - k.hx) + Math.abs(y - k.hy) <= 3 ? 'local' : 'frontier');
      }
    }
    assert.equal(quarries.size, 2, why + ' needs both local and frontier quarries');
    assert.ok(best.farm >= .9 - 1e-9, why + ' missing fertile farm, best food yield ' + best.farm);
    assert.ok(best.quarry >= .46 - 1e-9, why + ' isolated quarry, best stone yield ' + best.quarry);
    assert.ok(best.lumber >= .6, why + ' missing sawmill site, best lumber yield ' + best.lumber);
    const dock = claim.find(i => !canPlace(s, k, 'harbor', i % w, Math.floor(i / w)));
    assert.ok(dock !== undefined, why + ' missing harbor site');
    if (k.human) {
      const x = dock % w, y = Math.floor(dock / w);
      if (size === 'small' && seed === 1739) assert.deepEqual([k.hx, k.hy, x, y], [5, 5, 5, 7]);
      assert.ok(s.explored.some((v, i) => v && (waterRoute(s, {x, y, owner: k.id}, i % w, Math.floor(i / w))?.length ?? 0) >= 3),
        why + ' cannot start a trade route within sight');
    }
    harbors++;
    return { dock, ...best };
  });
  for (const [type, gap] of [['farm', 0], ['quarry', .06], ['lumber', .2]] as const) {
    const scores = sites.map(p => p[type]);
    assert.ok(Math.max(...scores) - Math.min(...scores) <= gap + 1e-9,
      `${size} seed ${seed}, opening ${type} yields differ by more than ${gap} (${scores})`);
  }
  const wet = (i: number) => s.terrain[i] === T.WATER || s.terrain[i] === T.FORD;
  for (const water of [true, false]) {
    const goals = water ? sites.map(p => p.dock) : s.kingdoms.map(k => k.hy * w + k.hx);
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
console.log(`Verified connected rivers, reachable keeps, quarry choices and opening farm, quarry and lumber yields on ${maps} maps with ${harbors} starting claims.`);
