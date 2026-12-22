import type { OfficerState } from '../sim/officers';
import type { Personality } from '../sim/data';

// The device follows the appointment even when the player renames the officer.
// Mantle and major flag panels retain the kingdom's colour.
export type Livery = OfficerState['id'] | Personality;
interface Uniform {
  trim: string; feathers: number; cut: number; weight: number;
  emblem: number[][];
}
export const uniforms: Record<Livery,Uniform> = {
  rowan:{ trim:'#27604c', feathers:1, cut:32, weight:.96,
    emblem:[[0,-43,-28,-9,-11,-9,-29,12,29,12,11,-9,28,-9,0,-43],[0,12,0,32]] },
  edith:{ trim:'#923b33', feathers:2, cut:50, weight:.86,
    emblem:[[-23,30,-23,-41,30,-41,13,-24,30,-6,-23,-6]] },
  hugh:{ trim:'#315576', feathers:0, cut:0, weight:1.1,
    emblem:[[-24,23,-24,-14,-33,-14,-33,-36,-18,-36,-18,-23,-7,-23,-7,-36,7,-36,7,-23,18,-23,18,-36,33,-36,33,-14,24,-14,24,23,8,23,8,4,-8,4,-8,23,-24,23]] },
  maud:{ trim:'#614268', feathers:3, cut:-32, weight:1,
    emblem:[[0,-44,9,-16,34,-18,15,-1,23,26,0,11,-23,26,-15,-1,-34,-18,-9,-16,0,-44]] },
  captain:{ trim:'#54595a', feathers:0, cut:22, weight:.92,
    emblem:[[-31,6,0,-21,31,6,31,22,0,-5,-31,22,-31,6]] },
  warlord:{ trim:'#8a4129', feathers:1, cut:-34, weight:1.1,
    emblem:[[-35,-37,-27,6,0,31,27,6,35,-37,14,-15,-14,-15,-35,-37],[-28,-6,0,13,28,-6],[0,13,0,27]] },
  expansionist:{ trim:'#386147', feathers:2, cut:33, weight:1,
    emblem:[[-19,-43,-12,-7,0,6,12,-7,19,-43],[-36,-30,-29,-6,-13,-1],[36,-30,29,-6,13,-1],[0,6,0,32],[-18,8,0,18,18,8]] },
  merchant:{ trim:'#77522e', feathers:3, cut:0, weight:.89,
    emblem:[[0,-45,30,-6,0,31,-30,-6,0,-45],[-40,-6,40,-6],[0,-45,0,31]] },
};

const ease=(v:number)=>{
  const t=Math.min(1,Math.max(0,v));
  return t*t*(3-2*t);
};
const pulse=(age:number,peak:number,hold:number,end:number)=>
  ease(age/peak)*(1-ease((age-hold)/(end-hold)));

export function marshalAction(style:Livery, hit:number, injury:number, signal:number, pressure:number, still=false){
  const {weight}=uniforms[style];
  // Contact begins on the simulation event. Continue the arc through contact,
  // then draw the shoulder back before settling. A slower officer settles later.
  const strike=still?0:pulse(hit,.083,.155,.47*weight);
  const follow=still?0:pulse(hit,.25,.27,.69*weight);
  const returnArm=still?0:pulse(hit-.32,.24,.25,.57*weight);
  const windup=still?0:pressure*(1-ease(hit/.085));
  const brace=still?0:pulse(injury,.075,.14,.43);
  const rally=still?0:pulse(signal,.32,.76,1.52);
  return {
    strike,follow,returnArm,windup,
    flinch:brace*(1-.62*strike),
    raise:rally*(1-.9*strike)*(1-.5*follow),
    // A readable held guard remains in reduced motion.
    guard:injury>=0 && injury<.7 ? (still?.5:1-ease((injury-.35)/.35)) : 0,
  };
}

// The body travels .55 tiles per run cycle. Each boot has 186 units of
// reach in model coordinates. Lock it to the ground for exactly that
// distance, leaving a brief airborne interval between alternating steps.
export const runCycle=.55;
const reach=93,groundAngle=2*Math.PI*reach/(runCycle*1000);
const recovery=(angle:number)=>Math.max(0,angle-groundAngle)*Math.PI/(2*(Math.PI-groundAngle));
export function runningHip(phase:number,walk:number,offset:number){
  const nearest=Math.abs(Math.asin(Math.sin(phase)));
  const extension=reach*Math.min(1,nearest/groundAngle)*walk+offset;
  return 34+Math.sqrt(173*173-extension*extension)-6*walk+28*walk*Math.sin(recovery(nearest));
}

// Two-link sagittal leg. Distances are thousandths of a tile.
const upper=Math.hypot(88,7), lower=Math.hypot(87,7);
const thighRest=Math.atan2(7,88), shinRest=Math.atan2(-7,87);
const arccos=(t:number)=>Math.acos(Math.max(-1,Math.min(1,t)));
export function plantedLeg(side:number, phase:number, walk:number, hip:number, offset:number){
  const cycle=Math.atan2(side*Math.sin(phase),side*Math.cos(phase));
  const swing=recovery(Math.abs(cycle));
  const travel=swing===0?cycle/groundAngle:Math.sign(cycle)*Math.cos(swing);
  const lift=walk*Math.sin(swing);
  const z=travel*walk*reach+side*offset;
  const y=hip-4-30-48*lift;
  const length=Math.hypot(y,z);
  const angle=Math.atan2(-z,y);
  const thigh=angle+arccos((upper*upper+length*length-lower*lower)/(2*upper*length));
  const shin=angle-arccos((lower*lower+length*length-upper*upper)/(2*lower*length));
  const footPitch=-.36*lift*travel;
  return {
    thigh:thigh-thighRest, knee:shin-shinRest-thigh+thighRest,
    ankle:footPitch-shin+shinRest, lift, z,
  };
}

// Both the offline camera and the Canvas renderer use this crop. The
// standard needs extra room ahead of the actor only during a strike.
export const marshalCrop={span:.75,top:.64,columns:12};
export const equipmentCrop={span:.88,top:.71,columns:12};
export const marshalLeft=(cell:number,equipment=false)=>equipment?-.44:cell>=28&&cell<36?-.29:-.39;

// Repeated incoming hits can maintain guard indefinitely. While moving,
// retain the stride and layer reactions over it in the Canvas draw pass.
export function marshalCell(p:{
  phase:number; stride:number; walk:number; hit:number; draw?:number; change?:number;
  action:ReturnType<typeof marshalAction>;
}){
  const a=p.action;
  if(p.hit>=0&&p.hit<.61)return 28+Math.min(7,Math.floor(p.hit/.074));
  if(p.walk>.08)return Math.round(8*p.stride/Math.PI)&15;
  if(p.draw)return 23+Math.ceil(4*p.draw);
  if(p.change)return 35+Math.ceil(4*p.change);
  if(a.windup>.1)return 23+Math.ceil(4*a.windup);
  if(a.flinch>.05||a.guard>.08)return 35+Math.ceil(4*Math.max(a.flinch,.5*a.guard));
  if(a.raise>.04)return 39+Math.ceil(8*a.raise);
  return 16+(Math.floor(p.phase*4)&7);
}
