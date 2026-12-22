// Human-seat measurement run: seat 0 is a "competent human" (the AI brain plus an event policy) in a NON-headless game,
// so decision cards, ambitions, tribute and the human-only rules all fire.
//   npx tsx scripts/measure.ts [games] [difficulty] [pace] [humanAim|""] [verbose]
// humanAim is cathedral, conquest or learning (the road the stand-in commits to: aiEconomy gives it that road with the first age), or siegehuman (scripted conqueror); empty: the AI picks its own aim.
import { newGame, step, prestige, victoryInfo, aiHook, resolveEvent, EVENTS, canAfford, getB, companiesOf, trainCompany, orderCompany, strength, unlockedU } from '../src/sim/sim';
import '../src/sim/ai';
import * as SIM from '../src/sim/sim';
import * as PJ0 from '../src/sim/projects'; const PJ: any = PJ0;
import { B } from '../src/sim/data';
import { pickCard, choosePick } from '../src/sim/picks';
import { aiBoon, offers, boonDue } from '../src/sim/realm';
import { questGive } from '../src/sim/missions';
// Decisions after minute 14: a card (an event, an oath, a contract offer, an act of The Flowering) or a cathedral stage asking how to pay.
// The longest stretch with none of these is what "nothing to decide" feels like.
const LATE = 14 * 60;
const gapAgg = { max: [] as number[], n: [] as number[], kinds: {} as Record<string, number> };
// ---- economy probe: stockpiles every 5 minutes; from minute 12 on, whether the stand-in had a useful economic option (every 5 s),
// and the gaps between its economic actions (placing a building, an upgrade, a trade, a feast, a cathedral stage begun, a work chosen).
// A "dead" stretch is more than 60 s with no useful option. Written against optional exports, so it also runs on older code.
const S: any = SIM; if (process.env.ECON_OFF && S.econCfg) S.econCfg.ai = false; // compare: nobody upgrades, trades or feasts
if (process.env.ECON_LEGACY && S.econCfg) { S.econCfg.ai = false; S.econCfg.legacy = true; (B as any).granary.era = 1; } // compare: the economy rules from before the late-game pass
const ECON_AT = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
const econAgg: any = { stock: Object.fromEntries(ECON_AT.map(m => [m, { food: [], timber: [], stone: [], iron: [], gold: [] }])), deadN: [], deadSecs: [], deadLong: [], deadNoTradeN: [], deadNoTradeSecs: [], gapsOver60: [], gapMax: [], actsPerMin: [], opt: {} as Record<string, number>, samples: 0, ups: [], trades: [], feasts: [] };
function anyTile(s: any, k: any, t: string) { for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (!S.canPlace(s, k, t, x, y)) return true; return false; }
function econOptions(s: any, h: any): string[] {
  const out: string[] = [], r = h.rates; if (!r) return out; const spare = h.pop - r.need;
  for (const t of ['farm', 'lumber', 'quarry', 'mine', 'market', 'monastery', 'university']) { if (!S.unlockedB(h, t) || !S.canAfford(h, S.costOfB(s, h, t)) || spare < (B as any)[t].workers) continue; if (anyTile(s, h, t)) { out.push('build'); break; } }
  if (h.pop >= r.popCap - 1 && S.canAfford(h, S.costOfB(s, h, 'cottage')) && anyTile(s, h, 'cottage')) out.push('cottage');
  if (h.res.food >= r.foodCap - 1 && r.net.food > 0 && S.unlockedB(h, 'granary') && S.canAfford(h, S.costOfB(s, h, 'granary')) && anyTile(s, h, 'granary')) out.push('granary');
  const c = s.buildings.find((b: any) => b.owner === 0 && b.type === 'cathedral');
  if (c && c.prog === -1 && (S.cathedralGate ? S.cathedralGate(s, h, c)?.opts.some((o: any) => !o.why) : S.canAfford(h, S.costOfB(s, h, 'cathedral')))) out.push('cathedral');
  if (S.canUpgradeNow && s.buildings.some((b: any) => b.owner === 0 && S.canUpgradeNow(s, h, b))) out.push('upgrade');
  if (S.trade && s.buildings.some((b: any) => b.owner === 0 && b.type === 'market' && S.isDone(b)) && ['food', 'timber', 'stone', 'iron'].some(g => g === 'food' ? h.res.food >= r.foodCap - 1 : h.res[g] > 600)) out.push('trade');
  if (S.canFeast && !S.canFeast(s, h) && h.res.food >= r.foodCap - 1) out.push('feast');
  if (S.pendingWork && S.pendingWork(h) >= 0) out.push('work');
  return out;
}
const econSig = (s: any, h: any) => { const c = s.buildings.find((b: any) => b.owner === 0 && b.type === 'cathedral'); return h.stats.built + (h.stats.ups ?? 0) + (h.stats.trades ?? 0) + (h.stats.feasts ?? 0) + (c ? c.stage * 2 + (c.prog >= 0 ? 1 : 0) : 0) + (h.works ?? []).filter((v: number) => v >= 0).length + (h.stats.proj ?? 0); };
const games = +(process.argv[2] ?? 10), diff = +(process.argv[3] ?? 1), pace = (process.argv[4] || 'standard') as any, aim = process.argv[5] || '', verbose = !!process.argv[6];
const avg = (a: number[]) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : 0;
const agg: any = { types: {}, humanWins: 0, mins: [], firstKeepKill: [], siegeSecs: [], tributes: [], tributeGold: [], maxAmbSecs: [], ambDone: [], evRepeatsEarly: [], gold: { 10: [], 20: [], 30: [], 40: [], 50: [] }, stone: { 10: [], 20: [], 30: [], 40: [], 50: [] }, timber: { 10: [], 20: [], 30: [], 40: [], 50: [] }, food: { 30: [] }, iron: { 30: [] }, lead: { 30: [], 40: [], 50: [] }, humanLead: { 30: [], 40: [], 50: [] }, humanEra: { 10: [], 20: [], 30: [], 40: [] }, wars: [], humanDead: 0, winnerSeat: {}, warOn: [], warWhy: {}, demands: [], leagues: [], leagueLead: [], warnLead: [], envoys: [], envoysPerWarMin: [], winnerBy: {}, met: [], metMin: [], sites: [] };
const t0 = Date.now(), first = +(process.env.FIRST ?? 0); // FIRST: skip to this game, so a long run can be split
for (let g = first; g < first + games; g++) {
  const s = newGame({ seed: 2000 + g * 13, size: g % 2 ? 'medium' : 'small', pace, difficulty: diff, tutorial: false });
  const scripted = aim === 'siegehuman'; const h = s.kingdoms[0]; if (aim) h.ai.aim = scripted ? 'conquest' : aim;
  const evs: string[] = []; let tributes = 0, tribGold = 0, ambStart = 0, ambCur = '', maxAmb = 0, firstKill = 0; const siegeStart: Record<number, number> = {}; const wasAlive = s.kingdoms.map(() => true); let lastEv: any = null; let wars = 0; const warPrev = s.kingdoms.map(() => 0);
  const marks = new Set<number>();
  const eSt = { marks: new Set<number>(), dead: 0, deadNT: 0, deadN: 0, deadSecs: 0, deadLong: 0, deadNTN: 0, deadNTSecs: 0, sig: -1, lastAct: 12 * 60, gaps: [] as number[] };
  // diplomacy log: wars declared on the human (and the warning that came before), tribute demands, leagues, envoys
  let decAt = LATE, decGap = 0, decN = 0, pickSeen = '', gateSeen = '';
  const decide = (kind: string) => { if (s.time < LATE) return; decGap = Math.max(decGap, s.time - decAt); decAt = s.time; decN++; gapAgg.kinds[kind] = (gapAgg.kinds[kind] ?? 0) + 1; };
  let logN = 0, demands = 0, leagues = 0, envoys = 0, warOn = 0, warSecs = 0; const waryAt: Record<number, number> = {}, demandAt: Record<number, number> = {}, planAt: Record<number, number> = {}; let metAt = 0;
  while (!s.over && s.tick < 60000) {
    step(s);
    { const p = pickCard(s); // answer it as a player would, before the stand-in's own brain gets there
      if (p && p.key !== pickSeen) { pickSeen = p.key; decide(p.kind);
        if (p.kind === 'boon') choosePick(s, p.key, offers(boonDue(h)).indexOf(aiBoon(s, h)));
        else if (p.kind === 'bid') choosePick(s, p.key, 0); }
      if (p?.kind === 'act' && s.tick % 25 === 0) { if (choosePick(s, p.key, 1)) choosePick(s, p.key, 0); }
      if (s.quest && s.tick % 25 === 0) questGive(s);
      if (s.tick % 25 === 0) { const c = s.buildings.find((b: any) => b.owner === 0 && b.type === 'cathedral'); if (c && S.cathedralGate?.(s, h, c)) { const key = 'g' + c.stage; if (key !== gateSeen) { gateSeen = key; decide('cathedral gate'); } } } }
    if (h.alive && s.time >= h.ai.next) { aiHook(s, h); S.aiEconomy?.(s, h); PJ.aiProjects?.(s, h); // the stand-in also feasts, trades, upgrades and chooses works
      if (process.env.SINKS) for (const id of ['guildhall', 'aqueduct', 'monument']) if (!S.civicWhy(s, h, id) && h.era >= 2) S.buildCivic(s, h, id); // round 12: a player who spends on the new great works
      if (process.env.CHARTERS && s.time > 400) { if (!h.road) S.setRoad(s, h, h.ai.aim === 'learning' ? 'learning' : h.ai.aim === 'conquest' ? 'conquest' : 'cathedral'); const id = 'charter_' + h.road; if (h.era >= 1 && h.res.gold >= 350 + 150 && !S.civicWhy(s, h, id)) S.buildCivic(s, h, id); const rb = s.buildings.find((b: any) => b.owner === 0 && !S.isDone(b) && b.type !== 'cathedral' && h.res.gold > 500 && S.rushWhy(s, h, b) === ''); if (rb) S.rushBuilding(s, h, rb); } // round 13: a player who buys the road's charter and rushes buildings with idle gold
      if (process.env.IDLE_GOLD !== '0' && S.goldIdle?.(s, h)) { if (h.researching) h.endow = true; if (s.buildings.some((b: any) => b.owner === 0 && b.type === 'cathedral')) h.buyStone = true; if (h.ai.aim === 'conquest' && !S.siegeHireWhy(s, h)) S.hireSiege(s, h); } /* idle gold: the uses a player is pointed to (IDLE_GOLD=0 to compare without) */
      // scripted human conqueror: the AI brain runs the town; this runs the war the way a focused player would:
      // gather 3 trebuchets and escorts at home, then throw everything at the weakest keep, and never accept peace.
      if (scripted) { const mine = companiesOf(s, 0); const eng = mine.filter(c => c.type === 'siege').length + h.training.filter(q => q.type === 'siege').length;
        if (unlockedU(h, 'siege') && eng < 3) trainCompany(s, h, 'siege'); else if (mine.length + h.training.length < h.rates.capCompanies) { if (trainCompany(s, h, 'knights')) trainCompany(s, h, 'militia'); }
        const rivals = s.kingdoms.filter(k => k.id && k.alive).sort((a, b) => strength(s, a.id) + Math.hypot(a.hx - h.hx, a.hy - h.hy) - strength(s, b.id) - Math.hypot(b.hx - h.hx, b.hy - h.hy));
        const marching = mine.some(c => c.order.kind === 'assault'); const ready = mine.filter(c => c.type === 'siege').length >= 3 && mine.length >= 7;
        const threatened = s.companies.some(c => c.owner !== 0 && s.war[0][c.owner] && Math.hypot(c.x - h.hx, c.y - h.hy) < 7);
        if ((ready || (marching && mine.filter(c => c.type === 'siege').length >= 1)) && rivals.length && !threatened) { const cur = marching ? mine.find(c => c.order.kind === 'assault')!.order.k : rivals[0].id; const tk = s.kingdoms[cur].alive ? s.kingdoms[cur] : rivals[0]; for (const c of mine) if (!(c.order.kind === 'assault' && c.order.k === tk.id) && c.order.kind !== 'recall') orderCompany(s, c, { kind: 'assault', tx: tk.hx, ty: tk.hy, k: tk.id }); }
        else for (const c of mine) if (c.order.kind !== 'hold' && c.order.kind !== 'recall') orderCompany(s, c, { kind: 'hold', tx: h.hx + (c.id % 3) - 1, ty: h.hy + 1 + (c.id % 2), k: -1 }); } }
    if (s.event && s.event !== lastEv && s.event.id === 'tribute') { demands++; demandAt[s.event.data.from] = s.time; }
    if (s.event && s.event !== lastEv && s.event.id === 'coalition') leagues++;
    if (s.event && s.event !== lastEv && s.event.id === 'peace_offer') envoys++;
    for (const k of s.kingdoms) { const w = (k.ai as any).wary; if (w && w.k === 0 && waryAt[k.id] === undefined) waryAt[k.id] = w.at; const pl = (s as any).sq?.plan; if (pl && planAt[pl.k] === undefined) planAt[pl.k] = s.time; }
    if (!metAt && (s as any).met?.length) metAt = s.time;
    while (logN < s.log.length) { const L = s.log[logN++]; const m = /^(.+) declared war on Your Realm\./.exec(L.text); if (!m) continue; const k = s.kingdoms.find(x => x.name === m[1]); if (!k) continue; warOn++;
      const why = waryAt[k.id] !== undefined ? 'league' : planAt[k.id] !== undefined ? 'raid' : demandAt[k.id] !== undefined ? 'tribute' : k.personality === 'warlord' ? 'warlord' : 'other';
      agg.warWhy[why] = (agg.warWhy[why] ?? 0) + 1; const at = why === 'league' ? waryAt[k.id] : why === 'raid' ? planAt[k.id] : why === 'tribute' ? demandAt[k.id] : undefined;
      if (at !== undefined) agg.warnLead.push(Math.round(L.t - at)); if (why === 'league') agg.leagueLead.push(Math.round(L.t - at!)); delete waryAt[k.id]; delete planAt[k.id]; delete demandAt[k.id]; }
    if (s.tick % 5 === 0) for (const k of s.kingdoms) if (k.id && s.war[0][k.id]) warSecs += 1;
    if (s.event && s.event !== lastEv) { lastEv = s.event; const e = s.event, d = EVENTS[e.id]; evs.push(e.id); decide('event');
      // policy: take the first affordable choice; pay tribute only if weaker than the demander
      let pick = d.choices.findIndex(c => { const cost = c.costFn ? c.costFn(e.data) : c.cost; return !cost || canAfford(h, cost); }); if (pick < 0) pick = d.choices.length - 1;
      if (e.id === 'peace_offer' && (scripted || h.ai.aim === 'conquest')) pick = 1;
      // a league: pay once if it leaves a reserve, otherwise let them come
      if (e.id === 'coalition') { const cost = d.choices[0].costFn!(e.data); pick = canAfford(h, cost) && h.res.gold - (cost.gold ?? 0) >= 150 && ((s as any).coalPaid ?? 0) < 1 ? 0 : 2; }
      if (e.id === 'tribute') { const cost = d.choices[0].costFn!(e.data); if (canAfford(h, cost)) { pick = 0; tributes++; tribGold += cost.gold ?? 0; } else { const g = d.choices.length > 2 && d.choices[1].costFn ? d.choices[1].costFn(e.data) : null; pick = g && canAfford(h, g) ? 1 : d.choices.length - 1; if (pick === 1) tributes++; } }
      resolveEvent(s, pick); }
    if (h.alive && s.tick % 25 === 0) { const m5 = Math.floor(s.time / 60);
      if (ECON_AT.includes(m5) && !eSt.marks.has(m5)) { eSt.marks.add(m5); for (const r of ['food', 'timber', 'stone', 'iron', 'gold']) econAgg.stock[m5][r].push(Math.round((h.res as any)[r])); }
      if (s.time >= 720) { const o = econOptions(s, h); econAgg.samples++; for (const x of o) econAgg.opt[x] = (econAgg.opt[x] ?? 0) + 1;
        const nt = o.filter(x => x !== 'trade');
        if (!o.length) eSt.dead += 5; else { if (eSt.dead > 60) { eSt.deadN++; eSt.deadSecs += eSt.dead; eSt.deadLong = Math.max(eSt.deadLong, eSt.dead); } eSt.dead = 0; }
        if (!nt.length) eSt.deadNT += 5; else { if (eSt.deadNT > 60) { eSt.deadNTN++; eSt.deadNTSecs += eSt.deadNT; } eSt.deadNT = 0; }
        const sg = econSig(s, h); if (eSt.sig >= 0 && sg !== eSt.sig) { eSt.gaps.push(s.time - eSt.lastAct); eSt.lastAct = s.time; } eSt.sig = sg; } }
    if (s.tick % 5 === 0) {
      const a = s.amb ? s.amb.id + s.amb.target : ''; if (a !== ambCur) { if (ambCur) maxAmb = Math.max(maxAmb, s.time - ambStart); ambCur = a; ambStart = s.time; } else if (ambCur) maxAmb = Math.max(maxAmb, s.time - ambStart);
      for (const k of s.kingdoms) { const kb = getB(s, k.keepId); if (k.alive && kb) { if (kb.hp < kb.maxHp * 0.98 && !siegeStart[k.id]) siegeStart[k.id] = s.time; if (kb.hp >= kb.maxHp * 0.999) siegeStart[k.id] = 0; }
        if (!k.alive && wasAlive[k.id]) { wasAlive[k.id] = false; if (!firstKill) firstKill = s.time; if (siegeStart[k.id]) agg.siegeSecs.push(Math.round(s.time - siegeStart[k.id])); } }
      for (const k of s.kingdoms) if (k.id) { if (s.war[0][k.id] && !warPrev[k.id]) wars++; warPrev[k.id] = s.war[0][k.id]; }
      const m = Math.floor(s.time / 60);
      if ([10, 20, 30, 40, 50].includes(m) && !marks.has(m)) { marks.add(m); agg.gold[m].push(Math.round(h.res.gold)); agg.stone[m].push(Math.round(h.res.stone)); agg.timber[m].push(Math.round(h.res.timber)); if (m === 30) { agg.food[30].push(Math.round(h.res.food)); agg.iron[30].push(Math.round(h.res.iron)); }
        if (agg.humanEra[m]) agg.humanEra[m].push(h.era);
        if (agg.lead[m]) { const best = (k: any) => { const v = victoryInfo(s, k); return Math.max(v.conquest, v.cathedral, v.learning); }; agg.lead[m].push(+Math.max(...s.kingdoms.filter(k => k.alive).map(best)).toFixed(2)); agg.humanLead[m].push(+best(h).toFixed(2)); } }
    }
  }
  if (!s.over) { console.log('game', g, 'did not end'); continue; }
  { if (eSt.dead > 60) { eSt.deadN++; eSt.deadSecs += eSt.dead; eSt.deadLong = Math.max(eSt.deadLong, eSt.dead); } if (eSt.deadNT > 60) { eSt.deadNTN++; eSt.deadNTSecs += eSt.deadNT; }
    if (s.over!.time > 720) { eSt.gaps.push(s.over!.time - eSt.lastAct); econAgg.deadN.push(eSt.deadN); econAgg.deadSecs.push(eSt.deadSecs); econAgg.deadLong.push(eSt.deadLong); econAgg.deadNoTradeN.push(eSt.deadNTN); econAgg.deadNoTradeSecs.push(eSt.deadNTSecs);
      econAgg.gapsOver60.push(eSt.gaps.filter(x => x > 60).length); econAgg.gapMax.push(Math.round(Math.max(...eSt.gaps))); econAgg.actsPerMin.push(+((eSt.gaps.length - 1) / ((s.over!.time - 720) / 60)).toFixed(2));
      econAgg.ups.push(h.stats.ups ?? 0); econAgg.trades.push((h.stats as any).trades ?? 0); econAgg.feasts.push((h.stats as any).feasts ?? 0); } }
  if (s.over!.time > LATE) { gapAgg.max.push(Math.round(Math.max(decGap, s.over!.time - decAt))); gapAgg.n.push(decN); }
  if (verbose) console.log('  longest stretch without a decision after 14:00:', gapAgg.max[gapAgg.max.length - 1], 's');
  const o = s.over!; agg.types[o.type] = (agg.types[o.type] ?? 0) + 1; if (o.winner === 0) agg.humanWins++; agg.mins.push(+(o.time / 60).toFixed(1)); if (firstKill) agg.firstKeepKill.push(+(firstKill / 60).toFixed(1)); agg.tributes.push(tributes); agg.tributeGold.push(tribGold); agg.maxAmbSecs.push(Math.round(maxAmb)); agg.ambDone.push(s.ambDone); agg.wars.push(wars); if (!h.alive) agg.humanDead++; agg.warOn.push(warOn); agg.demands.push(demands); agg.leagues.push(leagues); agg.envoys.push(envoys); agg.envoysPerWarMin.push(warSecs > 60 ? envoys / (warSecs / 60) : 0); if (metAt) agg.metMin.push(+(metAt / 60).toFixed(1)); agg.sites.push(((s as any).sites ?? []).length);
  { const w = s.kingdoms[o.winner]; const key = `${w.human ? 'human' : w.personality}/${o.type}`; agg.winnerBy[key] = (agg.winnerBy[key] ?? 0) + 1; }
  // repeats before the pool is exhausted: count events (non-diplomatic) that repeat within the first 12 draws
  const pool = evs.filter(e => !['tribute', 'peace_offer', 'pact_offer'].includes(e)); const first = pool.slice(0, 12); agg.evRepeatsEarly.push(first.length - new Set(first).size);
  if (verbose) console.log(g, o.type, 'winner', o.winner, (o.time / 60).toFixed(1) + 'm', s.kingdoms.map(k => `${k.id}${k.personality[0]}${k.alive ? '' : '†'}/${k.ai.aim.slice(0, 4)} e${k.era} p${k.pop} t${k.techs.length} c${(victoryInfo(s, k).cathedral * 5).toFixed(1)} P${prestige(s, k)}`).join(' | '), 'trib', tributes, tribGold, 'maxAmb', Math.round(maxAmb), 'amb', s.ambDone, 'ev', pool.length);
}
const sum: any = { games, diff, pace, aim, types: agg.types, humanWins: agg.humanWins, humanDead: agg.humanDead, avgMin: avg(agg.mins), minMin: Math.min(...agg.mins), maxMin: Math.max(...agg.mins), firstKeepKillMin: avg(agg.firstKeepKill), keepKills: agg.firstKeepKill.length, siegeSecsAvg: avg(agg.siegeSecs), siegeSecsMin: agg.siegeSecs.length ? Math.min(...agg.siegeSecs) : 0, tributesPerGame: avg(agg.tributes), tributeGold: avg(agg.tributeGold), maxAmbSecsAvg: avg(agg.maxAmbSecs), maxAmbSecsWorst: Math.max(...agg.maxAmbSecs), ambDone: avg(agg.ambDone), evRepeatsInFirst12: avg(agg.evRepeatsEarly), warsOnHuman: avg(agg.wars) };
for (const m of [10, 20, 30, 40, 50]) sum['g/s/t@' + m] = `${avg(agg.gold[m])}/${avg(agg.stone[m])}/${avg(agg.timber[m])} (n${agg.gold[m].length})`;
sum['food/iron@30'] = `${avg(agg.food[30])}/${avg(agg.iron[30])}`;
for (const m of [30, 40, 50]) sum['lead@' + m] = `best ${avg(agg.lead[m])} human ${avg(agg.humanLead[m])}`;
sum.warsDeclaredOnHuman = avg(agg.warOn); sum.warOnHumanWhy = agg.warWhy; sum.tributeDemandsPerGame = avg(agg.demands); sum.gamesWithDemand = agg.demands.filter((x: number) => x > 0).length; sum.gamesWithWarOnHuman = agg.warOn.filter((x: number) => x > 0).length;
sum.leagueCardsPerGame = avg(agg.leagues); sum.leagueLeadSecs = agg.leagueLead.length ? `${avg(agg.leagueLead)} avg, ${Math.min(...agg.leagueLead)} min (n${agg.leagueLead.length})` : '-'; sum.warningLeadSecs = agg.warnLead.length ? `${avg(agg.warnLead)} avg, ${Math.min(...agg.warnLead)} min (n${agg.warnLead.length})` : '-';
sum.envoysPerGame = avg(agg.envoys); sum.envoysPer10WarMin = +(avg(agg.envoysPerWarMin) * 10).toFixed(2); sum.firstContactMin = avg(agg.metMin); sum.sitesLeftAtEnd = avg(agg.sites); sum.winnerBy = agg.winnerBy;
sum.humanEra = [10, 20, 30, 40].map(m => avg(agg.humanEra[m])).join('/');
{ const st: any = {}; for (const m of ECON_AT) { const e = econAgg.stock[m]; if (e.gold.length) st[m] = ['food', 'timber', 'stone', 'iron', 'gold'].map(r => avg(e[r])).join('/') + ` (n${e.gold.length})`; }
  sum.econ = { 'stock f/t/s/i/g by minute': st, 'dead stretches >60s per game (no useful option, from 12:00)': avg(econAgg.deadN), 'dead seconds per game': avg(econAgg.deadSecs), 'longest dead stretch avg (s)': avg(econAgg.deadLong),
    'dead stretches if market trade does not count': avg(econAgg.deadNoTradeN), 'dead seconds if trade does not count': avg(econAgg.deadNoTradeSecs),
    'economic actions per minute (from 12:00)': avg(econAgg.actsPerMin), 'gaps >60s between actions per game': avg(econAgg.gapsOver60), 'longest gap avg (s)': avg(econAgg.gapMax),
    'option availability (share of 5s samples)': Object.fromEntries(Object.entries(econAgg.opt).map(([k, v]: any) => [k, +(v / Math.max(1, econAgg.samples)).toFixed(2)])), 'upgrades/trades/feasts per game': `${avg(econAgg.ups)}/${avg(econAgg.trades)}/${avg(econAgg.feasts)}` }; }
sum.decisions = { 'longest stretch without a decision after 14:00, avg (s)': avg(gapAgg.max), 'worst (s)': Math.max(...gapAgg.max), 'decisions per game after 14:00': avg(gapAgg.n), byKind: gapAgg.kinds };
sum.secs = (Date.now() - t0) / 1000;
console.log(JSON.stringify(sum, null, 1));
