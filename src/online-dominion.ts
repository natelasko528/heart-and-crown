import { canReach, chronicle, endReign, type State } from './sim/sim';
import { walkable } from './sim/terrain';
import { DT } from './sim/data';

type Beacon={x:number;y:number;owner:number};
declare module './sim/sim' {
  interface State { beaconControl?:{posts:Beacon[];holder:number;ticks:number} }
}
export const HOLD_TICKS=180/DT;
export const POST_RADIUS=2.5;

export function placeBeacons(s:State){
  const posts:Beacon[]=[];
  // Search outward from a central triangle. Never choose an isolated
  // island, a keep, or a location in range of another beacon.
  for(const [u,v] of [[.5,.26],[.28,.65],[.72,.65]]){
    const tx=s.w*u,ty=s.h*v;
    const dist=(i:number)=>(i%s.w-tx)**2+(Math.floor(i/s.w)-ty)**2;
    const candidates=s.terrain.map((_,i)=>i).sort((a,b)=>dist(a)-dist(b));
    for(const i of candidates){
      const x=i%s.w,y=Math.floor(i/s.w);
      if(!walkable(s,x,y)||s.bAt[i]||s.kingdoms.some(k=>Math.hypot(x-k.hx,y-k.hy)<5)||
        posts.some(p=>Math.hypot(p.x-x,p.y-y)<6)||!s.companies.every(c=>canReach(s,c,x,y)))continue;
      posts.push({x,y,owner:-1});break;
    }
  }
  if(posts.length!==3)throw new Error('No accessible beacon sites.');
  s.beaconControl={posts,holder:-1,ticks:0};
}

export function tickBeacons(s:State){
  const d=s.beaconControl;
  if(!d||s.over)return;
  for(const p of d.posts){
    let owner=-1;
    const visit=(u:{owner:number;hp:number;x:number;y:number})=>{
      if(u.owner<0||u.hp<=0||!s.kingdoms[u.owner].alive||Math.hypot(u.x-p.x-.5,u.y-p.y-.5)>POST_RADIUS)return;
      owner=owner===-1||owner===u.owner?u.owner:-2;
    };
    for(const c of s.companies)if(c.route===undefined)visit(c);
    for(const g of s.generals??[])if(g.downUntil<=s.time)visit(g);
    p.owner=owner;
  }
  const [a,b,c]=d.posts.map(p=>p.owner);
  const leader=a>=0&&(a===b||a===c)?a:b>=0&&b===c?b:-1;
  if(leader!==d.holder){
    d.holder=leader;d.ticks=0;
    chronicle(s,leader<0?'The beacons are contested. The hold has ended.':
      s.kingdoms[leader].name+' controls two beacons. Break their hold in three minutes.','beacons');
  }
  if(leader>=0&&++d.ticks>=HOLD_TICKS)
    endReign(s,s.kingdoms[leader],'dominion',s.kingdoms[leader].name+' held two beacons for three minutes.');
}
export function beaconClock(s:State){
  const d=s.beaconControl!;
  return d.holder<0?'Hold 2 beacons · 3:00':s.kingdoms[d.holder].name+' · '+Math.ceil((HOLD_TICKS-d.ticks)*DT)+'s';
}
