// Event-card check: every decision card must offer at least one choice the realm can take, in sampled states (real stores, and stores emptied with no soldiers).
//   npx tsx scripts/events.ts [games]
import assert from 'node:assert/strict';
import { newGame, step, EVENTS, EVENT_POOL, declareWar, eventTakeable, offerEvent, resolveEvent, spawnCompany, type State } from '../src/sim/sim';
import { CHAIN_STARTS, MORE_POOL, VENTURE, VENTURES } from '../src/sim/events-more';
import { canResume } from '../src/sim/checkpoint';
import '../src/sim/ai';
const games = +(process.argv[2] ?? 4); let checked = 0, bad = 0; const worst: Record<string, number> = {};
const data = (id: string, from: number) => ({ from, m: 2, amount: 200, paid: 0, truce: 300, g: 150, f: 100, t: 100, i: 40, n: 2, cost: { gold: 100 }, ks: [1], pay: [1], stone: 200, timber: 100, secs: 60, what: 'cathedral', patron: 'A patron', r: 200, id: 0, name: 'x', good: 2 } as any);
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: 500 + g, size: 'small', difficulty: g % 3, tutorial: false }); const h = s.kingdoms[0];
  while (!s.over && s.time < 2400) { step(s);
    if (s.tick % 1500 === 0) for (const mode of ['real', 'empty']) {
      const save = { ...h.res }, comps = s.companies.filter(c => c.owner === 0); if (mode === 'empty') { for (const r of Object.keys(h.res) as (keyof typeof h.res)[]) h.res[r] = 0; s.companies = s.companies.filter(c => c.owner !== 0); }
      for (const id of Object.keys(EVENTS)) { checked++; if (!eventTakeable(s, h, id, data(id, 1))) { bad++; worst[id] = (worst[id] ?? 0) + 1; } }
      if (mode === 'empty') { Object.assign(h.res, save); s.companies.push(...comps); }
    } }
}
console.log({ games, pool: EVENT_POOL.length, cards: Object.keys(EVENTS).length, checked, cardsWithNoTakeableChoice: bad, which: worst });
if (bad) process.exit(1);

// Every choice of every new card runs from a full realm, and leaves whole numbers of nothing below zero.
const rich = () => {
  const s = newGame({ seed: 77, size: 'small', difficulty: 1, tutorial: false }), k = s.kingdoms[0];
  for (const r of Object.keys(k.res) as (keyof typeof k.res)[]) k.res[r] = 600;
  k.pop = 12; k.era = 1; k.rates.capCompanies = 20; k.researching = 'crop_rotation';
  spawnCompany(s, k, 'militia').hp = 50; return s;
};
let ran = 0;
const run = (s: State, id: string, i: number, data: any) => {
  s.event = null; assert(offerEvent(s, id, data), id + ' cannot be offered');
  const c = EVENTS[id].choices[i]; if (c.why?.(s, s.kingdoms[0], data)) { s.event = null; return false; }
  assert(EVENTS[id].text(s, data).length > 10 && c.label && c.hint, id);
  assert(resolveEvent(s, i).length > 5, id); assert.equal(s.event, null, id + ' choice ' + i + ' was refused'); ran++;
  for (const v of Object.values(s.kingdoms[0].res)) assert(v >= 0 && Number.isFinite(v), id);
  return true;
};
for (const id of MORE_POOL) EVENTS[id].choices.forEach((_c, i) => assert(run(rich(), id, i, { from: 1, m: 2 }), id + ' ' + i));
// Every path through every story: three cards, the later two arriving minutes after the choice before.
assert.equal(CHAIN_STARTS.length, 6);
for (const start of CHAIN_STARTS) {
  const reached = new Set<number>();
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 3; c++) {
    const s = rich(); run(s, start, a, {});
    const second = s.later![0]; assert(second.at >= s.time + 150, start); s.later = [];
    run(s, second.id, b, second.data);
    const third = s.later![0]; assert(third.id !== second.id); s.later = [];
    assert(!EVENT_POOL.includes(second.id) && !EVENT_POOL.includes(third.id));
    reached.add(third.data.good);
    if (run(s, third.id, c, third.data)) assert(!s.later.length, third.id + ' is the end');
    else assert(c < 2, third.id + ' must keep its free choice');
  }
  assert.deepEqual([...reached].sort(), [0, 1, 2], start);
}
// A due story card arrives by itself, survives a save, and an unanswered one still moves the story on.
{
  const s = rich(); run(s, 'rider1', 0, {}); assert(canResume(s));
  s.nextEventAt = 1e9; s.later![0].at = s.time + 1; const copy: State = JSON.parse(JSON.stringify(s));
  for (let i = 0; i < 10; i++) step(copy);
  assert.equal(copy.event?.id, 'rider2');
  for (let i = 0; i < 300; i++) step(copy);
  assert.equal(copy.later![0].id, 'rider3');
}
// No card comes round again until the pool is spent, and another seed deals another order.
const deal = (seed: number) => {
  const s = newGame({ seed, size: 'small', difficulty: 0, tutorial: false }), seen: string[] = [];
  for (let n = 0; n < 16; n++) {
    s.event = null; s.nextEventAt = s.time; s.later = []; for (const r of Object.keys(s.kingdoms[0].res) as ('food')[]) s.kingdoms[0].res[r] = 500;
    step(s); if (s.event) seen.push((s.event as { id: string }).id); s.time += 700;
    if (s.over || s.time > s.limit - 800) s.time = 100;
  }
  return seen;
};
const one = deal(11), two = deal(12);
assert(one.length >= 12, String(one.length)); assert.equal(new Set(one).size, one.length, one.join());
assert.notDeepEqual(one, two);
console.log({ random: EVENT_POOL.length, stories: CHAIN_STARTS.length, choicesRun: ran });
// Ventures: late, costly, and each does what its card says.
{
  const late = () => { const s = rich(), k = s.kingdoms[0]; s.time = VENTURE.from; k.res.gold = 600; return s; };
  const pay = (s: State, id: string) => { assert(EVENTS[id].ok!(s, s.kingdoms[0]), id); s.event = null; assert(offerEvent(s, id, { from: 1, m: 2 }), id); resolveEvent(s, 0); assert.equal(s.event, null, id); };
  for (const id of VENTURES) {
    const s = rich(); s.time = VENTURE.from - 1; assert(!EVENTS[id].ok!(s, s.kingdoms[0]), id + ' waits for the late game');
    const poor = late(); poor.kingdoms[0].res.gold = VENTURE.cost * 2; assert(!EVENTS[id].ok!(poor, poor.kingdoms[0]), id + ' leaves a reserve');
    const free = EVENTS[id].choices.slice(-1)[0]; assert(!free.cost && !free.costFn && !free.why, id + ' can be declined');
  }
  let s = late(); pay(s, 'v_guilds'); assert.equal(s.kingdoms[0].rushUntil, s.time + VENTURE.haste); assert.equal(s.kingdoms[0].res.gold, 600 - VENTURE.cost * 2);
  s = late(); const before = s.companies.filter(c => c.owner === 0).length; pay(s, 'v_free_company'); assert.equal(s.companies.filter(c => c.owner === 0).length, before + 2);
  s = late(); declareWar(s, 1, 0); pay(s, 'v_envoy'); assert(!s.war[0][1] && s.truce[0][1] === s.time + VENTURE.truce);
  s = late(); { const r = s.kingdoms[1]; r.techs = ['printing_press']; s.met = [1];
    assert(!EVENTS.v_saboteur.ok!(s, s.kingdoms[0]), 'nobody leads yet');
    const keep = s.buildings.find(b => b.id === r.keepId)!; const c = { ...keep, id: s.nextId++, type: 'cathedral' as const, x: keep.x + 1, stage: 2, prog: .8 }; s.buildings.push(c);
    pay(s, 'v_saboteur'); assert(Math.abs(c.prog - .3) < 1e-9); }
  const ends = new Set<number>(); for (let i = 0; i < 30; i++) { s = late(); s.rng = i * 7919 + 1; pay(s, 'v_voyage'); ends.add(s.kingdoms[0].res.gold); }
  assert.deepEqual([...ends].sort((a, b) => a - b), [400, 400 + Math.round(VENTURE.cost * 2 * VENTURE.pays)]);
  console.log('Five ventures pass.');
}
