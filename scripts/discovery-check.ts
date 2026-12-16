// npx tsx scripts/discovery-check.ts
import assert from 'node:assert/strict';
import { newGame, resolveEvent, siteHook, step, techCost, type Site, type State } from '../src/sim/sim';
import { discoveredSites, siteReward } from '../src/sim/sites';

function realm() {
  const s = newGame({ seed: 1739, size: 'grand', difficulty: 1, tutorial: false });
  step(s);
  s.explored.fill(0);
  s.toasts = [];
  return s;
}
function reveal(s: State, v: Site) {
  s.explored[v.y * s.w + v.x] = 1;
  siteHook(s);
}
function visit(s: State, v: Site, owner = 0) {
  s.companies = [{ id: s.nextId++, owner, type: 'militia', x: v.x + .5, y: v.y + .5, hp: 100, maxHp: 100,
    order: { kind: 'hold', tx: v.x, ty: v.y, k: -1 }, path: [], repath: 0, fight: 0 }];
  siteHook(s);
}

{
  const s = realm();
  assert.equal(s.sites?.length, 16);
  assert.deepEqual(discoveredSites(s), []);
  const [visible, hidden] = s.sites!;
  hidden.seen = 1;
  reveal(s, visible);
  assert.deepEqual(discoveredSites(s), [visible]);
  s.explored.fill(1);
  assert.equal(discoveredSites(s).length, 16);
  delete s.sites;
  assert.deepEqual(discoveredSites(s), []);
}

for (const study of [null, 'crop_rotation']) {
  const s = realm(), k = s.kingdoms[0], v = s.sites!.find(p => p.sk === 'abbey')!;
  k.researching = study;
  reveal(s, v);
  const expected = study ? 'Finish Crop Rotation' : '+90 gold';
  assert.ok(s.toasts[0].text.includes(expected));
  assert.equal(s.toasts[0].go?.a, study ? 'atlas' : 'tab:learn');
  assert.ok(siteReward(v, s).includes(expected));
  siteHook(s);
  assert.equal(s.toasts.length, 1, 'discovery should only fire once');
  const gold = k.res.gold;
  visit(s, v);
  assert.equal(k.res.gold, gold + (study ? 0 : 90));
  assert.equal(k.rprog, study ? techCost(s, study) : 0);
  assert.deepEqual(discoveredSites(s), []);
}

{
  const s = realm(), k = s.kingdoms[0], v = s.sites!.find(p => p.sk === 'abbey')!;
  reveal(s, v);
  k.researching = 'feudalism';
  assert.equal(siteReward(v, s), 'Finish Swear the Oaths');
  visit(s, v);
  assert.equal(k.rprog, techCost(s, 'feudalism'));
}
{
  const s = realm(), k = s.kingdoms[0], v = s.sites!.find(p => p.sk === 'shrine')!;
  const gold = k.res.gold, loyalty = k.loyBuff;
  s.explored[v.y * s.w + v.x] = 1;
  assert.match(siteReward(v, s), /40 gold.*15 temporary loyalty/);
  visit(s, v);
  assert.equal(s.toasts.length, 1, 'instant reward should replace the discovery hint');
  assert.equal(k.res.gold, gold + 40);
  assert.equal(k.loyBuff - loyalty, 15);
}
{
  const s = realm(), k = s.kingdoms[0];
  const cache = s.sites!.find(p => p.sk === 'cache' && p.amt === 110)!;
  reveal(s, cache);
  assert.equal(siteReward(cache, s), '+110 ' + cache.res);
  k.era = 1;
  assert.equal(siteReward(cache, s), '+155 ' + cache.res);
  const before = k.res[cache.res!];
  visit(s, cache);
  assert.equal(k.res[cache.res!], before + 155);
  const hidden = s.sites!.find(p => p.sk === 'cache')!;
  s.toasts = [];
  visit(s, hidden, 1);
  assert.equal(s.toasts.length, 0, 'rival claim in the fog');
}
{
  const s = realm(), v = s.sites!.find(p => p.sk === 'village')!;
  s.explored[v.y * s.w + v.x] = 1;
  visit(s, v, 1);
  assert.equal(s.toasts.length, 1, 'no conflicting price when a rival arrives on discovery');
  assert.match(s.toasts[0].text, /Pay 60 gold/);
  assert.ok(!s.toasts[0].text.includes(s.kingdoms[1].name), 'unknown court remains anonymous');
}
// A ruler in any automated seat pays once, then waits a full minute for the cart.
for (const owner of [0, 1, 2]) {
  const s = realm(), k = s.kingdoms[owner], v = s.sites!.find(p => p.sk === 'village')!;
  s.headless = owner === 0;
  k.res.gold = 19;
  visit(s, v, owner);
  assert.equal(v.friend, undefined);
  assert.equal(k.res.gold, 19);
  k.res.gold = 20;
  visit(s, v, owner);
  assert.equal(v.friend, owner);
  assert.equal(k.res.gold, 0);
  s.time += 59;
  siteHook(s);
  assert.equal(k.res.gold, 0);
  s.time++;
  siteHook(s);
  assert.equal(k.res.gold, 15);
}
{
  const s = realm(), v = s.sites!.find(p => p.sk === 'village')!;
  visit(s, v);
  const rival = s.kingdoms[1], gold = rival.res.gold;
  visit(s, v, 1);
  assert.equal(s.event?.data.price, 20);
  assert.equal(v.friend, undefined);
  assert.equal(rival.res.gold, gold);
  resolveEvent(s, 0);
  assert.equal(v.friend, 0);
}
for (const rival of [undefined, 1]) {
  const s = realm(), k = s.kingdoms[0], v = s.sites!.find(p => p.sk === 'village')!;
  v.friend = rival;
  k.era = 2;
  reveal(s, v);
  const cost = rival ? 60 : 20;
  assert.equal(siteReward(v, s), `Pay ${cost} gold for 25 gold and 20 food per minute`);
  const gold = k.res.gold, food = k.res.food;
  visit(s, v);
  assert.equal(s.event?.data.price, cost);
  assert.match(siteReward(v, s), /^Pay/);
  resolveEvent(s, 0);
  assert.equal(k.res.gold, gold - cost);
  assert.equal(siteReward(v, s), 'Trading · 25 gold and 20 food per minute');
  s.time += 60;
  siteHook(s);
  assert.equal(k.res.gold, gold - cost + 25);
  assert.equal(k.res.food, food + 20);
}
{
  const s = realm(), v = s.sites!.find(p => p.sk === 'village')!;
  v.asked = s.time;
  s.time += 240;
  assert.match(siteReward(v, s), /Return in 1s/);
  s.time += 1;
  assert.match(siteReward(v, s), /^Pay 20 gold/);
}
{
  const s = realm(), k = s.kingdoms[0], v = s.sites!.find(p => p.sk === 'village')!;
  const g = s.generals![0];
  s.companies = [];
  Object.assign(g, { x: v.x + .5, y: v.y + .5, hp: 0 });
  reveal(s, v);
  assert.equal(Boolean(s.event), false, 'a fallen general cannot negotiate');
  g.hp = 100;
  siteHook(s);
  assert.equal(s.event?.id, 'village');
  assert.equal(s.event?.data.id, v.id);
  const gold = k.res.gold;
  resolveEvent(s, 0);
  siteHook(s);
  assert.equal(v.friend, 0);
  assert.equal(k.res.gold, gold - 20, 'the general pays once');
  assert.ok(!s.event, 'a friendly village does not ask twice');
}
console.log('Discovery fog, study previews, claims, era rewards, village trade, general visits and cooldown passed.');
