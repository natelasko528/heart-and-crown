import {COMBAT} from './data';
import {walled, formationAccess, getB, orderGroup, canReach, orderCompany, seesTile, type Company, type State} from './sim';

// Share formation routing, including wall and ford rules. Reuse its flood
// during a countdown, and always validate the actual route on dispatch.
const banks=new WeakMap<State,{size:number;until:number;reach:ReturnType<typeof formationAccess>}>();
function connected(s:State,c:Company,x:number,y:number){
  let entry=banks.get(s);
  if(!entry||entry.size!==s.buildings.length||s.time>=entry.until){
    entry={size:s.buildings.length,until:s.time+3,reach:formationAccess(s,s.companies.filter(u=>u.owner===0))};
    banks.set(s,entry);
  }
  return entry.reach(c,x,y);
}

function available(s:State,c:Company){
  return c.owner===0&&c.hp>0&&!walled(s,c)&&c.type!=='siege'&&c.billet===undefined&&!c.camped&&c.route===undefined&&
    c.proj===undefined&&c.rest===undefined&&!(c.stance===1&&c.hp<c.maxHp*COMBAT.fallback)&&
    !s.generals?.[0]?.guards?.includes(c.id)&&!s.ships?.some(v=>v.pickup===c.id)&&
    !c.resume&&!c.then&&c.tgt===undefined&&(!c.swing||c.swing.resolved)&&c.stance!==2&&
    (c.order.kind==='hold'||c.order.kind==='guard');
}

export function wardens(s:State){
  if(!s.multiplayer&&!s.over)return s.companies.find(c=>c.honors?.oath?.kind==='rescues'&&available(s,c));
}
export function defendSite(s:State,id:number,site:number){
  const c=wardens(s), b=getB(s,site);
  if(!c||c.id!==id||!b||b.owner!==0||b.hp<=0||!s.companies.some(e=>e.owner<0&&e.hp>0&&e.order.kind==='raid'&&e.order.id===site&&e.order.k===0))
    return 'Raid or watch changed. Check the map.';
  if(!canReach(s,c,b.x,b.y))return 'No land route. Send another company.';
  orderGroup(s,[c],'guard',b.x,b.y,{id:b.id});
  return '';
}

export function nearestWatch(s: State, carrier: Company) {
  if (s.over || s.multiplayer || !carrier.stolen || carrier.owner!==-1 || carrier.hp<=0 ||
      !s.companies.includes(carrier) || !seesTile(s,0,Math.floor(carrier.x),Math.floor(carrier.y))) return;
  let nearest: Company | undefined, best=Infinity;
  for(const c of s.companies) {
    if(c.order.rescue&&c.order.id===carrier.id)return;
    if(!available(s,c))continue;
    const d=Math.hypot(carrier.x-c.x,carrier.y-c.y);
    if(d<best&&connected(s,c,Math.floor(carrier.x),Math.floor(carrier.y))){nearest=c;best=d;}
  }
  return nearest;
}

export function dispatchWatch(s:State, carrier:Company, id:number){
  const c=nearestWatch(s,carrier);
  if(!c || c.id!==id) return 'The watch has changed. Choose again.';
  const tx=Math.floor(carrier.x), ty=Math.floor(carrier.y);
  if(!canReach(s,c,tx,ty)){banks.delete(s);return 'No land route. Choose another responder.'}
  const post=c.order;
  orderCompany(s,c,{kind:'attack',tt:'c',id:carrier.id,k:-1,tx,ty,rescue:true});
  c.then=post;
  return '';
}
