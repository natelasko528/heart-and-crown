import { commandOrder, generals, isGeneralControlled, setOrder, unavailable } from './generals';
import { issueFieldOrder, type FieldOrder } from './general-orders';
import type { Company, State } from './sim';

export function canLeadArmy(s:State,seat:number){
  return !unavailable(s,seat) && !isGeneralControlled(generals(s)[seat]);
}

type ArmyOrder='hold'|'recall'|'attack'|'move'|'scout'|'guard'|'patrol';

// The general never borrows a company ID or bypasses sight and terrain checks.
// In a private match this runs after every company has been validated and
// before assigning any of their orders, so a rejected order changes no one.
export function leadArmy(s:State,seat:number,mode:ArmyOrder,x=0,y=0,guide?:Company,preferred?:FieldOrder['target']){
  if(mode==='hold'||mode==='recall')return commandOrder(s,seat,mode);
  const kind=mode==='scout'?'explore':mode==='attack'?'attack':'move';
  const why=issueFieldOrder(s,seat,kind,x,y,preferred);
  if(why)return why;
  // Follow a company, including the return leg, without introducing a
  // second set of patrol waypoints for the general to drift away from.
  if(mode==='patrol'&&guide){
    const g=generals(s)[seat];
    setOrder(g,'follow');
    g.guide=guide.id;
  }
  return '';
}
