import assert from 'node:assert/strict';
import { looksLikeSave } from '../src/sim/checkpoint';
import { DT, T, TACT, U } from '../src/sim/data';
import { fieldLabel, issueFieldOrder, tickFieldOrder, validFieldOrder } from '../src/sim/general-orders';
import { callGuard, commandOrder, GENERAL, generals, setGeneralControl } from '../src/sim/generals';
import { newGame, placeBuilding, reveal, step, type Company, type State } from '../src/sim/sim';

function field() {
  const s = newGame({seed: 4242, difficulty: 1, size: 'small', tutorial: false});
  s.companies = [];
  s.camps = [];
  s.terrain.fill(T.GRASS);
  for (const k of s.kingdoms) k.ai.next = 1e9;
  const [g, rival] = generals(s);
  g.x = 12.5; g.y = 12.5;
  rival.x = 23.5; rival.y = 23.5;
  return {s, g, rival};
}

function company(s: State, owner: number, x: number, y = 12) {
  const hp = U.militia.hp;
  const c: Company = {id: s.nextId++, type: 'militia', owner, x: x + .5, y: y + .5, hp, maxHp: hp,
    path: [], repath: 0, fight: 0, order: {kind: 'hold', tx: x, ty: y, k: -1}};
  s.companies.push(c);
  return c;
}

// Isolate the general's decisions from rival AI and the other units' movement.
function tick(s: State, count = 1) {
  for (let n = 0; n < count; n++) {
    s.tick++;
    s.time += DT;
    tickFieldOrder(s, generals(s)[0]);
    if (s.tick % 5 === 0) reveal(s);
  }
}

// Full simulation, including a guard and a checkpoint in the middle of a march.
{
  const {s, g} = field();
  const guard = company(s, 0, 11);
  assert.equal(callGuard(s, 0), '');
  assert.equal(issueFieldOrder(s, 0, 'move', 17, 12), '');
  step(s);
  assert(g.x > 12.5 && g.x <= 12.5 + GENERAL.speed * DT);
  assert.equal(fieldLabel(g), 'Moving');
  assert.deepEqual(g.guards, [guard.id]);
  const copy: State = JSON.parse(JSON.stringify(s));
  assert(looksLikeSave(copy));
  for (let i = 0; i < 25; i++) { step(s); step(copy); }
  assert.deepEqual(g, generals(copy)[0]);
  assert.deepEqual([g.x, g.y, g.order, g.field], [17.5, 12.5, 'hold', undefined]);
  assert.equal(guard.order.kind, 'guard');
  assert(Math.abs(guard.order.tx - 17) <= 1);
}

// A ford, woods, friendly walls and buildings form the only route through town.
{
  const {s, g} = field();
  s.terrain.fill(T.WATER);
  const row = 12 * s.w;
  s.terrain.fill(T.GRASS, row + 12, row + 19);
  s.terrain[row + 12] = T.FOREST;
  s.terrain[row + 14] = T.FORD;
  placeBuilding(s, s.kingdoms[0], 'wall', 15, 12, true);
  placeBuilding(s, s.kingdoms[0], 'cottage', 16, 12, true);
  placeBuilding(s, s.kingdoms[1], 'farm', 17, 12, true);
  placeBuilding(s, s.kingdoms[1], 'wall', 18, 12, true);
  assert.equal(issueFieldOrder(s, 0, 'move', 17, 12), '');
  assert(issueFieldOrder(s, 0, 'move', 18, 12));
  assert(issueFieldOrder(s, 0, 'move', 12, 13));
  assert(issueFieldOrder(s, 0, 'move', s.w, -1));
  assert(issueFieldOrder(s, 0, 'move', 12.2, 12));
  assert.equal(g.field?.x, 17, 'rejected orders preserve the existing march');
  tick(s);
  assert(Math.abs(g.x - (12.5 + GENERAL.speed * DT * TACT.forestSlow)) < 1e-7);
  tick(s, 30);
  assert.deepEqual([g.x, g.y], [17.5, 12.5]);
}

// Replan around new foreign walls. A diagonal must not slip between a wall and a river.
{
  const {s, g} = field();
  assert.equal(issueFieldOrder(s, 0, 'move', 15, 12), '');
  placeBuilding(s, s.kingdoms[1], 'wall', 13, 12, true);
  for (let i = 0; i < 30; i++) {
    tick(s);
    assert(!(Math.floor(g.x) === 13 && Math.floor(g.y) === 12));
  }
  assert.deepEqual([g.x, g.y], [15.5, 12.5]);
  s.terrain.fill(T.WATER);
  for (const [x, y] of [[15, 12], [14, 11], [14, 12]]) s.terrain[y * s.w + x] = T.GRASS;
  placeBuilding(s, s.kingdoms[1], 'wall', 14, 12, true);
  assert(issueFieldOrder(s, 0, 'move', 14, 11));
}

// Explore a connected frontier, skipping islands and previously charted plots.
{
  const {s, g} = field();
  s.explored.fill(1);
  for (const [x, y] of [[18, 12], [4, 12], [22, 22]]) s.explored[y * s.w + x] = 0;
  for (let y = 21; y <= 23; y++) s.terrain.fill(T.WATER, y * s.w + 21, y * s.w + 24);
  s.terrain[22 * s.w + 22] = T.GRASS;
  assert.equal(issueFieldOrder(s, 0, 'explore', -1, -1), '');
  assert(validFieldOrder(s, g.field));
  tick(s, 110);
  assert(s.explored[12 * s.w + 18] && s.explored[12 * s.w + 4]);
  assert.equal(g.field, undefined);
  assert(issueFieldOrder(s, 0, 'explore', -1, -1));
  assert.equal(issueFieldOrder(s, 0, 'explore', 10, 12), '');
  tick(s, 40);
  assert.deepEqual([g.x, g.y], [10.5, 12.5]);
  assert.equal(issueFieldOrder(s, 0, 'explore', 11, 12), '');
  company(s, -1, 11);
  tick(s);
  assert.equal(g.field, undefined);
  assert.equal(g.x, 10.5);
}

// A tap on a visible enemy follows it and spends the existing strike cooldown.
{
  const {s, g} = field();
  s.war[0][1] = 1;
  const foe = company(s, 1, 15);
  assert.equal(issueFieldOrder(s, 0, 'move', 15, 12), '');
  assert.equal(g.field?.target?.id, foe.id);
  foe.x = 16.5;
  tick(s);
  assert.equal(g.field?.x, 16);
  tick(s, 9);
  assert(foe.hp < foe.maxHp);
  const hp = foe.hp;
  tick(s);
  assert.equal(foe.hp, hp);
  s.war[0][1] = 0;
  tick(s, 12);
  assert.equal(foe.hp, hp);
  assert(!g.field);
  assert(issueFieldOrder(s, 0, 'attack', 16, 12));
}

// Crowded combat still honors the individual tapped in a shared tile.
{
  const {s, g, rival} = field();
  s.war[0][1] = 1;
  rival.x = 15.5; rival.y = 12.5;
  const unit = company(s, 1, 15);
  const pick = {type:'company' as const, id:unit.id};
  assert.equal(issueFieldOrder(s, 0, 'move', 15, 12, pick), '');
  assert.deepEqual(g.field?.target, pick);
  assert.equal(issueFieldOrder(s, 0, 'move', 15, 12, {type:'general', id:1}), '');
  assert.deepEqual(g.field?.target, {type:'general', id:1});
}

// A rival general can be singled out. Lose sight and visit only the last seen tile.
{
  const {s, g, rival} = field();
  s.war[0][1] = 1;
  s.explored.fill(1);
  rival.x = 15.5; rival.y = 12.5;
  assert.equal(issueFieldOrder(s, 0, 'attack', 15, 12), '');
  assert(validFieldOrder(s, g.field));
  tick(s, 6);
  assert(rival.hp < rival.maxHp);
  rival.x = 21.5;
  tick(s);
  assert.deepEqual(g.field, {kind: 'move', x: 15, y: 12});
  tick(s, 10);
  assert.equal(g.x, 15.5);
  assert.equal(issueFieldOrder(s, 0, 'move', 21, 12), '');
  assert.deepEqual(g.field, {kind: 'move', x: 21, y: 12});
}

// Move ignores passing hostiles. Attack move fights them and resumes its route.
for (const mode of ['move', 'attack'] as const) {
  const {s, g} = field();
  const neutral = company(s, 1, 13);
  const foe = company(s, -1, 14);
  foe.hp = 1;
  assert.equal(issueFieldOrder(s, 0, mode, 18, 12), '');
  tick(s, 35);
  assert.equal(neutral.hp, neutral.maxHp);
  assert.equal(foe.hp <= 0, mode === 'attack');
  assert.deepEqual([g.x, g.y, g.order, g.field], [18.5, 12.5, 'hold', undefined]);
}

// Do not stall an attack move trying to reach a visible unit on the opposite bank.
{
  const {s, g} = field();
  for (let y = 0; y < s.h; y++) s.terrain[y * s.w + 13] = T.WATER;
  const foe = company(s, -1, 14);
  assert(issueFieldOrder(s, 0, 'attack', 14, 12));
  assert.equal(issueFieldOrder(s, 0, 'attack', 12, 19), '');
  tick(s, 35);
  assert.equal(foe.hp, foe.maxHp);
  assert.deepEqual([g.x, g.y, g.field], [12.5, 19.5, undefined]);
}

// A visible contact reported by a friendly company is a valid target. A saved
// sighting alone is not enough to keep the pursuit alive after the scout leaves.
{
  const {s, g} = field();
  const scout = company(s, 0, 19);
  company(s, -1, 21);
  reveal(s);
  assert.equal(issueFieldOrder(s, 0, 'attack', 21, 12), '');
  assert(g.field?.target);
  scout.x = 10.5;
  tick(s);
  assert.deepEqual(g.field, {kind: 'move', x: 21, y: 12});
}

{
  const {s, g} = field();
  const q = {kind: 'move', x: 14, y: 11};
  assert(validFieldOrder(s, q));
  for (const bad of [null, {}, {...q, kind: 'madeup'}, {...q, x: .5}, {...q, y: s.h}, {...q, auto: true},
    {...q, target: {type: 'general', id: 1}}, {...q, kind: 'attack', target: {type: 'company', id: s.nextId}},
    {...q, kind: 'attack', target: {type: 'general', id: -1}}]) assert(!validFieldOrder(s, bad));
  assert.equal(issueFieldOrder(s, 0, 'move', 14, 11), '');
  assert.equal(commandOrder(s, 0, 'hold'), '');
  assert(!g.field && !g.path.length);
  setGeneralControl(s, 0, {dx: 0, dy: 0, yaw: 0});
  assert(issueFieldOrder(s, 0, 'move', 14, 11));
  setGeneralControl(s, 0, null);
  g.hp = 0;
  assert(issueFieldOrder(s, 0, 'move', 14, 11));
}

console.log('General map orders passed movement, exploration, pursuit, fog, diplomacy, escorts and save checks.');
