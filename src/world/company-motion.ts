import { ABIL, DT } from '../sim/data';
import type { BattleState, Company } from '../sim/sim';
import { launchFraction } from './time';

/** Pose values are local to the mesh. The same pose drives the colour and depth passes. */
type Angles = [number,number,number,number];
export type Pose = {legs:Angles; arms:Angles; detail:Angles;balance:Angles;hind:Angles};
export type Actor = {
  x:number;z:number;angle:number;hp:number;time:number;tick:number;
  fromX:number;fromZ:number;goalX:number;goalZ:number;
  step:number;speed:number;hurt:number;brace:number;charge:number;route:number;lanes:number[];
};
export type Action = {focus?:BattleState['target'];type:Company['type']|'porter';load?:number;bend?:number;step:number;speed:number;pull:number;strike:number;flinch:number;brace:number;charge:number;route:number;lanes:number[];gain:number};
const tau=Math.PI*2, horseStride=.74, footStride=.432;
export const porterTrip={distance:.57,size:.78} as const;
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
function smooth(t:number){
  const u=clamp(t);
  return u*u*(3-2*u);
}

export function actor(c:Company,now:number,tick:number):Actor {
  return {x:c.x,z:c.y,goalX:c.x,goalZ:c.y,fromX:c.x,fromZ:c.y,
    angle:c.order?.heading??0,hp:c.hp,time:now,tick,step:c.id*2.39996,speed:0,hurt:-10,brace:0,charge:0,route:0,lanes:[]};
}

// The display follows the last two simulation samples. Accumulate each stride
// from actual travel so changing game speed never makes the feet skate.
export function advance(a:Actor,c:Company,b:BattleState,now:number,tick:number,reduced:boolean):Action {
  const dt=Math.max(0,now-a.time);
  if(tick!==a.tick){
    a.fromX=a.goalX;a.fromZ=a.goalZ;
    a.goalX=c.x;a.goalZ=c.y;
  }
  const dx=c.x-a.fromX,dz=c.y-a.fromZ,dist=Math.hypot(dx,dz);
  const snap=reduced||dist>1||tick-a.tick>DT+.001;
  const fraction=snap?1:clamp((now-tick)/DT);
  const x=a.fromX+fraction*dx,z=a.fromZ+fraction*dz;
  // A skipped tick can be followed by another draw in the same tick. Do
  // not interpolate backwards to an old sample after catching up.
  if(snap){a.fromX=c.x;a.fromZ=c.y}
  const move=Math.hypot(x-a.x,z-a.z);
  const horse=c.type==='knights';
  const focal=b.phase!=='idle'?b.target:undefined;
  const volley=c.type==='archers'?c.abT:undefined;
  const aim=volley??focal;
  const u=aim?aim.x-c.x:dx,v=aim?aim.y-c.y:dz;
  const heading=u*u+v*v>.00025 ? Math.atan2(u,v) : c.order?.heading;
  if(heading!==undefined){
    const turn=heading-a.angle;
    a.angle+=Math.atan2(Math.sin(turn),Math.cos(turn))*(snap?1:1-Math.exp(-dt*19));
  }
  if(move<1&&!reduced)a.step=(a.step+move*(c.type==='siege'?1/(.87*.125):tau/(horse?horseStride:footStride)))%tau;
  const gain=1-Math.exp(-dt*19);
  a.speed=reduced?0:a.speed+(clamp(dist/(horse?.282:.132))-a.speed)*gain;
  const wall=c.type==='militia'&&(c.abOn??0)>now;
  a.brace=reduced?0:a.brace+((b.braced||wall?1:0)-a.brace)*gain;
  a.charge=reduced?0:a.charge+((horse&&(c.abOn??0)>now?1:0)-a.charge)*gain;
  a.route=reduced?0:a.route+((c.route!==undefined?1:0)-a.route)*gain;
  if(!reduced&&a.hp>c.hp)a.hurt=c.hitAt!==undefined&&c.hitAt>=tick?c.hitAt:now;
  if(reduced)a.hurt=-10;
  a.hp=c.hp;a.time=now;a.tick=tick;a.x=x;a.z=z;
  const age=now-a.hurt;
  const flinch=reduced?0:smooth(age/.073)*(1-smooth((age-.073)/.32));
  // Arrow and stone flight in overlay.ts begins before impact. A melee swing
  // reaches its furthest point on the damage tick.
  let pull=0,strike=0;
  if(!reduced){
    const t=b.progress, launch=launchFraction(c.type)??1;
    const engine=c.type==='siege', ranged=launch<1;
    // Bows hold at full draw. The counterweight moves through a longer arc
    // and settles under its own weight after the stone is in flight.
    const drive=engine?.64:ranged?.78:horse?.68:c.type==='bandits'?.65:.73;
    const hold=engine?.68:ranged?.42:1;
    const follow=horse?.77:ranged?.52:.63;
    if(volley){
      // The manual volley has its own target and impact clock, independent
      // of ordinary attack cooldowns. Release with the first visible arrow.
      const progress=clamp(1-(volley.t-now)/ABIL.archers!.dur);
      const release=smooth((progress/launch-.65)/.35);
      pull=smooth(progress/(launch*.52))*(1-release);
      strike=release*(1-smooth((progress-launch)/(1-launch)));
    }else if(b.phase==='windup'){
      const rising=smooth(t/(launch*(engine?.43:ranged?.5:.64)));
      strike=smooth((t/launch-drive)/(1-drive));
      pull=rising*(1-strike);
      if(ranged)strike*=1-(1-hold)*smooth((t-launch)/(1-launch));
    }else if(b.phase==='strike')strike=hold*(1-(1-follow)*smooth(t));
    else if(b.phase==='recovery')strike=hold*follow*(1-smooth(t/(engine?.98:horse?.84:.68)));
  }
  return {focus:!volley&&focal?.id===-1?focal:undefined,type:c.type,route:a.route,charge:a.charge,step:a.step,speed:a.speed,brace:a.brace,pull,strike,flinch,lanes:a.lanes,gain:snap?1:gain};
}

const zero:Angles=[0,0,0,0];
export const still:Pose={legs:zero,arms:zero,detail:zero,balance:zero,hind:zero};
// A planted foot travels backwards at the formation's speed. Carry it
// through a curved return with matching velocity at toe-off and touchdown.
// The two lengths and rest angles come from the GLB hip/knee/ankle pivots.
type Footing={x:number;y:number;z:number;yaw:number;size:number};
type Sample=(x:number,z:number)=>number;
function stride(out:Angles,i:0|2,phase:number,speed:number,drop:number,rest:number,horse:boolean,rush:number){
  const cycle=phase-Math.floor(phase);
  const duration=horse?.26-.034*rush:.425;
  const span=horse?horseStride/(.79*.976):footStride/.976;
  const t=clamp((cycle-duration)/(1-duration));
  const lift=Math.sin(Math.PI*t);
  const height=(horse?.208:.177)+drop-speed*lift*lift*(horse?.074:.062);
  const z=rest*(1-speed)+speed*span*(duration*.5-cycle+smooth(t));
  out[i]=z;out[i+1]=height;
  return lift*lift*speed;
}

// The porter's two cycles are already eased by distance along the route.
// Move each boot between fixed landing points only while it is airborne.
// The short final step brings the feet back under the load before turning.
function carryStep(out:Angles,i:0|2,cycle:number,drop:number){
  const span=porterTrip.distance/(2*porterTrip.size);
  let from:number,to:number,t:number;
  if(i===0){
    const second=cycle>=1;
    from=second?1.21*span:.052;
    to=second?2*span+.052:1.21*span;
    t=clamp((cycle-(second?1.425:.425))/.575);
  }else if(cycle<.5){
    from=-.04;to=.71*span;t=clamp(cycle/.5);
  }else if(cycle<1.5){
    from=.71*span;to=1.71*span;t=clamp((cycle-.925)/.575);
  }else{
    from=1.71*span;to=2*span-.04;t=clamp((cycle-1.925)/.075);
  }
  const lift=Math.sin(Math.PI*t)**2;
  out[i]=from+(to-from)*smooth(t)-cycle*span;
  out[i+1]=.177+drop-lift*(i===2&&cycle>=1.5?.017:.042);
  return lift;
}

// Read the ground beneath each ankle, including both pairs of hooves.
// Lower the pelvis only as far as the downhill leg needs to stay in reach.
const bootReach=[.015,-.039].map(z=>Math.hypot(.075,.019)+Math.hypot(.102,z));
const hoofReach=[-.019,.043].map(z=>Math.hypot(.106,.012)+Math.hypot(.102,z));
function plant(out:Angles,base:Footing,sample:Sample,drop:number,horse:boolean,back=false,carry=false){
  const c=Math.cos(base.yaw),s=Math.sin(base.yaw);
  let settle=0;
  for(let i=0;i<4;i+=2){
    const x=(i?1:-1)*(horse?.058:.036),z=out[i]+(horse?(back?-.135:.135):0);
    const delta=(sample(base.x+base.size*(x*c+z*s),base.z+base.size*(z*c-x*s))-base.y)/base.size;
    // A swinging foot crossing a hollow shouldn't pull the body down.
    const lift=(horse?.208:.177)+drop-out[i+1];
    const adjustment=Math.max(-.165,Math.min(.165,delta))*(delta<0?1-smooth(lift/.032):1);
    const length=(horse?hoofReach:bootReach)[(i===0)!==back?0:1];
    const reach=Math.sqrt(Math.max(0,length*length-out[i]*out[i]));
    settle=Math.min(settle,(carry?reach-out[i+1]:Math.max(0,reach-out[i+1]))+adjustment);
    out[i+1]-=adjustment;
  }
  return settle;
}

function solve(out:Angles,i:0|2,rest:number,settle:number,horse:boolean,back=false){
  const z=out[i],height=Math.max(.015,out[i+1]+settle);
  const y1=horse?.106:.075, z1=horse?-.012:.019;
  const y2=.102,z2=horse?rest+.012:rest-.019;
  const l1=y1*y1+z1*z1,l2=y2*y2+z2*z2;
  // At full extension the knee goes straight, never beyond it.
  const knee=Math.acos(Math.max(-1,Math.min(1,(height*height+z*z-l1-l2)/(2*Math.sqrt(l1*l2)))));
  const turn=Math.atan2(Math.sqrt(l2)*Math.sin(knee),Math.sqrt(l1)+Math.sqrt(l2)*Math.cos(knee));
  const bend=back?-1:1;
  out[i]=Math.atan2(z1,y1)-Math.atan2(z,height)-bend*turn;
  out[i+1]=Math.atan2(z2,y2)-Math.atan2(z1,y1)+bend*knee;
}

export function pose(key:string,phase:number,action:Action|undefined,bearer:boolean,active:boolean,rank=0,base?:Footing,sample?:Sample):Pose {
  if(!active)return still;
  if(key==='brigands')key='archers';
  if(key==='bandits')key='militia';
  const {step=0,speed=0,pull=0,strike=0,flinch=0,brace=0,charge=0,route=0}=action??{};
  const breath=Math.sin(phase*2.7);
  if(key==='siege')return {...still,detail:[step,1.47*strike-.36*pull-.12*flinch,0,0]};
  if(key==='hoist')return {...still,detail:[.113*(1-Math.cos(phase*1.32)),0,0,0]};
  if(key==='boat')return {...still,detail:[.23*Math.sin(phase*1.54),.066*Math.cos(phase*1.54),0,0]};
  if(key==='duck')return {...still,detail:[.091*breath+.44*Math.pow(Math.max(0,Math.sin(phase*.98)),14),0,0,0]};
  if(key==='cow'||key==='sheep'||key==='deer'||key==='hare'){
    const forage=smooth((Math.sin(phase*.81)+.34)*1.35);
    const nod=key==='hare'?.25:key==='deer'?.87:.66;
    return {...still,detail:[nod*forage+.051*breath,.35*Math.sin(phase*3.45),0,0]};
  }
  const horse=key==='knights',bow=key==='archers';
  const outlaw=action?.type==='bandits'||action?.type==='brigands';
  const crew=action?.type==='siege';
  const offset=Math.sin(rank*2.39)*(outlaw?.28:.093);
  // Crew take two strides for every turn of a wheel.
  const cycle=step*(crew?2:1)/tau+offset;
  const sway=Math.sin(cycle*tau)*speed, rush=charge*speed, flight=route*speed;
  const recoil=flinch*(.93+.07*Math.sin(rank*4));
  // Let each rank gather at its own rate but share an exact release.
  const draw=pull*(1+offset*(1-pull));
  const push=strike*(1-offset*(1-strike));
  const idle=1-Math.max(speed,draw,push,brace,flinch);
  let drop=horse? speed*(-.047-.016*Math.cos(2*tau*(cycle-.13))-.009*rush)-.013*recoil
    : speed*(-.032+.017*Math.sin(tau*cycle)**2)-.013*draw-.009*push-.018*brace-.016*recoil
      -idle*(.003+.002*breath);
  const legs:Angles=[0,0,0,0],hind:Angles=[0,0,0,0];
  if(horse){
    // Diagonal pairs at a trot separate into four beats on a charge.
    const lead=.5-.26*rush, rear=cycle+.5-.14*rush;
    stride(legs,0,cycle,speed,drop,-.031,true,rush);
    stride(legs,2,cycle+lead,speed,drop,.031,true,rush);
    stride(hind,0,rear,speed,drop,.031,true,rush);
    stride(hind,2,rear+lead,speed,drop,-.031,true,rush);
    const settle=base&&sample?Math.max(-.145,Math.min(plant(legs,base,sample,drop,true),plant(hind,base,sample,drop,true,true))):0;
    drop+=settle;
    solve(legs,0,-.031,settle,true);
    solve(legs,2,.031,settle,true);
    solve(hind,0,.031,settle,true,true);
    solve(hind,2,-.031,settle,true,true);
  }else{
    const carry=key==='porter'&&!!base;
    const left=carry?carryStep(legs,0,cycle,drop):stride(legs,0,cycle,speed,drop,.034,false,0);
    const right=carry?carryStep(legs,2,cycle,drop):stride(legs,2,cycle+.5,speed,drop,-.020,false,0);
    const settle=base&&sample?Math.max(-.13,plant(legs,base,sample,drop,false,false,carry)):0;
    drop+=settle;
    solve(legs,0,.034,settle,false);
    solve(legs,2,-.020,settle,false);
    // Boot soles stay level until the toe rolls into the swing.
    hind[0]=-legs[0]-legs[1]+.56*left;
    hind[1]=-legs[2]-legs[3]+.56*right;
  }
  const arm=speed*Math.cos(tau*(cycle-.14));
  let lean=.023*breath+.135*speed+.16*flight+.18*rush-.18*draw+.272*push-.33*recoil+.114*brace;
  let twist=.054*idle*Math.sin(phase*.88)+.126*arm+.23*draw-.247*push+.18*recoil;
  let l=.29*arm-.38*draw-.5*brace-.26*recoil, r=-.32*arm+.46*draw-.63*push;
  let elbowL=-.14-.23*brace-.15*push,elbowR=-.13-.27*draw-.19*push;
  const aim=.09*breath+.23*draw+.91*brace+1.04*rush-.16*flight;
  let grip=aim+(1.52-aim)*push-.88*(r+elbowR+lean);
  if(key==='porter'){
    const load=clamp(action?.load??0),bend=clamp(action?.bend??0);
    hind[2]=load;
    lean=.07*speed+.085*load+.45*bend;
    twist*=1-load;
    l=.48*(1-load)*(1+arm);
    r=.48*(1-load)*(1-arm);
    elbowL=elbowR=-.1-.25*load;
    grip=0;
  }else if(bow){
    lean=.09*speed+.13*flight-.13*draw-.09*push-.24*recoil;
    twist+=.36*draw+.43*push;
    l=.17*arm+.82*draw+.37*push;elbowL=-.16-1.39*draw-.29*push;
    r=-.22*arm-.83*draw-.9*push;elbowR=-.17-.06*draw;
    grip=-(r+elbowR+lean)+.16*draw-.08*push-.23*flight;
  }else if(crew){
    lean=.1*speed+.35*draw-.17*push-.22*recoil;
    l-=.49*draw;r=-.22*arm-.58*draw+.32*push;
    grip=-(r+elbowR+lean)+.13*arm;
  }
  // Keep the flag grip fixed on its local attachment. The separate standard
  // follows the bearer's lift while the free arm and lower body stay animated.
  if(bearer){
    lean=twist=0;
    if(bow)l=elbowL=0;
    else r=elbowR=grip=0;
  }
  const head=.12*idle*Math.sin(phase*.92)-.54*twist+.34*flight;
  const nod=.036*breath-.4*lean-.13*recoil+.056*sway;
  const neck=.048*breath+.119*speed*Math.cos(tau*cycle*2)+.12*push-.118*recoil+.14*rush;
  return {legs,hind,arms:[l,r,grip,lean],balance:[twist,head,elbowL,elbowR],
    detail:[neck,.23*Math.sin(phase*3.17)+.21*sway,drop,nod]};
}
