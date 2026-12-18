import { writeInstance, uploadInstances } from './instance-stream';
import * as THREE from 'three';
import { companyFinish } from './company-finish';
import { paint } from './library';
import { still, type Pose } from './company-motion';
export { actor, advance, pose, type Action, type Actor, type Pose } from './company-motion';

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
  const rest=[0,0,0];
  if(key==='hoist')return x>.34?[y>.3?14:15,0,0]:rest;
  if(key==='boat')return Math.abs(z)>.18?[16,.16,Math.sign(z)*.145]:rest;
  if(key==='duck')return y>.15?[10,.11,.086]:rest;
  if(key==='hare'||key==='deer')return z>.11?[10,.137,.09]:rest;
  if(z<-.19)return [11,.258,-.172];
  return z>.117?[10,.23,.12]:rest;
}

export const companyModel=/^(militia|bandits|archers|brigands|knights|siege|porter)(-(far|overview))?$/;

// The company exporter packs the exact joint index in the unused UV row.
// This keeps small pieces like rivets and cheek guards on their owning limb.
function uniformJoints(key:string,g:THREE.BufferGeometry){
  const uv=g.getAttribute('uv'),p=g.getAttribute('position');
  const rider=key.startsWith('knights')?.112:0;
  const joints=new THREE.BufferAttribute(new Float32Array(p.count*3),3);
  for(let i=0;i<p.count;i++){
    const id=Math.round(uv.getY(i)-.5), code=Math.abs(id);
    let h=.205+rider,z=0;
    if(code===1||code===2||code===17){
      h=rider?.223:.201;
      if(rider)z=.135;
    }else if(code===3||code===4){h=.223;z=-.135}
    else if(code===6||code===7||code===8||code===18||code===19)h=.292+rider;
    else if(code===10){h=.23;z=.12}
    else if(code===11){h=.258;z=-.172}
    else if(code===12){h=.395;z=-.052}
    else if(code===13){h=.115;z=Math.sign(p.getZ(i))*.19}
    joints.setXYZ(i,id,h,z);
  }
  g.setAttribute('joint',joints);
}

// Five vec4s allow an independent rear gait and forearms without additional
// draw calls. The regular instanced, textured material uses 15 attribute slots.
const deform=`
attribute vec3 joint;
attribute vec4 legs, arms, detail, balance, hind;
vec2 pivot(vec2 p,vec2 centre,float theta){
  float c=cos(theta),s=sin(theta);
  return centre+mat2(c,s,-s,c)*(p-centre);
}
vec3 articulate(vec3 p){
  float code=abs(joint.x);
  vec2 base=joint.yz;
  if((code>.5 && code<4.5)||code==17.){
    vec4 pair=(code==3.||code==4.)?hind:legs;
    vec2 stride=joint.x<0.?pair.xy:pair.zw;
    if(code==17.){
      float ankle=joint.x<0.?.034:-.020;
      p.yz=pivot(p.yz,vec2(.024,ankle),joint.x<0.?hind.x:hind.y);
    }
    if(code==2.||code==4.||code==17.){
      vec2 knee=base.x>.21?vec2(.117,base.y-.012):vec2(.126,.019);
      p.yz=pivot(p.yz,knee,stride.y);
    }
    p.yz=pivot(p.yz,base,stride.x);
  }else if((code>=5.&&code<=9.)||code==18.||code==19.||code==20.){
    if(code==20.)p=mix(vec3(0.,.265,.08),p,hind.z);
    if(code==9.){
      p.yz=pivot(p.yz,base+vec2(.106,0.),detail.w);
      p.xz=pivot(p.xz,vec2(0.),balance.y);
    }
    if((code>=6.&&code<=8.)||code==18.||code==19.){
      bool left=code==6.||code==18.;
      if(code==8.)p.yz=pivot(p.yz,base+vec2(-.056,.065),arms.z);
      if(code==8.||code==18.||code==19.)
        p.yz=pivot(p.yz,base+vec2(-.050,.006),left?balance.z:balance.w);
      p.yz=pivot(p.yz,base,left?arms.x:arms.y);
      base.x-=.087;
    }
    p.yz=pivot(p.yz,base,arms.w);
    p.xz=pivot(p.xz,vec2(0.),balance.x);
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
  private company=companyFinish();
  private colour:THREE.MeshLambertMaterial;
  private depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  constructor(maps:THREE.Texture[]){
    this.colour=paint(maps);
    for(const mat of [this.colour,this.depth,this.company.material]){
      const paintShader=mat.onBeforeCompile.bind(mat);
      mat.onBeforeCompile=(shader,renderer)=>{
        paintShader(shader,renderer);
        shader.vertexShader=deform+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed=articulate(transformed);');
        if(mat===this.company.material){
          shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',
            '#include <beginnormal_vertex>\nvec3 animated=articulate(position);objectNormal=articulate(position+normal)-animated;')
            .replace('transformed=articulate(transformed);','transformed=animated;');
        }
      };
      mat.customProgramCacheKey=()=>mat===this.company.material?'company':'articulated';
    }
  }
  bind(mesh:THREE.InstancedMesh){
    const unit=companyModel.test(mesh.name);
    if(!unit&&!['hoist','boat','duck','cow','sheep','deer','hare'].includes(mesh.name))return;
    mesh.material=unit?this.company.material:this.colour;
    mesh.customDepthMaterial=this.depth;
    const geo=mesh.geometry;
    if(!geo.hasAttribute('joint'))(unit?uniformJoints:joints)(mesh.name,geo);
    for(const attr of ['legs','arms','detail','balance','hind']){
      geo.setAttribute(attr,new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*4),4).setUsage(THREE.DynamicDrawUsage));
    }
  }
  update(mesh:THREE.InstancedMesh,items:{pose?:Pose}[]){
    if(mesh.material!==this.colour&&mesh.material!==this.company.material)return;
    for(const attr of ['legs','arms','detail','balance','hind'] as const){
      const buffer=mesh.geometry.getAttribute(attr) as THREE.InstancedBufferAttribute;
      let first=items.length,last=-1;
      for(let i=0;i<items.length;i++){
        if(writeInstance(buffer,i,(items[i].pose??still)[attr])){first=Math.min(first,i);last=i}
      }
      uploadInstances(buffer,first,last);
    }
  }
  dispose(){this.company.tile.dispose();this.company.material.dispose();this.colour.dispose();this.depth.dispose()}
}
