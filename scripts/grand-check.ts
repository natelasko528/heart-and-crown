// npx tsx scripts/grand-check.ts
import assert from 'node:assert/strict';
import { newGame, step } from '../src/sim/sim';
import '../src/sim/ai';
import { looksLikeSave, canResume } from '../src/sim/checkpoint';

for (const [size, dim, rivals] of [['small',28,2], ['medium',34,3], ['large',42,3], ['grand',56,3]] as const) {
  for (const seed of size === 'grand' ? [1, 1739, 48513, 999999] : [1739]) {
    const s = newGame({ size, seed, difficulty: 1, tutorial: false });
    assert.deepEqual([s.w, s.h, s.kingdoms.length], [dim, dim, rivals + 1]);
    while (s.time < 2) step(s);
    const loaded = JSON.parse(JSON.stringify(s));
    assert.ok(looksLikeSave(loaded) && canResume(loaded), size + ' must resume');
    if (size !== 'grand') continue;
    assert.equal(loaded.size, 'grand');
    assert.equal(s.sites?.length, 16);
    assert.equal(s.camps?.filter(c => c.kind === 'camp').length, 7);
    assert.equal(s.camps?.filter(c => c.kind === 'ruin').length, 5);
    const spots = [...s.sites!, ...s.camps!].map(p => p.y * dim + p.x);
    assert.equal(new Set(spots).size, spots.length);
    step(s); step(loaded);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), JSON.parse(JSON.stringify(loaded)));
  }
}
console.log('Grand density, four map sizes and save round trips passed.');
