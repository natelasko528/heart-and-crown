import { firstPerson } from '../hero-view';
import { generals } from '../sim/generals';
import { GeneralModels } from './generals-art';
import { HeroCamera } from './hero-camera';
import { software } from './quality';
import * as THREE from 'three';
import { app } from '../app';
import { T, DT } from '../sim/data';
import { battleState } from '../sim/sim';
import { battleTime } from './time';
import { skyAt, type Sky } from '../sky';
import { actor, advance, Motion, pose, type Actor, type Action, type Pose } from './motion';
import { sfx } from '../audio';
import { design, variant } from './kit';
import { library, light, paint, textures, type Library } from './library';
import { centre, density, project, unproject, view, type DrawContext } from './view';
import { altitude, landscape, groundMaterial, random, mistMaterial, RIVER_LEVEL, type MapData, type Scenery } from './ground';
import { waterMaterial } from './current';
import { overlay } from './overlay';
import { SightLines, CoverPass, trunkOffset } from './cover';
import { RiverView } from './river-view';
import { shipPose } from './river-motion';


const reduce=matchMedia('(prefers-reduced-motion: reduce)');
// The frontispiece is a display map. It never enters the simulation or save slot.
function frontispiece(){
  const w=18,land:MapData={w,h:w,seed:485,explored:[],terrain:[],bAt:[]};
  for(let z=0;z<w;z++)for(let x=0;x<w;x++){
    const stream=11+Math.round(1.05*Math.sin(x*.65));
    const dist=Math.hypot(x-9,z-8),r=random(x,z);
    land.terrain.push(stream===z?(x===10?T.FORD:T.WATER):dist>3.3&&r<.76?T.FOREST:r<.08?T.HILL:T.GRASS);
    land.explored.push(1);land.bAt.push(0);
  }
  const town:[number,number,string,number,number?][]=[
    [9,8,'keep_2',5,1.4],[7,8,'monastery',1],[8,7,'cottage_0',9],[10,7,'tower_e1',1],
    [10,9,'cottage_0',0],[9,9,'market',4],[8,9,'cottage_0',2],[7,9,'farm',4],
    [11,8,'farm_e1',4],[9,6,'cottage_1',8],[10,6,'cottage_1',10],[8,10,'cottage_1',1],
    [11,9,'cottage_0',3],[10,10,'militia',4,.69],[9,10,'knights',2,.77],[12,10,'farm',9],
    [7,6,'cathedral',4],[10,8,'forest',5,.8],[9,7,'forest_2',6],
  ];
  for(const [x,z,id] of town){
    land.terrain[x+z*w]=0;
    land.bAt[x+z*w]=1;
  }
  return {land,town};
}
type Instance={x:number;z:number;y:number;size:number;stretch:number;yaw:number;roll:number;tone:number;alpha?:number;baseAlpha?:number;hit?:[number,number];pose?:Pose};
type Batch={mesh:THREE.InstancedMesh;front?:THREE.InstancedMesh;items:Instance[]};
export class World {
  private scene=new THREE.Scene();
  private heroes=new GeneralModels(this.scene);
  private eyes?:HeroCamera;
  private inField=false;
  private river:RiverView;
  private sight=new SightLines();
  private coverPass:CoverPass;
  private camera=new THREE.OrthographicCamera(-1,1,1,-1,.05,160);
  private sun=light(this.scene);
  private phase={value:0};
  private darkness={value:0};
  private riverSky={value:new THREE.Vector4()};
  private sky=skyAt(0,0);
  private sunAngle=0;
  private haze=new THREE.Fog(0xc8d4cc,49.5,73);
  private mat:THREE.MeshLambertMaterial;
  private turf:THREE.Mesh;
  private water:THREE.Mesh;
  private backdrop:THREE.Mesh;
  private cover=frontispiece();
  private groups=new Map<string,Batch>();
  private tileList:Scenery[]=[];
  private lastMap:MapData|null=null;
  private lastTick=-1;
  private lastSignature=0;
  private lastScale=0;
  private frame=-100;
  private shadowKey='';
  private cameraPose={x:0,z:0,yaw:0,pitch:0,scale:0};
  private ray=new THREE.Raycaster();
  private model=new THREE.Object3D();
  private positions=new Map<number,Actor>();
  private sites=new Map<number,{prog:number;from:number;tick:number}>();
  private motion:Motion;
  private tracked=new Set<number>();
  private clock=0;
  private hitList:THREE.InstancedMesh[]=[];
  private scratch=new THREE.Color();
  private cpu:boolean;
  private lastGeometry='';
  private updatedAt=0;
  private drawnTick=-1;
  private lastBuildings=0;
  private fabric=new Map<string,Float32Array>();
  private titleSize='';
  private trees:Instance[]=[];
  constructor(private renderer:THREE.WebGLRenderer, private lib:Library,private maps:THREE.Texture[]){
    this.cpu=software(renderer.getContext());
    this.river=new RiverView(this.scene,maps[0],this.sight);
    for(const [key,g] of lib)if(key.startsWith('flag')){
      const p=g.getAttribute('position'), rest=new Float32Array(p.count);
      for(let i=0;i<p.count;i++)rest[i]=p.getZ(i);
      this.fabric.set(key,rest);
    }
    this.mat=paint(maps,this.darkness);this.coverPass=new CoverPass(paint(maps,this.darkness),this.sight);this.motion=new Motion(maps);
    this.turf=new THREE.Mesh(new THREE.BufferGeometry(),groundMaterial(maps[1]));
    this.water=new THREE.Mesh(new THREE.BufferGeometry(),waterMaterial(this.phase,maps[1],this.riverSky));
    this.water.position.y=RIVER_LEVEL;
    this.backdrop=new THREE.Mesh(new THREE.PlaneGeometry(200,200), mistMaterial(this.phase));
    this.backdrop.rotation.x=-Math.PI/2;
    this.backdrop.position.set(12,-.55,12);
    this.scene.add(this.turf,this.water,this.backdrop);
    this.scene.background=new THREE.Color(0x5e7579);
    this.turf.receiveShadow=this.water.receiveShadow=true;
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate=false;
    this.renderer.debug.onShaderError=()=>{throw Error('3D shader failed to compile')};
    this.sun.shadow.camera.far=100;
    this.sun.shadow.mapSize.setScalar(this.cpu?1024:2048);
    this.sun.shadow.normalBias=.009;
    this.sun.shadow.bias=-.00014;
  }
  private leaveField(){
    this.heroes.hide();
    this.eyes?.hide();
    this.inField=false;
    this.backdrop.visible=true;
  }
  leaveMap(){
    this.leaveField();
    this.river.hide();
    this.positions.clear();this.sites.clear();this.tracked.clear();
    this.lastMap=null;this.lastGeometry='';
    this.hitList.length=this.trees.length=this.tileList.length=0;
    this.sight.reset(0,1);
  }
  private map(land:MapData,tick:number){
    const count=land===app.s?app.s.buildings.length:0;
    if(this.lastMap===land&&this.lastTick===tick&&this.lastBuildings===count)return;
    this.lastBuildings=count;
    this.lastTick=tick;
    let hash=17;
    for(let i=0;i<land.w*land.h;i++)if(land.explored[i])hash=(Math.imul(hash,31)+i+land.bAt[i]*103)|0;
    if(this.lastMap===land&&hash===this.lastSignature)return;
    if(this.lastMap!==land){this.positions.clear();this.sites.clear();this.lastGeometry=''}
    this.lastMap=land;this.lastSignature=hash;this.shadowKey='';
    this.turf.geometry.dispose();this.water.geometry.dispose();
    const terrain=landscape(land);
    this.turf.geometry=terrain.ground;
    this.water.geometry=terrain.water;
    this.tileList=terrain.banks;
    const demo=land===this.cover.land;
    for(let i=0;i<land.explored.length;i++){
      if(!land.explored[i]||land.bAt[i])continue;
      const x=i%land.w,z=Math.floor(i/land.w),type=land.terrain[i];
      const v=variant(land.seed,x,z),r=random(x,z,land.seed);
      const add=(id:string,size=1,angle=0,dx=0,dz=0)=>this.tileList.push({id,x:x+.5+dx,z:z+.5+dz,size,angle,v});
      if(type===T.FOREST) add(['forest','forest_2','forest_3','forest_4','forest_5'][Math.floor(r*5)],.93+.235*r,v*1.61);
      else if(type===T.HILL){
        // Keep approaches to the bridge open even when the near bank rises.
        const ford=(k:number)=>land.explored[k]&&land.terrain[k]===T.FORD;
        const approach=(x>0&&ford(i-1))||(x+1<land.w&&ford(i+1))||ford(i-land.w)||ford(i+land.w);
        add(['hill','hill_2','hill_3'][Math.floor(r*3)],approach?.42:.78+.22*r,v);
      }
      else if(type===T.FORD){
        const wet=(k:number)=>land.explored[k]&&[T.WATER as number,T.FORD].includes(land.terrain[k]);
        add('ford',1,(x>0&&wet(i-1))||(x+1<land.w&&wet(i+1))?Math.PI/2:0);
      } else if(type===T.WATER){
        if(r<.156)add(demo&&r<.052?'decor_13':'decor_14',demo?.69:.4);
      } else {
        if(type===T.FERTILE)add(r<.2?'decor_10':'decor_15',.59+r*.42,v);
        else if(r<.33||demo) {
          const key=[1,2,3,4,5,6,11,15,16,1,15,2][v];
          add('decor_'+key,key===16?.793:.52,v*1.44,r*.36-.135,-.112);
        }
        for(let j=0;j<3;j++) {
          const q=random(x,z,28+j);
          add(q<.22?'decor_1':'tuft',q<.22?.369:q+.47,q*6,random(x,z,93+j)-.5,random(x,z,66+j)-.5);
        }
      }
    }
  }
  private batch(key:string,through=false):Batch{
    const id=through?'through:'+key:key;
    let group=this.groups.get(id);
    if(!group){
      const geo=this.lib.get(key);
      if(!geo)throw Error('Missing '+key);
      const mesh=new THREE.InstancedMesh(geo,through?this.coverPass.surface:this.mat,16);
      mesh.name=key;
      if(!through)this.motion.bind(mesh);
      mesh.castShadow=mesh.receiveShadow=!key.startsWith('flowers')&&key!=='tuft';
      mesh.frustumCulled=false;
      this.scene.add(mesh);
      const front=through?this.coverPass.front(mesh):undefined;
      if(front)this.scene.add(front);
      this.groups.set(id,group={mesh,front,items:[]});
    }
    return group;
  }
  private place(id:string,v:number,x:number,z:number,y:number,k=1,yaw=0,tone=1,sy=1,hit?:[number,number],house?:number,action?:Action){
    const pieces=this.lib.has(id)&&id!=='militia'&&id!=='archers'&&id!=='knights'&&id!=='siege'&&id!=='mill'
      ?[{key:id,x:0,y:0,z:0,scale:1,sy:1,yaw:0}]:design(id,v);
    const c=Math.cos(yaw),s=Math.sin(yaw),animate=!reduce.matches&&tone>.5;
    const time=this.clock;
    let handLift=0,handShift=0;
    for(let i=0;i<pieces.length;i++){
      const p=pieces[i],standard=p.key.startsWith('flag');
      const key=standard&&house!==undefined?'flag'+house:p.key;
      const batch=this.batch(key);
      const part:Instance={
        x:x+k*(p.x*c+p.z*s),z:z+k*(p.z*c-p.x*s),y:y+k*sy*p.y,
        yaw:yaw+p.yaw,size:k*p.scale,stretch:sy*p.sy,roll:0,tone:key==='tuft'?tone*1.26:key==='bridge'?tone*(1.09+.94*this.darkness.value):tone,hit,
      };
      // Keep moonlight on the banners, the hall and tiny grazing animals.
      // Preserve the much lower tone of unwatched territory.
      if(tone>.5&&this.darkness.value){
        if(standard)part.tone+=3.7*this.darkness.value;
        else if(key.startsWith('hall'))part.tone+=.52*this.darkness.value;
        else if(/^(sheep|cow|deer|hare|duck)$/.test(key))part.tone+=1.12*this.darkness.value;
      }
      if(action){
        if(!standard){
          const aim=key==='siege'?0:trunkOffset(this.trees,part.x,part.z,s,c,p.x,key==='knights');
          const lane=action.lanes[i]??aim;
          handShift=action.lanes[i]=lane+(aim-lane)*action.gain;
        }
        // A banner follows the same lateral path as its carrier.
        part.x+=handShift*c;part.z-=handShift*s;
      }
      if(batch.mesh.customDepthMaterial){
        const phase=time+v*1.87+i*1.37+(action?0:x*.82+z*1.61);
        part.pose=pose(key,phase,action,!!pieces[i+1]?.key.startsWith('flag'),animate);
        handLift=part.pose.detail[2]*part.size;
        part.y+=handLift;
        if(animate&&(key==='boat'||key==='duck')){
          const boat=key==='boat';
          const wave=Math.sin(time*2.1+part.x*3.5+part.z*2.2);
          part.roll=wave*(boat?.043:.064);
          part.y+=wave*(boat?.006:.0025);
          part.yaw+=(boat?.075:.19)*Math.sin(phase*.72);
          const drift=(boat?.044:.082)*Math.sin(phase*.59);
          part.x+=drift*Math.sin(yaw);
          part.z+=drift*Math.cos(yaw);
        }
      } else if(standard){
        // The flag immediately follows its carrier in the assembly.
        if(action)part.y+=handLift;
        if(animate)part.yaw+=.116*Math.sin(time*2.19+part.z+.72*part.x);
      } else if(animate&&key==='sails'&&sy===1){
        part.roll=time*.84+v*.38+.12*Math.sin(time*.71+x);
      } else if(animate&&key==='firepit'){
        part.stretch*=1+.112*Math.sin(time*8.61+x)+.062*Math.sin(time*14.2+z);
      }
      // Test each tree, rock and building piece at its real height. Leave
      // units and low ground cover intact in the solid pass.
      if(!action&&!batch.mesh.customDepthMaterial&&batch.mesh.castShadow){
        const {min,max}=batch.mesh.geometry.boundingBox!;
        const scaleY=part.size*part.stretch,base=part.y+min.y*scaleY,height=(max.y-min.y)*scaleY;
        const radius=part.size*Math.max(max.x,-min.x,max.z,-min.z);
        part.alpha=this.coverOpacity(part.x,part.z,base,radius,height);
        // A keep spans many individual meshes. Fade the whole site as the
        // player walks through, including eaves above the camera's centre.
        if(this.inField && hit){
          const eye=this.eyes!.camera.position;
          const gap=Math.max(Math.abs(eye.x-hit[0]),Math.abs(eye.z-hit[1]));
          part.alpha=Math.min(part.alpha,.045+.955*THREE.MathUtils.smoothstep(gap,.56,.88));
        }
        if(part.alpha<1&&key==='bridge')part.baseAlpha=this.sight.opacity(part.x,part.z,base,radius,height,true);
      }
      if(/^(fir|oak)[0-9]/.test(key))this.trees.push(part);
      const target=part.alpha!==undefined&&part.alpha<1?this.batch(key,true):batch;
      target.items.push(part);
    }
  }
  private illuminate(current:Sky){
    this.sky=current;
    const {hour,wind,rain,warmth,cloud,mist,daylight,storm}=current;
    const shade=this.scratch,sun=this.sun,{sky,rim}=sun;
    const gold=warmth*(1-cloud*.86);
    const night=1-daylight;
    this.darkness.value=night;
    this.riverSky.value.set(wind,rain,cloud,gold);
    // Cool sky fill keeps terrain and unit silhouettes legible in moonlight.
    sun.color.setHex(0xffe8c8).lerp(shade.setHex(0x97bcff),night)
      .lerp(shade.setHex(hour>12?0xff8c42:0xffab75),gold);
    sun.intensity=(1.48+1.54*daylight)*(1-.79*cloud)*(1-.37*mist);
    sky.color.setHex(0xd7e6ff).lerp(shade.setHex(0x95b7ee),storm)
      .lerp(shade.setHex(0x779be0),night).lerp(shade.setHex(0xe89c91),gold*.42);
    sky.groundColor.setHex(0xc2a599).lerp(shade.setHex(0x595781),night);
    sky.intensity=(1.39-.04*night)*(1+cloud*.19);
    rim.color.setHex(0xffe3b7).lerp(shade.setHex(0x96c4ff),night).lerp(shade.setHex(0xe88053),gold);
    rim.intensity=(.69+.72*night)*(1-.66*cloud);
    // The rain scatters cool light back onto exposed leaf and roof edges.
    // Keep the shadowed faces readable as the storm obscures the sun.
    if(storm){
      rim.color.lerp(shade.setHex(0x86c9ff),storm);
      rim.intensity+=storm*(.47+.16*night);
    }
    if(!reduce.matches&&current.flash>.001){
      rim.color.lerp(shade.setHex(0xc6daff),current.flash);
      rim.intensity+=2.4*current.flash;
      sky.intensity+=.57*current.flash;
    }
    this.haze.color.setHex(0xc8d4cc).lerp(shade.setHex(0x45587c),night).lerp(shade.setHex(0xffb47e),gold*.64);
    this.haze.near=49.5-5*mist;this.haze.far=73-14*mist;
    // Quantize the solar arc to reuse the shadow texture for nearby frames.
    this.sunAngle=Math.round(48*Math.sin((hour-12)*Math.PI/12));
  }
  private position(x:number,z:number,scale:number,yaw:number,pitch:number,demo:boolean) {
    const w=view.width,h=view.height;
    const budget=this.cpu?(demo?900000:this.inField?147456:410000):(demo?1800000:2050000);
    const gpuScale=Math.min(devicePixelRatio||1,2,Math.sqrt(budget/(w*h)));
    if(this.lastScale!==gpuScale||this.renderer.domElement.width!==Math.round(w*gpuScale)||this.renderer.domElement.height!==Math.round(h*gpuScale)){
      this.lastScale=gpuScale;
      this.renderer.setSize(Math.round(w*gpuScale),Math.round(h*gpuScale),false);
      this.shadowKey='';
    }
    const cam=this.camera;
    const dx=w/(2*scale),dy=h/(2*scale);
    Object.assign(cam,{left:-dx,right:dx,top:dy,bottom:-dy});
    cam.position.set(x+Math.sin(yaw)*Math.cos(pitch)*48,48*Math.sin(pitch),z+Math.cos(yaw)*Math.cos(pitch)*48);
    cam.lookAt(x,0,z);cam.updateProjectionMatrix();cam.updateMatrixWorld();
    this.scene.fog=demo?new THREE.Fog(0xffdfb4,47.68,56):this.haze;
    this.cameraPose={x,z,yaw,pitch,scale};
    this.sight.reset(yaw,pitch);
    this.trees.length=0;
    for(const b of this.groups.values())b.items.length=0;
    const r=Math.min(34,Math.ceil(Math.hypot(dx,dy/Math.sin(pitch)))+2);
    const ix=Math.round(x),iz=Math.round(z);
    const shadowKey=ix+':'+iz+':'+r+':'+this.sunAngle;
    if(this.shadowKey!==shadowKey){
      this.shadowKey=shadowKey;
      const sc=this.sun.shadow.camera;
      Object.assign(sc,{left:-r,right:r,top:r,bottom:-r});sc.updateProjectionMatrix();
      const arc=this.sunAngle/48;
      this.sun.position.set(ix-28*Math.cos(arc),30-11*Math.abs(arc),iz+12+25*Math.sin(arc));
      this.sun.target.position.set(ix,0,iz);
      this.renderer.shadowMap.needsUpdate=true;
    }
    return {w,h};
  }
  private scenery(ctx?:DrawContext){
    const land=this.lastMap!;
    const {x:cx,z:cz,scale,yaw,pitch}=this.cameraPose;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const dx=view.width/scale*.5+1.3,dz=view.height/scale*.5/Math.sin(pitch)+1.68;
    for(const t of this.tileList) {
      const x=t.x-cx,z=t.z-cz;
      if(this.inField){
        if(x*x+z*z>(t.id==='tuft'?16:64))continue;
        if(this.cpu&&!this.eyes!.sees(t.x,t.z,1.35))continue;
      }else if(Math.abs(c*x-s*z)>dx||Math.abs(s*x+c*z)>dz)continue;
      if(!this.inField&&scale<62&&(t.id==='tuft'||t.size<.49))continue;
      const known=!ctx||ctx.visible(ctx.s,Math.floor(t.x),Math.floor(t.z));
      const height=t.y??altitude(land,t.x,t.z);
      this.place(t.id,t.v,t.x,t.z,height,t.size,t.angle,known?1:.375,t.stretch);
    }
  }
  private flush(){
    const obj=this.model;
    this.hitList.length=0;
    if(this.inField)this.sight.count.value=0;
    else this.sight.project(this.camera);
    for(const b of this.groups.values()){
      const n=b.items.length;
      let mesh=b.mesh;
      if(n>mesh.instanceMatrix.count) {
        this.scene.remove(mesh);mesh.dispose();
        if(mesh.customDepthMaterial)mesh.geometry.dispose();
        const next=new THREE.InstancedMesh(mesh.geometry,mesh.material,Math.pow(2,Math.ceil(Math.log2(n))));
        next.name=mesh.name;next.frustumCulled=false;
        if(b.front){
          this.scene.remove(b.front);b.front.dispose();
          b.front=this.coverPass.front(next);this.scene.add(b.front);
        }else this.motion.bind(next);
        next.castShadow=next.receiveShadow=mesh.castShadow;
        this.scene.add(next);mesh=b.mesh=next;
      }
      mesh.count=n;mesh.visible=n>0;
      if(b.front){b.front.count=n;b.front.visible=n>0}
      if(!n)continue;
      this.motion.update(mesh,b.items);
      let pickable=false;
      const wind=reduce.matches?0:/^(fir|oak)[0-9]/.test(mesh.name)?.026:/^(flowers|tuft)/.test(mesh.name)?.151:0;
      for(let i=0;i<n;i++){
        const p=b.items[i];
        obj.position.set(p.x,p.y,p.z);
        obj.scale.set(p.size,p.size*p.stretch,p.size);
        obj.rotation.set(0,p.yaw,p.roll,'YXZ');
        obj.updateMatrix();
        if(wind&&p.tone>.5){
          // Bend in world space with a common gust. Ground-level roots stay put.
          const wave=.72*Math.sin(1.43*this.clock-.92*p.x-.44*p.z)+.28*Math.sin(3.41*this.clock+.31*p.x-.77*p.z);
          const gust=this.sky.storm ? this.sky.storm*(.56+.32*Math.sin(2.65*this.clock-.84*p.x-.34*p.z)) : 0;
          const bend=wind*(.69+1.41*this.sky.wind)*(wave+gust)*p.size;
          obj.matrix.elements[4]+=bend;
          obj.matrix.elements[6]+=bend*.37;
        }
        mesh.setMatrixAt(i,obj.matrix);
        mesh.setColorAt(i,b.front?this.scratch.setRGB(p.tone,p.alpha!,p.baseAlpha??p.alpha!):this.scratch.setScalar(p.tone));
        if(p.hit)pickable=true;
      }
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      if(pickable){mesh.boundingSphere=null;this.hitList.push(mesh)}
    }
    // A travelling wave moves the free edge of each banner. Keep every
    // vertex on the staff fixed, including the gold cap.
    for(const [id,rest] of this.fabric){
      let mesh=this.groups.get(id)?.mesh;
      if(!mesh?.visible)mesh=this.groups.get('through:'+id)?.mesh;
      if(!mesh?.visible)continue;
      const p=mesh.geometry.getAttribute('position');
      for(let i=0;i<p.count;i++){
        const x=p.getX(i);
        if(x>.032)p.setZ(i,rest[i]+(reduce.matches?0:x*(.78+this.sky.wind)*(.105*Math.sin(22*x-4.8*this.clock)+.041*Math.sin(37*x-7.7*this.clock))));
      }
      p.needsUpdate=true;
    }
    // Three r185 gathers the main pass before advancing its buffer cache
    // frame, then gathers shadow casters with the next frame's key. Give
    // that pass its own key so the next draw uploads changed instances even
    // when shadows are cached. A paused reinforcement may get only one draw.
    const shadowPass=this.renderer.shadowMap.enabled&&this.renderer.shadowMap.needsUpdate;
    this.renderer.render(this.scene,this.inField?this.eyes!.camera:this.camera);
    if(shadowPass)this.renderer.info.render.frame++;
  }
  title(time:number) {
    if(!view.width||!view.height)return;
    const size=view.width+'x'+view.height+'@'+devicePixelRatio+'/'+reduce.matches;
    if(this.lastMap===this.cover.land&&this.titleSize===size&&(this.cpu||reduce.matches||time-this.frame<1/24))return;
    this.leaveField();
    this.titleSize=size;
    this.frame=time;this.clock=this.phase.value=reduce.matches?0:time;
    const {land,town}=this.cover;
    this.lastGeometry='';
    this.river.hide();
    this.map(land,-1);
    this.illuminate(skyAt(0,0,{light:'day',weather:'clear'}));
    const wide=view.width>=900, yaw=.463+.176*Math.sin(this.clock*.135);
    const tilt=.597, scale=wide?Math.max(view.width/6.43,view.height/4.95):Math.max(view.width/3.12,view.height/6.08);
    const u=wide?-view.width*.171/scale:0;
    const v=wide?.15:(view.height*.226/scale-.48)/Math.sin(tilt);
    this.position(9.5+u*Math.cos(yaw)+v*Math.sin(yaw),8.5-u*Math.sin(yaw)+v*Math.cos(yaw),scale,yaw,tilt,true);
    this.scenery();
    for(const [x,z,id,k,size] of town)this.place(id,k,x+.5,z+.5,0,size);
    this.flush();
  }
  game(ctx:DrawContext) {
    const {s,time}=ctx, now=battleTime(s);
    this.phase.value=this.clock=reduce.matches?0:now;
    this.map(s,s.tick);
    const field=firstPerson(s), leaders=generals(s);
    if(this.inField!==field)this.shadowKey='';
    this.inField=field;
    this.renderer.shadowMap.enabled=!(field&&this.cpu);
    this.backdrop.visible=!field;
    if(!field)this.eyes?.hide();
    const [x,z]=field?[leaders[0].x,leaders[0].y]:centre();
    if(!field && (this.cpu||!app.speed||reduce.matches)){
      // Keep pointer feedback and the simulation independent of costly CPU
      // rasterization. Any change of framing or placement redraws at once.
      const key=[view.width,view.height,x,z,density(),view.yaw,view.pitch,this.lastSignature,
        app.settings.weather,app.settings.light,s.buildings.length,s.companies.length,s.ships?.length,app.place?.type,app.place?.x,app.place?.y,app.speed,reduce.matches].join('/');
      const busy=s.companies.some(c=>c.owner===0||ctx.visible(s,Math.floor(c.x),Math.floor(c.y)))||
        s.ships?.some(c=>c.owner===0||ctx.visible(s,Math.floor(c.x),Math.floor(c.y)))||
        s.buildings.some(b=>b.owner===0&&b.prog<1);
      if(this.lastGeometry===key && ((!app.speed&&this.lastTick===this.drawnTick)||
          (reduce.matches&&this.lastTick===this.drawnTick)||(this.cpu && time-this.updatedAt < (busy ? .12 : .86)))){
        overlay(ctx);return;
      }
      this.updatedAt=time;this.lastGeometry=key;this.drawnTick=this.lastTick;
    } else this.lastGeometry='';
    this.illuminate(skyAt(now,s.seed,app.settings,s.time<s.kingdoms[0].famineUntil));
    this.tracked.clear();
    const {w,h}=field
      ?this.position(x,z,Math.max(view.width,view.height)/13,0,1.25,false)
      :this.position(x,z,density(),view.yaw,view.pitch,false);
    if(field)(this.eyes??=new HeroCamera(this.scene,this.cpu)).enter(ctx,this.sky,reduce.matches,this.haze.color);
    const show=(x:number,z:number)=>{if(field)return Math.hypot(x-leaders[0].x,z-leaders[0].y)<9&&(!this.cpu||this.eyes!.sees(x,z,1.8));const [a,b]=project(x,z);const r=density()*2;return a>=-r&&b>=-r&&a<w+r&&b<h+r};
    const seen=(x:number,z:number)=>s.explored[x+z*s.w]&&show(x+.5,z+.5);
    const units=s.companies.filter(c=>show(c.x,c.y)&&(c.owner===0||ctx.visible(s,Math.floor(c.x),Math.floor(c.y))));
    const formations=units.map(c=>{
      const item=this.positions.get(c.id)??actor(c,now,s.time);
      const motion=advance(item,c,battleState(s,c,now),now,s.time,reduce.matches);
      this.positions.set(c.id,item);
      this.tracked.add(c.id);
      // Bridges sit on the water plane but their planks reach land level.
      return {c,item,motion,y:Math.max(0,altitude(s,item.x,item.z))};
    });
    // Use the same interpolated positions as the meshes. Hidden enemies
    // must never reveal their approach by changing the surrounding trees.
    for(const {c,item,y} of formations){
      this.sight.watch(item.x,item.z,y,c.type==='knights'?.42:.32,.57);
    }
    for(const ship of s.ships??[]){
      if(ship.owner!==0&&!ctx.visible(s,Math.floor(ship.x),Math.floor(ship.y)))continue;
      const bank=ship.id===app.ship&&ship.landing;
      if(bank&&show(bank.x+.5,bank.y+.5))this.sight.watch(bank.x+.5,bank.y+.5,0,.35,.4);
      const {x,y}=shipPose(s,ship,now);
      if(!show(x,y))continue;
      this.sight.watch(x,y,-.067,.4,.61);
    }
    if(!field) for(const h of leaders){
      if(h.hp<=0||!s.kingdoms[h.owner]?.alive||!show(h.x,h.y))continue;
      if(h.owner!==0&&!ctx.visible(s,Math.floor(h.x),Math.floor(h.y)))continue;
      this.sight.watch(h.x,h.y,Math.max(0,altitude(s,h.x,h.y)),.2,.54);
    }
    this.scenery(ctx);
    for(const b of s.buildings){
      if(b.type==='harbor'||!seen(b.x,b.y)) continue;
      const h=altitude(s,b.x,b.y),k=b.type==='keep'?1.12:b.type==='wall'?1:.937;
      const x=b.x+.5,z=b.y+.5,v=variant(s.seed,b.x,b.y);
      const building=b.type!=='cathedral'&&b.prog<1;
      const lit=ctx.visible(s,b.x,b.y)?1:.418;
      const record=this.sites.get(b.id);
      if(record&&record.prog<1&&!building&&b.type!=='cathedral'&&b.owner===0)sfx.built();
      const from=record?(record.tick===s.tick?record.from:record.prog):b.prog;
      const progress=reduce.matches?b.prog:from+(b.prog-from)*Math.min(1,(now-s.time)/DT);
      const level=building?.17+.83*Math.max(0,progress):1;
      this.sites.set(b.id,{prog:b.prog,from,tick:s.tick});
      this.tracked.add(b.id);
      const horizontal=b.type==='wall'&&(s.bAt[b.x-1+b.y*s.w]||s.bAt[b.x+1+b.y*s.w]);
      const yaw=b.type==='wall'&&!horizontal?Math.PI/2:0;
      this.place(ctx.sprite(s,b),v,x,z,h,k,yaw,lit,level,[x,z]);
      if(building){
        this.place('frame',0,x,z,h,1.49,0,lit,.58+level*.56);
      }
      if((building&&progress>.08&&progress<.96)||b.up!==undefined)
        this.place('hoist',v,x-.028,z+.31,h,.87,0,lit);
    }
    const prop=(id:string,x:number,z:number,k=1)=>{
      if(seen(x,z))this.place(id,variant(s.seed,x,z),x+.5,z+.5,altitude(s,x,z),k,0,ctx.visible(s,x,z)?1:.48);
    };
    for(const p of s.sites??[])prop(({village:'cottage_1',abbey:'monastery',shrine:'decor_9',cache:'casks'})[p.sk],p.x,p.y,.88);
    for(const p of s.camps??[])prop(p.kind==='camp'?'decor_12':'decor_8',p.x,p.y,1.04);
    for(const p of s.proj??[])prop(p.kind==='hold'?'tower_e1':p.kind==='marble'?'quarry_e3':'shrine',p.x,p.y,1.04);
    for(const r of s.rubble)if(s.time-r.t<90&&!s.bAt[r.y*s.w+r.x])prop('rubble',r.x,r.y);
    if(app.place&&app.place.type!=='harbor'&&app.place.x>=0){
      const p=app.place;
      this.place(ctx.sprite(s,{...s.buildings[0],type:p.type,owner:0,tier:1,stage:1}),variant(s.seed,p.x,p.y),p.x+.5,p.y+.5,altitude(s,p.x,p.y),.83,0,1.5);
    }
    for(const {c,item,motion,y} of formations){
      const id=c.type==='bandits'?'militia':c.type==='brigands'?'archers':c.type;
      const formation=variant(s.seed,c.id,37);
      const reach=id==='knights'?.101:id==='militia'?.069:0;
      const shift=reach*(motion.strike-.38*motion.pull)-.046*motion.flinch;
      this.place(id,c.tut&&formation<4?formation+4:formation,
        item.x+Math.sin(item.angle)*shift,item.z+Math.cos(item.angle)*shift,
        y+.012,.976,item.angle,(c.owner<0?.88:1.18)*(1+.77*this.darkness.value),1,[c.x,c.y],c.owner<0?4:[1,0,2,3][c.owner]??0,motion);
    }
    for(const id of this.sites.keys())if(!this.tracked.has(id))this.sites.delete(id);
    for(const id of this.positions.keys())if(!this.tracked.has(id))this.positions.delete(id);
    if(time-this.frame>(this.cpu?1.8:.25)){this.renderer.shadowMap.needsUpdate=true;this.frame=time}
    this.river.draw(ctx,now,this.darkness.value);
    this.heroes.draw(s,ctx.visible,field?0:-1);
    this.flush();
    if(field)this.eyes!.overlay(ctx,this.sky,reduce.matches);
    else overlay(ctx);
  }
  coverOpacity(x:number,z:number,baseY:number,radius:number,modelHeight:number){
    if(this.inField) {
      const eye=this.eyes!.camera.position;
      if(baseY+modelHeight<eye.y-.18 || baseY>eye.y+.2)return 1;
      const gap=Math.hypot(x-eye.x,z-eye.z);
      // Retain the silhouette of individual trunks when stepping behind
      // their branches. Surface opacity recovers gradually with distance.
      const edge=Math.min(.66,radius*1.04);
      return .1+.9*THREE.MathUtils.smoothstep(gap,edge,edge+.15);
    }
    return this.sight.opacity(x,z,baseY,radius,modelHeight);
  }
  companyCentre(id:number):[number,number]|undefined{
    const unit=this.positions.get(id);
    if(this.lastMap===app.s&&unit)return [unit.x,unit.z];
  }
  pick(px:number,py:number):[number,number]|undefined{
    if(this.lastMap!==app.s)return;
    // A recenter or orbit may happen between drawing and a pointer event.
    // Ground coordinates already use the new pose. Never raycast the old one.
    const [cx,cz]=centre(), pose=this.cameraPose;
    if(pose.x!==cx||pose.z!==cz||pose.pitch!==view.pitch||pose.yaw!==view.yaw||pose.scale!==density())return;
    const [x,z]=unproject(px,py);
    // Preserve the whole footprint as a touch target, especially behind tall towers.
    const hit=this.sight.pick(x,z);
    if(hit)return hit;
    this.ray.setFromCamera(new THREE.Vector2(px/view.width*2-1,1-py/view.height*2),this.camera);
    let fallback:[number,number]|undefined;
    for(const h of this.ray.intersectObjects(this.hitList,false)){
      const through=(h.object as THREE.InstancedMesh).material===this.coverPass.surface;
      const id=through?'through:'+h.object.name:h.object.name;
      const target=this.groups.get(id)?.items[h.instanceId!]?.hit;
      if(!target)continue;
      if(!through)return target;
      fallback??=target;
    }
    return fallback;
  }
  dispose(){
    for(const batch of this.groups.values()){batch.front?.dispose();batch.mesh.dispose()}
    this.heroes.dispose();this.eyes?.dispose();
    this.river.dispose();this.coverPass.dispose();
    for(const geo of this.lib.values())geo.dispose();
    for(const mesh of [this.turf,this.water,this.backdrop]){mesh.geometry.dispose();(mesh.material as THREE.Material).dispose()}
    this.sun.shadow.dispose();
    this.motion.dispose();this.mat.dispose();this.maps.forEach(m=>m.dispose());this.renderer.dispose();
  }
}
export async function createWorld(canvas:HTMLCanvasElement,context:WebGL2RenderingContext) {
  const renderer=new THREE.WebGLRenderer({canvas,context,alpha:false,antialias:true});
  try {
    const [lib,maps]=await Promise.all([library(),textures(renderer)]);
    return new World(renderer,lib,maps);
  }catch(e){renderer.dispose();throw e}
}
