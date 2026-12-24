import { swear } from '../src/sim/honors';
// Run with npx tsx scripts/navy-check.ts
import assert from 'node:assert/strict';
import { DT, T, U } from '../src/sim/data';
import { looksLikeSave, canResume } from '../src/sim/checkpoint';
import { armyInfo, armyRoster, companiesOf, computeRates, orderCompany, strength, trainCompany, canPlace, declareWar, demolish, isDone, makePeace, newGame, placeBuilding, step,
  type Building, type Company, type State } from '../src/sim/sim';
import { embark, nearestPassenger, possibleLandings, landTroops, landingWhy, isWater, launchWhy, orderShip, queueShip, SHIPS, shipCapacity, shipCount,
  tickNavy, tradeForecast, tradeRoute, waterRoute, type ShipType } from '../src/sim/navy';

const Y = 14;
function arena() {
  const s = newGame({seed: 4242, size: 'small', difficulty: 1, tutorial: false});
  s.companies = [];
  s.camps = [];
  s.terrain.fill(T.GRASS);
  s.explored.fill(1);
  for (const k of s.kingdoms) { k.ai.next = 1e9; k.autoAb = false; k.res.timber = 500; k.res.gold = 250; }
  for (let x = 6; x <= 20; x++) s.terrain[Y * s.w + x] = x === 8 ? T.FORD : T.WATER;
  return s;
}
function port(s: State, x = 6, owner = 0) {
  assert.equal(s.bAt[Y * s.w + x], 0);
  return placeBuilding(s, s.kingdoms[owner], 'harbor', x, Y, true)!;
}
function tick(s: State, n = 1) {
  for (let i = 0; i < n; i++) { s.tick++; s.time += DT; tickNavy(s); }
}
function launch(s: State, dock: Building, type: ShipType) {
  assert.equal(queueShip(s, dock, type), '');
  tick(s, SHIPS[type].time / DT);
  const v = s.ships?.find(v => v.home === dock.id && v.type === type);
  assert(v);
  return v;
}

// Exercise the real step, including an older save without any naval fields.
{
  const s = arena();
  delete s.ships;
  step(s);
  assert.equal(s.ships, undefined);
  const b = port(s), k = s.kingdoms[0];
  b.prog = .5;
  assert(launchWhy(s, b, 'cutter'));
  b.prog = 1;
  k.res.timber = 44;
  assert(queueShip(s, b, 'cutter'));
  k.res.timber = 100;
  const gold = k.res.gold;
  assert.equal(queueShip(s, b, 'cutter'), '');
  assert(queueShip(s, b, 'barge'));
  assert.equal(k.res.timber, 55);
  assert.equal(k.res.gold, gold - 20);
  for (let i = 0; i < SHIPS.cutter.time / DT - 1; i++) step(s);
  assert.equal(shipCount(s, b), 0);
  step(s);
  assert.equal(shipCount(s, b), 1);
  assert.equal(b.launch, undefined);
  k.res.timber = 100;
  launch(s, b, 'barge');
  assert.equal(shipCount(s, b), shipCapacity(s, b));
  assert(queueShip(s, b, 'cutter'));
  assert.equal(s.companies.length, 0);
}

// Fog, dry banks, occupied docks, disconnected pools and cardinal fords.
{
  const s = arena(), b = port(s);
  s.explored[Y * s.w + 8] = 0;
  assert.equal(waterRoute(s, b, 9, Y), null);
  assert(launchWhy(s, b, 'barge'));
  s.explored[Y * s.w + 8] = 1;
  port(s, 9);
  s.terrain[(Y + 1) * s.w + 21] = T.WATER;
  assert.equal(waterRoute(s, b, 21, Y + 1), null);
  assert.equal(waterRoute(s, b, -1, Y), null);
  assert.deepEqual(waterRoute(s, b, 10, Y), [7, 8, 9, 10].map(x => Y * s.w + x));
  const v = launch(s, b, 'cutter');
  assert.equal(v.order.kind, 'patrol');
  assert.equal(orderShip(s, v, 'patrol', 10, Y), '');
  const prev = JSON.stringify(v);
  assert(orderShip(s, v, 'move', 9, Y + 1));
  assert(orderShip(s, v, 'trade', 10, Y));
  assert.equal(JSON.stringify(v), prev);
  let east = false, west = false;
  for (let i = 0; i < 40; i++) {
    tick(s);
    assert(isWater(s, v.x, v.y));
    if (v.x >= 10.45) east = true;
    if (east && v.x <= 6.55) west = true;
  }
  assert(east && west);
  assert.equal(orderShip(s, v, 'hold'), '');
  const x = v.x;
  tick(s, 10);
  assert.equal(v.x, x);
  assert.equal(orderShip(s, v, 'return'), '');
  tick(s, 20);
  assert.equal(v.x, 6.5);
  assert.equal(v.order.kind, 'hold');
}

// A trade run must go out and back in full. Saving in transit, changing
// orders and attempting a short trip cannot mint gold at the destination.
{
  const s = arena(), b = port(s), v = launch(s, b, 'barge');
  const res = s.kingdoms[0].res, gold = res.gold;
  assert.equal(v.order.kind, 'trade');
  assert(orderShip(s, v, 'trade', 8, Y));
  assert.equal(orderShip(s, v, 'trade', 12, Y), '');
  const forecast = tradeForecast(s, v);
  assert.ok(forecast > 0 && forecast <= 6);
  for (let i = 0; i < 80 && !v.cargo; i++) tick(s);
  assert.equal(res.gold, gold);
  assert(v.cargo > 0);
  const value = v.cargo;
  assert.equal(value, forecast);
  assert.equal(tradeForecast(s, v), value);
  const copy: State = JSON.parse(JSON.stringify(s));
  tick(s, 30);
  tick(copy, 30);
  assert.equal(res.gold, gold + value);
  assert.equal(JSON.stringify(s), JSON.stringify(copy));
  for (let i = 0; i < 80 && !v.cargo; i++) tick(s);
  assert(v.cargo > 0);
  const second = v.cargo;
  for (let i = 0; i < 30; i++) { assert.equal(orderShip(s, v, 'trade', 13, Y), ''); tick(s); }
  assert.equal(res.gold, gold + value + second, 'Retargeting must deliver the existing load exactly once');
  assert.equal(orderShip(s, v, 'hold'), '');
  tick(s, 80);
  assert.equal(res.gold, gold + value + second);
}

// Recalling a loaded barge must deliver exactly once. Repeating the order
// during transit and after docking cannot multiply or erase the proceeds.
{
  const s = arena(), b = port(s), v = launch(s, b, 'barge');
  const res = s.kingdoms[0].res, gold = res.gold;
  assert.equal(orderShip(s, v, 'return'), '');
  tick(s, 40);
  assert.equal(res.gold, gold);
  assert.equal(orderShip(s, v, 'trade', 12, Y), '');
  for (let i = 0; i < 70 && !v.cargo; i++) tick(s);
  const cargo = v.cargo;
  assert.equal(cargo, 2);
  assert.equal(orderShip(s, v, 'return'), '');
  assert.equal(v.cargo, cargo);
  assert.equal(res.gold, gold);
  const copy: State = JSON.parse(JSON.stringify(s));
  for (let i = 0; i < 80; i++) {
    assert.equal(orderShip(s, v, 'return'), '');
    tick(s);
    if (v.x !== b.x + .5) assert.equal(res.gold, gold);
    tick(copy);
  }
  assert.equal(v.order.kind, 'hold');
  assert.equal(v.cargo, 0);
  assert.equal(v.earned, cargo);
  assert.equal(res.gold, gold + cargo);
  assert.equal(copy.kingdoms[0].res.gold, res.gold);
}

// Start from unmodified generated terrain, pay for a harbor and compare
// two otherwise identical economies with one trading and one idle ship.
{
  const s = newGame({seed: 1739, size: 'medium', difficulty: 1, tutorial: false});
  const k = s.kingdoms[0];
  const i = s.terrain.findIndex((t, i) => t === T.WATER && !canPlace(s, k, 'harbor', i % s.w, Math.floor(i / s.w)));
  assert(i >= 0);
  const b = placeBuilding(s, k, 'harbor', i % s.w, Math.floor(i / s.w));
  assert(b);
  for (let i = 0; i < 200 && !isDone(b); i++) step(s);
  assert.equal(queueShip(s, b, 'barge'), '');
  for (let i = 0; i < 100 && !shipCount(s, b); i++) step(s);
  const v = s.ships?.find(v => v.home === b.id);
  assert(v);
  const idle = structuredClone(s);
  assert.equal(orderShip(idle, idle.ships![0], 'hold'), '');
  for (let i = 0; i < 60 / DT; i++) {
    step(s);
    step(idle);
    assert(isWater(s, v.x, v.y));
  }
  assert(v.earned && v.earned > 0 && v.earned <= 12);
  assert(Math.abs(k.res.gold - idle.kingdoms[0].res.gold - v.earned) < 1e-6);
}

// An isolated rival harbor can see three steps. Neither the human's
// complete chart nor the new cutter's sight may extend its first order.
for (const type of ['cutter', 'barge'] as const) {
  const s = arena(), b = port(s, 6, 1);
  assert.equal(tradeRoute(s, b).steps, 3);
  assert.equal(waterRoute(s, b, 10, Y), null);
  const v = launch(s, b, type);
  assert.equal(v.order.tx, 9);
  assert.deepEqual(v.path, [7, 8, 9].map(x => Y * s.w + x));
}

// A scout can open a longer run. Its departure must not strand the
// barge or cancel subsequent deliveries, even across a reload.
{
  const s = arena(), b = port(s, 6, 1), k = s.kingdoms[1];
  s.explored.fill(0);
  const scout = company(s, 10, Y - 1);
  scout.owner = k.id;
  k.res.timber = SHIPS.barge.cost.timber!;
  const v = launch(s, b, 'barge');
  assert.equal(v.order.tx, 12);
  scout.x = 4.5;
  assert.equal(tradeRoute(s, b).steps, 3);
  assert.equal(tradeForecast(s, v), 2);
  const copy: State = JSON.parse(JSON.stringify(s));
  const roundTrip = 2 * Math.ceil(6 / (SHIPS.barge.speed * DT));
  tick(copy, 2 * roundTrip - 1);
  assert.equal(copy.ships![0].earned, 4);
  assert.equal(copy.kingdoms[1].res.gold, k.res.gold + 4);
  assert(!copy.explored.some(Boolean));
}

// Rival ports respect reserves, train a mixed fleet and operate without
// consulting or modifying the human player's chart.
{
  const s = arena(), b = port(s, 16, 1), k = s.kingdoms[1];
  s.explored.fill(0);
  k.res.gold = 49;
  tick(s, 180);
  assert.equal(shipCount(s, b), 0);
  k.res.gold = 200;
  tick(s, 300);
  assert.equal(shipCount(s, b), 2);
  assert(s.ships?.some(v => v.type === 'cutter' && v.order.kind === 'patrol'));
  assert(s.ships?.some(v => v.type === 'barge' && v.order.kind === 'trade' && v.earned));
  assert.equal(k.res.timber, 420);
  assert(k.res.gold > 170);
  assert(!s.explored.some(Boolean));
  k.alive = false;
  tick(s);
  assert.equal(shipCount(s, b), 0);
}

// The last berth is reserved for construction when a dock is lost.
{
  const s = arena(), a = port(s), b = port(s, 10);
  const v = launch(s, a, 'cutter');
  launch(s, a, 'barge');
  assert.equal(queueShip(s, b, 'cutter'), '');
  demolish(s, a);
  tick(s);
  assert.equal(v.home, b.id);
  assert.equal(v.order.kind, 'return');
  assert.equal(s.ships?.length, 1);
  assert(s.toasts.some(t => t.text.includes('disbanded')));
  tick(s, 65);
  assert.equal(shipCount(s, b), 2);
  assert.equal(v.order.kind, 'hold');
  assert.equal(v.x, b.x + .5);
  demolish(s, b);
  tick(s);
  assert.equal(s.ships?.length, 0);
  assert(queueShip(s, b, 'cutter'));
  assert(orderShip(s, v, 'move', 8, Y));
}

// Neutral traffic is safe, declaring war enables combat, a truce cancels
// pending attacks, and sinking a ship frees its berth immediately.
{
  const s = arena(), a = port(s), b = port(s, 7, 1);
  const cutter = launch(s, a, 'cutter');
  orderShip(s, cutter, 'hold');
  const barge = launch(s, b, 'barge');
  orderShip(s, barge, 'hold');
  s.kingdoms[1].res.gold = 0;
  tick(s, 12);
  assert.equal(barge.hp, barge.maxHp);
  declareWar(s, 0, 1);
  tick(s);
  assert.equal(cutter.target, barge.id);
  makePeace(s, 0, 1);
  tick(s, 8);
  assert.equal(cutter.target, undefined);
  assert.equal(barge.hp, barge.maxHp);
  declareWar(s, 0, 1);
  tick(s, 3);
  assert(barge.hp < barge.maxHp);
  const hp = barge.hp;
  tick(s, 7);
  assert.equal(barge.hp, hp);
  tick(s);
  assert(barge.hp < hp);
  tick(s, 55);
  assert.equal(shipCount(s, b), 0);
  assert.equal(cutter.hp, cutter.maxHp);
  tick(s, 15);
  assert(b.hp < b.maxHp);
  assert.equal(s.kingdoms[0].stats.kills, 0);
}

function archers(s: State): Company {
  const c: Company = { id: s.nextId++, owner: 1, type: 'archers', x: 7.5, y: Y - .5,
    hp: U.archers.hp, maxHp: U.archers.hp, stance: 2, order: {kind: 'hold', tx: 7, ty: Y - 1, k: -1},
    path: [], repath: 0, fight: 0 };
  s.companies.push(c);
  return c;
}

// Human orders and terrain still apply, and land archers share their normal
// impact timing with anti-ship fire.
{
  const s = arena(), v = launch(s, port(s), 'cutter'), c = archers(s);
  orderShip(s, v, 'hold');
  declareWar(s, 0, 1);
  s.terrain[(Y - 1) * s.w + 7] = T.FOREST;
  tick(s, 3);
  const covered = c.maxHp - c.hp;
  assert(covered > 0);
  assert.equal(v.hp, v.maxHp);
  assert.equal(Boolean(c.swing), false);
  s.terrain[(Y - 1) * s.w + 7] = T.GRASS;
  c.stance = 1;
  tick(s);
  assert.equal(c.swing?.target.kind, 'ship');
  tick(s, 2);
  assert.equal(v.hp, v.maxHp);
  tick(s);
  assert(v.hp < v.maxHp);
  const hit = v.hp;
  tick(s, 4);
  assert.equal(v.hp, hit);
  assert(c.maxHp - covered - c.hp > covered);
  c.route = s.time + 10;
  tick(s, 12);
  assert.equal(v.hp, hit);
}

// Keep and tower fire against a ship resolves in the ordinary simulation.
// The animation points at the correct hull and a truce interrupts windup.
for (const type of ['tower','keep'] as const) {
  const s = arena(), v = launch(s, port(s), 'barge');
  orderShip(s, v, 'hold');
  const fort = placeBuilding(s, s.kingdoms[1], type, 7, Y - 2, true)!;
  declareWar(s, 0, 1);
  step(s);
  assert.equal(fort.swing?.target.kind, 'ship');
  assert.equal(fort.swing?.target.id, v.id);
  makePeace(s, 0, 1);
  for (let i = 0; i < 5; i++) step(s);
  assert.equal(v.hp, v.maxHp);
  declareWar(s, 0, 1);
  for (let i = 0; i < 4; i++) step(s);
  assert(v.hp < v.maxHp);
  assert.equal(fort.shot, s.time);
}

function moored(s: State) {
  const v = launch(s, port(s), 'barge');
  assert.equal(orderShip(s, v, 'return'), '');
  tick(s);
  return v;
}

function company(s: State, x = 6, y = Y - 1): Company {
  const c: Company = {id: s.nextId++, owner: 0, type: 'militia', x: x + .5, y: y + .5, hp: 89, maxHp: U.militia.hp,
    stance: 2, mor: 72, ab: 90, order: {kind: 'hold', tx: x, ty: y, k: -1}, path: [], repath: 0, fight: 0};
  s.companies.push(c);
  return c;
}

// The same company occupies exactly one roster slot, including while the
// barge crosses a ford. A voyage can be saved in transit and resumed.
{
  const s = arena(), k = s.kingdoms[0], v = moored(s), c = company(s);
  assert(swear(s,c,'away'));
  const swornName=c.honors!.oath!.title;
  const before = computeRates(s, k), power = strength(s, 0);
  assert.equal(nearestPassenger(s, v), c);
  assert.equal(embark(s, v), '');
  assert.equal(v.passenger, c);
  assert.equal(companiesOf(s, 0).length, 0);
  assert.deepEqual(armyRoster(s, 0), [c]);
  assert.equal(armyInfo(s, k).raised, 1);
  assert.equal(strength(s, 0), power);
  assert.deepEqual(computeRates(s, k).net, before.net);
  k.rates.capCompanies = 1;
  assert.match(trainCompany(s, k, 'militia'), /limit/);
  assert(embark(s, v));
  assert(orderShip(s, v, 'trade', 13, Y));
  assert.equal(v.cargo, 0);
  s.explored[(Y + 1) * s.w + 10] = 0;
  s.terrain[Y * s.w + 17] = T.GRASS;
  const targets = possibleLandings(s, v);
  assert(targets.includes((Y + 1) * s.w + 14));
  for (const [x, y] of [[10, Y + 1], [8, Y], [20, Y + 1], [7, Y + 2], [-1, Y], [0, 1000]]) {
    assert(!targets.includes(y * s.w + x));
    assert(landingWhy(s, v, x, y));
    assert(landTroops(s, v, x, y));
  }
  assert.equal(landTroops(s, v, 14, Y + 1), '');
  tick(s, 9);
  assert(v.passenger && !s.companies.includes(c));
  assert.equal(v.passenger.x, v.x);
  assert.equal(v.passenger.y, v.y);
  assert(c.x > 6.5 && c.x < 14.5);
  assert(looksLikeSave(s) && canResume(s));
  const copy: State = JSON.parse(JSON.stringify(s));
  tick(s, 45);
  tick(copy, 45);
  assert.equal(JSON.stringify(s), JSON.stringify(copy));
  assert.equal(s.companies.length, 1);
  assert.equal(s.companies[0], c);
  assert.equal(copy.companies[0].honors?.oath?.title,swornName);
  assert.deepEqual([c.id, c.x, c.y, c.hp, c.mor, c.ab, c.order.kind], [c.id, 14.5, Y + 1.5, 89, 72, 90, 'hold']);
  assert(!v.landing && !v.passenger && !v.pickup);
  assert(landTroops(s, v, 14, Y - 1));
  assert.equal(orderShip(s, v, 'trade', 11, Y), '');
}

// A real march to the shore can be cancelled by either party, including
// after restoring a pending pickup. A second barge cannot steal the order.
{
  const s = arena(), b = port(s), v = launch(s, b, 'barge');
  orderShip(s, v, 'hold');
  const peer = launch(s, b, 'barge'), c = company(s, 6, Y - 4);
  assert.equal(embark(s, v), '');
  assert.equal(v.pickup, c.id);
  assert(embark(s, peer));
  assert(looksLikeSave(s) && canResume(s));
  const copy: State = JSON.parse(JSON.stringify(s));
  assert.equal(orderShip(s, v, 'hold'), '');
  assert(!v.pickup && !v.passenger);
  assert.equal(c.order.kind, 'hold');
  assert.equal(embark(s, v), '');
  orderCompany(s, c, {kind:'move', tx:7, ty:Y - 4, k:-1});
  step(s);
  assert(!v.pickup && !v.passenger);
  assert.equal(c.order.tx, 7);
  for (let i = 0; i < 50; i++) step(copy);
  const ferry = copy.ships![0];
  assert.equal(ferry.passenger?.id, c.id);
  assert.equal(copy.companies.filter(t => t.id === c.id).length, 0);
}

// An occupied shore or a changed order leaves the company safely aboard.
{
  const s = arena(), v = moored(s), c = company(s);
  assert.equal(embark(s, v), '');
  assert.equal(landTroops(s, v, 13, Y + 1), '');
  const path = [...v.path];
  assert(landTroops(s, v, 8, Y));
  assert.deepEqual(v.path, path);
  tick(s, 5);
  assert.equal(orderShip(s, v, 'return'), '');
  tick(s, 50);
  assert(!v.landing && v.passenger);
  assert.equal(landTroops(s, v, 12, Y + 1), '');
  company(s, 12, Y + 1);
  tick(s, 40);
  assert.equal(v.passenger, c);
  assert.equal(landTroops(s, v, 12, Y - 1), '');
  assert(!v.passenger && s.companies.includes(c));
}

// A nearby company can escape when a port disbands its crew. An intact
// second port takes the loaded ship home without unloading it mid-channel.
for (const spare of [true, false]) {
  const s = arena(), v = moored(s), c = company(s), dock = s.buildings.find(b => b.id === v.home)!;
  const backup = spare ? port(s, 11) : undefined;
  assert.equal(embark(s, v), '');
  demolish(s, dock);
  tick(s, 28);
  if (backup) {
    assert.equal(v.home, backup.id);
    assert.equal(v.passenger, c);
    assert.equal(c.x, backup.x + .5);
    assert.equal(companiesOf(s, 0).length, 0);
  } else {
    assert(!s.ships?.includes(v));
    assert.equal(companiesOf(s, 0)[0], c);
    assert(!isWater(s, c.x, c.y));
  }
  assert.equal(armyRoster(s, 0).length, 1);
}

// Returning cargo is protected. A cutter, a distant company and a foreign
// company are ineligible. Refusals must leave trading untouched.
{
  const s = arena(), dock = port(s), v = launch(s, dock, 'barge'), c = company(s, 12, Y - 1);
  for (let i = 0; i < 60 && !v.cargo; i++) tick(s);
  assert(v.cargo);
  const pending = JSON.stringify(v);
  assert(embark(s, v, c));
  assert.equal(JSON.stringify(v), pending);
  assert.equal(orderShip(s, v, 'return'), '');
  tick(s, 55);
  assert.equal(v.cargo, 0);
  c.x = 20;
  assert(embark(s, v, c));
  c.x = v.x;
  c.owner = 1;
  assert(embark(s, v, c));
  c.owner = 0;
  assert(embark(s, launch(s, dock, 'cutter'), c));
  assert(!v.pickup && !v.passenger);
  assert(s.companies.includes(c));
}

// Bad manifests must never produce duplicate or fabricated companies.
{
  const s = arena(), v = moored(s), c = company(s);
  assert.equal(embark(s, v), '');
  assert(looksLikeSave(s));
  s.companies.push(c);
  assert(!looksLikeSave(s));
  s.companies.pop();
  v.cargo = 12;
  assert(!looksLikeSave(s));
  v.cargo = 0;
  v.type = 'cutter';
  assert(!looksLikeSave(s));
  v.type = 'barge';
  c.owner = 1;
  assert(!looksLikeSave(s));
  c.owner = 0;
  c.id = v.id;
  assert(!looksLikeSave(s));
}

// A sunk barge cannot drop a company onto water or release a duplicate.
{
  const s = arena(), v = moored(s);
  const c = company(s), losses = s.kingdoms[0].stats.losses;
  assert.equal(embark(s, v), '');
  v.hp = 1;
  placeBuilding(s, s.kingdoms[1], 'tower', 7, Y - 2, true);
  declareWar(s, 0, 1);
  for (let i = 0; i < 10; i++) step(s);
  assert(!s.ships!.includes(v));
  assert(!armyRoster(s, 0).includes(c));
  assert.equal(s.kingdoms[0].stats.losses, losses + 1);
  assert.equal(s.kingdoms[1].stats.kills, 1);
}
console.log('Navy checks passed for queues, fog, navigation, trade, troop pickup and landing, saves, AI, dock loss, combat, truce and shore defences.');

// Manual navigation is safe for freight too. A hold must not throw away
// the load, and a return from a detour still pays exactly once.
{
  const s=arena(), dock=port(s), v=launch(s,dock,'barge');
  for(let i=0;i<80 && !v.cargo;i++)tick(s);
  const value=v.cargo, before=s.kingdoms[0].res.gold;
  assert.ok(value>0);
  assert.equal(orderShip(s,v,'hold'),'');
  tick(s,20);
  assert.equal(v.cargo,value);
  assert.equal(orderShip(s,v,'move',10,Y),'');
  tick(s,70);
  assert.equal(v.cargo,value);
  assert.equal(s.kingdoms[0].res.gold,before);
  assert.equal(orderShip(s,v,'return'),'');
  tick(s,80);
  assert.equal(v.cargo,0);
  assert.equal(v.earned,value);
  assert.equal(s.kingdoms[0].res.gold,before+value);
}

// A visible landing belongs to the whole fleet's current sight, even
// beyond melee reach. A company under fog must not leak its position.
{
  const s=arena(),v=moored(s);
  company(s);
  assert.equal(embark(s,v),'');
  const x=Math.floor(v.x)+2,y=Y+1,cell=x+s.w*y;
  assert(possibleLandings(s,v).includes(cell));
  const rival=company(s,x,y);
  rival.owner=1;
  assert(!possibleLandings(s,v).includes(cell));
  assert(landTroops(s,v,x,y));
  assert(v.passenger);
  rival.x=15.5;
  assert(possibleLandings(s,v).includes(cell));
}
{
  const s=arena(),k=s.kingdoms[0],v=moored(s),c=company(s);
  c.xp=200;c.origin='Ashby';
  assert.equal(embark(s,v),'');
  step(s);assert(c.honors?.name);
  const losses=k.stats.losses;
  if(s.tick%5===4)step(s);
  k.res.food=0;k.rates.net.food=-10;c.hp=.05;
  step(s);step(s);
  assert(!v.passenger);assert.equal(k.stats.losses,losses+1);
  assert.equal(s.log.filter(l=>l.text.includes('of Ashby were lost')).length,1);
}
