// War timing check (headless, stand-in human on seat 0 in a NON-headless game, so tribute cards, waves and warnings fire):
// when the first war on the human comes, whether the late conquest push fires, and whether it ever broke a deal unannounced.
//   npx tsx scripts/wars.ts [games] [difficulty] [policy: pay|refuse|tributary] [minutes]
// PASSIVE=1: the stand-in human never starts a war itself (its own declarations are undone at once), like a builder who leaves the rivals be.
import { newGame, step, aiHook, resolveEvent, EVENTS, canAfford, victoryInfo } from '../src/sim/sim';
import '../src/sim/ai';
import * as SIM from '../src/sim/sim';
const games = +(process.argv[2] ?? 6), diff = +(process.argv[3] ?? 2), policy = process.argv[4] || 'pay', maxMin = +(process.argv[5] ?? 45);
const S: any = SIM; const avg = (a: number[]) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-';
const firstWar: number[] = [], pushes: string[] = [], broken: string[] = [], warned: string[] = [], held: string[] = []; let noWar = 0, pushGames = 0, firstWave: number[] = [];
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: 5000 + g * 31, size: g % 2 ? 'medium' : 'small', pace: 'standard', difficulty: diff, tutorial: false }); const h = s.kingdoms[0];
  let fw = 0, logN = 0, pushed = false, wave = 0, tN = 0; const deal: Record<number, string> = {};
  while (!s.over && s.time < maxMin * 60) {
    // who is bound to the human by a deal right now (truce, tributary, marriage, pact), before this tick
    for (const k of s.kingdoms) if (k.id) deal[k.id] = s.time < s.truce[k.id][0] ? 'truce' : h.tributary === k.id ? 'tributary' : (k.ai.wed && s.rel[k.id][0] >= 0) ? 'marriage' : s.pact[k.id][0] ? 'pact' : '';
    const pushBefore = s.kingdoms.map(k => k.ai.push);
    step(s); if (h.alive && s.time >= h.ai.next) aiHook(s, h);
    s.kingdoms.forEach((k, i) => { if (k.ai.push !== pushBefore[i] && k.ai.push !== undefined) { pushed = true; pushes.push(`g${g} ${(s.time / 60).toFixed(1)}m ${k.name}(${k.personality}) -> ${s.kingdoms[k.ai.target]?.name ?? '?'}`); } });
    if (s.event) { const e = s.event, d = EVENTS[e.id]; let pick = d.choices.findIndex(c => { const cost = c.costFn ? c.costFn(e.data) : c.cost; return !cost || canAfford(h, cost); }); if (pick < 0) pick = d.choices.length - 1;
      if (e.id === 'tribute') pick = policy === 'refuse' ? d.choices.length - 1 : policy === 'tributary' ? 2 : (canAfford(h, d.choices[0].costFn!(e.data)) ? 0 : 2);
      if (e.id === 'peace_offer') pick = 0; if (e.id === 'oathbreak') warned.push(`g${g} ${(s.time / 60).toFixed(1)}m ${s.kingdoms[e.data.from].name} warns: ${e.data.what}`);
      resolveEvent(s, pick); }
    while (logN < s.log.length) { const L = s.log[logN++]; const mine = /^Your Realm declared war on (.+)\./.exec(L.text); if (mine && process.env.PASSIVE) { const o = s.kingdoms.find(x => x.name === mine[1])!; S.makePeace(s, 0, o.id, 0); continue; } const m = /^(.+) declared war on Your Realm\./.exec(L.text); if (!m) continue; const k = s.kingdoms.find(x => x.name === m[1])!;
      if (!fw) fw = L.t; if (deal[k.id] && deal[k.id] !== 'pact') broken.push(`g${g} ${(L.t / 60).toFixed(1)}m ${k.name} broke a ${deal[k.id]}${(k.ai as any).oath ? ' (announced)' : ' UNANNOUNCED'}`); }
    if (!wave && s.companies.some(c => c.owner > 0 && s.war[c.owner][0] && ((c.order.k === 0 && (c.order.kind === 'raid' || c.order.kind === 'assault')) || (c.order.kind === 'amove' && s.kingdoms[c.owner].ai.muster?.k === 0)))) wave = s.time;
    for (const t of s.toasts) if (t.n > tN) { tN = t.n; if (/gathered its host and engines, but|keeps the .* after all/.test(t.text)) held.push(`g${g} ${(s.time / 60).toFixed(1)}m ${t.text.slice(0, 70)}`); }
  }
  if (fw) firstWar.push(+(fw / 60).toFixed(1)); else noWar++; if (pushed) pushGames++; if (wave) firstWave.push(+(wave / 60).toFixed(1));
  console.log(`game ${g}: first war on you ${fw ? (fw / 60).toFixed(1) + ' min' : 'never'}, first march on you ${wave ? (wave / 60).toFixed(1) + ' min' : 'never'}, late push ${pushed ? 'yes' : 'no'}, ended ${s.over ? s.over.type + ' at ' + (s.over.time / 60).toFixed(1) : 'running at ' + maxMin}${h.alive ? '' : ' (you fell)'}`);
}
console.log({ games, diff, policy, firstWarMin: firstWar, avgFirstWar: avg(firstWar), noWar, firstMarchMin: firstWave, gamesWithLatePush: pushGames, pushes, deals: broken, warnings: warned, pushHeldOff: held });
