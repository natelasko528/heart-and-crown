// Additional solo fleet orders reuse ordinary movement, pickups, landings,
// ship damage and trade settlement. No new network orders or passenger copies.
import { getB, hostile, toast, type Building, type Company, type State } from './sim';
import { embark, isWater, landTroops, orderShip, possibleLandings, readyForFerry, shipCapacity, waterRoute, type Ship } from './navy';
import { banks } from './waterways';

export const squadrons = ['wake','line','wedge'] as const;
type Formation = typeof squadrons[number];
type Station = { lead:number; position:number; role:Formation|'escort' };
type Convoy = { group?:number; standby?:true; pending:number[]; origin:number; goal?:number; delivered:number; returning:boolean };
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
  // JSON does not preserve shared references. A crossing has one group ID,
  // with a disjoint reservation list per hull, including after a reload.
  if(q?.standby!==undefined && (q.standby!==true || !q.group || !q.delivered || q.goal===undefined ||
      q.returning || v.pickup || v.passenger || v.order?.kind!=='hold'))return false;
  if(q?.group!==undefined){
    if(!integer(q.group) || !q.group || q.group>=s.nextId) return false;
    const fleet=s.ships!.filter(o=>o?.convoy?.group===q.group);
    let bookings=0;
    for(const o of fleet){
      const other=o.convoy!;
      if(other.goal!==q.goal || other.origin!==q.origin || !Array.isArray(other.pending))return false;
      bookings+=other.pending.length+other.delivered+Number(!other.returning && !other.standby);
    }
    if(fleet.length>CAPACITY || bookings>MAX_PASSAGES)return false;
  }
  return !!q && v.type==='barge' && !v.owner && !v.cargo && tile(q.origin) &&
    (q.goal===undefined || tile(q.goal)) && typeof q.returning==='boolean' && integer(q.delivered) &&
    (q.returning ? q.goal!==undefined && !v.passenger && !v.pickup && v.order?.kind==='move' : !!(v.passenger || v.pickup || q.standby)) &&
    Array.isArray(q.pending) && q.pending.length+q.delivered+Number(!q.returning && !q.standby)<=MAX_PASSAGES &&
    q.pending.every(n=>integer(n) && n>0 && n<s.nextId && n!==v.pickup && n!==v.passenger?.id) &&
    q.pending.length===new Set(q.pending).size &&
    q.pending.every(id=>!s.ships!.some(o=>o!==v && (o?.pickup===id || o?.passenger?.id===id ||
      Array.isArray(o?.convoy?.pending) && o.convoy.pending.includes(id))));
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
  if(!owned(s,v) || v.convoy || v.station || v.type!=='barge' || v.cargo || v.pickup || v.passenger) return [];
  const distance=(c:Company)=>Math.hypot(c.x-v.x,c.y-v.y);
  return s.companies.filter(c=>c.owner===v.owner && c.proj===undefined && c.order.kind==='hold' && distance(c)<=6 && readyForFerry(s,v,c))
    .sort((a,b)=>distance(a)-distance(b) || a.id-b.id).slice(0,MAX_PASSAGES);
}
// Idle neighbours must be on the same explored channel. Only the lead ship
// may leave a trade run, and only when the captain explicitly requests it.
function canDepart(s:State,v:Ship){
  const home=getB(s,v.home);
  return home && home.owner===v.owner && shipCapacity(s,home)>0;
}
export function convoyPartners(s:State,lead:Ship,crew:Company[]){
  const spare=crew.slice(1);
  const group:{ship:Ship;troop:Company}[]=[];
  if(!spare.length || !owned(s,lead))return group;
  const distance=(o:Ship)=>Math.hypot(o.x-lead.x,o.y-lead.y);
  const nearby=(s.ships??[]).filter(o=>o!==lead && o.owner===lead.owner && o.hp>0 && o.type==='barge' &&
    o.order.kind==='hold' && !o.station && !o.convoy && !o.cargo && !o.passenger && !o.pickup &&
    distance(o)<=6 && canDepart(s,o)).sort((a,b)=>distance(a)-distance(b)||a.id-b.id);
  for(const ship of nearby){
    if(group.length>=CAPACITY-1 || !spare.length)break;
    if(!closeShip(s,ship,lead))continue;
    const dist=(c:Company)=>Math.hypot(c.x-ship.x,c.y-ship.y);
    const index=spare.sort((a,b)=>dist(a)-dist(b)||a.id-b.id).findIndex(c=>readyForFerry(s,ship,c));
    if(index>=0)group.push({ship,troop:spare.splice(index,1)[0]});
  }
  return group;
}

export function startConvoy(s:State,v:Ship,ids:number[],partners:number[]=[]) {
  const crew=ferryRoster(s,v);
  if(ids.length<2 || ids.length>MAX_PASSAGES || ids.length!==new Set(ids).size ||
    !ids.every(id=>crew.some(c=>c.id===id))) return 'Choose at least two idle companies near the same open bank.';
  if(!canDepart(s,v))return 'Home harbor lost';
  const selected=ids.map(id=>crew.find(c=>c.id===id)!);
  const helpers=partners.length?convoyPartners(s,v,selected):[];
  // Never substitute a newly arrived barge for a displayed one.
  if(partners.length!==helpers.length || partners.some((id,i)=>id!==helpers[i].ship.id))
    return 'Available barges changed. Check the convoy before sailing.';
  const origin=cell(s,v),members=[{ship:v,troop:selected[0]},...helpers];
  const pending=ids.filter(id=>!members.some(m=>m.troop.id===id));
  const group=helpers.length?s.nextId++:undefined;
  for(const {ship,troop} of members){
    const why=embark(s,ship,troop);
    if(why)return why;
    ship.convoy={group,origin,pending:[],delivered:0,returning:false};
  }
  // All subsequent runs start at the same bank, so another ship can
  // collect the remaining companies even if a barge sinks on the way.
  pending.forEach((id,i)=>members[i%members.length].ship.convoy!.pending.push(id));
  return '';
}

export function convoyShips(s:State,v:Ship){
  const group=v.convoy?.group;
  return group===undefined?[v]:(s.ships??[]).filter(o=>o.owner===v.owner && o.hp>0 && o.convoy?.group===group);
}

// A sinking hull loses its actual passenger. A waiting company still on
// shore can be collected by one of the other ships on the same crossing.
export function releaseConvoy(s:State,v:Ship){
  const q=v.convoy;
  if(!q)return;
  const others=convoyShips(s,v).filter(o=>o!==v);
  delete v.convoy;
  if(!others.length)return;
  const waiting=q.pending.slice();
  if(v.pickup)waiting.unshift(v.pickup);
  for(const id of waiting){
    const next=others.reduce((a,b)=>a.convoy!.pending.length<=b.convoy!.pending.length?a:b);
    next.convoy!.pending.push(id);
  }
}
export function cancelConvoy(s:State,v:Ship){
  if(!owned(s,v) || !v.convoy)return 'Convoy unavailable.';
  const ships=convoyShips(s,v);
  for(const o of ships){delete o.convoy;orderShip(s,o,'hold')}
  return '';
}
function endConvoy(s:State,v:Ship,reason:string) {
  const q=v.convoy!;
  releaseConvoy(s,v);
  toast(s,v.owner,reason+' · '+q.delivered+' ashore.','warn',Math.floor(v.x),Math.floor(v.y));
}
export function convoyLanded(s:State,v:Ship) {
  const q=v.convoy;
  if(!q) return;
  q.delivered++;
  nextCrossing(s,v,q);
}
function nextCrossing(s:State,v:Ship,q:Convoy){
  if(q.pending.length){
    delete q.standby;
    if(orderShip(s,v,'move',q.origin%s.w,Math.floor(q.origin/s.w),true)) return endConvoy(s,v,'No route back');
    q.returning=true;
    return;
  }
  // Stay available until the last pickup. A loss on the way back can
  // otherwise strand the waiting companies after another barge finished.
  // Include ships sunk this tick until their bookings have been handed on.
  if(q.group && s.ships?.some(o=>o!==v && o.convoy && o.convoy.group===q.group &&
      (o.convoy.pending.length || o.pickup || o.passenger))){
    q.standby=true;
    return;
  }
  let total=0;
  for(const ship of convoyShips(s,v)){
    total+=ship.convoy!.delivered;
    delete ship.convoy;
  }
  toast(s,v.owner,'Convoy complete · '+total+' ashore.','receipt',Math.floor(v.x),Math.floor(v.y));
}

// Subsequent landings use the same contiguous bank. Do not choose a
// closer-looking plot across a bend or disclose hidden enemy positions.
function landingNear(s:State,v:Ship,goal:number) {
  const open=new Set(possibleLandings(s,v));
  for(const o of s.ships??[])if(o!==v && o.owner===v.owner && o.hp>0 && o.landing)
    open.delete(cell(s,o.landing));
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
function sendToBank(s:State,v:Ship,goal:number){
  const tile=landingNear(s,v,goal);
  if(tile===undefined || landTroops(s,v,tile%s.w,Math.floor(tile/s.w),true)){
    endConvoy(s,v,'Bank full. Choose Land to finish this crossing');
    // Retargeting must never send an unplaced partner on to its old shore.
    if(v.landing)orderShip(s,v,'hold');
  }
}
export function shareConvoyGoal(s:State,v:Ship,goal:number){
  const group=convoyShips(s,v);
  for(const o of group)o.convoy!.goal=goal;
  for(const o of group)if(o!==v && o.passenger)sendToBank(s,o,goal);
}
export function updateConvoy(s:State,v:Ship) {
  const q=v.convoy;
  if(!q || v.order.kind!=='hold' || v.pickup || v.landing || v.hp<=0) return;
  if(q.standby)return nextCrossing(s,v,q);
  if(q.returning) {
    if(cell(s,v)!==q.origin) return endConvoy(s,v,'Convoy interrupted');
    while(q.pending.length) {
      const id=q.pending.shift(), troop=s.companies.find(c=>c.id===id && c.owner===v.owner && c.proj===undefined && c.order.kind==='hold');
      if(!troop || embark(s,v,troop,true)) continue; // Lost, moved or given another command.
      q.returning=false;
      v.convoy=q;
      return;
    }
    return endConvoy(s,v,'No more troops at the bank');
  }
  if(!v.passenger) return endConvoy(s,v,'Boarding cancelled');
  if(q.goal===undefined) return; // First company aboard. Player chooses a shore.
  sendToBank(s,v,q.goal);
}
