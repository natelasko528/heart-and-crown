import assert from 'node:assert/strict';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { DT, OUTLAW, T, U } from '../src/sim/data';
import { beginDuel } from '../src/sim/duel';
import { fieldLabel, issueFieldOrder, validFieldOrder } from '../src/sim/general-orders';
import { commandOrder, directContact, GENERAL, generals, rallyGeneral, rallyTrainingEarned, setGeneralControl,
  strikeGeneral, strikeTarget, tickGenerals, trainRally } from '../src/sim/generals';
import { appointOfficer } from '../src/sim/officers';
import { hurtCamp, newGame, placeBuilding, step, type Company, type State } from '../src/sim/sim';

function field(x = 13) {
  const s = newGame({seed: 4242, size: 'small', difficulty: 1, tutorial: false});
  s.companies = [];
  s.terrain.fill(T.GRASS);
  s.explored.fill(0);
  for (const k of s.kingdoms) k.ai.next = 1e9;
  const [g] = generals(s);
  g.x = 12.5; g.y = 12.5; g.yaw = Math.PI / 2;
  const cp = s.camps!.find(c => c.kind === 'camp')!;
  cp.x = x; cp.y = 12; cp.next = 1e9;
  s.camps = [cp];
  const target = {type: 'camp' as const, id: cp.id};
  const attack = () => issueFieldOrder(s, 0, 'attack', cp.x, cp.y, target);
  const control = () => setGeneralControl(s, 0, {dx: 0, dy: 0, yaw: g.yaw});
  return {s, g, cp, target, attack, control, k: s.kingdoms[0]};
}

function guard(s: State) {
  const [cp] = s.camps!;
  const unit: Company = {id: s.nextId++, owner: -1, type: 'bandits', x: cp.x + .5, y: cp.y + .5,
    hp: GENERAL.strikeDamage, maxHp: U.bandits.hp, path: [], fight: 0, repath: 0, camp: cp.id,
    order: {kind: 'hold', tx: cp.x, ty: cp.y, k: -1}};
  s.companies.push(unit);
  return unit;
}

// Advance only leaders for exact cooldown and resource accounting.
function tick(s: State, n = 1) {
  for (let i = 0; i < n; i++) {
    s.tick++; s.time += DT;
    tickGenerals(s);
  }
}
const copy = (s: State): State => JSON.parse(JSON.stringify(s));

// Real world updates, full health and a naturally posted guard. Include a
// camp that has already waited out its first reinforcement timer.
for (const established of [false, true]) {
  const {s, cp, g, target, attack, k} = field(18);
  for (let n = 0; n < (established ? OUTLAW.garrisonEvery + 2 : 1) / DT; n++) step(s);
  const sentry = s.companies.find(c => c.camp === cp.id)!;
  assert.equal(sentry.hp, U.bandits.hp);
  s.explored[cp.y * s.w + cp.x] = 1;
  assert.equal(attack(), '');
  assert.equal(fieldLabel(g), 'Attacking camp');
  assert.equal(cp.hp, OUTLAW.campHp);
  for (let i = 0; i < 250 && cp.hp === cp.maxHp; i++) step(s);
  assert(!s.companies.includes(sentry));
  assert(g.hp > 0 && cp.hp > 0 && cp.hp < cp.maxHp);
  assert.deepEqual(g.field?.target, target);
  const saved = copy(s);
  assert(looksLikeSave(saved) && canResume(saved));
  for (let n = 0; n < 300 && g.field; n++) { step(s); step(saved); }
  assert.deepEqual([g.order, g.field, g.path, cp.hp, k.stats.camps], ['hold', undefined, [], 0, 1]);
  assert(g.hp > 0 && !s.camps!.length);
  assert.deepEqual(generals(saved)[0], g);
  assert.deepEqual(saved.camps, s.camps);
  assert.equal(saved.kingdoms[0].stats.camps, 1);
  assert(looksLikeSave(saved));
}

// Blind moves are ordinary moves, including after the target enters sight.
// A scout's prior discovery permits a deliberate order from outside sight.
{
  const {s, cp, g, attack, target} = field(21);
  assert.equal(issueFieldOrder(s, 0, 'move', cp.x, cp.y), '');
  assert(attack());
  assert.deepEqual(g.field, {kind: 'move', x: cp.x, y: cp.y});
  tick(s, 60);
  assert.deepEqual([g.field, cp.hp], [undefined, cp.maxHp]);
  g.x = 12.5;
  s.explored[cp.y * s.w + cp.x] = 1;
  assert.equal(issueFieldOrder(s, 0, 'move', cp.x, cp.y), '');
  assert.deepEqual(g.field?.target, target);
  assert(validFieldOrder(s, g.field) && looksLikeSave(s));
  const order = g.field!;
  for (const bad of [{...order, kind: 'move'}, {...order, x: cp.x - 1},
    ...[0, -1, cp.id + .1, s.nextId, s.kingdoms[0].keepId].map(id => ({...order, target: {type: 'camp', id}}))]) {
    assert(!validFieldOrder(s, bad));
  }
  for (const invalid of ['missing', 'dead', 'ruin']) {
    const stale = copy(s), [old] = stale.camps!;
    if (invalid === 'missing') stale.camps = [];
    if (invalid === 'dead') old.hp = 0;
    if (invalid === 'ruin') old.kind = 'ruin';
    assert(!looksLikeSave(stale));
    tick(stale);
    assert(!generals(stale)[0].field && !old.dmgBy);
  }
  hurtCamp(s, cp, cp.hp, 1);
  assert(!g.field && !g.path.length && looksLikeSave(s));
}

// A specific unit can still be picked on a shared tile. A camp order
// survives the guard and respects Hold, direct control and strike recovery.
{
  const {s, cp, g, attack, target, control} = field();
  const sentry = guard(s), pick = {type: 'company' as const, id: sentry.id};
  assert.equal(issueFieldOrder(s, 0, 'move', cp.x, cp.y, pick), '');
  assert.deepEqual(g.field?.target, pick);
  assert.equal(issueFieldOrder(s, 0, 'move', cp.x, cp.y), '');
  assert.deepEqual(g.field?.target, target);
  assert.equal(attack(), '');
  tick(s);
  assert(sentry.hp <= 0 && cp.hp === cp.maxHp);
  assert.deepEqual(g.field?.target, target);
  tick(s, GENERAL.strikeCooldown / DT - 1);
  assert.equal(cp.hp, cp.maxHp);
  tick(s);
  const hp = cp.maxHp - GENERAL.campDamage;
  assert.equal(cp.hp, hp);
  assert.equal(commandOrder(s, 0, 'hold'), '');
  tick(s, 15);
  assert.equal(cp.hp, hp);
  assert.equal(attack(), '');
  control();
  assert(!g.field && attack());
  setGeneralControl(s, 0, null);
  tick(s, 15);
  assert.equal(cp.hp, hp);
}

// Attack move clears a nearby camp and resumes. It never crosses a river
// to do so, and a normal move has no incidental fights.
for (const mode of ['attack', 'move', 'river'] as const) {
  const {s, cp, g, attack} = field(14);
  cp.hp = 1;
  if (mode === 'river') {
    for (let y = 0; y < s.h; y++) s.terrain[y * s.w + 13] = T.WATER;
    assert(attack());
  }
  assert.equal(issueFieldOrder(s, 0, mode === 'move' ? 'move' : 'attack', 12, 18), '');
  tick(s, 45);
  assert.deepEqual([g.x, g.y, g.field], [12.5, 18.5, undefined]);
  assert.equal(cp.hp, mode === 'attack' ? 0 : 1);
}

// First person uses the camp's centre, honors the guard, resolves once
// on contact and pays the hoard and active bounty exactly once.
{
  const {s, cp, g, k, control} = field();
  const sentry = guard(s);
  cp.hp = 2;
  s.bounty = {camp: cp.id, until: 10, gold: OUTLAW.bountyGold};
  const {gold, food} = k.res;
  control();
  const d = beginDuel(s, g), hit = (power: number) => directContact(s, g, power);
  assert.equal(strikeTarget(s, g), sentry);
  assert(d.start(0) && d.resolve(d.stroke.impact, hit));
  assert.equal(d.hit?.company, sentry.id);
  assert.equal(cp.hp, 2);
  assert(d.start(d.ready));
  assert(!d.resolve(d.started + d.stroke.impact - .01, hit));
  assert(d.resolve(d.started + d.stroke.impact, hit));
  assert.deepEqual(d.hit, {x: cp.x + .5, y: cp.y + .5, company: undefined, camp: cp.id, damage: 2, down: true, blocked: false});
  assert(!d.resolve(d.ready, hit) && !strikeTarget(s, g) && !hit(1));
  hurtCamp(s, cp, 100, 0);
  assert.equal(k.res.gold, gold + OUTLAW.campLoot.gold! + OUTLAW.bountyGold);
  assert.equal(k.res.food, food + OUTLAW.campLoot.food!);
  assert.deepEqual([s.bounty, k.stats.camps, k.stats.razed, s.rubble.length], [null, 1, 1, 1]);
  assert(s.campAt! >= s.time + OUTLAW.respawn);
}

// The final blow does not steal the bounty or camp credit from the realm
// that dealt more damage. Excess damage cannot inflate a general's share.
{
  const {s, cp, k, attack} = field();
  cp.hp = 100;
  s.bounty = {camp: cp.id, until: 10, gold: OUTLAW.bountyGold};
  const before = k.res.gold;
  hurtCamp(s, cp, 90, 1);
  assert.equal(attack(), '');
  tick(s);
  assert.equal(k.res.gold, before + Math.round(OUTLAW.campLoot.gold! * .1));
  assert.deepEqual([cp.dmgBy, k.stats.camps ?? 0, s.kingdoms[1].stats.camps, s.bounty], [{0: 10, 1: 90}, 0, 1, null]);
  assert(!rallyTrainingEarned(s) && trainRally(s, 'courage'));
}

// The first credited camp earns one persistent bonus for the command post.
// Old saves and an earned but unchosen bonus both retain the ordinary Rally.
{
  const {s, cp, g} = field();
  const ally: Company = {id: s.nextId++, owner: 0, type: 'militia', x: g.x, y: g.y,
    hp: U.militia.hp, maxHp: U.militia.hp, path: [], fight: 0, repath: 0, mor: 20, cohesion: 20,
    order: {kind: 'hold', tx: 12, ty: 12, k: -1}};
  const far = {...ally, id: s.nextId++, x: g.x + GENERAL.rallyRadius + .1};
  const other = {...ally, id: s.nextId++, owner: 1};
  s.companies.push(ally, far, other);
  const ordinary = (world: State) => {
    const old = copy(world), [c] = old.companies;
    assert(looksLikeSave(old));
    assert.equal(rallyGeneral(old, 0), '');
    assert.deepEqual([c.mor, c.cohesion], [50, 40]);
  };
  assert(trainRally(s, 'courage'));
  ordinary(s);
  hurtCamp(s, cp, cp.hp, 0);
  assert(rallyTrainingEarned(s));
  ordinary(s);
  assert(trainRally(s, 'constructor'));
  assert.equal(trainRally(s, 'courage'), '');
  assert.equal(rallyGeneral(s, 0), '');
  assert.deepEqual([ally.mor, ally.cohesion, far.mor, other.mor], [60, 40, 20, 20]);
  assert.equal(appointOfficer(s, 'edith'), '');
  assert.equal(g.rallyTraining, 'courage');
  assert(trainRally(s, 'discipline'));
  const saved = copy(s), [leader] = generals(saved), [company] = saved.companies;
  assert(looksLikeSave(saved) && canResume(saved));
  assert.equal(leader.rallyTraining, 'courage');
  assert.equal(leader.readyAt, GENERAL.rallyCooldown);
  saved.time = leader.readyAt - DT;
  assert(trainRally(saved, 'discipline'));
  saved.time = leader.readyAt;
  assert.equal(trainRally(saved, 'discipline'), '');
  assert.equal(rallyGeneral(saved, 0), '');
  assert.deepEqual([company.mor, company.cohesion], [90, 70]);
  for (const value of [null, {}, 'invalid', 1]) {
    const malformed = copy(s);
    Object.assign(generals(malformed)[0], {rallyTraining: value});
    assert(!looksLikeSave(malformed));
  }
  const unearned = copy(s);
  delete unearned.kingdoms[0].stats.camps;
  assert(!looksLikeSave(unearned));
  generals(s)[1].rallyTraining = 'discipline';
  s.kingdoms[1].stats.camps = 1;
  assert(!looksLikeSave(s));
}

// Recheck aim, terrain, life and membership on the impact frame. A ruin
// has its own collection rules and must never take damage, even on the map.
for (const reason of ['turn', 'range', 'river', 'walls', 'dead', 'gone', 'ruin', 'exit', 'down']) {
  const {s, cp, g, control, attack} = field();
  control();
  const d = beginDuel(s, g);
  assert(strikeTarget(s, g) && d.start(0));
  if (reason === 'turn') g.yaw = -Math.PI / 2;
  if (reason === 'range') g.x = cp.x + .5 - GENERAL.strikeRange - .01;
  if (reason === 'dead') cp.hp = 0;
  if (reason === 'gone') s.camps = [];
  if (reason === 'ruin') cp.kind = 'ruin';
  if (reason === 'exit') setGeneralControl(s, 0, null);
  if (reason === 'down') g.hp = 0;
  if (reason === 'walls' || reason === 'river') {
    g.x = 12.9; g.y = 13.1; g.yaw = Math.PI / 4;
    if (reason === 'river') s.terrain[13 * s.w + 13] = T.WATER;
    else {
      placeBuilding(s, s.kingdoms[1], 'wall', 13, 13, true);
      placeBuilding(s, s.kingdoms[1], 'wall', 12, 12, true);
    }
  }
  assert(d.resolve(1, power => directContact(s, g, power)));
  assert(!d.hit && !cp.dmgBy, reason);
  if (reason === 'ruin') {
    setGeneralControl(s, 0, null);
    assert(attack() && strikeGeneral(s, 0));
    assert.equal(issueFieldOrder(s, 0, 'attack', cp.x, cp.y), '');
    tick(s, 30);
    assert(!g.field && !cp.dmgBy && cp.hp === cp.maxHp);
  }
}

console.log('General camp orders, guards, first-person contact, fog, terrain, saves, loot, bounty and Rally training passed.');
