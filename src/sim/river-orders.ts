// Additional solo fleet orders reuse ordinary movement, pickups, landings,
// ship damage and trade settlement. No new network orders or passenger copies.
import { getB, hostile, toast, type Building, type Company, type State } from './sim';
import { embark, isWater, landTroops, orderShip, possibleLandings, readyForFerry, waterRoute, type Ship } from './navy';
import { banks } from './waterways';

export const squadrons = ['wake','line','wedge'] as const;
type Formation = typeof squadrons[number];
type Station = { lead:number; position:number; role:Formation|'escort' };
type Convoy = { pending:number[]; origin:number; goal?:number; delivered:number; returning:boolean };
type Beam = 'port'|'starboard';
declare module './navy' {
  interface Ship { station?: Station; convoy?: Convoy; broadside?: Beam }
}

const cell = (s:State, v:{x:number;y:number}) => Math.floor(v.y)*s.w+Math.floor(v.x);
const owned = (s:State, v:Ship) => !s.multiplayer && !s.over && v.owner === 0 && s.kingdoms[0].human &&
  s.kingdoms[0].alive && v.hp>0 && s.ships?.includes(v);
const closeShip = (s:State, v:Ship, to:Ship) => waterRoute(s,v,Math.floor(to.x),Math.floor(to.y)) !== null;
const integer = (n:number) => Number.isSafeInteger(n) && n>=0;
export const MAX_PASSAGES=14;
export const CAPACITY=5;

export function validRiverOrders(s:State,v:Ship) {
  const station=v.station, q=v.convoy;
  if (v.broadside!==undefined && (v.type!=='cutter' || !['port','starboard'].includes(v.broadside))) return false;
  if (station!==undefined) {
    if (!station || v.owner!==0 || !integer(station.lead) || station.lead<=0 || station.lead===v.id ||
      !integer(station.position) || station.position<1 || station.position>=CAPACITY || v.cargo || v.pickup ||
      v.passenger || q || (station.role==='escort' ? v.type!=='cutter' : !squadrons.includes(station.role))) return false;
  }
  if (q===undefined) return true;
  const tile=(n:number) => integer(n) && n<s.w*s.h;
  return !!q && v.type==='barge' && !v.owner && !v.cargo && tile(q.origin) &&
    (q.goal===undefined || tile(q.goal)) && typeof q.returning==='boolean' && integer(q.delivered) &&
    (q.returning ? q.goal!==undefined && !v.passenger && !v.pickup && v.order?.kind==='move' : !!(v.passenger || v.pickup)) &&
    Array.isArray(q.pending) && q.pending.length+q.delivered+Number(!q.returning)<=MAX_PASSAGES &&
    q.pending.every(n=>integer(n) && n>0 && n<s.nextId && n!==v.pickup && n!==v.passenger?.id) &&
    q.pending.length===new Set(q.pending).size;
}

// A blockade must be on the same channel. Two stretches separated by a
// narrow spit of land can be within gun range without closing each other.
export function blockaded(s:State,dock:Building) {
  if(s.multiplayer || dock.type!=='harbor' || dock.hp<=0) return false;
  return !!s.ships?.some(v=>{
    if(v.type!=='cutter' || v.hp<=0 || !hostile(s,dock.owner,v.owner) || !s.kingdoms[v.owner]?.alive) return false;
    const x=Math.floor(v.x)-dock.x, y=Math.floor(v.y)-dock.y, d=Math.abs(x)+Math.abs(y);
    return d<2 || d===2 && ((x!==0 && isWater(s,dock.x+Math.sign(x),dock.y)) ||
      (y!==0 && isWater(s,dock.x,dock.y+Math.sign(y))));
  });
}
export function withheld(s:State,v:Ship) {
  const dock = v.cargo && getB(s,v.home);
  return !!dock && v.x===dock.x+.5 && v.y===dock.y+.5 && blockaded(s,dock);
}

// Ship headings are atan2(dx,dy). The beam is perpendicular to that heading.
// At point blank, two ships sharing a cell have no meaningful firing angle.
export function gunDeck(v:Ship,target:Ship):Beam|undefined {
  const x=target.x-v.x, y=target.y-v.y, d=Math.hypot(x,y);
  const lateral=Math.cos(v.heading)*x-Math.sin(v.heading)*y;
  if (d<.25 || Math.abs(lateral)<Math.cos(Math.PI/6)*d) return;
  return lateral>0 ? 'port':'starboard';
}
export function turnCutter(s:State,v:Ship,clockwise:boolean) {
  if(!owned(s,v) || v.type!=='cutter' || v.order.kind!=='hold' || v.station) return 'Hold position before turning.';
  const h=v.heading+(clockwise?-1:1)*Math.PI/2;
  v.heading=Math.atan2(Math.sin(h),Math.cos(h));
  v.target=v.aimAt=undefined;
  return '';
}

export function wing(s:State,lead:Ship) {
  return (s.ships??[]).filter(v=>v.station?.lead===lead.id && v.station.role!=='escort' && v.hp>0);
}
export function commandStation(s:State,lead:Ship,v:Ship,role:Station['role']):string {
  if(!owned(s,lead) || !owned(s,v) || v===lead) return 'Choose two of your ships.';
  if(lead.station || v.station || s.ships?.some(a=>a.station?.lead===v.id)) return 'Detach the ship from its current squadron first.';
  if(v.cargo || v.convoy || v.passenger || v.pickup) return 'Finish this crossing or delivery first.';
  if(!closeShip(s,v,lead)) return 'Chart a connected route first.';
  let position=1;
  if(role==='escort') {
    if(v.type!=='cutter' || lead.type!=='barge') return 'Choose a cutter to guard a barge.';
  } else {
    if(!squadrons.includes(role)) return 'Choose a formation.';
    const others=wing(s,lead).filter(a=>a!==v);
    while(others.some(a=>a.station!.position===position)) position++;
    if(position>=CAPACITY) return 'A squadron holds five ships including its leader.';
    if(others.length) role=others[0].station!.role;
  }
  const why=orderShip(s,v,'hold');
  if(!why) v.station={lead:lead.id,role,position};
  return why;
}
export function setFormation(s:State,lead:Ship,role:Formation) {
  if(!owned(s,lead) || !squadrons.includes(role)) return 'Choose a formation.';
  for(const v of wing(s,lead)) v.station!.role=role;
  return '';
}

// Trace the water near the leader once per formation update. Clamp slots
// to distinct charted cells in a channel, including around bends and fords.
function stations(s:State,lead:Ship,members:Ship[]) {
  const origin=cell(s,lead), seen=new Set([origin]), queue=[{tile:origin,d:0}];
  for(const {tile,d} of queue) {
    if(d>=CAPACITY) continue;
    for(const [dx,dy] of banks) {
      const x=tile%s.w+dx,y=Math.floor(tile/s.w)+dy,i=y*s.w+x;
      if(!isWater(s,x,y) || !s.explored[i] || seen.has(i))continue;
      seen.add(i);queue.push({tile:i,d:d+1});
    }
  }
  const fx=Math.round(Math.sin(lead.heading)),fy=Math.round(Math.cos(lead.heading));
  seen.delete(origin);
  for(const ship of members) {
    const station=ship.station!, {position:p,role}=station;
    const side=(p%2?1:-1)*Math.ceil(p/2);
    const aft=role==='wake'?p:role==='wedge'?Math.abs(side):0;
    const lateral=role==='wake'?0:side;
    const x=origin%s.w-fx*aft+fy*lateral, y=Math.floor(origin/s.w)-fy*aft-fx*lateral;
    let target=origin,best=Infinity;
    for(const tile of seen) {
      const dx=tile%s.w-x,dy=Math.floor(tile/s.w)-y;
      // Prefer positions aft to crossing the leader's bow in a narrow river.
      const score=dx*dx+dy*dy+.1*(dx*fx+dy*fy);
      if(score<best){target=tile;best=score}
    }
    seen.delete(target);
    const tx=target%s.w,ty=Math.floor(target/s.w);
    if(ship.order.kind==='move' && ship.order.tx===tx && ship.order.ty===ty ||
       ship.order.kind==='hold' && ship.x===tx+.5 && ship.y===ty+.5) continue;
    const why=orderShip(s,ship,'move',tx,ty);
    if(!why) ship.station=station;
    else orderShip(s,ship,'hold');
  }
}
export function followFleet(s:State) {
  const groups=new Map<Ship,Ship[]>();
  for(const ship of s.ships??[]) {
    if(!ship.station || ship.hp<=0) continue;
    const lead=s.ships!.find(v=>v.id===ship.station!.lead && v.hp>0 && v.owner===ship.owner);
    if(!lead || lead.station || ship.station.role==='escort' && lead.type!=='barge'){
      orderShip(s,ship,'hold'); continue;
    }
    if(s.tick%3!==0) continue;
    const group=groups.get(lead)??[];
    group.push(ship);groups.set(lead,group);
  }
  for(const [lead,ships] of groups) stations(s,lead,ships.sort((a,b)=>a.station!.position-b.station!.position));
}

export function ferryRoster(s:State,v:Ship) {
  if(!owned(s,v) || v.convoy || v.station || v.type!=='barge' || v.cargo) return [];
  const distance=(c:Company)=>Math.hypot(c.x-v.x,c.y-v.y);
  return s.companies.filter(c=>c.owner===v.owner && c.order.kind==='hold' && distance(c)<=6 && readyForFerry(s,v,c))
    .sort((a,b)=>distance(a)-distance(b) || a.id-b.id).slice(0,MAX_PASSAGES);
}
export function startConvoy(s:State,v:Ship,ids:number[]) {
  const crew=ferryRoster(s,v);
  if(ids.length<2 || ids.length>MAX_PASSAGES || ids.length!==new Set(ids).size ||
    !ids.every(id=>crew.some(c=>c.id===id))) return 'Choose at least two idle companies near the same open bank.';
  const origin=cell(s,v), why=embark(s,v,crew.find(c=>c.id===ids[0]));
  if(!why) v.convoy={pending:ids.slice(1),origin,delivered:0,returning:false};
  return why;
}
function endConvoy(s:State,v:Ship,reason:string) {
  const q=v.convoy!;
  delete v.convoy;
  toast(s,v.owner,reason+' · '+q.delivered+' ashore.',reason==='Convoy complete'?'receipt':'warn',Math.floor(v.x),Math.floor(v.y));
}
export function convoyLanded(s:State,v:Ship) {
  const q=v.convoy;
  if(!q) return;
  q.delivered++;
  if(!q.pending.length) return endConvoy(s,v,'Convoy complete');
  if(orderShip(s,v,'move',q.origin%s.w,Math.floor(q.origin/s.w))) return endConvoy(s,v,'No route back');
  q.returning=true;
  v.convoy=q;
}

// Subsequent landings use the same contiguous bank. Do not choose a
// closer-looking plot across a bend or disclose hidden enemy positions.
function landingNear(s:State,v:Ship,goal:number) {
  const open=new Set(possibleLandings(s,v));
  const queue=[{tile:goal,d:0}],seen=new Set([goal]);
  for(const {tile,d} of queue) {
    if(open.has(tile)) return tile;
    if(d>=MAX_PASSAGES/2) continue;
    for(const [dx,dy] of banks) {
      const x=tile%s.w+dx,y=Math.floor(tile/s.w)+dy,i=y*s.w+x;
      if(x<0 || x>=s.w || y<0 || y>=s.h || seen.has(i) || !s.explored[i] || isWater(s,x,y)) continue;
      seen.add(i);queue.push({tile:i,d:d+1});
    }
  }
}
export function updateConvoy(s:State,v:Ship) {
  const q=v.convoy;
  if(!q || v.order.kind!=='hold' || v.pickup || v.landing || v.hp<=0) return;
  if(q.returning) {
    if(cell(s,v)!==q.origin) return endConvoy(s,v,'Convoy interrupted');
    while(q.pending.length) {
      const id=q.pending.shift(), troop=s.companies.find(c=>c.id===id && c.owner===v.owner && c.order.kind==='hold');
      if(!troop || embark(s,v,troop)) continue; // Lost, moved or given another command.
      q.returning=false;
      v.convoy=q;
      return;
    }
    return endConvoy(s,v,'No more troops at the bank');
  }
  if(!v.passenger) return endConvoy(s,v,'Boarding cancelled');
  if(q.goal===undefined) return; // First company aboard. Player chooses a shore.
  const tile=landingNear(s,v,q.goal);
  if(tile===undefined || landTroops(s,v,tile%s.w,Math.floor(tile/s.w),true))
    endConvoy(s,v,'Bank full. Choose Land to finish this crossing');
}
