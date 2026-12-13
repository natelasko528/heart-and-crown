import * as THREE from 'three';
import { DT } from '../sim/data';
import type { BattleState, Company } from '../sim/sim';
import { paint } from './library';
import { launchFraction } from './time';

/** Pose values are local to the mesh. The same pose drives the colour and depth passes. */
type Angles = [number,number,number,number];
export type Pose = {legs:Angles; arms:Angles; detail:Angles};
export type Actor = {
  x:number;z:number;angle:number;hp:number;time:number;tick:number;
  fromX:number;fromZ:number;goalX:number;goalZ:number;
  step:number;speed:number;hurt:number;brace:number;lanes:number[];
};
export type Action = {step:number;speed:number;pull:number;strike:number;flinch:number;brace:number;lanes:number[];gain:number};
const tau=Math.PI*2;
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
function smooth(t:number){
  const u=clamp(t);
  return u*u*(3-2*u);
}

export function actor(c:Company,now:number,tick:number):Actor {
  return {x:c.x,z:c.y,goalX:c.x,goalZ:c.y,fromX:c.x,fromZ:c.y,
    angle:0,hp:c.hp,time:now,tick,step:c.id*2.39996,speed:0,hurt:-10,brace:0,lanes:[]};
}

// The display follows the last two simulation samples. Accumulate each stride
// from actual travel so changing game speed never makes the feet skate.
export function advance(a:Actor,c:Company,b:BattleState,now:number,tick:number,reduced:boolean):Action {
  const dt=Math.max(0,now-a.time);
  if(tick!==a.tick){
    a.fromX=a.goalX;a.fromZ=a.goalZ;
    a.goalX=c.x;a.goalZ=c.y;
  }
  const dx=c.x-a.fromX,dz=c.y-a.fromZ,dist=Math.hypot(dx,dz);
  const snap=reduced||dist>1||tick-a.tick>DT+.001;
  const fraction=snap?1:clamp((now-tick)/DT);
  const x=a.fromX+fraction*dx,z=a.fromZ+fraction*dz;
  // A skipped tick can be followed by another draw in the same tick. Do
  // not interpolate backwards to an old sample after catching up.
  if(snap){a.fromX=c.x;a.fromZ=c.y}
  const move=Math.hypot(x-a.x,z-a.z);
  const horse=c.type==='knights';
  const focal=b.phase!=='idle'?b.target:undefined;
  const u=focal?focal.x-c.x:dx,v=focal?focal.y-c.y:dz;
  if(u*u+v*v>.00025){
    const turn=Math.atan2(u,v)-a.angle;
    a.angle+=Math.atan2(Math.sin(turn),Math.cos(turn))*(snap?1:1-Math.exp(-dt*19));
  }
  if(move<1&&!reduced)a.step=(a.step+move*(c.type==='siege'?1/(.87*.125):tau/(horse?.70:.426)))%tau;
  const gain=1-Math.exp(-dt*19);
  a.speed=reduced?0:a.speed+(clamp(dist/(horse?.282:.132))-a.speed)*gain;
  a.brace=reduced?0:a.brace+((b.braced?1:0)-a.brace)*gain;
  if(a.hp>c.hp&&!reduced)a.hurt=now;
  a.hp=c.hp;a.time=now;a.tick=tick;a.x=x;a.z=z;
  const age=now-a.hurt;
  const flinch=reduced?0:smooth(age/.073)*(1-smooth((age-.073)/.32));
  // Arrow and stone flight in overlay.ts begins before impact. A melee swing
  // reaches its furthest point on the damage tick.
  let pull=0,strike=0;
  if(!reduced){
    const t=b.progress, launch=launchFraction(c.type)??1;
    if(b.phase==='windup'){
      const rising=smooth(t/(launch*.65));
      strike=smooth((t/launch-.65)/.35);
      pull=rising*(1-strike);
      if(launch<1)strike*=1-.55*smooth((t-launch)/(1-launch));
    }else if(b.phase==='strike')strike=(launch<1?.45:1)*(1-.38*smooth(t));
    else if(b.phase==='recovery')strike=(launch<1?.45:1)*.62*(1-smooth(t/.72));
  }
  return {step:a.step,speed:a.speed,brace:a.brace,pull,strike,flinch,lanes:a.lanes,gain:snap?1:gain};
}

const zero:Angles=[0,0,0,0];
const still:Pose={legs:zero,arms:zero,detail:zero};
export function pose(key:string,phase:number,action:Action|undefined,bearer:boolean,active:boolean):Pose {
  if(!active)return still;
  const {step=0,speed=0,pull=0,strike=0,flinch=0,brace=0}=action??{};
  const breath=Math.sin(phase*2.7);
  if(key==='siege')return {legs:zero,arms:zero,detail:[step,1.19*strike-.29*pull,0,0]};
  if(key==='hoist')return {legs:zero,arms:zero,detail:[.113*(1-Math.cos(phase*1.32)),0,0,0]};
  if(key==='boat')return {legs:zero,arms:zero,detail:[.23*Math.sin(phase*1.54),.066*Math.cos(phase*1.54),0,0]};
  if(key==='duck')return {legs:zero,arms:zero,detail:[.091*breath+.44*Math.pow(Math.max(0,Math.sin(phase*.98)),14),0,0,0]};
  if(key==='cow'||key==='sheep'||key==='deer'||key==='hare'){
    const forage=smooth((Math.sin(phase*.81)+.34)*1.35);
    const nod=key==='hare'?.25:key==='deer'?.87:.66;
    return {legs:zero,arms:zero,detail:[nod*forage+.051*breath,.35*Math.sin(phase*3.45),0,0]};
  }
  const horse=key==='knights',bow=key==='archers';
  const stride=step+.46*Math.sin(phase*.34);
  const swing=speed*Math.sin(stride), lift=Math.cos(stride);
  const knee=(horse?.98:.77)*speed*lift*lift;
  const left=lift>0?knee:0,right=lift<0?knee:0;
  const angle=(horse?.57:.47)*swing;
  const legs:Angles=[-angle-left*.53,left,angle-right*.53,right];
  // The standard is a separate instance rooted at the hand. Keep its grip
  // fixed on the bearer while the other arm and the lower body move freely.
  const lean=bearer?0:.018*breath+.095*speed-.155*pull+.224*strike-.245*flinch+.065*brace;
  const leftArm=bow?-.22*swing+.74*pull-.19*strike:-.24*swing-.27*pull-.36*brace-.25*flinch;
  const rightArm=bow?.15*swing-.57*pull-.82*strike:.22*swing+.43*pull-.66*strike;
  const grip=bow?.41*pull+.21*strike:-.49*pull+1.82*strike+.44*brace;
  const arms:Angles=[bearer&&bow?0:leftArm,bearer&&!bow?0:rightArm,bearer&&!bow?0:grip,lean];
  const nod=.044*breath+.094*speed*Math.cos(2*stride)+.09*strike-.085*flinch;
  return {legs,arms,detail:[nod,.28*Math.sin(phase*3.17),-.019*swing*swing,.04*breath-.15*flinch]};
}

// The Blender exporter flattens each miniature into a single mesh. Weld only
// for classification, keeping seams, vertex paint and original topology intact.
// Bind whole connected pieces by rest-space centres, never by GLB vertex order.
function joints(key:string,geometry:THREE.BufferGeometry){
  const p=geometry.getAttribute('position'),tri=geometry.getIndex()!;
  const parent=Int32Array.from({length:p.count},(_,i)=>i);
  function root(i:number):number{
    while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i]}
    return i;
  }
  const weld=new Map<string,number>();
  for(let i=0;i<p.count;i++){
    const xyz=p.getX(i)+','+p.getY(i)+','+p.getZ(i);
    const j=weld.get(xyz);
    if(j===undefined)weld.set(xyz,i);else parent[i]=j;
  }
  for(let i=0;i<tri.count;i+=3){
    const group=root(tri.getX(i));
    parent[root(tri.getX(i+1))]=group;
    parent[root(tri.getX(i+2))]=group;
  }
  const boxes=new Map<number,THREE.Box3>();
  const v=new THREE.Vector3();
  for(let i=0;i<p.count;i++){
    const id=root(i);
    if(!boxes.has(id))boxes.set(id,new THREE.Box3());
    boxes.get(id)!.expandByPoint(v.fromBufferAttribute(p,i));
  }
  const bindings=new Map<number,number[]>();
  for(const [id,box] of boxes)bindings.set(id,bind(key,box.getCenter(v)));
  const a=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++)a.set(bindings.get(root(i))!,3*i);
  geometry.setAttribute('joint',new THREE.BufferAttribute(a,3));
}

// Joint code and pivot in the local vertical/forward plane. Negative limb
// codes identify the left side. The lateral coordinate is retained on rotation.
function bind(key:string,{x,y,z}:THREE.Vector3){
  const side=x<0?-1:1;
  const rest=[0,0,0];
  if(key==='siege'){
    if(Math.abs(x)>.18)return [13,.115,Math.sign(z)*.19];
    return y>.4?[12,.395,-.052]:rest;
  }
  if(key==='hoist')return x>.34?[y>.3?14:15,0,0]:rest;
  if(key==='boat')return Math.abs(z)>.18?[16,.16,Math.sign(z)*.145]:rest;
  if(key==='duck')return y>.15?[10,.11,.086]:rest;
  if(key==='hare'||key==='deer')return z>.11?[10,.137,.09]:rest;
  const horse=key==='knights';
  if(horse||key==='cow'||key==='sheep'){
    if(z<-.19)return [11,.258,-.172];
    if(horse&&y<.2&&z>.094)return [side*(y<.12?2:1),.223,.135];
    if(z>.117)return [10,.23,.12];
    if(!horse)return rest;
    if(z<-.092&&y<.2)return [side*(y<.12?4:3),.223,-.135];
    if(y<.249||Math.abs(x)>.089&&z<.1)return rest;
  }
  const rider=horse?.112:0, h=y-rider;
  if(!horse&&h<.18&&Math.abs(x)>.018&&z<.061)return [side*(h<.10?2:1),.201,0];
  if(h<.203&&z<.07)return rest;
  if(Math.abs(x)>.043){
    const held=x>0&&(z>.072||z>.056&&h>.257);
    return [held?8:x>0?7:6,.292+rider,0];
  }
  return [h>.313?9:5,.205+rider,0];
}

// Per-instance joint angles cost three vec4s. A single instanced draw still
// covers an entire family, including every pose of a mixed moving/idle group.
const deform=`
attribute vec3 joint;
attribute vec4 legs, arms, detail;
vec2 pivot(vec2 p,vec2 centre,float theta){
  float c=cos(theta),s=sin(theta);
  return centre+mat2(c,s,-s,c)*(p-centre);
}
vec3 articulate(vec3 p){
  float code=abs(joint.x);
  vec2 base=joint.yz;
  if(code>0.5 && code<4.5){
    bool hind=code>2.5;
    vec2 stride=(joint.x<0.)!=hind?legs.xy:legs.zw;
    if(code==2.||code==4.){
      vec2 knee=base.x>.21?vec2(.117,base.y-.012):vec2(.126,.019);
      p.yz=pivot(p.yz,knee,stride.y*(hind?-.82:1.));
    }
    p.yz=pivot(p.yz,base,stride.x);
  }else if(code>=5.&&code<=9.){
    if(code==9.)p.yz=pivot(p.yz,base+vec2(.106,0.),detail.w);
    if(code>=6.&&code<=8.){
      if(code==8.)p.yz=pivot(p.yz,base+vec2(-.056,.066),arms.z);
      p.yz=pivot(p.yz,base,code==6.?arms.x:arms.y);
      base.x-=.087;
    }
    p.yz=pivot(p.yz,base,arms.w);
  }else if(code==10.)p.yz=pivot(p.yz,base,detail.x);
  else if(code==11.)p.xy=pivot(p.xy,vec2(0.,base.x),detail.y);
  else if(code==12.)p.yz=pivot(p.yz,base,detail.y);
  else if(code==13.)p.yz=pivot(p.yz,base,detail.x);
  else if(code==14.)p.y+=detail.x*clamp((.578-p.y)/.395,0.,1.);
  else if(code==15.)p.y+=detail.x;
  else if(code==16.){
    p.xz=pivot(p.xz,vec2(-.12,base.y),sign(base.y)*detail.x);
    p.yz=pivot(p.yz,base,sign(base.y)*detail.y);
  }
  return p;
}
`;

export class Motion {
  private colour:THREE.MeshLambertMaterial;
  private depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  constructor(maps:THREE.Texture[]){
    this.colour=paint(maps);
    for(const mat of [this.colour,this.depth]){
      const paintShader=mat.onBeforeCompile.bind(mat);
      mat.onBeforeCompile=(shader,renderer)=>{
        paintShader(shader,renderer);
        shader.vertexShader=deform+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed=articulate(transformed);');
      };
      mat.customProgramCacheKey=()=> 'articulated';
    }
  }
  bind(mesh:THREE.InstancedMesh){
    if(!['knights','militia','archers','siege','hoist','boat','duck','cow','sheep','deer','hare'].includes(mesh.name))return;
    mesh.material=this.colour;
    mesh.customDepthMaterial=this.depth;
    const geo=mesh.geometry;
    if(!geo.hasAttribute('joint'))joints(mesh.name,geo);
    for(const attr of ['legs','arms','detail']){
      geo.setAttribute(attr,new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*4),4).setUsage(THREE.DynamicDrawUsage));
    }
  }
  update(mesh:THREE.InstancedMesh,items:{pose?:Pose}[]){
    if(mesh.material!==this.colour)return;
    for(const attr of ['legs','arms','detail'] as const){
      const buffer=mesh.geometry.getAttribute(attr) as THREE.InstancedBufferAttribute;
      for(let i=0;i<items.length;i++)buffer.array.set((items[i].pose??still)[attr],4*i);
      buffer.needsUpdate=true;
    }
  }
  dispose(){this.colour.dispose();this.depth.dispose()}
}
