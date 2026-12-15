// Exercise the three specialist openings with real building costs, research,
// scouting and chapter payments. A resumed reign must keep the chosen track.
import assert from 'node:assert/strict';
import type { BType } from '../src/sim/data';
import { canAfford, costOfB, canPlace, companiesOf, missionHook, newGame, orderCompany, placeBuilding, setResearch, step, trainCompany, type State } from '../src/sim/sim';
import { chapterInfo, activeObjectives, objectiveStep, chapterObjectives, chapterProgress, chooseOpening, chooseRoad, openingOf, skipObjective, ROAD_ORDER, roadOpen } from '../src/sim/missions';
import { marketNeighbors } from '../src/sim/district';
import { N8 } from '../src/sim/terrain';
import { canResume } from '../src/sim/checkpoint';
import '../src/sim/ai';

const opts = {seed:1739, size:'small', difficulty:1, tutorial:false} as const;
function build(s: State, type: BType, near?: {x:number;y:number}) {
  const k=s.kingdoms[0];
  for(let y=0;y<s.h;y++) for(let x=0;x<s.w;x++) {
    if(near && Math.max(Math.abs(near.x-x),Math.abs(near.y-y))!==1) continue;
    if(canPlace(s,k,type,x,y)) continue;
    if(type==='market'){
      let open=0;
      for(let u=x-1;u<=x+1;u++) for(let v=y-1;v<=y+1;v++)
        if((u!==x || v!==y) && !canPlace(s,k,'cottage',u,v)) open++;
      if(open<4) continue;
    }
    const b=placeBuilding(s,k,type,x,y);
    if(b) return b;
  }
  assert.fail('No affordable site for '+type);
}
// A preview must match real placement, including plots newly inside the
// market's borders. Check several valleys without advancing the fog of war.
for(const seed of [1739,29,1013]){
  const s=newGame({...opts,seed});
  const distinct=new Set<number>();
  for(let y=0;y<s.h;y++) for(let x=0;x<s.w;x++){
    if(canPlace(s,s.kingdoms[0],'market',x,y))continue;
    const prior=marketNeighbors(s,s.kingdoms[0],x,y);
    const copy=structuredClone(s), k=copy.kingdoms[0];
    assert.ok(placeBuilding(copy,k,'market',x,y));
    const sites=N8.filter(([dx,dy])=>!canPlace(copy,k,'cottage',x+dx,y+dy));
    assert.equal(prior.plots,sites.length);
    distinct.add(prior.plots);
    if(sites.length){
      const [dx,dy]=sites[0];
      assert.ok(placeBuilding(copy,k,'cottage',x+dx,y+dy));
      assert.deepEqual(marketNeighbors(copy,k,x,y),{plots:prior.plots-1,homes:prior.homes+1});
    }
  }
  assert.ok(distinct.size>1);
  console.log(seed,'market plots',Math.min(...distinct),'to',Math.max(...distinct));
}

const old=newGame(opts), guided=newGame({...opts,tutorial:true});
assert.equal(chooseOpening(guided,'cathedral'),false);
assert.equal(chooseOpening(old,'unknown'),false);
assert.equal(openingOf(old),'hearth');
assert.deepEqual(chapterInfo(0,old),chapterInfo(0,guided));
assert.deepEqual(chapterInfo(1,old),chapterInfo(1));
const titles=new Set([chapterInfo(0).title,chapterInfo(1).title,chapterInfo(2).title]);
const first = {conquest:'vanguard', cathedral:'quarry', learning:'study1'};
const rewards = {conquest:{food:55,timber:35}, cathedral:{timber:55,stone:25}, learning:{timber:30,stone:40}};
for(const plan of ROAD_ORDER) {
  let s=newGame(opts);
  assert.ok(chooseOpening(s,'hearth'));
  assert.ok(chooseOpening(s,plan));
  const k=s.kingdoms[0];
  assert.equal(chapterObjectives(s)[0].id,first[plan]);
  titles.add(chapterInfo(0,s).title);
  titles.add(chapterInfo(1,s).title);
  titles.add(chapterInfo(2,s).title);
  assert.equal(chooseOpening(s,'hearth'),false);
  if(plan==='cathedral') {
    build(s,'quarry');
    assert.ok(setResearch(s,k,'masonry'));
    build(s,'lumber');
  } else if(plan==='learning') {
    assert.ok(setResearch(s,k,'forestry'));
    build(s,'monastery');
  } else {
    assert.equal(trainCompany(s,k,'militia'),'');
    build(s,'farm');
    for(let i=0;i<60;i++) step(s);
    const [scout]=companiesOf(s,0);
    orderCompany(s,scout,{kind:'scout',tx:k.hx,ty:k.hy,k:-1});
  }
  step(s);
  s=JSON.parse(JSON.stringify(s));
  assert.ok(canResume(s));
  assert.equal(openingOf(s),plan);
  const me=s.kingdoms[0];
  for(let i=0;i<900 && s.mis!.ch===0;i++){
    const before={...me.res};
    step(s);
    if(chapterProgress(s).ch===1) {
      for(const [name,amount] of Object.entries(rewards[plan])){
        const r=name as keyof typeof before;
        assert.ok(Math.abs(me.res[r]-before[r]-amount)<1,plan+' '+r);
      }
      const paid={...me.res};
      missionHook(s);
      assert.deepEqual(me.res,paid);
    }
  }
  assert.deepEqual(s.mis!.chDone,[0],plan+' '+JSON.stringify(s.mis!.done));
  assert.equal(s.mis!.skipped.length,0);
  assert.equal(chapterProgress(s).title,chapterInfo(1,s).title);
  assert.ok(!s.mis!.road);
  assert.ok(!roadOpen(s));
  assert.notDeepEqual(chapterInfo(2,s),chapterInfo(2));
  assert.deepEqual(chapterInfo(3,s),chapterInfo(3));
  console.log(plan,'completed at',Math.round(s.time),'seconds. Next:',chapterProgress(s).title);
  // Play through the second chapter too, without adding stock or skipping.
  if(plan==='cathedral'){
    const market=build(s,'market');
    build(s,'cottage',market);
    build(s,'cottage',market);
    build(s,'farm');
  } else if(plan==='learning'){
    build(s,'cottage');
    build(s,'farm');
    for(const tech of ['masonry','militia_drill']){
      assert.ok(setResearch(s,me,tech));
      for(let i=0;i<500 && !me.techs.includes(tech);i++) step(s);
    }
  } else {
    build(s,'cottage');
    assert.ok(setResearch(s,me,'militia_drill'));
    for(let i=0;i<200 && me.pop<5;i++) step(s);
    assert.equal(trainCompany(s,me,'militia'),'');
  }
  for(let i=0;i<1800 && s.mis!.ch===1;i++) step(s);
  assert.deepEqual(s.mis!.chDone,[0,1],plan+' '+JSON.stringify(s.mis!.done));
  assert.equal(s.mis!.skipped.length,0);
  assert.equal(chapterProgress(s).title,chapterInfo(2,s).title);
  console.log(plan,'reached',chapterProgress(s).title,'at',Math.round(s.time),'seconds');
  assert.ok(roadOpen(s));
  for(const road of ROAD_ORDER) {
    const fork=structuredClone(s);
    chooseRoad(fork,road);
    assert.equal(fork.mis!.road,road);
    assert.equal(openingOf(fork),plan);
  }
  // Complete the Feudal objectives and pick a different victory at the fork.
  function study(id:string) {
    if(me.techs.includes(id))return;
    assert.ok(setResearch(s,me,id),'cannot start '+id);
    for(let i=0;i<1800 && !me.techs.includes(id) && !s.over;i++) step(s);
    assert.ok(me.techs.includes(id),'cannot complete '+id);
  }
  if(plan==='cathedral') build(s,'cottage',s.buildings.find(b=>b.owner===0&&b.type==='market'));
  if(plan==='learning'){
    // The archive replenishes 40 stone. Work a hill to meet the higher
    // construction cost of a second monastery.
    build(s,'quarry');
    const cost=costOfB(s,me,'monastery');
    for(let i=0;i<800 && !canAfford(me,cost);i++) step(s);
    build(s,'monastery');
  }
  if(plan==='conquest') {
    study('masonry');
    build(s,'tower');
  }
  for(const tech of ['forestry','crop_rotation','masonry']) {
    if(me.techs.length>=3)break;
    study(tech);
  }
  study('feudalism');
  if(plan==='conquest') {
    for(let i=0;i<900 && companiesOf(s,0).length<3;i++){
      if(!me.training.length) trainCompany(s,me,'militia');
      step(s);
    }
  }
  study(({conquest:'fletching',cathedral:'guilds',learning:'scriptoria'})[plan]);
  for(let i=0;i<10;i++)step(s);
  assert.deepEqual(s.mis!.chDone,[0,1,2],plan+' '+JSON.stringify(s.mis!.done));
  assert.equal(s.mis!.skipped.length,0);
  const other=ROAD_ORDER[(ROAD_ORDER.indexOf(plan)+1)%ROAD_ORDER.length];
  chooseRoad(s,other);
  assert.equal(s.mis!.road,other);
  console.log(plan,'completed third chapter at', Math.round(s.time),'seconds, switched to',other);
}
assert.equal(titles.size,12);

// A chapter may be passed voluntarily, but never farmed for free resources.
for (const road of ROAD_ORDER) {
  const s=newGame({...opts,pace:'short'});
  assert(chooseOpening(s,road));
  skipObjective(s,chapterObjectives(s)[0].id);
  assert.deepEqual(s.mis!.skipped,[]);
  while(s.time<245 || s.tick%5) step(s);
  const goals=chapterObjectives(s).filter(o=>o.canSkip&&!o.opt);
  assert(goals.length);
  for (const goal of goals) skipObjective(s,goal.id);
  assert.equal(chapterProgress(s).done,0);
  const resumed:State=JSON.parse(JSON.stringify(s));
  assert(canResume(resumed));
  assert.deepEqual(resumed.mis!.passed,[0]);
  const before={...resumed.kingdoms[0].res};
  missionHook(resumed);
  assert.equal(resumed.mis!.ch,1);
  assert.deepEqual(resumed.mis!.chDone,[]);
  assert.deepEqual(resumed.kingdoms[0].res,before);
}
console.log('Timed skips, resume and unpaid chapters verified');

for (const plan of ['learning','cathedral'] as const) {
  const s=newGame(opts),k=s.kingdoms[0];
  chooseOpening(s,plan);
  assert.equal(objectiveStep(s,'earlySite'),null);
  if (plan==='cathedral') { build(s,'quarry'); build(s,'lumber'); }
  else build(s,'monastery');
  assert(setResearch(s,k,plan==='learning'?'forestry':'masonry'));
  const before={...k.res};
  const upcoming=objectiveStep(s,'earlySite');
  assert(upcoming && upcoming.where.tab==='build',JSON.stringify(upcoming));
  assert(activeObjectives(s,2).some(o=>o.id==='earlySite'));
  assert.deepEqual(k.res,before);
  assert.equal(s.mis!.ch,0);
  console.log(plan,upcoming.label,upcoming.hint);
}

// Even an overflowing quarry must not replace the chosen opening's advice.
for (const plan of ROAD_ORDER) {
  const s=newGame(opts);
  assert(chooseOpening(s,plan));
  s.time=440;
  s.kingdoms[0].res.stone=800;
  const row=activeObjectives(s,12).find(o=>o.id==='road');
  assert(row);
  assert.equal(objectiveStep(s,row.id)?.where.act,'road:'+plan);
}
