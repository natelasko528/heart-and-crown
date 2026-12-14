import * as THREE from 'three';
import { devices, generalPose } from '../general-markers';
import { generals } from '../sim/generals';
import type { Kingdom, State } from '../sim/sim';
import { altitude } from './ground';

type Point=[number,number,number];
type Layer=[number,number,number,number?];
const gold='#e6ad42', gilt='#ffda79', bronze='#a05d24', leather='#58341f';
const iron='#475467', steel='#98acbf', bright='#cad8db', shade='#20202c', black='#100f14';
const tau=Math.PI*2;

// A single repeating tile stores brushed steel, woven wool and the polish
// mask in separate channels. Mips smooth out the threads at map distances.
export function finishes(){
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
      pixels[i+3]=255;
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
    vertexColors:true,side:THREE.DoubleSide,flatShading:true,specular:0x88837c,shininess:27,
  });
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
        vec3 detail=texture2D(surface,uv/92.).rgb;
        diffuseColor.rgb*=mix(.29+.92*detail.g,.08+1.07*detail.r,finish.w);
        specularStrength*=finish.w*detail.b;
      `);
  };
  return {material,tile};
}

// One vertex-painted, articulated mesh per marshal, including the standard.
// Local coordinates are thousandths of a tile, looking along negative Z.
function marshal(k:Kingdom,material:THREE.MeshPhongMaterial){
  const house=k.id===0?'royal':k.personality;
  const cloth=k.color, velvet='#'+new THREE.Color(cloth).multiplyScalar(.38).getHexString();
  const pos:number[]=[],col:number[]=[],faces:number[]=[],joints:number[]=[],weights:number[]=[],polish:number[]=[];
  const bones:THREE.Bone[]=[],origins:Point[]=[];
  function joint(parent:number,x:number,y:number,z:number){
    const b=new THREE.Bone(),[px,py,pz]=origins[parent]??[0,0,0];
    b.position.set(x-px,y-py,z-pz);
    bones[parent]?.add(b);
    origins.push([x,y,z]);
    return bones.push(b)-1;
  }
  const pelvis=joint(-1,0,209,0),body=joint(pelvis,0,221,0);
  const head=joint(body,0,348,0),cape=joint(body,0,330,39);
  const left=joint(body,-66,310,0),right=joint(body,66,310,0);
  const banner=joint(right,105,272,-64),fly=joint(banner,112,540,-64);
  const thighs=[joint(pelvis,-32,205,0),joint(pelvis,32,205,0)];
  const shins=thighs.map((j,i)=>joint(j,i?34:-34,117,-7));
  let bone=pelvis;
  const pigment=new THREE.Color();
  function vertex([x,y,z]:Point,c:string,tone=1){
    pigment.set(c).multiplyScalar(tone);col.push(pigment.r,pigment.g,pigment.b);
    polish.push(c===steel||c===bright?1:c===iron?.55:c===gold||c===gilt||c===bronze?.68:.035);
    joints.push(bone,0,0,0);weights.push(1,0,0,0);
    return pos.push(x,y,z)/3-1;
  }
  function quad(a:number,b:number,c:number,d:number){
    faces.push(a,b,d,b,c,d);
  }
  function join(a:number[],b:number[]){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      quad(a[i],b[i],b[j],a[j]);
    }
  }
  function cap(ring:number[]){
    for(let i=2;i<ring.length;i++)faces.push(ring[0],ring[i-1],ring[i]);
  }
  function loft(c:string,x:number,profile:Layer[],n=10){
    let prev:number[]=[];
    for(const [y,w,d,z=0] of profile){
      const ring:number[]=[];
      for(let i=0;i<n;i++){
        const angle=tau*i/n;
        ring.push(vertex([x+w*Math.sin(angle),y,z-d*Math.cos(angle)],c,prev.length?1:.62));
      }
      if(prev.length)join(prev,ring);else cap([...ring].reverse());
      prev=ring;
    }
    cap(prev);
  }
  function gem(c:string,x:number,y:number,z:number,w:number,h=w,d=w,n=7){
    loft(c,x,[[y-h,w*.38,d*.38,z],[y,w,d,z],[y+h,w*.38,d*.38,z]],n);
  }
  function rod(c:string,a:Point,b:Point,r:number,end=r,n=7){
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
    join(start,finish);cap(start);cap(finish.reverse());
  }

  for(const [i,side] of [-1,1].entries()){
    const x=side*34,z=side*7;
    bone=thighs[i];
    rod(iron,[32*side,202,0],[x,115,-7],27,21,9);
    bone=shins[i];
    loft(steel,x,[[30,16,15,z],[72,21,20,0],[106,19,19,-6]]);
    loft(leather,x,[[1,23,39,z-14],[13,24,40,z-15],[21,20,31,z-11],[43,17,17,z]]);
    loft(gold,x,[[39,18,18,z],[44,19,19,z]]);
    gem(iron,x,117,-7,24,26,23);
    gem(bright,x,118,-22,22,21,15,8);
    gem(gold,x,119,-37,5);
    // Articulated vambraces and overlapping shoulder lames.
    bone=side<0?left:right;
    const shoulder=67*side,elbow:Point=[85*side,254,9],wrist:Point=[side<0?-74:105,272,-64];
    rod(iron,[shoulder,311,0],elbow,22,18);
    gem(steel,...elbow,23,20,23);
    rod(steel,elbow,wrist,21,14);
    rod(gold,wrist,[wrist[0]-side*3,270,-51],17,16);
    gem(iron,...wrist,17,21,17);
    for(let j=0;j<3;j++){
      const y=277+13*j,a=shoulder+side*(12-j*5);
      loft(j===2?bright:steel,a,[[y,29,36],[y+11,26,33],[y+22,17,22]]);
      loft(gold,a,[[y,30,37],[y+4,30,37]]);
    }
  }
  bone=pelvis;
  loft(velvet,0,[[146,74,55],[193,61,48],[221,53,40]],12);
  loft(cloth,0,[[151,75,56],[205,57,45]],12);
  loft(gold,0,[[153,76,57],[158,74,56]],12);
  // The marshal's sheathed court sword swings with the belt.
  rod(leather,[57,216,0],[94,196,26],10);
  rod(velvet,[99,212,12],[144,29,176],13,9,8);
  rod(bronze,[141,41,166],[145,22,183],10,5);
  rod(gold,[99,211,12],[102,198,24],14);
  rod(leather,[93,219,5],[87,265,-29],7);
  rod(gilt,[99,192,-25],[97,244,41],5,6);
  gem(gold,87,265,-29,11,11,11);
  bone=body;
  loft(iron,0,[[199,61,47],[234,51,38],[305,66,49],[348,38,34]],12);
  loft(steel,0,[[229,54,42],[256,62,49,-4],[298,74,58,-5],[321,67,48],[337,42,38]],12);
  // Raised central ridge and two channels worked into the breastplate.
  for(const side of [-1,1]){
    rod(bright,[side*6,251,-53],[side*30,299,-56],3,5,5);
    rod(gold,[side*30,299,-56],[side*43,316,-44],4);
    gem(gilt,side*43,318,-44,10,10,6);
    gem(cloth,side*43,318,-50,5,5,3);
  }
  rod(gold,[0,243,-50],[0,298,-63],2,4);
  gem(gold,0,301,-63,10,13,5,6);
  gem(cloth,0,301,-68,6,8,3,6);
  loft(leather,0,[[207,61,48],[225,58,46]],12);
  rod(gilt,[-12,216,-48],[12,216,-48],9,9,6);
  for(const y of [329,338,347])loft(y===347?gilt:iron,0,[[y,53-(y-329)*.6,43],[y+7,43,39]],12);

  // The pleated mantle fans out below the shoulders. The hem and both
  // edges follow its folds, so all three stay sewn on during a stride.
  bone=cape;
  function fold(i:number,v:number):Point{
    const u=i/8-1;
    return [u*(69+48*v),337-v*(281-18*u*u)+Math.cos(i*1.57)*v*3,
      52+79*v*v+14*Math.sin(v*Math.PI)-31*u*u+(i%2?-7:7)*(v+.25)];
  }
  for(const [start,end] of [[0,.22],[.22,.58],[.58,.928],[.928,.953],[.953,1]]){
    for(let i=0;i<16;i++){
      const c=i===0||i===15||start===.928?gold:i%4===1?velvet:cloth;
      quad(vertex(fold(i,start),c,.91),vertex(fold(i+1,start),c,start===0?.61:1.08),
        vertex(fold(i+1,end),c,1.02),vertex(fold(i,end),c,.83));
    }
  }
  // Embroidered chevrons follow the pleats across the upper back.
  for(const row of [.19,.24]){
    for(let i=2;i<14;i++){
      const a=fold(i,row-.022*Math.abs(i-8)),b=fold(i+1,row-.022*Math.abs(i-7));
      rod(gold,[a[0],a[1],a[2]+2],[b[0],b[1],b[2]+2],2.7,2.7,4);
    }
  }
  bone=head;
  // Sallet with a recessed sight, a turned lower rim and a ridged crown.
  loft(iron,0,[[347,35,34,-3],[361,42,44,-6],[394,46,52,-3],[416,41,46]],14);
  loft(steel,0,[[349,34,36,-4],[360,43,48,-8],[381,47,54,-9],[386,46,49,-6]],14);
  loft(black,0,[[385,47,52,-8],[399,47,53,-7]],14);
  loft(bright,0,[[396,51,59,-4],[411,49,55],[427,40,46],[441,22,27],[445,9,13]],14);
  loft(gold,0,[[398,52,60,-4],[405,52,59,-2]],14);
  rod(gilt,[0,373,-63],[0,405,-65],4,6,6);
  rod(gold,[0,406,-62],[0,433,-34],5);
  rod(gold,[0,433,-34],[0,446,1],5);
  for(const side of [-1,1]){
    gem(gold,46*side,391,0,7,11,10);
    for(let j=0;j<3;j++)gem(shade,(12+j*7)*side,369+j*2,-59+j*2.5,2.2,4,2.3,5);
  }
  // A swept plume, paired plumes, or a high white fan distinguish courts.
  const feathers=house==='merchant'?3:house==='expansionist'?2:1;
  for(let i=0;i<feathers;i++){
    const x=(i-(feathers-1)*.5)*27,y=house==='warlord'?466:484-Math.abs(x)*.5;
    const dye=house==='merchant'&&i!==1?'#fff1d0':i===1?gilt:cloth;
    rod(dye,[0,440,0],[x,y,24],7,16);
    rod(dye,[x,y,24],[x,y-5,69],16,21);
    rod(dye,[x,y-5,69],[x,y-32,103],21,12);
    rod(dye,[x,y-32,103],[x,y-72,106],12,2);
  }
  gem(gold,0,444,0,13,12,13);

  // Bowed heater with a projecting centre rib, gilt border and rivets.
  bone=left;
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
  const field=edge(.85,0,cloth),centre=vertex(shield(0,0),cloth);
  for(let i=0;i<field.length;i++)faces.push(field[i],centre,field[(i+1)%field.length]);
  for(const [x,y] of rim)gem(gilt,...shield(x*.915,y*.915,-3),3.1,3.1,3.1,5);
  for(const line of devices[house])for(let j=2;j<line.length;j+=2){
    const a=shield(line[j-2]*1.23,-line[j-1]*1.28,-4),b=shield(line[j]*1.23,-line[j+1]*1.28,-4);
    const x=line[j-2],u=line[j];
    if(x*u<0){
      const mid=shield(0,-1.28*(line[j+1]*x-line[j-1]*u)/(x-u),-4);
      rod(gilt,a,mid,4,4,5);rod(gilt,mid,b,4,4,5);
    }else rod(gilt,a,b,4,4,5);
  }
  gem(gold,...shield(0,4,-6),12,12,7,8);
  gem(gilt,...shield(0,4,-12),6,6,3,8);

  bone=banner;
  rod(leather,[98,65,-64],[115,605,-64],6,5,8);
  for(const y of [68,243,295,493,590])gem(gold,96+y*.031,y,-64,8,9,8);
  gem(gilt,115,611,-64,12,16,12,8);
  // Cross-cut silk. Only the free edge turns, keeping it on the staff.
  bone=fly;
  function silk(i:number,v:number):Point{
    const t=i/8,tail=house==='merchant'?0:house==='warlord'?-36:33;
    const cut=Math.max(0,2*t-1)*(1-Math.abs(2*v-1))*tail;
    return [115+155*t-cut,583-84*v-20*t+6*Math.sin(t*6),-64+t*49+12*Math.sin(t*8)];
  }
  for(const [a,b] of [[0,.078],[.078,.44],[.44,.56],[.56,.92],[.92,1]]){
    for(let i=0;i<8;i++){
      const c=a===0||b===1||i===0?gold:a===.44&&i<6?gilt:cloth;
      quad(vertex(silk(i,a),c),vertex(silk(i+1,a),c),vertex(silk(i+1,b),c),vertex(silk(i,b),c));
    }
  }

  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setAttribute('polish',new THREE.Float32BufferAttribute(polish,1));
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  geo.setIndex(faces);geo.computeVertexNormals();
  const model=new THREE.SkinnedMesh(geo,material);
  model.name='Marshal of '+k.name;
  model.add(bones[pelvis]);model.bind(new THREE.Skeleton(bones));
  model.scale.setScalar(.001);
  model.castShadow=model.receiveShadow=true;
  model.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,309,0),476);
  return {model,cloth,house,pose(p:NonNullable<ReturnType<typeof generalPose>>,rally:boolean){
    const step=p.speed*Math.sin(p.stride),breath=Math.sin(2.45*p.phase);
    const pulse=Math.sin(p.phase*4.1),raise=rally?.29:0;
    model.position.set(p.x,p.height+.005,p.y);model.rotation.y=-p.yaw;
    bones[pelvis].position.y=209-19*step*step+1.5*breath;
    for(let i=0;i<2;i++){
      const side=i?1:-1,lift=p.speed*Math.max(0,side*Math.cos(p.stride));
      bones[thighs[i]].rotation.x=.46*side*step+.48*lift;
      bones[shins[i]].rotation.x=-.92*lift;
    }
    bones[body].rotation.set(-.072*p.speed+.18*p.flinch-.13*p.strike,.087*step-.22*p.strike,.016*breath);
    bones[head].rotation.set(.035*breath,.098*Math.sin(1.61*p.phase),0);
    bones[cape].rotation.set(-.28*p.speed-.045*pulse,.097*Math.sin(p.phase*3),.049*breath);
    bones[left].rotation.x=.17*step+.39*p.strike+.17*p.flinch;
    bones[right].rotation.x=-.14*step+raise;
    bones[banner].rotation.set(.1*step-raise,0,-.045-.026*breath);
    bones[fly].rotation.y=.16*pulse-.17*p.speed;
  }};
}

export class GeneralModels {
  private finish=finishes();
  private models=new Map<number,ReturnType<typeof marshal>>();
  constructor(private scene:THREE.Scene){}
  hide(){
    for(const {model} of this.models.values())model.visible=false;
  }
  draw(s:State,visible:(s:State,x:number,y:number)=>boolean,povOwner:number){
    this.hide();
    const leaders=generals(s);
    for(let id=0;id<leaders.length;id++){
      const h=leaders[id],p=generalPose(s,h,id,visible);
      if(!p||id===povOwner)continue;
      const k=s.kingdoms[id];
      let actor=this.models.get(id);
      if(!actor||actor.cloth!==k.color||actor.house!==(id===0?'royal':k.personality)){
        if(actor)this.remove(actor.model);
        actor=marshal(k,this.finish.material);
        this.models.set(id,actor);this.scene.add(actor.model);
      }
      p.height=Math.max(0,altitude(s,p.x,p.y));
      actor.pose(p,h.rallyUntil>s.time);
      actor.model.visible=true;
    }
  }
  private remove(model:THREE.SkinnedMesh){
    this.scene.remove(model);model.skeleton.dispose();model.geometry.dispose();
  }
  dispose(){
    for(const {model} of this.models.values())this.remove(model);
    this.models.clear();this.finish.material.dispose();this.finish.tile.dispose();
  }
}
