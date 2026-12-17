// The host accepts steering intent, never positions, damage or target ids.
// Movement, reach and aim use the same collision and combat rules as solo.
import { beginDuel, duel } from './duel';
import { callGuard, directContact, setGeneralControl, unavailable, type General } from './generals';
import type { State } from './sim';

export type HeroOrder =
  | { kind:'hero'; action:'enter' | 'leave' | 'guard' }
  | { kind:'hero'; action:'strike' | 'shield'; yaw:number }
  | { kind:'hero'; action:'drive'; dx:number; dy:number; yaw:number };

type Input = { tick:number; dx:number; dy:number };
const steering = new WeakMap<General,Input>();
// First-time shader compilation can take seconds on a software renderer.
// Let a stationary player retain command, but never keep walking that long.
const sessionTicks=100, movementTicks=7;
const invalid = 'Invalid general control';
const bounded = (n:number, max:number) => Number.isSafeInteger(n) && Math.abs(n)<=max;

export function releaseHero(s:State,seat:number) {
  const g=s.generals?.[seat];
  if(g && steering.delete(g))setGeneralControl(s,seat,null);
}

export function applyHero(s:State,seat:number,o:HeroOrder):string {
  const keys=Object.keys(o);
  const fields=(...extra:string[])=>keys.length===2+extra.length && keys.includes('kind') &&
    keys.includes('action') && extra.every(key=>keys.includes(key));
  const g=s.generals?.[seat];
  if(!g || !s.multiplayer || !s.kingdoms[seat].human || o.kind!=='hero')return invalid;
  const why=unavailable(s,seat);
  if(why)return why;
  const d=duel(s,seat);
  if(o.action==='enter'){
    if(!fields() || d)return invalid;
    beginDuel(s,g);
    steering.set(g,{tick:s.tick,dx:0,dy:0});
    setGeneralControl(s,seat,{dx:0,dy:0,yaw:g.yaw});
    return '';
  }
  if(!d || !steering.has(g))return 'Take control of your general first';
  switch(o.action){
    case 'leave':
      if(!fields())return invalid;
      releaseHero(s,seat);
      return '';
    case 'guard':
      return fields()?callGuard(s,seat):invalid;
    case 'drive':
      if(!fields('dx','dy','yaw') || !bounded(o.dx,100) || !bounded(o.dy,100) || !bounded(o.yaw,3142))return invalid;
      steering.set(g,{tick:s.tick,dx:o.dx,dy:o.dy});
      setGeneralControl(s,seat,{dx:o.dx/100,dy:o.dy/100,yaw:o.yaw/1000});
      return '';
    case 'shield':
      if(!fields('yaw') || !bounded(o.yaw,3142))return invalid;
      if(!d.raise(s.time))return 'Shield is recovering';
      g.yaw=o.yaw/1000;
      return '';
    case 'strike':
      if(!fields('yaw') || !bounded(o.yaw,3142))return invalid;
      if(d.attacking(s.time) && (d.queued || d.started<0))return 'Strike is recovering';
      d.start(s.time); // one buffered swing at most
      g.yaw=o.yaw/1000;
      return '';
    default: return invalid;
  }
}

// Resolve once per fixed tick, in seat order, even when a tab isn't drawing.
// Held movement expires after a missed renewal. An abandoned session releases
// its escort and returns to map control without relying on a final packet.
export function tickHeroes(s:State) {
  for(const g of s.generals??[]){
    const input=steering.get(g);
    if(!input)continue;
    const age=s.tick-input.tick, d=duel(s,g.owner);
    if(!d || unavailable(s,g.owner) || age>=sessionTicks){
      releaseHero(s,g.owner);
      continue;
    }
    if(age>=movementTicks && (input.dx || input.dy)){
      input.dx=input.dy=0;
      setGeneralControl(s,g.owner,{dx:0,dy:0,yaw:g.yaw});
    }
    d.resolve(s.time,power=>directContact(s,g,power));
    if(d.queued && !d.attacking(s.time))d.start(s.time);
  }
}

export function heroDigest(s:State) {
  return s.generals?.map(g=>{
    const d=duel(s,g.owner);
    return d ? [steering.get(g),g.yaw,d.started,d.ready,d.resolved,d.index,d.queued,d.contact,
      d.hit,d.shieldUp,d.defended,d.counter,d.counterUntil] : null;
  });
}
