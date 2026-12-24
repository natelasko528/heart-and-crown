import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addOverviewMeshes, chooseDetail, formationCosts, type Detail } from '../src/world/company-detail';
import { design, variant, variants, withStandard } from '../src/world/kit';
import { honorStandard } from '../src/world/honor-standard';

const bytes=readFileSync(new URL('../src/world/valley.glb',import.meta.url));
const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
const models=new Map<string,THREE.BufferGeometry>();
scene.traverse(obj=>{if(obj instanceof THREE.Mesh)models.set(obj.name,obj.geometry)});
for(const type of ['militia','knights','siege','archers']){
  for(let v=0;v<variants;v++){
    const pieces=design(type,withStandard(v));
    assert.equal(pieces.filter(p=>p.key==='flag1').length,1);
    assert.equal(pieces.length,design(type,v).filter(p=>p.key!=='flag1').length+1);
  }
}
const standards=[honorStandard(false),honorStandard(true)];
for(const banner of standards){
  assert.ok(banner.index!.count<=models.get('flag1')!.index!.count);
  for(const key of ['position','color','uv','normal'])assert.ok(banner.attributes[key].array.every(Number.isFinite));
}
assert.notDeepEqual(standards[0].attributes.color.array,standards[1].attributes.color.array);
addOverviewMeshes(models);
assert.equal([...models.keys()].filter(k=>k.endsWith('-overview')).length,6);
const costs=formationCosts(models);
const ranks=Array.from({length:28},(_,i)=>({
  item:{} as Detail,c:{id:i+1},close:false,selected:false,priority:Math.hypot(i%4-1.5,Math.floor(i/4)-3),
  cost:costs('knights','knights',variant(37,i+1,37))
}));
const base=ranks.reduce((sum,r)=>sum+r.cost.base,0);
const home=64*1.21*1.21;
const compact=chooseDetail(ranks,'map',home,true,false);
assert.ok(compact<=190000 && compact<base*.56);
assert.ok(ranks[0].item.overview);
const held=ranks.map(r=>r.item.overview);
assert.equal(chooseDetail(ranks,'map',home+2,true,false),compact);
assert.deepEqual(ranks.map(r=>r.item.overview),held);
ranks[0].selected=true;
ranks[1].close=true;
chooseDetail(ranks,'map',home,true,false);
assert.ok(!ranks[0].item.overview&&!ranks[1].item.overview&&ranks[1].item.detail==='map');
assert.equal(chooseDetail(ranks,'field',50,true,false),base+ranks[1].cost.extra);
assert.ok(ranks.every(r=>!r.item.overview));
ranks[1].close=false;
assert.equal(chooseDetail(ranks,'map',130,true,false),base);
assert.equal(chooseDetail(ranks.slice(0,1),'map',home,true,false),ranks[0].cost.base);
models.delete('militia-overview');
models.get('militia-far')!.getAttribute('uv').setY(0,-100);
addOverviewMeshes(models);
assert.ok(!models.has('militia-overview'));
assert.equal(formationCosts(models)('siege','siege',7).saving,0);
console.log('28 cavalry companies at phone zoom, including standards', {base,compact});
