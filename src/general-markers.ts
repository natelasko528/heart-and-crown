import { app } from './app';
import { DT, type Personality } from './sim/data';
import { generalMap } from './hero-view';
import { officerBonus } from './sim/officers';
import { generals, generalName, inspiredBy, GENERAL } from './sim/generals';
import type { State } from './sim/sim';
import { shadow } from './world/flat-motion';
import { battleTime } from './world/time';
import { active, density, project, view } from './world/view';

type General = ReturnType<typeof generals>[number];
type Pen = CanvasRenderingContext2D;
type Visible = (s:State,x:number,y:number)=>boolean;
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const tau = Math.PI*2;
const clamp = (v:number) => Math.min(1,Math.max(0,v));

// Armour and painted miniatures share the same heraldry. Each path gives
// the raised gold ribs, measured from the centre of the shield.
export const devices:Record<Personality|'royal', number[][]> = {
  royal:[[0,-46,0,34],[-37,-5,37,-5],[-18,-23,18,13],[-18,13,18,-23]],
  warlord:[[-35,-37,-27,6,0,31,27,6,35,-37,14,-15,-14,-15,-35,-37],[-28,-6,0,13,28,-6],[0,13,0,27]],
  expansionist:[[-19,-43,-12,-7,0,6,12,-7,19,-43],[-36,-30,-29,-6,-13,-1],[36,-30,29,-6,13,-1],[0,6,0,32],[-18,8,0,18,18,8]],
  merchant:[[0,-45,30,-6,0,31,-30,-6,0,-45],[-40,-6,40,-6],[0,-45,0,31]],
};

type Pose = {
  x:number;y:number;height:number;yaw:number;fromX:number;fromY:number;toX:number;toY:number;
  tick:number;time:number;phase:number;stride:number;speed:number;strike:number;flinch:number;
};
const poses = new WeakMap<General,Pose>();

/** Sample once for both the model and the badge. Discard hidden poses so a
 * returning scout never traces a path out of unseen terrain. */
export function generalPose(s:State,h:General,owner:number,visible:Visible,projectOnly=false){
  if(!s.kingdoms[owner]?.alive || h.downUntil>s.time || h.hp<=0 ||
      (owner!==0 && !visible(s,Math.floor(h.x),Math.floor(h.y)))){
    poses.delete(h);
    return;
  }
  const now=battleTime(s);
  let p=poses.get(h);
  if(!p){
    p={x:h.x,y:h.y,height:0,yaw:h.yaw,fromX:h.x,fromY:h.y,toX:h.x,toY:h.y,
      tick:s.time,time:now,phase:0,stride:0,speed:0,strike:0,flinch:0};
    poses.set(h,p);
  }
  if(projectOnly) return p;
  const snap=reduced?.matches || s.time-p.tick>DT+.001 || s.time<p.tick ||
    (p.tick===s.time && (p.toX!==h.x || p.toY!==h.y)) ||
    Math.hypot(p.toX-h.x,p.toY-h.y)>.8;
  if(p.tick!==s.time || snap){
    p.fromX=snap?h.x:p.toX;p.fromY=snap?h.y:p.toY;
    p.toX=h.x;p.toY=h.y;p.tick=s.time;
  }
  const f=clamp((now-s.time)/DT), dx=p.toX-p.fromX,dy=p.toY-p.fromY;
  const x=p.fromX+dx*f,y=p.fromY+dy*f, turn=h.yaw-p.yaw;
  const gain=snap?1:1-Math.exp(-18*Math.max(0,now-p.time));
  p.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*gain;
  p.speed+=(clamp(Math.hypot(dx,dy)/.18)-p.speed)*gain;
  if(!snap)p.stride=(p.stride+tau*Math.hypot(x-p.x,y-p.y)/.59)%tau;
  p.phase=reduced?.matches?0:now+owner*1.37;
  p.x=x;p.y=y;p.time=now;
  const hit=now+GENERAL.strikeCooldown-h.strikeAt;
  p.strike=reduced?.matches?0:clamp(hit/.08)*clamp((.37-hit)/.29);
  const age=now-h.hurtAt;
  p.flinch=reduced?.matches?0:clamp(age/.055)*clamp((.24-age)/.185);
  return p;
}

function anchor(p:Pose,depth:boolean,unit:number){
  const [x,y]=project(p.x,p.y,depth?p.height:0);
  const ground=depth?y:y+.15*unit,size=Math.max(26,unit*.76);
  const scale=Math.max(.68,Math.min(1.04,unit/110));
  const lift=depth?unit*(.56*Math.cos(view.pitch)+.085*Math.sin(view.pitch)):size*.9;
  const radius=Math.max(8,unit*(depth?.216:.324));
  const squash=depth?Math.sin(view.pitch):.46;
  const named=!app.place && unit>=(depth?145:102) && view.width>=500;
  return {x,ground,size,scale,badgeY:ground-lift-13*scale,radius,squash,named};
}

/** Use the same interpolated position and screen geometry as the artwork.
 * The name and helmet can project onto a different tile from the feet. */
export function hitGeneral(s:State,px:number,py:number,owner=0):boolean{
  const h=generals(s)[owner];
  if(!h||!s.kingdoms[owner]?.alive||h.hp<=0||h.downUntil>s.time)return false;
  const pose=poses.get(h);
  if(!pose)return false;
  const {x,ground,badgeY,radius,squash,named}=anchor(pose,active(),density());
  const dx=Math.abs(px-x);
  // Leave enough room for a finger on the crown and on the raised nameplate.
  if(dx<=22 && Math.abs(py-badgeY)<=22)return true;
  if(named && dx<=Math.min(68,14+generalName(s,owner).length*4.5) && py>=badgeY-34 && py<=badgeY)return true;
  // Include the shoulders and shield, then follow the footprint of the ring.
  if(py>=badgeY && py<=ground && dx<=Math.max(18,radius*.84))return true;
  return Math.hypot(dx/(radius+5),(py-ground)/(radius*squash+5))<=1;
}

const ink='#241b19', gilt='#f3c15c', light='#fff0b3';
function path(g:Pen,points:number[]){
  g.beginPath();g.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
}

function miniature(g:Pen,p:Pose,colour:string,device:keyof typeof devices){
  const side=Math.sin(p.yaw)<0?-1:1;
  const stride=Math.sin(p.stride)*p.speed, wind=3*Math.sin(4*p.phase)+6*p.speed;
  shadow(g,3,1,92,27,.85);
  g.save();
  g.scale(side,1);
  g.translate(0,-Math.abs(stride)*3);
  const fill=(paint:string|CanvasGradient,outline:string,points:number[],w=1.7)=>{
    path(g,points);g.closePath();g.fillStyle=paint;g.fill();
    g.strokeStyle=outline;g.lineWidth=w;g.stroke();
  };
  const steel=g.createLinearGradient(-9,0,9,0);
  steel.addColorStop(0,'#3b4455');steel.addColorStop(.29,'#90a0ad');
  steel.addColorStop(.66,'#f4f2d9');steel.addColorStop(1,'#647481');
  // Mantle, shadowed folds and border.
  const tail=-36-wind;
  fill(colour,ink,[-11,-58,-18,-49,tail,-11,-19,-6,6,-12,7,-54]);
  fill('#10183088',gilt,[-15,-43,tail+2,-12,-18,-8,-1,-12,-1,-15,-19,-11,tail+7,-14],1);
  for(const k of [1,-1]){
    const x=7*k+10*stride*k;
    fill('#543524',ink,[5*k-5,-29,5*k+5,-29,x+4,-6,x+10,-3,x+10,0,x-5,0]);
    fill('#8293a0',ink,[x-5,-20,x+4,-20,x+3,-8,x-4,-7]);
  }
  g.rotate(.09*p.strike-.12*p.flinch);
  fill(colour,ink,[-17,-23,-10,-46,13,-46,17,-23,0,-18]);
  fill(steel,ink,[-15,-56,-8,-60,13,-58,15,-51,10,-36,-10,-36]);
  fill(gilt,ink,[-13,-37,13,-37,12,-33,-13,-33]);
  // Gilded standard and forked silk.
  const top=28+wind*.36;
  fill('#b67c36',ink,[21,-5,top-1,-89,top+1,-89,24,-5],1.3);
  fill(colour,gilt,[top,-85,top+22+wind,-82,top+14+wind,-75,top+21+wind,-68,top-1,-70],1.4);
  fill(light,ink,[top-3,-87,top,-94,top+3,-87,top,-84],1);
  fill('#69727b',ink,[11,-55,17,-54,20,-44,25,-46,26,-39,16,-37,10,-44]);
  fill(steel,ink,[-10,-62,-10,-73,-6,-79,3,-80,10,-75,13,-64,4,-55,-5,-57]);
  fill(ink,ink,[-6,-70,11,-70,13,-67,-5,-66],.7);
  fill(gilt,ink,[-10,-74,10,-74,10,-71,-10,-71],.9);
  fill(colour,ink,[0,-80,-6,-87,-17,-88,-26,-83,-28,-74,-21,-79,-10,-81,-4,-78],1.5);
  fill(steel,ink,[-18,-50,-15,-58,-8,-59,-2,-55,-2,-49]);
  fill(colour,gilt,[-30,-49,-15,-53,-1,-49,-2,-33,-12,-19,-24,-26,-29,-38],2.5);
  g.translate(-15,-35);g.scale(.265,.265);g.lineWidth=8;
  g.strokeStyle=light;
  for(const rib of devices[device]){path(g,rib);g.stroke()}
  g.restore();
}

// A winged crown has a different silhouette from a keep's shield, even
// at overview scale. The lower point stays directly above the helmet.
function insignia(g:Pen,colour:string,scale:number){
  g.save();g.scale(scale,scale);
  for(const side of [-1,1]){
    g.save();g.scale(side,1);
    path(g,[6,4,7,-4,18,-6,15,-2,11,-1,14,-1,11,2,7,3]);
    g.closePath();g.lineWidth=2.4;g.strokeStyle=ink;g.stroke();
    g.fillStyle=gilt;g.fill();g.restore();
  }
  path(g,[-10,-7,0,-10,10,-7,9,3,0,11,-9,3]);g.closePath();
  g.fillStyle=colour;g.fill();g.strokeStyle=ink;g.lineWidth=4;g.stroke();
  g.strokeStyle=gilt;g.lineWidth=1.55;g.stroke();
  path(g,[-6,-4,-2,-1,0,-6,2,-1,6,-4,4,3,-4,3]);g.closePath();
  g.strokeStyle='#301600af';g.lineWidth=1.5;g.stroke();g.fillStyle=light;g.fill();
  g.restore();
}

function drawCommand(g:Pen,s:State,h:General,p:Pose,depth:boolean) {
  const unit=density(),squash=depth?Math.sin(view.pitch):1;
  const [x,y]=project(p.x,p.y,depth?p.height:0);
  const {radius}=officerBonus(s,h.owner);
  g.save();
  if(radius){
    g.beginPath();g.ellipse(x,y,radius*unit,radius*unit*squash,0,0,tau);
    g.fillStyle='rgba(69,173,145,.075)';g.fill();
    g.setLineDash([8,6]);g.strokeStyle='rgba(180,245,210,.84)';g.lineWidth=1.6;g.stroke();
    g.setLineDash([]);
    for(const c of s.companies){
      if(!inspiredBy(h,c,radius))continue;
      const [u,v]=project(c.x,c.y),r=Math.max(11,unit*.26);
      g.beginPath();g.ellipse(u,v,r,r*squash,0,0,tau);
      g.strokeStyle='#16372c';g.lineWidth=4;g.stroke();
      g.strokeStyle='#87efb4';g.lineWidth=2;g.stroke();
    }
  }
  const q=h.field;
  if(q){
    const [tx,ty]=project(q.x+.5,q.y+.5);
    const colour=q.kind==='attack'?'#ff9c72':'#ffdf84';
    g.beginPath();g.moveTo(x,y);
    for(const i of h.path){
      const [px,py]=project(i%s.w+.5,Math.floor(i/s.w)+.5);
      g.lineTo(px,py);
    }
    g.lineTo(tx,ty);g.setLineDash([5,6]);g.lineWidth=2;g.strokeStyle=colour;g.stroke();
    g.setLineDash([]);g.beginPath();g.arc(tx,ty,11,0,tau);
    g.lineWidth=5;g.strokeStyle='#261b12';g.stroke();
    g.lineWidth=2.5;g.strokeStyle=colour;g.stroke();
  }
  g.restore();
}

export function drawGenerals(s:State,g:Pen,visible:Visible,depth:boolean,povOwner=-1){
  const unit=density();
  const leaders=generals(s);
  for(let owner=0;owner<leaders.length;owner++){
    if(owner===povOwner)continue;
    const h=leaders[owner],p=generalPose(s,h,owner,visible,depth);
    if(!p)continue;
    const selected=owner===0 && generalMap.realm===s;
    if(selected)drawCommand(g,s,h,p,depth);
    const {x,ground,size,scale:badge,badgeY,radius:r,squash,named}=anchor(p,depth,unit);
    if(x<-unit-48||x>view.width+unit+48||ground<-unit||ground>view.height+unit+48)continue;
    const k=s.kingdoms[owner],rally=h.rallyUntil>s.time;
    g.save();g.translate(x,ground);
    g.lineJoin='round';g.lineCap='round';g.setLineDash([]);
    g.beginPath();
    g.ellipse(0,0,r,r*squash,0,depth?-.32:0,depth?Math.PI+.32:tau);
    g.lineWidth=3.3;g.strokeStyle='#241611bb';g.stroke();
    g.lineWidth=selected?3:1.65;g.strokeStyle=selected?'#9cffe4':rally?light:gilt;g.stroke();
    if(rally){
      const wave=r+4+(reduced?.matches?0:4*(1+Math.sin(p.phase*5)));
      g.beginPath();g.ellipse(0,0,wave,wave*squash,0,depth?-.32:0,depth?Math.PI+.32:tau);
      g.lineWidth=2;g.strokeStyle='#fff4acba';g.stroke();
    }
    if(!depth){
      g.save();g.scale(size*.01,size*.01);
      miniature(g,p,k.color,owner===0?'royal':k.personality);g.restore();
    }
    g.translate(0,badgeY-ground);
    if(named){
      g.font='600 12px system-ui,sans-serif';
      g.textAlign='center';g.textBaseline='middle';
      const title=generalName(s,owner),w=Math.min(126,g.measureText(title).width+14);
      g.fillStyle='#23170fee';g.beginPath();
      if(g.roundRect)g.roundRect(-w/2,-28,w,19,5);else g.rect(-w/2,-28,w,19);
      g.fill();g.strokeStyle='#e3b972aa';g.lineWidth=1;g.stroke();
      g.fillStyle='#fff0d1';g.fillText(title,0,-18.5,w-9);
    }
    insignia(g,k.color,badge);
    if(h.hp<h.maxHp){
      const w=Math.max(23,badge*36),f=clamp(h.hp/h.maxHp);
      const row=named?-34:-12*badge-6;
      g.fillStyle=ink;g.fillRect(-w/2-1,row-1,w+2,5);
      g.fillStyle=f<.33?'#ff745e':owner===0?'#aceda0':gilt;
      g.fillRect(-w/2,row,w*f,3);
    }
    g.restore();
  }
}
