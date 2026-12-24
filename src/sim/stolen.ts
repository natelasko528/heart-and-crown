import { OUTLAW } from './data';
import type { Camp, Company, State } from './sim';

/** Only actual losses of the solo player are tracked. A sack belongs either
 * to its retreating carrier or to the camp that received it, never both. */
export interface Supplies { food: number; gold: number }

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
  const count = carrier ? 1 : s.nextId;
  const {food, gold} = obj.stolen;
  return Number.isFinite(food) && Number.isFinite(gold) && food >= 0 && gold >= 0 &&
    food + gold >= 1 && food <= count * (OUTLAW.steal.food ?? 0) && gold <= count * (OUTLAW.steal.gold ?? 0);
}
