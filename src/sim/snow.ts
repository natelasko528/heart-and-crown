// Snowfall and thaw depend only on map seed and game time. They never consume
// the simulation RNG. A private match ignores every local weather override.
import { snowBank } from '../sky';
import { T } from './data';
import type { State } from './sim';

export function snowTerrain(t:number){
  return t===T.WATER||t===T.FORD ? 0 : t===T.HILL ? 1 : t===T.FOREST ? .53 : .70;
}
export function setSoloSnow(s:State,weather:string){
  if(s.multiplayer||weather==='auto')delete s.snowMode;
  else s.snowMode=weather==='snow'?'snow':'dry';
}
export function snowCover(s:State){
  if(!s.multiplayer){
    if(s.snowMode==='snow'||s.time<(s.kingdoms?.[0]?.famineUntil??0))return 1;
    if(s.snowMode==='dry')return 0;
  }
  return snowBank(s.time,s.seed);
}
export function visualSnowCover(s:State,weather?:string){
  if(!s.multiplayer&&weather==='snow')return 1;
  return snowCover(s);
}
const ground=(s:State,x:number,y:number)=>snowTerrain(s.terrain[Math.floor(y)*s.w+Math.floor(x)]);
export const snowDepth=(s:State,x:number,y:number)=>snowCover(s)*ground(s,x,y);
export const visualSnowDepth=(s:State,x:number,y:number,weather?:string)=>visualSnowCover(s,weather)*ground(s,x,y);
// Exposed climbs build the deepest drifts. Tree cover shelters the trail.
export const snowSpeed=(cover:number,t:number)=>1-.35*cover*snowTerrain(t);
