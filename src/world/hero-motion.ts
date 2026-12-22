import type { State } from '../sim/sim';
import { traceShot } from '../sim/hero-shot';
import { battleTime } from './time';
import { duel, type Duel, shield } from '../sim/duel';

// The first part of each curve runs from input to contact. The second
// part runs from contact to recovery. The same clock drives hit resolution,
// the moving rig, and sound, even when frame timing is uneven.
type Key = [t:number,u:number,v:number,reach:number,pitch:number,roll:number,twist:number,aim:number];
const rest:Key=[0,.55,-.60,1,-.25,-.13,.14,0];
const curves:Key[][]=[
  [rest,[.42,.75,-.35,.93,-.24,-.95,.45,0],[.78,.46,-.23,1.09,-.67,.05,.10,.09],
   [1,.16,-.26,1.34,-.74,.47,-.21,1],[1.28,-.13,-.47,1.14,-.54,1.72,-.5,0],
   [1.61,.23,-.73,.96,-.48,.89,.07,0],[1.87,.54,-.58,1,-.25,-.08,.16,0],[2,...rest.slice(1)] as Key],
  [rest,[.48,.11,-.67,.95,-.09,1.69,-.59,0],[.76,.05,-.47,1.21,-.68,.83,-.31,.08],
   [1,.12,-.23,1.38,-1.11,.25,.12,1],[1.33,.55,-.05,1.09,-.37,-1.05,.71,0],
   [1.64,.68,-.42,.92,-.24,-.7,.53,0],[1.89,.55,-.63,.99,-.29,-.09,.2,0],[2,...rest.slice(1)] as Key],
  [rest,[.31,.60,-.05,.91,-.18,-.53,.2,0],[.62,.39,.48,.92,.21,.26,.48,0],
   [.86,.26,.19,1.25,-.94,.42,.04,.1],[1,.09,-.26,1.4,-1.32,.25,.04,1],
   [1.27,.04,-.65,1.27,-1.82,.39,-.14,0],[1.6,.35,-.75,1,-.78,.33,.08,0],
   [1.88,.56,-.56,1,-.21,-.18,.15,0],[2,...rest.slice(1)] as Key],
];
// A narrow spear thrust and a slower overhand chop have different
// anticipation and follow-through, but use the same simulation impact beat.
const jab:Key[]=[
  rest,[.45,.7,-.74,.82,-.23,-.1,.47,0],[.7,.49,-.56,.98,-.39,.12,.32,.16],
  [1,.05,-.14,1.66,-.57,.19,.04,1],[1.19,.05,-.19,1.57,-.58,.18,.06,.85],
  [1.63,.51,-.71,.91,-.34,.14,.16,0],[2,...rest.slice(1)] as Key
];
const chop:Key[]=[
  rest,[.39,.73,-.22,.92,-.08,-.74,.53,0],[.64,.49,.18,.92,.14,-.19,.35,0],
  [.83,.23,.27,1.17,-.56,.24,.04,.22],[1,.15,-.29,1.39,-1.16,.27,.03,1],
  [1.32,-.08,-.81,1.2,-1.52,1.05,-.3,0],[1.63,.3,-.81,1,-.58,.87,.03,0],
  [1.9,.57,-.62,1,-.23,-.18,.16,0],[2,...rest.slice(1)] as Key
];
const smooth=(x:number)=>x<=0?0:x>=1?1:x*x*(3-2*x);
export function gesture(d:Duel|undefined,now:number,still:boolean){
  let a=rest,b=rest,t=0,kick=0,cant=0,guard=0,rebound=0;
  if(d){
    const age=now-d.started, {impact,duration}=d.stroke;
    const held=d.hit&&d.resolved?Math.min(.06,duration-impact-.05):0;
    if(!still&&age>=0&&age<duration&&d.swungWeapon!=='bow'&&d.swungWeapon!=='crossbow'){
      // Momentary stop on contact. A miss carries through immediately.
      const f=age<impact?age/impact:1+Math.max(0,(age-impact-held)/(duration-impact-held));
      const curve=d.swungWeapon==='spear'?jab:d.swungWeapon==='axe'?chop:curves[d.index];
      let i=1;
      while(i<curve.length-1&&f>curve[i][0])i++;
      a=curve[i-1];b=curve[i];
      const x=(f-a[0])/(b[0]-a[0]);
      t=.32*x+.68*smooth(x);
      cant=Math.sin(f*Math.PI)*[.013,-.016,.008][d.index];
      const q=(now-d.contact)/.22;
      if(d.hit&&q>=0&&q<1)kick=(1-q)**2*Math.cos(5*q)*(d.index===2?1.4:1);
    }
    const up=now-d.shieldUp;
    guard=still?Number(d.shielded(now)):smooth(up/.115)*smooth((shield.duration+.17-up)/.22);
    const q=(now-d.defended)/.28;
    if(!still&&q>=0&&q<1)rebound=Math.sin(7*q)*(1-q)**2;
  }
  const value=(i:number)=>a[i]+(b[i]-a[i])*t;
  return {u:value(1),v:value(2),reach:value(3),pitch:value(4),roll:value(5),twist:value(6),aim:value(7),
    kick,cant,guard,rebound};
}

// Use the same interpolated shot position in both renderers. Check the
// unsimulated fraction too so a bolt cannot appear beyond an obstacle.
export function missilePosition(s:State,id:number,visible:(s:State,x:number,y:number)=>boolean){
  const shot=(s.multiplayer||id===0)?duel(s,id)?.flight:undefined;
  if(!shot)return;
  const r=Math.min(shot.reach,Math.max(0,battleTime(s)-shot.started)*shot.speed);
  const t=r/shot.reach,dx=Math.sin(shot.yaw),dz=-Math.cos(shot.yaw);
  const x=shot.x+dx*r,z=shot.y+dz*r;
  if(x>=0&&x<s.w&&z>=0&&z<s.h&&visible(s,Math.floor(x),Math.floor(z))&&
      traceShot(s,id,shot,shot.travelled,r)===undefined){
    return {x,z,dx,dz,r,t,bolt:shot.weapon==='crossbow',yaw:shot.yaw,reach:shot.reach};
  }
}
