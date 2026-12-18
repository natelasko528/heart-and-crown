import assert from 'node:assert/strict';
import { CADENCE, COMBAT, DT, T, TACT, U, type UType } from '../src/sim/data';
import { beginDuel } from '../src/sim/duel';
import { looksLikeSave } from '../src/sim/checkpoint';
import { generals } from '../src/sim/generals';
import { step, battleEvents, newGame, reveal, seesTile, type Company } from '../src/sim/sim';
import { issueGeneralAttack } from '../src/sim/target-general';

function field(type:UType='militia'){
  const s=newGame({seed:4242,difficulty:1,size:'small',tutorial:false});
  s.companies=[];s.camps=[];s.terrain.fill(T.GRASS);
  for(const k of s.kingdoms)k.ai.next=1e9;
  const [hero,foe]=generals(s);
  Object.assign(hero,{x:11.5,y:11.5});
  Object.assign(foe,{x:14.5,y:12.5});
  s.war[0][1]=s.war[1][0]=1;
  const hp=U[type].hp;
  const c:Company={id:s.nextId++,type,owner:0,x:12.5,y:12.5,hp,maxHp:hp,
    path:[],repath:0,fight:0,order:{kind:'hold',tx:12,ty:12,k:-1}};
  s.companies.push(c);
  const order=(withGeneral=false)=>issueGeneralAttack(s,0,[c.id],1,withGeneral);
  return {s,hero,foe,c,order};
}
{
  const {s,hero,foe,c,order}=field();
  const before=structuredClone(c);
  for(const ids of [[],[c.id,c.id],[c.id,7],[NaN]])assert(issueGeneralAttack(s,0,ids,1,false));
  assert(issueGeneralAttack(s,0,[c.id],0,false));
  assert(issueGeneralAttack(s,1,[c.id],0,false));
  s.war[0][1]=s.war[1][0]=0;
  assert(order());assert.equal(s.war[0][1],0);
  s.war[0][1]=s.war[1][0]=1;
  foe.x=23.5;s.explored.fill(1);
  const hidden=order(true);assert(hidden);
  foe.hp=0;assert.equal(order(true),hidden);
  foe.x=14.5;foe.hp=foe.maxHp;
  c.route=0;assert(order(true));assert.equal(hero.field,undefined);delete c.route;
  hero.hp=0;assert(order(true));
  assert.deepEqual(c,before);
  hero.hp=hero.maxHp;
  assert.equal(order(true),'');
  assert.deepEqual(c.order,{kind:'attack',tt:'general',id:1,k:1,tx:14,ty:12});
  assert.deepEqual(generals(s)[0].field?.target,{type:'general',id:1});
  assert.equal(issueGeneralAttack(s,1,[],0,true),'');
  assert.deepEqual(foe.field?.target,{type:'general',id:0});
}
console.log('General attack command passed ownership, diplomacy, sight, seat zero, routing and atomic group orders.');

{
  const {s,c,foe,order}=field();
  foe.x=13.5;
  const hp=foe.hp;
  assert.equal(order(),'');
  step(s);
  assert.equal(c.swing?.target.kind,'general');
  assert.equal(foe.hp,hp);
  assert.equal(order(),'');
  step(s);assert.equal(foe.hp,hp);
  step(s);
  const hit=battleEvents(s).find(e=>e.source===c.id);
  assert.equal(hit?.kind,'general');
  assert.equal(hit?.target,1);
  const expected=U.militia.atk*COMBAT.dmg*CADENCE.militia.cycle*DT;
  assert(Math.abs(hp-foe.hp-expected)<1e-6);
  const after=foe.hp;
  for(let n=0;n<4;n++)step(s);
  assert.equal(foe.hp,after);
}
console.log('One locked melee impact per attack cycle, no extra pressure and no windup reset.');

{
  const {s,c,foe,order}=field();
  assert.equal(order(true),'');
  foe.x=15.5;step(s);
  assert.equal(c.order.tx,15);assert(c.x>12.5);
  foe.x=23.5;step(s);
  assert.deepEqual(c.order,{kind:'move',tx:15,ty:12,k:-1});
  assert.equal(generals(s)[0].field?.x,15);
  foe.y=19.5;step(s);assert.equal(c.order.ty,12);
}
for(const reason of ['truce','route','sight','fallen','captured']){
  const {s,c,foe,order}=field();
  foe.x=13.5;assert.equal(order(),'');step(s);
  assert(c.swing);
  if(reason==='truce')s.war[0][1]=s.war[1][0]=0;
  if(reason==='route')c.route=s.time;
  if(reason==='sight')foe.x=22.5;
  if(reason==='fallen'){foe.downUntil=15;foe.hp=0;}
  if(reason==='captured')s.kingdoms[1].alive=false;
  step(s);
  assert.equal(c.swing,undefined,reason);assert.notEqual(c.order.kind,'attack',reason);
  assert.equal(c.order.tx,reason==='sight'?13:12,reason);
}
console.log('Tracking stops at lost sight. Truce, routing, defeat and recovery cancel pursuit and pending impacts.');

{
  const {s,c,foe,order}=field();
  for(let y=0;y<s.h;y++)s.terrain[y*s.w+13]=T.WATER;
  assert(order());assert.equal(c.order.kind,'hold');
  c.type='archers';
  s.terrain[12*s.w+12]=T.HILL;
  s.terrain[12*s.w+14]=T.FOREST;
  assert.equal(order(),'');
  for(let n=0;n<=CADENCE.archers.windup;n++)step(s);
  const expected=U.archers.atk*COMBAT.dmg*CADENCE.archers.cycle*DT*TACT.hillDmg*TACT.forestCover;
  assert(Math.abs(foe.maxHp-foe.hp-expected)<1e-6);
  assert.equal(c.x,12.5);
}
{
  const {s,c,foe,order}=field('archers');
  assert.equal(order(),'');step(s);
  foe.x=12.5;foe.y=14.5;
  for(let n=0;n<CADENCE.archers.windup;n++)step(s);
  assert.equal(foe.hp,foe.maxHp);
  assert.equal(battleEvents(s).find(e=>e.source===c.id)?.result,'miss');
}
{
  const {s,c,foe,order}=field();
  const guard={...structuredClone(c),id:s.nextId++,owner:1,x:13.5,abOn:20};
  s.companies.push(guard);
  assert.equal(order(),'');step(s);
  assert.equal(c.swing?.target.id,guard.id);assert.equal(c.swing?.target.kind,'company');
  assert.equal(c.order.tt,'general');
  s.companies.pop();
  for(let n=0;n<15;n++)step(s);
  assert(foe.hp<foe.maxHp);assert.equal(c.order.tt,'general');
}
console.log('Ranged fire crosses rivers, respects forest and hill bonuses, and can miss. Formed guards screen melee until a gap opens.');

{
  const {s,c,foe,order}=field('archers');
  assert.equal(order(true),'');step(s);
  assert.equal(c.swing?.target.kind,'general');
  const restored:typeof s=JSON.parse(JSON.stringify(s));
  assert(looksLikeSave(restored));
  const invalid=structuredClone(restored);
  invalid.companies[0].swing!.target={...invalid.companies[0].swing!.target,id:44,owner:44};
  assert(!looksLikeSave(invalid));
  const mixed=structuredClone(restored);
  mixed.companies[0].order.id=2;
  assert(!looksLikeSave(mixed));
  for(let i=0;i<22;i++){
    step(s);step(restored);
    assert.equal(JSON.stringify(s),JSON.stringify(restored));
  }
  assert(foe.hp<foe.maxHp);
  assert.deepEqual(battleEvents(s),battleEvents(restored));
}
console.log('Restoring mid-windup reproduced 22 ticks and damage, malformed target seats rejected.');

{
  const {s,c,hero}=field();
  c.owner=1;c.x=11.5;c.y=12.5;
  hero.yaw=Math.PI;
  const d=beginDuel(s,hero);
  assert.equal(issueGeneralAttack(s,1,[c.id],0,false),'');
  step(s);step(s);
  assert(d.warning(c,s.time)>.32);
  assert(d.danger(s.time));
  assert(d.raise(s.time));
  step(s);
  assert.equal(hero.hp,hero.maxHp);
  assert(d.perfect);assert(!d.danger(s.time));
  const blocked=battleEvents(s).find(e=>e.source===c.id);
  assert.equal(blocked?.target,0);
  assert.equal(blocked?.result,'block');
}
{
  const {s,c,foe,order}=field('archers');
  foe.hp=1;s.kingdoms[1].human=true;foe.hurtAt=s.time;
  const position=[foe.x,foe.y];
  assert.equal(order(),'');
  for(let i=0;i<=CADENCE.archers.windup;i++)step(s);
  assert.equal(foe.hp,0);
  const kill=battleEvents(s).find(e=>e.source===c.id);
  assert.equal(kill?.result,'kill');
  assert.deepEqual([kill?.tx,kill?.ty],position);
  step(s);
  assert.equal(c.order.kind,'hold');
  assert.notDeepEqual([foe.x,foe.y],position);
}
console.log('First-person parry tracks windup against seat zero. Lethal blows display at contact, not the recovery gate.');

{
  const {s,c,hero,order}=field();
  c.proj=7;hero.hp=0;
  assert(order(true));assert.equal(c.proj,7);
  hero.hp=hero.maxHp;assert.equal(order(true),'');
  assert.equal(c.proj,undefined);assert.equal(c.order.tt,'general');
  for(const multiplayer of [false,true]){
    s.multiplayer=multiplayer;
    for(const coop of [false,true]){
      s.coop=coop;
      for(const seat of [0,1]){
        const map=new Uint8Array(s.w*s.h);
        reveal(s,map,seat);
        for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)
          assert.equal(seesTile(s,seat,x,y),!!map[x+y*s.w]);
      }
    }
  }
}
console.log('Garrison retasking and single-tile pursuit sight agree with the full map, tile for tile.');
{
  const {s,c,order}=field();
  c.stance=1;
  c.hp=c.maxHp*COMBAT.fallback*.75;
  assert(issueGeneralAttack(s,0,[c.id],0,false));
  assert.equal(c.stance,1,'Rejected orders must preserve Guard');
  assert.equal(order(),'');
  assert.equal(c.stance,undefined);
  step(s);
  assert.equal(c.order.tt,'general','Guard must not turn the accepted pursuit into a retreat');
  console.log('Wounded guards held their assignment on rejection and pursued after acceptance.');
}
