import { app } from '../app';
import { duel } from '../sim/duel';
import { uniforms, type Livery } from './marshal-motion';
import { gesture } from './hero-motion';
import * as T from 'three';
import type { State } from '../sim/sim';
import { pov } from '../hero-view';
import { battleTime } from './time';

import { weapon,level,type Weapon } from '../sim/armory';
import { shield,vambrace,gauntlet,armament,shaft,tendon,flex,windlass } from './hero-weapons';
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
  private up=new T.Vector3(0,1,0);
  private contact=new T.Quaternion();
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
    const {u,v,reach,pitch,roll,twist,aim,kick,guard,rebound}=action;
    const signal=now-pov.signal;
    const raise=still||d?.attacking(now)?0:smooth(signal/.24)*smooth((1.12-signal)/.56);
    const motion=still||pov.reduced?0:1;
    const step=motion*Math.sin(this.stride)*this.gait,bob=motion*Math.cos(this.stride*2)*this.gait;
    const breath=motion*Math.sin(now*2.22);
    const aspect=this.camera.aspect,depth=.19;
    const h=depth*Math.tan(this.camera.fov*Math.PI/360),w=h*aspect;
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
    let open=equip;
    if(ranged){
      // Both nocks follow the string. On the crossbow the latch first
      // catches the string; only then can a bolt settle between the rails.
      const draw=d?.drawing?d.draw(now):0,release=now-(d?.fired??-100);
      const fired=release>=0 && release<.6 && !d?.drawing;
      const recoil=!still&&fired?Math.sin(12*release)*smooth((.39-release)/.35):0;
      const lock=fired?smooth((.44-release)/.35):smooth(draw/.94);
      const flexion=fired?smooth((.074-release)/.074):bolt?smooth(draw/.68):smooth((draw-.16)/.84);
      flex(this.string.geometry,flexion);
      flex(this.right.geometry,flexion);
      this.arrow.visible=!!d?.drawing&&(!bolt||draw>.56);
      const load=bolt?1-smooth((draw-.56)/.29):1-smooth(draw/.19);
      const nockX=bolt?0:14,nockY=bolt?77:55,nockZ=bolt?-192+246*flexion:110+296*flexion;
      this.arrow.position.set(nockX+38*load,nockY+(bolt?114:52)*load,nockZ+44*load);
      this.arrow.rotation.set(.11*load,-.22*load,.35*load);
      const stop=1-lock;
      // Leave room behind the nock on narrow, high-FOV screens.
      const grip=bolt?.96:1.36+.44*narrow;
      const offset=bolt?.22*stop+.14:-.18*stop-.115-.045*narrow;
      const lift=bolt?-.65+.22*lock:-.44+.19*lock;
      this.right.position.set(w*grip*(offset+.6*sway*stop+goalX*lock*.65),
        h*grip*(lift+heave*stop-.08*flinch+.15*guard+goalY*lock*.65-equip*1.06),
        -depth*grip+.016*recoil);
      this.right.rotation.set((bolt?.14:.016)+.13*recoil-.21*guard-.28*equip,
        (bolt?.36:.97-.18*narrow)*stop+(bolt?.109:.48-.17*narrow)*lock+motion*this.lag-.32*guard,
        (bolt?-.13:.29)*stop+(bow?.12:0)+.04*step+.76*guard+.19*flinch-.44*equip,'ZXY');
      if(bow){
        this.support.position.set(0,0,0);
        // The string fingers peel open on release, following through
        // towards the jaw rather than chasing the arrow forward.
        const follow=fired?smooth((.44-release)/.32):0;
        const recede=d?.drawing?load:1-follow;
        this.glove.position.set(30+180*recede+58*follow,42-230*recede,
          fired?152+251*follow:nockZ+42*recede);
        this.glove.rotation.set(.09,.07,-.17-.83*recede);
        open=d?.drawing?load:Math.max(0,follow-.08);
      }else{
        this.drum.rotation.x=-turn*2*flexion;
        const crank=smooth(draw/.07)*smooth((.71-draw)/.085);
        const loading=smooth((draw-.61)/.09)*smooth((.99-draw)/.13);
        this.support.position.set(-73*crank-20*loading,
          14+(35-34*Math.cos(this.drum.rotation.x))*crank+90*loading,
          -156+(186-34*Math.sin(this.drum.rotation.x))*crank+183*loading);
        this.support.rotation.set(1.43*(1-crank-loading),0,-1.5*crank);
      }
    }else{
      const spear=kind==='spear',axe=kind==='axe';
      const block=this.left.visible?0:guard*free;
      const extra=spear?.56:axe?.3:0;
      // Present the edge of the axe to the target. The spear loads
      // beside the hip and drives through the eye line rather than sweeping.
      const tilt=free*(spear?-.59:axe?-.14:-.13);
      const sweep=free*(spear?.71:axe?.5:.31);
      this.right.position.set(w*reach*(u*.84+goalX*aim*.84+free*sway-.14*block),
        h*reach*(v+goalY*aim*.84+free*(.085+heave+settle-.25*flinch+.32*block-1.42*equip)),
        -depth*reach+.014*kick-.027*extra*free);
      this.right.rotation.set(pitch+tilt+.039*step+.23*raise+.38*block-.31*equip+.17*flinch,
        twist+motion*this.lag*2+.15*block,.054*step+.33*raise+settle*3+roll+sweep+
        .44*running+.74*block-.88*equip+.29*flinch,'ZXY');
      // Use the actual length of each blade for the contact solve.
      if(aim>0){
        const grip=this.right.position;
        this.anchor.set(w*goalX,h*goalY,-depth).normalize();
        const near=this.anchor.dot(grip);
        const length=this.right.scale.x*(spear?951:axe?390:597);
        const out=Math.sqrt(Math.max(.00001,length**2+near*near-grip.lengthSq()));
        this.anchor.multiplyScalar(near+out).sub(grip).normalize();
        this.contact.setFromUnitVectors(this.up,this.anchor);
        this.right.quaternion.slerp(this.contact,aim);
      }
      this.support.position.set(0,spear?219-55*aim:116,0);
    }
    flex(this.glove.geometry,open);
    this.forearm(this.arm,this.glove,1,w,h,unit,aim);
    if(this.sleeve.visible)this.forearm(this.sleeve,this.support,-1,w,h,unit,aim);
    this.left.position.set(w*(-.77-.031*step-motion*this.lag*.8+(.245-.075*narrow)*guard-(.07+.26*narrow)*aim+.025*raise),
      h*(-.79-.038*bob+.013*breath+.51*guard-(.09+.18*narrow)*aim+.145*raise-.10*rebound-1.07*equip-.15*flinch),
      -depth+.022*guard+.044*rebound);
    this.left.rotation.set(-.24+.31*guard+.54*rebound,.7+.048*step-.29*guard,.23-.32*guard-.21*rebound);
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
