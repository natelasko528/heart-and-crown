import { canReach, type Company, type State } from './sim/sim';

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

// Preview only. The host still validates the actual order before anyone moves.
export function postParty(s:State,seat:number,ids:number[],end:{x:number;y:number},start?:{x:number;y:number}){
  const ready=s.companies.filter(c=>c.owner===seat&&c.hp>0&&ids.includes(c.id)&&!duty(s,c));
  const atStart=start?ready.filter(c=>canReach(s,c,start.x,start.y)):ready;
  const reachable=atStart.filter(c=>canReach(s,c,end.x,end.y)).map(c=>c.id);
  return {reachable,startLost:!!start&&!atStart.length};
}
