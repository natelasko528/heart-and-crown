import { coverOpacity } from '../src/world/flat-motion';
import { shipPose } from '../src/world/river-motion';
import { DT } from '../src/sim/data';
import type { Ship } from '../src/sim/navy';
import type { State } from '../src/sim/sim';
// npx tsx scripts/cover-check.ts
import assert from 'node:assert/strict';
import { BoxGeometry, InstancedMesh, MeshLambertMaterial, OrthographicCamera, Vector3 } from 'three';
import { CoverPass, SightLines, trunkOffset, fieldFoliage } from '../src/world/cover';

const sight=new SightLines();
const x=8.65,z=6.35;
const camera=new OrthographicCamera(-2,2,1,-1,.05,160);
const focus=new Vector3(8,0,7);
for(const pitch of [.59,.835,1.2]){
  for(let i=0;i<16;i++){
    const yaw=i*Math.PI/8;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    sight.reset(yaw,pitch);
    const tree=(across:number,towards:number)=>sight.opacity(x+across*c+towards*s,z-across*s+towards*c,0,.31,1);
    assert.equal(sight.pick(x,z),undefined);
    assert.equal(tree(0,0),1,'unseen actors cannot affect cover');
    sight.watch(x,z,0,.32,.57);
    const projected=-.24/Math.tan(pitch);
    assert.deepEqual(sight.pick(x+projected*s,z+projected*c),[x,z],'tap visible rank through scenery');
    assert.equal(sight.pick(x+2*c,z-2*s),undefined);
    assert(tree(0,0)>.1&&tree(0,0)<.3,'the canopy remains visible over the troops');
    assert(tree(0,.8/Math.tan(pitch))<.3,'foreground tree');
    assert.equal(tree(0,-1.2),1,'background tree');
    assert.equal(tree(1.2,0),1,'unrelated tree');
    assert.equal(sight.opacity(x,z,-.5,.34,.3),1,'object underfoot');
    assert.equal(sight.opacity(x,z,2.5,.1,.2),1,'object above line of sight');
    if(pitch===1.2)assert.equal(tree(0,1.5),1,'a steep view clears distant branches');
    if(pitch===.59)assert(tree(0,1.5)<.3,'a low view sees the same branches in front');
    let last=tree(0,0);
    for(let k=1;k<=120;k++){
      const next=tree(k*.01,0);
      assert(next>=last&&next-last<.04,'no pop at fade boundaries');
      last=next;
    }
    camera.position.setFromSphericalCoords(48,Math.PI/2-pitch,yaw).add(focus);
    camera.lookAt(focus);camera.updateMatrixWorld();
    sight.project(camera);
    const point=new Vector3(x,.57*.41,z).project(camera);
    const [u,v]=sight.windows.value;
    assert(Math.abs(u-point.x*2)<1e-6&&Math.abs(v-point.y)<1e-6,'camera and feather agree');
    assert.equal(sight.opacity(x,z,-.16,.51,.4,true),1,'bridge deck stays solid beneath boots');
    sight.watch(x+3,z+3,-.067,.4,.61);
    assert(sight.opacity(x+3,z+3,-.16,.51,.4,true)<.3,'bridge deck fades above a vessel');
    assert(sight.opacity(x+3,z+3,0,.32,.9)<.3,'visible ship near shore');
    assert(tree(0,0)<.3,'all visible formations are included');
  }
}
// A right-hand file sidesteps a trunk and returns to its original line.
// Rotate the entire formation, including the tree, with identical results.
for(const angle of [0,.62,2.2,-Math.PI/2]){
  const c=Math.cos(angle),s=Math.sin(angle);
  const offset=(along:number)=>trunkOffset([{x:s*along-.012*c,z:c*along+.012*s,size:1}],0,0,s,c,.18,false);
  assert.equal(offset(.6),0);
  assert(offset(.24)>0&&offset(.24)<offset(0));
  assert(offset(0)>.1&&offset(0)<=.117);
  assert.equal(offset(-.6),0);
}
// The depth pass must use exactly the same geometry and transforms, and
// the independent dock shader must not reuse the scenery colour program.
const canopy=new CoverPass(new MeshLambertMaterial(),sight);
const dock=new CoverPass(new MeshLambertMaterial(),sight,true);
assert.notEqual(canopy.surface.customProgramCacheKey(),dock.surface.customProgramCacheKey());
const mesh=new InstancedMesh(new BoxGeometry(),canopy.surface,4);
const front=canopy.front(mesh);
assert.equal(front.geometry,mesh.geometry);
assert.equal(front.instanceMatrix,mesh.instanceMatrix);
assert(front.renderOrder<mesh.renderOrder);
assert.equal(front.castShadow,false);
assert.equal(canopy.surface.depthWrite,false);
front.dispose();mesh.dispose();mesh.geometry.dispose();canopy.dispose();dock.dispose();
console.log('Cover passed for 48 camera angles, slopes, formation movement, visibility and ship height');

// Sweep across the centre and the row boundary of every flat silhouette.
// A missing unit or a second overlapping formation must never blink a tree.
for (const size of [1.12,1.22,1.3,1.4,1.45,1.8]) {
  const cx=7.5, cy=8.21-size*.47;
  assert.equal(coverOpacity([],7,7,size),1);
  for (const axis of ['x','y'] as const) {
    let previous=1;
    for (let k=-500;k<=500;k++){
      const unit={x:cx,y:cy};unit[axis]+=k/200;
      const rows:{x:number;y:number}[][]=[];
      const row=rows[Math.floor(unit.y)]=[unit];
      const alpha=coverOpacity(rows,7,7,size);
      assert(alpha>=.25 && alpha<=1);
      assert(Math.abs(previous-alpha)<.02,'opacity must vary continuously across row boundaries');
      if(k===0)assert.equal(alpha,.25);
      row.push(unit);
      assert.equal(coverOpacity(rows,7,7,size),alpha);
      previous=alpha;
    }
    assert.equal(previous,1);
  }
}
const hull={x:10.5,y:7.5,heading:Math.PI-.15,owner:0,id:1,path:[268]} as Ship;
const state={time:0,ships:[hull]} as State;
shipPose(state,hull,0);
state.time=DT; hull.y=7.2; hull.heading=-Math.PI+.15;
const snapshot=JSON.stringify(state);
const pose=shipPose(state,hull,DT*1.5);
assert(Math.abs(pose.heading-Math.PI)<1e-6,'take the short turn around north');
assert(Math.abs(pose.y-7.35)<1e-6);
assert.deepEqual(shipPose(state,hull,DT*1.5),pose,'pause and repeated render passes agree');
assert.equal(JSON.stringify(state),snapshot,'visual poses cannot change a saved voyage');
console.log('Flat terrain opacity, overlapping actors and ship interpolation passed.');

for(const angle of [0,Math.PI/4,Math.PI/2,-Math.PI*.72]){
  const eye=new Vector3(4,.48,8),dx=Math.sin(angle),dz=Math.cos(angle);
  const target={x:4+dx*2,z:8+dz*2,y:1};
  const opacity=(along:number,side=0,base=.5,height=.9)=>
    fieldFoliage(eye,target,4+dx*along+dz*side,8+dz*along-dx*side,base,.3,height);
  assert(opacity(1)<.2,'Foliage over a visible target must fade without a lock');
  assert.equal(opacity(-1),1);
  assert.equal(opacity(2.4),1);
  assert.equal(opacity(1,.6),1);
  assert.equal(opacity(1,0,0,.2),1);
  assert.equal(opacity(1,0,1.3),1);
  assert(opacity(1,.42)>.2&&opacity(1,.42)<.9);
}
console.log('PASS first-person foliage between the eye and a free-aim target');
