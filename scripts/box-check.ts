import assert from 'node:assert/strict';
import { combine, holdDelay, holdChoices, inside, Press, spansBox, type Member } from '../src/box-model';

const a={x:104,y:30};
assert.equal(holdDelay('250'),350);
for(const v of [NaN,0,-1,null,undefined,10000])assert.equal(holdDelay(v),350);
for(const v of holdChoices)assert.equal(holdDelay(v),v);
assert.equal(spansBox(a,{x:104,y:42}),true);
assert.equal(spansBox(a,{x:104,y:41.99}),false);
for(const dx of [-50,50])for(const dy of [-30,30]){
  const b={x:a.x+dx,y:a.y+dy};
  for(const p of [a,b,{x:a.x,y:b.y},{x:a.x+dx*.75,y:a.y+dy*.25}]){
    assert(inside(a,b,p)&&inside(b,a,p));
  }
  assert(!inside(a,b,{x:b.x+Math.sign(dx),y:b.y}));
}

const selected={ids:[1,2,3],general:true};
const eligible:Member[]=[1,2,4,'general'];
assert.deepEqual(combine('replace',selected,eligible,[]),{ids:[1,2],general:true});
assert.deepEqual(combine('replace',selected,eligible,['general']),{ids:[],general:true});
assert.deepEqual(combine('replace',selected,eligible,[4,4]),{ids:[4],general:false});
assert.deepEqual(combine('add',selected,eligible,[4,3,2,4]),{ids:[1,2,4],general:true});
assert.deepEqual(combine('remove',selected,eligible,[2,'general']),{ids:[1],general:false});
assert.deepEqual(combine('remove',selected,eligible,eligible),{ids:[],general:false});
assert.deepEqual(selected,{ids:[1,2,3],general:true});

const delayed=new Press(a,350);
delayed.sample(a,520); // delayed render frame
assert(delayed.armed);
delayed.sample(a,290); // release already enqueued
assert(!delayed.armed&&!delayed.panning);
let traces=0;
for(const ms of holdChoices)for(let i=0;i<64;i++){
  const angle=i*Math.PI/32;
  const at=(r:number)=>({x:a.x+Math.cos(angle)*r,y:a.y+Math.sin(angle)*r});
  for(const kind of ['tap','pan','box','late','explicit']){
    const p=new Press(a,kind==='explicit'?-Infinity:ms,kind==='explicit');
    for(let j=1;j<=22;j++)p.sample(at(j%2?9.99:-9.99),ms*j/25);
    if(kind==='late')p.sample(at(0),ms+90);
    if(kind==='pan'||kind==='late')p.sample(at(10.01),ms-.01);
    if(kind!=='tap'){
      p.sample(at(12.1),ms);
      p.sample(a,ms+250);
    }
    assert.equal(p.panning,kind==='pan'||kind==='late');
    assert.equal(p.armed,kind==='box'||kind==='explicit');
    traces++;
  }
}
console.log('PASS',traces,'deterministic gesture traces across four delays, bounds and selection membership');
