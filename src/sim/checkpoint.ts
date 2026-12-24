import { contests, validMark, validRoll, validTimes } from './standards';
import { validSupplies } from './stolen';
import { validArmory } from './armory';
import { validItinerary } from './maneuvers';
import { validateSteward } from './steward';
import {validRiverOrders} from './river-orders';
import { validBook } from './marshal';
import { validCompanyName, validHonors, validService } from './honors';
import { validReadiness, foot } from './readiness';
import { validBanners } from './banners';
import { validThreats } from './duel';
import { validDominion } from './dominion';
import { validSaga } from './saga';
import { validOfficer } from './officers';
import { validFieldOrder } from './general-orders';
import { B, BOONS, CONTENT, CONTRACTS, DECREES, DT, EDICTS, ERA_NAMES, MAP_SIZES, OUTLAW, RES, RULERS, T, TECH, U } from './data';
import { AMB, EVENTS, step, type Company, type Kingdom, type Order, type State } from './sim';
import type { Attack } from './battle';

const known = (table: object, id: string) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(table, id);
const terrain = new Set<number>(Object.values(T));
const vessel = (type: string) => type === 'cutter' || type === 'barge';
const record = (value: unknown) => !!value && typeof value === 'object' && !Array.isArray(value);
const numbers = (value: object) => record(value) && Object.values(value).every(Number.isFinite);
const strings = (value: string[]) => Array.isArray(value) && value.every(v => typeof v === 'string');
const optionalNumber = (n?: number) => n === undefined || Number.isFinite(n);
const roads = ['conquest', 'cathedral', 'learning'];
const rateKeys = [...RES, 'learning', 'loyalty', 'pop'];

// These counters and rate breakdowns have been present since v1. Arithmetic
// on missing fields can silently spread NaN even when step() never throws.
function kingdom(k: Kingdom) {
  const { rates: r, ai, stats } = k;
  return typeof k.name === 'string' && typeof k.ruler === 'string' && typeof k.color === 'string'
    && ['warlord', 'expansionist', 'merchant'].includes(k.personality)
    && [k.human, k.alive, k.starving, k.levied, k.calWarned].every(v => typeof v === 'boolean')
    && [k.pop, k.popAcc, k.loyalty, k.rprog, k.weariness, k.loyBuff, k.famineUntil, k.plagueUntil,
      k.nextCalamity, k.revoltT, k.edictAt].every(Number.isFinite)
    && [0, 1, 2].includes(k.tax) && Number.isInteger(k.era) && !!ERA_NAMES[k.era] && known(EDICTS, k.edict)
    && Array.isArray(k.techs) && k.techs.every(id => known(TECH, id))
    && (k.researching === null || known(TECH, k.researching))
    && [k.vassalOf, k.swornAt, k.revoltAt, k.fealtyAt, k.raidNext].every(optionalNumber)
    && (k.rq === undefined || (Array.isArray(k.rq) && k.rq.every(id => known(TECH, id))))
    && Array.isArray(k.training) && k.training.every(q => q && known(U, q.type) && Number.isFinite(q.t))
    && (k.trait === undefined || known(RULERS, k.trait)) && [k.freeLevy, k.bowsAt].every(optionalNumber)
    && record(ai) && [ai.next, ai.target, ai.lastPeaceAsk, ai.demand].every(Number.isFinite) && typeof ai.aim === 'string'
    && numbers(stats) && [stats.built, stats.razed, stats.lost, stats.kills, stats.losses].every(Number.isFinite)
    && numbers(k.warn) && [k.arms, k.civic, k.mkt].every(v => v === undefined || numbers(v))
    && [k.lossT, k.bribes, k.works, ai.gifts, ai.waveGo?.ids].every(a => a === undefined || (Array.isArray(a) && a.every(Number.isFinite)))
    // realm choices, stores and wages (all optional)
    && [k.spare, k.actFrom, k.actAt, k.boonAt, k.freeSpec, k.specAt, k.rushUntil, k.arrears].every(optionalNumber)
    && (k.kept === undefined || (numbers(k.kept) && Object.keys(k.kept).every(id => known(TECH, id))))
    && (k.freeB === undefined || (numbers(k.freeB) && Object.keys(k.freeB).every(id => known(B, id))))
    && (k.boons === undefined || (Array.isArray(k.boons) && k.boons.every(id => known(BOONS, id))))
    && (k.feastLog === undefined || (Array.isArray(k.feastLog) && k.feastLog.every(Number.isFinite)))
    && (k.unfed === undefined || typeof k.unfed === 'boolean')
    && record(r) && [r.learning, r.popCap, r.need, r.staff, r.loyTarget, r.foodCap, r.capCompanies].every(Number.isFinite)
    && [r.idle, r.labour, r.endow].every(optionalNumber)
    && RES.every(key => Number.isFinite(k.res?.[key]) && Number.isFinite(r.net?.[key]))
    && rateKeys.every(key => Array.isArray(r.parts?.[key]) && r.parts[key].every(p =>
      Array.isArray(p) && typeof p[0] === 'string' && Number.isFinite(p[1])));
}

function order(o: Order, seats:number) {
  return o && ['hold', 'scout', 'raid', 'assault', 'recall', 'move', 'amove', 'attack', 'patrol', 'guard'].includes(o.kind)
    && [o.tx, o.ty, o.k].every(Number.isSafeInteger)
    && (o.tt!=='general'||(o.kind==='attack'&&o.id===o.k&&o.k>=0&&o.k<seats))
    && (o.kind !== 'patrol' || (Number.isSafeInteger(o.px) && Number.isSafeInteger(o.py)));
}

function attack(a?: Attack, seats=0) {
  return a === undefined || (a && a.target && [a.started, a.impact, a.ready, a.target.x, a.target.y].every(Number.isFinite)
    && Number.isSafeInteger(a.target.id) && Number.isInteger(a.target.owner)
    && (a.target.kind==='general'
      ? a.target.id===a.target.owner&&a.target.id>=0&&a.target.id<seats
      : ['company', 'building', 'camp', 'ship'].includes(a.target.kind)));
}

/** Written by a later build than this one: keep it whole and ask for an update, never call it damaged. */
export function isNewer(s: {v?: unknown; content?: unknown} | null | undefined) {
  return (typeof s?.v === 'number' && s.v > 1) || (typeof s?.content === 'number' && s.content > CONTENT);
}

/** Older realms may predate whole systems. If a collection is present, every
 * entry must be safe to read even before the first simulation update. */
export function looksLikeSave(s: State): boolean {
  // A recovered network state would disable solo checkpoints and normal AI.
  if ((s?.multiplayer !== undefined && s.multiplayer !== false) || (s?.coop !== undefined && s.coop !== false)) return false;
  if (s?.content !== undefined && !Number.isSafeInteger(s.content)) return false;
  if (!s || !known(MAP_SIZES, s.size) || s.w !== MAP_SIZES[s.size].dim || s.h !== s.w ||
      ![s.tick, s.nextId, s.rng, s.toastN, s.tut, s.ambDone].every(Number.isSafeInteger) || s.tick < 0 || s.nextId < 1 ||
      ![s.seed, s.time, s.pace, s.limit, s.nextEventAt, s.graceUntil, s.ambAt].every(Number.isFinite) ||
      s.time < 0 || s.pace <= 0 || s.limit <= 0 || ![0, 1, 2].includes(s.difficulty) ||
      typeof s.tutorial !== 'boolean' || typeof s.headless !== 'boolean') return false;
  if (!Array.isArray(s.kingdoms) || !s.kingdoms.every(k=>k && validBanners(k.banners,s.nextId) && validateSteward(s,k))) return false;
  const cells = s.w * s.h;
  const ids = new Set<number>();
  function register(id: number) {
    if (!Number.isSafeInteger(id) || id <= 0 || id >= s.nextId || ids.has(id)) return false;
    ids.add(id);
    return true;
  }
  const onMap = (p: {x:number; y:number}) => p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
    p.x >= 0 && p.x < s.w && p.y >= 0 && p.y < s.h;
  const tile = (p: {x: number; y: number}) => onMap(p) && Number.isInteger(p.x) && Number.isInteger(p.y);
  const place = (p: {id:number; x:number; y:number}) => tile(p) && register(p.id);
  const path = (a: number[]) => Array.isArray(a) && a.every(i => Number.isSafeInteger(i) && i >= 0 && i < cells);
  if (![s.terrain, s.bAt, s.explored].every(a => Array.isArray(a) && a.length === cells && a.every(Number.isFinite)) ||
      !s.terrain.every(t => terrain.has(t))) return false;

  if(s.reignKey!==undefined&&(s.multiplayer||typeof s.reignKey!=='string'||!/^[a-f0-9]{32}$/.test(s.reignKey)))return false;
  if(s.standards!==undefined&&(s.multiplayer||!validRoll(s.standards)||Object.values(s.standards).some(m=>m.first&&m.first.at>s.time)))return false;
  if(s.swornDeeds!==undefined&&(s.multiplayer||s.daily||s.decree||!validTimes(s.swornDeeds,s.time)))return false;
  if(s.priorDeeds!==undefined&&(s.multiplayer||s.daily||s.decree||!validTimes(s.priorDeeds)))return false;
  if(s.standardTrial!==undefined&&(s.multiplayer||s.daily||s.decree||!validMark(s.standardTrial)||!contests.includes(s.standardTrial.kind)))return false;
  const ks = s.kingdoms;
  const owns = (owner: number) => Number.isInteger(owner) && !!ks[owner];
  const campsValid = (k: Kingdom) => k.ai.knownCamps === undefined || (Array.isArray(k.ai.knownCamps) &&
    k.ai.knownCamps.every(id => Number.isSafeInteger(id) && id>0 && id<s.nextId));
  const reportsValid = (k: Kingdom) => k.ai.reports === undefined || (record(k.ai.reports) &&
    Object.entries(k.ai.reports).every(([id, r]) => owns(+id) && String(+id) === id && +id !== k.id &&
      r && Number.isFinite(r.at) && r.at >= 0 && r.at <= s.time && Number.isFinite(r.power) && r.power >= 0));
  if (!Array.isArray(ks) || ks.length !== MAP_SIZES[s.size].rivals + 1 || !ks.every((k, i) =>
    k?.id === i && kingdom(k) && reportsValid(k) && campsValid(k) && tile({x:k.hx, y:k.hy}) && Number.isSafeInteger(k.keepId)
    && (k.ruins === undefined || (Array.isArray(k.ruins) && k.ruins.every(r => tile(r) && known(B, r.type)))))) return false;
  if (s.generals !== undefined && (!Array.isArray(s.generals) || s.generals.length !== ks.length ||
      !s.generals.every((g, owner) => onMap(g) && g.owner === owner &&
        validBook(s,g) && validService(g) && validArmory(g) &&
        (g.officer === undefined || owner===0 && validOfficer(g.officer)) &&
        (g.rallyTraining === undefined || owner === 0 && Number.isSafeInteger(ks[0].stats.camps) &&
          (ks[0].stats.camps ?? 0) > 0 && (g.rallyTraining === 'courage' || g.rallyTraining === 'discipline')) &&
        (g.field === undefined || g.order==='hold' && validFieldOrder(s,g.field)) &&
        s.terrain[Math.floor(g.y) * s.w + Math.floor(g.x)] !== T.WATER &&
        (g.shieldReady === undefined || Number.isFinite(g.shieldReady)) &&
        [g.hp, g.maxHp, g.yaw, g.hurtAt, g.downUntil, g.rallyUntil, g.readyAt, g.strikeAt, g.repath].every(Number.isFinite) &&
        g.maxHp > 0 && g.hp >= 0 && g.hp <= g.maxHp && (g.hp > 0 ? g.downUntil === 0 : !ks[owner].alive || g.downUntil > 0) &&
        ['hold', 'follow', 'recall'].includes(g.order) && path(g.path) &&
        Number.isSafeInteger(g.destination) && g.destination >= -1 && g.destination < cells &&
        (g.guide === undefined || (Number.isSafeInteger(g.guide) && g.guide > 0 && g.guide < s.nextId)) &&
        Array.isArray(g.guards) && g.guards.length <= 3 && new Set(g.guards).size === g.guards.length &&
        g.guards.every(id => Number.isSafeInteger(id) && id > 0 && id < s.nextId)))) return false;
  if (![s.war, s.warSince, s.pact, s.truce, s.rel].every(a => Array.isArray(a) && a.length === ks.length &&
    a.every(row => Array.isArray(row) && row.length === ks.length && row.every(Number.isFinite)))) return false;
  if (ks.some(k => k.vassalOf !== undefined && (!owns(k.vassalOf) || k.vassalOf === k.id))) return false;
  const contract = (id: string) => CONTRACTS.some(c => c.id === id);
  if (s.bid != null && !(Array.isArray(s.bid.ids) && s.bid.ids.every(contract) && [s.bid.at, s.bid.until, s.bid.tier].every(Number.isFinite) && owns(s.bid.rival))) return false;
  if (![s.bids, s.bidNext].every(optionalNumber) || (s.quest?.rival !== undefined && !owns(s.quest.rival)) || !optionalNumber(s.quest?.tier)) return false;
  if (s.met !== undefined && (!Array.isArray(s.met) || !s.met.every(owns))) return false;
  if (s.relLog !== undefined && (!record(s.relLog) || !Object.values(s.relLog).every(entries =>
    Array.isArray(entries) && entries.every(e => Array.isArray(e) && typeof e[0] === 'string' && [e[1], e[2]].every(Number.isFinite))))) return false;

  if (!Array.isArray(s.buildings) || !s.buildings.every(b => place(b) && owns(b.owner) && known(B, b.type)
    && s.bAt[b.y * s.w + b.x] === b.id && [b.hp, b.maxHp, b.prog, b.stage].every(Number.isFinite) && b.maxHp > 0
    && [b.tier, b.up, b.upTo, b.loot, b.seized, b.looted].every(optionalNumber) && attack(b.swing)
    && (b.launch === undefined || (b.type === 'harbor' && b.launch && vessel(b.launch.type) && Number.isFinite(b.launch.t))))) return false;
  if (s.bAt.filter(Boolean).length !== s.buildings.length || ks.some(k => k.alive && !s.buildings.some(b =>
    b.id === k.keepId && b.owner === k.id && b.type === 'keep' && b.x === k.hx && b.y === k.hy))) return false;

  if (s.sackedVillages !== undefined && (!Array.isArray(s.sackedVillages) || s.sackedVillages.length > 4 ||
      !s.sackedVillages.every(r => tile(r) && Number.isFinite(r.t) && r.t >= 0 && r.t <= s.time &&
        typeof r.name === 'string' && r.name.length > 0 && r.name.length <= 40))) return false;
  if (s.sites !== undefined && (!Array.isArray(s.sites) || !s.sites.every(v => place(v) && typeof v.name === 'string' &&
    (v.sk!=='village'||validCompanyName(v.name)) && ['village', 'abbey', 'shrine', 'cache'].includes(v.sk) && optionalNumber(v.next) &&
    (v.sk!=='village'||v.next===undefined||v.next>=0&&v.next<=s.time+120.000001) && (v.friend === undefined || owns(v.friend)) &&
    (v.sk !== 'cache' || (v.res !== undefined && RES.includes(v.res) && Number.isFinite(v.amt)))))) return false;
  if (s.proj !== undefined && (!Array.isArray(s.proj) || !s.proj.every(p => place(p) && typeof p.name === 'string' &&
    ['manuscript', 'marble', 'hold'].includes(p.kind) && (p.owner === -1 || owns(p.owner))))) return false;
  if (s.camps !== undefined && (!Array.isArray(s.camps) || !s.camps.every(c => place(c) && (c.kind === 'camp' || c.kind === 'ruin')
    && [c.hp, c.maxHp, c.next, c.gar].every(Number.isFinite) && validSupplies(s,c) &&
    (c.dmgBy===undefined||record(c.dmgBy)&&Object.entries(c.dmgBy).every(([seat,dmg])=>
      String(+seat)===seat&&owns(+seat)&&Number.isFinite(dmg)&&dmg>0) &&
      Object.values(c.dmgBy).reduce((sum,dmg)=>sum+dmg,0)<=c.maxHp-c.hp+1e-6)))) return false;
  if(s.bounty!=null && (!s.camps?.some(c=>c.kind==='camp'&&c.id===s.bounty!.camp) ||
    !Number.isFinite(s.bounty.until)||s.bounty.until<0||!Number.isSafeInteger(s.bounty.gold)||
    s.bounty.gold<0||s.bounty.gold>OUTLAW.bountyGold+20*(ERA_NAMES.length-1)))return false;
  if (s.fights !== undefined && (!Array.isArray(s.fights) || !s.fights.every(f =>
      f && [f.x,f.y,f.seen].every(Number.isFinite) && f.seen <= s.time && (f.general === undefined || f.general === true) &&
      [f.mine,f.foes].every(ids => Array.isArray(ids) && ids.every(id => Number.isSafeInteger(id) && id > 0 && id < s.nextId)) &&
      Number.isSafeInteger(f.lost) && f.lost >= 0 && f.lost <= f.mine.length &&
      Number.isSafeInteger(f.defeated) && f.defeated >= 0 && f.defeated <= f.foes.length))) return false;
  if (s.cev !== undefined && (!Array.isArray(s.cev) || !s.cev.every(e => e && [e.t, e.x, e.y].every(Number.isFinite) &&
      (e.byGeneral === undefined || e.byGeneral === true) && (e.source === undefined || (Number.isSafeInteger(e.source) && e.source > 0 && e.source < s.nextId))))) return false;
  if (s.layout !== undefined && s.layout !== 'classic' && s.layout !== 'straits') return false;
  if (!validDominion(s)) return false;
  if (s.decree !== undefined && !known(DECREES, s.decree)) return false;
  if (s.daily !== undefined && !(record(s.daily) && typeof s.daily.key === 'string' && /^\d{4}-\d\d-\d\d$/.test(s.daily.key) && typeof s.daily.first === 'boolean')) return false;
  if (s.later !== undefined && !(Array.isArray(s.later) && s.later.every(l => record(l) && known(EVENTS, l.id) && Number.isFinite(l.at) && numbers(l.data)))) return false;
  if (s.saga !== undefined && !validSaga(s)) return false;
  if (s.mis !== undefined && (!s.mis || !numbers(s.mis.base) || !numbers(s.mis.since) ||
    !Number.isSafeInteger(s.mis.ch) || s.mis.ch < 0 || (s.mis.road !== '' && !roads.includes(s.mis.road)) ||
    (s.mis.passed !== undefined && (!Array.isArray(s.mis.passed) || !s.mis.passed.every(Number.isSafeInteger))) ||
    !strings(s.mis.done) || !strings(s.mis.skipped) || !Array.isArray(s.mis.chDone) || !s.mis.chDone.every(Number.isSafeInteger))) return false;
  if (s.amb && (!known(AMB, s.amb.id) || !Number.isFinite(s.amb.target) || !optionalNumber(s.amb.until))) return false;
  if (s.event) {
    const { id, until, data } = s.event;
    if (!known(EVENTS, id) || !Number.isFinite(until) || !record(data)) return false;
    // A quote can outlive the original trading partner. Retain the
    // agreed price, including the 20-gold default of pre-quote saves.
    if(id==='village'&&(!s.sites?.some(v=>v.sk==='village'&&v.id===data.id)||
      (data.price!==undefined&&data.price!==20&&data.price!==60)))return false;
    if (['wedding', 'heir', 'tribute', 'lastpush', 'peace_offer', 'pact_offer', 'fealty'].includes(id) && !owns(data.from)) return false;
    if (id === 'coalition' && (!Array.isArray(data.ks) || !data.ks.every(owns) ||
      (data.pay !== undefined && (!Array.isArray(data.pay) || !data.pay.every(owns))) ||
      (data.skip !== undefined && !strings(data.skip)))) return false;
  }
  if (s.riverCharts !== undefined && !path(s.riverCharts)) return false;
  if (s.ships !== undefined && (!Array.isArray(s.ships) || !s.ships.every(v => onMap(v) && register(v.id)
    && vessel(v.type) && validRiverOrders(s,v) && owns(v.owner) && Number.isSafeInteger(v.home) && [v.hp, v.maxHp, v.cargo, v.heading].every(Number.isFinite)
    && [v.earned, v.stoneCargo, v.stoneEarned].every(optionalNumber)
    && (v.receipt === undefined || (v.receipt && [v.receipt.time, v.receipt.stone, v.receipt.gold].every(Number.isFinite)))
    && v.maxHp > 0 && path(v.path) && v.order && Number.isInteger(v.order.tx) && Number.isInteger(v.order.ty)
    && ['move', 'patrol', 'trade', 'hold', 'return'].includes(v.order.kind)))) return false;
  let sworn=false;
  const company = (c: Company) => onMap(c) && register(c.id) && order(c.order,ks.length) && path(c.path)
    && [c.order,c.resume,c.then].every(o=>validItinerary(s,o)&&
      (o?.rescue===undefined||(!s.multiplayer&&c.owner===0&&o===c.order&&o.rescue===true&&o.kind==='attack'&&o.tt==='c'&&o.k===-1&&
        Number.isSafeInteger(o.id)&&o.id!>0&&o.id!<s.nextId&&o.id!==c.id&&
        (c.then?.kind==='guard'||c.then?.kind==='hold')))&&
      (o?.meeting===undefined||(!s.multiplayer&&o.meeting===true&&o.kind==='move'&&!o.trip&&c.owner===0)))
    && [c.hp, c.maxHp, c.fight, c.repath].every(Number.isFinite) && c.hp > 0 && c.maxHp > 0
    && [c.pace, c.mor, c.cohesion].every(optionalNumber) && attack(c.swing,ks.length)
    && (c.resume === undefined || order(c.resume,ks.length)) && (c.then === undefined || order(c.then,ks.length))
    && (c.returnedFrom===undefined || !s.multiplayer && c.owner===0 && Number.isSafeInteger(c.returnedFrom) &&
        c.returnedFrom>0 && c.returnedFrom<s.nextId && c.returnedFrom!==c.id)
    && (c.owner === -1 || owns(c.owner)) && known(U, c.type) && validReadiness(s,c) && validHonors(s,c) && validSupplies(s,c)
    && (!c.honors?.oath || (!sworn && (sworn=true)));
  if (!Array.isArray(s.companies) || !s.companies.every(company) || !validThreats(s)) return false;
  if(!s.multiplayer){
    const assigned=new Set<number>();
    for(const c of s.companies)if(c.order.rescue){
      const target=c.order.id!;
      if(assigned.has(target)||!s.companies.some(u=>u.id===target&&u.owner<0&&u.stolen))return false;
      assigned.add(target);
    }
  }
  for(const b of s.buildings)if(b.garrison!==undefined){
    const c=b.garrison;
    if(s.multiplayer||b.type!=='tower'||b.prog<1||b.hp<=0||!c||!company(c)||c.owner!==b.owner||
      !foot(c)||c.hp<=0||c.x!==b.x+.5||c.y!==b.y+.5||c.order.kind!=='hold'||c.billet!==undefined)return false;
  }
  if (s.ships?.some(v => v.passenger !== undefined || v.pickup !== undefined || v.meeting !== undefined || v.landing !== undefined)) {
    const assigned = new Set<number>();
    for (const v of s.ships) {
      const {passenger: c, pickup, meeting, landing} = v;
      if (c !== undefined) {
        if (!company(c) || v.type !== 'barge' || v.cargo !== 0 || c.owner !== v.owner || c.x !== v.x || c.y !== v.y ||
            U[c.type].outlaw || c.hp <= 0 || c.order.kind !== 'hold' ||
            c.path.length || v.order.kind === 'trade' || v.order.kind === 'patrol') return false;
      }
      const bank = (p: {x: number; y: number}) => tile(p) && v.order.kind === 'move' &&
        Math.abs(p.x - v.order.tx) + Math.abs(p.y - v.order.ty) === 1;
      if (landing !== undefined && (!c || !bank(landing))) return false;
      if (pickup !== undefined || meeting !== undefined) {
        if (v.type !== 'barge' || c || v.cargo !== 0 || !meeting || !bank(meeting) ||
            !Number.isFinite(meeting.until) || pickup === undefined || !Number.isSafeInteger(pickup) || pickup <= 0 ||
            assigned.has(pickup)) return false;
        assigned.add(pickup);
      }
    }
  }
  return Array.isArray(s.log) && s.log.every(line => line && typeof line.text === 'string' && typeof line.kind === 'string' && Number.isFinite(line.t))
    && Array.isArray(s.toasts) && s.toasts.every(t => t && typeof t.text === 'string' && typeof t.kind === 'string' && [t.n, t.t].every(Number.isFinite)
      && (t.go === undefined || (t.go && typeof t.go.a === 'string' && typeof t.go.label === 'string')))
    && Array.isArray(s.rubble) && s.rubble.every(r => r && [r.x, r.y, r.t].every(Number.isFinite));
}

/** Sites, projects and economy run on different ticks of each second. Try
 * every phase on a copy so validation never advances the player's clock. */
export function canResume(s: State) {
  try {
    // A malformed target may disappear during the first recovery tick.
    if (!looksLikeSave(s)) return false;
    const probe: State = JSON.parse(JSON.stringify(s));
    for (let i = 0; i < Math.ceil(1 / DT); i++) step(probe);
    return looksLikeSave(probe);
  } catch { return false; }
}
