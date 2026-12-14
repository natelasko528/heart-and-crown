import { companiesOf, hostile, toast, type Company, type CombatEvent, type State } from './sim/sim';

type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export interface Battle extends Point {
  mine: Company[];
  foes: Company[];
  key: number;
  fortFire: boolean;
  health: number;
  lost: number;
}

/** Local companies and the health of the survivors, shared by both maps and the banner. */
export function fieldBattles(s: State): Battle[] {
  const ours = companiesOf(s, 0);
  const groups: Battle[] = [];
  for (const c of ours) {
    if (s.time - c.fight >= 3) continue;
    let b = groups.find(g => distance(g, c) < 4.5);
    if (!b) {
      b = { x: c.x, y: c.y, mine: [], foes: [], key: 0, fortFire: false, health: 0, lost: 0 };
      groups.push(b);
    }
    b.mine.push(c);
    b.x += (c.x - b.x) / b.mine.length;
    b.y += (c.y - b.y) / b.mine.length;
  }
  // A company between fights can belong to only one of them.
  for (const c of ours) {
    if (s.time - c.fight < 3 || c.type === 'siege') continue;
    nearest(groups, c, 3.5)?.mine.push(c);
  }
  for (const b of groups) {
    b.foes = s.companies.filter(e => hostile(s, 0, e.owner) && distance(e, b) < 5);
    b.fortFire = b.mine.some(c => c.fortHit !== undefined && s.time - c.fortHit < 3);
    const hp = b.mine.reduce((sum, c) => sum + c.hp, 0);
    const capacity = b.mine.reduce((sum, c) => sum + c.maxHp, 0);
    b.health = Math.max(1, Math.round(100 * hp / capacity));
    b.key = Math.round(b.x / 6) * 100 + Math.round(b.y / 6);
  }
  return groups.filter(b => b.foes.length || b.fortFire);
}

function nearest<T extends Point>(groups: T[], point: Point, radius: number) {
  let best: T | undefined;
  for (const candidate of groups) {
    const d = distance(candidate, point);
    if (d < radius) { best = candidate; radius = d; }
  }
  return best;
}

interface Fight extends Point {
  mine: Set<number>;
  foes: Set<number>;
  lost: number;
  defeated: number;
  seen: number;
  enemyBreak?: boolean;
  withdrawal?: boolean;
  routed?: boolean;
  outnumbered?: boolean;
  exposed?: boolean;
  fortFire: boolean;
}
const histories = new WeakMap<State, { fights: Fight[]; read: WeakSet<CombatEvent> }>();

/** Read each casualty once, even if a company joined and fell between frames.
 * The roster alone cannot distinguish a casualty from a retreat or embarkation. */
export function reportFights(s: State, battles: Battle[]) {
  let history = histories.get(s);
  if (!history) {
    // A restored save may contain the previous session's tactical events.
    const old = s.cev?.filter(e => e.t < s.time - 3);
    history = { fights: [], read: new WeakSet(old) };
    histories.set(s, history);
  }
  const { fights, read } = history;
  const active = new Map<Fight, Battle[]>();
  for (const b of battles) {
    // A chase can cross two local banners. Preserve one history until
    // the last participant disengages, even as the banners split apart.
    const shared = fights.filter(f => b.mine.some(c => f.mine.has(c.id)) || b.foes.some(c => f.foes.has(c.id)));
    let m = shared.shift() ?? nearest(fights.filter(f => !active.has(f)), b, 4.5);
    if (!m) {
      m = { x: b.x, y: b.y, mine: new Set(), foes: new Set(), lost: 0, defeated: 0, seen: s.time, fortFire: false };
      fights.push(m);
    }
    const banners = active.get(m) ?? [];
    for (const other of shared) {
      for(const id of other.mine)m.mine.add(id);
      for(const id of other.foes)m.foes.add(id);
      m.lost+=other.lost;
      m.defeated+=other.defeated;
      m.fortFire ||= other.fortFire;
      m.enemyBreak ||= other.enemyBreak;
      m.withdrawal ||= other.withdrawal;
      m.routed ||= other.routed;
      m.exposed ||= other.exposed;
      m.outnumbered ||= other.outnumbered;
      banners.push(...(active.get(other) ?? []));
      active.delete(other);
      fights.splice(fights.indexOf(other), 1);
    }
    m.x = b.x; m.y = b.y; m.seen = s.time; m.fortFire ||= b.fortFire;
    m.enemyBreak ||= b.foes.some(c=>c.route!==undefined);
    m.withdrawal ||= b.mine.some(c=>c.order.kind==='recall' || c.route!==undefined);
    m.routed ||= b.mine.some(c=>c.route!==undefined);
    m.outnumbered ||= b.foes.length > b.mine.length;
    m.exposed ||= b.mine.every(c=>c.type==='archers'||c.type==='siege') &&
      b.foes.some(e=>e.type==='knights' && b.mine.some(c=>distance(c,e)<1.5));
    for (const c of b.mine) m.mine.add(c.id);
    for (const c of b.foes) m.foes.add(c.id);
    banners.push(b);
    active.set(m, banners);
  }
  for (const e of s.cev ?? []) {
    if (e.k !== 'kill' || e.id === undefined || (e.o !== 0 && e.by !== 0) || read.has(e)) continue;
    read.add(e);
    const id = e.id;
    const m = fights.find(f => f.mine.has(id) || f.foes.has(id)) ?? nearest(fights, e, 6);
    if (!m) continue;
    if (e.o === 0) { m.mine.add(id); m.lost++; }
    else { m.foes.add(id); m.defeated++; }
    m.seen = Math.max(m.seen, e.t);
  }
  for (let i = fights.length - 1; i >= 0; i--) {
    const m = fights[i], b = active.get(m);
    if (b) { for(const banner of b)banner.lost=m.lost; continue; }
    const wiped = m.lost === m.mine.size;
    // Pausing shouldn't end the engagement. Allow a brief lull in game time.
    if (!wiped && s.time - m.seen < 6) continue;
    // A fleeing company can stay out of reach long after the last hit.
    // Leave its recap open while a nearby opponent is in active pursuit.
    if(!wiped && s.companies.some(foe=>{
      if(!m.foes.has(foe.id) || foe.route!==undefined || !hostile(s,0,foe.owner))return false;
      const target=foe.order.kind==='attack'&&foe.order.tt==='c'?foe.order.id:foe.tgt;
      return target!==undefined && m.mine.has(target) &&
        s.companies.some(c=>c.id===target && distance(c,foe)<6);
    }))continue;
    fights.splice(i, 1);
    const retreat = m.withdrawal || s.companies.some(c=>m.mine.has(c.id) && (c.order.kind==='recall'||c.route!==undefined));
    if (!m.lost && !m.defeated) {
      const displaced=m.enemyBreak || s.companies.some(c=>m.foes.has(c.id)&&c.route!==undefined);
      if (displaced && !retreat) toast(s,0,'Enemy line broke. No companies lost. They can regroup.','good',Math.floor(m.x),Math.floor(m.y));
      else if (retreat) toast(s,0,'Withdrawal. No companies lost. Regroup near your keep to heal.','info',Math.floor(m.x),Math.floor(m.y));
      continue;
    }
    const won = !wiped && !m.fortFire && m.defeated === m.foes.size &&
      s.companies.some(c => m.mine.has(c.id) && c.route === undefined && distance(c, m) < 8);
    const outcome = wiped ? 'Defeat' : won ? 'Victory' : 'Battle ended';
    const losses = `You lost ${m.lost} ${m.lost === 1 ? 'company' : 'companies'}. They lost ${m.defeated}.`;
    const note = m.fortFire ? ' Your companies took fire from fortifications.'
      : m.exposed ? ' Knights reached your unguarded back line.'
      : m.outnumbered ? ' Your side was outnumbered.'
      : m.routed ? ' Your line broke. Rally near the keep.' : '';
    toast(s, 0, `${outcome}. ${losses}${note}`, wiped ? 'bad' : won ? 'good' : 'info', Math.floor(m.x), Math.floor(m.y));
  }
}
