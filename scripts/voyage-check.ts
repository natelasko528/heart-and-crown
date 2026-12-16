// Run with npx tsx scripts/voyage-check.ts
import assert from 'node:assert/strict';
import { looksLikeSave, canResume } from '../src/sim/checkpoint';
import { DT, T } from '../src/sim/data';
import { surveyOptions, surveyOffers, paymentText, claimSurvey, tradeFigures, tradeRoute, tradeRun, exploreRiver, openingTrade, orderShip, queueShip, scoutPreview, SHIPS, tickNavy, tradeForecast, waterRoute } from '../src/sim/navy';
import { newGame, placeBuilding, reveal, step, storeCap, type State } from '../src/sim/sim';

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
  assert.deepEqual(surveyOffers(s,v).map(t=>t.pay),['+5 gold','+4 gold'],'Full stores preview the sale price');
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
  assert.equal(cutter.order.bearing,0);
  assert.equal(cutter.order.exposure,'Ambush risk');
  assert.equal(paymentText(cutter.order.contract),'+5 gold');
  for (const invalid of [undefined, 'unknown', 'constructor', '__proto__', ['map']]) assert.equal(paymentText(invalid),'');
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

// A remembered channel can be out of sight. Never inspect the hidden
// vessel's type, orders or health, even when its last tile is explored.
{
  const {s,v,dock}=start();
  s.buildings=[dock];
  s.war[0][1]=s.war[1][0]=1;
  const exposures=()=>surveyOffers(s,v).map(t=>t.exposure);
  assert.deepEqual(exposures(),['Ambush risk','In view']);
  const hidden=new Proxy({...v,owner:1,x:12.5,y:y+.5}, {get(target,key){
    assert.ok(['owner','x','y'].includes(String(key)),'Inspected a hidden ship');
    return Reflect.get(target,key);
  }});
  for(const explored of [0,1]){
    s.explored[y*s.w+12]=explored;
    const expected=surveyOffers(s,v);
    s.ships!.push(hidden);
    assert.deepEqual(surveyOffers(s,v),expected);
    s.ships!.pop();
  }
  s.explored[y*s.w+11]=1;
  assert.equal(exposures()[0],'Ambush risk');
}

// Only the longer course passes the tower. A peace treaty removes its warning.
{
  const {s,v}=start();
  placeBuilding(s,s.kingdoms[0],'farm',9,y+3,true);
  placeBuilding(s,s.kingdoms[1],'tower',11,y+3,true);
  s.explored[(y+3)*s.w+11]=1;
  const exposures=()=>surveyOffers(s,v).map(t=>t.exposure);
  assert.deepEqual(exposures(),['Ambush risk','In view']);
  s.war[0][1]=s.war[1][0]=1;
  assert.deepEqual(exposures(),['In enemy range','In view']);
  s.war[0][1]=s.war[1][0]=0;
  assert.deepEqual(exposures(),['Ambush risk','In view']);
}

// A manual change mid-leg must discard the completion hook and report.
for (const kind of ['move','hold','return','patrol'] as const) {
  const {s,v} = start();
  const gold=s.kingdoms[0].res.gold;
  assert.equal(exploreRiver(s,v),'');
  sail(s,3);
  assert.equal(orderShip(s,v,kind,9,y),'');
  assert.equal(v.order.survey,undefined);
  sail(s,30);
  assert(!s.toasts.some(t=>t.go?.a === 'ship:'+v.id));
  assert.equal(s.kingdoms[0].res.gold,gold,'Cancelled expeditions cannot earn a commission');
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
  assert.equal(v.order.bearing,4);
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
  const afterCharter=surveyOffers(s,v);
  assert.ok(afterCharter.length);
  assert.ok(afterCharter.every(t=>t.pay && t.work));
  // The first three unlock the charter, then each new bend still has
  // a smaller contract. Restoring a voyage or racing another crew to the
  // same bend must not mint another payment.
  for (const choice of ['far','near','overflow'] as const) {
    const realm: State = JSON.parse(JSON.stringify(s));
    const cutter = realm.ships![0];
    const twin = {...cutter, id:realm.nextId++, path:[...cutter.path], order:{...cutter.order}};
    realm.ships!.push(twin);
    const near=choice!=='far', picks=surveyOffers(realm,cutter);
    const offer=picks.find(t=>t.work===(near?'driftwood':'sketch'));
    assert.ok(offer,JSON.stringify(picks));
    assert.equal(offer.pay,near?'+7 timber':'+3 gold');
    assert.equal(exploreRiver(realm,cutter,near,offer.ticket),'');
    assert.equal(exploreRiver(realm,twin,near,offer.ticket),'');
    sail(realm,1);
    if(choice==='overflow')realm.kingdoms[0].res.timber=400;
    const before={...realm.kingdoms[0].res};
    const resumed:State=JSON.parse(JSON.stringify(realm));
    assert(canResume(resumed));
    sail(resumed,60);
    const res=resumed.kingdoms[0].res;
    assert.equal(res.gold-before.gold,near?(choice==='overflow'?2:0):3);
    assert.equal(res.timber-before.timber,choice==='near'?7:0);
    assert.equal(new Set(resumed.riverCharts).size,4);
    assert.equal(resumed.riverCharts?.length,4);
    assert.equal(openingTrade(resumed,resumed.buildings.find(b=>b.id===dock.id)!),3);
  }
  assert.equal(new Set(s.riverCharts).size,3);
  assert.equal(openingTrade(s,dock),3);
  assert.equal(queueShip(s,dock,'barge'),'');
  sail(s,SHIPS.barge.time/DT);
  const barge=s.ships![1];
  assert.equal(tradeForecast(s,barge),3);
  const quote=tradeRoute(s,dock);
  assert.deepEqual(tradeRun(s,barge),quote);
  assert.equal(quote.bonus,1);
  for(let i=0;i<100&&!barge.earned;i++) sail(s,1);
  assert.equal(barge.earned,3);
  const startTick=s.tick, initial=s.kingdoms[0].res.gold;
  for(let i=0;i<100&&barge.earned===3;i++) sail(s,1);
  const elapsed=(s.tick-startTick)*DT, paid=s.kingdoms[0].res.gold-initial;
  assert.equal(paid,quote.gold);
  assert.ok(Math.abs(elapsed-quote.seconds)<1e-8);
  assert.equal(quote.perMinute,Math.round(60*paid/elapsed));
  assert.equal(orderShip(s,barge,'trade',dock.x+3,dock.y),'');
  assert.equal(tradeForecast(s,barge),1);
  const short=tradeRun(s,barge)!;
  assert.equal(short.bonus,0);
  const before=s.kingdoms[0].res.gold;
  sail(s,Math.round(short.seconds/DT));
  assert.equal(s.kingdoms[0].res.gold-before,1);
  assert.equal(short.perMinute,Math.round(60/short.seconds));
}

// Changing destinations while paused schedules the next run. It must not
// replace, revalue or immediately pay the cargo already on the way home.
for (const recall of [false, true]) {
  const {s,dock}=start();
  assert.equal(queueShip(s,dock,'barge'),'');
  sail(s,SHIPS.barge.time/DT);
  const barge=s.ships![1], gold=s.kingdoms[0].res.gold;
  for (let i=0;i<50 && !barge.cargo;i++) sail(s,1);
  sail(s,2);
  assert.equal(barge.cargo,1);
  const homeward=[...barge.path];
  s.explored.fill(1);
  assert.equal(orderShip(s,barge,'trade',dock.x+7,y),'');
  assert.equal(orderShip(s,barge,'return'),'');
  assert.equal(orderShip(s,barge,'trade',dock.x+6,y),'');
  assert.equal(barge.cargo,1);
  assert.deepEqual(barge.path,homeward);
  assert.equal(tradeForecast(s,barge),1);
  assert.equal(tradeRun(s,barge)?.gold,2);
  if (recall) assert.equal(orderShip(s,barge,'return'),'');
  const resumed:State=JSON.parse(JSON.stringify(s));
  assert(canResume(resumed));
  const ship=resumed.ships![1], res=resumed.kingdoms[0].res;
  for (let i=0;i<50 && ship.cargo;i++) {
    assert.equal(res.gold,gold);
    sail(resumed,1);
  }
  assert.equal(ship.x,dock.x+.5);
  assert.equal(ship.cargo,0);
  assert.equal(ship.earned,1);
  assert.equal(res.gold,gold+1);
  assert.deepEqual(ship.receipt,{gold:1,stone:0,time:resumed.time});
  if (recall) {
    assert.equal(ship.order.kind,'hold');
    sail(resumed,80);
    assert.equal(res.gold,gold+1);
  } else {
    assert.equal(ship.order.tx,dock.x+6);
    assert.equal(ship.order.inbound,false);
    sail(resumed,Math.round(tradeRun(resumed,ship)!.seconds/DT));
    assert.equal(ship.earned,3);
    assert.equal(res.gold,gold+3);
  }
}

// Quoted income compensates for a longer time at risk, even before a charter.
{
  const {s}=start();
  const quotes=[3,6,9,12,18].map(steps=>tradeFigures(s,0,steps));
  assert.deepEqual(quotes.map(q=>q.gold),[1,2,3,5,8]);
  assert(quotes[3].perMinute>quotes[0].perMinute);
  assert(quotes[4].perMinute>quotes[3].perMinute);
}
// Chartered barges pick up stone only on long routes. The load survives
// a redirect and reload. Storage is checked at the dock, in whole lots.
for (const [steps,space,load,stone,sale] of [
  [11,8,0,0,0], [12,8,4,4,0], [17,0,4,0,1], [18,8,8,8,0], [18,6,8,4,1], [18,2,8,0,2]
]) {
  const {s,dock}=start(), k=s.kingdoms[0];
  s.terrain[y*s.w+23]=s.terrain[y*s.w+24]=T.WATER;
  s.explored.fill(1);
  assert.equal(tradeFigures(s,0,steps).stone,0);
  s.riverCharts=[10,14,18].map(x=>y*s.w+x);
  assert.equal(tradeFigures(s,1,steps).stone,0);
  assert.equal(queueShip(s,dock,'barge'),'');
  sail(s,SHIPS.barge.time/DT);
  const barge=s.ships![1], gold=k.res.gold;
  assert.equal(orderShip(s,barge,'trade',dock.x+steps,y),'');
  const quote=tradeRun(s,barge)!;
  assert.equal(quote.stone,load);
  assert.equal(quote.gold,Math.floor(steps/3)+1+(steps>=18?2:steps>=12?1:0));
  for (let i=0;i<120 && !barge.cargo;i++) sail(s,1);
  assert.equal(barge.cargo,quote.gold);
  assert.equal(barge.stoneCargo,load);
  assert.equal(barge.receipt,undefined);
  assert.equal(orderShip(s,barge,'trade',dock.x+3,y),'');
  assert.equal(tradeRun(s,barge)?.stone,0);
  assert.equal(orderShip(s,barge,'return'),'');
  sail(s,2);
  const before=storeCap(s,k)-space;
  k.res.stone=before;
  const resumed:State=JSON.parse(JSON.stringify(s));
  assert(canResume(resumed));
  const ship=resumed.ships![1], res=resumed.kingdoms[0].res;
  assert.equal(ship.stoneCargo,load);
  for (let i=0;i<120 && ship.cargo;i++) {
    assert.equal(res.stone,before);
    assert.equal(res.gold,gold);
    sail(resumed,1);
  }
  const receipt={gold:quote.gold+sale,stone,time:resumed.time};
  assert.deepEqual(ship.receipt,receipt);
  assert.equal(ship.stoneCargo,0);
  assert.equal(ship.stoneEarned,stone);
  assert.equal(ship.earned,receipt.gold);
  assert.equal(orderShip(resumed,ship,'return'),'');
  sail(resumed,10);
  assert.deepEqual(ship.receipt,receipt);
  assert.equal(res.stone,before+stone);
  assert.equal(res.gold,gold+receipt.gold);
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
// Choose a supply shipment or a map sale. Settle only at the quoted
// destination after loading an in-flight save. Expired quotes cannot switch
// the selected course to some new tile that happens to be in the same slot.
for (const variant of ['near','far','overflow','legacy'] as const) {
  const {s,v}=start(), k=s.kingdoms[0];
  k.res.timber=100;
  const [far,near]=surveyOffers(s,v);
  assert.equal(near.pay,'+12 timber');
  assert.equal(far.pay,'+5 gold');
  const before={...k.res};
  const patrol=JSON.stringify(v.order);
  assert.ok(exploreRiver(s,v,false,'stale'));
  assert.equal(JSON.stringify(v.order),patrol);
  const pick=variant==='far'?far:near;
  assert.equal(exploreRiver(s,v,variant!=='far',pick.ticket),'');
  sail(s,1);
  assert.deepEqual(k.res,before);
  if(variant==='legacy') delete v.order.contract;
  if(variant==='overflow') k.res.timber=400;
  const resumed:State=JSON.parse(JSON.stringify(s));
  assert(canResume(resumed));
  sail(resumed,32);
  const after=resumed.kingdoms[0].res;
  assert.equal(after.gold-before.gold,variant==='far'?5:variant==='overflow'?4:0);
  assert.equal(after.timber,variant==='overflow'?400:variant==='near'?112:100);
  assert.deepEqual(resumed.riverCharts,[pick.y*s.w+pick.x]);
  assert.equal(resumed.surveyGrant,'ready');
}

// Even across two outstanding orders for the same stop, pay only one crew.
{
  const {s,v}=start(), k=s.kingdoms[0];
  const twin={...v, id:s.nextId++, path:[...v.path], order:{...v.order}};
  s.ships!.push(twin);
  const gold=k.res.gold;
  assert.equal(exploreRiver(s,v),'');
  assert.equal(exploreRiver(s,twin),'');
  sail(s,45);
  assert.equal(k.res.gold-gold,5);
  assert.equal(s.riverCharts?.length,1);
}
console.log('Voyages passed for fog, routes, rewards, charter earnings, reloads, cancellation and edge tiles.');

// Launch and quote must agree even if the last tile adds no value.
for (const depth of [3,4,5,6,7]) {
  const {s,dock}=start();
  for(let i=0;i<s.explored.length;i++)s.explored[i]=Number(i%s.w<=dock.x+depth);
  for(let x=dock.x+depth+1;x<s.w;x++)s.terrain[y*s.w+x]=T.GRASS;
  const quote=tradeRoute(s,dock);
  assert.equal(quote.steps,depth>=6?6:3);
  assert.equal(quote.gold,tradeFigures(s,0,depth).gold);
  assert.equal(queueShip(s,dock,'barge'),'');
  sail(s,SHIPS.barge.time/DT);
  const barge=s.ships![1];
  assert.deepEqual(tradeRun(s,barge),quote);
  sail(s,Math.round(quote.seconds/DT)+1);
  assert.equal(barge.earned,quote.gold);
}
