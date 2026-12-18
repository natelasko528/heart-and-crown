import type { State } from '../sim/sim';
import type { Ship } from '../sim/navy';
import { app } from '../app';
import { skyAt, type Sky } from '../sky';
import { DT } from '../sim/data';
import { battleTime, launchFraction } from './time';

const media=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
export const reducedWaterMotion=()=>!!media?.matches;
type Frame={time:number,x:number,y:number,heading:number,beam:number,helm:number,way:number};
const ease=(v:number)=>v*v*(3-2*v);
const tracks=new WeakMap<Ship,{start:Frame,end:Frame}>();

function trackFor(s:State,ship:Ship){
  let track=tracks.get(ship);
  if(!track||track.end.time!==s.time){
    const previous=track&&track.end.time<s.time?track.end:undefined;
    // The rudder and wake lag a change of course. Derive both from
    // simulation samples so repeated draws and camera changes agree.
    const prior=previous&&Math.abs(previous.time+DT-s.time)<.001?previous:undefined;
    const delta=ship.heading-(previous?.heading??ship.heading);
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
    // Keep the transverse axis across skipped frames and reversals. Reset
    // positional interpolation and helm lag independently after a gap.
    const beam=previous?previous.beam+turn-(Math.abs(turn)>Math.PI/2?Math.sign(turn)*Math.PI:0):ship.heading;
    const helm=prior?Math.max(-1,Math.min(1,turn*.72+prior.helm*.45)):0;
    const target=ship.path.length?1:0;
    const way=prior?target+(prior.way-target)*(target?.36:.56):target;
    const end={time:s.time,x:ship.x,y:ship.y,heading:ship.heading,beam,way,helm};
    const start=prior??end;
    tracks.set(ship,track={start,end});
  }
  return track;
}

// The hull, sightline check, hit test and local effects all see one interpolated
// point. At a bend turn along the shortest arc without cutting across the bank.
export function shipPose(s:State,ship:Ship,now=battleTime(s)) {
  const track=trackFor(s,ship);
  const {start,end}=track;
  const fraction=reducedWaterMotion()?1:Math.max(0,Math.min(1,(now-s.time)/DT));
  const turn=end.heading-start.heading;
  const u=ease(fraction);
  const heading=start.heading+Math.atan2(Math.sin(turn),Math.cos(turn))*u;
  const helm=start.helm+(end.helm-start.helm)*u,way=start.way+(end.way-start.way)*u;
  let x=start.x+(end.x-start.x)*fraction,y=start.y+(end.y-start.y)*fraction;
  // Leave room for another hull at a shared berth. A concealed enemy
  // cannot move a friendly ship's visual position or reveal itself this way.
  for(const peer of s.ships??[]){
    if(peer===ship || peer.owner!==ship.owner)continue;
    // Include one step of approach travel, then compare both hulls at
    // the same interpolated instant regardless of which is drawn first.
    if(Math.abs(x-peer.x)>1.65 || Math.abs(y-peer.y)>1.65)continue;
    const other=trackFor(s,peer);
    const dx=other.start.x+(other.end.x-other.start.x)*fraction-x;
    const dy=other.start.y+(other.end.y-other.start.y)*fraction-y;
    const distance=Math.hypot(dx,dy);
    if(distance>=1.25)continue;
    const lead=peer.id<ship.id?other:track;
    const a=lead.start.beam+(lead.end.beam-lead.start.beam)*u;
    const t=Math.min(1,(1.25-distance)/.59);
    const gap=(ship.id<peer.id?1:-1)*.204*ease(t);
    x+=Math.cos(a)*gap; y-=Math.sin(a)*gap;
    break;
  }
  return {x,y,heading,helm,way,moving:ship.path.length>0};
}

// Both renderers sample the same wind once per frame for the whole fleet.
let sample:{seed:number;time:number;weather:string;sky:Sky}|undefined;
export function riverWind(s:State,now:number){
  const weather=s.multiplayer?'auto':app.settings.weather;
  if(!sample || sample.seed!==s.seed || sample.time!==now || sample.weather!==weather)
    sample={seed:s.seed,time:now,weather,sky:skyAt(now,s.seed,{weather})};
  return sample.sky;
}

// A cutter's aimAt and shot are both contact times. Work backwards from
// the same release fraction for the crew pose and the projectile overlay.
const windup=.4,release=launchFraction('cutter')!;
export function cutterAction(contact:number,now:number){
  const elapsed=now-contact+windup*(1-release);
  const progress=Math.max(0,Math.min(1,1+(now-contact)/windup));
  return {progress,elapsed,flight:elapsed/(windup*(1-release))};
}

export type Passage=ReturnType<typeof vesselMotion>;
/** The wave travels across the map rather than following the boat. A laden
 * barge sits lower and responds more slowly than a light scouting cutter. */
export function vesselMotion(v:Ship,p:ReturnType<typeof shipPose>,now:number,
    sky:Pick<Sky,'wind'|'direction'>,still=reducedWaterMotion()){
  const load=v.passenger?1:v.cargo||v.stoneCargo?2:0;
  const draft=load?.009:0;
  if(still)return {lift:-draft,pitch:0,roll:0,helm:0,way:0,work:0,load,spray:0};
  const barge=v.type==='barge', response=(barge?.78:1)*(load?.81:1);
  const way=p.way*(barge?.72:1), helm=p.helm*p.way;
  const run=now*2.25-.81*p.x-.64*p.y;
  const cross=now*3.69+.93*p.y-.56*p.x+v.id*.57;
  const course=p.heading-.82-.76*sky.direction;
  const swell=(.52+sky.wind*1.29)*response;
  const lift=(.011*Math.sin(run)+.004*Math.sin(cross))*swell-draft;
  const pitch=swell*(.032*Math.cos(run)*Math.cos(course)+.017*Math.sin(cross))-.022*way;
  const roll=swell*(.061*Math.cos(run)*Math.sin(course)+.026*Math.cos(cross+.73))+.136*helm*response;
  // An attack winds up, releases and settles. A cancelled shot has no
  // release impulse. Impacts heave the rim, then damp out within a second.
  const age=now-(v.hurtAt??-Infinity);
  const contact=v.aimAt??v.shot;
  const fired=contact===undefined?Infinity:cutterAction(contact,now).elapsed;
  const hit=age>=0&&age<1?Math.sin(age*15)*Math.exp(-4.6*age):0;
  const kick=fired>=0&&fired<.28?Math.sin(Math.PI*fired/.28)*Math.exp(-5*fired):0;
  const draw=fired<0?ease(Math.max(0,1+fired/(windup*release))):1-ease(Math.min(1,fired/.075));
  return {lift:lift-.018*hit,pitch:pitch+.082*hit+.029*kick,
    roll:roll+(v.id%2?-1:1)*.187*hit,way,helm,load,work:draw-1.34*kick+hit,
    spray:age>=0&&age<.55?Math.sin(age*Math.PI/.55):0};
}
