// Deterministic encounters run the same 200 ms step as a playing realm.
import assert from 'node:assert/strict';
import { battleAudio } from '../src/world/battle-audio';
import { setBattleTime } from '../src/world/time';
import { CADENCE, DT, FORMATION, T, TACT, U, type UType } from '../src/sim/data';
import {
  battleEvents, battleState, canReach, declareWar, demolish, dps, getB, homeSlot, makePeace, newGame, orderCompany, orderGroup,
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

// Getting hit on the way out must not turn a withdrawal into an attack-move.
for (const kind of ['move', 'recall', 'fallback'] as const) for (const stance of kind === 'fallback' ? [1] : [0, 1, 2]) {
  const s = arena(), c = company(s, 0, 'militia', 13), bow = company(s, 1, 'archers', 14);
  c.stance = stance;
  bow.stance = 1;
  attack(s, bow, c);
  tick(s);
  assert.equal(battleState(s, bow).phase, 'windup');
  if (kind === 'fallback') c.hp = .34 * c.maxHp;
  else orderCompany(s, c, {kind, tx: 8, ty: 14, k: -1});
  const [tx, ty] = kind === 'move' ? [8, 14] : homeSlot(s, s.kingdoms[0], c);
  const distance = () => Math.hypot(c.x - tx - .5, c.y - ty - .5);
  const start = distance(), hp = c.hp;
  for (let i = 0; i < 30; i++) {
    tick(s);
    assert.equal(c.tgt, undefined, `${kind} in stance ${stance} turned back to fight`);
    assert(!battleEvents(s).some(e => e.source === c.id));
  }
  assert(c.hp < hp && c.hp > 0, 'the company must take fire and survive');
  assert(start - distance() > 4.5, `${kind} failed to make progress`);
  if (kind === 'move') {
    assert.equal(c.order.kind, 'hold', 'the company should be defending its new post');
    if (stance === 0) {
      tick(s, 12);
      assert.equal(c.tgt, bow.id, 'an aggressive company should resume pursuit after regrouping');
    }
  }
  if (kind === 'fallback') {
    assert.equal(c.resume?.kind, 'hold');
    orderCompany(s, bow, {kind: 'move', tx: 19, ty: 14, k: -1});
    tick(s, 165);
    assert.equal(c.order.kind, 'hold');
    assert.equal(c.order.tx, 13);
    assert(!c.resume && c.hp >= .85 * c.maxHp, 'healed defenders must return to their post');
  }
}
{
  const s = arena(), c = company(s, 0, 'militia', 13), foe = company(s, 1, 'archers', 14);
  c.stance = 0;
  orderCompany(s, c, {kind: 'amove', tx: 6, ty: 14, k: -1});
  tick(s);
  assert.equal(battleState(s, c).target?.id, foe.id);
  c.stance = 2;
  attack(s, c, foe);
  tick(s);
  assert.equal(battleState(s, c).target?.id, foe.id, 'an explicit target overrides hold fire');
}

// Keep the whole formation on reachable ground, including the last rank
// against a river and at the corner of the map.
for (const [tx, ty] of [[14, 14], [0, 0]]) {
  const s = arena();
  for (let y = 0; y < s.h; y++) s.terrain[y * s.w + 15] = T.WATER;
  const types = ['militia', 'archers', 'knights', 'siege'] as const;
  const army = Array.from({length: 10}, (_, i) => company(s, 0, types[i % 4], 8 + i % 2, 12 + (i >> 1)));
  assert(army.every(c => canReach(s, c, tx, ty)));
  orderGroup(s, army, 'move', tx, ty);
  const slots = army.map(c => [c.order.tx, c.order.ty]);
  assert.equal(new Set(slots.map(([x, y]) => y * s.w + x)).size, army.length);
  for (const c of army) assert(canReach(s, c, c.order.tx, c.order.ty), 'formation assigned an unreachable tile');
  tick(s, 200);
  for (const [i, c] of army.entries()) {
    assert.equal(c.order.kind, 'hold');
    assert.deepEqual([Math.floor(c.x), Math.floor(c.y)], slots[i], 'company stopped short of its assigned tile');
  }
}
{
  // Offset patrol endpoints can land across a river even when both centers
  // are connected. A neutral wall closing the ford also blocks a route.
  const s = arena();
  for (let y = 0; y < s.h; y++) s.terrain[y * s.w + 15] = T.WATER;
  s.terrain[5 * s.w + 15] = T.FORD;
  const wall = placeBuilding(s, s.kingdoms[2], 'wall', 15, 5, true)!;
  const army = Array.from({length: 12}, (_, i) => company(s, 0, 'knights', 8, 10 + i));
  orderGroup(s, army, 'patrol', 9, 14, {px: 14, py: 14});
  assert.equal(new Set(army.map(c => c.order.py! * s.w + c.order.px!)).size, army.length);
  for (const c of army) {
    assert.equal(c.order.kind, 'patrol');
    assert(canReach(s, c, c.order.px!, c.order.py!));
  }
  demolish(s, wall);
  orderGroup(s, army, 'amove', 16, 14);
  assert(army.some(c => c.order.tx === 16 && c.order.ty === 14), 'the reopened ford must work on the next order');
}

// A bonus against cavalry, even a previous target, cannot draw a posted
// company off an enemy it can actually strike.
for (const kind of ['hold', 'guard'] as const) {
  const s = arena(), line = company(s, 0, 'militia', 14), bow = company(s, 1, 'archers', 15);
  const horse = company(s, 1, 'knights', 13, 13);
  line.order.kind = kind;
  line.stance = bow.stance = 1;
  line.tgt = horse.id;
  tick(s, 20);
  assert.equal(line.tgt, bow.id);
  assert(bow.hp < bow.maxHp && battleState(s, line).braced, 'spearmen must strike without losing their brace');
  close(horse.hp, horse.maxHp);
  close(line.x, 14.5);
  close(line.y, 14.5);
}
{
  const s = arena(), bow = company(s, 0, 'archers', 12), target = company(s, 1, 'militia', 15);
  bow.stance = 1;
  tick(s, 5);
  assert.equal(bow.tgt, undefined);
  s.terrain[14 * s.w + 12] = T.HILL;
  tick(s, CADENCE.archers.windup + 1);
  assert(target.hp < target.maxHp, 'defenders can use the extra range from a hill');
}

// A hand order and Charge can arrive between the same two simulation ticks.
for (const delay of [0, 1]) {
  const s = arena(), horse = company(s, 0, 'knights', 12), spears = company(s, 1, 'militia', 12, 12);
  const bow = company(s, 1, 'archers', 16);
  attack(s, horse, bow);
  tick(s, delay);
  horse.ab = undefined;
  assert.equal(useAbility(s, horse), '');
  assert.equal(horse.order.id, bow.id);
  tick(s, 12);
  assert(bow.hp < bow.maxHp && horse.chgHit === horse.ab, 'charge must hit the ordered archers');
  close(spears.hp, spears.maxHp);
}
{
  const s = arena(), horse = company(s, 0, 'knights', 12), bow = company(s, 1, 'archers', 16);
  for (let y = 0; y < s.h; y++) s.terrain[y * s.w + 15] = T.WATER;
  attack(s, horse, bow);
  horse.ab = undefined;
  assert.equal(useAbility(s, horse), 'No foe within reach');
  assert.equal(horse.ab, undefined, 'an unreachable charge must not spend the cooldown');
}
{
  const s = arena(), horse = company(s, 0, 'knights', 12), spears = company(s, 1, 'militia', 16);
  company(s, 1, 'archers', 12, 12);
  s.kingdoms[0].autoAb = true;
  attack(s, horse, spears);
  horse.ab = undefined;
  horse.cmdAt = horse.seen = -30;
  tick(s, 5);
  assert.equal(horse.order.id, spears.id);
  assert.equal(horse.ab, undefined, 'automatic Charge must not redirect the attack or charge spearmen');
}
{
  // A ready automatic Charge cannot take over a long journey or a recall.
  for (const kind of ['move', 'recall'] as const) {
    const s = arena(), c = company(s, 0, 'knights', 13);
    company(s, 1, 'archers', 15);
    s.kingdoms[0].autoAb = true;
    c.stance = 0;
    c.ab = c.cmdAt = undefined;
    c.seen = -10;
    c.order = {kind, tx: 5, ty: 14, k: -1};
    tick(s, 5);
    assert.equal(c.order.kind, kind);
    assert.equal(c.abOn, undefined);
  }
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

// Clicking past a posted line cannot take a charge through it. A side
// approach, a ford, a broken line and ranged fire still reach the rear.
for (const dir of [-1, 1]) for (const variant of ['front', 'side', 'flanked', 'ford', 'shaken', 'ranged'] as const) {
  const s = arena(), line = company(s, 1, 'militia', 14), bow = company(s, 1, 'archers', 14 + dir);
  line.stance = bow.stance = 1;
  if (variant === 'ford') s.terrain[14 * s.w + 14] = T.FORD;
  if (variant === 'shaken') line.cohesion = 10;
  tick(s, Math.round(FORMATION.brace / DT) + 1);
  if (variant === 'flanked') {
    attack(s, company(s, 0, 'archers', 14 + 2 * dir), line);
    tick(s, CADENCE.archers.windup + 1);
    assert(battleState(s, line).braced && line.prevAtk);
  }
  const attacker = variant === 'side' ? company(s, 0, 'knights', 14 + dir, 17)
    : variant === 'flanked' ? company(s, 0, 'knights', 14 - dir)
    : variant === 'ranged' ? company(s, 0, 'archers', 14 - dir) : company(s, 0, 'knights', 14 - 3 * dir);
  attack(s, attacker, bow);
  tick(s);
  if (attacker.type === 'knights') {
    attacker.ab = undefined;
    assert.equal(useAbility(s, attacker), '');
  }
  const screened = variant === 'front', target = screened ? line : bow;
  for (let i = 0; i < 30 && !battleEvents(s).some(e => e.source === attacker.id); i++) {
    tick(s);
    if (screened) assert((attacker.x - line.x) * dir < 0, 'charge crossed a braced line');
    const lock = battleState(s, attacker).target;
    if (lock) assert.equal(lock.id, target.id, 'windup should show actual contact');
  }
  const hit = battleEvents(s).find(e => e.source === attacker.id);
  assert.equal(hit?.target, target.id, variant);
  assert.equal(hit?.result, screened ? 'block' : 'hit');
  assert.equal(attacker.order.id, bow.id, 'an interception must preserve the original order');
  if (screened) {
    close(bow.hp, bow.maxHp);
    orderCompany(s, line, {kind: 'move', tx: 14, ty: 10, k: -1});
    tick(s, CADENCE.knights.cycle + 2);
    assert.equal(battleState(s, attacker).target?.id, bow.id, 'the attack resumes when the line moves');
  }
}
for (const kind of ['move','amove','patrol','guard','hold'] as const) {
  const s = arena(), line = company(s, 1, 'militia', 14);
  line.stance = 1;
  tick(s, Math.round(FORMATION.brace / DT));
  const horse = company(s, 0, 'knights', 12);
  horse.stance = 2;
  orderGroup(s, [horse], kind, 17, 14, kind === 'patrol' ? {px:10,py:14} : {});
  tick(s, 12);
  assert(horse.x < line.x && horse.x > 12.5 && horse.tgt === undefined, kind + ' on Hold fire cannot bypass the line');
  orderCompany(s, horse, {kind: 'move', tx: 9, ty: 14, k: -1});
  tick(s, 15);
  assert(Math.abs(horse.x - 9.5) <= .3, 'a line must not obstruct disengagement');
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
  for(let i=0;i<60;i++) step(s);
  assert(s.companies.includes(foe) && foe.hp===foe.maxHp,'Passive combat must not skip the attack lesson');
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

// Direction, not selection order or distance to the target, determines
// which companies cover the vulnerable back rank.
for (const dir of [1,-1]) {
  const s=arena();
  const siege=company(s,0,'siege',14-3*dir,14);
  const spears=company(s,0,'militia',14-6*dir,14);
  const archers=company(s,0,'archers',14-5*dir,14);
  orderGroup(s,[siege,archers,spears],'amove',14,14);
  assert.equal(spears.order.tx,14+dir);
  assert.equal(archers.order.tx,14);
  assert.equal(siege.order.tx,14-dir);
}

for(const dir of [-1,1]) {
  const s=arena();
  const column=(['militia','archers','siege'] as const).map((type,i)=>company(s,0,type,14,14-(i+4)*dir));
  orderGroup(s,column,'move',14,14);
  assert.deepEqual(column.map(c=>c.order.ty),[14+dir,14,14-dir]);
}

// Two melee companies can be closer than their reach across a closed
// corner. Water stops contact, but the same duel on open land is valid.
for (const closed of [false,true]) {
  const s=arena();
  if (closed) for(let i=0;i<s.w;i++) s.terrain[i*s.w+i]=T.WATER;
  const a=company(s,0,'militia',13),b=company(s,1,'militia',14,13);
  Object.assign(a,{stance:1,x:13.65,y:14.35});
  Object.assign(b,{stance:1,x:14.35,y:13.65});
  tick(s,12);
  assert.equal(a.hp===a.maxHp,closed);
  assert.equal(b.hp===b.maxHp,closed);
}

// Passing troops must not push a stationary rank across a terrain boundary.
{
  const s=arena();
  const a=company(s,0,'militia',14,14), b=company(s,0,'archers',13,14);
  a.x=14.01;
  b.x=14.21;
  step(s);
  assert.equal(Math.floor(a.x),14);
}

// A slow formation must be able to swap ranks without cancelling a
// marching company's entire stride against its neighbour each tick.
for (const ranks of ['AMS','ASM','SAM','SMA','MAS','MSA']) {
  const types:Record<string,UType>={A:'archers',M:'militia',S:'siege'};
  for(let distance=4;distance<=9;distance++){
    const s=arena();
    const army=[...ranks].map((r,i)=>company(s,0,types[r],14-distance+i));
    for(const c of army)c.stance=1;
    orderGroup(s,army,'move',14,14);
    for(let i=0;i<150&&army.some(c=>c.order.kind==='move');i++)step(s);
    assert(army.every(c=>c.order.kind==='hold'),`${ranks} failed to settle after ${distance} tiles`);
    assert.deepEqual(army.map(c=>Math.floor(c.x)),[...ranks].map(r=>r==='S'?13:r==='M'?15:14));
  }
}
console.log('All 36 rank crossing and arrival checks passed.');

// An archer across a river cannot pin an advancing line. An explicit
// long pursuit remains possible, and archers can shoot across the channel.
for (const ford of [-1,6]) {
  const s=arena();
  for(let y=0;y<s.h;y++) s.terrain[y*s.w+14] = y===ford ? T.FORD : T.WATER;
  const c=company(s,0,'militia',13);
  c.stance=0;
  const foe=company(s,1,'archers',15);
  orderGroup(s,[c],'amove',13,20);
  tick(s,65);
  assert.equal(c.order.kind,'hold');
  assert.equal(Math.floor(c.y),20);
  assert.equal(foe.hp,foe.maxHp);
  const bow=company(s,0,'archers',13);
  bow.stance=0;
  orderGroup(s,[bow],'amove',13,20);
  tick(s,14);
  assert(foe.hp < foe.maxHp, 'an archer already in range can still fire');
}
{
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  s.companies=[]; s.camps=[]; s.time=20; s.tick=100;
  for(const k of s.kingdoms){k.ai.next=1e9;k.autoAb=false}
  declareWar(s,0,1);
  const c=company(s,0,'militia',16,18);c.stance=0;
  const foe=company(s,1,'militia',13,20);foe.stance=1;
  orderGroup(s,[c],'amove',18,15);
  tick(s,30);
  assert.equal(c.order.kind,'hold');
  assert.deepEqual([Math.floor(c.x),Math.floor(c.y)],[18,15]);
}
console.log('Advance passed isolated banks, a distant ford and generated map 4242.');
