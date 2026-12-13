import { T } from './data';
import type { State } from './sim';
export const banks = [[0,1],[1,0],[0,-1],[-1,0]] as const;
const inside=(s:State,x:number,y:number)=>x>=0 && x<s.w && y>=0 && y<s.h;
export function harborSite(s:State,x:number,y:number) {
  if(s.terrain[y*s.w+x]!==T.WATER)return 'Choose water beside land and leave fords open';
  let shore=false, exit=false;
  for(const [dx,dy] of banks) {
    if(!inside(s,x+dx,y+dy))continue;
    const t=s.terrain[(y+dy)*s.w+x+dx];
    if(t===T.WATER||t===T.FORD)exit=true;
    else shore=true;
  }
  return !shore?'Needs a bank alongside the pier':!exit?'Needs a navigable river':'';
}
export function shoreAngle(s:State,x:number,y:number) {
  let angle=0, best=-Infinity;
  for(const [dx,dy] of banks) {
    if(!inside(s,x+dx,y+dy))continue;
    const i=(y+dy)*s.w+x+dx, t=s.terrain[i];
    if(t===T.WATER||t===T.FORD) continue;
    const score=t===T.GRASS||t===T.FERTILE ? 2 : t===T.HILL?0:1;
    if(score>best){angle=Math.atan2(dx,dy); best=score;}
  }
  return angle;
}
