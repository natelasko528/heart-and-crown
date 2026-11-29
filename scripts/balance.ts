// Headless balance run: AI kingdoms play each other across many seeds.
//   npx tsx scripts/balance.ts [games] [difficulty]
import { newGame, step, prestige } from '../src/sim/sim';
import '../src/sim/ai';
import type { Personality } from '../src/sim/data';
const games = +(process.argv[2] ?? 30), diff = +(process.argv[3] ?? 1);
const P: Personality[] = ['warlord', 'expansionist', 'merchant'];
const wins: Record<string, number> = {}, types: Record<string, number> = {}, aims: Record<string, number> = {}; let total = 0; const eras = [0, 0, 0, 0];
const t0 = Date.now();
for (let g = 0; g < games; g++) {
  const pers = [P[g % 3], P[(g + 1) % 3], P[(g + 2) % 3], P[(g + (g >> 1)) % 3]];
  const s = newGame({ seed: 1000 + g * 7, size: g % 2 ? 'medium' : 'small', pace: (process.argv[5] as any) ?? 'standard', difficulty: diff, tutorial: false, headless: true, personalities: pers });
  while (!s.over && s.tick < 30000) step(s);
  const w = s.kingdoms[s.over!.winner];
  wins[w.personality] = (wins[w.personality] ?? 0) + 1; types[s.over!.type] = (types[s.over!.type] ?? 0) + 1; aims[w.ai.aim] = (aims[w.ai.aim] ?? 0) + 1; total += s.over!.time;
  for (const k of s.kingdoms) eras[k.era]++;
  if (process.argv[4]) console.log(g, s.over!.type, w.personality, w.ai.aim, (s.over!.time / 60).toFixed(1), s.kingdoms.map(k => `${k.personality[0]}${k.alive ? '' : '†'} e${k.era} p${k.pop} t${k.techs.length} P${prestige(s, k)}`).join(' | '));
}
console.log({ games, diff, wins, types, winnerAims: aims, avgMinutes: +(total / games / 60).toFixed(1), finalEras: eras, secs: (Date.now() - t0) / 1000 });
