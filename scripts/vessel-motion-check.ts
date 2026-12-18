import assert from 'node:assert/strict';
import { Scene, Texture, InstancedMesh } from 'three';
import { Shipyard } from '../src/world/shipyard';
import { DT } from '../src/sim/data';
import type { Ship } from '../src/sim/navy';
import type { Company, State } from '../src/sim/sim';
import { app } from '../src/app';
import { density, view, type DrawContext } from '../src/world/view';
import { SightLines } from '../src/world/cover';
import { RiverView } from '../src/world/river-view';
import { setBattleTime } from '../src/world/time';
import { cutterAction, riverWind, shipPose, vesselMotion } from '../src/world/river-motion';

const cutter={type:'cutter',id:7,x:4,y:8,heading:Math.PI-.1,path:[23],owner:0} as Ship;
const s={time:0,seed:934,ships:[cutter]} as State;
const calm={wind:.12,direction:.37}, storm={wind:.93,direction:.37};
shipPose(s,cutter,0);
cutter.heading=-Math.PI+.1;
cutter.y-=.3;
s.time=DT;
const now=1.5*DT;
const p=shipPose(s,cutter,now);
assert(p.helm>0 && p.helm<.1,'a small course change across north must not swing the tiller hard over');
const save=JSON.stringify(s);
const m=vesselMotion(cutter,p,now,calm);
assert.deepEqual(m,vesselMotion(cutter,shipPose(s,cutter,now),now,calm),'paused redraw');
assert.equal(JSON.stringify(s),save);
assert.equal(riverWind(s,now),riverWind(s,now),'one wind sample for all hulls');
assert(Math.abs(vesselMotion(cutter,p,now,storm).lift)>Math.abs(m.lift));
// A cutter prepares for .1 s and its projectile then flies for .3 s.
// The crew must already have recovered when the simulation records impact.
const contact=now+.4,aiming={...cutter,aimAt:contact};
const effort=(t:number)=>vesselMotion(aiming,p,now+t,calm).work;
assert(Math.abs(effort(0))<1e-6);
assert(effort(.05)>.4&&effort(.05)<.6);
assert(effort(.1)>.99);
assert(Math.abs(cutterAction(contact,now+.1).flight)<1e-6);
assert(effort(.2)<-.5);
assert.equal(effort(.4),0);
assert.equal(vesselMotion({...cutter,shot:contact},p,contact+.01,calm).work,0);
assert.equal(vesselMotion({...aiming,aimAt:undefined},p,now+.2,calm).work,0);
assert.equal(vesselMotion({...cutter,shot:now-2},p,now,calm).work,0);
assert(vesselMotion({...cutter,hurtAt:now-.27},p,now,calm).spray>.95);
const barge:Ship={...cutter,type:'barge'};
assert(vesselMotion(barge,p,now,calm).way<m.way);
assert.equal(vesselMotion(barge,p,now,calm).load,0);
barge.stoneCargo=4;
assert.equal(vesselMotion(barge,p,now,calm).load,2);
barge.stoneCargo=0;
barge.passenger={} as Company;
barge.hurtAt=now-.27;
const still=vesselMotion(barge,p,now,storm,true);
assert.equal(still.load,1);
assert(still.lift<0);
assert.equal(still.spray+still.way,0);
assert.deepEqual(still,vesselMotion(barge,p,now+4,calm,true),'reduced motion preserves draft and passenger');
cutter.path=[];
s.time+=DT;
const stopping=shipPose(s,cutter,s.time+DT);
assert(stopping.way<1 && stopping.way>.4,'wash fades after coming to a stop');
assert(stopping.helm<p.helm);
s.time+=DT*30;
const berthed=shipPose(s,cutter,s.time);
assert.equal(berthed.way,0);
assert.equal(berthed.helm,0);
console.log('Vessel steering, load, sea state, hit, recovery, pause and reduced motion passed.');

// Exercise the same detail switch as a pinch in and out. Both tiers
// must keep one visible batch per class and the same animated joints.
const scene=new Scene(), map=new Texture(),yard=new Shipyard(scene,map);
function batches(detail:boolean){
  yard.begin(now,false,storm.wind,storm.direction,detail);
  for(const type of ['cutter','barge'] as const)for(let i=1;i<=36;i++)yard.place(type,i,0,.5,0,i);
  yard.end();
  const shown=scene.children.filter((child):child is InstancedMesh=>child.visible&&child instanceof InstancedMesh);
  assert.equal(shown.length,2);
  return shown.map(mesh=>{
    assert.equal(mesh.count,36);
    const geo=mesh.geometry,vertices=geo.attributes.position.count,triangles=geo.index!.count/3;
    assert(geo.attributes.voyage.count>=mesh.count);
    assert.equal(geo.attributes.joint.count,vertices);
    assert([...geo.attributes.position.array].every(Number.isFinite));
    assert(vertices<65536);
    return {triangles,vertices};
  });
}
const overview=batches(false), close=batches(true);
assert.deepEqual(batches(false),overview);
assert.equal(scene.children.length,4);
for(let i=0;i<2;i++){
  assert(close[i].triangles>2*overview[i].triangles,'detail should add curved surfaces and fittings');
  assert(overview[i].vertices<5000,'keep the smaller tier indexed');
}
yard.dispose();map.dispose();
assert.equal(scene.children.length,0);
console.log('Cutter and barge geometry', {overview,close});

// Reversing the lead vessel must not throw a stationary neighbour to the
// other side of the dock, even when the barge is drawn first.
const lead={...cutter,x:14.5,y:8.5,heading:0,path:[] as number[]};
const moored={...lead,id:lead.id+1,type:'barge' as const};
const port={time:0,ships:[lead,moored]} as State;
const startLead=shipPose(port,lead,0),startBarge=shipPose(port,moored,0);
lead.heading=Math.PI;lead.path=[32];lead.y-=.33;port.time=DT;
for(const f of [0,.25,.5,.75,1]){
  const b=shipPose(port,moored,DT*(1+f)),a=shipPose(port,lead,DT*(1+f));
  assert.equal(a.x,startLead.x);assert.equal(b.x,startBarge.x);
  assert.equal(b.y,startBarge.y);assert(a.x>b.x);
}
// Skip the next frame entirely, then reverse again during a longer
// gap. No interpolation should be replayed across either gap.
for(const [time,heading] of [[DT*4,Math.PI],[DT*12,0],[DT*15,Math.PI]]){
  port.time=time;lead.heading=heading;
  assert.equal(shipPose(port,moored,time).x,startBarge.x);
  assert.equal(shipPose(port,lead,time).x,startLead.x);
  assert.equal(shipPose(port,lead,time).helm,0);
}
console.log('No berth swap on reversal or skipped steps',startLead.x,startBarge.x);

const water=new Scene(),atlas=new Texture(),river=new RiverView(water,atlas,new SightLines());
Object.assign(view,{width:900,height:680,field:false});
Object.assign(app.cam,{x:0,y:0,z:2.2});
const ships=Array.from({length:20},(_,i):Ship=>({...lead,id:100+i,type:i%2?'barge':'cutter',
  x:i<2?2+i*2:20+i*2,y:i<2?2:26}));
const fleet={time:0,seed:7,buildings:[],ships} as unknown as State;
const context={s:fleet,chart:{buildings:fleet.buildings},visible:()=>false} as unknown as DrawContext;
function submitted(){
  const draws=water.children.filter((child):child is InstancedMesh=>child.visible&&child instanceof InstancedMesh);
  const hulls=draws.filter(m=>!m.name.includes('foam'));
  return {hulls:hulls.reduce((count,m)=>count+m.count,0),
    triangles:hulls.reduce((n,m)=>n+m.count*m.geometry.index!.count/3,0),
    wakes:draws.filter(m=>m.name.includes('foam')).reduce((n,m)=>n+m.count,0)};
}
river.draw(context,0);
const visibleFleet=submitted();
assert.equal(visibleFleet.hulls,2);assert.equal(visibleFleet.wakes,2);
assert.equal(visibleFleet.triangles,close[0].triangles+close[1].triangles);
console.log('Tactical view submitted from a fleet of 20',visibleFleet);
// Keep rigging and shadows close to the edge. Filter an enemy in fog
// even inside that margin, and permit the field lens to face elsewhere.
ships.push({...lead,id:130,x:view.width/density()+1.85,y:3});
ships.push({...lead,id:131,x:2,y:3,owner:1});
river.draw(context,0);assert.equal(submitted().hulls,3);
view.field=true;
river.draw(context,0,0,(x,z)=>x===ships[10].x&&z===ships[10].y);
assert.equal(submitted().hulls,1);assert.equal(submitted().wakes,1);
// In a perspective view the two cutters are 1 and 5 tiles away.
const visiblePair=(x:number,z:number)=>(x===ships[10].x||x===ships[12].x)&&z===ships[10].y;
river.draw(context,0,0,visiblePair,{x:ships[10].x-1,z:26,range:3.75});
assert.deepEqual(submitted(),{hulls:2,wakes:2,triangles:close[0].triangles+overview[0].triangles});
console.log('Field view near and far cutters',submitted());
river.draw(context,0,0,visiblePair,{x:ships[10].x-4.3,z:26,range:3.75});
assert.equal(submitted().triangles,2*overview[0].triangles);
river.dispose();atlas.dispose();view.field=false;

// Capture the actual reduced-motion overlay without a browser or rasterizer.
const priorMedia=globalThis.matchMedia;
const media={matches:true};
globalThis.matchMedia=()=>(media as MediaQueryList);
try{
  const {battleFx}=await import('../src/world/battle-fx');
  const widths:number[]=[];
  const noop=()=>{};
  const ctx={save:noop,restore:noop,translate:noop,scale:noop,beginPath:noop,rect:noop,clip:noop,
    setLineDash:noop,stroke:noop,ellipse(...args:number[]){widths.push(args[6]-args[5])}} as unknown as CanvasRenderingContext2D;
  const aimingShip={...lead,target:moored.id,aimAt:.4};
  const test={time:0,w:30,h:30,ships:[aimingShip,{...moored,owner:1,x:16}],companies:[],buildings:[]} as unknown as State;
  for(const time of [.02,.18]){
    setBattleTime(test,time);battleFx(test,ctx,()=>true);
  }
  assert.equal(widths.length,2);
  assert.equal(widths[0],widths[1],'reduced-motion aiming arc must not grow');
  console.log('Reduced-motion aim widths in radians',widths);
  media.matches=false;
  app.cam.z=2;
  const firing={...lead,id:10,x:2.5,y:2.5,aimAt:.4,target:11};
  const first={...lead,id:11,x:3.5,y:2.5,owner:1,heading:0};
  const second={...first,id:12};
  const duel={...test,time:.4,ships:[firing,first,second]};
  const shots:number[]=[];
  Object.assign(ctx,{rotate:noop,moveTo:noop,lineTo:noop,closePath:noop,fill:noop,
    translate:(x:number)=>{if(x>0)shots.push(x)}});
  for(const target of [first,second]){
    firing.target=target.id;
    battleFx(duel,ctx,()=>true);
    const expected=shipPose(duel,target).x*density();
    assert(Math.abs(shots[shots.length-1]-expected)<1e-6,'the missile must end on the selected hull');
  }
  assert.equal(shots.length,2);
  assert(Math.abs(shots[0]-shots[1])>50);
  console.log('Projectile endpoints for the two berths at 2×',shots);
}finally{globalThis.matchMedia=priorMedia}
