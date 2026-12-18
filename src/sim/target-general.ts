// Resolve an explicit opponent by seat. A general may share a tile with
// a guard or camp, and the host can receive the order after they moved.
import { leadArmy } from './army-orders';
import { canReach, hostile, orderCompany, rangeOf, seesTile, type State } from './sim';

const lost='Choose a visible enemy general';
export function issueGeneralAttack(s:State,seat:number,ids:number[],enemyOwner:number,withGeneral:boolean):string {
  if(s.over||!Number.isSafeInteger(seat)||!s.kingdoms[seat]?.alive||
      !Array.isArray(ids)||ids.length>s.companies.length||!ids.every(Number.isSafeInteger)||
      typeof withGeneral!=='boolean'||(!ids.length&&!withGeneral))return 'Choose troops or your general';
  const target=s.generals?.[enemyOwner];
  if(!Number.isSafeInteger(enemyOwner)||!target||target.owner!==enemyOwner||
      !s.kingdoms[enemyOwner]?.alive||!hostile(s,seat,enemyOwner)||target.hp<=0||
      target.downUntil>s.time)return lost;
  const tx=Math.floor(target.x),ty=Math.floor(target.y);
  if(!seesTile(s,seat,tx,ty))return lost;
  const chosen=new Set(ids);
  const cs=s.companies.filter(c=>chosen.has(c.id)&&c.owner===seat&&c.hp>0);
  if(cs.length!==ids.length||chosen.size!==ids.length)return 'Choose only your own companies';
  for(const c of cs) {
    if(c.route!==undefined)return 'Routing companies must regroup first';
    if(s.multiplayer&&c.proj!==undefined)return 'Company on assignment';
    if(s.ships?.some(v=>v.owner===seat&&v.hp>0&&v.pickup===c.id))
      return 'Boarding in progress. Hold the barge to cancel pickup.';
    const range=rangeOf(s,c);
    if(range>1.5&&Math.hypot(target.x-c.x,target.y-c.y)<=range)continue;
    if(!canReach(s,c,tx,ty))return 'The general is out of reach';
  }
  // Validate the entire force before replacing any order. In particular
  // an unavailable leader must not leave half of a group marching alone.
  if(withGeneral){
    const why=leadArmy(s,seat,'attack',tx,ty,cs[0],{type:'general',id:enemyOwner});
    if(why)return why;
  }
  for(const c of cs){
    // A manual solo command can recall a garrison. Release its assignment
    // only once the entire party has passed validation.
    if(!s.multiplayer)delete c.proj;
    // An explicit pursuit overrides automatic Guard retreat. Only change
    // the stance once the whole force has received a valid assignment.
    if(c.stance===1)delete c.stance;
    orderCompany(s,c,{kind:'attack',tt:'general',id:enemyOwner,k:enemyOwner,tx,ty});
  }
  return '';
}
