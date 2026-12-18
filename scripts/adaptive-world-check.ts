import assert from 'node:assert/strict';
import { MatchResolution } from '../src/world/quality';
const quality=new MatchResolution();
for(const dt of [0,-1,.4,NaN,Infinity,.31])quality.sample(dt);
assert.equal(quality.scale,1);
for(let i=0;i<48;i++)quality.sample(.05);
assert.equal(quality.factor(true,false),.6);
assert.equal(quality.factor(false,false),.72);
assert.equal(quality.factor(false,true),.8);
for(let i=0;i<180;i++)quality.sample(1/60);
assert.equal(quality.scale,.6);
for(let i=0;i<670;i++)quality.sample(1/60);
assert.equal(quality.scale,1);
console.log('Solo and first-person floors, spike immunity, recovery delay and online scaling passed.');
// frameBody caps dt at 300 ms in 3D, even for a succession of 1 s frames.
const severe=new MatchResolution();
for(let i=0;i<24;i++)severe.sample(.3);
assert.equal(severe.factor(true,false),.6);assert(severe.overloaded);
console.log('Sustained frame overruns hit the online floor and trigger overload reporting.');
