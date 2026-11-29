// Human-seat measurement run: seat 0 is a "competent human" (the AI brain plus an event policy) in a NON-headless game,
// so decision cards, ambitions, tribute and the human-only rules all fire.
//   npx tsx scripts/measure.ts [games] [difficulty] [pace] [humanAim|""] [verbose]
import { newGame, step, prestige, victoryInfo, aiHook, resolveEvent, EVENTS, canAfford, getB, companiesOf, trainCompany, orderCompany, strength, unlockedU } from '../src/sim/sim';
import '../src/sim/ai';
const games = +(process.argv[2] ?? 10), diff = +(process.argv[3] ?? 1), pace = (process.argv[4] || 'standard') as any, aim = process.argv[5] || '', verbose = !!process.argv[6];
const avg = (a: number[]) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : 0;
const agg: any = { types: {}, humanWins: 0, mins: [], firstKeepKill: [], siegeSecs: [], tributes: [], tributeGold: [], maxAmbSecs: [], ambDone: [], evRepeatsEarly: [], gold: { 10: [], 20: [], 30: [], 40: [], 50: [] }, stone: { 10: [], 20: [], 30: [], 40: [], 50: [] }, timber: { 10: [], 20: [], 30: [], 40: [], 50: [] }, food: { 30: [] }, iron: { 30: [] }, lead: { 30: [], 40: [], 50: [] }, humanLead: { 30: [], 40: [], 50: [] }, humanEra: { 10: [], 20: [], 30: [], 40: [] }, wars: [], humanDead: 0, winnerSeat: {} };
const t0 = Date.now();
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: 2000 + g * 13, size: g % 2 ? 'medium' : 'small', pace, difficulty: diff, tutorial: false });
  const scripted = aim === 'siegehuman'; const h = s.kingdoms[0]; if (aim) h.ai.aim = scripted ? 'conquest' : aim;
  const evs: string[] = []; let tributes = 0, tribGold = 0, ambStart = 0, ambCur = '', maxAmb = 0, firstKill = 0; const siegeStart: Record<number, number> = {}; const wasAlive = s.kingdoms.map(() => true); let lastEv: any = null; let wars = 0; const warPrev = s.kingdoms.map(() => 0);
  const marks = new Set<number>();
  while (!s.over && s.tick < 60000) {
    step(s);
    if (h.alive && s.time >= h.ai.next) { aiHook(s, h);
      // scripted human conqueror: the AI brain runs the town; this runs the war the way a focused player would:
      // gather 3 trebuchets and escorts at home, then throw everything at the weakest keep, and never accept peace.
      if (scripted) { const mine = companiesOf(s, 0); const eng = mine.filter(c => c.type === 'siege').length + h.training.filter(q => q.type === 'siege').length;
        if (unlockedU(h, 'siege') && eng < 3) trainCompany(s, h, 'siege'); else if (mine.length + h.training.length < h.rates.capCompanies) { if (trainCompany(s, h, 'knights')) trainCompany(s, h, 'militia'); }
        const rivals = s.kingdoms.filter(k => k.id && k.alive).sort((a, b) => strength(s, a.id) + Math.hypot(a.hx - h.hx, a.hy - h.hy) - strength(s, b.id) - Math.hypot(b.hx - h.hx, b.hy - h.hy));
        const marching = mine.some(c => c.order.kind === 'assault'); const ready = mine.filter(c => c.type === 'siege').length >= 3 && mine.length >= 7;
        const threatened = s.companies.some(c => c.owner !== 0 && s.war[0][c.owner] && Math.hypot(c.x - h.hx, c.y - h.hy) < 7);
        if ((ready || (marching && mine.filter(c => c.type === 'siege').length >= 1)) && rivals.length && !threatened) { const cur = marching ? mine.find(c => c.order.kind === 'assault')!.order.k : rivals[0].id; const tk = s.kingdoms[cur].alive ? s.kingdoms[cur] : rivals[0]; for (const c of mine) if (!(c.order.kind === 'assault' && c.order.k === tk.id) && c.order.kind !== 'recall') orderCompany(s, c, { kind: 'assault', tx: tk.hx, ty: tk.hy, k: tk.id }); }
        else for (const c of mine) if (c.order.kind !== 'hold' && c.order.kind !== 'recall') orderCompany(s, c, { kind: 'hold', tx: h.hx + (c.id % 3) - 1, ty: h.hy + 1 + (c.id % 2), k: -1 }); } }
    if (s.event && s.event !== lastEv) { lastEv = s.event; const e = s.event, d = EVENTS[e.id]; evs.push(e.id);
      // policy: take the first affordable choice; pay tribute only if weaker than the demander
      let pick = d.choices.findIndex(c => { const cost = c.costFn ? c.costFn(e.data) : c.cost; return !cost || canAfford(h, cost); }); if (pick < 0) pick = d.choices.length - 1;
      if (e.id === 'peace_offer' && (scripted || h.ai.aim === 'conquest')) pick = 1;
      if (e.id === 'tribute') { const cost = d.choices[0].costFn!(e.data); if (canAfford(h, cost)) { pick = 0; tributes++; tribGold += cost.gold ?? 0; } else pick = 1; }
      resolveEvent(s, pick); }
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
  const o = s.over!; agg.types[o.type] = (agg.types[o.type] ?? 0) + 1; if (o.winner === 0) agg.humanWins++; agg.mins.push(+(o.time / 60).toFixed(1)); if (firstKill) agg.firstKeepKill.push(+(firstKill / 60).toFixed(1)); agg.tributes.push(tributes); agg.tributeGold.push(tribGold); agg.maxAmbSecs.push(Math.round(maxAmb)); agg.ambDone.push(s.ambDone); agg.wars.push(wars); if (!h.alive) agg.humanDead++;
  // repeats before the pool is exhausted: count events (non-diplomatic) that repeat within the first 12 draws
  const pool = evs.filter(e => !['tribute', 'peace_offer', 'pact_offer'].includes(e)); const first = pool.slice(0, 12); agg.evRepeatsEarly.push(first.length - new Set(first).size);
  if (verbose) console.log(g, o.type, 'winner', o.winner, (o.time / 60).toFixed(1) + 'm', s.kingdoms.map(k => `${k.id}${k.personality[0]}${k.alive ? '' : '†'}/${k.ai.aim.slice(0, 4)} e${k.era} p${k.pop} t${k.techs.length} c${(victoryInfo(s, k).cathedral * 5).toFixed(1)} P${prestige(s, k)}`).join(' | '), 'trib', tributes, tribGold, 'maxAmb', Math.round(maxAmb), 'amb', s.ambDone, 'ev', pool.length);
}
const sum: any = { games, diff, pace, aim, types: agg.types, humanWins: agg.humanWins, humanDead: agg.humanDead, avgMin: avg(agg.mins), minMin: Math.min(...agg.mins), maxMin: Math.max(...agg.mins), firstKeepKillMin: avg(agg.firstKeepKill), keepKills: agg.firstKeepKill.length, siegeSecsAvg: avg(agg.siegeSecs), siegeSecsMin: agg.siegeSecs.length ? Math.min(...agg.siegeSecs) : 0, tributesPerGame: avg(agg.tributes), tributeGold: avg(agg.tributeGold), maxAmbSecsAvg: avg(agg.maxAmbSecs), maxAmbSecsWorst: Math.max(...agg.maxAmbSecs), ambDone: avg(agg.ambDone), evRepeatsInFirst12: avg(agg.evRepeatsEarly), warsOnHuman: avg(agg.wars) };
for (const m of [10, 20, 30, 40, 50]) sum['g/s/t@' + m] = `${avg(agg.gold[m])}/${avg(agg.stone[m])}/${avg(agg.timber[m])} (n${agg.gold[m].length})`;
sum['food/iron@30'] = `${avg(agg.food[30])}/${avg(agg.iron[30])}`;
for (const m of [30, 40, 50]) sum['lead@' + m] = `best ${avg(agg.lead[m])} human ${avg(agg.humanLead[m])}`;
sum.humanEra = [10, 20, 30, 40].map(m => avg(agg.humanEra[m])).join('/');
sum.secs = (Date.now() - t0) / 1000;
console.log(JSON.stringify(sum, null, 1));
