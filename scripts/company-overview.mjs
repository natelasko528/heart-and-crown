// Rebuild after exporting valley.glb. Only the triangle indices change, so
// the overview uses the same joint IDs, colours and rest positions as -far.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptSimplifier } from 'meshoptimizer';

const bytes=readFileSync(new URL('../src/world/valley.glb',import.meta.url));
const output=new URL('../src/world/company-overview.json',import.meta.url);
const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
await MeshoptSimplifier.ready;
const models={};
for(const name of ['militia','archers','bandits','brigands','knights','siege']){
  const g=scene.getObjectByName(name+'-far').geometry;
  const {position,uv}=g.attributes, input=Uint32Array.from(g.index.array);
  // Retain the silhouette of each articulated part. Pin one triangle for
  // every paint on that joint so small accents survive simplification.
  const tag=i=>uv.getY(i)+'/'+uv.getX(i);
  const lock=new Uint8Array(position.count), paints=new Set(), joints=new Map();
  for(let i=0;i<input.length;i+=3){
    const t=tag(input[i]);
    if(!paints.has(t))for(const j of input.subarray(i,i+3))lock[j]=1;
    paints.add(t);
    const joint=uv.getY(input[i]);
    if(!joints.has(joint))joints.set(joint,[]);
    joints.get(joint).push(input[i],input[i+1],input[i+2]);
  }
  // A locked vertex can still be orphaned as its neighbours collapse.
  // Check the support of each limb in 256 directions and pin the whole
  // supporting triangle if its projected edge retreats over half a pixel.
  // Riders project at 79% scale. Keep the same half-pixel perimeter at
  // 100px/tile, allowing interior facets up to 0.65px of displacement.
  const mounted=name==='knights';
  const edge=mounted?.00632:.005, interior=mounted?.0082:.005;
  const goal=3*Math.floor(input.length/(mounted?10:9));
  const bounds=[];
  for(const part of joints.values())for(let i=0;i<256;i++){
    const y=2*i/255-1,r=Math.sqrt(Math.max(0,1-y*y)),x=r*Math.cos(i*2.39996),z=r*Math.sin(i*2.39996);
    const distance=j=>x*position.getX(j)+y*position.getY(j)+z*position.getZ(j);
    const best=part.reduce((a,b)=>distance(a)>distance(b)?a:b);
    bounds.push({part,best,distance});
  }
  let indices,error;
  for(let attempt=0;attempt<10;attempt++){
    [indices,error]=MeshoptSimplifier.simplifyWithAttributes(input,position.array,3,uv.array,2,[0,0],lock,
      goal,interior,['ErrorAbsolute']);
    const kept=new Set(indices);
    let changed=false;
    for(const {part,best,distance} of bounds){
      const min=distance(best)-edge;
      if(part.some(j=>kept.has(j)&&distance(j)>=min))continue;
      const face=3*Math.floor(part.indexOf(best)/3);
      for(let i=0;i<3;i++)lock[part[face+i]]=1;
      changed=true;
    }
    if(!changed)break;
    assert.ok(attempt<9,name+' silhouette');
  }
  assert.ok(error<=interior && indices.length<input.length && indices.length%3===0,name);
  // Keep every joint and material. Check for accidental connections across
  // moving parts, including the separate upper and lower legs.
  const tags=ids=>new Set(Array.from(ids,tag));
  assert.deepEqual(tags(indices),tags(input),name);
  for(let i=0;i<indices.length;i++){
    assert.ok(indices[i]<position.count,name);
    assert.equal(tag(indices[i]),tag(indices[i-i%3]),name);
  }
  let hash=0;
  for(const attr of [position,uv,g.index]){
    const a=attr.array;
    for(const b of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))hash=(Math.imul(hash,31)+b)|0;
  }
  models[name]={hash,indices:Array.from(indices)};
  console.log(name,input.length/3,'→',indices.length/3,'triangles');
}
const json=JSON.stringify(models)+'\n';
if(process.argv.includes('--check'))assert.ok(readFileSync(output,'utf8')===json,'Run node scripts/company-overview.mjs to refresh company indices');
else writeFileSync(output,json);
