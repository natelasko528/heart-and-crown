import { app } from '../app';
import { duel } from '../sim/duel';
import { uniforms, type Livery } from './marshal-motion';
import { gesture, archery } from './hero-motion';
import * as T from 'three';
import type { State } from '../sim/sim';
import { pov } from '../hero-view';
import { battleTime } from './time';

import { weapon,level,type Weapon } from '../sim/armory';
import { shield,vambrace,gauntlet,armament,shaft,tendon,flex,windlass,arrowRestX } from './hero-weapons';
const turn=Math.PI*2;

// Woven backing, tarnish and fine scored lines in the moving mesh's
// own coordinates. One small repeating surface for all three objects.
function brushedSurface(){
  const size=256, pixels=new Uint8Array(size*size*4);
  let seed=19;
  const noise=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  for(let y=0;y<size;y++){
    const nap=noise();
    for(let x=0;x<size;x++){
      const i=4*(y*size+x),fleck=noise();
      pixels[i]=135+nap*42+fleck*68;
      pixels[i+1]=110+fleck*85+Math.sin(x*turn/4)*Math.sin(y*turn/4)*45;
      pixels[i+2]=55+noise()*198;
      pixels[i+3]=255;
    }
  }
  for(let n=0;n<300;n++){
    const u=noise()*size,v=noise()*size,a=noise()*Math.PI;
    const len=2+noise()**4*58;
    for(let j=0;j<len;j++){
      const i=4*(((v+Math.sin(a)*j&255)*size)+(u+Math.cos(a)*j&255));
      pixels[i]=n%3?61:252;
      pixels[i+2]=n%3?12:255;
    }
  }
  const surface=new T.DataTexture(pixels,size,size);
  surface.wrapS=surface.wrapT=T.RepeatWrapping;
  surface.minFilter=T.LinearMipmapLinearFilter;surface.magFilter=T.LinearFilter;
  surface.generateMipmaps=surface.needsUpdate=true;
  return surface;
}

const surfaceShader=`
  uniform sampler2D handSurface;
  varying vec4 finish;
  vec3 patina(){
    vec3 axis=abs(cross(dFdx(finish.xyz),dFdy(finish.xyz)));
    vec2 uv=axis.y>max(axis.x,axis.z)?finish.xz:(axis.z>axis.x?finish.xy:finish.zy);
    vec3 scratch=texture2D(handSurface,uv/232.).rgb;
    vec3 relief=texture2D(handSurface,(uv+vec2(28.,-42.))/1180.).rgb;
    float cloth=.41+.89*scratch.g;
    float steel=.18+.98*scratch.r;
    float burnish=.63+.61*relief.b;
    float albedo=mix(cloth,steel,finish.w)*burnish;
    return vec3(albedo,albedo*(.95+.08*relief.r),albedo*(.91+.16*relief.b));
  }`;

const smooth=(t:number)=>T.MathUtils.smoothstep(t,0,1);
export class HeroHands {
  private tile=brushedSurface();
  private material=new T.MeshPhongMaterial({
    vertexColors:true,specular:0xb0a492,shininess:34,
  });
  private right=new T.Mesh(armament('sword','rowan',0),this.material);
  private kind:Weapon='sword';
  private rank=0;
  private equipAt=-100;
  private glove=new T.Mesh(gauntlet(),this.material);
  private support=new T.Mesh(gauntlet(),this.material);
  private sleeve=new T.Mesh(vambrace(),this.material);
  private drum=new T.Mesh(windlass('rowan'),this.material);
  private string=new T.Mesh(tendon(false),this.material);
  private arrow=new T.Mesh(shaft(false),this.material);
  private arm=new T.Mesh(vambrace(),this.material);
  private anchor=new T.Vector3();
  private axis=new T.Vector3(0,0,1);
  private left=new T.Mesh(shield(),this.material);
  private time=-1;
  private stride=0;
  private yaw=0;
  private lag=0;
  private id:Livery='rowan';
  private edge=new T.Vector3();
  private contact=new T.Quaternion();
  private neutral=new T.Quaternion();
  private gait=0;
  private session=-1;
  private brightness={value:1};
  constructor(private camera:T.PerspectiveCamera,software=false){
    // Hand and weapon draws occupy a narrow depth interval at the eye. This
    // keeps all overlapping fingers depth-tested without clearing the map.
    this.material.flatShading=false;
    this.material.side=T.FrontSide;
    this.material.fog=false;
    this.material.transparent=!software;
    this.material.customProgramCacheKey=()=>software?'hands-cpu':'hands-gpu';
    this.material.onBeforeCompile=shader=>{
      shader.uniforms.handSurface={value:this.tile};
      if(software){
        // Software WebGL spends most of its time shading the overlapping
        // bevels. Light them once per vertex, still using the actual pose.
        shader.uniforms.day=this.brightness;
        shader.vertexShader=`
          uniform float day;
          varying vec4 finish;
          varying vec3 tint;
          attribute float polish;
          void main(){
            finish=vec4(position,polish);
            vec3 n=normalize(normalMatrix*normal);
            float key=max(0.,dot(n,normalize(vec3(-.65,.92,.6))));
            float glint=pow(max(0.,dot(n,normalize(vec3(-.44,.62,1.)))),19.);
            vec3 sky=mix(vec3(.06,.038,.028),vec3(.22,.29,.39),smoothstep(.14,.52,n.y));
            vec3 fill=sky*pow(1.-abs(n.z),1.5)*polish;
            tint=day*((.30+.18*n.y+key*.97)*color.rgb+fill+vec3(glint*polish*.73));
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            gl_Position.z = .025*gl_Position.z-.975*gl_Position.w;
          }`;
        shader.fragmentShader=surfaceShader+`varying vec3 tint;
          void main(){
            gl_FragColor=vec4(tint*patina(),1.);
            #include <colorspace_fragment>
          }`;
        return;
      }
      shader.fragmentShader=surfaceShader+"\n"+shader.fragmentShader.replace('#include <specularmap_fragment>',
        '#include <specularmap_fragment>\n vec3 wear=patina();diffuseColor.rgb*=wear;specularStrength*=finish.w*wear.r;');
      shader.vertexShader='attribute float polish;varying vec4 finish;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\n finish=vec4(position,polish);'
      ).replace('#include <project_vertex>',
        '#include <project_vertex>\n gl_Position.z = .025 * gl_Position.z - .975 * gl_Position.w;');
    };
    camera.layers.enable(1);
    this.right.name='Weapon grip';
    this.arrow.name='Loaded shaft';
    this.arm.name='Right vambrace';
    this.sleeve.name='Left vambrace';
    this.camera.add(this.arm,this.right,this.left,this.sleeve);
    this.right.add(this.glove,this.support,this.string,this.arrow,this.drum);
    this.drum.position.set(0,49,30);
    this.support.scale.x=-1;
    for(const mesh of [this.arm,this.right,this.left,this.sleeve,...this.right.children]){
      mesh.layers.set(1);
      mesh.renderOrder=software?-50:100;
      mesh.frustumCulled=false;
    }
  }
  update(s:State,still:boolean,daylight:number,travelled:number,goalX=0,goalY=0){
    this.brightness.value=.49+.51*daylight;
    const now=battleTime(s);
    const dt=this.session===pov.session?Math.max(0,Math.min(.1,now-this.time)):0;
    const d=duel(s,app.onlineSeat), id=app.onlineSeat?s.kingdoms[app.onlineSeat].personality:d?.hero.officer?.id??'rowan';
    const kind=d?weapon(d.hero):'sword',rank=d?level(d.hero):0;
    const bolt=kind==='crossbow',bow=kind==='bow',ranged=bolt||bow;
    if(id!==this.id || kind!==this.kind || rank!==this.rank){
      this.right.geometry.dispose();
      this.right.geometry=armament(kind,id,rank);
      if(id!==this.id){
        this.left.geometry.dispose();
        this.left.geometry=shield(id);
        this.drum.geometry.dispose();
        this.drum.geometry=windlass(id);
      }
      if(kind!==this.kind&&ranged){
        this.arrow.geometry.dispose();
        this.string.geometry.dispose();
        this.arrow.geometry=shaft(bolt);
        this.string.geometry=tendon(bolt);
      }
      this.kind=kind;this.rank=rank;this.id=id;
    }
    this.left.visible=kind==='sword';
    this.support.visible=this.sleeve.visible=!this.left.visible;
    this.arrow.visible=this.string.visible=ranged;
    this.drum.visible=bolt;
    if(this.session!==pov.session)this.equipAt=now;
    const weight=uniforms[id].weight;
    if(this.session!==pov.session||still){
      this.yaw=pov.yaw;
      this.stride=this.gait=this.lag=0;
    }
    this.session=pov.session;
    this.time=now;
    if(dt>0&&!still){
      const turn=pov.yaw-this.yaw;
      this.lag=T.MathUtils.clamp(this.lag*Math.exp(-12*dt)+Math.sin(turn)*.22,-.078,.078);
      this.yaw=pov.yaw;
      this.gait+=(Math.min(1,travelled/dt)-this.gait)*(1-Math.exp(-12*dt));
      if(travelled<1)this.stride+=travelled*Math.PI/.48;
    }
    const action=gesture(d,now,still);
    const {u,v,reach,pitch,roll,twist,aim,kick,guard,rebound,sliceX,sliceY,drive,brace}=action;
    const signal=now-pov.signal;
    const raise=still||d?.attacking(now)?0:smooth(signal/.24)*smooth((1.12-signal)/.56);
    const motion=still||pov.reduced?0:1;
    const step=motion*Math.sin(this.stride)*this.gait,bob=motion*Math.cos(this.stride*2)*this.gait;
    const breath=motion*Math.sin(now*2.22);
    const aspect=this.camera.aspect,depth=.19;
    const h=depth*Math.tan(this.camera.fov*Math.PI/360)/this.camera.zoom,w=h*aspect;
    const unit=.00264*Math.min(h,w*1.65);
    this.right.scale.setScalar(unit*1.10);
    const narrow=smooth((1.18-aspect)/.72);
    this.left.scale.setScalar(unit*(1.04-.28*narrow));
    const free=1-aim,settle=(1-weight)*.34;
    const age=now-Math.max(this.equipAt,d?.equipped??-100);
    const equip=still?0:1-smooth(age/.36);
    const hurt=now-(d?.stagger??-100);
    const flinch=motion*free*smooth(hurt/.08)*smooth((.44-hurt)/.3);
    const running=motion*(pov.sprinting?this.gait:0)*free;
    const sway=.031*step-motion*this.lag-.13*raise+.09*guard-.17*running;
    const heave=.017*breath+.035*bob+.47*raise-.074*guard-.12*running;
    this.glove.position.set(0,0,0);
    this.glove.rotation.set(0,0,0);
    this.support.rotation.set(0,0,0);
    let loosen=0;
    let open=equip;
    if(ranged){
      const {lock,recoil,flexion,loaded,load,follow,crank,feed,release,fired,line,bank,lift,across}=archery(d,now,bolt,still);
      flex(this.string.geometry,flexion);
      flex(this.right.geometry,flexion);
      this.arrow.visible=loaded;
      const nockX=bolt?0:arrowRestX,nockY=bolt?77:55,nockZ=bolt?-192+246*flexion:110+296*flexion;
      // Bring the arrow up from the belt, or lay the bolt down from the
      // free side of the stock after the pawl has caught.
      const arc=Math.sin(Math.PI*load);
      const x=nockX+(bolt?-156:176)*load+(bolt?-32:21)*arc+line*arc*42;
      const y=nockY-(bolt?20:240)*load+(bolt?96:22)*arc+line*arc*48;
      const z=nockZ+(bolt?5:44)*load;
      this.arrow.position.set(x,y,z);
      this.arrow.rotation.set((bolt?-.12:.33)*load,(bolt?.21:-.34)*load,.35*load);
      const stop=1-lock;
      const grip=bolt?.96:1.36+.44*narrow;
      const offset=bolt?.22*stop+.14:.14+.1*stop;
      const height=bolt?-.65+.28*lock:-.51+.31*lock;
      const winding=still?0:crank*Math.sin(turn*2*flexion);
      const strain=motion*lock*(bow?stop:1)*(.006*breath+.008*Math.sin(now*4.1));
      const settleBow=bow&&!still&&fired?Math.sin(Math.PI*smooth((release-.046)/.415)):0;
      this.right.position.set(w*grip*(offset+across+.6*sway*stop+goalX*lock*.65+.013*winding-.066*settleBow),
        h*grip*(height+lift+heave*stop-.08*flinch+.15*guard+goalY*lock*.65-equip*1.06
          +strain+.018*winding-.082*crank-.10*settleBow),
        -depth*grip+(bolt?.033:.018)*recoil-.009*lock);
      this.right.rotation.set((bolt?.14:.016+.264*lock)+(bolt?.144:.075)*recoil+.22*rebound-.21*guard-.28*equip
          -.075*crank-.17*settleBow+strain,
        (bolt?.36:.68-.16*narrow)*stop+(bolt?.109:.31-.065*narrow)*lock+motion*this.lag*stop-.32*guard,
        (bolt?-.13:-.35)*stop+(bow?.12:0)+.04*step*stop+.76*guard+.19*flinch-.44*equip
          +.21*crank+.035*winding+.15*feed+.14*settleBow-.17*rebound,'ZXY');
      if(bank){
        // Pivot around the arrow/rail rather than the fist. The line
        // of fire remains fixed when the limbs roll to either side.
        this.anchor.set(nockX,nockY,0).multiplyScalar(this.right.scale.x);
        this.anchor.sub(this.edge.copy(this.anchor).applyAxisAngle(this.axis,bank));
        this.right.position.add(this.anchor.applyQuaternion(this.right.quaternion));
        this.right.rotateZ(bank);
      }
      // Sight along the shaft. Project the line back from its tip toward
      // the fingers and leave a small gap before the centre mark. Keeping
      // the anchor at full draw lets the arrow slide past it on release.
      if(lock>0){
        this.anchor.set(nockX,nockY,(bolt?54:406)-(bolt?361:493))
          .multiplyScalar(this.right.scale.x).applyQuaternion(this.right.quaternion).add(this.right.position);
        const scale=-this.anchor.z/depth;
        if(bow){
          this.edge.copy(this.axis).applyQuaternion(this.right.quaternion);
          const gap=scale*Math.min(w,h)*(.055+.015*narrow)/Math.max(.01,Math.hypot(this.edge.x,this.edge.y));
          this.right.position.x+=lock*(this.edge.x*gap-this.anchor.x);
          this.right.position.y+=lock*(this.edge.y*gap-this.anchor.y);
        }else{
          this.right.position.x+=lock*(w*goalX*.8*scale-this.anchor.x);
          const align=lock*(fired?1-smooth(release/.04):1);
          this.right.position.y+=align*(h*scale*(goalY*.8-.042)-this.anchor.y);
        }
      }
      if(bow){
        this.support.position.set(0,0,0);
        this.support.rotation.y=-.14*lock;
        // Anchor at the jaw. Once the fingers uncurl, the hand continues
        // backwards independently while the bow arm holds its line.
        const peel=fired?smooth(release/.075)*follow:0;
        const relaxed=fired?1-follow:load;
        this.glove.position.set(fired?nockX+16+176*relaxed+(56-21*line)*peel:x+16,
          fired?42-240*relaxed+(13+30*line)*peel:y-13,
          fired?154+252*follow+34*peel:z);
        this.glove.rotation.set(.09+.13*peel,.07-.26*peel,-.17-.83*relaxed-.21*peel);
        open=peel+relaxed*.48;
      }else{
        // The ratchet stays latched when the bolt leaves the track.
        this.drum.rotation.x=-turn*2*(fired?1:flexion);
        const angle=this.drum.rotation.x,rest=1-crank-feed;
        this.support.position.set(-73*crank+(x-12)*feed,
          14*rest+(49-34*Math.cos(angle))*crank+(y+19)*feed,
          -156*rest+(30-34*Math.sin(angle))*crank+(z-35)*feed);
        this.support.rotation.set(1.43*rest+.19*feed,.21*feed,-1.5*crank-.78*feed);
        loosen=.64*Math.sin(Math.PI*crank)+.52*Math.sin(Math.PI*feed)+.28*feed;
      }
    }else{
      const spear=kind==='spear',axe=kind==='axe';
      const block=this.left.visible?0:guard*free;
      const extra=spear?.56:axe?.3:0;
      // Present the edge of the axe to the target. The spear loads
      // beside the hip and drives through the eye line rather than sweeping.
      const tilt=free*(spear?-.59:axe?-.14:-.13);
      const sweep=free*(spear?.71:axe?.5:.31);
      // Keep the resting sword clear of the target on portrait screens.
      // At contact the existing grip and blade arc remain unchanged.
      const clearSight=kind==='sword'?.24*narrow*free*(1-block):0;
      this.right.position.set(w*reach*(u*.84+goalX*aim*.84+free*sway+clearSight-.14*block+.035*kick),
        h*reach*(v+goalY*aim*.84-.038*kick+free*(.085+heave+settle-.25*flinch+.32*block-1.42*equip)),
        -depth*reach+.023*kick-.027*extra*free+.025*rebound*block);
      this.right.rotation.set(pitch+tilt+.039*step+.23*raise+(.38+.24*rebound)*block-.31*equip+.17*flinch,
        twist+motion*this.lag*2+.15*block+.12*kick,.054*step+.33*raise+settle*3+roll+sweep+
        .44*running+.74*block-.88*equip+.29*flinch,'ZXY');
      // Correct the animated wrist by the smallest rotation that brings
      // the working edge onto the projected contact. Preserve rotation
      // around the blade, especially during the bearded axe chop.
      if(aim>0){
        const grip=this.right.position;
        this.anchor.set(w*(goalX+sliceX),h*(goalY+sliceY),-depth).normalize();
        const near=this.anchor.dot(grip);
        this.edge.set(axe?-158:0,spear?951:axe?357:d?.form==='point'?597:472,0);
        const length=this.right.scale.x*this.edge.length();
        const out=Math.sqrt(Math.max(.00001,length**2+near*near-grip.lengthSq()));
        this.anchor.multiplyScalar(near+out).sub(grip).normalize();
        this.edge.normalize().applyQuaternion(this.right.quaternion);
        this.contact.setFromUnitVectors(this.edge,this.anchor);
        this.contact.slerp(this.neutral,1-aim);
        this.right.quaternion.premultiply(this.contact);
      }
      // Let the shaft slip through the forward hand during extension.
      // A two-handed chop chokes up on the lift and closes down at impact.
      const slide=spear?(d?.form==='highThrust'?61:d?.form==='lowLunge'?109:86)*drive:
        axe?(d?.form==='risingHook'?36:23)*brace+14*drive:0;
      this.support.position.set(0,spear?247-slide:141+slide,0);
      this.support.rotation.y=.14*brace-.18*drive;
      loosen=(spear?.27:axe?.16:0)*Math.abs(brace);
    }
    flex(this.support.geometry,loosen);
    flex(this.glove.geometry,open);
    this.forearm(this.arm,this.glove,1,w,h,unit,aim);
    if(this.sleeve.visible)this.forearm(this.sleeve,this.support,-1,w,h,unit,aim);
    this.left.position.set(w*(-.77-.10*brace*(1-guard)-.031*step-motion*this.lag*.8+(.245-.075*narrow)*guard-(.07+.26*narrow)*aim+.025*raise),
      h*(-.79+.095*brace*(1-guard)-.038*bob+.013*breath+.51*guard-(.09+.18*narrow)*aim+.145*raise-.10*rebound-1.07*equip-.15*flinch),
      -depth+.022*guard+.044*rebound);
    this.left.rotation.set(-.24-.09*brace+.31*guard+.54*rebound,.7+.048*step-.29*guard,.23-.32*guard-.21*rebound);
  }
  private forearm(arm:T.Mesh,hand:T.Mesh,side:number,w:number,h:number,unit:number,aim:number){
    // Attach to the moving wrist and solve the other end below the shoulder.
    arm.position.set(24*side,-4,18).applyQuaternion(hand.quaternion)
      .add(hand.position).multiplyScalar(this.right.scale.x)
      .applyQuaternion(this.right.quaternion).add(this.right.position);
    this.anchor.set(w*side*(side<0?.77:1.12),-h*((side<0?1.85:1.38)+.35*aim),-.045).sub(arm.position).normalize();
    arm.quaternion.setFromUnitVectors(this.axis,this.anchor);
    arm.scale.setScalar(unit);
  }
  dispose(){
    this.camera.remove(this.arm,this.right,this.left,this.sleeve);
    this.camera.layers.disable(1);
    for(const part of [this.right,this.arm,this.left,this.glove,this.support,this.arrow,this.string,this.sleeve,this.drum]){
      part.geometry.dispose();
    }
    this.tile.dispose();
    this.material.dispose();
  }
}
