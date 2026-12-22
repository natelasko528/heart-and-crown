// Overhaul rules: siege supply, rivals that heal and return, raiding, fealty.
//   npx tsx scripts/war-rules-check.ts
import assert from 'node:assert/strict';
import { CADENCE, FEALTY, RAID, RIVALS, SUPPLY, T, U, type UType } from '../src/sim/data';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { assaultOdds, declareWar, getB, hurtBuilding, newGame, orderCompany, placeBuilding, resolveEvent, step, victoryInfo, type Company, type State } from '../src/sim/sim';
import '../src/sim/ai';
import { resupply } from '../src/sim/field-duty';
import { SHOTS } from '../src/sim/readiness';

function field(difficulty = 1) {
  const s = newGame({ seed: 4242, size: 'medium', difficulty, tutorial: false });
  s.terrain.fill(T.GRASS); s.explored.fill(1); s.companies = []; s.camps = [];
  s.generals = undefined; s.nextEventAt = 1e9; s.event = null;
  for (const k of s.kingdoms) { k.ai.next = 1e9; k.autoAb = false; k.nextCalamity = 1e9; k.res = { food: 500, timber: 500, stone: 500, iron: 500, gold: 500 }; }
  return s;
}
function company(s: State, type: UType, x: number, y: number, owner = 0) {
  const hp = U[type].hp;
  const c: Company = { id: s.nextId++, owner, type, x: x + .5, y: y + .5, hp, maxHp: hp, stance: 2, order: { kind: 'hold', tx: x, ty: y, k: -1 }, path: [], repath: 0, fight: 0 };
  s.companies.push(c);
  return c;
}
const run = (s: State, secs: number) => { for (let i = 0; i < Math.round(secs / .2); i++) step(s); };
const saved = (s: State) => { const c: State = JSON.parse(JSON.stringify(s)); assert(looksLikeSave(c) && canResume(c), 'save does not load'); };

assert.equal(SHOTS, 40);
// A dry engine reloads in about 12 s beside spearmen, keeps its assault order, and fires again.
for (const owner of [0, 1]) {
  const s = field(), foe = s.kingdoms[1 - owner], keep = getB(s, foe.keepId)!;
  declareWar(s, owner, foe.id);
  const x = keep.x + (keep.x > s.w / 2 ? -5 : 5);
  const engine = company(s, 'siege', x, keep.y, owner), escort = company(s, 'militia', x, keep.y + 1, owner);
  engine.ammo = 0; engine.order = { kind: 'assault', tx: keep.x, ty: keep.y, k: foe.id };
  run(s, SUPPLY.reload - 1);
  assert.equal(engine.ammo, 0); assert(engine.reload! > 0); saved(s);
  run(s, 2);
  assert(engine.ammo! > SHOTS - 3); assert.equal(engine.order.kind, 'assault'); assert(escort.hp > 0);
}
// An enemy close by stops the reload; a keep fills the engine at once and sends it back.
{
  const s = field(), keep = getB(s, s.kingdoms[1].keepId)!, home = getB(s, s.kingdoms[0].keepId)!;
  declareWar(s, 0, 1);
  const engine = company(s, 'siege', 14, 14); company(s, 'militia', 14, 15); company(s, 'knights', 16, 14, 1);
  engine.ammo = 0; run(s, SUPPLY.reload + 2); assert.equal(engine.ammo, 0);
  s.companies = [engine];
  engine.order = { kind: 'assault', tx: keep.x, ty: keep.y, k: 1 };
  assert(resupply(s, engine)); assert.equal(engine.order.kind, 'move'); assert.equal(engine.then?.kind, 'assault');
  engine.x = home.x + 1.5; engine.y = home.y + .5; run(s, .4);
  assert.equal(engine.ammo, SHOTS); assert.equal(engine.order.kind, 'assault');
}
// Spearmen on the same assault step back to reload a dry engine, then march on again; others stay put.
{
  const s = field(), foe = s.kingdoms[1], keep = getB(s, foe.keepId)!;
  declareWar(s, 0, 1);
  const x = keep.x + (keep.x > s.w / 2 ? -9 : 9);
  const engine = company(s, 'siege', x, keep.y), escort = company(s, 'militia', x, keep.y + 4), other = company(s, 'militia', x, keep.y - 4);
  for (const c of [engine, escort]) c.order = { kind: 'assault', tx: keep.x, ty: keep.y, k: 1 };
  engine.ammo = 0; run(s, 1.2);
  assert.equal(escort.supply, engine.id); assert.equal(other.supply, undefined);
  run(s, SUPPLY.reload + 6); assert(engine.ammo! > SHOTS - 8); assert.equal(escort.order.kind, 'assault'); assert.equal(engine.order.kind, 'assault');
}
// A rival leaves its own resupplying engine alone, however often it thinks.
{
  const s = field(), keep = getB(s, s.kingdoms[0].keepId)!;
  declareWar(s, 1, 0);
  const engine = company(s, 'siege', keep.x + (keep.x > s.w / 2 ? -8 : 8), keep.y, 1);
  engine.ammo = 0; engine.order = { kind: 'assault', tx: keep.x, ty: keep.y, k: 0 };
  s.kingdoms[1].ai.next = 0; run(s, 1);
  assert.equal(engine.order.kind, 'move');
  for (let i = 0; i < 20; i++) { s.kingdoms[1].ai.next = 0; step(s); assert.equal(engine.order.kind, 'move'); }
}
// The forecast knows the engines run dry: an escort shortens the gap.
{
  const s = field(), keep = getB(s, s.kingdoms[1].keepId)!;
  const engine = company(s, 'siege', keep.x + (keep.x > s.w / 2 ? -6 : 6), keep.y), bare = assaultOdds(s, [engine], 1, {});
  assert(bare.loads! >= 2 && !bare.escorted);
  const escort = company(s, 'militia', keep.x + (keep.x > s.w / 2 ? -6 : 6), keep.y + 1), held = assaultOdds(s, [engine, escort], 1, {});
  assert(held.escorted && held.ratio > bare.ratio);
}
// A badly hurt rival falls back from a raid, heals and goes back to it.
{
  const s = field(), farm = placeBuilding(s, s.kingdoms[0], 'farm', 14, 14, true)!;
  declareWar(s, 1, 0);
  const c = company(s, 'militia', 16, 14, 1); c.hp = c.maxHp * .2; c.stance = 0;
  c.order = { kind: 'raid', tx: farm.x, ty: farm.y, k: 0, id: farm.id };
  run(s, .4); assert.equal(c.order.kind, 'move'); assert.equal(c.resume?.kind, 'raid');
  farm.hp = farm.maxHp = 1e6; run(s, 70); assert.equal(c.order.kind, 'raid'); assert(c.hp >= c.maxHp * RIVALS.back);
}
// Raiding: work stops, goods go after ten seconds; troops or a tower prevent it. It works both ways.
for (const thief of [0, 1]) {
  const s = field(), victim = s.kingdoms[1 - thief];
  const farm = placeBuilding(s, victim, 'farm', 17, 17, true)!;
  declareWar(s, thief, victim.id);
  const raider = company(s, 'militia', 18, 17, thief);
  const before = s.kingdoms[thief].res.food;
  run(s, 2); assert(farm.loot! > 0 && farm.seized! > s.time); saved(s);
  // (the larder also drains and fills meanwhile: weigh the step that pays out)
  let held = before; for (let i = 0; i < RAID.secs * 5 && farm.looted === undefined; i++) { held = s.kingdoms[thief].res.food; step(s); }
  assert(farm.looted !== undefined); assert(s.kingdoms[thief].res.food >= held + RAID.goods.farm![1] - 2);
  farm.looted = undefined;
  const guard = company(s, 'militia', 16, 17, victim.id); run(s, 2); assert.equal(farm.loot, undefined);
  s.companies = [raider];
  placeBuilding(s, victim, 'tower', 17, 19, true); run(s, 2); assert.equal(farm.loot, undefined);
  assert(!s.companies.includes(guard));
}
// Fealty: a broken realm offers its oath; the vassal pays tribute, counts toward conquest and rises when its lord weakens.
{
  const s = field(), me = s.kingdoms[0], v = s.kingdoms[1], keep = getB(s, v.keepId)!;
  declareWar(s, 0, 1);
  hurtBuilding(s, keep, keep.maxHp * .8, 0);
  company(s, 'knights', 14, 14); company(s, 'knights', 14, 15);
  run(s, 1.2);
  assert.equal(s.event?.id, 'fealty'); saved(s);
  resolveEvent(s, 0);
  assert.equal(v.vassalOf, 0); assert(!s.war[0][1]); assert(victoryInfo(s, me).conquest > 0); assert(!s.over);
  const gold = me.res.gold; run(s, 5); assert(v.rates.net.gold <= 0 || me.res.gold > gold); saved(s);
  run(s, FEALTY.settle);
  company(s, 'knights', 8, 8, 1); company(s, 'knights', 8, 9, 1);
  s.companies = s.companies.filter(c => c.owner === 1); run(s, 1.2);
  assert(v.revoltAt); assert(s.toasts.some(t => t.title === 'Your vassal stirs'));
  run(s, FEALTY.warn + 1.2);
  assert.equal(v.vassalOf, undefined); assert(s.war[0][1]); assert.equal(victoryInfo(s, me).conquest, 0);
}
// Every rival sworn is a conquest.
{
  const s = field();
  for (const k of s.kingdoms.slice(1)) {
    declareWar(s, 0, k.id);
    const keep = getB(s, k.keepId)!; hurtBuilding(s, keep, keep.maxHp * .8, 0);
    if (!s.companies.length) { company(s, 'knights', 14, 14); company(s, 'knights', 14, 15); }
    run(s, 1.2); assert.equal(s.event?.id, 'fealty'); resolveEvent(s, 0);
  }
  assert.equal(s.over?.type, 'conquest'); assert.equal(s.over?.winner, 0);
}
assert(CADENCE.siege.cycle * SHOTS * .2 > 90);
console.log('War rules passed: siege supply, rivals that return, raiding and fealty.');
