import assert from 'node:assert/strict';
import { createMatch } from '../src/online-match';
import { MatchPlayback, renderRemainder } from '../src/online-time';
import { DT } from '../src/sim/data';
import { generalPose } from '../src/general-markers';
import { battleTime, setBattleTime } from '../src/world/time';
import { MatchResolution } from '../src/world/quality';

{
  const s=createMatch({seed:5281,players:2});
  s.time=1800;
  setBattleTime(s,DT-Number.EPSILON);
  assert(battleTime(s)>s.time+DT-.000001&&battleTime(s)<s.time+DT,'no backward jump at a rounded tick boundary');
}

// Same pose function drives the 3D model, selection badge and 2D sprite.
// Two samples received together must produce 24 positions at 60 Hz.
for (const batch of [1, 2, 3]) {
  const s = createMatch({seed:5281,players:2});
  const g = s.generals![0], start = g.x;
  const play = new MatchPlayback(), orders: number[] = [];
  const pose = () => generalPose(s,g,0,()=>true)!.x;
  pose();
  const unique = new Set<number>();
  for (let frame=0;frame<144;frame++) {
    if (frame%(12*batch)===0) {
      for (let i=0;i<batch;i++) {
        play.push(true,()=>{s.tick++;s.time+=DT;g.x+=.3});
        play.push(false,()=>{orders.push(s.tick)});
      }
    }
    setBattleTime(s,play.advance(frame*1000/60));
    const x = pose();
    assert(Math.abs(x-start-frame*.3/12)<.0001, 'continuous movement across confirmed ticks');
    unique.add(x);
  }
  assert.equal(unique.size,144);
  assert.deepEqual(orders,Array.from({length:12},(_,i)=>i+1));
  setBattleTime(s,play.advance(6000));
  assert(battleTime(s)<s.time+DT && Math.abs(pose()-g.x)<.0001,'stop at last known position on link loss');
  assert.equal(s.tick,12);
}
const catchUp = new MatchPlayback(), sequence:number[]=[];
for(let i=0;i<12;i++)catchUp.push(true,()=>sequence.push(i));
catchUp.advance(100);
assert.equal(sequence.length,4);
catchUp.flush();
assert.deepEqual(sequence,Array.from({length:12},(_,i)=>i));
assert.equal(renderRemainder(500,Infinity),0);
assert.equal(renderRemainder(500,400),.1);
assert(renderRemainder(900,400)<DT);
const quality = new MatchResolution();
quality.sample(.25);
assert.equal(quality.scale,1);
for(let i=0;i<120;i++)quality.sample(.07);
assert.equal(quality.scale,.6);
assert.equal(quality.overloaded,false);
for(let i=0;i<48;i++)quality.sample(.1);
assert.equal(quality.overloaded,true);
for(let i=0;i<750;i++)quality.sample(1/60);
assert.equal(quality.scale,1);
console.log('Online interpolation, relay bursts, stalled link, catch-up and adaptive resolution passed.');
