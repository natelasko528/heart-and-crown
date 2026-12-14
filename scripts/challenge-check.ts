// npx tsx scripts/challenge-check.ts
import assert from 'node:assert/strict';
import { challengeHtml, challengeLabel, replayFor } from '../src/challenge';
import type { Reign } from '../src/court';
import { canResume } from '../src/sim/checkpoint';
import { newGame, prestige, step, type State } from '../src/sim/sim';
import '../src/sim/ai';

const record: Reign = {
  seed: 1739, size: 'small', pace: 'short', difficulty: 1, tutorial: false,
  won: true, score: 210, time: 1460, road: 'cathedral',
};
const s = newGame(record);
assert.equal(challengeHtml(s), '');
assert.equal(challengeLabel(s), '');
const loss = { ...record, won: false, time: 750 };
const other = { ...record, time: 12, road: 'learning' } as const;
const { goals } = replayFor(record, [
  loss, { ...record, time: 1459.79999999997, road: 'conquest' },
  { ...other, seed: 123 }, { ...other, size: 'grand' }, { ...other, difficulty: 2 },
  { ...other, tutorial: true }, { ...other, pace: 'long' },
]);
assert.deepEqual(goals, [{ kind: 'road', road: 'learning' }, { kind: 'time', before: 14598 }]);
assert.deepEqual(replayFor(record, []).goals[1], { kind: 'time', before: 14600 });
assert.deepEqual(replayFor(loss, [record]).goals[1], { kind: 'time', before: 14600 });
s.challenge = goals[0];
step(s);
const copy: State = JSON.parse(JSON.stringify(s));
assert.ok(canResume(copy));
assert.deepEqual(copy.challenge, s.challenge);
assert.match(challengeLabel(copy), /Book/);
assert.match(challengeHtml(copy), /The Flowering/);

const finish = (winner: number, type: string, time = 1200) => {
  copy.over = { winner, type, time, why: 'Test ending' };
  return challengeHtml(copy);
};
assert.match(finish(0, 'learning'), /Goal met/);
assert.match(finish(1, 'learning'), /Goal missed/);
assert.match(finish(0, 'cathedral'), /Goal missed/);
copy.challenge = goals[1];
assert.match(finish(0, 'conquest', 1459.6), /Goal met.*24:19\.8.*24:19\.6.*0:00\.2 faster/);
assert.match(finish(0, 'conquest', 1459.79999999999), /Goal missed.*Tied your best/);
assert.match(finish(1, 'learning', 600), /Goal missed/);
assert.match(finish(0, 'prestige', copy.limit), /Goal missed/);
const score = prestige(copy, copy.kingdoms[0]);
copy.challenge = replayFor({ ...loss, score: 1 }, [{ ...loss, score }]).goals[1];
assert.match(finish(0, 'cathedral'), /Goal missed/);
copy.kingdoms[0].stats.kills++;
assert.match(finish(1, 'cathedral'), /Goal missed/);
assert.match(finish(0, 'cathedral'), /Goal met/);

for (const challenge of [null, 5, {}, { kind: 'road', road: 'constructor' }, { kind: 'road', road: '<img>' },
  { kind: 'time', before: -1 }, { kind: 'time', before: 1e7 }, { kind: 'time', before: '40' },
  { kind: 'prestige', above: -5 }, { kind: 'prestige', above: 1.2 }, { kind: 'prestige', above: null }]) {
  const bad = JSON.parse(JSON.stringify({ ...s, challenge }));
  assert.equal(challengeHtml(bad), '');
  assert.equal(challengeLabel(bad), '');
}
console.log('Replay rules, save round trip, invalid targets, timing ties and goal outcomes passed.');
