// New-player run: seat 0 follows ONLY the mission tracker (objectiveStep's "where" pointers), in a normal non-headless game.
//   npx tsx scripts/tracker.ts [games] [difficulty] [policy: tracker|naive] [road: learning|cathedral|conquest] [verbose]
// tracker: also reacts to warnings like a sensible first-timer: sighted/declared war -> call companies home and train a few spearmen; pays tribute it can afford; accepts peace.
// naive: follows the tracker and nothing else; refuses tribute and peace, never calls companies home.
import { newGame, step, victoryInfo, resolveEvent, EVENTS, canAfford, getB, companiesOf, trainCompany, orderCompany, setResearch, availableTechs, placeBuilding, canPlace, yieldAt, costOfB, costOfU, unlockedB, fundCathedral, orderGroup, State, Kingdom } from '../src/sim/sim';
import { activeObjectives, objectiveStep, chooseRoad, missionState, Road } from '../src/sim/missions';
import '../src/sim/ai';
import * as MIS from '../src/sim/missions'; const require_ = (_: string): any => MIS;
import { B, BType, UType, RES } from '../src/sim/data';
const games = +(process.argv[2] ?? 10), diff = +(process.argv[3] ?? 1), policy = process.argv[4] || 'tracker', road = (process.argv[5] || 'learning') as Road, verbose = !!process.argv[6];
const avg = (a: number[]) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : 0;
const PRODUCER: Record<string, BType> = { food: 'farm', timber: 'lumber', stone: 'quarry', iron: 'mine', gold: 'market' };
function bestTile(s: State, k: Kingdom, type: BType, near?: [number, number]): [number, number] | null {
  let best: [number, number] | null = null, bv = -1e9;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { if (canPlace(s, k, type, x, y)) continue;
    const v = near ? -Math.hypot(x - near[0], y - near[1]) : yieldAt(s, 0, type, x, y).v * (type === 'cottage' ? 0.1 : 4) - Math.hypot(x - k.hx, y - k.hy) * 0.08; if (v > bv) { bv = v; best = [x, y]; } }
  return best;
}
function tryBuild(s: State, k: Kingdom, type: BType, near?: [number, number]): boolean {
  if (!unlockedB(k, type)) return false; const c = costOfB(s, k, type);
  if (!canAfford(k, c)) { const short = RES.find(r => k.res[r] < (c[r] ?? 0)); if (short && PRODUCER[short] !== type && s.buildings.filter(b => b.owner === 0 && b.prog < 1).length < 2) { const p = PRODUCER[short]; if (unlockedB(k, p) && canAfford(k, costOfB(s, k, p)) && (short !== 'gold' || true)) { const at = bestTile(s, k, p); if (at) return !!placeBuilding(s, k, p, at[0], at[1]); } } return false; }
  const at = bestTile(s, k, type, near); return at ? !!placeBuilding(s, k, type, at[0], at[1]) : false;
}
function act(s: State, k: Kingdom, st: any) {
  // react to the realm's own red chips the way anyone would: starving -> farm, full homes -> cottage
  if (k.rates.net.food < 0.02 && k.res.food < 100 && tryBuild(s, k, 'farm')) return 'farm(food)';
  const objs = activeObjectives(s, 3);
  for (const o of objs) {
    if (o.id === 'alert' && policy !== 'tracker') continue; // naive: ignores the red alerts
    if (o.id === 'alert' && /tower/.test(objectiveStep(s, 'alert')?.where.sel ?? '') && s.buildings.filter(b => b.owner === 0 && b.type === 'tower' && Math.hypot(b.x - k.hx, b.y - k.hy) < 4).length >= 2) continue; // the alert keeps pointing at towers; a person stops after two
    if (o.id === 'choose') { chooseRoad(s, road); return 'road'; }
    const step = objectiveStep(s, o.id); if (!step) continue; const w = step.where; const sel = w.sel ?? '';
    let m: RegExpMatchArray | null;
    if (w.panel) { chooseRoad(s, road); return 'road'; }
    if ((m = sel.match(/#tech-(\w+)/))) { if (k.researching !== m[1] && !(k.researching && /busy/.test(step.hint))) { if (setResearch(s, k, m[1])) return 'study ' + m[1]; } else continue; }
    if (sel.includes('#sheet .item') && w.tab === 'learn') { const av = availableTechs(k).filter(t => !/feudalism|castle_age|renaissance/.test(t)); const pick = av[0] ?? availableTechs(k)[0]; if (pick && !k.researching && setResearch(s, k, pick)) return 'study ' + pick; continue; }
    if ((m = sel.match(/#card-(\w+)/))) { if (tryBuild(s, k, m[1] as BType, o.id === 'alert' ? [k.hx, k.hy + 1] : undefined)) return 'build ' + m[1] + ' [' + o.id + ']'; continue; }
    if ((m = sel.match(/#train-(\w+)/))) { if (!trainCompany(s, k, m[1] as UType)) return 'train ' + m[1]; continue; }
    if (sel.includes('#cmd-scout')) { const c = companiesOf(s, 0).find(x => x.type !== 'siege'); if (c && c.order.kind !== 'scout') { orderCompany(s, c, { kind: 'scout', tx: -1, ty: -1, k: -1 }); return 'scout'; } continue; }
    if (w.chip === 'food') { if (tryBuild(s, k, 'farm')) return 'farm'; continue; }
    if (w.chip === 'pop') { if (tryBuild(s, k, 'cottage')) return 'cottage'; continue; }
    if (w.tile) { const [x, y] = w.tile; const cat = s.buildings.find(b => b.owner === 0 && b.type === 'cathedral' && b.x === x && b.y === y); if (cat) { if (fundCathedral(s, k)) return 'fund'; continue; }
      const camp = s.camps?.find(c => c.x === x && c.y === y); const foeB = s.buildings.find(b => b.x === x && b.y === y && b.owner > 0);
      if ((camp || foeB) && o.id !== 'fight') { const mine = companiesOf(s, 0).filter(c => c.type !== 'siege' || foeB); if (mine.length >= 2) { for (const c of mine) if (c.order.kind !== 'attack' && c.order.kind !== 'raid' && c.order.kind !== 'assault') orderCompany(s, c, foeB ? { kind: foeB.type === 'keep' ? 'assault' : 'raid', tx: x, ty: y, k: foeB.owner } : { kind: 'attack', tx: x, ty: y, k: -1, id: camp!.id, tt: 'camp' }); return 'attack'; } continue; }
      if (/hill/i.test(step.hint) && tryBuild(s, k, 'cottage', [x, y])) return 'cottage toward hill'; continue; }
  }
  // nothing to do on the tracker: a new player waits. Keep homes ahead of people so the tracker's pop goals move.
  if (k.pop >= k.rates.popCap - 1 && k.rates.net.food > 0.1 && tryBuild(s, k, 'cottage')) return 'cottage(full)';
  return '';
}
const R: any = { lost: 0, lostAt: [], won: 0, types: {}, warAt: [], firstHitAt: [], chap: { 10: [], 20: [], 30: [] }, gold: { 10: [], 20: [], 30: [] }, army: { 15: [], 25: [] }, levy: 0, tributes: 0, peace: 0, survived25: 0, survived30: 0, mins: [] };
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: 3000 + g * 17, size: g % 2 ? 'medium' : 'small', pace: 'standard', difficulty: diff, tutorial: false }); const h = s.kingdoms[0];
  let next = 0, lastEv: any = null, warAt = 0, firstHit = 0, alarmT = -99; const marks = new Set<number>(); const log: string[] = [];
  while (!s.over && s.time < 3600) {
    step(s); if (!h.alive) break;
    if (s.event && s.event !== lastEv) { lastEv = s.event; const e = s.event, d = EVENTS[e.id];
      let pick = d.choices.findIndex(c => { const cost = c.costFn ? c.costFn(e.data) : c.cost; return !cost || canAfford(h, cost); }); if (pick < 0) pick = d.choices.length - 1;
      if (e.id === 'tribute') { pick = policy === 'tracker' && canAfford(h, d.choices[0].costFn!(e.data)) ? 0 : 1; if (pick === 0) R.tributes++; log.push(`${Math.round(s.time / 60)}m tribute ${e.data.amount} ${pick ? 'refused' : 'paid'}`); }
      if (e.id === 'peace_offer') { pick = policy === 'tracker' ? 0 : 1; if (!pick) R.peace++; }
      resolveEvent(s, pick); }
    if (!warAt && s.war[0].some(v => v)) { warAt = s.time; log.push(`${(s.time / 60).toFixed(1)}m war declared by ${s.kingdoms.findIndex((k, i) => i && s.war[0][i])}`); }
    const keep = getB(s, h.keepId); if (keep && !firstHit && keep.hp < keep.maxHp - 1 && s.companies.some(c => c.owner > 0 && Math.hypot(c.x - h.hx, c.y - h.hy) < 5)) { firstHit = s.time; const at = s.companies.filter(c => c.owner > 0 && Math.hypot(c.x - h.hx, c.y - h.hy) < 9); log.push(`${(s.time / 60).toFixed(1)}m keep first hit by ${at.map(c => c.owner + c.type[0]).join('')} | mine ${companiesOf(s, 0).map(c => c.type[0]).join('')} towers ${s.buildings.filter(b => b.owner === 0 && b.type === 'tower').length} era ${s.kingdoms[at[0]?.owner ?? 1].era}`); R.siege = R.siege ?? []; }
    if (s.time >= next) { next = s.time + 4;
      // reacting to warnings (tracker policy only)
      if (policy === 'tracker') { const foe = s.companies.find(c => c.owner > 0 && s.war[0][c.owner] && Math.hypot(c.x - h.hx, c.y - h.hy) < 11);
        if (foe) { const mine = companiesOf(s, 0); if (s.time - alarmT > 20) { alarmT = s.time; orderGroup(s, mine.filter(c => Math.hypot(c.x - h.hx, c.y - h.hy) > 3), 'hold', h.hx, h.hy + 1); } }
        if (s.war[0].some(v => v) && companiesOf(s, 0).length + h.training.length < Math.min(h.rates.capCompanies, 4)) { for (const t of ['archers', 'militia'] as UType[]) if (!trainCompany(s, h, t)) break; }
        if (s.war[0].some(v => v) && h.techs.includes('masonry') && s.buildings.filter(b => b.owner === 0 && b.type === 'tower').length < 2 && canAfford(h, costOfB(s, h, 'tower'))) { const at = bestTile(s, h, 'tower', [h.hx, h.hy + 2]); if (at) placeBuilding(s, h, 'tower', at[0], at[1]); } }
      const a = act(s, h, null); if (a && verbose && log.length < 400) log.push(`${(s.time / 60).toFixed(1)}m ch${missionState(s).ch} ${a}`); }
    if (verbose && s.tick % 1500 === 0) { const M2: any = require_('../src/sim/missions'); log.push(`${(s.time / 60).toFixed(0)}m pending: ${M2.chapterObjectives(s).filter((o: any) => !o.done && !o.skipped).map((o: any) => o.id + (o.opt ? '*' : '') + ' ' + o.cur + '/' + o.target).join(', ')} | shown: ${M2.activeObjectives(s, 2, true).map((o: any) => o.id + (o.txt ? ' ' + o.txt : '') + (o.id === 'steward' || o.id === 'homes' ? ' [' + o.label + ']' : '')).join(', ')}`); }
    if (s.tick % 25 === 0) { const m = Math.floor(s.time / 60); if (!marks.has(m)) { marks.add(m); if (R.chap[m]) R.chap[m].push(missionState(s).ch); if (R.gold[m]) R.gold[m].push(Math.round(h.res.gold)); if (R.army[m]) R.army[m].push(companiesOf(s, 0).length); } }
  }
  if (h.levied) R.levy++;
  const lostAt = !h.alive ? s.time : 0; if (lostAt && firstHit) (R.siege = R.siege ?? []).push(Math.round(lostAt - firstHit)); if (lostAt) { R.lost++; R.lostAt.push(+(lostAt / 60).toFixed(1)); }
  if (!lostAt || lostAt > 1500) R.survived25++; if (!lostAt || lostAt > 1800) R.survived30++;
  if (s.over) { R.types[s.over.type + (s.over.winner === 0 ? '(won)' : '')] = (R.types[s.over.type + (s.over.winner === 0 ? '(won)' : '')] ?? 0) + 1; if (s.over.winner === 0) R.won++; R.mins.push(+(s.over.time / 60).toFixed(1)); }
  if (warAt) R.warAt.push(+(warAt / 60).toFixed(1)); if (firstHit) R.firstHitAt.push(+(firstHit / 60).toFixed(1));
  if (verbose || (process.argv[7] && lostAt)) console.log(`game ${g} seed ${3000 + g * 17}: ${lostAt ? 'KEEP LOST ' + (lostAt / 60).toFixed(1) + 'm' : s.over ? s.over.type + ' winner ' + s.over.winner + ' ' + (s.over.time / 60).toFixed(1) + 'm' : 'running'} ch${missionState(s).ch} ` + s.kingdoms.map(k => `${k.id}${k.personality[0]}${k.alive ? '' : '†'}`).join(' ') + '\n   ' + log.filter(l => !/ch\d (study|build|cottage|farm|road|train|scout|fund|attack)/.test(l)).slice(0, 60).join(' | '));
}
console.log(JSON.stringify({ games, diff, policy, road, keepLost: R.lost, lostAtMin: R.lostAt.sort((a: number, b: number) => a - b), survived25: R.survived25, survived30: R.survived30, won: R.won, ends: R.types, avgEndMin: avg(R.mins), firstWarMin: avg(R.warAt), warsOnHuman: R.warAt.length, firstKeepHitMin: avg(R.firstHitAt), keepHits: R.firstHitAt.length, levies: R.levy, siegeSecs: R.siege ?? [], tributesPaid: R.tributes, peaceAccepted: R.peace,
  chapterAt10_20_30: [10, 20, 30].map(m => avg(R.chap[m])).join('/'), goldAt10_20_30: [10, 20, 30].map(m => avg(R.gold[m])).join('/'), armyAt15_25: [15, 25].map(m => avg(R.army[m])).join('/') }));
