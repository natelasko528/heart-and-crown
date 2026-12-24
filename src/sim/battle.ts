// Attack schedules are part of a saved realm. Impact effects are transient,
// keyed by realm so replaying or loading a save never replays old effects.
import { CADENCE, DT, FORMATION, T, type UType } from './data';
import type { Building, Camp, Company, State } from './sim';
import type { General } from './generals';
import { honorVeteran } from './honors';
import { earn, fatigue, SHOTS } from './readiness';
import type { Ship } from './navy';

type Source = Company | Building;
type Target = Company | Building | Camp | Ship | General;
type SourceType = UType | 'keep' | 'tower';
export type BattleTarget = Readonly<{
  id: number; kind: 'company' | 'building' | 'camp' | 'ship' | 'general'; owner: number; x: number; y: number;
}>;
export interface Attack {
  started: number; impact: number; ready: number;
  target: BattleTarget; resolved?: boolean;
}
export type BattleState = Readonly<{
  phase: 'idle' | 'windup' | 'strike' | 'recovery'; progress: number;
  started: number; impact: number; ready: number; target?: BattleTarget;
  cohesion: number; braced: boolean; supported: boolean;
}>;
export type BattleHit = Readonly<{
  id: number; t: number; source: number; owner: number; type: SourceType | 'cutter';
  x: number; y: number; target: number; targetOwner: number; kind: BattleTarget['kind'];
  tx: number; ty: number; damage: number; result: 'hit' | 'block' | 'miss' | 'kill';
}>;

const EPS = 1e-7;
const journal = new WeakMap<State, { serial: number; hits: BattleHit[] }>();
const empty: readonly BattleHit[] = [];
export function battleEvents(s: State): readonly BattleHit[] {
  const hits = journal.get(s)?.hits;
  if (!hits?.length || hits[hits.length - 1].t < s.time - 2) return empty;
  return hits[0].t >= s.time - 2 ? hits : hits.filter(e => e.t >= s.time - 2);
}
function sourceType(c: Source): SourceType {
  if ('order' in c) return c.type;
  if (c.type === 'keep' || c.type === 'tower') return c.type;
  throw new Error('Only a company or fort can attack');
}
function lock(t: Target): BattleTarget {
  if ('downUntil' in t) return {id:t.owner,kind:'general',owner:t.owner,x:t.x,y:t.y};
  if ('order' in t) return {id: t.id, kind: 'home' in t ? 'ship' : 'company', owner: t.owner, x: t.x, y: t.y};
  return {id: t.id, kind: 'owner' in t ? 'building' : 'camp', owner: 'owner' in t ? t.owner : -1,
    x: t.x + .5, y: t.y + .5};
}
export function recordHit(s: State, c: Source | Ship, t: Target, before: number, result: BattleHit['result']) {
  if (!s.multiplayer && !('home' in c)) {
    const troop='order' in c?c:c.garrison;
    if(troop&&troop.owner>=0){
      earn(troop,before-Math.max(0,t.hp));
      if(!troop.honors?.name)honorVeteran(s,troop);
      fatigue(troop,2.5);
      if(troop.type==='siege')troop.ammo=Math.max(0,(troop.ammo??SHOTS)-1);
    }
  }
  if (s.headless) return;
  let events = journal.get(s);
  if (!events) journal.set(s, events = {serial: 0, hits: []});
  const to = lock(t), offset = 'order' in c ? 0 : .5;
  const { hits } = events;
  while (hits.length && (hits.length >= 192 || hits[0].t < s.time - 2)) hits.shift();
  hits.push({ id: ++events.serial, t: s.time, source: c.id, owner: c.owner, type: 'home' in c ? 'cutter' : sourceType(c),
    x: c.x + offset, y: c.y + offset, target: to.id, targetOwner: to.owner, kind: to.kind, tx: to.x, ty: to.y,
    damage: Math.max(0, before - Math.max(0, t.hp)), result: t.hp <= 0 ? 'kill' : result });
}

export function beginAttack(s: State, c: Source, t: Target) {
  if (c.swing && s.time + EPS < c.swing.ready) return;
  if(!s.multiplayer&&'order' in c&&c.type==='siege'&&c.ammo===0)return;
  const cadence = CADENCE[sourceType(c)];
  if ('order' in c) c.fight = s.time;
  c.swing = {started: s.time, impact: s.time + cadence.windup * DT, ready: s.time + cadence.cycle * DT, target: lock(t)};
}
export function cancelWindup(c: Source) {
  // Retasking never skips the cooldown of an attack that already landed.
  if (c.swing && !c.swing.resolved) c.swing = undefined;
}
export function attackDue(s: State, a: Attack) { return s.time + EPS >= a.impact; }
export function expireAttack(s: State, c: Source) {
  if (c.swing && s.time + EPS >= c.swing.ready) c.swing = undefined;
}

function atPost(c: Company) {
  return c.route === undefined && c.type === 'militia' &&
    (c.order.kind === 'hold' || c.order.kind === 'guard') &&
    Math.hypot(c.x - c.order.tx - .5, c.y - c.order.ty - .5) <= (c.returnedFrom===undefined?.75:.3);
}
export function posted(c: Company) {
  return atPost(c) && (c.stance === 1 || (c.stance === undefined && c.braceAt !== undefined));
}
function preparing(s: State, c: Company) {
  if (!atPost(c)) return false;
  if (c.stance !== undefined) return c.stance === 1;
  // A rival garrison can hold a threatened post on Knight and King. It
  // observes the same delay and terrain limits and never changes player orders.
  return c.owner >= 0 && !s.kingdoms[c.owner].human && s.difficulty > 0 &&
    s.companies.some(e => e.type === 'knights' && e.owner >= 0 && e.route === undefined &&
      s.war[c.owner][e.owner] && Math.hypot(e.x - c.x, e.y - c.y) < 4.5);
}
export function braced(s: State, c: Company) {
  return c.braceAt !== undefined && s.time + EPS >= c.braceAt && posted(c) &&
    (c.cohesion ?? 100) >= FORMATION.braceMin && s.terrain[Math.floor(c.y) * s.w + Math.floor(c.x)] !== T.FORD;
}
/** Called once before any company acts. Everyone gets the same snapshot of nearby support. */
export function formations(s: State) {
  for (const c of s.companies) {
    const t = s.terrain[Math.floor(c.y) * s.w + Math.floor(c.x)];
    c.supported = c.route === undefined && s.companies.some(e => e.owner === c.owner && Math.abs(e.x - c.x) <= FORMATION.support &&
      e !== c && e.route === undefined && e.hp > 0 &&
      (e.x - c.x) ** 2 + (e.y - c.y) ** 2 <= FORMATION.support ** 2);
    // The current step is the first elapsed interval since the order.
    if (preparing(s, c) && t !== T.FORD && (c.cohesion ?? 100) >= FORMATION.braceMin)
      c.braceAt ??= s.time - DT + FORMATION.brace;
    else c.braceAt = undefined;
    if (c.cohesion === undefined) continue;
    const regain = s.time - c.fight > 3 ? FORMATION.restRegen : c.supported ? FORMATION.supportRegen : 0;
    c.cohesion = Math.min(100, c.cohesion + regain * DT);
    if (c.cohesion === 100) c.cohesion = undefined;
  }
}
export function strengthFactor(c: Company) {
  return 1 - FORMATION.maxPenalty * (1 - (c.cohesion ?? 100) / 100);
}
export function disrupt(c: Company, amount: number) {
  if (c.tut) return;
  c.cohesion = Math.max(0, (c.cohesion ?? 100) - amount * (c.supported ? FORMATION.supportLoss : 1));
  if (c.cohesion < FORMATION.braceMin) c.braceAt = undefined;
}

/** now may interpolate within the current tick for animation only. A strike
 * begins at simulation resolution, never because the renderer ran ahead. */
export function battleState(s: State, c: Source, now = s.time): BattleState {
  const a = c.swing, company = 'order' in c;
  const formation = {cohesion: company ? c.cohesion ?? 100 : 100,
    braced: company && braced(s, c), supported: company && !!c.supported};
  if (!a || now + EPS >= a.ready) return {...formation, phase: 'idle', progress: 0, started: 0, impact: 0, ready: 0};
  const phase = !a.resolved ? 'windup' : now + EPS < a.impact + DT ? 'strike' : 'recovery';
  const start = phase === 'windup' ? a.started : phase === 'strike' ? a.impact : a.impact + DT;
  const end = phase === 'windup' ? a.impact : phase === 'strike' ? a.impact + DT : a.ready;
  return {...formation, phase, progress: Math.min(1, Math.max(0, (now - start) / (end - start))),
    target: a.target, started: a.started, impact: a.impact, ready: a.ready};
}
