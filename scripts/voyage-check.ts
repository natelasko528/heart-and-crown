// Run with npx tsx scripts/voyage-check.ts
import assert from 'node:assert/strict';
import { looksLikeSave, canResume } from '../src/sim/checkpoint';
import { DT, T } from '../src/sim/data';
import { surveyOptions, claimSurvey, tradeRoute, exploreRiver, openingTrade, orderShip, queueShip, scoutPreview, SHIPS, tickNavy, tradeForecast, waterRoute } from '../src/sim/navy';
import { newGame, placeBuilding, reveal, step, type State } from '../src/sim/sim';

const y = 14;
function sail(s: State, ticks: number) {
  for (let i = 0; i < ticks; i++) { s.tick++; s.time += DT; tickNavy(s); }
}
function start() {
  const s = newGame({seed: 4242, size: 'small', difficulty: 1, tutorial: false});
  s.companies = [];
  s.camps = [];
  s.terrain.fill(T.GRASS);
  for (const k of s.kingdoms) { k.ai.next = 1e9; k.res.timber = 500; k.res.gold = 250; }
  for (let x = 6; x <= 22; x++) s.terrain[y*s.w+x] = x === 8 ? T.FORD : T.WATER;
  for (let i = 0; i < s.explored.length; i++) s.explored[i] = Number(i % s.w <= 10);
  const dock = placeBuilding(s,s.kingdoms[0],'harbor',6,y,true)!;
  assert.equal(queueShip(s,dock,'cutter'), '');
  sail(s,SHIPS.cutter.time / DT);
  const v = s.ships![0];
  assert.equal(v.order.kind,'patrol');
  return {s, dock, v};
}

// No map, resource, or order changes during previews. Even reading hidden
// terrain to choose between a river and a lake would trip this guard.
{
  const {s,v,dock} = start(), snapshot = JSON.stringify(s);
  const terrain = s.terrain;
  s.terrain = new Proxy(terrain, {get(target,key) {
    if (typeof key === 'string' && /^\d+$/.test(key)) assert(s.explored[Number(key)], 'Read hidden tile '+key);
    return Reflect.get(target,key);
  }});
  const trip = scoutPreview(s,v);
  assert(trip && trip.tiles > 0);
  assert.equal(trip.x,10);
  assert.equal(trip.y,y);
  assert.equal(trip.steps,4);
  assert.equal(openingTrade(s,dock),1);
  assert.equal(waterRoute(s,v,11,y),null);
  s.terrain = terrain;
  assert.equal(JSON.stringify(s),snapshot);
  const before = s.explored.slice();
  assert.equal(exploreRiver(s,v),'');
  assert.deepEqual(before,s.explored);
  assert.equal(v.order.kind,'move');
  assert.equal(v.order.survey,trip.tiles);
  assert(v.path.every(i=>s.explored[i]));
  assert(v.path.includes(y*s.w+8),'Fords should connect the river');
  const underway = JSON.stringify(v);
  assert(exploreRiver(s,v));
  assert(orderShip(s,v,'move',11,y));
  assert.equal(JSON.stringify(v),underway,'Invalid commands must preserve the trip');

  // Reload mid-channel, let the regular simulation finish, then wait long
  // enough to prove this isn't a repeating patrol or an auto-explore loop.
  step(s);
  step(s);
  const resumed: State = JSON.parse(JSON.stringify(s));
  assert(looksLikeSave(resumed) && canResume(resumed));
  const cutter = resumed.ships![0];
  for (let n = 0; n < 30; n++) step(resumed);
  assert.equal(cutter.order.kind,'hold');
  assert.equal(cutter.order.survey,undefined);
  assert.equal(cutter.x,trip.x + .5);
  assert.equal(cutter.y,trip.y + .5);
  assert.equal(cutter.path.length,0);
  const reports = resumed.toasts.filter(t=>t.go?.a === 'ship:'+cutter.id);
  assert.equal(reports.length,1);
  assert.equal(resumed.surveyGrant,'ready');
  const k=resumed.kingdoms[0], beforeStone=k.res.stone;
  assert.ok(claimSurvey(resumed,'gold'));
  assert.equal(claimSurvey(resumed,'stone'),'');
  assert.equal(k.res.stone,beforeStone+20);
  assert.ok(claimSurvey(resumed,'timber'));
  assert.equal(JSON.parse(JSON.stringify(resumed)).surveyGrant,'stone');
  assert.match(reports[0].text,/Explore again or Return/);
  const sight = new Array(before.length).fill(0);
  reveal(resumed,sight);
  assert.equal(sight.filter((n,i)=>n && !before[i]).length,trip.tiles);
  assert.equal(resumed.explored[y*s.w+15],0,'Do not reveal beyond cutter sight');
  assert.equal(exploreRiver(resumed,cutter),'');
  assert.equal(cutter.order.tx,14);
  sail(resumed,25);
  assert.equal(orderShip(resumed,cutter,'return'),'');
  sail(resumed,40);
  assert.equal(cutter.x,dock.x + .5);
  assert.equal(cutter.order.kind,'hold');
}

// A manual change mid-leg must discard the completion hook and report.
for (const kind of ['move','hold','return','patrol'] as const) {
  const {s,v} = start();
  assert.equal(exploreRiver(s,v),'');
  sail(s,3);
  assert.equal(orderShip(s,v,kind,9,y),'');
  assert.equal(v.order.survey,undefined);
  sail(s,30);
  assert(!s.toasts.some(t=>t.go?.a === 'ship:'+v.id));
}

// Disconnected explored water across the fog never grants a shortcut.
{
  const {s,v,dock} = start();
  s.explored[y*s.w+16] = 1;
  assert.equal(scoutPreview(s,v)?.x,10);
  s.explored.fill(1);
  s.terrain[y*s.w+11] = T.GRASS;
  s.explored[y*s.w+17] = 0;
  const saved = JSON.stringify(v);
  assert.equal(scoutPreview(s,v),null);
  assert(exploreRiver(s,v));
  s.explored.fill(1);
  assert(exploreRiver(s,v));
  assert.equal(JSON.stringify(v),saved);
  assert.equal(openingTrade(s,dock),1);
  s.terrain[y*s.w+11] = T.WATER;
  assert.equal(openingTrade(s,dock),2);
  assert.ok(tradeRoute(s,dock).seconds > 10);
  assert.equal(queueShip(s,dock,'barge'),'');
  sail(s,SHIPS.barge.time / DT);
  const barge = s.ships![1], trading = JSON.stringify(barge);
  assert.equal(tradeForecast(s,barge),openingTrade(s,dock));
  assert.equal(scoutPreview(s,barge),null);
  assert(exploreRiver(s,barge));
  assert.equal(JSON.stringify(barge),trading);
}

// The radius is clipped at the map edge. A single obscured corner tile is
// still a valid discovery, and there is no second trip when it is revealed.
{
  const {s,v} = start();
  s.terrain.fill(T.GRASS);
  s.explored.fill(1);
  s.explored[0] = 0;
  for (let x = 4; x <= 6; x++) s.terrain[x] = T.WATER;
  v.x = 6.5;
  v.y = .5;
  assert.deepEqual(scoutPreview(s,v),{x:4,y:0,steps:2,tiles:1});
  assert.equal(exploreRiver(s,v),'');
  sail(s,12);
  assert.equal(s.explored[0],1);
  assert.equal(scoutPreview(s,v),null);
  assert.match(s.toasts[s.toasts.length-1].text,/Channel charted/);
}


// Three distinct river surveys improve actual long-run deliveries and the
// figure shown before committing a second berth. A short trip stays at 1.
{
  const {s, dock, v} = start();
  for(let j=1;j<=3;j++) {
    assert.equal(exploreRiver(s,v),'');
    sail(s,48);
    assert.equal(s.riverCharts?.length,j);
    if(j===1) {
      assert.match(claimSurvey(s,'timber'),/space/);
      s.kingdoms[0].res.timber=80;
      assert.equal(claimSurvey(s,'timber'),'');
      assert.equal(s.kingdoms[0].res.timber,105);
    }
    assert.equal(s.surveyGrant,'timber');
  }
  assert.ok(claimSurvey(s,'stone'));
  assert.equal(new Set(s.riverCharts).size,3);
  assert.equal(openingTrade(s,dock),3);
  assert.equal(queueShip(s,dock,'barge'),'');
  sail(s,SHIPS.barge.time/DT);
  const barge=s.ships![1];
  assert.equal(tradeForecast(s,barge),3);
  sail(s,Math.ceil(tradeRoute(s,dock).seconds/DT));
  assert.equal(barge.earned,3);
  assert.equal(orderShip(s,barge,'trade',dock.x+3,dock.y),'');
  assert.equal(tradeForecast(s,barge),1);
}

// A captain may select a shallower trip, with credit for that stop alone.
{
  const {s,v}=start();
  const [long,short]=surveyOptions(s,v);
  assert.ok(short && short.steps < long.steps && short.tiles < long.tiles);
  assert.equal(exploreRiver(s,v,true),'');
  assert.equal(v.order.tx,short.x);
  assert.equal(v.order.survey,short.tiles);
  sail(s,40);
  assert.deepEqual(s.riverCharts,[short.y*s.w+short.x]);
}
console.log('Voyages passed for fog, routes, rewards, charter earnings, reloads, cancellation and edge tiles.');
