// Replay value: the Royal Annals, the Daily Realm and weekly decrees, the ruler roster and the house signatures.
//   npx tsx scripts/replay-check.ts
import assert from 'node:assert/strict';
import { newGame, step, declareWar, canPlace, computeRates, callMuster, hireBows, houseOf, spawnCompany, endReign, type State } from '../src/sim/sim';
import '../src/sim/ai';
import { canResume } from '../src/sim/checkpoint';
import { RULERS, DECREES, HOUSE_SIG, U, faceOf, type Decree } from '../src/sim/data';
import { HOUSES, type House } from '../src/sim/dominion';
import { retainResults, sameSetup, challengeHtml, challengeLabel } from '../src/challenge';
import { beaten, type Reign } from '../src/court';
import { dailyRealm, weeklyDecree, dayKey, shiftDay, weekKey } from '../src/daily';

const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
const A = await import('../src/annals');
const opts = { seed: 42, size: 'medium', difficulty: 1, tutorial: false } as const;
const run = (s: State, n: number) => { for (let i = 0; i < n * 5; i++) step(s); };

// ---- Daily and weekly: a date always gives the same realm
assert.deepEqual(dailyRealm('2026-12-22'), dailyRealm('2026-12-22'));
const month = Array.from({ length: 60 }, (_, i) => dailyRealm(shiftDay('2026-12-01', i)));
assert(new Set(month.map(d => d.seed)).size > 55);
assert.equal(new Set(month.map(d => d.house ?? 'vale')).size, 4);
assert.equal(new Set(month.map(d => d.size)).size, 3);
assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
assert.equal(weekKey('2026-12-27'), '2026-12-21');
assert.deepEqual(weeklyDecree('2026-12-21'), weeklyDecree('2026-12-27'));
const decrees = new Set(Array.from({ length: 7 }, (_, i) => weeklyDecree(shiftDay('2026-12-21', 7 * i)).decree));
assert.equal(decrees.size, Object.keys(DECREES).length); assert(decrees.size >= 6);
{
  const make = () => { const s = newGame(dailyRealm('2026-12-22')); run(s, 120); return s; };
  assert.equal(JSON.stringify(make()), JSON.stringify(make()));
}

// ---- Decrees
for (const decree of Object.keys(DECREES) as Decree[]) {
  const s = newGame({ ...opts, decree }); run(s, 3);
  assert(canResume(s), decree); assert.match(challengeHtml(s), new RegExp(DECREES[decree].name)); assert.equal(challengeLabel(s), DECREES[decree].name);
}
{
  const plain = newGame(opts), k = plain.kingdoms[0];
  const lean = newGame({ ...opts, decree: 'lean' });
  assert.equal(newGame({ ...opts, decree: 'opengold' }).kingdoms[1].res.gold, plain.kingdoms[1].res.gold + 150);
  for (const s of [plain, lean]) { s.kingdoms[0].pop = 20; s.buildings.push({ id: s.nextId++, type: 'farm', owner: 0, x: 0, y: 0, hp: 1, maxHp: 1, prog: 1, stage: 0 }); }
  assert(computeRates(lean, lean.kingdoms[0]).net.food < computeRates(plain, k).net.food);
  const walls = newGame({ ...opts, decree: 'nowalls' });
  assert.match(canPlace(walls, walls.kingdoms[1], 'wall', 3, 3), /decree/);
  const peace = newGame({ ...opts, decree: 'peace' });
  declareWar(peace, 1, 0); declareWar(peace, 0, 2); assert(!peace.war[0].some(v => v));
  peace.time = 901; declareWar(peace, 0, 2); assert(peace.war[0][2]);
  const night = newGame({ ...opts, decree: 'night' });
  assert(night.explored.filter(Boolean).length < plain.explored.filter(Boolean).length);
  const quills = newGame({ ...opts, decree: 'quills' }), ink = computeRates(quills, quills.kingdoms[0]), dry = computeRates(plain, k);
  assert(ink.learning > dry.learning && ink.net.gold < dry.net.gold);
}

// ---- Roster
assert.equal(Object.keys(RULERS).length, 9);
for (const p of ['warlord', 'expansionist', 'merchant']) assert.equal(Object.values(RULERS).filter(r => r.p === p).length, 3);
for (const r of Object.values(RULERS)) assert(r.lines.length === 3 && r.desc && r.counter);
assert.equal(new Set(Object.values(RULERS).map(r => r.color)).size, 9);
{
  const seen = new Set<string>();
  for (let seed = 1; seed <= 60; seed++) {
    const s = newGame({ ...opts, seed }), courts = s.kingdoms.slice(1);
    assert.deepEqual(newGame({ ...opts, seed }).kingdoms.map(k => k.trait), s.kingdoms.map(k => k.trait));
    assert.equal(new Set(courts.map(faceOf)).size, courts.length, 'no face twice');
    for (const k of courts) { assert.equal(RULERS[k.trait!].p, k.personality); seen.add(k.trait!); }
  }
  assert.equal(seen.size, 9);
  // Balance benches, named personalities and rooms keep the original trio.
  for (const s of [newGame({ ...opts, headless: true }), newGame({ ...opts, personalities: ['expansionist', 'warlord', 'merchant', 'warlord'] }), newGame({ ...opts, players: 4 })])
    assert(s.kingdoms.every(k => !k.trait));
  const s = newGame(opts); assert(canResume(s));
  const bad = JSON.parse(JSON.stringify(s)); bad.kingdoms[1].trait = 'nobody'; assert(!canResume(bad));
}

// ---- House signatures
{
  const realm = (house: House) => newGame({ ...opts, ...(house === 'vale' ? {} : { house }) });
  for (const h of Object.keys(HOUSES) as House[]) assert.equal(houseOf(realm(h), 0), h);
  assert.equal(houseOf(realm('anvil'), 1), undefined);
  const vale = realm('vale'), k = vale.kingdoms[0], n = () => vale.companies.filter(c => c.owner === 0).length, before = n();
  assert.equal(callMuster(vale, k), ''); assert.equal(n(), before + HOUSE_SIG.muster.companies);
  assert.match(callMuster(vale, k), /age/); k.era = 1; assert.equal(callMuster(vale, k), ''); assert(canResume(vale));
  const haven = realm('haven'), h = haven.kingdoms[0]; h.res.gold = 500;
  assert.equal(hireBows(haven, h), ''); assert.equal(h.res.gold, 410); assert(haven.companies.some(c => c.owner === 0 && c.type === 'archers'));
  assert.match(hireBows(haven, h), /lands in/); haven.time += HOUSE_SIG.bows.gap; assert.equal(hireBows(haven, h), '');
  assert.match(hireBows(vale, k), /Greyhaven/);
  const seen = (house: House) => {
    const s = realm(house), c = spawnCompany(s, s.kingdoms[0], 'militia'); c.x = 14.5; c.y = 14.5; s.explored.fill(0); run(s, 1);
    return s.explored.filter(Boolean).length;
  };
  assert(seen('archive') > seen('vale'));
  // Shieldbearers: the same volley costs Ironfell's spearmen less.
  const volley = (house: House) => {
    const s = realm(house), me = spawnCompany(s, s.kingdoms[0], 'militia'), foe = spawnCompany(s, s.kingdoms[1], 'archers');
    s.war[0][1] = s.war[1][0] = 1; s.kingdoms[1].ai.next = 1e9;
    const open = s.terrain.findIndex((t, i) => t === 0 && s.terrain[i + 2] === 0 && !s.bAt[i] && !s.bAt[i + 2] && i % s.w > 8);
    for (const [c, dx] of [[me, 0], [foe, 2]] as const) { c.x = open % s.w + dx + .5; c.y = Math.floor(open / s.w) + .5; c.order = { kind: 'hold', tx: Math.floor(c.x), ty: Math.floor(c.y), k: -1 }; c.stance = 0; c.path = []; }
    me.stance = 2; run(s, 4); return me.maxHp - me.hp;
  };
  const bare = volley('vale'), shielded = volley('anvil');
  assert(bare > 0 && shielded < bare * .75, `${shielded} of ${bare}`);
}

// ---- Chapters stay beaten after a later defeat
{
  const base = { size: 'small', difficulty: 1, pace: 'standard', tutorial: false, score: 100, time: 1500 } as const;
  let hall: Reign[] = retainResults({ ...base, seed: 7, chapter: 'oath', won: true, road: 'conquest' }, []);
  for (let i = 0; i < 12; i++) hall = retainResults({ ...base, seed: 100 + i, won: false, road: 'prestige' }, hall);
  hall = retainResults({ ...base, seed: 7, chapter: 'oath', won: false, road: 'prestige' }, hall);
  assert(hall.some(r => r.chapter === 'oath' && beaten(r)));
  assert(!sameSetup(hall[0], { ...hall[0], decree: 'lean' }));
}

// ---- The Annals
assert.equal(A.DEEDS.length, 28); assert.equal(new Set(A.DEEDS.map(d => d.id)).size, 28);
for (const bad of ['nonsense', '{"v":1,"deeds":5,"facts":{"wins":"x"},"daily":{"a":1},"seen":[null],"banner":"sable","renown":-4}', '[]']) {
  store.set(A.ANNALS_KEY, bad);
  const a = A.annals(); assert.equal(a.renown, 0); assert.equal(a.banner, 'blue'); assert.deepEqual(a.seen, []); A.annalsHtml();
}
store.clear();
{
  const s = newGame({ ...opts, difficulty: 2 }); s.daily = { key: '2026-12-20', first: false }; A.beginContest(s);
  assert(s.daily!.first); s.time = 600; endReign(s, s.kingdoms[0], 'conquest', 'Test');
  const got = A.chronicleReign(s)!;
  for (const id of ['crown', 'sword', 'vale', 'king', 'unbroken', 'peace', 'swift']) assert(got.deeds.includes(id), id);
  assert.equal(got.renown, 3 + got.deeds.length * A.DEED_RENOWN);
  assert.deepEqual(A.chronicleReign(s), got, 'entered once');
  assert.equal(A.annals().renown, got.renown);
  assert(A.nextDeed(A.annals())); assert.match(A.annalsEndHtml(s), /Next deed/);
  const line = A.shareLine(A.annals(), '2026-12-20'); assert.match(line, /Daily Realm 2026-12-20 · Won by the Sword in 10:00 · \d+ points · Streak 1/);
  assert(!/You|Your Realm|Wolfmark/.test(line));
  // A second go the same day is practice: it can raise the best, never the scored try.
  const again = newGame({ ...opts, difficulty: 2 }); again.daily = { key: '2026-12-20', first: true }; A.beginContest(again); assert(!again.daily!.first);
  for (const day of ['2026-12-21', '2026-12-22']) {
    const d = newGame({ ...opts, seed: +day.slice(-2) }); d.daily = { key: day, first: false }; A.beginContest(d); d.time = 900; endReign(d, d.kingdoms[1], 'learning', 'Test'); A.chronicleReign(d);
  }
  assert.equal(A.streak(A.annals(), '2026-12-22'), 3); assert.equal(A.streak(A.annals(), '2026-12-23'), 3); assert.equal(A.streak(A.annals(), '2026-12-25'), 0);
  assert(A.annals().deeds.daily);
  // Banners unlock with renown and are looks only.
  A.setBanner('sable'); assert.equal(A.annals().banner, 'blue'); A.setBanner('sky'); assert.equal(A.bannerColor(), '#2f9fd0');
  assert.match(A.titleExtra(), /title-daily[\s\S]*title-annals/); assert.match(A.dailyHtml('2026-12-22'), /play-decree/);
}
console.log('Daily and decrees, roster, house signatures, chapter credit and the Royal Annals passed.', U.militia.name);

// Veteran trials are a local opt-in. A loaded map keeps its original target,
// even when another slot raises the personal best or the choice is cleared.
{
  const {enterStandard,surpassed,wonBanner,bannerGoal}=await import('../src/sim/standards');
  store.clear();
  const sample=(s:State,n:number)=>{
    const c=spawnCompany(s,s.kingdoms[0],'militia');
    c.xp=200;c.honors={name:'Wardens of Ashby',wins:n*2,beside:n,rescues:n};
    enterStandard(s,c);
    s.companies.splice(s.companies.indexOf(c),1);
  };
  const s=newGame(opts);A.beginReign(s);sample(s,1);s.time=181;
  endReign(s,s.kingdoms[0],'conquest','Test');
  A.chronicleReign(s);
  assert.equal(A.annals().standards?.beside?.score,1);
  assert(!A.chooseTrial('missing'));
  for(const track of ['away','beside','rescues']){
    assert(A.chooseTrial(track));
    const t=newGame(opts);
    A.beginReign(t);
    assert(t.reignKey&&t.reignKey!==s.reignKey);
    const id=t.reignKey;
    A.beginReign(t);
    assert.equal(t.reignKey,id);
    A.carryTrial(t);
    assert.equal(t.standardTrial?.kind,track);
    assert(A.chooseTrial('off'));
    sample(t,1);
    assert(!surpassed(t)&&wonBanner(t));
    assert.equal(bannerGoal({name:'Veterans',score:12}),3);
    const saved=JSON.parse(JSON.stringify(t));
    assert(canResume(saved));
    saved.decree='night';
    assert(!canResume(saved));
    delete saved.decree;
    saved.standardTrial.name='<img src=x>';
    assert(!canResume(saved));
    const invalid=JSON.parse(JSON.stringify(t));
    invalid.standards.away.score=-1;
    assert(!canResume(invalid));
    sample(t,2);
    assert(surpassed(t));
    assert.equal(t.log.filter(e=>e.text.includes('broke the record')).length,1);
    if(track==='rescues'){
      t.time=181;
      endReign(t,t.kingdoms[0],'conquest','Test');
      const sum=A.chronicleReign(t)!;
      assert(sum.deeds.includes('heir'));
      assert.deepEqual(A.chronicleReign(t),sum);
      assert.equal(A.annals().standards?.rescues?.score,2);
      assert.equal(t.standardTrial?.score,1);
    }
  }
  // Every challenge has a distinct standard to fly on a subsequent map.
  assert(A.annalsHtml().includes('Copper'));
  A.setBanner('copper');
  assert.equal(A.bannerColor(),'#de8143');
  A.setBanner('sun');
  assert.equal(A.annals().banner,'copper');
  for(const kind of ['away','beside']){
    assert(A.chooseTrial(kind));
    const next=newGame(opts);
    A.beginReign(next);A.carryTrial(next);
    sample(next,next.standardTrial!.score+1);
    endReign(next,next.kingdoms[0],'conquest','Test');
    A.chronicleReign(next);
    const id=kind==='away'?'sun':'frost';
    A.setBanner(id);
    assert.equal(A.annals().banner,id);
  }
  assert(A.chooseTrial('rescues'));
  const d=newGame(opts);
  d.daily={key:'2026-12-20',first:true};
  A.carryTrial(d);
  assert(!d.standardTrial);
  const a=A.annals();
  a.standards!.away!.name='<b>invalid</b>';
  store.set(A.ANNALS_KEY,JSON.stringify(a));
  assert(!A.annals().standards&&!A.annalsHtml().includes('<b>invalid</b>'));
  console.log('Three challenge paths, ties, fallen records, save validation, contest isolation and single awards passed.');
}

{
  store.clear();
  const finish=()=>{
    const s=newGame(opts);A.beginReign(s);endReign(s,s.kingdoms[0],'conquest','Test');
    return s;
  };
  const old=finish();
  const writer=localStorage.setItem;
  localStorage.setItem=()=>{throw Error('Quota exceeded')};
  assert(A.annalsEndHtml(old).includes('retry-annals'));
  assert.equal(A.annals().renown,0);
  localStorage.setItem=writer;
  assert(!A.annalsEndHtml(old).includes('retry-annals'));
  const next=finish(),read=localStorage.getItem, stored=read(A.ANNALS_KEY);
  localStorage.getItem=()=>{localStorage.getItem=read;throw Error('Temporary access error')};
  assert(A.annalsEndHtml(next).includes('retry-annals'));
  assert.equal(read(A.ANNALS_KEY),stored);
  assert(!A.annalsEndHtml(next).includes('retry-annals'));
  for(let i=0;i<21;i++)A.chronicleReign(finish());
  const before=A.annals();
  assert.equal(before.seen.length,20);
  A.chronicleReign(old);
  assert.deepEqual(A.annals(),before);
}
console.log('Storage denial, retry and old result deduplication passed.');
{
  const {swear,recordWin,recordDefence}=await import('../src/sim/honors');
  for(const kind of ['away','beside','rescues'] as const){
    const s=newGame(opts),g=s.generals![0];
    A.beginReign(s);
    const c=spawnCompany(s,s.kingdoms[0],'militia');
    assert(swear(s,c,kind));
    c.x=g.x+(kind==='away'?6:0);c.y=g.y;
    if(kind==='rescues')recordDefence(s,c,'Farm');
    else recordWin(s,0,c,undefined,'company');
    assert.equal(c.xp,80);assert.equal(s.swornDeeds?.[kind]?.name,c.honors?.oath?.title);
    endReign(s,s.kingdoms[1],'conquest','Test');
    const result=A.chronicleReign(s)!;
    assert(result.deeds.includes({away:'vanguard',beside:'kingsguard',rescues:'wardens'}[kind]));
    assert(A.annalsEndHtml(s).includes(c.honors!.oath!.title));
    assert.equal(A.annals().facts['sworn_'+kind],1);
  }
}
console.log('Three oath rewards recorded once across three different reigns, including losses.');
{
  store.clear();
  for(const [name,time,leader] of [['Ashby',35,'Ashby'],['Stone',35,'Ashby'],['North',22,'North'],['South',50,'North']] as const){
    const s=newGame(opts);
    A.beginReign(s);A.carryTrial(s);
    if(name!=='Ashby'){
      assert(s.priorDeeds?.rescues);
      const save=JSON.parse(JSON.stringify(s));
      assert(canResume(save));
      save.priorDeeds.rescues.name='<bad>';
      assert(!canResume(save));
    }
    run(s,time);
    s.swornDeeds={rescues:{name:'Wardens of '+name,at:s.time}};
    endReign(s,s.kingdoms[1],'conquest','Test');
    const result=A.annalsEndHtml(s);
    assert.equal(result.includes('Faster than Wardens of Ashby'),name==='North');
    assert.equal(A.annals().fastest?.rescues?.name,'Wardens of '+leader);
    assert.equal(A.annalsEndHtml(s),result);
  }
  assert(A.annalsHtml().includes('Fastest first deeds'));
  assert.equal(A.annals().facts.sworn_rescues,4);
  const a=A.annals();
  a.fastest!.rescues!.name='<invalid>';
  store.set(A.ANNALS_KEY,JSON.stringify(a));
  assert(!A.annals().fastest&&A.annals().facts.sworn_rescues===4);
  console.log('First-deed races persist across four reigns, including a tie, a new best, a slower run and a corrupt record.');
}
