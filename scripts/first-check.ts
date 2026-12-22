// The first ten minutes: the scout waits for the player's own order, the first
// fight pays, the guard never appears where it does not belong, and setup
// choices survive a reload.
import assert from 'node:assert/strict';
import { OUTLAW } from '../src/sim/data';
import { companiesOf, newGame, orderCompany, spawnTutorialBandit, spawnTutorialGuard, step, type State } from '../src/sim/sim';
import '../src/sim/ai';

const opts = { seed: 1739, size: 'small', difficulty: 1, tutorial: true } as const;
const run = (s: State, seconds: number) => { for (let i = 0; i < seconds * 10; i++) step(s); };
const lesson = () => {
  const s = newGame({ ...opts }), scout = spawnTutorialBandit(s)!;
  assert.ok(scout, 'the scout appears');
  const toasts = s.toasts.length;
  spawnTutorialGuard(s, scout);
  assert.equal(s.toasts.length, toasts, 'the guard arrives without news');
  return { s, scout };
};
{
  const { s, scout } = lesson(), mine = companiesOf(s, 0);
  assert.equal(mine.length, 1);
  assert.ok(Math.hypot(mine[0].x - scout.x, mine[0].y - scout.y) > 1.4);
  spawnTutorialGuard(s, scout);
  assert.equal(companiesOf(s, 0).length, 1, 'only one guard');
  run(s, 15);
  assert.equal(scout.hp, scout.maxHp, 'nothing happens until you give the order');
  const gold = s.kingdoms[0].res.gold, rate = () => s.companies.some(c => c.id === scout.id);
  orderCompany(s, mine[0], { kind: 'attack', tt: 'c', tx: Math.floor(scout.x), ty: Math.floor(scout.y), k: -1, id: scout.id });
  for (let i = 0; i < 90 && rate(); i++) run(s, 1);
  assert.ok(!rate(), 'the scout falls within 90 seconds');
  assert.ok(companiesOf(s, 0).length === 1, 'the guard survives');
  assert.ok(s.kingdoms[0].res.gold >= gold + OUTLAW.tutorial.loot, 'the first fight pays');
  assert.ok(s.toasts.some(t => t.text.startsWith('Your men cut down')));
}
for (const change of [(s: State) => { s.tut = -1; }, (s: State) => { s.multiplayer = true; }]) {
  const s = newGame({ ...opts }), scout = spawnTutorialBandit(s)!;
  change(s);
  spawnTutorialGuard(s, scout);
  assert.equal(companiesOf(s, 0).length, 0, 'no guard outside the solo tutorial');
}
// Setup memory runs against a stand-in for browser storage.
const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } } });
const { applySetup, keepChoice } = await import('../src/court');
const o = {} as Parameters<typeof applySetup>[0];
applySetup(o);
assert.deepEqual([o.difficulty, o.size, o.pace, o.tutorial], [1, 'small', 'standard', true], 'first-timer defaults');
store.set('hc_tut_done', '1');
applySetup(o);
assert.equal(o.tutorial, false, 'a returning player is not taught again');
Object.assign(o, { difficulty: 2, size: 'large', pace: 'short' });
for (const key of ['difficulty', 'size', 'pace'] as const) keepChoice(o, key);
const again = {} as typeof o;
applySetup(again);
assert.deepEqual([again.difficulty, again.size, again.pace], [2, 'large', 'short'], 'choices survive a reload');
store.set('hc_setup', '{"size":"enormous","difficulty":9}');
applySetup(again);
assert.deepEqual([again.difficulty, again.size], [1, 'small'], 'bad stored values fall back');
console.log('First ten minutes: scout, guard, loot and remembered setup passed.');
