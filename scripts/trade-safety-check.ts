import assert from 'node:assert/strict';
import { DT, T } from '../src/sim/data';
import { newGame, placeBuilding, reveal, type State } from '../src/sim/sim';
import { orderShip, queueShip, tickNavy, tradeRun } from '../src/sim/navy';
import { knownWater, tradeChoices } from '../src/trade';

function tick(s: State, count: number) {
  for (let i=0; i<count; i++) { s.tick++; s.time+=DT; tickNavy(s); }
}
function choices(s: State) {
  const before=structuredClone(s), ship=s.ships![0];
  const dock=s.buildings.find(b=>b.id===ship.home)!;
  const menu=tradeChoices(s,ship);
  assert.deepEqual(tradeChoices(s,ship,knownWater(s,dock)),menu,'Map and planner disagree');
  assert.deepEqual(s,before,'Preview changed game state');
  return menu;
}

const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
s.companies=[]; s.camps=[]; s.terrain.fill(T.GRASS); s.explored.fill(1);
for (let x=10; x<=18; x++) s.terrain[14*s.w+x]=T.WATER;
s.war[0][1]=s.war[1][0]=1;
const dock=placeBuilding(s,s.kingdoms[0],'harbor',14,14,true)!;
assert.equal(queueShip(s,dock,'barge'),'');
tick(s,50);
const first=choices(s);
assert.equal(first.best?.x,17);
assert.equal(first.best?.danger,false);

const fort=placeBuilding(s,s.kingdoms[1],'tower',17,12,true)!;
const sight=new Uint8Array(s.explored.length), cell=12*s.w+17;
reveal(s,sight);
assert.equal(sight[cell],0);
assert.deepEqual(choices(s),first,'Hidden tower leaked into planner');
placeBuilding(s,s.kingdoms[0],'farm',14,12,true);
reveal(s,sight);
assert.equal(sight[cell],1);
const safe=choices(s).best!;
assert.deepEqual([safe.x,safe.y,safe.danger],[11,14,false]);

for (const x of [17,11]) {
  const test=structuredClone(s), v=test.ships![0];
  assert.equal(orderShip(test,v,'trade',x,14),'');
  const run=tradeRun(test,v)!;
  assert.deepEqual([run.gold,run.seconds],[safe.gold,safe.seconds]);
  tick(test,250);
  if (x===17) assert.ok(!test.ships!.includes(v),'The visible tower must threaten this route');
  else assert.ok(v.hp===v.maxHp && v.earned!>0,'The alternative must actually be safe');
}

for (const kind of ['peace','unfinished','destroyed','defeated','unexplored'] as const) {
  const test=structuredClone(s), tower=test.buildings.find(b=>b.id===fort.id)!;
  if (kind==='peace') test.war[0][1]=test.war[1][0]=0;
  if (kind==='unfinished') tower.prog=.8;
  if (kind==='destroyed') tower.hp=0;
  if (kind==='defeated') test.kingdoms[1].alive=false;
  if (kind==='unexplored') test.explored[cell]=0;
  assert.deepEqual(choices(test),first,kind);
}

// The far stop is beyond the tower, but the channel passes it en route.
for (let x=19; x<=23; x++) s.terrain[14*s.w+x]=T.WATER;
const expanded=choices(s);
assert.equal(expanded.bulk?.x,23);
assert.equal(expanded.bulk?.danger,true);
assert.equal(expanded.best?.danger,false);
s.terrain[14*s.w+13]=T.GRASS;
fort.type='keep';
assert.equal(choices(s).best?.danger,true,'Keep the only route and flag the visible keep');
delete s.generals;
choices(s);
console.log('Trade safety passed for equal fares, both suggestions, fog, fort status and read-only previews.');
