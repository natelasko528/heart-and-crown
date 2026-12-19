// node_modules/.bin/tsx scripts/marshal-check.ts
import assert from 'node:assert/strict';
import { looksLikeSave, canResume } from '../src/sim/checkpoint';
import { DT, T } from '../src/sim/data';
import { beginDuel } from '../src/sim/duel';
import { generals, setGeneralControl, tickGenerals, rallyGeneral, strike, strikeTarget, campTarget } from '../src/sim/generals';
import { dodge, locked, lockTarget } from '../src/sim/hero-actions';
import { allowance, develop, hasTrait, stamina, strikeFactor } from '../src/sim/marshal';
import { appointOfficer, renameOfficer } from '../src/sim/officers';
import { newGame, declareWar, makePeace, type Company } from '../src/sim/sim';

const realm=()=>newGame({seed:4242,difficulty:1,size:'small',tutorial:false});
const approx=(a:number,b:number)=>assert(Math.abs(a-b)<1e-6,a+' ≠ '+b);
const company=(id:number,owner:number,x:number,y:number):Company=>({
  id,owner,x,y,type:'militia',hp:100,maxHp:100,order:{kind:'hold',tx:Math.floor(x),ty:Math.floor(y),k:-1},
  fight:0,path:[],repath:0,mor:30,cohesion:30
});
{
  const s=realm(),g=generals(s)[0],k=s.kingdoms[0];
  assert(looksLikeSave(s)&&canResume(s));
  assert.equal(g.command,undefined);
  assert.equal(allowance(s),1);
  assert.equal(develop(s,'marshal'),'');
  assert(develop(s,'vanguard'));
  k.stats.kills=5;
  assert.equal(develop(s,'marshal'),'');
  assert(develop(s,'marshal'));
  const a=company(s.nextId++,0,g.x,g.y), b=company(s.nextId++,0,g.x,g.y);
  s.companies.push(a,b);
  assert.equal(rallyGeneral(s,0),'');
  assert.equal(g.readyAt-s.time,39);
  assert.equal(a.mor,65);assert.equal(b.cohesion,50);
  assert(hasTrait(s,g,'orator'));assert(develop(s,'reset'));
  s.time=g.readyAt;s.tick=Math.round(s.time/DT);
  assert.equal(rallyGeneral(s,0),'');assert.equal(b.cohesion,75);
  const camp=s.camps!.find(c=>c.kind==='camp')!;
  camp.hp=1;
  strike(s,g,campTarget(camp));
  assert(hasTrait(s,g,'hunter'));
  k.res.gold=0;assert(develop(s,'sword'));
  k.res.gold=200;
  assert.equal(develop(s,'sword'),'');
  assert.equal(develop(s,'retinue'),'');
  assert.equal(k.res.gold,158);approx(strikeFactor(s,g,true),1.3);
  assert.equal(renameOfficer(s,'Lark Vale'),'');
  assert.equal(appointOfficer(s,'edith'),'');
  assert(!hasTrait(s,g,'hunter'));approx(strikeFactor(s,g,true),1);
  const balance=k.res.gold;
  assert.equal(develop(s,'sword'),'');assert.equal(develop(s,'retinue'),'');
  assert.equal(k.res.gold,balance);approx(strikeFactor(s,g,true),1.1);
  s.time+=45;s.tick=Math.round(s.time/DT);
  assert.equal(appointOfficer(s,'rowan'),'');
  assert(hasTrait(s,g,'hunter'));assert(hasTrait(s,g,'orator'));
  approx(strikeFactor(s,g,true),1.2);
  const saved=JSON.parse(JSON.stringify(s));
  assert(looksLikeSave(saved)&&canResume(saved));
  assert.deepEqual(saved.generals[0].command,g.command);
  for(const patch of [{marshal:4},{vanguard:-1},{retinue:'other'},{deeds:[null]},{exertion:{at:s.time+1,remaining:100}},{deeds:[...g.command!.deeds,...g.command!.deeds]}]){
    const bad=structuredClone(saved);Object.assign(bad.generals[0].command,patch);assert(!looksLikeSave(bad));
  }
}
{
  const s=realm(),g=generals(s)[0];
  g.x=g.y=13.5;s.terrain.fill(T.GRASS);
  const a=company(s.nextId++,1,13.5,12.5),b=company(s.nextId++,1,14,12.6);
  s.companies=[a,b];declareWar(s,0,1);
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  const d=beginDuel(s,g);
  assert.equal(lockTarget(s),'');assert.equal(locked(s,g),a);
  assert.equal(lockTarget(s,true),'');assert.equal(locked(s,g),b);
  assert.equal(strikeTarget(s,g),b);
  b.x=24;assert.equal(locked(s,g),undefined);
  assert.equal(lockTarget(s),'');
  makePeace(s,0,1);assert.equal(locked(s,g),undefined);
  assert(lockTarget(s));
  assert.equal(dodge(s,1,0,0),'');
  assert.equal(stamina(s,g),60);assert(dodge(s,1,0,0));
  assert.equal(d.receive(s.time+DT,a,5),0);
  assert.equal(d.receive(s.time+DT,a,5,true),5);
  for(let i=0;i<2;i++){s.time+=DT;tickGenerals(s)}
  approx(g.x,14.58);approx(g.y,13.5);
  assert.equal(d.receive(s.time,a,5),5);
  setGeneralControl(s,0,null);
  assert.equal(locked(s,g),undefined);
  assert(dodge(s,0,0,0));assert.equal(stamina(s,g),60);
  s.time+=3;assert.equal(stamina(s,g),100);
  s.kingdoms[0].stats.kills=5;
  assert.equal(develop(s,'vanguard'),'');assert.equal(develop(s,'vanguard'),'');
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});beginDuel(s,g);
  s.terrain[14*s.w+14]=T.WATER;
  assert.equal(dodge(s,0,0,0),'');
  assert.equal(stamina(s,g),70);
  for(let i=0;i<2;i++){s.time+=DT;tickGenerals(s)}
  assert(g.y>13.5&&g.y<14,'Backstep must stop at a river');
}
{
  const s=realm(),g=generals(s)[0];
  s.multiplayer=true;beginDuel(s,g);
  assert(develop(s,'marshal'));assert(dodge(s,1,0,0));assert(lockTarget(s));
  assert.equal(g.command,undefined);
}
console.log('PASS command training, earned traits, transfers, reload, targeting, dodge movement, damage, stamina and solo isolation');
