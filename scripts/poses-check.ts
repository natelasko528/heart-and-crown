import assert from 'node:assert/strict';
import type { BattleState, Company } from '../src/sim/sim';
import { readFileSync } from 'node:fs';
import { landscape } from '../src/world/ground';
import { ABIL, DT, U, T, type UType } from '../src/sim/data';
import { actor, advance, pose, still, porterTrip } from '../src/world/company-motion';
import { launchFraction } from '../src/world/time';

const field=landscape({w:3,h:3,seed:37,terrain:Array(9).fill(T.HILL),explored:Array(9).fill(1),bAt:Array(9).fill(0)});
const idle:BattleState={phase:'idle',progress:0,started:0,impact:0,ready:0,cohesion:100,braced:false,supported:false};
for(const type of Object.keys(U) as UType[]){
  const c:Company={id:4,type,owner:0,x:3,y:4,hp:100,maxHp:100,order:{kind:'hold',tx:3,ty:4,k:-1},path:[],repath:0,fight:0};
  const key=type==='bandits'?'militia':type==='brigands'?'archers':type;
  const a=actor(c,0,0);
  const launch=launchFraction(type)??1;
  if(type==='militia'||type==='archers'){
    const skill={...c,abOn:ABIL[type]!.dur},user=actor(skill,0,0);
    if(type==='militia'){
      assert.ok(advance(user,skill,idle,.3,.2,false).brace>.99,'manual Shield Wall');
      assert.ok(advance(user,skill,idle,skill.abOn+.4,skill.abOn+.4,false).brace<.01);
    }else{
      const release=skill.abOn*launch;
      skill.abT={t:skill.abOn,x:c.x+2,y:c.y};
      assert.ok(advance(user,skill,idle,release*.56,0,false).pull>.98,'manual Volley draw');
      assert.ok(advance(user,skill,idle,release,.2,false).strike>.99,'Volley first arrow');
      assert.ok(Math.abs(user.angle-Math.PI/2)<.03);
      assert.equal(advance(user,skill,idle,skill.abOn,.8,false).strike,0);
    }
  }
  const windup={...idle,phase:'windup' as const};
  const draw=advance(a,c,{...windup,progress:launch*.64},.03,0,false);
  const contact=advance(a,c,{...windup,progress:launch},.08,0,false);
  assert.ok(draw.pull>.99&&contact.strike===1&&contact.pull===0);
  const release=pose(key,1,contact,false,true);
  assert.notDeepEqual(release,pose(key,1,draw,false,true));
  assert.deepEqual(pose(key,1,contact,false,false),still);
  c.hp--;c.hitAt=DT;
  const hit=advance(a,c,idle,DT+.073,DT,false);
  assert.equal(hit.flinch,1);
  c.y+=.2;c.abOn=2;
  const walk=advance(a,c,idle,2.5*DT,2*DT,false);
  assert.ok(Math.abs(a.z-4.1)<1e-6);
  if(type==='knights')assert.ok(walk.charge>.9);
  const paused=advance(a,c,idle,2.5*DT,2*DT,false);
  assert.deepEqual(pose(key,.5,walk,false,true),pose(key,.5,paused,false,true));
  c.route=3*DT;
  assert.ok(advance(a,c,idle,3.5*DT,3*DT,false).route>.9);
  if(type==='knights'||type==='militia'){
    const horse=type==='knights',size=.976*(horse?.79:1),yaw=1.83,s=Math.sin(yaw),d=Math.cos(yaw);
    for(let i=0;i<=20;i++){
      const step=i*.01,x=1.819+step*s*(horse?.74:.432),z=1.54+step*d*(horse?.74:.432);
      const base={x,z,y:field.heightAt(x,z),size,yaw};
      const p=pose(key,0,{...walk,step:step*2*Math.PI,speed:1,flinch:0,charge:0},false,true,0,base,field.heightAt);
      const hip=p.legs[0],shin=hip+p.legs[1];
      const y1=horse?.106:.075,z1=horse?-.012:.019,z2=horse?-.019:.015;
      const height=(horse?.208:.177)+p.detail[2]-y1*Math.cos(hip)-z1*Math.sin(hip)-.102*Math.cos(shin)-z2*Math.sin(shin);
      const forward=(horse?.135:0)-y1*Math.sin(hip)+z1*Math.cos(hip)-.102*Math.sin(shin)+z2*Math.cos(shin);
      const side=horse?-.058:-.036;
      const ground=field.heightAt(x+size*(d*side+s*forward),z+size*(d*forward-s*side));
      assert.ok(Math.abs(base.y+size*height-ground)<.002,type+' contact on a hill');
    }
  }
  for(let i=0;i<=200;i++){
    const cycle=i/200;
    const p=pose(key,cycle,{...walk,speed:1,step:2*Math.PI*cycle,flinch:0},false,true);
    assert.ok(Object.values(p).flat().every(Number.isFinite));
    if(key==='knights'&&cycle<=.226){
      const upper=p.legs[0],lower=upper+p.legs[1];
      const height=.223+p.detail[2]-.106*Math.cos(upper)+.012*Math.sin(upper)
        -.102*Math.cos(lower)+.019*Math.sin(lower);
      assert.ok(Math.abs(height-.015)<.002,'front hoof contact during a charge');
      assert.notDeepEqual(p.legs,p.hind);
    }
    if(key!=='militia'||cycle>.425)continue;
    // Reconstruct the planted boot using the same pivots as the vertex shader.
    const hip=p.legs[0],shin=hip+p.legs[1];
    const height=.201+p.detail[2]-.075*Math.cos(hip)-.019*Math.sin(hip)-.102*Math.cos(shin)-.015*Math.sin(shin);
    const z=-.075*Math.sin(hip)+.019*Math.cos(hip)-.102*Math.sin(shin)+.015*Math.cos(shin);
    assert.ok(Math.abs(height-.024)<.002,'planted sole at ground level');
    assert.ok(Math.abs(.976*z+.432*(cycle-.425*.5))<.002,'no foot slide');
    assert.equal(shin+p.hind[0],0);
  }
}
// The carrier accelerates out of a stop and settles before unloading. A
// planted boot must stay at the same point on the street through both eases.
for(let step=0;step<4;step++){
  const i=step%2?2:0;
  let landing:number|undefined;
  for(let frame=0;frame<=85;frame++){
    const cycle=step*.5+frame*.005,progress=cycle/2;
    const base={x:0,y:0,z:progress*porterTrip.distance,yaw:0,size:porterTrip.size};
    const p=pose('porter',0,{type:'porter',step:cycle*2*Math.PI,speed:Math.sin(Math.PI*progress),
      pull:0,strike:0,flinch:0,brace:0,charge:0,route:0,lanes:[],gain:1},false,true,0,base,()=>0);
    const hip=p.legs[i],shin=hip+p.legs[i+1];
    const z=.019*Math.cos(hip)-.075*Math.sin(hip)+(i?-.039:.015)*Math.cos(shin)-.102*Math.sin(shin);
    const world=base.z+base.size*z;
    landing??=world;
    assert.ok(Math.abs(world-landing)<.0001,'porter planted boot drift on step '+step);
  }
}
// All six companies and the civilian have a separate distance mesh. Check
// both the exported joint row and valid geometry before starting a browser.
const bytes=readFileSync(new URL('../src/world/valley.glb',import.meta.url));
const size=bytes.readUInt32LE(12);
const data=JSON.parse(bytes.toString('utf8',20,20+size));
function count(name:string){
  const mesh=data.meshes.find((m:{name:string})=>m.name===name);
  assert.ok(mesh,name);
  const part=mesh.primitives[0];
  const uv=data.accessors[part.attributes.TEXCOORD_0];
  assert.equal(uv.componentType,5126);
  const chunk=data.bufferViews[uv.bufferView];
  const start=28+size+(chunk.byteOffset??0)+(uv.byteOffset??0);
  const joints=new Set<number>();
  for(let i=0;i<uv.count;i++){
    const value=bytes.readFloatLE(start+i*(chunk.byteStride??8)+4)-.5;
    assert.ok(Number.isInteger(value)&&Math.abs(value)<=20,name+' invalid joint');
    joints.add(value);
  }
  const humanoid=[0,5,6,7,9,18,19];
  const expected=name.startsWith('siege')?[0,12,13]:name.startsWith('knights')?[...humanoid,1,2,3,4,10,11]:
    [...humanoid,-1,-2,-17,17,name.startsWith('porter')?20:8];
  for(const id of expected)assert.ok(joints.has(id),name+' missing joint '+id);
  return data.accessors[part.indices].count/3;
}
for(const type of [...Object.keys(U),'porter']){
  assert.ok(count(type)>count(type+'-far'),type+' detail level');
}
const xyz=field.ground.getAttribute('position');
for(let i=0;i<xyz.count;i++){
  const x=xyz.getX(i),z=xyz.getZ(i);
  if(x<1.06||z<1.06||x>1.94||z>1.94)continue;
  assert.ok(Math.abs(field.heightAt(x,z)-xyz.getY(i))<.0001,'feet match rendered hill relief');
}
field.ground.dispose();field.water.dispose();
console.log('Land poses, near and far rigs, and terrain contacts passed');
