import type { State } from '../sim/sim';
import type { AttackForm, attackForms } from '../sim/armory';
import { traceShot } from '../sim/hero-shot';
import { battleTime } from './time';
import { duel, type Duel, shield, strokes } from '../sim/duel';

// Keys are timed against the combat clock. 0 is the start, 1 is contact,
// 2 is ready. The hand leads the turn, then the blade overtakes the hand.
type Key = [t:number,u:number,v:number,reach:number,pitch:number,roll:number,twist:number,aim:number];
const rest:Key=[0,.55,-.60,1,-.25,-.13,.14,0];
const end:Key=[...rest];
end[0]=2;
const cuts:Key[][]=[
  [rest,[.39,.79,-.38,.91,-.14,-.87,.52,0],[.68,.65,-.22,1.02,-.44,-.65,.36,.04],
    [.86,.46,-.24,1.23,-.85,-.12,.13,.44],[1,.32,-.28,1.36,-1.05,.43,-.14,1],
    [1.17,-.12,-.44,1.32,-.88,1.18,-.32,.31],[1.34,-.25,-.58,1.13,-.49,1.73,-.44,0],
    [1.58,.04,-.76,.96,-.44,1.44,-.17,0],[1.83,.49,-.65,.97,-.32,.05,.19,0],end],
  [rest,[.39,.05,-.77,.93,-.34,1.35,-.46,0],[.64,-.10,-.65,1.03,-.63,1.52,-.53,0],
    [.84,.02,-.48,1.25,-.96,1.02,-.31,.42],[1,.035,-.42,1.38,-1.08,.28,.07,1],
    [1.16,.45,-.18,1.29,-.88,-.62,.39,.34],[1.36,.68,-.09,1.09,-.51,-1.13,.67,0],
    [1.62,.76,-.3,.94,-.26,-.96,.59,0],[1.87,.58,-.61,.99,-.3,-.18,.24,0],end],
  [rest,[.27,.69,-.21,.93,-.23,-.76,.34,0],[.57,.46,.36,.92,.25,-.51,.35,0],
    [.75,.32,.33,1.04,-.29,-.08,.23,0],[.88,.25,.08,1.27,-.93,.24,.09,.38],
    [1,.115,-.33,1.41,-1.19,.34,.04,1],[1.16,.08,-.67,1.34,-1.65,.54,-.11,.3],
    [1.35,.07,-.85,1.16,-1.67,.64,-.07,0],[1.61,.34,-.78,.96,-.92,.47,.07,0],
    [1.87,.58,-.54,.98,-.23,-.17,.18,0],end],
];
const jab:Key[]=[
  rest,[.33,.72,-.78,.81,-.48,-.48,.53,0],[.59,.71,-.72,.84,-.81,-.52,.42,.15],
  [.79,.43,-.48,1.18,-.98,-.16,.29,.77],[1,.38,-.47,1.57,-1.18,.01,.17,1],
  [1.12,.32,-.43,1.65,-1.21,.04,.14,.98],[1.28,.3,-.41,1.56,-1.21,.09,.13,.86],
  [1.59,.57,-.69,.97,-.67,.02,.13,.1],[1.76,.61,-.67,.89,-.38,-.03,.18,0],end,
];
const chop:Key[]=[
  rest,[.27,.78,-.38,.89,-.16,-.85,.48,0],[.51,.66,-.07,.95,.03,-.68,.44,0],
  [.68,.51,.12,1.03,.07,-.35,.36,0],[.82,.43,.06,1.15,-.42,-.16,.12,.1],
  [1,.29,-.32,1.35,-.97,.28,-.13,1],[1.12,.12,-.63,1.31,-1.39,.76,-.29,.26],
  [1.32,-.04,-.86,1.14,-1.55,1.26,-.36,0],[1.53,.11,-.89,.98,-1.14,1.19,-.21,0],
  [1.79,.54,-.66,.93,-.34,.04,.22,0],[1.91,.59,-.57,.98,-.2,-.18,.2,0],end,
];

// Keep the shield in play during the straight thrust. Withdraw the point
// before turning the wrist back into guard.
const point:Key[]=[
  rest,[.31,.61,-.46,.84,-.81,-.16,.45,.04],[.54,.51,-.34,.88,-1.18,.14,.53,.4],
  [.78,.32,-.27,1.19,-1.29,.19,.41,.9],[1,.19,-.23,1.54,-1.38,.12,.36,1],
  [1.14,.17,-.22,1.59,-1.38,.1,.34,1],[1.42,.32,-.32,1.22,-1.27,.05,.32,.68],
  [1.67,.55,-.52,.93,-.82,-.21,.22,.06],[1.85,.6,-.59,.97,-.31,-.18,.14,0],end,
];
const backhand:Key[]=[
  rest,[.32,.24,-.33,.96,-.34,.79,-.3,0],[.55,-.13,-.11,1,-.13,1.27,-.47,0],
  [.78,-.08,-.14,1.2,-.71,.93,-.29,.19],[1,.13,-.33,1.38,-1.06,.11,.1,1],
  [1.19,.53,-.51,1.29,-1.12,-.72,.41,.29],[1.38,.73,-.68,1.1,-.8,-1.21,.59,0],
  [1.62,.72,-.71,.96,-.43,-.78,.45,0],[1.83,.58,-.57,.98,-.21,-.09,.13,0],end,
];
// The spear point stays ahead of the grip on both lines. The top hand
// pitches down from shoulder height or lifts into the target from below.
const highThrust:Key[]=[
  rest,[.29,.69,-.26,.92,-.35,-.6,.29,0],[.53,.62,.12,.9,-.76,-.79,.32,.12],
  [.74,.51,.17,1.13,-1.32,-.53,.18,.57],[1,.36,.08,1.47,-1.62,-.21,.05,1],
  [1.14,.32,.01,1.54,-1.57,-.13,.04,.95],[1.38,.46,-.01,1.24,-1.37,-.23,.14,.63],
  [1.63,.62,-.19,.96,-.62,-.43,.28,.03],[1.86,.58,-.55,.98,-.28,-.25,.17,0],end,
];
const lowLunge:Key[]=[
  rest,[.26,.42,-.73,.91,-.39,.07,.03,0],[.54,.29,-.89,.8,-.56,.32,-.07,.09],
  [.76,.2,-.82,1.09,-.74,.34,-.08,.62],[1,.14,-.63,1.58,-1.03,.18,-.05,1],
  [1.15,.14,-.54,1.69,-1.11,.14,.02,.98],[1.32,.23,-.53,1.55,-1.05,.07,.08,.79],
  [1.58,.39,-.76,1.02,-.7,.21,.14,.16],[1.81,.54,-.7,.91,-.38,.04,.22,0],end,
];
// A level cross-body hew and a low-to-high hook. Both land on the
// sharpened cheek, then the heavy head pulls the hands past contact.
const hewingCut:Key[]=[
  rest,[.31,.76,-.54,.89,-.19,-1.14,.51,0],[.58,.8,-.36,.93,-.29,-1.56,.68,0],
  [.8,.59,-.27,1.15,-.83,-.95,.32,.16],[1,.24,-.24,1.37,-1.08,.12,-.08,1],
  [1.17,-.07,-.26,1.31,-1.17,.84,-.3,.34],[1.38,-.26,-.37,1.12,-.94,1.57,-.46,0],
  [1.57,-.16,-.69,.97,-.62,1.56,-.33,0],[1.79,.36,-.74,.9,-.42,.53,.04,0],
  [1.92,.55,-.57,.98,-.21,-.08,.14,0],end,
];
const risingHook:Key[]=[
  rest,[.27,.61,-.79,.92,-.58,-.56,.33,0],[.51,.63,-.88,.91,-1.08,-1.02,.52,0],
  [.79,.48,-.71,1.1,-1.27,-.61,.27,.14],[1,.22,-.41,1.35,-1.04,.29,.01,1],
  [1.17,.05,-.08,1.31,-.74,.92,-.28,.32],[1.36,-.04,.11,1.09,-.31,1.19,-.35,0],
  [1.56,.05,.04,.96,-.14,1.04,-.26,0],[1.78,.42,-.38,.93,-.21,.29,-.01,0],
  [1.93,.56,-.59,.99,-.27,-.15,.14,0],end,
];

type MeleeForm=Exclude<AttackForm,(typeof attackForms)['bow'|'crossbow'][number]>;
// Signed travel across the aim point, then rotation carried into guard.
const strokesByForm:Record<MeleeForm,{path:Key[];x:number;y:number;exit:number}>={
  forehand:{path:cuts[0],x:-.32,y:-.19,exit:1.12},
  risingCut:{path:cuts[1],x:.32,y:.19,exit:-.72},
  overhead:{path:cuts[2],x:-.065,y:-.48,exit:.26},
  point:{path:point,x:0,y:0,exit:.11},
  backhand:{path:backhand,x:.29,y:-.28,exit:-.61},
  hipJab:{path:jab,x:0,y:0,exit:0},
  highThrust:{path:highThrust,x:0,y:-.085,exit:0},
  lowLunge:{path:lowLunge,x:0,y:.072,exit:0},
  chop:{path:chop,x:-.19,y:-.48,exit:0},
  hewingCut:{path:hewingCut,x:-.39,y:-.04,exit:0},
  risingHook:{path:risingHook,x:-.22,y:.35,exit:0},
};
function isMelee(form:AttackForm):form is MeleeForm{return form in strokesByForm}
const smooth=(x:number)=>x<=0?0:x>=1?1:x*x*(3-2*x);

// Shape-preserving Hermite interpolation. Use seconds for both tangents,
// including the join between the short windup and the longer recovery.
// Extrema stop naturally and the grip never overshoots its authored range.
function tangent(path:Key[],i:number,channel:number,up:number,down:number){
  if(i<=0||i>=path.length-1)return 0;
  const a=path[i-1],b=path[i],c=path[i+1];
  const left=(b[channel]-a[channel])/((b[0]-a[0])*(a[0]<1?up:down));
  const right=(c[channel]-b[channel])/((c[0]-b[0])*(b[0]<1?up:down));
  return left*right<=0?0:2*left*right/(left+right);
}
export function gesture(d:Duel|undefined,now:number,still:boolean){
  let u=rest[1],v=rest[2],reach=rest[3],pitch=rest[4],roll=rest[5],twist=rest[6],aim=0;
  let kick=0,cant=0,guard=0,rebound=0,sliceX=0,sliceY=0,drive=0,brace=0;
  if(d){
    const age=now-d.started, {impact,duration}=d.stroke;
    const spear=d.swungWeapon==='spear',axe=d.swungWeapon==='axe';
    const heavy=axe||d.index===2;
    if(!still&&age>=0&&age<duration&&isMelee(d.form)){
      const stroke=strokesByForm[d.form],{path}=stroke;
      const hit=d.resolved&&d.hit,blocked=!!hit&&hit.blocked;
      const hold=hit?(blocked?.05:heavy?.068:spear?.024:.039):0;
      const down=duration-impact-hold;
      const since=age-impact;
      const through=since<0?since:Math.max(0,since-hold);
      let f=1+through/(since<0?impact:down);
      // A parry returns the blade to the attacking side. Keep the remaining
      // time on the same clock so the next input always finds a ready grip.
      if(blocked&&since>=0)f=1-smooth(f-1);
      let i=0;
      while(i<path.length-2&&f>path[i+1][0])i++;
      const a=path[i],b=path[i+1],span=b[0]-a[0];
      const x=(f-a[0])/span,t=smooth(x),dt=span*(a[0]<1?impact:down);
      const value=(n:number)=>a[n]+(b[n]-a[n])*t+dt*x*(1-x)*(
        (1-x)*tangent(path,i,n,impact,down)-x*tangent(path,i+1,n,impact,down));
      u=value(1);v=value(2);reach=value(3);pitch=value(4);roll=value(5);twist=value(6);aim=value(7);
      const side=stroke.x>0?-1:1;
      const sweep=Math.tanh((blocked&&since>=0?(f-1)*impact:through)/.059);
      // Sweep the edge across the target, with zero offset on the exact
      // damage frame. A spear stays on line through its extra extension.
      sliceX=stroke.x*sweep;
      sliceY=stroke.y*sweep;
      drive=smooth(age/(impact*.88))*smooth((duration-age)/(down*.77));
      brace=Math.sin(Math.PI*f)*side;
      cant=brace*(spear?.005:heavy?.017:.012);
      if(hit&&since>=0){
        const q=since/(blocked?.26:heavy?.23:.17);
        if(q<1)kick=Math.sin(q*8)*(1-q)**2*(blocked?2:heavy?1.45:spear?.63:1);
      }
    }
    // Carry the exit guard into a chained sword cut, even if the player
    // waits a few frames before pressing attack again.
    if(!still&&d.swungWeapon==='sword'&&d.hit&&!d.hit.blocked){
      const last=d.resolved?d.index:(d.index+2)%3;
      const linger=d.resolved?smooth((age-duration+.16)/.16)*smooth((duration+.23-age)/.23):
        smooth((.23-(d.started-d.contact-strokes[last].duration+strokes[last].impact))/.23)*smooth(1-age/(impact*.68));
      const from=d.resolved?d.form:d.previousForm;
      const angle=from&&isMelee(from)?strokesByForm[from].exit*linger:0;
      u-=angle*.29;v-=.08*angle;roll+=angle;twist-=.27*angle;
    }
    const up=now-d.shieldUp;
    guard=still?Number(d.shielded(now)):smooth(up/.115)*smooth((shield.duration+.17-up)/.22);
    const q=(now-d.defended)/.28;
    if(!still&&q>=0&&q<1)rebound=Math.sin(7*q)*(1-q)**2;
  }
  return {u,v,reach,pitch,roll,twist,aim,kick,cant,guard,rebound,sliceX,sliceY,drive,brace};
}

// Until the nock clears the string the first-person rig owns the shaft.
// After that the world renderer owns it, including on a late frame.
export const stringTime=(bolt:boolean)=>bolt?.034:.046;
function shotAim(d:Duel|undefined,now:number,bolt:boolean,still:boolean){
  const release=now-(d?.fired??-100);
  const fired=release>=0&&release<(bolt?.67:.53)&&!d?.drawing;
  const lower=d&&!d.drawing&&!fired&&!still?d.letDown*smooth(1-(now-d.cancelled)/.18):0;
  const draw=d?.drawing?d.draw(now):lower;
  const lock=fired?smooth(1-(release-.11)/(bolt?.5:.37)):smooth((draw-(bolt?.77:.14))/(bolt?.23:.86));
  return {draw,lock,release,fired};
}

// Use the same clock as the grip so pausing, interrupting a draw or
// holding indefinitely never leaves the sight moving on its own.
export function bowFocus(d:Duel|undefined,now:number,quiet:boolean){
  return !quiet&&d?.swungWeapon==='bow'?shotAim(d,now,false,false).lock:0;
}
export function archery(d:Duel|undefined,now:number,bolt:boolean,still:boolean){
  const {draw,lock,release,fired}=shotAim(d,now,bolt,still);
  const clear=stringTime(bolt);
  // Short, damped vibration of the tips. Both halves of the string and
  // the bow limbs use the same displacement even as the hand opens.
  const after=Math.max(0,release-clear);
  const ring=still?0:-.087*Math.sin(108*after)*Math.exp(-24*after)*smooth(1-after/.2);
  const tension=bolt?smooth((draw-.12)/.48):smooth((draw-.2)/.8);
  const flexion=fired?smooth(1-release/clear)+ring:tension;
  const recoil=fired&&!still?Math.sin(34*release)*Math.exp(-12*release)*smooth(1-release/.36):0;
  const launch=fired&&release<clear&&!!d?.flight;
  const loaded=launch||draw>(bolt?.63:.01);
  const load=fired?0:bolt?1-smooth((draw-.63)/.21):1-smooth(draw/.2);
  const follow=fired?smooth(1-(release-.085)/.38):0;
  const crank=bolt?smooth(draw/.12)*smooth((.675-draw)/.075):0;
  const feed=bolt?(1-crank)*smooth((draw-.6)/.04)*smooth((.985-draw)/.145):0;
  // A high set lifts first and settles onto the sight. A low set scoops
  // the weapon in from the side. Roll about the shaft once on target.
  // Use draw (including a cancelled draw) so time spent holding is free.
  const low=d?.form==='cantDraw'||d?.form==='cradle';
  const high=d?.form==='highDraw'||d?.form==='shoulder';
  const line=still?0:low?-1:high?1:0;
  const raise=smooth(draw/(bolt?.27:.39))*(1-lock);
  const bank=line*(raise*(low?.55:.31)+lock*(bolt?.16:low?.58:.32));
  const settle=fired?Math.sin(Math.PI*smooth((release-clear)/(bolt?.54:.43))):0;
  const lift=line*(raise*(low?.135:.26)+settle*(low?.105:.095));
  const across=line*(bolt?.19*raise-.12*settle:.09*(raise-settle));
  return {draw,lock,recoil,flexion,loaded,load,follow,crank,feed,release,fired,
    line,bank,lift,across};
}

// Use the same interpolated shot position in both renderers. Check the
// unsimulated fraction too so a bolt cannot appear beyond an obstacle.
export function missilePosition(s:State,id:number,visible:(s:State,x:number,y:number)=>boolean){
  const shot=(s.multiplayer||id===0)?duel(s,id)?.flight:undefined;
  if(!shot)return;
  const age=Math.max(0,battleTime(s)-shot.started);
  const r=Math.min(shot.reach,age*shot.speed);
  const t=r/shot.reach,dx=Math.sin(shot.yaw),dz=-Math.cos(shot.yaw);
  const x=shot.x+dx*r,z=shot.y+dz*r;
  if(x>=0&&x<s.w&&z>=0&&z<s.h&&visible(s,Math.floor(x),Math.floor(z))&&
      traceShot(s,id,shot,shot.travelled,r)===undefined){
    return {x,z,dx,dz,r,t,age,bolt:shot.weapon==='crossbow',yaw:shot.yaw,reach:shot.reach};
  }
}
