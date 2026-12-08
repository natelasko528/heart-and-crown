// Who wins, by court name, seat and personality, with a stand-in human on seat 0 (a NON-headless game, so rivals carry their
// real names: Wolfmark = warlord, Staghold = expansionist, Port Aurel = merchant). Also: how fast a winning Flowering ran and how
// much of it was spent at war, and how often wars, raids and sabotage hit a leading court.
//   npx tsx scripts/courts.ts [games] [difficulty] [human: standin|passive|idle] [seed0]
// standin: the AI brain plays seat 0 (mixed aims); passive: the same, but it never starts a war (its own declarations are undone);
// idle: seat 0 only answers cards (a player who sits back and watches the race).
import { newGame, step, aiHook, resolveEvent, EVENTS, canAfford, victoryInfo, techCost, makePeace } from '../src/sim/sim';
import '../src/sim/ai';
const games = +(process.argv[2] ?? 30), diff = +(process.argv[3] ?? 1), mode = process.argv[4] || 'standin', seed0 = +(process.argv[5] ?? 7000);
const byName: Record<string, number> = {}, bySeat: Record<string, number> = {}, byType: Record<string, number> = {}, starts: Record<string, number> = {};
const flowRuns: string[] = []; let mins = 0; const flowWarShare: number[] = [], flowSecs: number[] = [];
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: seed0 + g * 17, size: g % 2 ? 'medium' : 'small', pace: 'standard', difficulty: diff, tutorial: false }); const h = s.kingdoms[0];
  for (const k of s.kingdoms) starts[k.name] = (starts[k.name] ?? 0) + 1;
  let logN = 0; const fl: Record<number, { at: number; war: number; t: number; raid: number; p0: number; lost0: number }> = {};
  while (!s.over && s.tick < 60000) {
    step(s); if (h.alive && mode !== 'idle' && s.time >= h.ai.next) aiHook(s, h);
    if (s.event) { const e = s.event, d = EVENTS[e.id]; let pick = d.choices.findIndex(c => { const cost = c.costFn ? c.costFn(e.data) : c.cost; return !cost || canAfford(h, cost); }); if (pick < 0) pick = d.choices.length - 1;
      if (e.id === 'alliance' || e.id === 'coalition') pick = d.choices.length - 1; // the stand-in stays out of the race's politics
      resolveEvent(s, pick); }
    while (logN < s.log.length) { const L = s.log[logN++]; const mine = /^Your Realm declared war on (.+)\./.exec(L.text); if (mine && mode !== 'standin') { const o = s.kingdoms.find(x => x.name === mine[1])!; makePeace(s, 0, o.id, 0); } }
    if (s.tick % 5 === 0) for (const k of s.kingdoms) if (k.alive && k.researching === 'the_flowering') { const f = (fl[k.id] ??= { at: s.time, war: 0, t: 0, raid: 0, p0: k.rprog, lost0: k.stats.lost }); f.t++; if (s.kingdoms.some(o => o.alive && o.id !== k.id && s.war[k.id][o.id])) f.war++; if ((k as any).raided) f.raid++; }
  }
  if (!s.over) continue; const w = s.kingdoms[s.over.winner]; mins += s.over.time;
  byName[w.name] = (byName[w.name] ?? 0) + 1; bySeat[w.id] = (bySeat[w.id] ?? 0) + 1; byType[`${w.name}/${s.over.type}`] = (byType[`${w.name}/${s.over.type}`] ?? 0) + 1;
  if (s.over.type === 'learning' && fl[w.id]) { const f = fl[w.id]; flowSecs.push((s.over.time - f.at) / 60); flowWarShare.push(f.war / Math.max(1, f.t)); flowRuns.push(`g${g} ${w.name} Flowering ${(f.at / 60).toFixed(1)}→${(s.over.time / 60).toFixed(1)}m, at war ${Math.round(f.war / Math.max(1, f.t) * 100)}%, raided ${Math.round(f.raid / Math.max(1, f.t) * 100)}%, buildings lost meanwhile ${w.stats.lost - f.lost0}, began at ${Math.round(f.p0 / techCost(s, 'the_flowering') * 100)}%`); }
  console.log(`g${g} ${s.size} ${s.over.type} ${w.name}(${w.personality}, seat ${w.id}) ${(s.over.time / 60).toFixed(1)}m | ` + s.kingdoms.map(k => `${k.name}${k.alive ? '' : '†'} e${k.era} L${Math.round(victoryInfo(s, k).learning * 100)} C${Math.round(victoryInfo(s, k).cathedral * 100)}${k.researching === 'the_flowering' ? ' F' + Math.round(k.rprog / techCost(s, 'the_flowering') * 100) : ''} keeps${k.stats.keeps ?? 0} lost${k.stats.lost}`).join(' | '));
}
const avg = (a: number[]) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : '-';
console.log(JSON.stringify({ games, diff, mode, starts, winsByCourt: byName, winsBySeat: bySeat, byCourtAndRoad: byType, avgMin: +(mins / games / 60).toFixed(1), winningFloweringMin: avg(flowSecs), winningFloweringAtWarShare: avg(flowWarShare), flowRuns }, null, 1));
