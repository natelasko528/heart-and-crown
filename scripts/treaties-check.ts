import assert from 'node:assert/strict';
import { applyOrder, createMatch, matchDigest, tickMatch } from '../src/online-match';
import { applyTreaty, shipmentForecast, LOAD, TERMS, tickTreaties, treatyView, treatyWhy, type TreatyOrder } from '../src/online-treaties';
import { DT, T } from '../src/sim/data';
import { hostile, newGame, storeCap, tradeQuote, type State } from '../src/sim/sim';

const ally = { kind: 'treaty', target: 1, action: 'ally' } as const;
const trade = { ...ally, action: 'trade', give: 'food', want: 'timber' } as const;
const gift = { ...ally, action: 'gift', give: 'gold' } as const;
const accept = (id: number) => ({ kind: 'treaty', target: 0, action: 'accept', id } as const);
const view = (s: State) => treatyView(s, 0, 1);

function reject(s: State, seat: number, input: unknown) {
  const before = structuredClone(s);
  assert.ok(applyOrder(s, seat, input), 'Invalid order accepted');
  assert.deepEqual(s, before, 'Invalid order changed the simulation');
}

function send(s: State, seat: number, order: TreatyOrder) {
  const before = structuredClone(s);
  assert.equal(treatyWhy(s, seat, order), '');
  assert.deepEqual(s, before, 'Preview changed the simulation');
  assert.equal(applyOrder(s, seat, order), '');
}

function propose(s: State, order: typeof ally | typeof trade) {
  send(s, 0, order);
  return view(s).offer!.id;
}

// Isolate deliveries from normal production. Real fixed-step replay follows.
function advance(s: State, seconds: number) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    s.tick++;
    s.time += DT;
    tickTreaties(s);
  }
}

// Two enemy walls and water at the other exits must seal this corner.
const corner=createMatch({seed:245,players:2,mode:'coop'});
const home=corner.kingdoms[0];
corner.terrain.fill(T.GRASS);
for(const [x,y] of [[home.hx-1,home.hy],[home.hx,home.hy-1]])corner.terrain[y*corner.w+x]=T.WATER;
for(const [x,y] of [[home.hx+1,home.hy],[home.hx,home.hy+1]]){
  const wall={...corner.buildings[0],owner:2,type:'wall' as const,x,y,id:corner.nextId++};
  corner.buildings.push(wall);
  corner.bAt[y*corner.w+x]=wall.id;
}
send(corner,1,accept(propose(corner,trade)));
advance(corner,TERMS.interval);
assert.equal(view(corner).route!.delivered,0);
assert.match(view(corner).route!.paused,/No open road/);
corner.buildings[corner.buildings.length-1].owner=1;
advance(corner,TERMS.interval);
assert.equal(view(corner).route!.delivered,0);
advance(corner,TERMS.interval);
assert.equal(view(corner).route!.delivered,1);

// A new era can change the cargo in a quote while its rounded price stays put.
const bazaar=createMatch({players:2,seed:14});
const merchant=bazaar.kingdoms[0];
bazaar.buildings.push({...bazaar.buildings[0],type:'market',id:bazaar.nextId++,prog:1});
merchant.era=1;
merchant.mkt={food:-25};
const {gold:price,lot}=tradeQuote(bazaar,merchant,'food',false);
const sale={kind:'market',cargo:'food',buy:false,gold:price,lot};
merchant.era=2;
const now=tradeQuote(bazaar,merchant,'food',false);
assert.equal(now.gold,price);
assert.notEqual(now.lot,lot);
reject(bazaar,0,sale);
reject(bazaar,0,{...sale,lot:now.lot,gold:price+1});
const inventory=merchant.res.food;
assert.equal(applyOrder(bazaar,0,{...sale,lot:now.lot}),'');
assert.equal(merchant.res.food,inventory-now.lot);

const solo = newGame({ seed: 43, players: 2, size: 'small', difficulty: 1, tutorial: false });
const pristine = structuredClone(solo);
assert.ok(applyTreaty(solo, 0, ally));
tickTreaties(solo);
assert.deepEqual(solo, pristine);

const s = createMatch({ seed: 42, players: 3 });
for (const target of [0, -1, 3, 1.5, NaN, Infinity, null, '1', [1], '__proto__']) reject(s, 0, { ...ally, target });
for (const o of [trade, gift, { ...ally, action: 'war' }, { ...ally, from: 1 }, { ...ally, id: 9 },
  { ...ally, action: 'accept' }, { ...ally, action: 'cancel', id: 0 }]) reject(s, 0, o);
const first = propose(s, ally);
assert.ok(hostile(s, 0, 1));
reject(s, 0, ally);
reject(s, 0, { ...accept(first), target: 1 });
reject(s, 2, accept(first));
reject(s, 1, { ...accept(first), action: 'withdraw' });
reject(s, 1, { ...accept(first), until: 1e6 });
reject(s, 1, { ...accept(first), id: String(first) });
send(s, 1, { ...accept(first), action: 'decline' });
const second = propose(s, ally);
reject(s, 1, accept(first));
send(s, 0, { ...ally, action: 'withdraw', id: second });
reject(s, 1, accept(second));
const expired = propose(s, ally);
advance(s, TERMS.offer);
reject(s, 1, accept(expired));
assert.ok(!view(s).offer && hostile(s, 0, 1));
const pact = propose(s, ally);
send(s, 1, accept(pact));
reject(s, 1, accept(pact));
assert.ok(!hostile(s, 0, 1) && !hostile(s, 1, 0) && hostile(s, 1, 2));
const end = { ...ally, action: 'end', id: pact } as const;
reject(s, 0, end);

const [a, b] = s.kingdoms;
for (const give of ['gold', 'timber', 'constructor', '__proto__', ['food'], null]) reject(s, 0, { ...trade, give });
for (const want of ['gold', 'food', 'toString', '']) reject(s, 0, { ...trade, want });
for (const o of [{ ...trade, bonus: 1e7 }, { ...gift, amount: -20 }, { ...gift, give: 'constructor' },
  { ...gift, give: 'iron' }, { ...gift, target: 2 }]) reject(s, 0, o);
const amounts = () => [a.res.food, a.res.timber, a.res.gold, b.res.food, b.res.timber, b.res.gold];
const original = amounts();
const shipment = propose(s, trade);
reject(s, 1, { ...accept(shipment), give: 'iron' });
send(s, 1, accept(shipment));
reject(s, 0, trade);
assert.equal(view(s).route!.give, 'food');
assert.equal(treatyView(s, 1, 0).route!.give, 'timber');
assert.equal(view(s).route!.path[0], a.hy * s.w + a.hx);
assert.ok(view(s).route!.path.every(i => s.terrain[i] !== T.WATER));
advance(s, TERMS.interval - DT);
assert.deepEqual(amounts(), original);
advance(s, DT);
assert.equal(view(s).route!.delivered, 1);
assert.deepEqual(amounts(), [original[0] - LOAD.food, original[1] + LOAD.timber, original[2] + TERMS.bonus,
  original[3] + LOAD.food, original[4] - LOAD.timber, original[5] + TERMS.bonus]);
assert.match(view(s).receipt, /gold/);

function skipped() {
  const before = amounts();
  advance(s, TERMS.interval);
  assert.deepEqual(amounts(), before);
  assert.ok(view(s).route!.paused);
}
b.res.timber = LOAD.timber - 1;
skipped();
b.res.timber = 100;
a.res.timber = storeCap(s, a);
skipped();
a.res.timber = 100;
b.res.food = b.rates.foodCap;
reject(s, 0, { ...gift, give: 'food' });
skipped();
b.res.food = 100;
advance(s, TERMS.interval);
assert.equal(view(s).route!.delivered, 2);
assert.equal(view(s).route!.paused, '');
send(s, 1, { ...accept(shipment), action: 'cancel' });
reject(s, 0, { ...ally, action: 'cancel', id: shipment });
const pending = propose(s, trade);
send(s, 0, end);
reject(s, 1, accept(pending));
reject(s, 0, trade);
reject(s, 0, end);
advance(s, TERMS.notice - DT);
assert.ok(view(s).allied && !hostile(s, 1, 0));
advance(s, DT);
assert.ok(!view(s).allied && hostile(s, 0, 1) && hostile(s, 1, 0));
reject(s, 0, ally);
advance(s, TERMS.cooldown);
const renewed = propose(s, ally);
send(s, 1, accept(renewed));
reject(s, 0, end);
advance(s, TERMS.alliance - 2 * TERMS.interval);
const late = propose(s, trade);
advance(s, TERMS.interval);
reject(s, 1, accept(late));
advance(s, TERMS.interval - TERMS.notice);
assert.ok(view(s).alliance?.ending && !view(s).offer);
advance(s, TERMS.notice);
assert.ok(hostile(s, 0, 1) && !view(s).allied);

const team = createMatch({ seed: 72, players: 2, mode: 'coop' });
assert.ok(view(team).allied && view(team).locked);
assert.ok(!hostile(team, 0, 1) && hostile(team, 0, 2));
reject(team, 0, ally);
reject(team, 0, end);
reject(team, 0, { ...gift, target: 2 });
reject(team, 2, gift);
const [one, two] = team.kingdoms;
const gold = one.res.gold;
send(team, 0, gift);
reject(team,0,gift);
assert.deepEqual([one.res.gold, two.res.gold], [gold - LOAD.gold, gold + LOAD.gold]);
const route = propose(team, trade);
send(team, 1, accept(route));
const terrain = team.terrain.slice();
team.terrain.fill(T.WATER);
advance(team, TERMS.interval);
assert.match(view(team).route!.paused, /road/);
team.terrain = terrain;
one.res.food = 220;
two.res.food = 10;
advance(team, TERMS.route - TERMS.interval);
assert.ok(!view(team).route && view(team).locked);
assert.match(view(team).receipt, /4 deliveries/);
const next = propose(team, trade);
send(team, 1, accept(next));
reject(team, 0, { ...ally, action: 'cancel', id: route });
two.alive = false;
const treasury = one.res.gold;
reject(team, 0, gift);
advance(team, TERMS.interval);
assert.ok(!view(team).route && !view(team).allied);
assert.equal(one.res.gold, treasury);

// A ring exchanges the same stock in a circle. Multiple partners must not
// multiply the reward, and only a completed market earns the higher rate.
const ring = createMatch({seed:149, players:3, mode:'coop'});
assert.equal(ring.limit,1800);
const stores = ring.kingdoms.slice(0,3).map(k=>({...k.res}));
for(let from=0;from<3;from++){
  const target=(from+1)%3;
  send(ring,from,{...trade,target});
  send(ring,target,{...accept(treatyView(ring,from,target).offer!.id),target:from});
}
ring.buildings.push({...ring.buildings[0],id:ring.nextId++,type:'market',owner:0,prog:1},
  {...ring.buildings[1],id:ring.nextId++,type:'market',owner:1,prog:0.4});
advance(ring,TERMS.route);
for(let id=0;id<3;id++){
  const bonus=id===0?TERMS.marketBonus:TERMS.bonus;
  assert.deepEqual(ring.kingdoms[id].res,{...stores[id],gold:stores[id].gold+6*bonus});
}

// Two partners cannot both spend the same last load. Routes
// settle in pair order, and a stale acceptance from the other partner never binds.
const trio = createMatch({ seed: 512, players: 3, mode: 'coop', layout: 'straits' });
const early = propose(trio, trade);
send(trio, 0, { ...trade, target: 2, want: 'stone' });
const later = treatyView(trio, 0, 2).offer!.id;
reject(trio, 2, accept(early));
reject(trio, 1, accept(later));
send(trio, 1, accept(early));
send(trio, 2, accept(later));
trio.kingdoms[0].res.food = LOAD.food;
advance(trio, TERMS.interval);
assert.equal(trio.kingdoms[0].res.food, 0);
assert.equal(view(trio).route!.delivered, 1);
assert.equal(treatyView(trio, 0, 2).route!.delivered, 0);
assert.ok(treatyView(trio, 0, 2).route!.paused);
trio.over = { winner: 0, type: 'prestige', time: trio.time, why: 'Time limit' };
const frozen = structuredClone(trio);
assert.ok(applyTreaty(trio, 0, gift));
tickTreaties(trio);
assert.deepEqual(trio, frozen);

// Digest includes pending terms even before they affect the economy or war.
const host = createMatch({ seed: 911, players: 2 }), guest = structuredClone(host);
for (const order of [ally, accept(1), trade, accept(2)]) {
  const seat = order.target === 1 ? 0 : 1;
  send(host, seat, order);
  assert.notEqual(matchDigest(host), matchDigest(guest));
  send(guest, seat, JSON.parse(JSON.stringify(order)));
  assert.equal(matchDigest(host), matchDigest(guest));
}
for (let i = 0; i < TERMS.interval / DT; i++) {
  tickMatch(host);
  treatyView(guest, 1, 0);
  tickMatch(guest);
}
assert.equal(view(host).route!.delivered, 1);
assert.equal(matchDigest(host), matchDigest(guest));
assert.deepEqual(host, guest);
console.log('Treaties passed consent, safe passage, aid, delivery, expiry, hostile orders and replay checks.');
const competing=createMatch({seed:42,players:3,mode:'coop'});
const openingId=propose(competing,trade);
send(competing,0,{...trade,target:2});
send(competing,2,accept(treatyView(competing,0,2).offer!.id));
competing.kingdoms[0].res.food=LOAD.food;
competing.kingdoms[0].rates.net.food=0;
assert.equal(shipmentForecast(competing,0,1,'food','timber').ok,1);
send(competing,1,accept(openingId));
assert.equal(shipmentForecast(competing,0,2,'food','timber').ok,0);
competing.terrain.fill(T.WATER);
assert.match(shipmentForecast(competing,0,1,'food','timber').warning,/blocked/);
const closing=createMatch({players:2,seed:338,mode:'coop'});
closing.time=closing.limit-TERMS.interval;
assert.equal(shipmentForecast(closing,0,1,'food','timber').n,0);
reject(closing,0,trade);

// A hostile force on the road intercepts one trip. A single escort can
// hold off one company without permitting double payment on recovery.
for(const escort of [true,false]){
 const raid=createMatch({players:3,seed:18});
 send(raid,1,accept(propose(raid,ally)));
 send(raid,1,accept(propose(raid,trade)));
 const road=view(raid).route!;
 const mid=road.path[Math.floor(road.path.length/2)];
 for(const c of raid.companies)if(c.owner===2||(escort&&c.owner===1)){
   c.x=mid%raid.w+.5;c.y=Math.floor(mid/raid.w)+.5;
 }
 const start=raid.kingdoms[0].res.food;
 advance(raid,TERMS.interval);
 assert.equal(road.delivered,escort?1:0);
 assert.equal(raid.kingdoms[0].res.food,start-(escort?LOAD.food:0));
}

// An enemy wall built and lost during a trip still invalidates that journey.
const blocked=createMatch({players:3,seed:18});
send(blocked,1,accept(propose(blocked,ally)));
send(blocked,1,accept(propose(blocked,trade)));
const firstTrip=view(blocked).route!;
const cell=firstTrip.path[Math.floor(firstTrip.path.length/2)];
blocked.buildings.push({...blocked.buildings[0],owner:2,type:'wall',x:cell%blocked.w,y:Math.floor(cell/blocked.w),id:blocked.nextId++});
advance(blocked,DT);
assert.match(firstTrip.paused,/Wall/);
blocked.buildings.pop();
assert.equal(shipmentForecast(blocked,0,1,'food','timber').n,5);
advance(blocked,TERMS.interval-DT);
assert.equal(firstTrip.delivered,0);
advance(blocked,TERMS.interval);
assert.equal(firstTrip.delivered,1);
