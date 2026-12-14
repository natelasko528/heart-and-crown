import type { State } from '../sim/sim';
import type { Ship } from '../sim/navy';
import { DT } from '../sim/data';
import { battleTime } from './time';

const media=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
export const reducedWaterMotion=()=>!!media?.matches;
type Frame={time:number,x:number,y:number,heading:number};
const tracks=new WeakMap<Ship,{start:Frame,end:Frame}>();

// The hull, sightline check, hit test and local effects all see one interpolated
// point. At a bend turn along the shortest arc without cutting across the bank.
export function shipPose(s:State,ship:Ship,now=battleTime(s)) {
  let track=tracks.get(ship);
  if(!track||track.end.time!==s.time){
    const end={time:s.time,x:ship.x,y:ship.y,heading:ship.heading};
    const recent=track && Math.abs(track.end.time+DT-s.time)<.001;
    const start=recent?track!.end:end;
    tracks.set(ship,track={start,end});
  }
  const {start,end}=track;
  const fraction=reducedWaterMotion()?1:Math.max(0,Math.min(1,(now-s.time)/DT));
  const turn=end.heading-start.heading;
  const heading=start.heading+Math.atan2(Math.sin(turn),Math.cos(turn))*fraction*fraction*(3-2*fraction);
  let x=start.x+(end.x-start.x)*fraction,y=start.y+(end.y-start.y)*fraction;
  // Leave room for another hull at a shared berth. A concealed enemy
  // cannot move a friendly ship's visual position or reveal itself this way.
  const peer=s.ships?.find(v=>v!==ship&&v.owner===ship.owner&&Math.hypot(x-v.x,y-v.y)<1.25);
  if(peer){
    const a=peer.id<ship.id?peer.heading:ship.heading;
    // Separate the beams well before the bows meet, then ease both
    // vessels back towards mid-channel as their sterns draw clear.
    const t=Math.min(1,(1.25-Math.hypot(x-peer.x,y-peer.y))/.59);
    const gap=(ship.id<peer.id?1:-1)*.204*t*t*(3-2*t);
    x+=Math.cos(a)*gap; y-=Math.sin(a)*gap;
  }
  return {x,y,heading,moving:ship.path.length>0};
}
