import { swear } from '../src/sim/honors';
import { contests, surpassed, wonBanner, type Roll } from '../src/sim/standards';
// npx tsx scripts/campaign-check.ts [--full]
// --full also plays nine seeded, non-headless reigns. Seat zero uses the AI
// planners, makes a road commitment and answers the actual decision cards.
import assert from 'node:assert/strict';
import { stallProject, aiEconomy, aiHook, canAfford, computeRates, declareWar, EVENTS, fmtTime, getB, newGame, offerEvent, orderCompany, placeBuilding, prestige, queueStudy, researchRate, resolveEvent, setResearch, signPact, State, step, techCost, victoryInfo } from '../src/sim/sim';
import { CADENCE, CATHEDRAL_STAGES, DT, RES, T, U } from '../src/sim/data';
import { baseOutput, chapterObjectives, chooseRoad, endReport, missionState, race, ROAD_ORDER, roadOpen, skipObjective } from '../src/sim/missions';
import { aiProjects } from '../src/sim/projects';
import { leagueStatus } from '../src/sim/diplo';
import '../src/sim/ai';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';

// A pact partner within seconds of finishing the Book. An old forecast must
// not hide the deadline or send us to a disabled button after intervention.
{
  const s = newGame({seed:1739, size:'small', difficulty:1, tutorial:false});
  const [me,, rival] = s.kingdoms;
  s.time = 1920; s.tick = Math.round(s.time / DT);
  me.res.gold = 1500;
  signPact(s, me.id, rival.id);
  rival.era = 3;
  rival.ai.aim = 'learning';
  rival.techs = ['masonry','forestry','crop_rotation','feudalism','scriptoria','guilds','herbalism','castle_age','universities','scholasticism','fortification','renaissance','printing_press'];
  setResearch(s,rival,'the_flowering');
  rival.works = [1,1,1];
  rival.rates = computeRates(s,rival);
  rival.rprog = techCost(s,'the_flowering') - researchRate(s,rival) * 4;
  s.eta = { '2:learning': [71,20] };
  assert.match(race(s).headline, /~4s/);
  assert.equal(race(s).alert?.where.sel,'#stall-2');
  assert.match(stallProject(s,me,rival),/scholars lose/);
  s.tick += 10; s.time += 2;
  assert.equal(race(s).alert?.where.sel,'#rival-2');
  assert.match(race(s).alert!.why,/118s/);
  assert.doesNotMatch(race(s).alert!.goal,/pay saboteurs/i);
}

function verifyState(s: State) {
  for (const k of s.kingdoms) {
    for (const r of RES) assert(Number.isFinite(k.res[r]) && k.res[r] >= -1e-6, `${k.name}: ${r} at tick ${s.tick}`);
    assert.equal(!!getB(s, k.keepId), k.alive);
    assert.equal(k.techs.length, new Set(k.techs).size);
    for (const o of s.kingdoms) {
      assert.equal(s.war[k.id][o.id], s.war[o.id][k.id]);
      assert(!(s.war[k.id][o.id] && s.pact[k.id][o.id]));
    }
    for (const progress of Object.values(victoryInfo(s, k))) assert(progress >= 0 && progress <= 1);
  }
  for (const b of s.buildings) assert.equal(s.bAt[b.y * s.w + b.x], b.id);
  for (const c of s.companies) {
    assert(c.owner < 0 || s.kingdoms[c.owner].alive);
    assert(Number.isFinite(c.x + c.y + c.hp));
  }
}
function verifyEnd(s: State) {
  assert(s.over && s.over.time <= s.limit);
  assert(s.kingdoms[s.over.winner].alive);
  assert.equal(s.log[s.log.length - 1].kind, 'end');
  assert.equal(s.event, null);
  const report = endReport(s);
  assert.equal(report.rows.filter(row => row.winner).length, 1);
  assert.equal(report.won, s.over.winner === 0);
  assert(!/undefined|NaN|Infinity/.test(JSON.stringify(report)));
  const final = JSON.stringify(s);
  step(s);
  assert.equal(JSON.stringify(s), final, 'game continued after the result');
  verifyState(s);
}

function fullCampaigns() {
  const archive:Roll={};
  const sizes = ['small', 'medium', 'large'] as const;
  const speeds = ['short', 'standard', 'long'] as const;
  for (const difficulty of [0, 1, 2]) for (const [i, road] of ROAD_ORDER.entries()) {
    if (process.env.DIFFICULTY && Number(process.env.DIFFICULTY) !== difficulty) continue;
    const size = sizes[(i + difficulty) % 3], pace = speeds[(i + 2 * difficulty) % 3], seed = 9821 + 101 * difficulty + i;
    let s = newGame({ seed, size, pace, difficulty, tutorial: false });
    // Carry a previous record into the next match, cycling each available
    // challenge. Only the planner plays, without boosts or staged raids.
    const options=contests.filter(kind=>archive[kind]);
    const kind=options[(i+difficulty)%options.length];
    if(kind && archive[kind])s.standardTrial={kind,...archive[kind]!};
    s.kingdoms[0].ai.aim = road;
    let cards = 0;
    const thieves=new Set<number>(),veterans=new Set<string>();
    let firstVeteran=Infinity, firstSworn=Infinity;
    const path=kind??'rescues';
    while (!s.over && s.tick <= s.limit / DT) {
      step(s);
      if (s.over) break;
      for(const c of s.companies){
        if(process.argv.includes('--oath')&&firstSworn===Infinity&&c.owner===0&&swear(s,c,path)){
          firstSworn=s.time;
          console.log('First oath',seed,fmtTime(s.time),c.honors!.oath!.title);
        }
        if(c.stolen)thieves.add(c.id);
        if(c.honors?.name){veterans.add(c.honors.name);firstVeteran=Math.min(firstVeteran,s.time)}
      }
      if (s.tick % 1500 === 0) {
        verifyState(s);
        const old = race(s).headline;
        s = JSON.parse(JSON.stringify(s));
        assert(looksLikeSave(s) && canResume(s), `Cannot restore ${seed} at tick ${s.tick}`);
        assert.equal(race(s).headline, old);
      }
      const k = s.kingdoms[0];
      if (s.event) {
        const e = s.event;
        const pick = EVENTS[e.id].choices.findIndex(c => {
          const cost = c.costFn?.(e.data) ?? c.cost;
          return !c.why?.(s, k, e.data) && (!cost || canAfford(k, cost));
        });
        assert(pick >= 0, `No valid choice on ${e.id}`);
        resolveEvent(s, pick);
        assert.notEqual(s.event, e);
        cards++;
      }
      if (s.time >= k.ai.next) {
        if (!missionState(s).road && roadOpen(s)) chooseRoad(s, road);
        for (const o of chapterObjectives(s)) if (o.canSkip && !o.opt && missionState(s).ch < 4) skipObjective(s, o.id);
        aiHook(s, k);
        // The balance runner grants a road at age 1. In a campaign this
        // decision belongs to the mission screen, which may still be locked.
        const committed = k.road;
        aiEconomy(s, k);
        k.road = committed;
        aiProjects(s, k);
      }
    }
    verifyEnd(s);
    assert.equal(missionState(s).road, road);
    assert(cards > 0);
    if (s.over!.winner === 0 && s.over!.type === road && missionState(s).ch === 4) {
      assert(endReport(s).chapters[4].done);
    }
    if(s.standardTrial)console.log('Challenge',JSON.stringify({seed,...s.standardTrial,banner:wonBanner(s),broken:surpassed(s)}));
    for(const kind of contests){
      const m=s.standards?.[kind];
      if(m&&m.score>(archive[kind]?.score??0))archive[kind]=m;
    }
    console.log('Field records', JSON.stringify({seed,raiders:thieves.size,veterans:veterans.size,sworn:s.swornDeeds,
      first:Number.isFinite(firstVeteran)?fmtTime(firstVeteran):null,standards:s.standards??{}}));
    console.log(`seed ${seed} d${difficulty} ${size} ${pace} ${road}: seat ${s.over!.winner} by ${s.over!.type} at ${fmtTime(s.time)}, ${cards} cards, chapter ${missionState(s).ch + 1}`);
  }
}

function fixture(difficulty = 1) {
  const s = newGame({ seed: 4242, size: 'small', difficulty, tutorial: false });
  for (const k of s.kingdoms) k.ai.next = 1e9;
  return s;
}
// Credit a completed chapter during the attack lesson exactly once.
{
  const s=fixture(), ms=missionState(s), k=s.kingdoms[0];
  s.tut=10;
  ms.done.push('farm','lumber','homes','study1','pop12');
  for(let i=0;i<5;i++)step(s);
  assert.equal(ms.ch,1);
  assert.deepEqual(ms.receipts?.[0],{food:40,timber:60});
  const paid=k.res.timber;
  s.tut=-1;
  for(let i=0;i<5;i++)step(s);
  assert.deepEqual(ms.chDone,[0]);
  assert(k.res.timber-paid<1);
}
// With identical diplomacy and timing, only a sighted market can attract a merchant.
for (const visible of [false,true]) {
  const s=newGame({seed:832,size:'small',difficulty:2,tutorial:false,personalities:['expansionist','merchant','warlord']});
  const [home,merchant]=s.kingdoms,site=visible?merchant:home;
  s.time=500; s.tick=2500; s.terrain.fill(T.GRASS); s.camps=[]; s.companies=[]; s.met=[1];
  merchant.techs=['guilds']; merchant.ai.aim='learning'; merchant.era=1;
  placeBuilding(s,home,'market',site.hx+1,site.hy,true);
  for(let i=0;i<50 && !s.event;i++) {aiHook(s,merchant);s.time+=3;}
  assert.equal(s.event?.id==='pact_offer',visible);
}
function finalChapter(s: State, road: typeof ROAD_ORDER[number]) {
  const ms = missionState(s);
  ms.ch = 4;
  ms.chDone = [0, 1, 2, 3];
  chooseRoad(s, road);
}
function finishStudy(s: State, seat: number, left: number) {
  const k = s.kingdoms[seat];
  k.era = 3;
  k.techs.push('printing_press');
  k.researching = 'the_flowering';
  k.rprog = techCost(s, k.researching) - left;
}
function approach(s: State, attacker: number, defender: number) {
  const target = s.kingdoms[defender];
  const hp = U.siege.hp;
  const company = { id: s.nextId++, owner: attacker, type: 'siege' as const, x: target.hx + 0.5, y: target.hy + 1.5,
    hp, maxHp: hp, order: { kind: 'hold' as const, tx: target.hx, ty: target.hy, k: -1 }, path: [], repath: 0, fight: 0 };
  s.companies.push(company);
  orderCompany(s, company, { kind: 'assault', tx: target.hx, ty: target.hy, k: defender });
  return getB(s, target.keepId)!;
}
function verifyClosingChapter(s: State, type: string) {
  verifyEnd(s);
  assert.equal(s.over!.type, type);
  assert.equal(s.over!.winner, 0);
  const ch = endReport(s).chapters[4];
  assert(ch.done && !ch.current);
  assert.equal(ch.n, ch.total);
}

// Whichever court crosses first wins, even inside the same one-second UI update.
{
  const s = fixture();
  finishStudy(s, 0, 0.16);
  finishStudy(s, 1, 0.01);
  step(s);
  verifyEnd(s);
  assert.equal(s.over!.winner, 1);
}
{
  const s = fixture();
  finalChapter(s, 'learning');
  finishStudy(s, 0, 0.01);
  step(s);
  verifyClosingChapter(s, 'learning');
}
{
  const s = fixture(), k = s.kingdoms[0];
  finalChapter(s, 'cathedral');
  const b = placeBuilding(s, k, 'cathedral', k.hx + 4, k.hy, true)!;
  b.stage = CATHEDRAL_STAGES - 1;
  b.prog = 0.99999;
  for (const r of RES) k.res[r] = 900;
  step(s);
  verifyClosingChapter(s, 'cathedral');
}
{
  const s = fixture();
  finalChapter(s, 'conquest');
  for (const id of [1, 2]) {
    const keep = approach(s, 0, id);
    keep.hp = 0.01;
    for (let i = 0; i <= CADENCE.siege.windup; i++) step(s);
    assert(!s.kingdoms[id].alive);
  }
  verifyClosingChapter(s, 'conquest');
}
{
  const s = fixture(), k = s.kingdoms[0];
  const keep = approach(s, 1, 0);
  placeBuilding(s, k, 'tower', k.hx + 1, k.hy, true);
  for (let i = 0; i <= CADENCE.siege.windup; i++) step(s);
  assert.equal(s.toasts.filter(t => t.text.includes('under the ram')).length, 1);
  for (let i = 1; i < CADENCE.siege.cycle * 2; i++) step(s);
  assert.equal(s.toasts.filter(t => t.text.includes('under the ram')).length, 1);
  keep.hp = 0.01;
  step(s);
  verifyEnd(s);
  assert.equal(s.over!.winner, 1);
  assert.match(endReport(s).tip, /1 completed watchtower/);
}
{
  const s = fixture(), k = s.kingdoms[1];
  s.time = s.limit - DT - 1e-9;
  s.tick = s.limit / DT - 1;
  k.stats.kills = 20;
  k.ai.next = 0;
  const score = prestige(s, k);
  step(s);
  verifyEnd(s);
  assert.equal(s.over!.type, 'prestige');
  assert.equal(s.over!.time, s.limit);
  assert.equal(s.over!.winner, k.id);
  assert.equal(prestige(s, k), score);
  assert.equal(k.ai.next, 0);
}
for (const difficulty of [0, 1, 2]) {
  const s = fixture(difficulty), k = s.kingdoms[1];
  finishStudy(s, 1, 100);
  declareWar(s, 1, 0);
  k.res.gold = 0;
  k.ai.razedAt = s.time;
  k.rates.net.gold = -1;
  for (let i = 0; i < 10; i++) {
    const previous = k.rprog;
    step(s);
    assert(k.rprog > previous);
    assert(Math.abs(k.rprog - previous - researchRate(s, k) * DT) < 1e-8);
  }
  const duration = [10, 7, 5][difficulty];
  const data = { from: 1, gold: 0 };
  assert(offerEvent(s, 'peace_offer', data));
  assert(EVENTS.peace_offer.text(s, data).includes(`${duration} minutes`));
  resolveEvent(s, 0);
  assert.equal(s.truce[0][1], s.time + duration * 60);
  if (difficulty === 0) {
    s.sq = { plan: { at: 0, k: 1, b: s.kingdoms[0].keepId } };
    aiHook(s, k);
    assert(!s.sq.plan && !s.war[0][1]);
    assert(s.truce[0][1] > s.time);
  }
  if (difficulty === 2) assert.match(leagueStatus(s), /cathedral stage 1/);
}
{
  const s = fixture(), ms = missionState(s), k = s.kingdoms[0];
  ms.ch = 1;
  for (let i = 0; i < 5; i++) step(s);
  k.stats.kills++;
  placeBuilding(s, k, 'tower', k.hx + 4, k.hy, true);
  for (let i = 0; i < 5; i++) step(s);
  assert(!ms.done.includes('fight') && !ms.done.includes('tower'));
  k.stats.camps = 1;
  const near=placeBuilding(s, k, 'tower', k.hx + 1, k.hy, true)!;
  near.prog=0;
  for (let i=0;i<5;i++) step(s);
  assert(ms.done.includes('fight') && !ms.done.includes('tower'));
  near.prog=1;
  for (let i=0;i<5;i++) step(s);
  assert(ms.done.includes('fight') && ms.done.includes('tower'));
}
{
  const s = fixture(), k = s.kingdoms[0];
  offerEvent(s, 'relic');
  const before = k.res.gold;
  assert.match(resolveEvent(s, 0), /no study/);
  assert.equal(k.res.gold, before);
  resolveEvent(s, 1);
  offerEvent(s, 'pact_offer', { from: 1 });
  declareWar(s, 0, 1);
  assert.equal(s.event, null);
  signPact(s, 1, 0);
  assert(!s.pact[0][1]);
}
{
  const s = fixture(), k = s.kingdoms[0];
  k.techs.push('guilds');
  signPact(s, 1, 0);
  const markets = [1, 2, 3, 4].map(i => placeBuilding(s, k, 'market', k.hx + i, k.hy, true)!);
  const r = computeRates(s, k);
  const expected = markets.reduce((sum, b) => sum + baseOutput(s, k, b), 0) * r.staff * (0.7 + 0.006 * k.loyalty);
  const actual = r.parts.gold.find(([label]) => label.startsWith('Markets'))![1] * 60;
  assert(Math.abs(actual - expected) < 1e-8);
}
{
  const s = fixture();
  s.time = s.limit - 181;
  s.tick = (s.limit - 181) / DT;
  s.kingdoms[1].stats.kills = 3;
  for (let t = 0; t < 60; t++) step(s);
  assert.match(race(s).clock, /behind/);
  assert.equal(s.toasts.filter(x => x.go?.label === 'Standings').length, 1);
}
// Each local study depends on one completed site, with the same rate for a
// queued study as a direct choice. Only a human sees the explored map.
for (const [study, site, ground, neighbor] of [
  ['crop_rotation', 'farm', T.FERTILE, T.FORD],
  ['forestry', 'lumber', T.GRASS, T.FOREST],
  ['masonry', 'quarry', T.HILL, T.HILL],
  ['guilds', 'harbor', T.WATER, T.WATER],
] as const) for (const seat of [0, 1]) {
  const s = fixture(), k = s.kingdoms[seat], x = k.hx + 1, y = k.hy, at = y * s.w + x;
  s.terrain.fill(T.GRASS);
  s.terrain[at] = ground;
  const base = researchRate(s, k, study), other = researchRate(s, k, 'folk_moots');
  const b = placeBuilding(s, k, site, x, y, true)!;
  if (site === 'lumber' || site === 'quarry') s.terrain[at + s.w] = s.terrain[at - s.w] = neighbor;
  if (site !== 'harbor') assert.equal(researchRate(s, k, study), base);
  s.terrain[at + 1] = neighbor;
  b.prog = .99;
  assert.equal(researchRate(s, k, study), base);
  b.prog = 1;
  const faster = base * 1.2;
  assert(Math.abs(researchRate(s, k, study) - faster) < 1e-8);
  assert.equal(researchRate(s, k, 'folk_moots'), other);
  if (k.human) {
    const hidden = site === 'harbor' ? at : at + 1;
    s.explored[hidden] = 0;
    assert.equal(researchRate(s, k, study), base);
    s.explored[hidden] = 1;
  }
  if (site === 'farm') {
    s.terrain[at] = T.GRASS;
    assert.equal(researchRate(s, k, study), base);
    s.terrain[at] = ground;
    s.terrain[at + 1] = T.WATER;
    assert(Math.abs(researchRate(s, k, study) - faster) < 1e-8);
  }
  if (site === 'quarry') {
    placeBuilding(s, k, 'mine', x + 1, y, true);
    assert.equal(researchRate(s, k, study), base);
  }
  if (site === 'harbor') {
    const second = placeBuilding(s, k, site, x + 1, y, true)!;
    assert(Math.abs(researchRate(s, k, study) - faster) < 1e-8);
    second.hp = 0;
  }
  b.hp = 0;
  assert.equal(researchRate(s, k, study), base);
}
{
  const s = fixture(), k = s.kingdoms[0], x = k.hx + 1, y = k.hy;
  for (const dy of [-1, 0, 1]) s.terrain[(y + dy) * s.w + x + 1] = T.FOREST;
  const camp = placeBuilding(s, k, 'lumber', x, y, true)!;
  assert(setResearch(s, k, 'folk_moots'));
  assert(queueStudy(k, 'forestry'));
  k.rprog = techCost(s, 'folk_moots');
  k.rates = computeRates(s, k); const carried = researchRate(s, k) * DT; // learning past a study's price moves to the next one
  step(s); step(s);
  assert.equal(k.researching, 'forestry');
  assert(Math.abs(k.rprog - carried - researchRate(s, k) * DT) < 1e-8);
  const saved: State = JSON.parse(JSON.stringify(s));
  assert.equal(researchRate(saved, saved.kingdoms[0]), researchRate(s, k));
  const progress = k.rprog;
  camp.hp = 0;
  step(s);
  assert(Math.abs(k.rprog - progress - researchRate(s, k) * DT) < 1e-8);
}
console.log('Campaign checks passed for all four endings, chapter credit, diplomacy, research, income and defence.');
if (process.argv.includes('--full')) fullCampaigns();
