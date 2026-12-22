// The host accepts steering intent, never positions, damage or target ids.
// Movement, reach and aim use the same collision and combat rules as solo.
import { beginDuel, duel } from './duel';
import { equip, isWeapon, level, weapon, weapons, type Weapon } from './armory';
import { callGuard, directContact, setGeneralControl, unavailable, type General } from './generals';
import type { State } from './sim';

export type HeroOrder =
  | { kind:'hero'; action:'enter' | 'leave' | 'guard' | 'cancel' }
  | { kind:'hero'; action:'strike' | 'shield' | 'release'; yaw:number }
  | { kind:'hero'; action:'equip'; weapon:Weapon }
  | { kind:'hero'; action:'upgrade'; weapon:Weapon; rank:number }
  | { kind:'hero'; action:'drive'; dx:number; dy:number; yaw:number; sprint?:boolean };

type Input = { tick:number; dx:number; dy:number; sprint?:boolean };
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
    case 'equip':
      if(!fields('weapon') || !isWeapon(o.weapon))return invalid;
      return equip(s,g,o.weapon,false);
    case 'upgrade':
      if(!fields('weapon','rank') || !isWeapon(o.weapon) || !Number.isSafeInteger(o.rank))return invalid;
      // Repeated taps based on the same quote cannot buy two levels.
      if(o.rank!==level(g,o.weapon))return 'Weapon level changed. Check the new price.';
      return equip(s,g,o.weapon,true);
    case 'drive':
      if(!(fields('dx','dy','yaw') || (fields('dx','dy','yaw','sprint') && typeof o.sprint==='boolean')) ||
          !bounded(o.dx,100) || !bounded(o.dy,100) || !bounded(o.yaw,3142))return invalid;
      steering.set(g,{tick:s.tick,dx:o.dx,dy:o.dy,sprint:o.sprint});
      setGeneralControl(s,seat,{dx:o.dx/100,dy:o.dy/100,yaw:o.yaw/1000,sprint:o.sprint});
      return '';
    case 'shield':
      if(!fields('yaw') || !bounded(o.yaw,3142))return invalid;
      if(!d.raise(s.time))return 'Shield is recovering';
      g.yaw=o.yaw/1000;
      return '';
    case 'strike':
      if(!fields('yaw') || !bounded(o.yaw,3142))return invalid;
      if(d.attacking(s.time) && (weapons[weapon(g)].ranged || d.queued || d.started<0))return 'Weapon is recovering';
      if(!d.start(s.time) && !d.queued)return 'Weapon is recovering';
      g.yaw=o.yaw/1000;
      return '';
    case 'release':
      if(!fields('yaw') || !bounded(o.yaw,3142) || !d.drawing)return invalid;
      // Even a short draw consumes the gesture. Journal its cancellation
      // so that every peer leaves the windup on exactly the host tick.
      g.yaw=o.yaw/1000;
      d.release(s.time);
      return '';
    case 'cancel':
      if(!fields() || !d.drawing)return invalid;
      d.cancel(s.time);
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
      delete input.sprint;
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
      d.hit,d.shieldUp,d.defended,d.counter,d.counterUntil,
      d.drawing,d.fired,d.flight,d.equipped,d.stagger,d.swungWeapon] : null;
  });
}
