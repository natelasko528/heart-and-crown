// Rival rulers. They play by exactly the same rules and prices as the player.
// Difficulty changes how they think (cadence, placement care, countering, ganging up on a leader), never their income.
import { B, BType, U, UType, TECH, T, CATHEDRAL_STAGES, COMBAT, WARS, ALLY, SNOW, AIM_MIX, ANSWER } from './data';
import { hostile, formationSlots, Company } from './sim';
import { setEdict } from './sim';
import { toast } from './sim';
import { fmtTime } from './sim'; /* league card text */
import { armsCost, armsWhy, buyArms, fortFire } from './sim';
import { tributeDemand, deterrence } from './sim'; // economy: the warlord's price and what gives him pause // military(): the armoury
import { leader, leagueWhy, met, names, WARN_LEAD, LEAGUE_TRUCE, marchAt } from './diplo';
import { State, Kingdom, rnd, countOf, canPlace, yieldAt, placeBuilding, costOfB, canAfford, unlockedB, unlockedU, availableTechs, setResearch, trainCompany, companiesOf, orderCompany, strength, declareWar, threat, aiWantsPeace, makePeace, offerEvent, fundCathedral, costOfU, signPact, getB, has, setAiHook, isDone, projectOf, projectText, leaguePrice, racing, stallWhy, stallPrice, stallProject } from './sim';
import './sites';
import './projects'; // the roads' mid-game projects

// Against a human ruler only: once at war, how long they raid before they may storm the keep (seconds), so a first siege is seen coming.
const HUMAN_SIEGE_DELAY = [780, 480, 150];
const D = [
  { interval: 7, sample: 1, army: 0.6, contain: false, counter: false, guard: 0, builds: 1, retreat: true, muster: true },
  { interval: 4, sample: 8, army: 1, contain: true, counter: false, guard: 1, builds: 1, retreat: true, muster: true },
  { interval: 2.5, sample: 999, army: 1.3, contain: true, counter: true, guard: 1, builds: 2, retreat: true, muster: true },
];
// How each ruler fights. nerve: they break off when their strength at the front falls below this share of the enemy's.
// harass: raiding parties split up and go for outlying buildings. home: share of the army kept at home in wartime. camps: companies wanted before burning out bandits.
const WAR: Record<string, { nerve: number; harass: boolean; home: number; camps: number; scouts: number }> = {
  warlord: { nerve: 0.45, harass: false, home: 0.25, camps: 2, scouts: 1 },
  expansionist: { nerve: 0.75, harass: true, home: 0.34, camps: 3, scouts: 2 },
  merchant: { nerve: 0.95, harass: false, home: 0.5, camps: 3, scouts: 1 },
};
const AIMS: Record<string, [string, number][]> = {
  // each personality keeps to what the briefing says of it most of the time; the Realm sheet reveals the real aim once you have met them
  // (a warlord never turns scholar, nor an expansionist or merchant warlord; Realm says so when a court takes its rarer road)
  warlord: [['conquest', 0.9], ['cathedral', 0.1]],
  merchant: [['cathedral', 0.7], ['learning', 0.3]],
  expansionist: [['learning', 0.8], ['cathedral', 0.2]],
};
const TECH_W: Record<string, Record<string, number>> = {
  conquest: { militia_drill: 9, levy_law: 8, fletching: 9, iron_working: 9, knighthood: 10, crusading_zeal: 9, siege_engineering: 11, gunnery: 3, crop_rotation: 7, forestry: 6, masonry: 5, royal_demesne: 6, guilds: 5, fortification: 4, banking: 5 },
  cathedral: { masonry: 10, cathedral_architecture: 12, guilds: 9, merchant_charter: 9, crop_rotation: 8, forestry: 8, folk_moots: 7, iron_working: 8, scriptoria: 7, banking: 6, herbalism: 5, fortification: 6, fletching: 5, scholasticism: 4, universities: 4 },
  learning: { scriptoria: 10, universities: 12, scholasticism: 11, printing_press: 12, the_flowering: 20, crop_rotation: 8, forestry: 7, masonry: 6, guilds: 8, folk_moots: 7, merchant_charter: 7, herbalism: 5, fletching: 5, banking: 7, fortification: 5 },
};

/** What the human is going for, as far as a rival can see (not in headless runs). */
const humanOf = (s: State): Kingdom | null => { const h = s.kingdoms[0]; return !s.headless && h && h.human && h.alive ? h : null; };
const humanSpire = (s: State): number => { const h = humanOf(s); const c = h && s.buildings.find(b => b.owner === 0 && b.type === 'cathedral'); return c ? c.stage + Math.max(0, c.prog) : 0; };
const humanSword = (s: State): boolean => { const h = humanOf(s); return !!h && (h.road === 'conquest' || (h.stats.keeps ?? 0) > 0); };
function think(s: State, k: Kingdom) {
  const d = D[s.difficulty]; k.ai.next = s.time + d.interval * (0.85 + rnd(s) * 0.3);
  if (!k.ai.aim) { let r = rnd(s); const mix = AIMS[k.personality].map(([a, p]): [string, number] => k.personality === 'warlord' ? [a, a === 'conquest' ? AIM_MIX.warlordConquest[s.difficulty] : 1 - AIM_MIX.warlordConquest[s.difficulty]] : [a, (k.personality === 'merchant' ? (a === 'cathedral' ? AIM_MIX.merchantCath[s.difficulty] : 1 - AIM_MIX.merchantCath[s.difficulty]) : p) * (1 - AIM_MIX.otherConquest[s.difficulty])]); if (k.personality !== 'warlord') mix.push(['conquest', AIM_MIX.otherConquest[s.difficulty]]); for (const [a, p] of mix) { r -= p; if (r <= 0) { k.ai.aim = a; break; } } if (!k.ai.aim) k.ai.aim = 'learning'; }
  research(s, k); for (let i = 0; i < d.builds; i++) build(s, k, d); military(s, k, d); diplomacy(s, k, d);
  const atWar = s.war[k.id].some(v => v);
  setEdict(s, k, k.rates.net.food < 0.05 ? 'harvest' : atWar && (k.personality === 'warlord' || k.ai.aim === 'conquest') && k.loyalty > 45 ? 'war' : k.ai.aim === 'learning' && !atWar ? 'scholars' : k.ai.aim === 'cathedral' && k.era >= 2 ? 'works' : k.personality === 'merchant' ? 'fairs' : 'none');
  if (k.tax !== 1 && k.loyalty < 45) k.tax = 1; else if (k.loyalty > 78 && k.tax < 2 && k.ai.aim !== 'learning') k.tax = k.tax + 1; else if (k.loyalty < 38) k.tax = 0;
}
setAiHook(think);

function research(s: State, k: Kingdom) {
  if (k.researching) return; const av = availableTechs(k); if (!av.length) return;
  const w = TECH_W[k.ai.aim]; let best = '', bs = -1;
  const eraDone = k.techs.filter(t => TECH[t].era === k.era && !TECH[t].advance).length;
  for (const id of av) { const t = TECH[id]; let sc = (w[id] ?? 3) * (0.8 + rnd(s) * 0.4);
    if (t.advance) sc = k.ai.aim === 'learning' || eraDone >= 4 ? 14 : 9.5;
    if (t.excl && (w[t.excl] ?? 3) > (w[id] ?? 3)) sc *= 0.3;
    if (sc > bs) { bs = sc; best = id; } }
  if (best) setResearch(s, k, best);
}

function pick(s: State, k: Kingdom, type: BType, sample: number): [number, number] | null {
  const cands: [number, number, number][] = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    if (s.bAt[y * s.w + x] || canPlace(s, k, type, x, y)) continue;
    const dKeep = Math.hypot(x - k.hx, y - k.hy);
    let sc: number;
    if (B[type].out || type === 'cottage') { sc = yieldAt(s, k.id, type, x, y).v * (type === 'cottage' ? 0.1 : 4) - dKeep * 0.08; if (type === 'cottage' || type === 'market' || type === 'monastery' || type === 'university') { if (s.terrain[y * s.w + x] === T.FERTILE) sc -= 0.8; } }
    else if (type === 'tower') sc = -Math.abs(dKeep - 2.5); else sc = -dKeep - (s.terrain[y * s.w + x] === T.FERTILE ? 1.5 : 0);
    cands.push([x, y, sc]);
  }
  if (!cands.length) return null;
  if (sample >= cands.length) { cands.sort((a, b) => b[2] - a[2]); return [cands[0][0], cands[0][1]]; }
  let best = cands[Math.floor(rnd(s) * cands.length)];
  for (let i = 1; i < sample; i++) { const c = cands[Math.floor(rnd(s) * cands.length)]; if (c[2] > best[2]) best = c; }
  return [best[0], best[1]];
}

function build(s: State, k: Kingdom, d: typeof D[0]) {
  const r = k.rates, era = k.era, aim = k.ai.aim; const n = (t: BType) => countOf(s, k.id, t);
  if (s.buildings.filter(b => b.owner === k.id && b.type !== 'cathedral' && b.prog < 1).length >= 2) return;
  fundCathedral(s, k);
  const want: BType[] = []; const mins = s.time / 60;
  const pendingHomes = s.buildings.filter(b => b.owner === k.id && b.type === 'cottage' && b.prog < 1).length * 6;
  if (r.net.food < 0.25 || (k.res.food < 60 && r.net.food < 0.6)) want.push('farm');
  const homes = r.popCap + pendingHomes; const soldiers = companiesOf(s, k.id).length * 2;
  if (homes < 14 || r.need + 3 + soldiers > homes) want.push('cottage');
  // do not keep cutting what is already rotting in the yard
  if (r.net.timber < 0.7 + 0.35 * era && k.res.timber < 700) want.push('lumber');
  if (mins > 1.2 && r.net.stone < 0.4 + 0.3 * era + (aim === 'cathedral' && era >= 2 ? 1.4 : 0) && k.res.stone < (aim === 'cathedral' ? 1800 : 400)) want.push('quarry');
  if (mins > 3.5 && !n('harbor') && k.res.timber >= 120 && k.res.stone >= 35 && k.res.gold >= 35) want.push('harbor');
  const monTarget = (aim === 'learning' ? 3 : 2) + era;
  if (mins > 2 && n('monastery') < monTarget) want.push('monastery');
  if (r.net.iron < (aim === 'conquest' ? 0.5 : 0.25) + (aim === 'cathedral' && era >= 2 ? 0.2 : 0) && k.res.iron < 500) want.push('mine');
  if (n('market') < Math.min(aim === 'learning' ? 3 : 4, 1 + Math.floor(n('cottage') / 3)) || (r.net.gold < 0.3 && n('market') < 6)) want.push('market');
  const barT = k.personality === 'warlord' || aim === 'conquest' ? 1 + era + (era >= 1 ? 1 : 0) : (mins > 5 ? 1 + Math.floor(era / 2) : 0);
  if (n('barracks') < barT) want.push('barracks');
  if (era >= 1 && !n('granary')) want.push('granary'); if (!n('infirmary')) want.push('infirmary');
  if (n('university') < (aim === 'learning' ? 4 : 2) && r.net.gold > 0.4) want.push('university');
  if (d.guard && (s.war[k.id].some(v => v) ? 2 : 0) + (humanSword(s) ? ANSWER.towers[s.difficulty] : 0) > n('tower') && (humanSword(s) ? n('tower') < ANSWER.towers[s.difficulty] : true)) want.push('tower');
  // a late cathedral is a hedge for prestige, never for a warlord bent on conquest (who must not win by the spire)
  if ((aim === 'cathedral' || (era >= 3 && k.res.stone > 500 && aim !== 'conquest')) && !n('cathedral')) want.unshift('cathedral');
  // save up for the cathedral instead of frittering stone away
  const saving = n('cathedral') && aim === 'cathedral';
  for (const t of want) {
    if (!unlockedB(k, t)) continue; const c = costOfB(s, k, t); if (!canAfford(k, c)) { if (t === 'farm' || t === 'cottage' || t === 'cathedral') return; continue; }
    if (saving && (c.stone ?? 0) > 0 && t !== 'cathedral' && k.res.stone - (c.stone ?? 0) < 200) continue;
    if (B[t].workers && r.need + B[t].workers > homes + 4 && t !== 'farm') { if (!want.includes('cottage')) want.push('cottage'); continue; }
    const at = pick(s, k, t, d.sample); if (!at) continue;
    placeBuilding(s, k, t, at[0], at[1]); return;
  }
}

// pressure on the player: on King from about 16 minutes (Knight 24), if nobody is at war with you, the strongest warlike rival
// declares war with a reason and sends an announced wave soon after (not in the headless balance runs, which have no human)
const PRESSURE_MIN = [0, 24, 16];
function pressure(s: State, k: Kingdom, mins: number): boolean {
  const h = s.kingdoms[0]; if (s.headless || s.difficulty === 0 || !h || !h.human || !h.alive || k.human || (mins < PRESSURE_MIN[s.difficulty] && humanSpire(s) < ANSWER.cathRaid[s.difficulty]) || mins >= 35 || k.ai.pushAsk !== undefined || k.ai.pushPaid || (k.ai.wary && k.ai.wary.k === 0) || s.time < (h.rebuildUntil ?? 0)) return false; // from 35 minutes the final push (with its envoy's card) takes over
  const warlike = (o: Kingdom) => o.personality === 'warlord' || o.ai.aim === 'conquest';
  if (s.kingdoms.some(o => o.alive && o.id !== 0 && s.war[o.id][0] && warlike(o))) return false; // a war with a peaceable merchant is no pressure
  const ok = (o: Kingdom) => o.alive && !o.human && warlike(o) && !s.pact[o.id][0] && s.time > s.truce[o.id][0] && !(o.ai.wed && s.rel[o.id][0] >= 0) && h.tributary !== o.id && companiesOf(s, o.id).length >= 3;
  const best = s.kingdoms.filter(ok).sort((a, b) => strength(s, b.id) - strength(s, a.id))[0]; if (!best || best.id !== k.id) return false;
  const why = h.res.gold > 600 ? 'Your treasury is fat and your walls are thin, they say.' : threat(s, h) > 0.4 ? 'Your realm has grown too great to be left in peace.' : 'Their ruler means to settle the valley by the sword.';
  declareWar(s, k.id, 0, why); k.ai.target = 0; k.waveAt = s.time + 30; return true; // the scouts' warning comes at once, the wave some 25 s later
}
// home-guard posts around the keep (offsets), and the size of a wave against a human realm by difficulty (0 = no waves)
const RING: [number, number][] = [[0, 2], [2, 0], [-2, 0], [0, -2], [2, 2], [-2, 2], [2, -2], [-2, -2], [1, 3], [-3, 1], [3, -1], [-1, -3], [3, 2], [-3, -2]];
const WAVE = [0, 5, 7]; const WAVE_GAP = [0, 270, 240]; // fewer, bigger waves: the next gathers this long (plus up to a minute) after one marches
// the armoury: a warlike or warring ruler with a full purse buys better arms, keeping a reserve
function armoury(s: State, k: Kingdom, keen: boolean) {
  if (!keen || s.difficulty === 0 || k.era < 1) return;
  for (const id of ['mail', 'blades', 'bows', 'walls']) { const c = armsCost(k, id); if (!c || armsWhy(k, id)) continue;
    if (k.res.gold - (c.gold ?? 0) < 280 || k.res.iron - (c.iron ?? 0) < 60 || k.res.stone - (c.stone ?? 0) < 150 || k.res.timber - (c.timber ?? 0) < 120) continue;
    buyArms(s, k, id); return; }
}
function military(s: State, k: Kingdom, d: typeof D[0]) {
  const mine = companiesOf(s, k.id); const mins = s.time / 60; const cap = k.rates.capCompanies;
  const underAttack = s.companies.some(c => c.owner >= 0 && s.war[k.id][c.owner] && Math.hypot(c.x - k.hx, c.y - k.hy) < 8);
  const atWar = s.war[k.id].some(v => v);
  let desired = Math.round(((k.personality === 'warlord' || k.ai.aim === 'conquest' ? 3 : k.personality === 'expansionist' ? 2 : 1) + k.era) * d.army);
  const warlike = k.personality === 'warlord' || k.ai.aim === 'conquest';
  // an easier ruler fields a smaller share of what its barracks allow, even at war
  const full = Math.max(1, Math.round(cap * Math.min(1, d.army)));
  if (warlike && unlockedU(k, 'siege') && k.rates.net.gold > 0.25 && s.difficulty > 0) desired = full; // a siege train takes time to gather: build it before the war
  if (s.difficulty === 2 && k.era >= 1) desired = cap; // a King fields every company its barracks allow from the Feudal Age on
  if (mins < 3) desired = Math.min(desired, 1); if (underAttack) desired = cap; else if (atWar) desired = Math.max(desired, full);
  desired = Math.min(desired, cap);
  armoury(s, k, atWar || (humanSword(s) && s.difficulty > 0)); // only a realm at war (or facing a conquering human) spends on its armoury (a warlord at peace saves for the war itself)
  if (mine.length + k.training.length < desired && k.pop >= 8 && (k.res.food > 80 || underAttack)) {
    const opts = (['knights', 'archers', 'militia', 'siege'] as UType[]).filter(t => unlockedU(k, t) && (!U[t].barracks || countOf(s, k.id, 'barracks', true) > 0) && canAfford(k, costOfU(k, t)));
    if (opts.length) {
      let choice = opts[Math.floor(rnd(s) * opts.length)];
      const tgt = k.ai.target >= 0 ? companiesOf(s, k.ai.target) : [];
      if ((d.counter || rnd(s) < ANSWER.counter[s.difficulty]) && tgt.length) { const cnt: Record<string, number> = {}; for (const c of tgt) cnt[c.type] = (cnt[c.type] ?? 0) + 1; const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
        const ctr = ({ militia: 'archers', archers: 'knights', knights: 'militia', siege: 'knights' } as Record<string, UType>)[top]; if (opts.includes(ctr)) choice = ctr; }
      else if (s.difficulty > 0 && opts.includes('knights') && rnd(s) < 0.5) choice = 'knights';
      const engines = mine.filter(c => c.type === 'siege').length + k.training.filter(q => q.type === 'siege').length;
      const wantEngines = warlike ? Math.max(1, Math.round(cap / 3)) : atWar && k.ai.target >= 0 ? (mine.length >= 5 ? 2 : 1) : 0;
      if (opts.includes('siege') && mine.length >= 2 && engines < wantEngines && !underAttack) choice = 'siege';
      else if (choice === 'siege' && engines >= wantEngines) choice = opts.find(o => o !== 'siege') ?? choice;
      // a war host is mixed: no one kind of company makes up much more than two in five of it
      if (s.difficulty > 0 && atWar && choice !== 'siege' && mine.length >= 3) { const n = (t: UType) => mine.filter(m => m.type === t).length + k.training.filter(q => q.type === t).length; const tot = mine.length + k.training.length;
        if (n(choice) > tot * 0.45) { const alt = opts.filter(o => o !== 'siege' && o !== choice).sort((a, b) => n(a) - n(b))[0]; if (alt) choice = alt; } }
      trainCompany(s, k, choice);
    }
  }
  // the final push: a ruler bent on conquest, past 35 minutes with engines in hand, goes for a keep with everything it has (it does not sit out the clock)
  const enginesHeld = mine.filter(m => m.type === 'siege').length;
  const push = warlike && mins >= ANSWER.push[s.difficulty] && enginesHeld >= 2 && s.difficulty > 0 && mine.length >= 5 && s.time >= (k.ai.rest ?? 0);
  // a push on the human realm is announced by an envoy first (a card with 2.5 minutes to answer: pay once, hire guards, call allies, or make ready)
  if (k.ai.pushAsk !== undefined && s.time >= (k.ai.pushWhen ?? 0) && !(s.event && s.event.id === 'lastpush' && s.event.data?.from === k.id)) { const v = s.kingdoms[k.ai.pushAsk]; k.ai.pushAsk = undefined;
    if (v && v.alive && !s.war[k.id][v.id] && s.time > s.truce[k.id][v.id] && !s.pact[k.id][v.id] && !(v.human && k.ai.wed && s.rel[k.id][v.id] >= 0)) { if (v.tributary === k.id) v.tributary = undefined; declareWar(s, k.id, v.id, v.tributary === undefined && k.ai.pushWhy ? k.ai.pushWhy : 'Their envoy rode home without the answer the court wanted.'); k.ai.target = v.id; } }
  if (push && k.ai.pushAsk === undefined && !(k.ai.wary && k.ai.wary.k === 0) /* already in a league against the human: that card and countdown stand for it */ && !s.kingdoms.some(o => o.alive && o.id !== k.id && s.war[k.id][o.id]) && s.time - (k.ai.push ?? -1e9) > 240) {
    // whom: not a realm under truce, in a pact, joined by marriage, or kept out by its walls and towers (the same deterrence as tribute); the race leader
    // first, then whoever refused its tribute; a realm paying it tribute only when there is nobody else, and never without a stated reason
    const power = strength(s, k.id), deterred = (o: Kingdom) => o.human && power < strength(s, o.id) * 0.9 + 4 + deterrence(s, o);
    const open = s.kingdoms.filter(o => o.alive && o.id !== k.id && !s.pact[k.id][o.id] && s.time > s.truce[k.id][o.id] && !(o.human && k.ai.wed && s.rel[k.id][o.id] >= 0) && !(o.human && k.ai.pushPaid) && !(o.human && s.time < (o.rebuildUntil ?? 0)) && !deterred(o));
    const refused = (o: Kingdom) => o.human && k.ai.demand > 0 && (k.ai.paidAt ?? -1) < k.ai.demand && o.tributary !== k.id;
    const score = (o: Kingdom) => threat(s, o) + (refused(o) ? 0.25 : 0) + 0.15 * power / (power + strength(s, o.id) + 1);
    const pool = open.filter(o => o.tributary !== k.id); const v = (pool.length ? pool : open).sort((a, b) => score(b) - score(a))[0];
    if (v && v.human && !s.headless) {
      const why = v.tributary === k.id ? `${k.ruler} calls your tribute a pittance beside what the valley owes, and means to take the rest.` : threat(s, v) > 0.4 ? 'Your realm is too close to winning the valley to be left in peace.' : refused(v) ? 'You refused their tribute, and their ruler has not forgotten.' : 'Their ruler wants the valley settled by the sword before the years run out.';
      if (offerEvent(s, 'lastpush', { from: k.id, why, amount: Math.round(Math.max(400 + 150 * v.era, v.res.gold * 0.45) / 10) * 10, trib: v.tributary === k.id })) { s.event!.until = s.time + 150; k.ai.push = s.time; k.ai.pushAsk = v.id; k.ai.pushWhen = s.time + 150; k.ai.pushWhy = why; } }
    else if (v) { k.ai.push = s.time; declareWar(s, k.id, v.id, 'Their ruler wants the valley settled by the sword before the years run out.'); k.ai.target = v.id; } }
  if (push && k.ai.target >= 0 && s.kingdoms[k.ai.target]?.human && s.war[k.id][k.ai.target] && !s.headless && k.ai.pushAsk === undefined && s.time - (k.warn.push ?? -1e9) > 600 && offerEvent(s, 'lastpush', { from: k.id, why: 'The war is to be settled at your walls.', amount: Math.round(Math.max(400 + 150 * s.kingdoms[0].era, s.kingdoms[0].res.gold * 0.45) / 10) * 10, war: true })) { s.event!.until = s.time + 150; k.warn.push = s.time; k.ai.push = s.time; k.ai.pushAsk = 0; k.ai.pushWhen = s.time + 150; k.waveAt = s.time + 150; /* already at war: the same card and countdown; the host marches when it runs out */ }
  // orders
  const tk = k.ai.target >= 0 ? s.kingdoms[k.ai.target] : null;
  if (!tk || !tk.alive || !s.war[k.id][tk.id]) {
    k.ai.target = -1; const enemy = s.kingdoms.find(o => o.alive && s.war[k.id][o.id]); if (enemy) k.ai.target = enemy.id;
  }
  // round 7: a war declared on the human is followed through: it comes before another war, unless a storm on that other keep is under way
  { const h = s.kingdoms[0]; if (h.human && h.alive && !s.headless && s.war[k.id][0] && k.ai.target > 0 && !mine.some(m => m.order.kind === 'assault' && m.order.k === k.ai.target)) k.ai.target = 0; }
  const target = k.ai.target >= 0 ? s.kingdoms[k.ai.target] : null;
  // the home guard stands spread in a ring around the keep, each on its own tile, not stacked on the gate
  const post = (i: number): [number, number] => { for (let j = 0; j < RING.length; j++) { const [dx, dy] = RING[(i + j) % RING.length], x = k.hx + dx, y = k.hy + dy; if (x >= 0 && y >= 0 && x < s.w && y < s.h && s.terrain[y * s.w + x] !== T.WATER && !s.bAt[y * s.w + x]) return [x, y]; } return [k.hx, k.hy + 1]; };
  const w = WAR[k.personality]; const home = (c: Company, i: number) => { if (c.order.kind !== 'hold' || Math.hypot(c.order.tx - k.hx, c.order.ty - k.hy) > 3.5) { const [x, y] = post(i); orderCompany(s, c, { kind: 'hold', tx: x, ty: y, k: -1 }); } };
  // against a human realm the war comes in waves (not in the headless balance runs)
  const waves = !!target && target.human && !s.headless && WAVE[s.difficulty] > 0;
  const guards0 = underAttack ? mine.length : Math.min(mine.length, d.guard ? Math.ceil(mine.length * (target ? (push ? 0.12 : waves && s.difficulty === 2 ? Math.min(w.home, 0.2) : w.home) : 0.34)) : 0); const guards = target && humanSword(s) && !underAttack ? Math.max(guards0, Math.min(mine.length, Math.ceil(mine.length * ANSWER.home[s.difficulty]))) : guards0;
  const homeFirst: UType = waves ? 'militia' : 'archers'; // the home guard is drawn first: bowmen, or spearmen when a wave must take every kind with it
  const sorted = mine.slice().sort((a, b) => (a.type === homeFirst ? -1 : 0) - (b.type === homeFirst ? -1 : 0));
  const need = s.difficulty === 0 ? 3 : 2;
  const ready = sorted.filter((m, j) => j >= guards && m.order.kind !== 'recall' && m.proj === undefined && m.hp > m.maxHp * 0.55); let want = Math.min(WAVE[s.difficulty], Math.max(need, cap - guards));
  // round 7: a new war on the human brings its first wave soon (WARS.wave.first), and a wave that has waited WARS.wave.late past its time marches with what it has
  if (waves && target && k.ai.warOn !== s.warSince[k.id][target.id]) { k.ai.warOn = s.warSince[k.id][target.id]; if ((k.waveAt ?? 0) > s.time + WARS.wave.first || (k.waveAt ?? 0) < s.time) k.waveAt = s.time + WARS.wave.first; k.waveWarn = -1; }
  const late = s.time > (k.waveAt ?? 0) + WARS.wave.late; if (late) want = need;
  const inWaveNow = !!target && mine.some(m => m.order.k === target.id && (m.order.kind === 'raid' || m.order.kind === 'assault'));
  if (waves && (k.waveWarn ?? -1) === (k.waveAt ?? 0) && s.time - (k.waveWarnT ?? 0) > WARS.wave.stale && !inWaveNow) k.waveWarn = -1; // a gathering that came to nothing is announced again
  // the wave is telegraphed: a warning while it gathers, then what marches and from where
  if (waves && target && !underAttack && ready.length >= Math.max(need, want - 1) && s.time > (k.waveAt ?? 0) - 40 && (k.waveWarn ?? -1) !== (k.waveAt ?? 0) && !inWaveNow) {
    k.waveWarn = k.waveAt ?? 0; k.waveWarnT = s.time; k.waveN = ready.length; toast(s, 0, `Scouts: ${k.name} is gathering ${ready.length} companies at their keep to march on you.`, 'warn', k.hx, k.hy); }
  // losing at the front: break off and fall back together rather than die one company at a time
  const away = mine.filter(c => (c.order.kind === 'raid' || c.order.kind === 'assault' || c.order.kind === 'amove') && Math.hypot(c.x - k.hx, c.y - k.hy) > 6);
  const front = away.filter(c => s.time - c.fight < 3);
  if (d.retreat && front.length) {
    const cx = front.reduce((a, c) => a + c.x, 0) / front.length, cy = front.reduce((a, c) => a + c.y, 0) / front.length; let own = 0, foe = 0;
    for (const c of s.companies) { if (Math.hypot(c.x - cx, c.y - cy) > 7) continue; const v = c.hp * U[c.type].atk / 100; if (c.owner === k.id) own += v; else if (hostile(s, k.id, c.owner)) foe += v; }
    if (foe > 0 && own < foe * w.nerve) { for (const c of away) orderCompany(s, c, { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }); k.ai.fallUntil = s.time + 45; k.ai.muster = undefined;
      if (waves) k.waveAt = Math.min(k.waveAt ?? 0, s.time + WARS.wave.regroup); // beaten back, it regroups and returns
      if (target && target.human) toast(s, 0, `${k.name}'s companies are breaking off and falling back.`, 'good', Math.floor(cx), Math.floor(cy)); return; }
  }
  const regrouping = s.time < (k.ai.fallUntil ?? 0);
  // round 8: a wave on the march stays one body: companies that reach the muster point are not sent home by the launch gate; when none is left on the march it has ended, and the next one regroups
  const wg = k.ai.waveGo; const onMarch = (m: Company) => !!target && ((m.order.kind === 'raid' || m.order.kind === 'assault') && m.order.k === target.id || ((m.order.kind === 'amove' || m.order.kind === 'hold') && !!k.ai.muster && k.ai.muster.k === target.id && (m.order.kind === 'amove' || Math.hypot(m.x - k.ai.muster.x, m.y - k.ai.muster.y) < 4.5)));
  if (wg && (!target || wg.k !== target.id || s.time - wg.t > WARS.wave.run * 2)) k.ai.waveGo = undefined;
  else if (wg && waves && s.time - wg.t > WARS.wave.spent && !mine.some(onMarch) && !underAttack) { k.ai.waveGo = undefined; k.ai.muster = undefined; k.waveAt = Math.min(k.waveAt ?? 0, s.time + WARS.wave.regroup); }
  const running = !!k.ai.waveGo && !!target && k.ai.waveGo.k === target.id && s.time - k.ai.waveGo.t < WARS.wave.run && !regrouping;
  // a cry for help from an outlying building: the home companies march out to it (those posted close by go of their own accord)
  const alarm = !underAttack && k.alarm && s.time - k.alarm.t < 6 && s.buildings.some(b => b.owner === k.id && Math.hypot(b.x - k.alarm!.x, b.y - k.alarm!.y) < 5) ? k.alarm : null;
  // peacetime: burn out a bandit camp that sits too close
  let camp = !target && !underAttack && s.camps ? s.camps.filter(c => c.kind === 'camp' && Math.hypot(c.x - k.hx, c.y - k.hy) < 17).sort((a, b) => Math.hypot(a.x - k.hx, a.y - k.hy) - Math.hypot(b.x - k.hx, b.y - k.hy))[0] : undefined;
  if (camp && (mine.filter(c => c.type !== 'siege' && c.hp > c.maxHp * 0.6).length < w.camps || s.time < (k.ai.campAt ?? 0))) camp = mine.some(c => c.order.kind === 'attack' && c.order.id === camp!.id) ? camp : undefined;
  // peacetime: one company walks the bounds between the two buildings furthest apart
  let beat: [number, number, number, number] | null = null;
  if (!target && mine.length >= 2) { const own = s.buildings.filter(b => b.owner === k.id && b.type !== 'wall'); let bd = 5; for (const a of own) for (const b of own) { const dd = Math.hypot(a.x - b.x, a.y - b.y); if (dd > bd) { bd = dd; beat = [a.x, a.y, b.x, b.y]; } } }
  let sent = 0, onHuman = 0, launching = false;
  sorted.forEach((c, i) => {
    if (c.order.kind === 'recall') return;
    if (c.proj !== undefined && !underAttack) return; // on a road project (projects.ts): that party keeps its own orders
    if (i < guards || !target || regrouping) {
      const idle = c.type !== 'siege' && c.hp > c.maxHp * 0.6;
      if (alarm && idle) { if (!(c.order.kind === 'amove' && Math.hypot(c.order.tx - alarm.x, c.order.ty - alarm.y) < 4) && Math.hypot(c.x - alarm.x, c.y - alarm.y) > 3) orderCompany(s, c, { kind: 'amove', tx: Math.floor(alarm.x), ty: Math.floor(alarm.y), k: -1 }); return; }
      if (c.order.kind === 'amove' && !alarm && k.alarm && s.time - k.alarm.t < 12) return; // still seeing the raiders off
      if (camp && idle && !regrouping && sent < 3 && i >= 1) { sent++; if (!(c.order.kind === 'attack' && c.order.id === camp.id)) { orderCompany(s, c, { kind: 'attack', tx: camp.x, ty: camp.y, k: -1, id: camp.id, tt: 'camp' }); k.ai.campAt = s.time + 100; } return; }
      const fromEnd = mine.length - 1 - i;
      if (!target && fromEnd < w.scouts && !underAttack && c.type !== 'siege' && (fromEnd === 0 || mine.length >= 4)) { if (c.order.kind !== 'scout') orderCompany(s, c, { kind: 'scout', tx: -1, ty: -1, k: -1 }); }
      else if (!target && beat && !underAttack && idle && i === 0 && mine.length >= 3) { if (c.order.kind !== 'patrol') { const [a, b2] = [formationSlots(s, beat[0], beat[1], 1)[0], formationSlots(s, beat[2], beat[3], 1)[0]]; orderCompany(s, c, { kind: 'patrol', tx: a[0], ty: a[1], k: -1, px: b2[0], py: b2[1] }); } }
      else home(c, i);
      return;
    }
    if (c.hp < c.maxHp * 0.55 && Math.hypot(c.x - k.hx, c.y - k.hy) < 4) return; // heal up first
    const attackers = mine.length - guards;
    if (attackers < need && c.order.kind === 'hold') return;
    if (c.order.k === target.id && (c.order.kind === 'raid' || c.order.kind === 'assault')) { onHuman++; return; }
    // against a human realm the war comes in waves: the army gathers at home and marches together (on King six or more, with trebuchets), every four to five minutes
    if (waves && !launching && !running && !(c.order.kind === 'amove' && k.ai.muster && k.ai.muster.k === target.id)) {
      const inWave = mine.some(m => m.order.k === target.id && (m.order.kind === 'raid' || m.order.kind === 'assault')) || mine.some(m => m.order.kind === 'amove' && !!k.ai.muster && k.ai.muster.k === target.id);
      const waitEngines = !late && s.difficulty === 2 && unlockedU(k, 'siege') && !ready.some(m => m.type === 'siege') && s.time < (k.waveAt ?? 0) + 120;
      const warned = (k.waveWarn ?? -1) === (k.waveAt ?? 0); // what the scouts announced marches: as many as are ready, the announced number or fewer if some fell
      if (inWave || s.time < (k.waveAt ?? 0) || !warned || ready.length < Math.max(need, Math.min(want, k.waveN ?? want)) || waitEngines || s.time - (k.waveWarnT ?? -1e9) < 25) { home(c, i); return; } // it marches some 25 s after the scouts' warning
      launching = true; k.waveAt = s.time + WAVE_GAP[s.difficulty] + rnd(s) * 60; k.ai.waveGo = { t: s.time, k: target.id }; // this wave marches now; the next one gathers
      const cnt: Partial<Record<UType, number>> = {}; for (const m of ready) cnt[m.type] = (cnt[m.type] ?? 0) + 1;
      const dx = k.hx - target.hx, dy = k.hy - target.hy, dir = Math.abs(dx) > Math.abs(dy) * 2 ? (dx > 0 ? 'east' : 'west') : Math.abs(dy) > Math.abs(dx) * 2 ? (dy > 0 ? 'south' : 'north') : (dy > 0 ? 'south' : 'north') + (dx > 0 ? '-east' : '-west');
      toast(s, 0, `${k.name} marches on you from the ${dir}: ${(Object.keys(cnt) as UType[]).map(t => `${cnt[t]} ${cnt[t]! > 1 ? (t === 'siege' ? 'trebuchets' : U[t].name.toLowerCase()) : ({ militia: 'spearman', archers: 'archer', knights: 'knight', siege: 'trebuchet' } as Record<string, string>)[t] ?? U[t].name.toLowerCase()}`).join(', ')}.`, 'bad', k.hx, k.hy);
    }
    // a forgiving ruler sends only a small force against a human realm and keeps the rest at home
    if (target.human && s.difficulty === 0 && onHuman >= 4) { home(c, i); return; }
    if (target.human) onHuman++;
    const mustering = c.order.kind === 'amove' && !!k.ai.muster && k.ai.muster.k === target.id;
    const power = strength(s, k.id), theirs = strength(s, target.id);
    const hasSiege = mine.some(m => m.type === 'siege');
    let kind: 'raid' | 'assault' = 'raid'; let tx = target.hx, ty = target.hy;
    // keeps are fortified: without trebuchets an assault only feeds the keep's archers
    const enginesNow = mine.filter(m => m.type === 'siege').length;
    if (hasSiege && enginesNow >= 2 && attackers >= 4 && (power > theirs + 4 || push)) kind = 'assault';
    // a human realm is raided first and stormed later: the first siege comes after a war that has been felt
    const siegeOk = !target.human || s.time - s.warSince[k.id][target.id] > (push ? Math.min(150, HUMAN_SIEGE_DELAY[s.difficulty]) : HUMAN_SIEGE_DELAY[s.difficulty]);
    if (kind === 'raid' || c.type === 'siege') {
      const prio: BType[] = threat(s, target) > 0.3 || (target.human && humanSpire(s) >= ANSWER.cathRaid[s.difficulty]) ? ['cathedral', 'university', 'monastery'] : ['farm', 'market', 'lumber', 'mine', 'quarry', 'monastery', 'cottage'];
      let best = null as null | { x: number; y: number }, bs = 1e9;
      for (const b of s.buildings) if (b.owner === target.id && b.type !== 'keep' && b.type !== 'wall') {
        const pi = prio.indexOf(b.type); const sc = Math.hypot(b.x - k.hx, b.y - k.hy) + (pi < 0 ? 30 : s.difficulty === 2 ? pi * 4 : 8) + (b.type === 'cathedral' ? -40 : 0);
        if (sc < bs) { bs = sc; best = b; } }
      // harassers split up and go for whatever lies furthest from the enemy keep
      if (w.harass && !waves && kind === 'raid' && c.type !== 'siege') { const outl = s.buildings.filter(b => b.owner === target.id && !['keep', 'wall', 'tower'].includes(b.type)).sort((a, b) => Math.hypot(b.x - target.hx, b.y - target.hy) - Math.hypot(a.x - target.hx, a.y - target.hy)); if (outl.length) best = outl[c.id % Math.min(3, outl.length)]; }
      if (best && kind === 'raid') { tx = best.x; ty = best.y; } else if (!best && siegeOk) kind = 'assault'; else if (!best) { home(c, i); return; }
      if (c.type === 'siege' && kind === 'raid' && power > theirs) kind = 'assault';
    }
    // a siege is prepared: the army gathers out of sight of the keep and storms it together
    if (kind === 'assault' && !siegeOk) { kind = 'raid'; const b = s.buildings.find(bb => bb.owner === target.id && !['keep', 'wall', 'tower'].includes(bb.type)); if (!b) { home(c, i); return; } tx = b.x; ty = b.y; }
    if (kind === 'assault' && d.muster) {
      let m = k.ai.muster; if (!m || m.k !== target.id || s.time - m.t > 200) { const dx = k.hx - target.hx, dy = k.hy - target.hy, l = Math.hypot(dx, dy) || 1; const at = formationSlots(s, Math.round(target.hx + dx / l * COMBAT.musterDist), Math.round(target.hy + dy / l * COMBAT.musterDist), 1, true)[0]; m = k.ai.muster = { x: at[0], y: at[1], t: s.time, k: target.id }; }
      if (!m.go) { const force = sorted.filter((cc, ii) => ii >= guards && cc.order.kind !== 'recall' && !(cc.order.kind === 'assault' && cc.order.k === target.id)); const there = force.filter(cc => Math.hypot(cc.x - m!.x - 0.5, cc.y - m!.y - 0.5) < 3.5).length;
        if (there >= Math.ceil(force.length * 0.8) || s.time - m.t > 80) m.go = 1; else { if (!mustering) { const sl = formationSlots(s, m.x, m.y, force.length, true); const at = sl[Math.max(0, force.indexOf(c))] ?? sl[0]; orderCompany(s, c, { kind: 'amove', tx: at[0], ty: at[1], k: -1 }); } return; } }
    } else if (mustering && kind === 'raid') { /* plans changed: fall through and raid */ }
    orderCompany(s, c, { kind, tx, ty, k: target.id });
  });
}

// envoys: at most one peace offer to the human per rival in this many seconds, and only when the war has changed since the last
const PEACE_GAP = 240;
const warKey = (s: State, k: Kingdom, o: Kingdom) => `${Math.round(Math.min(3, (strength(s, k.id) + 1) / (strength(s, o.id) + 1)) * 2)}|${k.stats.lost}|${o.stats.lost}|${k.stats.losses}|${o.stats.losses}`;
function diplomacy(s: State, k: Kingdom, d: typeof D[0]) {
  const others = s.kingdoms.filter(o => o.alive && o.id !== k.id); const mins = s.time / 60;
  const protectedK = (o: Kingdom) => o.human && (s.time < s.graceUntil || s.time < (o.rebuildUntil ?? 0)); /* the opening grace, and a realm rebuilding after a razing */
  // sue for peace when a war is going nowhere
  for (const o of others) if (s.war[k.id][o.id] && aiWantsPeace(s, k, o)) {
    if (o.human && !s.headless) { const key = warKey(s, k, o), at = k.ai.askAt?.[o.id] ?? -1e9;
      if (s.time - at < PEACE_GAP || k.ai.askKey?.[o.id] === key) continue;
      if (s.time - s.warSince[k.id][o.id] < 300 || s.time - (k.ai.push ?? -1e9) < 300) continue; /* no envoy of peace within 5 min of declaring war or gathering the host */
      if (offerEvent(s, 'peace_offer', { from: k.id, gold: strength(s, k.id) < strength(s, o.id) && k.res.gold > 150 ? Math.round(Math.min(k.res.gold * 0.3, 60 + 40 * k.era + 0.1 * o.res.gold) / 5) * 5 : 0, why: k.stats.lost > o.stats.lost ? 'Your raids have hurt them.' : strength(s, k.id) < strength(s, o.id) ? 'Your army is the stronger.' : 'The war has gone on long enough for them.' })) { (k.ai.askAt ??= {})[o.id] = s.time; (k.ai.askKey ??= {})[o.id] = key; } }
    else if (s.time - k.ai.lastPeaceAsk > 60) { k.ai.lastPeaceAsk = s.time; if (aiWantsPeace(s, o, k)) makePeace(s, k.id, o.id); }
  }
  // unite against anyone about to win: a pact or a marriage in good standing holds, a truce is honoured to its last second,
  // and a human leader is told who is coming and why, and given time to answer, before anyone marches
  if (d.contain && mins > 6) { const L = leader(s);
    /* already at war with the leader: that is the war that matters, so the army turns on it rather than on whoever it fought first */
    if (L && L.id !== k.id && s.war[k.id][L.id] && k.ai.target !== L.id && !(L.id !== 0 && !s.headless && s.kingdoms[0].human && s.kingdoms[0].alive && s.war[k.id][0] && !companiesOf(s, k.id).some(m => m.order.kind === 'assault' && m.order.k === L.id))) k.ai.target = L.id; // round 7: a war declared on the human is not dropped for the leader's
    if (L && L.id !== k.id && !s.war[k.id][L.id] && !leagueWhy(s, k, L)) {
      if (!L.human || s.headless) { /* an AI leader: the others move against it at once; the human is told who and why, once per league */
        // round 7: said only for a real lead (ALLY.minLead of the way), once per leader per ALLY.gap, in true numbers, with what it means for the leader
        const ca = (s.containAt ??= {}), lead = threat(s, L); if (!s.headless && lead >= ALLY.minLead && s.time - (ca[L.id] ?? -1e9) > ALLY.gap) { ca[L.id] = s.time; const ks = s.kingdoms.filter(o => o.alive && !o.human && o.id !== L.id && (o.id === k.id || (!s.war[o.id][L.id] && !leagueWhy(s, o, L))) || (o.alive && !o.human && o.id !== L.id && s.war[o.id][L.id]));
          toast(s, 0, `${names(ks)} ${ks.length > 1 ? 'move' : 'moves'} to contain ${L.name}: its ${projectText(s, L)} is ${Math.round(lead * 100)}% of the way to victory. They declare war on it now and their armies will march on its keep.`, 'info', L.hx, L.hy); }
        if (s.time < (k.ai.rest ?? 0) && lead < ALLY.minLead) return; /* round 8: a victor that has just stormed a keep contains a leader only once it is really close (SNOW) */
        declareWar(s, k.id, L.id); k.ai.target = L.id; return; }
      if (!k.ai.wary || k.ai.wary.k !== L.id) formLeague(s, L);
      else if (s.time >= marchAt(s, k)) { declareWar(s, k.id, L.id, `They swore to stop your ${projectOf(s, L)} before it is finished.`); k.ai.target = L.id; return; }
      else if (!s.event && s.leagueAt !== k.ai.wary.at) offerLeague(s, L, k.ai.wary.at);
    } else if (k.ai.wary && (!L || L.id !== k.ai.wary.k || leagueWhy(s, k, L))) k.ai.wary = undefined;
  }
  // the same levers as the player: a court with gold to spare pays saboteurs to set back whoever leads the race (Knight and King)
  if (s.difficulty > 0 && mins > 8 && s.time - (k.ai.sabAt ?? -1e9) > [0, 360, 100][s.difficulty]) { const L2 = leader(s);
    if (L2 && L2.id !== k.id && threat(s, L2) > threat(s, k) + 0.1 && !(L2.human && (k.ai.wed || s.pact[k.id][L2.id]) && s.rel[k.id][L2.id] >= 0) && !stallWhy(s, k, L2) && k.res.gold - stallPrice(s, k, L2) > 250) { k.ai.sabAt = s.time; stallProject(s, k, L2); } }
  if (s.difficulty === 0 && !s.headless && squire(s, k)) return;
  if (k.ai.pushAsk !== undefined) return; // its envoy's card is out: no other demand or war until the answer and the time it gave
  if (pressure(s, k, mins)) return;
  { const h = humanOf(s); // round 16: rivals answer a human who goes for the sword: courts bind together, an ally under attack is answered, a second warlike court joins a war already on
    if (h && s.difficulty > 0 && !s.war[k.id][0] && mins > 12) {
      if (ANSWER.pact[s.difficulty] && humanSword(s) && s.time - (k.ai.pactAt ?? -1e9) > 120) { const o = others.find(x => x.id !== 0 && !s.pact[k.id][x.id] && !s.war[k.id][x.id] && s.rel[k.id][x.id] > -30); k.ai.pactAt = s.time; if (o) signPact(s, k.id, o.id); }
      const ally = ANSWER.ally[s.difficulty] ? others.find(o => o.id !== 0 && s.pact[k.id][o.id] && s.war[o.id][0] && s.time - s.warSince[o.id][0] > 20) : undefined;
      const pile = ANSWER.pile[s.difficulty] ? others.find(o => o.id !== 0 && s.war[o.id][0] && s.time - s.warSince[o.id][0] > ANSWER.pile[s.difficulty]) : undefined;
      if ((ally || (pile && (k.personality === 'warlord' || k.ai.aim === 'conquest'))) && companiesOf(s, k.id).length >= 3 && s.time > s.truce[k.id][0] && !s.pact[k.id][0] && !(k.ai.wed && s.rel[k.id][0] >= 0) && h.tributary !== k.id && s.time >= (h.rebuildUntil ?? 0) && s.time > s.graceUntil && !(k.ai.wary && k.ai.wary.k === 0)) {
        declareWar(s, k.id, 0, ally ? `${ally.name} called them to its side against you.` : 'They will not let you fight one court alone.'); k.ai.target = 0; return; } } }
  if (s.war[k.id].some(v => v)) return;
  const army = companiesOf(s, k.id).length; const power = strength(s, k.id);
  // never a realm under truce (tribute paid, peace made), a trade partner, or (for the human) a house joined by marriage in good standing
  const cand = others.filter(o => !protectedK(o) && !s.pact[k.id][o.id] && s.time > s.truce[k.id][o.id] && !(o.human && k.ai.wed && s.rel[k.id][o.id] >= 0)).sort((a, b) => (strength(s, a.id) + Math.hypot(a.hx - k.hx, a.hy - k.hy) * 0.6) - (strength(s, b.id) + Math.hypot(b.hx - k.hx, b.hy - k.hy) * 0.6));
  const wl = k.personality === 'warlord' || (k.ai.aim === 'conquest' && mins > 11);
  if (cand.length) {
    const o = cand[0], theirs = strength(s, o.id);
    const deter = o.human ? deterrence(s, o) : 0; // walls and towers round the keep make a warlord think twice
    if (o.human && o.tributary === k.id) { /* a tributary pays by the minute: no demands */ }
    else if (wl && mins > (o.human ? [16, 9, 5.5] : [9, 7, 5.5])[s.difficulty] && army >= 3 && power >= theirs * 0.9 + 4 && power < theirs * 0.9 + 4 + deter) { if (o.human && !s.headless && (k.warn.pause ?? -1e9) + 300 < s.time) { k.warn.pause = s.time; toast(s, 0, `Your walls and towers give ${k.ruler} of ${k.name} pause: no demand from them for now. Let your defences fall behind their army and they will be back.`, 'good', o.hx, o.hy); } }
    else if (wl && mins > (o.human ? [16, 9, 5.5] : [9, 7, 5.5])[s.difficulty] && army >= 3 && power >= theirs * 0.9 + 4) {
      if (o.human && !s.headless) { // a warlord names his price first, and after a paid truce runs out he asks again rather than marching
        if (s.event && s.event.id === 'tribute') return;
        const paidLast = k.ai.demand > 0 && (k.ai.paidAt ?? -1) >= k.ai.demand;
        if (!k.ai.demand || paidLast || s.time - k.ai.demand > 420) { // the price climbs with every payment and with the size of the purse being squeezed; the truce it buys shrinks
          const paid = k.ai.paid ?? 0; const amount = tributeDemand(s, k, o); // stops climbing after a few payments (TRIBUTE.capPaid)
          if (offerEvent(s, 'tribute', { from: k.id, amount, paid, truce: Math.max(150, 300 - 50 * paid) })) k.ai.demand = s.time; return; }
        if (s.time - k.ai.demand < 50 || (s.event && s.event.id === 'tribute' && s.event.data?.from === k.id)) return; // refused only once the card has run its full time on screen (its clock stops while it waits as a pill)
        declareWar(s, k.id, o.id, 'Their envoy went home without an answer.'); k.ai.target = o.id; return;
      }
      if ((!o.human || s.headless) && s.time < (k.ai.rest ?? 0)) return; declareWar(s, k.id, o.id); k.ai.target = o.id; return; }
    if (k.personality === 'expansionist' && mins > 14 && army >= 3 && power >= theirs * 1.6 + 8 && ((o.human && !s.headless) || s.time >= (k.ai.rest ?? 0))) { declareWar(s, k.id, o.id, 'They see a weaker neighbour and want its land.'); k.ai.target = o.id; return; }
  }
  // merchants court trade (with the human only once you have met)
  if (k.personality === 'merchant' && has(k, 'guilds') && rnd(s) < 0.15) {
    const o = others.find(o => !s.pact[k.id][o.id] && !s.war[k.id][o.id] && s.rel[k.id][o.id] > -30 && countOf(s, o.id, 'market', true) > 0 && (!o.human || met(s, k.id)));
    if (o) { if (o.human && !s.headless) { if (s.time - k.ai.lastPeaceAsk > 150) { k.ai.lastPeaceAsk = s.time; offerEvent(s, 'pact_offer', { from: k.id }); } } else if (o.personality !== 'warlord') signPact(s, k.id, o.id); }
  }
}
/** A human leader: every court that would join marks it now, so they march together, and the human is told at once. */
function formLeague(s: State, L: Kingdom) {
  const ks = s.kingdoms.filter(o => o.alive && !o.human && o.id !== L.id && !s.war[o.id][L.id] && !leagueWhy(s, o, L) && !(o.ai.wary && o.ai.wary.k === L.id)); if (!ks.length) return;
  const at = s.time; for (const o of ks) o.ai.wary = { k: L.id, at };
  toast(s, 0, `${names(ks)} ${ks.length > 1 ? 'are uniting' : 'is arming'} against you to stop your ${projectOf(s, L)}. ${ks.length > 1 ? 'They march' : 'It marches'} in ${Math.round(Math.min(...ks.map(o => marchAt(s, o))) - s.time)} seconds unless you pay them off (Realm).`, 'bad', ks[0].hx, ks[0].hy);
  offerLeague(s, L, at);
}
function offerLeague(s: State, L: Kingdom, at: number) {
  let ks = s.kingdoms.filter(o => o.alive && o.ai.wary && o.ai.wary.k === L.id && o.ai.wary.at === at); if (!ks.length) return;
  // a member close to its own victory takes nothing (your gold must not fund a racer) and marches anyway
  /* one realm, one card: a court whose host is already gathering (its envoy's card is out) joins the league on that card's countdown */
  const hosting = (o: Kingdom) => o.ai.pushAsk === L.id;
  const joined = ks.filter(hosting); ks = ks.filter(o => !hosting(o)); if (!ks.length) { s.leagueAt = at; return; }
  const pay = ks.filter(o => !racing(s, o)), skip = ks.filter(o => racing(s, o)).map(o => `${o.name} will get nothing: it is close to its ${projectOf(s, o)} and marches anyway.`)
    .concat(joined.map(o => ((o.ai.pushWhen ?? s.time) - s.time > 5 ? `${o.name}'s host is already gathering: it marches with them when its envoy rides home (${fmtTime(Math.max(0, (o.ai.pushWhen ?? s.time) - s.time))}), and its own envoy's terms stand.` : `${o.name}'s host is already on the march.`)));
  const amount = pay.length ? leaguePrice(s, pay, L) : 0; // dear, and dearer each time: a breathing space, not a way to win unopposed
  const stay = s.kingdoms.filter(o => o.alive && !o.human && !ks.includes(o) && !joined.includes(o)).map(o => `${o.name}: ${leagueWhy(s, o, L).toLowerCase() || 'stays out'}.`).join(' ');
  if (offerEvent(s, 'coalition', { ks: ks.map(o => o.id), at: Math.min(...ks.map(o => marchAt(s, o))), secs: Math.max(0, Math.round(Math.min(...ks.map(o => marchAt(s, o))) - s.time)), what: projectOf(s, L), amount, pay: pay.map(o => o.id), skip, stone: Math.round(amount * 1.2 / 5) * 5, timber: Math.round(amount / 5) * 5, truce: LEAGUE_TRUCE, stay })) s.leagueAt = at;
}
/** Squire: the rivals are gentle, but the match still holds one tribute demand and a raid announced a minute ahead,
 *  and a raid on a cathedral that reaches stage 2. Returns true when it acted. */
function squire(s: State, k: Kingdom): boolean {
  const h = s.kingdoms[0]; if (!h.alive || !h.human || s.tut >= 0) return false; const sq = (s.sq ??= {});
  const free = (o: Kingdom) => s.time > s.truce[o.id][0] && !s.pact[o.id][0] && !(o.ai.wed && s.rel[o.id][0] >= 0);
  const rivals = s.kingdoms.filter(o => o.alive && !o.human); const pickR = rivals.filter(free).sort((a, b) => (a.personality === 'warlord' ? -100 : 0) - (b.personality === 'warlord' ? -100 : 0) + strength(s, b.id) - strength(s, a.id))[0];
  // a planned raid rides out
  if (sq.plan && sq.plan.k === k.id && s.time >= sq.plan.at) {
    const b = getB(s, sq.plan.b) ?? s.buildings.find(x => x.owner === 0 && x.type !== 'keep' && x.type !== 'wall'); sq.plan = undefined; if (!b) return false;
    // A treaty or marriage signed while the riders gather must still count.
    if (!s.war[k.id][0] && !free(k)) {
      toast(s, 0, `${k.name} will honour your agreement. Its riders have stood down.`, 'good');
      return true;
    }
    if (!s.war[k.id][0]) declareWar(s, k.id, 0, `Their riders come for your ${B[b.type].name.toLowerCase()}, as your scouts warned.`);
    if (!s.war[k.id][0]) return true;
    k.ai.target = 0;
    for (const c of companiesOf(s, k.id).filter(c => c.type !== 'siege').slice(0, 3)) orderCompany(s, c, { kind: 'raid', tx: b.x, ty: b.y, k: 0 });
    return true; }
  if (sq.plan || k !== pickR || s.event) return false;
  // one tribute demand, after the years of grace
  if (!sq.trib && !s.war[k.id][0] && s.time > s.graceUntil + 30) { const amount = Math.round((50 + 30 * k.era) / 5) * 5;
    if (offerEvent(s, 'tribute', { from: k.id, amount, paid: 0, truce: 300 })) { sq.trib = s.time; k.ai.demand = s.time; } return true; }
  // a raid, told a minute ahead: on a cathedral that has reached stage 2, or once on an outlying building
  const cath = s.buildings.find(b => b.owner === 0 && b.type === 'cathedral' && b.stage >= 2);
  const cathDue = !!cath && (!sq.cath || s.time - sq.cath > 420), raidDue = !sq.raid && !!sq.trib && s.time > Math.max(s.graceUntil + 240, 1200);
  const riders = companiesOf(s, k.id).filter(c => c.type !== 'siege').length;
  if ((cathDue || raidDue) && riders >= 1) {
    const tb = cathDue ? cath! : s.buildings.filter(b => b.owner === 0 && !['keep', 'wall', 'tower', 'cathedral'].includes(b.type)).sort((a, b) => Math.hypot(b.x - h.hx, b.y - h.hy) - Math.hypot(a.x - h.hx, a.y - h.hy))[0];
    if (!tb) return false; sq.plan = { k: k.id, at: s.time + 70, b: tb.id }; if (cathDue) sq.cath = s.time; else sq.raid = s.time;
    toast(s, 0, `Scouts report ${k.name}'s riders gathering to raid your ${B[tb.type].name.toLowerCase()}. They ride in about a minute: post troops beside it, or build a watchtower.`, 'warn', tb.x, tb.y);
    return true; }
  return false;
}
export const _keep = [getB, isDone, CATHEDRAL_STAGES];
