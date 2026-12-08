// Sim cost per tick: plays seeded games with the stand-in human (AI brain on seat 0) and reports ms per game-second.
//   npx tsx scripts/perf.ts [games] [difficulty] [minutes]
import { newGame, step, aiHook } from '../src/sim/sim';
import '../src/sim/ai';
const games = +(process.argv[2] ?? 3), diff = +(process.argv[3] ?? 1), mins = +(process.argv[4] ?? 40);
const per: Record<number, number[]> = {}; let total = 0, ticks = 0;
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: 3100 + g * 17, size: g % 2 ? 'medium' : 'small', pace: 'standard', difficulty: diff, tutorial: false });
  const h = s.kingdoms[0];
  while (!s.over && s.time < mins * 60) {
    const t0 = performance.now(); step(s); if (h.alive && s.time >= h.ai.next) aiHook(s, h); const dt = performance.now() - t0;
    total += dt; ticks++; const m = Math.floor(s.time / 300) * 5; (per[m] ??= []).push(dt);
  }
}
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
console.log('ms per tick (5 ticks = 1 game second), by 5-minute band:');
for (const [m, a] of Object.entries(per)) { const s = [...a].sort((x, y) => x - y); console.log(`  ${String(m).padStart(2)}-${+m + 5} min  avg ${avg(a).toFixed(3)}  p95 ${s[Math.floor(s.length * 0.95)].toFixed(3)}  max ${s[s.length - 1].toFixed(2)}`); }
console.log(`overall avg ${(total / ticks).toFixed(3)} ms/tick over ${ticks} ticks`);
