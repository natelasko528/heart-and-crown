// The news rules (src/news.ts): what reaches the map, what only goes to the log, and that danger and decisions are never lost.
import assert from 'node:assert/strict';
import { NewsFeed, tierOf, NEWS, type NewsToast, type NewsItem } from '../src/news';

let n = 0, t = 0;
const toast = (text: string, kind = 'info', extra: Partial<NewsToast> = {}): NewsToast => ({ n: ++n, t: ++t, text, kind, ...extra });
const tier = (text: string, kind: string) => tierOf({ text, kind });
for (const [text, kind] of [
  ['Wolfmark has declared war on you!', 'bad'], ['Wolfmark marches on you from the north: 2 knights.', 'bad'], ['Wolfmark is gathering 3 companies. They march on you in at least 45 seconds.', 'warn'],
  ['Scouts report Wolfmark\'s riders gathering to raid your farm.', 'warn'], ['The gate of your keep is under the ram. It will hold about 20 seconds.', 'bad'], ['Your Farm is under attack!', 'bad'],
  ['Raiders have landed from a barge. Defend your shore!', 'warn'], ['Staghold has begun The Flowering, a golden age of learning!', 'warn'], ['Some new warning nobody listed.', 'warn'], ['Some new bad news nobody listed.', 'bad'],
]) assert.equal(tier(text, kind), 'alert', text);
assert.equal(tier('Masonry mastered. Choose a new study.', 'good'), 'decide');
assert.equal(tierOf({ text: 'The larder is full.', kind: 'warn', go: { a: 'feast', label: 'Feast' } }), 'decide');
for (const [text, kind] of [['Spearmen are ready for orders.', 'good'], ['Your Spearmen scouts saw danger ahead and turned away.', 'info'], ['Wolfmark entered the Feudal Age.', 'info'], ['Staghold declared war on Wolfmark.', 'info'], ['Your Spearmen have bound their wounds and rejoin the raid.', 'info']])
  assert.equal(tier(text, kind), 'note', text);
assert.equal(tier('Your Spearmen were destroyed.', 'bad'), 'loss');
assert.equal(tier('Cottage upgraded to Townhouse.', 'good'), 'reward');
assert.equal(tier('Looted Staghold\'s Monastery · +40 gold', 'receipt'), 'reward');
assert.equal(tierOf({ text: "Victory. You lost 0 companies.", kind: "good", go: { a: "journal", label: "Journal" } }), "reward");
assert.equal(tierOf({ text: "Wayside shrine · +40 gold.", kind: "info", go: { a: "atlas", label: "Map" } }), "note");

// drive a feed the way ui.ts does: pick, draw, count time on screen
let now = 1000;
const run = (f: NewsFeed, ms: number, urgent = 1, brief = 1) => { const seen = new Set<NewsItem>(); for (let i = 0; i < ms; i += 250) { now += 250; const d = f.pick(now, urgent, brief); d.forEach(x => seen.add(x)); f.shown(d, now); } return [...seen]; };

{ // routine news is silent, rewards are brief, neither is counted
  const f = new NewsFeed(); run(f, 500);
  f.add(toast('Spearmen are ready for orders.', 'good'), now);
  assert.deepEqual(f.pick(now, 1, 1), []);
  const r = f.add(toast('Farm placed. Harvests begin once it is built.', 'good'), now);
  run(f, NEWS.life.reward - 500); assert.equal(r.done, false);
  run(f, 1000); assert.equal(r.done, true); assert.equal(f.unread(t).length, 0);
}
{ // repeats merge; a repeat within the gap does not come back, a later one does
  const f = new NewsFeed(); const a = f.add(toast('Your Spearmen were destroyed.', 'bad'), now);
  f.add(toast('Your Spearmen were destroyed.', 'bad'), now); assert.equal(f.items.length, 1); assert.equal(a.cnt, 2);
  run(f, 9000); f.add(toast('Your Spearmen were destroyed.', 'bad'), now); assert.equal(a.done, true);
  t += NEWS.repeat + 1; f.add(toast('Your Spearmen were destroyed.', 'bad'), now); assert.equal(a.done, false);
}
{ // every warning gets its turn on screen, however much arrives at once, and is counted until looked at
  const f = new NewsFeed(); run(f, 500);
  const alerts = ['Wolfmark has declared war on you!', 'Staghold has declared war on you!', 'Mobs are burning buildings.', 'The granaries are empty. Your people are starving.'].map(x => f.add(toast(x, 'bad'), now));
  for (let i = 0; i < 40; i++) f.add(toast(`Upgrade ${'x'.repeat(i)} done.`, 'good'), now);
  const seen = run(f, 40000);
  for (const a of alerts) assert(seen.includes(a), 'never shown: ' + a.text);
  assert.equal(f.unread(t).length, 4); f.read(alerts[0].n); assert.equal(f.unread(t).length, 3);
  f.readAll(); assert.equal(f.unread(t).length, 0);
}
{ // nothing is counted down while it is not on screen; old danger stops counting
  const f = new NewsFeed(); const a = f.add(toast('Your Farm is under attack!', 'bad'), now);
  for (let i = 0; i < 200; i++) { now += 1000; f.shown([], now); }
  assert.equal(a.done, false); assert.equal(f.unread(t).length, 1); assert.equal(f.unread(t + NEWS.stale + 1).length, 0);
  f.add(toast('The farm is fine.', 'good'), now, true); assert.equal(f.unread(t).length, 1);
}
{ // the log is bounded and routine news cannot push danger out of it
  const f = new NewsFeed(); f.add(toast('Your keep has fallen.', 'bad'), now);
  for (let i = 0; i < 500; i++) f.add(toast('Routine ' + 'y'.repeat(i), 'info'), now);
  assert(f.items.length <= NEWS.keep * 2); assert(f.items.some(i => i.text === 'Your keep has fallen.'));
}
console.log('news rules ok');
