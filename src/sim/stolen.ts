import { OUTLAW } from './data';
import type { Camp, Company, State } from './sim';

/** Only actual losses of the solo player are tracked. A sack belongs either
 * to its retreating carrier or to the camp that received it, never both. */
export interface Supplies { food: number; gold: number; depart?: number }

export const PACK_SECONDS=6, NEAR_PACK_SECONDS=10;
export const packing=(s:State,c:Company)=>Math.max(0,Math.ceil((c.stolen?.depart??0)-s.time-1e-7));

export function storeSupplies(c: Company, camp: Camp) {
  const bag = c.stolen;
  if (!bag) return;
  const stash = camp.stolen ??= { food: 0, gold: 0 };
  stash.food += bag.food;
  stash.gold += bag.gold;
  delete c.stolen;
}

export function supplyText(bag: Supplies) {
  return [bag.food && Math.round(bag.food) + ' food', bag.gold && Math.round(bag.gold) + ' gold'].filter(Boolean).join(' and ');
}

export function validSupplies(s: State, obj: Camp | Company) {
  if (obj.stolen === undefined) return true;
  if (s.multiplayer || !obj.stolen || obj.hp <= 0) return false;
  const carrier = 'owner' in obj;
  if (carrier ? obj.owner !== -1 || obj.order.kind !== 'recall' ||
      !['bandits', 'brigands'].includes(obj.type) ||
      !(obj.camp === -1 || s.camps?.some(cp => cp.id === obj.camp && cp.kind === 'camp'))
    : obj.kind !== 'camp') return false;
  // Each band can steal at most one sack before it is removed from play.
  const depart=obj.stolen.depart;
  if(depart!==undefined&&(!carrier||!Number.isFinite(depart)||depart<0||depart>s.time+NEAR_PACK_SECONDS+1e-6))return false;
  const count = carrier ? 1 : s.nextId;
  const {food, gold} = obj.stolen;
  return Number.isFinite(food) && Number.isFinite(gold) && food >= 0 && gold >= 0 &&
    food + gold >= 1 && food <= count * (OUTLAW.steal.food ?? 0) && gold <= count * (OUTLAW.steal.gold ?? 0);
}
