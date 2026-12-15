// Run with npx tsx scripts/marshal-motion-check.ts
import assert from 'node:assert/strict';
import { Mesh, Scene, SkinnedMesh, Vector3 } from 'three';
import { app } from '../src/app';
import { GeneralModels } from '../src/world/generals-art';
import { landscape } from '../src/world/ground';
import { generalPose } from '../src/general-markers';
import { DT } from '../src/sim/data';
import { GENERAL, generals } from '../src/sim/generals';
import { appointOfficer, renameOfficer } from '../src/sim/officers';
import { newGame } from '../src/sim/sim';
import { marshalAction, marshalCell, plantedLeg, uniforms, type Livery } from '../src/world/marshal-motion';
import { setBattleTime } from '../src/world/time';

const s=newGame({seed:1739,size:'small',difficulty:1,tutorial:false});
const [h,rival]=generals(s);
const pose=()=>generalPose(s,h,0,()=>true)!;
assert.equal(pose().style,'rowan');
s.kingdoms[0].res.gold=100;
assert.equal(appointOfficer(s,'edith'),'');
assert.equal(renameOfficer(s,'Edith of York'),'');
assert.equal(pose().style,'edith');

h.strikeAt=s.time+GENERAL.strikeCooldown;
setBattleTime(s,.12);
assert.equal(pose().action.strike,1);
assert.equal(marshalCell(pose()),29);
const paused=structuredClone(pose());
assert.deepEqual(pose(),paused);
s.time+=DT;
setBattleTime(s,.06);
assert.equal(pose().action.follow,1);
s.time+=1;
h.rallyUntil=s.time+GENERAL.rallyDuration;
s.time+=.4;
assert.equal(pose().action.raise,1);
assert.equal(marshalCell(pose()),47);
h.hurtAt=s.time;
setBattleTime(s,.1);
assert.equal(pose().action.flinch,1);

for(const id of Object.keys(uniforms) as Livery[]){
  const quiet=marshalAction(id,.11,.09,.47,1,true);
  for(const [key,value] of Object.entries(quiet)){
    assert.equal(value,key==='guard'?.5:0);
  }
  const recovered=marshalAction(id,GENERAL.strikeCooldown,2,2,0);
  assert.ok(Object.values(recovered).every(v=>v===0));
}

// Forward kinematics of the thigh and shin must land the weight-bearing
// ankle on the ground. The other boot may lift but never pass through it.
s.time+=2;
for(let i=0;i<16;i++){
  s.time+=DT;
  h.x+=GENERAL.speed*DT;
  for(let frame=0;frame<12;frame++){
    setBattleTime(s,frame*DT/12);
    const p=pose();
    for(const side of [-1,1]){
      const leg=plantedLeg(side,p.stride,p.walk,p.hip,p.stance);
      const a=leg.thigh+Math.atan2(7,88), b=leg.thigh+leg.knee+Math.atan2(-7,87);
      const y=p.hip-4-Math.hypot(88,7)*Math.cos(a)-Math.hypot(87,7)*Math.cos(b);
      assert.ok(Math.abs(y-(30+48*leg.lift))<.01);
      if(!leg.lift)assert.ok(Math.abs(leg.thigh+leg.knee+leg.ankle)<.00001);
    }
  }
}
assert.ok(pose().walk>.99);

assert.ok(generalPose(s,rival,1,()=>true));
assert.equal(generalPose(s,rival,1,()=>false),undefined);
rival.x+=1.2;
assert.equal(generalPose(s,rival,1,()=>true)?.x,rival.x);
console.log('PASS marshal appointment, contact timing, pause, recovery, rally, guard, foot placement and visibility');

// Damage can arrive every tick for an entire march. Keep stepping during
// pressure, then let a stopped officer display the held guard. Check that
// the world-space position of each planted boot stays fixed at both speeds.
for(const speed of [GENERAL.speed,GENERAL.speed*.55]){
  const march=newGame({seed:1739,size:'small',difficulty:1,tutorial:false});
  const leader=generals(march)[0];
  leader.yaw=0;
  generalPose(march,leader,0,()=>true);
  const planted=[NaN,NaN],frames=new Set<number>();
  let contacts=0,reactions=0;
  for(let tick=0;tick<15;tick++){
    march.time+=DT;
    leader.hurtAt=march.time;
    leader.y-=speed*DT;
    for(let f=0;f<24;f++){
      setBattleTime(march,f*DT/24);
      const p=generalPose(march,leader,0,()=>true)!;
      if(tick<5)continue;
      const cell=marshalCell(p);
      assert.ok(cell<16,'A held guard froze the march');
      frames.add(cell);
      if(p.action.flinch>.5)reactions++;
      for(let i=0;i<2;i++){
        const leg=plantedLeg(i?1:-1,p.stride,p.walk,p.hip,p.stance);
        const worldZ=p.y+leg.z/1000;
        if(!leg.lift && Number.isFinite(planted[i])){
          assert.ok(Math.abs(worldZ-planted[i])<.00001,'Planted boot slipped');
          contacts++;
        }
        planted[i]=leg.lift?NaN:worldZ;
      }
    }
  }
  assert.equal(frames.size,16);
  assert.ok(contacts>60 && reactions>20);
  march.time+=1;
  leader.hurtAt=march.time;
  const halt=generalPose(march,leader,0,()=>true)!;
  assert.ok(marshalCell(halt)>=36 && marshalCell(halt)<40);
}
console.log('PASS continuous march under pressure, stationary guard and planted boots at two speeds');

// Zooming swaps the index range without allocating a fresh mesh. The POV
// owner and unobserved rivals never leave a shadow on the ground.
const {heightAt,ground,water}=landscape(s);
const scene=new Scene(),models=new GeneralModels(scene,heightAt);
app.cam.z=4.7;
models.draw(s,()=>false,-1);
const actor=scene.children.find(c=>c instanceof SkinnedMesh) as SkinnedMesh;
const close=actor.geometry.drawRange.count;
app.cam.z=.7;
models.draw(s,()=>false,-1);
assert.equal(scene.children.find(c=>c instanceof SkinnedMesh),actor);
assert.ok(actor.geometry.drawRange.count<close);
models.draw(s,()=>false,0);
assert.ok(scene.children.every(c=>!c.visible));
rival.x=h.x+.8;rival.y=h.y;
models.draw(s,()=>true,0);
const rivalActor=scene.children.find(c=>c.visible && c instanceof SkinnedMesh) as SkinnedMesh;
const eyeLevel=rivalActor.geometry.drawRange.count;
rival.x+=4;
models.draw(s,()=>true,0);
assert.ok(rivalActor.geometry.drawRange.count<eyeLevel);

// The forest-to-hill boundary on this seed used to move the model up
// .119 tile in a single frame, although the actual slope rises only .004.
s.time+=1;
Object.assign(h,{x:7.805,y:9.5,yaw:Math.PI/2});
models.draw(s,()=>false,-1);
s.time+=DT;
h.x+=GENERAL.speed*DT;
const heights:number[]=[];
let planted=0;
for(let f=0;f<12;f++){
  setBattleTime(s,f/60);
  models.draw(s,()=>false,-1);
  const {x,y,z}=actor.position;
  assert.ok(Math.abs(y-heightAt(x,z)-.001)<1e-6);
  heights.push(y);
  const p=pose();
  for(const [i,bone] of actor.skeleton.bones.slice(-2).entries()){
    const leg=plantedLeg(i?1:-1,p.stride,p.walk,p.hip,p.stance);
    if(leg.lift)continue;
    const ankle=bone.getWorldPosition(new Vector3());
    assert.ok(Math.abs(ankle.y-heightAt(ankle.x,ankle.z)-.031)<1e-5,'Ankle lost ground contact');
    planted++;
  }
  const shadows=scene.getObjectByName('Ground contact beneath commanders') as Mesh;
  const pos=shadows.geometry.getAttribute('position');
  for(let i=0;i<shadows.geometry.drawRange.count;i++){
    const j=shadows.geometry.index!.getX(i);
    assert.ok(Math.abs(pos.getY(j)-heightAt(pos.getX(j),pos.getZ(j))-.006)<1e-5);
  }
}
assert.ok(planted>4);
assert.ok(Math.abs(heights[7]-heights[6])<.01,'Commander jumped at the hill boundary');
ground.dispose();water.dispose();
console.log('PASS marshal terrain height, planted ankles and contact shadows across a hill boundary');
models.dispose();
assert.equal(scene.children.length,0);
console.log('PASS marshal sprite cues, geometry reuse, fog, POV shadow visibility and disposal');
