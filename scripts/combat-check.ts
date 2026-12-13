// Deterministic encounters run the same 200 ms step as a playing realm.
import assert from 'node:assert/strict';
import { battleAudio } from '../src/world/battle-audio';
import { setBattleTime } from '../src/world/time';
import { CADENCE, DT, FORMATION, T, TACT, U, type UType } from '../src/sim/data';
import {
  battleEvents, battleState, declareWar, demolish, dps, getB, makePeace, newGame, orderCompany,
  placeBuilding, spawnTutorialBandit, step, useAbility, type Company, type State,
} from '../src/sim/sim';

const close = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-6, `expected ${expected}, received ${actual}`);
function tick(s: State, n = 1) { for (let i = 0; i < n; i++) step(s); }
function arena() {
  const s = newGame({ seed: 4242, size: 'small', difficulty: 1, tutorial: false });
  s.companies = [];
  s.camps = [];
  s.terrain.fill(T.GRASS);
  for (const k of s.kingdoms) { k.ai.next = 1e9; k.autoAb = false; }
  declareWar(s, 0, 1);
  return s;
}
function company(s: State, owner: number, type: UType, x: number, y = 14): Company {
  const hp = U[type].hp;
  const c: Company = { id: s.nextId++, owner, type, x: x + .5, y: y + .5, hp, maxHp: hp, stance: 2,
    order: {kind: 'hold', tx: x, ty: y, k: -1}, ab: 1000, path: [], repath: 0, fight: 0 };
  s.companies.push(c);
  return c;
}
function attack(s: State, c: Company, foe: Company) {
  orderCompany(s, c, {kind: 'attack', tt: 'c', id: foe.id, k: foe.owner, tx: Math.floor(foe.x), ty: Math.floor(foe.y)});
}
function duel(type: UType = 'militia', owner = 0) {
  const s = arena(), a = company(s, owner, type, 13), b = company(s, 1 - owner, 'siege', 14);
  attack(s, a, b);
  return {s, a, b};
}

// All types on both sides deal their authored damage once per cycle. Reissuing
// commands during recovery must never buy another immediate strike.
for (const type of ['militia', 'archers', 'knights', 'siege'] as const) for (const owner of [0, 1]) {
  const {s, a, b} = duel(type, owner), {windup, cycle} = CADENCE[type];
  const perHit = dps(s, a, b) * cycle * DT;
  assert.equal(battleState(s, a).phase, 'idle');
  tick(s);
  const info = battleState(s, a);
  assert.equal(info.phase, 'windup');
  assert.equal(info.target?.id, b.id);
  close(info.impact - info.started, windup * DT);
  close(info.ready - info.started, cycle * DT);
  tick(s, windup - 1);
  close(b.hp, b.maxHp);
  assert.equal(battleEvents(s).length, 0);
  const save = JSON.stringify(s);
  const resumed = JSON.parse(save) as State;
  for (let i = 0; i < 10; i++) battleState(s, a, s.time + i * .02);
  assert.equal(JSON.stringify(s), save, 'painting telegraphs changed the realm');
  tick(s); tick(resumed);
  assert.equal(JSON.stringify(s), JSON.stringify(resumed), 'saved windup failed to resume');
  const hit = battleEvents(s)[0];
  assert.equal(hit.source, a.id);
  assert.equal(hit.target, b.id);
  assert.equal(hit.result, 'hit');
  close(hit.damage, perHit);
  close(b.maxHp - b.hp, perHit);
  assert.equal(battleState(s, a).phase, 'strike');
  attack(s, a, b);
  tick(s);
  assert.equal(battleState(s, a).phase, 'recovery');
  tick(s, cycle - 2);
  close(b.maxHp - b.hp, perHit);
  tick(s);
  close(b.maxHp - b.hp, perHit * 2);
  const reloaded = JSON.parse(JSON.stringify(s)) as State;
  assert(!battleEvents(reloaded).length, 'impact history leaked into saves');
  tick(s, cycle); tick(reloaded, cycle);
  assert.equal(JSON.stringify(s), JSON.stringify(reloaded), 'a resolved hit repeated after load');
  close(b.maxHp - b.hp, perHit * 3);
}

for (const type of ['bandits', 'brigands'] as const) {
  const s = arena(), outlaw = company(s, -1, type, 13), guard = company(s, 0, 'siege', 14);
  tick(s, CADENCE[type].windup);
  close(guard.hp, guard.maxHp);
  tick(s);
  close(guard.maxHp - guard.hp, dps(s, outlaw, guard) * CADENCE[type].cycle * DT);
  assert.equal(battleEvents(s)[0].owner, -1);
}
{
  // A moving company can escape the long windup even inside nominal range.
  const s = arena(), a = company(s, 0, 'siege', 12), b = company(s, 1, 'knights', 15);
  attack(s, a, b);
  tick(s);
  orderCompany(s, b, {kind: 'move', tx: 15, ty: 21, k: -1});
  tick(s, CADENCE.siege.windup);
  assert(Math.hypot(a.x - b.x, a.y - b.y) < U.siege.range);
  assert.equal(battleEvents(s)[0]?.result, 'miss');
  close(b.hp, b.maxHp);
}

// Reaction windows, broken locks and a last-moment truce.
for (const action of ['withdraw', 'dodge', 'peace', 'remove', 'route'] as const) {
  const {s, a, b} = duel();
  tick(s);
  if (action === 'withdraw') orderCompany(s, a, {kind: 'move', tx: 9, ty: 14, k: -1});
  if (action === 'dodge') orderCompany(s, b, {kind: 'move', tx: 18, ty: 14, k: -1});
  if (action === 'peace') makePeace(s, 0, 1);
  if (action === 'remove') s.companies.splice(s.companies.indexOf(b), 1);
  if (action === 'route') { a.mor = 0; a.route = s.time; }
  const replacement = company(s, b.owner, 'siege', 14, 15);
  tick(s, CADENCE.militia.windup);
  close(b.hp, b.maxHp);
  close(replacement.hp, replacement.maxHp);
  if (action === 'dodge') assert.equal(battleEvents(s)[0]?.result, 'miss');
  else assert.equal(battleEvents(s).length, 0, action);
}
{
  // Two hits due on one tick. Only one can take credit, even with a new
  // company standing within reach of the second attacker.
  const {s, a, b} = duel();
  const ally = company(s, a.owner, 'militia', 14, 13);
  const other = company(s, b.owner, 'siege', 15, 13);
  attack(s, ally, b); b.hp = 1;
  tick(s, CADENCE.militia.windup + 1);
  assert.equal(battleEvents(s).length, 1);
  assert.equal(battleEvents(s)[0].result, 'kill');
  close(battleEvents(s)[0].damage, 1);
  assert.equal(s.kingdoms[0].stats.kills, 1);
  close(other.hp, other.maxHp);
  assert(!s.companies.includes(b));
  assert.equal(battleState(s, ally).phase, 'idle');
  tick(s, 11);
  assert(!battleEvents(s).length, 'expired impacts retained');
}
{
  const s = arena(), a = company(s, 0, 'siege', 11);
  const old = placeBuilding(s, s.kingdoms[1], 'farm', 14, 14, true)!;
  orderCompany(s, a, {kind: 'raid', tx: old.x, ty: old.y, k: 1, id: old.id});
  tick(s);
  assert.equal(battleState(s, a).target?.kind, 'building');
  demolish(s, old);
  const replacement = placeBuilding(s, s.kingdoms[1], 'farm', 14, 14, true)!;
  tick(s, CADENCE.siege.windup);
  close(replacement.hp, replacement.maxHp);
  assert(!battleEvents(s).length, 'a razed building transferred a hit to its replacement');
}
{
  const s = arena(), a = company(s, 0, 'militia', 13);
  const camp = {id: s.nextId++, kind: 'camp' as const, x: 14, y: 14, hp: 100, maxHp: 100, next: 1e9, gar: 0};
  s.camps!.push(camp);
  orderCompany(s, a, {kind: 'attack', tt: 'camp', tx: 14, ty: 14, k: -1, id: camp.id});
  tick(s, CADENCE.militia.windup);
  close(camp.hp, 100);
  tick(s);
  close(100 - camp.hp, U.militia.bld * DT * CADENCE.militia.cycle);
  assert.equal(battleEvents(s)[0].kind, 'camp');
}
for (const type of ['keep', 'tower'] as const) {
  const s = arena(), k = s.kingdoms[1];
  const fort = type === 'keep' ? getB(s, k.keepId)! : placeBuilding(s, k, 'tower', 13, 14, true)!;
  const target = company(s, 0, 'militia', fort.x + 1, fort.y);
  tick(s, CADENCE[type].windup);
  close(target.hp, target.maxHp);
  assert.equal(battleState(s, fort).target?.id, target.id);
  tick(s);
  assert.equal(battleEvents(s)[0]?.type, type);
  assert.equal(fort.shot, s.time);
  const after = target.hp;
  assert(after < target.maxHp);
  tick(s, CADENCE[type].cycle - 1);
  close(target.hp, after);
  makePeace(s, 0, 1);
  tick(s);
  close(target.hp, after);
}

// A posted line answers Charge. On a ford or in disorder, it cannot brace.
// Breaking contact and reforming restores cohesion without changing HP.
for (const owner of [0, 1]) {
  const s = arena(), line = company(s, owner, 'militia', 14);
  // The player explicitly posts a line. Rival guards see a nearby knight.
  line.stance = owner === 0 ? 1 : undefined;
  company(s, 1 - owner, 'knights', 17);
  tick(s, Math.round(FORMATION.brace / DT) - 1);
  assert(!battleState(s, line).braced);
  tick(s);
  assert(battleState(s, line).braced);
  close(line.x, 14.5);
  orderCompany(s, line, {kind: 'move', tx: 9, ty: 14, k: -1});
  assert(!battleState(s, line).braced);
}
{
  const s = arena(), line = company(s, 0, 'militia', 14);
  line.stance = 1;
  tick(s, Math.round(FORMATION.brace / DT));
  const front = company(s, 1, 'militia', 13), rear = company(s, 1, 'militia', 15);
  attack(s, front, line); attack(s, rear, line);
  tick(s, CADENCE.militia.windup + 1);
  const hits = battleEvents(s).filter(e => e.target === line.id);
  assert.equal(hits[0].result, 'block');
  assert.equal(hits[1].result, 'hit');
  assert(hits[1].damage > hits[0].damage);
  assert.equal(line.flank, s.time);
}
function charge(stance: number, terrain: number, cohesion = 100) {
  const s = arena(), target = company(s, 1, 'militia', 14);
  target.stance = stance; target.cohesion = cohesion;
  s.terrain[14 * s.w + 14] = terrain;
  tick(s, Math.round(FORMATION.brace / DT) + 1);
  const set = battleState(s, target).braced;
  const horse = company(s, 0, 'knights', 13); horse.ab = undefined;
  assert.equal(useAbility(s, horse), '');
  tick(s, CADENCE.knights.windup + 1);
  return {set, result: battleEvents(s).find(e => e.source === horse.id)?.result,
    damage: target.maxHp - target.hp, nerve: horse.mor ?? 100};
}
{
  const plain = charge(2, T.GRASS), firm = charge(1, T.GRASS), ford = charge(1, T.FORD), shaken = charge(1, T.GRASS, 20);
  assert(firm.set && !ford.set && !plain.set && !shaken.set);
  assert.equal(firm.result, 'block');
  assert.equal(plain.result, 'hit');
  assert(firm.damage < plain.damage * .5 && plain.damage < ford.damage);
  assert(firm.nerve < plain.nerve);
}
{
  const alone = duel('archers'), line = duel('archers');
  const ally = company(line.s, 1, 'militia', 15);
  tick(alone.s, 4); tick(line.s, 4);
  assert(battleState(line.s, line.b).supported);
  assert(!battleState(alone.s, alone.b).supported);
  assert(line.b.cohesion! > alone.b.cohesion!);
  ally.route = 1; ally.mor = 0;
  tick(line.s);
  assert(!battleState(line.s, line.b).supported);
  const hp = alone.b.hp;
  makePeace(alone.s, 0, 1); tick(alone.s, 30);
  close(battleState(alone.s, alone.b).cohesion, 100);
  close(alone.b.hp, hp);
}
{
  const plain = duel('archers'), wood = duel('archers');
  wood.s.terrain[14 * wood.s.w + 14] = T.FOREST;
  tick(plain.s, 4); tick(wood.s, 4);
  close(battleEvents(wood.s)[0].damage, battleEvents(plain.s)[0].damage * TACT.forestCover);
}
{
  const s = arena(), k = s.kingdoms[0];
  s.tutorial = true; s.tut = 0;
  const foe = spawnTutorialBandit(s)!;
  const recruit = company(s, 0, 'militia', k.hx, k.hy + 1);
  attack(s, recruit, foe);
  tick(s, 125);
  assert(!s.companies.includes(foe) && recruit.hp > 0, 'the tutorial scout should remain beatable');
}
// The same audio cursor drives both renderers. A repaint, mute, pause or
// change in visibility cannot play an old release or a missed contact.
for (const type of ['militia','archers','siege'] as const) {
  for (const enabled of [true,false]) {
    const {s} = duel(type), cues:string[]=[];
    const mixer = {
      arrows:()=>cues.push('arrows'), trebuchet:()=>cues.push('siege'), hit:()=>cues.push('hit'),
      impact:()=>cues.push('impact'), clash:()=>cues.push('clash')
    };
    const frame = (on:boolean, visible=true)=>battleAudio(s,on,()=>visible,mixer);
    frame(true);
    for(let i=0;i<=CADENCE[type].windup;i++) {
      tick(s);
      for(const t of [0,.10,.16]) {
        setBattleTime(s,t);
        frame(enabled); frame(enabled); frame(false); frame(true);
      }
    }
    const expected = type === 'militia' ? ['clash'] : type === 'archers' ? ['arrows','hit'] : ['siege','impact'];
    assert.deepEqual(cues,enabled?expected:[]);
    cues.length=0;
    for(let i=0;i<CADENCE[type].cycle;i++){tick(s); frame(true,false); frame(true);}
    assert.deepEqual(cues,[]);
  }
}
console.log('Combat checks passed for timing, damage, locks, saves, formations, terrain, forts, camps, tutorial and audio.');
