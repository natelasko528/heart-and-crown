import { writeInstance, uploadInstances } from './instance-stream';
import { groundWindow, SceneryWindow, type GroundWindow } from './terrain-window';
import { snowTracks } from '../snow-tracks';
import { SnowImprints } from './snow-imprints';
import { visualSnowCover } from '../sim/snow';
import { SnowSurface } from './snow-surface';
import { drawFieldVeil } from '../render';
import { sightOwners } from '../sim/field-sight';
import { duel } from '../sim/duel';
import { locked } from '../sim/hero-actions';
import { firstPerson, pov } from '../hero-view';
import { generals } from '../sim/generals';
import { GeneralModels } from './generals-art';
import { HeroCamera } from './hero-camera';
import { MatchResolution, software } from './quality';
import * as THREE from 'three';
import { app } from '../app';
import { T, DT } from '../sim/data';
import { battleState } from '../sim/sim';
import { battleTime } from './time';
import { skyAt, type Sky } from '../sky';
import { porterTrip } from './company-motion';
import { CompanyGround } from './company-ground';
import { TroopDiscs } from './troop-discs';
import { hostile } from '../sim/sim';
import { rankScale, spaceRanks } from './company-layout';
import { closeOnMap, chooseDetail, formationCosts, type Detail } from './company-detail';
import { companyModel, actor, advance, Motion, pose, type Actor, type Action, type Pose } from './motion';
import { sfx } from '../audio';
import { design, variant, withStandard } from './kit';
import { library, light, paint, textures, type Library } from './library';
import { centre, density, project, unproject, view, type DrawContext } from './view';
import { altitude, landscape, groundMaterial, random, mistMaterial, RIVER_LEVEL, type MapData, type Scenery, type StreetLayer } from './ground';
import { paintStreets, streetPlan, type StreetSite } from './streets';
import { waterMaterial } from './current';
import { overlay } from './overlay';
import { SightLines, CoverPass, trunkOffset, fieldFoliage } from './cover';
import { RiverView } from './river-view';
import { shipPose } from './river-motion';


const reduce=matchMedia('(prefers-reduced-motion: reduce)');
// A gentle filmic curve in display space: a little more contrast, warm lit
// faces, cool shadows and rounded highlights. A few operations per pixel.
function gradeTones(){
  THREE.ShaderChunk.tonemapping_pars_fragment=THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',`vec3 CustomToneMapping( vec3 color ) {
      vec3 v=sqrt(max(color*toneMappingExposure,0.));
      v=mix(v,v*v*(3.-2.*v),.22)+.018*(1.-v);
      v=mix(vec3(dot(v,vec3(.25,.62,.13))),v,1.08);
      v*=mix(vec3(.97,.99,1.05),vec3(1.05,1.01,.95),smoothstep(.15,.8,v.g));
      v=mix(v,.8+.2*(1.-exp(min(.8-v,0.)*5.)),step(.8,v));
      return v*v;
    }`);
}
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
type FormationActor=Actor & Detail & {gap?:number};
type Batch={mesh:THREE.InstancedMesh;front?:THREE.InstancedMesh;items:Instance[]};
export class World {
  private scene=new THREE.Scene();
  private contacts=new CompanyGround(this.scene);
  private discs=new TroopDiscs(this.scene);
  private cropTerrain?:(area?:GroundWindow)=>void;
  private surfaceHeight: (x:number,z:number)=>number=()=>0;
  private footHeight=(x:number,z:number)=>{
    const land=this.lastMap!;
    const i=Math.floor(x),j=Math.floor(z),tile=i+j*land.w;
    if(land.terrain[tile]===T.FORD){
      // Follow the rise of the deck boards above the riverbed.
      const wet=(k:number)=>land.terrain[k]===T.FORD||land.terrain[k]===T.WATER;
      const across=(i>0&&wet(tile-1))||(i+1<land.w&&wet(tile+1));
      const d=(across?z-j-.5:x-i-.5)/1.32;
      return -.072+(.133-.385*d*d)*(.95+.035*variant(land.seed,i,j));
    }
    return Math.max(RIVER_LEVEL-.01,this.surfaceHeight(x,z));
  };
  private heroes=new GeneralModels(this.scene,this.footHeight);
  private eyes?:HeroCamera;
  private inField=false;
  private focus?:{x:number;y:number};
  private aim?:{x:number;y:number;z:number;strength?:number};
  private river:RiverView;
  private sight=new SightLines();
  private coverPass:CoverPass;
  private camera=new THREE.OrthographicCamera(-1,1,1,-1,.05,160);
  private sun=light(this.scene);
  private phase={value:0};
  private darkness={value:0};
  private snow=new SnowSurface();
  private prints=new SnowImprints(this.scene);
  private riverSky={value:new THREE.Vector4()};
  private sky=skyAt(0,0);
  private sunAngle=0;
  private haze=new THREE.Fog(0xc8d4cc,49.5,73);
  private mat:THREE.MeshLambertMaterial;
  private turf:THREE.Mesh;
  private roads:THREE.CanvasTexture;
  private streets:StreetLayer;
  private streetKey='';
  private water:THREE.Mesh;
  private backdrop:THREE.Mesh;
  private cover=frontispiece();
  private groups=new Map<string,Batch>();
  private tileList:Scenery[]=[];
  private sceneryWindow=new SceneryWindow<Scenery>();
  private lastMap:MapData|null=null;
  private lastTick=-1;
  private lastSignature=0;
  private lastScale=0;
  private resolution=new MatchResolution();
  // Camera work continues when the simulation is paused. Track that cost
  // separately so resting on a menu cannot train the in-game frame budget.
  private pauseResolution=new MatchResolution();
  private pausedPose='';
  private movingUntil=0;
  private cameraScale=1;
  get overloaded(){return this.resolution.overloaded}
  private adaptive=new URLSearchParams(location.search).get('quality')!=='ultra';
  private frame=-100;
  private shadowKey='';
  private cameraPose={x:0,z:0,yaw:0,pitch:0,scale:0};
  private ray=new THREE.Raycaster();
  private model=new THREE.Object3D();
  private cost:ReturnType<typeof formationCosts>;
  private positions=new Map<number,FormationActor>();
  private sites=new Map<number,{prog:number;from:number;tick:number}>();
  private motion:Motion;
  private tracked=new Set<number>();
  private clock=0;
  private hitList:THREE.InstancedMesh[]=[];
  private scratch=new THREE.Color();
  private tint=new Float32Array(3);
  private cpu:boolean;
  private lastGeometry='';
  private updatedAt=0;
  private drawnTick=-1;
  private lastBuildings=0;
  private fabric=new Map<string,Float32Array>();
  private titleSize='';
  private trees:Instance[]=[];
  constructor(private renderer:THREE.WebGLRenderer, private lib:Library,private maps:THREE.Texture[]){
    this.cost=formationCosts(lib);
    this.cpu=software(renderer.getContext());
    this.river=new RiverView(this.scene,maps[0],this.sight,this.snow);
    for(const [key,g] of lib)if(key.startsWith('flag')){
      const p=g.getAttribute('position'), rest=new Float32Array(p.count);
      for(let i=0;i<p.count;i++)rest[i]=p.getZ(i);
      this.fabric.set(key,rest);
    }
    this.mat=paint(maps,this.darkness,this.snow);this.coverPass=new CoverPass(paint(maps,this.darkness,this.snow),this.sight);this.motion=new Motion(maps);
    this.roads=new THREE.CanvasTexture(document.createElement('canvas'));
    this.roads.colorSpace=THREE.SRGBColorSpace;this.roads.flipY=false;
    this.roads.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    this.streets={map:{value:this.roads},size:{value:new THREE.Vector2(1,1)}};
    this.turf=new THREE.Mesh(new THREE.BufferGeometry(),groundMaterial(maps[1],this.snow,this.streets));
    this.water=new THREE.Mesh(new THREE.BufferGeometry(),waterMaterial(this.phase,maps[1],this.riverSky));
    this.water.position.y=RIVER_LEVEL;
    this.backdrop=new THREE.Mesh(new THREE.PlaneGeometry(200,200), mistMaterial(this.phase));
    this.backdrop.rotation.x=-Math.PI/2;
    this.backdrop.position.set(12,-.55,12);
    this.scene.add(this.turf,this.water,this.backdrop);
    this.scene.background=new THREE.Color(0x5e7579);
    this.turf.receiveShadow=this.water.receiveShadow=true;
    gradeTones();
    this.renderer.toneMapping=THREE.CustomToneMapping;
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
    this.resolution=new MatchResolution();
    this.leaveField();
    this.river.hide();
    this.positions.clear();this.sites.clear();this.tracked.clear();
    this.sceneryWindow.clear();this.cropTerrain=undefined;
    this.lastMap=null;this.lastGeometry='';
    this.hitList.length=this.trees.length=this.tileList.length=0;
    this.sight.reset(0,1);
  }
  private pave(land:MapData,sites:readonly StreetSite[]){
    const plan=streetPlan(land,sites),key=land.w+':'+plan.key;
    if(key===this.streetKey)return;
    this.streetKey=key;
    const canvas=this.roads.image as HTMLCanvasElement,px=Math.min(32,Math.floor(1536/Math.max(land.w,land.h)));
    if(canvas.width!==land.w*px||canvas.height!==land.h*px){
      this.roads.dispose();canvas.width=land.w*px;canvas.height=land.h*px;
    }
    const g=canvas.getContext('2d')!;
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);
    g.setTransform(px,0,0,px,0,0);paintStreets(g,plan,0,0,land.w,land.h);
    this.streets.size.value.set(land.w,land.h);
    this.roads.needsUpdate=true;
  }
  private map(source:MapData,tick:number,chart?:DrawContext['chart']){
    const count=chart?.revision??0;
    if(this.lastMap===source&&this.lastTick===tick&&this.lastBuildings===count)return;
    const land=chart?{...source,bAt:chart.footprints}:source;
    this.lastBuildings=count;
    this.lastTick=tick;
    let hash=17;
    for(let i=0;i<land.w*land.h;i++)if(land.explored[i])hash=(Math.imul(hash,31)+i+land.bAt[i]*103)|0;
    if(this.lastMap===source&&hash===this.lastSignature)return;
    if(this.lastMap!==source){this.positions.clear();this.sites.clear();this.lastGeometry=''}
    this.lastMap=source;this.lastSignature=hash;this.shadowKey='';
    this.pave(land,chart?chart.buildings:this.cover.town.map(([x,y,id])=>({x,y,type:id.split('_')[0],owner:0})));
    this.turf.geometry.dispose();this.water.geometry.dispose();
    const terrain=landscape(land);
    this.cropTerrain=terrain.crop;
    this.turf.geometry=terrain.ground;
    this.surfaceHeight=terrain.heightAt;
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
  private place(id:string,v:number,x:number,z:number,y:number,k=1,yaw=0,tone=1,sy=1,hit?:[number,number],house?:number|'-veteran'|'-guard',action?:Action,company?:number){
    const pieces=this.lib.has(id)&&id!=='militia'&&id!=='archers'&&id!=='knights'&&id!=='siege'&&id!=='mill'
      ?[{key:id,x:0,y:0,z:0,scale:1,sy:1,yaw:0}]:design(id,v);
    const c=Math.cos(yaw),s=Math.sin(yaw),animate=!reduce.matches&&tone>.5;
    const time=this.clock;
    let handLift=0,handShift=0;
    const range=this.inField?Math.hypot(x-this.cameraPose.x,z-this.cameraPose.z):Infinity;
    const member=company!==undefined?this.positions.get(company):undefined;
    const close=member ? !!member.detail :
      this.inField?range<(this.cpu?2.55:3.75):this.cameraPose.scale>105;
    const flagScale=action&&this.inField?.64*THREE.MathUtils.smoothstep(range,.38,1.45):1;
    const march=action&&animate?THREE.MathUtils.smoothstep(action.speed,0,1):0;
    for(let i=0;i<pieces.length;i++){
      const p=pieces[i],standard=p.key.startsWith('flag');
      if(standard&&flagScale<.04)continue;
      const outlaw=action?.type==='bandits'||action?.type==='brigands';
      const key=standard&&house!==undefined?'flag'+house:outlaw?action.type:p.key;
      const unit=companyModel.test(key);
      const farTree=!this.inField&&this.cameraPose.scale<68&&/^(fir|oak|hedge)\d/.test(key);
      const batchKey=unit&&!close?key+(member?.overview?'-overview':'-far'):farTree?key+'-horizon':key;
      const batch=this.batch(batchKey);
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
        if(unit)part.y=this.footHeight(part.x,part.z);
        if(standard)part.size*=flagScale;
      }
      if(batch.mesh.customDepthMaterial){
        const phase=time+v*1.87+i*1.37+(action?0:x*.82+z*1.61);
        const bearer=flagScale>=.04&&!!pieces[i+1]?.key.startsWith('flag');
        // Ease out the idle facing as the stride takes over. The planted
        // foot travels straight back along the company's line of march.
        const square=action&&animate&&!bearer ? .91*Math.min(1,action.pull+action.strike+action.brace) : 0;
        part.yaw-=p.yaw*Math.max(march,square);
        if(action?.focus&&!bearer){
          // At eye level even the men on the outside of the rank must face
          // the opponent they are engaging, rather than an offset parallel line.
          const dx=action.focus.x-part.x,dz=action.focus.y-part.z;
          if(dx*dx+dz*dz>.006)part.yaw=Math.atan2(dx,dz);
        }
        const recoil=animate&&this.inField&&company!==undefined?this.eyes!.recoil(company,i):0;
        const acting=action&&recoil>0?{...action,flinch:Math.max(action.flinch,recoil),strike:action.strike*(1-recoil)}:action;
        part.pose=pose(key,phase,acting,bearer,animate,i,unit&&action&&(close||key==='porter')?part:undefined,this.footHeight);
        if(unit&&action){
          if(recoil>0&&key!=="siege"){
            part.pose.arms[3]-=.245*recoil;
            part.pose.balance[0]+=.19*recoil;
          }
          if(this.inField&&company!==undefined)this.eyes!.sightMember(company,i,part.x,part.z,
            part.y+part.size*(key==='knights'?.51:key==='siege'?.21:.305));
          this.contacts.add(key,part.x,part.y,part.z,part.size,part.yaw,part.pose,close,this.footHeight);
        }
        part.y+=part.pose.detail[2]*part.size;
        handLift=part.y-y;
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
        if(march){
          // Rotate the baked hand offset around the carrier, retaining its
          // lateral lane and the independent direction of the cloth.
          const carrier=pieces[i-1],turn=yaw-carrier.yaw*march;
          const dx=k*(p.x-carrier.x),dz=k*(p.z-carrier.z);
          const dc=Math.cos(turn)-c,ds=Math.sin(turn)-s;
          part.x+=dx*dc+dz*ds;
          part.z+=dz*dc-dx*ds;
        }
        if(animate){
          const sway=time*2.19+part.z+.72*part.x;
          part.yaw+=.116*Math.sin(sway);
          if(action)part.roll=.031*Math.sin(sway)+.041*action.speed*Math.sin(action.step)
            +.088*action.flinch-.052*action.strike;
        }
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
        if(this.aim&&/^(fir|oak|hedge)\d/.test(key)){
          part.alpha=Math.min(part.alpha,fieldFoliage(this.eyes!.camera.position,this.aim,
            part.x,part.z,base,radius,height));
        }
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
      const target=part.alpha!==undefined&&part.alpha<1?this.batch(batchKey,true):batch;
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
      .lerp(shade.setHex(hour>12?0xff9a3c:0xffb45e),gold);
    // Separate the directional moonlight from the grey weather wash so
    // terrain relief, armour and roofs still catch light in a valley mist.
    // Overcast softens the shadows but must leave the town bright enough to play.
    sun.intensity=(1.86+1.36*daylight)*(1-.44*cloud)*(1-.18*mist);
    sky.color.setHex(0xd7e6ff).lerp(shade.setHex(0xa7c2ee),storm)
      .lerp(shade.setHex(0x779be0),night).lerp(shade.setHex(0xe89c91),gold*.42);
    sky.groundColor.setHex(0xc2a599).lerp(shade.setHex(0x595781),night);
    sky.intensity=(1.37+.24*night)*(1+cloud*.27);
    rim.color.setHex(0xffe3b7).lerp(shade.setHex(0x96c4ff),night).lerp(shade.setHex(0xe88053),gold);
    rim.intensity=(.69+.95*night)*(1-.45*cloud);
    // The rain scatters cool light back onto exposed leaf and roof edges.
    // Keep the shadowed faces readable as the storm obscures the sun.
    if(storm){
      rim.color.lerp(shade.setHex(0x86c9ff),storm);
      rim.intensity+=storm*(.47+.16*night);
    }
    if(!reduce.matches&&current.flash>.001){
      rim.color.lerp(shade.setHex(0xc6daff),current.flash);
      const flash=current.flash*(app.settings.clarity ? .46 : 1);
      rim.intensity+=2.4*flash;
      sky.intensity+=.57*flash;
    }
    this.renderer.toneMappingExposure=(1+.07*cloud*daylight+.05*night)*(1-.12*current.snow);
    this.haze.color.setHex(0xc8d4cc).lerp(shade.setHex(0x45587c),night).lerp(shade.setHex(0xffb47e),gold*.64);
    const clear=app.settings.clarity;
    this.haze.near=clear?59:49.5-2.4*mist;this.haze.far=clear?85:73-8*mist;
    if(clear){
      // Preserve moonlight colour, window glow and the actual weather.
      sun.intensity+=night*.48+mist*.45;
      sky.intensity+=night*.42+mist*.08;
      rim.intensity+=night*.38;
    }
    // Quantize the solar arc to reuse the shadow texture for nearby frames.
    this.sunAngle=Math.round(48*Math.sin((hour-12)*Math.PI/12));
  }
  private position(x:number,z:number,scale:number,yaw:number,pitch:number,demo:boolean) {
    const w=view.width,h=view.height;
    const budget=this.cpu?(demo?900000:this.inField?147456:410000):(demo?1800000:2050000);
    const preset=app.settings.rendering;
    const adaptive=Math.min(this.cameraScale,this.resolution.factor(!!app.s?.multiplayer,this.inField));
    const quality=demo?1:preset==='battery'?Math.min(.75,adaptive):preset==='quality'&&!this.cpu?Math.min(1.16,adaptive*1.16):adaptive;
    const gpuScale=quality*Math.min(devicePixelRatio||1,2,Math.sqrt(budget/(w*h)));
    if(this.lastScale!==gpuScale||this.renderer.domElement.width!==Math.round(w*gpuScale)||this.renderer.domElement.height!==Math.round(h*gpuScale)){
      this.lastScale=gpuScale;
      this.renderer.setSize(Math.round(w*gpuScale),Math.round(h*gpuScale),false);
      this.shadowKey='';
    }
    const cam=this.camera;
    this.contacts.begin();
    this.discs.begin();
    const dx=w/(2*scale),dy=h/(2*scale);
    const land=this.lastMap!;
    this.cropTerrain?.(this.inField?undefined:groundWindow(x,z,dx,dy/Math.sin(pitch),yaw,land.w,land.h));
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
    const items=this.inField?this.tileList:this.sceneryWindow.select(this.tileList,cx,cz,scale,yaw,pitch,view.width,view.height);
    for(const t of items) {
      if(this.inField){
        const x=t.x-cx,z=t.z-cz;
        if(x*x+z*z>(t.id==='tuft'?16:64))continue;
        if(this.cpu&&!this.eyes!.sees(t.x,t.z,1.35))continue;
      }
      const known=!ctx||ctx.visible(ctx.s,Math.floor(t.x),Math.floor(t.z));
      const height=t.y??altitude(land,t.x,t.z);
      this.place(t.id,t.v,t.x,t.z,height,t.size,t.angle,known?1:ctx?.s.multiplayer?.78:.375,t.stretch);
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
      if(!mesh.instanceColor)mesh.setColorAt(0,this.scratch.setScalar(1));
      const colors=mesh.instanceColor!;
      let start=n,end=-1,paintStart=n,paintEnd=-1,left=-1,right=-1;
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
        if(writeInstance(mesh.instanceMatrix,i,obj.matrix.elements)){
          if(end>=0&&i-end>right-left){left=end;right=i}
          start=Math.min(start,i);end=i;
        }
        this.tint[0]=p.tone;
        this.tint[1]=b.front?p.alpha!:p.tone;
        this.tint[2]=b.front?p.baseAlpha??p.alpha!:p.tone;
        if(writeInstance(colors,i,this.tint)){paintStart=Math.min(paintStart,i);paintEnd=i}
        if(p.hit)pickable=true;
      }
      uploadInstances(mesh.instanceMatrix,start,end,left,right);
      uploadInstances(colors,paintStart,paintEnd);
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
    this.contacts.flush();
    this.discs.flush();
    this.renderer.render(this.scene,this.inField?this.eyes!.camera:this.camera);
    if(shadowPass)this.renderer.info.render.frame++;
  }
  title(time:number) {
    if(!view.width||!view.height)return;
    const size=view.width+'x'+view.height+'@'+devicePixelRatio+'/'+reduce.matches;
    if(this.lastMap===this.cover.land&&this.titleSize===size&&(this.cpu||reduce.matches||time-this.frame<1/24))return;
    this.leaveField();
    this.renderer.shadowMap.enabled=true;
    this.titleSize=size;
    this.frame=time;this.clock=this.phase.value=reduce.matches?0:time;
    const {land,town}=this.cover;
    this.lastGeometry='';
    this.river.hide();
    this.map(land,-1);
    this.snow.amount.value=0;this.prints.hide();
    this.illuminate(skyAt(0,0,{light:'day',weather:'clear'}));
    const wide=view.width>=900, yaw=.463+.176*Math.sin(this.clock*.135);
    const tilt=.597, scale=wide?Math.max(view.width/6.43,view.height/4.95):Math.max(view.width/3.12,view.height/6.08);
    const u=wide?-view.width*.171/scale:0;
    const v=wide?.15:(view.height*.226/scale-.48)/Math.sin(tilt);
    this.position(9.5+u*Math.cos(yaw)+v*Math.sin(yaw),8.5-u*Math.sin(yaw)+v*Math.cos(yaw),scale,yaw,tilt,true);
    this.aim=undefined;
    this.scenery();
    for(const [x,z,id,k,size] of town)this.place(id,k,x+.5,z+.5,0,size);
    this.flush();
  }
  private pausedField='';
  private dye='';
  private originalSilk=new Map<string,THREE.BufferAttribute>();
  private applyLivery(colour:string){
    if(this.dye===colour)return;
    this.dye=colour;
    const tint=new THREE.Color(colour);
    for(const key of ['flag1','flag-guard','flag-veteran']){
      const g=this.lib.get(key)!;
      const attr=g.getAttribute('color') as THREE.BufferAttribute;
      if(!this.originalSilk.has(key))this.originalSilk.set(key,attr.clone());
      const base=this.originalSilk.get(key)!;
      for(let i=0;i<base.count;i++){
        const r=base.getX(i),green=base.getY(i),b=base.getZ(i);
        if(b<=Math.max(r,green))continue;
        const light=b/(key==='flag1'?.38:.29);
        if(colour==='#3b6fd6')attr.setXYZ(i,r,green,b);
        else attr.setXYZ(i,light*tint.r,light*tint.g,light*tint.b);
      }
      attr.needsUpdate=true;
    }
  }
  game(ctx:DrawContext) {
    const {s,time}=ctx, now=battleTime(s);
    this.applyLivery(s.multiplayer?'#3b6fd6':s.kingdoms[0].color);
    if(this.adaptive && app.speed && !s.over && !document.hidden)
      this.resolution.sample(ctx.dt);
    this.phase.value=this.clock=reduce.matches?0:now;
    this.map(s,s.tick,ctx.chart);
    const sightKey=s.multiplayer ? app.onlineSeat+'/'+s.tick+'/'+sightOwners(s,app.onlineSeat) : '';
    const drawLabels=()=>{ drawFieldVeil(s,ctx.g); overlay(ctx); };
    const field=firstPerson(s), leaders=generals(s), leader=leaders[app.onlineSeat];
    if(this.inField!==field)this.shadowKey='';
    this.inField=field;
    this.focus=field&&leader?locked(s,leader):undefined;
    this.renderer.shadowMap.enabled=!(this.cpu&&(field||s.multiplayer));
    this.backdrop.visible=!field;
    if(!field)this.eyes?.hide();
    if(field&&!app.speed&&this.eyes){
      const key=[sightKey,pov.session,now,view.width,view.height,pov.yaw,pov.pitch,
        this.focus?.x,this.focus?.y,this.lastSignature,app.settings.weather,app.settings.light,app.settings.clarity,reduce.matches].join('/');
      if(key===this.pausedField){
        this.eyes.overlay(ctx,this.sky,reduce.matches);
        return;
      }
      this.pausedField=key;
    }else this.pausedField='';
    const [x,z]=field?[leader.x,leader.y]:centre();
    this.cameraScale=1;
    if(this.adaptive&&!field&&!s.multiplayer&&!app.speed&&!s.over&&!document.hidden){
      const pose=[x,z,density(),view.yaw,view.pitch].join('/');
      if(this.pausedPose && this.pausedPose!==pose){
        this.pauseResolution.sample(ctx.dt);
        this.movingUntil=time+.4;
      }
      this.pausedPose=pose;
      if(time<this.movingUntil)this.cameraScale=this.pauseResolution.factor(false,false);
    }else{
      this.pausedPose='';
      this.movingUntil=0;
    }
    if(!field && (this.cpu||!app.speed||reduce.matches)){
      // Keep pointer feedback and the simulation independent of costly CPU
      // rasterization. Any change of framing or placement redraws at once.
      const key=[sightKey,view.width,view.height,x,z,density(),view.yaw,view.pitch,this.cameraScale,app.settings.rendering,this.lastSignature,leaders[0]?.officer?.id,leaders[0]?.rallyUntil,
        app.settings.weather,app.settings.light,app.settings.clarity,app.sel.join(),app.selE,s.buildings.length,s.companies.length,s.ships?.length,app.place?.type,app.place?.x,app.place?.y,app.speed,reduce.matches].join('/');
      const busy=leaders.some(g=>g.hp>0&&(g.owner===app.onlineSeat||ctx.visible(s,Math.floor(g.x),Math.floor(g.y)))&&
          (g.field || g.order!=='hold' || g.rallyUntil>now || g.strikeAt>now || now-g.hurtAt<.5))||
        s.companies.some(c=>c.owner===app.onlineSeat||ctx.visible(s,Math.floor(c.x),Math.floor(c.y)))||
        s.ships?.some(c=>c.owner===app.onlineSeat||ctx.visible(s,Math.floor(c.x),Math.floor(c.y)))||
        s.buildings.some(b=>b.owner===app.onlineSeat&&b.prog<1);
      if(this.lastGeometry===key && ((!app.speed&&this.lastTick===this.drawnTick)||
          (reduce.matches&&this.lastTick===this.drawnTick)||(this.cpu && time-this.updatedAt < (busy ? .12 : .86)))){
        drawLabels();return;
      }
      this.updatedAt=time;this.lastGeometry=key;this.drawnTick=this.lastTick;
    } else this.lastGeometry='';
    this.snow.amount.value=visualSnowCover(s,app.settings.weather);
    this.illuminate(skyAt(now,s.seed,s.multiplayer?{light:app.settings.light}:app.settings,s.time<s.kingdoms[app.onlineSeat].famineUntil));
    this.tracked.clear();
    const {w,h}=field
      ?this.position(x,z,Math.max(view.width,view.height)/13,0,1.25,false)
      :this.position(x,z,density(),view.yaw,view.pitch,false);
    if(field)(this.eyes??=new HeroCamera(this.scene,this.cpu)).enter(ctx,this.sky,reduce.matches,this.haze.color);
    const show=(x:number,z:number)=>{if(field)return Math.hypot(x-leader.x,z-leader.y)<9&&(!this.cpu||this.eyes!.sees(x,z,1.8));const [a,b]=project(x,z);const r=density()*2;return a>=-r&&b>=-r&&a<w+r&&b<h+r};
    const seen=(x:number,z:number)=>s.explored[x+z*s.w]&&show(x+.5,z+.5);
    const mode=field?'field':'map',scale=this.cameraPose.scale;
    const units=s.companies.filter(c=>{
      if(c.hp<=0||c.owner!==app.onlineSeat&&!ctx.visible(s,Math.floor(c.x),Math.floor(c.y)))return false;
      // A pan can temporarily move a known formation out of view without
      // advancing the simulation. Keep that exact stride until the tick ends.
      if(this.positions.get(c.id)?.tick===s.time)this.tracked.add(c.id);
      if(field)return Math.hypot(c.x-x,c.y-z)<9&&this.eyes!.sees(c.x,c.y,1.15);
      const [sx,sy]=project(c.x,c.y);
      return sx>=-scale&&sx<w+scale&&sy>=-scale&&sy<h+1.4*scale;
    });
    const formations=units.map(c=>{
      const item:FormationActor=this.positions.get(c.id)??actor(c,now,s.time);
      const state=battleState(s,c,now);
      const motion=advance(item,c,duel(s,app.onlineSeat)?.pose(c,state,now)??state,now,s.time,reduce.matches);
      this.positions.set(c.id,item);
      this.tracked.add(c.id);
      const id=c.type==='bandits'?'militia':c.type==='brigands'?'archers':c.type;
      const honors=!s.multiplayer&&c.owner===0?c.honors:undefined;
      const v=variant(s.seed,c.id,37),formation=c.tut||honors?.name?withStandard(v):v;
      const house:number|'-veteran'|'-guard'=honors?.name?(honors.beside?'-guard':'-veteran'):c.owner<0?4:[1,0,2,3][c.owner]??0;
      const distance=Math.hypot(item.x-x,item.z-z),held=item.detail===mode;
      // Stagger the change across ranks. A retained mesh has a wider
      // exit threshold to avoid repeated swaps during small pinch gestures.
      const selected=app.sel.includes(c.id)||app.selE===c.id;
      const inspecting=selected&&app.sel.length<=1;
      const close=field ? distance<(this.cpu?2.55:3.75)+(held?.38:0) : closeOnMap(c.id,scale,held,inspecting,units.length);
      const priority=distance-(held?.45:0)-(selected&&!field?2:0);
      const cost=this.cost(c.type,id,formation);
      return {c,item,motion,y:this.footHeight(item.x,item.z),id,formation,house,close,priority,selected,cost};
    });
    chooseDetail(formations,mode,scale,Math.min(w,h)<600,this.cpu);
    if(s.multiplayer&&!field){
      const ranks=formations.filter(f=>f.c.owner===app.onlineSeat).map(f=>f.item);
      spaceRanks(ranks,rank=>rank.z);
    }
    // Use the same interpolated positions as the meshes. Hidden enemies
    // must never reveal their approach by changing the surrounding trees.
    this.aim=field?this.eyes!.visibleAim(ctx):undefined;
    // A backstep can leave melee reach before the bow is ready. Keep
    // already-visible ranks in view during the handover, independently
    // of the equipped weapon. Never add markers or acquire a new lock.
    const look=field&&!this.aim?this.eyes!.camera:undefined;
    let best=Infinity;
    for(const {c,item,y} of formations){
      if(look&&hostile(s,app.onlineSeat,c.owner)){
        const dx=item.x-look.position.x,dz=item.z-look.position.z;
        const depth=dx*Math.sin(pov.yaw)-dz*Math.cos(pov.yaw);
        const offset=Math.abs(dx*Math.cos(pov.yaw)+dz*Math.sin(pov.yaw));
        if(depth>0&&depth<4&&offset<.25+depth*.2&&depth<best){
          const strength=(1-THREE.MathUtils.smoothstep(offset,.13+depth*.08,.25+depth*.2))*
            (1-THREE.MathUtils.smoothstep(depth,3.4,4));
          this.aim={x:item.x,z:item.z,y:y+.3,strength};
          best=depth;
        }
      }
      this.sight.watch(item.x,item.z,y,c.type==='knights'?.42:.32,.57);
    }
    for(const ship of s.ships??[]){
      if(ship.owner!==app.onlineSeat&&!ctx.visible(s,Math.floor(ship.x),Math.floor(ship.y)))continue;
      const bank=ship.id===app.ship&&ship.landing;
      if(bank&&show(bank.x+.5,bank.y+.5))this.sight.watch(bank.x+.5,bank.y+.5,0,.35,.4);
      const {x,y}=shipPose(s,ship,now);
      if(!show(x,y))continue;
      this.sight.watch(x,y,-.067,.4,.61);
    }
    if(!field) for(const h of leaders){
      if(h.hp<=0||!s.kingdoms[h.owner]?.alive||!show(h.x,h.y))continue;
      if(h.owner!==app.onlineSeat&&!ctx.visible(s,Math.floor(h.x),Math.floor(h.y)))continue;
      this.sight.watch(h.x,h.y,this.footHeight(h.x,h.y),.2,.54);
    }
    this.scenery(ctx);
    const porter=(x:number,z:number,h:number,v:number,lit:number)=>{
      if(lit===1&&
          (field?Math.hypot(x-leader.x,z-leader.y)<3.5:density()>83)){
        // Carry a crate out to the stall, stoop, and walk back empty-handed.
        const phase=reduce.matches?0:((now+v*.76)%7)/3.5;
        const stride=phase%1, walk=THREE.MathUtils.smoothstep(stride,.11,.85);
        const speed=Math.sin(Math.PI*walk);
        const tx=x+porterTrip.distance*(phase<1?walk-.5:.5-walk),tz=z+.41;
        const angle=phase<1?Math.PI/2:-Math.PI/2;
        const turn=Math.PI*THREE.MathUtils.smoothstep(stride,.89,1);
        const bend=Math.sin(Math.PI*THREE.MathUtils.smoothstep(stride,.78,.97));
        const load=THREE.MathUtils.smoothstep(stride,.84,.91);
        this.place('porter',v,tx,tz,h,porterTrip.size,angle+turn,lit,1,undefined,undefined,{
          type:'porter',speed,step:walk*4*Math.PI,load:phase<1?1-load:load,bend,
          route:0,charge:0,brace:0,flinch:0,pull:0,strike:0,gain:1,lanes:[]
        });
      }
    };
    for(const b of ctx.chart.buildings){
      if(b.type==='harbor'||!seen(b.x,b.y)) continue;
      const h=altitude(s,b.x,b.y),k=b.type==='keep'?1.12:b.type==='wall'?1:.87;
      const x=b.x+.5,z=b.y+.5,v=variant(s.seed,b.x,b.y);
      const building=b.type!=='cathedral'&&b.prog<1;
      const lit=ctx.visible(s,b.x,b.y)?1:s.multiplayer?.8:.418;
      const record=this.sites.get(b.id);
      if(record&&record.prog<1&&!building&&b.type!=='cathedral'&&b.owner===app.onlineSeat)sfx.built();
      const from=record?(record.tick===s.tick?record.from:record.prog):b.prog;
      const progress=reduce.matches?b.prog:from+(b.prog-from)*Math.min(1,(now-s.time)/DT);
      const level=building?.17+.83*Math.max(0,progress):1;
      this.sites.set(b.id,{prog:b.prog,from,tick:s.tick});
      this.tracked.add(b.id);
      const horizontal=b.type==='wall'&&(ctx.chart.footprints[b.x-1+b.y*s.w]||ctx.chart.footprints[b.x+1+b.y*s.w]);
      const yaw=b.type==='wall'&&!horizontal?Math.PI/2:0;
      this.place(ctx.sprite(s,b),v,x,z,h,k,yaw,lit,level,[x,z]);
      if(building){
        this.place('frame',0,x,z,h,1.49,0,lit,.58+level*.56);
      }
      if((building&&progress>.08&&progress<.96)||b.up!==undefined)
        this.place('hoist',v,x-.028,z+.31,h,.87,0,lit);
      if(building||b.up!==undefined||b.type==='market')porter(x,z,h,v,lit);
    }
    const prop=(id:string,x:number,z:number,k=1)=>{
      if(seen(x,z))this.place(id,variant(s.seed,x,z),x+.5,z+.5,altitude(s,x,z),k,0,ctx.visible(s,x,z)?1:s.multiplayer?.8:.48);
    };
    for(const p of s.sites??[]){
      prop(({village:'cottage_1',abbey:'monastery',shrine:'decor_9',cache:'casks'})[p.sk],p.x,p.y,.88);
      if(p.sk==='village'&&p.friend!==undefined&&seen(p.x,p.y)&&ctx.visible(s,p.x,p.y))
        porter(p.x+.5,p.y+.5,altitude(s,p.x,p.y),variant(s.seed,p.x,p.y),1);
    }
    for(const r of s.sackedVillages??[])if(!ctx.chart.footprints[r.y*s.w+r.x])prop('rubble',r.x,r.y,1.18);
    for(const p of s.camps??[])prop(p.kind==='camp'?'decor_12':'decor_8',p.x,p.y,1.04);
    for(const p of s.proj??[])prop(p.kind==='hold'?'tower_e1':p.kind==='marble'?'quarry_e3':'shrine',p.x,p.y,1.04);
    for(const r of s.rubble)if(s.time-r.t<90&&ctx.visible(s,r.x,r.y)&&!ctx.chart.footprints[r.y*s.w+r.x])prop('rubble',r.x,r.y);
    if(app.place&&app.place.type!=='harbor'&&app.place.x>=0){
      const p=app.place;
      this.place(ctx.sprite(s,{...s.buildings[0],type:p.type,owner:app.onlineSeat,tier:1,stage:1}),variant(s.seed,p.x,p.y),p.x+.5,p.y+.5,altitude(s,p.x,p.y),.83,0,1.5);
    }
    for(const {c,item,motion,y,id,formation,house} of formations){
      const reach=id==='knights'?.076:id==='militia'?.035:id==='siege'?-.028:0;
      const shift=reach*(motion.strike-.38*motion.pull)-.041*motion.flinch;
      const size=s.multiplayer&&!field?rankScale(item.gap):1;
      if(!field){
        const ours=c.owner===app.onlineSeat,picked=ours?app.sel.includes(c.id):app.selE===c.id;
        const radius=(c.type==='knights'?.47:.42)*size;
        this.discs.add(item.x,y,item.z,radius,c.stolen?'#c9995e':s.kingdoms[c.owner]?.color??'#2b2320',hostile(s,app.onlineSeat,c.owner),picked);
      }
      this.place(id,formation,
        item.x+Math.sin(item.angle)*shift,item.z+Math.cos(item.angle)*shift,
        y,.976*size,item.angle,(c.stolen?1.5:c.owner<0?1.15:1.57)*(1+(app.settings.clarity?1.4:1.05)*this.darkness.value),1,[c.x,c.y],house,motion,c.id);
    }
    for(const id of this.sites.keys())if(!this.tracked.has(id))this.sites.delete(id);
    for(const id of this.positions.keys())if(!this.tracked.has(id))this.positions.delete(id);
    const shadowInterval=this.cpu ? 1.8 : this.resolution.scale<1 ? .5 : .25;
    if(time-this.frame>shadowInterval){this.renderer.shadowMap.needsUpdate=true;this.frame=time}
    const riverEye=field?this.eyes!.camera.position:undefined;
    this.river.draw(ctx,now,this.darkness.value,field&&!this.cpu
      ?(x,z)=>show(x,z)&&this.eyes!.sees(x,z,1.8):show,
      riverEye?{x:riverEye.x,z:riverEye.z,range:this.cpu?2.55:3.75}:undefined);
    this.prints.draw(snowTracks(s),s.tick,this.surfaceHeight,this.sky.daylight);
    this.heroes.draw(s,ctx.visible,field?app.onlineSeat:-1,this.darkness.value);
    if(field)this.eyes!.poseHands(ctx,this.sky,reduce.matches);
    this.flush();
    if(field)this.eyes!.overlay(ctx,this.sky,reduce.matches);
    else drawLabels();
  }
  coverOpacity(x:number,z:number,baseY:number,radius:number,modelHeight:number){
    if(this.inField) {
      const eye=this.eyes!.camera.position;
      // Keep the locked opponent readable when looking across a boulder,
      // tree or other decorative cover. The simulation already checks sight.
      let focusOpacity=1;
      if(this.focus){
        const dx=this.focus.x-eye.x,dz=this.focus.y-eye.z;
        const u=((x-eye.x)*dx+(z-eye.z)*dz)/Math.max(.01,dx*dx+dz*dz);
        if(u>0&&u<1.05){
          const rayHeight=eye.y+u*(.26-eye.y);
          const gap=Math.hypot(x-eye.x-u*dx,z-eye.z-u*dz);
          if(baseY<=rayHeight+.26&&baseY+modelHeight>rayHeight-.22){
            focusOpacity=.08+.92*THREE.MathUtils.smoothstep(gap,radius+.04,radius+.24);
          }
        }
      }
      if(baseY+modelHeight<eye.y-.18 || baseY>eye.y+.2)return focusOpacity;
      const gap=Math.hypot(x-eye.x,z-eye.z);
      // Retain the silhouette of individual trunks when stepping behind
      // their branches. Surface opacity recovers gradually with distance.
      const edge=Math.min(.66,radius*1.04);
      return Math.min(focusOpacity,.1+.9*THREE.MathUtils.smoothstep(gap,edge,edge+.15));
    }
    return this.sight.opacity(x,z,baseY,radius,modelHeight);
  }
  companyGap(id:number){return this.positions.get(id)?.gap}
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
    this.prints.dispose();this.snow.dispose();
    this.contacts.dispose();
    this.discs.dispose();
    this.heroes.dispose();this.eyes?.dispose();
    this.river.dispose();this.coverPass.dispose();
    for(const geo of this.lib.values())geo.dispose();
    for(const mesh of [this.turf,this.water,this.backdrop]){mesh.geometry.dispose();(mesh.material as THREE.Material).dispose()}
    this.sun.shadow.dispose();
    this.roads.dispose();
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
