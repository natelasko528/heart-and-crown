// Optional solo fields. An absent count always means a fresh, fully stocked unit.
import type { Company, State } from './sim';
import { SUPPLY } from './data';
// About a minute and a half of sustained volleys before the crew needs a new load.
export const SHOTS=SUPPLY.shots;
export const ranks=['Recruit','Seasoned','Veteran'] as const;
export function rank(c:Company){return (c.xp??0)>=200?2:(c.xp??0)>=80?1:0}
export function wear(c:Company){return Math.max(0,((c.fatigue??0)-40)/60)}
export function fightingPower(c:Company){return (1+.06*rank(c))*(1-.15*wear(c))}
export function fatigue(c:Company,delta:number){
  const value=Math.max(0,Math.min(100,(c.fatigue??0)+delta));
  c.fatigue=value||undefined;
}
export function earn(c:Company,damage:number){
  if(damage>0&&c.owner>=0)c.xp=Math.min(200,(c.xp??0)+Math.ceil(Math.min(35,damage)));
}
export function validReadiness(s:State,c:Company){
  if([c.xp,c.fatigue,c.ammo,c.billet,c.camped,c.reload,c.supply,c.party].every(n=>n===undefined))return true;
  return !s.multiplayer&&c.owner>=0&&
    (c.reload===undefined||c.type==='siege'&&Number.isFinite(c.reload)&&c.reload>=0&&c.reload<=SUPPLY.reload)&&
    (c.supply===undefined||Number.isSafeInteger(c.supply)&&c.supply>0&&c.supply<s.nextId)&&
    (c.party===undefined||Number.isFinite(c.party))&&
    (c.xp===undefined||Number.isInteger(c.xp)&&c.xp>=0&&c.xp<=200)&&
    (c.fatigue===undefined||Number.isFinite(c.fatigue)&&c.fatigue>=0&&c.fatigue<=100)&&
    (c.ammo===undefined||c.type==='siege'&&Number.isInteger(c.ammo)&&c.ammo>=0&&c.ammo<=SHOTS)&&
    (c.billet===undefined||Number.isSafeInteger(c.billet)&&c.billet>0&&c.billet<s.nextId&&foot(c)&&c.order.kind==='move')&&
    (c.camped===undefined||c.camped===true&&c.order.kind==='hold');
}
export function foot(c:Company){return c.type==='archers'||c.type==='militia'}
