import assert from 'node:assert/strict';
import type { Company } from '../src/sim/sim';
import { spreadCrowns, placePlates, rankScale, ringRadius, spaceRanks } from '../src/world/company-layout';

const ranks=[{x:6,y:4,gap:1},{x:3.5,y:4,gap:1},{x:3.8,y:4.4,gap:1}];
spaceRanks(ranks,r=>r.y);
assert.ok(Math.abs(ranks[0].gap-.5)<1e-6 && ranks[0].gap===ranks[1].gap);
assert.equal(ranks[2].gap,Infinity);
assert.equal(rankScale(),1);
assert.equal(rankScale(1),1);
assert.ok(rankScale(0)>.65);
for(let i=1;i<=90;i++){
  const change=rankScale(i/100)-rankScale((i-1)/100);
  assert.ok(change>=0 && change<.01);
}
for(const unit of [42,64,128]){
  const centreGap=.36*unit;
  assert.ok(2*ringRadius(unit*.42,unit,.36)+3<=centreGap);
}

const anchors=Array.from({length:14},(_,i)=>({
  c:{id:95+i,mor:i%3===0?40:100} as Company, x:160, y:200, foot:260
}));
const packed=()=>placePlates(anchors.slice(),320,1/60,false);
const plates=packed();
assert.equal(plates.length,14);
assert.deepEqual(plates,packed(),'idle stack cannot drift');
assert.deepEqual(plates,placePlates(anchors.slice().reverse(),320,1/60,true),'stable with reduced motion and reversed depth');
for(const a of plates){
  assert.ok(a.cx-a.w/2>=0 && a.cx+a.w/2<=320);
  for(const b of plates)if(a!==b){
    assert.ok(Math.abs(a.cx-b.cx)>=(a.w+b.w)/2+5 || Math.abs(a.cy-b.cy)>=(a.h+b.h)/2+5,
      'health and morale must remain visible at the same post');
  }
}
const pair=anchors.slice(0,2);
pair[1].x+=85;
const moving=placePlates(pair,320,1/60,false)[1];
assert.ok(Math.abs(moving.cx-moving.x)<Math.abs(plates[1].cx-plates[1].x));
assert.notEqual(moving.cx,moving.x,'released marker eases back');
assert.equal(placePlates(pair,320,1/60,true)[1].cx,pair[1].x);
pair[1].x=160;
pair[1].y+=50;
pair[1].foot+=50;
const [back,front]=placePlates(pair,320,1/60,true);
assert.ok(back.cy<200 && front.cy>310,'both rows of troops stay clear');
console.log('Compact ranks, gold rims, stable company numbers and stacked HP at a shared post');

for(const reduced of [false,true])for(const fps of [15,30,60,120]){
  for(let i=-60;i<=60;i++){
    const [a,b]=placePlates(pair.map((p,j)=>({...p,x:160+(j?i:-i),y:200,foot:260})),320,1/fps,reduced);
    assert.ok(Math.abs(a.cx-b.cx)>=(a.w+b.w)/2+5||Math.abs(a.cy-b.cy)>=(a.h+b.h)/2+5,
      'crossing badges stay clear at '+fps+' fps');
  }
}

// Pass directly under the general at overview and close zoom. Neither the
// crown nor its widened title may be covered by easing company numbers.
for(const crown of [{cx:160,cy:188,w:38,h:26},{cx:160,cy:195,w:128,h:48}]){
  for(const reduced of [true,false])for(let i=-90;i<=90;i+=2){
    const crowded=pair.map((p,j)=>({...p,x:160+(j?i:-i),y:200,foot:260}));
    for(const p of placePlates(crowded,320,1/60,reduced,crown)){
      assert.ok(Math.abs(p.cx-crown.cx)>=(p.w+crown.w)/2+5 ||
        Math.abs(p.cy-crown.cy)>=(p.h+crown.h)/2+5,'general insignia stays visible');
    }
  }
}
for(const x of [2,160,318])for(const count of [2,4,8]){
  const flags=Array.from({length:count},()=>({x,badgeX:x,badgeY:62,named:true}));
  spreadCrowns(flags,320);
  for(const [i,a] of flags.entries()){
    assert(!a.named&&a.badgeX>=24&&a.badgeX<=296&&a.badgeY>=22);
    for(const b of flags.slice(i+1))assert(Math.abs(a.badgeX-b.badgeX)>=46||Math.abs(a.badgeY-b.badgeY)>=44);
  }
}
console.log('Shared general positions keep separate crowns and hit regions at both edges.');
