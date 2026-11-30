// Headless check that auto-study can never deadlock: for each road (and none), the human's idle scholars alone must carry
// the realm to the Renaissance (and, on the Book road, through The Flowering). Every study is finished at once so the run is quick.
//   npx tsx scripts/study-roads.ts
import { newGame, step, techCost } from '../src/sim/sim';
import '../src/sim/ai';

let bad = 0;
for (const road of ['learning', 'cathedral', 'conquest', ''] as const) for (const seed of [3, 17, 41]) for (const excl of [false, true]) {
  const s = newGame({ seed, size: 'small', pace: 'standard', difficulty: 1, tutorial: false }); const k = s.kingdoms[0];
  (s as any).mis = { v: 1, ch: 3, road, done: [], skipped: [], chDone: [0, 1, 2], base: {}, since: {}, alert: null };
  // a player who took one of each forbidding pair early (the hardest case), or none
  if (excl) k.techs.push('folk_moots');
  let stuck = 0, last = '';
  while (s.time < 4000 && !s.over) { step(s); if (k.researching) { k.rprog = techCost(s, k.researching); if (k.researching === 'the_flowering') break; } const now = k.techs.join(); if (now === last) stuck += 0.2; else { stuck = 0; last = now; } if (stuck > 60) break; }
  const ok = k.era >= 3 && (road !== 'learning' || k.researching === 'the_flowering' || k.techs.includes('the_flowering') || k.techs.includes('printing_press'));
  if (!ok) bad++;
  console.log(`${road || 'none'} seed ${seed}${excl ? ' +folk_moots' : ''}: era ${k.era}, ${k.techs.length} studies, researching ${k.researching ?? '-'}${ok ? '' : '  <-- STALLED'} (last: ${k.techs.slice(-3).join(', ')})`);
}
console.log(bad ? `${bad} runs stalled` : 'no road deadlocks'); process.exit(bad ? 1 : 0);
