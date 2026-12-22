import assert from 'node:assert/strict';
import { newGame, placeBuilding, declareWar, makePeace, step, fireMul, type State, type Company } from '../src/sim/sim';
import { T, CADENCE, COMBAT, U, DT } from '../src/sim/data';
import { generals, tickGenerals, setGeneralControl, directContact, strikeTarget, isGeneralControlled } from '../src/sim/generals';
import { beginDuel, duel, shield, strokes } from '../src/sim/duel';
import { gesture } from '../src/world/hero-motion';
import { looksLikeSave, canResume } from '../src/sim/checkpoint';

const near=(a:number,b:number)=>assert(Math.abs(a-b)<1e-5,a+' vs '+b);
function field(){
  const s=newGame({seed:4242,difficulty:1,size:'small',tutorial:false});
  const [g,enemy]=generals(s);
  const x=g.x=13.5,y=g.y=14.5;
  s.terrain.fill(T.GRASS);
  s.camps=[];
  for(const k of s.kingdoms){k.ai.next=1e9;k.autoAb=false}
  const c:Company={id:s.nextId++,type:'militia',owner:1,hp:100,maxHp:100,x,y:y-1,
    order:{kind:'hold',tx:13,ty:13,k:-1},fight:0,path:[],repath:0};
  s.companies=[c];
  declareWar(s,0,1);
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  const d=beginDuel(s,g);
  const hit=(scale:number)=>directContact(s,g,scale);
  return {s,g,c,d,hit,enemy};
}

{
  const {d,hit,c}=field();
  let remaining=c.hp;
  for(const [i,move] of strokes.entries()){
    const at=d.ready;
    const previous=gesture(d,at,false);
    assert.ok(d.start(at));
    const next=gesture(d,at,false);
    for(const key of ['u','v','reach','pitch','roll','twist'] as const)near(previous[key],next[key]);
    assert.equal(d.index,i);
    assert.ok(!d.start(at+.01)&&!d.start(at+.02)&&d.queued);
    assert.equal(d.resolve(at+move.impact-.0001,hit),false);
    near(c.hp,remaining);
    const impact=at+move.impact;
    assert.ok(d.resolve(impact,hit));
    remaining-=4*move.power;
    near(c.hp,remaining);
    assert.equal(d.resolve(impact+.05,hit),false);
    near(c.hp,remaining);
    const pose=gesture(d,impact,false);
    near(pose.aim,1);
    assert.deepEqual(pose,gesture(d,impact,false));
    assert.deepEqual(gesture(d,at+.1,true),gesture(d,impact,true));
    for(let t=at;t<=d.ready;t+=1/120)assert.ok(Object.values(gesture(d,t,false)).every(Number.isFinite));
  }
  assert.ok(d.start(d.ready));
  assert.equal(d.index,0);
}
for(const cause of ['sidestep','turn','peace','return','defeat']){
  const {s,g,c,d,hit}=field();
  d.start(0);
  if(cause==='sidestep')c.x+=3;
  if(cause==='turn')g.yaw=Math.PI;
  if(cause==='peace')makePeace(s,0,1);
  if(cause==='return')setGeneralControl(s,0,null);
  if(cause==='defeat')g.hp=0;
  assert.ok(d.resolve(1,hit));
  assert.equal(c.hp,100);
  assert.equal(d.hit,undefined);
  if(cause==='return')assert.equal(duel(s),undefined);
}
{
  const {g,d,c,hit}=field();
  assert.ok(d.raise(0));
  assert.equal(d.receive(.1,{x:g.x,y:g.y+1},8),8);
  assert.equal(d.receive(.2,c,8),0);
  near(d.receive(.21,c,8),8*.28);
  assert.equal(d.receive(.9,c,8),8);
  assert.ok(!d.raise(1));
  assert.ok(d.start(1));
  d.resolve(1.21,hit);
  near(c.hp,100-4*shield.counter);
  assert.ok(d.raise(1.6));
  near(d.receive(2.1,c,10),2.8);
  assert.ok(!d.perfect);
  const {d:f}=field();
  assert.ok(f.raise(0));
  f.receive(.1,c,8);
  f.start(2);
  assert.ok(!f.counter);
}
{
  const {c,d}=field();
  const at=.2;
  near(d.approach(at,c,4),0);
  assert(d.warning(c,at+.18)>.25);
  d.expire(at+DT);
  assert.equal(d.warning(c,at+DT),-1);
  near(d.approach(1,c,4),0);
  near(d.approach(1.6,c,4),4*CADENCE.militia.cycle*DT);
  near(d.approach(1.6,c,4),0);
}
{
  const s=newGame({seed:123,difficulty:1,size:'small',tutorial:false});
  const [g]=generals(s);
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  const d=beginDuel(s,g);
  d.raise(0);d.start(0);
  const copy=JSON.parse(JSON.stringify(s));
  assert.ok(looksLikeSave(copy));
  assert.equal(duel(copy),undefined);
  const resumed=beginDuel(copy,copy.generals[0]);
  assert.ok(!resumed.raise(.2));
  assert.ok(!resumed.resolve(.2,()=>assert.fail('pending strike survived resume')));
  copy.generals[0].shieldReady=NaN;
  assert.ok(!looksLikeSave(copy));
}

{
  const {s,g,c,hit}=field();
  g.x=13.95;g.yaw=Math.PI/2;c.x=15.05;c.y=g.y;
  near(hit(1)!.damage,4);
  s.terrain[14*s.w+14]=T.WATER;
  assert.equal(hit(1),undefined);
}
{
  const {s,g}=field();
  placeBuilding(s,s.kingdoms[1],'wall',14,14,true);
  placeBuilding(s,s.kingdoms[1],'wall',13,13,true);
  setGeneralControl(s,0,{dx:1,dy:-1,yaw:0});
  for(let i=0;i<3;i++)tickGenerals(s);
  assert.ok(g.x<14&&g.y>=14);
}
{
  const {s,d,g,c,enemy}=field();
  near(d.approach(0,c,4),0);
  assert.ok(d.start(0));
  assert.ok(!d.challenge(0,enemy));
  d.challenge(DT,enemy);
  setGeneralControl(s,0,null);
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  const camera=beginDuel(s,g);
  d.resolve(.3,scale=>directContact(s,g,scale));
  near(c.hp,100);
  near(camera.approach(.6,c,4),4*CADENCE.militia.cycle*DT);
  assert.ok(!camera.challenge(2*DT,enemy));
  assert.ok(camera.warning(enemy,2*DT)>.6);
  assert.ok(camera.challenge(3*DT,enemy));
}

// A closed corner must stop targeting and incoming melee on the same
// tiles where it already stops walking. One open side still permits both.
for(const sealed of [false,true]){
  const {s,g,c,hit}=field();
  g.x=13.91;g.y=14.09;g.yaw=Math.PI/4;
  c.x=14.5;c.y=13.5;
  placeBuilding(s,s.kingdoms[1],'wall',14,14,true);
  if(sealed)placeBuilding(s,s.kingdoms[1],'wall',13,13,true);
  assert.equal(!!strikeTarget(s,g),!sealed);
  assert.equal(!!hit(1),!sealed);
  for(let i=0;i<4;i++)step(s);
  assert.equal(g.hp===100,sealed);
}

// A switch to the map on a windup, impact or recovery tick must never
// erase a hit or charge a second time for the same attack.
const rate=U.militia.atk*COMBAT.dmg*DT;
for(const mode of ['continuous','instant','one tick','map']){
  const {s,g}=field();
  if(mode==='map')setGeneralControl(s,0,null);
  for(let t=1;t<=36;t++){
    const leave=t%4===0 && (mode==='instant'||mode==='one tick');
    if(leave){
      setGeneralControl(s,0,null);
      if(mode==='one tick')step(s);
      setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
      beginDuel(s,g);
    }
    if(!leave||mode!=='one tick')step(s);
    const arrivals=t<4?0:1+Math.floor((t-4)/CADENCE.militia.cycle);
    near(g.hp,100-rate*(mode==='map'?t:arrivals*CADENCE.militia.cycle));
  }
}
{
  const {s,g,c,d}=field();
  step(s);
  assert.ok(d.raise(s.time));
  setGeneralControl(s,0,null);
  for(let t=2;t<=10;t++){
    step(s);
    const paid=t<4?0:Math.max(t,CADENCE.militia.cycle);
    near(g.hp,100-rate*paid);
  }
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  const resumed=beginDuel(s,g);
  assert.equal(resumed.warning(c,s.time),-1);
}
{
  const {s,g,c}=field();
  step(s);step(s);step(s);
  setGeneralControl(s,0,null);
  c.x+=5;
  step(s);
  c.x-=5;
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  const resumed=beginDuel(s,g);
  step(s);
  near(resumed.warning(c,s.time),0);
  near(g.hp,100);
}
{
  const {s,g,enemy}=field();
  s.companies=[];
  enemy.x=g.x;enemy.y=g.y-1;
  step(s);step(s);
  setGeneralControl(s,0,null);
  step(s);
  near(g.hp,100);
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  const resumed=beginDuel(s,g);
  assert.ok(resumed.warning(enemy,s.time)>.6);
  step(s);step(s);
  near(g.hp,94);
}

// Saving on the last windup tick used to cancel the entire incoming hit.
// Both Continue and immediately returning to first person owe the same hit.
const reload=(s:State)=>JSON.parse(JSON.stringify(s)) as State;
function reenter(s:State){
  const [g]=generals(s);
  assert.ok(!duel(s) && !isGeneralControlled(g));
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  return beginDuel(s,g);
}
{
  const {s,d,c}=field();
  step(s);step(s);step(s);
  d.raise(s.time);
  d.start(s.time);
  const before=JSON.stringify(s);
  assert.ok(looksLikeSave(s) && canResume(s));
  assert.equal(JSON.stringify(s),before);
  for(const pov of [false,true]){
    const copy=reload(s), [g]=generals(copy);
    if(pov){
      const fresh=reenter(copy);
      assert.ok(fresh.warning(copy.companies[0],copy.time)>.6);
      assert.ok(!fresh.shielded(copy.time) && !fresh.raise(copy.time));
      assert.ok(!fresh.resolve(copy.time+DT,()=>assert.fail('restored outgoing swing')));
    }
    step(copy);
    near(g.hp,96.22);
    near(copy.companies[0].hp,c.hp);
    // A second reload during recovery must not duplicate that payment.
    const recovering=reload(copy);
    if(pov)reenter(recovering);
    step(recovering);step(recovering);
    near(generals(recovering)[0].hp,96.22);
  }
  const lethal=reload(s);
  const leader=generals(lethal)[0];
  leader.hp=1;
  assert.ok(canResume(lethal));
  step(lethal);
  assert.ok(!leader.hp && !leader.incoming && looksLikeSave(lethal));

  const old=reload(s);
  delete generals(old)[0].incoming;
  assert.ok(looksLikeSave(old) && canResume(old));
  const gone=reload(s);
  gone.companies[0].id=gone.nextId++;
  assert.ok(looksLikeSave(gone) && canResume(gone));
  reenter(gone);
  step(gone);
  near(generals(gone)[0].hp,100);

  const data=generals(s)[0].incoming!;
  for(const bad of [null,{}, {...data,at:s.time+DT}, {...data,rivals:[[0,0]]}, {...data,rivals:[[1,3]]},
      {...data,companies:[[c.id,-1]]}, {...data,companies:[[c.id,.5]]}, {...data,companies:[[s.nextId,1]]},
      {...data,companies:[[c.id,2],[c.id,1]]}, {...data,companies:[null]}]){
    const copy=reload(s);
    Object.assign(generals(copy)[0],{incoming:bad});
    assert.ok(!looksLikeSave(copy),JSON.stringify(bad));
  }
}
// Re-enter every tick, including impact and recovery. Check different
// cadences and make sure a rival leader also keeps their original timing.
for(const type of ['militia','knights','archers','siege','rival'] as const){
  const {s,g,c,enemy}=field();
  if(type==='rival'){
    s.companies=[];
    enemy.x=g.x;enemy.y=g.y-1;
  }else c.type=type;
  let copy=reload(s);
  for(let t=1;t<=24;t++){
    reenter(copy);
    step(copy);
    step(s);
    near(generals(copy)[0].hp,g.hp);
    assert.ok(looksLikeSave(copy));
    copy=reload(copy);
  }
  assert.ok(g.hp<100);
}

// Fort fire is sustained. Guard reduces frontal damage until it expires,
// without farming counters or spending the parry on an unrelated attack.
for(const type of ['tower','keep'] as const){
  const {s,g,d}=field();
  s.companies=[];
  placeBuilding(s,s.kingdoms[1],type,13,12,true);
  const fire=(type==='keep'?6:4)*fireMul(s.kingdoms[1])*DT;
  assert.ok(d.raise(0));
  for(let t=1;t<=5;t++){
    step(s);
    near(g.hp,100-fire*(Math.min(t,4)*.28+Math.max(0,t-4)));
    assert.ok(!d.perfect && d.defended<0 && d.counterUntil<0);
  }
  while(s.time+1e-6<shield.recovery)step(s);
  assert.ok(d.raise(s.time));
  const before=g.hp;
  setGeneralControl(s,0,{dx:0,dy:0,yaw:Math.PI});
  step(s);
  near(before-g.hp,fire);
}
{
  const {s,g,d}=field();
  placeBuilding(s,s.kingdoms[1],'tower',13,12,true);
  step(s);step(s);step(s);
  assert.ok(d.raise(s.time));
  const before=g.hp;
  step(s);
  assert.ok(d.perfect && d.counterUntil>s.time);
  near(before-g.hp,4*fireMul(s.kingdoms[1])*DT*.28);
}
console.log('Direct combat timing, chains, corners, map transitions, truce, blocks, fort fire, retreat, pause poses and reload passed.');

// All three outcomes arrive on the same contact frame. Only a block
// reverses the cut. A successful swing carries into the next ready stance.
for(const equipped of ['sword','axe','spear'] as const){
  const traces=['miss','hit','block'].map(outcome=>{
    const {s,g}=field();
    g.armory={equipped,levels:{}};
    const d=beginDuel(s,g);
    assert.ok(d.start(0));
    const {impact,duration}=d.stroke;
    const before=gesture(d,impact,false);
    assert(d.resolve(impact,()=>outcome==='miss'?undefined:
      {x:13,y:14,damage:4,down:false,blocked:outcome==='block'}));
    const contact=gesture(d,impact,false);
    for(const key of ['u','v','reach','pitch','roll','twist','aim'] as const)near(before[key],contact[key]);
    near(contact.aim,1);
    const check=gesture(d,impact+.02,false);
    const late=gesture(d,impact+(duration-impact)*.38,false);
    const idle=gesture(d,duration+.3,false);
    assert.deepEqual(idle,gesture(d,-1,false));
    assert.deepEqual(gesture(d,impact,true),idle);
    for(let i=0;i<=240;i++){
      const pose=gesture(d,duration*i/240,false);
      assert(Object.values(pose).every(Number.isFinite));
      assert(pose.aim>=0&&pose.aim<=1);
    }
    return {check,late};
  });
  const [miss,hit,block]=traces;
  assert.equal(miss.check.kick,0);
  assert(hit.check.kick>0&&block.check.kick>hit.check.kick);
  assert(hit.late.brace<0&&block.late.brace>0);
}
console.log('PASS connected sword grips and distinct hit, miss and parry recovery on all melee weapons');
