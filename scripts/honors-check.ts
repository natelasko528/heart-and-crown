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
