import type { Company } from './sim/sim';

export type Troop = Pick<Company, 'id' | 'owner' | 'hp' | 'route' | 'proj'>;
export type Field = {
  companies: readonly Troop[];
  ships?: readonly { owner: number; hp: number; passenger?: Troop; pickup?: number }[];
};

// A boarding company is still on land until the rendezvous. Protect its
// meeting order just as we protect a company that is already on the barge.
export function duty(s:Field,c:Troop) {
  if(c.route!==undefined)return 'Regrouping';
  if(c.proj!==undefined)return 'Assigned';
  if(s.ships?.some(v=>v.owner===c.owner&&v.hp>0&&v.pickup===c.id))return 'Boarding';
  return '';
}
