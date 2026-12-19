import { sensitivity } from '../field-preferences';
import { software } from './quality';
import { app } from '../app';
import type { State } from '../sim/sim';
import type { World } from './scene';

// One world coordinate per tile. Both cameras store the same point at the
// viewport centre so zoom, changing renderer and reloading preserve location.
export const view = {
  field:false, width:0, height:0, yaw:.50, target:.50, pitch:.835, tilt:.835,
  world:null as World|null, pending:false, failed:false,
};
const unit=64;
const minPitch=.59, maxPitch=1.2, homeYaw=.5, homePitch=.835;
const reduceMotion=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
export function homeZoom() {
  const preferred=view.width>=900?2.22:view.width<500?1.21:1.56;
  // Keep the first companies above the command bar on short landscapes.
  return Math.min(preferred,Math.max(1,(view.height-110)/200));
}
export function setAngles(yaw?:number,tilt?:number) {
  view.target=view.yaw=typeof yaw==='number'&&Number.isFinite(yaw)?yaw%(2*Math.PI):homeYaw;
  view.tilt=view.pitch=typeof tilt==='number'&&tilt>=minPitch&&tilt<=maxPitch?tilt:homePitch;
}
export function dragAngles(dx:number,dy:number) {
  view.target+=dx*.0075*sensitivity[app.settings.turnSpeed];
  view.tilt=Math.max(minPitch, Math.min(maxPitch, view.tilt+dy*.005*sensitivity[app.settings.turnSpeed]));
}
export function active() {return (view.field || app.settings.three) && !!view.world && !view.failed}
export function density(){return unit*app.cam.z*(active()?1.21:1)}
export function centre():[number,number]{
  return [(app.cam.x+view.width/(2*app.cam.z))/unit,(app.cam.y+view.height/(2*app.cam.z))/unit];
}
function delta(dx:number,dy:number):[number,number]{
  const angle=active()?view.yaw:0, c=Math.cos(angle), s=Math.sin(angle);
  const m=density(), x=dx/m, z=dy/m/(active()?Math.sin(view.pitch):1);
  return [c*x+s*z,c*z-s*x];
}
export function project(x:number,z:number,h=0):[number,number] {
  if(!active())return [(x*unit-app.cam.x)*app.cam.z,(z*unit-app.cam.y)*app.cam.z];
  const [a,b]=centre(), c=Math.cos(view.yaw),s=Math.sin(view.yaw),m=density();
  return [view.width/2+m*((x-a)*c-(z-b)*s),view.height/2+m*(((x-a)*s+(z-b)*c)*Math.sin(view.pitch)-h*Math.cos(view.pitch))];
}
export function unproject(px:number,py:number):[number,number] {
  const [cx,cz]=centre(), [x,z]=delta(px-view.width/2,py-view.height/2);
  return [cx+x,cz+z];
}
export function pick(px:number,py:number):[number,number] {
  const pin = app.tradePin;
  if (pin && app.sail==='trade' && pin.ship===app.ship && Math.hypot(px-pin.x,py-pin.y)<=pin.radius)
    return [pin.tx+.5, pin.ty+.5];
  if(active()&&!app.place&&!app.order&&!app.ship){
    const p=view.world!.pick(px,py);
    if(p)return p;
  }
  return unproject(px,py);
}
export function anchor(x:number,y:number,px:number,py:number) {
  const [dx,dy]=delta(px-view.width/2,py-view.height/2);
  app.cam.x=(x-dx)*unit-view.width/(2*app.cam.z);
  app.cam.y=(y-dy)*unit-view.height/(2*app.cam.z);
}
export function pan(dx:number,dy:number){
  const rate=sensitivity[app.settings.panSpeed];
  const [x,y]=delta(dx*rate,dy*rate);
  app.cam.x+=x*unit;app.cam.y+=y*unit;
}
// Keep the same patch of ground between the fingers as they pinch, twist
// and translate together. The wheel is the zero-twist, stationary case.
export function zoom(px:number,py:number,f:number,twist=0,dx=0,dy=0) {
  const [x,y]=unproject(px-dx,py-dy);
  if(active() && twist) view.target=view.yaw+=twist*sensitivity[app.settings.turnSpeed];
  app.cam.z=Math.max(active()?.55:.34,Math.min(active()?5:innerWidth>=600?2:1.5,app.cam.z*Math.pow(f,sensitivity[app.settings.zoomSpeed])));
  anchor(x,y,px,py);
}
export function orbit(direction:number) {
  if(!active())return;
  if(direction) view.target+=direction*Math.PI/4;
  else view.tilt=view.tilt>.96?.594:view.tilt<.7?.835:1.19;
  app.flags.moved++;
}
const root=()=>document.getElementById('app')!;
export function updateCamera(dt:number) {
  const f=reduceMotion?.matches?1:1-Math.exp(-dt*15);
  for(const [key,target] of [['pitch','tilt'],['yaw','target']] as const) {
    const d=view[target]-view[key]; view[key]+=Math.abs(d)<.0001?d:d*f;
  }
}
export function fail3D(e:unknown) {
  console.warn('Switching to the 2D map.',e);
  view.failed=true; view.pending=false;
  root().classList.remove('depth','landscape');
  if(view.world) {view.world.dispose();view.world=null}
  if(app.s) {
    const [x,y]=centre();app.cam.z=Math.min(1.5,app.cam.z);
    anchor(x,y,view.width/2,view.height/2);
  }
  window.dispatchEvent(new Event('hc-camera'));
}
export async function prepare3D(automatic=false,preload=false){
  root().classList.toggle('depth',active());
  if(!preload&&!view.field&&!app.settings.three){view.world?.leaveMap();root().classList.remove('landscape');return}
  if(view.failed||view.pending||view.world)return;
  view.pending=true;
  try {
    let canvas=document.getElementById('valley') as HTMLCanvasElement;
    const attributes:WebGLContextAttributes={antialias:true,alpha:false,powerPreference:'high-performance'};
    let gl=canvas.getContext('webgl2',attributes);
    // A software renderer can advertise full WebGL 2 yet take over a
    // second per frame. Keep the 3D switch available and honour any saved
    // choice or explicit URL. Only the initial, unconfigured visit adapts.
    if(automatic && gl && software(gl)){
      view.pending=false;
      app.settings.three=false;
      return;
    }
    // Multisampling is fixed when the context is created. Only replace the
    // canvas on software WebGL, before any resources or listeners exist.
    if(gl && software(gl) && gl.getContextAttributes()?.antialias){
      const next=canvas.cloneNode(false) as HTMLCanvasElement;
      const simple=next.getContext('webgl2',{...attributes,antialias:false});
      if(simple){
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        canvas.replaceWith(next); canvas=next; gl=simple;
      }
    }
    if(!gl)throw Error('WebGL 2 unavailable');
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail3D('Lost GPU context')},{once:true});
    const {createWorld}=await import('./scene');
    if(view.failed||gl.isContextLost())throw Error('WebGL lost during initialization');
    const world=await createWorld(canvas,gl);
    if(view.failed||gl.isContextLost()){
      world.dispose();
      throw Error('WebGL lost while loading models');
    }
    view.world=world;
    view.pending=false;
    root().classList.toggle('depth',active());
    window.dispatchEvent(new Event('hc-camera'));
  } catch(e){if(!view.failed)fail3D(e)}
}
export function paintTitle(time:number) {
  if(!active())return;
  try {
    view.world!.title(time);
    if(!root().classList.contains('landscape'))root().classList.add('landscape');
  } catch(e){fail3D(e)}
}
export type DrawContext = {
  chart:import('../structure-chart').StructureChart;
  s:State; g:CanvasRenderingContext2D; time:number;dt:number;
  visible:(s:State,x:number,y:number)=>boolean;
  sprite:(s:State,b:State['buildings'][number])=>string;
  upgrade:(s:State,b:State['buildings'][number])=>boolean;
  ping:{x:number;y:number;until:number}|null;
  texts:{x:number;y:number;life:number;text:string;col:string}[];
  marks:{x:number;y:number;kind:string;t:number}[];
  sites:{list:{x:number;y:number;v:number;gain?:string;recommended?:boolean;district?:'local'|'frontier'}[];best:number}|null;
}
