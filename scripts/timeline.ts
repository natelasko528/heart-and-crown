// Milestones of the stand-in human on a fixed road (era times, cathedral site, stage progress, learning), to see where a road is slow.
//   npx tsx scripts/timeline.ts [games] [difficulty] [aim] [pace]
import { newGame, step, aiHook, resolveEvent, EVENTS, canAfford, victoryInfo } from '../src/sim/sim';
import '../src/sim/ai';
import * as SIM from '../src/sim/sim'; import * as PJ0 from '../src/sim/projects'; const PJ: any = PJ0; const S: any = SIM;
const games = +(process.argv[2] ?? 6), diff = +(process.argv[3] ?? 0), aim = process.argv[4] ?? 'cathedral', pace = (process.argv[5] ?? 'standard') as any;
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: 2000 + g * 13, size: g % 2 ? 'medium' : 'small', pace, difficulty: diff, tutorial: false }); const h = s.kingdoms[0]; h.ai.aim = aim;
  const t: Record<string, number> = {}; const mark = (k: string, v: boolean) => { if (v && t[k] === undefined) t[k] = Math.round(s.time / 6) / 10; };
  let last: any = null; const acc: Record<string, number> = {}; const probe: string[] = [];
  while (!s.over && s.tick < 60000) { step(s);
    if (h.alive && s.time >= h.ai.next) { aiHook(s, h); S.aiEconomy?.(s, h); PJ.aiProjects?.(s, h); }
    if (s.event && s.event !== last) { last = s.event; const e = s.event, d = EVENTS[e.id]; let pick = d.choices.findIndex((c: any) => { const cost = c.costFn ? c.costFn(e.data) : c.cost; return !cost || canAfford(h, cost); }); if (pick < 0) pick = d.choices.length - 1; if (e.id === 'tribute') { const cost = d.choices[0].costFn!(e.data); pick = canAfford(h, cost) ? 0 : d.choices.length - 1; } resolveEvent(s, pick); }
    const c = s.buildings.find((b: any) => b.owner === 0 && b.type === 'cathedral');
    if (c && c.stage < 5) { const key = c.prog === -1 ? 'gate' + (c.stage + 1) : h.cathShort && (h.cathPace ?? 1) < 0.9 ? 'short_' + h.cathShort : 'work'; acc[key] = (acc[key] ?? 0) + 0.2; if (key === 'short_gold' && s.tick % 250 === 0) probe.push(`${(s.time / 60).toFixed(0)}m g${Math.round(h.res.gold)} keep${Math.round(S.masonKeep(s, h, 'gold'))} gate${Math.round(S.gateReserve(s, h)?.cost.gold ?? 0)} net${(h.rates.net.gold * 60).toFixed(0)}`); }
    mark('era1', h.era >= 1); mark('era2', h.era >= 2); mark('era3', h.era >= 3); mark('archStudied', h.techs.includes('cathedral_architecture')); mark('site', !!c); if (c) for (let i = 1; i <= 5; i++) mark('stage' + i, c.stage >= i);
    mark('pb' + 'uni', h.techs.includes('universities')); mark('press', h.techs.includes('printing_press'));
  }
  if (process.env.PROBE) console.log(probe.join(' | '));
  const o = s.over!; console.log(g, o.type, 'w' + o.winner, (o.time / 60).toFixed(1) + 'm', JSON.stringify(t), JSON.stringify(Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, Math.round(v)]))), 'stone', Math.round(h.res.stone), 'lrn', (victoryInfo(s, h).learning).toFixed(2), 'cath', (victoryInfo(s, h).cathedral).toFixed(2));
}
