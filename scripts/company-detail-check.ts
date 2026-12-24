import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { closeOnMap, addOverviewMeshes, chooseDetail, formationCosts, type Detail } from '../src/world/company-detail';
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
assert.ok(!ranks[1].item.overview&&ranks[1].item.detail==='map');
assert.equal(chooseDetail(ranks,'field',50,true,false),base+ranks[1].cost.extra);
assert.ok(ranks.every(r=>!r.item.overview));
ranks[1].close=false;
assert.equal(chooseDetail(ranks,'map',130,true,false),base);
assert.equal(chooseDetail(ranks.slice(0,1),'map',home,true,false),ranks[0].cost.base);
// Stress both the usual mix and the maximum number of mounted figures.
// Each knight formation here includes a veteran standard. The estimate
// conservatively charges the full price of an ordinary flag.
const mounted=(v:number)=>costs('knights','knights',withStandard(v));
const largest=Array.from({length:variants},(_,i)=>mounted(i)).sort((a,b)=>b.base-a.base)[0];
const veterans=ranks.map(({priority,c})=>({
  priority,c,item:{} as Detail,selected:false,close:false,cost:mounted(variant(37,c.id,37))
}));
const mobile=chooseDetail(veterans,'map',home,true,false);
const cpu=chooseDetail(veterans,'map',home,true,true);
assert.ok(mobile<=190000&&cpu<=140000);
for(const scale of [94,95,96,97,98,99,100])for(const cpu of [true,false]){
  const fresh=veterans.map((f,i)=>({...f,selected:i===0,item:{} as Detail}));
  assert(chooseDetail(fresh,'map',scale,true,cpu)<=(cpu?140000:190000),
    'Distant formations must stay in budget through the last overview zoom');
}
for(const f of veterans)f.cost=largest;
const worst=chooseDetail(veterans,'map',home,true,true);
assert.ok(worst<=140000);
for(const f of veterans)f.close=true;
chooseDetail(veterans,'map',home,true,true);
assert(veterans.every(f=>!f.item.overview),'Keep close formations off overview even on an exhausted detail budget');
veterans[0].selected=true;
veterans[0].priority=100;
for(const cpu of [true,false]){
  chooseDetail(veterans,'map',150,true,cpu);
  assert.equal(veterans[0].item.detail,'map','Inspected formation takes priority in a close crowd');
  const extra=veterans.reduce((n,v)=>n+(v.item.detail?v.cost.extra:0),0);
  assert(extra>0 && extra<=(cpu?88000:166000));
  assert(veterans.every(f=>!f.item.overview));
}
for(const count of [0,1,4,28])for(const held of [false,true]){
  veterans.forEach((f,i)=>{
    f.selected=i<count;
    f.close=closeOnMap(f.c.id,home,held,f.selected&&count===1,veterans.length);
  });
  assert(chooseDetail(veterans,'map',home,true,true)<=140000);
  assert(chooseDetail(veterans,'map',home,true,false)<=190000);
}
assert(closeOnMap(1,150,false,true,28));
assert(chooseDetail(veterans,'map',home,true,true)<=140000);
assert(chooseDetail(veterans,'map',home,true,false)<=190000);
assert(veterans.some(f=>f.item.overview));
{
  let last=0,peak=0;
  for(let z=100;z<=130;z++){
    veterans.forEach(f=>{f.selected=false;f.close=closeOnMap(f.c.id,z,!!f.item.detail,false,28)});
    const total=chooseDetail(veterans,'map',z,true,true);
    if(last)peak=Math.max(peak,total-last);
    last=total;
  }
  console.log('Peak triangle increase per zoom step',peak);
  assert(peak<130000);
}
console.log('28 mounted veterans', {mobile,cpu,worst});
models.delete('militia-overview');
models.get('militia-far')!.getAttribute('uv').setY(0,-100);
addOverviewMeshes(models);
assert.ok(!models.has('militia-overview'));
assert.equal(formationCosts(models)('siege','siege',7).saving,0);
console.log('28 cavalry companies at phone zoom, including standards', {base,compact});
