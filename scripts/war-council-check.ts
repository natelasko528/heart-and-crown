import assert from 'node:assert/strict';
import { canStart, mapBallot, sameRules, validRoster } from '../src/online-lobby';
import { createMatch, defaults, applyOrder, tickMatch, matchDigest } from '../src/online-match';
import { treatyView, caravanAt, tickTreaties, TERMS } from '../src/online-treaties';
import { sightOwners } from '../src/sim/field-sight';
import { canPlace, firstSide, teamPrestige, prestige, hostile } from '../src/sim/sim';
import { DT } from '../src/sim/data';

const ready={approved:true};
assert(!canStart('versus',[]));
assert(!canStart('teams',[ready,ready]));
assert(!canStart('teams',[ready,{},ready]));
assert(canStart('teams',[ready,ready,ready]));
assert(canStart('coop',[ready]));
const tied={votes:['classic','straits','classic','straits'],revision:1,seat:1,approved:14};
assert(validRoster(tied,4,defaults));
assert(!validRoster({...tied,seat:4},4,defaults));
assert(!validRoster({...tied,approved:16},4,defaults));
assert(!validRoster({...tied,revision:1.2},4,defaults));
assert(!validRoster({...tied,votes:['classic',null,null,'river']},4,defaults));
assert(!validRoster(tied,4,{...defaults,layout:'straits'}));
assert(!sameRules(defaults,{...defaults,mode:'teams'}));
assert.equal(mapBallot(['straits','classic',null]).layout,'straits');
assert.equal(mapBallot(['straits','classic','classic',null]).layout,'classic');
assert.throws(()=>createMatch({players:3,mode:'teams',seed:1}));

for(const layout of ['classic','straits'] as const){
  const config={players:4,mode:'teams' as const,seed:52,layout};
  const s=createMatch(config);
  assert(s.teams&&!s.coop&&s.kingdoms.every(k=>k.human));
  for(const k of s.kingdoms){
    const own=k.id<2;
    assert.equal(firstSide(s,k),own);
    assert.equal(sightOwners(s,k.id),own?3:12);
    assert.equal(teamPrestige(s,own),prestige(s,k)+prestige(s,s.kingdoms[k.id^1]));
    for(const j of s.kingdoms){
      if(k.id===j.id)continue;
      const friendly=(j.id<2)===own;
      assert.equal(hostile(s,k.id,j.id),!friendly);
      assert.equal(treatyView(s,k.id,j.id).locked,friendly);
      assert.equal(treatyView(s,k.id,j.id).allied,friendly);
      assert(applyOrder(s,k.id,{kind:'treaty',target:j.id,action:'ally'}));
      if(!friendly)assert(applyOrder(s,k.id,{kind:'treaty',target:j.id,action:'gift',give:'gold'}));
    }
  }
  assert.equal(applyOrder(s,0,{kind:'treaty',target:1,action:'gift',give:'gold'}),'');
  assert.equal(applyOrder(s,2,{kind:'surrender'}),'');
  assert.equal(s.over,null);
  assert.equal(sightOwners(s,2),8);
  assert.equal(teamPrestige(s,false),prestige(s,s.kingdoms[3]));
  assert.equal(applyOrder(s,3,{kind:'surrender'}),'');
  assert.equal(s.over!.type,'conquest');
  assert(s.over!.winner<2);
  const t=createMatch(config);
  t.limit=DT;
  t.kingdoms[3].stats.kills=40;
  tickMatch(t);
  assert.equal(t.over!.type,'prestige');
  assert(t.over!.winner>=2);
}

function convoy(players:number,layout:'classic'|'straits',guarded:boolean,owner=0,legacy=false){
  const s=createMatch({players,mode:'escort',seed:20,layout});
  assert(s.coop&&s.escorted===0);
  if(legacy)s.legacyEscort=true;
  const a=s.kingdoms[0],b=s.kingdoms[1];
  Object.assign(a.res,{food:110,timber:0});
  Object.assign(b.res,{food:0,timber:90});
  assert.equal(applyOrder(s,0,{kind:'treaty',target:1,action:'trade',give:'food',want:'timber'}),'');
  assert.equal(applyOrder(s,1,{kind:'treaty',target:0,action:'accept',id:1}),'');
  const route=treatyView(s,0,1).route!;
  assert(route.path.length>0);
  const point=caravanAt(s,route,TERMS.interval/2)!;
  // Keep production and movement stationary to test actual cargo, caravan
  // positions and escort checkpoints independently from combat and AI.
  for(const c of [...s.companies,...s.generals!]) { c.x=-10;c.y=-10; }
  if(guarded) Object.assign(s.companies.find(c=>c.owner===owner)!,point);
  for(let i=0;i<3*TERMS.interval/DT;i++){
    s.tick++;s.time=s.tick*DT;tickTreaties(s);
  }
  assert.equal(route.delivered,3);
  const credited=guarded&&(!legacy||owner<2);
  assert.equal(s.escorted,credited?3:0);
  if(credited){assert.equal(s.over?.type,'escort');assert(s.kingdoms[s.over!.winner].human)}
  else assert.equal(s.over,null);
  return matchDigest(s);
}
for(const layout of ['classic','straits'] as const)for(const count of [2,3,4]){
  assert.equal(convoy(count,layout,true),convoy(count,layout,true));
  convoy(count,layout,false);
  for(let seat=2;seat<count;seat++){
    convoy(count,layout,true,seat);
    convoy(count,layout,true,seat,true);
  }
}
console.log('Lobby ballots, fixed teams, shared prestige, guarded and unguarded caravans for 2–4 rulers PASS');

// Exercise the scenario with normal authority checks, movement, production,
// enemy AI and route timers. No setup changes to world state or inventories.
for (const players of [2,3,4]) {
  const s=createMatch({players,seed:20,mode:'escort'});
  const k=s.kingdoms[0];
  farm:for(let x=k.hx-2;x<=k.hx+2;x++)for(let y=k.hy-2;y<=k.hy+2;y++){
    if(!canPlace(s,k,'farm',x,y)){
      assert.equal(applyOrder(s,0,{kind:'build',type:'farm',x,y}),'');
      break farm;
    }
  }
  assert.equal(applyOrder(s,0,{kind:'treaty',target:1,action:'trade',give:'food',want:'timber'}),'');
  assert.equal(applyOrder(s,1,{kind:'treaty',target:0,action:'accept',id:1}),'');
  const route=treatyView(s,0,1).route!;
  const middle=caravanAt(s,route,TERMS.interval/2)!;
  for(const owner of [0,1]){
    const ids=[s.companies.find(c=>c.owner===owner)!.id];
    assert.equal(applyOrder(s,owner,{kind:'troops',mode:'guard',x:Math.floor(middle.x),y:Math.floor(middle.y),ids}),'');
  }
  while(!s.over && s.time<TERMS.route)tickMatch(s);
  assert.equal(s.over?.type,'escort',players+' rulers, '+s.escorted+' escorts, '+route.delivered+' deliveries, '+route.paused);
}
console.log('Unmodified co-op play won by deploying allied militia to guard a route PASS');
