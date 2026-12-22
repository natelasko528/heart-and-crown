// The crown owns these weapons. Changing officers never discards a purchase.
// All times and damage are the unmodified first strike, in simulation units.
import type { State } from './sim';
import type { General } from './generals';
import { duel } from './duel';

export const weapons = {
  sword:    {name:'Sword & shield',reach:1.25,damage:4,  impact:.18,recovery:.38,ranged:false},
  spear:    {name:'War spear',     reach:1.9, damage:4.6,impact:.24,recovery:.48,ranged:false},
  axe:      {name:'Battle axe',    reach:1.15,damage:6.6,impact:.34,recovery:.55,ranged:false},
  bow:      {name:'Longbow',       reach:4.75,damage:5,  impact:.68,recovery:.55,ranged:true},
  crossbow: {name:'Crossbow',      reach:5.75,damage:9,  impact:1.2,recovery:.78,ranged:true},
} as const;
export type Weapon=keyof typeof weapons;
// Each direct-control session advances these independently of the damage
// combo. The third connected sword cut always uses the overhead finisher.
export const attackForms={
  sword:['forehand','risingCut','point','backhand'],
  spear:['hipJab','highThrust','lowLunge'],
  axe:['chop','hewingCut','risingHook'],
  bow:['upright','cantDraw','highDraw'],
  crossbow:['level','cradle','shoulder'],
} as const satisfies Record<Weapon,readonly string[]>;
export type AttackForm=(typeof attackForms)[Weapon][number] | 'overhead';
export type Armory={equipped:Weapon; levels:Partial<Record<Weapon,number>>};
export const weaponIds=Object.keys(weapons) as Weapon[];
export const upgradeCost=[12,24,40] as const;
export const isWeapon=(id:unknown):id is Weapon=>typeof id==='string'&&Object.hasOwnProperty.call(weapons,id);
export const weapon=(g:General):Weapon=>g.armory?.equipped??'sword';
export const level=(g:General,id=weapon(g))=>g.armory?.levels[id]??0;
export const power=(g:General)=>1+.1*level(g);
export function validArmory(g:General){
  const a=g.armory;
  if(a===undefined)return true;
  return !!a&&isWeapon(a.equipped)&&!!a.levels&&typeof a.levels==='object'&&!Array.isArray(a.levels)
    &&Object.entries(a.levels).every(([key,n])=>isWeapon(key)&&Number.isInteger(n)&&n>=0&&n<=upgradeCost.length);
}

// The host and local game share one transaction. A quote upgrades one item,
// never changes the current weapon, and never trusts the client for pricing.
export function equip(s:State,g:General,id:Weapon,upgrade:boolean):string {
  const k=s.kingdoms[g.owner];
  if(!isWeapon(id)||typeof upgrade!=='boolean'||s.generals?.[g.owner]!==g||!k?.alive||!k.human||s.over)
    return 'Armory unavailable';
  if(g.hp<=0||g.downUntil>s.time)return 'Your general is recovering';
  const d=duel(s,g.owner);
  if(upgrade){
    const rank=level(g,id),cost=upgradeCost[rank];
    if(cost===undefined)return 'Fully upgraded';
    if(k.res.gold<cost)return 'You need '+cost+' gold';
    if(d&&(!d.resolved||d.drawing||d.flight))return 'Finish your attack first';
    k.res.gold-=cost;
    (g.armory??={equipped:'sword',levels:{}}).levels[id]=rank+1;
  }else if(weapon(g)!==id){
    if(d&&(d.flight||!d.resolved&&!d.drawing))return 'Finish your attack first';
    (g.armory??={equipped:id,levels:{}}).equipped=id;
    d?.switched(s.time);
  }
  return '';
}
