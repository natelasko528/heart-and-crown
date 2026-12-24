import { DT } from './data';
import { blocked, campTarget, GENERAL, generals, inReach, isGeneralControlled, setOrder, strike, unavailable, type General, type StrikeTarget } from './generals';
import { hostile, reveal, toast, type Company, type State } from './sim';
import { advanceLand, canStep, landPath, gateTerrain, N8, walkable } from './terrain';

type Unit = Company | General;
type Target = { type: 'company' | 'general' | 'camp'; id: number };
export interface FieldOrder {
  kind: 'move' | 'attack' | 'explore';
  x: number; y: number;
  target?: Target;
  auto?: true;
}

const tile = (s: State, u: StrikeTarget) => Math.floor(u.y) * s.w + Math.floor(u.x);
const distance = (g: General, u: StrikeTarget) => Math.hypot(u.x - g.x, u.y - g.y);
const onMap = (s: State, x: number, y: number) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < s.w && y < s.h;
const campAt = (s: State, x: number, y: number) => s.camps?.find(cp =>
  cp?.kind === 'camp' && cp.hp > 0 && cp.x === x && cp.y === y);

export function validFieldOrder(s: State, q: unknown): boolean {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return false;
  const { kind, x, y, target, auto } = q as FieldOrder;
  if (!onMap(s, x, y) || !walkable(s, x, y) || !['move', 'attack', 'explore'].includes(kind)) return false;
  if (auto !== undefined && (kind !== 'explore' || auto !== true)) return false;
  if (target === undefined) return true;
  if (kind !== 'attack' || !target || !Number.isSafeInteger(target.id)) return false;
  if (target.type === 'general') return target.id >= 0 && target.id < s.kingdoms.length;
  if (target.id <= 0 || target.id >= s.nextId) return false;
  return target.type === 'company' || (target.type === 'camp' && Array.isArray(s.camps) && campAt(s, x, y)?.id === target.id);
}

export function fieldLabel(g: General): string {
  switch (g.field?.kind) {
    case 'move': return 'Moving';
    case 'explore': return 'Exploring';
    case 'attack': return g.field.target?.type === 'camp' ? 'Attacking camp' : g.field.target ? 'Attacking' : 'Attack move';
    default: return g.order === 'follow' ? 'Following' : g.order === 'recall' ? 'Recalling' : 'Holding';
  }
}

// Use the same live sight as the map. A previously explored tile cannot identify a unit.
function fieldSight(s: State, g: General) {
  const sight = new Uint8Array(s.w * s.h);
  reveal(s, sight, g.owner);
  return sight;
}

export function visibleUnits(s: State, g: General, sight = fieldSight(s, g)) {
  return [...generals(s), ...s.companies].filter(u => u.owner !== g.owner && u.hp > 0 &&
    (u.owner < 0 || s.kingdoms[u.owner].alive) && sight[tile(s, u)]);
}

function reference(u: Unit): Target {
  return 'downUntil' in u ? { type: 'general', id: u.owner } : { type: 'company', id: u.id };
}

function openStep(s: State, g: General, next: number) {
  const x = Math.floor(g.x), y = Math.floor(g.y);
  const nx = next % s.w, ny = Math.floor(next / s.w);
  const wall = (i: number) => blocked(s, g.owner, s.bAt[i]);
  return canStep(s, x, y, nx, ny) && !wall(next) &&
    (nx === x || ny === y || (!wall(y * s.w + nx) && !wall(ny * s.w + x)));
}

function pathTo(s: State, g: General, dest: number, reuse = true): number[] | null {
  if (tile(s, g) === dest) return [];
  if (reuse && g.destination === dest && g.path[g.path.length - 1] === dest && openStep(s, g, g.path[0])) return g.path;
  const path = landPath(gateTerrain(s, g.owner), Math.floor(g.x), Math.floor(g.y),
    dest % s.w, Math.floor(dest / s.w), 'militia', false, () => 0);
  return path.length ? path : null;
}

// Choose the closest reachable unexplored land. Include live sight between world reveals.
function frontier(s: State, g: General): number | undefined {
  const map = gateTerrain(s, g.owner), known = s.explored.slice();
  reveal(s, known, g.owner);
  const seen = new Uint8Array(known.length), queue = [tile(s, g)];
  seen[queue[0]] = 1;
  for (let n = 0; n < queue.length; n++) {
    const i = queue[n], x = i % s.w, y = Math.floor(i / s.w);
    if (!known[i]) return i;
    for (const [dx, dy] of N8) {
      const j = i + dy * s.w + dx;
      if (!seen[j] && canStep(map, x, y, x + dx, y + dy)) {
        seen[j] = 1;
        queue.push(j);
      }
    }
  }
}

export function issueFieldOrder(s: State, owner: number, mode: FieldOrder['kind'], x: number, y: number, preferred?: Target): string {
  const reason = unavailable(s, owner);
  if (reason) return reason;
  const g = generals(s)[owner];
  if (isGeneralControlled(g)) return 'Leave direct control to give an order';
  const q: FieldOrder = {kind: mode, x, y};
  if (mode === 'explore' && x === -1 && y === -1) {
    const dest = frontier(s, g);
    if (dest === undefined) return 'All reachable land has been explored';
    q.x = dest % s.w;
    q.y = Math.floor(dest / s.w);
    q.auto = true;
  }
  if (!onMap(s, q.x, q.y) || !walkable(s, q.x, q.y)) return 'Choose a land tile or a crossing';
  const dest = q.y * s.w + q.x;
  if (blocked(s, owner, s.bAt[dest])) return 'A foreign wall blocks that tile';
  if (mode !== 'explore') {
    const sight = fieldSight(s, g);
    const units = visibleUnits(s, g, sight).filter(u => tile(s, u) === dest);
    // A fixed camp stays marked after scouts leave. A guard on the same
    // tile must not replace the player's order to clear the entire camp.
    const cp = campAt(s, x, y), k = s.kingdoms[owner];
    const known = cp && (sight[dest] || (k.human ? s.explored[dest] : k.ai.knownCamps?.includes(cp.id)));
    if (preferred?.type === 'camp' && (!known || cp.id !== preferred.id)) return 'Choose a known bandit camp';
    const foes = units.filter(u => hostile(s, owner, u.owner));
    const picked = foes.find(u => preferred && reference(u).type === preferred.type && reference(u).id === preferred.id);
    if (known && !picked) {
      q.kind = 'attack';
      q.target = {type: 'camp', id: cp.id};
    } else if (foes.length) {
      q.kind = 'attack';
      q.target = reference(picked ?? foes[0]);
    } else if (units.length && mode === 'attack') return 'You are at peace with this realm';
  }
  const path = pathTo(s, g, dest, false);
  if (!path) return 'No land route to that tile';
  setOrder(g, 'hold');
  g.field = q;
  g.destination = dest;
  g.path = path;
  return '';
}

function hold(s: State, g: General, message?: string) {
  setOrder(g, 'hold');
  if (message) toast(s, g.owner, message, 'info', Math.floor(g.x), Math.floor(g.y));
}

function march(s: State, g: General, dest: number, path: number[]) {
  g.destination = dest;
  g.path = path;
  const next = g.path[0] ?? dest;
  const x = next % s.w + .5, y = Math.floor(next / s.w) + .5;
  if (x !== g.x || y !== g.y) g.yaw = Math.atan2(x - g.x, g.y - y);
  advanceLand(s, g, x, y, GENERAL.speed * DT);
  if (tile(s, g) === next) g.path.shift();
  return next === dest && g.x === x && g.y === y;
}

// Estimate time to land the first hit at the current loading site. Step
// a copy along the real route; never predict where a hidden band will go.
const forecasts=new WeakMap<State,{band:number;until:number;seconds:number}>();
export function interceptionTime(s:State,band:Company){
  const g=s.generals?.[0];
  if(!g||s.multiplayer||!band.stolen||g.hp<=0)return;
  const old=forecasts.get(s);
  if(old?.band===band.id&&s.time<old.until)return old.seconds;
  const dest=tile(s,band), path=pathTo(s,g,dest,false), rider={...g};
  let seconds=Infinity;
  if(path)for(let n=1;n<=100;n++){
    if(inReach(s,rider,band)&&g.strikeAt<=s.time+n*DT+1e-7){seconds=n*DT;break}
    if(!inReach(s,rider,band))march(s,rider,dest,path);
  }
  forecasts.set(s,{band:band.id,until:s.time+1,seconds});
  return seconds;
}

// An attack move detours only for local contacts. A unit across an impassable
// river, or a long ride around it, must not pin the march in place.
function engage(s: State, g: General, foe: StrikeTarget, directed: boolean) {
  if (inReach(s, g, foe)) {
    g.yaw = Math.atan2(foe.x - g.x, g.y - foe.y);
    const intercept=directed&&g.owner===0&&'stolen' in foe&&foe.stolen;
    if (g.strikeAt <= s.time + 1e-7) strike(s, g, foe);
    if(intercept&&'order' in foe&&'id' in foe&&!foe.stolen&&foe.hp>0)hold(s,g);
    if (directed && 'owner' in foe && foe.hp <= 0) hold(s, g);
    return true;
  }
  const dest = tile(s, foe), path = pathTo(s, g, dest);
  if (!path || (!directed && path.length > GENERAL.sight + 1)) return false;
  march(s, g, dest, path);
  return true;
}

export function tickFieldOrder(s: State, g: General): void {
  const q = g.field;
  if (!q) return;
  if (q.kind !== 'move') {
    const sight = fieldSight(s, g);
    const units = visibleUnits(s, g, sight);
    const target = q.target;
    if (target?.type === 'camp') {
      const cp = campAt(s, q.x, q.y);
      if (!cp || cp.id !== target.id) return hold(s, g);
      // Defend at close quarters and clear visible guards at their post.
      // Keep the camp order through each fight, even when reinforcements arrive.
      const guards = units.filter(u => inReach(s, g, u) ||
        ('camp' in u && u.owner < 0 && u.camp === cp.id && u.order.kind === 'hold' && distance(g, u) <= GENERAL.sight));
      guards.sort((a, b) => distance(g, a) - distance(g, b));
      if (guards.some(u => engage(s, g, u, false))) return;
      if (!engage(s, g, campTarget(cp), true)) hold(s, g, 'Camp out of reach. Holding position.');
      return;
    }
    if (target) {
      const foe = units.find(u => 'downUntil' in u ? target.type === 'general' && u.owner === target.id
        : target.type === 'company' && u.id === target.id);
      if (foe) {
        if (!hostile(s, g.owner, foe.owner)) return hold(s, g, 'At peace. Holding position.');
        q.x = Math.floor(foe.x);
        q.y = Math.floor(foe.y);
        if (!engage(s, g, foe, true)) hold(s, g, 'Target out of reach. Holding position.');
        return;
      }
      delete q.target;
      q.kind = 'move';
      toast(s, g.owner, 'Target lost. Moving to its last known position.', 'info', q.x, q.y);
    } else {
      const nearby = units.filter(u => hostile(s, g.owner, u.owner) && distance(g, u) <= GENERAL.sight);
      if (q.kind === 'explore' && nearby.length) return hold(s, g, 'Enemy spotted. Exploration halted.');
      nearby.sort((a, b) => distance(g, a) - distance(g, b));
      if (nearby.some(u => engage(s, g, u, false))) return;
      if (q.kind === 'attack') {
        const camps = (s.camps ?? []).filter(cp => cp.kind === 'camp' && cp.hp > 0 && sight[cp.y * s.w + cp.x])
          .map(campTarget).filter(cp => distance(g, cp) <= GENERAL.sight);
        camps.sort((a, b) => distance(g, a) - distance(g, b));
        if (camps.some(cp => engage(s, g, cp, false))) return;
      }
    }
  }
  const dest = q.y * s.w + q.x, path = pathTo(s, g, dest);
  if (path && !march(s, g, dest, path)) return;
  if (!q.auto) return hold(s, g, path ? undefined : 'Route blocked. Holding position.');
  const next = frontier(s, g);
  if (next === undefined) return hold(s, g, 'All reachable land has been explored.');
  q.x = next % s.w;
  q.y = Math.floor(next / s.w);
}
