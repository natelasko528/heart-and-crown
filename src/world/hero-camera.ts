import { app } from '../app';
import { sfx } from '../audio';
import { weapon,weapons } from '../sim/armory';
import { duel } from '../sim/duel';
import { bowFocus, gesture } from './hero-motion';
import { HeroHands } from './hero-hands';
import * as T from 'three';
import { strikeTarget, GENERAL, generals, generalName } from '../sim/generals';
import { hostile } from '../sim/sim';
import { DT } from '../sim/data';
import { atmosphere } from '../atmosphere';
import { pov } from '../hero-view';
import { altitude } from './ground';
import { type DrawContext, view } from './view';
import { battleTime } from './time';
import { type Sky } from '../sky';

// A horizon beyond explored terrain. World directions are stable as the
// player looks around. Only game time drives the sky and walking cadence.
function horizon() {
  const mat = new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false, fog:false,
    uniforms:{
      air:{value:new T.Color()}, tint:{value:new T.Color()}, light:{value:new T.Vector3()},
      night:{value:0}, clock:{value:0}, cloud:{value:0}, flash:{value:0},
    },
    vertexShader:`varying vec3 ray;
      void main(){ ray=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec3 ray;
      uniform vec3 air,tint,light; uniform float night,clock,cloud,flash;
      float rand(vec2 p){return fract(sin(dot(p,vec2(37.3,91.7)))*41231.73);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(rand(i),rand(i+vec2(1,0)),f.x),mix(rand(i+vec2(0,1)),rand(i+1.),f.x),f.y);
      }
      float fb(vec2 p){return .54*noise(p)+.27*noise(p*2.1)+.13*noise(p*4.35)+.06*noise(p*8.7);}
      void main(){
        vec3 d=normalize(ray);
        float v=max(.0,d.y),a=smoothstep(.0,.65,v);
        vec3 color=mix(air,tint,a);
        vec2 skyUV=d.xz/(.12+v)+vec2(.019*clock,0.);
        float cover=smoothstep(.43-.24*cloud,.85-.34*cloud,fb(1.8*skyUV));
        float disk=max(.0,dot(d,normalize(light)));
        vec3 beam=mix(vec3(1.,.81,.5),vec3(.7,.87,1.),night);
        color+=beam*(pow(disk,44.)*.38+pow(disk,980.)*.80+smoothstep(.99921,.99934,disk)*1.6)*(1.-cloud*.87);
        vec2 p=d.xz/(.55+v)*245.; float star=rand(floor(p));
        color+=vec3(.9,.94,1.)*night*smoothstep(.996,1.,star)*(1.-smoothstep(.05,.27,length(fract(p)-.5)))*a;
        color=mix(color,air*(1.1-.47*cloud+.18*noise(6.*skyUV)),cover*smoothstep(.003,.16,v));
        float ridge=.075*fb(8.*d.xz)+.018*noise(d.xz*55.);
        color=mix(air*.74,color,smoothstep(ridge-.01,ridge+.002,d.y));
        color=mix(air,color,smoothstep(-.15,.032,d.y));
        color+=vec3(.35,.53,.78)*flash;
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  });
  const sky=new T.Mesh(new T.SphereGeometry(22,32,18),mat);
  // Fill only the pixels still showing sky after the opaque world pass.
  sky.renderOrder=20;
  return sky;
}

export class HeroCamera {
  readonly camera = new T.PerspectiveCamera(69,1,.014,30);
  private travelled=0;
  private closest=Infinity;
  private target?:number;
  private memberIndex=-1;
  private previous=-1;
  private contactIndex=-1;
  private contactCompany?:number;
  private response=0;
  private focused=false;
  recoil(company:number,index:number){
    if(company!==this.contactCompany||this.contactIndex<0)return 0;
    return index===this.contactIndex?this.response:0;
  }
  private focus?:{x:number;y:number};
  visibleAim(ctx:DrawContext){
    const p=this.focus;
    if(!p||!ctx.visible(ctx.s,Math.floor(p.x),Math.floor(p.y)))return;
    return {x:p.x,z:p.y,y:.3+Math.max(0,altitude(ctx.s,p.x,p.y))};
  }
  private member?:{x:number;y:number;height:number};
  private locked?:{x:number;y:number;height:number};
  private lastContact=-100;
  // The simulation targets a company. Use one of its visible members
  // for the hand arc and sparks, even if the formation has an open centre.
  sightMember(id:number,index:number,x:number,z:number,height:number){
    if(id!==this.target)return;
    const q=this.screen.set(x,height,z).project(this.camera);
    if(Math.abs(q.z)>1||Math.abs(q.x)>1||Math.abs(q.y)>1)return;
    const distance=Math.hypot(x-this.camera.position.x,z-this.camera.position.z);
    const score=Math.hypot(q.x*this.camera.aspect,q.y)+.68*distance+
      (q.x<-.2?.06:0)-(index===this.previous?.06:0);
    if(score<this.closest){
      this.closest=score;
      this.member={x,y:z,height};this.memberIndex=index;
    }
  }
  poseHands(ctx:DrawContext,sky:Sky,still:boolean){
    const {s}=ctx,d=duel(s,app.onlineSeat);
    const focus=this.focus;
    const recent=!!d?.hit&&battleTime(s)-d.contact<.42;
    if(d?.resolved&&d.contact!==this.lastContact){
      this.locked=this.member;this.contactIndex=this.memberIndex;this.contactCompany=this.target;
      this.lastContact=d.contact;
    }
    let x=0,y=0;
    if(focus){
      const p=(recent?this.locked:this.member)??focus;
      const height='height' in p?Number(p.height):.32+Math.max(0,altitude(s,p.x,p.y));
      const q=this.screen.set(p.x,height,p.y).project(this.camera);
      if(Math.abs(q.z)<1){
        x=T.MathUtils.clamp(q.x,-.77,.77);
        y=T.MathUtils.clamp(q.y,-.66,.66);
      }
    }
    // Arrows leave on the player's heading. A nearby formation member
    // can move the damage number, but must never pull the sight off axis.
    const bow=d?.swungWeapon==='bow';
    if(focus||this.focused){
      const left=(50+50*x).toFixed(2)+'%',top=(50-50*y).toFixed(2)+'%';
      const marker=document.getElementById('hero-aim'),amount=document.getElementById('hero-impact');
      if(marker){marker.style.left=bow?'50%':left;marker.style.top=bow?'50%':top}
      if(amount){amount.style.left=left;amount.style.top='calc('+top+' + 27px)'}
    }
    this.focused=!!focus;
    this.hands.update(s,still,sky.daylight,this.travelled,bow?0:x,bow?0:y);
  }
  private hands:HeroHands;
  readonly fog = new T.Fog(0xadc1c9,2.8,7.4);
  private vault=horizon();
  private session=-1;
  private walk=0;
  private stepAt=-1;
  private lastTime=-1;
  private nod=0;
  private from=new T.Vector2();
  private to=new T.Vector2();
  private elevation=0;
  private screen=new T.Vector3();
  private clip=new T.Matrix4();
  private frustum=new T.Frustum();
  private bounds=new T.Sphere();
  sees(x:number,z:number,radius:number) {
    this.bounds.center.set(x,.5,z);
    this.bounds.radius=radius;
    return this.frustum.intersectsSphere(this.bounds);
  }
  constructor(private scene:T.Scene,software=false) {
    this.hands=new HeroHands(this.camera,software);
    scene.add(this.vault,this.camera);
  }
  hide() { this.camera.visible=this.vault.visible=false; }
  dispose() {
    this.scene.remove(this.vault,this.camera);
    this.hands.dispose();
    this.vault.material.dispose();this.vault.geometry.dispose();
  }
  enter(ctx:DrawContext, sky:Sky, still:boolean, color:T.Color) {
    const {s}=ctx, leader=generals(s)[app.onlineSeat], {camera,vault}=this;
    const time=battleTime(s);
    const fresh=this.session!==pov.session;
    if(fresh) {
      this.session=pov.session;this.walk=0;this.locked=undefined;this.lastContact=-100;this.contactIndex=-1;
      this.stepAt=s.time;
      this.from.set(leader.x,leader.y);
      this.to.copy(this.from);
      const foot=this.elevation=Math.max(0,altitude(s,leader.x,leader.y));
      camera.position.set(leader.x,.366+foot,leader.y);
    }
    const prevX=camera.position.x,prevZ=camera.position.z;
    const dt=fresh?0:Math.max(0,Math.min(.2,time-this.lastTime));
    this.lastTime=time;
    const gain=1-Math.exp(-dt*15);
    // Match both ends of the fixed simulation step so a held stick yields
    // constant camera speed, including when crossing frame-rate boundaries.
    if(this.stepAt!==s.time){
      this.from.copy(this.to);
      this.to.set(leader.x,leader.y);
      if(this.to.distanceTo(this.from)>1 || s.time-this.stepAt>DT+.001)this.from.copy(this.to);
      this.stepAt=s.time;
    }
    const f=T.MathUtils.clamp((time-s.time)/DT,0,1);
    camera.position.x=T.MathUtils.lerp(this.from.x,this.to.x,f);
    camera.position.z=T.MathUtils.lerp(this.from.y,this.to.y,f);
    const foot=Math.max(0,altitude(s,camera.position.x,camera.position.z));
    const travelled=Math.hypot(camera.position.x-prevX,camera.position.z-prevZ);
    const lastFoot=Math.floor(this.walk/(2*Math.PI));
    if(travelled<1)this.walk+=travelled*2*Math.PI/.48;
    if(dt>0 && Math.floor(this.walk/(2*Math.PI))>lastFoot){
      const x=Math.floor(camera.position.x),y=Math.floor(camera.position.z);
      sfx.heroStep(s.terrain[y*s.w+x]);
    }
    this.elevation+=(foot-this.elevation)*gain;
    const quiet=still||pov.reduced;
    if(fresh||quiet)this.nod=0;
    else if(dt)this.nod+=((pov.walking?Math.sin(this.walk)*(pov.sprinting?.007:.005):0)-this.nod)*gain;
    const d=duel(s,app.onlineSeat);
    const focus=bowFocus(d,time,quiet);
    const {cant,kick,rebound}=gesture(d,time,quiet);
    const injury=time-(d?.stagger??-100);
    const stagger=quiet||injury<0||injury>.42?0:.031*Math.sin(injury*15)*(1-injury/.42);
    camera.position.y=.366+this.elevation+this.nod*(1-focus);
    camera.aspect=view.width/view.height;
    camera.fov=T.MathUtils.clamp(75/camera.aspect**.42,57,96);
    camera.zoom=1+.4*focus;
    // Roll about the line of sight. Never steer the player's aim for them.
    camera.rotation.set(pov.pitch,-pov.yaw,cant-kick*.012+.024*rebound+stagger,'YXZ');
    camera.visible=true;
    camera.updateProjectionMatrix();
    this.travelled=travelled;
    this.previous=this.memberIndex;this.memberIndex=-1;
    this.member=this.focus=undefined;
    this.target=undefined;
    this.closest=Infinity;
    this.response=0;
    if(d?.hit&&time-d.contact<.42){
      this.focus=d.hit;
      this.target=d.hit.company;
      if(!still&&time>d.contact){
        const f=(time-d.contact)/.42;
        const heavy=d.index===2||d.swungWeapon==='axe';
        const force=d.hit.blocked?.38:heavy?1.24:d.swungWeapon==='bow'?.64:.87;
        this.response=force*Math.sin(Math.PI*Math.sqrt(f))*(1-f);
      }
    }else if(d){
      const target=strikeTarget(s,s.multiplayer?{...d.hero,yaw:pov.yaw}:d.hero);
      if(target){
        this.focus=target;
        if('id' in target)this.target=target.id;
      }
    }
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const u=vault.material.uniforms;
    const night=1-sky.daylight, angle=2*Math.PI*(sky.hour-6)/24;
    u.night.value=night;
    u.clock.value=still ? 0 : battleTime(s);
    u.cloud.value=sky.cloud;
    u.flash.value=still ? 0 : sky.flash;
    u.light.value.set(Math.cos(angle),Math.abs(Math.sin(angle)),.21);
    u.air.value.copy(color);
    u.tint.value.setRGB(.127,.353,.70).lerp(color,sky.cloud*.68).multiplyScalar(1-.94*night);
    this.fog.color.copy(color);
    this.fog.near=2.35-.9*sky.mist;
    this.fog.far=7.5-2.8*sky.mist-.8*sky.storm;
    this.scene.fog=this.fog;
    vault.position.copy(camera.position);
    vault.visible=true;
  }
  overlay(ctx:DrawContext,sky:Sky,still:boolean) {
    const {s,g,visible}=ctx;
    const {width,height}=view;
    const eye=this.camera.position;
    const hero=generals(s)[app.onlineSeat],d=duel(s,app.onlineSeat),now=battleTime(s);
    const badge=(x:number,z:number,y:number,hp:number,owner:number,text:string,warning=-1)=>{
      const distance=Math.hypot(x-eye.x,z-eye.z);
      if(distance>Math.max(5.25,weapons[weapon(hero)].reach)||distance<.14)return;
      if(owner!==hero.owner&&!visible(s,Math.floor(x),Math.floor(z)))return;
      this.screen.set(x,y+Math.max(0,altitude(s,x,z)),z).project(this.camera);
      if(Math.abs(this.screen.z)>1||Math.abs(this.screen.x)>.95)return;
      const X=width*(this.screen.x+1)/2,Y=height*(1-this.screen.y)/2;
      if(Y<68||Y>height-105)return;
      const enemy=hostile(s,hero.owner,owner);
      const distanceToHero=Math.hypot(x-hero.x,z-hero.y);
      const color=enemy ? '#ff845b':owner===hero.owner?'#77c9ff':'#e8d399';
      g.save();
      g.translate(Math.round(X),Math.round(Y));
      const w=46;
      g.beginPath();g.moveTo(-w/2-7,1);g.lineTo(-w/2-2,-4);g.lineTo(w/2+2,-4);
      g.lineTo(w/2+7,1);g.lineTo(w/2+2,6);g.lineTo(-w/2-2,6);g.closePath();
      g.strokeStyle='#e4bf79';g.lineWidth=1;g.fillStyle='#100e0cef';g.fill();g.stroke();
      g.fillStyle=enemy?'#a93222':color;g.fillRect(-w/2,-1,w*hp,4);
      g.fillStyle=enemy?'#ff9470':'#f8efd6';g.fillRect(-w/2,-1,w*hp,1);
      if(enemy && warning>=0){
        g.fillStyle='#241509';g.fillRect(-w/2-2,4,w+4,6);
        g.fillStyle=warning<.58?'#f6983c':'#fff0ad';g.fillRect(-w/2,5,w*warning,3);
      }
      const lined=enemy&&distanceToHero<=weapons[weapon(hero)].reach;
      if(text && (distance<2.7||lined)){
        g.font='bold 13px Georgia';g.textAlign='center';g.lineWidth=3;
        g.strokeStyle='#130f0b';g.strokeText(text,0,-8);
        g.fillStyle=lined?'#ffda82':'#fff9e4';g.fillText(text,0,-8);
      }
      g.restore();
    };
    atmosphere(g,sky,still?0:battleTime(s),s.time<s.kingdoms[hero.owner].famineUntil,width<600);
    for(const c of s.companies){
      const p=this.target===c.id&&this.member?this.member:c;
      badge(p.x,p.y,c.type==='knights'?.57:.48,c.hp/c.maxHp,c.owner,'',d?.warning(c,now));
    }
    for(const cp of s.camps??[])if(cp.kind==='camp' && cp.hp>0){
      badge(cp.x+.5,cp.y+.5,.68,cp.hp/cp.maxHp,-1,'Bandit camp');
    }
    for(const h of generals(s)){
      if(h.owner===hero.owner||!s.kingdoms[h.owner].alive||h.downUntil>s.time)continue;
      badge(h.x,h.y,.59,h.hp/h.maxHp,h.owner,generalName(s,h.owner),d?.warning(h,now));
    }
    // Only a real contact produces a glint. Project at the point of
    // impact so debris stays in the world as the player turns away.
    const sparks=(p:{x:number;y:number;height?:number},age:number,seed:number)=>{
      if(still||age<0||age>.245)return;
      this.screen.set(p.x,p.height??(.32+Math.max(0,altitude(s,p.x,p.y))),p.y).project(this.camera);
      if(Math.abs(this.screen.z)>1||Math.abs(this.screen.x)>1)return;
      const x=width*(1+this.screen.x)/2,y=height*(1-this.screen.y)/2;
      const span=Math.min(70,height*.094),f=age/.245;
      g.save();
      g.translate(x,y);
      g.globalAlpha=1-f*f;
      g.lineCap='round';
      for(let i=0;i<9;i++){
        const angle=i*2.4+seed, radius=span*(.52+.46*Math.cos(i*7.4));
        const dx=Math.cos(angle)*radius,dy=(Math.sin(angle)-.58)*radius;
        const t=.08+f;
        g.strokeStyle=i%3?'#ffbc61':'#fff7d6';g.lineWidth=i%3?1.4:2.3;
        g.beginPath();g.moveTo(dx*t,dy*t+f*f*span*.78);
        g.lineTo(dx*(t+.15),dy*(t+.15)+f*(f+.3)*span*.78);g.stroke();
      }
      g.restore();
    };
    if(d?.hit)sparks(this.locked??d.hit,now-d.contact,d.index);
    if(d?.attacker)sparks(d.attacker,now-d.defended,4);
    // Heading and visible contacts share the same bearing. An arrow at
    // either end indicates that the player needs to turn further.
    g.save();
    const mid=width*.5, y=pov.headingY, half=Math.min(114,width*.26);
    const strip=g.createLinearGradient(mid-half,0,mid+half,0);
    strip.addColorStop(0,'#151b1e00');strip.addColorStop(.2,'#151b1eb3');
    strip.addColorStop(.8,'#151b1eb3');strip.addColorStop(1,'#151b1e00');
    g.fillStyle=strip;g.fillRect(mid-half,y-12,half*2,23);
    const brass=g.createLinearGradient(mid-half,0,mid+half,0);
    brass.addColorStop(0,'#c1873b00');brass.addColorStop(.16,'#eab36c');
    brass.addColorStop(.5,'#ffe5a4');brass.addColorStop(.84,'#eab36c');brass.addColorStop(1,'#c1873b00');
    g.shadowColor='#170f05';g.shadowBlur=3;g.shadowOffsetY=1;
    g.fillStyle=brass;g.fillRect(mid-half,y+8,half*2,1.5);
    for(const x of [mid-half*.9,mid,mid+half*.9]){
      g.beginPath();g.moveTo(x,y+3);g.lineTo(x+3,y+9);g.lineTo(x,y+14);g.lineTo(x-3,y+9);g.closePath();g.fill();
    }
    g.font='bold 14px Georgia';g.textAlign='center';g.textBaseline='middle';
    const turn=(a:number)=>Math.atan2(Math.sin(a-pov.yaw),Math.cos(a-pov.yaw));
    for(let i=0;i<24;i++){
      const offset=turn(i*Math.PI/12)*half*.72;
      if(Math.abs(offset)>half*.87)continue;
      g.fillStyle=i===0?'#ffdb7e':'#fff1ce';
      if(i%6===0)g.fillText('NESW'[i/6],mid+offset,y-2);
      else g.fillRect(mid+offset,y+2,1,5);
    }
    g.shadowBlur=0;g.shadowOffsetY=0;
    const contact=(x:number,z:number,owner:number)=>{
      if(Math.hypot(x-hero.x,z-hero.y)>GENERAL.sight||!visible(s,Math.floor(x),Math.floor(z)))return;
      const enemy=hostile(s,hero.owner,owner);
      if(!enemy&&owner!==hero.owner)return;
      const d=turn(Math.atan2(x-hero.x,hero.y-z))*.72;
      g.save();
      g.translate(mid+half*T.MathUtils.clamp(d,-.95,.95),y+17);
      g.beginPath();
      if(Math.abs(d)>.95){
        g.rotate(Math.sign(d)*Math.PI*.5);g.moveTo(0,-5);g.lineTo(4,4);g.lineTo(-4,4);
      } else if(enemy){
        g.moveTo(0,-5);g.lineTo(4,0);g.lineTo(0,5);g.lineTo(-4,0);
      } else g.arc(0,0,3,0,Math.PI*2);
      g.closePath();g.lineWidth=1.5;g.strokeStyle='#211409';g.stroke();
      g.fillStyle=enemy?'#ff8359':'#91d3ff';g.fill();g.restore();
    };
    for(const c of s.companies)contact(c.x,c.y,c.owner);
    for(const h of generals(s))if(h.owner!==hero.owner&&h.hp>0)contact(h.x,h.y,h.owner);
    for(const cp of s.camps??[])if(cp.kind==='camp' && cp.hp>0)contact(cp.x+.5,cp.y+.5,-1);
    g.restore();
    const hit=1-Math.min(1,Math.max(0,s.time-hero.hurtAt)/.84);
    if(hit>0&&!still){
      const shade=g.createRadialGradient(width/2,height/2,0,width/2,height/2,Math.max(width,height)*.62);
      shade.addColorStop(.44,'transparent');shade.addColorStop(1,`rgba(148,26,5,${.75*hit})`);
      g.fillStyle=shade;g.fillRect(0,0,width,height);
    }
  }
}
