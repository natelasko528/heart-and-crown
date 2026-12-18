// A cull must never remove a visible tile, change bank normals or affect picking.
import assert from 'node:assert/strict';
import { landscape } from '../src/world/ground';
import { groundWindow, SceneryWindow } from '../src/world/terrain-window';
import { T } from '../src/sim/data';
const w=32,h=30,tiles=Array.from({length:w*h},(_,i)=>i);
const terrain=landscape({w,h,seed:1739,explored:tiles.map(i=>+(i%31!==0)),
  terrain:tiles.map(i=>i%8<3?T.WATER:T.GRASS),bAt:tiles.map(()=>0)});
const meshes=[terrain.ground,terrain.water],original=meshes.map(o=>o.index!.array.slice());
const pose=terrain.heightAt(11.2,13.1);
for(let i=0;i<32;i++){
  const angle=i*Math.PI/16,c=Math.cos(angle),s=Math.sin(angle),cx=i*1.4-5,cz=16;
  const area=groundWindow(cx,cz,3,4,angle,w,h);
  terrain.crop(area);
  for(const [j,mesh] of meshes.entries()){
    const positions=mesh.attributes.position;
    const filtered=mesh.index!.array.slice(0,mesh.drawRange.count);
    const expected=original[j].filter(id=>{
      // Vertices lie within .031 units of the ordinary grid, including
      // those on shared boundaries. Every one in the view must survive.
      const x=positions.getX(id)-cx,z=positions.getZ(id)-cz;
      return Math.abs(x*c-z*s)<=3&&Math.abs(x*s+z*c)<=4;
    });
    const retained=new Set(filtered);
    assert(expected.every(id=>retained.has(id)));
    assert(filtered.length%3===0&&filtered.length<original[j].length);
    const before=mesh.index!.version;
    terrain.crop({...area});
    assert.equal(mesh.index!.version,before);
  }
  assert.equal(terrain.heightAt(11.2,13.1),pose);
}
terrain.crop();
for(const [j,obj] of meshes.entries())assert.deepEqual(obj.index!.array,original[j]);
console.log('32 views preserve terrain and water, repeated views skip uploads, field mode restores full geometry.');

let visits=0;
const scenery=tiles.map(i=>({id:'tree',size:1,get x(){visits++;return i%w+.5},z:Math.floor(i/w)+.5}));
const region=new SceneryWindow<typeof scenery[number]>();
const show=(list=scenery,x=6)=>region.select(list,x,5,90,.4,.8,640,480);
const first=show().slice();
assert(first.length>0&&first.length<tiles.length);
assert.deepEqual(show(),first);
assert.equal(visits,tiles.length);
assert.notEqual(show(scenery,26)[0],first[0]);
assert.deepEqual(show([...scenery]),first);
region.clear();show();
assert.equal(visits,4*tiles.length);
console.log('Camera cache skipped all',tiles.length,'repeated tests, invalidated on pan, map change and exit.');
