import assert from 'node:assert/strict';
import { applyOrder, createMatch, matchDigest, tickMatch } from '../src/online-match';
import { fieldVisible } from '../src/sim/field-sight';

const room = createMatch({seed:724,players:4});
const company = room.companies.find(c=>c.owner===1)!;
const target = room.generals![0];
const order = {kind:'focus',ids:[company.id],enemy:0,withGeneral:true};
const reject = (input:unknown) => {
  const before = structuredClone(room);
  assert(applyOrder(room,1,input));
  assert.deepEqual(room,before,'A refusal changed the match');
};
assert(!fieldVisible(room,1,Math.floor(target.x),Math.floor(target.y)));
reject(order);
const home = room.kingdoms[1];
target.x=home.hx+1.5;
target.y=home.hy+1.5;
assert(fieldVisible(room,1,Math.floor(target.x),Math.floor(target.y)));
for(const invalid of [
  {seat:0},{x:home.hx},{enemy:1},{enemy:10},{enemy:0.1},{enemy:'0'},
  {ids:[] ,withGeneral:false},{ids:[company.id,company.id]},
  {ids:[room.companies.find(c=>c.owner===0)!.id]},{ids:[null]},
  {withGeneral:'true'},{withGeneral:1},{ids:null},{ids:['1']}
])reject({...order,...invalid});
reject({kind:'focus',enemy:0,ids:order.ids});
room.ships=[{owner:1,hp:9,pickup:company.id} as NonNullable<typeof room.ships>[number]];
reject(order);
room.ships=[];
room.war[1][0]=0;
reject(order);
room.war[1][0]=1;
target.downUntil=room.time+30;
reject(order);
target.downUntil=0;
console.log('Hidden targets, forged orders, boarding, peace, defeat and empty selections rejected atomically.');

for(const [ids,withGeneral] of [[order.ids,false],[[],true],[order.ids,true]] as const){
  const first=structuredClone(room),copy=structuredClone(room);
  for(const s of [first,copy]){
    assert.equal(applyOrder(s,1,JSON.parse(JSON.stringify({...order,ids,withGeneral}))),'');
    if(ids.length){
      const focus=s.companies.find(c=>c.id===company.id)!.order;
      assert.equal(focus.tt,'general');
      assert.equal(focus.id,0);
    }
    if(withGeneral)assert.deepEqual(s.generals![1].field?.target,{type:'general',id:0});
  }
  for(let i=0;i<12;i++){tickMatch(first);tickMatch(copy)}
  assert.equal(matchDigest(first),matchDigest(copy));
}
console.log('Company, general and mixed attacks on seat zero replayed to the same digest.');

// A relay request references the person a player picked. A position from a
// previous tick can belong to an entirely different character by receipt.
{
  const s=createMatch({seed:724,players:2});
  const home=s.kingdoms[0],g=s.generals![1],c=s.companies.find(c=>!c.owner)!;
  const command={kind:'focus',enemy:1,ids:[c.id],withGeneral:false};
  c.stance=1;
  const origin={x:g.x,y:g.y};
  g.x=home.hx+.5;g.y=home.hy+1.5;
  assert(fieldVisible(s,0,Math.floor(g.x),Math.floor(g.y)));
  const old=g.x;
  Object.assign(g,origin);
  const before=matchDigest(s);
  assert(applyOrder(s,0,command));
  assert.equal(matchDigest(s),before);
  assert.equal(c.stance,1);
  g.x=old+1;g.y=home.hy+1.5;
  assert.equal(applyOrder(s,0,command),'');
  assert.equal(c.order.tx,Math.floor(g.x));
  assert.equal(c.order.tt,'general');
  assert.equal(c.stance,undefined);
}
{
  const s=createMatch({seed:724,players:2,mode:'coop'});
  const g=s.generals![1];
  assert(fieldVisible(s,0,Math.floor(g.x),Math.floor(g.y)));
  const c=s.companies.find(c=>!c.owner)!;
  const order={kind:'focus',ids:[c.id],enemy:1,withGeneral:true};
  const digest=matchDigest(s);
  assert(applyOrder(s,0,order));
  assert.equal(matchDigest(s),digest);
  const enemy=s.generals![2];
  enemy.x=s.kingdoms[0].hx+1.5;enemy.y=s.kingdoms[0].hy+1.5;
  assert.equal(applyOrder(s,0,{...order,enemy:2}),'');
  assert.equal(c.order.id,2);
}
console.log('Host attacks followed a moving guest, preserved Guard after stale sight and distinguished allied humans from hostile AI.');
