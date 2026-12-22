// npx tsx scripts/opponent-check.ts
import assert from 'node:assert/strict';
import { beginAttack } from '../src/sim/battle';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { intent } from '../src/sim/diplo';
import { aiProjects } from '../src/sim/projects';
import { ANSWER, DT, OUTLAW, T, U, SELLSWORDS, type UType } from '../src/sim/data';
import {
  aiHook, bribePrice, buyOut, callLevy, companiesOf, declareWar, demolish, EVENTS, getB, hurtCompany, makePeace, newGame, orderCompany,
  hostPrice, leaguePrice, nextTribute, peacePrice, tributeDemand,
  offerEvent, placeBuilding, resolveEvent, reveal, sendGift, signPact, step, type Company, type Kingdom, type State,
} from '../src/sim/sim';
import '../src/sim/ai';

function arena(difficulty = 2, start = 1200) {
  const s = newGame({ seed: 77877, size: 'small', difficulty, tutorial: false,
    personalities: ['expansionist', 'warlord', 'expansionist'] });
  s.terrain.fill(T.GRASS);
  s.companies = [];
  s.camps = [];
  s.time = start;
  s.tick = Math.round(start / DT);
  s.nextEventAt = 1e6;
  for (const k of s.kingdoms) {
    k.ai.next = 1e6;
    k.ai.aim = 'conquest';
    k.rates.capCompanies = 10;
    k.nextCalamity = 1e6;
  }
  const [h, a, b] = s.kingdoms;
  declareWar(s, h.id, a.id);
  a.ai.target = h.id;
  return { s, h, a, b };
}
function company(s: State, k: Kingdom, type: UType, x = k.hx, y = k.hy) {
  const c: Company = {
    owner: k.id, id: s.nextId++, x: x + 0.5, y: y + 0.5, type,
    hp: U[type].hp, maxHp: U[type].hp, order: { kind: 'hold', tx: x, ty: y, k: -1 },
    fight: 0, repath: 0, path: [],
  };
  s.companies.push(c);
  return c;
}
// Unseen camps must not influence a court. A scout can report a site and
// return home. The report survives a reload, but cannot identify a new site.
for(const seed of [41,43,47]) for(const range of [10,14]){
  const s=newGame({seed,size:'small',difficulty:2,tutorial:false,personalities:['expansionist','warlord','merchant']});
  s.terrain.fill(T.GRASS);
  const a=s.kingdoms[1], x=a.hx+(a.hx<s.w/2?range:-range);
  const scout=company(s,a,'militia');
  company(s,a,'militia'); company(s,a,'militia');
  const camp={id:s.nextId++,kind:'camp' as const,x,y:a.hy,hp:200,maxHp:200,next:600,gar:0};
  s.camps=[camp];
  const sight=new Uint8Array(s.w*s.h);
  reveal(s,sight,1);
  assert(!sight[camp.y*s.w+camp.x]);
  const attacking=()=>companiesOf(s,1).some(c=>c.order.kind==='attack'&&c.order.id===camp.id);
  aiHook!(s,a);
  assert(!attacking());
  scout.x=x+.5;
  aiHook!(s,a);
  assert(attacking());
  assert.deepEqual(a.ai.knownCamps,[camp.id]);
  scout.x=a.hx+.5;
  aiHook!(s,a);
  assert.deepEqual(a.ai.knownCamps,[camp.id]);
  assert(canResume(JSON.parse(JSON.stringify(s))));
  s.camps=[{...camp,id:s.nextId++}];
  aiHook!(s,a);
  assert.deepEqual(a.ai.knownCamps,[]);
}
// The same private pledge cannot trigger an alliance before contact.
for(const seed of [713,2801,6679]) for(const contact of [true,false]){
  const s=newGame({seed,size:'small',difficulty:2,tutorial:false,personalities:['expansionist','expansionist','merchant']});
  const [h,r]=s.kingdoms;
  s.time=750;
  s.met=contact?[r.id]:[];
  h.road='conquest';
  r.ai.aim='learning';
  aiHook!(s,r);
  assert.equal(!!s.pact[1][2],contact);
}
function host(s: State, k: Kingdom) {
  for (let i = 0; i < 10; i++) company(s, k, i < 3 ? 'siege' : 'militia', k.hx + i % 3, k.hy + Math.floor(i / 3));
}
function barracks(s: State, k: Kingdom) {
  k.era = 2;
  k.pop = 20;
  k.techs = ['fletching', 'iron_working', 'knighthood'];
  k.res = { food: 150, timber: 200, stone: 0, iron: 100, gold: 100 };
  for (let x = 1; x <= 3; x++) placeBuilding(s, k, 'barracks', k.hx - x, k.hy, true);
  // Keep the builder busy so the whole budget is available for this decision.
  for (const y of [-1, 1]) placeBuilding(s, k, 'cottage', k.hx - 1, k.hy + y, true)!.prog = 0.5;
}

// With the same random stream, a hidden change to a distant army has no effect.
// Once seen, the same soldiers draw the expected counter.
function recruit(type: UType, visible: boolean) {
  const { s, h, a } = arena();
  barracks(s, a);
  company(s, h, type, visible ? a.hx + 4 : h.hx, visible ? a.hy : h.hy);
  const explored = s.explored.slice();
  aiHook(s, a);
  assert.deepEqual(s.explored, explored, 'a rival scout revealed terrain for the player');
  assert.equal(a.training.length, 1);
  return a.training[0].type;
}
assert.equal(recruit('militia', false), recruit('knights', false));
assert.equal(recruit('militia', true), 'archers');
assert.equal(recruit('knights', true), 'militia');

// Both siege trains are inside the alert radius. Only the one actually
// spotted by the defenders may hold the outgoing wave at home.
for (const visible of [false, true]) {
  const { s, h, a } = arena();
  a.res.timber = a.res.stone = 0;
  for (let i = 0; i < 5; i++) company(s, a, 'militia');
  const x = a.hx + (a.hx < s.w / 2 ? 1 : -1) * (visible ? 4 : 6);
  for (let i = 0; i < 2; i++) company(s, h, 'siege', x, a.hy);
  const sight = new Uint8Array(s.explored.length);
  reveal(s, sight, a.id);
  assert.equal(Boolean(sight[a.hy * s.w + x]), visible);
  for (let i = 0; i < 35; i++) { aiHook(s, a); s.time++; }
  assert.equal(companiesOf(s, a.id).some(c => c.order.kind === 'amove'), !visible);
}

// The only potential target is a distant, unmet court. Vary its private
// treasury and army independently, then bring the same army into sight.
function ultimatum(seed = 41, start = 630) {
  const s = newGame({ seed, size: 'small', difficulty: 2, tutorial: false,
    personalities: ['expansionist', 'warlord', 'merchant'] });
  const [h, a, b] = s.kingdoms;
  s.time = start;
  s.tick = Math.round(start / DT);
  s.companies = [];
  s.camps = [];
  s.truce[a.id][b.id] = s.truce[b.id][a.id] = start + 1000;
  a.ai.aim = 'conquest';
  for (let i = 0; i < 5; i++) company(s, a, 'militia');
  const sight = new Uint8Array(s.explored.length);
  reveal(s, sight, a.id);
  assert(!s.met?.includes(a.id) && !sight[h.hy * s.w + h.hx]);
  return { s, h, a, b };
}
for (const seed of [41, 43, 47]) {
  for (const gold of [60, 1000]) for (const knights of [0, 8]) {
    const { s, h, a } = ultimatum(seed);
    h.res.gold = gold;
    for (let i = 0; i < knights; i++) company(s, h, 'knights');
    aiHook(s, a);
    assert.equal(s.event?.id, 'tribute');
    assert.equal(s.event.data.amount, 60);
    assert.equal(s.event.data.amount, nextTribute(s));
    assert.equal(a.ai.reports?.[h.id], undefined);
  }
  const { s, h, a } = ultimatum(seed);
  for (let i = 0; i < 8; i++) company(s, h, 'knights', a.hx + 2, a.hy);
  aiHook(s, a);
  assert(!s.event && !s.war[a.id][h.id], 'visible knights failed to deter a demand');
  // One lingering company cannot keep the report of eight fresh forever.
  for (const c of companiesOf(s, h.id).slice(1)) { c.x = h.hx + 0.5; c.y = h.hy + 0.5; }
  const restored: State = JSON.parse(JSON.stringify(s));
  const rival = restored.kingdoms[a.id];
  assert(looksLikeSave(restored) && canResume(restored));
  restored.time += 89;
  aiHook(restored, rival);
  assert.equal(restored.event?.id, undefined, 'the report was forgotten on reload');
  restored.time++;
  aiHook(restored, rival);
  assert.equal(restored.event?.id, 'tribute');
  assert.equal(restored.event.data.amount, 60);
  rival.ai.reports![h.id].power = -1;
  assert(!looksLikeSave(restored));
}
// With two eligible targets, the nearer kingdom is preferred until the
// scouts actually see its army. No one knows what is hidden at either keep.
for (const position of ['none', 'home', 'front']) {
  const { s, h, a, b } = ultimatum();
  s.truce[a.id][b.id] = s.truce[b.id][a.id] = 0;
  if (position !== 'none') for (let i = 0; i < 8; i++)
    company(s, h, 'knights', position === 'front' ? a.hx + 2 : h.hx, position === 'front' ? a.hy : h.hy);
  aiHook(s, a);
  assert.equal(s.event?.id, position === 'front' ? undefined : 'tribute');
  assert.equal(s.war[a.id][b.id], Number(position === 'front'));
}
// A scout can report the towers at a defended keep. Towers in the fog
// cannot deter an envoy, even if the two rulers have already met.
for (const scout of [false, true]) {
  const { s, h, a } = ultimatum();
  s.met = [a.id];
  for (let i = 0; i < 4; i++) company(s, h, 'militia', a.hx + 2, a.hy);
  for (const dx of [-1, 0, 1]) placeBuilding(s, h, 'tower', h.hx + dx, h.hy + 1, true);
  if (scout) Object.assign(companiesOf(s, a.id)[0], { x: h.hx + 0.5, y: h.hy + 2.5 });
  aiHook(s, a);
  assert.equal(s.event?.id, scout ? undefined : 'tribute');
  assert.equal(a.warn.pause === s.time, scout);
}
// The reserve agrees with the actual offer, even after the price stops rising.
{
  const { s, h, a } = ultimatum();
  h.era = 1;
  for (const [paid, price] of [100, 160, 220, 280, 280].entries()) {
    a.ai.paid = paid;
    assert.equal(tributeDemand(s, a, h), price);
    assert.equal(nextTribute(s), price);
  }
  aiHook(s, a);
  assert.equal(s.event?.data.amount, 280);
  assert.doesNotMatch(EVENTS.tribute.text(s, s.event!.data), /more than last time/);
}
// Late hosts, leagues and peace negotiations use stable terms too.
for (const gold of [60, 4000]) {
  const { s, h, a } = ultimatum(41, 1560);
  h.res.gold = gold;
  h.era = 2;
  company(s, a, 'siege');
  company(s, a, 'siege');
  for (let i = 0; i < 8; i++) company(s, h, 'knights');
  aiHook(s, a);
  assert.equal(s.event?.id, 'lastpush');
  assert.equal(s.event.data.amount, hostPrice(h));
  assert.equal(s.event.data.amount, 700);
  assert.equal(leaguePrice(s, [a], h), 220);
  s.coalPaid = 1;
  assert(leaguePrice(s, [a], h) > 220);
}
// Visible defenders can deter both invasions. Hidden companies may
// not affect the early declaration when the courts have yet to meet.
for (const start of [960, 1560]) {
  const { s, h, a } = ultimatum(41, start);
  company(s, a, 'siege');
  company(s, a, 'siege');
  h.res.gold = 4000;
  for (let i = 0; i < 8; i++) company(s, h, 'knights', a.hx + 2, a.hy);
  aiHook(s, a);
  assert.equal(s.war[a.id][h.id], 0);
  if (start === 960) {
    for (const c of s.companies) if (c.owner===0) { c.x=h.hx+.5; c.y=h.hy+.5; }
    s.time+=10;
    aiHook(s,a);
    assert.equal(s.war[a.id][h.id],1);
    console.log('King invasion deterred by visible knights at minute 16, resumed after withdrawal');
  }
  assert(!s.event && !s.toasts.some(t => /treasury/.test(t.text)));
}
for (const visible of [false, true]) {
  const { s, h, a } = ultimatum();
  declareWar(s, h.id, a.id);
  s.time += 430;
  a.res.gold = 1000;
  for (let i = 0; i < 8; i++) company(s, h, 'knights', visible ? a.hx + 2 : h.hx, visible ? a.hy : h.hy);
  const price = peacePrice(s, h, a);
  h.res.gold = 4000;
  assert.equal(peacePrice(s, h, a), price);
  aiHook(s, a);
  assert.equal(s.event?.id, 'peace_offer');
  assert.equal(s.event.data.gold, visible ? 60 : 0);
  if (!visible) {
    assert.equal(peacePrice(s, h, a), price);
    s.met = [a.id];
    assert(peacePrice(s, h, a) < price, 'after contact the public army comparison should count in peace talks');
  }
}

// Only Wolfmark can hire outlaws here. Put the farm four tiles north of
// the keep, outside its bowshot. Camp raiders and normal armies are absent.
function border(difficulty = 2) {
  const s = newGame({ seed: 51171, size: 'small', difficulty, tutorial: false,
    personalities: ['expansionist', 'warlord', 'merchant'] });
  const [h, a, b] = s.kingdoms;
  s.terrain.fill(T.GRASS);
  s.camps = [];
  s.time = s.graceUntil + OUTLAW.probeFirst - 10;
  s.tick = Math.round(s.time / DT);
  s.nextEventAt = 1e6;
  for (const k of s.kingdoms) k.ai.next = k.nextCalamity = 1e6;
  signPact(s, h.id, b.id);
  const farm = placeBuilding(s, h, 'farm', h.hx, h.hy - 4, true)!;
  const seen = new Uint8Array(s.w * s.h);
  reveal(s, seen, a.id);
  assert.equal(seen[farm.y * s.w + farm.x], 0);
  const scout = () => { company(s, a, 'militia', farm.x - 4, farm.y).stance = 2; };
  return { s, a, h, farm, scout };
}
function payTribute(s: State) {
  const [h, a] = s.kingdoms, before = h.res.gold;
  assert.ok(offerEvent(s, 'tribute', { from: a.id, amount: 60, truce: 300, paid: 0 }));
  resolveEvent(s, 0);
  assert.equal(h.res.gold, before - 60);
  assert.equal(s.truce[0][a.id], s.time + 300);
}
for (const difficulty of [0, 1, 2]) {
  const { s, a, farm, scout } = border(difficulty);
  payTribute(s);
  const until = s.truce[0][a.id];
  while (s.time + DT < until) {
    if (s.tick === Math.round((until - 260) / DT)) scout(); // even a visible farm is safe
    step(s);
    assert.ok(!s.probe && !s.companies.some(c => c.paid !== undefined));
    assert.equal(farm.hp, farm.maxHp);
  }
  while (!s.probe && s.time < until + 40) step(s);
  assert.equal(s.probe?.by, a.id, 'the rival should be able to hire again after expiry');
}
for (const obstacle of ['fog', 'gold', 'marriage', 'rebuilding', 'envoy']) {
  const { s, a, h, scout } = border();
  if (obstacle !== 'fog') scout();
  if (obstacle === 'gold') a.res.gold = 0;
  if (obstacle === 'marriage') { a.ai.wed = 1; s.rel[a.id][0] = 10; }
  if (obstacle === 'rebuilding') h.rebuildUntil = s.time + 120;
  if (obstacle === 'envoy') assert.ok(offerEvent(s, 'lastpush', { from: a.id, amount: 400 }));
  for (let i = 0; i < 40 / DT; i++) step(s);
  assert.ok(!s.probe && !s.companies.some(c => c.paid !== undefined), obstacle);
}
{
  const { s, a, h, farm, scout } = border();
  scout();
  const start = s.time;
  while (!s.probe && s.time < start + 20) step(s);
  const report = s.toasts.find(t => t.text.includes('outlaw bands'));
  assert.ok(report && s.probe);
  assert.match(report.text, /Wolfmark.*2 outlaw bands.*Farm.*30 seconds.*Post troops/);
  assert.deepEqual([report.x, report.y, report.go?.a], [farm.x, farm.y, 'tab:army']);
  assert.ok(canResume(s));
  const resumed: State = JSON.parse(JSON.stringify(s));
  const defended = structuredClone(s);
  defended.kingdoms[0].pop = 10;
  assert.equal(callLevy(defended, defended.kingdoms[0], getB(defended, farm.id)), '');
  const control = structuredClone(s);
  control.probe = undefined;
  signPact(s, h.id, a.id); // a new deal during the warning cancels the launch
  const paid = (x: State) => x.companies.filter(c => c.paid === a.id);
  while (!paid(resumed).length && resumed.time < report.t + 35) {
    step(s); step(control); step(resumed);
  }
  assert.ok(resumed.time - report.t >= 30);
  assert.ok(!s.probe && !paid(s).length);
  assert.equal(paid(resumed).length, 2);
  assert.ok(paid(resumed).every(c => c.order.id === farm.id));
  const closed = (x: State) => x.toasts.filter(t => t.text.includes('Outlaw raid over.'));
  // Another realm may intercept both companies. Only the last one ends
  // the alert, and the news must not credit the player for the interception.
  const intercepted = structuredClone(resumed);
  for (const remaining of [1, 0]) {
    hurtCompany(intercepted, paid(intercepted)[0], 1e4, 2);
    assert.equal(closed(intercepted).length, 1 - remaining);
  }
  assert.equal(closed(intercepted)[0].text, 'Outlaw raid over. Your Farm still stands.');
  const abandoned = structuredClone(resumed);
  demolish(abandoned, getB(abandoned, farm.id)!);
  for (const c of paid(abandoned)) hurtCompany(abandoned, c, 1e4, 2);
  assert.equal(closed(abandoned).length, 0);
  assert.equal(control.kingdoms[a.id].res.gold - resumed.kingdoms[a.id].res.gold, 2 * OUTLAW.probeGold);
  while (!paid(resumed).some(c => c.swing?.target.id === farm.id) && resumed.time < report.t + 55) step(resumed);
  assert.ok(paid(resumed).some(c => c.swing?.target.id === farm.id));
  const protectedSave: State = JSON.parse(JSON.stringify(resumed));
  payTribute(protectedSave);
  for (let i = 0; i < 10 / DT; i++) { step(resumed); step(protectedSave); }
  assert.ok(getB(resumed, farm.id)!.hp < farm.maxHp, 'the unopposed raid never struck');
  assert.equal(getB(protectedSave, farm.id)!.hp, farm.maxHp, 'a saved blow landed after tribute was paid');
  assert.equal(paid(protectedSave).length, 0);
  assert.equal(protectedSave.toasts.filter(t => t.text.includes('hired raiders have stood down')).length, 1);
  assert.equal(closed(protectedSave).length, 0);
  while (defended.time < report.t + 90) {
    step(defended);
    assert.equal(getB(defended, farm.id)!.hp, farm.maxHp, 'a levy posted on warning failed to protect the farm');
  }
  assert.ok(defended.toasts.some(t => t.text.includes('Wolfmark paid')), 'the defenders never faced raiders');
  assert.equal(closed(defended).length, 1);
  assert.deepEqual([closed(defended)[0].x, closed(defended)[0].y], [farm.x, farm.y]);
}

{
  const { s, a } = arena();
  barracks(s, a);
  for (let i = 0; i < 8; i++) company(s, a, 'militia');
  aiHook(s, a);
  assert.equal(a.researching, 'siege_engineering');
  assert.equal(a.training.length, 0, 'last two slots filled before the engineers arrived');
  a.techs.push('siege_engineering');
  aiHook(s, a);
  assert.equal(a.training[0].type, 'siege');
  assert.equal(a.res.gold, 100 - U.siege.cost.gold!);
  company(s, a, 'militia');
  a.res.gold = 1000;
  aiHook(s, a);
  assert.equal(a.res.gold, 1000 - SELLSWORDS.siege, 'a hired crew must be paid for');
  assert.equal(companiesOf(s, a.id).filter(c => c.type === 'siege').length, 1);
  aiHook(s, a);
  assert.equal(a.res.gold, 1000 - SELLSWORDS.siege);
}

{
  const { s, h, a, b } = arena();
  declareWar(s, h.id, b.id);
  b.ai.target = h.id;
  host(s, a);
  host(s, b);
  const school = placeBuilding(s, h, 'university', h.hx + 1, h.hy, true)!;
  const spire = placeBuilding(s, h, 'cathedral', h.hx - 1, h.hy, true)!;
  spire.stage = 1;
  spire.prog = 0;
  const visible = new Uint8Array(s.explored.length);
  reveal(s, visible, a.id);
  assert.equal(visible[school.y * s.w + school.x], 0);
  assert.equal(visible[spire.y * s.w + spire.x], 0);
  for (let i = 0; i < 100; i++) {
    aiHook(s, a);
    aiHook(s, b);
    s.time++;
  }
  assert.ok(a.waveWarnT && b.waveWarnT && a.ai.marchedAt && b.ai.marchedAt);
  assert.ok(a.ai.marchedAt - a.waveWarnT >= 25 && b.ai.marchedAt - b.waveWarnT >= 25);
  assert.ok(b.waveWarnT - a.ai.marchedAt >= 35, 'second host drowned out the first warning');
  assert.ok(b.ai.marchedAt - a.ai.marchedAt >= 35);
  assert.ok(s.companies.some(c => c.order.kind === 'amove'), 'no troops set out to scout');
  assert.ok(!s.companies.some(c => c.order.kind === 'raid' || c.order.kind === 'assault'));
  const scout = companiesOf(s, a.id).find(c => c.order.kind === 'amove')!;
  scout.x = school.x + 3.5;
  scout.y = school.y + 0.5;
  aiHook(s, a);
  assert.ok(companiesOf(s, a.id).some(c => c.order.kind === 'raid' && c.order.id === school.id));
  spire.stage = 2; // pilgrims reveal the site even to the other court
  aiHook(s, b);
  assert.ok(companiesOf(s, b.id).some(c => c.order.kind === 'raid' && c.order.id === spire.id));
  assert.equal(JSON.parse(JSON.stringify(s)).kingdoms[a.id].ai.marchedAt, a.ai.marchedAt);
}
{
  const { s, a, h } = arena();
  const farm = placeBuilding(s, h, 'farm', h.hx + 1, h.hy, true)!;
  const c = company(s, a, 'militia');
  orderCompany(s, c, { kind: 'raid', k: h.id, id: farm.id, tx: farm.x, ty: farm.y });
  demolish(s, farm);
  placeBuilding(s, h, 'farm', h.hx + 2, h.hy, true);
  step(s);
  assert.equal(c.order.kind, 'recall', 'a fallen raid target exposed another hidden building');
}

// Reinforcements and a one-for-one swap to siege each require a fresh report.
// The company trained after departure waits for another announced march.
for (const difficulty of [1, 2]) {
  const { s, a } = arena(difficulty);
  a.rates.capCompanies = 4;
  for (let i = 0; i < 4; i++) company(s, a, 'militia');
  aiHook(s, a);
  assert.equal(a.waveN, 3);
  assert.equal(a.waveSiege, 0);
  assert.equal(companiesOf(s, a.id).filter(c => c.order.kind === 'guard').length, 3);

  s.time += 25;
  for (let i = 0; i < 3; i++) company(s, a, 'militia');
  aiHook(s, a);
  assert.equal(a.ai.marchedAt, undefined);
  assert.equal(a.waveN, 5);
  assert.equal(a.waveWarnT, s.time);

  s.time += 25;
  s.companies.pop();
  company(s, a, 'siege');
  aiHook(s, a);
  assert.equal(a.ai.marchedAt, undefined);
  assert.equal(a.waveWarnT, s.time);
  assert.equal(a.waveSiege, 1);
  const update = s.toasts[s.toasts.length - 1];
  assert.match(update.text, /Reinforcements! .*gathering 5 companies, including 1 trebuchet/);
  assert.equal(update.go?.a, 'tab:army');
  s.time += 24;
  aiHook(s, a);
  assert.equal(a.ai.marchedAt, undefined);
  s.time++;
  aiHook(s, a);
  assert.equal(a.ai.marchedAt, s.time);
  assert.match(s.toasts[s.toasts.length - 1].text, /4 spearmen, 1 trebuchet/);
  assert.match(intent(s, a), /Marching.*5 companies/);
  const restored: State = JSON.parse(JSON.stringify(s));
  const rival = restored.kingdoms[a.id];
  const recruit = company(restored, rival, 'siege');
  aiHook(restored, rival);
  assert.equal(recruit.order.kind, 'hold');
  const marching = companiesOf(restored, rival.id).filter(c => c.order.kind === 'amove');
  assert.equal(marching.length, 5);
  assert.deepEqual(marching.map(c => c.id), rival.ai.waveGo?.ids);
  // A march to a muster point carries no enemy ID. A defensive company
  // moving back home is not part of the host.
  rival.ai.muster = { k: 0, x: 1, y: 1, t: restored.time };
  for (const c of [...marching, recruit]) c.order = { kind: 'amove', tx: 1, ty: 1, k: -1 };
  assert.match(intent(restored, rival), /Marching.*5 companies/);
  for (const c of marching) c.order.kind = 'hold';
  assert.match(intent(restored, rival), /Massing troops/);
}

// Knight: a host with engines raids for the first 90 seconds of a war, then storms the keep it can see.
{
  const { s, h, a } = arena(1);
  host(s, a);
  for (const x of s.explored.keys()) s.explored[x] = 1;
  const stormed = () => companiesOf(s, a.id).some(c => c.order.kind === 'assault' && c.order.k === h.id);
  const since = s.time;
  while (s.time - since < 90) { aiHook(s, a); assert.ok(!stormed(), 'stormed without the raiding warning'); s.time++; }
  for (let i = 0; i < 200 && !stormed(); i++) { aiHook(s, a); s.time++; }
  assert.ok(stormed(), 'a Knight host with engines never stormed');
}

// King, war at 24:00. The first wave is already outside the keep when
// the envoy arrives at 26:00. Let the clock run almost to zero, then fork
// the save to check both late payment and a real assault after expiry.
{
  const { s, a, h } = arena(2, 1440);
  host(s, a);
  a.ai.next = s.time;
  a.res = { food: 500, timber: 0, iron: 0, gold: 500, stone: 0 };
  h.res.gold = 1500;
  while (!s.event && s.time < 1570) step(s);
  assert.equal(s.event?.id, 'lastpush');
  const march = a.ai.marchedAt, until = s.event.until;
  assert.ok(march && march < s.time && a.ai.waveGo);
  assert.equal(until - s.time, 150);
  const keep = getB(s, h.keepId)!;
  while (!s.over && s.time < until - 1) {
    step(s);
    assert.equal(keep.hp, keep.maxHp, 'the keep was hit before the envoy left');
    assert.equal(a.ai.marchedAt, march, 'another wave set out during the offer');
  }
  const paid: State = JSON.parse(JSON.stringify(s));
  resolveEvent(paid, 0);
  assert.equal(paid.war[h.id][a.id], 0);
  assert.equal(paid.truce[h.id][a.id], paid.time + 600);
  while (!paid.over && paid.time < until + 180) step(paid);
  assert.equal(getB(paid, h.keepId)?.hp, keep.maxHp);
  // Hurt companies fall back and heal before the host sets out again, so allow it one more muster.
  while (!s.over && keep.hp === keep.maxHp && s.time < until + 180) step(s);
  assert.ok(s.time >= until && keep.hp < keep.maxHp, 'the host must strike after the deadline');
}

// The first-wave timer of a fresh war must respect the envoy even if the
// card is paused after the scouts report, then answered between AI turns.
for (const difficulty of [1, 2]) {
  const { s, a } = arena(difficulty, ANSWER.push[difficulty] * 60);
  host(s, a);
  aiHook(s, a);
  assert.equal(s.event?.id, 'lastpush');
  const until = s.event.until;
  assert.equal(a.waveAt, until);
  s.time = until - 35;
  aiHook(s, a);
  assert.equal(a.waveWarnT, s.time);
  s.event.until += 45;
  s.time = until + 1;
  aiHook(s, a);
  assert.equal(a.ai.marchedAt, undefined);
  assert.equal(a.ai.pushWhen, s.event.until);
  s.event.until += 2;
  const extended = s.event.until;
  resolveEvent(s, 3);
  const resumed: State = JSON.parse(JSON.stringify(s)), rival = resumed.kingdoms[a.id];
  resumed.time = extended - 1;
  aiHook(resumed, rival);
  assert.equal(rival.ai.marchedAt, undefined);
  resumed.time = extended;
  aiHook(resumed, rival);
  assert.equal(rival.ai.marchedAt, extended);
}

// A peacetime ultimatum counts as the warning for the ensuing war.
{
  const { s, a, h, b } = arena();
  makePeace(s, h.id, a.id);
  s.time = 1560;
  s.truce[a.id][b.id] = s.truce[b.id][a.id] = s.time + 600;
  a.ai.target = -1;
  host(s, a);
  aiHook(s, a);
  assert.equal(s.event?.id, 'lastpush');
  const until = s.event.until;
  resolveEvent(s, 3);
  s.time = until - 1;
  aiHook(s, a);
  assert.equal(s.war[a.id][h.id], 0);
  s.time = until;
  aiHook(s, a);
  assert.equal(s.war[a.id][h.id], 1);
  assert.equal(s.event, null, 'a second envoy delayed the same host');
}

// An ally cannot break its own truce. Keep the offer open until the
// truce expires, or let another ally answer immediately.
{
  const s = newGame({ seed: 77877, difficulty: 2, size: 'medium', tutorial: false,
    personalities: ['expansionist', 'warlord', 'expansionist', 'merchant'] });
  const [h, foe, partner, spouse] = s.kingdoms;
  s.time = 1500;
  signPact(s, h.id, partner.id);
  declareWar(s, partner.id, foe.id);
  makePeace(s, partner.id, foe.id, 180);
  s.time += 60;
  assert.ok(offerEvent(s, 'lastpush', { from: foe.id, amount: 400 }));
  const card = s.event!;
  card.until = s.time + 150;
  const call = EVENTS.lastpush.choices[2];
  const blocked = call.why!(s, h, card.data);
  assert.match(blocked, /truce.*2:00/);
  assert.equal(resolveEvent(s, 2), blocked);
  assert.equal(s.event, card);
  assert.equal(s.war[partner.id][foe.id], 0);
  const mixed = structuredClone(s);
  mixed.kingdoms[spouse.id].ai.wed = 1;
  mixed.rel[spouse.id][0] = 10;
  const joined = resolveEvent(mixed, 2);
  assert.ok(joined.includes(spouse.name) && !joined.includes(partner.name));
  assert.equal(mixed.war[spouse.id][foe.id], 1);
  assert.equal(mixed.war[partner.id][foe.id], 0);
  assert.equal(mixed.event, null);
  s.time += 120;
  assert.equal(call.why!(s, h, card.data), '');
  assert.ok(resolveEvent(s, 2).includes(partner.name));
  assert.equal(s.war[partner.id][foe.id], 1);
  assert.equal(s.event, null);
  assert.match(call.why!(s, h, card.data), /already at war/);
}

// An older save may contain a siege blow already in flight with time left
// on the card. Combat ticks before the next decision by the rival.
{
  const { s, a, h } = arena(2, 1560);
  host(s, a);
  aiHook(s, a);
  const engine = companiesOf(s, a.id)[0];
  engine.x = h.hx + 4.5;
  engine.y = h.hy + 0.5;
  orderCompany(s, engine, { kind: 'assault', tx: h.hx, ty: h.hy, k: h.id });
  beginAttack(s, engine, getB(s, h.keepId)!);
  const saved: State = JSON.parse(JSON.stringify(s));
  while (saved.time < engine.swing!.impact) step(saved);
  const keep = getB(saved, h.keepId)!;
  assert.equal(keep.hp, keep.maxHp, 'a saved siege blow landed during negotiations');
}

// A wealthy rival cannot pay saboteurs or issue a stale attack order to bypass a truce.
{
  const { s, h, a } = arena();
  makePeace(s, h.id, a.id);
  a.res.gold = 1500;
  const spire = placeBuilding(s, h, 'cathedral', h.hx + 1, h.hy, true)!;
  spire.stage = 2;
  spire.prog = 0.8;
  aiHook(s, a);
  assert.equal(spire.prog, 0.8);
  declareWar(s, a.id, h.id);
  assert.equal(s.war[a.id][h.id], 0);
  declareWar(s, h.id, a.id);
  assert.equal(s.war[a.id][h.id], 1, 'the player may still break a truce');
}
// A league offer can stay on screen while companies are selected. If war
// starts before payment, the price must still buy the promised ceasefire.
{
  const { s, h, a } = arena();
  makePeace(s, h.id, a.id, 0);
  assert.ok(offerEvent(s, 'coalition', { ks: [a.id], pay: [a.id], truce: 180, amount: 60 }));
  declareWar(s, a.id, h.id);
  assert.equal(s.war[a.id][h.id], 1);
  resolveEvent(s, 0);
  assert.equal(s.truce[a.id][h.id], s.time + 180);
  assert.equal(s.war[a.id][h.id], 0);
}
// An expansionist with a full army sees the undefended player as an easy
// target. An announced deadline still applies, even on the announcing tick.
for (const difficulty of [0, 1, 2]) {
  const { s, h, a, b } = arena(difficulty);
  makePeace(s, h.id, a.id, 0);
  s.time++;
  a.personality = 'expansionist';
  a.ai.aim = 'learning';
  a.res.gold = 100;
  h.res.gold = 1200;
  s.truce[b.id][h.id] = s.truce[h.id][b.id] = s.time + 400;
  s.truce[b.id][a.id] = s.truce[a.id][b.id] = s.time + 400;
  for (let i = 0; i < 8; i++) company(s, a, 'militia');
  const spire = placeBuilding(s, h, 'cathedral', h.hx + 1, h.hy, true)!;
  spire.stage = 4;
  spire.prog = 0;
  if (!difficulty) {
    const opening = structuredClone(s);
    opening.time = opening.graceUntil - 82;
    const rival = opening.kingdoms[a.id];
    aiHook(opening,rival);
    assert(!opening.sq?.plan, 'An early cathedral must respect opening protection');
    opening.sq = {plan:{k:rival.id,b:spire.id,at:opening.graceUntil-10}};
    opening.time = opening.graceUntil-1;
    aiHook(opening,rival);
    assert.equal(opening.war[a.id][0],0);
    assert.equal(opening.sq.plan,undefined);
  }
  aiHook(s, a);
  assert.equal(s.event?.id, difficulty ? 'coalition' : 'tribute');
  assert.equal(s.war[a.id][h.id], 0);
  const start = s.time, delay = [45, 120, 60][difficulty];
  assert.equal(s.event!.until - start, 45);
  if (difficulty) {
    assert.equal(s.event!.data.secs, delay);
    const realm = structuredClone(s);
    assert.equal(buyOut(realm, realm.kingdoms[0], realm.kingdoms[a.id]), '');
    // Declining the offer does not waive the warning.
    const declined = structuredClone(s);
    resolveEvent(declined, 2);
    declined.time = start + delay - 1;
    aiHook(declined, declined.kingdoms[a.id]);
    assert.equal(declined.war[a.id][h.id], 0);
    declined.time++;
    aiHook(declined, declined.kingdoms[a.id]);
    assert.equal(declined.war[a.id][h.id], 1);
    // Falling behind changes the court's motive, never the time promised.
    const lagging = structuredClone(s);
    resolveEvent(lagging, 2);
    getB(lagging, spire.id)!.stage = 0;
    lagging.time = start + delay - 1;
    aiHook(lagging, lagging.kingdoms[a.id]);
    assert.equal(lagging.war[a.id][h.id], 0);
  } else {
    // Ignoring the demand lets the riders gather, but the weak-neighbour
    // check must not let them leave before their scouts' warning expires.
    const ignored = structuredClone(s);
    ignored.time = start + delay + 1;
    ignored.event = null;
    const rival = ignored.kingdoms[a.id];
    aiHook(ignored, rival);
    const raid = ignored.sq!.plan!.at;
    ignored.time = raid - 1;
    aiHook(ignored, rival);
    assert.equal(ignored.war[a.id][h.id], 0);
    const depleted=structuredClone(ignored);
    depleted.time=raid;
    depleted.companies=depleted.companies.filter(c=>c.owner!==a.id);
    company(depleted,depleted.kingdoms[a.id],'siege');
    aiHook(depleted,depleted.kingdoms[a.id]);
    assert.equal(depleted.war[a.id][0],0);
    assert.equal(depleted.sq?.plan,undefined);
    assert(depleted.toasts.some(t=>t.text.includes('raid is off')));
    ignored.time = raid;
    aiHook(ignored, rival);
    assert.equal(ignored.war[a.id][h.id], 1);
  }
  s.time += 40;
  aiHook(s, a);
  assert.equal(s.war[a.id][h.id], 0);
  assert.equal(s.event?.id, difficulty ? 'coalition' : 'tribute');
  // The decision clock can freeze behind another menu, even across reload.
  s.event!.until = start + delay + 90;
  const restored: State = JSON.parse(JSON.stringify(s));
  restored.time = s.event!.until - 1;
  aiHook(restored, restored.kingdoms[a.id]);
  assert.equal(restored.war[a.id][h.id], 0);
  assert.equal(restored.kingdoms[a.id].ai.marchedAt, undefined);
  resolveEvent(restored, 0);
  assert.equal(restored.truce[h.id][a.id], restored.time + (difficulty ? 180 : 300));
  restored.time += 100;
  aiHook(restored, restored.kingdoms[a.id]);
  assert.equal(restored.war[a.id][h.id], 0);
}
// Gifts can restore a soured tie. Relations on their own do not bind a court.
for (const tie of ['none', 'pact', 'marriage']) for (const relations of [-1, 0, 100]) {
  const { s, h, a } = arena();
  makePeace(s, h.id, a.id, 0);
  a.ai.aim = 'cathedral';
  a.res.gold = 1500;
  h.res.gold = 1000;
  s.pact[a.id][h.id] = s.pact[h.id][a.id] = Number(tie === 'pact');
  if (tie === 'marriage') a.ai.wed = 1;
  s.rel[a.id][h.id] = s.rel[h.id][a.id] = relations;
  const spire = placeBuilding(s, h, 'cathedral', h.hx + 1, h.hy, true)!;
  spire.stage = 2;
  spire.prog = 0.8;
  aiHook(s, a);
  const safe = tie !== 'none' && relations >= 0;
  assert.equal(spire.prog === 0.8, safe, tie + ' at ' + relations);
  if (!safe) {
    const report = s.toasts.find(t => t.text.includes('Saboteurs'));
    assert.match(report?.text ?? '', /trade pact or marriage.*relations.*0 or higher/);
    assert.equal(report?.go?.a, 'tab:realm');
  }
  if (tie !== 'none' && relations === -1) {
    assert.equal(sendGift(s, h, a), '');
    s.time += 121;
    spire.prog = 0.8;
    aiHook(s, a);
    assert.equal(spire.prog, 0.8);
    assert.equal(h.ai.stalled, 1);
  }
}

// The campaign stand-in on the Sword road fights its opponent. It can buy
// the garrison at the normal price once its own engines reach the enemy keep.
{
  const { s, h, a } = arena();
  host(s, h);
  h.road = 'conquest';
  h.ai.target = a.id;
  h.res = { food: 0, timber: 0, iron: 0, gold: 1000, stone: 0 };
  s.time += 160;
  aiHook(s, h);
  assert.equal(h.ai.target, a.id);
  const army = companiesOf(s, h.id);
  assert.equal(army.filter(c => c.order.kind === 'amove').length, 8);
  assert.equal(a.ai.bribedAt, undefined);
  const price = bribePrice(s, h, a);
  for (const c of army.filter(c => c.order.kind === 'amove')) {
    c.x = a.hx + 4.5;
    c.y = a.hy + 0.5;
  }
  aiHook(s, h);
  assert.equal(a.ai.bribedAt, s.time);
  assert.equal(h.res.gold, 1000 - price);
  aiHook(s, h);
  assert.equal(h.res.gold, 1000 - price, 'the same bribe was paid twice');
}

// Exercise real marching, attacks, siege delay, the gate and the levy on a bare keep.
{
  const { s, h, a } = arena();
  host(s, a);
  a.ai.next = s.time;
  a.res = { food: 500, timber: 0, iron: 0, gold: 500, stone: 0 };
  const start = s.time;
  let firstHit = Infinity;
  while (!s.over && s.time < start + 450) {
    step(s);
    const keep = getB(s, h.keepId);
    if (keep && keep.hp < keep.maxHp) firstHit = Math.min(firstHit, s.time - start);
  }
  assert.ok(firstHit >= 150 && firstHit < 300, 'siege must hit after the grace window');
  assert.equal(h.ai.bribedAt, undefined, 'a rival bought the player’s garrison without warning');
  assert.equal(s.over?.winner, a.id);
  assert.equal(s.over?.type, 'conquest');
  console.log('King assault hit at +' + Math.round(firstHit) + 's and took a defended gate at +' + Math.round(s.time - start) + 's');
}
// Scouts at a marble hill can report enemy numbers. Hidden reinforcements
// must not change how many companies a ruler sends from home.
for (const visible of [false, true]) {
  const {s, a, h} = arena();
  const x = a.hx + (a.hx < s.w/2 ? 10 : -10), y = a.hy;
  const hill = { id:s.nextId++, kind:'marble' as const, name:'Marble hill', owner:h.id, x, y };
  s.proj = [hill];
  a.ai.aim = 'cathedral';
  for (let i=0; i<5; i++) company(s,a,'militia');
  for (let i=0; i<2; i++) company(s,h,'militia',x,y);
  if (visible) company(s,a,'siege',x,y);
  const sight = new Uint8Array(s.w*s.h);
  reveal(s,sight,a.id);
  assert.equal(!!sight[y*s.w+x],visible);
  aiProjects(s,a);
  assert.equal(companiesOf(s,a.id).filter(c=>c.proj===hill.id).length,visible ? 3 : 2);
}
console.log('Rival sight, counters, paid truces, hired raids, siege spending, march warnings, sabotage and Sword tactics passed.');

// A rival near its own victory cannot be bought out of an impending march.
{
  const s=newGame({seed:77877,size:'small',tutorial:false,difficulty:2,
    personalities:['expansionist','warlord','merchant']});
  s.time=1200;
  s.terrain.fill(T.GRASS);
  const [h,k]=s.kingdoms;
  h.res.gold=1200;
  k.ai.aim='cathedral'; k.res.gold=50;
  s.truce[0][2]=s.truce[2][0]=1400;
  for(const court of [h,k]){
    const b=placeBuilding(s,court,'cathedral',court.hx+1,court.hy,true)!;
    b.stage=court===h?4:3;
    b.prog=0;
  }
  aiHook(s,k);
  assert.match(intent(s,k),/refuse payment/);
  assert(buyOut(s,h,k));
  assert.equal(h.res.gold,1200);
}

// Idle and withdrawing companies must not trigger the approaching-host alert.
{
  const {s,h,a}=arena();
  const dir=h.hx<s.w/2?1:-1;
  company(s,a,'siege',h.hx+14*dir,h.hy);
  const retreat=company(s,a,'militia',h.hx+8*dir,h.hy);
  orderCompany(s,retreat,{kind:'recall',tx:a.hx,ty:a.hy,k:-1});
  for(let n=0;n<5;n++) step(s);
  assert(!s.toasts.some(t=>/trebuchet|marching on your lands/.test(t.text)));
  for(const d of [9,8,9]) {
    const unit=company(s,a,'siege',h.hx+d*dir,h.hy);
    orderCompany(s,unit,{kind:'assault',tx:h.hx,ty:h.hy,k:h.id});
  }
  for(let n=0;n<5;n++) step(s);
  assert(s.toasts.some(t=>/3 trebuchets.*nearest is 8 tiles/.test(t.text)),JSON.stringify(s.toasts));
}

// A direct advance towards our keep has a target even before the army
// musters. Gate protection may be new, running or already exhausted.
for (const age of [undefined, 10, 62]) {
  const {s,h,a}=arena();
  const dir=h.hx<s.w/2?1:-1;
  const keep=getB(s,h.keepId)!;
  if (age!==undefined) {
    keep.gateAt=s.time-age;
    keep.hp=171;
    keep.hurtAt=s.time;
  }
  const unit=company(s,a,'siege',h.hx+14*dir,h.hy);
  orderCompany(s,unit,{kind:'amove',tx:h.hx,ty:h.hy,k:h.id});
  for(let n=0;n<5;n++) step(s);
  const warning=s.toasts.find(t=>t.text.includes('1 trebuchet'))?.text ?? '';
  assert.match(warning,age===undefined ? /30s after/ : age===10 ? /protection has (19|20)s left/ : /gate is exposed/);
}
