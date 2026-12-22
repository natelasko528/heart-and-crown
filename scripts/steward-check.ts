// npx tsx scripts/steward-check.ts
import assert from 'node:assert/strict';
import { DT, RES, type BType } from '../src/sim/data';
import { canPlace, computeRates, costOfB, costOfU, demolish, newGame, placeBuilding, step, trainCompany, type State } from '../src/sim/sim';
import { adjustPlan, balanceHistory, entry, jobs, KIT, orderKits, queueSite, setPriority, staffed, stewardTick, trainingLanes, validateSteward } from '../src/sim/steward';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import '../src/sim/missions';
import '../src/sim/ai';

const fresh = () => newGame({seed:1739,difficulty:1,size:'small',tutorial:false,pace:'short'});
const restore = (s: State): State => JSON.parse(JSON.stringify(s));
function plot(s: State, type: BType) {
  const k = s.kingdoms[0];
  for (let x=0; x<s.w; ++x) for(let y=0; y<s.h; ++y) {
    if (!canPlace(s,k,type,x,y) && !k.worksPlan?.sites.some(p=>p.x===x && p.y===y)) return {type,x,y};
  }
  throw Error('No open site for '+type);
}
function build(s: State, type: BType) {
  const { x, y } = plot(s,type);
  return placeBuilding(s,s.kingdoms[0],type,x,y,true)!;
}
{
  const s=fresh(), k=s.kingdoms[0];
  assert(looksLikeSave(s) && canResume(s));
  build(s,'farm'); build(s,'lumber'); build(s,'barracks');
  k.pop = 3;
  k.rates=computeRates(s,k);
  const base=k.rates.net;
  assert.equal(k.rates.need,5);
  assert(setPriority(s,k,'food'));
  assert.equal(staffed(k,'farm'),1);
  assert.equal(staffed(k,'barracks'),1/3);
  assert.equal(jobs(s,k,'food').filled+jobs(s,k,'timber').filled+staffed(k,'barracks'),3);
  assert(k.rates.net.food>base.food && k.rates.net.timber<base.timber);
  assert(setPriority(s,k,'timber'));
  assert(k.rates.net.food<base.food && k.rates.net.timber>base.timber);
  assert(!setPriority(s,k,'money'));
  assert(setPriority(s,k,'equal'));
  assert.deepEqual(k.rates.net,base);
  k.pop=5;
  assert(setPriority(s,k,'food'));
  assert.equal(staffed(k,'lumber'),1);
  assert(looksLikeSave(restore(s)));
}
{
  const s=fresh(), k=s.kingdoms[0];
  build(s,'barracks'); const second=build(s,'barracks');
  k.pop=10; k.res.food=200; k.res.timber=200;
  assert.equal(trainingLanes(s,k),2);
  for(let i=0;i<3;i++) assert.equal(trainCompany(s,k,'militia'),'');
  step(s);
  assert.deepEqual(k.training.map(t=>t.t),[10-DT,10-DT,10]);
  demolish(s,second);
  step(s);
  assert.equal(k.training[1].t,10-DT);
  build(s,'barracks');
  for(let i=0;i<10/DT-2;i++)step(s);
  assert.equal(k.training.length,2);
  assert.equal(k.training[1].t,10);
  step(s);
  assert.deepEqual(k.training.map(t=>t.t),[10-DT]);
  assert.equal(s.companies.filter(c=>c.owner===0).length,2);
}
{
  const s=fresh(), k=s.kingdoms[0];
  build(s,'barracks'); k.res.iron=12;
  const pristine=JSON.stringify(k);
  assert(!orderKits(s,k,KIT.limit+1));
  assert.equal(JSON.stringify(k),pristine);
  assert(orderKits(s,k,2));
  assert(!orderKits(s,k,KIT.limit));
  step(s); assert.equal(k.smithy?.elapsed,0);
  k.techs.push('iron_working');
  const timber=k.res.timber;
  for(let i=1;i<KIT.ticks;i++) { s.tick++; stewardTick(s,k); }
  assert.equal(k.smithy?.kits,0);
  assert.equal(k.res.timber,timber);
  const resumed=restore(s), owner=resumed.kingdoms[0];
  resumed.tick++; stewardTick(resumed,owner);
  assert.deepEqual(owner.smithy,{kits:1,remaining:1,elapsed:0});
  assert.equal(owner.res.timber,timber-KIT.timber);
  assert.equal(owner.res.iron,12-KIT.iron);
  assert.equal(costOfU(owner,'archers').gold,25); // archers cost 35 gold, a kit takes 10 off
  assert.equal(costOfU(owner,'militia').timber,20);
  owner.res.food=0;
  assert(trainCompany(resumed,owner,'militia'));
  assert.equal(owner.smithy?.kits,1);
  owner.res.food=100;
  assert.equal(trainCompany(resumed,owner,'militia'),'');
  assert.equal(owner.smithy?.kits,0);
  assert.equal(owner.res.timber,timber-KIT.timber-20);
  assert(orderKits(resumed,owner,0));
  assert.equal(owner.smithy?.remaining,0);
}
{
  const s=fresh(), k=s.kingdoms[0], before={...k.res};
  const a=plot(s,'farm');
  assert.equal(queueSite(s,k,a),'');
  assert(queueSite(s,k,a));
  const b=plot(s,'lumber');
  assert.equal(queueSite(s,k,b),'');
  const c=plot(s,'cottage');
  assert.equal(queueSite(s,k,c),'');
  assert(adjustPlan(s,k,'up',b.y*s.w+b.x));
  assert(adjustPlan(s,k,'cancel',c.y*s.w+c.x));
  assert(!adjustPlan(s,k,'cancel',c.y*s.w+c.x));
  assert.deepEqual(before,k.res);
  assert(adjustPlan(s,k,'start',0));
  assert(looksLikeSave(restore(s)) && canResume(s));
  const edited=restore(s), ruler=edited.kingdoms[0];
  assert(adjustPlan(edited,ruler,'up',a.y*edited.w+a.x));
  assert.deepEqual(ruler.worksPlan?.sites,[a,b]);
  assert(adjustPlan(edited,ruler,'cancel',b.y*edited.w+b.x));
  assert.deepEqual(ruler.worksPlan?.sites,[a]);
  assert.deepEqual(ruler.res,before);
  assert(looksLikeSave(edited));
  const saved=restore(s), owner=saved.kingdoms[0];
  owner.res.timber=0;
  saved.tick=5; stewardTick(saved,owner);
  assert.deepEqual(owner.worksPlan?.sites,[b,a]);
  owner.res.timber=100;
  const quote=costOfB(saved,owner,b.type);
  saved.tick+=5; stewardTick(saved,owner);
  assert.equal(owner.res.timber,100-quote.timber!);
  assert.deepEqual(owner.worksPlan?.sites,[a]);
  const started=saved.buildings.find(v=>v.x===b.x && v.y===b.y)!;
  assert.equal(started.type,b.type);
  saved.tick+=5; stewardTick(saved,owner);
  assert.deepEqual(owner.worksPlan?.sites,[a],'second job must wait for builder');
  started.prog=1;
  placeBuilding(saved,owner,'cottage',a.x,a.y,true);
  saved.tick+=5; stewardTick(saved,owner);
  assert.equal(owner.worksPlan?.running,false);
  assert.equal(owner.res.timber,100-quote.timber!);
  saved.kingdoms[0].worksPlan!.sites[0].x=-1;
  assert(!looksLikeSave(saved));
}
{
  const s=fresh(), k=s.kingdoms[0];
  // Capture actual inventory endpoints using the full simulation. A purchase
  // on a sample tick must affect the live figure without rewriting the ledger.
  assert.equal(balanceHistory(s,k,'timber').change,0);
  step(s);
  const opening={...k.res};
  while (s.tick<10/DT) step(s);
  const sampled={...k.res};
  assert.equal(k.ledger?.length,2);
  assert.deepEqual(k.ledger?.[0].stock,RES.map(key=>opening[key]));
  assert.deepEqual(k.ledger?.[1].stock,RES.map(key=>sampled[key]));
  const quote=costOfB(s,k,'farm');
  const {x,y}=plot(s,'farm');
  assert(placeBuilding(s,k,'farm',x,y));
  assert.equal(k.res.timber,sampled.timber-quote.timber!);
  const timber=balanceHistory(s,k,'timber');
  assert.equal(timber.rows.length,2);
  assert.equal(timber.change,k.res.timber-opening.timber);
  assert(timber.change<0 && timber.net>0);
  assert.deepEqual(k.ledger?.[1].stock,RES.map(key=>sampled[key]));
  step(s);
  const saved=restore(s);
  for (const r of RES) {
    const trend=balanceHistory(s,k,r);
    assert.equal(trend.rows.length,3);
    assert.equal(trend.current,k.res[r]);
    assert.equal(trend.change,k.res[r]-opening[r]);
    assert(Math.abs(trend.net-k.rates.net[r]*60)<1e-7);
    assert.deepEqual(balanceHistory(saved,saved.kingdoms[0],r),trend);
  }
}
{
  const s=fresh(), k=s.kingdoms[0];
  build(s,'farm'); k.rates=computeRates(s,k);
  for(let i=0;i<70;i++) { s.tick+=10/DT; stewardTick(s,k); }
  assert.equal(k.ledger?.length,61);
  assert(validateSteward(s,k));
  const sample=entry(s,k);
  for (const [i,r] of RES.entries()) assert(Math.abs(sample.income[i]-sample.expense[i]-k.rates.net[r]*60)<1e-7);
  k.ledger![0].stock.length=0;
  assert(!looksLikeSave(s));
}
{
  const s=fresh(), k=s.kingdoms[0]; s.multiplayer=true;
  build(s,'barracks'); build(s,'barracks');
  assert.equal(trainingLanes(s,k),1);
  assert(!setPriority(s,k,'food'));
  assert(!orderKits(s,k,1));
  assert(queueSite(s,k,plot(s,'farm')));
  stewardTick(s,k);
  assert.equal(k.ledger,undefined);
}
console.log('Steward passed. Worker conservation, parallel recruitment, smithy, saved plans, history and online isolation.');
