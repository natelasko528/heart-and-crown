import { cutterAction, shipPose } from './river-motion';
import { app } from '../app';
import { ABIL, VOLLEY } from '../sim/data';
import { abilityOn, battleEvents, battleState, hostile, walled, type Building, type Company, type State } from '../sim/sim';
import { battleTime, launchFraction } from './time';
import { density, project, view } from './view';

type Point = [number,number];
type Visible = (s:State,x:number,y:number)=>boolean;
type Elevation = (s:State,x:number,y:number)=>number;
type Centre = (c:Company)=>Point|undefined;
const reduced=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
const tau=Math.PI*2;
const clamp=(n:number,lo=0,hi=1)=>Math.max(lo,Math.min(n,hi));
const ink='#211811dd', bronze='#fbc77d', steel='#c2eaff', red='#ff886a';

// Nothing is spawned on a render frame. The combat timeline alone determines
// the pose, arc and impact, even on the first frame after a renderer switch.
export function battleFx(s:State,g:CanvasRenderingContext2D,visible:Visible,elevation?:Elevation,centre?:Centre) {
  const now=battleTime(s), still=!!reduced?.matches, depth=!!elevation;
  const unit=density(), squash=depth?Math.sin(view.pitch):.44;
  const rise=unit*(depth?Math.cos(view.pitch):.88);
  const {width,height}=view, compact=width<600 || unit<48, detail=!still && unit>=38;
  const scale=clamp(unit/79,.68,2.5);
  const top=app.hudTop;
  const known=(x:number,z:number)=>x>=0 && z>=0 && x<s.w && z<s.h && visible(s,Math.floor(x),Math.floor(z));
  const side=(id:number)=>id===app.onlineSeat?bronze:hostile(s,app.onlineSeat,id)?red:steel;
  function point(x:number,z:number,h=0):Point {
    if(elevation)return project(x,z,elevation(s,x,z)+h);
    const p=project(x,z);
    p[1]+=unit*.11-rise*h;
    return p;
  }
  // Keep visibility checks in world coordinates. Aim and contact effects
  // on a ship follow its rendered berth, including through a turn.
  function shipPoint(id:number,x:number,y:number,h=0){
    const ship=s.ships?.find(v=>v.id===id);
    if(!ship || (ship.owner!==app.onlineSeat&&!known(ship.x,ship.y)))return point(x,y,h);
    const pose=shipPose(s,ship,now);
    return point(pose.x,pose.y,h);
  }
  function near([x,y]:Point,r=unit) {
    return x>=-r && y>=top-r && x<=width+r && y<=height+r;
  }
  g.save();
  // The 2D map has already applied camera pan and scale. Convert its frame
  // to CSS pixels, preserving pixel ratio and the renderer's impact shake.
  if(!depth){g.translate(app.cam.x,app.cam.y);g.scale(1/app.cam.z,1/app.cam.z)}
  g.beginPath();g.rect(0,top,width,height-top);g.clip();
  g.lineCap='round';g.lineJoin='round';g.setLineDash([]);

  function outline(color:string,size:number) {
    g.strokeStyle=ink;g.lineWidth=size+1.7;g.stroke();
    g.strokeStyle=color;g.lineWidth=size;g.stroke();
  }
  function arc([x,y]:Point,r:number,dir:number,half:number,color:string,size:number) {
    g.beginPath();g.ellipse(x,y,r,r*squash,0,dir-half,dir+half);
    outline(color,size);
  }
  function heading([x,y]:Point,[tx,ty]:Point) {
    return Math.atan2((ty-y)/squash,tx-x);
  }
  function haze(x:number,y:number,r:number,tint:string) {
    const light=g.createRadialGradient(x,y,0,x,y,r);
    light.addColorStop(0,tint);light.addColorStop(1,tint.slice(0,7)+'00');
    g.fillStyle=light;g.fillRect(x-r,y-r,2*r,2*r);
  }
  function shield(x:number,y:number,r:number) {
    g.beginPath();g.moveTo(x-r*.8,y-r*.66);g.lineTo(x,y-r);
    g.lineTo(x+r*.8,y-r*.66);g.quadraticCurveTo(x+r*.88,y+r*.48,x,y+r);
    g.quadraticCurveTo(x-r*.88,y+r*.48,x-r*.8,y-r*.66);g.closePath();
    g.fillStyle='#285370';g.fill();outline(steel,1.1);
    g.fillStyle='#9ac5d9';g.beginPath();g.moveTo(x,y-r*.77);g.lineTo(x+r*.6,y-r*.51);
    g.quadraticCurveTo(x+r*.58,y+r*.34,x,y+r*.77);g.fill();
  }
  function pennant([x,y]:Point,up:boolean) {
    const h=clamp(unit*.2,12,23);
    g.beginPath();g.moveTo(x,y);g.lineTo(x,y-h);outline('#f8d497',1);
    const bend=up?-.08:.38;
    g.beginPath();g.moveTo(x,y-h);g.lineTo(x+h*.9,y+h*(bend-1));g.lineTo(x+h*.55,y+h*(bend-.68));
    g.lineTo(x+h*.88,y+h*(bend-.4));g.lineTo(x,y-h*.41);g.closePath();
    g.fillStyle=up?'#62bd8e':'#b52f27';g.fill();outline(up?'#c8ffce':'#ffc1aa',.8);
  }
  function missile(a:Point,b:Point,progress:number,peak:number,stone=false,fire=false) {
    if(progress<0 || progress>1 || still)return;
    const dx=b[0]-a[0],dy=b[1]-a[1];
    // A parabola in world height, with the shaft tangent to its flight.
    const x=a[0]+dx*progress,y=a[1]+dy*progress-4*peak*progress*(1-progress);
    if(!near([x,y],unit*.55))return;
    const v=dy-4*peak*(1-2*progress);
    const angle=Math.atan2(v,dx);
    g.save();g.translate(x,y);g.rotate(angle);g.scale(scale,scale);
    const length=clamp(Math.hypot(dx,v)/scale*.16,8,20);
    if(fire){
      haze(0,0,14,'#ffb138a9');
      g.beginPath();g.moveTo(0,-3.6);g.lineTo(-length*1.5,-2);g.lineTo(-length*.63,0);g.lineTo(-length,2);
      g.lineTo(0,4);g.fillStyle='#f57427d6';g.fill();
    }
    if(stone) {
      const light=g.createRadialGradient(-2,-2,0,0,0,5);
      light.addColorStop(0,fire?'#fff9bc':'#dfd6bb');light.addColorStop(1,fire?'#ba3819':'#37291e');
      g.beginPath();g.arc(0,0,4.8,0,tau);g.fillStyle=light;g.fill();
      g.lineWidth=1.15;g.strokeStyle=fire?'#ffb648':ink;g.stroke();
    } else {
      g.beginPath();g.moveTo(-length,0);g.lineTo(0,0);outline('#ecd29c',1.15);
      g.beginPath();g.moveTo(2.5,0);g.lineTo(-3,-2.1);g.lineTo(-3,2.1);g.closePath();
      g.fillStyle='#fffce6';g.fill();g.lineWidth=.7;g.strokeStyle=ink;g.stroke();
      g.beginPath();g.moveTo(-length,-1.7);g.lineTo(-length+4,0);g.lineTo(-length,1.7);
      g.strokeStyle='#fff4cf';g.lineWidth=1.3;g.stroke();
    }
    g.restore();
  }
  function windup(c:Company|Building,a:Point,b:Point,to:Point,progress:number) {
    const stone=c.type==='siege',fort=c.type==='keep'||c.type==='tower';
    const launch=launchFraction(c.type);
    const dir=heading(a,b), color=side(c.owner);
    const r=unit*(fort?.52:.39);
    const half=still?.6:.28+.65*progress;
    arc(a,r,dir,half,color,1.42*scale);
    if(still)return;
    if(launch!==null){
      const source:Point=[a[0],a[1]-rise*(fort?.93:stone?.5:.36)];
      const peak=Math.min(stone?1.55:.77,.21+Math.hypot(to[0]-a[0],to[1]-a[1])/unit*.23);
      missile(source,to,(progress-launch)/(1-launch),peak*rise,stone,stone && 'fight' in c && abilityOn(s,c));
      return;
    }
    if(progress<.65)return;
    // Short tapered glint at the leading edge of the swing.
    const u=(progress-.65)/.35, v=1-(1-u)*(1-u);
    const bearing=Math.atan2(to[1]-a[1]+rise*.28,to[0]-a[0]);
    const r2=Math.min(unit*.66,Math.hypot(to[0]-a[0],to[1]-a[1]+rise*.28)*.84);
    const tip=bearing-1.08+v*1.21;
    g.save();g.translate(a[0],a[1]-rise*.28);g.rotate(tip);
    g.beginPath();g.arc(0,0,r2,-.83,0);g.lineTo(Math.max(0,r2-scale*4),0);
    g.quadraticCurveTo(r2*.93,-r2*.4,r2*.675,-r2*.738);g.closePath();
    g.fillStyle='#ffe3a7bb';g.fill();
    g.beginPath();g.arc(0,0,r2,-.6,0);outline('#fff9dc',1.3*scale);g.restore();
  }
  function volley(c:Company,src:Point) {
    const v=c.abT!;
    if(!known(v.x,v.y))return;
    const p=point(v.x,v.y),color=side(c.owner);
    const radius=VOLLEY.radius*unit;
    const u=clamp(1-(v.t-now)/ABIL.archers!.dur);
    if(near(p,radius)){
      g.beginPath();g.ellipse(...p,radius,radius*squash,0,0,tau);
      g.fillStyle=color+'1a';g.fill();
      g.setLineDash([6,6]);outline(color,1.8);g.setLineDash([]);
      if(!still)arc(p,radius,-Math.PI/2+Math.PI*u,Math.PI*u,color,2.8);
    }
    if(!detail)return;
    const launch=launchFraction('archers')!;
    const flight=(u-launch)/(1-launch);
    for(let i=0;i<(compact?4:7);i++) {
      const r=.39*Math.sqrt(i),x=v.x+r*Math.sin(i*2.4),z=v.y+r*Math.cos(i*2.4);
      if(!known(x,z))continue;
      const to=point(x,z,.08);
      missile([src[0],src[1]-rise*.38],to,(flight-i*.032)/(1-i*.032),rise*(1.03+i*.061));
    }
  }

  function action(c:Company|Building,x:number,z:number) {
    if(c.owner!==app.onlineSeat && !known(x,z))return;
    const rendered='fight' in c && centre?.(c);
    const p=rendered?point(...rendered):point(x,z), [cx,cy]=p;
    if(!near(p,unit*7))return;
    const phase=battleState(s,c,now),target=phase.target;
    const aim=target && (target.owner===app.onlineSeat || known(target.x,target.y))
      ?target.kind==='ship'?shipPoint(target.id,target.x,target.y):point(target.x,target.y):null;
    if('fight' in c && c.abT)volley(c,p);
    if(phase.phase==='windup' && target && aim && !('fight' in c && c.abT)) {
      const to:Point=[aim[0],aim[1]-rise*(target.kind==='company'?.27:target.kind==='ship'?.29:.38)];
      windup(c,p,aim,to,phase.progress);
    }
    if(!('fight' in c) || !near(p))return;
    const sel=c.owner===app.onlineSeat?app.sel.includes(c.id):app.selE===c.id;
    if(c.route!==undefined){pennant([cx-.35*unit,cy-.24*rise],false);return}
    const wall=walled(s,c);
    if(wall || (phase.braced && (sel || s.time-c.fight<3 || unit>60))) {
      const dir=aim?heading(p,aim):Math.PI/2;
      const r=unit*(wall?.48:.41);
      arc(p,r,dir,wall?1.09:.74,steel,(wall?2.05:1.5)*scale);
      if(wall || sel)shield(cx+Math.cos(dir)*r,cy+Math.sin(dir)*r*squash,6*scale);
    }
    if(c.type==='knights' && detail && abilityOn(s,c) && c.chgHit!==c.ab) {
      const k=c.path[0],dest=aim??(k===undefined?point(c.order.tx+.5,c.order.ty+.5):point(k%s.w+.5,Math.floor(k/s.w)+.5));
      const dir=heading(p,dest);
      for(let i=0;i<4;i++) {
        const t=(now*1.9+i*.25)%1,d=unit*(.1+t*.61),j=unit*.094*Math.cos(i*4);
        const x=cx-Math.cos(dir)*d+Math.sin(dir)*j,y=cy-(Math.sin(dir)*d+Math.cos(dir)*j)*squash;
        g.globalAlpha=1-t;haze(x,y-unit*.11*t,unit*(.11+.13*t),'#dcc191be');
      }
      g.globalAlpha=1;
    }
  }
  for(const c of s.companies) {
    if(c.swing || c.abT || c.route!==undefined || c.braceAt!==undefined || abilityOn(s,c))action(c,c.x,c.y);
  }
  for(const b of s.buildings)if(b.swing && (b.type==='keep'||b.type==='tower'))action(b,b.x+.5,b.y+.5);

  for(const v of s.ships??[]) {
    if(v.aimAt===undefined || (v.owner!==app.onlineSeat && !known(v.x,v.y)))continue;
    const ship=s.ships?.find(u=>u.id===v.target);
    const target=ship??s.companies.find(c=>c.id===v.target)??s.buildings.find(b=>b.id===v.target);
    if(!target)continue;
    const offset=ship||'order' in target?0:.5;
    const tx=target.x+offset,ty=target.y+offset;
    if(target.owner!==app.onlineSeat&&!known(tx,ty))continue;
    const pose=shipPose(s,v,now), src=point(pose.x,pose.y);
    const aim=ship?shipPoint(ship.id,tx,ty):point(tx,ty);
    const {progress,flight}=cutterAction(v.aimAt,now);
    arc(src,unit*.46,heading(src,aim),still?.46:.22+.48*progress,side(v.owner),1.4*scale);
    missile([src[0],src[1]-rise*.34],[aim[0],aim[1]-rise*.29],flight,rise*.57);
  }
  // Contacts are recorded by the simulation. A cancelled windup creates
  // neither an impact nor a lingering hit marker.
  const hits=battleEvents(s);
  let budget=compact?14:32;
  for(let i=hits.length-1;i>=0 && budget>0;i--) {
    const h=hits[i],heavy=h.type==='siege'||h.result==='kill';
    const age=now-h.t,duration=heavy?.55:.35;
    if(age<0 || age>duration || (h.targetOwner!==app.onlineSeat && !known(h.tx,h.ty)))continue;
    const at=h.kind==='ship'?shipPoint(h.target,h.tx,h.ty,.29):point(h.tx,h.ty,h.kind==='company'?.27:.38);
    if(!near(at))continue;
    budget--;
    const [x,y]=at,t=age/duration,miss=h.result==='miss',block=h.result==='block';
    const size=scale*(heavy?1.38:1);
    g.globalAlpha=still?.86:1-t*t;
    if(block)shield(x,y,8*size);
    if(still || !detail){
      if(!block)arc(at,7*size,Math.PI/2,1.4,miss?'#d0c4a4':bronze,1.8);
    } else {
      const offset=miss||heavy?rise*.18:0;
      haze(x,y+offset,size*(9+t*14),miss?'#c6ae8878':block?'#beefffa9':heavy?'#edb66cbb':'#ffda95a7');
      const count=miss?3:heavy?9:5;
      g.beginPath();
      for(let j=0;j<count;j++) {
        const theta=h.id*1.7+j*2.4, d=size*(4+t*(11+j%4*5));
        const dx=Math.cos(theta),dy=Math.sin(theta)*.83;
        const tx=x+dx*d,ty=y+dy*d+size*(t*t*15-7*t)+offset;
        g.moveTo(tx,ty);g.lineTo(tx+dx*size*4*(1-t),ty+dy*size*4*(1-t));
      }
      g.lineWidth=size*1.55;g.strokeStyle=miss?'#b59d73':block?steel:'#ffe6a5';g.stroke();
    }
    g.globalAlpha=1;
  }

  const events=s.cev??[];
  for(let i=events.length-1;i>=0;i--){
    const e=events[i],age=now-e.t;
    if(age>1.35)break;
    if(age<0 || (e.k!=='rally' && e.k!=='route' && e.k!=='shock') || (e.o!==app.onlineSeat && !known(e.x,e.y)))continue;
    const p=point(e.x,e.y);
    if(!near(p))continue;
    const shock=e.k==='shock',rally=e.k==='rally',t=age/(shock?.47:1.35);
    if(t>1)continue;
    g.globalAlpha=still?.86:1-t*t;
    if(rally)pennant([p[0]-.32*unit,p[1]-rise*.29],true);
    if(!still)arc(p,unit*(.28+t*(shock?.49:.33)),Math.PI/2,shock?Math.PI:1.37,rally?'#a5f1ac':red,1.9);
    g.globalAlpha=1;
  }
  g.restore();
}
