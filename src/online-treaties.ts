// Room diplomacy is replayed in host order. Only the two living human seats
// can change their agreement, and an answer always names the exact proposal.
import { DT, RES, type ResKey } from './sim/data';
import { chronicle, countOf, firstSide, endReign, fmtTime, storeCap, type Kingdom, type State } from './sim/sim';
import { gateTerrain, landPath } from './sim/terrain';

export type Cargo = Exclude<ResKey, 'gold'>;
export const CARGO: Cargo[] = ['food', 'timber', 'stone', 'iron'];
// Each load is worth roughly nine gold at base market prices.
export const LOAD: Record<ResKey, number> = { food: 30, timber: 24, stone: 18, iron: 10, gold: 10 };
export const ESCORT_TICKS = Math.ceil(1/DT);
export const TERMS = { offer: 30, alliance: 180, lock: 60, notice: 15, cooldown: 30, route: 120, interval: 20, aid:40, bonus: 1, marketBonus: 3 } as const;

export type TreatyOrder = { kind: 'treaty'; target: number } & (
  | { action: 'ally' }
  | { action: 'trade'; give: Cargo; want: Cargo }
  | { action: 'gift'; give: ResKey }
  | { action: 'accept' | 'decline' | 'withdraw' | 'end' | 'cancel'; id: number }
);

type Shipment = { give: Cargo; want: Cargo };
type Offer = { id: number; from: number; until: number } &
  (Shipment | { give?: never; want?: never });
type Alliance = { id: number; until: number; canEnd: number; ending: boolean };
type Route = Shipment & {
  id: number; from: number; until: number; next: number; delivered: number; paused: string; path: number[]; danger?:number; raider?:number; stopped?:number; guarded?:number;
};
export function caravanAt(s:State,r:Route,now:number){
  const path=r.path;
  if(!path.length)return;
  const position=(path.length-1)*Math.max(0,Math.min(1,1-(r.next-(r.stopped??now))/TERMS.interval));
  const i=path[Math.floor(position)],j=path[Math.ceil(position)],m=position%1;
  return {x:(i%s.w)*(1-m)+(j%s.w)*m+.5,y:Math.floor(i/s.w)*(1-m)+Math.floor(j/s.w)*m+.5};
}
interface Pair {
  a: number; b: number; cooldown: number; receipt: string;
  offer?: Offer; alliance?: Alliance; route?: Route;
}
declare module './sim/sim' {
  interface State {
    escorted?: number;
    legacyEscort?: true; // Replays recorded with two-partner escort rules.
    treaties?: { serial: number; pairs: Pair[]; nextBonus?: Record<number, number>; nextAid?:Record<number, number> };
  }
}

const reached = (s: State, time: number) => s.time + 1e-7 >= time;
const human = (s: State, seat: number) =>
  Number.isInteger(seat) && !!s.kingdoms[seat]?.human && s.kingdoms[seat].alive;
const pairOf = (s: State, a: number, b: number) =>
  s.treaties?.pairs.find(p => p.a === Math.min(a, b) && p.b === Math.max(a, b));
const load = (r: ResKey) => `${LOAD[r]} ${r}`;

export function treatyDigest(s: State): unknown {
  return s.treaties ?? null;
}

// Offer terms face the proposer. Accepted route terms face the viewer.
export function treatyView(s: State, seat: number, target: number) {
  const valid = !!s.multiplayer && seat !== target && human(s, seat) && human(s, target);
  const pair = valid ? pairOf(s, seat, target) : undefined;
  const locked = valid && (!!s.coop || (!!s.teams && firstSide(s,s.kingdoms[seat])===firstSide(s,s.kingdoms[target])));
  const alliance = pair?.alliance && !reached(s, pair.alliance.until) ? pair.alliance : undefined;
  const allied = locked || !!alliance;
  const offer = pair?.offer && !reached(s, pair.offer.until) ? pair.offer : undefined;
  const r = allied ? pair?.route : undefined;
  const route = r && !reached(s, r.until) ? (r.from === seat ? r : { ...r, give: r.want, want: r.give }) : undefined;
  return { allied, locked, alliance, offer, route, cooldown: pair?.cooldown ?? 0, receipt: pair?.receipt ?? '' };
}

function shippingWhy(s: State, sender: Kingdom, receiver: Kingdom, good: ResKey) {
  if (sender.res[good] < LOAD[good]) return `${sender.name} needs ${load(good)} to send a load.`;
  const cap = good === 'gold' ? Infinity : good === 'food' ? receiver.rates.foodCap : storeCap(s, receiver);
  if (receiver.res[good] + LOAD[good] > cap) return `${receiver.name} needs room for ${load(good)}.`;
  return '';
}

export function treatyWhy(s: State, seat: number, o: TreatyOrder): string {
  const invalid = 'Invalid treaty order';
  if (!o || typeof o !== 'object' || Array.isArray(o) || o.kind !== 'treaty') return invalid;
  if (!s.multiplayer || s.over || seat === o.target || !human(s, seat) || !human(s, o.target))
    return 'Choose another active human player.';
  if (s.teams && firstSide(s,s.kingdoms[seat])!==firstSide(s,s.kingdoms[o.target])) return 'Teams are locked. Choose your ally.';
  const keys = Object.keys(o);
  const fields = (...extra: string[]) =>
    keys.length === 3 + extra.length && ['kind', 'target', 'action', ...extra].every(key => keys.includes(key));
  const { allied, locked, alliance, offer, route, cooldown } = treatyView(s, seat, o.target);
  const passage = s.time + TERMS.interval >= s.limit - 1e-7 ? 'No trip can finish before the match ends.' : !allied ? 'Agree to an alliance first.' :
    alliance && (alliance.ending || s.time + TERMS.interval >= alliance.until - 1e-7)
      ? 'The alliance ends too soon for a new route.' : '';
  switch (o.action) {
    case 'ally':
      if (!fields()) return invalid;
      if (allied) return locked ? 'Teammates stay allied.' : 'Already allied.';
      if (!reached(s, cooldown)) return `Wait ${Math.ceil(cooldown - s.time)}s before offering another alliance.`;
      return offer ? 'An offer is already pending.' : '';
    case 'trade':
      if (!fields('give', 'want') || !CARGO.includes(o.give) || !CARGO.includes(o.want)) return invalid;
      if (o.give === o.want) return 'Choose two different goods.';
      if (route) return 'A route is already open.';
      return passage || (offer ? 'An offer is already pending.' : '');
    case 'gift':
      if (!fields('give') || !RES.includes(o.give)) return invalid;
      if (!allied) return 'Send aid to an ally.';
      if (!reached(s,s.treaties?.nextAid?.[seat]??0))return 'Your aid party is still returning.';
      return shippingWhy(s, s.kingdoms[seat], s.kingdoms[o.target], o.give);
    case 'end':
      if (!fields('id')) return invalid;
      if (locked) return 'Teammates stay allied.';
      if (!alliance || alliance.id !== o.id || alliance.ending) return 'No matching alliance to end.';
      if (!reached(s, alliance.canEnd)) return `Allied for at least ${Math.ceil(alliance.canEnd - s.time)}s more.`;
      return s.time + TERMS.notice >= alliance.until - 1e-7 ? 'The alliance is already expiring.' : '';
    case 'cancel':
      if (!fields('id')) return invalid;
      return route && route.id === o.id ? '' : 'That route has closed.';
    case 'accept':
    case 'decline':
    case 'withdraw':
      if (!fields('id')) return invalid;
      if (!offer || offer.id !== o.id) return 'That offer has lapsed.';
      if ((offer.from === seat) !== (o.action === 'withdraw')) return 'Only the recipient may answer an offer.';
      if (o.action !== 'accept') return '';
      return offer.give ? passage : allied ? 'Already allied.' : '';
    default:
      return invalid;
  }
}

function report(s: State, pair: Pair, text: string) {
  pair.receipt = `${fmtTime(s.time + 1e-7)} · ${text}`;
  chronicle(s, text, 'peace');
}

function transfer(sender: Kingdom, receiver: Kingdom, good: ResKey) {
  sender.res[good] -= LOAD[good];
  receiver.res[good] += LOAD[good];
}

// Land caravans use fords and can pass both partners' gates. A third crown
// can close a road with walls. The next journey looks for a detour.
function road(s: State, from: Kingdom, to: Kingdom) {
  const map = gateTerrain(s, from.id, to.id);
  const path = landPath(map, from.hx, from.hy, to.hx, to.hy, 'militia', false, () => 0);
  if (path.length) path.unshift(from.hy * s.w + from.hx);
  return path;
}

export function applyTreaty(s: State, seat: number, o: TreatyOrder): string {
  const why = treatyWhy(s, seat, o);
  if (why) return why;
  const ledger = s.treaties ??= { serial: 0, pairs: [] };
  let pair = pairOf(s, seat, o.target);
  if (!pair) {
    pair = { a: Math.min(seat, o.target), b: Math.max(seat, o.target), cooldown: 0, receipt: '' };
    ledger.pairs.push(pair);
  }
  const me = s.kingdoms[seat], other = s.kingdoms[o.target];
  const names = `${me.name} and ${other.name}`;
  switch (o.action) {
    case 'ally':
    case 'trade': {
      const base = { id: ++ledger.serial, from: seat, until: s.time + TERMS.offer };
      pair.offer = o.action === 'ally' ? base : { ...base, give: o.give, want: o.want };
      const terms = o.action === 'ally' ? 'an alliance' : `${load(o.give)} for ${load(o.want)}`;
      report(s, pair, `${me.name} offered ${other.name} ${terms}.`);
      break;
    }
    case 'withdraw':
    case 'decline':
      delete pair.offer;
      report(s, pair, `${me.name} ${o.action === 'withdraw' ? 'withdrew' : 'declined'} the offer.`);
      break;
    case 'accept': {
      const offer = pair.offer!;
      delete pair.offer;
      if (offer.give) {
        const until = Math.min(s.time + TERMS.route, pair.alliance?.until ?? Infinity);
        pair.route = { ...offer, until, next: s.time + TERMS.interval, delivered: 0, paused: '', path: road(s, other, me) };
        report(s, pair, `${names} opened a caravan route.`);
      } else {
        const until = s.time + TERMS.alliance;
        pair.alliance = { id: offer.id, until, canEnd: s.time + TERMS.lock, ending: false };
        s.war[seat][o.target] = s.war[o.target][seat] = 0;
        s.truce[seat][o.target] = s.truce[o.target][seat] = until;
        report(s, pair, `${names} are allied until ${fmtTime(until + 1e-7)}.`);
      }
      break;
    }
    case 'gift':
      (ledger.nextAid??={})[seat]=s.time+TERMS.aid;
      transfer(me, other, o.give);
      report(s, pair, `${me.name} sent ${load(o.give)} to ${other.name}.`);
      break;
    case 'cancel':
      delete pair.route;
      report(s, pair, `${me.name} closed the route with ${other.name}.`);
      break;
    case 'end': {
      const until = s.time + TERMS.notice;
      pair.alliance!.ending = true;
      pair.alliance!.until = until;
      s.truce[seat][o.target] = s.truce[o.target][seat] = until;
      delete pair.offer;
      if (pair.route) pair.route.until = Math.min(pair.route.until, until);
      report(s, pair, `${me.name} gave notice. War with ${other.name} resumes in ${TERMS.notice}s.`);
      break;
    }
  }
  return '';
}

// One tax collection per realm per trip interval, even with several partners.
function caravanIncome(s: State, k: Kingdom) {
  const next = s.treaties!.nextBonus ??= {};
  if (!reached(s, next[k.id] ?? 0)) return 0;
  next[k.id] = s.time + TERMS.interval;
  const gold = countOf(s, k.id, 'market', true) ? TERMS.marketBonus : TERMS.bonus;
  k.res.gold += gold;
  return gold;
}

// Only Escort shares route visibility and guard duty with the whole team.
export function canEscort(s:State,a:number,b:number,seat:number){
  return seat===a||seat===b||(!s.legacyEscort&&s.escorted!==undefined&&s.coop&&
    human(s,a)&&human(s,b)&&human(s,seat));
}

// Interception denies this exchange. No stock is withdrawn until settlement.
// A company on either side can escort the caravan, including a nearby general.
export function escortCount(s:State,a:number,b:number,point:{x:number;y:number}){
  let guards=0;
  const count=(u:{owner:number;hp:number;x:number;y:number})=>{
    if(u.hp>0&&canEscort(s,a,b,u.owner)&&Math.hypot(point.x-u.x,point.y-u.y)<=2.5)guards++;
  };
  for(const c of s.companies)if(c.route===undefined)count(c);
  for(const g of s.generals??[])count(g);
  return guards;
}

function intercept(s:State,p:Pair,r:Route){
  const point=caravanAt(s,r,s.time);
  if(!point||r.raider!==undefined)return;
  const guards=escortCount(s,p.a,p.b,point);
  // Require a full second within escort range across the middle half.
  // This allows guarding bends and fords instead of one exact midpoint.
  // Protection at the departure and arrival gates cannot count.
  if(s.escorted!==undefined && guards){
    const left=(r.next-s.time)/TERMS.interval;
    if(left>.25 && left<=.75)r.guarded=Math.min(ESCORT_TICKS,(r.guarded??0)+1);
  }
  let attackers=0,first=-1;
  const count=(u:{x:number;y:number;owner:number;hp:number})=>{
    if(u.owner<0 || u.hp<=0 || !s.kingdoms[u.owner].alive)return;
    const friendly=u.owner===p.a || u.owner===p.b;
    if(friendly||Math.hypot(point.x-u.x,point.y-u.y)>1.6)return;
    if(s.war[u.owner][p.a]&&s.war[u.owner][p.b]){
      if(!attackers)first=u.owner;
      attackers++;
    }
  };
  for(const c of s.companies)if(c.route===undefined)count(c);
  for(const g of s.generals??[])count(g);
  r.danger=attackers>guards?(r.danger??0)+1:0;
  if(r.danger>=3){
    r.raider=first;
    r.stopped=s.time;
    report(s,p,s.kingdoms[first].name+' intercepted a caravan. Send escorts within 2½ tiles of the wagon.');
  }
}

function deliver(s: State, pair: Pair, route: Route) {
  const from = s.kingdoms[route.from], to = s.kingdoms[route.from === pair.a ? pair.b : pair.a];
  const { give, want } = route;
  const departed=route.path.length>0;
  route.path = road(s, from, to);
  if(!departed && route.path.length){
    route.next=s.time+TERMS.interval;
    route.paused='';
    report(s,pair,'Road reopened. Caravan departing now.');
    return;
  }
  const why = route.raider!==undefined ? 'Caravan intercepted. Escort the road.' : !route.path.length ? 'No open road between the keeps.' :
    shippingWhy(s, from, to, give) || shippingWhy(s, to, from, want);
  if (why) {
    if (route.paused !== why) report(s, pair, `Missed exchange. ${why}`);
  } else {
    transfer(from, to, give);
    transfer(to, from, want);
    const first = caravanIncome(s, from), second = caravanIncome(s, to);
    route.delivered++;
    if (s.escorted!==undefined && route.guarded===ESCORT_TICKS) {
      s.escorted++;
      if(s.escorted===3) endReign(s,from,'escort','The allied rulers escorted three caravans to safety.');
    }
    report(s, pair, `${from.name} sent ${load(give)} (+${first} gold). ${to.name} sent ${load(want)} (+${second} gold).`);
  }
  delete route.guarded;
  route.paused = why;
  delete route.danger;
  delete route.raider;
  delete route.stopped;
  route.next += TERMS.interval;
}

export function tickTreaties(s: State): void {
  if (!s.multiplayer || s.over) return;
  if (s.coop) {
    for (const k of s.kingdoms) if (k.human) {
      for (const other of s.kingdoms) if (other.human) s.war[k.id][other.id] = 0;
    }
  }
  if (!s.treaties) return;
  for (const pair of s.treaties.pairs) {
    const { a, b, alliance, offer, route } = pair;
    if (!human(s, a) || !human(s, b)) {
      delete pair.offer;
      delete pair.alliance;
      delete pair.route;
      continue;
    }
    if (alliance && reached(s, alliance.until)) {
      delete pair.alliance;
      delete pair.offer;
      delete pair.route;
      pair.cooldown = alliance.until + TERMS.cooldown;
      s.truce[a][b] = s.truce[b][a] = 0;
      s.war[a][b] = s.war[b][a] = 1;
      s.warSince[a][b] = s.warSince[b][a] = s.time;
      report(s, pair, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} are at war again.`);
      continue;
    }
    if (alliance && !alliance.ending && reached(s, alliance.until - TERMS.notice)) {
      alliance.ending = true;
      delete pair.offer;
      report(s, pair, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} resume war in ${TERMS.notice}s.`);
    } else if (offer && reached(s, offer.until)) {
      delete pair.offer;
      report(s, pair, `${s.kingdoms[offer.from].name}’s offer expired.`);
    }
    if (!route) continue;
    // Invalidate a journey the moment a new enemy wall crosses its path,
    // even if it falls before settlement. Check diagonal corners too.
    if(route.path.length&&route.raider===undefined&&s.buildings.some(wall=>{
      if(wall.type!=='wall'||wall.owner===a||wall.owner===b)return false;
      const t=wall.y*s.w+wall.x;
      return route.path.some((cell,i)=>{
        if(t===cell)return true;
        if(i===0)return false;
        const prev=route.path[i-1];
        return t===cell-cell%s.w+prev%s.w||t===prev-prev%s.w+cell%s.w;
      });
    })){
      route.path=[];
      route.paused='Wall across the road.';
      delete route.guarded;
      delete route.danger;
      report(s,pair,'A wall blocked your caravan. Checking for a detour next trip.');
    }
    if(!reached(s,route.next))intercept(s,pair,route);
    // A final load may arrive exactly at the route deadline, never after it
    // or after safe passage ends. A missed journey cannot be banked.
    if (reached(s, route.next) && s.time <= route.until + 1e-7) deliver(s, pair, route);
    if (s.over) return;
    if (reached(s, route.until)) {
      delete pair.route;
      report(s, pair, `Route closed after ${route.delivered} deliveries.`);
    }
  }
}

// A local planning estimate with today's production, storage and signed deals.
// Simulate the ledger in settlement order, without moving actual cargo.
export function shipmentForecast(s:State,seat:number,target:number,give:Cargo,want:Cargo){
  const {route,alliance}=treatyView(s,seat,target);
  const until=Math.min(s.limit-1e-5,alliance?.until??Infinity,route?.until??s.time+TERMS.route);
  const trips:{a:number;b:number;give:Cargo;want:Cargo;at:number;ours:boolean}[]=[];
  const pairs=s.treaties?.pairs??[];
  const ours=pairOf(s,seat,target);
  const linked=(a:number,b:number)=>road(s,s.kingdoms[a],s.kingdoms[b]).length>0;
  if(!linked(seat,target))return {n:0,ok:0,warning:'Road blocked. Deliveries wait for a clear crossing.'};
  // Existing pairs keep their place even if their offer was accepted later.
  for(const p of ours?pairs:[...pairs,undefined]){
    if(p===ours&&!route){
      for(let at=s.time+TERMS.interval;at<=until+1e-7;at+=TERMS.interval){
        if(alliance&&at>=alliance.until-1e-7)break;
        trips.push({a:seat,b:target,give,want,at,ours:true});
      }
    }else if(p?.route){
      const r=p.route;
      if(p!==ours&&!linked(p.a,p.b))continue;
      for(let at=r.next+(r.path.length?0:TERMS.interval);at<=Math.min(until,r.until)+1e-7;at+=TERMS.interval){
        if(p.alliance&&at>=p.alliance.until-1e-7)break;
        trips.push({a:r.from,b:p.a===r.from?p.b:p.a,give:r.give,want:r.want,at,ours:p===ours});
      }
    }
  }
  const stores=s.kingdoms.map(k=>({...k.res}));
  const caps=s.kingdoms.map(k=>storeCap(s,k));
  const cap=(id:number,r:Cargo)=>r==='food'?s.kingdoms[id].rates.foodCap:caps[id];
  const why=(i:number,send:Cargo,get:Cargo)=>{
    const name=i===seat?'You':s.kingdoms[i].name;
    if(stores[i][send]<LOAD[send])return name+(i===seat?' lack ':' lacks ')+send;
    if(stores[i][get]+LOAD[get]>cap(i,get))return name+' need'+(i===seat?'':'s')+' room for '+get;
    return '';
  };
  let prev=s.time,n=0,ok=0,warning='';
  for(const {a,b,give:g,want:w,at,ours} of trips.sort((x,y)=>x.at-y.at)){
    if(at>prev)for(const k of s.kingdoms)if(k.human)for(const r of CARGO){
      stores[k.id][r]=Math.min(cap(k.id,r),Math.max(0,stores[k.id][r]+k.rates.net[r]*(at-prev)));
    }
    prev=at;
    const current=pairOf(s,a,b)?.route;
    const stop=current?.raider!==undefined&&at===current.next?'Intercepted':why(a,g,w)||why(b,w,g);
    if(ours){
      n++;
      if(!stop)ok++;
      else if(!warning)warning='Trip '+n+' · '+stop;
    }
    if(!stop){
      stores[a][g]-=LOAD[g];stores[b][g]+=LOAD[g];
      stores[b][w]-=LOAD[w];stores[a][w]+=LOAD[w];
    }
  }
  return {n,ok,warning};
}
