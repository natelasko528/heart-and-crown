// Event-card check: every decision card must offer at least one choice the realm can take, in sampled states (real stores, and stores emptied with no soldiers).
//   npx tsx scripts/events.ts [games]
import { newGame, step, EVENTS, EVENT_POOL, eventTakeable } from '../src/sim/sim';
import '../src/sim/ai';
const games = +(process.argv[2] ?? 4); let checked = 0, bad = 0; const worst: Record<string, number> = {};
const data = (id: string, from: number) => ({ from, m: 2, amount: 200, paid: 0, truce: 300, g: 150, f: 100, t: 100, i: 40, n: 2, cost: { gold: 100 }, ks: [1], pay: [1], stone: 200, timber: 100, secs: 60, what: 'cathedral', patron: 'A patron', r: 200, id: 0, name: 'x' } as any);
for (let g = 0; g < games; g++) {
  const s = newGame({ seed: 500 + g, size: 'small', difficulty: g % 3, tutorial: false }); const h = s.kingdoms[0];
  while (!s.over && s.time < 2400) { step(s);
    if (s.tick % 1500 === 0) for (const mode of ['real', 'empty']) {
      const save = { ...h.res }, comps = s.companies.filter(c => c.owner === 0); if (mode === 'empty') { for (const r of Object.keys(h.res) as (keyof typeof h.res)[]) h.res[r] = 0; s.companies = s.companies.filter(c => c.owner !== 0); }
      for (const id of Object.keys(EVENTS)) { checked++; if (!eventTakeable(s, h, id, data(id, 1))) { bad++; worst[id] = (worst[id] ?? 0) + 1; } }
      if (mode === 'empty') { Object.assign(h.res, save); s.companies.push(...comps); }
    } }
}
console.log({ games, pool: EVENT_POOL.length, cards: Object.keys(EVENTS).length, checked, cardsWithNoTakeableChoice: bad, which: worst });
if (bad) process.exit(1);
