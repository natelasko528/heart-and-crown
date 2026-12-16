// First paid worksite of each type, including the two hills and tied farms on #1739.
import assert from 'node:assert/strict';
import { ARMY } from '../src/sim/data';
import { canResume } from '../src/sim/checkpoint';
import { chooseOpening } from '../src/sim/missions';
import {
  armyCap, armyInfo, computeRates, demolish, foundingBenefit, foundingLabel, foundingSite, FOUNDING_TIMBER, FRONTIER_GOLD_PER_MIN,
  getB, isDone, newGame, placeBuilding, rushBuilding, rushPrice, setResearch, siteWorkers, startUpgrade, step, storeCap, trainCompany, type State,
} from '../src/sim/sim';

const opts = {seed:1739, size:'small', difficulty:1, tutorial:false} as const;
function fresh() {
  const s=newGame(opts);
  assert.ok(chooseOpening(s,'hearth'));
  return s;
}
function reload(s:State): State {
  const copy=JSON.parse(JSON.stringify(s));
  assert.ok(canResume(copy));
  return copy;
}
function close(a:number,b:number) { assert.ok(Math.abs(a-b)<1e-7, a+' vs '+b); }
const gold = (s:State) => s.kingdoms[0].rates.parts.gold
  .reduce((sum,[name,n])=>name.startsWith('Frontier ')?sum + 60*n:sum,0);

for(const [type,local,frontier] of [
  ['farm','+2 housing','+1 army slot'],
  ['lumber','+15 timber once','+6 learning/min'],
  ['quarry','+20 stone once','+3 gold/min'],
] as const) {
  assert.equal(foundingLabel(type,'local'),local);
  assert.equal(foundingLabel(type,'frontier'),frontier);
}
assert.equal(foundingLabel('market','local'),'');
const old = newGame(opts);
assert.equal(foundingSite(old,'farm',3,6),undefined);
assert.ok(placeBuilding(old,old.kingdoms[0],'farm',3,6));
assert.equal(old.founding,undefined);
for(const mode of ['tutorial','headless'] as const) {
  const s=fresh();
  s[mode]=true;
  assert.equal(foundingSite(s,'farm',3,6),undefined);
  assert.ok(placeBuilding(s,s.kingdoms[0],'farm',3,6));
  assert.equal(s.founding,undefined);
}

const preview=fresh(), k=preview.kingdoms[0];
const before=JSON.stringify(preview);
assert.equal(foundingSite(preview,'quarry',6,7),'local');
assert.equal(foundingSite(preview,'quarry',7,7),'frontier');
assert.equal(foundingSite(preview,'farm',3,6),'local');
assert.equal(foundingSite(preview,'farm',3,7),'frontier');
assert.equal(foundingSite(preview,'cottage',3,6),undefined);
assert.equal(JSON.stringify(preview),before);
assert.equal(placeBuilding(preview,k,'quarry',k.hx,k.hy),null);
assert.equal(preview.founding,undefined);
const free=placeBuilding(preview,k,'farm',3,6,true)!;
assert.equal(foundingBenefit(preview,free),undefined);
demolish(preview,free);
assert.equal(foundingSite(preview,'farm',3,6),'local');

for(const [type,x,y] of [['farm',3,6],['lumber',4,3],['quarry',6,7]] as const) {
  const s=fresh(), me=s.kingdoms[0];
  const b=placeBuilding(s,me,type,x,y)!;
  assert.equal(foundingBenefit(s,b),'local');
  assert.equal(foundingSite(s,type,x,y),undefined);
  const busy=reload(s), first=getB(busy,b.id)!;
  // A control save with the same construction isolates the bonus from passive production.
  delete s.founding;
  for(let i=0;i<65;i++) {
    step(busy); step(s);
    const active=isDone(first);
    close(busy.kingdoms[0].res.timber-me.res.timber,active && type==='lumber'?FOUNDING_TIMBER:0);
    close(busy.kingdoms[0].res.stone-me.res.stone,active && type==='quarry'?20:0);
    close(busy.kingdoms[0].rates.popCap-me.rates.popCap,active && type==='farm'?2:0);
    assert.equal(me.rates.need-busy.kingdoms[0].rates.need,isDone(first)?1:0);
  }
  assert.ok(isDone(first));
  assert.equal(busy.toasts.filter(t=>t.kind==='good' && t.text.includes(foundingLabel(type,'local'))).length,1);
  const paid=reload(busy);
  const finished=getB(paid,b.id)!;
  assert.ok(rushBuilding(paid,paid.kingdoms[0],finished));
  assert.equal(foundingBenefit(paid,finished),'local');
  demolish(paid,finished);
  assert.equal(foundingBenefit(paid,finished),undefined);
  assert.equal(foundingSite(paid,type,x,y),undefined);
  assert.equal(paid.kingdoms[0].rates.need,0);
  const rebuilt=placeBuilding(paid,paid.kingdoms[0],type,x,y)!;
  assert.equal(rushBuilding(paid,paid.kingdoms[0],rebuilt),'');
  assert.equal(paid.kingdoms[0].rates.need,me.rates.need);
  assert.equal(paid.kingdoms[0].rates.popCap,me.rates.popCap);
  assert.equal(paid.toasts.filter(t=>t.text.includes(foundingLabel(type,'local'))).length,1);
}

const race=fresh(), player=race.kingdoms[0];
const home=placeBuilding(race,player,'farm',3,6)!;
const other=placeBuilding(race,player,'farm',3,7)!;
const afterPayment=player.res.timber;
assert.equal(foundingBenefit(race,other),undefined);
assert.equal(rushBuilding(race,player,other),'');
close(player.res.timber,afterPayment);
assert.equal(rushBuilding(race,player,home),'');
assert.ok(rushBuilding(race,player,home));
close(player.res.timber,afterPayment);
assert.equal(player.rates.popCap,10);
assert.equal(player.rates.capCompanies,ARMY.base);
close(gold(race),0);
assert.equal(siteWorkers(race,home),1);
assert.equal(siteWorkers(race,other),2);
assert.equal(player.rates.need,3);
const lost=placeBuilding(race,player,'lumber',4,3)!;
demolish(race,lost);
assert.ok(rushBuilding(race,player,lost));
assert.equal(foundingSite(race,'lumber',4,3),undefined);
for(const [type,x,y,res] of [['lumber',4,3,'timber'],['quarry',6,7,'stone']] as const) {
  const full=fresh(), keeper=full.kingdoms[0];
  const site=placeBuilding(full,keeper,type,x,y)!;
  keeper.res[res]=storeCap(full,keeper);
  const balance=keeper.res.gold-rushPrice(site);
  assert.equal(rushBuilding(full,keeper,site),'');
  close(keeper.res[res],storeCap(full,keeper));
  close(keeper.res.gold,balance+5);
  assert.ok(full.toasts.some(t=>t.text.includes('Sold for 5 gold')));
}

// Full, partial and exact fits use the same forecast as construction.
for(const space of [0,1,10,19,20,21]){
  const state=fresh(), k=state.kingdoms[0];
  k.res.stone=storeCap(state,k)-space;
  const preview=foundingLabel('quarry','local',state);
  if(space===10)assert.equal(preview,'+10 stone · +2.5 gold once');
  const b=placeBuilding(state,k,'quarry',6,7)!;
  const gold=k.res.gold-rushPrice(b);
  assert.equal(rushBuilding(state,k,b),'');
  close(k.res.stone,storeCap(state,k)-Math.max(0,space-20));
  close(k.res.gold,gold+Math.max(0,20-space)/4);
  assert(!state.toasts.some(t=>t.text.includes('Full stores')));
  assert.ok(rushBuilding(state,k,b),'No duplicate sale');
}
const map=fresh(), kingdom=map.kingdoms[0];
for(const [type,x,y] of [['quarry',7,7],['farm',3,7],['lumber',3,3]] as const) {
  const b=placeBuilding(map,kingdom,type,x,y)!;
  assert.equal(foundingBenefit(map,b),'frontier');
}
close(gold(map),0);
assert.equal(kingdom.rates.capCompanies,ARMY.base);
assert.equal(kingdom.rates.learning,0.6);
for(let i=0;i<65;i++) step(map);
const standing=reload(map), land=standing.kingdoms[0];
close(gold(standing),FRONTIER_GOLD_PER_MIN);
close(land.rates.learning,0.7);
assert.equal(land.rates.capCompanies,ARMY.base+1);
assert.equal(armyCap(land,99),ARMY.max);
assert.ok(armyInfo(standing,land).sum.includes('frontier farm'));
for (const type of ['lumber','quarry','farm'] as const) {
  assert.equal(standing.toasts.filter(t=>t.kind==='good' && t.text.includes(foundingLabel(type,'frontier'))).length,1);
}
const local=fresh(), town=local.kingdoms[0];
const hill=placeBuilding(local,town,'quarry',6,7)!;
const field=placeBuilding(local,town,'farm',3,6)!;
const wood=placeBuilding(local,town,'lumber',4,3)!;
assert.equal(town.rates.need,0);
for(let i=0;i<65;i++) step(local);
assert.deepEqual([hill,field,wood].map(b=>siteWorkers(local,b)),[2,1,1]);
assert.equal(town.rates.need,4);
assert.equal(land.rates.need,7);
assert.equal(town.rates.popCap-land.rates.popCap,2);
assert.equal(town.rates.capCompanies,ARMY.base);
assert.ok(town.rates.parts.pop.some(([name,n])=>name==='Local farm' && n===2));
assert.ok(town.rates.labour!>land.rates.labour!);
// Compare at equal population to isolate staffing and frontier gold from taxes.
const near=computeRates(local,{...town,pop:5});
const far=computeRates(standing,{...land,pop:5});
close(near.staff,1);
close(far.staff,5/7);
assert.ok(near.net.food>far.net.food);
close((far.net.gold-near.net.gold)*60,FRONTIER_GOLD_PER_MIN);
console.log('Three sites, local vs frontier. Jobs',town.rates.need,land.rates.need,
  'Housing',town.rates.popCap,land.rates.popCap,'Army',town.rates.capCompanies,land.rates.capCompanies);

// A more labour-intensive specialisation still saves one worker after reload.
for(let i=0;i<245;i++) step(local);
assert.ok(town.pop>land.rates.popCap);
town.era=1;
town.techs.push('masonry');
assert.equal(startUpgrade(local,town,hill,2),'');
assert.equal(siteWorkers(local,hill),2);
const upgrading=reload(local), upgraded=getB(upgrading,hill.id)!;
for(let i=0;i<80;i++) step(upgrading);
assert.equal(upgraded.tier,2);
assert.equal(siteWorkers(upgrading,upgraded),3);
assert.equal(upgrading.kingdoms[0].rates.need,5);
assert.equal(upgrading.toasts.filter(t=>t.text.includes('+15 timber')).length,1);
assert.equal(upgrading.toasts.filter(t=>t.text.includes('+20 stone')).length,1);
demolish(upgrading,upgraded);
assert.equal(upgrading.kingdoms[0].rates.need,2);

// Isolate ten seconds of actual income and study progress from ordinary rates.
delete map.founding;
kingdom.rates=computeRates(map,kingdom);
assert.ok(setResearch(map,kingdom,'militia_drill'));
assert.ok(setResearch(standing,land,'militia_drill'));
for(let i=0;i<50;i++) { step(standing); step(map); }
close(land.res.gold-kingdom.res.gold,FRONTIER_GOLD_PER_MIN*10/60);
close(land.rprog-kingdom.rprog,6*10/60);

// Queue the extra company at the frontier, then verify the cap after demolition.
const army=reload(standing), captain=army.kingdoms[0];
for(let i=0;i<ARMY.base;i++) assert.equal(trainCompany(army,captain,'militia'),'');
for(let i=0;i<150 && captain.pop<5;i++) step(army);
assert.equal(trainCompany(army,captain,'militia'),'');
assert.match(trainCompany(army,captain,'militia'),/Company limit/);
demolish(army,getB(army,army.founding!.farm!)!);
assert.equal(armyInfo(army,captain).cap,ARMY.base);
assert.equal(armyInfo(army,captain).free,0);
assert.match(trainCompany(army,captain,'militia'),/Company limit/);

for(const type of ['quarry','lumber','farm'] as const) demolish(standing,getB(standing,standing.founding![type]!)!);
close(gold(standing),0);
close(land.rates.learning,0.6);
assert.equal(land.rates.capCompanies,ARMY.base);
const rebuilt=placeBuilding(standing,land,'quarry',7,7)!;
assert.equal(foundingBenefit(standing,rebuilt),undefined);
assert.equal(rushBuilding(standing,land,rebuilt),'');
close(gold(standing),0);
console.log('First farm, quarry and lumber pass. Local housing, stone and timber. Frontier recruiting, research and income.');
