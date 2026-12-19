import assert from 'node:assert/strict';
import { DT, T, U } from '../src/sim/data';
import { generals } from '../src/sim/generals';
import { bannerMembers, standards, setBannerShape } from '../src/sim/banners';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { issueMarch, type Post } from '../src/sim/maneuvers';
import { newGame, orderCompany, orderGroup, step, trainCompany, trainingSeconds, type State, type Company } from '../src/sim/sim';

function field(count:number){
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  s.terrain.fill(T.GRASS);s.explored.fill(1);
  s.camps=[];
  for(const realm of s.kingdoms)realm.ai.next=1e9;
  s.companies=Array.from({length:count},(_,i):Company=>{
    const x=8+i%4,y=12+Math.floor(i/4);
    return {id:s.nextId++,owner:0,type:'militia',x:x+.5,y:y+.5,hp:U.militia.hp,maxHp:U.militia.hp,
      order:{kind:'hold',tx:x,ty:y,k:-1},path:[],repath:0,fight:0};
  });
  return s;
}
function copy(s:State):State{return JSON.parse(JSON.stringify(s))}
const posts:Post[]=[{x:9,y:9,kind:'move'},{x:17,y:9,kind:'amove'},{x:17,y:17,kind:'move'},{x:9,y:17,kind:'amove'}];

// Twelve separate crews, each visiting their three assigned locations, with
// an in-flight save and resume. The itinerary is consumed, not reapplied.
{
  let s=field(12);
  assert.equal(issueMarch(s,s.companies,false,posts.slice(0,3),false),'');
  const record=s.companies.map(c=>({id:c.id,stops:c.order.trip!.posts,visited:0}));
  for(let tick=0;tick<300;tick++){
    step(s);
    if(tick===28){
      s=copy(s);assert(looksLikeSave(s)&&canResume(s));
      const damaged=copy(s);damaged.companies[0].order.trip!.index=8;
      assert(!canResume(damaged));
    }
    for(const r of record){
      const c=s.companies.find(c=>c.id===r.id)!;
      const count=c.order.trip?.index??r.stops.length;
      if(count===r.visited)continue;
      assert.equal(count,r.visited+1);
      const p=r.stops[r.visited++];
      assert.deepEqual([Math.floor(c.x),Math.floor(c.y)],[p.tx,p.ty]);
    }
    if(record.every(r=>r.visited===3))break;
  }
  assert(record.every(r=>r.visited===3));
}
// Advance engages a nearby hostile before continuing. Move passes by.
for(const aggressive of [true,false]){
  const s=field(2), [leader,foe]=s.companies;
  foe.owner=1;foe.x=11.5;foe.stance=2;foe.hp=1;foe.order.tx=11;
  s.war[1][0]=s.war[0][1]=1;
  const route:Post[]=[{x:14,y:12,kind:aggressive?'amove':'move'},{x:17,y:12,kind:'move'}];
  assert.equal(issueMarch(s,[leader],false,route,false),'');
  for(let i=0;i<160&&leader.order.trip;i++)step(s);
  assert.equal(leader.order.kind,'hold');
  assert.equal(Math.floor(leader.x),17);
  assert.equal(foe.hp<=0,aggressive,[foe.hp,leader.x,aggressive].join());
}
// A route loops twice and stops immediately on a manual order. The general
// accompanies the designated company even if other troops are nearby.
{
  const s=field(3),c=s.companies[0],g=generals(s)[0];
  assert.equal(issueMarch(s,[c],true,posts,true),'');
  const visited:number[]=[];
  for(let tick=0;tick<500&&visited.length<8;tick++){
    const index=c.order.trip!.index;
    step(s);
    assert.equal(g.guide,c.id);
    if(c.order.trip!.index!==index)visited.push(index);
  }
  assert.deepEqual(visited,[0,1,2,3,0,1,2,3]);
  orderCompany(s,c,{kind:'hold',tx:Math.floor(c.x),ty:Math.floor(c.y),k:-1});
  step(s);
  assert(!c.order.trip);
}
// A north-facing front, three companies across, two deep.
{
  const s=field(6);
  assert.equal(issueMarch(s,s.companies,false,[{...posts[0],line:{dx:2,dy:0,width:3}}],false),'');
  const slots=s.companies.map(({order:o})=>o.tx+','+o.ty).sort();
  assert.deepEqual(slots,['10,10','10,9','8,10','8,9','9,10','9,9']);
  const before=JSON.stringify(s.companies);
  s.explored[posts[1].y*s.w+posts[1].x]=0;
  assert(issueMarch(s,s.companies,false,posts,true));
  assert(issueMarch(s,s.companies,false,[posts[0]],true));
  assert(issueMarch(s,s.companies,false,[posts[0],posts[0]],true));
  assert.equal(JSON.stringify(s.companies),before);
  for(let i=0;i<120;i++)step(s);
  assert(s.companies.every(c=>c.order.kind==='hold'&&c.order.heading===Math.PI));
  assert(canResume(copy(s)));
  s.explored.fill(1);
  for(let y=0;y<s.h;y++)s.terrain[14+y*s.w]=T.WATER;
  assert(issueMarch(s,s.companies,false,posts,true));
  assert(s.companies.every(c=>c.order.kind==='hold'));
}
// Separate banner identities retain their shapes after save, independent of the last used one.
{
  const original=field(6),realm=original.kingdoms[0],b=standards(realm);
  b.groups[0]=original.companies.slice(0,3).map(c=>c.id);
  b.groups[1]=original.companies.slice(3).map(c=>c.id);
  setBannerShape(realm,0,'Column');setBannerShape(realm,1,'Line');
  const s=copy(original);assert(canResume(s));
  for(const i of [0,1,0]){
    const cs=bannerMembers(s,s.kingdoms[0],i);
    orderGroup(s,cs,'move',19,13);
    assert.equal(new Set(cs.map(c=>c.order.tx)).size,i?1:3);
    assert.equal(new Set(cs.map(c=>c.order.ty)).size,i?3:1);
  }
}
// A recruit tracks a moving general until the first rendezvous, then holds.
{
  const s=field(0),realm=s.kingdoms[0],g=generals(s)[0];
  g.x=18.5;g.y=18.5;
  standards(realm).reinforce=true;
  assert.equal(trainCompany(s,realm,'militia'),'');
  for(let i=Math.round(trainingSeconds(realm)/DT);i>0;i--)step(s);
  const c=s.companies[0];
  assert.equal(c.order.meeting,true);
  g.x=10.5;g.y=14.5;step(s);
  assert.deepEqual([c.order.tx,c.order.ty],[10,14]);
  assert(canResume(copy(s)));
  for(let tick=0;tick<200&&c.order.meeting;tick++)step(s);
  assert.equal(c.order.kind,'hold');
  assert(Math.hypot(g.x-c.x,g.y-c.y)<=1.55);
  g.x=18.5;step(s);
  assert(!c.order.meeting);
}
console.log('Waypoint traversal, patrols, escort, ranks, banner memory, reinforcement and resume checks passed.');
