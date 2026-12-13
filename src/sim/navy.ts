// River traffic has a separate roster from land companies. All serialised
// positions use the same world space as the map, with +0.5 at tile centres.
import { attackDue, beginAttack, cancelWindup, expireAttack, recordHit, strengthFactor } from './battle';
import { COMBAT, DT, RES, T, TACT, U, VOLLEY, type Cost } from './data';
import { armsAtk, armsMail, atkMul, canAfford, fireMul, getB, hostile, hurtBuilding, hurtCompany, isDone, rangeOf, toast, walled,
  type Building, type Company, type State } from './sim';
import { banks } from './waterways';

export type ShipType = 'cutter' | 'barge';
export type ShipOrder = 'move' | 'patrol' | 'trade' | 'return' | 'hold';
export interface Launch { type: ShipType; t: number }
export interface Ship {
  id: number; owner: number; type: ShipType; x: number; y: number; hp: number; maxHp: number;
  home: number; heading: number; path: number[];
  order: { kind: ShipOrder; tx: number; ty: number; from?: number; inbound?: boolean };
  cargo: number; target?: number; shot?: number; shotX?: number; shotY?: number;
  hurtAt?: number; aimAt?: number; earned?: number;
}

interface ShipDef { name: string; desc: string; cost: Cost; time: number; hp: number; speed: number; range: number }
export const SHIPS: Record<ShipType, ShipDef> = {
  cutter: { name: 'River cutter', desc: 'Patrols and scouts the river. Engages enemy ships, troops and harbors within range.',
    cost: {timber: 45, gold: 20}, time: 12, hp: 105, speed: 1.65, range: 2.6 },
  barge: { name: 'Trade barge', desc: 'Trades automatically. Tap Trade, then a river tile at least 3 steps from home. Earn gold on each return.',
    cost: {timber: 35, gold: 10}, time: 10, hp: 80, speed: 1.08, range: 0 },
};
const TRADE_MIN = 3;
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

// The first tile is the point of departure. Only include subsequent waypoints.
// With no chosen destination, find a patrol/trade run of up to seven steps.
function chart(s: State, start: Position, goal?: number): number[] | null {
  if (!isWater(s, start.x, start.y)) return null;
  const origin = index(s, start);
  const prev = new Map([[origin, origin]]), queue = [origin];
  let last = origin, depth = 0, frontier = 1;
  for (let head = 0; head < queue.length; head++) {
    if (head === frontier) { depth++; frontier = queue.length; }
    last = queue[head];
    if (last === goal || (goal === undefined && depth === 7)) break;
    const x = last % s.w, y = Math.floor(last / s.w);
    for (const [dx, dy] of banks) {
      const u = x + dx, v = y + dy, next = v * s.w + u;
      if (prev.has(next) || !known(s, start.owner, next) || !isWater(s, u, v)) continue;
      prev.set(next, last);
      queue.push(next);
    }
  }
  if (goal !== undefined && last !== goal) return null;
  const route = [];
  for (let i = last; i !== origin; i = prev.get(i)!) route.push(i);
  return route.reverse();
}

/** Tile indices along an explored, cardinal channel, including fords and occupied docks. */
export function waterRoute(s: State, start: Position, tx: number, ty: number): number[] | null {
  if (!Number.isInteger(tx) || !Number.isInteger(ty) || !isWater(s, tx, ty)) return null;
  const end = ty * s.w + tx;
  return known(s, start.owner, end) ? chart(s, start, end) : null;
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

function stop(v: Ship) {
  v.order = {kind: 'hold', tx: Math.floor(v.x), ty: Math.floor(v.y)};
  v.path = [];
  v.cargo = 0;
}

// Validating a new destination never changes an existing order or its cargo.
// A revised trade run always starts at home, even if ordered from midstream.
export function orderShip(s: State, v: Ship, kind: ShipOrder, tx?: number, ty?: number): string {
  if (s.over || !s.ships?.includes(v) || v.hp <= 0 || !s.kingdoms[v.owner]?.alive) return 'Ship unavailable';
  if (kind === 'hold') { stop(v); return ''; }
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
  stop(v);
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
  }
  for (const v of fleet) if (v.hp > 0 && v.type === 'cutter') engage(s, v);
  for (const c of s.companies) if (c.type === 'archers' || c.type === 'brigands') shoreFire(s, c, fleet);
  for (const b of s.buildings) if ((b.type === 'keep' || b.type === 'tower') && isDone(b)) shoreFire(s, b, fleet);
  if (fleet.some(v => v.hp <= 0)) s.ships = fleet.filter(v => v.hp > 0);
}

function commission(s: State, dock: Building, type: ShipType) {
  const def = SHIPS[type], x = dock.x, y = dock.y;
  const v: Ship = {id: s.nextId++, owner: dock.owner, type, x: x + .5, y: y + .5, hp: def.hp, maxHp: def.hp,
    home: dock.id, heading: 0, path: [], order: {kind: 'hold', tx: x, ty: y}, cargo: 0};
  (s.ships ??= []).push(v);
  const run = chart(s, dock);
  if (run?.length) {
    const goal = run[run.length - 1];
    orderShip(s, v, type === 'cutter' ? 'patrol' : 'trade', goal % s.w, Math.floor(goal / s.w));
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
  let best: Building | undefined, length = Infinity;
  for (const dock of s.buildings) {
    if (dock.owner !== v.owner || dock.type !== 'harbor' ||
        shipCount(s, dock) + Number(!!dock.launch) >= shipCapacity(s, dock)) continue;
    const route = waterRoute(s, v, dock.x, dock.y);
    if (route && route.length < length) { best = dock; length = route.length; }
  }
  const name = SHIPS[v.type].name;
  if (!best) {
    v.hp = 0;
    toast(s, v.owner, name + ' disbanded. No connected harbor had a free berth.', 'bad', Math.floor(v.x), Math.floor(v.y));
    return;
  }
  v.home = best.id;
  stop(v);
  orderShip(s, v, 'return');
  toast(s, v.owner, name + ' returning to a new harbor.', 'warn', best.x, best.y);
}

function arrive(s: State, v: Ship, dock: Building) {
  const o = v.order;
  if (v.cargo > 0 && o.inbound && o.from === index(s, dock) && v.x === dock.x + .5 && v.y === dock.y + .5) {
    s.kingdoms[v.owner].res.gold += v.cargo;
    const next = o.kind === 'trade' ? 'The route will repeat.' : 'Moored at home.';
    if (!v.earned) toast(s, v.owner, `Trade barge delivered ${v.cargo} gold. ${next}`, 'good', dock.x, dock.y);
    v.earned = (v.earned ?? 0) + v.cargo;
    v.cargo = 0;
  }
  if (o.kind !== 'trade' && o.kind !== 'patrol') { stop(v); return; }

  o.inbound = !o.inbound;
  const dest = o.inbound ? o.from! : o.ty * s.w + o.tx;
  const path = waterRoute(s, v, dest % s.w, Math.floor(dest / s.w));
  if (!path?.length) { stop(v); return; }
  if (o.kind === 'trade' && o.inbound) {
    // Only completing the outward voyage creates a cargo. A homeward
    // recall preserves it, changing the route or losing the harbor does not.
    if (path.length < TRADE_MIN) { stop(v); return; }
    v.cargo = Math.min(6, Math.floor(path.length / TRADE_MIN));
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
    if (!isWater(s, x, y)) { stop(v); return; }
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
  if (!v.path.length) arrive(s, v, dock);
}

function damageShip(s: State, v: Ship, amount: number) {
  v.hp -= amount;
  const name = SHIPS[v.type].name;
  if (v.hp <= 0) toast(s, v.owner, name + ' sunk.', 'bad', Math.floor(v.x), Math.floor(v.y));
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
  if ('home' in t) damageShip(s, t, 10);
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
  const range = troop ? rangeOf(s, source) : source.type === 'keep' ? 3.3 : 3.6;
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
  damageShip(s, v, damage * (a.ready - a.started));
  recordHit(s, source, v, before, 'hit');
}
