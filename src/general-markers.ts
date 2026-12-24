import { realmCloth } from './world/livery';
import { weapon,weapons,type AttackForm,type Weapon } from './sim/armory';
import { archery, missilePosition } from './world/hero-motion';
import { duel } from './sim/duel';
import { app, assetUrl } from './app';
import { DT } from './sim/data';
import { generalMap } from './hero-view';
import { officerBonus } from './sim/officers';
import { generals, generalName, inspiredBy, GENERAL } from './sim/generals';
import { hostile, type State } from './sim/sim';
import { uniforms, runCycle, runningHip, marshalAction, marshalCell, marshalCrop, equipmentCrop, marshalLeft, plantedLeg, type Livery } from './world/marshal-motion';
import { shadow } from './world/flat-motion';
import { battleTime } from './world/time';
import { active, density, project, view } from './world/view';
import { spreadCrowns, type MarkerBox } from './world/company-layout';

type General = ReturnType<typeof generals>[number];
type Pen = CanvasRenderingContext2D;
type Visible = (s:State,x:number,y:number)=>boolean;
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const tau = Math.PI*2;
const clamp = (v:number) => Math.min(1,Math.max(0,v));

type Pose = {
  x:number;y:number;height:number;yaw:number;fromX:number;fromY:number;toX:number;toY:number;
  tick:number;time:number;phase:number;stride:number;speed:number;
  style:Livery; equipment:Weapon; draw:number; tension:number; change:number; hit:number; reaction:number; ready:number; signal:number;
  action:ReturnType<typeof marshalAction>;
  form?:AttackForm; bank?:number; lift?:number;
  walk:number; hip:number; stance:number; step:number; breath:number; gust:number;
};
const poses = new WeakMap<General,Pose>();

/** Sample once for both the model and the badge. Discard hidden poses so a
 * returning scout never traces a path out of unseen terrain. */
export function generalPose(s:State,h:General,owner:number,visible:Visible,projectOnly=false){
  if(!s.kingdoms[owner]?.alive || h.downUntil>s.time || h.hp<=0 ||
      (owner!==app.onlineSeat && !visible(s,Math.floor(h.x),Math.floor(h.y)))){
    poses.delete(h);
    return;
  }
  const now=battleTime(s), still=!!reduced?.matches;
  const style=owner===0?h.officer?.id??'rowan':s.kingdoms[owner].personality;
  let p=poses.get(h);
  if(!p){
    p={x:h.x,y:h.y,height:0,yaw:h.yaw,fromX:h.x,fromY:h.y,toX:h.x,toY:h.y,
      tick:s.time,time:now,phase:0,stride:0,speed:0,style,equipment:weapon(h),draw:0,tension:0,change:0,hit:-1,reaction:h.hurtAt,ready:0,signal:-1,
      walk:0,hip:206,stance:0,step:0,breath:0,gust:0,action:marshalAction(style,-1,-1,-1,0)};
    poses.set(h,p);
  }
  if(projectOnly) return p;
  const snap=still || s.time-p.tick>DT+.001 || s.time<p.tick ||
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
  p.speed+=((still?0:clamp(Math.hypot(dx,dy)/(.91*DT*GENERAL.speed)))-p.speed)*gain;
  // Shorter steps on rough terrain must move the ankle back by the
  // same distance as the advancing body, even below full speed.
  if(!snap)p.stride=(p.stride+tau*Math.hypot(x-p.x,y-p.y)/(runCycle*Math.max(.25,p.speed)))%tau;
  p.phase=still?0:now+owner*1.37;
  p.x=x;p.y=y;p.time=now;p.style=style;
  // Pressure is applied every simulation tick. Coalesce it into a guarded
  // recoil instead of restarting a full-body flinch five times a second.
  if(h.hurtAt-p.reaction>.56||h.hurtAt<p.reaction)p.reaction=h.hurtAt;
  // A remote player can hold a drawn bow indefinitely. Their recovery
  // deadline is not a strike cue. Follow the actual draw and release.
  const attack=(s.multiplayer||owner===0)?duel(s,owner):undefined;
  p.equipment=weapon(h);
  const shot=attack&&weapons[p.equipment].ranged?archery(attack,now,p.equipment==='crossbow',still):undefined;
  p.form=still?undefined:attack?.form;
  p.bank=shot?.bank;
  p.lift=shot?.lift;
  // Separate the string from the shoulders. The string has already
  // returned to rest while a remote archer is still holding their aim.
  p.tension=shot?.flexion??0;
  p.draw=shot?(shot.fired?shot.lock:shot.draw):0;
  p.change=attack&&!still?clamp(1-(now-attack.equipped)/.36):0;
  let age=h.strikeAt>0?now+GENERAL.strikeCooldown-h.strikeAt:-1;
  if(attack){
    if(weapons[p.equipment].ranged){
      age=attack.drawing||attack.fired<0?-1:now-attack.fired;
    }else{
      age=attack.started<0?-1:now-attack.started-attack.stroke.impact+.1;
    }
  }
  p.hit=still?-1:age;
  const contact=h.field?.kind==='attack' && !!h.field.target &&
    Math.hypot(h.field.x+.5-x,h.field.y+.5-y)<2;
  p.ready+=((contact?1:0)-p.ready)*gain;
  p.signal=still||!h.rallyUntil?-1:now+GENERAL.rallyDuration-h.rallyUntil;
  const next=clamp(1-(h.strikeAt-now)/.34);
  const loading=attack&&!shot&&!attack.resolved?clamp((now-attack.started)/Math.max(.04,attack.stroke.impact-.1)):0;
  p.action=marshalAction(style,age,now-p.reaction,p.signal,Math.max(p.ready,loading),still);
  if(!still && age>.65)p.action.windup=p.ready*next;
  if(attack&&!still){
    if(shot){
      p.action.windup=p.draw;
      // Keep a small release reaction in place of a full melee swing.
      p.action.strike*=.14;
      p.action.follow*=.16;
      p.action.returnArm*=.18;
    }
    if(attack.shielded(now))p.action.guard=1;
    p.action.guard=Math.max(p.action.guard,p.change);
  }
  const incoming=duel(s,app.onlineSeat)?.warning(h,now)??-1;
  if(!still&&incoming>=0)p.action.windup=Math.sin(incoming*2.24);
  const {strike,windup,follow,flinch,raise}=p.action;
  p.walk=p.speed*(1-.74*strike);
  p.step=Math.sin(p.stride)*p.walk;
  p.breath=still?0:Math.sin(p.phase*2.45);
  p.gust=still?0:.64*Math.sin(p.phase*4.1)+.36*Math.sin(p.phase*6.2+.4);
  p.stance=(1-p.walk)*(6+29*strike+14*follow+10*windup);
  p.hip=runningHip(p.stride,p.walk,p.stance)-12*flinch-10*windup-10*strike+raise+p.breath;
  return p;
}

function anchor(p:Pose,depth:boolean,unit:number,local=false){
  const [x,y]=project(p.x,p.y,depth?p.height:0);
  const ground=depth?y:y+.15*unit,size=Math.max(26,unit*.76);
  const scale=Math.max(local?.94:.68,Math.min(1.04,unit/110));
  const lift=depth?unit*(.56*Math.cos(view.pitch)+.085*Math.sin(view.pitch)):size*.9;
  const radius=Math.max(8,unit*(depth?.216:.324));
  const squash=depth?Math.sin(view.pitch):.46;
  const named=!app.place && unit>=(depth?145:102) && view.width>=500;
  return {x,ground,size,scale,badgeX:x,badgeY:ground-lift-13*scale,radius,squash,named};
}

const rendered=new WeakMap<General,ReturnType<typeof anchor>>();

/** The visible ground ring follows the rendered pose between simulation ticks. */
export function leaderFeet(h:General):[number,number] {
  const mark=rendered.get(h);
  return mark?[mark.x,mark.ground]:project(h.x,h.y);
}

/** Resolve overlapping touch regions against the two visual anchors,
 * without looking up a new pose or revealing an out-of-sight rival. */
export function generalPointerDistance(s:State,px:number,py:number,owner:number){
  const h=s.generals?.[owner];
  const pose=h&&poses.get(h);
  if(!h||!pose||!s.kingdoms[owner]?.alive||h.hp<=0||h.downUntil>s.time)return Infinity;
  const {x,ground,badgeX,badgeY}=rendered.get(h)??anchor(pose,active(),density(),!!s.multiplayer&&owner===app.onlineSeat);
  return Math.min(Math.hypot(px-x,py-ground),Math.hypot(px-badgeX,py-badgeY));
}

/** Use the same interpolated position and screen geometry as the artwork.
 * The name and helmet can project onto a different tile from the feet. */
export function hitGeneral(s:State,px:number,py:number,owner=0):boolean{
  const h=generals(s)[owner];
  if(!h||!s.kingdoms[owner]?.alive||h.hp<=0||h.downUntil>s.time)return false;
  const pose=poses.get(h);
  if(!pose)return false;
  const {x,ground,badgeX,badgeY,radius,squash,named}=rendered.get(h)??anchor(pose,active(),density(),s.multiplayer&&owner===app.onlineSeat);
  const dx=Math.abs(px-x);
  // Leave enough room for a finger on the crown and on the raised nameplate.
  if(Math.abs(px-badgeX)<=22 && Math.abs(py-badgeY)<=22)return true;
  if(named && Math.abs(px-badgeX)<=(hostile(s,app.onlineSeat,owner)?62:Math.min(68,14+generalName(s,owner).length*4.5)) && py>=badgeY-34 && py<=badgeY)return true;
  // Include the shoulders and shield, then follow the footprint of the ring.
  if(py>=badgeY && py<=ground && dx<=Math.max(18,radius*.84))return true;
  return Math.hypot(dx/(radius+5),(py-ground)/(radius*squash+5))<=1;
}

const ink='#241b19', gilt='#f3c15c', light='#fff0b3';
function path(g:Pen,points:number[]){
  g.beginPath();g.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
}

// Match the three-dimensional pose on Canvas-only devices. Keep just one
// strip per visible kingdom, dropping the old appointment when command changes.
const strips=new Map<number,{key:string; image:HTMLImageElement;used:number;retry:number}>();
let purge=0;
function expireOfficers(){
  const cutoff=Date.now()-30000;
  for(const [id,strip] of strips)if(strip.used<cutoff)strips.delete(id);
  purge=strips.size?window.setTimeout(expireOfficers,15000):0;
}
function officerImage(owner:number,p:Pose){
  let strip=strips.get(owner);
  const now=Date.now();
  const key=p.equipment==='sword'?p.style:p.style+'-'+p.equipment;
  if(!strip||strip.key!==key||(strip.image.complete&&!strip.image.naturalWidth&&now>=strip.retry)){
    const image=new Image();
    image.decoding='async';
    image.src=assetUrl('miniatures/marshal-'+key+'.webp');
    strips.set(owner,strip={key,image,used:now,retry:now+15000});
    if(!purge)purge=window.setTimeout(expireOfficers,15000);
  }
  strip.used=now;
  return strip.image.complete && strip.image.naturalWidth?strip.image:undefined;
}
function drawOfficer(g:Pen,p:Pose,colour:string,owner:number,night:number){
  const strip=officerImage(owner,p);
  // A complete vector pose remains selectable even during a slow load.
  if(!strip){miniature(g,p,colour);return}
  const i=marshalCell(p);
  const alternate=p.equipment!=='sword';
  const {span,top,columns}=alternate?equipmentCrop:marshalCrop;
  const size=strip.naturalWidth/columns,scale=144/marshalCrop.span;
  shadow(g,0,0,72,20,.87);
  g.save();
  if(Math.sin(p.yaw)<0)g.scale(-1,1);
  if(i<16){
    const {flinch,guard,raise,windup}=p.action;
    g.rotate(-.065*flinch-.02*guard+.045*raise-.09*windup);
  }
  g.imageSmoothingEnabled=true;
  const sx=(i%columns)*size,sy=Math.floor(i/columns)*size;
  const uniform=owner===0&&!app.s?.multiplayer?realmCloth(strip,[sx,sy,size,size],colour):undefined;
  const draw=()=>g.drawImage(uniform??strip,uniform?0:sx,uniform?0:sy,size,size,marshalLeft(i,alternate)*scale,-top*scale,span*scale,span*scale);
  draw();
  if(night>.05){
    g.globalCompositeOperation='lighter';g.globalAlpha*=night*(app.settings.clarity?.48:.32);
    draw();
  }
  g.restore();
}

function miniature(g:Pen,p:Pose,colour:string){
  const side=Math.sin(p.yaw)<0?-1:1;
  const {step,walk,action,breath,gust,stance,hip}=p;
  const {windup,strike,follow,flinch,raise,guard,returnArm}=action;
  const {trim,feathers,cut,emblem}=uniforms[p.style];
  const wind=4*gust+8*walk, shift=(207-hip)*.17;
  const thrust=12*strike+4*follow-4*windup-5*flinch;
  shadow(g,3,1,92,27,.85);
  g.save();
  g.scale(side,1);
  const fill=(paint:string|CanvasGradient,outline:string,points:number[],w=1.05)=>{
    path(g,points);g.closePath();g.fillStyle=paint;g.fill();
    g.strokeStyle=outline;g.lineWidth=w;g.stroke();
  };
  const steel=g.createLinearGradient(-9,0,9,0);
  steel.addColorStop(0,'#3b4455');steel.addColorStop(.29,'#90a0ad');
  steel.addColorStop(.66,'#f4f2d9');steel.addColorStop(1,'#647481');
  const silk=g.createLinearGradient(-34,0,6,0);
  silk.addColorStop(0,'#0f1728');silk.addColorStop(.52,colour);silk.addColorStop(1,'#0d1424');
  // Keep the mantle rooted at the shoulder, never the moving feet.
  const tail=-33-wind-3*follow, edge=-9-4*walk+shift;
  fill(silk,ink,[-11+thrust,-58+shift,-20,-47+shift,tail,edge,-18,edge+3,6,edge-2,7,-54+shift]);
  fill(trim,gilt,[-16,-45+shift,tail+2,edge,-18,edge+2,-1,edge-1,-2,edge-4,-19,edge-2,tail+7,edge-3],1);
  for(const k of [1,-1]){
    const foot=plantedLeg(k,p.stride,walk,hip,stance);
    const x=6*k-foot.z*.13, y=-8*foot.lift;
    const knee=5*k+14*Math.sin(foot.thigh)+2;
    const bend=-17+shift*.55+y*.55;
    fill('#543524',ink,[5*k-5,-31+shift,5*k+5,-31+shift,knee+4,bend,
      x+4,y-6,x+10,y-3,x+10,y,x-5,y,knee-5,bend]);
    fill(k===1?'#526170':'#9baebb',ink,[knee-5,bend-2,knee+4,bend-3,x+3,y-8,x-4,y-7]);
    fill('#b9c5ce',ink,[knee-5,bend-1,knee-2,bend-5,knee+4,bend-5,knee+6,bend,knee-1,bend+2],1);
  }
  g.translate(0,-34+shift);
  g.rotate(.12*walk+.029*step+.37*strike+.16*follow-.16*windup-.21*flinch);
  g.translate(0,34);
  fill(colour,ink,[-17,-23,-10,-46,13,-46,17,-23,0,-18]);
  fill(trim,gilt,[-7,-34,4,-34,7,-25,0,-20,-7,-23],1);
  fill(steel,ink,[-15,-56,-8,-60,13,-58,15,-51,10,-36,-10,-36]);
  fill(gilt,ink,[-13,-37,13,-37,12,-33,-13,-33]);
  // One elbow bends as the hand raises the standard, then opens on contact.
  const handX=22+thrust-3*step, handY=-42-13*raise-3*windup+2*follow+breath;
  const elbow=14-3*step+6*strike;
  fill('#6b7886',ink,[10,-55,17,-53,elbow+4,-45-6*raise,handX+2,handY-4,
    handX+4,handY+4,elbow-2,-35-6*raise,8,-44]);
  g.save();
  g.translate(handX,handY);
  g.rotate(.078+.04*gust+.14*step-.51*windup+.52*strike+.36*follow-.12*returnArm-.21*walk);
  fill('#88532b',ink,[-1,34,-1,-46,1,-46,2,34],1.2);
  const end=24+wind*.63, lift=gust*2.1+walk*2;
  fill(colour,gilt,[0,-43,11,-42+lift,end,-41-lift,end-cut*.16,-34,end,-27-lift,10,-28+lift,0,-29],1.35);
  fill(trim,gilt,[0,-36,11,-35+lift,end-cut*.16,-34,end,-27-lift,10,-28+lift,0,-29],1);
  fill(light,ink,[-3,-45,0,-52,3,-45,0,-42],1);
  fill(steel,ink,[-5,-3,0,-5,5,-3,5,3,-4,4],1);
  g.restore();
  g.save();
  g.translate(0,-58);
  g.rotate(-.16*strike-.13*follow+.09*flinch+.027*breath);
  g.translate(0,58);
  fill(steel,ink,[-10,-62,-10,-73,-6,-79,3,-80,10,-75,13,-64,4,-55,-5,-57]);
  fill(ink,ink,[-6,-70,11,-70,13,-67,-5,-66],.7);
  fill(gilt,ink,[-10,-74,10,-74,10,-71,-10,-71],.9);
  for(let i=feathers-1;i>=0;i--){
    const d=3*i, x=-25+gust*2-4*walk, y=-80+d+step*2+3*flinch;
    fill(i===1?gilt:trim,ink,[0,-80,-6,-87+d,-17,-88+d,x,-1+y,x-3,6+y,x+4,1+y,-10,-81+d,-4,-78],1.25);
  }
  if(p.style==='hugh')fill(steel,ink,[-10,-76,-8,-82,0,-84,6,-80,-1,-78],1);
  g.restore();
  fill(steel,ink,[-18,-50,-15,-58,-8,-59,-2,-55,-2,-49]);
  g.translate(5*step+6*guard+9*windup-8*follow,-7*guard-5*windup+3*strike);
  g.rotate(-.14*guard+.12*follow);
  fill(trim,gilt,[-30,-49,-15,-53,-1,-49,-2,-33,-12,-19,-24,-26,-29,-38],2.5);
  fill('#1324454f',ink,[-15,-51,-15,-22,-24,-27,-29,-39,-29,-48],.6);
  g.translate(-15,-35);g.scale(.265,.265);g.lineWidth=7;
  g.strokeStyle=light;
  for(const rib of emblem){path(g,rib);g.stroke()}
  g.restore();
}

// Keep house enamel on the shield. The silhouette is the allegiance cue:
// gilt wings in peace, crossed steel behind a hostile officer's crown.
const warning='#ff926b';
function insignia(g:Pen,colour:string,scale:number,foe:boolean,inspected:boolean){
  g.save();g.scale(scale,scale);
  const metal=g.createLinearGradient(-5,-9,2,10);
  metal.addColorStop(0,foe?'#ffd5a1':'#fff3bb');
  metal.addColorStop(.4,foe?'#fb7147':gilt);
  metal.addColorStop(.75,foe?'#aa331f':'#a96a2a');
  metal.addColorStop(1,foe?'#ffc597':light);
  for(const side of [-1,1]){
    g.save();g.scale(side,1);
    if(foe){
      path(g,[-13,10,15,-12,19,-12,18,-8,-11,13]);
      g.closePath();g.strokeStyle=ink;g.lineWidth=2.8;g.stroke();
      g.fillStyle='#f5eee0';g.fill();
      path(g,[-7,12,-15,3]);g.lineWidth=5;g.stroke();
      g.strokeStyle=warning;g.lineWidth=2;g.stroke();
    }else {
      path(g,[6,4,7,-4,18,-6,15,-2,11,-1,14,-1,11,2,7,3]);
      g.closePath();g.lineWidth=2.4;g.strokeStyle=ink;g.stroke();
      g.fillStyle=metal;g.fill();
    }
    g.restore();
  }
  path(g,[-10,-7,0,-10,10,-7,9,3,0,11,-9,3]);g.closePath();
  g.fillStyle=colour;g.fill();g.strokeStyle=ink;g.lineWidth=4.5;g.stroke();
  g.strokeStyle=inspected?'#fffef0':metal;g.lineWidth=2;g.stroke();
  path(g,[-6,-4,-2,-1,0,-6,2,-1,6,-4,4,3,-4,3]);g.closePath();
  g.strokeStyle='#301600d9';g.lineWidth=1.6;g.stroke();g.fillStyle=light;g.fill();
  g.restore();
}

function targeted(s:State,owner:number){
  const seat=app.onlineSeat;
  const q=s.generals?.[seat]?.field;
  if(q?.kind==='attack'&&q.target?.type==='general'&&q.target.id===owner)return true;
  return s.companies.some(c=>c.owner===seat&&c.hp>0&&c.order.kind==='attack'&&
    c.order.tt==='general'&&c.order.id===owner);
}

// Solid inward pointers indicate a committed attack. Inspection alone
// uses four small ivory pips, including with reduced motion enabled.
function focusRing(g:Pen,r:number,squash:number,attack:boolean,scale:number){
  for(const side of [-1,1]){
    if(attack){
      const edge=(r+3)*side;
      path(g,[edge,0,edge+side*9*scale,-5*scale,edge+side*9*scale,5*scale]);
      g.closePath();
    }else{
      g.beginPath();g.arc(side*(r+3),0,2.7*scale,0,tau);
    }
    g.lineWidth=2.8;g.strokeStyle=ink;g.stroke();
    g.fillStyle=attack?warning:light;g.fill();
    if(!attack){
      g.beginPath();g.arc(0,side*(r*squash+3),2.7*scale,0,tau);g.stroke();g.fill();
    }
  }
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
      // At the point of contact the combatants already have distinct
      // crown markers. Leave weapon contact and the front rank visible.
      if(c.order.tt==='general'&&Math.hypot(c.x-h.x,c.y-h.y)<1.1)continue;
      const [u,v]=project(c.x,c.y),r=Math.max(11,unit*.26);
      g.beginPath();g.ellipse(u,v,r,r*squash,0,0,tau);
      g.strokeStyle='#16372c';g.lineWidth=4;g.stroke();
      g.strokeStyle='#87efb4';g.lineWidth=2;g.stroke();
    }
  }
  const q=h.field;
  if(q&&!(q.target?.type==='general'&&Math.hypot(p.x-q.x-.5,p.y-q.y-.5)<1.12)){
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

export function drawGenerals(s:State,g:Pen,visible:Visible,depth:boolean,povOwner=-1,night=0){
  const unit=density();
  const leaders=generals(s);
  let crown:MarkerBox|undefined;
  const visibleLeaders=[];
  for(const h of leaders){
    const owner=h.owner;
    if(owner===povOwner)continue;
    const p=generalPose(s,h,owner,visible,depth);
    if(!p){rendered.delete(h);continue}
    const local=!!s.multiplayer&&owner===app.onlineSeat;
    const geometry=anchor(p,depth,unit,local);
    // Give isolated enemies a readable, tappable title even before the
    // player has a selection. Crowded fights use separate crests instead.
    if(!app.place&&unit>=44&&geometry.x>=62&&geometry.x<=view.width-62&&
       geometry.badgeY>=46&&hostile(s,app.onlineSeat,owner))geometry.named=true;
    rendered.set(h,geometry);
    if(geometry.x>=-unit-48&&geometry.x<=view.width+unit+48&&geometry.ground>=-unit&&geometry.ground<=view.height+unit+48)
      visibleLeaders.push({h,owner,p,local,geometry});
  }
  if(visibleLeaders.length>1)spreadCrowns(visibleLeaders.map(a=>a.geometry),view.width);
  for(const {h,owner,p,local,geometry} of visibleLeaders){
    const selected=owner===app.onlineSeat && (generalMap.realm===s || generalMap.army===s);
    if(selected)drawCommand(g,s,h,p,depth);
    const {x,ground,size,scale:badge,badgeX,badgeY,radius:r,squash,named}=geometry;
    const k=s.kingdoms[owner],rally=h.rallyUntil>s.time;
    const foe=hostile(s,app.onlineSeat,owner);
    const inspected=!s.multiplayer&&owner>0&&app.selE===-owner;
    const attack=foe&&targeted(s,owner);
    const crest=foe||inspected?Math.max(1,badge):badge;
    g.save();g.translate(x,ground);
    g.lineJoin='round';g.lineCap='round';g.setLineDash([]);
    g.beginPath();
    if(badgeX!==x)g.ellipse(0,0,r,r*squash,0,.32,Math.PI-.32);
    else g.ellipse(0,0,r,r*squash,0,depth?-.32:0,depth?Math.PI+.32:tau);
    g.lineWidth=local?4.5:3.3;g.strokeStyle=local?'#241611dd':'#241611bb';g.stroke();
    g.lineWidth=selected||attack?3:local||foe?2.3:1.65;
    const palette=app.settings.palette;
    const ring=foe?(palette==='contrast'?'#ffff30':'#ffac35'):local?'#7adfff':'#fff8e2';
    if(palette!=='classic'&&foe)g.setLineDash([5,3]);
    g.strokeStyle=selected?'#9cffe4':palette!=='classic'?ring:foe?warning:rally?light:local?'#82e8dc':gilt;
    g.stroke();g.setLineDash([]);
    if(attack||inspected)focusRing(g,r,squash,attack,crest);
    if(rally){
      // In the opening second, show exactly how far this command reaches.
      if(owner===app.onlineSeat && p.signal>0 && p.signal<1.3){
        const t=p.signal/1.3;
        const limit=unit*GENERAL.rallyRadius;
        const reach=r+(limit-r)*Math.sin(t*Math.PI*.5);
        g.save();g.globalAlpha=.68*Math.sin(t*Math.PI);
        g.beginPath();g.ellipse(0,depth?0:-.15*unit,reach,reach*(depth?squash:1),0,0,tau);
        g.strokeStyle=light;g.lineWidth=2;g.stroke();g.restore();
      }
      const wave=r+4+(reduced?.matches?0:4*(1+Math.sin(p.phase*5)));
      g.beginPath();g.ellipse(0,0,wave,wave*squash,0,depth?-.32:0,depth?Math.PI+.32:tau);
      g.lineWidth=2;g.strokeStyle='#fff4acba';g.stroke();
    }
    if(!depth){
      g.save();g.scale(size*.01,size*.01);
      if(foe){g.shadowColor='#ffce8bc9';g.shadowBlur=2.6}
      else if(owner===app.onlineSeat){
        g.shadowColor='#ffe9a3ed';g.shadowBlur=3.5;
      }
      drawOfficer(g,p,k.color,owner,night);g.restore();
    }
    if(badgeX!==x){
      g.beginPath();g.moveTo(0,-size*.46);g.lineTo(badgeX-x,badgeY-ground);
      g.strokeStyle=ink;g.lineWidth=3;g.stroke();
      g.strokeStyle=foe?warning:light;g.lineWidth=1.4;g.stroke();
    }
    g.translate(badgeX-x,badgeY-ground);
    if(named){
      g.font='600 12px system-ui,sans-serif';
      g.textAlign='center';g.textBaseline='middle';
      const title=foe?'Enemy general':generalName(s,owner),w=Math.min(126,g.measureText(title).width+14);
      g.fillStyle=foe?'#471e17f5':'#23170fee';g.beginPath();
      if(g.roundRect)g.roundRect(-w/2,-28,w,19,5);else g.rect(-w/2,-28,w,19);
      g.fill();g.strokeStyle=foe?'#edab72':'#e3b972aa';g.lineWidth=1;g.stroke();
      g.fillStyle='#fff0d1';g.fillText(title,0,-18.5,w-9);
    }
    // Keep the local crown, title and health clear of company numbers.
    // Reserve the actual hit position instead of shifting the touch target.
    if(local){
      const top=named?-29:-11*badge;
      const start=h.hp<h.maxHp?(named?-35:-12*badge-7):top;
      const end=12*badge;
      crown={cx:badgeX,cy:badgeY+(start+end)/2,w:named?128:39*badge,h:end-start};
    }
    insignia(g,k.color,crest,foe,inspected);
    if(h.hp<h.maxHp||attack||inspected){
      const w=named&&foe?88:Math.max(23,crest*36),f=clamp(h.hp/h.maxHp);
      const row=named?-34:-13*crest-6;
      g.fillStyle=ink;g.fillRect(-w/2-1,row-1,w+2,5);
      g.fillStyle=f<.33?'#ff745e':foe?warning:owner===app.onlineSeat?'#aceda0':gilt;
      g.fillRect(-w/2,row,w*f,3);
    }
    g.restore();
  }
  if(!depth){
    // A Canvas spectator sees the same swept, visibility-checked shots.
    for(const h of leaders){
      const point=missilePosition(s,h.owner,visible);
      if(!point)continue;
      const {x,z,dx,dz,t,bolt}=point;
      const [X,Y]=project(x,z);
      g.save();g.translate(X,Y-unit*(.15+t*(1-t)*.24));g.rotate(Math.atan2(dz,dx));
      const length=Math.max(8,Math.min(45,unit*(bolt?.188:.256)));
      g.beginPath();g.moveTo(-length,0);g.lineTo(0,0);
      g.lineCap='round';g.lineWidth=3;g.strokeStyle='#422719';g.stroke();
      g.lineWidth=1.4;g.strokeStyle=bolt?'#d4dfeb':'#f2cc7d';g.stroke();
      g.beginPath();g.moveTo(-4,-2);g.lineTo(1,0);g.lineTo(-4,2);g.fillStyle=light;g.fill();
      g.restore();
    }
  }
  return crown;
}
