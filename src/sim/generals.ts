import { recordWin } from './honors';
import { weapons, weapon, type Armory } from './armory';
import { traceShot, type Flight } from './hero-shot';
import { book, currentOfficer, earnTrait, hasTrait, rallyDelay, strikeFactor, type RecordBook } from './marshal';
import { burst, locked } from './hero-actions';
// A general belongs to a kingdom, independently of its muster roll.
import { duel, endDuel, expireThreats, incoming, type Contact, type ThreatCheckpoint } from './duel';
import { tickFieldOrder, type FieldOrder } from './general-orders';
import { officerBonus, type OfficerState } from './officers';
import { COMBAT, DT, T, TACT, U } from './data';
import { armsMail, canReach, getB, fireMul, formationSlots, hostile, hurtCamp, hurtCompany, isDone, orderCompany, rangeOf, seesTile,
  toast, walled, type Camp, type Company, type Kingdom, type State } from './sim';
import { advanceLand, canStep, landPath, walkable } from './terrain';

export const GENERAL = {
  speed: 1.8, sight: 4, recovery: 24,
  rallyRadius: 4, rallyDuration: 10, rallyCooldown: 45, rallyBonus: 10,
  strikeRange: 1.25, strikeCooldown: 1.2, strikeDamage: 4, campDamage: 12,
} as const;
export interface General {
  armory?: Armory;
  command?: RecordBook;
  field?: FieldOrder;
  // Training belongs to the realm's command post through changes of officer.
  rallyTraining?: 'courage' | 'discipline';
  shieldReady?: number;
  incoming?: ThreatCheckpoint;
  officer?: OfficerState;
  owner: number; x: number; y: number; yaw: number;
  hp: number; maxHp: number; downUntil: number; hurtAt: number;
  rallyUntil: number; readyAt: number; strikeAt: number;
  order: 'follow' | 'hold' | 'recall'; guards: number[];
  guide?: number; path: number[]; destination: number; repath: number;
}
type Point = {x: number; y: number};
type Control = {sprint?: boolean; dx: number; dy: number; yaw: number};
const controls = new WeakMap<General, Control>();
const EPS = 1e-7;
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const home = (k: Kingdom) => ({ x: k.hx + .5, y: k.hy + .5 });
const tile = (s: State, p: Point) => Math.floor(p.y) * s.w + Math.floor(p.x);

export function generalName(s: State, owner: number): string {
  if (s.coop) return s.kingdoms[owner].ruler;
  if (owner === 0) return s.generals?.[owner]?.officer?.name ?? 'Rowan Vale';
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

export function isGeneralControlled(g:General){return controls.has(g)}

export function unavailable(s: State, owner: number) {
  if (s.over || !s.kingdoms[owner]?.alive) return 'The reign has ended';
  const g = generals(s)[owner];
  return g.hp <= 0 || g.downUntil > s.time + EPS ? 'The general is recovering' : '';
}

export function setOrder(g: General, kind: General['order']) {
  g.field = undefined;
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
      if (duel(s,owner)?.hero===g) endDuel(s,owner);
      setOrder(g, 'hold');
      releaseGuard(s, g);
    }
    return;
  }
  if (!controls.has(g)) setOrder(g, 'hold');
  const {dx, dy, yaw} = input;
  if (Number.isFinite(yaw)) g.yaw = yaw;
  const norm = Math.max(1, Math.hypot(dx, dy));
  controls.set(g, {sprint: input.sprint===true, dx: Number.isFinite(norm) ? dx / norm : 0, dy: Number.isFinite(norm) ? dy / norm : 0, yaw: g.yaw});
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

export function inspiredBy(g:General,c:Company,radius:number) {
  return radius>0 && g.hp>0 && c.hp>0 && c.owner===g.owner &&
    distance(c,g)<=radius;
}
function inspire(s: State, g: General, morale: number, cohesion: number, radius:number=GENERAL.rallyRadius) {
  for (const c of s.companies) {
    if (!inspiredBy(g,c,radius)) continue;
    // The normal nerve update handles a rally, including the order to resume.
    if (c.mor !== undefined) c.mor = Math.min(100, c.mor + morale);
    if (c.cohesion !== undefined) c.cohesion = Math.min(100, c.cohesion + cohesion);
  }
}
export function rallyTrainingEarned(s: State): boolean {
  const camps = s.kingdoms[0].stats.camps ?? 0;
  return Number.isSafeInteger(camps) && camps > 0;
}

export function trainRally(s: State, choice: string): string {
  const why = unavailable(s, 0);
  if (why) return why;
  if (!rallyTrainingEarned(s)) return 'Clear a bandit camp to earn Rally training.';
  if (choice !== 'courage' && choice !== 'discipline') return 'Choose Courage or Discipline.';
  const g = generals(s)[0];
  if (Math.max(g.readyAt, g.rallyUntil) > s.time + EPS) return 'Change training when Rally is ready.';
  g.rallyTraining = choice;
  return '';
}

export function rallyGeneral(s: State, owner: number): string {
  const why = unavailable(s, owner);
  if (why) return why;
  const g = generals(s)[owner];
  if (g.readyAt > s.time + EPS) return `Rally ready in ${Math.ceil(g.readyAt - s.time)}s`;
  g.rallyUntil = s.time + GENERAL.rallyDuration;
  g.readyAt = s.time + rallyDelay(s,g,GENERAL.rallyCooldown);
  const training = owner === 0 && rallyTrainingEarned(s) ? g.rallyTraining : undefined;
  inspire(s, g, 30 + (book(s,g)?.marshal ? 5 : 0) + (training === 'courage' ? GENERAL.rallyBonus : 0),
    20 + (hasTrait(s,g,'orator')?5:0) + (training === 'discipline' ? GENERAL.rallyBonus : 0));
  if(!s.multiplayer&&owner===0&&s.companies.filter(c=>inspiredBy(g,c,GENERAL.rallyRadius)).length>=2&&earnTrait(s,g,'orator'))
    toast(s,0,'Orator earned. Future rallies restore 5 extra cohesion.','good',g.x,g.y);
  return '';
}

export function wound(s: State, g: General, damage: number) {
  g.hp = Math.max(0, g.hp - damage);
  g.hurtAt = s.time;
  if (g.hp > 0) return;
  if (!s.multiplayer && g.owner > 0 && s.war[0]?.[g.owner]) s.kingdoms[0].stats.felled = (s.kingdoms[0].stats.felled ?? 0) + 1;
  controls.delete(g);
  if (incoming(s,g.owner)?.hero===g) endDuel(s,g.owner);
  releaseGuard(s, g);
  setOrder(g, 'hold');
  g.rallyUntil = 0;
  g.downUntil = s.time + GENERAL.recovery;
  const k = s.kingdoms[g.owner];
  toast(s, g.owner, `${generalName(s, g.owner)} fell back to the keep. Recovering for ${GENERAL.recovery}s.`, 'warn', k.hx, k.hy);
  Object.assign(g, gate(s, k));
}

// Both movement and close combat need an open corner. A target standing
// on a wall is still reachable and receives the usual wall protection.
function openSegment(s:State,owner:number,x:number,y:number,a:number,b:number){
  return canStep(s,x,y,a,b) && (x===a || y===b ||
    !blocked(s,owner,s.bAt[y*s.w+a]) || !blocked(s,owner,s.bAt[b*s.w+x]));
}
type Foe = General | Company;
// A camp stores a tile, while movement, reach, aiming and effects use world positions.
export const campTarget = (camp: Camp) => ({x: camp.x + .5, y: camp.y + .5, camp});
export type StrikeTarget = Foe | ReturnType<typeof campTarget>;
export function inReach(s: State, g: General, foe: StrikeTarget, reach:number=GENERAL.strikeRange) {
  if ('owner' in foe) {
    if (foe.hp <= 0 || !hostile(s, g.owner, foe.owner)) return false;
  } else {
    const {camp} = foe;
    if (camp.kind !== 'camp' || camp.hp <= 0 || !s.camps?.includes(camp) || blocked(s, g.owner, s.bAt[tile(s, foe)])) return false;
  }
  if (distance(g, foe) > reach + EPS) return false;
  return meleeLane(s,g,foe);
}

/** A short diagonal cannot bypass an impassable corner. Apply the same
 * terrain test to a general and a company, including at the instant of contact. */
export function meleeLane(s:State,g:Pick<General,'owner'|'x'|'y'>,foe:{x:number;y:number}) {
  const x=Math.floor(g.x),y=Math.floor(g.y),a=Math.floor(foe.x),b=Math.floor(foe.y);
  if(Math.abs(x-a)<=1&&Math.abs(y-b)<=1)return openSegment(s,g.owner,x,y,a,b);
  // Opposite edges of a single intervening cell can still be within
  // reach. Check each half for impassable ground along the segment.
  const m=Math.floor((g.x+foe.x)/2),n=Math.floor((g.y+foe.y)/2);
  return !blocked(s,g.owner,s.bAt[n*s.w+m]) && openSegment(s,g.owner,x,y,m,n) && openSegment(s,g.owner,m,n,a,b);
}
export function strike(s: State, g: General, foe: StrikeTarget, power=1, shot?:Flight) {
  // A direct attack committed its cooldown on input, even if it misses.
  const d=duel(s,g.owner);
  g.strikeAt = d?.hero===g ? d.ready : s.time + GENERAL.strikeCooldown;
  power*=strikeFactor(s,g,!('owner' in foe));
  if (!('owner' in foe)) {
    hurtCamp(s, foe.camp, GENERAL.campDamage * power, g.owner, 'general');
    if(foe.camp.hp<=0&&earnTrait(s,g,'hunter'))
      toast(s,0,'Camp breaker earned. +20% damage against camps.','good',g.x,g.y);
    return;
  }
  if ('downUntil' in foe) {
    const d=duel(s,foe.owner), damage=GENERAL.strikeDamage*1.5*power;
    const taken=d?.hero===foe?d.receive(s.time,shot??g,damage):damage;
    if(taken>0&&foe.hp>0){
      wound(s,foe,taken);
      if(foe.hp<=0)recordWin(s,g.owner,undefined,'general','general',foe.owner);
    }
    return;
  }
  const k = s.kingdoms[foe.owner];
  if(shot){
    if(s.terrain[tile(s,foe)]===T.FOREST)power*=TACT.forestCover;
    if(walled(s,foe))power*=TACT.wallArrows;
  }
  const damage = GENERAL.strikeDamage * power * armsMail(k ?? null) * (walled(s, foe) ? TACT.wallTaken : 1);
  hurtCompany(s, foe, damage, g.owner, 'general');
  foe.hitAt=s.time;
  if (k) k.alarm = { x: g.x, y: g.y, t: s.time };
}

/** The first-person readiness cue and the action share the same forward arc. */
export function strikeTarget(s: State, g: General, manual=true): StrikeTarget | undefined {
  const id=manual&&duel(s,g.owner)?.hero.owner===g.owner?weapon(g):'sword';
  const {reach,ranged}=weapons[id];
  if(ranged){
    const foe=traceShot(s,g.owner,{x:g.x,y:g.y,yaw:g.yaw,reach});
    // The longbow can outrange its wielder's sight. The reticle must
    // never reveal a hidden target without a friendly spotter.
    if(foe&&seesTile(s,g.owner,Math.floor(foe.x),Math.floor(foe.y)))return foe;
    return;
  }
  let target: StrikeTarget | undefined, best = Infinity;
  const consider = (foe: StrikeTarget) => {
    if (!inReach(s, g, foe, reach)) return;
    const d = distance(g, foe);
    const aim = (foe.x - g.x) * Math.sin(g.yaw) - (foe.y - g.y) * Math.cos(g.yaw);
    if (aim + EPS < (id==='spear' ? .86 : .5) * d) return;
    const score = d + .6 * (d - aim);
    if (score < best) { best = score; target = foe; }
  };
  const fixed=locked(s,g);
  if(fixed){consider(fixed);return target}
  // A guard in the forward arc takes priority over the camp underneath it.
  for (const foe of [...s.companies, ...generals(s)]) {
    if (foe.owner < 0 || s.kingdoms[foe.owner].alive) consider(foe);
  }
  if (!target) for (const camp of s.camps ?? []) consider(campTarget(camp));
  return target;
}

/** The player can commit to a swing, but may only connect in the same
 * forward arc shown by the reticle. Resolve exactly once per stroke. */
export function directContact(s:State,g:General,power:number):Contact|undefined {
  if (!isGeneralControlled(g) || unavailable(s,g.owner)) return;
  if(weapons[weapon(g)].ranged)return;
  const foe=strikeTarget(s,g);
  return foe && contact(s,g,foe,power);
}

/** null keeps the projectile alive. An undefined result ends a missed shot. */
export function shotContact(s:State,g:General,shot:Flight,now:number):Contact|null|undefined {
  if(!isGeneralControlled(g)||unavailable(s,g.owner))return;
  const to=Math.min(shot.reach,(now-shot.started)*shot.speed);
  if(to<=shot.travelled)return null;
  const foe=traceShot(s,g.owner,shot,shot.travelled,to);
  shot.travelled=to;
  if(foe)return contact(s,g,foe,shot.power,shot);
  if(foe===undefined&&to+EPS<shot.reach)return null;
}

function contact(s:State,g:General,foe:StrikeTarget,power:number,shot?:Flight):Contact {
  const {x,y}=foe;
  const victim='owner' in foe ? foe : foe.camp;
  const hp=victim.hp;
  const guard='downUntil' in foe ? duel(s,foe.owner) : undefined;
  const blocked='id' in foe ? walled(s,foe) :
    guard?.hero===foe && guard.shielded(s.time) && guard.faces(shot??g);
  strike(s,g,foe,power,shot);
  return {x,y,company:'id' in foe?foe.id:undefined,camp:'owner' in foe?undefined:foe.camp.id,
    damage:hp-Math.max(0,victim.hp),blocked,down:victim.hp<=0};
}

/** Empty swings cost nothing, and peace is never broken by a swing. */
export function strikeGeneral(s: State, owner: number): string {
  const why = unavailable(s, owner);
  if (why) return why;
  const g = generals(s)[owner];
  if (g.strikeAt > s.time + EPS) return 'Strike is recovering';
  const target = strikeTarget(s, g, false);
  if (!target) return 'Face a nearby enemy';
  strike(s, g, target);
  return '';
}

// Buildings are part of a town's streets. Use the same land and corner
// rules as companies. A foreign wall still has to be breached first.
export function blocked(s: State, owner: number, id: number) {
  const b = id ? getB(s, id) : undefined;
  return b?.type === 'wall' && b.owner !== owner;
}
function passable(s: State, g: General, x: number, y: number) {
  const tx = Math.floor(x), ty = Math.floor(y);
  const ox=Math.floor(g.x),oy=Math.floor(g.y);
  return openSegment(s,g.owner,ox,oy,tx,ty) && !blocked(s,g.owner,s.bAt[ty*s.w+tx]);
}
function steer(s: State, g: General, c: Control) {
  const step=burst(s,g);
  if(step)c={...step,yaw:c.yaw};
  if (!c.dx && !c.dy) return;
  const d=duel(s,g.owner);
  const sprint=c.sprint && !d?.attacking(s.time) && !d?.shielded(s.time);
  const distance=DT*(step?2.7:GENERAL.speed*(sprint?1.4:1));
  const steps=Math.ceil(distance/.08),stride=distance/steps;
  for (let i = 0; i < steps; i++) {
    const x = g.x + stride * c.dx, y = g.y + stride * c.dy;
    if (passable(s, g, x, y)) advanceLand(s, g, x, y, Math.hypot(c.dx,c.dy)*stride);
    else if (x !== g.x && passable(s, g, x, g.y)) advanceLand(s, g, x, g.y, Math.abs(c.dx)*stride);
    else if (y !== g.y && passable(s, g, g.x, y)) advanceLand(s, g, g.x, y, Math.abs(c.dy)*stride);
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
      (next !== undefined && (blocked(s, g.owner, s.bAt[next]) || !canStep(s, x, y, next % s.w, Math.floor(next / s.w))))) {
    g.path = landPath(s, x, y, tx, ty, 'militia', true, id => blocked(s,g.owner,id) ? Infinity : 0);
    g.destination = dest;
    g.repath = s.time + 2;
  }
  const i = g.path[0];
  if (i === undefined) return false;
  const px = i % s.w + .5, py = Math.floor(i / s.w) + .5;
  g.yaw = Math.atan2(px-g.x, g.y-py);
  advanceLand(s, g, px, py, DT * GENERAL.speed);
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
    const onPatrol = !ai && guide && (guide.order.kind === 'patrol' || !!guide.order.trip) && guide.hp > 0 && guide.route === undefined;
    if (!guide || (!onPatrol && s.tick % 5 === k.id % 5)) guide = chooseGuide(s, g, ai);
    if (guide) {
      g.order = 'follow';
      g.guide = guide.id;
      if (distance(g, guide) > 1.15) march(s, g, guide);
    } else if (g.order === 'follow') setOrder(g, ai && !nearHome ? 'recall' : 'hold');
  }

  if (ai && g.readyAt <= s.time && s.companies.some(c => c.owner === g.owner && distance(g, c) <= GENERAL.rallyRadius &&
      ((c.mor ?? 100) < 77 || (c.cohesion ?? 100) < 68))) rallyGeneral(s, k.id);

  // A free general can challenge only one controlled opponent at a time.
  for(let owner=0;owner<(s.multiplayer?s.kingdoms.length:1);owner++){
    const d=incoming(s,owner);
    if(!d || d.hero===g || (!d.active && !d.rivals.has(g)) || !inReach(s,g,d.hero))continue;
    g.yaw=Math.atan2(d.hero.x-g.x,g.y-d.hero.y);
    if(d.challenge(s.time,g))strike(s,g,d.hero);
    return;
  }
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
  const session=incoming(s,g.owner), threats=session?.hero===g?session:undefined;
  const cover = s.terrain[tile(s, g)] === T.FOREST;
  for (const c of s.companies) {
    // A deliberate strike owns a full attack cycle. Paying automatic
    // pressure on the same ticks would double the hit before it lands.
    if(c.order.tt==='general'||c.swing?.target.kind==='general')continue;
    if ((c.tut && c.awaitingOrder && s.tut>=0) || !hostile(s, g.owner, c.owner) || c.route !== undefined || c.hp <= 0 ||
        (c.owner >= 0 && c.stance === 2 && c.order.kind !== 'attack')) continue;
    if (Math.abs(c.x - g.x) > 6 || Math.abs(c.y - g.y) > 6) continue;
    const ranged = U[c.type].range > 1.5;
    if (ranged ? distance(g, c) > rangeOf(s, c) : !inReach(s, g, c)) continue;
    const dps=(c.tut ? 2 : U[c.type].atk) * COMBAT.dmg * (cover && ranged ? TACT.forestCover : 1);
    damage += threats ? threats.approach(s.time,c,dps) : dps*DT;
  }
  for (const b of s.buildings) {
    if ((b.type !== 'tower' && b.type !== 'keep') || !hostile(s, g.owner, b.owner) || !isDone(b)) continue;
    const keep = b.type === 'keep';
    if (Math.hypot(b.x + .5 - g.x, b.y + .5 - g.y) <= (keep ? 3.3 : 3.6)) {
      const amount=(keep ? 6 : 4) * fireMul(s.kingdoms[b.owner]) * DT;
      damage += threats?.active?.receive(s.time,{x:b.x+.5,y:b.y+.5},amount,true) ?? amount;
    }
  }
  if (damage > 0) wound(s, g, damage);
  else if (g.hp < g.maxHp && s.time - g.hurtAt > 5) {
    const safe = distance(g, home(s.kingdoms[g.owner])) < 3.2;
    g.hp = Math.min(g.maxHp, g.hp + ((safe ? 5 : .5)+(book(s,g)?.retinue===currentOfficer(g)?1:0)) * DT);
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
    // Only recover invalid ground. A building underfoot must never teleport a leader.
    if (!walkable(s, g.x, g.y)) {
      const x = Math.floor(g.x), y = Math.floor(g.y);
      const sites = formationSlots(s, x, y, 12, true);
      const spot = sites.find(([a, b]) => canStep(s, x, y, a, b)) ??
        sites.find(([a, b]) => landPath(s, x, y, a, b, 'militia', false, () => 0).length);
      if (spot) { g.x = spot[0] + .5; g.y = spot[1] + .5; g.repath = 0; }
    }
    const control = controls.get(g);
    if (control) steer(s, g, control);
    else if (g.field) tickFieldOrder(s,g);
    else lead(s, g, k);
    const bonus = officerBonus(s, g.owner);
    if (bonus.radius) inspire(s, g, bonus.morale*DT, bonus.cohesion*DT, bonus.radius);
    if (g.guards.length && s.tick % 3 === 0) escort(s, g);
    if (g.rallyUntil > s.time + EPS) inspire(s, g, 2 * DT, 1.5 * DT);
    pressure(s, g);
  }
  // Rival generals may act after the player's turn in this tick.
  expireThreats(s);
}
