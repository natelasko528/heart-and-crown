import { postParty } from "../src/online-troops";
import assert from 'node:assert/strict';
// Register the actual browser simulation hooks to catch accidental solo steps.
import '../src/sim/ai';
import '../src/sim/projects';
import '../src/sim/sites';
import '../src/sim/missions';
import { applyOrder, createMatch, matchDigest, MATCH_SECONDS, tickMatch, type Order } from '../src/online-match';
import { DT, FORMATION, T } from '../src/sim/data';
import { battleEvents, battleState, companiesOf, getB, hurtBuilding, newGame, prestige, reveal, spawnCompany, type State } from '../src/sim/sim';
import { fieldBattles } from '../src/battle-report';

function refuse(s: State, seat: number, order: unknown) {
  const before = structuredClone(s);
  assert.ok(applyOrder(s, seat, order), 'illegal command accepted');
  assert.deepEqual(s, before, 'refused command mutated state');
}

for (const players of [1, 2.5, 5, NaN]) assert.throws(() => createMatch({ players, seed: 1 }));
for (const seed of [-1, .2, 2 ** 32, NaN]) assert.throws(() => createMatch({ players: 2, seed }));
for (const players of [2, 3, 4]) {
  const s = createMatch({ players, seed: 0xffffffff });
  assert.equal(s.kingdoms.length, players);
  assert.equal(new Set(s.kingdoms.map(k => k.color)).size, players);
  assert.equal(new Set(s.kingdoms.map(k => k.name)).size, players);
  assert.ok(s.explored.every(Boolean));
  assert.equal(s.graceUntil, 0);
  for (const k of s.kingdoms) {
    assert.ok(k.human && k.alive);
    assert.deepEqual(k.res, s.kingdoms[0].res);
    assert.deepEqual(k.rates.net, s.kingdoms[0].rates.net);
    assert.equal(companiesOf(s, k.id).length, 1);
    const first = companiesOf(s, k.id)[0];
    assert.equal(first.type, 'militia');
    assert.equal(first.x - k.hx, .5);
    assert.equal(first.y - k.hy, 1.5);
    assert.equal(s.generals![k.id].owner, k.id);
    assert.equal(getB(s, k.keepId)?.owner, k.id);
    assert.equal(s.war[k.id].filter(Boolean).length, players - 1);
    const sight = new Uint8Array(s.w * s.h);
    reveal(s, sight, k.id);
    assert.ok(sight[k.hy * s.w + k.hx]);
    const rival = s.kingdoms[(k.id + 1) % players];
    assert.equal(sight[rival.hy * s.w + rival.hx], 0);
  }
}

const s = createMatch({ players: 2, seed: 123 });
const [left, right] = s.kingdoms;
const [mine, theirs] = s.companies;
const x = left.hx + 1, y = left.hy;
const build = { kind: 'build', type: 'farm', x, y };
const move = { kind: 'troops', ids: [mine.id], mode: 'move', x, y };
const train = { kind: 'train', type: 'militia' };
const resign = { kind: 'surrender' };
const water = s.terrain.indexOf(T.WATER);
for (const invalid of [
  null, undefined, {}, 7, [], 'surrender', { ...resign, seat: 1 }, { ...train, free: true },
  ...['keep', 'constructor', 'toString', 'harbor', 'cathedral', 'mine', null].map(type => ({ ...build, type })),
  ...['bandits', 'brigands', 'constructor', '__proto__', 'siege', null].map(type => ({ ...train, type })),
  ...['the_flowering', 'constructor', '__proto__', 'knighthood', null].map(id => ({ kind: 'research', id })),
  ...[-1, s.w, 0.1, Infinity, NaN, null, '5'].map(x => ({ ...build, x })),
  ...[null, [], [mine.id, mine.id], [theirs.id], [mine.id, theirs.id], [String(mine.id)], [-1]].map(ids => ({ ...move, ids })),
  { ...move, mode: 'raid' }, { ...move, x: water % s.w, y: Math.floor(water / s.w) },
  { ...move, mode: 'hold', y: s.h }, { ...build, x: left.hx }, { ...build, x: right.hx + 1, y: right.hy },
  { kind: 'general', mode: 'follow', x, y }, { kind: 'general', mode: 'attack', x: -1, y },
  { kind: 'general', mode: 'move', x, y, owner: 1 },
]) refuse(s, 0, invalid);
for (const seat of [-1, .25, 2, NaN]) refuse(s, seat, resign);
refuse(s, 1, move);
assert.equal(applyOrder(s, 0, build), '');
assert.equal(left.res.timber, right.res.timber - 25);
refuse(s, 0, build);
assert.equal(applyOrder(s, 0, train), '');
assert.equal(left.pop, right.pop - 2);
assert.equal(left.res.food, right.res.food - 45); // spearmen: 45 food, 30 timber
refuse(s, 0, train);
left.res.timber = 0;
refuse(s, 0, { ...build, x: left.hx - 1 });
right.res.food = 0;
refuse(s, 1, train);
s.generals![0].hp = 0;
refuse(s, 0, { kind: 'general', mode: 'hold', x, y });
mine.route = s.time;
refuse(s, 0, move);

// The guest renders between ticks. Host-only refusals never reach the replay.
// Adjacent patrol points at a keep must not collapse into one waypoint.
const closePosts=createMatch({players:2,seed:123});
const guardRealm=closePosts.kingdoms[1];
spawnCompany(closePosts,guardRealm,'militia');
const posts={kind:'troops',mode:'patrol',x:4,y:5,px:5,py:5,ids:companiesOf(closePosts,1).map(c=>c.id)};
assert.equal(applyOrder(closePosts,1,posts),'');
for(const c of companiesOf(closePosts,1)){
  assert.equal(c.order.kind,'patrol');
  assert.notDeepEqual([c.order.tx,c.order.ty],[c.order.px,c.order.py]);
}

const config = { players: 3, seed: 724 };
const host = createMatch(config), guest = createMatch(config);
function accept(seat: number, o: Order) {
  assert.equal(applyOrder(host, seat, o), '');
  assert.equal(applyOrder(guest, seat, JSON.parse(JSON.stringify(o))), '');
  assert.equal(matchDigest(host), matchDigest(guest));
}
function advance(n: number) {
  for (let i = 0; i < n; i++) {
    tickMatch(host);
    reveal(guest, new Uint8Array(guest.explored.length), 1);
    for (const c of guest.companies) battleState(guest, c);
    battleEvents(guest);
    fieldBattles(guest, 1);
    tickMatch(guest);
    if (i % 50 === 0) assert.equal(matchDigest(host), matchDigest(guest));
  }
  assert.deepEqual(host, guest);
}
const [a, b] = host.kingdoms;
// The same Guard command braces spears on both simulations. Failed
// replacements must leave the defenders ready and the post intact.
const spear=companiesOf(host,1)[0];
const guard:Order={kind:'troops',ids:[spear.id],mode:'guard',x:b.hx,y:b.hy+1};
accept(1,guard);
advance(Math.round(FORMATION.brace/DT)-1);
assert(!battleState(host,spear).braced);
advance(1);
assert(battleState(host,spear).braced);
const lake=host.terrain.indexOf(T.WATER);
refuse(host,1,{...guard,mode:'patrol',px:lake%host.w,py:Math.floor(lake/host.w)});
assert(battleState(host,spear).braced);
accept(1,{...guard,mode:'hold'});
assert.equal(spear.stance,undefined);
assert(!battleState(host,spear).braced);
const beforeFarm = prestige(host, b);
accept(1, { kind: 'build', type: 'farm', x: b.hx - 1, y: b.hy });
assert.equal(prestige(host, b), beforeFarm, 'unfinished sites cannot swing the score at the deadline');
accept(1, { kind: 'train', type: 'militia' });
accept(1, { kind: 'research', id: 'crop_rotation' });
accept(1, { kind: 'general', mode: 'move', x: b.hx, y: b.hy - 1 });
assert.equal(host.generals![0].field, undefined);
assert.equal(host.generals![1].field?.kind, 'move');
advance(65);
const ids = companiesOf(host, 1).map(c => c.id);
assert.equal(ids.length, 2);
assert.equal(host.buildings.find(t => t.type === 'farm')?.prog, 1);
refuse(host, 0, { ...move, ids });
for (const mode of ['move', 'hold', 'recall', 'scout', 'guard'] as const) {
  accept(1, { kind: 'troops', ids, mode, x: b.hx - 1, y: b.hy - 1 });
  assert.ok(companiesOf(host, 1).every(c => c.order.kind === mode));
  advance(2);
}
const patrol={kind:'troops',ids,mode:'patrol',x:b.hx-1,y:b.hy-1,px:b.hx,py:b.hy+1} as const;
refuse(host,1,{...patrol,px:-1});
refuse(host,1,{...patrol,mode:'move'});
refuse(host,1,{...patrol,py:patrol.y,px:patrol.x});
accept(1,patrol);
assert.ok(companiesOf(host,1).every(c=>c.stance===undefined&&c.order.kind==='patrol'&&c.order.px!==undefined&&c.order.py!==undefined));
accept(1, { kind: 'troops', ids, mode: 'attack', x: a.hx, y: a.hy });
assert.ok(companiesOf(host, 1).every(c => c.order.kind === 'assault' && c.order.k === a.id));
accept(1, { kind: 'general', mode: 'attack', x: a.hx, y: a.hy });
advance(800);
assert.deepEqual(b.techs, ['crop_rotation']);
assert.equal(b.researching, null);
assert.equal(host.event, null);
assert.equal(host.amb, null);
assert.equal(host.mis, undefined);
assert.equal(host.sites, undefined);
assert.equal(host.proj, undefined);
accept(0, { kind: 'surrender' });
assert.equal(guest.over, null);
assert.ok(!a.alive && !companiesOf(host, a.id).length && !getB(host, a.keepId));
refuse(host, 0, train);
advance(40);
accept(2, { kind: 'surrender' });
assert.equal(host.over?.winner, 1);
refuse(host, 1, train);
const finished = structuredClone(host);
tickMatch(host);
assert.deepEqual(host, finished);

const siege = createMatch({ players: 4, seed: 32 });
const attacker = spawnCompany(siege, siege.kingdoms[3], 'siege');
for (const k of siege.kingdoms.slice(0, 3)) {
  assert.equal(siege.over, null);
  // Set up the final blow. The order, windup, damage and elimination run normally.
  const defender = companiesOf(siege, k.id)[0];
  getB(siege, k.keepId)!.hp = 1;
  defender.x = siege.kingdoms[3].hx + .5;
  defender.y = siege.kingdoms[3].hy + .5;
  attacker.x = k.hx - .5;
  attacker.y = k.hy + .5;
  const assault: Order = { kind: 'troops', ids: [attacker.id], mode: 'attack', x: k.hx, y: k.hy };
  assert.equal(applyOrder(siege, 3, assault), '');
  for (let i = 0; i < 20 && k.alive; i++) tickMatch(siege);
  assert.ok(!k.alive);
  assert.equal(siege.generals![k.id].hp, 0);
  refuse(siege, k.id, train);
}
assert.equal(siege.over?.winner, 3);
assert.equal(siege.over?.type, 'conquest');

const clock = createMatch({ players: 2, seed: 0 });
assert.equal(applyOrder(clock, 1, { kind: 'research', id: 'militia_drill' }), '');
for (let i = 0; i < MATCH_SECONDS / DT; i++) tickMatch(clock);
assert.equal(clock.over?.type, 'prestige');
assert.equal(clock.over?.time, MATCH_SECONDS);
assert.equal(clock.over?.winner, 1);
assert.ok(prestige(clock, clock.kingdoms[1]) > prestige(clock, clock.kingdoms[0]));
assert.ok(clock.kingdoms.every(k => !k.calWarned && !k.researching && !k.training.length));
assert.equal(clock.event, null);
assert.equal(clock.mis, undefined);
assert.equal(clock.toasts.length, 0);
const tie = (seed: number) => {
  const game = createMatch({ players: 2, seed });
  game.time = MATCH_SECONDS - DT;
  tickMatch(game);
  return game.over!.winner;
};
assert.equal(tie(4), tie(4));
assert.equal(new Set(Array.from({ length: 16 }, (_, i) => tie(i))).size, 2);
const stamp = matchDigest(clock);
clock.log.length = 0;
clock.kingdoms[1].name = 'Guest';
clock.kingdoms[1].res.stone += 1e-10;
assert.equal(matchDigest(clock), stamp);
clock.kingdoms[1].res.stone += 1;
assert.notEqual(matchDigest(clock), stamp);

// The first lost human keep still ends a solo game with other courts alive.
const solo = newGame({ seed: 42, size: 'small', tutorial: false, difficulty: 1 });
refuse(solo, 0, resign);
hurtBuilding(solo, getB(solo, solo.kingdoms[0].keepId)!, 100000, 1);
assert.equal(solo.over?.winner, 1);
console.log('Private skirmishes passed seat, command, replay, conquest and prestige checks.');

// Preview a split group on disconnected shores, then make the chosen
// defender unavailable before confirmation. No preview can issue orders.
{
  const field=createMatch({players:2,seed:71});
  const post=companiesOf(field,0)[0], island=spawnCompany(field,field.kingdoms[0],'militia');
  island.x=1.5;island.y=1.5;
  for(let y=0;y<=2;y++)for(let x=0;x<=2;x++)field.terrain[y*field.w+x]=T.WATER;
  field.terrain[field.w+1]=T.GRASS;
  const home={x:Math.floor(post.x),y:Math.floor(post.y)},far={x:1,y:1};
  const ids=[post.id,island.id], before=matchDigest(field);
  assert.deepEqual(postParty(field,0,ids,home).reachable,[post.id]);
  assert.deepEqual(postParty(field,0,ids,far).reachable,[island.id]);
  assert.deepEqual(postParty(field,0,ids,far,home).reachable,[]);
  assert.equal(matchDigest(field),before);
  // The host rejects the entire order across the channel. Only an
  // explicit subset can move. A changed duty cancels that subset too.
  const order={kind:'troops',mode:'guard',ids,...home} as const;
  refuse(field,0,order);
  assert.equal(applyOrder(field,0,{...order,ids:[post.id]}),'');
  assert.equal(post.stance,1);
  assert.equal(island.stance,undefined);
  assert.equal(island.order.kind,'hold');
  island.route=field.time+5;
  assert.deepEqual(postParty(field,0,ids,far).reachable,[]);
  refuse(field,0,{...order,ids:[island.id],...far});
  delete island.route;
  island.hp=0;
  assert.deepEqual(postParty(field,0,[island.id],far).reachable,[]);
  console.log('Split patrols checked on both shores and after losing the selected company.');
}

// Select All stays a single host-validated order, including when the local
// general is recovering or a selected company belongs to another player.
for (const mode of ['coop','versus'] as const) {
  const host=createMatch({players:4,seed:81,mode}), guest=structuredClone(host), seat=3;
  const k=host.kingdoms[seat], ids=companiesOf(host,seat).map(c=>c.id);
  const post={kind:'troops',ids,mode:'move',x:k.hx,y:k.hy+1,withGeneral:true} as const;
  const general=host.generals![seat], others=host.generals!.slice(0,seat);
  const orders=structuredClone(others);
  refuse(host,seat,{...post,withGeneral:1});
  refuse(host,seat,{...post,withGeneral:false});
  refuse(host,seat,{...post,owner:0});
  refuse(host,seat,{...post,ids:[...ids,companiesOf(host,0)[0].id]});
  refuse(host,seat,{...post,mode:'patrol',px:k.hx,py:-1});
  const recovering=structuredClone(host);
  recovering.generals![seat].hp=0;
  refuse(recovering,seat,post);
  const playing=structuredClone(host);
  assert.equal(applyOrder(playing,seat,{kind:'hero',action:'enter'}),'');
  refuse(playing,seat,post);
  for(const order of ['move','attack','guard','hold','recall','scout','patrol'] as const){
    const mixed=order==='patrol'?{...post,mode:order,px:k.hx,py:k.hy}:{...post,mode:order};
    for(const field of [host,guest])assert.equal(applyOrder(field,seat,mixed),'');
    assert.equal(matchDigest(host),matchDigest(guest));
    assert.deepEqual(others,orders);
    if(order==='hold'||order==='recall')assert.equal(general.order,order);
    else if(order==='patrol'){
      assert.equal(general.order,'follow');
      assert.equal(general.guide,ids[0]);
    }else assert.equal(general.field?.kind,order==='guard'?'move':order==='scout'?'explore':order);
  }
  for(let n=0;n<16;n++){tickMatch(host);tickMatch(guest)}
  assert.equal(general.guide,ids[0]);
  assert.equal(matchDigest(host),matchDigest(guest));
}
console.log('Joint army and general commands passed in four-seat Co-op and Versus, including invalid orders and replay.');
