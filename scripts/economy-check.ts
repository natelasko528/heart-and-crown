import assert from 'node:assert/strict';
import { trainingSeconds, foodReserve, EVENTS, cottageLoyDelta, demolish, computeRates, newGame, step, canPlace, placeBuilding, setResearch, startUpgrade, upgradeInfo, upgradeEffect, trade, tradeQuote, costOfB, ruinsInfo, rebuildRuins, trainCompany, makePeace, stageBill, stageSecs, fundCathedral } from '../src/sim/sim';
import { objectiveStep, chooseOpening, chooseRoad, roadWait, builtText, buildingNow, baseOutput, baseYield } from '../src/sim/missions';
import { B, EDICTS, TIERS, DT } from '../src/sim/data';
import { demolitionStorage, missionHook, storeCap } from '../src/sim/sim';
import { chapterInfo } from '../src/sim/missions';
import '../src/sim/ai';
const opts={seed:1739,difficulty:1,size:'small',tutorial:false,pace:'short'} as const;
// Receipts must match the actual stock change even after spending and reloading.
for (const [stock,gold,receipt] of [
  [399,24,'+1 timber, +1 stone, +24 gold (sold 54 timber and 24 stone)'],
  [400,24.58,'+24.58 gold (sold 55 timber and 25 stone)'],
  [345,0,'+55 timber, +25 stone'],
] as const) {
  const s=newGame(opts), k=s.kingdoms[0];
  assert(chooseOpening(s,'cathedral'));
  assert(placeBuilding(s,k,'quarry',6,7));
  assert(placeBuilding(s,k,'lumber',4,3));
  k.techs.push('masonry');
  Object.assign(k.res,{timber:stock,stone:stock});
  const before=k.res.gold;
  assert.equal(chapterInfo(0,s).reward,receipt.replace('sold','would sell'));
  missionHook(s);
  assert.equal(k.res.timber,Math.min(400,stock+55));
  assert.equal(k.res.stone,Math.min(400,stock+25));
  assert.equal(k.res.gold,before+gold);
  assert.equal(s.toasts.find(t=>t.title==='Chapter 1 complete')?.reward,receipt);
  const paid={...k.res};
  missionHook(s);
  assert.deepEqual(k.res,paid);
  step(s);
  assert.equal(k.res.timber,paid.timber);
  assert.equal(k.res.stone,paid.stone);
  k.res.timber=k.res.stone=0;
  assert.equal(chapterInfo(0,JSON.parse(JSON.stringify(s))).reward,receipt);
  console.log('Chapter 1 at',stock,receipt);
}
{
  const s=newGame(opts), k=s.kingdoms[0];
  const b=placeBuilding(s,k,'granary',4,6)!;
  assert.equal(demolitionStorage(s,b),undefined);
  for(let n=0;n<100&&b.prog<1;n++) step(s);
  assert.equal(storeCap(s,k),700);
  assert.match(B.granary.desc,/300 more each of timber, stone and iron/);
  assert.match(buildingNow(s,k,b),/700 each/);
  assert.deepEqual(demolitionStorage(s,b)?.losses,[]);
  Object.assign(k.res,{stone:600,iron:660});
  assert.deepEqual(demolitionStorage(s,b),{foodCap:250,yard:400,losses:['200 stone','260 iron']});
  k.res.food=490;
  assert.deepEqual(demolitionStorage(s,b)?.losses,['240 food','200 stone','260 iron']);
  demolish(s,b);
  step(s);
  assert.deepEqual([k.res.food,k.res.stone,k.res.iron],[250,400,400]);
}
const s=newGame(opts), k=s.kingdoms[0];
// First reach the Exchange and Merchant Charter by paying normal prices.
assert(chooseOpening(s,'cathedral'));
function until(predicate:()=>boolean){
  for(let i=0;!predicate();i++){assert(!s.over&&i<4000,JSON.stringify({over:s.over,time:s.time,res:k.res,tech:k.techs})); step(s);}
}
function study(id:string) {
  assert(setResearch(s,k,id),id);
  until(()=>k.techs.includes(id));
}
for(const [type,x,y] of [['lumber',4,3],['farm',3,6],['quarry',6,7]] as const) assert(placeBuilding(s,k,type,x,y));
const market=placeBuilding(s,k,'market',4,6); assert(market);
study('masonry');study('forestry');study('crop_rotation');study('feudalism');study('guilds');
until(()=>!startUpgrade(s,k,market,3));
study('merchant_charter');
until(()=>market.tier===3);
const initial=tradeQuote(s,k,'iron',true);
assert.equal(trade(s,k,'iron',true),'');
const sale=tradeQuote(s,k,'iron',false);
assert.ok(sale.gold < initial.gold);
assert.equal(trade(s,k,'iron',false),'');
console.log('Chartered Exchange: buy',initial.gold,'resell',sale.gold);

// Try a round trip at fractional pressure and both extremes of demand.
// The upper tiers, other resources and extra markets also affect spreads.
for(const era of [1,2,3]){
  const trial=structuredClone(s), realm=trial.kingdoms[0];
  realm.era=era;
  for(let i=0; i<3; i++) trial.buildings.push({...market,id:trial.nextId++});
  for(const res of ['food','timber','stone','iron'] as const) {
    for(const pressure of [-10,-2,-1.5,-.15,0,.1,1.5,4,10]){
      realm.mkt={[res]:pressure};
      const buy=tradeQuote(trial,realm,res,true);
      realm.mkt[res]=pressure+1;
      const sell=tradeQuote(trial,realm,res,false);
      assert(sell.gold<=buy.gold,JSON.stringify({era,res,pressure,buy,sell}));
    }
  }
}
k.res.gold=Math.max(250,k.res.gold);
const gold=k.res.gold, iron=k.res.iron, tick=s.tick;
for(let i=0;i<100;i++) {
  assert.equal(trade(s,k,'iron',true),'');
  assert.equal(trade(s,k,'iron',false),'');
  assert.equal(k.res.iron,iron);
  assert.equal(k.mkt?.iron,0);
  assert(k.res.gold<=gold);
}
assert.equal(s.tick,tick);
console.log('100 iron round trips:',k.res.gold-gold,'gold, no elapsed ticks');

// An initial pledge must be meaningful, including when paused and reloaded.
chooseRoad(s,'learning');
assert.equal(k.road,'learning');
chooseRoad(s,'conquest');
assert.equal(k.road,'learning');
assert.equal(roadWait(s),60);
const replay=JSON.parse(JSON.stringify(s));
assert.equal(roadWait(replay),60);
for(let i=0;i<300;i++) step(replay);
assert.equal(roadWait(replay),0);
chooseRoad(replay,'conquest');
chooseRoad(replay,'cathedral');
assert.equal(replay.kingdoms[0].road,'conquest');
assert.equal(replay.mis.road,'conquest');
assert.equal(replay.kingdoms[0].unrest,12);

// When all league members refuse, the non-payment choice is still usable.
const opponents={ks:[1,2],pay:[],amount:500,stone:50,timber:60};
for(const choice of EVENTS.coalition.choices.slice(0,2)){
  assert(choice.why?.(s,k,opponents));
  assert.deepEqual(choice.costFn?.(opponents),{});
}
assert(!EVENTS.coalition.choices[2].why?.(s,k,opponents));
assert.deepEqual(EVENTS.coalition.choices[0].costFn?.({...opponents,pay:[1]}),{gold:500});

// With no woodcutters left, use timber in store before substitution.
for(const [timber,stone,gold,aid] of [[160,0,0,0],[15,10,0,0],[0,0,35,0],[0,0,15,1]]){
  const a=newGame(opts), r=a.kingdoms[0];
  r.era=1; r.ruins=[{type:'lumber',x:4,y:3}];
  Object.assign(r.res,{timber,stone,gold});
  r.aidUntil=aid;
  assert.equal(canPlace(a,r,'lumber',4,3),'');
  const before={...r.res}, price=ruinsInfo(a,r).cost;
  if (!aid)assert.deepEqual(price,costOfB(a,r,'lumber'));
  assert.equal(rebuildRuins(a,r),1);
  for (const key of ['timber','stone','gold'] as const) assert.equal(r.res[key],before[key]-(price[key]??0));
}

// The completion message and the detail panel must account for staffing.
const b=newGame(opts), w=b.kingdoms[0];
assert(chooseOpening(b,'hearth'));
for(const [type,x,y] of [['lumber',3,3],['farm',3,7],['quarry',7,7],['farm',4,6]] as const) assert(placeBuilding(b,w,type,x,y));
assert.equal(trainCompany(b,w,'militia'),'');
const m=b.buildings.find(o=>o.type==='quarry'&&o.owner===0)!;
while(m.prog<1)step(b);
assert(w.rates.staff<.7);
const first=builtText(b,w,m);
const details=buildingNow(b,w,m);
const before=w.res.stone;
step(b);
const amount=Math.round((w.res.stone-before)*300);
assert(first.text.includes('+'+amount+' stone'), first.text);
assert(details.includes(String(amount)),details);
for (let n=0;n<11;n++) step(b);
w.res.timber+=10; // the spearmen above now cost 10 more timber
assert(placeBuilding(b,w,'cottage',3,6));
for(let n=0;n<200;n++)step(b);
assert.equal(w.rates.staff,1);
console.log('Understaffed quarry',first.text,'then',builtText(b,w,m).text,'after housing.');
console.log('Road commitments, league refusal, trade spreads, staffing and rebuilding passed.');

function fresh(seed=1739) {
  const s=newGame({seed,size:'small',difficulty:1,tutorial:false});
  assert(chooseOpening(s,'hearth'));
  return s;
}
{
  const s=fresh(), k=s.kingdoms[0];
  for(const [type,x,y] of [['lumber',4,3],['quarry',6,7],['farm',3,6],['cottage',4,5],['market',4,6],['monastery',5,6]] as const) {
    let b=placeBuilding(s,k,type,x,y);
    for(let i=0;!b && i<500;i++){step(s);b=placeBuilding(s,k,type,x,y);}
    assert(b);
  }
  for(let i=0;i<80;i++)step(s);
  const c=s.buildings.find(b=>b.type==='cottage'&&b.owner===0)!;
  assert.match(buildingNow(s,k,c), /\+12 loyalty/);
  assert.equal(computeRates(s,k).parts.loyalty.find(([label])=>label==='Where the cottages stand')?.[1],12);
  console.log('Cottage beside keep, farm, market and monastery', buildingNow(s,k,c),computeRates(s,k).parts.loyalty);
}
for(const rng of [1,7]){
  const s=fresh(), k=s.kingdoms[0];
  for(const x of [3,2])assert(placeBuilding(s,k,'farm',x,6));
  for(let i=0;i<50;i++)step(s);
  s.rng=rng;
  for(let i=0;i<2;i++){k.loyalty=10;k.revoltT=22;step(s);}
  assert.equal(k.ruins?.length,2);
  const order=k.ruins!.map(r=>r.x);
  const quote=ruinsInfo(s,k);
  const start=k.res.timber;
  const rebuilt=rebuildRuins(s,k);
  assert.equal(quote.list.length,1);
  assert.equal(rebuilt,1);
  assert.equal(start-k.res.timber,quote.cost.timber);
  assert.equal(k.ruins?.length,1);
  const next=ruinsInfo(s,k);
  assert.equal(next.list.length,1);
  assert.equal(next.list[0].x,2);
  assert.equal(rebuildRuins(s,k),1);
  assert.equal(start-k.res.timber,quote.cost.timber!+next.cost.timber!);
  console.log('Rebuild respects both quotes in order',order,quote.cost,next.cost);
}

// The next command can arrive before the next simulation step.
{
  const s=fresh(), k=s.kingdoms[0];
  assert(placeBuilding(s,k,'cottage',3,6));
  const barracks=placeBuilding(s,k,'barracks',4,6);
  assert(barracks);
  for(let i=0;i<125;i++)step(s);
  assert.equal(k.rates.capCompanies,4);
  demolish(s,barracks);
  assert.equal(k.rates.capCompanies,2);
  assert.equal(trainCompany(s,k,'militia'),'');
  assert.equal(trainCompany(s,k,'militia'),'');
  const balance={...k.res};
  assert.match(trainCompany(s,k,'militia'),/Company limit/);
  assert.deepEqual(k.res,balance);
  assert.equal(k.training.length,2);
}

{
  const s=fresh(),k=s.kingdoms[0];
  let predicted=0;
  for(const [x,y] of [[5,6],[4,6],[6,6],[5,4]]) {
    predicted+=cottageLoyDelta(s,k,x,y);
    assert(placeBuilding(s,k,'cottage',x,y));
  }
  const guide=objectiveStep(s,'farm')!;
  assert.equal(guide.where.sel,'#card-farm');
  assert.match(guide.hint,/0:43/);
  for(let i=0;i<215;i++)step(s);
  assert.equal(k.rates.parts.loyalty.find(([key])=>key==='Where the cottages stand')?.[1],predicted);
  k.res.timber=Math.max(k.res.timber,30); // spearmen now cost 30 timber
  assert.equal(trainCompany(s,k,'militia'),'');
  assert.equal(k.rates.staff,computeRates(s,k).staff);
}

// Reproduce winter on #1739 with a paid Granary farm. Its +100 storage
// must not be mistaken for a finished Granary on either of the farm cards.
{
  const s=newGame(opts), k=s.kingdoms[0];
  assert(chooseOpening(s,'cathedral'));
  const rating=(type:'farm'|'lumber',x:number,y:number)=>baseYield(s,k,{type,owner:0,x,y}).v*60;
  assert(Math.abs(rating('farm',3,6)-54)<1e-8);
  assert(Math.abs(rating('farm',3,7)-54)<1e-8);
  assert(Math.abs(rating('lumber',4,3)-43.2)<1e-8);
  for(const [type,x,y] of [['quarry',6,7],['farm',3,6],['farm',4,6],['lumber',4,3]] as const)
    assert(placeBuilding(s,k,type,x,y));
  for(const tech of ['masonry','forestry','crop_rotation','feudalism']){
    assert(setResearch(s,k,tech));
    for(let t=0;t<1500 && !k.techs.includes(tech);t++) step(s);
    assert(k.techs.includes(tech));
  }
  assert(Math.abs(rating('lumber',4,3)-54)<1e-8);
  const farm=s.buildings.find(b=>b.owner===0&&b.type==='farm')!;
  assert.equal(startUpgrade(s,k,farm,2),'');
  for(const protectedFields of [false,true]) {
    const trial=structuredClone(s), me=trial.kingdoms[0];
    if(protectedFields) assert(placeBuilding(trial,me,'granary',4,5));
    for(let i=0;i<95;i++)step(trial);
    assert(trial.time<me.famineUntil);
    assert.equal(me.rates.foodCap,protectedFields?600:350);
    const fields=trial.buildings.filter(b=>b.owner===0&&b.type==='farm');
    const food=computeRates(trial,me).parts.food;
    const production=food.find(([label])=>label.startsWith('Farms'))![1]*60;
    const hunger=food.find(([label])=>label.startsWith('Hard winter:'))![1];
    assert(Math.abs(hunger+.045*me.pop*(protectedFields ? .25 : .5))<1e-8);
    const factor=(.7+.006*me.loyalty)*me.rates.staff*(protectedFields ? .7 : .4);
    let expected=0;
    for(const b of fields) {
      const amount=baseOutput(trial,me,b)*factor;
      assert.match(buildingNow(trial,me,b),new RegExp('Growing '+Math.round(amount)+' food'));
      assert.equal(builtText(trial,me,b).text,'+'+Math.round(amount)+' food a minute');
      expected+=amount;
    }
    assert(Math.abs(production-expected)<1e-8);
    console.log('Winter, Granary',protectedFields,'farm output/min',production.toFixed(1),fields.map(f=>buildingNow(trial,me,f)));
  }
}

// Reusing the same plot retires the first loss. An old save may contain both.
{
  const s=newGame(opts), k=s.kingdoms[0];
  assert(chooseOpening(s,'hearth'));
  for(const type of ['farm','cottage'] as const) {
    const b=placeBuilding(s,k,type,3,6); assert(b);
    assert.equal(k.ruins?.length??0,0);
    for(let i=0;b.prog<1&&i<100;i++)step(s);
    assert(b.prog>=1);
    k.loyalty=10; k.revoltT=22; step(s);
    assert.deepEqual(k.ruins,[{type,x:3,y:6}]);
    assert.equal(placeBuilding(s,k,'quarry',3,6),null);
    assert.equal(ruinsInfo(s,k).list[0].type,type);
  }
  for(const legacy of [false,true]){
    const trial=structuredClone(s), me=trial.kingdoms[0];
    if(legacy)me.ruins!.unshift({type:'farm',x:3,y:6});
    const quote=ruinsInfo(trial,me), balance=me.res.timber;
    assert.deepEqual(quote,{list:[{type:'cottage',x:3,y:6}],cost:{timber:30}});
    assert.equal(rebuildRuins(trial,me),1);
    assert.equal(balance-me.res.timber,quote.cost.timber);
    assert.equal(me.ruins!.length,0);
    const rebuilt=trial.buildings.find(b=>b.x===3&&b.y===6)!;
    assert.equal(rebuilt.type,'cottage');
    demolish(trial,rebuilt);
    assert.equal(rebuildRuins(trial,me),0);
  }
  k.ruins!.push({type:'quarry',x:3,y:6}); // newest entry is not buildable
  assert.equal(ruinsInfo(s,k).list.length,0);
  console.log('Farm replaced by cottage. Rebuild charges 30 timber once in new and old saves.');
}

// Paid Market garden while half the jobs stand empty. The quote, toast,
// completed site, and income ledger should agree without changing the tier.
{
  const s=newGame(opts), k=s.kingdoms[0];
  assert(chooseOpening(s,'hearth'));
  const wait=(ready:()=>boolean)=>{
    for(let i=0;!ready();i++){assert(!s.over&&i<2500); step(s);}
  };
  const farm=placeBuilding(s,k,'farm',3,7); assert(farm);
  for(const [type,x,y] of [['lumber',3,3],['quarry',7,7],['market',4,6]] as const)
    assert(placeBuilding(s,k,type,x,y));
  for(const id of ['masonry','forestry','crop_rotation','feudalism']){
    assert(setResearch(s,k,id)); wait(()=>k.techs.includes(id));
  }
  for(const [type,x,y] of [['farm',3,6],['farm',4,7],['quarry',6,7]] as const)
    wait(()=>!!placeBuilding(s,k,type,x,y));
  wait(()=>upgradeInfo(s,k,farm).opts[1].ok);
  const offer=upgradeInfo(s,k,farm).opts[1].def;
  assert.match(upgradeEffect(offer,.5),/\+4 gold\/min at 50% staff/);
  assert.equal(startUpgrade(s,k,farm,3),'');
  wait(()=>farm.tier===3);
  assert.equal(k.rates.staff,.5);
  const actual=k.rates.parts.gold.find(([label])=>label.includes('Market garden'))![1]*60;
  assert.equal(actual,4);
  const description=upgradeEffect(upgradeInfo(s,k,farm).cur!,k.rates.staff);
  assert.match(description,/\+4 gold\/min at 50% staff/);
  assert(s.toasts.some(t=>t.text.includes('Market garden')&&t.text.includes(description)));
  for (const type of ['farm','quarry','mine','lumber'] as const){
    const def=TIERS[type]![2], iron=type==='lumber';
    const full=iron?6:8, resource=iron?'iron':'gold';
    for (const staff of [0,.25,.5,1])
      assert(upgradeEffect(def,staff).includes('+'+(full*staff)+' '+resource+'/min'));
  }
  console.log('Paid Market garden',description,'matches',actual,'in gold ledger.');
}

// With no quarry or mine, the quoted stock alone must finish the stage.
for(const pace of ['short','standard','long'] as const) for(const g of ['stone','iron'] as const) for(const road of ['learning','cathedral'] as const) {
  const s=newGame({...opts,pace}), k=s.kingdoms[0];
  assert(chooseOpening(s,'cathedral'));
  s.nextEventAt=1e5; k.nextCalamity=1e5; k.era=2; k.road=road; k.techs.push('cathedral_architecture');
  Object.assign(k.res,{timber:900,stone:2900,gold:2500,iron:900});
  const b=placeBuilding(s,k,'cathedral',9,6,true)!;
  b.prog=-1; b.stage=1;
  for(const y of [5,6,7]) placeBuilding(s,k,'cottage',8,y,true);
  if(g==='stone') placeBuilding(s,k,'market',9,7,true);
  for(let i=0;i<7;i++) placeBuilding(s,k,'granary',9,8+i,true);
  k.rates=computeRates(s,k);
  assert(fundCathedral(s,k,0));
  const bill=stageBill(s,k);
  k.res[g]=bill[g]!;
  const bound=(stageSecs(s,k)+20)/DT;
  for(let i=0;i<bound&&b.stage===1;i++) step(s);
  assert.equal(b.stage,2,pace+' '+g+' '+road);
  assert(k.res[g]>=0&&k.res[g]<1e-7);
  if(g==='iron') assert(Math.abs(2900-k.res.stone-bill.stone!)<1e-7,'stone must match the quoted bill');
}
for(const stone of [349,350,351]) {
  const s=newGame(opts), k=s.kingdoms[0];
  assert(chooseOpening(s,'hearth'));
  assert(placeBuilding(s,k,'market',4,6,true));
  k.rates=computeRates(s,k);
  k.sellAbove=300; k.res.food=0; k.res.stone=stone;
  for(let i=0;i<36;i++) step(s);
  assert.equal(k.res.stone,stone-(stone>=350?50:0));
}
{
  const s=newGame(opts), k=s.kingdoms[0];
  assert(chooseOpening(s,'hearth'));
  s.war[0][1]=s.war[1][0]=1;
  k.ruins=[{type:'farm',x:3,y:6},{type:'farm',x:3,y:7},{type:'quarry',x:6,y:7},{type:'market',x:4,y:6},{type:'cottage',x:4,y:5},{type:'lumber',x:4,y:3}];
  makePeace(s,0,1);
  assert.deepEqual([k.aidUntil,k.rallyUntil,k.rebuildUntil],[300,240,300]);
  assert(s.toasts.some(t=>/half price for 5 minutes.*Loyalty stays at 35 or more for 4 minutes.*demands for 5 minutes/.test(t.text)));
}
console.log('12 cathedral bills, standing order boundary and recovery timers verified.');

// Standing orders must leave a sale possible even when the selected
// reserve exceeds the whole larder. The effective floor changes with lot size.
for (const era of [0,1,2,3]) {
  const s = newGame(opts), k = s.kingdoms[0];
  assert(placeBuilding(s,k,'market',4,6,true));
  k.era = era;
  k.rates = computeRates(s,k);
  k.sellAbove = 1000;
  k.res.food = k.rates.foodCap;
  const lot = tradeQuote(s,k,'food',false).lot;
  assert.equal(foodReserve(k), k.rates.foodCap-lot);
  while (s.tick < 11) step(s);
  assert.equal(k.stats.trades,1);
  assert.equal(k.res.food, foodReserve(k));
  assert.equal(k.mkt?.stone,undefined);
}
for (const [edict,type,x,y] of [['works','quarry',6,7],['harvest','farm',3,6],['fairs','lumber',4,3]] as const) {
  const s = newGame(opts), k = s.kingdoms[0];
  const b = placeBuilding(s,k,type,x,y,true);assert(b);
  k.edict = edict;
  k.rates = computeRates(s,k);
  const key = type==='quarry'?'stone':type==='farm'?'food':'timber';
  const base = baseOutput(s,k,b)*(.7+.006*k.loyalty)*k.rates.staff;
  const bonus = k.rates.parts[key].find(([label]) => label === EDICTS[edict].name);
  assert(bonus);
  const label = Math.round(base+bonus[1]*60)+' '+key+' a minute';
  assert(buildingNow(s,k,b).includes(label),label);
  assert(builtText(s,k,b).text.includes(label),label);
}
console.log('Standing food sales and active edicts match the ledger.');

// Paid sites finish in order. The fourth market previews its lower rate
// even when the first three are still going up.
{
  const s=newGame(opts),k=s.kingdoms[0];
  assert(chooseOpening(s,'hearth'));
  Object.assign(k.res,{timber:600,stone:500});
  let quote=0;
  const markets=[[4,5],[5,6],[4,6],[5,4]].map(([x,y])=>{
    quote=baseOutput(s,k,{x,y,type:'market',owner:0});
    const b=placeBuilding(s,k,'market',x,y);
    assert(b);
    return b;
  });
  assert(quote>0);
  assert.equal(baseOutput(s,k,markets[3]),quote);
  for(let n=0;n<400 && markets[3].prog<1;n++) step(s);
  assert.equal(markets[3].prog,1);
  assert.equal(baseOutput(s,k,markets[3]),quote);
}
for(const edict of ['none','war']) {
  const s=newGame(opts),k=s.kingdoms[0];
  k.edict=edict;
  assert.equal(trainCompany(s,k,'militia'),'');
  const expected=edict==='war'?7.2:10;
  for(let n=0;n<expected/DT;n++) {
    assert(Math.abs(trainingSeconds(k)-(expected-n*DT))<1e-6);
    step(s);
  }
  assert.equal(k.training.length,0);
  assert.equal(trainingSeconds(k),0);
}
