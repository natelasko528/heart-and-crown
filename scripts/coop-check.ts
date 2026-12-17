import assert from 'node:assert/strict';
import { applyOrder, createMatch, matchDigest, tickMatch } from '../src/online-match';
import { DT } from '../src/sim/data';
import { generalName } from '../src/sim/generals';
import { buyPeace, canPlace, canReach, companiesOf, declareWar, getB, hurtBuilding, hurtCompany, makePeace, orderCompany,
  prestige, proposePact, proposePeace, signPact, spawnCompany, teamPrestige, type State } from '../src/sim/sim';

function advance(s: State, seconds: number) {
  for (let i = 0; i < seconds / DT; i++) tickMatch(s);
}

for (const layout of ['classic', 'straits'] as const) for (const players of [2, 3, 4]) {
  for (const seed of [0, 1, 42, 553, 7919, 0xffffffff]) {
    const s = createMatch({ seed, players, mode: 'coop', layout });
    assert.ok(s.multiplayer && s.coop);
    assert.equal(s.kingdoms.length, 2 * players);
    assert.equal(new Set(s.kingdoms.map(k => k.color)).size, 2 * players);
    assert.equal(new Set(s.kingdoms.map(k => k.name)).size, 2 * players);
    for (const k of s.kingdoms) {
      assert.equal(k.human, k.id < players);
      assert.ok(generalName(s, k.id));
      assert.equal(getB(s, k.keepId)?.owner, k.id);
      assert.deepEqual(k.res, s.kingdoms[0].res);
      assert.deepEqual(k.rates.net, s.kingdoms[0].rates.net);
      assert.deepEqual(s.war[k.id], s.kingdoms.map(o => +(o.human !== k.human)));
      assert.equal(companiesOf(s, k.id).length, 1);
      assert.ok(canReach(s, s.companies[0], k.hx, k.hy));
      for (const o of s.kingdoms) if (k !== o)
        assert.ok(Math.hypot(k.hx - o.hx, k.hy - o.hy) >= 10);
      const sites = new Set<string>();
      for (let x = k.hx - 2; x <= k.hx + 2; x++) for (let y = k.hy - 2; y <= k.hy + 2; y++)
        for (const t of ['farm', 'quarry', 'lumber'] as const) if (!canPlace(s, k, t, x, y)) sites.add(t);
      assert.equal(sites.size, 3, `${layout}, ${players}v${players}, seed ${seed}, seat ${k.id}`);
    }
  }
}

// Replay the first attacks without human orders. Every court should develop
// independently. A human surrender reroutes the attack on the fallen keep.
const config = { players: 4, seed: 42, mode: 'coop', layout: 'straits' } as const;
const host = createMatch(config), guest = createMatch(config);
assert.ok(applyOrder(host, 7, { kind: 'surrender' }));
// Even the solo functions themselves cannot break a locked team or buy
// a separate peace. The second replay receives none of these calls.
declareWar(host, 4, 5);
declareWar(host, 0, 1);
makePeace(host, 0, 4);
signPact(host, 0, 1);
assert.equal(proposePact(host, host.kingdoms[4], host.kingdoms[5]), false);
assert.equal(proposePeace(host, host.kingdoms[0], host.kingdoms[4]), false);
assert.ok(buyPeace(host, host.kingdoms[0], host.kingdoms[4]));
assert.deepEqual(host, guest);
for (const s of [host, guest]) {
  advance(s, 90);
  const ai = s.kingdoms.slice(4);
  assert.deepEqual(ai.map(k => k.ai.target).sort(), [0, 1, 2, 3]);
  assert.ok(ai.every(k => k.stats.built && (k.researching || k.techs.length)));
  assert.ok(s.kingdoms.slice(0, 4).every(k => !k.stats.built && !k.researching));
  assert.equal(applyOrder(s, 0, { kind: 'surrender' }), '');
  assert.equal(s.over, null);
  advance(s, 260);
  assert.ok(ai.every(k => k.ai.target > 0 && k.ai.target < 4));
  assert.ok(s.companies.some(c => c.owner >= 4 && c.order.kind === 'assault'));
  assert.ok(ai.every(k => k.techs.length && companiesOf(s, k.id).length > 1));
  for (const k of s.kingdoms) {
    assert.deepEqual(s.war[k.id], s.kingdoms.map(o => +(k.alive && o.alive && o.human !== k.human)));
    assert.equal(k.edict, 'none');
    assert.ok(!k.ai.wary && k.ai.pushAsk === undefined && !k.arms);
  }
  assert.ok(!s.event && !s.amb && !s.mis && !s.proj && !s.sites && !s.toasts.length);
  assert.ok(!s.buildings.some(b => b.type === 'harbor' || b.type === 'cathedral'));
}
assert.equal(matchDigest(host), matchDigest(guest));
assert.deepEqual(host, guest);

// With no human intervention, the rivals should be capable of taking
// both keeps through ordinary play. This match lasts beyond 15 minutes.
const campaign = createMatch({ players: 2, mode: 'coop', seed: 42, minutes: 45, difficulty: 2 });
advance(campaign, campaign.limit);
const opponents = campaign.kingdoms.slice(2);
assert.equal(campaign.over?.type, 'conquest');
assert.ok(!campaign.kingdoms[campaign.over!.winner].human);
assert.equal(opponents.reduce((total, k) => total + (k.stats.keeps ?? 0), 0), 2);
assert.ok(opponents.some(k => k.stats.trades));
assert.ok(opponents.some(k => k.stats.ups));
assert.ok(opponents.some(k => campaign.generals![k.id].readyAt > 0));
assert.ok(campaign.kingdoms.every(k => !k.calWarned && !k.techs.includes('the_flowering')));
assert.ok(!campaign.event && !campaign.proj && !campaign.sites);

const victory = createMatch(config);
for (const k of victory.kingdoms.slice(4)) {
  assert.equal(victory.over, null);
  hurtBuilding(victory, getB(victory, k.keepId)!, 1e6, 2);
}
assert.equal(victory.over?.type, 'conquest');
assert.ok(victory.kingdoms[victory.over!.winner].human);
const defeat = createMatch(config);
for (let seat = 0; seat < 4; seat++) {
  assert.equal(defeat.over, null);
  assert.equal(applyOrder(defeat, seat, { kind: 'surrender' }), '');
}
assert.equal(defeat.over?.type, 'conquest');
assert.ok(!defeat.kingdoms[defeat.over!.winner].human);

// The largest single score belongs to an AI. The surviving players win
// together, and a fallen member contributes nothing.
const score = createMatch(config);
score.kingdoms[0].stats.kills = 500;
assert.equal(applyOrder(score, 0, { kind: 'surrender' }), '');
score.kingdoms[4].stats.kills = 10;
for (const k of score.kingdoms.slice(1, 4)) k.stats.kills = 6;
assert.equal(teamPrestige(score, true), prestige(score, score.kingdoms[1]) * 3);
assert.ok(teamPrestige(score, true) > teamPrestige(score, false));
score.time = score.limit - DT;
tickMatch(score);
assert.equal(score.over?.type, 'prestige');
assert.ok(score.kingdoms[score.over!.winner].alive && score.kingdoms[score.over!.winner].human);

function draw(seed: number) {
  const s = createMatch({ players: 2, mode: 'coop', seed });
  s.time = s.limit - DT;
  tickMatch(s);
  assert.equal(s.over?.type, 'prestige');
  return s.kingdoms[s.over!.winner].human;
}
assert.equal(draw(3), draw(3));
assert.equal(new Set(Array.from({ length: 16 }, (_, i) => draw(i))).size, 2);

// A ceasefire between a windup and impact protects both the attacking
// company and defending keep. The two allied realms still vie for first.
const treaty = createMatch({ players: 2, seed: 0 });
const [a, b] = treaty.kingdoms;
const siege = spawnCompany(treaty, a, 'siege');
const keep = getB(treaty, b.keepId)!;
siege.x = b.hx - .5;
siege.y = b.hy + .5;
const assault = { kind: 'assault', tx: b.hx, ty: b.hy, k: b.id } as const;
orderCompany(treaty, siege, { ...assault });
tickMatch(treaty);
assert.ok(siege.swing && !siege.swing.resolved && keep.swing && !keep.swing.resolved);
assert.equal(applyOrder(treaty, 0, { kind: 'treaty', action: 'ally', target: 1 }), '');
assert.equal(applyOrder(treaty, 1, { kind: 'treaty', action: 'accept', target: 0, id: 1 }), '');
declareWar(treaty, a.id, b.id);
orderCompany(treaty, siege, { ...assault });
hurtCompany(treaty, siege, 100, b.id);
hurtBuilding(treaty, keep, 100, a.id);
advance(treaty, 4);
assert.equal(treaty.war[0][1], 0);
assert.equal(keep.hp, keep.maxHp);
assert.equal(siege.hp, siege.maxHp);
assert.equal(treaty.over, null);
console.log('Co-op checks passed for maps, AI, replay, elimination, team prestige and ceasefires.');

// Humans have auto skills even at King. Solo-only benefits stay out of rooms.
const room = createMatch({ players:3, seed:191, mode:'coop', difficulty:2 });
for(const k of room.kingdoms.slice(0,3)){
  assert.equal(k.autoAb,true);
  k.era=2;
  k.techs.push('masonry');
  for(const id of ['herbalism','cathedral_architecture'])
    assert.ok(applyOrder(room,k.id,{kind:'research',id}));
  assert.equal(applyOrder(room,k.id,{kind:'research',id:'fortification'}),'');
}
const council=createMatch({players:3,seed:132});
for(const id of [1,2]){
  assert.equal(applyOrder(council,0,{kind:'treaty',action:'ally',target:id}),'');
  assert.equal(applyOrder(council,id,{kind:'treaty',action:'accept',target:0,id}),'');
  if(id===1){
    const {hx:x,hy:y}=council.kingdoms[2];
    assert.equal(applyOrder(council,0,{kind:'signal',call:'attack',x,y}),'');
    assert.ok(applyOrder(council,0,{kind:'signal',call:'attack',x,y}));
  }
}
assert.deepEqual(council.signals?.[0].recipients,[1]);
const rival=structuredClone(council);
delete rival.signals;
assert.equal(matchDigest(rival),matchDigest(council),'Private calls must not alter public state');
for(let i=0;i<30;i++){tickMatch(rival);tickMatch(council)}
assert.equal(matchDigest(rival),matchDigest(council),'Private call divergence after replay');
