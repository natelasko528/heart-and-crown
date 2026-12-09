// King war with a passive human (no companies, no brain): does the first wave press home and storm the keep?
//   npx tsx scripts/kingwar.ts [games] [minutes after war]
import { newGame, step, resolveEvent, EVENTS } from '../src/sim/sim';
import '../src/sim/ai';
import * as SIM from '../src/sim/sim';
const S: any = SIM; const games = +(process.argv[2] ?? 6), after = +(process.argv[3] ?? 900);
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: (+(process.env.SEED ?? 7000)) + g * 17, size: 'small', pace: 'standard', difficulty: 2, tutorial: false }); const h = s.kingdoms[0]; if (!process.env.BARE) { let n = 0; for (const t of ['farm', 'cottage', 'cottage', 'lumber', 'market', 'cottage'] as const) for (let r = 3; r < 9 && n < 6; r++) { for (let a = 0; a < 16 && n < 6; a++) { if (S.placeBuilding(s, h, t, Math.round(h.hx + r * Math.cos(a * 0.4)), Math.round(h.hy + r * Math.sin(a * 0.4)), true)) { n++; break; } } if (S.getB && n > 0) break; } }
  let warAt = -1, who = -1, firstHit = -1, storms = 0, minD = 99, near = 0, lastLog = 0; let kmin = 1e9; const hist: string[] = [];
  while (!s.over && s.time < 3000 && (warAt < 0 || s.time < warAt + after)) {
    step(s);
    if (s.event) { const d = EVENTS[s.event.id]; resolveEvent(s, d.choices.length - 1); }
    const kb = S.getB(s, h.keepId); if (kb) kmin = Math.min(kmin, kb.hp);
    if (warAt < 0) { for (const k of s.kingdoms) if (k.id && s.war[k.id][0]) { warAt = s.time; who = k.id; } continue; }
    const cs = s.companies.filter((c: any) => c.owner === who);
    for (const c of cs) { const d = Math.hypot(c.x - h.hx, c.y - h.hy); minD = Math.min(minD, d); }
    if (firstHit < 0 && kb && kb.hp < kb.maxHp - 1) firstHit = s.time;
    if (process.env.T && warAt > 0 && s.time > warAt + 20 && s.time < warAt + +process.env.T && s.tick % 20 === 0) { const K = s.kingdoms[who]; console.log(Math.round(s.time), JSON.stringify({ wa: Math.round(K.waveAt ?? 0), m: K.ai.muster && [K.ai.muster.x, K.ai.muster.y, K.ai.muster.go] }), cs.map((c: any) => c.id + c.type[0] + c.order.kind[0] + (c.order.tx|0) + ',' + (c.order.ty|0) + '@' + (c.x|0) + ',' + (c.y|0)).join(' ')); }
    if (s.tick % 300 === 0 && process.env.V) { const o: Record<string, number> = {}; for (const c of cs) { const k = c.order.kind + ':' + Math.round(Math.hypot(c.x - h.hx, c.y - h.hy) / 4) * 4; o[k] = (o[k] ?? 0) + 1; } const K = s.kingdoms[who]; if (process.env.V === '2') console.log('   ', JSON.stringify({ waveAt: Math.round(K.waveAt ?? 0), warn: K.waveWarn, muster: K.ai.muster, fall: K.ai.fallUntil, t: Math.round(s.time) }), cs.map((c: any) => c.type[0] + c.order.kind + (c.order.tx|0) + ',' + (c.order.ty|0)).join(' ')); console.log(`  +${Math.round(s.time - warAt)} keep ${kb ? Math.round(kb.hp) : 'gone'} ${JSON.stringify(o)}`); }
  }
  const kb = S.getB(s, h.keepId);
  console.log(`g${g}: war ${(warAt / 60).toFixed(1)}m by k${who}; keep min hp ${kmin === 1e9 ? '-' : Math.round(kmin)}/${kb?.maxHp ?? '-'}; first keep hit +${firstHit < 0 ? '-' : Math.round(firstHit - warAt)}s; closest ${minD.toFixed(1)} tiles; ended ${s.over ? s.over.type : 'running'}`);
}
