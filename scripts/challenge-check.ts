// npx tsx scripts/challenge-check.ts
import assert from 'node:assert/strict';
import { retainResults, RECENT_REIGNS, RECORD_MAPS, bestTimes, pickRace, openingAdvice, challengeHtml, challengeLabel, replayFor } from '../src/challenge';
import type { Reign } from '../src/court';
import { canResume } from '../src/sim/checkpoint';
import { newGame, prestige, step, type State } from '../src/sim/sim';
import '../src/sim/ai';

const record: Reign = {
  seed: 1739, size: 'small', pace: 'short', difficulty: 1, tutorial: false,
  won: true, score: 210, time: 1460, road: 'cathedral',
};
const s = newGame(record);
assert.match(openingAdvice({...s,opening:'cathedral'}), /95 timber, 20 gold and 15 stone.*20 stone or 25 timber/);
assert.equal(challengeHtml(s), '');
assert.equal(challengeLabel(s), '');
const loss = { ...record, won: false, time: 750 };
const other = { ...record, time: 12, road: 'learning' } as const;
const { goals } = replayFor(record, [
  loss, { ...record, time: 1459.79999999997, road: 'conquest' },
  { ...other, seed: 123 }, { ...other, size: 'grand' }, { ...other, difficulty: 2 },
  { ...other, layout:'straits' }, { ...other, tutorial: true }, { ...other, pace: 'long' },
]);
assert.deepEqual(goals, [
  { kind: 'road', road: 'learning' }, { kind: 'time', before: 14598 },
  { kind: 'road', road: 'conquest' },
]);
const straits = newGame({...record,layout:'straits'});
assert(canResume(straits));
assert(!canResume({...straits,layout:'unknown'} as unknown as State));
assert.deepEqual(replayFor({...record,layout:'straits'},[other]).goals[1],{kind:'time',before:14600});
assert.deepEqual(replayFor({...record,layout:'classic'},[other]).goals[1],{kind:'time',before:120});
const conquest = { ...record, road: 'conquest' } as const;
assert.deepEqual(replayFor(conquest, []).goals, [
  { kind: 'road', road: 'cathedral' }, { kind: 'time', before: 14600 },
  { kind: 'road', road: 'learning' },
]);
assert.deepEqual(replayFor(loss, []).goals, [
  { kind: 'road', road: 'conquest' }, { kind: 'prestige', above: 210 },
  { kind: 'road', road: 'cathedral' }, { kind: 'road', road: 'learning' },
]);
for (const source of [record, conquest, other, loss, { ...record, road: 'prestige' as const }]) {
  const replay = replayFor(source, [record, conquest, other]);
  const paths = replay.goals.flatMap(g => g.kind === 'road' ? [g.road] : []);
  const expected = ['conquest', 'cathedral', 'learning'].filter(r => !source.won || r !== source.road);
  assert.deepEqual(paths, expected);
  assert.deepEqual(replay.goals[1], { kind: 'time', before: 120 });
}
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
copy.challenge = goals[2];
assert.match(finish(0, 'conquest'), /Goal met.*Sword/);
assert.match(finish(0, 'learning'), /Goal missed/);
copy.challenge = goals[1];
const timed = { ...copy, over: null, time: 1459.6 };
assert.match(challengeLabel(timed), /0:01 left/);
assert.match(challengeHtml(timed), /0:00.2 left/);
for (const time of [1459.79999999999, 1461]) {
  timed.time = time;
  assert.equal(challengeLabel(timed),'Record missed');
  assert.match(challengeHtml(timed),/Record missed · 24:19.8.*still win/);
  assert.doesNotMatch(challengeHtml(timed), /Win before/);
}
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

// Personal bests survive losses and duplicates on the same setup. Bad
// optional metadata cannot invent a road victory or replace a real time.
const legacy = {...loss,bestTimes:{conquest:810,cathedral:1500,learning:-1}};
assert.deepEqual(bestTimes(record,[legacy,conquest,{...other,seed:3}]),{cathedral:1460,conquest:810});
assert.deepEqual(bestTimes(loss,[{...loss,bestTimes:{learning:Infinity,cathedral:NaN,conquest:999999}}]),{});
assert.deepEqual(replayFor(loss,[legacy]).goals[1],{kind:'time',before:8100});
assert.deepEqual(bestTimes(legacy,[{...other,time:40},{...other,time:39}]),{conquest:810,cathedral:1500,learning:39});

const race=replayFor(conquest,[record,{...conquest,time:410}]);
assert.equal(pickRace(race,'learning'),false);
assert.ok(pickRace(race,'cathedral'));
assert.deepEqual(race.picked,{kind:'time',road:'cathedral',before:14600});
copy.challenge=race.picked;
assert.match(finish(0,'cathedral',1459.8),/Goal met.*Spire.*faster/);
assert.match(finish(0,'learning',1000),/Goal missed.*requires Spire/);
assert.match(finish(0,'cathedral',1460),/Tied your best/);
assert.match(finish(0,'cathedral',1461),/Goal missed/);
assert.match(finish(1,'cathedral',1458),/Goal missed/);
assert.ok(pickRace(race,'any'));
assert.deepEqual(race.picked,{kind:'time',before:4100});
const forged={...copy,challenge:{kind:'time',before:4100,road:'bad'}} as unknown as State;
assert.equal(challengeLabel(forged),'');
assert.equal(challengeHtml(forged),'');
console.log('Personal records verified for the same rules, faster wrong paths, ties and separate timed victories.');

{
  let hall:Reign[]=[other,record];
  for(let i=1; i<=15; i++) hall=retainResults({...loss,seed:i},hall);
  assert.equal(hall.length, RECENT_REIGNS+1);
  assert.deepEqual(hall[RECENT_REIGNS].bestTimes,{cathedral:1460,learning:12});
  hall=retainResults(loss,hall);
  assert.deepEqual(hall[0].bestTimes,{cathedral:1460,learning:12});
  for(let i=1;i<=80;i++) hall=retainResults({...record,seed:i},hall);
  assert.equal(hall.length,RECENT_REIGNS+RECORD_MAPS);
  assert.equal(new Set(hall.map(r=>r.seed)).size,hall.length);
}
