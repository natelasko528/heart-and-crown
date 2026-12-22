import { staffed } from './steward';
// The mission chain: chapters of concrete objectives that walk the player through a whole match, and the race status
// ("who is winning, and what should I do about it"). Pure state logic, no DOM. Progress lives in state.mis as plain data,
// so it survives save and reload. Runs only for the human seat of a non-headless game (see setMissionHook at the bottom).
import { stallWhy, State, Kingdom, Building, countOf, companiesOf, armyRoster, victoryInfo, isDone, has, yieldAt, canPlace, canAfford, costOfB, costOfU, toast, chronicle, techCost, researchRate, prestige, bAtXY, strength, fmtTime, availableTechs, setMissionHook, flowering, flowerFrac, favour, rnd } from './sim';
import { B, BType, U, UType, TECH, RES, Cost, CATHEDRAL_STAGES, ERA_NAMES, ADVANCE_NEEDS, T, CALAMITY, CATH_STAGE_NAMES, CATH_GATES, CIVIC, ROAD_OPEN, STEWARD_AFTER, BOTTLENECK, TOWER_NEAR, ROAD_NUDGE, QUESTS, QuestDef, QUEST_GAP, QUEST_WAIT, CHARTER, CIVIC_FX, SIEGE, CONTRACT, CONTRACTS, PERKS, type ContractDef, type PerkId } from './data';
import { grantPerk } from './realm';
import type { PickCard } from './picks';
import { storeCap, rewardDelivery, canUpgradeNow, civicCost, unlockedB, civicWhy, buildCivic, goldIdle, setRoad, ROAD_PERK_TEXT, cathedralGate, cathedralStatus, tierMul, tierDef, edictYield, cottageLoyalty, armyInfo, armyCap, outputMultiplier, winterCropFactor } from './sim';
import { STORE } from './data';
import { etas, etaRange, leagueForecast, names, leagueAgainstMe, WARN_LEAD, marchAt } from './diplo';
import { meetNearest } from './sites';
import { projectView } from './projects';

export type Road = 'conquest' | 'cathedral' | 'learning';
/** Where to act: a tab to open, controls to light (first selector that exists wins), a map tile to show, a resource chip, or the mission page. */
export interface Where { tab?: 'build' | 'army' | 'learn' | 'realm'; sel?: string; tile?: [number, number]; aim?: [number, number] /* placement starts at the free tile nearest this */; chip?: string; panel?: boolean; act?: string /* 'buystone', 'quest', 'charter:<id>' or 'road:<road>': a tap on the row does the thing itself */; place?: { type: BType; near: 'keep' | [number, number]; within: number; label: string } /* centre there, start placing, light the tiles that count */; }
export interface MissionState { v: 1; ch: number; road: Road | ''; roadSince?: number; done: string[]; skipped: string[]; passed?: number[]; chDone: number[]; receipts?: Record<number, Cost>; base: Record<string, number>; since: Record<string, number>; alert: { k: number; road: Road; level: number; goal?: string } | null; }
declare module './sim' { interface State { mis?: MissionState } }

export const ROADS: Record<Road, { name: string; icon: string; win: string; needs: string }> = {
  conquest: { name: 'Road of the Sword', icon: 'vic_conquest', win: 'Take every rival keep, or their oath of fealty.', needs: 'Barracks, iron, trebuchets and a large army. Fast and risky: every war wearies your people. Perk: companies cost 15% less, and each of your first two barracks fields 3 instead of 2.' },
  cathedral: { name: 'Road of the Spire', icon: 'vic_cathedral', win: 'Raise the Great Cathedral through all five stages.', needs: 'Quarries, markets and an iron mine. Every rival sees it rising, so it must be guarded. Perk: cathedral stages cost 15% less, and Cathedral Architecture is studied 40% faster.' },
  learning: { name: 'Road of the Book', icon: 'vic_learning', win: 'Study through four ages and complete The Flowering.', needs: 'Monasteries, universities and steady gold for salaries and patrons. Quiet, slow, hard to stop. Perk: universities cost a quarter less, and all learning +10%.' },
};
export const ROAD_ORDER: Road[] = ['conquest', 'cathedral', 'learning'];

interface Ctx { s: State; k: Kingdom; ms: MissionState; }
interface Step { where: Where; hint: string; }
interface ObjDef { id: string; site?: BType; label: string | ((c: Ctx) => string); why: string; cur: (c: Ctx) => number; target: number | ((c: Ctx) => number); step: (c: Ctx) => Step; txt?: (c: Ctx) => string; frac?: (c: Ctx) => number; blocked?: (c: Ctx) => boolean; opt?: boolean; /* a bonus: shown, rewarded by the game itself, but the chapter does not wait for it */ }
interface ChapterDef { title: string; intro: string; reward: Cost; loy?: number; objs: (c: Ctx) => ObjDef[]; }

// ---------- reading the realm ----------
export const exploredPct = (s: State) => { let n = 0; for (const v of s.explored) n += v; return Math.round(n / s.explored.length * 100); };
const eraStudies = (k: Kingdom) => k.techs.filter(x => TECH[x].era === k.era && !TECH[x].advance).length;
const advanceOf = (era: number) => Object.keys(TECH).find(x => TECH[x].advance && TECH[x].era === era)!;
const base = (c: Ctx, key: string, v: () => number) => { if (c.ms.base[key] === undefined) c.ms.base[key] = v(); return c.ms.base[key]; };
function marketDistrict(s: State, finished = false) {
  let market: Building | undefined, homes = 0;
  for (const b of s.buildings) {
    if (b.owner !== 0 || b.type !== 'market' || (finished && !isDone(b))) continue;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nb = bAtXY(s, b.x + dx, b.y + dy);
      if (nb?.owner === 0 && nb.type === 'cottage' && (!finished || isDone(nb))) n++;
    }
    if (!market || n > homes) { homes = n; market = b; }
  }
  return { market, homes };
}
function districtStep(c: Ctx, target: number): Step {
  const {market, homes} = marketDistrict(c.s);
  if (!market) return buildStep(c, 'market');
  if (homes >= target) return {where:{tile:[market.x,market.y]}, hint:'The sites are ready. Finish construction to earn the district bonus.'};
  const r = buildStep(c, 'cottage');
  return {where:r.where, hint:`Place cottages touching the same market. Diagonals count. ${r.hint}`};
}
/** Neutral raiders, if the game has them. Written tolerantly: see /tmp/qa/missions/notes-for-rts.md for what counts. */
export function banditSpot(s: State): [number, number] | null {
  // A known target takes priority over a nearer one still in the fog.
  const me=s.kingdoms[0], dist=(c:{x:number;y:number})=>Math.hypot(c.x-me.hx,c.y-me.hy);
  const targets=(s.camps??[]).filter(c=>c.kind==='camp' && c.hp>0);
  const camp=targets.sort((a,b)=>Number(!!s.explored[b.y*s.w+b.x])-Number(!!s.explored[a.y*s.w+a.x]) || dist(a)-dist(b))[0];
  if (camp) return [camp.x,camp.y];
  return null;
}
function nearest(s: State, k: Kingdom, pred: (b: Building) => boolean): Building | null { let best: Building | null = null, bd = 1e9; for (const b of s.buildings) if (pred(b) && s.explored[b.y * s.w + b.x]) { const d = Math.hypot(b.x - k.hx, b.y - k.hy); if (d < bd) { bd = d; best = b; } } return best; }
function anyTile(s: State, k: Kingdom, type: BType) { for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (!canPlace(s, k, type, x, y)) return true; return false; }
function nearestTerrain(s: State, k: Kingdom, t: number): [number, number] | null { let best: [number, number] | null = null, bd = 1e9; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const i = y * s.w + x; if (s.terrain[i] !== t || s.bAt[i] || !s.explored[i]) continue; const d = Math.hypot(x - k.hx, y - k.hy); if (d < bd) { bd = d; best = [x, y]; } } return best; }
/** Each new panel exposes the next control. Light the first one that's visible. */
function scoutWhere(s: State): Where { const c = companiesOf(s, 0).find(x => x.type !== 'siege') ?? companiesOf(s, 0)[0]; return c ? { tile: [Math.floor(c.x), Math.floor(c.y)], sel: '#cmd-scout,#cmd-more,#armyall' } : { tab: 'army', sel: '#train-militia' }; }
const SHORT_TIP: Record<string, string> = { food: 'Farms on rich soil grow it.', timber: 'Lumber camps beside forest cut it.', stone: 'A quarry on a hill cuts it.', iron: 'An iron mine on a hill digs it (needs Iron Working).', gold: 'Markets ringed with cottages earn it; so do taxes.' };
function shortOf(k: Kingdom, c: Cost) { const r = RES.filter(x => k.res[x] < (c[x] ?? 0)); return r.length ? { text: r.map(x => `${Math.ceil((c[x] ?? 0) - k.res[x])} ${x}`).join(' and '), tip: SHORT_TIP[r[0]], res: r[0] } : null; }

// ---------- "what exactly do I tap next?" for a study, a building or a company, from wherever the realm stands ----------
function techStep(c: Ctx, id: string): Step {
  const { s, k } = c, t = TECH[id];
  if (has(k, id)) return { where: { tab: 'learn' }, hint: '' };
  if (k.researching === id) { const rate = researchRate(s, k); const left = rate > 0 ? Math.max(0, (techCost(s, id) - k.rprog) / rate) : 0; return { where: { tab: 'learn', sel: '#tech-' + id }, hint: `Your scholars are at work on ${t.name}: about ${fmtTime(left)} to go. Monasteries make every study faster.` }; }
  if (t.era > k.era) { const r = techStep(c, advanceOf(k.era)); return { where: r.where, hint: `${t.name} belongs to the ${ERA_NAMES[t.era]}. ${r.hint}` }; }
  if (t.advance && eraStudies(k) < ADVANCE_NEEDS) {
    const n = ADVANCE_NEEDS - eraStudies(k);
    // Earlier studies can still be available. Only this age counts for advancement.
    const current = k.researching && TECH[k.researching].era === k.era ? k.researching : undefined;
    const first = current ?? availableTechs(k).find(x => TECH[x].era === k.era && !TECH[x].advance);
    return { where: { tab: 'learn', sel: first ? '#tech-' + first : undefined },
      hint: `Finish ${n} more ${ERA_NAMES[k.era]} ${n === 1 ? 'study' : 'studies'}, then choose ${t.name}.` };
  }
  const miss = (t.req ?? []).filter(r => !has(k, r)); if (miss.length) { const r = techStep(c, miss[0]); return { where: r.where, hint: `${t.name} needs ${TECH[miss[0]].name} first. ${r.hint}` }; }
  const hint = !k.researching ? `Open Learn and choose ${t.name}.`
    : k.researching === k.autoStudy ? `Choose ${t.name} in Learn. You can replace the automatic study freely.`
    : `Finish ${TECH[k.researching].name} before choosing ${t.name} to keep your progress.`;
  return { where: { tab: 'learn', sel: '#tech-' + id }, hint };
}
/** The Build shelf and the mission tracker point to the same study. Never start or switch it here. */
export function buildingStudy(s: State, type: BType): Step | undefined {
  const k = s.kingdoms[0], d = B[type];
  if (unlockedB(k, type)) return;
  const c = { s, k, ms: ensure(s) };
  if (d.tech) {
    const pre = TECH[d.tech].req?.find(r => !has(k, r) && TECH[r].era <= k.era);
    if (pre) return { where: techStep(c, pre).where, hint: `Study ${TECH[pre].name} before ${TECH[d.tech].name}.` };
  }
  if (k.era < d.era) {
    const r = techStep(c, advanceOf(k.era));
    return { where: r.where, hint: `${r.hint} ${d.name} needs the ${ERA_NAMES[d.era]}.` };
  }
  if (!d.tech) return;
  const id = d.tech, r = techStep(c, id);
  const hint = k.researching === id ? r.hint : `Study ${TECH[id].name} to unlock ${d.plural.toLowerCase()}.`;
  return { where: r.where, hint };
}
function buildStep(c: Ctx, type: BType): Step {
  const { s, k } = c, d = B[type]; const an = /^[AEIOU]/i.test(d.name) ? 'an' : 'a';
  const study = buildingStudy(s, type);
  if (study) return study;
  if (!(d.unique && countOf(s, 0, type)) && !anyTile(s, k, type)) {
    if (d.on === 'hill') { const h = nearestTerrain(s, k, T.HILL); return { where: h ? { tab: 'build', sel: '#card-cottage', aim: h } : scoutWhere(s), hint: h ? `No hill lies inside your lands yet. Buildings claim the land two tiles around them: choose Cottage and build it on the tile picked for you, toward the hills, then the ${d.name} on the hill.` : 'No hill is known yet. Send a company to scout for hills.' }; }
    return { where: { tab: 'build', sel: '#card-cottage' }, hint: `There is no free tile for ${an} ${d.name} in your lands. Buildings claim the land two tiles around them: build outward first.` };
  }
  const bill=costOfB(s,k,type);
  const sh=shortOf(k,bill);
  if (sh) {
    const needs=RES.filter(r=>k.res[r]<(bill[r]??0));
    if (needs.every(r=>k.rates.net[r]>0 && (r!=='food'||bill[r]!<=k.rates.foodCap))) {
      const wait = Math.ceil(Math.max(...needs.map(r=>(bill[r]!-k.res[r])/k.rates.net[r])));
      return {where:{tab:'build',sel:'#card-'+type},hint:`${sh.text} short. At current income you can afford ${an} ${d.name} in about ${fmtTime(wait)}.`};
    }
    // Suggest production only for a shortage that cannot clear unaided.
    const missing=needs.find(r=>k.rates.net[r]<=0) ?? sh.res;
    const maker = ({ food: 'farm', timber: 'lumber', stone: 'quarry', iron: 'mine', gold: 'market' } as Record<string, BType>)[missing];
    if (maker && maker !== type && !countOf(s, 0, maker, true) && !(c as { depth?: number }).depth) { const r = buildStep({ ...c, depth: 1 } as Ctx, maker); return { where: r.where, hint: `You are ${sh.text} short of ${an} ${d.name}, and you need more ${missing} income. ${r.hint}` }; }
    return { where: { tab: 'build', sel: '#card-' + type }, hint: `You are ${sh.text} short of ${an} ${d.name}. ${sh.tip}` }; }
  if (type === 'tower') return { where: { tab: 'build', sel: '#card-tower', place: { type: 'tower', near: 'keep', within: TOWER_NEAR, label: 'Watchtower beside your keep' } }, hint: 'Gold tiles are within three tiles of your keep: a tower there shoots attackers and sees them coming. Tap one, then confirm.' };
  return { where: { tab: 'build', sel: '#card-' + type }, hint: `Open Build, choose ${d.name}, tap a glowing tile, then confirm.` };
}
function unitStep(c: Ctx, type: UType): Step {
  const { s, k } = c, d = U[type];
  if (d.tech && !has(k, d.tech)) { const r = techStep(c, d.tech); return { where: r.where, hint: `${d.name} need ${TECH[d.tech].name}. ${r.hint}` }; }
  if (d.barracks && !countOf(s, 0, 'barracks', true)) { const r = buildStep(c, 'barracks'); return { where: r.where, hint: `${d.name} are trained at a barracks. ${r.hint}` }; }
  if (armyRoster(s, 0).length + k.training.length >= k.rates.capCompanies) { const r = buildStep(c, 'barracks'); return { where: r.where, hint: `Your army is at its limit of ${k.rates.capCompanies} companies. ${armyInfo(c.s, k).fix} ${r.hint}` }; }
  if (k.pop < 5) return { where: { chip: 'pop' }, hint: 'Too few people to recruit: every company takes 2. Wait for settlers, or build a cottage.' };
  const sh = shortOf(k, costOfU(k, type)); if (sh) return { where: { tab: 'army', sel: '#train-' + type }, hint: `You are ${sh.text} short of a company of ${d.name}. ${sh.tip}` };
  return { where: { tab: 'army', sel: '#train-' + type }, hint: `Open Army and tap ${d.name}.` };
}

// ---------- objective builders ----------
const build = (id: string, type: BType, n: number, label: string, why: string): ObjDef => ({ id, label, why, site: type, cur: c => countOf(c.s, 0, type), target: n, step: c => buildStep(c, type) });
const study = (id: string, tech: string, why: string): ObjDef => ({ id, label: `Master ${TECH[tech].name}`, why, cur: c => has(c.k, tech) ? 1 : 0, target: 1, step: c => techStep(c, tech),
  frac: c => has(c.k, tech) ? 1 : c.k.researching === tech ? c.k.rprog / techCost(c.s, tech) : 0, txt: c => c.k.researching === tech ? Math.floor(c.k.rprog / techCost(c.s, tech) * 100) + '%' : '',
  blocked: c => !!TECH[tech].excl && has(c.k, TECH[tech].excl!) });
const age = (id: string, n: number, why: string): ObjDef => { const adv = advanceOf(n - 1); return { id, label: `Enter the ${ERA_NAMES[n]}`, why, cur: c => c.k.era >= n ? 1 : 0, target: 1, step: c => techStep(c, adv),
  frac: c => c.k.era >= n ? 1 : c.k.era < n - 1 ? 0 : Math.min(ADVANCE_NEEDS, eraStudies(c.k)) / ADVANCE_NEEDS * 0.6 + (c.k.researching === adv ? 0.4 * c.k.rprog / techCost(c.s, adv) : 0),
  txt: c => c.k.era < n - 1 ? '' : c.k.researching === adv ? Math.floor(c.k.rprog / techCost(c.s, adv) * 100) + '%' : eraStudies(c.k) < ADVANCE_NEEDS ? `${eraStudies(c.k)}/${ADVANCE_NEEDS} studies` : 'ready' }; };
const cathedral = (s: State, owner = 0) => s.buildings.find(b => b.owner === owner && b.type === 'cathedral');
const stageObj = (id: string, n: number, why: string): ObjDef => ({ id, label: n >= CATHEDRAL_STAGES ? 'Complete the Great Cathedral' : `Raise the cathedral to stage ${n} of ${CATHEDRAL_STAGES}`, why, cur: c => cathedral(c.s)?.stage ?? 0, target: n,
  frac: c => { const b = cathedral(c.s); return b ? Math.min(1, (b.stage + Math.max(0, b.prog)) / n) : 0; },
  step: c => { const b = cathedral(c.s); if (!b) return buildStep(c, 'cathedral'); const g = cathedralGate(c.s, c.k, b); if (g) { const ok = g.opts.find(o => !o.why); return { where: { tile: [b.x, b.y] }, hint: `Stage ${g.stage}, ${CATH_STAGE_NAMES[g.stage - 1].toLowerCase()}, waits for you. ${g.text} Tap the cathedral${ok ? ` and choose "${ok.label}"` : ''}.` }; }
    if (b.prog !== -1) { const st = cathedralStatus(c.s, c.k, b); return { where: { tile: [b.x, b.y] }, hint: st.startsWith('masons short') ? `The masons are ${st.slice(7)}: they build only as fast as it arrives. ${c.k.cathShort === 'gold' ? 'Another market, selling surplus at a market, or the Exchange specialisation speeds them.' : 'Another quarry or mine, or buying it at a market, speeds them.'}` : 'The masons are at work on this stage. Guard the site: a rival who razes it sends you back to the first stone.' }; }
    const sh = shortOf(c.k, costOfB(c.s, c.k, 'cathedral')); return { where: { tile: [b.x, b.y] }, hint: sh ? `The masons await your gold. You are ${sh.text} short of the next stage. ${sh.tip}` : 'The masons await your gold: tap the cathedral, then Fund the next stage.' }; } });

const findCourt: ObjDef = { id: 'scout', label: 'Find a rival court', why: 'Until you meet a rival you cannot trade, marry or bargain with them, nor see them coming. On the way your scouts find villages, ruins and caches worth the trip.', cur: x => (x.s.met ?? []).length ? 1 : 0, target: 1, blocked: x => !x.s.kingdoms.some(o => o.id !== 0 && o.alive),
        step: x => { if (!companiesOf(x.s, 0).some(c => c.type !== 'siege')) {
          const ferry = x.s.ships?.find(v => v.owner === 0 && v.passenger);
          if (ferry) return {where: {tile: [Math.floor(ferry.x), Math.floor(ferry.y)]}, hint: 'Your troops are aboard a barge. Tap it, choose Land and select an open shore.'};
          const r = unitStep(x, 'militia');
          return { where: r.where, hint: `You need a company to scout. ${r.hint}` };
        }
        return { where: scoutWhere(x.s), hint: `Rival ${rivalDir(x.s)}. All army → More → Scout.` }; } };

const earlyRoad: ObjDef = { id: 'road_early', opt: true, label: 'Bonus: choose your road now', why: 'Sword, spire or book: the road\'s perk starts at once (the Sword\'s cheaper companies before you build your army), and chapter 4 lists its milestones.', cur: x => x.ms.road ? 1 : 0, target: 1, step: () => ({ where: { panel: true }, hint: 'Open your mission and choose a road: tap it twice.' }) };
const marketRing: ObjDef = { id: 'ring', label: 'Ring a market with 3 cottages', why: 'Each cottage touching a market adds gold, and cottages beside a market are happier.', cur: c => marketDistrict(c.s, true).homes, target: 3, step: c => districtStep(c, 3) };
const feudal: ObjDef = age('feudal', 1, 'A new age unlocks iron and better troops. Master three studies, then Swear the Oaths.');
const CHAPTERS: ChapterDef[] = [
  { title: 'Settle the valley', intro: 'A wooden hall and a handful of huts. Feed them, house them and set your scribes to work.', reward: { timber: 60, food: 40 }, objs: () => [
    build('farm', 'farm', 1, 'Place a farm', 'Farms feed your people: without food nobody settles.'),
    build('lumber', 'lumber', 1, 'Place a lumber camp', 'Timber pays for every building. A camp cuts more with forest on every side.'),
    build('homes', 'cottage', 2, 'Place 2 cottages', 'Buildings need workers and workers need homes: each cottage houses 6 people.'),
    { id: 'study1', label: 'Choose your first study', why: 'Studies make what you build better and carry you into the next age.', cur: c => c.k.researching || c.k.techs.length ? 1 : 0, target: 1, step: () => ({ where: { tab: 'learn', sel: '#sheet .item:not([disabled])' }, hint: 'Open Learn and choose any study. Crop Rotation and Masonry are safe first picks.' }) },
    { id: 'pop12', label: 'Grow to 12 people', why: 'People fill the jobs in your buildings. They settle while there is food and a free bed.', cur: c => c.k.pop, target: 12, step: c => c.k.pop >= c.k.rates.popCap ? buildStep(c, 'cottage') : c.k.res.food <= 15 || c.k.rates.net.food < 0 ? { where: { chip: 'food' }, hint: 'Settlers only come while there is food. Build another farm on rich soil.' } : { where: { chip: 'pop' }, hint: `Settlers are arriving: ${c.k.pop} of ${c.k.rates.popCap} beds are filled. Speed up time with the buttons at the lower right if you wish.` } },
  ] },
  { title: 'Guard the hearth', intro: 'Rival courts share this valley and the fog hides them. See what is out there and be ready for it.', reward: { stone: 60, gold: 50 }, objs: c => {
    const list: ObjDef[] = [
      { id: 'spears', label: 'Train a company of Spearmen', why: 'Soldiers scout the fog and hold your keep. Spearmen need no barracks.', cur: x => armyRoster(x.s, 0).length + x.k.training.length, target: 1, step: x => unitStep(x, 'militia') },
      study('masonry', 'masonry', 'Masonry unlocks watchtowers and walls, and quarries cut a quarter more.'),
      build('quarry', 'quarry', 1, 'Build a quarry on a hill', 'Stone raises towers, monasteries and markets, and one day a cathedral.'),
      findCourt,
    ];
    list.push({ ...build('tower', 'tower', 1, 'Build a watchtower beside your keep', 'A watchtower sees six tiles and shoots raiders within three: beside the keep it guards while your army is away.'),
      cur: x => x.s.buildings.some(b => b.owner === 0 && b.type === 'tower' && isDone(b) && Math.hypot(b.x - x.k.hx, b.y - x.k.hy) <= TOWER_NEAR) ? 1 : 0,
      step: x => {
        const tower=x.s.buildings.find(b=>b.owner===0 && b.type==='tower' && Math.hypot(b.x-x.k.hx,b.y-x.k.hy)<=TOWER_NEAR);
        return tower ? {where:{tile:[tower.x,tower.y]},hint:'The watchtower counts when construction finishes.'} : buildStep(x,'tower');
      } });
    if (c.ms.base.camps !== undefined || banditSpot(c.s)) { base(c, 'camps', () => c.k.stats.camps ?? 0);
      list.push({ id: 'fight', opt: true, label: 'Bonus: burn out a bandit camp', why: 'Bandits raid undefended lands. Breaking a camp ends its raids and pays out its hoard. Hired raiders have no camp.', cur: x => (x.k.stats.camps ?? 0) - (x.ms.base.camps ?? 0), target: 1,
        step: x => { const p = banditSpot(x.s); return { where: p && x.s.explored[p[1] * x.s.w + p[0]] ? { tile: p } : scoutWhere(x.s), hint: p && x.s.explored[p[1] * x.s.w + p[0]] ? 'Tap the camp, then send your general or troops. They will fight the guards and destroy the camp.' : 'The bandits are hidden in the fog. Tap troops → More → Scout.' }; }, blocked: x => !banditSpot(x.s) }); }
    return list; } },
  { title: 'Prosper', intro: 'A village becomes a realm when it studies, trades and outgrows its first age.', reward: { gold: 150 }, objs: () => [
    build('monastery', 'monastery', 1, 'Build a monastery', 'Monasteries speed up every study and bring the next age closer. It likes quiet woods and water.'),
    feudal,
    study('guilds', 'guilds', 'Guilds make every market earn 20% more. Gold pays soldiers, universities and cathedral masons.'),
    build('market', 'market', 1, 'Build a market', 'A market earns gold from every cottage touching it.'),
    marketRing,
    { id: 'pop26', label: 'Grow to 26 people', why: 'More people means more workers, more taxes and a bigger army.', cur: c => c.k.pop, target: 26, step: c => c.k.pop >= c.k.rates.popCap ? buildStep(c, 'cottage') : c.k.rates.net.food < 0.05 ? buildStep(c, 'farm') : { where: { chip: 'pop' }, hint: `Settlers are arriving: ${c.k.pop} of ${c.k.rates.popCap} beds are filled.` } },
    earlyRoad,
  ] },
  { title: 'Choose your road', intro: 'There are three ways to win. Pick one and commit to it: a realm that dithers is overtaken.', reward: { gold: 150 }, loy: 8, objs: c => {
    const list: ObjDef[] = [{ id: 'choose', label: 'Choose your road to victory', why: 'Sword, spire or book: each road needs different buildings and studies, and none can be finished by accident.', cur: x => x.ms.road ? 1 : 0, target: 1, step: () => ({ where: { panel: true }, hint: 'Open your mission and choose a road.' }) }];
    if (c.ms.road === 'conquest') list.push(
      build('c_barracks', 'barracks', 1, 'Build a barracks', 'Each barracks lets you field 2 more companies and trains archers, knights and trebuchets.'),
      build('c_mine', 'mine', 1, 'Build an iron mine', 'Trebuchets and knights are bought with iron.'),
      { id: 'c_siege', label: 'Train a trebuchet', why: 'Only trebuchets hurt a keep at full strength. Other troops do barely a quarter of their damage to it.', cur: x => armyRoster(x.s, 0).filter(q => q.type === 'siege').length + x.k.training.filter(q => q.type === 'siege').length, target: 1, step: x => unitStep(x, 'siege') },
      { id: 'c_army', label: 'Field 5 companies at once', why: 'A wounded keep calls up two companies of levies. Bring more than they have.', cur: x => armyRoster(x.s, 0).length, target: 5, step: x => unitStep(x, has(x.k, 'fletching') && countOf(x.s, 0, 'barracks', true) ? 'archers' : 'militia') },
      { id: 'c_raze', label: 'Raze 2 enemy buildings', why: 'Raids pay plunder and cut the food and gold that feed their army. Storming a keep counts too.', cur: x => x.k.stats.razed - (x.k.stats.camps ?? 0) - base(x, 'raze', () => x.k.stats.razed - (x.k.stats.camps ?? 0)) + 2 * (x.k.stats.keeps ?? 0) /* round 7: a keep stormed counts, so the chapter never waits on raids a conqueror skipped */, target: 2, step: x => razeStep(x) });
    else if (c.ms.road === 'cathedral') list.push(
      build('h_quarries', 'quarry', 2, 'Run 2 quarries', 'Every stage of the cathedral eats hundreds of stone.'),
      build('h_mine', 'mine', 1, 'Build an iron mine', 'Each stage needs iron for its clamps and tools.'),
      age('h_age', 2, 'Cathedrals are a work of the High Middle Ages.'),
      study('h_arch', 'cathedral_architecture', 'This study unlocks the Great Cathedral.'),
      build('h_site', 'cathedral', 1, 'Lay the first stone of the cathedral', 'It must stand four tiles from your keep, in the open. Put a watchtower beside it.'));
    else if (c.ms.road === 'learning') list.push(
      build('l_mons', 'monastery', 3, 'Run 3 monasteries', 'The Flowering is the longest study of all. Learning from every cloister adds up.'),
      study('l_script', 'scriptoria', 'Monasteries yield 30% more learning.'),
      age('l_age', 2, 'Universities belong to the High Middle Ages.'),
      build('l_uni', 'university', 1, 'Build a university', 'A university gives as much learning as two monasteries, for a salary in gold.'),
      { id: 'l_gold', label: 'Earn 40 gold a minute', why: 'Universities draw salaries and Renaissance patrons must be paid, or study crawls at half speed.', cur: x => Math.floor(x.k.rates.net.gold * 60), target: 40, step: x => { const r = buildStep(x, 'market'); return { where: r.where, hint: `Markets ringed with cottages earn the most gold. ${r.hint}` }; } });
    return list; } },
  { title: 'The last mile', intro: 'Finish your road before a rival finishes theirs. Watch the race: if someone pulls ahead, stop them.', reward: {}, objs: c => {
    const r = c.ms.road;
    if (r === 'conquest') return [
      { id: 'k_keep', label: 'Take a rival keep', why: 'The victor carries off the treasury: 120 gold plus most of theirs.', cur: x => x.k.stats.keeps ?? 0, target: 1, step: x => keepStep(x) },
      { id: 'k_all', label: 'Take every rival keep', why: 'When the last rival keep falls, the valley is yours.', cur: x => x.s.kingdoms.filter(o => o.id !== 0 && !o.alive).length, target: x => x.s.kingdoms.length - 1, step: x => keepStep(x) }];
    if (r === 'cathedral') return [stageObj('s_3', 3, 'Each finished stage lifts loyalty and prestige, and brings rivals running.'), stageObj('s_5', CATHEDRAL_STAGES, 'When the fifth stage is done, pilgrims and princes bend the knee: you win.')];
    return [age('r_age', 3, 'The Flowering is a study of the Renaissance.'), study('r_press', 'printing_press', 'Printed books add 40% to all learning, and The Flowering needs them.'),
      { id: 'r_flower', label: 'Complete The Flowering', why: 'A golden age no sword can answer: finish it and you win.', cur: x => has(x.k, 'the_flowering') ? 1 : 0, target: 1, step: x => techStep(x, 'the_flowering'), frac: x => x.k.researching === 'the_flowering' ? x.k.rprog / techCost(x.s, 'the_flowering') : 0, txt: x => x.k.researching === 'the_flowering' ? Math.floor(x.k.rprog / techCost(x.s, 'the_flowering') * 100) + '%' : '' }]; } },
];
export const CHAPTER_COUNT = CHAPTERS.length;
// An opening governs only the first three chapters. The road, its perks and
// all victory checks remain separate. Old saves keep the original chapters.
export type Opening = 'hearth' | Road;
declare module './sim' { interface State { opening?: Opening; openingKnown?: number } }
export const OPENINGS: Opening[] = ['hearth', ...ROAD_ORDER];
export function openingOf(s: State): Opening {
  return !s.tutorial && s.opening && OPENINGS.includes(s.opening) ? s.opening : 'hearth';
}

export function chooseOpening(s: State, plan: string) {
  if (s.tick !== 0 || s.time !== 0 || s.tutorial || s.over || s.mis || !OPENINGS.includes(plan as Opening)) return false;
  s.opening = plan as Opening;
  s.openingKnown = s.explored.filter(Boolean).length;
  return true;
}
const firstStudy = (): ObjDef => ({
  id: 'study1', label: 'Choose a study', why: 'A finished study counts toward the next age.',
  cur: c => c.k.researching || c.k.techs.length ? 1 : 0, target: 1,
  step: () => ({where: {tab:'learn', sel:'#sheet .item:not([disabled])'},hint:'Open Learn and choose any available study.'}),
});
const studiesDone = (id: string, n: number): ObjDef => ({
  id, label: n===1 ? 'Finish a study' : 'Master three studies', target:n,
  why: 'A monastery helps every subject. A matching work site speeds up its own study.',
  cur: c=>c.k.techs.filter(id=>TECH[id] && !TECH[id].advance).length,
  step: c=>c.k.researching ? techStep(c,c.k.researching) : firstStudy().step(c),
});
const serving = (id:string, n:number): ObjDef => ({
  id, label:n===1?'Train spearmen':n===2?'Field two companies':'Field three companies', target:n,
  why:n===3?'Barracks provide space for new companies. Keep enough people at home to work the farms.':n===1?'A trained company can scout for supplies or escort your first settlers.':'Two companies can cover separate approaches or march together.',
  cur:c=>armyRoster(c.s,0).length,
  step:c=>c.k.training.length ? {where:{tab:'army'},hint:'Training is under way. The company counts when it musters.'} : unitStep(c,'militia'),
});
const frontier: ObjDef = {
  id:'frontier', label:'Chart new ground',target:24,
  why:'Reveal 24 tiles. Tap your general and choose Explore, send a company to scout or sail a cutter.',
  cur:({s})=>Math.max(0,s.explored.filter(Boolean).length-(s.openingKnown ?? 0)),
  step:c=>companiesOf(c.s,0).some(u=>u.type!=='siege') ? {where:scoutWhere(c.s), hint:'Tap troops → More → Scout to explore the fog.'} : unitStep(c,'militia'),
};
const mill = () => build('lumber','lumber',1,'Place a lumber camp','Timber pays for the next wave of construction.');
const food = () => build('farm','farm',1,'Place a farm','Feed the troops and leave a surplus for new settlers.');
const home = () => build('firstHome','cottage',1,'Place a cottage','Make room for people to work in your new buildings.');
// The local patrons pay as soon as a district is working, independently
// of the research that finishes the chapter. A player can still pivot.
const patrons: Record<Road,{site:string; ready:(s:State)=>boolean}> = {
  conquest:{site:'Watchtower', ready:s=>countOf(s,0,'tower',true)>0},
  cathedral:{site:'Market with three cottages', ready:s=>marketDistrict(s,true).homes>=3},
  learning:{site:'Second monastery', ready:s=>countOf(s,0,'monastery',true)>=2},
};
export function patronOffer(s: State) {
  const ms=s.mis, plan=openingOf(s);
  if (!ms || ms.ch!==2 || plan==='hearth' || ms.passed?.includes(2)) return '';
  const site=patrons[plan].site;
  const road=ROADS[plan].name, study=TECH[fieldStudies[plan]].name;
  const reward=ms.base.patronGold ? `${site} earned ${ms.base.patronGold} gold.` :
    `${site} pays 20 gold, or 30 if pledged to the ${road} first.`;
  return reward+(ms.base.fieldPaid || s.kingdoms[0].techs.includes(fieldStudies[plan]) ? '' :
    ` Maps cut remaining ${study} work by 35%, or 50% on the ${road}.`);
}
function payPatrons({s,k,ms}:Ctx) {
  if (ms.ch!==2 || ms.base.patronGold || ms.passed?.includes(2)) return;
  const plan=openingOf(s);
  if (plan==='hearth' || !patrons[plan].ready(s)) return;
  const reward=ms.road===plan ? 30 : 20;
  ms.base.patronGold=reward;
  k.res.gold+=reward;
  const msg=`${patrons[plan].site} complete. Local patrons paid ${reward} gold.`;
  toast(s,0,msg,'receipt');
  chronicle(s,msg,'note');
}
// During the last specialist study the court can send out surveyors
// or buy the same maps. Progress belongs to this study and is never banked.
const fieldStudies = {conquest:'fletching',cathedral:'guilds',learning:'scriptoria'};
// A working district can contribute once to its specialist study.
// Track seconds of actual service, including across save and reload.
const serviceSeconds=45;
export function districtWork(s:State) {
  const ms=s.mis, plan=openingOf(s);
  if (!ms || ms.ch!==2 || plan==='hearth' || ms.base.servicePaid || ms.passed?.includes(2) ||
      s.kingdoms[0].researching!==fieldStudies[plan]) return;
  const site=patrons[plan];
  return {site:site.site, ready:site.ready(s), seconds:ms.base.serviceSeconds??0, goal:serviceSeconds};
}
function creditDistrict({s,k,ms}:Ctx) {
  const work=districtWork(s);
  if (!work?.ready || ms.base.serviceTick===s.tick) return;
  ms.base.serviceTick=s.tick;
  ms.base.serviceSeconds=work.seconds+1;
  if (ms.base.serviceSeconds<serviceSeconds) return;
  const id=k.researching!;
  ms.base.servicePaid=1;
  k.rprog+=Math.max(0,techCost(s,id)-k.rprog)*.2;
  const msg=`${work.site} supplied ${TECH[id].name} for ${serviceSeconds}s. The scholars cut remaining work by 20%.`;
  toast(s,0,msg,'receipt');
  chronicle(s,msg,'note');
}
export function fieldStudy(s:State) {
  const ms=s.mis, k=s.kingdoms[0];
  if (!ms || ms.ch!==2 || s.over || !k.alive || ms.base.fieldPaid || ms.passed?.includes(2)) return;
  const plan=openingOf(s);
  if (plan==='hearth' || k.researching!==fieldStudies[plan]) return;
  const id=fieldStudies[plan], known=s.explored.filter(Boolean).length;
  const start=ms.base.fieldStart ?? known, target=Math.min(30,s.explored.length-start);
  const found=Math.max(0,Math.min(target,known-start));
  const percent=ms.road===plan ? 50 : 35;
  const hint=`Chart ${target} new tiles or buy maps in Learn. Cut ${percent}% off the time left on ${TECH[id].name}.`;
  return {id,start,target,found,percent,hint};
}
export function deliverMaps(s:State, buy:boolean) {
  const task=fieldStudy(s);
  if (!task) return false;
  const ms=s.mis!, k=s.kingdoms[0];
  if (ms.base.fieldStart===undefined) ms.base.fieldStart=task.start;
  if (task.found<task.target) {
    if (!buy || k.res.gold<20) return false;
    k.res.gold-=20;
  }
  ms.base.fieldPaid=task.percent;
  k.rprog+=Math.max(0,techCost(s,task.id)-k.rprog)*task.percent/100;
  const msg=`${task.found===task.target ? 'Survey complete' : 'Maps bought for 20 gold'}. ${TECH[task.id].name} has ${task.percent}% less work left.`;
  toast(s,0,msg,'receipt');
  chronicle(s,msg,'note');
  return true;
}
function surveyPin(s:State):Pin|null {
  const t=fieldStudy(s);
  if (!t || !t.target || t.found===t.target) return null;
  return {id:'fieldStudy',label:`Scout for ${TECH[t.id].name}`,txt:`${t.found}/${t.target}`,frac:t.found/t.target,
    why:t.hint, hint:t.hint+' Send your general to Explore or order troops to Scout.',where:{tab:'learn',sel:'#study-expedition,#buy-maps'}};
}
const PLANS: Record<Road, [ChapterDef, ChapterDef, ChapterDef]> = {
  conquest: [
    { title:'The vanguard', intro:'Muster spearmen, chart 24 new tiles and build a farm to supply them.',
      reward:{food:55,timber:35}, objs:()=>[serving('vanguard',1),frontier,food()] },
    { title:'Hold the passes', intro:'Find a rival court, expand your army and strengthen its spearmen.',
      reward:{stone:45,gold:55}, objs:()=>[
        findCourt, serving('formation',2),
        study('drill','militia_drill','Militia Drill strengthens your spearmen.'),
      ] },
    { title:'Border watch', intro:'Earn 20 gold for a finished watchtower, or 30 with a Sword pledge. Field three companies and master Fletching.',
      reward:{food:70,gold:90}, objs:()=>[
        build('wardTower','tower',1,'Raise a watchtower','Build near a pass to spot raiders while your scouts explore.'),
        feudal,study('rangers','fletching','Fletching unlocks archers to support your spearmen.'),
        serving('watch',3),earlyRoad,
      ] },
  ],
  cathedral: [
    { title:'The stonecutters', intro:'Open a quarry, master Masonry and establish a lumber camp.',
      reward:{timber:55,stone:25}, objs:()=>[
        build('quarry','quarry',1,'Open a quarry','Compare stone yield and study bonuses before you build.'),
        study('study1','masonry','Once mastered, quarries produce 25% more stone.'),mill(),
      ] },
    { title:'Market square', intro:'Group two cottages around one market and feed the new district.',
      reward:{timber:50,gold:50}, objs:()=>[
        build('squareMarket','market',1,'Build a market','Pick a site rated 3 or higher. You need two cottages now and a third for the Guild quarter.'),
        { id:'square',label:'House the merchants',why:'Finish two cottages touching one completed market. Diagonals count.',
          target:2,cur:c=>marketDistrict(c.s, true).homes,step:c=>districtStep(c,2) },
        food(),
      ] },
    { title:'Guild quarter', intro:'Finish a third market cottage for 20 gold, or 30 with a Spire pledge. Reach Feudal and master Guilds.',
      reward:{stone:65,gold:90}, objs:()=>[marketRing,feudal,
        study('wardGuilds','guilds','Guilds increase market income by 20% to pay your masons.'),earlyRoad] },
  ],
  learning: [
    { title:'The first archive', intro:'Choose a study, found a monastery and finish your first research.',
      reward:{stone:40,timber:30}, objs:()=>[
        firstStudy(),
        build('firstSchool','monastery',1,'Found a monastery','A monastery uses your starting stone but speeds every study.'),
        studiesDone('firstDiscovery',1),
      ] },
    { title:'A college town', intro:'Support the scribes with food and housing while you master three studies.',
      reward:{food:35,gold:60}, objs:()=>[food(),home(),studiesDone('curriculum',3)] },
    { title:'House of letters', intro:'Finish a second monastery for 20 gold, or 30 with a Book pledge. Reach Feudal and master Scriptoria.',
      reward:{timber:55,gold:110}, objs:()=>[feudal,
        build('cloisters','monastery',2,'Run two monasteries','Keep the second monastery away from noisy industry.'),
        study('copyists','scriptoria','Your monasteries will produce 30% more learning.'),earlyRoad] },
  ],
};
function chapter(i:number, s?: State): ChapterDef {
  const plan = s && openingOf(s);
  return !plan || plan==='hearth' || i>2 ? CHAPTERS[i] : PLANS[plan][i];
}
export function chapterInfo(i:number,s?:State) {
  const ch=chapter(i,s);
  const preview = s && !s.mis?.chDone.includes(i);
  const payment = preview ? chapterPayment(s,ch) : s?.mis?.receipts?.[i] ?? ch.reward;
  return {title:ch.title,intro:ch.intro,reward:rewardText(ch,payment,preview)};
}
function chapterPayment(s: State, ch: ChapterDef): Cost {
  const k = s.kingdoms[0], payment = { ...ch.reward };
  for (const r of RES) {
    if (r === 'gold' || !ch.reward[r]) continue;
    const cap = r === 'food' ? k.rates.foodCap : storeCap(s,k);
    const lot = rewardDelivery(r, ch.reward[r], cap - k.res[r]);
    payment[r] = lot.kept;
    if (lot.sold) payment.gold = Math.round(((payment.gold ?? 0) + lot.gold) * 100) / 100;
  }
  return payment;
}
function rewardText(ch: ChapterDef, payment: Cost, preview = false) {
  const parts = RES.filter(r => payment[r] && Number.isFinite(payment[r])).map(r => `+${payment[r]} ${r}`);
  if (ch.loy) parts.push(`+${ch.loy} loyalty for a while`);
  const sold: string[] = [];
  for (const r of RES) {
    const n = (ch.reward[r] ?? 0) - (payment[r] ?? 0);
    if (n > 0) sold.push(`${n} ${r}`);
  }
  const label = parts.join(', ');
  if (!sold.length) return label;
  return `${label} (${preview ? 'would sell' : 'sold'} ${sold.join(' and ')})`;
}
/** Which way the nearest unmet rival court lies from your keep, in words ("north-east of Keep"). */
function rivalDir(s: State) { const h = s.kingdoms[0]; const o = s.kingdoms.filter(k => k.alive && k.id !== 0 && !(s.met ?? []).includes(k.id)).sort((a, b) => Math.hypot(a.hx - h.hx, a.hy - h.hy) - Math.hypot(b.hx - h.hx, b.hy - h.hy))[0]; if (!o) return 'beyond the fog';
  const ang = Math.atan2(o.hy - h.hy, o.hx - h.hx) * 180 / Math.PI; const d = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][((Math.round(ang / 45) % 8) + 8) % 8]; return `${d} of Keep`; }
export const SCOUT_HELP_AFTER = 300; // seconds before a traveller tells you where the nearest court lies, so this objective can never hold up the chapter
function razeStep(c: Ctx): Step {
  const { s, k } = c; const mine = companiesOf(s, 0); if (!mine.length) { const r = unitStep(c, 'militia'); return { where: r.where, hint: `You need soldiers first. ${r.hint}` }; }
  const b = nearest(s, k, x => x.owner !== 0 && x.type !== 'keep' && x.type !== 'wall' && x.type !== 'tower');
  if (!b) return { where: scoutWhere(s), hint: 'No rival building is known yet. Send scouts to find their lands.' };
  return { where: { tile: [b.x, b.y] }, hint: `This ${B[b.type].name} belongs to ${s.kingdoms[b.owner].name}. Select your companies (Army, then Select all), then tap this building to attack it${s.war[0][b.owner] ? '' : ' (that declares war)'}. Farms and markets far from their keep are the safest targets.` };
}
function keepStep(c: Ctx): Step {
  const { s, k } = c; const sieges = companiesOf(s, 0).filter(q => q.type === 'siege').length; if (!sieges) { const r = unitStep(c, 'siege'); return { where: r.where, hint: `Without trebuchets a keep barely notices your army. ${r.hint}` }; }
  const mine = strength(s, 0); const foes = s.kingdoms.filter(o => o.id !== 0 && o.alive).sort((a, b) => strength(s, a.id) - strength(s, b.id)); const o = foes[0]; if (!o) return { where: {}, hint: '' };
  const seen = s.explored[o.hy * s.w + o.hx]; const weak = strength(s, o.id) < mine;
  return { where: seen ? { tile: [o.hx, o.hy] } : scoutWhere(s), hint: seen ? `${o.name} has the weakest army${weak ? ', weaker than yours' : ', but it is still stronger than yours: train more first'}. Select every company (Army, then Select all), then tap their keep to assault it. Bring at least two trebuchets.` : `${o.name} has the weakest army, but their keep is hidden in the fog. Scout to find it.` };
}

// ---------- state ----------
function ensure(s: State): MissionState {
  if (!s.mis) { s.mis = { v: 1, ch: 0, road: '', done: [], skipped: [], chDone: [], base: {}, since: {}, alert: null }; if (s.time > 30) advance({ s, k: s.kingdoms[0], ms: s.mis }, true); /* a realm saved before missions existed: catch up quietly, without rewards */ }
  return s.mis;
}
export const missionState = (s: State) => ensure(s);
const tgt = (d: ObjDef, c: Ctx) => typeof d.target === 'function' ? d.target(c) : d.target;
const lbl = (d: ObjDef, c: Ctx) => typeof d.label === 'function' ? d.label(c) : d.label;
function advance(c: Ctx, silent: boolean) {
  const { s, k, ms } = c;
  for (let guard = 0; guard < CHAPTERS.length && ms.ch < CHAPTERS.length; guard++) {
    if (!silent) { payPatrons(c); deliverMaps(s,false); creditDistrict(c); }
    const ch = chapter(ms.ch,s); let all = true, shown = 0;
    for (const d of ch.objs(c)) {
      if (ms.done.includes(d.id) || ms.skipped.includes(d.id)) continue;
      // done before blocked: burning the last bandit camp both completes "burn a camp" and leaves none to burn
      if (d.cur(c) >= tgt(d, c)) {
        ms.done.push(d.id);
        if (!silent) {
          // Building objectives credit the site. The completion effect shows the yield later.
          const type = d.site, n = tgt(d, c);
          if (type && countOf(s, 0, type, true) < n) {
            const site = n === 1 ? B[type].name : `${n} ${B[type].plural.toLowerCase()}`;
            const effect = type === 'farm' ? 'Harvests begin once it’s built.'
              : type === 'lumber' ? 'Logging starts once it’s built.'
              : type === 'cottage' ? 'Each finished cottage adds 6 beds.' : 'Construction under way.';
            toast(s, 0, `${site} placed. ${effect}`, 'good');
          } else toast(s, 0, `Objective complete: ${lbl(d, c)}.`, 'good');
        }
        continue;
      }
      if (d.blocked?.(c)) { ms.skipped.push(d.id); continue; }
      if (!d.opt) all = false; if (shown++ < 3 && ms.since[d.id] === undefined) ms.since[d.id] = s.time;
    }
    // Credit a completed opening even during instruction. Use a short receipt
    // instead of opening a second decision card over the steward.
    if (!all || ms.ch === CHAPTERS.length - 1) return;
    const passed = ms.passed?.includes(ms.ch);
    if (!passed) ms.chDone.push(ms.ch);
    ms.ch++;
    const next = chapter(ms.ch,s);
    if (silent) continue;
    if (passed) {
      toast(s, 0, `No reward for ${ch.title}. Next up, ${next.title}. ${next.intro}`, 'info');
      chronicle(s, `You passed chapter ${ms.ch} without its reward.`, 'note');
      return;
    }
    const payment = chapterPayment(s,ch);
    for (const r of RES) k.res[r] += payment[r] ?? 0;
    if (ch.loy) k.loyBuff += ch.loy;
    (ms.receipts ??= {})[ms.ch - 1] = payment;
    const rw = rewardText(ch,payment);
    if (s.tut>=0) toast(s,0,`${ch.title} complete · ${rw}`,'receipt');
    else toast(s, 0, `${ch.title} is done.${rw ? ` Your reward: ${rw}.` : ''} Next, chapter ${ms.ch + 1}: ${next.title}. ${next.intro}`, 'good', undefined, undefined, 'ev_ambition', `Chapter ${ms.ch} complete`, undefined, rw);
    chronicle(s, `You completed chapter ${ms.ch} of your reign: ${ch.title}.`, 'note');
    return; // one chapter at a time, so each is announced
  }
}
/** Round 7: the road can be chosen from chapter 3 on, or once ROAD_OPEN seconds have passed. */
export const questId = (s: State) => s.quest ? s.quest.id : '';
export const roadOpen = (s: State) => { const ms = ensure(s); return !!ms.road || ms.ch >= 2 || s.time >= ROAD_OPEN; };
export const PLEDGE_SECONDS = 60;
export function roadWait(s:State) {
  const since = s.mis?.roadSince;
  return since === undefined ? 0 : Math.max(0, Math.ceil(since + PLEDGE_SECONDS - s.time - 1e-6));
}
export function chooseRoad(s: State, road: Road) {
  const ms = ensure(s);
  if (ms.road === road || roadWait(s) || !ROAD_ORDER.includes(road) || !roadOpen(s)) return;
  const first = !ms.road;
  ms.road = road;
  ms.roadSince = s.time;
  setRoad(s, s.kingdoms[0], road); /* the road's perk; a change of road costs loyalty */ toast(s, 0, `${first ? 'You have chosen' : 'You turn to'} the ${ROADS[road].name}. ${ROADS[road].win} Perk: ${ROAD_PERK_TEXT[road]}`, 'good'); chronicle(s, `You ${first ? 'chose' : 'turned to'} the ${ROADS[road].name}.`, 'note'); }
/** The player may set aside an objective that has been waiting a long time; a blocked one is set aside automatically. */
export function skipObjective(s: State, id: string) {
  const ms = ensure(s);
  const goal = chapterObjectives(s).find(o => o.id === id && o.canSkip);
  if (!goal || s.over) return;
  ms.skipped.push(id);
  // Only a voluntary skip of a required goal waives this chapter’s payout.
  if (!goal.opt && !ms.passed?.includes(ms.ch)) (ms.passed ??= []).push(ms.ch);
  toast(s, 0, ms.passed?.includes(ms.ch) ? 'Objective set aside. No reward for this chapter.' : 'Optional objective set aside.', 'info');
}
export const SKIP_AFTER = 240;
const IDLE_WHY = 'Learning is wasted while no study is chosen.';
const HOMES_WHY = 'No one can settle while every home is full, and new buildings will stand empty without workers.';

// ---------- what the HUD shows ----------
export interface ObjView { id: string; label: string; why: string; cur: number; target: number; frac: number; txt: string; done: boolean; skipped: boolean; urgent?: boolean; opt?: boolean; canSkip: boolean; go?: string; }
function view(d: ObjDef, c: Ctx): ObjView {
  const recorded = c.ms.done.includes(d.id), skipped = c.ms.skipped.includes(d.id), t = tgt(d, c), cur = recorded ? t : Math.max(0, Math.min(t, d.cur(c)));
  // A paused player can issue orders without advancing the simulation. Show
  // progress immediately. Only the mission tick commits chapter payments.
  const done = recorded || (!skipped && t > 0 && cur >= t && (!!d.site || (c.ms.ch < 3 && openingOf(c.s) !== 'hearth')));
  const frac = done ? 1 : Math.max(0, Math.min(1, d.frac ? d.frac(c) : t ? cur / t : 0)); const since = c.ms.since[d.id];
  return { id: d.id, label: lbl(d, c), why: d.why, cur, target: t, frac, txt: done ? '' : (d.txt?.(c) || (t > 1 ? `${cur}/${t}` : '')), done, skipped, opt: d.opt, canSkip: c.ms.ch < CHAPTERS.length - 1 && !done && !skipped && d.id !== 'choose' && since !== undefined && c.s.time - since > SKIP_AFTER };
}
export function chapterObjectives(s: State, ch?: number): ObjView[] { const ms = ensure(s), c = { s, k: s.kingdoms[0], ms }; const i = ch ?? ms.ch; return i < CHAPTERS.length ? chapter(i,s).objs(c).map(d => view(d, c)) : []; }
/** The objectives to show right now: an urgent one from the race first, then the first unfinished ones of the chapter. */
// If the last step of the opening is already running, offer a useful
// way to play ahead. The pending research remains visible in the mission
// page and still gates its reward. This hint never places a building.
function earlySite(s:State): Pin | null {
  const ms=ensure(s), k=s.kingdoms[0];
  if (s.over || ms.ch!==0 || !k.researching || s.tut>=0) return null;
  const plan=openingOf(s);
  if (plan!=='cathedral' && plan!=='learning') return null;
  const c={s,k,ms};
  const required=chapterObjectives(s).filter(o=>!o.opt&&!o.done&&!o.skipped);
  if (required.length!==1 || (plan==='cathedral'
    ? required[0].id!=='study1'||k.researching!=='masonry'
    : required[0].id!=='firstDiscovery')) return null;
  const next=chapter(1,s);
  for (const goal of next.objs(c)) {
    const site=goal.site;
    if (!site || goal.cur(c)>=tgt(goal,c) || !unlockedB(k,site) ||
      !canAfford(k,costOfB(s,k,site)) || !anyTile(s,k,site)) continue;
    const step=buildStep(c,site);
    const hint=`${TECH[k.researching].name} is under way. Build a ${B[site].name.toLowerCase()} now for chapter two.`;
    return {id:'earlySite',label:`Plan ahead · ${B[site].name}`,why:hint,txt:'',frac:0,hint:hint+' '+step.hint,where:step.where};
  }
  return null;
}

/** noRace: leave the race, danger and league rows out (a short screen shows them in the tracker's header instead, so its one row keeps the road's next step). */
export function activeObjectives(s: State, max: number, noRace = false): ObjView[] {
  const out: ObjView[] = []; const r0 = race(s), r = noRace ? { ...r0, alert: null, danger: null } : r0;
  // round 8: the road's own bottleneck outranks a 'stall a rival' row unless that rival is close to winning
  const bn = bottleneckPin(s), alertRow = r.alert ? { id: 'alert', label: r.alert.goal, why: r.alert.why, cur: 0, target: 1, frac: r.alert.frac, txt: r.alert.note, done: false, skipped: false, urgent: true, canSkip: false } as ObjView : null;
  if (bn && alertYields(r.alert)) { out.push({ ...pinView(bn), urgent: false }); if (alertRow) out.push(alertRow); } else if (alertRow) out.push(alertRow);
  // then danger at home and a league on the march, the more pressing first
  const dg: ObjView | null = r.danger ? { id: 'danger', label: r.danger.goal, why: r.danger.why, cur: 0, target: 1, frac: r.danger.frac, txt: r.danger.note, done: false, skipped: false, urgent: r.danger.level >= 2, canSkip: false } : null;
  const lg = noRace ? null : leagueRow(s);
  for (const x of [dg && dg.urgent ? dg : null, lg && lg.urgent ? lg : null, bn && !out.some(q => q.id === 'short') ? { ...pinView(bn), urgent: false } : null, dg && !dg.urgent ? dg : null, lg && !lg.urgent ? lg : null]) if (x) out.push(x);
  const k = s.kingdoms[0], ms = ensure(s);
  // a calamity announced ahead: what to do before it strikes
  const prep = noRace ? null : prepRow(s); if (prep) out.push(prep);
  // the chosen road's project on the map (projects.ts)
  // round 7: the road's project is a bonus, never ahead of the chapter's own next objective unless it is contested or lost
  let projRow: ObjView | null = null; { const pv = noRace ? null : projectView(s); if (pv && !s.over) projRow = { id: 'proj', label: pv.urgent ? pv.label : `Bonus: ${pv.label[0].toLowerCase()}${pv.label.slice(1)}`, why: pv.why, cur: 0, target: 1, frac: pv.frac, txt: pv.txt, done: false, skipped: false, urgent: pv.urgent, opt: !pv.urgent, canSkip: false }; }
  if (projRow && projRow.urgent) { out.push(projRow); projRow = null; }
  // During specialist openings, let Next lead with the highlighted chapter
  // step. Keep the research reminder immediately behind it.
  let idle: ObjView | undefined;
  if (!k.researching && ms.done.includes('study1') && availableTechs(k).length && !s.over) idle = { id: 'idle', label: 'Choose a new study', why: IDLE_WHY, cur: 0, target: 1, frac: 0, txt: '', done: false, skipped: false, canSkip: false };
  if (idle && ms.ch>=3) {
    out.push(idle);
    idle=undefined;
  }
  // full homes stall everything (no settlers, unstaffed jobs): say so before the chapter goes on
  // only when more homes would help: few idle hands, food rising, no enemy near the keep (a besieged or starving realm has other work)
  // round 7: a cathedral stage waiting on a city task, then the steward (full homes, or stores that fill and nothing to use them)
  // the steward leads only once the stall has lasted STEWARD_AFTER s; before that it rides behind the chapter's own next objective
  let stew: ObjView | null = null; { const rp = roadPin(s); if (rp) out.push(pinView(rp)); const gp = gatePin(s); if (gp) out.push(pinView(gp)); if (bn && !out.some(x => x.id === 'short')) out.push(pinView(bn)); const sp = stewardPin(s); if (sp) { ms.since['~steward'] ??= s.time; stew = pinView(sp); if (s.time - ms.since['~steward'] > STEWARD_AFTER) { out.push(stew); stew = null; } } else delete ms.since['~steward']; }
  const prepSite = earlySite(s) ?? surveyPin(s);
  if (prepSite && !out.length) out.push(pinView(prepSite));
  /* a short screen (noRace): the chapter or road objective leads; the race, a calamity and the project ride in the header (headerNote) */
  if (noRace && !out.some(x => x.urgent)) { const qp = questPin(s); if (qp && qp.where.act === 'quest') out.unshift(pinView(qp)); } /* round 13: a harvest fair that one tap can answer leads even on a one-row screen */
  if (noRace && (out[0]?.id==='earlySite' || out[0]?.id==='fieldStudy')) return out;
  if (noRace) { const first = chapterObjectives(s).find(o => !o.done && !o.skipped && !o.opt) ?? chapterObjectives(s).find(o => !o.done && !o.skipped); if (first && !out.some(x => x.id === 'quest' || x.id === 'road' || x.id === 'gate' || x.id === 'steward' || x.id === 'homes' || x.id === 'idle' || x.id === 'short')) out.unshift(first); else if (stew && !out.length) out.push(stew); if (idle) out.push(idle); if (projRow && out.length < 2) out.push(projRow); return out.slice(0, Math.max(max, 1)); }
  { const cap = Math.max(max, r.alert || r.danger ? 2 : 1), pend = chapterObjectives(s).filter(o => !o.done && !o.skipped), first = pend.filter(o => !o.opt).slice(0, 1);
    for (const o of first) if (out.length < cap) out.push(o);
    if (idle && out.length < cap) out.push(idle);
    { const qp = questPin(s); if (qp && out.length < cap) out.push(pinView(qp)); const cp = charterPin(s); if (cp && out.length < cap) out.push(pinView(cp)); } if (stew && out.length < cap) out.push(stew); if (projRow && out.length < cap) out.push(projRow); for (const o of pend) { if (out.length >= cap) break; if (!out.includes(o)) out.push(o); } }
  return out.slice(0, Math.max(max, r.alert || r.danger ? 2 : 1));
}
/** The one line the short tracker's header carries instead of the headline: the race alert or danger, a league on the march,
 *  a calamity in its last minute (red), else the road's project status, else nothing (the headline stays). */
export function headerNote(s: State): { text: string; urgent: boolean; id: string } | null {
  const r = race(s); const bnk = bottleneckPin(s); const a = (r.alert && bnk && alertYields(r.alert) ? null : r.alert) ?? r.danger; if (a && (a === r.alert || a.level >= 2)) return { text: `${a.goal}${a.note ? ` · ${a.note}` : ''}`, urgent: true, id: a === r.alert ? 'alert' : 'danger' };
  const lg = leagueRow(s); if (lg && lg.urgent) return { text: `${lg.label} · ${lg.txt}`, urgent: true, id: 'league' };
  const p = prepRow(s); if (p) return { text: p.label, urgent: !!p.urgent, id: 'prep' };
  if (r.danger) return { text: `${r.danger.goal} · ${r.danger.note}`, urgent: false, id: 'danger' };
  const rp = roadPin(s); if (rp) return { text: rp.label, urgent: false, id: 'road' };
  const qp = questPin(s); if (qp) return { text: `${qp.label} · ${qp.txt}`, urgent: false, id: 'quest' };
  const cp = charterPin(s); if (cp) return { text: cp.label, urgent: false, id: 'charter' };
  const pv = projectView(s); if (pv && !s.over) return { text: pv.urgent ? `${pv.label}${pv.txt ? ` · ${pv.txt}` : ''}` : `Bonus: ${pv.label[0].toLowerCase()}${pv.label.slice(1)}` /* round 8: a calm project is a bonus beside the chapter count (no n/m of its own, which read as the chapter's missing step) */, urgent: !!pv.urgent, id: 'proj' };
  return null;
}
/** How many of your cottages lie within an infirmary's reach (4 tiles), and one that does not. */
function infirmaryCover(s: State): { all: number; out: number; far: [number, number] | null } { const inf = s.buildings.filter(b => b.owner === 0 && b.type === 'infirmary' && isDone(b)); let all = 0, out = 0, far: [number, number] | null = null;
  for (const b of s.buildings) if (b.owner === 0 && b.type === 'cottage') { all++; if (!inf.some(i => Math.max(Math.abs(i.x - b.x), Math.abs(i.y - b.y)) <= CALAMITY.plague.near)) { out++; far ??= [b.x, b.y]; } } return { all, out, far }; }
const PREP_WHY = { famine: 'A hard winter spoils stored food, starves the fields and makes everyone eat more. A granary keeps most of the larder safe; a full larder carries the people through and they trust you for it.', plague: 'Plague moves from cottage to cottage. Houses within four tiles of an infirmary rarely catch it and mend twice as fast; tightly packed rows of cottages carry it furthest.' };
/** The warned-of calamity as a short-lived objective, with how long is left to prepare. */
/** A calamity's row shows only in its last minute, and only while the realm is not yet ready for it (the warning toast came earlier). */
const PREP_SHOW = 60;
function prepRow(s: State): ObjView | null {
  const k = s.kingdoms[0]; if (!k.calWarned || s.over || s.time > k.nextCalamity || k.nextCalamity - s.time > PREP_SHOW) return null; const left = fmtTime(Math.max(0, k.nextCalamity - s.time));
  /* only while something is still to be done: a covered realm needs no row */
  if (k.calamity === 'plague' ? countOf(s, 0, 'infirmary', true) > 0 && !infirmaryCover(s).out : countOf(s, 0, 'granary', true) > 0 || Math.floor(k.res.food) >= (k.calFood ?? CALAMITY.winter.readyFood)) return null;
  if (k.calamity === 'plague') { const inf = countOf(s, 0, 'infirmary', true) > 0, cov = infirmaryCover(s); return { id: 'prep', label: inf ? (cov.out ? `Plague in ${left}: ${cov.out} of ${cov.all} cottages lie beyond your infirmaries' reach` : `Plague in ${left}: your infirmary covers every cottage`) : `Plague in ${left}: ${has(k, 'herbalism') ? 'build an infirmary near your cottages' : 'study Herbalism, then build an infirmary'}`, why: PREP_WHY.plague, cur: inf ? 1 : 0, target: 1, frac: inf ? 1 : 0, txt: '', done: false, skipped: false, urgent: !inf, canSkip: false }; }
  const gran = countOf(s, 0, 'granary', true) > 0, want = k.calFood ?? CALAMITY.winter.readyFood, have = Math.floor(k.res.food);
  return { id: 'prep', label: gran ? `Winter in ${left}: your granary is ready` : `Winter in ${left}: fill the larder to ${want} or build a granary`, why: PREP_WHY.famine, cur: Math.min(have, want), target: want, frac: gran ? 1 : Math.min(1, have / want), txt: gran ? '' : have >= want ? 'ready' : `${have}/${want}`, done: false, skipped: false, urgent: !gran && have < want, canSkip: false };
}
const LEAGUE_WHY = 'Rival courts unite against whoever leads the race. A trade pact or a marriage in good standing keeps a court out. A truce lasts to its end. Rivals near victory refuse gold.';
/** A league marching on you (urgent, with its timer), or, one step before you would lead, who would turn on you. */
function leagueRow(s: State): ObjView | null {
  const me = s.kingdoms[0], f = leagueForecast(s); if (!f || s.over) return null;
  const wary = s.kingdoms.filter(o => o.alive && o.ai.wary && o.ai.wary.k === 0);
  if (wary.length) { const at = Math.min(...wary.map(o => marchAt(s, o))); return { id: 'league', label: `${names(wary)} ${wary.length > 1 ? 'march' : 'marches'} on you`, why: f, cur: 0, target: 1, frac: 1 - Math.max(0, at - s.time) / WARN_LEAD[s.difficulty], txt: fmtTime(Math.max(0, at - s.time)), done: false, skipped: false, urgent: true, canSkip: false }; }
  const c = cathedral(s); if (!(has(me, 'printing_press') && !flowering(me)) && !(c && c.stage >= 2)) return null;
  const n = leagueAgainstMe(s).filter(x => x.joins).length;
  return { id: 'league', label: n ? `Leading will turn ${n} ${n === 1 ? 'court' : 'courts'} on you` : 'No court will turn on you if you lead', why: f, cur: 0, target: 1, frac: 0, txt: '', done: false, skipped: false, canSkip: false };
}

// ---------- round 7: pinned rows. What the chapters cannot see: a cathedral stage waiting on a city task, and a realm whose stores fill while nothing asks for them ----------
interface Pin { id: string; label: string; why: string; txt: string; frac: number; hint: string; where: Where; urgent?: boolean; go?: string }
const GATE_WHY = 'The masons will not begin the next stage until the site has what it asks for: a city task that costs nothing once it stands, or a payment. Until then the cathedral does not rise.';
/** A cathedral stage waiting on a city task (3 cottages near it, a market, a monastery): the row says how many, and the tap shows where to build. */
function gatePin(s: State): Pin | null {
  const k = s.kingdoms[0], b = cathedral(s); if (!b || s.over) return null; const g = cathedralGate(s, k, b); if (!g) return null;
  const raw = CATH_GATES[b.stage]?.opts.find(o => o.need); const o = g.opts.find(x => x.task); if (!raw || !o || !o.task) return null;
  const [type, n, r] = raw.need!.split(':'), have = o.task[0], want = o.task[1]; const pay = g.opts.find(x => !x.task); const nm = B[type as BType].name.toLowerCase();
  const payTxt = pay ? ` Or pay: tap the cathedral and choose "${pay.label}"${pay.cost ? ` (${RES.filter(q => pay.cost![q]).map(q => `${pay.cost![q]} ${q}`).join(', ')})` : ''}.` : '';
  const st = buildStep({ s, k, ms: ensure(s) }, type as BType);
  return { id: 'gate', label: `Stage ${g.stage}: ${want > 1 ? `${want} ${nm}s` : `a ${nm}`} near the cathedral`, why: GATE_WHY, txt: `${Math.min(have, want)}/${want}`, frac: Math.min(1, have / want),
    hint: have >= want ? 'The task is done; the masons begin.' : `${g.text} Build ${want - have} more ${nm}${want - have > 1 ? 's' : ''} within ${r} tiles of the cathedral: choose it in Build and the first tile offered is beside the site.${payTxt}`, where: st.where.sel === '#card-' + type ? { ...st.where, aim: [b.x, b.y] } : st.where };
}
/** Round 8: the road's own bottleneck, named as it is: the masons held back by one resource (stone, timber, iron, gold), or Renaissance patrons unpaid. Raw (no delay); the tracker shows it after BOTTLENECK.after s. */
function bottleneckRaw(s: State): Pin | null {
  const k = s.kingdoms[0], r = k.rates, road = k.road ?? ''; if (!r || s.over || s.tut >= 0) return null; const c: Ctx = { s, k, ms: ensure(s) };
  if (road === 'learning') {
    if (!k.researching || TECH[k.researching].era !== 3 || k.res.gold > 0) return null;
    const mkt = s.buildings.find(b => b.owner === 0 && b.type === 'market' && isDone(b)); const st = mkt ? null : buildStep(c, 'market');
    return { id: 'short', label: 'Your patrons are unpaid: studies crawl at half speed', why: 'Renaissance learning needs paid patrons. With no gold in the strongroom every study runs at half speed, and the Flowering is the longest study of all.', txt: 'gold 0', frac: 0.5, hint: mkt ? 'Sell surplus timber, stone or food at your market, or build another market ringed with cottages: gold is what is missing.' : `Gold is what is missing. ${st!.hint}`, where: mkt ? { tile: [mkt.x, mkt.y] } : st!.where };
  }
  if (road !== 'cathedral') return null;
  const b = s.buildings.find(q => q.owner === 0 && q.type === 'cathedral'); const sh = k.cathShort as ('stone' | 'timber' | 'iron' | 'gold' | undefined);
  if (!b || b.prog < 0 || b.stage >= CATHEDRAL_STAGES || b.rest || !sh || (k.cathPace ?? 1) >= BOTTLENECK.pace) return null;
  const pct = Math.round((k.cathPace ?? 1) * 100), mkt = s.buildings.find(q => q.owner === 0 && q.type === 'market' && isDone(q)); const yard = storeCap(s, k);
  const spare = (g: 'timber' | 'stone' | 'iron' | 'food') => k.res[g] > yard * 0.5;
  const head = `Stage ${b.stage + 1} is short of ${sh}: the masons work at ${pct}%`; const why = 'The masons draw each stage from the stores as it arrives and build only as fast as the scarcest thing allows. Everything else can be full; one empty store sets the pace.';
  const mk = (hint: string, where: Where): Pin => ({ id: 'short', label: head, why, txt: `${pct}%`, frac: (k.cathPace ?? 1), hint, where });
  if (sh === 'gold') return mkt && (spare('timber') || spare('stone') || spare('food')) ? mk('Gold is the bottleneck. Sell the full stores at your market (tap it, then Sell), or ring it with more cottages.', { tile: [mkt.x, mkt.y] }) : mk(`Gold is the bottleneck. ${buildStep(c, 'market').hint}`, buildStep(c, 'market').where);
  const spareGold = k.res.gold > 250 + (b.stage + 1) * 40;
  if (sh === 'stone' && mkt && spareGold && !k.buyStone) return mk(`You hold ${Math.floor(k.res.gold)} gold: tap this row to switch on "Buy stone when short" (the masons buy it for you), or buy stone at your market. Another quarry lifts the pace for good.`, { tile: [b.x, b.y], act: 'buystone' });
  if (mkt && spare(sh === 'stone' ? 'timber' : 'stone') && spareGold) return mk(`Buy ${sh} at your market with gold (tap the market, then Buy)${sh === 'stone' && spare('timber') ? ', and sell timber to refill the purse' : ''}. A new ${sh === 'timber' ? 'lumber camp' : sh === 'iron' ? 'iron mine' : 'quarry'} lifts the pace for good.`, { tile: [mkt.x, mkt.y] });
  if (sh === 'stone' && mkt && spare('timber')) return mk('Sell your spare timber at the market for gold, then buy stone with it; or build another quarry.', { tile: [mkt.x, mkt.y] });
  const type: BType = sh === 'timber' ? 'lumber' : sh === 'iron' ? 'mine' : 'quarry'; const st = buildStep(c, type);
  return mk(`Build another ${B[type].name.toLowerCase()}. ${st.hint}`, st.where);
}
/** The bottleneck as the tracker shows it: only once it has lasted BOTTLENECK.after seconds (a dip while the stores refill is not news). */
function bottleneckPin(s: State): Pin | null {
  const ms = ensure(s), p = bottleneckRaw(s); if (!p) { delete ms.since['~short']; return null; }
  ms.since['~short'] ??= s.time; return s.time - ms.since['~short'] >= BOTTLENECK.after ? p : null;
}
/** A rival's alert that the player's own bottleneck outranks: anything short of the rival being close to winning. */
const alertYields = (a: { frac: number } | null) => !!a && a.frac < BOTTLENECK.rivalClose;
/** Round 12: no road chosen, the stores pointing at one: the row says which, and a tap takes it. */
function roadPin(s: State): Pin | null {
  const k = s.kingdoms[0], r = k.rates, ms = ensure(s); if (!r || s.over || ms.road || ms.ch === 3 || s.time < ROAD_NUDGE.at || !roadOpen(s) || s.tut >= 0) return null;
  if (s.companies.some(c => c.owner !== 0 && (c.owner < 0 || s.war[0][c.owner]) && Math.hypot(c.x - k.hx, c.y - k.hy) < 10)) return null;
  const yard = storeCap(s, k), st = k.res.stone / yard, ir = k.res.iron / yard, gd = k.res.gold;
  const opening = openingOf(s);
  const [road, label]: [Road | '', string] = opening !== 'hearth'
    ? [opening, 'Continue your opening on the ' + ROADS[opening].name]
    : st >= ROAD_NUDGE.share && st >= ir ? ['cathedral', 'Save your stone for the Road of the Spire'] : gd >= ROAD_NUDGE.gold ? ['learning', `${Math.floor(gd)} gold lies idle: choose the Road of the Book and put it to work`] : ir >= ROAD_NUDGE.share ? ['conquest', 'Iron is piling up: choose the Road of the Sword'] : ['', 'Choose a path'];
  const why = 'Three roads lead to victory and a realm that dithers is overtaken. A road gives a perk at once, a project on the map and a goal for every store that fills.';
  if (!road) return { id: 'road', label, why, txt: '', frac: 0, hint: 'Open your mission and choose a road.', where: { panel: true } };
  return { id: 'road', label, why, txt: '', frac: 0, hint: `Tap this row to take it. ${ROADS[road].win} Perk: ${ROAD_PERK_TEXT[road]}`, where: { act: 'road:' + road }, go: 'Take it ›' };
}
/** The steward: when homes are full or the stores fill, the one next thing that would use them (more homes, the next age, an upgrade, a great work, a sale). */
function stewardPin(s: State): Pin | null {
  const k = s.kingdoms[0], r = k.rates, ms = ensure(s); if (!r || s.over || s.time < 600 || !ms.done.includes('study1') || s.tut >= 0) return null;
  if (s.companies.some(c => c.owner !== 0 && (c.owner < 0 || s.war[0][c.owner]) && Math.hypot(c.x - k.hx, c.y - k.hy) < 10)) return null; // a siege has other work
  if (bottleneckRaw(s)) return null; // round 8: a named bottleneck says it better than a full store does
  const c: Ctx = { s, k, ms }, yard = storeCap(s, k), full = (g: 'timber' | 'stone' | 'iron') => k.res[g] >= yard * 0.85;
  const foodFull = k.res.food >= r.foodCap - 1, glut = full('timber') || full('stone') || full('iron') || foodFull || goldIdle(s, k);
  const idle = Math.max(0, k.pop - r.need), growing = s.buildings.some(b => b.owner === 0 && b.type === 'cottage' && b.prog < 1);
  if (k.pop >= r.popCap - 1 && idle < 5 && (r.net.food > 0 || foodFull) && !k.starving && r.popCap < 150 && !growing) { const st = buildStep(c, 'cottage'); return { id: 'homes', label: `Homes are full (${k.pop}/${r.popCap}): build cottages`, why: HOMES_WHY, txt: `${k.pop}/${r.popCap}`, frac: 1, hint: foodFull ? `Food is full and every bed is taken: more cottages bring settlers, taxes and workers. ${st.hint}` : st.hint, where: st.where }; }
  if (!glut) return null;
  const what = [foodFull ? 'food' : '', full('timber') ? 'timber' : '', full('stone') ? 'stone' : '', full('iron') ? 'iron' : '', goldIdle(s, k) ? 'gold' : ''].filter(Boolean).join(', ');
  const adv = advanceOf(k.era);
  if (k.era < 3 && !k.researching && eraStudies(k) >= ADVANCE_NEEDS && TECH[adv]) { const st = techStep(c, adv); return { id: 'steward', label: `Enter the ${ERA_NAMES[k.era + 1]}: your stores are full (${what})`, why: 'A new age unlocks better buildings, upgrades and works, which is where a full store goes.', txt: '', frac: 1, hint: st.hint, where: st.where }; }
  const up = s.buildings.filter(b => b.owner === 0 && canUpgradeNow(s, k, b)).sort((a, b) => Math.hypot(a.x - k.hx, a.y - k.hy) - Math.hypot(b.x - k.hx, b.y - k.hy))[0];
  if (up) return { id: 'steward', label: `Upgrade your ${B[up.type].name.toLowerCase()}: your stores are full (${what})`, why: 'An upgrade turns stored timber and stone into more output or more homes.', txt: '', frac: 1, hint: `Tap the ${B[up.type].name.toLowerCase()} marked here and choose Upgrade.`, where: { tile: [up.x, up.y] } };
  const road = k.road ?? ''; const work = Object.keys(CIVIC).find(id => !CIVIC[id].gold && (CIVIC[id].road === '' || CIVIC[id].road === road || (CIVIC[id].road === '*' && (road === 'cathedral' || road === 'conquest'))) && id !== 'festival' && id !== 'garrison' && !civicWhy(s, k, id));
  if (work && k.era >= 1) return { id: 'steward', label: `Raise a great work: ${CIVIC[work].name} (${what} lie idle)`, why: 'Great works are the sink for stone, timber and iron: each gives the realm something that lasts.', txt: '', frac: 1, hint: `Tap your keep: Great works there lists ${CIVIC[work].name}, ${CIVIC[work].desc}.`, where: { tile: [k.hx, k.hy] } };
  const mkt = s.buildings.find(b => b.owner === 0 && b.type === 'market' && isDone(b));
  if (mkt && (foodFull || full('timber') || full('stone') || full('iron'))) return { id: 'steward', label: `Sell the surplus at your market (${what} are full)`, why: 'Stores at their limit waste what the camps cut. A market turns it into gold, and a standing order sells it by itself.', txt: '', frac: 1, hint: 'Tap your market, then Sell. Set a reserve under Standing order to sell surplus in whole lots.', where: { tile: [mkt.x, mkt.y] } };
  return null;
}
/** Round 13: gold lying idle beside a road's charter: the row names it and one tap buys it. */
function charterPin(s: State): Pin | null {
  const k = s.kingdoms[0], r = k.rates, ms = ensure(s); if (!r || s.over || s.time < CHARTER.from || !ms.done.includes('study1') || s.tut >= 0 || k.era < 1 || !k.road) return null;
  const id = 'charter_' + (k.road === 'cathedral' ? 'cathedral' : k.road === 'learning' ? 'learning' : 'conquest'); if (!CIVIC[id] || civicWhy(s, k, id)) return null;
  const price = civicCost(s, k, id).gold ?? 0; if (k.res.gold < price + CHARTER.keep) return null;
  if (s.companies.some(c => c.owner !== 0 && (c.owner < 0 || s.war[0][c.owner]) && Math.hypot(c.x - k.hx, c.y - k.hy) < 10)) return null;
  const n = k.civic?.[id] ?? 0;
  return { id: 'charter', label: `You have ${Math.floor(k.res.gold / 10) * 10} idle gold: ${CIVIC[id].name} (${price})`, why: 'A royal charter turns gold into something permanent for your road. Each costs more than the last; the price is in the label and one tap pays it.', txt: `${n}/${CIVIC[id].max}`, frac: n / CIVIC[id].max, hint: `Tap this row to buy it: ${CIVIC[id].desc}.`, where: { act: 'charter:' + id }, go: `Buy for ${price} gold ›` };
}

function questCur(s: State, k: Kingdom, d: QuestDef): number { const q = s.quest!; if (d.kind === 'give') return 0; if (d.kind === 'count') return countOf(s, 0, d.type!, true); if (d.kind === 'trades') return Math.max(0, (k.stats.trades ?? 0) - q.base); return Math.max(0, countOf(s, 0, d.type!) - q.base); }
const costTxt = (c: Cost) => RES.filter(r => c[r]).map(r => `${c[r]} ${r}`).join(', ');
// Use the first eligible commission after the harvest. Slower openings can
// still qualify. Changing roads updates the quote without extending the timer.
type Commission = QuestDef & { work?: string; effect?: string; perk?: PerkId; rival?: number };
const GUILD: Record<Road, { work: string; terms: Cost; effect: string }> = {
  conquest: { work: 'siege', terms: { food: 110, gold: 180 }, effect: `+${SIEGE.works * 100}% damage against keeps` },
  cathedral: { work: 'bell', terms: { timber: 180, gold: 140 }, effect: '10% faster cathedral construction' },
  learning: { work: 'aqueduct', terms: { stone: 150, gold: 80 }, effect: `+${CIVIC_FX.aqueduct.homes} homes without using a building plot` },
};
function guildOffer(s: State, slot: QuestDef): Commission | undefined {
  const k = s.kingdoms[0], ms = s.mis;
  if (!ms?.road || ms.ch < 3 || ms.road !== k.road || k.era < 1) return;
  const { work, terms, effect } = GUILD[ms.road], d = CIVIC[work], n = k.civic?.[work] ?? 0;
  if (n >= d.max) return;
  const cost = civicCost(s, k, work, terms), normal = civicCost(s, k, work);
  return {
    id: 'guild', at: slot.at, len: slot.len, kind: 'give', n: 1, cost, reward: {}, loy: 0,
    title: `${d.name} · ${n + 1} of ${d.max}`, pic: 'ev_masons', work, effect,
    text: `Send ${costTxt(cost)} to the guild now or build at your keep for ${costTxt(normal)}. Both count toward the same limit.`,
  };
}
function questDef(s: State): Commission | undefined {
  const id = s.quest?.id;
  if (!id) return;
  const c = CONTRACTS.find(d => d.id === id);
  if (c) return contractDef(s, c, s.quest!.tier ?? 0, s.quest!.until - s.quest!.start, s.quest!.rival ?? 1);
  if (id !== 'guild') return QUESTS.find(d => d.id === id);
  const slot = QUESTS[(s.questI ?? 0) - 1];
  return slot && guildOffer(s, slot);
}
const questReward = (d: Commission) => d.effect ?? `${costTxt(d.reward)}${d.loy ? `, +${d.loy} loyalty` : ''}`;
// ---- royal contracts: the late commissions. A card offers one of two; a named rival wants the same and takes it if the time runs out.
function contractDef(s: State, c: ContractDef, tier: number, len: number, rival: number): Commission {
  const k = s.kingdoms[0], mul = 1 + CONTRACT.rise * tier, cost: Cost = {};
  for (const r of RES) if (c.cost?.[r]) cost[r] = Math.round(Math.min(r === 'gold' ? Infinity : (r === 'food' ? k.rates.foodCap : storeCap(s, k)), c.cost[r]! * mul) / 5) * 5;
  const n = c.kind === 'give' ? 1 : c.n + Math.floor(tier / 2), who = s.kingdoms[rival];
  const ask = c.kind === 'give' ? `Send ${costTxt(cost)}.` : c.kind === 'trades' ? `Make ${n} trades at your market.` : `Raise ${n} new ${(B[c.type!].plural ?? B[c.type!].name).toLowerCase()}.`;
  return { id: c.id, at: 0, len, kind: c.kind, type: c.type, n, cost: c.kind === 'give' ? cost : undefined, reward: {}, loy: 0, title: c.title, pic: c.pic, perk: c.perk, rival, effect: PERKS[c.perk],
    text: `${c.text} ${ask} ${who.ruler} of ${who.name} wants it too and will have it in ${fmtTime(len)}.` };
}
/** The contract card on offer, for the pick card. */
export function bidView(s: State): PickCard | null {
  const b = s.bid; if (!b) return null; const who = s.kingdoms[b.rival];
  return { key: 'bid' + b.tier, kind: 'bid', title: 'Two royal contracts', text: `Take one. ${who.ruler} of ${who.name} is bidding against you: finish first or the prize is theirs.`, pic: 'screen_chronicle', at: b.at, until: b.until,
    opts: b.ids.map(id => { const d = contractDef(s, CONTRACTS.find(c => c.id === id)!, b.tier, CONTRACT.len[s.difficulty], b.rival);
      return { label: d.title, art: d.pic, cost: d.cost, hint: `${d.kind === 'give' ? 'Send the goods' : d.kind === 'trades' ? `${d.n} market trades` : `${d.n} new ${(B[d.type!].plural ?? B[d.type!].name).toLowerCase()}`} within ${fmtTime(d.len)}. Prize: ${d.effect}.` }; }) };
}
export function takeBid(s: State, i: number): string {
  const b = s.bid, k = s.kingdoms[0]; if (!b || !b.ids[i]) return 'That offer has passed.';
  const c = CONTRACTS.find(c => c.id === b.ids[i])!, len = CONTRACT.len[s.difficulty], d = contractDef(s, c, b.tier, len, b.rival);
  s.quest = { id: c.id, start: s.time, until: s.time + len, base: c.kind === 'trades' ? (k.stats.trades ?? 0) : c.type ? countOf(s, 0, c.type) : 0, n: d.n, rival: b.rival, tier: b.tier };
  s.bid = null; return '';
}
function rivalTakes(s: State, rival: number, id: string) {
  const o = s.kingdoms[rival], c = CONTRACTS.find(c => c.id === id); if (!c || !o?.alive) return;
  for (const r of RES) if (c.cost?.[r]) o.res[r] = Math.max(0, o.res[r] - c.cost[r]! / 2);
  grantPerk(s, o, c.perk);
  toast(s, 0, `${o.name} won "${c.title}": ${PERKS[c.perk]}.`, 'warn', o.hx, o.hy, c.pic, c.title);
}
function offerBid(s: State, k: Kingdom) {
  if (s.time < CONTRACT.from || s.time < (s.bidNext ?? 0) || s.quest || s.bid) return;
  const rivals = s.kingdoms.filter(o => o.alive && o.id !== 0); if (!rivals.length) return;
  const market = countOf(s, 0, 'market', true) > 0, tier = s.bids ?? 0;
  const pool = CONTRACTS.filter(c => c.kind !== 'trades' || market);
  const first = pool[Math.floor(rnd(s) * pool.length)], rest = pool.filter(c => c.perk !== first.perk), second = rest[Math.floor(rnd(s) * rest.length)];
  const rival = rivals[Math.floor(rnd(s) * rivals.length)].id;
  s.bid = { ids: [first.id, second.id], at: s.time, until: s.time + CONTRACT.offer, rival, tier }; s.bids = tier + 1; s.bidNext = s.time + CONTRACT.every;
}
function stepBid(s: State) {
  const b = s.bid; if (!b) return;
  if (!s.kingdoms[b.rival].alive) { s.bid = null; return; }
  if (s.time >= b.until) { s.bid = null; rivalTakes(s, b.rival, b.ids[0]); }
}
/** Round 13: the royal commission now running, as a tracker row with a countdown. */
function questPin(s: State): Pin | null {
  const k = s.kingdoms[0], d = questDef(s), q = s.quest; if (!d || !q || s.over || s.tut >= 0) return null; const c: Ctx = { s, k, ms: ensure(s) };
  const left = Math.max(0, Math.ceil(q.until - s.time)), clock = fmtTime(left), cur = questCur(s, k, d), rw = questReward(d);
  const why = `${d.text} Reward: ${rw}. If the time runs out ${d.rival !== undefined ? 'your rival takes the prize' : 'it lapses'} and it costs you nothing.`;
  if (d.work) {
    // Show me opens the comparison. Only Send in Realm accepts this bill.
    const short = shortOf(k, d.cost!);
    return { id: 'quest', label: `Guild offer · ${CIVIC[d.work].name}`, why, txt: clock, frac: 0,
      hint: short ? `You need ${short.text} more. ${short.tip}` : 'Compare the two prices. Send pays the guild once.',
      where: { tab: 'realm', sel: '#quest-card' }, go: 'Compare ›' };
  }
  if (d.kind === 'give') { const short = shortOf(k, d.cost!); return { id: 'quest', label: d.title, why, txt: clock, frac: 0, hint: short ? `You are short of ${short.text}. Farms and a granary fill the larder; the reward is ${rw}.` : `Tap this row to send ${costTxt(d.cost!)}. You get ${rw}.`, where: short ? { chip: 'food' } : { act: 'quest' }, go: short ? undefined : `Send ${costTxt(d.cost!)} ›` }; }
  const want = q.n; const left2 = Math.max(0, want - cur);
  if (d.kind === 'trades') { const m = s.buildings.find(b => b.owner === 0 && b.type === 'market' && isDone(b)); return { id: 'quest', label: `${d.title}: ${left2} more trade${left2 === 1 ? '' : 's'} at a market`, why, txt: `${cur}/${want} · ${clock}`, frac: cur / want, hint: m ? `Tap your market and sell or buy a lot, ${left2} more times. You get ${rw}.` : buildStep(c, 'market').hint, where: m ? { tile: [m.x, m.y] } : buildStep(c, 'market').where }; }
  const st = buildStep(c, d.type!), nm = B[d.type!].plural ?? B[d.type!].name + 's';
  return { id: 'quest', label: `${d.title}: ${d.kind === 'count' ? `${want} ${nm.toLowerCase()} standing` : `${left2} more ${nm.toLowerCase()}`}`, why, txt: `${Math.min(cur, want)}/${want} · ${clock}`, frac: Math.min(1, cur / want), hint: `${st.hint} You get ${rw}.`, where: st.where };
}
/** The running commission for the Realm sheet. */
export function questCard(s: State): { title: string; text: string; txt: string; rw: string; give: boolean; pic: string; ok: boolean } | null {
  const d = questDef(s), p = questPin(s), k = s.kingdoms[0]; if (!d || !p) return null;
  return { title: d.title, text: d.text, txt: p.txt, rw: questReward(d), give: d.kind === 'give', pic: d.pic, ok: d.kind === 'give' && s.time < s.quest!.until && !shortOf(k, d.cost!) };
}
/** Pay a 'give' commission. */
export function questGive(s: State): string {
  const k = s.kingdoms[0], d = questDef(s);
  if (!d || d.kind !== 'give' || s.over || !k.alive || s.tut >= 0) return 'Nothing is asked of you now.';
  if (s.time >= s.quest!.until) return 'That commission has ended.';
  const short = shortOf(k, d.cost!);
  if (short) return `You are short of ${short.text}.`;
  if (d.work) {
    const why = civicWhy(s, k, d.work, d.cost);
    if (why) return why;
    buildCivic(s, k, d.work, d.cost);
  } else {
    for (const r of RES) k.res[r] -= d.cost![r] ?? 0;
  }
  questWin(s, k, d);
  return '';
}
function questWin(s: State, k: Kingdom, d: Commission) {
  for (const r of RES) k.res[r] += d.reward[r] ?? 0; favour(k, d.loy); if (d.perk) grantPerk(s, k, d.perk); s.questDone = (s.questDone ?? 0) + 1; s.quest = null; s.questAt = s.time + QUEST_GAP;
  toast(s, 0, `${d.title} complete. ${questReward(d)}.`, 'good', undefined, undefined, d.pic, d.title);
  chronicle(s, d.work ? `${d.title}. The guild received ${costTxt(d.cost!)}.` : `${d.title}: the realm rose to the occasion.`, 'note');
}
function stepQuests(s: State, k: Kingdom) {
  if (s.tut >= 0 || s.over) return; stepBid(s); const q = s.quest;
  if (q) {
    const d = questDef(s);
    if (!d) {
      // A road at its cap has no work to offer. The clock still runs if
      // the player changes back to a road with space for another work.
      if (q.id !== 'guild' || s.time >= q.until) s.quest = null;
      return;
    }
    if (d.kind !== 'give' && questCur(s, k, d) >= q.n) { questWin(s, k, d); return; }
    if (s.time >= q.until) {
      s.quest = null;
      s.questAt = s.time + QUEST_GAP;
      if (d.rival !== undefined) rivalTakes(s, d.rival, d.id);
      else toast(s, 0, d.work ? 'The guild offer expired at no cost.' : 'The commission has ended.', 'info', undefined, undefined, d.pic, d.title);
    }
    return;
  }
  const i = s.questI ?? 0, slot = QUESTS[i];
  if (!slot) { offerBid(s, k); return; }
  if (s.time < Math.max(slot.at, s.questAt ?? 0)) return;
  const d: Commission = i > 0 && !s.mis?.base.guildOffered ? guildOffer(s, slot) ?? slot : slot;
  if (s.companies.some(c => c.owner !== 0 && s.war[0][c.owner] && Math.hypot(c.x - k.hx, c.y - k.hy) < 10)) { // a siege has other work, but never for more than QUEST_WAIT seconds
    if (s.questHold === undefined) s.questHold = s.time; if (s.time - s.questHold < QUEST_WAIT) return; } else s.questHold = undefined;
  const need = (d.type && !unlockedB(k, d.type)) || (d.kind === 'trades' && !countOf(s, 0, 'market', true)); if (need) { if (s.time > d.at + 150) { s.questI = i + 1; s.questAt = s.time; } return; }
  const have = d.type ? countOf(s, 0, d.type, d.kind === 'count') : 0, n = d.kind === 'count' ? Math.max(d.n, have + 1) : d.n;
  s.quest = { id: d.id, start: s.time, until: s.time + d.len, base: d.kind === 'trades' ? (k.stats.trades ?? 0) : have, n }; s.questI = i + 1;
  if (d.work) s.mis!.base.guildOffered = 1;
  const text = d.work ? `The guild offers ${questReward(d)} for ${costTxt(d.cost!)}. Compare prices in Realm within ${fmtTime(d.len)}.`
    : `${d.text} You have ${fmtTime(d.len)}. Reward: ${questReward(d)}.`;
  toast(s, 0, text, 'warn', undefined, undefined, d.pic, d.title, { a: 'mgo:quest', label: d.work ? 'Compare' : 'Show me' });
}
const pinView = (p: Pin): ObjView => ({ go: p.go, id: p.id, label: p.label, why: p.why, cur: 0, target: 1, frac: p.frac, txt: p.txt, done: false, skipped: false, urgent: p.urgent, canSkip: false });
export function objectiveStep(s: State, id: string): { label: string; why: string; hint: string; where: Where } | null {
  const ms = ensure(s), c = { s, k: s.kingdoms[0], ms };
  if (id === 'fieldStudy') return surveyPin(s);
  if (id === 'earlySite') return earlySite(s);
  if (id === 'idle') { const next = chapterObjectives(s).find(o => !o.done && !o.skipped); const want = next ? chapter(ms.ch,s).objs(c).find(d => d.id === next.id) : undefined; const st = want ? want.step(c) : null; const useful = st && st.where.tab === 'learn' && st.where.sel ? st : null;
    return { label: 'Choose a new study', why: IDLE_WHY, hint: useful ? useful.hint : 'Open Learn and choose a study.', where: useful ? useful.where : { tab: 'learn', sel: '#sheet .item:not([disabled])' } }; }
  if (id === 'proj') { const pv = projectView(s); if (!pv) return null; const mine = s.companies.some(c => c.owner === 0); return { label: pv.label, why: pv.why, hint: mine ? `Here it is. Select companies (Army, then Select all companies), close the sheet and tap ${pv.road === 'learning' ? 'the brigands, then the manuscript itself' : 'inside the ring: the stronger side standing in it for 15 seconds takes it. Set them to Defend (the stance button) so they do not chase foes out of it'}.` : 'You need companies: raise some in Army first.', where: pv.tile ? { tile: pv.tile, sel: '#selall' } : { tab: 'army' } }; }
  if (id === 'prep') { const k = s.kingdoms[0], c = { s, k, ms }; const cov = infirmaryCover(s);
    const st = k.calamity === 'plague' ? (countOf(s, 0, 'infirmary', true) ? (cov.out && cov.far ? { where: { tile: cov.far }, hint: `${cov.out} of your ${cov.all} cottages lie more than 4 tiles from any infirmary, like this one. A second infirmary among them would protect them; the rest are covered.` } : { where: { chip: 'pop' }, hint: 'Every cottage lies within 4 tiles of an infirmary: plague rarely catches there and mends twice as fast. Nothing more to build; the People panel will count the sick.' }) : buildStep(c, 'infirmary')) : countOf(s, 0, 'granary', true) > 0 ? { where: { chip: 'food' }, hint: 'Your granary is ready: it keeps most of the larder safe. Keep the farms working and the people will come through.' } : k.res.food >= (k.calFood ?? CALAMITY.winter.readyFood) ? { where: { chip: 'food' }, hint: 'Your larder is full enough: the people will come through, and they will trust your stores. A granary would keep even more of it safe.' } : k.rates.net.food > 0.1 ? { where: { chip: 'food' }, hint: 'Your farms are filling the larder. A granary keeps more of it safe through the frost.' } : buildStep(c, 'granary');
    return { label: k.calamity === 'plague' ? 'Prepare for the plague' : 'Prepare for the winter', why: k.calamity === 'plague' ? PREP_WHY.plague : PREP_WHY.famine, hint: st.hint, where: st.where }; }
  if (id === 'quest' || id === 'charter') { const p = id === 'quest' ? questPin(s) : charterPin(s); if (p) return { label: p.label, why: p.why, hint: p.hint, where: p.where }; }
  if (id === 'road' || id === 'gate' || id === 'steward' || id === 'homes' || id === 'short') { const p = id === 'road' ? roadPin(s) : id === 'gate' ? gatePin(s) : id === 'short' ? bottleneckRaw(s) : stewardPin(s); if (p) return { label: p.label, why: p.why, hint: p.hint, where: p.where }; }
  if (id === 'homes') return { label: 'Build cottages', why: HOMES_WHY, hint: 'Cottages gain loyalty near a market or monastery.', where: { tab: 'build', sel: '#card-cottage' } };
  if (id === 'alert' || id === 'danger') { const a = id === 'alert' ? race(s).alert : race(s).danger; return a ? { label: a.goal, why: a.why, hint: a.hint, where: a.where } : null; }
  if (id === 'league') { const r = leagueRow(s); return r ? { label: r.label, why: LEAGUE_WHY, hint: `${r.why} Realm shows each court's mood and what holds it back.`, where: { tab: 'realm' } } : null; }
  for (let i=0; i<CHAPTERS.length; i++) { const d = chapter(i,s).objs(c).find(x => x.id === id); if (d) { const st = d.step(c); return { label: lbl(d, c), why: d.why, hint: st.hint, where: st.where }; } }
  return null;
}
export function chapterProgress(s: State) { const ms = ensure(s); const o = chapterObjectives(s); return { ch: ms.ch, title: ms.ch < CHAPTERS.length ? chapter(ms.ch,s).title : 'Every chapter complete', done: o.filter(x => x.done && !x.opt).length, total: o.filter(x => !x.opt).length }; }

// ---------- the race: who is winning, and what to do about it ----------
export interface RoadRace { road: Road; me: number; meTxt: string; rival: number; rivalTxt: string; rivalId: number; }
export interface Alert { k: number; road: Road; level: number; goal: string; note: string; why: string; hint: string; where: Where; frac: number; }
/** A realm far enough along a road to win it, and how soon it could at its present pace. */
export interface Threat { k: number; road: Road; secs: number; lo: number; hi: number; stalled?: boolean; txt: string; short: string; }
/** headline and alert are about VICTORY only (who could win first, and the answer); danger is raids and sieges at home; league is who would turn on you. */
export interface Race { roads: RoadRace[]; verdict: 'ahead' | 'even' | 'behind' | 'danger'; headline: string; alert: Alert | null; danger: Alert | null; clock: string; threats: Threat[]; mine: Threat | null; league: string; }
export function roadText(s: State, k: Kingdom, road: Road): string {
  if (road === 'conquest') { const total = s.kingdoms.length - 1, dead = s.kingdoms.filter(o => !o.alive && o.id !== k.id).length, mine = k.stats.keeps ?? 0, sworn = s.kingdoms.filter(o => o.alive && o.vassalOf === k.id).length, taken = mine - sworn; return `${taken} of ${total} rival keeps taken${sworn ? `, ${sworn} sworn` : ''}${dead > taken ? `, ${dead - taken} fell to others` : ''}`; }
  if (road === 'cathedral') { const c = cathedral(s, k.id); return c ? `stage ${c.stage} of ${CATHEDRAL_STAGES}${c.stage < CATHEDRAL_STAGES ? ', ' + cathedralStatus(s, k, c) : ''}` : 'not begun'; }
  return has(k, 'the_flowering') ? 'The Flowering complete' : flowering(k) ? `The Flowering ${Math.floor(flowerFrac(s, k) * 100)}%` : `${Math.round(victoryInfo(s, k).learning * 100)}% of the learning`;
}
function shortTxt(s: State, k: Kingdom, road: Road) { if (road === 'cathedral') { const c = cathedral(s, k.id); return c ? `cathedral ${c.stage}/${CATHEDRAL_STAGES}` : 'no cathedral'; } if (road === 'learning') return k.researching === 'the_flowering' ? `Flowering ${Math.floor(k.rprog / techCost(s, 'the_flowering') * 100)}%` : `${Math.round(victoryInfo(s, k).learning * 100)}% learning`; return `${k.stats.keeps ?? 0} keeps taken`; }
const eta = (t: { secs: number; lo: number; hi: number; stalled?: boolean }) => etaRange(t);
export const etaText = eta;
const raceMemo = new WeakMap<State, { tick: number; v: Race }>(); // the race is read by the sim's mission step and several times by every HUD refresh: once per tick
export function race(s: State): Race { const m = raceMemo.get(s); if (m && m.tick === s.tick) return m.v; const v = raceNow(s); raceMemo.set(s, { tick: s.tick, v }); return v; }
function raceNow(s: State): Race {
  const me = s.kingdoms[0], mv = victoryInfo(s, me), rivals = s.kingdoms.filter(o => o.id !== 0 && o.alive);
  const roads: RoadRace[] = ROAD_ORDER.map(road => { let best = rivals[0], bv = -1; for (const o of rivals) { const v = victoryInfo(s, o)[road]; if (v > bv) { bv = v; best = o; } } return { road, me: mv[road], meTxt: roadText(s, me, road), rival: Math.max(0, bv), rivalTxt: best ? roadText(s, best, road) : '', rivalId: best ? best.id : -1 }; });
  // victory threats: realms far enough along a road to win it, ranked by how soon they could at their present pace
  const threats: Threat[] = []; for (const o of rivals) for (const e of etas(s, o)) if (e.real) threats.push({ k: o.id, road: e.road, secs: e.secs, lo: e.lo, hi: e.hi, stalled: e.stalled, txt: e.txt, short: shortTxt(s, o, e.road) });
  threats.sort((a, b) => a.secs - b.secs);
  const myAll = etas(s, me); const myE = myAll.find(e => e.real) ?? (s.mis?.road ? myAll.find(e => e.road === s.mis!.road) : undefined);
  const mine: Threat | null = myE ? { k: 0, road: myE.road, secs: myE.secs, lo: myE.lo, hi: myE.hi, stalled: myE.stalled, txt: myE.txt, short: shortTxt(s, me, myE.road) } : null;
  // the answer to the soonest threat that has one
  let alert: Alert | null = null;
  for (const t of threats) { const o = s.kingdoms[t.k];
    if (t.stalled) continue;
    if (t.road === 'cathedral') { const c = cathedral(s, o.id); if (!c) continue; if (c.stage < 2 && t.secs >= 600) continue; /* from stage 2, or sooner if it could be finished within ten minutes */ const seen = !!s.explored[c.y * s.w + c.x];
      alert = { k: o.id, road: 'cathedral', level: t.secs < 480 || c.stage >= 4 ? 2 : 1, frac: victoryInfo(s, o).cathedral, goal: `Raze ${o.name}'s cathedral before stage ${CATHEDRAL_STAGES}`, note: `stage ${c.stage}/${CATHEDRAL_STAGES}, ${eta(t)}`,
        why: `${o.name} could finish it in ${eta(t)} and win at once. A razed site sends them back to the first stone.`, hint: seen ? 'Here is the site. Select every company (Army, then Select all), then tap the site to attack it. A trebuchet makes short work of it; spearmen and archers will do.' : 'The site is hidden in the fog. Send scouts toward their lands to find it, then raid it.', where: seen ? { tile: [c.x, c.y] } : s.explored[o.hy * s.w + o.hx] ? { tile: [o.hx, o.hy] } : scoutWhere(s) }; break; }
    if (t.road === 'learning') { const f = flowerFrac(s, o); const b = nearest(s, me, x => x.owner === o.id && (x.type === 'university' || x.type === 'monastery')); const seen = !!s.explored[o.hy * s.w + o.hx];
      alert = { k: o.id, road: 'learning', level: f >= 0.5 || t.secs < 480 ? 2 : 1, frac: victoryInfo(s, o).learning, goal: `Slow ${o.name}'s Flowering: burn their schools`, note: `${Math.floor(f * 100)}%, ${eta(t)}`,
        why: `${o.name} could complete The Flowering in ${eta(t)} and win at once. Every university and monastery you burn slows it; taking their keep ends it.`, hint: b ? `This ${B[b.type].name} feeds their studies. Select your companies (Army, then Select all), then tap it to attack.` : 'Their schools are hidden in the fog. Scout their lands, then raid every monastery and university you find.', where: b ? { tile: [b.x, b.y] } : seen ? { tile: [o.hx, o.hy] } : scoutWhere(s) }; break; }
    if (t.road === 'conquest') { const tg = o.ai.target >= 0 && o.ai.target !== 0 && s.kingdoms[o.ai.target]?.alive ? s.kingdoms[o.ai.target] : null;
      // one lever at a time, each read from the realm, so the objective completes and moves on: a tower by the keep, a home guard, an ally in its target, then its siege train
      const tower = s.buildings.some(b => b.owner === 0 && b.type === 'tower' && isDone(b) && Math.hypot(b.x - me.hx, b.y - me.hy) < TOWER_NEAR);
      const home = companiesOf(s, 0).filter(c => Math.hypot(c.x - me.hx, c.y - me.hy) < 4 && (c.order.kind === 'hold' || c.order.kind === 'guard')).length;
      const allied = !tg || s.pact[0][tg.id] || s.rel[tg.id][0] >= 40 || s.war[0][tg.id];
      const lever: [string, string, Where] = !tower ? ['build a watchtower beside your keep', 'Open Build, choose Watchtower and place it within three tiles of your keep: it shoots attackers and sees them coming.', { tab: 'build', sel: '#card-tower', place: { type: 'tower', near: 'keep', within: TOWER_NEAR, label: 'Watchtower beside your keep' } }]
        : home < 2 ? ['keep two companies at home', 'Select two companies and tap your keep: they hold beside it, heal there and fight anything that comes.', { tile: [me.hx, me.hy] }]
        : !allied ? [`ally with ${tg!.name}, its target`, `Open Realm: a trade pact or gifts to ${tg!.name} keep them standing against ${o.name}, so its army stays busy there.`, { tab: 'realm', sel: `#pact-${tg!.id},#gift-${tg!.id}` }]
        : ['stall its siege train', `Open Realm and pay saboteurs against ${o.name}: they burn trebuchets in their sheds. Every engine lost costs it minutes.`, { tab: 'realm', sel: '#stall-' + o.id }];
      alert = { k: o.id, road: 'conquest', level: t.secs < 480 ? 2 : 1, frac: Math.max(0.45, victoryInfo(s, o).conquest), goal: `Stop ${o.name}'s conquest: ${lever[0]}`, note: `${o.stats.keeps} taken, ${eta(t)}`,
        why: `${o.name} has stormed ${o.stats.keeps === 1 ? 'a keep' : `${o.stats.keeps} keeps`} and its siege train could take the rest in ${eta(t)}. If every rival keep falls to them, they win.`, hint: lever[1], where: lever[2] }; break; }
  }
  // a married or trading partner: razing their work means war and a broken promise; say so, and offer the quieter lever
  if (alert && !s.war[0][alert.k]) { const o = s.kingdoms[alert.k], wed = !!o.ai.wed, pact = !!s.pact[0][o.id];
    if (wed || pact) { const ties = [wed ? 'your marriage' : '', pact ? 'your trade pact' : ''].filter(Boolean).join(' and '); const a0: Alert = alert;
      const noun = a0.road === 'cathedral' ? 'cathedral' : a0.road === 'learning' ? 'Flowering' : 'siege train', act = a0.road === 'conquest' ? 'Attacking its army' : a0.road === 'cathedral' ? 'Razing it' : 'Burning its schools';
      const blocked = stallWhy(s, me, o);
      const why = `${a0.why.split('.')[0]}. ${act} would break ${ties} and damage your standing with other courts.`;
      alert = blocked ? {
        ...a0, goal: `Race ${o.name} to victory`, why: `${blocked} ${why}`,
        hint: 'Review your own progress and finish your closest victory route.', where: { tab: 'realm', sel: '#rival-' + o.id }
      } : {
        ...a0, goal: `Stall ${o.name}'s ${noun}: pay saboteurs`, why: `${why} Saboteurs can delay them without a war.`,
        hint: `Open Realm and use "Pay saboteurs" on ${o.name}. Or race them to victory.`,
        where: { tab: 'realm', sel: '#stall-' + o.id }
      };
    }
  }
  // danger at home, apart from the race: enemies near the keep, or a war against a stronger army
  let danger: Alert | null = null;
  for (const o of rivals) { if (!s.war[0][o.id]) continue; const n = s.companies.filter(q => q.owner === o.id && Math.hypot(q.x - me.hx, q.y - me.hy) < 9).length;
    if (n) { danger = { k: o.id, road: 'conquest', level: 2, frac: 0.9, goal: `Defend your keep from ${o.name}`, note: `${n} near`, why: 'If your keep falls, your reign ends. Call your companies home: they heal beside the keep, which shoots too.', hint: 'Select your companies (Army, then Select all) and tap Recall. Spears stop knights, archers stop spears, and a watchtower beside the keep shoots attackers.', where: { tile: [me.hx, me.hy] } }; break; }
    if (!danger && strength(s, o.id) > strength(s, 0) * 1.3 + 3) danger = { k: o.id, road: 'conquest', level: 1, frac: 0.5, goal: `Ready your defences against ${o.name}`, note: 'at war', why: `${o.name} is at war with you and fields a stronger army.`, hint: 'Build a watchtower beside your keep, keep two companies holding at home, and offer or buy peace in Realm.', where: { tab: 'realm' } }; }
  const top = threats.find(t => !t.stalled); const rv = roads.slice().sort((a, b) => b.rival - a.rival)[0], best = roads.slice().sort((a, b) => b.me - a.me)[0];
  let verdict: Race['verdict'], headline: string;
  // like with like: your soonest estimate against every rival's soonest, whatever the road (a rival not yet 'close' may still be quicker)
  const myBest = myAll.filter(e => !e.stalled)[0], anyBest = rivals.map(o => ({ o, e: etas(s, o).filter(e => !e.stalled)[0] })).filter(x => x.e).sort((a, b) => a.e.secs - b.e.secs)[0];
  if (!rivals.length) { verdict = 'ahead'; headline = 'No rival is left standing'; }
  else if (top && (!myBest || top.secs <= myBest.secs)) { verdict = top.secs < 600 || (alert && alert.level >= 2) ? 'danger' : 'behind'; headline = `${s.kingdoms[top.k].name} could win first: ${top.short}, ${eta(top)}`; }
  else if (myBest && myBest.secs < 5400 && (!anyBest || myBest.secs < anyBest.e.secs) && (myBest.real || mine)) { verdict = 'ahead'; headline = `You lead: ${shortTxt(s, me, myBest.road)}, ${eta(myBest)}${anyBest ? `. ${anyBest.o.name} ${eta(anyBest.e)}` : ''}`; }
  else if (anyBest && myBest && anyBest.e.secs < myBest.secs && (anyBest.e.real || anyBest.e.secs < 1800)) { verdict = anyBest.e.secs < myBest.secs * 0.85 ? 'behind' : 'even'; headline = `${anyBest.o.name} is on pace to finish first: ${shortTxt(s, anyBest.o, anyBest.e.road)}, ${eta(anyBest.e)}`; }
  else if (rv.rival - best.me > 0.12 && rv.rivalId >= 0) { verdict = 'behind'; headline = `${s.kingdoms[rv.rivalId].name} is furthest along: ${shortTxt(s, s.kingdoms[rv.rivalId], rv.road)}`; }
  else if (best.me - rv.rival > 0.08) { verdict = 'ahead'; headline = `You are furthest along: ${shortTxt(s, me, best.road)}`; }
  else { verdict = 'even'; headline = rv.rival < 0.12 && best.me < 0.12 ? 'No one is ahead yet' : `Neck and neck with ${rv.rivalId >= 0 ? s.kingdoms[rv.rivalId].name : 'the field'}`; }
  const left = s.limit - s.time; let clock = '';
  if (left < 600 && rivals.length && me.alive) {
    const scores = rivals.map(o => ({ o, score: prestige(s, o) })).sort((a, b) => b.score - a.score);
    const mine = prestige(s, me), deficit = scores[0].score - mine;
    const gap = deficit > 0 ? `${deficit} behind ${scores[0].o.name}` : deficit < 0 ? `${-deficit} ahead of ${scores[0].o.name}` : `tied with ${scores[0].o.name}`;
    clock = `Prestige in ${fmtTime(Math.max(0, left))} · ${mine} points, ${gap}.`;
    // In the closing minutes the score matters more than a road nobody is
    // likely to finish. Keep urgent home defence and plausible races visible.
    if ((myBest?.lo ?? Infinity) > left && (anyBest?.e.lo ?? Infinity) > left) {
      headline = deficit > 0 ? `Prestige race · ${deficit} behind ${scores[0].o.name}` : deficit < 0 ? `Prestige race · you lead by ${-deficit}` : `Prestige tied with ${scores[0].o.name}`;
      verdict = deficit > 0 ? 'behind' : deficit < 0 ? 'ahead' : 'even';
    }
  }
  return { roads, verdict, headline, alert, danger, clock, threats, mine, league: leagueForecast(s) };
}

// ---------- cause and effect: what a building is doing for you right now ----------
type WorkSite = Pick<Building, 'type' | 'x' | 'y' | 'owner' | 'tier'>;
/** The same base rate and breakdown for map badges, site previews and building cards. */
export function baseYield(s: State, k: Kingdom, b: WorkSite) {
  const y = yieldAt(s, b.owner, b.type, b.x, b.y);
  if (!B[b.type].out) return y;
  let mul = outputMultiplier(s, k, b.type) * tierMul(b);
  if (b.type === 'market') {
    // A new market will finish after the older sites already paid for.
    // A working market only competes with those producing right now.
    const placed = bAtXY(s,b.x,b.y);
    const working = placed?.type === 'market' && isDone(placed);
    let older = 0;
    for (const m of s.buildings) {
      if (m.x === b.x && m.y === b.y) break;
      if (m.owner === b.owner && m.type === 'market' && (!working || isDone(m))) older++;
    }
    if (older >= 3) mul *= 0.5;
  }
  y.v *= mul;
  for (const part of y.parts) part[1] *= mul;
  return y;
}
/** Per minute before staffing, loyalty, seasonal effects and realm-wide edicts. */
export function baseOutput(s: State, k: Kingdom, b: WorkSite): number {
  return B[b.type].out ? baseYield(s,k,b).v * 60 : 0;
}
const VERB: Record<string, string> = { farm: 'Growing', lumber: 'Cutting', quarry: 'Cutting', mine: 'Digging', market: 'Earning', monastery: 'Adding', university: 'Adding' };
/** One short line for the moment a building is finished, shown at the building. */
function fullStaffOutput(s:State, k:Kingdom, b:Building) {
  const winter = b.type === 'farm' ? winterCropFactor(s,k) : 1;
  return baseOutput(s,k,b) * (.7 + .006 * k.loyalty) * winter * (1 + edictYield(k, b.type));
}
export function builtText(s: State, k: Kingdom, b: Building): { text: string; res: string } {
  const d = B[b.type]; if (d.out) return { text: `+${Math.round(fullStaffOutput(s,k,b)*staffed(k,b.type))} ${d.out} a minute`, res: d.out };
  switch (b.type) {
    case 'cottage': return { text: `+${d.housing} homes`, res: 'pop' };
    case 'barracks': {
      const n = countOf(s, k.id, 'barracks', true);
      const added = armyCap(k, n) - armyCap(k, Math.max(0, n - 1));
      return { text: added ? `+${added} company slots` : 'Army at capacity', res: '' };
    }
    case 'tower': return { text: 'Watching 6 tiles', res: '' };
    case 'wall': return { text: 'Road blocked', res: '' };
    case 'granary': return { text: `+${STORE.foodPerGranary} larder · +${STORE.perGranary} per material`, res: 'food' };
    case 'infirmary': return { text: 'Plague halved', res: '' };
    default: return { text: 'Ready', res: '' };
  }
}
export function buildingNow(s: State, k: Kingdom, b: Building): string {
  const d = B[b.type], r = k.rates; const o = s.kingdoms[b.owner];
  if (b.owner !== k.id) { if (b.type === 'cathedral') return `${o.name} is at stage ${b.stage} of ${CATHEDRAL_STAGES}. At stage ${CATHEDRAL_STAGES} they win. Razing it sends them back to the first stone.`; if (b.type === 'keep') return `The seat of ${o.name}. Take it and their realm and treasury are yours.`; return d.out ? `It feeds ${o.name} with ${d.out}. Razing it pays you plunder and slows them.` : ''; }
  if (b.type === 'cathedral') return b.stage >= CATHEDRAL_STAGES ? 'Complete.' : `Stage ${b.stage} of ${CATHEDRAL_STAGES} is done: ${Math.round(victoryInfo(s, k).cathedral * 100)}% of the way to victory by the spire, and +${b.stage * 2} loyalty.`;
  if (!isDone(b)) { const left = Math.ceil((1 - b.prog) * d.time / (k.rates.labour ?? 1)); return `Ready in ${left}s. ${d.out ? `Base yield · ${Math.round(baseOutput(s, k, b))} ${d.out} a minute before staffing and loyalty.` : ''}`; }
  if (d.out) { const full = fullStaffOutput(s,k,b), staff = staffed(k,b.type), now = full*staff;
    const drag = staff < 0.97 ? ` It could give ${Math.round(full)} with every job filled (now ${Math.round(staff * 100)}%): build cottages.` : b.type === 'farm' && s.time < k.famineUntil ? ' The hard winter is biting.' : k.loyalty < 50 ? ' Higher loyalty would raise it.' : '';
    const use = d.out === 'learning' ? (k.researching ? ` toward ${TECH[k.researching].name}` : ', wasted until you choose a study') : b.type === 'university' ? '' : '';
    return `${VERB[b.type] ?? 'Giving'} ${Math.round(now)} ${d.out} a minute right now${use}.${b.type === 'university' ? ' It costs 30 gold a minute in salaries.' : ''}${drag}`; }
  switch (b.type) {
    case 'keep': return `Houses 8 people and gives 24 food, 21 timber, 7 gold and 36 learning a minute. It shoots attackers within 3 tiles. If it falls, your reign ends.`;
    case 'cottage': {
      const v = cottageLoyalty(s, k, b);
      return `${tierDef(b)?.housing ?? 6} beds (${r.popCap} in all). This site contributes ${v > 0 ? '+' : ''}${v} loyalty, averaged across finished cottages.${v < 12 ? ' Markets and monasteries help. Mines, quarries and barracks hurt.' : ' This is the maximum.'}`;
    }
    case 'barracks': return `Your army has ${armyRoster(s, k.id).length + k.training.length} of ${r.capCompanies} company slots filled. ${armyInfo(s, k).fix} Archers, knights and trebuchets are trained here.`;
    case 'tower': return 'Watching the land six tiles around and shooting any enemy company within three.';
    case 'wall': return 'Blocking enemy companies here until it is broken. Only trebuchets break it quickly.';
    case 'granary': return `Your larder holds ${Math.floor(k.res.food)} of ${r.foodCap} food. Your yards can hold ${storeCap(s,k)} each of timber, stone and iron.`;
    case 'infirmary': return s.time < k.plagueUntil ? 'Its herbalists are halving the toll of this plague.' : 'Its herbalists will halve the toll of the next plague.';
  }
  return '';
}

// ---------- the end of the match ----------
/** The furthest a realm got on each road, even if that work was later razed or lost (end screen). */
export function bestInfo(s: State, k: Kingdom) { const v = victoryInfo(s, k), b = k.best; if (!b) return v; return { conquest: v.conquest, cathedral: Math.max(v.cathedral, b.stage / CATHEDRAL_STAGES), learning: Math.max(v.learning, b.learn) }; }
export function bestText(s: State, k: Kingdom, road: Road): string {
  const b = k.best, c = cathedral(s, k.id);
  if (road === 'cathedral' && b && b.stage > (c ? c.stage : 0)) return `reached stage ${b.stage} of ${CATHEDRAL_STAGES}${c ? `, now ${c.stage}` : ', then razed'}`;
  if (road === 'learning' && b && b.flower > 0 && !has(k, 'the_flowering') && !flowering(k)) return `The Flowering reached ${Math.floor(b.flower * 100)}%`;
  return roadText(s, k, road);
}
/** One sentence on how far the human got along their own road (the chosen one, or the one they were furthest along). */
export function ownProgress(s: State): string {
  const me = s.kingdoms[0], v = bestInfo(s, me); const road: Road = (s.mis?.road || ROAD_ORDER.slice().sort((a, b) => v[b] - v[a])[0]) as Road;
  if (road === 'cathedral') { const c = cathedral(s), best = Math.max(c ? c.stage : 0, me.best?.stage ?? 0); return best ? `Your cathedral reached stage ${best} of ${CATHEDRAL_STAGES}${c ? '' : ' before it was razed'}.` : 'You had not laid the first stone of your cathedral.'; }
  if (road === 'learning') return has(me, 'the_flowering') ? 'You completed The Flowering.' : (me.best?.flower ?? 0) > 0 || flowering(me) ? `Your Flowering reached ${Math.floor(Math.max(me.best?.flower ?? 0, me.researching === 'the_flowering' ? me.rprog / techCost(s, 'the_flowering') : 0) * 100)}%.` : `You were ${Math.round(v.learning * 100)}% of the way through the learning to The Flowering.`;
  const sworn = s.kingdoms.filter(o => o.alive && o.vassalOf === 0).length;
  return `You took ${(me.stats.keeps ?? 0) - sworn} of ${s.kingdoms.length - 1} rival keeps.${sworn ? ` ${sworn} more swore fealty to you.` : ''}`;
}
export function endReport(s: State) {
  const ms = ensure(s), o = s.over!, me = s.kingdoms[0], won = o.winner === 0, w = s.kingdoms[o.winner];
  const road: Road | 'prestige' = o.type === 'conquest' || o.type === 'cathedral' || o.type === 'learning' ? o.type : 'prestige';
  const rows = s.kingdoms.map(k => ({ name: k.human ? 'You' : k.name, alive: k.alive, winner: k.id === o.winner, v: bestInfo(s, k), txt: ROAD_ORDER.map(r => bestText(s, k, r)), prestige: prestige(s, k) }));
  const chapters = CHAPTERS.map((_, i) => { const objs = chapterObjectives(s, i); return { title: chapter(i,s).title, passed: !!ms.passed?.includes(i), done: ms.chDone.includes(i), current: i === ms.ch && !ms.chDone.includes(i), n: objs.filter(x => x.done && !x.opt).length, total: objs.filter(x => !x.opt).length }; });
  const cur = ms.ch < CHAPTERS.length ? chapter(ms.ch,s) : null; const next = chapterObjectives(s).find(x => !x.done && !x.skipped);
  const mins = Math.round(o.time / 60); let tip: string;
  if (won) tip = road === 'prestige' ? `You won on prestige without finishing a road. Next time commit to one road by minute 15 and follow its chapter to the end${ms.road ? '' : ': you never chose one'}.` : `Next time try ${ROAD_ORDER.filter(r => r !== road).map(r => 'the ' + ROADS[r].name).join(' or ')}, or raise the rivals to ${s.difficulty >= 2 ? 'a larger map' : s.difficulty === 1 ? 'King' : 'Knight'}.`;
  else if (road === 'conquest' && !me.alive) {
    const towers = me.stats.towersAtFall;
    const standing = towers === undefined ? '' : towers === 0 ? 'You had no completed watchtowers.' : `You had ${towers} completed watchtower${towers === 1 ? '' : 's'}.`;
    const advice = (towers ?? 0) >= 2 ? 'When the warning comes, recall your companies and keep two at home.' : 'Build two watchtowers beside your keep and keep two companies at home.';
    tip = [`${w.name} took your keep.`, standing, advice].filter(Boolean).join(' ');
  }
  else if (ms.ch <= 2 && cur) {
    const goal = next?.id === 'homes'
      ? `${next.cur ? 'Build a second cottage' : 'Build two cottages'} early to make room for settlers. Only ${next.cur} of ${next.target} still stood at the end.`
      : `After ${mins} minutes you were in chapter ${ms.ch + 1}.${next ? ' Next goal · ' + next.label + '.' : ''}`;
    tip = goal + (ms.road ? ' Follow your mission banner to finish the chapter.' : ' Follow your mission banner and choose a road by minute 15.');
  }
  else if (!ms.road) tip = 'You never chose a road. Next time pick one as soon as chapter 4 opens: sword, spire or book each take about twenty minutes to finish.';
  else if (road === 'cathedral') tip = `${w.name} finished a cathedral while you had ${armyRoster(s, 0).length} ${armyRoster(s, 0).length === 1 ? 'company' : 'companies'}. Next time, when the race warns of a cathedral at stage 2, send four companies with a trebuchet to raze the site: it sends them back to the first stone.`;
  else if (road === 'learning') tip = `${w.name} out-studied the valley. Next time, when the race warns that The Flowering has begun, raid their universities and monasteries, or take the Road of the Book yourself with three monasteries before minute 15.`;
  else if (road === 'conquest') tip = `${w.name} took every other keep. A trade pact with a weaker rival can buy time for both of you.`;
  else tip = `You lost on prestige by ${prestige(s, w) - prestige(s, me)}. Each study is worth 8, each cathedral stage 30 and each keep taken 90: next time finish chapter ${Math.min(CHAPTERS.length, ms.ch + 1)} sooner so your road is well under way before the clock runs out.`;
  return { won, road, roadName: road === 'prestige' ? 'Prestige' : ROADS[road].name, icon: road === 'prestige' ? 'vic_prestige' : ROADS[road].icon, winner: w.human ? 'You' : w.name, myRoad: ms.road, rows, chapters, tip };
}

// ---------- the step ----------
function stepMissions(s: State) {
  if (s.headless) return;
  const k = s.kingdoms[0]; if (!k || !k.alive || !k.human) return;
  if (s.over) {
    const ms = ensure(s);
    // The winning step often falls between normal mission updates. Record its
    // achievements without issuing new rewards, quests or alerts after the end.
    advance({ s, k, ms }, true);
    if (ms.ch === CHAPTERS.length - 1 && s.over.winner === k.id && s.over.type === ms.road && !ms.chDone.includes(ms.ch)) ms.chDone.push(ms.ch);
    return;
  }
  if (s.tick % 5) return;
  const ms = ensure(s); if (ms.road && !k.road) k.road = ms.road; /* a realm saved before road perks: its chosen road carries over, at no cost */ advance({ s, k, ms }, false); stepQuests(s, k);
  // the scouting objective can never hold up the chapter: after a while a traveller tells you where the nearest court lies
  if (ms.since.scout !== undefined && !ms.done.includes('scout') && !ms.skipped.includes('scout') && !(s.met ?? []).length && s.time - ms.since.scout > SCOUT_HELP_AFTER) meetNearest(s, 'A pedlar who has walked the whole valley tells you where to find a rival court.');
  if (s.tick % 25) return; /* the race (and its alert) is weighed every 5 s, not every second */
  const standings = race(s), a = standings.alert, old = ms.alert;
  if (standings.clock && !ms.base.finalNotice && s.limit - s.time <= 180.000001) {
    ms.base.finalNotice = 1;
    toast(s, 0, `${standings.clock} Finish a road or defend your score. Each study adds 8 points, each new building 2 and each keep taken 90.`, 'warn', undefined, undefined, 'vic_prestige', 'The final reckoning', { a: 'tab:realm', label: 'Standings' });
  }
  if (a && (!old || old.k !== a.k || old.road !== a.road || a.level > old.level) && (s.time - (ms.base.alertAt ?? -999) > 40 || (old && a.level > old.level))) { ms.base.alertAt = s.time; const t = a.where.tile; toast(s, 0, `${a.goal} (${a.note}). ${a.why}`, a.level >= 2 ? 'bad' : 'warn', t ? t[0] : undefined, t ? t[1] : undefined); }
  else if (!a && old && s.time - (ms.base.alertAt ?? -999) > 20) toast(s, 0, `The threat from ${s.kingdoms[old.k].name} has passed. Back to your own road.`, 'good');
  else if (a && old && old.k === a.k && old.road === a.road && old.goal && old.goal !== a.goal) toast(s, 0, `Done. Next, to stop ${s.kingdoms[a.k].name}: ${a.goal.split(': ').slice(1).join(': ') || a.goal}.`, 'good');
  ms.alert = a ? { k: a.k, road: a.road, level: a.level, goal: a.goal } : null;
}
setMissionHook(stepMissions);
