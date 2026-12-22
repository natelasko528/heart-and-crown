// Exercise the actual room boundary, tick order and reconnect journal. None
// of these checks invoke Duel handlers directly or grant a guest a target.
import assert from 'node:assert/strict';
import { applyOrder, createMatch, defaults, matchDigest, tickMatch, type Order } from '../src/online-match';
import { Journal, Playback } from '../src/online-journal';
import { level, upgradeCost, weapon, weapons, type Weapon } from '../src/sim/armory';
import { DT, T } from '../src/sim/data';
import { duel } from '../src/sim/duel';
import { GENERAL } from '../src/sim/generals';
import { placeBuilding, type State } from '../src/sim/sim';

const enter={kind:'hero',action:'enter'} as const;
const leave={kind:'hero',action:'leave'} as const;
const cancel={kind:'hero',action:'cancel'} as const;
const equip=(weapon:Weapon)=>({kind:'hero',action:'equip',weapon} as const);
const upgrade=(weapon:Weapon,rank:number)=>({kind:'hero',action:'upgrade',weapon,rank} as const);
const press=(yaw=0)=>({kind:'hero',action:'strike',yaw} as const);
const release=(yaw=0)=>({kind:'hero',action:'release',yaw} as const);
const drive={kind:'hero',action:'drive',dx:100,dy:100,yaw:0,sprint:true} as const;
const send=(s:State,seat:number,o:Order)=>assert.equal(applyOrder(s,seat,o),'');
function deny(s:State,seat:number,o:unknown){
  const before=matchDigest(s),snapshot=structuredClone(s);
  assert.ok(applyOrder(s,seat,o),'Unexpected success: '+JSON.stringify(o));
  assert.equal(matchDigest(s),before);
  assert.deepEqual(s,snapshot);
}
function ticks(s:State,n=1){for(let i=0;i<n;++i)tickMatch(s)}
function field(mode:'versus'|'coop'|'teams'='versus'){
  const s=createMatch({seed:84327,players:4,mode});
  s.terrain.fill(T.GRASS);
  s.companies=[];s.camps=[];
  for(let seat=0;seat<4;seat++){
    const g=s.generals![seat];
    g.x=12.5+6*(seat%2);g.y=seat<2?13.5:17.5;
    send(s,seat,enter);
  }
  return s;
}

// The calling seat owns the debit. A stale quote or forged field must not
// change either a normal checkpoint field or transient combat state.
{
  const s=field('coop'),g=s.generals![3],k=s.kingdoms[3];
  const other=s.kingdoms[0].res.gold;
  for(const bad of [
    {...equip('sword'),weapon:'constructor'},{...equip('bow'),weapon:['axe']},
    {...equip('bow'),owner:0},{...equip('bow'),power:10},{...upgrade('bow',0),cost:0},
    {...upgrade('bow',0),rank:'0'},upgrade('bow',1),upgrade('bow',-1),
    {...drive,sprint:2},{...drive,sprint:'true'},{...drive,speed:2},
    {...press(),weapon:'bow'},release(),cancel
  ])deny(s,3,bad);
  deny(s,4,equip('bow')); // AI slot
  k.res.gold=0;
  deny(s,3,upgrade('bow',0));
  k.res.gold=100;
  let expected=k.res.gold;
  for(let rank=0;rank<upgradeCost.length;rank++){
    send(s,3,upgrade('bow',rank));
    expected-=upgradeCost[rank];
    deny(s,3,upgrade('bow',rank));
    assert.equal(k.res.gold,expected);
    assert.equal(s.kingdoms[0].res.gold,other);
    assert.equal(level(g,'bow'),rank+1);
    assert.equal(weapon(g),'sword');
  }
  deny(s,3,upgrade('bow',3));
  send(s,3,equip('bow'));
  send(s,3,leave);
  deny(s,3,equip('axe'));
  send(s,3,enter);
  assert.equal(weapon(g),'bow');
  assert.equal(level(g),3);
  assert.equal(level(s.generals![0],'bow'),0);
}

// Simultaneous independent draws in two lanes. Each shot is resolved from
// the host's own position and remains committed after the archer turns.
for(const mode of ['versus','coop','teams'] as const){
  const s=field(mode),gs=s.generals!;
  send(s,0,upgrade('bow',0));
  for(let i=0;i<4;i++)send(s,i,equip(i%2?'crossbow':'bow'));
  ticks(s,4);
  for(let i=0;i<4;i++)send(s,i,press());
  ticks(s,7);
  for(let i=0;i<4;i++){
    const yaw=i<2?3142:0;
    assert.ok(duel(s,i)?.drawing);
    deny(s,i,{...release(yaw),target:0});
    deny(s,i,{...release(yaw),damage:900});
    deny(s,i,{...release(yaw),flight:{speed:100}});
    deny(s,i,release(3143));
    deny(s,i,press());
    send(s,i,release(yaw));
    assert.ok(duel(s,i)?.flight);
    deny(s,i,release(yaw));deny(s,i,press());deny(s,i,equip('axe'));
    send(s,i,{kind:'hero',action:'drive',dx:0,dy:0,yaw:1571});
    assert.equal(gs[i].hp,100);
  }
  ticks(s,6);
  for(let i=0;i<4;i++){
    const damage=weapons[i%2?'crossbow':'bow'].damage*1.5*(i===2?1.1:1);
    assert.equal(gs[i].hp,mode==='coop'?100:100-damage,mode+' seat '+i);
    assert.ok(!duel(s,i)?.flight);
  }
}

// Interruptions, an ally, obstructions and evasions all stop damage.
for(const reason of ['early','cancel','switch','leave','wall','dodge','miss','distance','parry','guard'] as const){
  const s=field(),target=s.generals![0];
  if(reason==='wall')assert(placeBuilding(s,s.kingdoms[0],'wall',12,15,true));
  if(reason==='distance')target.y-=2;
  send(s,2,equip('crossbow'));ticks(s,4);
  send(s,2,press());ticks(s);
  if(reason==='early')send(s,2,release());
  else if(reason==='cancel')send(s,2,cancel);
  else if(reason==='switch')send(s,2,equip('spear'));
  else if(reason==='leave')send(s,2,leave);
  else{
    ticks(s,6);
    send(s,2,release(reason==='miss'?1571:0));
    if(reason==='dodge')send(s,0,{...drive,dy:0});
    // At four tiles the bolt takes two ticks to arrive. Guarding on launch
    // mitigates it; raising the shield one tick later earns a full parry.
    if(reason==='parry')ticks(s);
    if(reason==='guard'||reason==='parry')send(s,0,{kind:'hero',action:'shield',yaw:3142});
  }
  assert(!duel(s,2)?.drawing);
  deny(s,2,release());
  ticks(s,9);
  assert.equal(target.hp,reason==='guard'?100-weapons.crossbow.damage*1.5*.28:100,reason);
  assert.equal(duel(s,0)?.perfect,reason==='parry');
  assert(!duel(s,2)?.flight);
}

// A strike from another controlled seat interrupts a reload immediately.
{
  const s=field(),g=s.generals![0];
  g.y=16.5;
  send(s,2,equip('crossbow'));ticks(s,4);
  send(s,2,press());send(s,0,press(3142));ticks(s);
  assert(!duel(s,2)?.drawing && s.generals![2].hp<100);
  ticks(s,8);deny(s,2,release());assert.equal(g.hp,100);
}

// A client's maximum diagonal deflection cannot multiply sprint speed, and
// no number of input packets advances a tick or keeps movement alive forever.
{
  const s=field(),g=s.generals![2],{x,y}=g;
  for(let i=0;i<8;i++)send(s,2,drive);
  assert.equal(g.x,x);assert.equal(g.y,y);
  ticks(s);
  const stride=Math.hypot(g.x-x,g.y-y);
  assert(stride>GENERAL.speed*DT&&stride<=1.4*GENERAL.speed*DT+1e-6);
  ticks(s,6);
  const at={x:g.x,y:g.y};ticks(s,3);assert.deepEqual({x:g.x,y:g.y},at);
}

// A reconnect while drawing, mid-flight, and after returning to the map
// reproduces authoritative state using only accepted orders from the seed.
{
  const seed=84327,rules={...defaults,mode:'coop' as const};
  const s=createMatch({seed,players:4,...rules}),book=new Journal(seed,4,rules);
  const order=(seat:number,o:Order)=>{send(s,seat,o);book.append(s.tick,seat,o)};
  const replay=()=>{
    const copy=new Playback(book.snapshot(s));
    while(!copy.complete)copy.step();
    assert.equal(matchDigest(copy.state),matchDigest(s));
    for(let i=0;i<4;i++)assert.equal(duel(copy.state,i)?.form,duel(s,i)?.form);
    assert.equal(copy.journal.length,book.length);
  };
  for(let i=0;i<4;i++){
    order(i,enter);order(i,upgrade('bow',0));order(i,equip('bow'));
  }
  ticks(s,4);
  for(let i=0;i<4;i++)order(i,press());
  ticks(s,2);replay();
  ticks(s,3);
  for(let i=0;i<4;i++)order(i,release());
  replay();ticks(s,6);
  // Views can render at different rates. Replay the second draw and a
  // cancelled draw from the order journal with no intervening render calls.
  order(0,press());order(1,press());ticks(s);
  order(1,cancel);ticks(s);
  order(1,press());ticks(s,5);
  for(const i of [0,1]){
    assert.equal(duel(s,i)?.form,'cantDraw');
    order(i,release());
  }
  ticks(s,6);
  order(0,press());order(3,press());
  assert.equal(duel(s,0)?.form,'highDraw');
  assert.equal(duel(s,3)?.form,'cantDraw');
  replay();
  for(let i=0;i<4;i++)order(i,leave);
  replay();
}
console.log('Room armory passed: four simultaneous seats, co-op, teams, quotes, shots, guard, sprint and replay.');
