// Headless balance run: AI kingdoms play each other across many seeds.
//   npx tsx scripts/balance.ts [games] [difficulty]
import { newGame, step, prestige, victoryInfo } from '../src/sim/sim';
import '../src/sim/ai';
import * as SIM from '../src/sim/sim'; import { B, U } from '../src/sim/data'; if (process.env.TREB) U.siege.range = +process.env.TREB; // A/B of the engines' reach
{ const S: any = SIM; if (process.env.ECON_OFF) S.econCfg.ai = false; if (process.env.ECON_LEGACY) { S.econCfg.ai = false; S.econCfg.legacy = true; (B as any).granary.era = 1; } } // A/B: the economy pass switched off
import type { Personality } from '../src/sim/data';
const games = +(process.argv[2] ?? 30), diff = +(process.argv[3] ?? 1);
const P: Personality[] = ['warlord', 'expansionist', 'merchant'];
const wins: Record<string, number> = {}, types: Record<string, number> = {}, aims: Record<string, number> = {}; let total = 0; const eras = [0, 0, 0, 0];
const t0 = Date.now(); let keepKills = 0, firstKill = 0, firstKillN = 0; const lead: Record<number, number[]> = { 30: [], 40: [], 50: [] }; // extra pacing measures
// For the human seat (cards, ambitions, tribute) use scripts/measure.ts; for keep durability use scripts/siege.ts.
for (let g = 0; g < games; g++) {
  const pers = [P[g % 3], P[(g + 1) % 3], P[(g + 2) % 3], P[(g + (g >> 1)) % 3]];
  const s = newGame({ seed: 1000 + g * 7, size: g % 2 ? 'medium' : 'small', pace: (process.argv[5] as any) ?? 'standard', difficulty: diff, tutorial: false, headless: true, personalities: pers });
  let dead = 0; const seen = new Set<number>();
  while (!s.over && s.tick < 40000) { step(s); if (s.tick % 25 === 0) { const d = s.kingdoms.filter(k => !k.alive).length; if (d > dead) { keepKills += d - dead; if (!dead) { firstKill += s.time; firstKillN++; } dead = d; } const m = Math.floor(s.time / 60); if (lead[m] && !seen.has(m)) { seen.add(m); lead[m].push(Math.max(...s.kingdoms.filter(k => k.alive).map(k => { const v = victoryInfo(s, k); return Math.max(v.conquest, v.cathedral, v.learning); }))); } } }
  const w = s.kingdoms[s.over!.winner];
  wins[w.personality] = (wins[w.personality] ?? 0) + 1; types[s.over!.type] = (types[s.over!.type] ?? 0) + 1; aims[w.ai.aim] = (aims[w.ai.aim] ?? 0) + 1; total += s.over!.time;
  for (const k of s.kingdoms) eras[k.era]++;
  if (process.argv[4]) console.log(g, s.over!.type, w.personality, w.ai.aim, (s.over!.time / 60).toFixed(1), s.kingdoms.map(k => `${k.personality[0]}${k.alive ? '' : '†'} e${k.era} p${k.pop} t${k.techs.length} P${prestige(s, k)}`).join(' | '));
}
console.log({ games, diff, wins, types, winnerAims: aims, avgMinutes: +(total / games / 60).toFixed(1), finalEras: eras, keepsFallenPerGame: +(keepKills / games).toFixed(2), firstKeepFallMin: firstKillN ? +(firstKill / firstKillN / 60).toFixed(1) : null, leaderProgress: Object.fromEntries(Object.entries(lead).map(([m, a]) => [m + 'min', a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) + ' (n' + a.length + ')' : '-'])), secs: (Date.now() - t0) / 1000 });
