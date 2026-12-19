// npx tsx scripts/dominion-check.ts
import assert from 'node:assert/strict';
import { DT, RES, T } from '../src/sim/data';
import { canResume } from '../src/sim/checkpoint';
import { counteroffer, influence, negotiate, nextRealm, sendEnvoy, sign, tickEnvoys } from '../src/sim/dominion';
import { computeRates, makePeace, newGame, placeBuilding, spawnCompany, step, type State } from '../src/sim/sim';
import { queueShip } from '../src/sim/navy';
import { genSites } from '../src/sim/sites';
const options={seed:4242,size:'small' as const,difficulty:1,tutorial:false};
const clone=(s:State):State=>JSON.parse(JSON.stringify(s));
{
  const old=newGame(options), forge=newGame({...options,house:'anvil'}), sea=newGame({...options,house:'haven'});
  assert(!old.dominion&&canResume(old));
  assert.deepEqual(old.terrain,forge.terrain);
  assert.deepEqual(old.terrain,sea.terrain);
  assert.equal(old.rng,sea.rng);
  assert.equal(forge.kingdoms[0].res.stone-old.kingdoms[0].res.stone,20);
  assert.equal(sea.kingdoms[0].res.timber-old.kingdoms[0].res.timber,30);
  assert(sea.kingdoms[0].rates.net.gold>old.kingdoms[0].rates.net.gold);
  assert(canResume(clone(sea)));
  assert(!canResume({...sea,dominion:{house:'constructor' as 'vale'}}));
  const reader=newGame({...options,house:'archive'});
  assert(computeRates(reader,reader.kingdoms[0]).learning>old.kingdoms[0].rates.learning);
}
{
  const s=newGame(options);
  s.met=[1];
  const [me,rival]=s.kingdoms, offer={lots:{timber:3,gold:2,stone:-1,food:-1},safe:true};
  assert.equal(negotiate(s,1,offer),'');
  me.res.gold=0;
  const zero=JSON.stringify(s);
  assert(sign(s,1,offer));assert.equal(JSON.stringify(s),zero);
  me.res.gold=60;
  rival.res.stone=2;
  const low=JSON.stringify(s);
  assert(sign(s,1,offer));assert.equal(JSON.stringify(s),low);
  rival.res.stone=40;
  const draft={lots:{food:1,timber:-3},safe:false};
  assert.match(negotiate(s,1,draft),/Counteroffer/);
  const suggestion=counteroffer(s,1,draft);
  assert(suggestion);
  assert.equal(negotiate(s,1,suggestion.revised),'');
  assert.deepEqual(draft.lots,{food:1,timber:-3});
  const sums=()=>RES.map(r=>me.res[r]+rival.res[r]), before=sums();
  assert.equal(sign(s,1,offer),'');
  assert.deepEqual(sums(),before);
  assert.deepEqual(me.res,{timber:100,food:140,iron:0,stone:50,gold:40});
  assert.equal(s.truce[1][0],120);
  assert.match(sign(s,1,offer),/caravan/);
  assert(canResume(clone(s)));
}
{
  const s=newGame(options);genSites(s);s.met=[1];
  const v=s.sites!.find(site=>site.sk==='village')!;
  assert(v);
  s.explored[v.y*s.w+v.x]=1;
  v.friend=1;
  s.kingdoms[1].res.gold=200;
  for(let i=0;i<2;i++){
    assert.equal(sendEnvoy(s,v.id),'');
    assert(sendEnvoy(s,v.id));
    assert(canResume(clone(s)));
    s.time=influence(s,v).due;
    s.tick=Math.round(s.time/DT);
    tickEnvoys(s);
  }
  assert.equal(v.friend,0);assert.equal(s.kingdoms[0].res.gold,30);
  s.time=s.dominion!.rivalAt!;tickEnvoys(s);
  assert.equal(influence(s,v).from,1);
  s.time=influence(s,v).due;tickEnvoys(s);
  assert.equal(sendEnvoy(s,v.id,1),'');
  s.time=influence(s,v).due;tickEnvoys(s);
  assert.equal(v.friend,1);
}
function landingMatch(){
  const s=newGame(options),[player,rival]=s.kingdoms;
  s.terrain.fill(T.GRASS);s.explored.fill(1);s.camps=[];s.sites=[];s.graceUntil=0;
  for(const k of s.kingdoms){k.ai.next=1e9;k.autoAb=false}
  for(let x=6;x<=20;x++)s.terrain[14*s.w+x]=T.WATER;
  const pier=player.hx<14?20:6, beach=26-pier;
  const b=placeBuilding(s,rival,'harbor',pier,14,true)!;
  placeBuilding(s,player,'farm',beach,12,true);
  const c=spawnCompany(s,rival,'militia');
  c.x=pier+.5;c.y=13.5;c.order={kind:'hold',k:-1,tx:pier,ty:13};
  spawnCompany(s,rival,'militia');
  rival.res.timber=70;rival.res.gold=30;
  s.war[0][1]=s.war[1][0]=1;
  assert.equal(queueShip(s,b,'barge'),'');
  for(let i=0;i<130&&!s.ships?.[0]?.passenger;i++)step(s);
  assert.equal(s.ships?.[0]?.passenger?.id,c.id);
  assert(canResume(clone(s)));
  return {s,c};
}
{
  const {s,c}=landingMatch();
  for(let i=0;i<250&&!s.log.some(e=>e.text.includes('landed from a barge'));i++)step(s);
  assert(!s.ships![0].passenger);
  assert(s.companies.includes(c)&&s.log.some(e=>e.text.includes('landed from a barge')));
  assert.equal(c.order.kind,'raid');
  assert(canResume(clone(s)));
}
{
  const {s,c}=landingMatch();
  makePeace(s,1,0);
  for(let i=0;i<220&&s.dominion?.voyage;i++)step(s);
  assert(!s.ships![0].passenger&&s.companies.includes(c));
  assert(!s.war[0][1]&&c.order.kind!=='raid');
}
{
  const s=newGame({...options,chapter:'oath',house:'anvil'});
  assert(!nextRealm(s,'pass'));
  s.over={winner:0,why:'',type:'conquest',time:100};
  const a=nextRealm(s,'pass')!,b=nextRealm(s,'tide')!;
  assert(a&&b&&a.seed!==b.seed&&a.layout!==b.layout&&!nextRealm(s,'script'));
  const next=newGame({...options,...a}), rival=newGame({...options,...b});
  assert(canResume(clone(next))&&canResume(clone(rival)));
  assert.notDeepEqual(next.terrain,rival.terrain);
  assert.equal(next.dominion?.house,'anvil');
  next.over=s.over;
  const end=newGame({...options,...nextRealm(next,'script')});
  end.over=s.over;
  assert.equal(end.dominion?.chapter,'script');
  assert(!nextRealm(end,'oath'));
}
{
  const s=newGame({...options,coop:true,players:4,chapter:'oath',house:'anvil'});
  assert(!s.dominion);
  assert(sign(s,1,{lots:{food:1},safe:false}));
  assert(sendEnvoy(s,1));
}
console.log('Houses, atomic negotiation, envoys, naval assault and recall, campaign branches and saves passed.');
