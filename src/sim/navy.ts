import { HOUSES } from './dominion';
// River traffic has a separate roster from land companies. All serialised
// positions use the same world space as the map, with +0.5 at tile centres.
import { attackDue, beginAttack, cancelWindup, expireAttack, recordHit, strengthFactor } from './battle';
import { COMBAT, DT, RES, T, TACT, U, VOLLEY, type Cost } from './data';
import { armsAtk, armsMail, atkMul, canAfford, fireMul, findPath, getB, orderCompany, hostile, hurtBuilding, hurtCompany, isDone, rangeOf, reveal, toast, walled,
  seesTile, storeCap, type Building, type Company, type State } from './sim';
import { banks } from './waterways';
import { blockaded, convoyLanded, followFleet, gunDeck, releaseConvoy, shareConvoyGoal, updateConvoy } from './river-orders';

// One grant per human reign, even when two cutters arrive in the same tick.
// A captain may defer the choice and collect it in Fleet after losing a ship.
export const SURVEY_GRANT = { stone: 20, timber: 25 } as const;
declare module './sim' { interface State {
  surveyGrant?: 'ready' | keyof typeof SURVEY_GRANT;
  riverCharts?: number[];
} }
export function claimSurvey(s: State, choice: string) {
  if (s.over || s.surveyGrant !== 'ready' || (choice !== 'timber' && choice !== 'stone')) return 'No survey reward waiting';
  const k = s.kingdoms[0], amount = SURVEY_GRANT[choice];
  if (!k.alive || !k.human) return 'Realm unavailable';
  if (k.res[choice] + amount > storeCap(s,k)) return 'Make space in your stores, then collect in Fleet.';
  s.surveyGrant = choice;
  k.res[choice] += amount;
  toast(s, 0, `First survey · +${amount} ${choice} delivered.`, 'receipt');
  return '';
}

export type ShipType = 'cutter' | 'barge';
export type ShipOrder = 'move' | 'patrol' | 'trade' | 'return' | 'hold';
export type FleetOrder =
  | { kind:'fleet'; action:'launch'; harbor:number; type:ShipType }
  | { kind:'fleet'; action:'move'|'patrol'|'trade'|'land'; ship:number; x:number; y:number }
  | { kind:'fleet'; action:'hold'|'return'; ship:number }
  | { kind:'fleet'; action:'load'; ship:number; company:number };

// The room supplies the seat. Resolve every reference on this tick, including
// the company the captain saw when choosing Load. Never substitute another.
export function applyFleetOrder(s:State, seat:number, o:FleetOrder):string {
  const invalid = 'Invalid fleet order';
  if (!s.multiplayer || s.over || !Number.isInteger(seat) || !s.kingdoms[seat]?.human ||
      !s.kingdoms[seat].alive || !o || o.kind!=='fleet' || Array.isArray(o)) return invalid;
  const keys = Object.keys(o);
  const exact = (...fields:string[]) => keys.length === fields.length + 2 &&
    keys.includes('kind') && keys.includes('action') && fields.every(f=>keys.includes(f));
  if (o.action === 'launch') {
    if (!exact('harbor','type') || !Number.isSafeInteger(o.harbor) ||
        (o.type !== 'cutter' && o.type !== 'barge')) return invalid;
    const dock = getB(s,o.harbor);
    return dock?.owner === seat ? queueShip(s,dock,o.type) : 'Choose your own harbor';
  }
  if (!Number.isSafeInteger(o.ship)) return invalid;
  const v = s.ships?.find(ship=>ship.id===o.ship && ship.owner===seat && ship.hp>0);
  if (!v) return 'Choose your own ship';
  switch (o.action) {
    case 'hold': case 'return':
      return exact('ship') ? orderShip(s,v,o.action) : invalid;
    case 'load': {
      if (!exact('ship','company') || !Number.isSafeInteger(o.company)) return invalid;
      const c = s.companies.find(c=>c.id===o.company && c.owner===seat && c.hp>0);
      return c ? embark(s,v,c) : 'Choose your own company';
    }
    case 'move': case 'patrol': case 'trade': case 'land':
      if (!exact('ship','x','y') || !Number.isInteger(o.x) || !Number.isInteger(o.y) ||
          o.x<0 || o.y<0 || o.x>=s.w || o.y>=s.h) return invalid;
      if (o.action==='land') return landTroops(s,v,o.x,o.y);
      if (o.action==='patrol' && v.type!=='cutter') return 'Choose a river cutter';
      return orderShip(s,v,o.action,o.x,o.y);
    default: return invalid;
  }
}

export interface Launch { type: ShipType; t: number }
export interface Ship {
  id: number; owner: number; type: ShipType; x: number; y: number; hp: number; maxHp: number;
  home: number; heading: number; path: number[];
  order: { kind: ShipOrder; tx: number; ty: number; from?: number; inbound?: boolean; survey?: number;
    contract?: SurveyWork; chartedAtStart?: number; bearing?: number; exposure?: string };
  passenger?: Company; landing?: {x: number; y: number};
  pickup?: number; meeting?: {x: number; y: number; until: number};
  cargo: number; target?: number; shot?: number; shotX?: number; shotY?: number;
  hurtAt?: number; aimAt?: number; earned?: number;
  stoneCargo?: number; stoneEarned?: number;
  receipt?: { gold: number; stone: number; time: number };
}

// Short-lived presentation state. A discovery can take the message slot on the same tick.
const landings = new WeakMap<Ship,{name:string;time:number}>();
export function landedCompany(s:State,v:Ship) {
  const last=landings.get(v);
  return last && s.time-last.time<12 && v.order.kind==='hold' && !v.passenger && !v.pickup ? last.name : '';
}

interface ShipDef { name: string; desc: string; cost: Cost; time: number; hp: number; speed: number; range: number }
export const SHIPS: Record<ShipType, ShipDef> = {
  cutter: { name: 'River cutter', desc: 'Patrols and scouts the river. Engages enemy ships, troops and harbors within range.',
    cost: {timber: 45, gold: 20}, time: 12, hp: 105, speed: 1.65, range: 2.6 },
  barge: { name: 'Trade barge', desc: 'Trades automatically for gold. Load a nearby company to ferry it to another shore.',
    cost: {timber: 35, gold: 10}, time: 10, hp: 80, speed: 1.08, range: 0 },
};
export const TRADE_MIN = 3;
export const CHART_TARGET = 3;
export const LONG_RUN = TRADE_MIN * 2;
const STONE_LOT = 4;
export function chartCount(s: State) {
  return Array.isArray(s.riverCharts) ? Math.min(s.riverCharts.length,CHART_TARGET) : 0;
}
const EPS = 1e-6;
const index = (s: State, point: {x: number; y: number}) => Math.floor(point.y) * s.w + Math.floor(point.x);
const channel = (t: number) => t === T.WATER || t === T.FORD;
export function isWater(s: State, x: number, y: number) {
  return x >= 0 && y >= 0 && x < s.w && y < s.h && channel(s.terrain[index(s,{x,y})]);
}
export function shipCapacity(_s: State, dock: Building) {
  return dock.type === 'harbor' && isDone(dock) && dock.hp > 0 ? 2 : 0;
}
export function shipCount(s: State, dock: Building) {
  return s.ships?.filter(v => v.owner === dock.owner && v.home === dock.id && v.hp > 0).length ?? 0;
}

type Position = Pick<Ship, 'owner' | 'x' | 'y'>;
const known = (s: State, owner: number, i: number) => !s.kingdoms[owner].human || !!s.explored[i];

function navigationSight(s: State, owner: number, run?: Ship) {
  if (s.kingdoms[owner].human) return s.explored;
  const sight = new Uint8Array(s.w * s.h);
  reveal(s, sight, owner);
  if (!run) return sight;
  // A crew repeating its run remembers the water within three steps of
  // the far stop. Together with harbor sight this covers all seven steps,
  // even if the scout that first opened the route has since moved on.
  if (run.order.inbound) {
    const {tx: x, ty: y} = run.order;
    for (let row = Math.max(0, y - 3); row <= Math.min(s.h - 1, y + 3); row++) {
      const reach = 3 - Math.abs(row - y);
      sight.fill(1, row * s.w + Math.max(0, x - reach), row * s.w + Math.min(s.w, x + reach + 1));
    }
  } else for (const cell of run.path) sight[cell] = 1;
  return sight;
}

// Count only fog bits in the same sight circle as reveal(). A forecast must
// never inspect the terrain, inhabitants or resources behind the fog.
export const CUTTER_SIGHT = 4.5;
function unseen(s: State, cell: number) {
  const cx = cell % s.w, cy = Math.floor(cell / s.w), r = Math.floor(CUTTER_SIGHT);
  let count = 0;
  for (let y = Math.max(0, cy - r); y <= Math.min(s.h - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(s.w - 1, cx + r); x++) {
      if (!s.explored[y * s.w + x] && (x - cx) ** 2 + (y - cy) ** 2 <= CUTTER_SIGHT ** 2 + 1) count++;
    }
  }
  return count;
}

type RouteOption = { x: number; y: number; steps: number; tiles: number };

// The opening three commissions pay full rates. Traders buy smaller maps
// and driftwood from newly surveyed bends for the rest of the match.
// Crews can sell salvaged timber at the dock if their stores fill mid-voyage.
const surveyPay = {
  map: {resource:'gold', amount:5},
  salvage: {resource:'timber', amount:12},
  sale: {resource:'gold', amount:4},
  sketch: {resource:'gold', amount:3},
  driftwood: {resource:'timber', amount:7},
  resale: {resource:'gold', amount:2},
} as const;
type SurveyWork = keyof typeof surveyPay;
function settlement(s:State, work:SurveyWork): SurveyWork {
  const k = s.kingdoms[0];
  if (surveyPay[work].resource !== 'timber' || k.res.timber + surveyPay[work].amount <= storeCap(s,k)) return work;
  return work === 'driftwood' ? 'resale' : 'sale';
}
function isSurveyWork(work: unknown): work is SurveyWork {
  return typeof work === 'string' && Object.prototype.hasOwnProperty.call(surveyPay, work);
}
export function paymentText(work: unknown) {
  if (!isSurveyWork(work)) return '';
  const pay = surveyPay[work];
  return `+${pay.amount} ${pay.resource}`;
}

// The first tile is the point of departure. Only include subsequent waypoints.
// With no chosen destination, find a patrol/trade run of up to seven steps.
function chart(s: State, start: Position, goal?: number | 'explore', sight = navigationSight(s, start.owner),
    options?: RouteOption[], prev = new Map<number,number>()): number[] | null {
  const origin = index(s, start);
  if (!sight[origin] || !isWater(s, start.x, start.y)) return null;
  prev.set(origin, origin);
  const queue = [origin];
  let last = origin, depth = 0, frontier = 1, best = origin, score = 0;
  for (let head = 0; head < queue.length; head++) {
    if (head === frontier) { depth++; frontier = queue.length; }
    last = queue[head];
    if (last === goal || (goal === undefined && depth === 7)) break;
    if (goal === 'explore' && depth > 0) {
      // Prefer a broad view close to home over crossing the whole map for
      // one extra tile. Ties favour shorter trips, then the fixed bank order.
      const tiles = unseen(s, last);
      if (tiles && options) options.push({x: last % s.w, y: Math.floor(last/s.w), steps:depth, tiles});
      const value = tiles / (depth + CUTTER_SIGHT);
      if (value > score) { best = last; score = value; }
    }
    const x = last % s.w, y = Math.floor(last / s.w);
    for (const [dx, dy] of banks) {
      const u = x + dx, v = y + dy, next = v * s.w + u;
      if (prev.has(next) || !sight[next] || !isWater(s, u, v)) continue;
      prev.set(next, last);
      queue.push(next);
    }
  }
  if (goal === 'explore') last = best;
  else if (goal !== undefined && last !== goal) return null;
  const route = [];
  for (let i = last; i !== origin; i = prev.get(i)!) route.push(i);
  return route.reverse();
}

/** Tile indices along an explored, cardinal channel, including fords and occupied docks. */
export function waterRoute(s: State, start: Position, tx: number, ty: number): number[] | null {
  return findRoute(s, start, tx, ty);
}

function findRoute(s: State, start: Position, tx: number, ty: number, run?: Ship) {
  if (!Number.isInteger(tx) || !Number.isInteger(ty)) return null;
  const end = ty * s.w + tx, sight = navigationSight(s, start.owner, run);
  return sight[end] && isWater(s, tx, ty) ? chart(s, start, end, sight) : null;
}

// Each leg finishes on a simulation tick. Round only after timing both legs.
export function tradeFigures(s: State, owner: number, steps: number) {
  const ticks = 2 * Math.ceil(steps / (SHIPS.barge.speed * DT));
  const seconds = Math.round(ticks * DT * 10) / 10;
  const bonus = owner === 0 && steps >= LONG_RUN && chartCount(s) >= CHART_TARGET ? 1 : 0;
  // Reward exposure on the open sea even before the trade charter.
  // Existing cargo keeps its loading price until it reaches the pier.
  const distancePay = steps>=18 ? 2 : steps>=12 ? 1 : 0;
  const gold = Math.min(6, Math.floor(steps / TRADE_MIN)) + distancePay + bonus;
  const stone = bonus * STONE_LOT * (steps >= 18 ? 2 : steps >= 12 ? 1 : 0);
  const perMinute = seconds ? Math.round(60 * gold / seconds) : 0;
  return {steps, gold, stone, seconds, perMinute, bonus};
}

// A default run is capped at seven tiles. Stop at the nearest tile
// paying the full fare, including any charter bonus. Cutters still patrol
// the full channel, and an explicit destination always wins.
function openingRoute(s:State,dock:Position) {
  const path=chart(s,dock);
  if(!path || path.length<TRADE_MIN)return path;
  const fare=tradeFigures(s,dock.owner,path.length).gold;
  for(let n=TRADE_MIN;n<path.length;n++){
    if(tradeFigures(s,dock.owner,n).gold===fare)return path.slice(0,n);
  }
  return path;
}

/** Forecast the same automatic run that a new barge receives at launch. */
export function tradeRoute(s: State, dock: Position) {
  return tradeFigures(s, dock.owner, openingRoute(s, dock)?.length ?? 0);
}

/** Estimate the repeating run independently of any cargo already aboard. */
export function tradeRun(s: State, v: Ship) {
  if (v.order.kind !== 'trade') return;
  const home = getB(s, v.home);
  if (!home || home.owner !== v.owner) return;
  return tradeFigures(s, v.owner, findRoute(s, home, v.order.tx, v.order.ty, v)?.length ?? 0);
}

export function openingTrade(s: State, dock: Building) {
  return tradeRoute(s, dock).gold;
}

export function surveyOptions(s: State, v: Ship, prev?: Map<number,number>): RouteOption[] {
  if (v.type !== 'cutter' || v.owner !== 0 || !s.kingdoms[0].human || v.order.survey !== undefined) return [];
  const options: RouteOption[] = [];
  const path = chart(s, v, 'explore', s.explored, options, prev);
  if (!path?.length) return [];
  const cell = path[path.length - 1];
  const primary = options.find(t=>index(s,t)===cell)!;
  const cx = Math.floor(v.x), cy = Math.floor(v.y);
  // At a fork offer a competing direction. On one stretch offer a short
  // survey near home if it still opens up a useful patch of fog.
  let other: RouteOption | undefined, near: RouteOption | undefined;
  for (const t of options) {
    if (t.tiles < Math.min(8, primary.tiles * .4) || t === primary) continue;
    if ((t.x-cx)*(primary.x-cx)+(t.y-cy)*(primary.y-cy) <= 0) {
      if (!other || t.tiles / t.steps > other.tiles / other.steps) other=t;
    } else if (t.steps < primary.steps && t.tiles >= primary.tiles * .45) {
      if (!near || t.steps < near.steps || (t.steps === near.steps && t.tiles > near.tiles)) near=t;
    }
  }
  const alt = other ?? near;
  return alt ? [primary,alt] : [primary];
}

function shoreRange(s:State, source:Company|Building) {
  return 'order' in source ? rangeOf(s,source) : source.type === 'keep' ? 3.3 : 3.6;
}

// Follow the same channel as the pathfinder. Historical exploration alone
// never reveals whether a hostile unit still occupies a distant stretch.
function surveyLookout(s: State, prev: Map<number,number>) {
  const visible = new Uint8Array(s.explored.length);
  reveal(s,visible);
  const threats: {x:number; y:number; range:number}[] = [];
  for (const t of [...s.buildings,...s.companies,...(s.ships ?? [])]) {
    const i = index(s,t);
    if (!s.explored[i] || !visible[i] || !hostile(s,0,t.owner) || t.hp <= 0) continue;
    if (t.type === 'cutter') threats.push({x:t.x,y:t.y,range:SHIPS.cutter.range});
    else if ((t.type === 'archers' || t.type === 'brigands') && !t.tut ||
             (t.type === 'keep' || t.type === 'tower') && isDone(t)) {
      threats.push({x:t.x+offset(t), y:t.y+offset(t), range:shoreRange(s,t)});
    }
  }
  return (end: RouteOption) => {
    let fog=false, distant=false;
    for (let i=index(s,end); i!==prev.get(i); i=prev.get(i)!) {
      const x=i%s.w, y=Math.floor(i/s.w);
      if (threats.some(t=>Math.hypot(x+.5-t.x,y+.5-t.y)<=t.range+EPS)) return 'In enemy range';
      if (!visible[i]) distant=true;
      if (!fog) fog=banks.some(([dx,dy])=>x+dx>=0 && x+dx<s.w && y+dy>=0 && y+dy<s.h && !s.explored[i+dy*s.w+dx]);
    }
    return fog || distant ? 'Ambush risk' : 'In view';
  };
}

// Use the same forecast at the helm and when committing. The short route
// brings materials for building, the wider survey sells a map for gold.
export function surveyOffers(s:State, v:Ship) {
  const prev=new Map<number,number>();
  const routes = surveyOptions(s,v,prev);
  if (!routes.length) return [];
  const lookout = surveyLookout(s,prev);
  return routes.map((t,i) => {
    const other = routes[1-i];
    const near = other && (t.steps < other.steps || (t.steps === other.steps && i === 1));
    const surveyed = Array.isArray(s.riverCharts) && s.riverCharts.includes(index(s,t));
    const contract = chartCount(s) < CHART_TARGET
      ? (near ? 'salvage' : 'map') : (near ? 'driftwood' : 'sketch');
    const work = surveyed ? undefined : settlement(s,contract);
    return {...t, exposure:lookout(t), work, pay:work ? paymentText(work) : '', ticket:`${t.x},${t.y},${work ?? ''}`};
  });
}

export function scoutPreview(s: State, v: Ship) {
  return surveyOptions(s,v)[0] ?? null;
}

/** A scouting trip is a normal one-way move. Replacing that order also
 * cancels its arrival report, including after a save and reload. */
export function exploreRiver(s: State, v: Ship, alternate = false, ticket?: string) {
  if (s.over || !s.ships?.includes(v) || v.hp <= 0 || !s.kingdoms[v.owner]?.alive) return 'Ship unavailable';
  if (v.type !== 'cutter' || v.owner !== 0 || !s.kingdoms[0].human) return 'Choose one of your cutters';
  if (v.order.survey !== undefined) return 'Already exploring';
  const offers = surveyOffers(s,v);
  const trip = ticket ? offers.find(t=>t.ticket===ticket) : offers[alternate ? 1 : 0];
  if (!trip && ticket) return 'The route changed. Choose a new survey.';
  if (!trip) return 'No new ground in sight along this channel';
  const why = orderShip(s, v, 'move', trip.x, trip.y);
  if (!why) {
    v.order.survey = trip.tiles;
    v.order.contract = trip.work;
    const angle = Math.atan2(trip.y - Math.floor(v.y), trip.x - Math.floor(v.x));
    v.order.bearing = (Math.round(angle * 4 / Math.PI) + 8) % 8;
    v.order.exposure = trip.exposure;
    v.order.chartedAtStart = s.explored.filter(Boolean).length;
  }
  return why;
}

// Match the homeward trip that sets the cargo. A newly explored shortcut
// can shorten that route, so this is a forecast, never gold already earned.
export function tradeForecast(s: State, v: Ship) {
  if (v.order.kind !== 'trade') return 0;
  if (v.cargo) return v.cargo;
  return tradeRun(s,v)?.gold ?? 0;
}

export function launchWhy(s: State, dock: Building, type: ShipType): string {
  const k = s.kingdoms[dock.owner];
  if (s.over || !k?.alive || getB(s, dock.id) !== dock || dock.type !== 'harbor' || dock.hp <= 0) return 'Harbor unavailable';
  if (!isDone(dock)) return 'Finish building the harbor first';
  if (dock.launch) return 'Already building a ship';
  if (shipCount(s, dock) >= shipCapacity(s, dock)) return 'Both berths are taken';
  if (!canAfford(k, SHIPS[type].cost)) return 'Not enough resources';
  if (type === 'barge' && (chart(s, dock)?.length ?? 0) < TRADE_MIN) return 'Explore a river route at least 3 steps from the harbor';
  return '';
}

export function queueShip(s: State, dock: Building, type: ShipType): string {
  const why = launchWhy(s, dock, type);
  if (why) return why;
  const k = s.kingdoms[dock.owner], def = SHIPS[type];
  for (const r of RES) k.res[r] -= def.cost[r] ?? 0;
  dock.launch = {type, t: def.time};
  return '';
}

// A berth and a shore square form a pair. The breadth-first walk finds the
// closest approach by water for every bank, including both sides of a bend.
type Berth = {cell: number; steps: number};
function shores(s: State, v: Ship, limit = Infinity) {
  const result = new Map<number, Berth>();
  if (!isWater(s, v.x, v.y)) return result;
  const origin = index(s, v), seen = new Set([origin]), queue = [{cell: origin, steps: 0}];
  for (const {cell, steps} of queue) for (const [dx, dy] of banks) {
    const x = cell % s.w + dx, y = Math.floor(cell / s.w) + dy, tile = y * s.w + x;
    if (x < 0 || y < 0 || x >= s.w || y >= s.h || seen.has(tile) || !known(s, v.owner, tile)) continue;
    seen.add(tile);
    if (channel(s.terrain[tile])) {
      if (steps < limit) queue.push({cell: tile, steps: steps + 1});
    } else if (!s.bAt[tile] && !s.camps?.some(c => c.x === x && c.y === y)) result.set(tile, {cell, steps});
  }
  // Hide only occupied cells the captain can see. At long range the
  // destination may change while the ship is sailing toward it.
  if (v.passenger) {
    const sight=new Uint8Array(s.w*s.h);
    reveal(s,sight,v.owner);
    for (const c of s.companies) {
      const cell=index(s,c);
      if (c.owner===v.owner || sight[cell])result.delete(cell);
    }
  }
  return result;
}

function available(s: State, v: Ship) {
  return v.type === 'barge' && v.hp > 0 && !s.over && s.ships?.includes(v) && s.kingdoms[v.owner]?.alive;
}

export function possibleLandings(s: State, v: Ship): number[] {
  return v.passenger && available(s, v) ? [...shores(s, v).keys()] : [];
}

const PICKUP_RANGE = 6;
function rendezvous(s: State, v: Ship, specific?: Company) {
  if (!available(s, v) || v.passenger || v.pickup || v.cargo) return;
  const distance = (c: Company) => Math.hypot(c.x - v.x, c.y - v.y);
  const candidates = s.companies.filter(c => (!specific || c === specific) && c.owner === v.owner &&
    c.hp > 0 && c.route === undefined && c.proj === undefined && !c.abT && !c.tut && !U[c.type].outlaw && distance(c) <= PICKUP_RANGE &&
    !s.ships?.some(other => other.pickup === c.id || other.convoy?.pending.includes(c.id))).sort((a, b) => distance(a) - distance(b));
  if (!candidates.length) return;
  const coast = shores(s, v, PICKUP_RANGE);
  for (const c of candidates) {
    const cx = Math.floor(c.x), cy = Math.floor(c.y);
    let best: {c: Company; cell: number; x: number; y: number} | undefined, score = Infinity;
    for (const [tile, {cell, steps}] of coast) {
      const x = tile % s.w, y = Math.floor(tile / s.w);
      const minMarch = Math.max(Math.abs(cx - x), Math.abs(cy - y));
      if (minMarch > PICKUP_RANGE || minMarch + steps >= score) continue;
      const path = findPath(s, c.owner, cx, cy, x, y, c.type);
      if ((!path.length && minMarch > 0) || path.length > PICKUP_RANGE || path.length + steps >= score) continue;
      if (path.some(t => !known(s, v.owner, t) || (s.bAt[t] && getB(s, s.bAt[t])?.owner !== c.owner))) continue;
      score = path.length + steps;
      best = {c, cell, x, y};
      if (!score) break;
    }
    if (best) return best;
  }
}

export function readyForFerry(s:State,v:Ship,c:Company) {
  return !!rendezvous(s,v,c);
}
export function nearestPassenger(s: State, v: Ship): Company | undefined {
  return rendezvous(s, v)?.c;
}

// Give real movement orders to both parties. Neither can board until the
// barge reaches its berth and the company reaches the adjoining land tile.
export function embark(s: State, v: Ship, c?: Company, repeat=false): string {
  if (!available(s, v)) return 'Choose a trade barge';
  if (v.passenger || v.pickup) return 'This barge already has a company assigned';
  if (v.cargo) return 'Return to the harbor to deliver the gold first';
  const meeting = rendezvous(s, v, c);
  if (!meeting) return 'Bring a company within 6 tiles of the barge near an open shore';
  const {cell, x, y} = meeting;
  const why = orderShip(s, v, 'move', cell % s.w, Math.floor(cell / s.w),repeat);
  if (why) return why;
  v.pickup = meeting.c.id;
  v.meeting = {x, y, until: s.time + 35};
  orderCompany(s, meeting.c, {kind: 'move', tx: x, ty: y, k: -1, id: v.id});
  meetCompany(s, v);
  return '';
}

function meetCompany(s: State, v: Ship) {
  const c = s.companies.find(c => c.id === v.pickup), m = v.meeting;
  if (!m || !c || c.owner !== v.owner || c.hp <= 0 || c.route !== undefined || c.proj !== undefined || s.time >= m.until ||
      c.order.tx !== m.x || c.order.ty !== m.y || !['move','hold'].includes(c.order.kind) ||
      (c.order.kind === 'move' && c.order.id !== v.id) || s.bAt[m.y * s.w + m.x] || isWater(s, m.x, m.y)) {
    stop(s, v);
    toast(s, v.owner, 'Boarding cancelled. Choose a company near an open bank.', 'warn', Math.floor(v.x), Math.floor(v.y));
    return;
  }
  if (v.path.length || Math.floor(c.x) !== m.x || Math.floor(c.y) !== m.y ||
      Math.abs(m.x - Math.floor(v.x)) + Math.abs(m.y - Math.floor(v.y)) !== 1) return;
  s.companies.splice(s.companies.indexOf(c), 1);
  stop(s, v);
  orderCompany(s, c, {kind: 'hold', tx: m.x, ty: m.y, k: -1});
  c.swing = undefined;
  c.braceAt = c.rest = c.abOn = c.pathTo = undefined;
  c.supported = false;
  landings.delete(v);
  v.passenger = c;
  c.x = v.x; c.y = v.y;
  if(!v.convoy || v.convoy.goal===undefined) toast(s, v.owner, U[c.type].name + ' aboard. Choose Land and tap an open shore.', 'receipt', m.x, m.y);
}

function landing(s: State, v: Ship, x: number, y: number): Berth | string {
  if (!available(s, v) || !v.passenger) return 'Load a company first';
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= s.w || y >= s.h ||
      !known(s, v.owner, y * s.w + x)) return 'Choose an explored shore';
  return shores(s, v).get(y * s.w + x) ?? 'Choose open land beside connected water';
}

export function landingWhy(s: State, v: Ship, x: number, y: number): string {
  const berth = landing(s, v, x, y);
  return typeof berth === 'string' ? berth : '';
}

export function landTroops(s: State, v: Ship, x: number, y: number, repeat=false): string {
  const berth = landing(s, v, x, y);
  if (typeof berth === 'string') return berth;
  const why = orderShip(s, v, 'move', berth.cell % s.w, Math.floor(berth.cell / s.w),true);
  if (why) return why;
  v.landing = {x, y};
  if(v.convoy && !repeat)shareConvoyGoal(s,v,y*s.w+x);
  if (!v.path.length) disembark(s, v);
  return '';
}

function disembark(s: State, v: Ship) {
  const c = v.passenger!, {x, y} = v.landing!;
  stop(s, v);
  // Check again on arrival. Never expose the position of a distant enemy
  // company by removing a destination from the pre-voyage map.
  if (Math.abs(x - Math.floor(v.x)) + Math.abs(y - Math.floor(v.y)) !== 1 ||
      isWater(s, x, y) || s.bAt[y * s.w + x] || s.camps?.some(q => q.x === x && q.y === y) ||
      s.companies.some(q => Math.floor(q.x) === x && Math.floor(q.y) === y)) {
    releaseConvoy(s,v);
    toast(s, v.owner, 'Shore occupied. Troops remain aboard. Choose another landing.', 'warn', x, y);
    return;
  }
  v.passenger = undefined;
  c.x = x + .5; c.y = y + .5;
  orderCompany(s, c, {kind:'hold', tx:x, ty:y, k:-1});
  s.companies.push(c);
  landings.set(v,{name:U[c.type].name,time:s.time});
  if(v.convoy) convoyLanded(s,v);
  else toast(s, v.owner, U[c.type].name + ' ashore.', 'receipt', x, y);
}

function stop(s: State, v: Ship) {
  if (v.pickup !== undefined) {
    const c = s.companies.find(c => c.id === v.pickup);
    if (c?.order.kind === 'move' && c.order.id === v.id)
      orderCompany(s, c, {kind:'hold', tx:Math.floor(c.x), ty:Math.floor(c.y), k:-1});
    v.pickup = v.meeting = undefined;
  }
  v.landing = undefined;
  v.order = {kind: 'hold', tx: Math.floor(v.x), ty: Math.floor(v.y)};
  v.path = [];
  // Holding position, moving and changing orders do not unload the hull.
  // The hold is cleared only when the cargo is actually delivered.
}

// Validating a new destination never changes an existing order or its cargo.
// A revised trade run always starts at home, even if ordered from midstream.
export function orderShip(s: State, v: Ship, kind: ShipOrder, tx?: number, ty?: number, keepConvoy=false): string {
  if (s.over || !s.ships?.includes(v) || v.hp <= 0 || !s.kingdoms[v.owner]?.alive) return 'Ship unavailable';
  if (v.passenger && (kind === 'trade' || kind === 'patrol')) return 'Land the company first';
  if (kind === 'hold') { delete v.station; releaseConvoy(s,v); stop(s, v); return ''; }
  const home = getB(s, v.home);
  if (!home || home.owner !== v.owner || !shipCapacity(s, home)) return 'Home harbor lost';
  if (kind === 'return') {
    tx = home.x;
    ty = home.y;
    if (v.order.kind === 'return' && v.order.tx === tx && v.order.ty === ty) return '';
    // A loaded barge is already returning. Keep this leg and its cargo,
    // suppressing only the automatic departure after delivery.
    if (v.order.kind === 'trade' && v.order.inbound && v.order.from === index(s, home)) {
      v.order = {...v.order, kind, tx, ty};
      return '';
    }
  }
  if (tx === undefined || ty === undefined) return 'Choose a river tile';
  const route = waterRoute(s, kind === 'trade' ? home : v, tx, ty);
  if (!route) return 'Choose water connected by an explored river or ford';
  const from = index(s, kind === 'trade' ? home : v);
  if (kind === 'patrol' && !route.length) return 'Choose a different tile to patrol';
  if (kind === 'trade') {
    if (v.type !== 'barge') return 'Only barges carry trade goods';
    if (route.length < TRADE_MIN) return 'Trade at least 3 river steps from home';
    // A loaded trade or recall is already heading home. Change only the
    // next departure, keeping the original path and payment until docking.
    if (v.cargo > 0 && v.order.inbound && v.order.from === from) {
      v.order = {...v.order, kind, tx, ty};
      return '';
    }
  }
  const inbound = kind === 'trade' && (v.x !== home.x + .5 || v.y !== home.y + .5);
  const path = inbound ? waterRoute(s, v, home.x, home.y) : route;
  if (!path) return 'No river route back to the harbor';
  // On a mid-tile turn, first centre the hull to avoid clipping a bank.
  // A straight course can continue without doubling back.
  if ((v.x % 1 !== .5 || v.y % 1 !== .5) &&
      (!path.length || (v.x !== path[0] % s.w + .5 && v.y !== Math.floor(path[0] / s.w) + .5))) {
    path.unshift(index(s, v));
  }
  delete v.station; if(!keepConvoy)releaseConvoy(s,v);
  stop(s, v);
  v.order = {kind, tx, ty, from, inbound};
  v.path = path;
  return '';
}

export function tickNavy(s: State) {
  if (s.over) return;
  for (const b of s.buildings) if (b.type === 'harbor') shipyard(s, b);
  const fleet = s.ships;
  if (!fleet?.length) return;
  for (const v of fleet) {
    if (!s.kingdoms[v.owner]?.alive) v.hp = 0;
    if (v.hp > 0) sail(s, v);
    if (!s.multiplayer && v.convoy) updateConvoy(s,v);
    if (v.passenger) { v.passenger.x = v.x; v.passenger.y = v.y; }
  }
  if (!s.multiplayer && fleet.some(v=>v.station)) followFleet(s);
  for (const v of fleet) if (v.hp > 0 && v.type === 'cutter') engage(s, v);
  for (const c of s.companies) if (c.type === 'archers' || c.type === 'brigands') shoreFire(s, c, fleet);
  for (const b of s.buildings) if ((b.type === 'keep' || b.type === 'tower') && isDone(b)) shoreFire(s, b, fleet);
  if (fleet.some(v => v.hp <= 0)) {
    for (const v of fleet) if (v.hp <= 0) {
      releaseConvoy(s,v);
      stop(s, v);
      if (v.passenger) {
        const c = v.passenger;
        v.passenger = undefined;
        if (s.kingdoms[v.owner]?.alive) hurtCompany(s, c, c.hp, -1);
      }
    }
    s.ships = fleet.filter(v => v.hp > 0);
  }
}

function commission(s: State, dock: Building, type: ShipType) {
  const def = SHIPS[type], x = dock.x, y = dock.y;
  // Chart before the new hull adds its own sight to the fleet.
  const run = type==='barge' ? openingRoute(s,dock) : chart(s,dock);
  const v: Ship = {id: s.nextId++, owner: dock.owner, type, x: x + .5, y: y + .5, hp: def.hp, maxHp: def.hp,
    home: dock.id, heading: 0, path: [], order: {kind: 'hold', tx: x, ty: y}, cargo: 0};
  (s.ships ??= []).push(v);
  if (run?.length && (type === 'cutter' || run.length >= TRADE_MIN)) {
    const goal = run[run.length - 1];
    v.order = {kind: type === 'cutter' ? 'patrol' : 'trade', tx: goal % s.w, ty: Math.floor(goal / s.w),
      from: index(s, dock), inbound: false};
    v.path = run;
  }
  const detail = v.order.kind === 'hold' ? 'Awaiting orders.' :
    v.order.kind === 'trade' ? 'Trading on the river.' : 'Patrolling the river.';
  toast(s, dock.owner, def.name + ' launched. ' + detail, 'good', x, y);
}

function shipyard(s: State, dock: Building) {
  const k = s.kingdoms[dock.owner];
  if (!k?.alive || !shipCapacity(s, dock)) return;
  if (dock.launch) {
    dock.launch.t -= DT;
    if (dock.launch.t <= EPS) {
      commission(s, dock, dock.launch.type);
      dock.launch = undefined;
    }
  } else if (!k.human && (s.tick + dock.id) % 75 === 0) {
    // Rival captains keep one escort per port and reserve funds for land defence.
    const escort = s.ships?.some(v => v.home === dock.id && v.type === 'cutter' && v.hp > 0);
    const type = escort ? 'barge' : 'cutter';
    const cost = SHIPS[type].cost;
    if (k.res.timber >= cost.timber! + 50 && k.res.gold >= cost.gold! + 30) queueShip(s, dock, type);
  }
}

// Surviving crews can transfer to a vacant berth on the same stretch of water.
// A part-built ship already occupies its berth.
function rehome(s: State, v: Ship) {
  delete v.station; releaseConvoy(s,v);
  let best: Building | undefined, length = Infinity;
  for (const dock of s.buildings) {
    if (dock.owner !== v.owner || dock.type !== 'harbor' ||
        shipCount(s, dock) + Number(!!dock.launch) >= shipCapacity(s, dock)) continue;
    const route = waterRoute(s, v, dock.x, dock.y);
    if (route && route.length < length) { best = dock; length = route.length; }
  }
  const name = SHIPS[v.type].name;
  if (!best) {
    // A disbanding crew can put a company ashore at its current berth.
    // A ship sunk in battle never enters this branch.
    if (v.passenger) {
      const tile = shores(s, v, 0).keys().next().value;
      if (tile !== undefined) {
        v.landing = {x: tile % s.w, y: Math.floor(tile / s.w)};
        disembark(s, v);
      }
    }
    v.hp = 0;
    toast(s, v.owner, name + ' disbanded. No connected harbor had a free berth.', 'bad', Math.floor(v.x), Math.floor(v.y));
    return;
  }
  v.home = best.id;
  stop(s, v);
  orderShip(s, v, 'return');
  toast(s, v.owner, name + ' returning to a new harbor.', 'warn', best.x, best.y);
}

function arrive(s: State, v: Ship, dock: Building) {
  const o = v.order;
  if (o.kind === 'move' && o.survey !== undefined && Number.isSafeInteger(o.survey) && o.survey > 0 &&
      v.owner === 0 && v.type === 'cutter' && v.x === o.tx + .5 && v.y === o.ty + .5 && !s.headless) {
    stop(s, v);
    // A short crossing can finish between visibility updates. Sync ordinary
    // sight before offering another trip so the same bend isn't offered twice.
    reveal(s);
    s.surveyGrant ??= 'ready';
    // Multiple cutters can reach the same bend on a single tick.
    if (!Array.isArray(s.riverCharts)) s.riverCharts = [];
    const key = o.ty * s.w + o.tx;
    const prior = chartCount(s);
    let payment = '';
    if (!s.riverCharts.includes(key)) {
      s.riverCharts.push(key);
      if (isSurveyWork(o.contract)) {
        const work = settlement(s,o.contract), pay = surveyPay[work];
        s.kingdoms[0].res[pay.resource] += pay.amount;
        payment = paymentText(work) + (work === 'sale' || work === 'resale' ? ' (timber sold). ' : '. ');
      }
    }
    const unlocked = prior < CHART_TARGET && chartCount(s) === CHART_TARGET;
    const total = s.explored.filter(Boolean).length;
    const delta = o.chartedAtStart === undefined ? 0 : Math.max(0, total - o.chartedAtStart);
    const charted = delta ? `Map +${delta} tiles.` : 'Bend charted.';
    const nearby = s.sites?.find(p => s.explored[p.y*s.w+p.x] && Math.hypot(p.x-o.tx,p.y-o.ty) <= CUTTER_SIGHT);
    const next = scoutPreview(s, v) ? 'Explore again or Return.' : 'Channel charted. Return to port.';
    const message = unlocked ? `${payment}Charter · +1 gold on ${LONG_RUN}+ step trades.`
      : `${payment}${charted} ${nearby ? nearby.name + ' nearby. ' : ''}${next}`;
    toast(s, 0, message, 'good',
      o.tx, o.ty, undefined, undefined, {a: `ship:${v.id}`, label: 'Cutter'});
    return;
  }
  if (v.type === 'barge' && v.cargo > 0 && v.x === dock.x + .5 && v.y === dock.y + .5) {
    // Keep the cargo and the inbound order intact. Settlement is retried
    // at this same berth without minting another cargo or departure.
    if (blockaded(s,dock)) return;
    const k = s.kingdoms[v.owner];
    // Stone travels in indivisible lots. Store only whole lots that fit at
    // delivery, selling each remaining lot for one gold without wasting any.
    const lots = v.stoneCargo === 2 * STONE_LOT ? 2 : v.stoneCargo === STONE_LOT ? 1 : 0;
    const room = lots ? Math.max(0, storeCap(s,k) - k.res.stone) : 0;
    const stored = Math.min(lots, Math.floor(room / STONE_LOT));
    const stone = stored * STONE_LOT, gold = v.cargo + (lots - stored);
    // Greyhaven's gold bonus covers barge takings too.
    const extra = s.dominion?.house === 'haven' && v.owner === 0 && !s.multiplayer ? Math.round(v.cargo * HOUSES.haven.bonus * 10) / 10 : 0;
    k.res.gold += gold + extra;
    k.res.stone += stone;
    v.receipt = {gold, stone, time: s.time};
    const next = o.kind === 'trade' ? 'The route will repeat.' : 'Moored at home.';
    if (!v.earned) toast(s, v.owner, `Trade barge delivered ${gold} gold${extra ? ` (+${extra} Greyhaven)` : ''}${stone ? ' and ' + stone + ' stone' : ''}. ${next}`, 'receipt', dock.x, dock.y);
    v.earned = (v.earned ?? 0) + gold;
    v.stoneEarned = (v.stoneEarned ?? 0) + stone;
    v.cargo = 0;
    v.stoneCargo = 0;
  }
  if (o.kind !== 'trade' && o.kind !== 'patrol') { stop(s, v); return; }

  const dest = o.inbound ? o.ty * s.w + o.tx : o.from!;
  const path = findRoute(s, v, dest % s.w, Math.floor(dest / s.w), v);
  if (!path?.length) { stop(s, v); return; }
  o.inbound = !o.inbound;
  if (o.kind === 'trade' && o.inbound) {
    // Only completing the outward voyage creates cargo. Its value stays
    // fixed through recalls and trade destination changes on the way home.
    if (path.length < TRADE_MIN) { stop(s, v); return; }
    const load = tradeFigures(s, v.owner, path.length);
    v.cargo = load.gold;
    v.stoneCargo = load.stone;
  }
  v.path = path;
}

function sail(s: State, v: Ship) {
  const dock = getB(s, v.home);
  if (!dock || dock.owner !== v.owner || !shipCapacity(s, dock)) { rehome(s, v); return; }
  if (v.order.kind === 'hold') {
    if (v.x === dock.x + .5 && v.y === dock.y + .5 && s.time - (v.hurtAt ?? -Infinity) >= 5) {
      v.hp = Math.min(v.maxHp, v.hp + 2 * DT);
    }
    return;
  }
  let distance = SHIPS[v.type].speed * DT;
  while (v.path.length && distance > EPS) {
    const cell = v.path[0], x = cell % s.w + .5, y = Math.floor(cell / s.w) + .5;
    if (!isWater(s, x, y)) { stop(s, v); return; }
    const length = Math.hypot(x - v.x, y - v.y);
    if (length > EPS) v.heading = Math.atan2(x - v.x, y - v.y);
    if (length > distance + EPS) {
      v.x += (x - v.x) * distance / length;
      v.y += (y - v.y) * distance / length;
      return;
    }
    v.x = x;
    v.y = y;
    distance -= length;
    v.path.shift();
  }
  if (v.pickup !== undefined) meetCompany(s, v);
  else if (!v.path.length && v.landing && v.passenger) disembark(s, v);
  else if (!v.path.length) arrive(s, v, dock);
}

function damageShip(s: State, v: Ship, amount: number, by: number) {
  v.hp -= amount;
  const name = SHIPS[v.type].name;
  if (v.hp <= 0) {
    if (v.passenger) {
      const c = v.passenger;
      v.passenger = undefined;
      hurtCompany(s, c, c.hp, by);
    }
    toast(s, v.owner, name + ' sunk.', 'bad', Math.floor(v.x), Math.floor(v.y));
  }
  else if (s.time - (v.hurtAt ?? -Infinity) > COMBAT.hitToast) {
    toast(s, v.owner, name + ' under attack!', 'warn', Math.floor(v.x), Math.floor(v.y));
  }
  v.hurtAt = s.time;
}

type Foe = Ship | Company | Building;
const offset = (t: Foe) => 'order' in t ? 0 : .5;
function distance(v: Ship, t: Foe) {
  const d = offset(t);
  return Math.hypot(v.x - t.x - d, v.y - t.y - d);
}

function nearest(s: State, v: Ship, targets: Foe[]): Foe | undefined {
  let best: Foe | undefined, limit = SHIPS[v.type].range + EPS;
  for (const t of targets) {
    if (t.hp <= 0 || !hostile(s, v.owner, t.owner) || ('tut' in t && t.tut) ||
        (!('order' in t) && t.type !== 'harbor') || (v.target !== undefined && v.target !== t.id)) continue;
    const d = distance(v, t);
    // Recheck on every windup tick. Night sight can be shorter than cutter range.
    if (d < limit && v.owner===0 && !s.multiplayer && t.owner<0 && 'order' in t && t.order.kind==='recall' &&
        !seesTile(s,0,Math.floor(t.x),Math.floor(t.y))) continue;
    if (d < limit) { limit = d; best = t; }
  }
  return best;
}

// Lock one target for the windup. A retreat or peace treaty cancels the shot.
function engage(s: State, v: Ship) {
  if (s.time - (v.shot ?? -Infinity) + EPS < 1.2) return;
  const t = nearest(s, v, s.ships!) ?? nearest(s, v, s.companies) ?? nearest(s, v, s.buildings);
  if (t && v.aimAt === undefined) {
    v.aimAt = s.time + .4;
    v.target = t.id;
    return;
  }
  if (t && s.time + EPS < v.aimAt!) return;
  v.target = v.aimAt = undefined;
  if (!t) return;
  const before=t.hp;
  v.shot = s.time;
  v.shotX = t.x + offset(t);
  v.shotY = t.y + offset(t);
  if(!s.multiplayer) v.broadside='home' in t ? gunDeck(v,t) : undefined;
  if ('home' in t) damageShip(s, t, !s.multiplayer && v.broadside ? 15 : 10, v.owner);
  else if (!('order' in t)) hurtBuilding(s, t, 6, v.owner);
  else {
    const terrain = s.terrain[index(s, t)];
    const cover = terrain === T.FOREST ? TACT.forestCover : terrain === T.FORD ? TACT.fordExposed : 1;
    const armor = armsMail(s.kingdoms[t.owner] ?? null) * (walled(s, t) ? TACT.wallFort : 1);
    hurtCompany(s, t, 7 * cover * armor, v.owner);
  }
  recordHit(s,v,t,before,'hit');
}

// Shore troops share the land battle's windup, recovery, hit journal and
// animation. Land fights get priority so no archer can shoot twice in a turn.
function shoreFire(s: State, source: Company | Building, fleet: Ship[]) {
  expireAttack(s, source);
  const a = source.swing;
  if (a && (a.resolved || a.target.kind !== 'ship')) return;
  const troop = 'order' in source;
  const k = s.kingdoms[source.owner];
  if (source.hp <= 0 || (k && !k.alive) || (troop && (source.tut || source.route !== undefined ||
      source.stance === 2 || source.abT || source.rest !== undefined ||
      ['move','recall','scout','attack'].includes(source.order.kind)))) {
    cancelWindup(source);
    return;
  }
  const range = shoreRange(s,source);
  if (!a) {
    let target: Ship | undefined, limit = range + EPS;
    for (const v of fleet) {
      if (v.hp <= 0 || !hostile(s, source.owner, v.owner)) continue;
      const d = distance(v, source);
      if (d < limit) { limit = d; target = v; }
    }
    if (target) beginAttack(s, source, target);
    return;
  }
  const v = fleet.find(v => v.id === a.target.id);
  if (!v || v.hp <= 0 || v.owner !== a.target.owner || !hostile(s, source.owner, v.owner)) {
    cancelWindup(source);
    return;
  }
  if (!attackDue(s, a)) return;
  a.resolved = true;
  if (troop) source.fight = s.time;
  else source.shot = s.time;
  const before = v.hp;
  if (distance(v, source) > range + EPS || Math.hypot(v.x - a.target.x, v.y - a.target.y) > 1.15) {
    recordHit(s, source, v, before, 'miss');
    return;
  }
  const damage = troop ? U[source.type].atk * COMBAT.dmg * (.5 + .5 * source.hp / source.maxHp) *
    strengthFactor(source) * (k ? atkMul(k) * armsAtk(k, source.type) : 1) *
    (s.terrain[index(s, source)] === T.HILL ? TACT.hillDmg : 1) :
    (source.type === 'keep' ? 6 : 4) * fireMul(k) * ((source.supp ?? 0) > s.time ? VOLLEY.suppFire : 1);
  damageShip(s, v, damage * (a.ready - a.started), source.owner);
  recordHit(s, source, v, before, 'hit');
}
