import { type Duel, shield } from '../sim/duel';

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
const smooth=(x:number)=>x<=0?0:x>=1?1:x*x*(3-2*x);
export function gesture(d:Duel|undefined,now:number,still:boolean){
  let a=rest,b=rest,t=0,kick=0,cant=0,guard=0,rebound=0;
  if(d){
    const age=now-d.started, {impact,duration}=d.stroke;
    const held=d.hit&&d.resolved?Math.min(.06,duration-impact-.05):0;
    if(!still&&age>=0&&age<duration){
      // Momentary stop on contact. A miss carries through immediately.
      const f=age<impact?age/impact:1+Math.max(0,(age-impact-held)/(duration-impact-held));
      const curve=curves[d.index];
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
