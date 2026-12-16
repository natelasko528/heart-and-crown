// The roads' mid-game projects: one active, map-based thing per road, contested by the rivals, so minutes 14-24 are not only
// "pick the next study, answer a card". They appear once the player has chosen a road (or at 13:00 at the latest; in headless
// games at 13:00) and stay to the end.
//   Book:  three lost manuscripts in the wilds, each guarded by brigands. A company that stands on one (its guards dead) recovers
//          it: learning +5% each (+10% on the Road of the Book).
//   Spire: the marble hill between you and a rival. Whoever has the clearly stronger companies standing on it for 15 s takes it;
//          its holder gets marble (+25 stone a minute, the cathedral's masons 30% faster). Realms at peace contest it by numbers.
//   Sword: two to four border holds (old forts), garrisoned by brigands. Taken the same way. Each held: vision, a place where your
//          companies heal, +20 prestige, and your troops hit rival keeps 15% harder (at most two).
// Runs once a second for every game (see setProjectHook in sim.ts). Rivals use them too (aiProjects, below).
import { State, Kingdom, Project, Company, rnd, toast, chronicle, findPath, setProjectHook, orderCompany, companiesOf, reveal, fmtTime } from './sim';
import { T, U } from './data';

export const PROJ_START = 780, PROJ_EARLY = 600; // seconds: at the latest / at the earliest
export const ZONE = 1.8, CAP_SECS = 15, LEAD = 1.5; // capture zone radius (tiles), seconds to take it, strength lead needed
export const PROJ_ROAD: Record<Project['kind'], string> = { manuscript: 'learning', marble: 'cathedral', hold: 'conquest' };
export const PROJ_NAME: Record<string, string> = { learning: 'Lost manuscripts', cathedral: 'The marble hill', conquest: 'Border holds' };
export const PROJ_WHY: Record<string, string> = {
  learning: 'Three lost manuscripts lie in the wilds, each guarded by brigands. Kill the guards and stand a company on one to carry it home: +10% learning each on the Road of the Book. Rival scouts race you for them.',
  cathedral: 'Whoever holds the marble hill has marble: +25 stone a minute and cathedral masons 30% faster. Stand more companies on it than anyone else for 15 seconds to take it; rivals send men to take it back.',
  conquest: 'Old border forts, held by brigands. Kill them and stand on the fort for 15 seconds: each fort you hold gives sight, heals your companies, +20 prestige, and your troops hit rival keeps 15% harder (two at most).',
};
const rd = (k: Kingdom) => (k.human ? (k.road ?? '') : k.ai.aim);
const power = (c: Company) => c.hp * U[c.type].atk / 100 + (c.type === 'siege' ? 0.5 : 0);
const inZone = (p: Project, c: Company, r = ZONE) => Math.hypot(c.x - p.x - 0.5, c.y - p.y - 0.5) <= r;
const guards = (s: State, p: Project) => s.companies.filter(c => c.owner < 0 && c.proj === p.id);
export const projectsFor = (s: State, road: string) => (s.proj ?? []).filter(p => PROJ_ROAD[p.kind] === road);

// ---- where they go
function walkable(s: State, x: number, y: number) { const t = s.terrain[y * s.w + x]; return t !== T.WATER && !s.bAt[y * s.w + x] && !(s.camps ?? []).some(c => c.x === x && c.y === y) && !(s.sites ?? []).some(v => v.x === x && v.y === y); }
function pick(s: State, ok: (x: number, y: number) => boolean, score: (x: number, y: number) => number): [number, number] | null {
  let best: [number, number] | null = null, bs = -1e9; const h = s.kingdoms[0];
  for (let y = 2; y < s.h - 2; y++) for (let x = 2; x < s.w - 2; x++) { if (!walkable(s, x, y) || !ok(x, y)) continue; const sc = score(x, y) + rnd(s) * 2; if (sc > bs && findPath(s, 0, h.hx, h.hy + 1, x, y).length) { bs = sc; best = [x, y]; } }
  return best;
}
const keepDists = (s: State, x: number, y: number) => s.kingdoms.filter(k => k.alive).map(k => Math.hypot(k.hx - x, k.hy - y)).sort((a, b) => a - b);
let campGap = 5.5; // relaxed with the other limits on a crowded map
const farFromOthers = (s: State, x: number, y: number, d: number) => !(s.proj ?? []).some(p => Math.hypot(p.x - x, p.y - y) < d * (campGap / 5.5)) && !(s.camps ?? []).some(c => Math.hypot(c.x - x, c.y - y) < campGap) /* not on a bandit camp's doorstep */ && !s.buildings.some(b => Math.abs(b.x - x) <= 2 && Math.abs(b.y - y) <= 2);
function spawnGuard(s: State, p: Project, type: 'brigands' | 'bandits') {
  const c: Company = { id: s.nextId++, owner: -1, type, x: p.x + 0.5 + (rnd(s) - 0.5) * 0.6, y: p.y + 0.6 + rnd(s) * 0.4, hp: U[type].hp, maxHp: U[type].hp, order: { kind: 'hold', tx: p.x, ty: p.y, k: -1 }, path: [], repath: 0, fight: 0, proj: p.id };
  s.companies.push(c);
}
/** Try each placement in turn, the strict ones first; the last ones also stand closer to bandit camps and to each other. */
function relaxed(...tries: (() => [number, number] | null)[]): [number, number] | null { let r: [number, number] | null = null; for (let i = 0; i < tries.length && !r; i++) { campGap = i === 0 ? 5.5 : i === 1 ? 4 : 3; r = tries[i](); } campGap = 5.5; return r; }
function spawn(s: State) {
  const P: Project[] = s.proj = []; const holds = s.size === 'grand' ? 4 : s.size === 'large' ? 3 : 2;
  const add = (kind: Project['kind'], name: string, at: [number, number] | null) => { if (!at) return null; const p: Project = { id: s.nextId++, kind, x: at[0], y: at[1], name, owner: -1 }; P.push(p); return p; };
  // three manuscripts out in the wilds, away from every keep and from each other
  for (const name of ['The Herbal of Saint Gall', 'The Book of Hours', 'The Lost Euclid']) { const ok = (m: number) => (x: number, y: number) => keepDists(s, x, y)[0] >= m && farFromOthers(s, x, y, 7) && (s.terrain[y * s.w + x] === T.GRASS || s.terrain[y * s.w + x] === T.FERTILE); // guards stay out of a keep's alarm range (9 tiles) when the map allows
    const p = add('manuscript', name, relaxed(() => pick(s, ok(9.5), (x, y) => -Math.abs(keepDists(s, x, y)[0] - 11)), () => pick(s, ok(7), (x, y) => keepDists(s, x, y)[0]), () => pick(s, ok(6), (x, y) => keepDists(s, x, y)[0])));
    if (p) { spawnGuard(s, p, 'brigands'); if (rnd(s) < 0.5) spawnGuard(s, p, 'brigands'); } }
  // the marble hill: a free hill about halfway between you (seat 0) and your nearest rival
  const h = s.kingdoms[0], o = s.kingdoms.filter(k => k.alive && k.id !== 0).sort((a, b) => Math.hypot(a.hx - h.hx, a.hy - h.hy) - Math.hypot(b.hx - h.hx, b.hy - h.hy))[0];
  if (o) { const ok = (x: number, y: number) => keepDists(s, x, y)[0] >= 5 && farFromOthers(s, x, y, 5); const sc = (x: number, y: number) => { const a = Math.hypot(x - h.hx, y - h.hy), b = Math.hypot(x - o.hx, y - o.hy); return -Math.abs(a - b) * 2 - (a + b) * 0.3; };
    add('marble', 'The marble hill', pick(s, (x, y) => s.terrain[y * s.w + x] === T.HILL && ok(x, y), sc) ?? pick(s, ok, sc)); }
  // border holds: between realms, garrisoned
  for (const name of ['Greystone Fort', 'Ravensward', 'The Old Watch', 'Cairn Pass'].slice(0, holds)) { const ok = (m: number) => (x: number, y: number) => keepDists(s, x, y)[0] >= m && farFromOthers(s, x, y, 7) && (s.terrain[y * s.w + x] === T.GRASS || s.terrain[y * s.w + x] === T.FERTILE); const sc = (x: number, y: number) => { const d = keepDists(s, x, y); return -(d.length > 1 ? d[1] - d[0] : 0) * 1.5; };
    const p = add('hold', name, relaxed(() => pick(s, ok(9.5), sc), () => pick(s, ok(7), sc), () => pick(s, ok(6), sc)));
    if (p) { spawnGuard(s, p, 'brigands'); spawnGuard(s, p, 'bandits'); } }
  // the human sees where they are
  if (!s.headless && h.human) { for (const p of P) for (let y = p.y - 1; y <= p.y + 1; y++) for (let x = p.x - 1; x <= p.x + 1; x++) if (x >= 0 && y >= 0 && x < s.w && y < s.h) s.explored[y * s.w + x] = 1;
    const road = h.road ?? ''; const mine = road ? projectsFor(s, road) : [];
    toast(s, 0, road ? `${PROJ_NAME[road]}: ${PROJ_WHY[road]}` : 'Three lost manuscripts, the marble hill and old border forts have been found in the valley. Each serves one road to victory; choose yours in the mission page.', 'warn', mine[0]?.x, mine[0]?.y, 'ev_ambition', road ? PROJ_NAME[road] : 'Prizes in the valley');
    chronicle(s, 'Prizes were found in the valley: lost manuscripts, a marble hill and old border forts.', 'note'); }
}

// ---- once a second: recover, capture, contest
function say(s: State, p: Project, text: string, kind = 'info') { if (!s.headless && s.explored[p.y * s.w + p.x]) toast(s, 0, text, kind, p.x, p.y); }
function step(s: State) {
  if (!s.proj) { const h = s.kingdoms[0]; const chose = !s.headless && h.human && !!h.road; if (s.time < (chose ? PROJ_EARLY : PROJ_START)) return; spawn(s); }
  for (const p of s.proj!) {
    const g = guards(s, p);
    if (p.kind === 'manuscript') {
      if (p.owner >= 0 || g.length) continue; const c = s.companies.find(c => c.owner >= 0 && inZone(p, c, 0.9)); if (!c) continue;
      p.owner = c.owner; const k = s.kingdoms[c.owner]; k.stats.proj = (k.stats.proj ?? 0) + 1;
      if (c.owner === 0) { toast(s, 0, `Your men carried home ${p.name}: learning +${rd(k) === 'learning' ? 10 : 5}%.`, 'good', p.x, p.y); chronicle(s, `You recovered ${p.name}.`, 'note'); }
      else toast(s, 0, `${k.name}'s scouts carried off ${p.name} before yours.`, rd(s.kingdoms[0]) === 'learning' ? 'warn' : 'info', p.x, p.y);
      continue;
    }
    // a capture zone: the clearly stronger side standing on it takes it after CAP_SECS; outlaws on it hold it for nobody
    const by: Record<number, number> = {}; for (const c of s.companies) if (c.owner >= 0 && inZone(p, c)) by[c.owner] = (by[c.owner] ?? 0) + power(c);
    const sides = Object.entries(by).map(([o, v]) => [+o, v] as [number, number]).sort((a, b) => b[1] - a[1]);
    const lead = g.some(c => inZone(p, c, ZONE + 0.5)) ? null : sides.length && (sides.length === 1 || sides[0][1] >= sides[1][1] * LEAD) ? sides[0][0] : null;
    const contested = sides.length > 1 && lead === null;
    if (contested && !p.cont) { p.cont = s.time; const names = sides.map(([o]) => o === 0 ? 'you' : s.kingdoms[o].name).join(' and '); if (sides.some(([o]) => o === 0) || p.owner === 0) say(s, p, `${p.name} is contested by ${names}. Bring more companies to tip it.`, 'warn'); }
    if (!contested) p.cont = undefined;
    if (lead === null || lead === p.owner) { if (lead === p.owner) { p.cap = undefined; p.capBy = undefined; } else if (p.cap !== undefined && !contested) { p.cap -= 1 / CAP_SECS; if (p.cap <= 0) { p.cap = undefined; p.capBy = undefined; } } continue; }
    if (p.capBy !== lead) { p.capBy = lead; p.cap = 0; if (p.owner === 0 && lead !== 0) say(s, p, `${s.kingdoms[lead].name} is taking ${p.name} from you. Send companies to stand on it.`, 'bad'); }
    p.cap = (p.cap ?? 0) + 1 / CAP_SECS;
    if (p.cap >= 1) { const was = p.owner; p.owner = lead; p.cap = undefined; p.capBy = undefined; const k = s.kingdoms[lead]; k.stats.proj = (k.stats.proj ?? 0) + 1;
      if (lead === 0) { toast(s, 0, `${p.name} is yours. ${p.kind === 'marble' ? 'Marble flows to your masons.' : 'Your companies heal there, and you see the land around it.'} Leave a company on it, or a rival may take it.`, 'good', p.x, p.y); chronicle(s, `You took ${p.name}.`, 'war'); }
      else say(s, p, `${k.name} ${was === 0 ? 'took' : 'has taken'} ${p.name}${was === 0 ? ' from you' : ''}.`, was === 0 ? 'bad' : 'info'); }
  }
  // holds: sight and healing for their holders
  for (const p of s.proj!) if (p.kind === 'hold' && p.owner >= 0) {
    for (const c of s.companies) if (c.owner === p.owner && inZone(p, c, ZONE + 0.4) && s.time - c.fight > 4) c.hp = Math.min(c.maxHp, c.hp + 2.5);
    if (p.owner === 0 && !s.headless) for (let y = Math.max(0, p.y - 5); y <= Math.min(s.h - 1, p.y + 5); y++) for (let x = Math.max(0, p.x - 5); x <= Math.min(s.w - 1, p.x + 5); x++) if ((x - p.x) ** 2 + (y - p.y) ** 2 <= 26) s.explored[y * s.w + x] = 1;
  }
  // rivals (and every seat of a headless game) play them; the human seat of a real game is played by the human
  for (const k of s.kingdoms) if (k.alive && (!k.human || s.headless) && (s.tick + k.id * 35) % 25 === 3) aiProjects(s, k);
}

// ---- rulers: send a party to their road's project, keep one company on what they hold, call them home when needed
export function aiProjects(s: State, k: Kingdom) {
  const P = s.proj; if (!P) return; const mine = companiesOf(s, k.id); const own = (c: Company) => c.proj !== undefined && P.some(p => p.id === c.proj);
  const home = (c: Company) => { c.proj = undefined; orderCompany(s, c, { kind: 'hold', tx: k.hx + (c.id % 3) - 1, ty: k.hy + 1 + (c.id % 2), k: -1 }); };
  // danger at home, or a war to fight: everyone comes back
  const sight = new Uint8Array(s.w*s.h);
  reveal(s,sight,k.id);
  const threatened = s.companies.some(c => c.owner>=0 && c.owner!==k.id && s.war[k.id][c.owner] &&
    Math.hypot(c.x-k.hx,c.y-k.hy)<9 && sight[Math.floor(c.x)+s.w*Math.floor(c.y)]);
  for (const c of mine) if (c.proj !== undefined) { const p = P.find(q => q.id === c.proj); if (!p || threatened || (p.kind === 'manuscript' && p.owner >= 0) || c.hp < c.maxHp * 0.35) home(c); }
  if (threatened) return;
  const want = P.filter(p => PROJ_ROAD[p.kind] === k.ai.aim || (k.personality === 'warlord' && p.kind === 'hold'));
  if (!want.length) return;
  // a holder keeps one company on each zone it holds; the rest of a party goes home
  for (const p of want) if (p.kind !== 'manuscript' && p.owner === k.id && !p.cont) { const on = mine.filter(c => c.proj === p.id); for (const c of on.slice(1)) home(c); }
  const free = mine.filter(c => !own(c) && c.type !== 'siege' && c.hp > c.maxHp * 0.6 && (c.order.kind === 'hold' || c.order.kind === 'patrol' || c.order.kind === 'scout'));
  const spare = free.length - (s.war[k.id].some(v => v) ? 2 : 1); if (spare < 1) return;
  // the nearest project still to win, or one being contested
  const target = want.filter(p => p.owner !== k.id || p.cont || (p.capBy !== undefined && p.capBy !== k.id)).sort((a, b) => Math.hypot(a.x - k.hx, a.y - k.hy) - Math.hypot(b.x - k.hx, b.y - k.hy))[0];
  if (!target || Math.hypot(target.x - k.hx, target.y - k.hy) > 22) return;
  // Ownership is public. The size of a garrison only becomes known on approach.
  const seen = (c: Company) => sight[Math.floor(c.x) + s.w * Math.floor(c.y)];
  const busy = mine.filter(c => c.proj === target.id).length;
  const g = guards(s, target).filter(seen).length;
  const rivalsOn = s.companies.filter(c => c.owner >= 0 && c.owner !== k.id && inZone(target, c) && seen(c)).length;
  if (target.kind !== 'manuscript' && spare + busy <= rivalsOn) return; // no use sending a party that would be outnumbered on the hill
  const need = Math.min(spare, Math.max(2, g + 1, rivalsOn + 1)) - busy; if (need <= 0) return;
  const send = free.sort((a, b) => Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y)).slice(0, need);
  for (const c of send) { orderCompany(s, c, { kind: 'amove', tx: target.x + (c.id % 3) - 1, ty: target.y + (c.id % 2), k: -1 }); c.proj = target.id; }
  if (send.length) k.stats.proj = (k.stats.proj ?? 0) + 1;
  if (send.length && k.id !== 0 && target.owner === 0 && s.time - (target.warnAt ?? -1e9) > 120 && (target.warnAt = s.time)) toast(s, 0, /* one warning per site every two minutes, not one per party sent */ `${k.name} is sending ${send.length} ${send.length === 1 ? 'company' : 'companies'} to take ${target.name} from you.`, 'warn', target.x, target.y);
}

// ---- for the tracker and the map
export interface ProjView { road: string; name: string; label: string; why: string; frac: number; txt: string; tile: [number, number] | null; urgent: boolean; }
/** The player's road project, in words, with the place to act. Null before the projects appear or before a road is chosen. */
export function projectView(s: State): ProjView | null {
  const h = s.kingdoms[0]; const road = h.road ?? ''; if (!s.proj || !road || !PROJ_NAME[road]) return null; const ps = projectsFor(s, road); if (!ps.length) return null;
  const near = (list: Project[]) => list.sort((a, b) => Math.hypot(a.x - h.hx, a.y - h.hy) - Math.hypot(b.x - h.hx, b.y - h.hy))[0];
  const mineN = ps.filter(p => p.owner === 0).length;
  if (road === 'learning') { const left = ps.filter(p => p.owner < 0), t = near(left.slice()); return { road, name: PROJ_NAME[road], label: left.length ? `Recover the lost manuscripts: ${mineN} of ${ps.length} yours` : `Lost manuscripts: ${mineN} of ${ps.length} yours, the rest taken`, why: PROJ_WHY[road], frac: mineN / ps.length, txt: `${mineN}/${ps.length}`, tile: t ? [t.x, t.y] : null, urgent: false }; }
  const lost = ps.filter(p => p.owner === 0 && p.capBy !== undefined && p.capBy !== 0)[0], cont = ps.filter(p => p.cont && (p.owner === 0 || s.companies.some(c => c.owner === 0 && inZone(p, c))))[0];
  const t = lost ?? cont ?? near(ps.filter(p => p.owner !== 0)) ?? near(ps.slice());
  const state = (p: Project) => p.cont ? 'contested' : p.capBy !== undefined && p.capBy !== p.owner ? `${p.capBy === 0 ? 'you are taking it' : s.kingdoms[p.capBy].name + ' is taking it'} ${Math.round((p.cap ?? 0) * 100)}%` : p.owner === 0 ? 'yours' : p.owner > 0 ? `held by ${s.kingdoms[p.owner].name}` : guards(s, p).length ? 'brigands hold it' : 'nobody holds it';
  if (road === 'cathedral') { const p = ps[0]; return { road, name: PROJ_NAME[road], label: p.owner === 0 && !p.cont && p.capBy === undefined ? 'The marble hill is yours: keep a company on it' : `Take the marble hill: ${state(p)}`, why: PROJ_WHY[road], frac: p.owner === 0 ? 1 : p.capBy === 0 ? p.cap ?? 0 : 0, txt: p.owner === 0 && p.capBy === undefined && !p.cont ? 'held' : '', tile: [p.x, p.y], urgent: !!lost || !!cont }; }
  return { road, name: PROJ_NAME[road], label: `Take the border holds: ${mineN} of ${ps.length} yours${t ? ` (${t.name}: ${state(t)})` : ''}`, why: PROJ_WHY[road], frac: mineN / ps.length, txt: `${mineN}/${ps.length}`, tile: t ? [t.x, t.y] : null, urgent: !!lost || !!cont };
}
/** A one-line state for a project's map label. */
export function projLabel(s: State, p: Project): string {
  if (p.kind === 'manuscript') return p.owner >= 0 ? '' : guards(s, p).length ? `${p.name} · guarded` : p.name;
  const who = (o: number) => o === 0 ? 'you' : s.kingdoms[o].name;
  if (p.cont) return `${p.name} · contested`;
  if (p.capBy !== undefined && p.capBy !== p.owner) return `${p.name} · ${who(p.capBy)} ${Math.round((p.cap ?? 0) * 100)}%`;
  return p.owner >= 0 ? `${p.name} · ${p.owner === 0 ? 'yours' : who(p.owner)}` : guards(s, p).length ? `${p.name} · brigands` : p.name;
}
export const projGuards = (s: State, p: Project) => guards(s, p).length;
void fmtTime;
setProjectHook(step);
