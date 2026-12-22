import assert from 'node:assert/strict';
import { CIVIC, CONTRACT, DT, QUESTS, RES, type Cost } from '../src/sim/data';
import { buildCivic, civicCost, missionHook, newGame, stageSecs, type State } from '../src/sim/sim';
import { chooseRoad, missionState, objectiveStep, questCard, questGive, questId, type Road } from '../src/sim/missions';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import '../src/sim/ai';

const second = QUESTS.findIndex(q => q.id === 'bishop');
function reign(road?: Road, ch = 3) {
  const s = newGame({ seed: 1739, difficulty: 1, size: 'small', pace: 'standard', tutorial: false });
  missionState(s).ch = ch;
  s.time = QUESTS[second].at;
  s.tick = Math.round(s.time / DT);
  s.questI = second;
  const k = s.kingdoms[0];
  k.era = 1;
  if (road) chooseRoad(s, road);
  missionHook(s);
  return s;
}
const cases: [Road, string, Cost, RegExp][] = [
  ['conquest', 'siege', { food: 130, gold: 215 }, /20% damage against keeps/],
  ['cathedral', 'bell', { timber: 215, gold: 170 }, /10% faster/],
  ['learning', 'aqueduct', { stone: 180, gold: 95 }, /10 homes/],
];
for (const [road, work, price, benefit] of cases) {
  const original = reign(road);
  const s: State = JSON.parse(JSON.stringify(original)), k = s.kingdoms[0];
  assert(looksLikeSave(s) && canResume(s));
  assert.equal(questId(s), 'guild');
  assert.deepEqual(questCard(s), questCard(original));
  assert.equal(s.quest!.until - s.time, QUESTS[second].len);
  const info = questCard(s)!;
  assert(info.title.includes(CIVIC[work].name));
  assert.match(info.title, /1 of 2/);
  assert.match(info.rw, benefit);
  for (const bill of [price, civicCost(s, k, work)]) {
    for (const [r, amount] of Object.entries(bill)) assert(info.text.includes(amount + ' ' + r), info.text);
  }

  // Titles, hints and timer updates must never settle a bill. Verify that
  // the quote works with exactly the offered amounts and no other stock.
  for (const r of RES) k.res[r] = price[r] ?? 0;
  k.res.gold--;
  assert(!questCard(s)!.ok);
  const balance = { ...k.res };
  assert.match(questGive(s), /1 gold/);
  assert.deepEqual(k.res, balance);
  k.res.gold++;
  assert(questCard(s)!.ok);
  assert.deepEqual(objectiveStep(s, 'quest')!.where, { tab: 'realm', sel: '#quest-card' });
  const before = { ...k.res }, homes = k.rates.popCap, study = k.rates.learning, secs = stageSecs(s, k);
  const loyalty = k.loyBuff, upgrades = k.stats.ups ?? 0;
  missionHook(s);
  assert.deepEqual(k.res, before);
  assert.equal(questGive(s), '');
  for (const r of RES) assert.equal(k.res[r], 0, r);
  assert.equal(k.civic![work], 1);
  assert.equal(k.stats.ups, upgrades + 1);
  assert.equal(k.loyBuff, loyalty);
  assert.equal(k.rates.learning, study);
  if (road === 'learning') assert.equal(k.rates.popCap, homes + 10);
  if (road === 'cathedral') assert(Math.abs(stageSecs(s, k) * 1.1 - secs) < 1e-5);
  assert.equal(questCard(s), null);
  assert(questGive(s));
  missionHook(s);
  assert.equal(s.questDone, 1);
  assert.equal(s.questI, second + 1);
  console.log(road, info.title, info.text, info.rw);

  // A normal build raises the bid for the next level. A second normal
  // build closes the offer, even while the clock is paused.
  const other = reign(road), h = other.kingdoms[0];
  for (const r of RES) h.res[r] = 3000;
  buildCivic(other, h, work);
  assert.match(questCard(other)!.title, /2 of 2/);
  assert.notEqual(questCard(other)!.text, info.text);
  buildCivic(other, h, work);
  const paid = { ...h.res };
  assert.equal(questCard(other), null);
  assert(questGive(other));
  assert.deepEqual(h.res, paid);
  assert.equal(h.civic![work], CIVIC[work].max);
}

// Changing roads changes the offer, never its expiry. Declining pays nothing.
const s = reign('learning'), k = s.kingdoms[0], deadline = s.quest!.until;
s.time += 60;
s.tick += Math.round(60 / DT);
chooseRoad(s, 'conquest');
assert.match(questCard(s)!.title, /Siege works/);
assert.equal(s.quest!.until, deadline);
Object.assign(k.res, { gold: 900, food: 250 });
const balance = { ...k.res };
s.time = deadline;
s.tick = Math.round(deadline / DT);
assert(questGive(s));
missionHook(s);
assert.equal(questCard(s), null);
assert.deepEqual(k.res, balance);
assert(!k.civic?.siege && !s.questDone);
assert.equal(s.questI, second + 1);

// A visit already in progress retains its original target and payout.
assert.equal(questId(reign('conquest', 2)), 'bishop');
const legacy = reign();
assert.equal(questId(legacy), 'bishop');
const card = questCard(legacy);
chooseRoad(legacy, 'cathedral');
missionHook(legacy);
assert.deepEqual(questCard(legacy), card);
assert(questGive(legacy));
function at(s: State, time: number) {
  s.time = time;
  s.tick = Math.round(time / DT);
  missionHook(s);
}
// A slower player can take the offer at the next commission. Saving and
// declining it must not earn a second one during the final commission.
at(legacy, legacy.quest!.until);
at(legacy, QUESTS[second + 1].at);
assert.equal(questId(legacy), 'guild');
assert.equal(legacy.quest!.until - legacy.time, QUESTS[second + 1].len);
// After the three commissions, royal contracts take their place (scripts/contracts-check.ts).
const later: State = JSON.parse(JSON.stringify(legacy));
at(later, later.quest!.until);
assert.equal(questCard(later), null);
at(later, CONTRACT.from);
assert.equal(questId(later), '');
assert(later.bid && later.bid.ids.length === 2);
console.log('Guild commissions passed for all roads, reloads, shared limits, expiry and prior visits.');
