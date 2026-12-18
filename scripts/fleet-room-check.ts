// Real ports, resources and crossing orders. Neither client teleports a unit.
import assert from 'node:assert/strict';
import { applyOrder, createMatch, matchDigest, tickMatch, type Order } from '../src/online-match';
import { DT } from '../src/sim/data';
import { nearestPassenger, possibleLandings, tradeRun, waterRoute } from '../src/sim/navy';
import { armyRoster, canPlace, companiesOf, isDone, type State } from '../src/sim/sim';

const rules={players:2,seed:42,layout:'straits'} as const;
const host=createMatch(rules),guest=createMatch(rules);
function accepted(seat:number,order:Order){
  assert.equal(applyOrder(host,seat,order),'',JSON.stringify(order));
  assert.equal(applyOrder(guest,seat,JSON.parse(JSON.stringify(order))),'');
  assert.equal(matchDigest(host),matchDigest(guest));
}
function refused(seat:number,order:unknown){
  const before=structuredClone(host);
  assert.ok(applyOrder(host,seat,order),JSON.stringify(order));
  assert.deepEqual(host,before);
}
function advance(seconds:number){
  for(let i=0;i<seconds/DT;i++){
    tickMatch(host);
    tickMatch(guest);
    if(i%25===0)assert.equal(matchDigest(host),matchDigest(guest));
  }
  assert.deepEqual(host,guest);
}
function port(s:State,seat:number):Order{
  const cell=s.terrain.findIndex((_,i)=>!canPlace(s,s.kingdoms[seat],'harbor',i%s.w,Math.floor(i/s.w)));
  assert.ok(cell>=0);
  return {kind:'build',type:'harbor',x:cell%s.w,y:Math.floor(cell/s.w)};
}

accepted(1,port(host,1));
const dock=host.buildings.find(b=>b.type==='harbor')!;
const launch={kind:'fleet',action:'launch',harbor:dock.id,type:'barge'} as const;
refused(1,launch);
advance(16);
assert.ok(isDone(dock));
refused(0,launch);
for(const type of ['__proto__','constructor','siege',1,null])refused(1,{...launch,type});
refused(1,{...launch,owner:0});
refused(1,{...launch,harbor:host.kingdoms[1].keepId});
const funds={...host.kingdoms[1].res};
accepted(1,launch);
assert.equal(host.kingdoms[1].res.timber,funds.timber-35);
assert.equal(host.kingdoms[1].res.gold,funds.gold-10);
refused(1,launch);
advance(11);
const barge=host.ships![0],ship=barge.id;
assert.equal(barge.owner,1);
assert.equal(barge.order.kind,'trade');
const stop={kind:'fleet',action:'hold',ship} as const;
const recall={...stop,action:'return'} as const;
const sail={...stop,action:'move',x:dock.x,y:dock.y} as const;
refused(0,stop);
refused(1,{...stop,ship:String(ship)});
refused(1,{...stop,action:'survey'});
refused(1,{...stop,x:0});
refused(1,{...sail,action:'patrol'});
refused(1,{...sail,action:'land'});
refused(1,{...sail,action:'trade'});
for(const x of [0.1,null,'1',-1,host.w,Infinity,NaN])refused(1,{...sail,x});
const target={x:barge.order.tx,y:barge.order.ty};
const party=companiesOf(host,1)[0];
const load={...stop,action:'load',company:party.id} as const;
advance(6);
assert.ok(barge.cargo>0);
refused(1,load);
const gold=barge.cargo;
accepted(1,recall);
advance(7);
assert.equal(barge.earned,gold);
assert.equal(barge.cargo,0);
assert.equal(barge.order.kind,'hold');
refused(1,{...load,company:companiesOf(host,0)[0].id});
refused(1,{...load,company:-1});
assert.equal(nearestPassenger(host,barge),party);
accepted(1,{kind:'troops',ids:[party.id],mode:'guard',x:Math.floor(party.x),y:Math.floor(party.y)});
assert.equal(party.stance,1);
refused(1,{...load,ship:-1});
accepted(1,load);
assert.equal(party.stance,undefined);
assert.equal(barge.pickup,party.id);
for(const mode of ['guard','hold','recall','move','attack','scout','patrol']){
  refused(1,{kind:'troops',ids:[party.id],mode,x:Math.floor(party.x),y:Math.floor(party.y),
    ...(mode==='patrol'?{px:Math.floor(party.x)+1,py:Math.floor(party.y)}:{})});
  assert.equal(barge.pickup,party.id);
}
advance(10);
assert.equal(barge.passenger,party);
assert.equal(companiesOf(host,1).length,0);
assert.deepEqual(armyRoster(host,1),[party]);
refused(1,{kind:'troops',ids:[party.id],mode:'recall',x:0,y:0});
refused(1,{...sail,action:'trade',...target});
refused(1,{...sail,action:'land'});
const at=(cell:number)=>({x:cell%host.w,y:Math.floor(cell/host.w)});
const shore=possibleLandings(host,barge).map(at).find(p=>Math.hypot(p.x-dock.x,p.y-dock.y)>6)!;
assert.ok(shore);
accepted(1,{kind:'fleet',action:'land',ship,...shore});
assert.ok(barge.landing && barge.path.length);
const crossing=barge.path.length+3;
for(let i=0;i<crossing/DT && barge.passenger;i++)advance(DT);
assert.ok(!barge.passenger && !barge.landing);
assert.equal(companiesOf(host,1)[0],party);
assert.deepEqual([party.x,party.y],[shore.x+.5,shore.y+.5]);
accepted(1,{...sail,action:'trade',...target});
assert.ok(tradeRun(host,barge)?.gold);
accepted(1,{...launch,type:'cutter'});
advance(13);
refused(1,launch);
const cutter=host.ships!.find(v=>v.type==='cutter')!;
assert.equal(cutter.order.kind,'patrol');
refused(1,{...load,ship:cutter.id});
refused(1,{...sail,...target,ship:cutter.id,action:'trade'});
accepted(1,{...stop,ship:cutter.id});
accepted(1,{...sail,ship:cutter.id,action:'patrol'});
accepted(0,port(host,0));
advance(15);
const enemy=host.buildings.find(b=>b.type==='harbor'&&b.owner===0)!;
const course=waterRoute(host,cutter,enemy.x,enemy.y)!;
assert.ok(course.length);
accepted(1,{...sail,ship:cutter.id,...at(course[course.length-3])});
advance(course.length+4);
assert.ok(enemy.hp<enemy.maxHp,'cutter must fire on the opposing harbor');
accepted(0,{kind:'treaty',action:'ally',target:1});
accepted(1,{kind:'treaty',action:'accept',target:0,id:1});
const hull=cutter.hp, pier=enemy.hp;
advance(6);
assert.ok(cutter.hp>=hull && enemy.hp>=pier,'a ceasefire also stops naval and shore fire');
const saved=matchDigest(host);
cutter.hp--;
assert.notEqual(matchDigest(host),saved);
cutter.hp++;
accepted(1,{kind:'surrender'});
assert.equal(host.ships!.length,0);

const coop=createMatch({...rules,mode:'coop'});
assert.equal(applyOrder(coop,1,port(coop,1)),'');
for(let i=0;i<360/DT && !coop.ships?.some(v=>v.owner>=2 && v.type==='cutter');i++)tickMatch(coop);
assert.ok(coop.ships?.some(v=>v.owner>=2 && v.type==='cutter'),'co-op AI must contest an occupied waterway');
console.log('Room fleets passed ownership, queue, trade, boarding, landing, replay, combat, truce, surrender and AI checks.');
