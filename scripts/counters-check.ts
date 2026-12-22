// Counters at equal cost: each intended counter wins a flat-ground fight keeping 25-50% of its strength.
//   npx tsx scripts/counters-check.ts [-v]
import assert from 'node:assert/strict';
import { newGame, step, declareWar, type Company } from '../src/sim/sim';
import '../src/sim/ai';
import { T, U, type UType } from '../src/sim/data';

export function fight(A: UType[], Bs: UType[], diff = 1, watch?: (s: import('../src/sim/sim').State) => void) {
  const s = newGame({ seed: 4242, size: 'medium', difficulty: diff, tutorial: false, headless: true });
  for (const k of s.kingdoms) { k.ai.next = 1e9; k.autoAb = false; k.human = false; }
  s.terrain.fill(T.GRASS); s.buildings = s.buildings.filter(b => b.type === 'keep'); s.bAt = s.bAt.map(id => s.buildings.some(b => b.id === id) ? id : 0);
  s.camps = []; s.generals = undefined;
  const cx = s.w / 2, cy = s.h / 2;
  declareWar(s, 0, 1);
  const side = (owner: number, list: UType[], dir: number) => list.forEach((type, i) => {
    // two ranks, spread as a company column would be
    const x = cx + dir * (3 + (U[type].range > 1.5 ? 1 : 0) + Math.floor(i / 6)), y = cy - 3 + (i % 6) + .5;
    const c: Company = { id: s.nextId++, owner, type, x, y, hp: U[type].hp, maxHp: U[type].hp, order: { kind: 'amove', tx: Math.floor(cx - dir * 3), ty: Math.floor(y), k: -1 }, path: [], repath: 0, fight: 0 };
    s.companies.push(c);
  });
  side(0, A, -1); side(1, Bs, 1);
  const hp = (o: number) => s.companies.filter(c => c.owner === o && c.route === undefined).reduce((a, c) => a + c.hp, 0);
  const fielded = (o: number) => s.companies.some(c => c.owner === o && c.route === undefined && c.rest === undefined);
  const t0 = s.time;
  while (s.time - t0 < 180 && fielded(0) && fielded(1)) {
    step(s); for (const k of s.kingdoms) k.ai.next = 1e9; watch?.(s);
    // the fight is fought out: a company that has arrived goes after the nearest foe still standing
    if (s.tick % 10 === 0) for (const c of s.companies) if (c.owner < 2 && c.order.kind === 'hold' && c.route === undefined && c.rest === undefined) {
      const e = s.companies.filter(e => e.owner !== c.owner && e.owner >= 0 && e.route === undefined).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
      if (e) c.order = { kind: 'amove', tx: Math.floor(e.x), ty: Math.floor(e.y), k: -1 };
    }
  }
  const full = (l: UType[]) => l.reduce((a, t) => a + U[t].hp, 0);
  return { a: hp(0) / full(A), b: hp(1) / full(Bs), t: Math.round(s.time - t0) };
}
export const cost = (t: UType) => Object.values(U[t].cost).reduce((a, b) => a + b!, 0);
const many = (t: UType, n: number) => Array<UType>(n).fill(t);
// pairs of near-equal cost: [counter, its count, victim, its count]. One squad-sized fight each; ground, nerve and abilities make
// single fights swing, so these are the measured reference fights, not a law for every size.
const PAIRS: [UType, number, UType, number][] = [
  ['archers', 5, 'militia', 8],
  ['militia', 5, 'knights', 2], ['militia', 10, 'knights', 4],
  ['knights', 4, 'archers', 6], ['knights', 5, 'archers', 8],
];
if (process.argv[1]?.includes('counters-check')) { for (const [a, n, b, m] of PAIRS) {
  const r = fight(many(a, n), many(b, m));
  assert(Math.abs(n * cost(a) / (m * cost(b)) - 1) < .06, `${a} and ${b} are not at equal cost`);
  const line = `${n} ${a} (${n * cost(a)}) vs ${m} ${b} (${m * cost(b)}): winner keeps ${Math.round(r.a * 100)}%, loser ${Math.round(r.b * 100)}%, ${r.t}s`;
  console.log(line);
  if (!process.argv.includes('-v')) assert(r.a >= .25 && r.a <= .5 && r.b < r.a / 2, line);
}
console.log('Counters passed at equal cost.'); }
