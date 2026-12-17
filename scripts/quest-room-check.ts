import assert from 'node:assert/strict';
import { applyOrder, createMatch, matchDigest, tickMatch } from '../src/online-match';
import { questDigest, questLine, questNotice, questPanel, tickQuests } from '../src/online-quests';
import { DT } from '../src/sim/data';
import { canPlace, newGame, prestige, spawnCompany, type State } from '../src/sim/sim';

function advance(s: State, seconds: number) {
  for (let i = 0; i < seconds / DT; i++) tickMatch(s);
}
function farms(s: State, id: number, count: number) {
  const k = s.kingdoms[id];
  for (let y = k.hy-2; y <= k.hy+2; y++) for (let x = k.hx-2; x <= k.hx+2; x++) {
    if (canPlace(s,k,'farm',x,y)) continue;
    assert.equal(applyOrder(s,id,{kind:'build',type:'farm',x,y}),'');
    if (!--count) return;
  }
  assert.fail('Too few legal farm sites');
}
const panel = (s: State, seat = 0) => questPanel(s,seat,id => 'Ruler '+id);
const q = (s: State) => s.roomQuest!;
const seed = 0;

// A guest renders between host ticks. Three farms finish simultaneously,
// including the two rivals who tied despite their differing order sequence.
const host = createMatch({players:3,seed}), guest = createMatch({players:3,seed});
assert.match(questLine(host,0),/0\/3.*2:00/);
assert.match(questNotice(host),/farms/);
assert.ok(applyOrder(host,1,{kind:'quest',gold:999}));
for (const s of [host,guest]) {
  farms(s,2,3);
  farms(s,1,2);
  farms(s,0,3);
  advance(s,1);
  assert.deepEqual(q(s).progress,[0,0,0]);
}
for (let i=0; i<50; i++) {
  tickMatch(host);
  panel(guest,2);
  questLine(guest,2);
  questNotice(guest);
  tickMatch(guest);
}
assert.deepEqual(host,guest);
assert.deepEqual(q(host).result?.winners,[0,2]);
assert.deepEqual(q(host).wins,[1,0,1]);
assert.equal(host.kingdoms[0].res.gold,host.kingdoms[2].res.gold);
assert.ok(Math.abs(host.kingdoms[0].res.gold-host.kingdoms[1].res.gold-10)<1e-7);
assert.match(panel(host),/Tie/);
assert.match(questLine(host,2),/\+10 gold/);
assert.match(questLine(host,1),/Claimed/);
assert.equal(matchDigest(host),matchDigest(guest));
const clone = structuredClone(guest);
q(clone).wins[0]++;
assert.notEqual(matchDigest(host),matchDigest(clone));
for (const s of [host,guest]) {
  farms(s,1,1);
  advance(s,139);
  assert.equal(q(s).chapter,2);
  assert.match(panel(s),/A school for Linn/);
  assert.deepEqual(q(s).wins,[1,0,1]);
  assert.ok(!s.event && !s.quest && !s.amb && !s.toasts.length);
}
assert.equal(matchDigest(host),matchDigest(guest));

// Removing a fallen ally removes both their contribution and quota.
// One teammate can cover a shortfall. The computer kingdoms never compete.
const team = createMatch({players:3,seed,mode:'coop',layout:'straits'});
farms(team,0,4);
farms(team,1,1);
farms(team,2,2);
advance(team,10);
assert.match(questLine(team,0),/7\/9/);
assert.equal(applyOrder(team,2,{kind:'surrender'}),'');
advance(team,1);
assert.match(questLine(team,1),/5\/6/);
assert.match(panel(team),/Fallen/);
assert.ok(!panel(team).includes('Ruler 3'));
assert.equal(q(team).result,undefined);
farms(team,1,1);
advance(team,10);
assert.deepEqual(q(team).result?.winners,[0,1]);
assert.deepEqual(q(team).wins,[1,1,0,0,0,0]);

// At the deadline, settle completed work before expiry. No extra chance
// after that tick. No payout or change in the prestige score on a miss.
for (const met of [false,true]) {
  const s = createMatch({players:2,seed});
  advance(s,119);
  farms(s,1,3);
  for (const b of s.buildings) if (b.type==='farm') b.prog = met ? .85 : .5;
  advance(s,1);
  assert.equal(q(s).result?.tick,120/DT);
  assert.deepEqual(q(s).result?.winners,met?[1]:[]);
  const before = structuredClone(s);
  tickQuests(s);
  assert.deepEqual(s,before);
  advance(s,30);
  assert.equal(q(s).chapter,met?2:3);
  assert.equal(prestige(s,s.kingdoms[1])-prestige(s,s.kingdoms[0]),
    6+s.kingdoms[1].pop-s.kingdoms[0].pop);
  if (!met) {
    assert.match(panel(s),/Lanterns on the moor/);
    const k = s.kingdoms[1], c = s.companies.find(c=>c.owner===1)!;
    c.x=k.hx+8.5;
    c.route=s.time;
    s.tick++; tickQuests(s);
    assert.equal(q(s).progress[1],0);
    delete c.route;
    for (let i=0; i<3; i++) spawnCompany(s,k,'militia').x=c.x;
    s.tick++; tickQuests(s);
    assert.equal(q(s).progress[1],2);
  }
}

// Walk all 18 chapter slots without using the world's RNG. Verify the
// maximum purse even when the same seat wins every chapter.
const long = createMatch({players:2,seed:0xffffffff,minutes:45});
const {rng} = long, purse = long.kingdoms[0].res.gold, titles = new Set<number>();
for (let round=0; round<18; round++) {
  long.tick=150*round/DT;
  tickQuests(long);
  assert.equal(q(long).round,round);
  if (round%2===0) titles.add(q(long).tale);
  else assert.equal(q(long).chapter,2);
  q(long).base[0]=-1000;
  q(long).progress[0]=1000;
  long.tick++;
  tickQuests(long);
  assert.deepEqual(q(long).result?.winners,[0]);
}
assert.equal(titles.size,9);
assert.equal(long.rng,rng);
assert.equal(long.kingdoms[0].res.gold-purse,50);
assert.match(questLine(long,0),/Final chapter/);
assert.equal(applyOrder(long,0,{kind:'surrender'}),'');
const finished=structuredClone(long);
tickQuests(long);
assert.deepEqual(long,finished);
const solo=newGame({seed,size:'small',difficulty:1,tutorial:false});
tickQuests(solo);
assert.equal(questDigest(solo),null);
console.log('Room quests passed replay, deadlines, ties, branching tales, team progress and award limits.');
