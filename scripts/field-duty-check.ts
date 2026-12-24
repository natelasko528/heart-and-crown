import { swear } from '../src/sim/honors';
import assert from 'node:assert/strict';
import { T, U, CADENCE, type UType } from '../src/sim/data';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { hurtCompany, armyRoster, declareWar, demolish, dps, hurtBuilding, newGame, orderCompany,
  placeBuilding, reveal, seesTile, step, type Company, type State } from '../src/sim/sim';
import { garrison, leaveTower, restCompany, resupply } from '../src/sim/field-duty';
import { rank, SHOTS } from '../src/sim/readiness';

function field(){
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  s.terrain.fill(T.GRASS);s.explored.fill(1);
  s.companies=[];s.camps=[];
  for(const k of s.kingdoms){k.ai.next=1e9;k.autoAb=false}
  declareWar(s,0,1);
  return s;
}
function company(s:State,type:UType,x:number,owner=0,y=14){
  const hp=U[type].hp;
  const c:Company={id:s.nextId++,owner,type,x:x+.5,y:y+.5,hp,maxHp:hp,stance:2,
    order:{kind:'hold',tx:x,ty:y,k:-1},ab:1000,path:[],repath:0,fight:0};
  s.companies.push(c);
  return c;
}
function attack(s:State,c:Company,e:Company){
  orderCompany(s,c,{kind:'attack',tt:'c',id:e.id,k:e.owner,tx:Math.floor(e.x),ty:Math.floor(e.y)});
}
function tick(s:State,n:number){for(let i=0;i<n;i++)step(s)}
function copy(s:State):State{return JSON.parse(JSON.stringify(s))}
function restore(s:State){
  const saved=copy(s);assert(looksLikeSave(saved)&&canResume(saved));return saved;
}
// Old companies start fresh. Fatigue reduces both travel and damage. Rest
// removes the penalty, then combat earns permanent (bounded) rank bonuses.
{
  const s=field(),crew=company(s,'militia',10),foe=company(s,'siege',11,1);
  restore(s);
  const fresh=dps(s,crew,foe);
  crew.fatigue=100;
  assert(dps(s,crew,foe)<fresh);
  assert(restCompany(s,crew));tick(s,60);
  assert(!crew.fatigue&&!crew.camped);assert.equal(dps(s,crew,foe),fresh);
  foe.maxHp=foe.hp=5000;attack(s,crew,foe);
  for(let i=0;i<600&&rank(crew)<2;i++)step(s);
  assert.equal(rank(crew),2);
  orderCompany(s,crew,{kind:'hold',tx:10,ty:14,k:-1});tick(s,16);
  if(crew.fatigue)assert(restCompany(s,crew));
  tick(s,60);assert(dps(s,crew,foe)>fresh);
  assert.equal(rank(restore(s).companies[0]),2);
  const broken=copy(s);broken.companies[0].xp=300;assert(!looksLikeSave(broken));
}
{
  const march=(tired:boolean)=>{
    const s=field(),c=company(s,'militia',9);
    if(tired)c.fatigue=95;
    orderCompany(s,c,{kind:'move',tx:19,ty:14,k:-1});tick(s,15);
    assert(c.fatigue);return c.x;
  };
  assert(march(true)<march(false));
}
// Fire a real salvo, reload after a save, march to barracks and refill.
{
  let s=field(),engine=company(s,'siege',13),foe=company(s,'siege',15,1);
  foe.maxHp=foe.hp=5000;
  placeBuilding(s,s.kingdoms[0],'barracks',9,14,true);
  attack(s,engine,foe);
  tick(s,CADENCE.siege.cycle*SHOTS+3);
  assert.equal(engine.ammo,0);
  const hp=foe.hp;tick(s,30);assert.equal(foe.hp,hp);
  s=restore(s);engine=s.companies[0];foe=s.companies[1];
  assert(resupply(s,engine));tick(s,90);assert.equal(engine.ammo,SHOTS);
  company(s,'archers',13,0,15);attack(s,engine,foe);tick(s,65);assert(foe.hp<hp);
  const bad=copy(s);bad.companies[0].ammo=-1;assert(!looksLikeSave(bad));
}
// Enter and leave, including a save while sheltered. One roster slot and
// one company id throughout. Occupants are exposed when the tower falls.
{
  let s=field(),tower=placeBuilding(s,s.kingdoms[0],'tower',13,14,true)!;
  const c=company(s,'archers',11),other=company(s,'militia',9);
  assert(swear(s,c,'rescues'));
  assert(garrison(s,c,tower));assert(!garrison(s,other,tower));tick(s,40);
  assert.equal(tower.garrison,c);assert(!s.companies.includes(c));assert.equal(armyRoster(s,0).length,2);
  s=restore(s);tower=s.buildings.find(b=>b.id===tower.id)!;
  assert.equal(tower.garrison?.honors?.oath?.kind,"rescues");
  assert(!swear(s,s.companies.find(u=>u.id===other.id)!,"away"));
  const duplicate=copy(s);duplicate.companies.push(duplicate.buildings.find(b=>b.id===tower.id)!.garrison!);
  assert(!looksLikeSave(duplicate));
  assert(leaveTower(s,tower));assert(!leaveTower(s,tower));
  const returned=s.companies.find(u=>u.id===c.id)!;
  assert(Math.hypot(returned.x-tower.x-.5,returned.y-tower.y-.5)>=1);
  assert(garrison(s,returned,tower));tick(s,20);assert(tower.garrison);
  const hp=returned.hp;hurtBuilding(s,tower,tower.hp+1,1);
  assert(!s.buildings.includes(tower));assert(s.companies.includes(returned));
  assert.equal(returned.hp,hp*.6);assert.equal(armyRoster(s,0).length,2);restore(s);
}
// A sheltered crew contributes to the same arrow, never a second shot.
{
  function impact(manned:boolean){
    const s=field(),tower=placeBuilding(s,s.kingdoms[0],'tower',13,14,true)!;
    if(manned)assert(garrison(s,company(s,'militia',13),tower));
    const foe=company(s,'militia',15,1);
    tick(s,CADENCE.tower.windup+1);
    return foe.maxHp-foe.hp;
  }
  const base=impact(false);assert(base>0);assert(Math.abs(impact(true)-1.5*base)<1e-6);
}
// A gap reveals a previously hidden target to both live sight consumers.
{
  const s=field(),scout=company(s,'archers',11),foe=company(s,'militia',13,1);
  const wall=placeBuilding(s,s.kingdoms[1],'wall',12,14,true)!;
  const seen=(x:number)=>{const sight=new Uint8Array(s.w*s.h);reveal(s,sight);return sight[s.w*14+x]};
  assert.equal(seen(12),1);assert.equal(seen(13),0);assert(!seesTile(s,0,13,14));
  assert(!seesTile(restore(s),0,13,14));
  scout.stance=1;tick(s,20);assert.equal(foe.hp,foe.maxHp);
  demolish(s,wall);assert.equal(seen(13),1);assert(seesTile(s,0,13,14));
  tick(s,20);assert(foe.hp<foe.maxHp);
}
// Existing online matches retain their original sight, damage and orders.
{
  const s=field(),c=company(s,'siege',11),foe=company(s,'militia',13,1);
  const tower=placeBuilding(s,s.kingdoms[0],'tower',9,14,true)!;
  placeBuilding(s,s.kingdoms[1],'wall',12,14,true);
  s.multiplayer=true;
  assert(!garrison(s,company(s,'militia',8),tower));assert(seesTile(s,0,13,14));
  attack(s,c,foe);tick(s,25);
  assert(foe.hp<foe.maxHp);assert.equal(c.xp,undefined);assert.equal(c.ammo,undefined);assert.equal(c.fatigue,undefined);
}
console.log('Field duty passed ranks, fatigue, rest, siege resupply, tower loss, wall sight, save validation and online isolation.');
{
  const s=field(),k=s.kingdoms[0],tower=placeBuilding(s,k,'tower',13,14,true)!;
  const c=company(s,'archers',11);c.xp=200;
  assert(garrison(s,c,tower));tick(s,40);assert.equal(tower.garrison,c);
  delete c.honors; // old garrison save
  tick(s,1);assert(c.honors);
  const losses=k.stats.losses;
  k.res.food=0;k.rates.net.food=-10;c.hp=.05;
  tick(s,2);
  assert(!tower.garrison);assert.equal(k.stats.losses,losses+1);
  assert.equal(s.log.filter(l=>l.text.includes('were lost on campaign')).length,1);
}

{
  const s=field(),tower=placeBuilding(s,s.kingdoms[0],'tower',13,14,true)!;
  const c=company(s,'archers',11);
  assert(swear(s,c,'beside'));
  const dead=copy(s);dead.companies[0].hp=0;assert(!canResume(dead));
  assert(garrison(s,c,tower));tick(s,40);assert.equal(tower.garrison,c);
  const enemy=company(s,'militia',14,1);
  Object.assign(s.generals![0],{x:c.x,y:c.y});
  hurtCompany(s,enemy,1,0,undefined,c);
  hurtCompany(s,enemy,1000,0,'general');
  assert.equal(c.honors?.oath?.kept,1);
  assert.equal(c.honors?.beside,1);
  restore(s);
}
console.log('A garrison sharing the kill with the general earned its oath, and a dead company cannot occupy the oath slot.');
for(const seed of [1739,4242,9821,9822,9823,9922]){
  const {callMuster,canPlace,orderGroup,isDone}=await import('../src/sim/sim');
  let s=newGame({seed,difficulty:1,size:'small',tutorial:false});
  const k=s.kingdoms[0];
  const cell=s.explored.map((_,i)=>({x:i%s.w,y:Math.floor(i/s.w)}))
    .filter(t=>!canPlace(s,k,'farm',t.x,t.y)).sort((a,b)=>Math.hypot(a.x-k.hx,a.y-k.hy)-Math.hypot(b.x-k.hx,b.y-k.hy))[0];
  const farm=placeBuilding(s,k,'farm',cell.x,cell.y)!;
  for(let i=0;i<400&&!isDone(farm);i++)step(s);
  assert(isDone(farm));assert.equal(callMuster(s,k),'');
  let c=s.companies.find(v=>v.owner===0)!;
  assert(swear(s,c,'rescues'));
  const post=()=>orderGroup(s,[c],'guard',farm.x,farm.y,{id:farm.id});
  post();tick(s,100);
  const elapsed=c.honors!.oath!.watch!;
  assert(elapsed>0&&elapsed<225);
  const forged=copy(s);forged.companies.find(v=>v.id===c.id)!.honors!.oath!.watch=225;
  assert(!canResume(forged));
  s=restore(s);c=s.companies.find(v=>v.id===c.id)!;
  orderCompany(s,c,{kind:'hold',tx:Math.floor(c.x),ty:Math.floor(c.y),k:-1});
  tick(s,20);assert.equal(c.honors?.oath?.watch,elapsed);
  post();tick(s,225-elapsed-1);assert(!s.swornDeeds);
  step(s);assert.equal(c.honors?.oath?.kept,1);
  assert.equal(c.xp,80);assert(!s.standards?.rescues);
  console.log('Farm duty',seed,s.time.toFixed(1),c.honors?.oath?.title);
  tick(s,230);assert.equal(c.honors?.oath?.kept,1);
  assert(!c.honors?.defended&&!c.honors?.rescues);
  restore(s);
}
