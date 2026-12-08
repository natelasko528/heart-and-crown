// War timing check (headless, stand-in human on seat 0 in a NON-headless game, so tribute cards, waves and warnings fire):
// when the first war on the human comes, whether the late conquest push fires, and whether it ever broke a deal unannounced.
//   npx tsx scripts/wars.ts [games] [difficulty] [policy: pay|refuse|tributary] [minutes]
// PASSIVE=1: the stand-in human never starts a war itself (its own declarations are undone at once), like a builder who leaves the rivals be.
import { newGame, step, aiHook, resolveEvent, EVENTS, canAfford, victoryInfo } from '../src/sim/sim';
import '../src/sim/ai';
import * as SIM from '../src/sim/sim';
const games = +(process.argv[2] ?? 6), diff = +(process.argv[3] ?? 2), policy = process.argv[4] || 'pay', maxMin = +(process.argv[5] ?? 45);
const S: any = SIM; const avg = (a: number[]) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-';
const firstWar: number[] = [], pushes: string[] = [], broken: string[] = [], warned: string[] = [], held: string[] = []; let noWar = 0, pushGames = 0, firstWave: number[] = []; const envoyN: number[] = [], gapsAny: number[] = [], gapsSame: number[] = []; const warLog: string[] = [], annAfter: number[] = [], arriveAfterAnn: number[] = [], quiets: number[] = []; let warsN = 0, stalls = 0, storms = 0;
const m1 = (t?: number, from = 0) => t === undefined ? '-' : ((t - from) / 60).toFixed(1);
const fmtW = (g: number, name: string, w: any, end: number) => { if (end - w.at >= 180) { warsN++; if (w.ann !== undefined) annAfter.push((w.ann - w.at) / 60); if (w.ann !== undefined && w.arrive !== undefined) arriveAfterAnn.push(Math.max(0, w.arrive - w.ann) / 60); quiets.push(w.quiet / 60); if (w.quiet > 360 || w.ann === undefined) stalls++; if (w.storm !== undefined) storms++; } return fmtL(g, name, w, end); };
const fmtL = (g: number, name: string, w: any, end: number) => `g${g} ${name}: war ${m1(w.at)}m, first wave announced +${m1(w.ann, w.at)}, at your lands +${m1(w.arrive, w.at)}, storm ordered +${m1(w.storm, w.at)}, keep hit +${m1(w.hit, w.at)}, waves ${w.waves}, longest quiet ${m1(w.quiet)}m, lasted ${m1(end, w.at)}m`;
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: 5000 + g * 31, size: g % 2 ? 'medium' : 'small', pace: 'standard', difficulty: diff, tutorial: false }); const h = s.kingdoms[0];
  let fw = 0, logN = 0, pushed = false, wave = 0, tN = 0, envoys = 0; const envoyT: number[] = [], envoyK: number[] = []; const deal: Record<number, string> = {};
  // round 6: does a declared war follow through? per war on you: when its first wave is announced and reaches your keep (within 8 tiles), when the keep is first hit, how many waves, the longest quiet spell
  const wr: Record<number, { at: number; ann?: number; arrive?: number; hit?: number; waves: number; lastNear: number; quiet: number; storm?: number }> = {}; const kb0 = () => S.getB(s, h.keepId); let lastHp = kb0()?.hp ?? 0;
  while (!s.over && s.time < maxMin * 60) {
    // who is bound to the human by a deal right now (truce, tributary, marriage, pact), before this tick
    for (const k of s.kingdoms) if (k.id) deal[k.id] = s.time < s.truce[k.id][0] ? 'truce' : h.tributary === k.id ? 'tributary' : (k.ai.wed && s.rel[k.id][0] >= 0) ? 'marriage' : s.pact[k.id][0] ? 'pact' : '';
    const pushBefore = s.kingdoms.map(k => k.ai.push);
    step(s); if (h.alive && s.time >= h.ai.next) aiHook(s, h);
    s.kingdoms.forEach((k, i) => { if (k.ai.push !== pushBefore[i] && k.ai.push !== undefined) { pushed = true; pushes.push(`g${g} ${(s.time / 60).toFixed(1)}m ${k.name}(${k.personality}) -> ${s.kingdoms[k.ai.target]?.name ?? '?'}`); } });
    if (s.event) { const e = s.event, d = EVENTS[e.id]; let pick = d.choices.findIndex(c => { const cost = c.costFn ? c.costFn(e.data) : c.cost; return !cost || canAfford(h, cost); }); if (pick < 0) pick = d.choices.length - 1;
      if (e.id === 'tribute') pick = policy === 'refuse' ? d.choices.length - 1 : policy === 'tributary' ? 2 : (canAfford(h, d.choices[0].costFn!(e.data)) ? 0 : 2);
      if (e.id === 'peace_offer') { envoys++; envoyT.push(+(s.time / 60).toFixed(1)); envoyK.push(e.data.from); pick = process.env.PEACE === 'refuse' ? d.choices.length - 1 : 0; } /* PEACE=refuse: send every envoy away (how often do they come back?) */ if (e.id === 'oathbreak') warned.push(`g${g} ${(s.time / 60).toFixed(1)}m ${s.kingdoms[e.data.from].name} warns: ${e.data.what}`);
      resolveEvent(s, pick); }
    while (logN < s.log.length) { const L = s.log[logN++]; const mine = /^Your Realm declared war on (.+)\./.exec(L.text); if (mine && process.env.PASSIVE) { const o = s.kingdoms.find(x => x.name === mine[1])!; S.makePeace(s, 0, o.id, 0); continue; } const m = /^(.+) declared war on Your Realm\./.exec(L.text); if (!m) continue; const k = s.kingdoms.find(x => x.name === m[1])!;
      if (!fw) fw = L.t; if (!wr[k.id]) wr[k.id] = { at: L.t, waves: 0, lastNear: L.t, quiet: 0 }; if (deal[k.id] && deal[k.id] !== 'pact') broken.push(`g${g} ${(L.t / 60).toFixed(1)}m ${k.name} broke a ${deal[k.id]}${(k.ai as any).oath ? ' (announced)' : ' UNANNOUNCED'}`); }
    { const kb = kb0(); for (const k of s.kingdoms) { const w = wr[k.id]; if (!w || !k.alive || !s.war[k.id][0]) { if (w && !s.war[k.id][0]) { warLog.push(fmtW(g, k.name, w, s.time)); delete wr[k.id]; } continue; }
        const near = s.companies.some(c => c.owner === k.id && (Math.hypot(c.x - h.hx, c.y - h.hy) < 8 || (s.time - c.fight < 2 && s.buildings.some(b => b.owner === 0 && Math.abs(b.x + 0.5 - c.x) < 3 && Math.abs(b.y + 0.5 - c.y) < 3)))); if (w.storm === undefined && s.companies.some(c => c.owner === k.id && c.order.kind === 'assault' && c.order.k === 0)) w.storm = s.time; if (near) { if (w.arrive === undefined) w.arrive = s.time; w.quiet = Math.max(w.quiet, s.time - w.lastNear); w.lastNear = s.time; }
        if (kb && kb.hp < lastHp - 0.5 && w.hit === undefined && s.companies.some(c => c.owner === k.id && Math.hypot(c.x - h.hx, c.y - h.hy) < 6)) w.hit = s.time; }
      lastHp = kb?.hp ?? 0; }
    if (process.env.DBG && g === +process.env.DBG && s.tick % 150 === 0) for (const k of s.kingdoms) if (k.id && s.war[k.id][0]) { const cs = s.companies.filter(c => c.owner === k.id); const o: Record<string, number> = {}; for (const c of cs) { const key = c.order.kind + (c.order.k >= 0 ? c.order.k : ''); o[key] = (o[key] ?? 0) + 1; }
      console.log(`  ${(s.time / 60).toFixed(1)} ${k.name} tgt ${k.ai.target} cos ${cs.length} eng ${cs.filter(c => c.type === 'siege').length} pow ${S.strength(s, k.id).toFixed(0)} vs ${S.strength(s, 0).toFixed(0)} waveAt ${((k.waveAt ?? 0) / 60).toFixed(1)} warned ${k.waveWarn === k.waveAt} ${JSON.stringify(o)} wars ${s.war[k.id].map((v: any) => v ? 1 : 0).join('')}`); }
    if (!wave && s.companies.some(c => c.owner > 0 && s.war[c.owner][0] && ((c.order.k === 0 && (c.order.kind === 'raid' || c.order.kind === 'assault')) || (c.order.kind === 'amove' && s.kingdoms[c.owner].ai.muster?.k === 0)))) wave = s.time;
    for (const t of s.toasts) if (t.n > tN) { tN = t.n; { const m = /^(.+) marches on you from the/.exec(t.text); const k = m && s.kingdoms.find(x => x.name === m[1]); if (k && wr[k.id]) { wr[k.id].waves++; if (wr[k.id].ann === undefined) wr[k.id].ann = s.time; } } if (/gathered its host and engines, but|keeps the .* after all/.test(t.text)) held.push(`g${g} ${(s.time / 60).toFixed(1)}m ${t.text.slice(0, 70)}`); }
  }
  for (const id in wr) { const w = wr[id]; w.quiet = Math.max(w.quiet, s.time - w.lastNear); warLog.push(fmtW(g, s.kingdoms[+id].name, w, s.time)); }
  envoyN.push(envoys); if (process.env.PEACE) { console.log(`game ${g}: ${envoys} peace envoys at ${envoyT.map((t, i) => t + 'm(k' + envoyK[i] + ')').join(', ')}`); for (let i = 1; i < envoyT.length; i++) { gapsAny.push(envoyT[i] - envoyT[i - 1]); const j = envoyK.lastIndexOf(envoyK[i], i - 1); if (j >= 0) gapsSame.push(envoyT[i] - envoyT[j]); } }
  if (fw) firstWar.push(+(fw / 60).toFixed(1)); else noWar++; if (pushed) pushGames++; if (wave) firstWave.push(+(wave / 60).toFixed(1));
  console.log(`game ${g}: first war on you ${fw ? (fw / 60).toFixed(1) + ' min' : 'never'}, first march on you ${wave ? (wave / 60).toFixed(1) + ' min' : 'never'}, late push ${pushed ? 'yes' : 'no'}, ended ${s.over ? s.over.type + ' at ' + (s.over.time / 60).toFixed(1) : 'running at ' + maxMin}${h.alive ? '' : ' (you fell)'}`);
}
console.log(warLog.join('\n'));
console.log({ warsOver3min: warsN, firstWaveAnnouncedAfterMin: avg(annAfter), arrivedAfterAnnouncementMin: avg(arriveAfterAnn), longestQuietAvgMin: avg(quiets), longestQuietMaxMin: quiets.length ? +Math.max(...quiets).toFixed(1) : '-', warsWithQuietOver6minOrNoWave: stalls, warsWithStorm: storms });
console.log({ peaceEnvoysPerGame: envoyN, avgEnvoys: avg(envoyN), minGapAnyMin: gapsAny.length ? Math.min(...gapsAny).toFixed(1) : '-', sameCourtGapsMin: gapsSame.map(x => +x.toFixed(1)) });
console.log({ games, diff, policy, firstWarMin: firstWar, avgFirstWar: avg(firstWar), noWar, firstMarchMin: firstWave, gamesWithLatePush: pushGames, pushes, deals: broken, warnings: warned, pushHeldOff: held });
