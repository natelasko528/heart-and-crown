import { generalPointerDistance, hitGeneral } from './general-markers';
import { hostile, seesTile, type State } from './sim/sim';

/** A fresh sight test is cheap after a screen hit. It also rejects a pose
 * from the previous frame after losing a scout or an ally. */
export function visibleLeader(s:State,seat:number,owner:number){
  const g=s.generals?.[owner];
  if(!g || owner===seat || !s.kingdoms[owner]?.alive || g.hp<=0 || g.downUntil>s.time)return;
  if(seesTile(s,seat,Math.floor(g.x),Math.floor(g.y)))return g;
}

export function generalAtPointer(s:State,x:number,y:number,seat:number):number|undefined{
  let distance=Infinity,owner:number|undefined;
  for(const g of s.generals??[]){
    if(!hitGeneral(s,x,y,g.owner))continue;
    const d=generalPointerDistance(s,x,y,g.owner);
    if(d>=distance || (g.owner!==seat && !visibleLeader(s,seat,g.owner)))continue;
    distance=d;owner=g.owner;
  }
  return owner===seat?undefined:owner;
}

/** A battle map pin is exact. Do not divert a march to a nearby army,
 * or name a concealed opponent who happens to be on the route. */
export function enemyAtTile(s:State,seat:number,x:number,y:number){
  return s.generals?.find(g=>Math.floor(g.x)===x && Math.floor(g.y)===y &&
    hostile(s,seat,g.owner) && visibleLeader(s,seat,g.owner))?.owner;
}
