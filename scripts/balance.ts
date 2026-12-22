// Headless balance run: AI kingdoms play each other across many seeds.
//   npx tsx scripts/balance.ts [games] [difficulty]
import { newGame, step, prestige, victoryInfo } from '../src/sim/sim';
import '../src/sim/ai';
import * as SIM from '../src/sim/sim'; import { B } from '../src/sim/data';
{ const S: any = SIM; if (process.env.ECON_OFF) S.econCfg.ai = false; if (process.env.ECON_LEGACY) { S.econCfg.ai = false; S.econCfg.legacy = true; (B as any).granary.era = 1; } } // A/B: the economy pass switched off
import type { Personality } from '../src/sim/data';
const games = +(process.argv[2] ?? 30), diff = +(process.argv[3] ?? 1);
const P: Personality[] = ['warlord', 'expansionist', 'merchant'];
const wins: Record<string, number> = {}, types: Record<string, number> = {}, aims: Record<string, number> = {}; let total = 0; const eras = [0, 0, 0, 0];
const seats: Record<string, number> = {}, learn30: Record<string, number[]> = {}, winBy: Record<string, number> = {}; /* per-personality: seats played, learning a minute at minute 30, wins by road */
const t0 = Date.now(); let twoKeeps = 0, snow = 0, keepKills = 0, firstKill = 0, firstKillN = 0; const lead: Record<number, number[]> = { 30: [], 40: [], 50: [] }; // extra pacing measures
// For the human seat (cards, ambitions, tribute) use scripts/measure.ts; for keep durability use scripts/siege.ts.
const first = +(process.env.FIRST ?? 0); // skip to this game, so a long run can be split
for (let g = first; g < first + games; g++) {
  const pers = [P[g % 3], P[(g + 1) % 3], P[(g + 2) % 3], P[(g + (g >> 1)) % 3]];
  const s = newGame({ seed: 1000 + g * 7, size: g % 2 ? 'medium' : 'small', pace: (process.argv[5] as any) ?? 'standard', difficulty: diff, tutorial: false, headless: true, personalities: pers });
  let dead = 0; const seen = new Set<number>(); for (const k of s.kingdoms) seats[k.personality] = (seats[k.personality] ?? 0) + 1; let l30 = false;
  while (!s.over && s.tick < 40000) { step(s); if (!l30 && s.time >= 1800) { l30 = true; for (const k of s.kingdoms) if (k.alive) (learn30[k.personality] ??= []).push(k.rates.learning * 60); } if (s.tick % 25 === 0) { const d = s.kingdoms.filter(k => !k.alive).length; if (d > dead) { keepKills += d - dead; if (!dead) { firstKill += s.time; firstKillN++; } dead = d; } const m = Math.floor(s.time / 60); if (lead[m] && !seen.has(m)) { seen.add(m); lead[m].push(Math.max(...s.kingdoms.filter(k => k.alive).map(k => { const v = victoryInfo(s, k); return Math.max(v.conquest, v.cathedral, v.learning); }))); } } }
  const w = s.kingdoms[s.over!.winner]; { const gone = s.kingdoms.filter(k => !k.alive).length; if (gone >= 2) twoKeeps++; if (s.kingdoms.some(k => (k.stats.keeps ?? 0) >= 2)) snow++; } // round 8: games with two keeps fallen, and games where one realm took two
  wins[w.personality] = (wins[w.personality] ?? 0) + 1; types[s.over!.type] = (types[s.over!.type] ?? 0) + 1; aims[w.ai.aim] = (aims[w.ai.aim] ?? 0) + 1; total += s.over!.time;
  for (const k of s.kingdoms) eras[k.era]++; winBy[`${w.personality}/${s.over!.type}`] = (winBy[`${w.personality}/${s.over!.type}`] ?? 0) + 1;
  if (process.argv[4]) console.log(g, s.over!.type, w.personality, w.ai.aim, (s.over!.time / 60).toFixed(1), s.kingdoms.map(k => `${k.personality[0]}${k.alive ? '' : '†'} e${k.era} p${k.pop} t${k.techs.length} P${prestige(s, k)}`).join(' | '));
}
const av = (a: number[]) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : 0;
console.log({ games, diff, wins, types, winShare: Object.fromEntries(P.map(p => [p, `${Math.round((wins[p] ?? 0) / games * 100)}% of wins, ${((wins[p] ?? 0) / (seats[p] || 1) * 100).toFixed(0)}% per seat`])), winBy, learningPerMinAt30: Object.fromEntries(P.map(p => [p, av(learn30[p] ?? [])])), winnerAims: aims, avgMinutes: +(total / games / 60).toFixed(1), finalEras: eras, keepsFallenPerGame: +(keepKills / games).toFixed(2), gamesWithTwoKeepsFallen: twoKeeps, gamesOneRealmTookTwo: snow, firstKeepFallMin: firstKillN ? +(firstKill / firstKillN / 60).toFixed(1) : null, leaderProgress: Object.fromEntries(Object.entries(lead).map(([m, a]) => [m + 'min', a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) + ' (n' + a.length + ')' : '-'])), secs: (Date.now() - t0) / 1000 });
