// npx tsx scripts/river-orders-check.ts
import assert from 'node:assert/strict';
import { DT, T } from '../src/sim/data';
import { armyRoster, newGame, placeBuilding, step, type State, type Company } from '../src/sim/sim';
import { embark, nearestPassenger, landTroops, orderShip, SHIPS, tickNavy, type Ship } from '../src/sim/navy';
import { looksLikeSave, canResume } from '../src/sim/checkpoint';
import { blockaded, cancelConvoy, commandStation, convoyPartners, ferryRoster, gunDeck, setFormation, startConvoy, turnCutter, wing } from '../src/sim/river-orders';
import '../src/sim/ai';

const Y=14;
function channel() {
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  s.terrain.fill(T.GRASS); s.explored.fill(1);
  s.camps=[];s.companies=[];s.ships=[];
  for(let x=5;x<=22;x++) s.terrain[Y*s.w+x]=T.WATER;
  for(const k of s.kingdoms) {k.ai.next=1e9;k.autoAb=false;}
  return s;
}
function vessel(s:State,type:Ship['type'],x:number,owner=0) {
  const home=placeBuilding(s,s.kingdoms[owner],'harbor',x,Y,true)!;
  const v:Ship={id:s.nextId++,owner,type,home:home.id,x:x+.5,y:Y+.5,hp:SHIPS[type].hp,maxHp:SHIPS[type].hp,
    order:{kind:'hold',tx:x,ty:Y},heading:0,path:[],cargo:0};
  s.ships!.push(v);
  return v;
}
function company(s:State,x:number) {
  const c:Company={id:s.nextId++,owner:0,x:x+.5,y:Y-.5,hp:87,maxHp:110,type:'militia',order:{kind:'hold',tx:x,ty:Y-1,k:-1},
    path:[],repath:0,fight:0,stance:2};
  s.companies.push(c);
  return c;
}
function ticks(s:State,n:number) {
  for(let i=0;i<n;i++){s.tick++;s.time+=DT;tickNavy(s)}
}
const copy=(s:State):State=>JSON.parse(JSON.stringify(s));
{
  const s=channel(),v=vessel(s,'barge',6);
  const assigned=company(s,6),available=company(s,10);
  assigned.proj=1;
  assert.equal(nearestPassenger(s,v)?.id,available.id,'Single boarding must skip a guard on duty');
  assert(embark(s,v,assigned),'Specific boarding must reject guards too');
  assert.equal(embark(s,v,available),'');
  assert.equal(v.pickup,available.id);
  available.proj=2;
  ticks(s,2);
  assert(!v.passenger&&!v.pickup,'A new assignment cancels a pending boarding');
  assert.deepEqual(s.companies.map(c=>c.id),[assigned.id,available.id]);
}
{
  const s=channel(),lead=vessel(s,'cutter',10), others=[6,7,8,9,11].map(x=>vessel(s,'cutter',x));
  for(const member of others.slice(0,4))assert.equal(commandStation(s,lead,member,'wake'),'');
  assert(commandStation(s,lead,others[4],'wake'));
  assert(commandStation(s,others[0],lead,'wake'));
  assert.equal(wing(s,lead).length,4);
  assert.equal(orderShip(s,lead,'move',18,Y),'');
  ticks(s,65);
  assert.deepEqual(others.slice(0,4).map(v=>v.x),[17.5,16.5,15.5,14.5]);
  for(let y=Y-2;y<=Y+2;y++)for(let x=15;x<22;x++)s.terrain[y*s.w+x]=T.WATER;
  assert.equal(setFormation(s,lead,'line'),'');
  ticks(s,30);
  assert.deepEqual(others.slice(0,4).map(v=>v.x),[18.5,18.5,18.5,18.5]);
  assert.equal(new Set(others.slice(0,4).map(v=>v.y)).size,4);
  assert.equal(setFormation(s,lead,'wedge'),'');
  ticks(s,20);
  assert.deepEqual(others.slice(0,4).map(v=>v.x),[17.5,17.5,16.5,16.5]);
  assert(looksLikeSave(s) && canResume(s));
  const bad=copy(s); bad.ships![1].station!.position=5;
  assert(!looksLikeSave(bad));
  assert(orderShip(s,others[0],'move',0,0));
  assert(others[0].station);
  assert.equal(orderShip(s,others[0],'hold'),'');assert(!others[0].station);
  lead.hp=0;ticks(s,1);
  assert(others.every(v=>!v.station));
}
{
  const s=channel(),barge=vessel(s,'barge',8), guard=vessel(s,'cutter',7);
  assert.equal(commandStation(s,barge,guard,'escort'),'');
  assert.equal(orderShip(s,barge,'trade',18,Y),'');
  ticks(s,40);
  assert(guard.x>11 && Math.abs(guard.x-barge.x)<3);
  const restored=copy(s);
  assert.equal(restored.ships![1].station?.lead,barge.id);
  ticks(restored,30);
  assert(restored.ships![1].station && Math.abs(restored.ships![1].x-restored.ships![0].x)<3);
  restored.ships![0].hp=0;ticks(restored,1);
  assert.equal(restored.ships![0].station,undefined);
  assert.equal(restored.ships![0].order.kind,'hold');
}
{
  const s=channel(),v=vessel(s,'barge',6),second=vessel(s,'barge',11);
  const crew=[6,7,8].map(x=>company(s,x));
  const ids=crew.map(c=>c.id);
  assert.deepEqual(ferryRoster(s,v).map(c=>c.id),ids);
  assert(startConvoy(s,v,[ids[0],ids[0]]));
  assert.equal(startConvoy(s,v,ids),'');
  assert.equal(v.passenger?.id,ids[0]);
  assert(embark(s,second,crew[1]),'Other barge cannot take a reserved company');
  assert.equal(landTroops(s,v,15,Y+1),'');
  for(let i=0;i<52;i++)step(s);
  assert.equal(v.convoy?.delivered,1);
  assert(v.convoy?.returning);
  assert(looksLikeSave(s) && canResume(s));
  const malformed=copy(s);
  malformed.ships![0].convoy!.pending.push(ids[1]);
  assert(!looksLikeSave(malformed));
  const resumed=copy(s);
  for(let i=0;i<360;i++) {
    step(resumed);
    assert.deepEqual(armyRoster(resumed,0).map(c=>c.id).sort(),ids.slice().sort(),'One roster slot per company');
  }
  assert(!resumed.ships![0].convoy && !resumed.ships![0].passenger);
  assert(resumed.companies.filter(c=>!c.owner).every(c=>Math.floor(c.y)===Y+1 && c.x>=12 && c.x<19));
  assert.equal(new Set(resumed.companies.filter(c=>!c.owner).map(c=>c.x)).size,3);
  assert(looksLikeSave(resumed) && canResume(resumed));
  assert.equal(orderShip(s,v,'hold'),'');assert(!v.convoy);
  assert.equal(embark(s,second,crew[1]),'');
}
{
  const s=channel(),v=vessel(s,'barge',6),c=company(s,6),other=company(s,7);
  assert.equal(startConvoy(s,v,[c.id,other.id]),'');
  assert.equal(landTroops(s,v,14,Y+1),'');
  company(s,14).y=Y+1.5;
  ticks(s,45);
  assert.equal(v.passenger?.id,c.id);
  assert(!v.convoy && !v.landing);
  assert.equal(armyRoster(s,0).length,3);
}
{
  const s=channel(),v=vessel(s,'barge',6),enemy=vessel(s,'cutter',8,1);
  const dock=s.buildings.find(b=>b.id===v.home)!;
  s.war[0][1]=s.war[1][0]=1;
  assert(blockaded(s,dock));s.terrain[Y*s.w+7]=T.GRASS;assert(!blockaded(s,dock));s.terrain[Y*s.w+7]=T.WATER;
  v.cargo=24;v.stoneCargo=4;
  assert.equal(orderShip(s,v,'return'),'');
  const before={...s.kingdoms[0].res};
  ticks(s,4);
  assert.deepEqual(s.kingdoms[0].res,before);
  assert.equal(v.cargo,24);assert.equal(v.stoneCargo,4);
  const resumed=copy(s);
  resumed.war[0][1]=resumed.war[1][0]=0;
  ticks(resumed,10);
  assert.equal(resumed.kingdoms[0].res.gold,before.gold+24);
  assert.equal(resumed.kingdoms[0].res.stone,before.stone+4);
  assert.equal(resumed.ships![0].cargo,0);
  s.multiplayer=true;
  assert(!blockaded(s,dock));assert(commandStation(s,v,enemy,'escort'));
}
{
  const s=channel(),barges=[6,7,8].map(x=>vessel(s,'barge',x));
  const [lead,partner,last]=barges,spare=vessel(s,'barge',11),hostile=vessel(s,'barge',12,1);
  assert.equal(orderShip(s,spare,'move',13,Y),'');
  const crew=[6,7,8,9,10].map(x=>company(s,x)), ids=crew.map(c=>c.id);
  const partners=convoyPartners(s,lead,crew).map(p=>p.ship.id);
  assert.deepEqual(partners,[partner.id,last.id],'Only nearby idle friendly barges participate');
  for(const invalid of [[partner.id,hostile.id],[partner.id,partner.id],[partner.id,spare.id]]){
    const before=JSON.stringify(s);
    assert(startConvoy(s,lead,ids,invalid));
    assert.equal(JSON.stringify(s),before,'Reject a stale partner list before boarding');
  }
  assert.equal(startConvoy(s,lead,ids,partners),'');
  assert.deepEqual(barges.map(v=>v.passenger?.id),ids.slice(0,3));
  assert(embark(s,spare,crew[3]),'A third party may not claim a waiting company');
  assert(landTroops(s,lead,14,Y),'Invalid bank must not dispatch the others');
  assert(barges.every(v=>!v.landing && v.convoy?.goal===undefined));
  assert.equal(landTroops(s,lead,16,Y+1),'');
  assert(barges.every(v=>v.landing && v.convoy?.goal===16+(Y+1)*s.w));
  assert.equal(new Set(barges.map(v=>v.landing!.x)).size,3,'Distinct landing cells reserved');
  ticks(s,4);
  assert(barges.every((v,i)=>v.x>6.5+i),'The first wave sails together');
  assert(looksLikeSave(s) && canResume(s));
  for(const mutate of [
    (v:Ship)=>v.convoy!.pending.push(crew[4].id), // Already reserved by another
    (v:Ship)=>v.convoy!.pending.push(crew[1].id), // Already aboard another
    (v:Ship)=>v.convoy!.group=0,
    (v:Ship)=>v.convoy!.goal=3
  ]){
    const bad=copy(s); mutate(bad.ships![0]);assert(!looksLikeSave(bad));
  }
  const resumed=copy(s);
  for(let i=0;i<380;i++){
    step(resumed);
    assert.deepEqual(armyRoster(resumed,0).map(c=>c.id).sort(),ids.slice().sort());
  }
  assert(resumed.ships!.every(v=>!v.convoy && !v.passenger));
  assert(resumed.companies.filter(c=>c.owner===0).every(c=>Math.floor(c.y)===Y+1));
  assert.equal(new Set(resumed.companies.filter(c=>!c.owner).map(c=>c.x)).size,5);
  assert.equal(cancelConvoy(s,partner),'');
  assert(barges.every(v=>v.passenger && !v.landing && v.order.kind==='hold' && !v.convoy));
  assert.deepEqual(armyRoster(s,0).map(c=>c.id).sort(),ids.slice().sort(),'Cancellation keeps aboard troops');
  assert.equal(embark(s,spare,crew[3]),'','Waiting troops released');
}
{
  const s=channel(),lead=vessel(s,'barge',6),partner=vessel(s,'barge',7);
  const crew=[6,7,8,9].map(x=>company(s,x)),ids=crew.map(c=>c.id);
  assert.equal(startConvoy(s,lead,ids,[partner.id]),'');
  assert.equal(landTroops(s,lead,17,Y+1),'');
  ticks(s,4);lead.hp=0;ticks(s,1);
  assert.equal(s.ships!.length,1);
  assert.deepEqual(partner.convoy!.pending.slice().sort(),ids.slice(2).sort(),'Survivor inherits shore reservations');
  assert.deepEqual(armyRoster(s,0).map(c=>c.id).sort(),ids.slice(1).sort(),'Only the passenger aboard the lost ship dies');
  assert(looksLikeSave(s)&&canResume(s));
  const resumed=copy(s);
  for(let i=0;i<400;i++)step(resumed);
  const landed=resumed.companies.filter(c=>!c.owner && Math.floor(c.y)===Y+1);
  assert.deepEqual(landed.map(c=>c.id).sort(),ids.slice(1).sort());
  assert(!resumed.ships![0].convoy && !resumed.ships![0].passenger);
}
{
  const s=channel(),lead=vessel(s,'barge',6),partner=vessel(s,'barge',7);
  const crew=[6,8,9].map(x=>company(s,x)),ids=crew.map(c=>c.id);
  assert.equal(startConvoy(s,lead,ids,[partner.id]),'');
  assert.equal(partner.pickup,ids[1]);
  partner.hp=0;ticks(s,1);
  assert.deepEqual(lead.convoy!.pending.slice().sort(),ids.slice(1).sort(),'Cancelled pickup stays on the bank');
  assert.equal(landTroops(s,lead,16,Y+1),'');
  for(let i=0;i<400;i++)step(s);
  assert.deepEqual(s.companies.filter(c=>c.owner===0&&Math.floor(c.y)===Y+1).map(c=>c.id).sort(),ids.slice().sort());
}
{
  const s=channel(),lead=vessel(s,'barge',6),partner=vessel(s,'barge',7);
  const ids=[6,7,8].map(x=>company(s,x).id);
  assert.equal(startConvoy(s,lead,ids,[partner.id]),'');
  assert.equal(landTroops(s,lead,16,Y+1),'');
  ticks(s,53);
  assert(lead.convoy!.returning && partner.convoy!.standby);
  assert(looksLikeSave(s) && canResume(s));
  lead.hp=0;ticks(s,1);
  assert.deepEqual(partner.convoy!.pending,[ids[2]]);
  const resumed=copy(s);
  for(let i=0;i<220;i++)step(resumed);
  assert(!resumed.ships![0].convoy);
  assert.deepEqual(resumed.companies.filter(c=>c.owner===0&&Math.floor(c.y)===Y+1).map(c=>c.id).sort(),ids.slice().sort(),
    'A standby barge replaces a lost returning ship even after a save');
}
{
  const s=channel(),lead=vessel(s,'barge',6),partner=vessel(s,'barge',7);
  const ids=[6,7].map(x=>company(s,x).id);
  assert.equal(startConvoy(s,lead,ids,[partner.id]),'');
  assert.equal(landTroops(s,lead,15,Y+1),'');
  ticks(s,4);
  // Retarget to a narrow beach with only one free landing cell.
  for(let x=4;x<=19;x++)if(x!==11)company(s,x);
  assert.equal(landTroops(s,lead,11,Y-1),'');
  assert.equal(partner.order.kind,'hold');
  assert(!partner.convoy && !partner.landing && partner.passenger?.id===ids[1]);
  ticks(s,80);
  assert.equal(partner.passenger?.id,ids[1]);
  assert.equal(s.companies.find(c=>c.id===ids[0])?.y,Y-.5);
}
for(const [heading,damage,side] of [[0,15,'port'],[Math.PI,15,'starboard'],[Math.PI/2,10,undefined]] as const) {
  const s=channel(), v=vessel(s,'cutter',6),enemy=vessel(s,'barge',8,1);
  v.heading=heading;
  assert.equal(gunDeck(v,enemy),side);
  s.war[0][1]=s.war[1][0]=1;
  ticks(s,3);
  assert.equal(enemy.maxHp-enemy.hp,damage);
  assert.equal(v.broadside,side);
  assert.equal(turnCutter(s,v,true),'');
  assert(Math.abs(Math.cos(v.heading-heading))<1e-8);
}
{
  const s=channel(), v=vessel(s,'cutter',6),enemy=vessel(s,'barge',8,1);
  s.war[0][1]=s.war[1][0]=1;s.multiplayer=true;
  ticks(s,3);
  assert.equal(enemy.maxHp-enemy.hp,10);
  assert(turnCutter(s,v,true));
}
console.log('River orders passed. Five-ship formations, multi-barge transfers, loss recovery, automatic round trips, escorts, blockades, broadsides, cancellation, reload and online isolation.');
