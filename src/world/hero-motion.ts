import type { State } from '../sim/sim';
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
    if(!still&&age>=0&&age<duration&&d.swungWeapon!=='bow'&&d.swungWeapon!=='crossbow'){
      const path=spear?jab:axe?chop:cuts[d.index];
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
      const side=d.index===1?-1:1;
      const sweep=Math.tanh((blocked&&since>=0?(f-1)*impact:through)/.059);
      // Sweep the edge across the target, with zero offset on the exact
      // damage frame. A spear stays on line through its extra extension.
      sliceX=spear?0:-side*sweep*(heavy?(axe?.19:.065):.32);
      sliceY=spear?0:-sweep*(heavy?.48:side*.19);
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
      const angle=[1.12,-.72,.26][last]*linger;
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
export function archery(d:Duel|undefined,now:number,bolt:boolean,still:boolean){
  const release=now-(d?.fired??-100);
  const fired=release>=0&&release<(bolt?.67:.53)&&!d?.drawing;
  const lower=d&&!d.drawing&&!fired&&!still?d.letDown*smooth(1-(now-d.cancelled)/.18):0;
  const draw=d?.drawing?d.draw(now):lower;
  const clear=stringTime(bolt);
  // Short, damped vibration of the tips. Both halves of the string and
  // the bow limbs use the same displacement even as the hand opens.
  const after=Math.max(0,release-clear);
  const ring=still?0:-.087*Math.sin(108*after)*Math.exp(-24*after)*smooth(1-after/.2);
  const tension=bolt?smooth((draw-.12)/.48):smooth((draw-.2)/.8);
  const flexion=fired?smooth(1-release/clear)+ring:tension;
  const lock=fired?smooth(1-(release-.11)/(bolt?.5:.37)):smooth((draw-(bolt?.77:.14))/(bolt?.23:.86));
  const recoil=fired&&!still?Math.sin(34*release)*Math.exp(-12*release)*smooth(1-release/.36):0;
  const launch=fired&&release<clear&&!!d?.flight;
  const loaded=launch||draw>(bolt?.63:.01);
  const load=fired?0:bolt?1-smooth((draw-.63)/.21):1-smooth(draw/.2);
  const follow=fired?smooth(1-(release-.085)/.38):0;
  const crank=bolt?smooth(draw/.12)*smooth((.675-draw)/.075):0;
  const feed=bolt?(1-crank)*smooth((draw-.6)/.04)*smooth((.985-draw)/.145):0;
  return {draw,lock,recoil,flexion,loaded,load,follow,crank,feed,release,fired};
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
