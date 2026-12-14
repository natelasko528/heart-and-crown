import { HeroHands } from './hero-hands';
import * as T from 'three';
import { GENERAL, generals, generalName } from '../sim/generals';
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
  private hands:HeroHands;
  readonly fog = new T.Fog(0xadc1c9,2.8,7.4);
  private vault=horizon();
  private session=-1;
  private walk=0;
  private stepAt=-1;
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
    const {s,dt}=ctx, leader=generals(s)[0], {camera,vault}=this;
    const time=battleTime(s);
    const fresh=this.session!==pov.session;
    if(fresh) {
      this.session=pov.session;this.walk=0;
      this.stepAt=s.time;
      this.from.set(leader.x,leader.y);
      this.to.copy(this.from);
      const foot=this.elevation=Math.max(0,altitude(s,leader.x,leader.y));
      camera.position.set(leader.x,.366+foot,leader.y);
    }
    const prevX=camera.position.x,prevZ=camera.position.z;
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
    this.walk+=travelled*12;
    this.elevation+=(foot-this.elevation)*gain;
    const nod=still || !pov.walking ? 0 : Math.sin(this.walk)*Math.min(.006,travelled*.22);
    camera.position.y=.366+this.elevation+nod;
    camera.aspect=view.width/view.height;
    camera.fov=T.MathUtils.clamp(75/camera.aspect**.42,57,96);
    camera.rotation.set(pov.pitch,-pov.yaw,0,'YXZ');
    camera.visible=true;
    camera.updateProjectionMatrix();
    this.hands.update(s,still,sky.daylight);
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
    const hero=generals(s)[0];
    const badge=(x:number,z:number,y:number,hp:number,owner:number,text:string)=>{
      const distance=Math.hypot(x-eye.x,z-eye.z);
      if(distance>5.25||distance<.14)return;
      if(owner!==0&&!visible(s,Math.floor(x),Math.floor(z)))return;
      this.screen.set(x,y+Math.max(0,altitude(s,x,z)),z).project(this.camera);
      if(Math.abs(this.screen.z)>1||Math.abs(this.screen.x)>.95)return;
      const X=width*(this.screen.x+1)/2,Y=height*(1-this.screen.y)/2;
      if(Y<68||Y>height-105)return;
      const enemy=hostile(s,0,owner);
      const distanceToHero=Math.hypot(x-hero.x,z-hero.y);
      const color=enemy ? '#ff845b':owner===0?'#77c9ff':'#e8d399';
      g.save();
      g.translate(Math.round(X),Math.round(Y));
      const w=42;
      g.fillStyle='#100e0cda';g.fillRect(-w/2-2,-3,w+4,8);
      g.fillStyle=color;g.fillRect(-w/2,-1,w*hp,4);
      const lined=enemy&&distanceToHero<=GENERAL.strikeRange;
      if(text && (distance<2.7||lined)){
        g.font='bold 13px Georgia';g.textAlign='center';g.lineWidth=3;
        g.strokeStyle='#130f0b';g.strokeText(text,0,-8);
        g.fillStyle=lined?'#ffda82':'#fff9e4';g.fillText(text,0,-8);
      }
      g.restore();
    };
    atmosphere(g,sky,still?0:battleTime(s),s.time<s.kingdoms[0].famineUntil,width<600);
    for(const c of s.companies) badge(c.x,c.y,c.type==='knights'?.57:.48,c.hp/c.maxHp,c.owner,'');
    for(const h of generals(s)){
      if(!h.owner||!s.kingdoms[h.owner].alive||h.downUntil>s.time)continue;
      badge(h.x,h.y,.59,h.hp/h.maxHp,h.owner,generalName(s,h.owner));
    }
    // Heading and visible contacts share the same bearing. An arrow at
    // either end indicates that the player needs to turn further.
    g.save();
    const mid=width*.5, y=pov.headingY, half=Math.min(114,width*.26);
    const strip=g.createLinearGradient(mid-half,0,mid+half,0);
    strip.addColorStop(0,'#151b1e00');strip.addColorStop(.2,'#151b1eb3');
    strip.addColorStop(.8,'#151b1eb3');strip.addColorStop(1,'#151b1e00');
    g.fillStyle=strip;g.fillRect(mid-half,y-11,half*2,24);
    g.font='bold 12px Georgia';g.textAlign='center';g.textBaseline='middle';
    const turn=(a:number)=>Math.atan2(Math.sin(a-pov.yaw),Math.cos(a-pov.yaw));
    for(let i=0;i<24;i++){
      const offset=turn(i*Math.PI/12)*half*.72;
      if(Math.abs(offset)>half*.87)continue;
      g.fillStyle=i===0?'#ffdb7e':'#fff1ce';
      if(i%6===0)g.fillText('NESW'[i/6],mid+offset,y+2);
      else g.fillRect(mid+offset,y,1,4);
    }
    g.beginPath();g.moveTo(mid-4,y-13);g.lineTo(mid+4,y-13);g.lineTo(mid,y-7);g.fillStyle='#ffda7f';g.fill();
    const contact=(x:number,z:number,owner:number)=>{
      if(Math.hypot(x-hero.x,z-hero.y)>GENERAL.sight||!visible(s,Math.floor(x),Math.floor(z)))return;
      const enemy=hostile(s,0,owner);
      if(!enemy&&owner!==0)return;
      const d=turn(Math.atan2(x-hero.x,hero.y-z))*.72;
      g.save();
      g.translate(mid+half*T.MathUtils.clamp(d,-.95,.95),y+12);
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
    for(const h of generals(s))if(h.owner&&h.hp>0)contact(h.x,h.y,h.owner);
    g.restore();
    const hit=1-Math.min(1,Math.max(0,s.time-hero.hurtAt)/.84);
    if(hit>0&&!still){
      const shade=g.createRadialGradient(width/2,height/2,0,width/2,height/2,Math.max(width,height)*.62);
      shade.addColorStop(.44,'transparent');shade.addColorStop(1,`rgba(148,26,5,${.75*hit})`);
      g.fillStyle=shade;g.fillRect(0,0,width,height);
    }
  }
}
