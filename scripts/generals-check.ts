// Run with npx tsx scripts/generals-check.ts
import assert from 'node:assert/strict';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { DT, T, TACT, U, type UType } from '../src/sim/data';
import { appointOfficer } from '../src/sim/officers';
import { tickGenerals, callGuard, commandOrder, GENERAL, generals, generalName, rallyGeneral, setGeneralControl, strikeGeneral } from '../src/sim/generals';
import { armyRoster, declareWar, getB, hurtBuilding, makePeace, newGame, orderCompany, placeBuilding, reveal, step,
  terrainOf, type Company, type State } from '../src/sim/sim';

const copy = (s: State) => JSON.parse(JSON.stringify(s)) as State;
const close = (n: number, expected: number) => assert(Math.abs(n - expected) < 1e-6, `expected ${expected}, got ${n}`);
function tick(s: State, count = 1) { for (let n = 0; n < count; n++) step(s); }
function field() {
  const s = newGame({seed: 4242, difficulty: 1, size: 'small', tutorial: false});
  s.companies = [];
  s.camps = [];
  s.terrain.fill(T.GRASS);
  for (const k of s.kingdoms) { k.ai.next = 1e9; k.autoAb = false; }
  const [g, rival] = generals(s);
  g.x = 13.5; g.y = 14.5; g.yaw = 0;
  return {s, g, rival, k: s.kingdoms[0]};
}
function company(s: State, owner: number, x: number, y: number, type: UType = 'militia') {
  const hp = U[type].hp;
  const c: Company = {id: s.nextId++, owner, x: x + .5, y: y + .5, type, hp, maxHp: hp, fight: 0,
    order: {kind: 'hold', tx: x, ty: y, k: -1}, path: [], repath: 0};
  s.companies.push(c);
  return c;
}

// Upgrade without touching the economy, muster, RNG, or exploration history.
for (const size of ['small', 'medium', 'large', 'grand'] as const) {
  const s = newGame({seed: 71, difficulty: 1, size, tutorial: false, personalities: ['merchant']});
  const before = copy(s), leaders = generals(s);
  assert.equal(leaders.length, s.kingdoms.length);
  assert.equal(new Set(leaders.map(g => generalName(s, g.owner))).size, leaders.length);
  for (const [owner, g] of leaders.entries()) {
    assert.equal(g.owner, owner);
    assert.equal(armyRoster(s, owner).length, 0);
    assert.equal(s.kingdoms[owner].pop, 6);
    assert(!s.bAt[Math.floor(g.y) * s.w + Math.floor(g.x)] && terrainOf(s, g) !== T.WATER);
  }
  delete s.generals;
  assert(looksLikeSave(s) && canResume(s));
  assert.deepEqual(generals(s), leaders);
  assert.deepEqual(copy(s), before);
}
{
  const {s} = field();
  for (const changes of [{owner: 1}, {x: -1}, {yaw: NaN}, {hp: -1}, {strikeAt: Infinity}, {order: 'fly'}, {path: [-1]}, {guards: [1, 1]}]) {
    const bad = copy(s);
    Object.assign(generals(bad)[0], changes);
    assert(!looksLikeSave(bad), JSON.stringify(changes));
  }
  generals(s).pop();
  assert(!looksLikeSave(s));
}

// Movement is fixed-step, including diagonal keys. Held keys never survive a load.
{
  const {s, g} = field();
  setGeneralControl(s, 0, {dx: 1, dy: -1, yaw: Math.PI / 4});
  close(g.yaw, Math.PI / 4);
  tick(s);
  close(Math.hypot(g.x - 13.5, g.y - 14.5), GENERAL.speed * DT);
  const loaded = copy(s);
  tick(loaded, 4);
  close(generals(loaded)[0].x, g.x);
  setGeneralControl(s, 0, {dx: NaN, dy: 0, yaw: Infinity});
  tick(s);
  assert(looksLikeSave(s));
  g.x = g.y = .15;
  setGeneralControl(s, 0, {dx: -1, dy: -1, yaw: 0});
  tick(s, 10);
  assert(g.x >= 0 && g.y >= 0);
}
{
  const {s, g} = field();
  for (const [x, y] of [[13, 13], [14, 14]]) s.terrain[y * s.w + x] = T.WATER;
  setGeneralControl(s, 0, {dx: 1, dy: -1, yaw: Math.PI / 4});
  tick(s, 10);
  assert(g.x < 14 && g.y >= 14, 'cannot cross a diagonal pinched between two banks');
  g.x = 13.5; g.y = 14.5;
  s.terrain[14 * s.w + 13] = s.terrain[14 * s.w + 14] = T.FORD;
  placeBuilding(s, s.kingdoms[0], 'cottage', 15, 14, true);
  setGeneralControl(s, 0, {dx: 1, dy: 0, yaw: Math.PI / 2});
  tick(s);
  close(g.x, 13.5 + GENERAL.speed * DT * TACT.fordSlow);
  tick(s, 15);
  assert(g.x > 16, 'cross the ford and cottage without stopping');
  s.terrain[14 * s.w + 13] = T.FOREST;
  setGeneralControl(s, 0, {dx: -1, dy: 0, yaw: -Math.PI / 2});
  tick(s, 31);
  assert(g.x < 13, 'walk back through the forest centre');
  setGeneralControl(s, 0, {dx: 0, dy: 1, yaw: Math.PI});
  tick(s, 10);
  assert(g.y > 15);
}

// Escape a built-up spawn in every direction. Entering, stopping, leaving
// direct control and saving inside a building must not displace the general.
for (const dx of [-1,0,1]) for (const dy of [-1,0,1]) {
  if(!dx && !dy)continue;
  const {s,k,g}=field();
  for(let x=12;x<=14;x++)for(let y=13;y<=15;y++)
    placeBuilding(s,k,x===13?'wall':'cottage',x,y,true);
  setGeneralControl(s,0,{dx,dy,yaw:0});
  tick(s,3);
  const at=[g.x,g.y];
  assert(s.bAt[Math.floor(g.y)*s.w+Math.floor(g.x)]);
  setGeneralControl(s,0,null);
  tick(s,2);
  assert.deepEqual([g.x,g.y],at);
  assert(looksLikeSave(copy(s)));
  setGeneralControl(s,0,{dx,dy,yaw:0});
  tick(s,6);
  close(Math.hypot(g.x-13.5,g.y-14.5),9*DT*GENERAL.speed);
}
for(const [terrain,ratio] of [[T.GRASS,1],[T.FERTILE,1],[T.FOREST,TACT.forestSlow],[T.HILL,TACT.hillSlow],[T.FORD,TACT.fordSlow]]){
  const {s,g}=field();
  s.terrain.fill(terrain);
  setGeneralControl(s,0,{dx:1,dy:0,yaw:0});
  tick(s,10);
  close(g.x,13.5+GENERAL.speed*10*DT*ratio);
}
{
  const {s,g}=field();
  placeBuilding(s,s.kingdoms[1],'wall',14,14,true);
  setGeneralControl(s,0,{dx:1,dy:0,yaw:0});
  tick(s,10);
  assert(g.x<14 && g.x>13.85,'foreign walls must be breached');
}

// A rival's live sight does not reveal terrain for the player.
{
  const {s, g, rival} = field();
  rival.x = 19.5; rival.y = 8.5;
  const seen = new Uint8Array(s.w * s.h);
  s.explored.fill(0);
  reveal(s, seen, 1);
  assert.equal(seen[8 * s.w + 19], 1);
  assert.equal(seen[14 * s.w + 13], 0);
  assert(!s.explored.some(Boolean));
  reveal(s);
  assert(s.explored[14 * s.w + 13] && !s.explored[8 * s.w + 19]);
  g.hp = 0; g.downUntil = 10;
  seen.fill(0);
  reveal(s, seen);
  assert(!seen[14 * s.w + 13]);
}

// A rally is local, acts immediately and continues when another company enters.
{
  const {s, g} = field();
  const ally = company(s, 0, 14, 14), foe = company(s, 1, 14, 13), far = company(s, 0, 19, 14);
  for (const c of [ally, foe, far]) c.mor = c.cohesion = 40;
  assert.equal(rallyGeneral(s, 0), '');
  assert(ally.mor! > 40 && ally.cohesion! > 40);
  assert.equal(foe.mor, 40);
  assert.equal(far.cohesion, 40);
  assert(rallyGeneral(s, 0));
  far.x = 12.5;
  tick(s);
  assert(far.mor! > 40);
  assert.equal(g.readyAt, GENERAL.rallyCooldown);
  assert(rallyGeneral(copy(s), 0));
  tick(s, GENERAL.rallyCooldown / DT);
  assert.equal(rallyGeneral(s, 0), '');
}

// Only a hostile in front is struck. The same check applies to other generals.
{
  const {s, g, rival} = field();
  const ally = company(s, 0, 13, 13), target = company(s, 1, 13, 13), behind = company(s, 1, 13, 15);
  assert(strikeGeneral(s, 0));
  assert.equal(s.war[0][1], 0);
  assert.equal(g.strikeAt, 0);
  declareWar(s, 0, 1);
  assert.equal(strikeGeneral(s, 0), '');
  assert(strikeGeneral(s, 0));
  assert(target.hp < target.maxHp);
  assert.equal(ally.hp, ally.maxHp);
  assert.equal(behind.hp, behind.maxHp);
  tick(s, GENERAL.strikeCooldown / DT);
  s.companies = [behind]; behind.x = g.x; behind.y = g.y + 1;
  assert(strikeGeneral(s, 0));
  rival.x = g.x; rival.y = g.y - 1;
  assert.equal(strikeGeneral(s, 0), '');
  assert(rival.hp < rival.maxHp);
  const hp = g.hp;
  tick(s);
  assert(g.hp < hp && rival.strikeAt > s.time);
  makePeace(s, 0, 1);
  const safe = g.hp;
  tick(s, 10);
  close(g.hp, safe);
  assert(strikeGeneral(s, 0));
}

// Standing still is dangerous. Falling back removes sight and abilities,
// then the same leader returns to the keep, even across a save.
{
  const {s, g, k} = field();
  declareWar(s, 0, 1);
  company(s, 1, 13, 13, 'knights');
  g.hp = 2;
  setGeneralControl(s, 0, {dx: 0, dy: 0, yaw: 0});
  tick(s, 3);
  assert.equal(g.hp, 0);
  assert(g.downUntil > s.time && rallyGeneral(s, 0) && strikeGeneral(s, 0) && commandOrder(s, 0, 'follow'));
  assert(looksLikeSave(s) && canResume(s));
  const resumed = copy(s), hero = generals(resumed)[0];
  tick(resumed, GENERAL.recovery / DT);
  assert.equal(hero.hp, hero.maxHp);
  assert(Math.hypot(hero.x - k.hx - .5, hero.y - k.hy - .5) < 2);
  assert.equal(hero.order, 'hold');
  assert.equal(k.stats.losses, 0);
}

// Rally an escort without retasking siege engines or swallowing later hand orders.
{
  const {s, g} = field();
  const idle = [7, 8, 9, 10].map(x => company(s, 0, x, 14));
  const siege = company(s, 0, 11, 14, 'siege');
  setGeneralControl(s, 0, {dx: 1, dy: 0, yaw: Math.PI / 2});
  assert.equal(callGuard(s, 0), '');
  assert.deepEqual(g.guards, idle.slice(1).reverse().map(c => c.id));
  assert.equal(siege.order.kind, 'hold');
  tick(s, 10);
  assert(idle[2].x > 10 && idle[2].order.tx >= 15);
  orderCompany(s, idle[2], {kind: 'move', tx: 3, ty: 14, k: -1});
  tick(s, 3);
  assert(!g.guards.includes(idle[2].id));
  assert.equal(callGuard(s, 0), '');
  assert.deepEqual(g.guards, []);
  assert.equal(idle[2].order.kind, 'move');
  assert.equal(callGuard(s, 0), '');
  setGeneralControl(s, 0, null);
  assert(!g.guards.length && idle[1].order.kind === 'hold');
}

// Follow a field company across the one ford, hold when control is released,
// then retrace the route home. The march must survive a reload.
{
  const {s, g, k} = field();
  assert(commandOrder(s, 0, 'follow'));
  company(s, 0, 20, 14);
  for (let y = 0; y < s.h; y++) s.terrain[y * s.w + 15] = y === 11 ? T.FORD : T.WATER;
  assert.equal(commandOrder(s, 0, 'follow'), '');
  tick(s, 4);
  const save = copy(s);
  assert(looksLikeSave(save) && canResume(save));
  for (let n = 0; n < 40; n++) {
    tick(s); tick(save);
    assert.notEqual(terrainOf(s, g), T.WATER);
  }
  assert.deepEqual(copy(s), copy(save));
  assert(g.x > 18);
  setGeneralControl(s, 0, {dx: 0, dy: 0, yaw: 0});
  setGeneralControl(s, 0, null);
  assert.equal(g.order, 'hold');
  assert.equal(commandOrder(s, 0, 'recall'), '');
  tick(s, 130);
  assert.equal(g.order, 'hold');
  assert(Math.hypot(g.x - k.hx - .5, g.y - k.hy - .5) < 2.2);
}

// A keep can be completely surrounded by its own streets and worksites.
{
  const {s, k, g} = field();
  // Start off-centre on a diagonal approach past a cottage.
  g.x = 13.1;
  placeBuilding(s, k, 'cottage', 12, 14, true);
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++)
    if (x || y) placeBuilding(s, k, 'cottage', k.hx + x, k.hy + y, true);
  assert.equal(commandOrder(s, 0, 'recall'), '');
  for (let i = 0; i < 75; i++) {
    const {x, y} = g;
    tick(s);
    assert(Math.hypot(g.x - x, g.y - y) <= GENERAL.speed * DT + 1e-6);
    assert.notEqual(terrainOf(s,g), T.WATER);
  }
  assert.equal(g.order, 'hold');
  assert(Math.hypot(g.x - k.hx - .5, g.y - k.hy - .5) < 2.2);
}

// A rival advances with its column, rallies a shaken company and joins combat.
{
  const {s, g, rival} = field();
  const a = company(s, 1, 8, 9), b = company(s, 1, 8, 10);
  for (const c of [a, b]) orderCompany(s, c, {kind: 'amove', tx: 15, ty: 12, k: -1});
  const before = rival.x;
  tick(s, 18);
  assert(rival.x > before + 2 && rival.order === 'follow');
  a.mor = 25;
  const enemy = company(s, 0, Math.floor(rival.x), Math.floor(rival.y));
  declareWar(s, 0, 1);
  tick(s);
  assert(rival.rallyUntil > s.time && a.mor! > 50);
  assert(rival.strikeAt > s.time && enemy.hp < enemy.maxHp);
  const keep = getB(s, s.kingdoms[1].keepId)!;
  hurtBuilding(s, keep, keep.maxHp * 2, 0);
  assert.equal(rival.hp, 0);
  assert(rallyGeneral(s, 1));
  assert.equal(g.owner, 0);
  assert(looksLikeSave(s));
}
console.log('Generals passed movement, sight, orders, guards, abilities, AI, recovery and checkpoint checks.');

// Check actual per-second leadership gains at the boundary and just outside.
for(const [id,morale,cohesion,radius] of [['rowan',.25,.2,3],['edith',.65,0,4],['hugh',0,.6,4],['maud',.4,.4,3],['captain',0,0,0]] as const){
  const {s,g,k}=field();
  k.res.gold=100;
  if(id!=='rowan')assert.equal(appointOfficer(s,id),'');
  const near=company(s,0,13+radius,14),far=company(s,0,14+radius,14);
  const foe=company(s,1,13,15);
  for(const c of [near,far,foe]){c.mor=50;c.cohesion=50}
  for(let t=0;t<5;t++)tickGenerals(s);
  close(near.mor!,50+morale);close(near.cohesion!,50+cohesion);
  for(const c of [far,foe]){close(c.mor!,50);close(c.cohesion!,50)}
  g.hp=0;g.downUntil=50;
  tickGenerals(s);
  close(near.mor!,50+morale);close(near.cohesion!,50+cohesion);
}
console.log('Officer bonuses passed range, rate, ownership and recovery checks.');
