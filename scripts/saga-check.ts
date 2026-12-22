import assert from 'node:assert/strict';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { DT, T, type BType } from '../src/sim/data';
import { issueFieldOrder } from '../src/sim/general-orders';
import { queueShip } from '../src/sim/navy';
import { sagaAct, sagaBrief, sagaView, tickSaga, validSaga } from '../src/sim/saga';
import {
  availableTechs, declareWar, hurtCompany, makePeace, newGame, placeBuilding, reveal, sendGift,
  setResearch, signPact, spawnTutorialBandit, step, techCost, trade, trainCompany, type State,
} from '../src/sim/sim';

const copy = (s: State): State => JSON.parse(JSON.stringify(s));
const fresh = () => newGame({seed:1739, size:'small', difficulty:1, tutorial:false});
const goals = new Set<string>(), endings = new Set<string>();
const wait = (s: State, seconds: number) => {
  for (let t=0; t<Math.round(seconds/DT); t++) step(s);
  assert(!s.over);
};
const take = (s: State, ...actions: string[]) => {
  for (const id of actions) {
    const {token} = sagaView(s);
    const rng = s.rng;
    assert.equal(sagaAct(s,token,id),'',id);
    assert.equal(s.rng,rng);
    assert(validSaga(s),id);
    assert(sagaAct(s,token,id),'repeated command paid twice');
    assert.deepEqual(sagaView(s),sagaView(copy(s)),id);
    if (s.saga?.pledge) goals.add(s.saga.pledge.goal);
  }
};
const report = (s: State) => {
  assert(sagaBrief(s).ready,JSON.stringify(sagaView(s).task));
  take(s,'claim');
  const v = sagaView(s);
  assert(v.recap);
  if (v.phase === 'ending') {
    endings.add(v.heading);
    assert(!s.over && v.actions.length === 0);
    assert(looksLikeSave(copy(s)) && canResume(s));
    assert(sagaAct(s,v.token,'claim'));
    assert(sagaAct(s,v.token,'mode'));
  }
};
const begin = (mode = 'solo') => {
  const s = fresh();
  take(s,mode,'court-1');
  return s;
};
// Ask for a destination twice, just as a player reopening the book would.
// Only the explicit order should move the general, including across a reload.
for(const shore of [false,true]){
  const s=begin();
  take(s,...(shore?['supper','claim','table']:['ride']));
  const pick=(state:State)=>shore?sagaView(state).side:sagaView(state).task;
  const q=pick(s);
  assert(q?.ride && q.tile && !q.ready,JSON.stringify(q));
  assert(s.explored[q.tile[1]*s.w+q.tile[0]]);
  assert.deepEqual(q.tile,pick(copy(s))?.tile);
  assert(!s.generals![0].field);
  assert.equal(issueFieldOrder(s,0,'move',...q.tile),'');
  const loaded=copy(s);
  assert(canResume(loaded));
  wait(loaded,12);
  assert(pick(loaded)?.ready,JSON.stringify(pick(loaded)));
  if (!shore) report(loaded);
}
function build(s: State, type: BType) {
  const cell = s.terrain.findIndex((t,i) => !s.bAt[i] && t === (type === 'harbor' ? T.WATER : T.GRASS));
  assert(cell >= 0);
  return placeBuilding(s,s.kingdoms[0],type,cell%s.w,Math.floor(cell/s.w),true)!;
}
const muster = (s: State) => {
  const k = s.kingdoms[0];
  k.pop = 8;
  k.res.food = 180;
  k.res.timber = Math.max(k.res.timber, 60); // spearmen now cost 45 food and 30 timber
  assert.equal(trainCompany(s,k,'militia'),'');
  wait(s,17);
};
const ride = (s: State, x: number, y: number) => {
  const g = s.generals![0];
  g.x = x+.5;
  g.y = y+.5;
  reveal(s);
  tickSaga(s);
};

// Simply opening the story or ignoring it has no effect, including on the
// random stream that decides weather, enemy activity and ordinary events.
{
  const a = fresh(), b = fresh();
  for (let n=0; n<40; n++) {
    assert.equal(sagaBrief(a).phase,'offer');
    sagaView(a);
    step(a); step(b);
  }
  assert.deepEqual(a,b);
  assert(looksLikeSave(a));
  assert(sagaAct(a,sagaView(a).token,'claim'));
  assert.deepEqual(a,b);
}

// All three clues, two breaches and a renewed alliance during a shared story.
{
  let s = begin('coop');
  take(s,'supper');
  assert(sagaAct(s,sagaView(s).token,'claim'));
  take(s,'witness');
  s = copy(s);
  assert(looksLikeSave(s) && canResume(s));
  const k = s.kingdoms[0];
  k.res.food = 27.99;
  const before = copy(s);
  assert(sagaAct(s,sagaView(s).token,'claim'));
  assert.deepEqual(s,before);
  k.res.food = 120;
  report(s);
  assert.equal(k.res.food,92);
  assert.equal(k.res.timber,180);
  assert.equal(s.saga!.trust,2);
  take(s,'table','stores');
  assert(!sagaBrief(s).ready);
  const bank = s.terrain.findIndex((t,i) => t === T.FORD || (t === T.GRASS && s.terrain[i+s.w] === T.WATER));
  assert(bank >= 0);
  ride(s,bank%s.w,Math.floor(bank/s.w));
  ride(s,k.hx,k.hy);
  build(s,'cottage'); build(s,'cottage');
  assert(sagaView(s).side?.ready);
  report(s);
  assert.equal(k.res.timber,204);
  take(s,'treaty','envoy');
  s.met = [1];
  signPact(s,0,1);
  assert(sagaBrief(s).ready);
  const trust = s.saga!.trust;
  declareWar(s,0,1);
  assert(!sagaBrief(s).ready);
  assert.equal(s.saga!.breaches,1);
  makePeace(s,1,0);
  assert.equal(sagaView(s).bond,'broken');
  signPact(s,1,0);
  assert.equal(s.saga!.trust,trust-1);
  const rel = s.rel[1][0];
  report(s);
  assert.equal(s.rel[1][0],rel+10);
  take(s,'guard','stores');
  build(s,'cottage');
  muster(s);
  report(s);
  take(s,'pilot','envoy');
  const dock = build(s,'harbor');
  assert.equal(queueShip(s,dock,'cutter'),'');
  assert(!sagaBrief(s).ready);
  wait(s,20);
  report(s);
  take(s,'bread','witness');
  wait(s,46);
  k.res.food = 180;
  k.res.timber = Math.max(k.res.timber, 60); // spearmen now cost 45 food and 30 timber
  assert(sagaView(s).side?.ready);
  report(s);
  assert.deepEqual(s.saga!.side,['lanterns','names','watch']);
  take(s,'truce','witness');
  wait(s,23);
  declareWar(s,0,1);
  makePeace(s,1,0);
  wait(s,23);
  assert(!sagaBrief(s).ready,'peace must be continuous');
  wait(s,22);
  k.pop = 12;
  report(s);
  take(s,'compact','stores');
  signPact(s,0,1);
  report(s);
  const final = sagaView(s);
  assert.equal(final.breaches,2);
  assert.equal(final.heading,'Two seals in red wax');
  assert.match(final.body,/missing leaf/);
  assert.match(final.body,/old one/);
  declareWar(s,0,1);
  assert.deepEqual(sagaView(s),final,'a later war rewrote the ending');
}

// No preset relationship is needed. A solo reign can earn a different ending
// through scouting, guiding the general, research, and finding a foreign court.
{
  const s = begin(), k = s.kingdoms[0];
  take(s,'ride');
  ride(s,s.w-1-k.hx,s.h-1-k.hy);
  ride(s,k.hx,k.hy);
  report(s);
  take(s,'towpath');
  assert(!sagaBrief(s).ready,'old exploration must not count');
  ride(s,Math.floor(s.w/2),Math.floor(s.h/2));
  report(s);
  take(s,'courier');
  ride(s,s.w-1-k.hx,k.hy);
  report(s);
  take(s,'law');
  const study = availableTechs(k)[0];
  assert(setResearch(s,k,study));
  k.rprog = techCost(s,study);
  wait(s,1);
  report(s);
  build(s,'monastery');
  take(s,'reeds');
  s.explored.fill(1);
  report(s);
  take(s,'inquest');
  k.loyalty = 62;
  report(s);
  take(s,'parley');
  s.met = [1];
  k.pop = 12;
  report(s);
  const fork = copy(s);
  take(s,'charter');
  assert(!sagaBrief(s).ready);
  k.era = 1;
  fork.kingdoms[0].era = 1;
  k.res.food = 88;
  report(s);
  assert.equal(k.res.food,16);
  take(fork,'crown');
  const site = build(fork,'cottage');
  site.prog = .8;
  assert(!sagaBrief(fork).ready,'an unfinished site is not a completion');
  site.prog = 1;
  report(fork);
}

// Branch-specific contracts, a genuine outlaw defeat and two paid trades.
{
  const s = begin(), k = s.kingdoms[0];
  take(s,'hire');
  build(s,'market');
  report(s);
  take(s,'payroll');
  assert(!sagaBrief(s).ready);
  build(s,'barracks');
  report(s);
  take(s,'broker');
  report(s);
  take(s,'exile');
  report(s);
  const branch = copy(s);
  take(s,'pursuit');
  const outlaw = spawnTutorialBandit(s)!;
  hurtCompany(s,outlaw,999,0);
  assert(sagaView(s).task?.ready && !sagaBrief(s).ready);
  assert(sagaAct(s,sagaView(s).token,'claim'),'must have a signal station');
  build(s,'tower');
  report(s);
  take(s,'auction');
  for (let i=0; i<2; i++) assert.equal(trade(s,k,'timber',false),'');
  report(s);
  const hearing = copy(s);
  take(s,'bailiff');
  muster(s); muster(s);
  k.pop = 12;
  report(s);
  take(s,'customs');
  muster(s);
  k.era = 1;
  report(s);
  take(hearing,'envoys');
  hearing.met = [1];
  hearing.kingdoms[0].pop = 12;
  hearing.kingdoms[0].res.gold = 200;
  assert.equal(sendGift(hearing,hearing.kingdoms[0],hearing.kingdoms[1]),'');
  report(hearing);
  take(hearing,'compact');
  hearing.kingdoms[1].alive = false;
  assert(!sagaBrief(hearing).ready);
  take(hearing,'vigil');
  wait(hearing,30);
  report(hearing);
  take(branch,'manifest');
  build(branch,'monastery');
  for (let i=0; i<2; i++) assert.equal(trade(branch,branch.kingdoms[0],'timber',false),'');
  report(branch);
  take(branch,'bread');
  branch.kingdoms[0].res.food = 100;
  report(branch);
  take(branch,'jury');
  branch.kingdoms[0].era = 1;
  build(branch,'monastery'); build(branch,'monastery');
  report(branch);
  take(branch,'chapter');
  report(branch);
}

// The two seats can switch or abandon an errand without settling a pledge.
{
  const s = begin('coop');
  take(s,'supper','mode');
  assert.equal(sagaView(s).phase,'quest');
  take(s,'mode','stores','change','mode','supper');
  report(s);
  assert.equal(s.kingdoms[0].res.timber,180);
  take(s,'table');
  for (const patch of [{target:0},{target:1},{goal:'trade'},{start:1},{id:'towpath'},{done:true},{decision:'fake'}]) {
    const changed = copy(s);
    Object.assign(changed.saga!.pledge!,patch);
    assert(!looksLikeSave(changed),JSON.stringify(patch));
  }
  const broken = copy(s);
  broken.saga!.choices[0] = 'ride';
  assert(!looksLikeSave(broken),'second act from the wrong branch');
  const gone = copy(s);
  gone.saga!.court = 90;
  assert(!looksLikeSave(gone));
  const blocked = begin();
  take(blocked,'ride');
  ride(blocked,blocked.w-1-blocked.kingdoms[0].hx,blocked.h-1-blocked.kingdoms[0].hy);
  report(blocked);
  blocked.explored.fill(1);
  assert(sagaView(blocked).actions.find(a=>a.id==='towpath')?.disabled);
  take(blocked,'psalter');
  build(blocked,'monastery');
  report(blocked);
}
assert.equal(endings.size,6);
assert.equal(goals.size,18);
console.log('The Drowned Bell passed',goals.size-1,'quest types plus the vigil fallback,',endings.size,'outcomes, solo, council, all side clues, interrupted peace, save safety and one-time rewards.');

// Play from an unmodified opening, with the normal rival, mission and site
// updates. Pay for every site. Walk using the same orders as the general panel.
await import('../src/sim/ai');
await import('../src/sim/missions');
await import('../src/sim/sites');
for (const size of ['small','medium','large','grand'] as const) for (const seed of [1739,288]) {
  const s = newGame({seed,difficulty:1,size,tutorial:false}), k = s.kingdoms[0];
  function commission(type: BType) {
    for (let i=0; i<s.terrain.length; i++) {
      if (placeBuilding(s,k,type,i%s.w,Math.floor(i/s.w))) return;
    }
    assert.fail('Could not pay for ' + type);
  }
  function rideOut() {
    for (let i=0; i<s.terrain.length; i++) {
      const x = i%s.w, y = Math.floor(i/s.w);
      if (Math.hypot(x-k.hx,y-k.hy)>9 && !issueFieldOrder(s,0,'move',x,y)) return;
    }
    assert.fail('No route for the general');
  }
  function complete(seconds: number) {
    for (let i=0; i<seconds/DT && !sagaBrief(s).ready; i++) {
      if (!k.researching && k.era === 0 && s.saga!.choices.length >= 4) {
        const available = availableTechs(k);
        assert(setResearch(s,k,available.includes('feudalism') ? 'feudalism' : available[0]));
      }
      step(s);
    }
    report(s);
  }
  take(s,'solo','court-1','ride');
  assert.equal(issueFieldOrder(s,0,'explore',-1,-1),'');
  complete(30);
  take(s,'towpath');
  complete(30);
  take(s,'courier');
  rideOut();
  complete(40);
  take(s,'law');
  commission('monastery');
  assert(setResearch(s,k,availableTechs(k)[0]));
  complete(120);
  take(s,'signal');
  rideOut();
  complete(30);
  take(s,'bread');
  complete(60);
  take(s,'jury');
  commission('farm');
  commission('cottage');
  complete(200);
  take(s,'crown');
  commission('cottage');
  complete(200);
  assert.equal(sagaView(s).heading,'The rent roll');
  assert(k.era > 0);
  console.log(size,seed,'command-only campaign finished at',Math.floor(s.time),'seconds');
}
