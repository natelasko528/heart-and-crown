import assert from 'node:assert/strict';
import { recordHit } from '../src/sim/battle';
import { looksLikeSave, canResume } from '../src/sim/checkpoint';
import { beginDuel, endDuel } from '../src/sim/duel';
import { strike, generals } from '../src/sim/generals';
import { appointOfficer, renameOfficer } from '../src/sim/officers';
import { feat, honorVeteran, remembered } from '../src/sim/honors';
import { declareWar, hurtCompany, newGame, spawnCompany, step, type State } from '../src/sim/sim';
const game=()=>newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
const load=(s:State):State=>JSON.parse(JSON.stringify(s));
{
  const s=game(),g=generals(s)[0];
  assert(looksLikeSave(load(s))&&canResume(load(s)));
  const unit=spawnCompany(s,s.kingdoms[0],'militia');
  unit.x=g.x;unit.y=g.y;unit.xp=194;unit.origin='Ashby';
  const target=spawnCompany(s,s.kingdoms[1],'militia');
  declareWar(s,0,1);
  target.hp=5;recordHit(s,unit,target,15,'hit');
  const h=unit.honors!;
  assert(h.name?.endsWith(' of Ashby'));
  hurtCompany(s,target,1e4,0,unit);
  assert.equal(h.wins,1);assert.equal(h.beside,1);
  assert.equal(h.first?.officer,'Rowan Vale');
  assert.equal(renameOfficer(s,'Ruth Ash'), '');
  assert.equal(s.standards?.beside?.first?.officer,'Rowan Vale');
  const injected=load(s);
  injected.standards!.beside!.first!.officer='<img src=x>';
  assert(!canResume(injected));
  assert(looksLikeSave(load(s))&&canResume(load(s)));
  const bad=load(s);bad.companies.find(c=>c.id===unit.id)!.honors!.name='<b>name</b>';
  assert(!looksLikeSave(bad));
  hurtCompany(s,unit,1e4,1);
  assert(remembered(s).some(l=>l.text.includes(h.name!+' fell in battle')));
}
{
  const s=game(),g=generals(s)[0],rival=s.generals![1];
  declareWar(s,0,1);g.hp=g.maxHp*.19;
  beginDuel(s,g);rival.hp=1;
  strike(s,g,rival);
  assert(feat(s)?.message.includes('Last stand'));
  const book=g.command!.service!.rowan!;
  assert.deepEqual(book,{personal:1,stands:1,rescues:0,rivals:1,wins:1});
  endDuel(s);g.hp=g.maxHp;
  const target=spawnCompany(s,s.kingdoms[1],'archers');target.hp=1;
  strike(s,g,target);
  assert.equal(book.wins,2);assert.equal(book.personal,1);
  s.kingdoms[0].res.gold=500;
  assert.equal(renameOfficer(s,'Oswin'),'');
  assert.equal(appointOfficer(s,'hugh'),'');
  assert.equal(g.command!.service!.hugh,undefined);
  const snap=load(s);
  assert(looksLikeSave(snap)&&canResume(snap));
  snap.generals![0].command!.service!.rowan!.wins=-1;
  assert(!looksLikeSave(snap));
}
{
  const s=game(),c=spawnCompany(s,s.kingdoms[0],'archers');
  c.xp=200;
  step(s);assert(c.honors?.name);
  const exactlyOnce=s.log.length;
  honorVeteran(s,c);assert.equal(s.log.length,exactlyOnce);
  const solo=game(),u=spawnCompany(solo,solo.kingdoms[0],'militia');
  solo.multiplayer=true;u.xp=200;honorVeteran(solo,u);assert(!u.honors);
}
console.log('Veteran standards, memorials, officer service, POV last stands, old saves and invalid records passed.');
// Passengers are removed from their transport before fatal damage is applied.
{
  const s=game(),k=s.kingdoms[0],c=spawnCompany(s,k,'archers');
  c.xp=200;honorVeteran(s,c);
  s.companies.splice(s.companies.indexOf(c),1);
  const losses=k.stats.losses,kills=s.kingdoms[1].stats.kills;
  for(let i=0;i<2;i++)hurtCompany(s,c,c.maxHp,1);
  assert.equal(k.stats.losses,losses+1);assert.equal(s.kingdoms[1].stats.kills,kills+1);
  assert.equal(s.log.filter(l=>l.text.includes(c.honors!.name!+' fell')).length,1);
}

// A company commits to one role. The title survives promotion and reload.
import { recordDefence, recordWin, swear } from '../src/sim/honors';
for(const role of ['away','beside','rescues']){
  const s=game(),k=s.kingdoms[0],g=generals(s)[0];
  const unit=spawnCompany(s,k,'archers'),other=spawnCompany(s,k,'militia');
  unit.origin='Ashby';
  assert(!swear(s,unit,'bogus'));
  assert(swear(s,unit,role));
  const name=unit.honors!.oath!.title;
  assert(name.endsWith(' of Ashby'));
  assert(!swear(s,other,role)&&!swear(s,unit,role));
  const invalid=load(s);
  invalid.companies.find(c=>c.id===other.id)!.honors=unit.honors;
  assert(!canResume(invalid));
  unit.x=g.x+(role==='away'?0:7);unit.y=g.y;
  recordWin(s,0,unit,undefined,'company');
  assert.equal(unit.xp??0,0);
  unit.x=g.x+(role==='away'?7:0);
  unit.xp=0;
  function deed(){
    if(role==='rescues')recordDefence(s,unit,'Farm');
    else recordWin(s,0,unit,undefined,'company');
  }
  deed();assert.equal(unit.xp,80);assert(canResume(load(s)));
  const bad=load(s);bad.swornDeeds!.away={name:'<injected>',at:0};assert(!canResume(bad));
  deed();assert.equal(unit.xp,200);assert.equal(unit.honors?.name,name);
  assert(canResume(load(s)));
  const fake=load(s);
  const stats=fake.companies.find(c=>c.id===unit.id)!.honors!;
  stats.defended=stats.wins=stats.beside=stats.rescues=0;delete stats.first;
  assert(!canResume(fake));
  hurtCompany(s,unit,10000,1);
  if(role==='rescues')assert(remembered(s).some(e=>e.text.includes('Raids stopped 2')));
  other.origin=unit.origin;
  assert(swear(s,other,role));
  assert.notEqual(other.honors?.oath?.title,name);
  assert(canResume(load(s)));
}
for(const mode of ['online','daily','night']){
  const s=game(),c=spawnCompany(s,s.kingdoms[0],'archers');
  if(mode==='daily')s.daily={key:'daily',first:true};
  if(mode==='night')s.decree='night';
  if(mode==='online')s.multiplayer=true;
  assert(!swear(s,c,'rescues'));
}
console.log('Sworn company exclusivity, save safety, XP by role, veteran continuity and succession passed.');

for(const outcome of ['joint','expired','other','solo'] as const){
  const s=game(),g=generals(s)[0];
  const c=spawnCompany(s,s.kingdoms[0],'militia');
  assert(swear(s,c,'beside'));
  const bad=load(s);
  bad.companies.find(u=>u.id===c.id)!.honors!.oath!.kept=2;
  assert(!canResume(bad),'An untested recruit cannot have fulfilled two deeds');
  c.x=g.x;c.y=g.y;
  declareWar(s,0,1);
  const foe=spawnCompany(s,s.kingdoms[1],'militia');
  hurtCompany(s,foe,3,0,c);
  assert(canResume(load(s)));
  if(outcome==='expired')s.time+=6;
  const target=outcome==='other'?spawnCompany(s,s.kingdoms[1],'militia'):foe;
  hurtCompany(s,target,1e4,0,outcome==='solo'?c:'general');
  hurtCompany(s,target,1e4,0,'general');
  const earns=outcome==='joint'||outcome==='solo';
  assert.equal(c.honors?.wins,earns?1:0);
  assert.equal(c.honors?.oath?.kept,earns?1:0);
  assert.equal(!!s.swornDeeds?.beside,earns);
  if(s.standards?.beside?.first){
    s.standards.beside.first.at=s.time+90;
    assert(!looksLikeSave(s));
  }
}
console.log('One credit for a timely assist or personal blow. No credit for stale or unrelated targets.');
{
  const s=game(),trebuchet=spawnCompany(s,s.kingdoms[0],'siege');
  assert(!swear(s,trebuchet,'rescues'));
  assert(swear(s,trebuchet,'away'));
}
