import assert from 'node:assert/strict';
import { applyOrder, createMatch, matchDigest, tickMatch, type Order } from '../src/online-match';
import { DT, T } from '../src/sim/data';
import { duel, shield } from '../src/sim/duel';
import { GENERAL, isGeneralControlled } from '../src/sim/generals';
import { placeBuilding, type State } from '../src/sim/sim';

const enter={kind:'hero',action:'enter'} as const;
const leave={kind:'hero',action:'leave'} as const;
const strike={kind:'hero',action:'strike',yaw:0} as const;
const drive={kind:'hero',action:'drive',dx:100,dy:0,yaw:1571} as const;
const near=(x:number,y:number)=>assert(Math.abs(x-y)<1e-6,x+' vs '+y);
const send=(s:State,seat:number,o:Order)=>assert.equal(applyOrder(s,seat,o),'');
function deny(s:State,seat:number,o:unknown){
  const before=matchDigest(s),snapshot=structuredClone(s);
  assert.ok(applyOrder(s,seat,o),'accepted '+JSON.stringify(o));
  assert.deepEqual(s,snapshot);
  assert.equal(matchDigest(s),before);
}
function tick(s:State,n=1){for(let i=0;i<n;i++)tickMatch(s)}
function field(){
  const s=createMatch({seed:84327,players:2});
  s.terrain.fill(T.GRASS);
  s.companies=[];s.camps=[];
  const [a,b]=s.generals!;
  a.x=b.x=13.5;a.y=13.5;b.y=14.5;
  return {s,a,b};
}

// The guest steers only their own general. The packet cannot prescribe a
// player id, position, damage, attack target, cooldown or movement speed.
{
  const s=createMatch({seed:49,players:4,mode:'coop'});
  const g=s.generals![3];
  deny(s,4,enter);
  deny(s,3,drive);
  deny(s,3,{...enter,seat:0});
  send(s,3,enter);
  assert(isGeneralControlled(g));
  assert(!isGeneralControlled(s.generals![0]));
  for(const bad of [enter,{...strike,target:1},{...strike,power:999},{...strike,yaw:3143},
    {...drive,owner:0},{...drive,x:2},{...drive,dx:101},{...drive,dy:-101},{...drive,yaw:null},
    {...drive,dy:'1'},{...drive,dx:NaN},{...drive,dx:.05},{...drive,yaw:Infinity},
    {...leave,guards:[]},{...leave,action:'constructor'},
    {kind:'general',mode:'hold',x:1,y:1}])deny(s,3,bad);
  send(s,3,{kind:'hero',action:'guard'});
  assert(g.guards.length && g.guards.every(id=>s.companies.find(c=>c.id===id)?.owner===3));
  send(s,3,{kind:'rally'});
  assert(g.rallyUntil && !s.generals![0].rallyUntil);
  send(s,3,leave);
  assert(!g.guards.length && !isGeneralControlled(g) && !duel(s,3));
  send(s,3,{kind:'general',mode:'hold',x:1,y:1});
  send(s,3,enter);
  send(s,3,{kind:'surrender'});
  assert(!isGeneralControlled(g) && !duel(s,3));
  deny(s,3,enter);
}

// Floods of packets do not spend extra simulation time or bypass terrain.
for(const obstacle of ['water','wall','none']){
  const {s,a,b}=field();
  a.x=10.5;
  if(obstacle==='water')s.terrain[14*s.w+14]=T.WATER;
  if(obstacle==='wall')assert(placeBuilding(s,s.kingdoms[0],'wall',14,14,true));
  send(s,1,enter);
  for(let i=0;i<10;i++)send(s,1,drive);
  near(b.x,13.5);
  tick(s);
  near(b.x,13.5+DT*GENERAL.speed);
  tick(s,6);
  if(obstacle==='none')near(b.x,13.5+7*DT*GENERAL.speed);
  else assert(b.x<14);
  const x=b.x;
  tick(s,93);
  near(x,b.x);
  assert(!duel(s,1) && !isGeneralControlled(b),'expired controls return to map');
}

// Two simultaneous sessions with separate shields, parry and strike clocks.
{
  const {s,a,b}=field();
  send(s,0,enter);send(s,1,enter);
  send(s,0,{kind:'hero',action:'shield',yaw:3142});
  deny(s,0,{kind:'hero',action:'shield',yaw:0});
  send(s,1,strike);
  near(a.hp,100);
  tick(s);
  near(a.hp,100);
  assert(duel(s,0)?.perfect && !duel(s,1)?.perfect);
  send(s,0,{...strike,yaw:3142});
  tick(s);
  near(b.hp,100-6*shield.counter);
  tick(s,2);
  near(b.hp,100-6*shield.counter);
  send(s,1,strike);
  send(s,1,leave);
  tick(s,2);
  near(a.hp,100);
  assert(!duel(s,1) && duel(s,0));
}

for(const reason of ['peace','sidestep','defeat','back']){
  const {s,a,b}=field();
  send(s,0,enter);send(s,1,enter);
  if(reason==='defeat')a.hp=1;
  send(s,1,strike);
  if(reason==='peace')s.war[0][1]=s.war[1][0]=0;
  if(reason==='sidestep')send(s,0,{...drive,dx:0,dy:-100});
  if(reason==='back')send(s,1,leave);
  tick(s);
  if(reason==='defeat'){
    assert(a.hp===0 && !duel(s,0) && !isGeneralControlled(a));
    deny(s,0,enter);
    assert(duel(s,1) && isGeneralControlled(b));
  }else near(a.hp,100);
}

// Replay steering, repeated swings and release in the host's tick order.
{
  const {s,a}=field(), other=field().s;
  for(let i=0;i<65;i++){
    const both=(seat:number,o:Order)=>{
      send(s,seat,o);send(other,seat,JSON.parse(JSON.stringify(o)));
    };
    if(!i){both(0,enter);both(1,enter)}
    if(i===15){both(0,{...drive,dx:0,yaw:3142});both(1,{...drive,dx:0,yaw:0})}
    if(i<30 && i%5===0)both(1,strike);
    if(i===30){assert(a.hp<80);both(0,leave)}
    if(i===35)both(1,{...drive,dy:100});
    if(i===40)both(1,leave);
    assert.equal(matchDigest(s),matchDigest(other));
    tick(s);tick(other);
    assert.equal(matchDigest(s),matchDigest(other));
  }
}
console.log('Room generals passed: validation, movement, collision, escort, combat, parry, expiry, exit and replay.');
