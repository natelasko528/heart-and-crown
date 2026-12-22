// The realm's big choices and the economy's edges: favours, stores, wages, studies, age boons, The Flowering's acts, townhouses and royal contracts.
import assert from 'node:assert/strict';
import { ARREARS, BOON_FX, CONTRACT, DT, FAVOUR_MAX, FEAST, TOWNHOUSE, WORKS, type BType } from '../src/sim/data';
import { arrearsLevel, canPlace, chooseWork, computeRates, costOfB, EVENTS, feastCost, holdFeast, missionHook, newGame, pendingWork, placeBuilding, setResearch, step, storeCap, techCost, trainCompany, type State } from '../src/sim/sim';
import { boonDue } from '../src/sim/realm';
import { choosePick, pickCard } from '../src/sim/picks';
import { missionState, questCard, questGive, questId } from '../src/sim/missions';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import '../src/sim/ai';

const opts = { seed: 1739, difficulty: 1, size: 'small', tutorial: false, pace: 'standard' } as const;
const fresh = () => { const s = newGame(opts), k = s.kingdoms[0]; s.nextEventAt = 1e9; k.nextCalamity = 1e9; k.chosen = true; return { s, k }; };
const reload = (s: State): State => { const copy = JSON.parse(JSON.stringify(s)); assert(looksLikeSave(copy) && canResume(copy)); return copy; };
const site = (s: State, type: BType) => { const k = s.kingdoms[0]; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (!canPlace(s, k, type, x, y)) return [x, y]; return null; };
const at = (s: State, time: number) => { s.time = time; s.tick = Math.round(time / DT); missionHook(s); };

{ // feasts close together cost more, and favours stop at the cap
  const { s, k } = fresh(); k.res.food = 2000;
  for (let i = 0; i < 3; i++) { s.time = i * FEAST.gap; assert.equal(feastCost(s, k), FEAST.food + i * FEAST.step); const food = k.res.food; assert.equal(holdFeast(s, k), ''); assert.equal(k.res.food, food - FEAST.food - i * FEAST.step); }
  assert.equal(k.loyBuff, FAVOUR_MAX);
  s.time = 3 * FEAST.gap + FEAST.window; assert.equal(feastCost(s, k), FEAST.food);
}
{ // bought and rewarded goods above the stores are kept; production adds nothing to them
  const { s, k } = fresh(); const cap = storeCap(s, k);
  k.res.stone = cap - 5; k.res.gold = 500; EVENTS.masons.choices[0].run(s, k, { m: 2 });
  assert.equal(k.res.stone, cap + 255); step(s); assert.equal(k.res.stone, cap + 255);
  k.res.food = 900; step(s); assert(k.res.food > 890, 'a rewarded larder is eaten, not thrown away');
}
{ // an empty treasury costs more the longer it stays empty, and is warned of
  const { s, k } = fresh(); s.tut = -1; k.res.gold = 0; k.res.food = 200;
  k.era = 3; k.techs.push('printing_press'); assert(setResearch(s, k, 'the_flowering')); // patrons cost gold
  const base = computeRates(s, k).loyTarget;
  for (let t = 0; t < ARREARS.at[1] / DT + 5; t++) step(s);
  assert.equal(arrearsLevel(k), 2);
  assert(k.rates.parts.loyalty.some(p => p[0] === 'Unpaid wages' && p[1] === -ARREARS.loy[1]), JSON.stringify(k.rates.parts.loyalty));
  assert(k.rates.loyTarget < base);
  assert.match(trainCompany(s, k, 'militia'), /wages/);
  reload(s);
}
{ // a study set aside keeps its progress; learning past a price moves to the next one
  const { s, k } = fresh(); assert(setResearch(s, k, 'forestry')); k.rprog = 12;
  assert(setResearch(s, k, 'masonry')); assert.equal(k.rprog, 0); k.rprog = 5;
  assert(setResearch(s, k, 'forestry')); assert.equal(k.rprog, 12);
  assert.equal(reload(s).kingdoms[0].kept!.masonry, 5);
  k.rprog = techCost(s, 'forestry') + 7; step(s); assert(k.techs.includes('forestry')); assert(k.spare! >= 7);
  const spare = k.spare!; assert(setResearch(s, k, 'masonry')); assert(Math.abs(k.rprog - 5 - spare) < 1e-8);
}
{ // age boons: offered once an age, chosen from the card, sworn for the player if the card is left alone
  const { s, k } = fresh(); k.era = 1; step(s); assert.equal(boonDue(k), 1);
  let p = pickCard(s)!; assert.equal(p.kind, 'boon'); assert.equal(p.opts.length, 2);
  assert.equal(choosePick(s, p.key, 0), ''); assert.deepEqual(k.boons, ['levy']);
  assert.equal(s.companies.filter(c => c.owner === 0).length, 2);
  assert.deepEqual(costOfB(s, k, 'barracks'), {}); const where = site(s, 'barracks')!; assert(placeBuilding(s, k, 'barracks', where[0], where[1]));
  assert(costOfB(s, k, 'barracks').timber! > 0, 'only one barracks is free');
  k.era = 2; step(s); s.time = k.boonAt! + BOON_FX.wait; step(s); assert.equal(boonDue(k), 0); assert.equal(k.boons!.length, 2);
  k.era = 3; step(s); const cap = storeCap(s, k); p = pickCard(s)!; assert.equal(choosePick(s, p.key, 1), ''); assert.equal(storeCap(s, k), cap + BOON_FX.store);
  reload(s);
  // rivals choose at once
  const r = s.kingdoms[1]; r.era = 1; step(s); assert.equal(r.boons!.length, 1);
}
{ // The Flowering stops at each act until it is opened; progress survives other studies
  const { s, k } = fresh(); s.tut = -1; k.era = 3; k.boons = ['levy', 'guild', 'patron']; k.techs.push('printing_press'); k.res.gold = 100;
  assert(setResearch(s, k, 'the_flowering')); const total = techCost(s, 'the_flowering');
  k.rprog = total * 0.6; step(s);
  assert.equal(k.rprog, total * WORKS[0].at); assert.equal(pendingWork(k), 0);
  const p = pickCard(s)!; assert.equal(p.kind, 'act'); assert(p.opts[0].why && p.opts[1].why);
  assert(chooseWork(s, k, 0, 0)); assert(setResearch(s, k, 'banking')); assert.equal(k.kept!.the_flowering, total * WORKS[0].at);
  k.res.gold = 2000; assert.equal(choosePick(s, p.key, 0), ''); assert(setResearch(s, k, 'the_flowering'));
  k.rprog = total; step(s); assert.equal(pendingWork(k), 1); assert(!k.techs.includes('the_flowering'));
  reload(s);
}
{ // a save from before the acts: what is studied stays studied, and only later acts close
  const { s, k } = fresh(); k.era = 3; k.techs.push('printing_press'); k.boons = ['levy', 'guild', 'patron'];
  const total = techCost(s, 'the_flowering'); k.researching = 'the_flowering'; k.rprog = total * 0.6; k.works = [0, -1];
  step(s); assert(k.rprog > total * 0.6 && k.rprog < total * 0.61, String(k.rprog / total)); assert.equal(k.actFrom, 2);
  k.rprog = total * 0.8; step(s); assert.equal(k.rprog, total * 0.75); assert.equal(k.works[2], -1);
}
{ // fed townhouses eat more and pay for it; hungry ones do neither
  const { s, k } = fresh(); const w = site(s, 'cottage')!; const b = placeBuilding(s, k, 'cottage', w[0], w[1], true)!; b.tier = 2; k.res.food = 200;
  let r = computeRates(s, k); assert(r.parts.gold.some(p => /Fed townhouses/.test(p[0]) && Math.abs(p[1] - TOWNHOUSE.gold / 60) < 1e-9)); assert(r.parts.food.some(p => /eat well/.test(p[0])));
  k.res.food = 1; step(s); r = computeRates(s, k); assert(!r.parts.gold.some(p => /townhouses/.test(p[0]))); assert(r.parts.food.some(p => /hungry/.test(p[0])));
}
{ // royal contracts: two on offer, one taken and paid, or the named rival takes the prize
  const { s, k } = fresh(); s.tut = -1; k.era = 2; missionState(s).ch = 3; s.questI = 3; at(s, CONTRACT.from);
  assert(s.bid && s.bid.ids.length === 2); let p = pickCard(s)!;
  k.boons = ['levy', 'guild']; p = pickCard(s)!; assert.equal(p.kind, 'bid'); assert.match(p.text, /bidding against you/);
  assert.equal(choosePick(s, p.key, 0), ''); assert(questId(s).startsWith('c_')); assert.match(questCard(s)!.text, /wants it too/);
  reload(s);
  for (const r of ['food', 'timber', 'stone', 'iron', 'gold'] as const) k.res[r] = 3000;
  if (questCard(s)!.give) { assert.equal(questGive(s), ''); assert.equal(s.quest, null); }
  else { at(s, s.quest!.until); assert.equal(s.quest, null); }
  const tier = 1; at(s, CONTRACT.from + CONTRACT.every + 200); assert(s.bid && s.bid.tier === tier);
  const rival = s.kingdoms[s.bid.rival], before = JSON.stringify([rival.freeSpec, rival.rushUntil, rival.loyBuff, rival.res.gold, s.companies.length]);
  at(s, s.bid.until); assert.equal(s.bid, null); assert.notEqual(JSON.stringify([rival.freeSpec, rival.rushUntil, rival.loyBuff, rival.res.gold, s.companies.length]), before);
  assert(s.toasts.some(t => t.text.includes(rival.name + ' won')));
}
console.log('Realm choices passed: favours, stores, wages, studies, boons, acts, townhouses and contracts.');
