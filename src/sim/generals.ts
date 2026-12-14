// A general belongs to a kingdom, independently of its muster roll.
import { COMBAT, DT, T, TACT, U } from './data';
import { armsMail, canReach, fireMul, formationSlots, hostile, hurtCompany, isDone, orderCompany, rangeOf,
  toast, walled, type Company, type Kingdom, type State } from './sim';
import { canStep, landPath, terrainSpeed, walkable } from './terrain';

export const GENERAL = {
  speed: 1.8, sight: 4, recovery: 24,
  rallyRadius: 4, rallyDuration: 10, rallyCooldown: 45,
  strikeRange: 1.25, strikeCooldown: 1.2, strikeDamage: 4,
} as const;
export interface General {
  owner: number; x: number; y: number; yaw: number;
  hp: number; maxHp: number; downUntil: number; hurtAt: number;
  rallyUntil: number; readyAt: number; strikeAt: number;
  order: 'follow' | 'hold' | 'recall'; guards: number[];
  guide?: number; path: number[]; destination: number; repath: number;
}
type Point = {x: number; y: number};
type Control = {dx: number; dy: number; yaw: number};
const controls = new WeakMap<General, Control>();
const EPS = 1e-7;
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const home = (k: Kingdom) => ({ x: k.hx + .5, y: k.hy + .5 });
const tile = (s: State, p: Point) => Math.floor(p.y) * s.w + Math.floor(p.x);

export function generalName(s: State, owner: number): string {
  if (owner === 0) return 'Rowan Vale';
  const k = s.kingdoms[owner];
  const name = {warlord: 'Yrsa Flint', expansionist: 'Oren Alder', merchant: 'Miriel Vey'}[k.personality];
  // Custom games can seat several courts of a single temperament.
  return s.kingdoms.some(peer => peer.id > 0 && peer.id < owner && peer.personality === k.personality)
    ? ['Rowan Vale', 'Tarin Ash', 'Bren Moss', 'Iona Reed'][owner] : name;
}

function gate(s: State, k: Kingdom) {
  const [x, y] = formationSlots(s, k.hx + 1, k.hy + 1, 1, true)[0];
  return {x: x + .5, y: y + .5, yaw: -.45};
}

/** Old saves have no generals. Don't spend a world id, resources or random draws to add them. */
export function generals(s: State): General[] {
  return s.generals ??= s.kingdoms.map(k => ({
    owner: k.id, ...gate(s, k), hp: k.alive ? 100 : 0, maxHp: 100,
    downUntil: 0, hurtAt: -100, readyAt: 0, rallyUntil: 0, strikeAt: 0,
    order: 'hold', guards: [], path: [], destination: -1, repath: 0,
  }));
}

function unavailable(s: State, owner: number) {
  if (s.over || !s.kingdoms[owner]?.alive) return 'The reign has ended';
  const g = generals(s)[owner];
  return g.hp <= 0 || g.downUntil > s.time + EPS ? 'The general is recovering' : '';
}

function setOrder(g: General, kind: General['order']) {
  g.order = kind;
  g.guide = undefined;
  g.path.length = 0;
  g.destination = -1;
  g.repath = 0;
}

/** Input belongs to the current session. Entering direct control cancels a march even at zero speed. */
export function setGeneralControl(s: State, owner: number, input: Control | null): void {
  const g = generals(s)[owner];
  if (!g) return;
  if (!input || unavailable(s, owner)) {
    if (controls.delete(g)) {
      setOrder(g, 'hold');
      releaseGuard(s, g);
    }
    return;
  }
  if (!controls.has(g)) setOrder(g, 'hold');
  const {dx, dy, yaw} = input;
  if (Number.isFinite(yaw)) g.yaw = yaw;
  const norm = Math.max(1, Math.hypot(dx, dy));
  controls.set(g, {dx: Number.isFinite(norm) ? dx / norm : 0, dy: Number.isFinite(norm) ? dy / norm : 0, yaw: g.yaw});
}

// A personal guard uses the ordinary guard stance with a moving post, no building id.
// If a company received another order, its new orders take precedence.
function guard(s: State, g: General, id: number) {
  return s.companies.find(c => c.id === id && c.owner === g.owner && c.order.kind === 'guard' && c.order.id === undefined
    && c.route === undefined && c.hp > 0);
}
function releaseGuard(s: State, g: General) {
  for (const id of g.guards) {
    const c = guard(s, g, id);
    if (c) orderCompany(s, c, {kind: 'hold', tx: Math.floor(c.x), ty: Math.floor(c.y), k: -1});
  }
  g.guards.length = 0;
}
function escort(s: State, g: General) {
  const x = Math.floor(g.x), y = Math.floor(g.y);
  const slots = formationSlots(s, x, y, 9).filter(([tx, ty]) => (tx !== x || ty !== y) && canStep(s, x, y, tx, ty));
  g.guards = g.guards.filter(id => {
    const c = guard(s, g, id);
    if (!c) return false;
    // Moving the post must not interrupt the attack currently winding up.
    [c.order.tx, c.order.ty] = slots.shift() ?? [x, y];
    return true;
  });
}

/** Call up to three free field companies, or leave the current guard at its posts. */
export function callGuard(s: State, owner: number): string {
  const why = unavailable(s, owner);
  if (why) return why;
  const g = generals(s)[owner];
  if (g.guards.length) { releaseGuard(s, g); return ''; }
  const free = s.companies.filter(c => c.owner === owner && c.type !== 'siege' && c.order.kind === 'hold' &&
    c.tgt === undefined && c.route === undefined && c.proj === undefined && c.rest === undefined && c.hp > 0)
    .sort((a, b) => distance(g, a) - distance(g, b));
  for (const c of free) {
    if (!canReach(s, c, Math.floor(g.x), Math.floor(g.y))) continue;
    orderCompany(s, c, {kind: 'guard', tx: Math.floor(g.x), ty: Math.floor(g.y), k: -1});
    g.guards.push(c.id);
    if (g.guards.length === 3) break;
  }
  if (!g.guards.length) return 'No free companies can reach you';
  setOrder(g, 'hold');
  escort(s, g);
  return '';
}

function inspire(s: State, g: General, morale: number, cohesion: number) {
  for (const c of s.companies) {
    if (c.owner !== g.owner || distance(c, g) > GENERAL.rallyRadius) continue;
    // The normal nerve update handles a rally, including the order to resume.
    if (c.mor !== undefined) c.mor = Math.min(100, c.mor + morale);
    if (c.cohesion !== undefined) c.cohesion = Math.min(100, c.cohesion + cohesion);
  }
}
export function rallyGeneral(s: State, owner: number): string {
  const why = unavailable(s, owner);
  if (why) return why;
  const g = generals(s)[owner];
  if (g.readyAt > s.time + EPS) return `Rally ready in ${Math.ceil(g.readyAt - s.time)}s`;
  g.rallyUntil = s.time + GENERAL.rallyDuration;
  g.readyAt = s.time + GENERAL.rallyCooldown;
  inspire(s, g, 30, 20);
  return '';
}

function wound(s: State, g: General, damage: number) {
  g.hp = Math.max(0, g.hp - damage);
  g.hurtAt = s.time;
  if (g.hp > 0) return;
  controls.delete(g);
  releaseGuard(s, g);
  setOrder(g, 'hold');
  g.rallyUntil = 0;
  g.downUntil = s.time + GENERAL.recovery;
  const k = s.kingdoms[g.owner];
  toast(s, g.owner, `${generalName(s, g.owner)} fell back to the keep. Recovering for ${GENERAL.recovery}s.`, 'warn', k.hx, k.hy);
  Object.assign(g, gate(s, k));
}

type Foe = General | Company;
function inReach(s: State, g: General, foe: Foe) {
  return foe.hp > 0 && hostile(s, g.owner, foe.owner) && distance(g, foe) <= GENERAL.strikeRange &&
    canStep(s, Math.floor(g.x), Math.floor(g.y), Math.floor(foe.x), Math.floor(foe.y));
}
function strike(s: State, g: General, foe: Foe) {
  g.strikeAt = s.time + GENERAL.strikeCooldown;
  if ('downUntil' in foe) {
    wound(s, foe, GENERAL.strikeDamage * 1.5);
    return;
  }
  const k = s.kingdoms[foe.owner];
  const damage = GENERAL.strikeDamage * armsMail(k ?? null) * (walled(s, foe) ? TACT.wallTaken : 1);
  hurtCompany(s, foe, damage, g.owner);
  if (k) k.alarm = { x: g.x, y: g.y, t: s.time };
}

/** A short forward arc. Empty swings cost nothing, and peace is never broken by a swing. */
export function strikeGeneral(s: State, owner: number): string {
  const why = unavailable(s, owner);
  if (why) return why;
  const g = generals(s)[owner];
  if (g.strikeAt > s.time + EPS) return 'Strike is recovering';
  let target: Foe | undefined, best = Infinity;
  for (const foe of [...s.companies, ...generals(s)]) {
    if (!inReach(s, g, foe) || (foe.owner >= 0 && !s.kingdoms[foe.owner].alive)) continue;
    const d = distance(g, foe);
    const aim = (foe.x - g.x) * Math.sin(g.yaw) - (foe.y - g.y) * Math.cos(g.yaw);
    if (aim + EPS < .5 * d) continue;
    const score = d + .6 * (d - aim);
    if (score < best) { best = score; target = foe; }
  }
  if (!target) return 'Face a nearby enemy';
  strike(s, g, target);
  return '';
}

// A steering step is small enough to slide along a wall or a riverbank.
// Forest tiles remain passable at their edges around the central trees.
function passable(s: State, g: General, x: number, y: number) {
  const sx = Math.floor(g.x), sy = Math.floor(g.y);
  const tx = Math.floor(x), ty = Math.floor(y), i = ty * s.w + tx;
  if (!canStep(s, sx, sy, tx, ty) || s.bAt[i]) return false;
  if (sx !== tx && sy !== ty && s.bAt[sy * s.w + tx] && s.bAt[ty * s.w + sx]) return false;
  // The palisade and eaves project beyond the centre of a building
  // tile. Leave shoulder room, sliding along its wall on diagonal input.
  for(let by=Math.max(0,ty-1);by<=Math.min(s.h-1,ty+1);by++){
    for(let bx=Math.max(0,tx-1);bx<=Math.min(s.w-1,tx+1);bx++){
      if(!s.bAt[by*s.w+bx])continue;
      const gap=Math.max(Math.abs(x-bx-.5),Math.abs(y-by-.5));
      if(gap<.79 && gap<Math.max(Math.abs(g.x-bx-.5),Math.abs(g.y-by-.5)))return false;
    }
  }
  if (s.terrain[i] !== T.FOREST) return true;
  const r = Math.hypot(x - tx - .5, y - ty - .5);
  return r >= .29 || r > Math.hypot(g.x - tx - .5, g.y - ty - .5);
}
function steer(s: State, g: General, c: Control) {
  if (!c.dx && !c.dy) return;
  const steps = Math.ceil(DT * GENERAL.speed / .08);
  for (let i = 0; i < steps; i++) {
    const step = DT * GENERAL.speed / steps * terrainSpeed('militia', s.terrain[tile(s, g)]);
    const x = g.x + step * c.dx, y = g.y + step * c.dy;
    if (passable(s, g, x, y)) { g.x = x; g.y = y; }
    else if (x !== g.x && passable(s, g, x, g.y)) g.x = x;
    else if (y !== g.y && passable(s, g, g.x, y)) g.y = y;
    else break;
  }
}

// A marching company takes precedence over a nearer garrison. Prefer the
// existing guide on a tie to avoid oscillating between two moving columns.
function chooseGuide(s: State, g: General, ai: boolean) {
  let guide: Company | undefined, best = -Infinity;
  for (const c of s.companies) {
    if (c.owner !== g.owner || c.route !== undefined || c.hp <= 0 || c.order.kind === 'recall' || c.order.kind === 'scout') continue;
    const marching = ['attack', 'raid', 'assault', 'amove', 'move'].includes(c.order.kind);
    const fighting = c.tgt !== undefined || (c.hitAt !== undefined && s.time - c.hitAt < 3);
    if (ai && !marching && !fighting) continue;
    // Rival leaders stay with the main force when a lone skirmisher
    // breaks off. A rally is worth more where it reaches several ranks.
    let ranks = 0;
    if (ai) for (const mate of s.companies) {
      if (mate !== c && mate.owner === g.owner && distance(c, mate) <= GENERAL.rallyRadius) ranks++;
      if (ranks >= 4) break;
    }
    const score = 2 * ranks + (marching ? 12 : 0) + (fighting ? 6 : 0) + (c.id === g.guide ? 2 : 0) -
      (c.type === 'siege' ? 2 : 0) - .35 * distance(g, c);
    if (score > best) { best = score; guide = c; }
  }
  return guide;
}

export function commandOrder(s: State, owner: number, kind: General['order']): string {
  const why = unavailable(s, owner);
  if (why) return why;
  const g = generals(s)[owner];
  if (controls.has(g)) return 'Leave direct control to give an order';
  const guide = kind === 'follow' ? chooseGuide(s, g, false) : undefined;
  if (kind === 'follow' && !guide) return 'No field company to follow';
  releaseGuard(s, g);
  setOrder(g, kind);
  g.guide = guide?.id;
  return '';
}

function march(s: State, g: General, target: Point) {
  const tx = Math.floor(target.x), ty = Math.floor(target.y);
  const x = Math.floor(g.x), y = Math.floor(g.y), dest = ty * s.w + tx;
  const next = g.path[0];
  if (dest !== g.destination || s.time >= g.repath ||
      (next !== undefined && (s.bAt[next] || !canStep(s, x, y, next % s.w, Math.floor(next / s.w))))) {
    // Stop beside the company. As with a harbor approach, it may occupy
    // a tile a general cannot enter, such as the site of a building.
    g.path = landPath(s, x, y, tx, ty, 'militia', true, () => Infinity);
    // A fully built town may have no open tile beside the keep. Find
    // the approach with the fewest obstructions, stopping outside it.
    if (!g.path.length && (Math.abs(tx - x) > 1 || Math.abs(ty - y) > 1)) {
      const approach = landPath(s, x, y, tx, ty, 'militia', true, () => 4 * s.w * s.h);
      const stop = approach.findIndex(i => s.bAt[i]);
      if (stop > 0) g.path = approach.slice(0, stop);
    }
    g.destination = dest;
    g.repath = s.time + 2;
  }
  const i = g.path[0];
  if (i === undefined) return false;
  const nx = i % s.w, ny = Math.floor(i / s.w);
  // A turn from the edge of a tile can clip a building on the inside
  // corner of a diagonal. Line up with the diagonal before taking it.
  const corner = nx !== x && ny !== y && (s.bAt[y * s.w + nx] || s.bAt[ny * s.w + x]);
  const align = corner && Math.abs((g.x - x - .5) * (nx - x) - (g.y - y - .5) * (ny - y)) > EPS;
  const dx = (align ? x : nx) + .5 - g.x, dy = (align ? y : ny) + .5 - g.y;
  const d = Math.hypot(dx, dy);
  if (d > EPS) {
    const step = Math.min(1, DT * GENERAL.speed * terrainSpeed('militia', s.terrain[tile(s, g)]) / d);
    g.yaw = Math.atan2(dx, -dy);
    g.x += dx * step; g.y += dy * step;
  }
  if (tile(s, g) === i) g.path.shift();
  return true;
}

function lead(s: State, g: General, k: Kingdom) {
  const ai = !k.human;
  const nearHome = distance(g, home(k)) < 2.2;
  if (ai && g.hp < g.maxHp * .3 && g.order !== 'recall') setOrder(g, 'recall');
  if (g.order === 'recall') {
    if (!nearHome && march(s, g, home(k))) return;
    if (!ai || g.hp >= g.maxHp * .8) setOrder(g, 'hold');
  }
  if (g.order === 'follow' || (ai && g.order === 'hold')) {
    let guide = g.guide === undefined ? undefined : s.companies.find(c => c.id === g.guide && c.owner === k.id);
    if (!guide || s.tick % 5 === k.id) guide = chooseGuide(s, g, ai);
    if (guide) {
      g.order = 'follow';
      g.guide = guide.id;
      if (distance(g, guide) > 1.15) march(s, g, guide);
    } else if (g.order === 'follow') setOrder(g, ai && !nearHome ? 'recall' : 'hold');
  }

  if (ai && g.readyAt <= s.time && s.companies.some(c => c.owner === g.owner && distance(g, c) <= GENERAL.rallyRadius &&
      ((c.mor ?? 100) < 77 || (c.cohesion ?? 100) < 68))) rallyGeneral(s, k.id);

  if (g.strikeAt > s.time + EPS) return;
  // Leaders on their own defend themselves in a duel. Company support
  // requires a field order, so a general left home won't farm raiders.
  let foe: Foe | undefined = generals(s).find(t => s.kingdoms[t.owner].alive && inReach(s, g, t));
  if (!foe && g.order === 'follow' && s.companies.some(c => c.owner === g.owner && c.route === undefined && distance(g, c) <= 3))
    foe = s.companies.find(c => !c.tut && inReach(s, g, c));
  if (foe) {
    g.yaw = Math.atan2(foe.x - g.x, g.y - foe.y);
    strike(s, g, foe);
  }
}

// A company can threaten a general without dropping its current target,
// losing a scheduled hit or being lured away from its orders.
function pressure(s: State, g: General) {
  let damage = 0;
  const cover = s.terrain[tile(s, g)] === T.FOREST;
  for (const c of s.companies) {
    if (!hostile(s, g.owner, c.owner) || c.route !== undefined || c.hp <= 0 ||
        (c.owner >= 0 && c.stance === 2 && c.order.kind !== 'attack')) continue;
    if (Math.abs(c.x - g.x) > 6 || Math.abs(c.y - g.y) > 6) continue;
    const ranged = U[c.type].range > 1.5;
    if (ranged ? distance(g, c) > rangeOf(s, c) : !inReach(s, g, c)) continue;
    damage += (c.tut ? 2 : U[c.type].atk) * COMBAT.dmg * (cover && ranged ? TACT.forestCover : 1);
  }
  for (const b of s.buildings) {
    if ((b.type !== 'tower' && b.type !== 'keep') || !hostile(s, g.owner, b.owner) || !isDone(b)) continue;
    const keep = b.type === 'keep';
    if (Math.hypot(b.x + .5 - g.x, b.y + .5 - g.y) <= (keep ? 3.3 : 3.6))
      damage += (keep ? 6 : 4) * fireMul(s.kingdoms[b.owner]);
  }
  if (damage > 0) wound(s, g, damage * DT);
  else if (g.hp < g.maxHp && s.time - g.hurtAt > 5) {
    const safe = distance(g, home(s.kingdoms[g.owner])) < 3.2;
    g.hp = Math.min(g.maxHp, g.hp + (safe ? 5 : .5) * DT);
  }
}

export function tickGenerals(s: State) {
  for (const g of generals(s)) {
    const k = s.kingdoms[g.owner];
    if (!k.alive) { g.hp = 0; continue; }
    if (g.hp <= 0) {
      if (g.downUntil > s.time + EPS) continue;
      Object.assign(g, gate(s, k));
      g.hp = g.maxHp;
      g.downUntil = 0;
      toast(s, g.owner, `${generalName(s, g.owner)} has recovered at the keep.`, 'good', k.hx, k.hy);
    }
    // Give way when a new worksite is started on the general's tile.
    if (s.bAt[tile(s, g)] || !walkable(s, g.x, g.y)) {
      const x = Math.floor(g.x), y = Math.floor(g.y);
      const sites = formationSlots(s, x, y, 12, true);
      const spot = sites.find(([a, b]) => canStep(s, x, y, a, b)) ??
        sites.find(([a, b]) => landPath(s, x, y, a, b, 'militia', false, () => 0).length);
      if (spot) { g.x = spot[0] + .5; g.y = spot[1] + .5; g.repath = 0; }
    }
    const control = controls.get(g);
    if (control) steer(s, g, control);
    else lead(s, g, k);
    if (g.guards.length && s.tick % 3 === 0) escort(s, g);
    if (g.rallyUntil > s.time + EPS) inspire(s, g, 2 * DT, 1.5 * DT);
    pressure(s, g);
  }
}
