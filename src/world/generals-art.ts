import * as THREE from 'three';
import { uniforms, plantedLeg, type Livery } from './marshal-motion';
import { generalPose } from '../general-markers';
import { armament, shaft, tendon } from './hero-weapons';
import { missilePosition, stringTime } from './hero-motion';
import { level, weapon, type Weapon } from '../sim/armory';
import { generals } from '../sim/generals';
import type { Kingdom, State } from '../sim/sim';
import { density } from './view';

type Point=[number,number,number];
type FootHeight=(x:number,z:number)=>number;
type MarshalPose=NonNullable<ReturnType<typeof generalPose>>;
const legReach=Math.hypot(88,7)+Math.hypot(87,7);
type Layer=[number,number,number,number?];
const gold='#a37a43', gilt='#d8bd81', bronze='#77512e', leather='#523728';
const iron='#454d54', steel='#7a8691', bright='#a5afb3', shade='#30271f', black='#151719';
const mail='#65696b', hide='#714c34', sole='#231c17';
const tau=Math.PI*2;

// A single repeating tile stores brushed steel, woven wool and the polish
// mask in separate channels. Mips smooth out the threads at map distances.
export function finishes(armour=false){
  const pixels=new Uint8ClampedArray(64*64*4);
  let seed=41;
  const noise=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  for(let y=0;y<64;y++){
    const grain=noise()*25;
    for(let x=0;x<64;x++){
      const i=(y*64+x)*4;
      pixels[i]=163+grain+noise()*65;
      pixels[i+1]=139+noise()*50+((x+y)%2)*48+18*Math.cos(tau*(x+2*y)/64);
      pixels[i+2]=95+noise()*130;
      // The alpha channel packs a seamless alternating row of mail links.
      const u=(x+4*Math.floor(y/8))%8-4,v=y%8-4;
      const link=Math.abs(Math.hypot(u,v*1.28)-3);
      pixels[i+3]=link>1.25?37:170+v*25;
    }
  }
  for(let mark=0;mark<21;mark++){
    const x=noise()*64,y=noise()*64,angle=noise()*Math.PI;
    const length=3+noise()*12;
    for(let j=0;j<length;j++){
      const i=4*(((y+j*Math.sin(angle)&63)*64)+(x+j*Math.cos(angle)&63));
      pixels[i]=mark%2?124:248;pixels[i+2]=mark%2?45:233;
    }
  }
  const tile=new THREE.DataTexture(new Uint8Array(pixels.buffer),64,64);
  tile.wrapS=tile.wrapT=THREE.RepeatWrapping;
  tile.minFilter=THREE.LinearMipmapLinearFilter;tile.magFilter=THREE.LinearFilter;
  tile.generateMipmaps=tile.needsUpdate=true;
  const material=new THREE.MeshPhongMaterial({
    vertexColors:true,side:THREE.DoubleSide,flatShading:!armour,
    specular:armour?0x7c837d:0x88837c,shininess:armour?36:27,
  });
  material.customProgramCacheKey=()=>armour?'field-plate':'hands';
  material.onBeforeCompile=shader=>{
    shader.uniforms.surface={value:tile};
    const local='varying vec4 finish;\n';
    shader.vertexShader=local+'attribute float polish;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nfinish=vec4(position,polish);');
    shader.fragmentShader=local+'uniform sampler2D surface;\n'+shader.fragmentShader.replace(
      '#include <specularmap_fragment>',`
        #include <specularmap_fragment>
        vec3 axis=abs(cross(dFdx(finish.xyz),dFdy(finish.xyz)));
        vec2 uv=axis.y>max(axis.x,axis.z)?finish.xz:(axis.z>axis.x?finish.xy:finish.zy);
        vec4 detail=texture2D(surface,uv/(finish.w<0.?46.:92.));
        diffuseColor.rgb*=mix(.29+.92*detail.g,.08+1.07*detail.r,max(0.,finish.w));
        if(finish.w<0.) diffuseColor.rgb*=.39+detail.a;
        specularStrength*=(finish.w<0.?detail.a:finish.w)*detail.b;
      `);
    if(armour){
      // A broad sky reflection across the curved plate, scaled by the scene's
      // own lighting so the metal also darkens at night and under cover.
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 eye=isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition);
        float h=inverseTransformDirection(reflect(-eye,normal),viewMatrix).y;
        float rim=1.-abs(dot(eye,normal));
        float gloss=max(finish.w,0.)*(.25+.75*detail.b);
        vec3 sky=mix(vec3(.48,.41,.29),vec3(1.18,1.37,1.56),smoothstep(-.18,.18,h));
        float glint=.16+.66*(1.-smoothstep(.0,.42,abs(h-.32)));
        outgoingLight*=mix(vec3(1.),sky+vec3(glint+.24*rim*rim),gloss);
        // Reflected sky at the silhouette gives the cloth and armour
        // separation against dark trees, including at tactical distance.
        outgoingLight+=vec3(.105,.119,.136)*rim*rim*rim;
        #include <opaque_fragment>
      `);
    }
  };
  return {material,tile};
}

// One vertex-painted, articulated mesh per marshal, including the standard.
// Local coordinates are thousandths of a tile, looking along negative Z.
export function marshal(k:Kingdom,material:THREE.MeshPhongMaterial,style:Livery,kind:Weapon='sword',rank=0){
  const {trim,emblem,cut,feathers}=uniforms[style];
  const dye=new THREE.Color(k.color).lerp(new THREE.Color('#605345'),.18).multiplyScalar(.52);
  const cloth='#'+dye.getHexString(), velvet='#'+dye.multiplyScalar(.36).getHexString();
  const compact=style==='edith'||style==='maud'||style==='merchant';
  const heavy=style==='hugh'||style==='warlord';
  const pos:number[]=[],col:number[]=[],faces:number[]=[],joints:number[]=[],weights:number[]=[],polish:number[]=[];
  // One immutable vertex buffer. The far index steps over intermediate
  // rings and omits fine fittings. A zoom changes only the draw range.
  const far:number[]=[];
  let fine=false;
  const bones:THREE.Bone[]=[],origins:Point[]=[];
  function joint(parent:number,x:number,y:number,z:number){
    const b=new THREE.Bone(),[px,py,pz]=origins[parent]??[0,0,0];
    b.position.set(x-px,y-py,z-pz);
    bones[parent]?.add(b);
    origins.push([x,y,z]);
    return bones.push(b)-1;
  }
  const pelvis=joint(-1,0,209,0),body=joint(pelvis,0,221,0);
  const head=joint(body,0,350,0),cape=joint(body,0,330,39);
  const left=joint(body,-66,310,0),right=joint(body,66,310,0);
  const elbows=[joint(left,-85,254,9),joint(right,85,254,9)];
  const guard=joint(elbows[0],-74,272,-64),banner=joint(elbows[1],105,272,-64);
  const bow=kind==='bow',bolt=kind==='crossbow';
  const nock=bow||bolt?joint(bow?guard:banner,bow?-74:105,272,-64):-1;
  const fly=joint(body,71,540,59),silkTip=joint(fly,148,530,83);
  const hem=joint(cape,0,175,92),plume=joint(head,0,429,0);
  const belt=joint(pelvis,94,202,24);
  const thighs=[joint(pelvis,-32,205,0),joint(pelvis,32,205,0)];
  const shins=thighs.map((j,i)=>joint(j,i?34:-34,117,-7));
  const ankles=shins.map((j,i)=>joint(j,i?34:-34,30,0));
  let bone=pelvis,standard=false;
  const pigment=new THREE.Color();
  function vertex([x,y,z]:Point,c:string,tone=1){
    pigment.set(c).multiplyScalar(tone);col.push(pigment.r,pigment.g,pigment.b);
    polish.push(c===mail?-1:c===steel||c===bright?1:c===iron?.55:c===gold||c===gilt||c===bronze?.68:.035);
    // Keep the fabric continuous at the waist and across the standard.
    const flex=bone===cape?Math.max(0,Math.min(1,(208-y)/118)):
      bone===fly?Math.max(0,Math.min(1,(x-176)/72)):0;
    if(bone===fly&&x<147){
      const ease=Math.max(0,(x-115)/32);
      joints.push(body,fly,0,0);weights.push(1-ease,ease,0,0);
    }else{
      joints.push(bone,bone===cape?hem:silkTip,0,0);weights.push(1-flex,flex,0,0);
    }
    return pos.push(standard?x-42:x,y,standard?z+123:z)/3-1;
  }
  function quad(a:number,b:number,c:number,d:number){
    faces.push(a,b,d,b,c,d);
    if(!fine)far.push(a,b,d,b,c,d);
  }
  function coarse(n:number){
    return n>=16 && n%4===0?4:n>=8 && n%2===0?2:1;
  }
  function join(a:number[],b:number[],round=false){
    const n=a.length;
    const band=(dst:number[],step:number)=>{
      for(let i=0;i<n;i+=step){
        const j=(i+step)%n;
        dst.push(a[i],b[i],a[j],b[i],b[j],a[j]);
      }
    };
    band(faces,1);
    if(!fine)band(far,round?coarse(n):1);
  }
  function cap(ring:number[],round=false,top=false){
    // Split the end normals from the outer wall so the bright edge of a
    // cuff cannot smear across the forearm.
    const indices=ring.map(i=>{
      const k=pos.length/3;
      pos.push(pos[i*3],pos[i*3+1],pos[i*3+2]);
      col.push(col[i*3],col[i*3+1],col[i*3+2]);
      polish.push(polish[i]);
      for(let j=0;j<4;j++){joints.push(joints[4*i+j]);weights.push(weights[4*i+j])}
      return k;
    });
    // Retain vertex zero when reversing a lid so reduced rings stay sealed.
    if(top)indices.push(...indices.splice(1).reverse());
    const fan=(dst:number[],step:number)=>{
      for(let i=step*2;i<indices.length;i+=step)dst.push(indices[0],indices[i-step],indices[i]);
    };
    fan(faces,1);
    if(!fine)fan(far,round?coarse(indices.length):1);
  }
  function loft(c:string,x:number,profile:Layer[],n=16){
    let prev:number[]=[];
    for(const [y,w,d,z=0] of profile){
      const ring:number[]=[];
      for(let i=0;i<n;i++){
        const angle=tau*i/n;
        ring.push(vertex([x+w*Math.sin(angle),y,z-d*Math.cos(angle)],c,prev.length?1:.56));
      }
      if(prev.length)join(prev,ring,true);else cap(ring,true);
      prev=ring;
    }
    cap(prev,true,true);
  }
  function gem(c:string,x:number,y:number,z:number,w:number,h=w,d=w,n=8){
    loft(c,x,[[y-h,w*.38,d*.38,z],[y,w,d,z],[y+h,w*.38,d*.38,z]],n);
  }
  function rod(c:string,a:Point,b:Point,r:number,end=r,n=10){
    const u=new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).normalize();
    const v=new THREE.Vector3(0,0,1);
    if(Math.abs(u.z)>.85)v.set(0,1,0);
    v.cross(u).normalize();
    const w=u.clone().cross(v),start:number[]=[],finish:number[]=[];
    for(let i=0;i<n;i++){
      const off=v.clone().multiplyScalar(Math.sin(tau*i/n)).addScaledVector(w,Math.cos(tau*i/n));
      start.push(vertex([a[0]+off.x*r,a[1]+off.y*r,a[2]+off.z*r],c));
      finish.push(vertex([b[0]+off.x*end,b[1]+off.y*end,b[2]+off.z*end],c));
    }
    join(start,finish,true);cap(start,true);cap(finish,true,true);
  }

  // The plates narrow into the joints, leaving dark mail and leather visible
  // between them. Proportions vary with the officer's build.
  const torso=compact?.9:heavy?1.04:.96;
  for(const [i,side] of [-1,1].entries()){
    const x=side*34;
    bone=thighs[i];
    rod(mail,[32*side,202,0],[x,121,-7],24,19,16);
    loft(iron,x,[[123,19,19,-7],[139,22,23,-6],[178,26,28,-2]],20);
    bone=shins[i];
    loft(iron,x,[[27,13,13],[61,18,19],[92,19,20,-4],[111,17,18,-6]],20);
    loft(steel,x,[[35,14,15],[49,15,17],[76,19,21,1],[92,19,21,-4],[102,18,19,-6]],20);
    gem(iron,x,117,-7,20,21,21,12);
    loft(steel,x,[[101,17,11,-18],[109,22,16,-17],[119,23,16,-17],[133,20,14,-15],[139,16,9,-16]],16);
    fine=true;
    rod(bright,[x,42,-16],[x,91,-25],.85,2.1,6);
    for(const y of [53,85]){
      loft(leather,x,[[y,20-(y===53?3:0),y===53?18:22,y===53?0:-3],[y+4,y===53?17:20,y===53?18:22,y===53?0:-3]],16);
      gem(bronze,x+16*side,y+2,-11,3,3,4,6);
    }
    for(const j of [-1,1])gem(gold,x+18*j,119,-27,2.4,2.4,2,6);
    rod(bright,[x,104,-31],[x,122,-34],1,1.6,6);
    fine=false;
    bone=ankles[i];
    loft(sole,x,[[1,17,35,-14],[4,19,37,-14],[7,19,37,-14]],20);
    loft(leather,x,[[7,19,37,-14],[13,18,36,-14],[17,17,32,-13],[22,16,25,-7],[31,15,18,-2],[43,15,16]],20);
    loft(hide,x,[[35,16,17],[43,17,17]],16);
    fine=true;
    for(let j=0;j<4;j++){
      const z=-38+8*j,y=15+2.7*j;
      loft(j===3?hide:iron,x,[[y-6,15,9,z],[y,16,9,z],[y+4,12,6,z]],12);
      rod(j===3?bronze:steel,[x-12,y+3,z-2],[x+12,y+3,z-2],1,1,6);
    }
    fine=false;

    // Articulated elbows, flared cuffs and overlapping shoulder lames.
    bone=side<0?left:right;
    const shoulder=64*side,elbow:Point=[85*side,254,9],wrist:Point=[side<0?-74:105,272,-64];
    rod(mail,[shoulder,311,0],elbow,20,15,16);
    gem(mail,side*56,303,0,19,20,24,12);
    gem(iron,...elbow,19,17,20,12);
    gem(steel,101*side,255,9,8,16,16,10);
    bone=elbows[i];
    rod(iron,elbow,wrist,18,12,16);
    const band=(t:number):Point=>[elbow[0]+(wrist[0]-elbow[0])*t,254+t*18,9-t*73];
    rod(steel,band(.22),band(.77),17.8,12.4,20);
    rod(gold,band(.69),band(.73),13.8,13.6,16);
    rod(iron,band(.78),band(.89),16,14,16);
    fine=true;
    for(let j=0;j<3;j++){
      const v=j*.13+.27;
      gem(gold,band(v)[0]+side*15.4,band(v)[1],band(v)[2],1.6,1.9,1.8,6);
    }
    fine=false;
    bone=side<0?guard:banner;
    gem(leather,...wrist,12,16,13,12);
    fine=true;
    for(let j=0;j<4;j++){
      const y=261+j*6.5;
      const x=wrist[0]+side*(3-Math.abs(1.5-j));
      rod(iron,[x+side*8,y,-65],[x+side*5,y,-75],4.2,4,8);
      rod(steel,[x+side*5,y,-75],[x-side*9,y,-74],4,3.5,8);
    }
    rod(hide,[wrist[0]-side*9,282,-66],[wrist[0]-side*7,272,-76],5,4.4,8);
    fine=false;
    bone=side<0?left:right;
    for(let j=0;j<4;j++){
      const y=274+11*j,a=shoulder+side*(13-j*4);
      const w=(heavy?26:compact?20:23)+(j===3?4:0);
      loft(j===3?steel:iron,a,[[y,w,29],[y+4,w+1,30],[y+14,w-1,28],[y+(j===3?23:18),w-7,20]],20);
      fine=true;
      loft(j===3?gold:steel,a,[[y,w+.4,30],[y+2,w+1,30.5]],20);
      for(const k of [-1,1])gem(j===3?gilt:bronze,a+side*w*.72,y+6,k*21,2,2,2,6);
      fine=false;
    }
    fine=true;
    // A turned lip and a dark leather strap over the shoulder seam.
    rod(leather,[side*66,326,-12],[side*83,318,-19],3.2,2.5,6);
    gem(gilt,side*75,323,-16,2,2,2,6);
    fine=false;
  }
  bone=pelvis;
  loft(mail,0,[[146,66,45],[172,61,43],[216,53,39]],24);
  loft(velvet,0,[[154,67,46],[172,63,45],[215,52,39]],24);
  loft(cloth,0,[[157,68,47],[181,61,43],[205,53,39]],24);
  loft(trim,0,[[158,68.5,48],[167,66,46]],24);
  loft(bronze,0,[[165,67,47],[167,66.5,46]],24);
  // Hanging tassets with staggered lower edges.
  for(const side of [-1,1]){
    for(let j=0;j<3;j++){
      const y=170+j*11,x=side*(29-j*1.5);
      loft(j===2?steel:iron,x,[[y,22,8,-40+j*2],[y+4,22,9,-40+j*2],[y+14,20,7,-39+j*2]],16);
      fine=true;
      for(const k of [-1,1])gem(bronze,x+15*k,y+5,-46+j*2,1.8,2,2,6);
      fine=false;
    }
  }
  // A worn, leather-covered scabbard hangs naturally beside the hip.
  rod(leather,[48,216,0],[94,196,26],8);
  bone=belt;
  rod(leather,[99,212,12],[144,29,176],10,6.5,12);
  rod(bronze,[141,41,166],[145,22,183],7,4,10);
  rod(gold,[99,211,12],[102,198,24],11,10,12);
  rod(leather,[93,219,5],[87,265,-29],6);
  rod(bronze,[99,192,-25],[97,244,41],4,4.5);
  gem(gold,87,265,-29,9,9,9);
  fine=true;
  for(let i=0;i<7;i++)rod(shade,[92-i*.73,223+i*5,2-i*3.7],[92.1-i*.73,224+i*5,1.4-i*3.7],6.5,6.5,8);
  rod(hide,[94,210,12],[141,27,177],2,1,6);
  fine=false;
  bone=body;
  loft(mail,0,[[201,52,38],[242,45,33],[302,56,41],[349,29,26]],24);
  loft(steel,0,[[220,49*torso,37],[232,47*torso,35],[249,51*torso,40,-2],
    [268,57*torso,45,-4],[285,61*torso,48,-5],[298,62*torso,47,-5],
    [315,58*torso,42,-2],[332,44,36],[337,36,31]],32);
  // The lower plackart underlaps the chest. Its rolled edge and ridge
  // catch the light at a different point from the breastplate.
  loft(iron,0,[[219,54,38],[231,50,37],[244,52,40,-2],[252,53,41,-2]],28);
  loft(steel,0,[[246,52.5,40.5,-2],[251,54,42,-2],[254,54,42,-2]],28);
  rod(bright,[0,250,-44],[0,287,-53],1.2,2.3,6);
  rod(bright,[0,287,-53],[0,320,-41],2.3,1,6);
  for(const side of [-1,1]){
    const x=side*39*torso;
    rod(leather,[side*53,327,-11],[x,312,-34],5.5,5.5,8);
    gem(bronze,x,313,-34,7.5,8,5,12);
    gem(trim,x,313,-38,4.5,5,3);
    fine=true;
    for(let j=0;j<4;j++)gem(gold,side*(10+j*8),251,-44+j*j*1.1,1.65,1.75,1.5,6);
    for(let j=0;j<2;j++){
      rod(iron,[x,313-j*4,-36],[side*22,300-j*4,-50],1.3,1.2,6);
      rod(bronze,[side*22,300-j*4,-50],[0,296-j*4,-54],1.1,1.1,6);
    }
    fine=false;
  }
  // A tooled baldric follows the cuirass from shoulder to belt.
  const strap:Point[]=[[-42,331,-28],[-39,314,-40],[-29,296,-53],[-18,282,-56],
    [-4,266,-53],[13,249,-45],[33,232,-34],[49,222,-20],[55,215,-3]];
  for(let i=1;i<strap.length;i++){
    const a=strap[i-1],b=strap[i];
    const point=([x,y,z]:Point,u:number):Point=>[x+u*4,y+u*3,z];
    quad(vertex(point(a,-1),shade),vertex(point(a,1),hide),vertex(point(b,1),hide),vertex(point(b,-1),leather));
    fine=true;
    for(const side of [-1,1])rod(leather,point(a,side),point(b,side),1.3,1.2,6);
    fine=false;
  }
  fine=true;
  for(const side of [-1,1]){
    rod(gold,[-23+4.5*side,288+3.5*side,-56],[-16+4.5*side,280+3.5*side,-57],1.2,1.2,6);
    rod(gold,[-24+3.5*side,281-4*side,-56],[-15+3.5*side,288-4*side,-57],1.2,1.2,6);
  }
  fine=false;
  gem(gold,0,294,-54,5,7,3,10);
  gem(trim,0,294,-57,3,4.5,1.7);
  loft(leather,0,[[204,55,40],[221,53,40]],24);
  for(const y of [205,219])loft(hide,0,[[y,55.2,40.6],[y+2,55.2,40.6]],24);
  for(const side of [-1,1]){
    rod(bronze,[11*side,206,-40],[11*side,220,-40],2.2);
    rod(gold,[-11,213+side*7,-40],[11,213+side*7,-40],2.2);
    fine=true;
    for(const v of [.4,.7,1,1.3])gem(bronze,55*side*Math.sin(v),213,-40*Math.cos(v),1.85,1.85,1.85,6);
    fine=false;
  }
  loft(mail,0,[[328,40,34],[343,30,27],[363,28,25]],24);
  for(let j=0;j<3;j++){
    const y=323+7*j,w=43-j*5,d=38-j*4;
    loft(j===2?steel:iron,0,[[y,w,d],[y+4,w-1,d-1],[y+10,w-6,d-5]],24);
  }

  // The pleated mantle fans out below the shoulders. The hem and both
  // edges follow its folds, so all three stay sewn on during a stride.
  bone=cape;
  function fold(i:number,v:number):Point{
    const u=i/16-1;
    return [u*(59+47*v),332-v*(267-18*u*u)+Math.cos(i*.82)*v*3,
      41+77*v*v+16*Math.sin(v*Math.PI)-25*u*u+Math.cos(i*1.48+v*u*2)*8*(v+.4)];
  }
  for(const [start,end] of [[0,.09],[.09,.22],[.22,.39],[.39,.58],[.58,.74],[.74,.86],[.86,.928],[.928,.942],[.942,.978],[.978,1]]){
    for(let i=0;i<32;i++){
      const c=i===0||i===31||start===.928?bronze:i===1||i===30||start===.942?trim:start===.978?velvet:cloth;
      quad(vertex(fold(i,start),c,.91),vertex(fold(i+1,start),c,start===0?.61:1.08),
        vertex(fold(i+1,end),c,1.02),vertex(fold(i,end),c,.83));
    }
  }
  // Embroidered chevrons follow the pleats across the upper back.
  fine=true;
  for(const row of [.175,.212]){
    for(let i=3;i<29;i++){
      const a=fold(i,row-.011*Math.abs(i-16)),b=fold(i+1,row-.011*Math.abs(i-15));
      rod(gold,[a[0],a[1],a[2]+2],[b[0],b[1],b[2]+2],1.4,1.4,4);
    }
  }
  fine=false;
  bone=head;
  // A fitted sallet. Separate shells let the visor cast a real shadow into
  // the sight. A rolled rim, brow ridge and articulated bevor frame the face.
  const skull=compact?.96:heavy?1.06:1;
  const brow=style==='captain'?0:heavy?4:2;
  loft(mail,0,[[344,26,25],[359,31,31],[389,31,32]],24);
  loft(iron,0,[[351,25,28,-4],[362,31,35,-6],[381,34*skull,38,-4],
    [397,34*skull,38,-2],[416,27*skull,32],[425,14,18]],28);
  loft(steel,0,[[348,23,24,-6],[352,28,29,-9],[357,31,33,-11],
    [369,34*skull,38,-10],[375,35*skull,40,-9],[380,35*skull,41,-9]],32);
  loft(black,0,[[378,35*skull,41,-7],[388,35*skull,41,-6]],28);
  loft(steel,0,[[387,36*skull,43,-7],[392,36*skull,43,-6],
    [399,35.5*skull,41,-4],[405,34*skull,39,-2],[412,30.6*skull,36],
    [419,25*skull,29],[425,16*skull,19],[428,8,11],[429,3,5]],32);
  loft(iron,0,[[386,36.5*skull,43.7,-7],[389,37*skull,44,-7]],32);
  loft(style==='captain'?iron:bronze,0,[[392,36.6*skull,43.8,-6],[394+brow*.6,36.4*skull,43.2,-6]],32);
  rod(steel,[0,367,-48],[0,389,-51],1.7,2,8);
  rod(bright,[0,390,-51],[0,408,-41],2.3,1.4,8);
  rod(bright,[0,408,-41],[0,423,-24],1.4,1.4,8);
  for(const side of [-1,1]){
    gem(bronze,side*35*skull,386,-1,4,6,6,10);
    fine=true;
    gem(gilt,side*38*skull,386,-1,2,3,3,8);
    for(let j=0;j<5;j++){
      const x=side*(7+4.5*j),z=-10-39*Math.sqrt(1-(x/(34.5*skull))**2);
      rod(black,[x,365+j*.55,z+1],[x,373+j*.42,z-1],.98,1.05,6);
    }
    for(let i=0;i<5;i++){
      const angle=.38+i*.44;
      gem(gold,side*36.4*skull*Math.sin(angle),393.5,-6-43.9*Math.cos(angle),1.3,1.3,1.3,6);
    }
    fine=false;
  }
  if(heavy){
    for(let j=-3;j<=3;j++){
      const y=429-j*j*1.05;
      rod(j%2?steel:iron,[0,y-3,j*9],[0,y+8,j*9],5,3.2,8);
    }
  }
  bone=plume;
  // Curved, tapering vanes with a pale quill and a dark underside.
  for(let i=0;i<feathers;i++){
    const x=(i-(feathers-1)*.5)*21;
    const dye=i===1?'#ab916a':trim;
    const spine=(t:number):Point=>[x*(1-Math.exp(-5*t)),
      429+(heavy?28:41)*Math.sin(t*3.7)-t*t*(26+Math.abs(x)*.42),100*t-5*Math.sin(t*Math.PI*2)];
    for(let j=0;j<16;j++){
      const t=j/16,u=(j+1)/16,a=spine(t),b=spine(u);
      fine=true;
      rod(i===1?gold:velvet,a,b,1.55-t,1.55-u,5);
      fine=false;
      for(const side of [-1,1]){
        const edge=(v:number):Point=>{
          const w=(1.4+Math.sin(v*Math.PI)**.76*12)*(1+.08*Math.sin(45*v));
          const [x,y,z]=spine(v);
          return [x+w*side,y-w*.42,z+w*.6];
        };
        quad(vertex(a,dye,.8),vertex(b,dye),vertex(edge(u),dye,.5),vertex(edge(t),dye,.62));
      }
    }
  }
  if(feathers)loft(bronze,0,[[423,10,11],[428,8,9],[434,6,7]],12);

  if(kind==='sword'){
    // Bowed heater with a projecting centre rib, gilt border and rivets.
    bone=guard;
    const rim:Point[]=[[-73,66,0],[-38,78,0],[0,84,0],[38,78,0],[73,66,0],
      [69,5,0],[55,-34,0],[32,-69,0],[0,-99,0],[-32,-69,0],[-55,-34,0],[-69,5,0]];
    function shield(x:number,y:number,depth=0):Point{
      return [-79+x*.93,257+y,-122-x*.31+Math.abs(x)*.32+depth];
    }
    function edge(scale:number,depth:number,c:string){
      return rim.map(([x,y])=>vertex(shield(x*scale,y*scale,depth),c));
    }
    const grip:Point=[-74,272,-64];
    for(const side of [-1,1]){
      const anchor=shield(side*38,11,12);
      rod(leather,anchor,grip,9,7);
      gem(bronze,...anchor,10,11,6);
    }
    const back=edge(1,14,leather),lip=edge(1,1,bronze);
    join(back,lip);cap(back);
    join(lip,edge(.94,-3,gilt));join(edge(.94,-3,gold),edge(.85,-2,gold));
    const field=edge(.85,0,trim),centre=vertex(shield(0,0),trim,.79);
    fine=true;
    const wire=edge(.804,-1.5,bronze);
    join(wire,edge(.78,-1.5,gold));
    fine=false;
    for(let i=0;i<field.length;i++){
      const next=field[(i+1)%field.length];
      faces.push(field[i],centre,next);far.push(field[i],centre,next);
    }
    fine=true;
    for(const [x,y] of rim)gem(gilt,...shield(x*.915,y*.915,-3),3.1,3.1,3.1,5);
    fine=false;
    // Split the painted device along the shield's bend so it cannot
    // disappear into either panel when viewed obliquely.
    for(const line of emblem){
      const shape:THREE.Vector2[]=[];
      for(let i=0;i<line.length;i+=2)shape.push(new THREE.Vector2(line[i]*1.23,-line[i+1]*1.28));
      if(shape.length<4)continue;
      for(const tri of THREE.ShapeUtils.triangulateShape(shape,[]))for(const side of [-1,1]){
        const polygon:number[]=[];
        const point=(x:number,y:number)=>polygon.push(vertex(shield(x,y,-2),gold,.88+.18*side));
        for(let i=0;i<3;i++){
          const a=shape[tri[i]],b=shape[tri[(i+1)%3]];
          if(a.x*side>=0)point(a.x,a.y);
          if(a.x*b.x<0)point(0,(b.y*a.x-a.y*b.x)/(a.x-b.x));
        }
        for(let i=2;i<polygon.length;i++){
          faces.push(polygon[0],polygon[i-1],polygon[i]);
          far.push(polygon[0],polygon[i-1],polygon[i]);
        }
      }
    }
    for(const line of emblem)for(let j=2;j<line.length;j+=2){
      const a=shield(line[j-2]*1.23,-line[j-1]*1.28,-4),b=shield(line[j]*1.23,-line[j+1]*1.28,-4);
      const x=line[j-2],u=line[j];
      if(x*u<0){
        const mid=shield(0,-1.28*(line[j+1]*x-line[j-1]*u)/(x-u),-4);
        rod(gilt,a,mid,1.9,1.9,5);rod(gilt,mid,b,1.9,1.9,5);
      }else rod(gilt,a,b,1.9,1.9,5);
    }
  }

  // Bind the matching weapon into the same skin and draw as the body.
  // Fine bevels on the first-person metalwork aren't needed on this scale.
  bone=bow?guard:banner;
  const equip=(part:THREE.BufferGeometry,string=false)=>{
    const [x,y,z]=origins[bone],start=pos.length/3;
    const paint=part.getAttribute('color'),surface=part.getAttribute('polish');
    const vertices=part.getAttribute('position');
    for(let i=0;i<vertices.count;i++){
      pos.push(x+vertices.getX(i)*.32,y+vertices.getY(i)*.32,z+vertices.getZ(i)*.32);
      col.push(paint.getX(i),paint.getY(i),paint.getZ(i));
      polish.push(surface.getX(i));
      const centre=string&&Math.abs(bow?vertices.getY(i):vertices.getX(i))<100;
      joints.push(centre?nock:bone,0,0,0);weights.push(1,0,0,0);
    }
    for(const index of part.index!.array){
      faces.push(start+index);far.push(start+index);
    }
    part.dispose();
  };
  equip(armament(kind,style,rank,true));
  if(bow||bolt)equip(tendon(bolt),true);

  // Lash the command standard to the back harness so the hand is free
  // to strike, keeping the flag visible when viewed from high above.
  standard=true;
  bone=body;
  rod(leather,[103,206,-64],[115,605,-64],4.5,4,14);
  for(const y of [504,538,576])rod(hide,[112,y,-64],[116,y,-64],6,6,8);
  fine=true;
  for(const y of [214,243,295,493,590])gem(bronze,96+y*.031,y,-64,6,7,6);
  fine=false;
  loft(bronze,115,[[598,4,4,-64],[604,6,6,-64],[610,8,8,-64],[619,4,4,-64],[623,1,1,-64]],12);
  // Woven heraldry follows the actual folds and weights of the standard.
  // Warp the existing seam lines to outline the lozenge without adding any
  // faces at either distance. The hoist and the fork keep their silhouettes.
  bone=fly;
  function silk(i:number,v:number,c:string){
    const mid=1-Math.abs(2*v-1);
    const offset=i-6,weight=Math.max(0,1-Math.abs(offset)/6);
    const t=(i+offset*weight*(mid-.48)*2)/18;
    const notch=Math.max(0,2*t-1)*mid*cut;
    const ripple=t*8+v*.4;
    const satin=.8+.18*Math.cos(ripple)+.11*(1-v);
    return vertex([113+155*t-notch,583-84*v-20*t+6*Math.sin(t*6),
      -64+t*49+16*Math.sin(ripple)*Math.min(1,t*4)],c,satin);
  }
  for(const [a,b] of [[0,.04],[.04,.22],[.22,.44],[.44,.51],[.51,.73],[.73,.96],[.96,1]]){
    for(let i=0;i<18;i++){
      const inlay=i>=4&&i<8;
      const rim=i===4||i===7||a<.22||b>.73;
      const c=a===0||b===1?gold:i===0||i===17?bronze:
        inlay?(rim?gilt:a===.44?gold:velvet):
        a===.44?gold:a>.44?trim:cloth;
      quad(silk(i,a,c),silk(i+1,a,c),silk(i+1,b,c),silk(i,b,c));
    }
  }

  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setAttribute('polish',new THREE.Float32BufferAttribute(polish,1));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  geo.setIndex(faces.concat(far));
  geo.setDrawRange(0,faces.length);
  const model=new THREE.SkinnedMesh(geo,material);
  model.name='Marshal of '+k.name;
  model.add(bones[pelvis]);model.bind(new THREE.Skeleton(bones));
  model.scale.setScalar(.001);
  model.castShadow=model.receiveShadow=true;
  model.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,309,0),620);
  const closeCount=faces.length,farCount=far.length;
  pos.length=col.length=polish.length=joints.length=weights.length=faces.length=far.length=0;
  return {model,cloth:k.color,style,kind,rank,pose(p:MarshalPose,close:boolean,contacts?:GroundContacts,draw=0){
    geo.setDrawRange(close?0:closeCount,close?closeCount:farCount);
    const {step,walk,breath,gust,phase,action}=p;
    const {strike,follow,returnArm,windup,flinch,raise}=action;
    const load=strike+.39*follow-.36*windup;
    model.position.set(p.x,p.height+.001,p.y);
    model.rotation.y=-p.yaw;
    // Solve the stride on the level first, then sample under each ankle.
    // Lower the pelvis only when a downhill landing is beyond full reach.
    const legs=[plantedLeg(-1,p.stride,walk,p.hip,p.stance),plantedLeg(1,p.stride,walk,p.hip,p.stance)];
    const rise=[0,0];
    let settle=0;
    if(contacts)for(let i=0;i<2;i++){
      const {z,lift}=legs[i];
      const delta=contacts.rise(p,i?34:-34,z);
      // A swinging boot clears ridges without chasing hollows or cliff edges.
      rise[i]=THREE.MathUtils.clamp(delta,-55,55)*(delta<0?1-lift:1);
      const reach=Math.sqrt(legReach*legReach-z*z);
      settle=Math.min(settle,reach-(p.hip-34-48*lift)+rise[i]);
    }
    bones[pelvis].position.set(6*step,p.hip+settle,0);
    contacts?.add(p,0,.005,.31,.34,.38);
    for(let i=0;i<2;i++){
      const leg=rise[i]===settle?legs[i]:plantedLeg(i?1:-1,p.stride,walk,p.hip+settle-rise[i],p.stance);
      // Transfer weight at the pelvis without dragging the planted boot.
      bones[thighs[i]].position.x=(i?32:-32)-6*step;
      contacts?.add(p,(i?34:-34)*.001,(leg.z-14)*.001,.095,.143,.62-.46*leg.lift);
      bones[thighs[i]].rotation.x=leg.thigh;
      bones[shins[i]].rotation.x=leg.knee;
      bones[ankles[i]].rotation.x=leg.ankle;
    }
    // The shoulder leads the motion. The head stays on the target while
    // the mantle, crest and belt follow with progressively longer delays.
    const reverse=p.form==='risingCut'||p.form==='backhand';
    const twist=.14*step+(.38*load-.24*windup+.16*follow)*(reverse?-.65:1)-.17*flinch;
    bones[body].rotation.set(-.14*walk+.21*flinch-.32*load+.07*raise,
      twist,.018*breath+.04*step-.13*windup+.11*follow-.11*raise);
    bones[head].rotation.set(.07*walk+.17*load-.14*flinch+.041*breath+.08*raise,
      -.79*twist+.115*Math.sin(phase*1.56)*(1-walk),-.039*step);
    bones[plume].rotation.set(.092*gust-.16*step+.14*follow,.04*breath,.09*gust);
    bones[belt].rotation.set(.12*step+.13*follow,.11*step,.07*breath);
    bones[cape].rotation.set(-.28*walk-.063*gust-.13*load-.21*flinch,
      .11*gust-.29*twist,.064*breath+.13*step);
    bones[hem].rotation.set(.11*gust-.15*walk-.22*follow,.17*breath,.105*gust);
    // Counter-rotate at the wrists so the planted standard stays upright
    // when walking. Lead with the shield while loading the opposite arm.
    const cover=.39*action.guard+.43*windup+.23*flinch;
    const shoulderL=.27*step+cover-.18*follow;
    bones[left].rotation.set(shoulderL,-.09*load,.08*step-.29*strike);
    bones[elbows[0]].rotation.x=-.61*shoulderL+.1*cover;
    bones[guard].rotation.set(-.46*shoulderL+.14*load,.19*windup-.3*strike,.11*step);
    const shoulderR=-.27*step+.96*strike+.36*follow-.34*windup+2.38*raise;
    const elbowR=-.91*strike-.45*follow+.34*windup-1.03*raise;
    bones[right].rotation.set(shoulderR,.25*follow-.1*windup,.12*step+.46*windup+.13*raise);
    bones[elbows[1]].rotation.x=elbowR;
    bones[banner].rotation.set(-shoulderR-elbowR+.12*walk-.83*strike-.43*follow+
      .39*windup+.18*returnArm-.62*raise,.14*follow+.63*raise,-.095-.035*breath-.35*windup+.41*follow+.34*raise);
    if(kind==='sword')bones[banner].rotation.z-=.22;
    if(kind==='spear'){
      bones[banner].rotation.x-=.78;
      bones[banner].rotation.z-=.37;
    }
    // Carry the same line of attack on a general seen by another player.
    // Lead with the shoulder and keep the point on line through extension.
    if(reverse){
      bones[right].rotation.y+=.55*(windup-follow);
      bones[banner].rotation.z+=.81*(windup-follow);
      bones[right].rotation.x+=(p.form==='backhand'?.36:-.26)*(windup-follow);
    }else if(p.form==='point'){
      bones[banner].rotation.x-=1.23*windup+.63*strike+.52*follow;
      bones[elbows[1]].rotation.x+=.29*strike;
    }else if(kind==='spear'){
      const high=p.form==='highThrust'?1:p.form==='lowLunge'?-1:0;
      bones[right].rotation.x+=high*(.47*windup+.31*strike+.18*follow);
      bones[banner].rotation.x-=high*(.69*windup+.59*strike+.29*follow);
    }else if(p.form==='hewingCut'||p.form==='risingHook'){
      bones[banner].rotation.z+=.61*(follow-windup);
      bones[right].rotation.y+=.26*(follow-windup);
      if(p.form==='risingHook')bones[right].rotation.x+=.54*(follow-windup);
    }
    if(bolt){
      bones[nock].position.z=79*(p.tension??Math.min(1,draw/.68));
      bones[right].rotation.x+=.38*draw+(p.lift??0);
      bones[right].rotation.y+=.37*draw;
      bones[elbows[1]].rotation.x+=.17*draw;
      bones[banner].rotation.set(-shoulderR-elbowR+.05*walk+.2*strike-.55*draw,.36*(1-draw),-.14*(1-draw)+(p.bank??0));
    }
    if(bow){
      bones[nock].position.z=95*(p.tension??draw);
      bones[guard].rotation.z+=.21+(p.bank??0);
      bones[guard].rotation.x-=.08+.88*draw;
      bones[left].rotation.x+=.88*draw+(p.lift??0);
      bones[left].rotation.y-=.42*draw;
      bones[guard].rotation.y+=.42*draw;
      bones[elbows[1]].rotation.set(elbowR+.37*draw,1.32*draw,-.9*draw);
      bones[right].rotation.x+=.94*draw;
    }
    bones[fly].rotation.set(.08*gust,.23*gust-.35*walk-.38*follow,.056*breath);
    bones[silkTip].rotation.set(.14*gust,.38*Math.sin(phase*4.1-1.2)+.14*step,.11*gust);
  }};
}

// One draw for all visible officers, including software rendering where
// directional shadows can be disabled. The two underfoot shadows follow the
// ankle solve and fade as the boot leaves the ground.
class GroundContacts {
  private geometry=new THREE.BufferGeometry();
  private surface=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 disk;
      varying vec3 vDisk;
      void main(){
        vDisk=disk;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec3 vDisk;
      void main(){
        float edge=max(0.,1.-dot(vDisk.xy,vDisk.xy));
        gl_FragColor=vec4(.012,.008,.005,vDisk.z*edge*edge);
        #include <colorspace_fragment>
      }
    `,
  });
  readonly mesh=new THREE.Mesh(this.geometry,this.surface);
  private count=0;
  constructor(private sample:FootHeight){
    this.mesh.name='Ground contact beneath commanders';
    this.mesh.frustumCulled=false;
  }
  reset(leaders:number){
    this.count=0;
    this.mesh.visible=false;
    // A centre vertex keeps the shadow attached on convex ground.
    const corners=leaders*3*5;
    if((this.geometry.getAttribute('position')?.count??0)>=corners)return;
    this.geometry.dispose();
    const indices:number[]=[];
    for(let i=0;i<corners;i+=5)indices.push(i,i+2,i+4, i+2,i+3,i+4, i+3,i+1,i+4, i+1,i,i+4);
    this.geometry.setIndex(indices);
    for(const key of ['position','disk']){
      const attribute=new THREE.BufferAttribute(new Float32Array(corners*3),3);
      this.geometry.setAttribute(key,attribute.setUsage(THREE.DynamicDrawUsage));
    }
  }
  rise(p:MarshalPose,x:number,z:number){
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
    return (this.sample(p.x+(x*c-z*s)*.001,p.y+(x*s+z*c)*.001)-p.height)*1000;
  }
  add(p:MarshalPose,cx:number,cz:number,w:number,d:number,alpha:number){
    const pos=this.geometry.getAttribute('position'),disk=this.geometry.getAttribute('disk');
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
    for(let i=0;i<5;i++){
      const u=i===4?0:(i&1)?1:-1,v=i===4?0:(i&2)?1:-1;
      const x=cx+u*w*.5,z=cz+v*d*.5;
      const wx=p.x+x*c-z*s,wz=p.y+x*s+z*c;
      pos.setXYZ(this.count,wx,this.sample(wx,wz)+.006,wz);
      disk.setXYZ(this.count++,u,v,alpha);
    }
  }
  finish(){
    this.geometry.setDrawRange(0,this.count/5*12);
    this.geometry.getAttribute('position').needsUpdate=true;
    this.geometry.getAttribute('disk').needsUpdate=true;
    this.mesh.visible=this.count>0;
  }
  dispose(){this.mesh.removeFromParent();this.geometry.dispose();this.surface.dispose()}
}

export class GeneralModels {
  private contacts:GroundContacts;
  private finish=finishes(true);
  private missiles=new Map<number,THREE.Mesh>();
  private shafts=[shaft(false),shaft(true)];
  private models=new Map<number,ReturnType<typeof marshal>>();
  constructor(private scene:THREE.Scene,private footHeight:FootHeight){
    this.contacts=new GroundContacts(footHeight);
  }
  hide(){
    this.contacts.mesh.visible=false;
    for(const mesh of this.missiles.values())mesh.visible=false;
    for(const {model} of this.models.values())model.visible=false;
  }
  draw(s:State,visible:(s:State,x:number,y:number)=>boolean,povOwner:number,night=0){
    // Retain colour in the folds of the mantle and put a cool reflection
    // on the plates without lifting the surrounding trees and ground.
    this.finish.material.color.setScalar(1+night*.62);
    this.finish.material.emissive.setRGB(.022*night,.032*night,.049*night);
    this.hide();
    const leaders=generals(s);
    this.contacts.reset(leaders.length);
    for(let id=0;id<leaders.length;id++){
      const h=leaders[id],p=generalPose(s,h,id,visible);
      const shot=missilePosition(s,id,visible);
      if(shot&&(id!==povOwner||shot.age>=stringTime(shot.bolt))){
        const {x,z,dx,dz,r,t,bolt}=shot;
        let mesh=this.missiles.get(id);
        if(!mesh){
          mesh=new THREE.Mesh(this.shafts[0],this.finish.material);
          mesh.name='General projectile '+id;
          this.missiles.set(id,mesh);this.scene.add(mesh);
        }
        const arc=bolt?.15:.33;
        mesh.geometry=this.shafts[Number(bolt)];
        mesh.visible=true;
        mesh.scale.setScalar(.00052);
        const tail=Math.min(r,bolt?.188:.256);
        mesh.position.set(x-dx*tail,this.footHeight(x,z)+.296+arc*t*(1-t),z-dz*tail);
        mesh.rotation.set(arc*(1-2*t)/shot.reach,-shot.yaw,8*t,'YXZ');
      }
      if(!p||id===povOwner)continue;
      const k=s.kingdoms[id];
      let actor=this.models.get(id);
      const equipment=weapon(h),rank=level(h);
      if(!actor||actor.cloth!==k.color||actor.style!==p.style||actor.kind!==equipment||actor.rank!==rank){
        if(actor)this.remove(actor.model);
        actor=marshal(k,this.finish.material,p.style,equipment,rank);
        this.models.set(id,actor);this.scene.add(actor.model);
      }
      p.height=this.footHeight(p.x,p.y);
      const eye=leaders[povOwner];
      const close=eye?Math.hypot(eye.x-p.x,eye.y-p.y)<3.2:density()>=148;
      actor.pose(p,close,this.contacts,p.draw);
      actor.model.visible=true;
    }
    if(!this.contacts.mesh.parent)this.scene.add(this.contacts.mesh);
    this.contacts.finish();
  }
  private remove(model:THREE.SkinnedMesh){
    this.scene.remove(model);model.skeleton.dispose();model.geometry.dispose();
  }
  dispose(){
    for(const {model} of this.models.values())this.remove(model);
    this.contacts.dispose();
    for(const mesh of this.missiles.values())mesh.removeFromParent();
    this.missiles.clear();
    for(const geo of this.shafts)geo.dispose();
    this.models.clear();this.finish.material.dispose();this.finish.tile.dispose();
  }
}
