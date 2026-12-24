import { rescuePoint } from './marshal';
import { PACK_SECONDS, NEAR_PACK_SECONDS, packing, storeSupplies, supplyText, type Supplies } from './stolen';
import { farmWatch, assist, swornHit, recordDefence, honorVeteran, memorial, recordRescue, recordWin, type Honors } from './honors';
import { meetGeneral, nextPost, type Facing, type Itinerary } from './maneuvers';
import { arrange, joinBanner, selectedBanner, type Banners } from './banners';
import { allocation, kitDiscount, staffed, stewardTick, trainingLanes } from './steward';
// Headless-capable simulation. State is one plain serializable object; nothing here touches the DOM.
import { attackDue, beginAttack, braced, cancelWindup, disrupt, formations, recordHit, expireAttack, posted, strengthFactor, type Attack } from './battle';
export { battleState, battleEvents, type BattleHit, type BattleState, type BattleTarget } from './battle';
import { FORMATION, TACT, ABIL, VOLLEY, CHARGE, POTS, SIEGE, STALL, BRIBE, SNOW, EVENT_GATE, ARMY, LOYALTY } from './data'; // tactics
import { RULERS, rulerOf, HOUSE_SIG, DECREES, DECREE_FX, type Decree, type RulerId } from './data';
import { moreEvents, MORE_POOL, CHAIN_STARTS, VENTURES, VENTURE } from './events-more';
import { CIVIC_FX, CATH_START, FULL_GO, EVENT_RULES, GATE, ECON16, LATE, RIVAL_LEARN, ANSWER, WITH_HUMAN } from './data';
import { MAP_SIZES, type MapSize, B, BType, U, UType, TECH, RES, ResKey, Cost, T, DT, COUNTER, CATHEDRAL_STAGES, PACE, STYLES, Personality, ADVANCE_NEEDS, ERA_NAMES, EDICTS, FORT_MUL, isFort, COMBAT, OUTLAW, ARMS, TIERS, TierDef, UPGRADE_PACE, NEED_TEXT, LEVY, SELLSWORDS, STORE, TRIBUTE, CIVIC, TRADE, TRADE_RES, FEAST, LABOUR, CATHEDRAL, CATH_GATES, CATH_STAGE_NAMES, WORKS, ROAD_PERK, CALAMITY, ENDOW, IDLE_GOLD, RAZE, RUIN_FIRST, SITE_EV, CHARTER, RUSH } from './data';
import { ACT, ARREARS, BOONS, BOON_FX, FAVOUR_MAX, RUSH_FX, TOWNHOUSE } from './data';
import { aiBoon, boonDue, grantBoon, hasBoon } from './realm';
import { HOUSES, inherit, tickEnvoys, type Charter, type Dominion } from './dominion';
import { tickLandings } from './landings';
import { tickSaga, sagaDiplomacy } from './saga';
import { tickNavy, CUTTER_SIGHT, type Ship, type Launch } from './navy';
import { clearRay, wallMap, leaveTower, startDuty, finishDuty } from './field-duty';
import { tickRaids } from './raiding';
import { tickFealty, payTribute, releaseVassal, checkConquest, swearFealty } from './fealty';
import { SHOTS, foot } from './readiness';
import { SUPPLY, RIVALS, FEALTY, CADENCE } from './data';
import { fatigue, fightingPower, wear } from './readiness';
import { sightOwners } from './field-sight';
import { duel } from './duel';
import { GENERAL, generals, wound, meleeLane, setOrder, tickGenerals, type General } from './generals';
import { harborSite } from './waterways';
import { genMap, mulberry } from './mapgen';
import { practicalStudy, PRACTICE_BONUS } from './studies';
import { N8, advanceLand, canStep, landPath, walkable } from './terrain';
export { marchFactor, terrainSpeed } from './terrain';

export interface Building { launch?: Launch; id: number; type: BType; owner: number; x: number; y: number; hp: number; maxHp: number; prog: number; stage: number; swing?: Attack; shot?: number /* when a keep or tower last shot (drawn as arrows) */; hurtAt?: number /* last struck */; supp?: number /* a keep or tower whose wall-walk a volley has just swept shoots half as hard until then */; dmgBy?: Record<number, number> /* damage taken from each realm since it was last whole: who gets the credit */;
  garrison?: Company;
  loot?: number /* seconds an enemy has been looting here */; seized?: number /* work is stopped until this time */; looted?: number /* when it was last carried off */;
  // economy, all optional so older saves load: upgrade tier (1 if absent) and upgrade progress (0..1 while upgrading); plague (time fallen sick, or -1 once recovered); a cathedral whose masons rest
  gateAt?: number /* a keep: when the first blow fell on it whole */; tier?: number; up?: number; upTo?: number; sick?: number; rest?: boolean; evAt?: number; evLast?: string; /* a cathedral: when its next site decision comes, and the last one */ }
// Orders. move: go there even under fire. amove: go there, fighting anything hostile on the way. attack: a chosen company
// (tt 'c') or outlaw lair (tt 'camp'), by id. patrol: walk between (tx,ty) and (px,py). guard: stand by a friendly building (id).
export interface Order { rescue?:true; trip?: Itinerary; meeting?: true; heading?:number; kind: 'hold' | 'scout' | 'raid' | 'assault' | 'recall' | 'move' | 'amove' | 'attack' | 'patrol' | 'guard'; tx: number; ty: number; k: number; id?: number; tt?: 'c' | 'camp' | 'general'; px?: number; py?: number; leg?: number; regroupUntil?: number; }
// Outlaw lairs: bandit camps send raids at every realm; ruins hold loot guarded by brigands. They belong to no realm (owner -1).
export interface CombatEvent { id?: number; by?: number; source?: number; byGeneral?: true; t: number; k: 'flank' | 'route' | 'rally' | 'wall' | 'volley' | 'charge' | 'pots' | 'kill' | 'shock'; o: number; ty: UType; x: number; y: number }
export interface Camp { stolen?: Supplies; id: number; kind: 'camp' | 'ruin'; x: number; y: number; hp: number; maxHp: number; next: number; gar: number; dmgBy?: Record<number, number>; }
export interface Company { returnedFrom?:number; stolen?: Supplies; id: number; owner: number; type: UType; x: number; y: number; hp: number; maxHp: number; order: Order; path: number[]; repath: number; fight: number;
  origin?:string; honors?:Honors;
  xp?:number; fatigue?:number; ammo?:number; billet?:number; camped?:true;
  reload?:number /* seconds a trebuchet has spent reloading where it stands */; supply?:number /* the engine this rival company came back to help reload */; party?:number /* out with a raid party until this time */;
  swing?: Attack; cohesion?: number; supported?: boolean; braceAt?: number;
  // all optional, so older saves load: stance (0 aggressive, 1 defensive, 2 hold fire), current target, the order to resume after healing, who struck last and when, outlaw bookkeeping
  stance?: number; tgt?: number; resume?: Order; hitBy?: number; hitAt?: number; stuck?: number; camp?: number; pill?: number; tut?: boolean; awaitingOrder?: boolean;
  // a group order marches at its slowest member's pace; an assault that waits for its trebuchets marks when it last waited; a probe band names who paid it
  pace?: number; form?: number; paid?: number; rest?: number /* battered, healing at a field rally before resuming its order */;
  // tactics (see the section of that name): nerve 0..100, when it broke and ran, when it was last flanked and by whom it was struck before; its ability: ready at, active until, a volley in the air, the charge that already struck
  mor?: number; route?: number; flank?: number; prevAtk?: { id: number; a: number; t: number }; ab?: number; abOn?: number; abT?: { x: number; y: number; t: number }; chgHit?: number; cmdAt?: number /* when it was last given a hand order */; pathTo?: number /* the tile its path was last sought to */; autoUsed?: number /* the ability use Auto skills made (others were by hand) */; seen?: number; fortHit?: number /* last struck by a keep or tower */; then?: Order /* the order a charge interrupted: taken up again once its target is down */ /* rivals: since when foes have been near (their abilities wait a moment) */;
  proj?: number /* sent to a mid-game project (src/sim/projects.ts): the rulers' own orders leave it be */; }
export interface Rates { net: Record<ResKey, number>; learning: number; popCap: number; need: number; staff: number; loyTarget: number; foodCap: number; capCompanies: number; frontierFarm?: boolean; parts: Record<string, [string, number][]>; idle?: number; labour?: number; endow?: number; }
export interface Kingdom {
  banners?: Banners;
  id: number; name: string; ruler: string; color: string; personality: Personality; human: boolean; alive: boolean;
  trait?: RulerId; freeLevy?: number; bowsAt?: number; // replay: a rival's ruler; Rowan Vale's muster (age + 1 when last used); Greyhaven's last hired crossbows
  res: Record<ResKey, number>; pop: number; popAcc: number; loyalty: number; tax: number; era: number;
  techs: string[]; researching: string | null; rprog: number; keepId: number; hx: number; hy: number;
  weariness: number; loyBuff: number; famineUntil: number; plagueUntil: number; nextCalamity: number; calamity: string; calWarned: boolean;
  revoltT: number; starving: boolean; training: { type: UType; t: number }[]; rates: Rates;
  ai: { pactAt?: number; next: number; aim: string; target: number; lastPeaceAsk: number; demand: number; paid?: number; fallUntil?: number; warOn?: number; rest?: number /* until when a realm that stormed a keep opens no new war on a rival (SNOW) */; waveGo?: { t: number; k: number; ids?: number[] } /* the companies that marched, optional for older saves */; campAt?: number; push?: number /* when its final push was declared */; pushAsk?: number /* the realm its envoy is waiting on */; pushWhen?: number /* the war comes no sooner than this */; pushWhy?: string; pushPaid?: boolean /* the human paid the host off (once) */; muster?: { x: number; y: number; t: number; k: number; go?: number };
    // diplomacy memory, all optional so older saves load: when the last tribute was paid; a marriage with the human house;
    // a league forming against a leader (who, since when); envoys sent to each realm and the war situation they saw; peace sold
    paidAt?: number; wed?: number; wary?: { k: number; at: number }; askAt?: Record<number, number>; askKey?: Record<number, string>; sold?: number;
    reports?: Record<number, { at: number; power: number }>;
    knownCamps?: number[];
    gifts?: number[]; stalled?: number; stallAt?: number; bribedAt?: number; sabAt?: number;
    schools?: [number, number]; lostSeen?: number; razedAt?: number;
    marchedAt?: number; // last announced march against the human, even if the attack was quickly repelled
  };
  best?: { stage: number; learn: number; flower: number }; // the furthest this realm ever got on each road (a razed cathedral keeps its record), for the end screen
  alarm?: { x: number; y: number; t: number }; rally?: { x: number; y: number };
  vassalOf?: number; swornAt?: number; revoltAt?: number /* a vassal's rising, announced */; fealtyAt?: number /* no oath is offered before this */; raidNext?: number /* when its next raid party rides */;
  edict: string; edictAt: number; levied: boolean; armyLostAt?: number /* when most of its army fell */; lossT?: number[]; autoAb?: boolean; // Auto skills for the player's companies (unset: on below King)
  stats: { camps?: number; towersAtFall?: number; built: number; razed: number; lost: number; kills: number; losses: number; keeps?: number; felled?: number; ups?: number; trades?: number; feasts?: number; proj?: number };
  warn: Record<string, number>;
  arms?: Record<string, number>; waveAt?: number; waveN?: number; waveSiege?: number; waveWarn?: number; waveWarnT?: number; // armoury tiers bought (see ARMS in data.ts); a rival's next wave against the human realm
  // the late-game economy (all optional, so older saves load): market price pressure per good (lots, + bought / − sold); when the last feast was held;
  // the road this ruler has committed to (its perk) and the loyalty lost by changing it; The Flowering's works (−1 reached, 0/1 the choice made);
  // what the cathedral's masons are short of; the food a winter warning asked for; plague deaths owed
  mkt?: Partial<Record<ResKey, number>>; feastAt?: number; tribRate?: number; plagueDead?: number; plagueCap?: number; tributary?: number; bribes?: number[] /* when its gold bought a garrison */; sellAbove?: number; civic?: Record<string, number>; ruins?: { type: BType; x: number; y: number }[]; plagues?: number; levyAt?: number; swordsAt?: number; road?: string; unrest?: number; works?: number[]; cathShort?: string; cathPace?: number; calFood?: number; plagueAcc?: number;
  buyStone?: boolean; buyAt?: number; endow?: boolean; siegeAt?: number; // idle gold: masons who buy stone, endowed scholars, hired trebuchet crews
  aidUntil?: number; rallyUntil?: number; rebuildUntil?: number; peakB?: number; grudge?: number; debt?: number; debtAt?: number; siteMul?: number; siteUntil?: number; siteWatch?: boolean; // after a razing: aid, a loyalty floor, no demands; the cathedral site's decisions
  rq?: string[]; chosen?: boolean; idleAt?: number; autoStudy?: string; // studies queued after the current one; since when the scholars have been idle; a study the scholars took up on their own
  // all optional (older saves load). kept: progress of studies set aside; spare: learning past the last study's price; actFrom/actAt: The Flowering's first act that can close, and when one closed
  kept?: Record<string, number>; spare?: number; actFrom?: number; actAt?: number;
  boons?: string[]; boonAt?: number; freeB?: Partial<Record<BType, number>>; freeSpec?: number; specAt?: number; rushUntil?: number; feastLog?: number[]; arrears?: number; unfed?: boolean;
}
/** A road's mid-game project on the map (src/sim/projects.ts): a lost manuscript to recover, the marble hill or a border hold to take and keep. owner: who has it (-1 none); cap/capBy: a capture under way. */
export interface Project { id: number; kind: 'manuscript' | 'marble' | 'hold'; x: number; y: number; name: string; owner: number; cap?: number; capBy?: number; cont?: number; seen?: number; warnAt?: number; }
export interface GameEvent { id: string; until: number; data: any; }
/** A story card that will come back at `at`. */
export interface Later { id: string; at: number; data: any; }
export type Layout = 'classic' | 'straits';
export interface State {
  reignKey?: string;
  standards?: import('./standards').Roll;
  swornDeeds?:import('./standards').OathTimes;
  priorDeeds?:import('./standards').OathTimes;
  standardTrial?: import('./standards').Trial;
  content?: number; // Stamped on checkpoints: the newest content the writing build knew (data.ts CONTENT).
  decree?: Decree; // the weekly decree this reign is played under
  daily?: { key: string; first: boolean }; // the Daily Realm; only the first try is scored
  later?: Later[];
  dominion?: Dominion;
  multiplayer?: boolean; // Charted terrain, allied sight and no solo campaign hooks.
  teams?: boolean; // Fixed multiplayer pairs. Seats 0 and 1 fight seats 2 and 3.
  coop?: boolean; // Human realms form one team and computer realms the other.
  layout?: Layout;
  ships?: Ship[];
  generals?: General[];
  founding?: Partial<Record<BType, number>>; // First paid worksites. Keep their ids after demolition.
  snowMode?: 'snow'|'dry';
  v: number; seed: number; rng: number; tick: number; time: number; w: number; h: number; size: MapSize;
  terrain: number[]; bAt: number[]; buildings: Building[]; companies: Company[]; kingdoms: Kingdom[];
  war: number[][]; pact: number[][]; rel: number[][]; warSince: number[][]; truce: number[][];
  explored: number[]; log: { t: number; text: string; kind: string }[]; omittedEvents?: number;
  toasts: { n: number; t: number; text: string; kind: string; x?: number; y?: number; pic?: string; title?: string; reward?: string; go?: { a: string; label: string } }[]; toastN: number;
  event: GameEvent | null; nextEventAt: number;
  over: null | { winner: number; type: string; time: number; why: string };
  difficulty: number; nextId: number; tutorial: boolean; headless: boolean; graceUntil: number;
  sackedVillages?: { x:number; y:number; name:string; t:number }[];
  rubble: { x: number; y: number; t: number }[]; tut: number; lastEvent: string; pace: number; limit: number; amb: { id: string; target: number; until?: number } | null; ambAt: number; evUsed?: string[]; evStat?: Record<string, { n: number; t: number }>; gateAll?: boolean /* the siege bench: every keep has a gate phase */; ambLast: string; ambDone: number;
  camps?: Camp[]; campAt?: number; proj?: Project[]; projAt?: number; // the roads' mid-game projects (optional: older saves load)
  cev?: CombatEvent[]; // recent tactical events for the HUD (human games only): flanks, routs, abilities, losses
  bid?: { ids: string[]; at: number; until: number; rival: number; tier: number } | null; bids?: number; bidNext?: number; // royal contracts on offer (src/sim/missions.ts)
  quest?: { id: string; start: number; until: number; base: number; n: number; rival?: number; tier?: number } | null; questAt?: number; questHold?: number; questI?: number; questDone?: number; /* round 13: the royal commission now running, when the next may start, which one is next, how many were met */ bounty?: { camp: number; until: number; gold: number } | null; bountyAt?: number; probeAt?: number; // things to fight without a war (human realm only)
  // diplomacy and exploration (optional, so older saves load): rival courts the human has met; why each rival feels as it does
  // about the human ([reason, change, time]); places worth finding in the fog; leagues bought off; Squire's guaranteed pressure
  met?: number[]; relLog?: Record<number, [string, number, number][]>; sites?: Site[]; coalPaid?: number; leagueAt?: number;
  eta?: Record<string, [number, number]>; // smoothed time-to-victory per realm and road: [average seconds, typical error]
  sq?: { trib?: number; raid?: number; cath?: number; plan?: { k: number; at: number; b: number } };
  probe?: { by: number; target: number; n: number; marchAt: number }; // a hired raid announced by the scouts
  containAt?: Record<number, number>; /* when a league against each AI leader was last announced to the human */
}
/** Things in the fog worth the trip: a free village (trade, recruit or sack), an abandoned abbey (its books finish a study),
 *  a shrine with a relic (loyalty and gold), a cache (stone, iron, timber or gold). Claimed by walking a company onto it. */
export interface Site { id: number; sk: 'village' | 'abbey' | 'shrine' | 'cache'; x: number; y: number; name: string; res?: ResKey; amt?: number; friend?: number; seen?: number; asked?: number; next?: number; }

// ---------- utilities ----------
/** The house whose signature applies to this realm: the human's, in single player. No charter means Rowan Vale. */
export const houseOf = (s: State, k: number) => k === 0 && !s.multiplayer && !s.headless && s.kingdoms[0]?.human ? s.dominion?.house ?? 'vale' : undefined;
export const unitName = (s: State, t: UType) => t === 'militia' && houseOf(s, 0) === 'anvil' ? 'Shieldbearers' : t === 'militia' && houseOf(s, 0) === 'archive' ? 'Wardens' : U[t].name;
export function rnd(s: State) { s.rng = (s.rng + 0x6d2b79f5) >>> 0; let t = s.rng; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const cache = new WeakMap<State, Map<number, Building>>();
export function bmap(s: State) { let m = cache.get(s); if (!m || m.size !== s.buildings.length) { m = new Map(); for (const b of s.buildings) m.set(b.id, b); cache.set(s, m); } return m; }
export const getB = (s: State, id: number) => bmap(s).get(id);
export const bAtXY = (s: State, x: number, y: number) => (x < 0 || y < 0 || x >= s.w || y >= s.h) ? undefined : (s.bAt[y * s.w + x] ? getB(s, s.bAt[y * s.w + x]) : undefined);
export const isDone = (b: Building) => b.type === 'cathedral' ? b.stage >= 1 : b.prog >= 1;
export const has = (k: Kingdom, t: string) => k.techs.includes(t);
export const fmtTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** Are these two owners enemies? Outlaws (owner -1) are hostile to every realm; realms only when at war. */
export const hostile = (s: State, a: number, b: number) => a !== b && (a < 0 || b < 0 || !!s.war[a][b]);
export function toast(s: State, k: number, text: string, kind = 'info', x?: number, y?: number, pic?: string, title?: string, go?: { a: string; label: string }, reward?: string) {
  if (s.multiplayer || s.headless || k !== 0) return;
  s.toasts.push({ n: ++s.toastN, t: s.time, text, kind, x, y, pic, title, go, reward }); if (s.toasts.length > 40) s.toasts.shift();
}
// Solo history is part of the save format. A match can keep a much longer
// timeline locally without sending the history over the wire.
export const MATCH_EVENTS=4096;
export function chronicle(s: State, text: string, kind = 'note') {
  s.log.push({t:s.time,text,kind});
  if(s.log.length>(s.multiplayer?MATCH_EVENTS:400)){
    s.log.splice(1,1); // Keep the opening objective.
    if(s.multiplayer)s.omittedEvents=(s.omittedEvents??0)+1;
  }
}
function throttled(s: State, k: Kingdom, key: string, gap: number) { if ((k.warn[key] ?? -1e9) + gap > s.time) return false; k.warn[key] = s.time; return true; }
export const countOf = (s: State, k: number, type: BType, doneOnly = false) => { let n = 0; for (const b of s.buildings) if (b.owner === k && b.type === type && (!doneOnly || isDone(b))) n++; return n; };
export const canAfford = (k: Kingdom, c: Cost) => RES.every(r => k.res[r] >= (c[r] ?? 0) - 1e-6);
const pay = (k: Kingdom, c: Cost) => { for (const r of RES) k.res[r] -= c[r] ?? 0; };
export const unlockedB = (k: Kingdom, t: BType) => k.era >= B[t].era && (!B[t].tech || has(k, B[t].tech!));
export const unlockedU = (k: Kingdom, t: UType) => !U[t].tech || has(k, U[t].tech!);
function buildBill(s: State, k: Kingdom, type: BType, n: number): Cost {
  let mul = type === 'cathedral' ? s.pace : type === 'wall' ? 1 + 0.03 * n : 1 + 0.15 * n;
  if ((type === 'wall' || type === 'tower') && hasBoon(k, 'castles')) mul *= BOON_FX.wall;
  if (type === 'university' && k.road === 'learning') mul *= ROAD_PERK.book.uni; // the Road of the Book
  const base = type === 'cathedral' && !econCfg.legacy ? CATHEDRAL.site : B[type].cost; // the cathedral's placement is only its site fee: the stages are paid as the masons work
  const c: Cost = {}; for (const r of RES) if (base[r]) c[r] = Math.round(base[r]! * mul / 5) * 5;
  return c;
}
export function costOfB(s: State, k: Kingdom, type: BType): Cost {
  if (k.freeB?.[type]) return {}; // sworn to you by a boon
  const c = buildBill(s,k,type,countOf(s,k.id,type));
  if (type !== 'lumber' || !woodless(s,k) || !c.timber || k.res.timber >= c.timber) return c;
  // Only substitute the missing timber. Preserve the quote even when short on gold.
  return substituteMaterials(k,c);
}
/** Without a lumber camp after the Dark Age the remaining timber can be bought with stone or gold. */
export const woodless = (s: State, k: Kingdom) => !econCfg.legacy && k.era >= 1 && countOf(s, k.id, 'lumber') === 0;
export function costOfU(k: Kingdom, type: UType): Cost {
  const c: Cost = {}; let mul = (has(k, 'levy_law') ? 0.75 : 1) * (k.road === 'conquest' ? ROAD_PERK.sword.unit : 1); // the Road of the Sword
  mul *= rulerOf(k)?.cost ?? 1;
  for (const r of RES) if (U[type].cost[r]) c[r] = Math.round(U[type].cost[r]! * mul / 5) * 5;
  kitDiscount(k,type,c);
  return c;
}
export const techCost = (s: State, id: string) => Math.round(TECH[id].cost * (TECH[id].era === 0 ? 1 : s.pace) / 5) * 5;
export const atkMul = (k: Kingdom) => (has(k, 'crusading_zeal') ? 1.2 : 1) * (k.edict === 'war' ? 1.2 : k.edict === 'scholars' ? 0.8 : 1);
export function setEdict(s: State, k: Kingdom, id: string) { if (!EDICTS[id] || id === k.edict || s.time < k.edictAt) return false; k.edict = id; k.edictAt = s.time + 120; k.rates = computeRates(s, k); return true; }
export function strength(s: State, k: number, seen?: (c: Company) => boolean) {
  let v = 0;
  for (const c of armyRoster(s, k)) if (!seen || seen(c))
    v += c.hp * U[c.type].atk / 100 + (c.type === 'siege' ? 4 : 0);
  return v;
}
// ---- the armoury: tiers bought, and what they do
export const armsTier = (k: Kingdom | null, id: string) => (k && k.arms ? k.arms[id] ?? 0 : 0);
const RANGED = (t: UType) => t === 'archers' || t === 'siege' || t === 'brigands';
/** Attack multiplier from the armoury for a company of this type. */
export const armsAtk = (k: Kingdom | null, t: UType) => 1 + ARMS[RANGED(t) ? 'bows' : 'blades'].per * armsTier(k, RANGED(t) ? 'bows' : 'blades');
/** Share of company damage that still lands on this realm's companies after its mail. */
export const armsMail = (k: Kingdom | null) => 1 - ARMS.mail.per * armsTier(k, 'mail');
export function armsCost(k: Kingdom, id: string): Cost | null { const d = ARMS[id], t = armsTier(k, id); return t >= d.tiers.length ? null : d.tiers[t]; }
/** '' if this tier can be bought now, otherwise why not. */
export function armsWhy(k: Kingdom, id: string): string { const d = ARMS[id], t = armsTier(k, id), c = armsCost(k, id); if (!c) return 'Fully upgraded'; if (k.era < d.era + t) return `Needs the ${ERA_NAMES[d.era + t]}`; if (!canAfford(k, c)) return 'Not enough resources'; return ''; }
export function buyArms(s: State, k: Kingdom, id: string): string { const why = armsWhy(k, id); if (why) return why; const c = armsCost(k, id)!; pay(k, c); (k.arms ??= {})[id] = armsTier(k, id) + 1; if (k.human) chronicle(s, `Your armourers finished ${ARMS[id].name.toLowerCase()} (tier ${k.arms[id]}).`, 'note'); return ''; }
/** How hard one company hits another, per second, all multipliers in (counters, vigour, studies, edicts, armoury, mail, the pace of fights). */
export function dps(s: State, c: Company, foe: Company) {
  const k = c.owner >= 0 ? s.kingdoms[c.owner] : null, fk = foe.owner >= 0 ? s.kingdoms[foe.owner] : null; const drill = k && c.type === 'militia' && has(k, 'militia_drill') ? 1.25 : 1;
  return U[c.type].atk * (c.tut ? OUTLAW.tutorial.atk / U[c.type].atk : 1) * COUNTER[c.type][foe.type] * vigor(c) * strengthFactor(c) * (k ? atkMul(k) * armsAtk(k, c.type) : 1) * drill * armsMail(fk) * COMBAT.dmg * (onHillRanged(s, c) ? TACT.hillDmg : 1);
}
/** Two sides of a fight weighed honestly: each side's damage against the other's actual mix times its staying power (Lanchester's square law),
 *  plus keep and tower fire for the side that owns them. Returns the share that favours side A (0..1), and each side's weight. */
export function weigh(s: State, A: Company[], Bs: Company[], fortA = 0, fortB = 0): { a: number; b: number; share: number } {
  const side = (X: Company[], Y: Company[], fort: number) => { let hp = 0, d = 0; const yhp = Y.reduce((t, e) => t + e.hp, 0) || 1;
    for (const c of X) { hp += c.hp; if (c.type === 'siege') continue; for (const e of Y) d += dps(s, c, e) * e.hp / yhp * (U[c.type].range > 1.5 && U[e.type].range < 1.5 ? 1.4 : 1); } /* bowmen shoot first and give ground: worth more against foot than their blows alone */ return Math.sqrt(Math.max(0, (d + fort) * (hp + fort * 40))); };
  const a = side(A, Bs, fortA), b = side(Bs, A, fortB); return { a, b, share: a + b > 0 ? a / (a + b) : 0.5 };
}
/** Damage per second a realm's keep and towers put out (for honest comparisons). */
export function fortFire(s: State, k: number, near?: { x: number; y: number; r: number }) { const kk = s.kingdoms[k]; let v = 0; for (const b of s.buildings) if (b.owner === k && (b.type === 'keep' || b.type === 'tower') && isDone(b) && (!near || Math.hypot(b.x + 0.5 - near.x, b.y + 0.5 - near.y) < near.r)) v += (b.type === 'keep' ? 6 : 4) * fireMul(kk); return v; }
/** A forecast of an assault on a realm's keep by these companies, before they are sent. How long the keep stands against the engines
 *  set against how long the attackers last under its fire and its garrison. ratio >= 1.5 likely, 0.85-1.5 close, under 0.85 likely to fail.
 *  Round 7: `what` asks "and if": towers broken first, Siege works built, engines or escort added, the home garrison beaten. The result's `plan` is the steps, in order,
 *  that would lift the ratio to at least close, each one possible for this realm now (more companies only within the army limit), with the ratio after each.
 *  more: trebuchets that would make it likely (0 if the army limit leaves no room); towers: towers near the keep; away/third: the army abroad and a third host at the walls. */
export interface Odds { ratio: number; more: number; towers: number; away: number; third: string; plan: { step: string; ratio: number; act?: 'towers' | 'works' | 'garrison' | 'research' | 'engines' | 'road'; w?: { towers?: number; works?: number; garrison?: boolean; engines?: number; escort?: number } }[]; free: number; loads?: number /* reloads the engines need before the keep falls */; escorted?: boolean }
export function assaultOdds(s: State, cs: Company[], tkId: number, what?: { towers?: number; works?: number; garrison?: boolean; engines?: number; escort?: number }): Odds {
  const tk = s.kingdoms[tkId], kb = tk ? getB(s, tk.keepId) : undefined; if (!kb || !cs.length) return { ratio: 0, more: 0, towers: 0, away: 0, third: '', plan: [], free: 0, loads: 0 };
  const k = cs[0].owner >= 0 ? s.kingdoms[cs[0].owner] : null, am = k ? atkMul(k) : 1, era = k && k.era >= 3 ? 1.25 : 1;
  const works = k ? 1 + 0.15 * Math.min(2, projOf(s, k.id, 'hold')) + SIEGE.works * (what?.works ?? k.civic?.siege ?? 0) : 1;
  const engine = U.siege.bld * am * era * works * 1.08 * COMBAT.siegePace, other = (c: { type: UType }) => U[c.type].bld * am * works * FORT_MUL * 0.5 * COMBAT.siegePace; // engines with fire pots part of the time; others spend half their time fighting
  const at = { x: kb.x + 0.5, y: kb.y + 0.5, r: 4.6 };
  const towers = s.buildings.filter(b => b.owner === tkId && b.type === 'tower' && isDone(b) && Math.hypot(b.x + 0.5 - at.x, b.y + 0.5 - at.y) < 4.6).length;
  const nE0 = cs.filter(c => c.type === 'siege').length; let hit = 0, hp = 0, engines = 0, shots = 0; for (const c of cs) { const h = c.type === 'siege' ? engine * vigor(c) : other(c); hit += h; hp += c.hp; if (c.type === 'siege') { engines += h; shots += c.ammo ?? SHOTS; } }
  const addE = what?.engines ?? 0, addX = what?.escort ?? 0; engines += engine * addE; shots += SHOTS * addE; hit += engine * addE + other({ type: 'knights' }) * addX; hp += U.siege.hp * addE + U.knights.hp * addX;
  let fire = fortFire(s, tkId, at) * armsMail(k); if (what?.towers !== undefined && what.towers < towers) fire -= 4 * fireMul(tk) * armsMail(k) * (towers - what.towers); fire = Math.max(0, fire);
  let def = 0, defHp = 0;
  // the owner's army counts wherever it is, if it can be home before the keep falls: the march there plus the time the engines need
  // shot runs out: with spearmen or archers along the engines reload where they stand, else they walk home and back for every load
  const escorted = cs.some(foot) || addX > 0, depot = Math.min(...s.buildings.filter(b => b.owner === cs[0].owner && (b.type === 'keep' || b.type === 'barracks') && isDone(b)).map(b => Math.hypot(b.x + 0.5 - at.x, b.y + 0.5 - at.y)), 60);
  const gap = escorted ? SUPPLY.reload : 2 * depot / U.siege.speed, cycle = CADENCE.siege.cycle * DT;
  let breakT = 0, loads = 0; { let rem = kb.hp, load = nE0 + addE ? shots / (nE0 + addE) * cycle : 1e9;
    while (rem > hit * load && loads < 6) { rem = Math.max(0, rem - hit * load - (hit - engines) * gap); breakT += load + gap; load = SHOTS * cycle; loads++; }
    breakT += rem / Math.max(0.1, rem > hit * load ? hit - engines : hit); }
  const marchT = Math.max(...cs.map(c => Math.hypot(c.x - at.x, c.y - at.y) / U[c.type].speed)); let away = 0, awayHp = 0;
  for (const c of s.companies) if (c.owner === tkId && c.type !== 'siege') { const d = Math.hypot(c.x - at.x, c.y - at.y), eta = d < 7 ? 0 : (d - 5) / U[c.type].speed;
    if (what?.garrison === false && d < 7) continue; // the home garrison beaten first
    if (eta > marchT + breakT) continue; def += U[c.type].atk * COMBAT.dmg * COMBAT.siegePace * vigor(c) * (eta > marchT ? 0.6 : 1); defHp += c.hp; if (eta > 0) { awayHp += c.hp; away = Math.max(away, eta); } }
  if (awayHp < 150) away = 0; else away = Math.round(Math.max(0, away - marchT) / 5) * 5; // seconds after your arrival that their field army is back
  // a third realm's host already at the walls: if it is at war with you it fights you too; either way you are told whose and how many
  const me = cs[0].owner, third: string[] = []; for (const o of s.kingdoms) { if (!o.alive || o.id === tkId || o.id === me) continue; const there = s.companies.filter(c => c.owner === o.id && Math.hypot(c.x - at.x, c.y - at.y) < 6.5); if (!there.length) continue;
    if (hostile(s, me, o.id)) for (const c of there) { def += U[c.type].atk * COMBAT.dmg * COMBAT.siegePace * vigor(c); defHp += c.hp; }
    if (there.length >= 2) third.push(`${o.name}'s host of ${there.length} is at the walls${hostile(s, me, o.id) ? ' and will fight you' : ', racing you for the keep'}`); }
  const levy = kb.hp > kb.maxHp * 0.6 && !tk.levied ? 2 * U.militia.hp : 0; // the levy the keep calls at 60%
  const lastT = (hp * 1.1) / Math.max(1, fire * 1.15 + def + (levy ? 6 : 0)) * (1 + 0.4 * Math.min(1, hp / Math.max(1, defHp + levy) / 3));
  const ratio = lastT / Math.max(0.1, breakT);
  // room in the army limit: what the realm may still raise (the Sword road's barracks lift the limit)
  const free = k ? Math.max(0, (k.rates?.capCompanies ?? 14) - armyRoster(s, k.id).length - k.training.length) : 0;
  let more = 0; if (ratio < 1.5 && !what) for (let m = 1; m <= Math.min(free, 12 - nE0); m++) if (assaultOdds(s, cs, tkId, { engines: m }).ratio >= 1.5) { more = m; break; }
  const plan: Odds['plan'] = [];
  if (ratio < 1.5 && !what && k) {
    const w: { towers?: number; works?: number; garrison?: boolean; engines?: number; escort?: number } = {}; let r = ratio;
    const tryStep = (step: string, mod: () => void, act?: Odds['plan'][0]['act']) => { if (r >= 1.5) return; const keep = { ...w }; mod(); const r2 = assaultOdds(s, cs, tkId, w).ratio; if (r2 > r * 1.06) { plan.push({ step, ratio: r2, act, w: { ...w } }); r = r2; } else { for (const key of Object.keys(w)) delete (w as any)[key]; Object.assign(w, keep); } };
    if (towers) tryStep(`break the ${towers > 1 ? `${towers} towers` : 'tower'} first: trebuchets outrange them`, () => { w.towers = 0; }, 'towers');
    const wk = k.civic?.siege ?? 0; if (k.road === 'conquest' && wk < CIVIC.siege.max) tryStep(`build Siege works at your keep${wk ? ' again' : ''} (+${Math.round(SIEGE.works * 100)}% against keeps each)`, () => { w.works = CIVIC.siege.max; }, 'works');
    const homeN = s.companies.filter(c => c.owner === tkId && c.type !== 'siege' && Math.hypot(c.x - at.x, c.y - at.y) < 7).length; if (homeN >= 2) tryStep(`draw out and beat the ${homeN} companies at their keep first (raid a farm nearby)`, () => { w.garrison = false; }, 'garrison');
    if (!nE0 && !unlockedU(k, 'siege')) plan.push({ step: 'research Siege Engineering in Learn (it follows Iron Working): without trebuchets a keep barely notices an army', ratio: r, act: 'research' });
    let used = 0; for (let m = 1; m <= free && r < 1.5; m++) { const e = Math.min(m, Math.max(0, 5 - nE0)); w.engines = e; w.escort = m - e; const r2 = assaultOdds(s, cs, tkId, w).ratio; if (r2 >= 1.5 || m === free) { if (r2 > r * 1.06) { plan.push({ act: 'engines', step: `bring ${[e ? `${e} more trebuchet${e > 1 ? 's' : ''}` : '', m - e ? `${m - e} more compan${m - e > 1 ? 'ies' : 'y'}` : ''].filter(Boolean).join(' and ')}`, ratio: r2, w: { ...w } }); r = r2; used = m; } else { w.engines = 0; w.escort = 0; } break; } }
    if (!used && r < 1.5 && k.road !== 'conquest' && free === 0) plan.push({ step: 'take the Road of the Sword: its barracks field more companies', ratio: r, act: 'road' });
  }
  return { ratio, more, towers, away, third: third.join('; '), plan, free, loads, escorted };
}
export const fireMul = (k: Kingdom) => (has(k, 'fortification') ? 1.25 : 1) * (has(k, 'gunnery') ? 1.3 : 1) * (1 + ARMS.walls.per * armsTier(k, 'walls')) * COMBAT.fire;
// Orders and combat concern field units only. Include everyone aboard for
// upkeep, recruitment limits, diplomatic strength and army milestones.
export const companiesOf = (s: State, k: number) => s.companies.filter(c => c.owner === k);
export function armyRoster(s: State, k: number) {
  const army = companiesOf(s, k);
  if(!s.multiplayer)for(const b of s.buildings)if(b.owner===k&&b.garrison)army.push(b.garrison);
  for (const v of s.ships ?? []) if (v.owner === k && v.passenger) army.push(v.passenger);
  return army;
}

// ---------- adjacency: the layout puzzle ----------
export function yieldAt(s: State, owner: number, type: BType, x: number, y: number): { v: number; parts: [string, number][] } {
  const cnt = { forest: 0, hill: 0, water: 0, farm: 0, cottage: 0, wall: 0, noisy: 0, holy: 0, market: 0, school: 0, barracks: 0, keep: 0 };
  for (const [dx, dy] of N8) {
    const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= s.w || ny >= s.h) continue;
    const t = s.terrain[ny * s.w + nx]; const nb = bAtXY(s, nx, ny);
    if (t === T.FOREST) cnt.forest++; if (t === T.HILL && !nb) cnt.hill++; if (t === T.WATER || t === T.FORD) cnt.water++;
    if (nb && nb.owner === owner) {
      if (nb.type === 'farm') cnt.farm++; if (nb.type === 'cottage') cnt.cottage++; if (nb.type === 'wall') cnt.wall++;
      if (nb.type === 'mine' || nb.type === 'quarry') cnt.noisy++; if (nb.type === 'barracks') cnt.barracks++;
      if (nb.type === 'monastery' || nb.type === 'cathedral') cnt.holy++; if (nb.type === 'market') cnt.market++;
      if (nb.type === 'monastery' || nb.type === 'university') cnt.school++; if (nb.type === 'keep') cnt.keep++;
    }
  }
  const parts: [string, number][] = []; let v = 0;
  const add = (l: string, n: number) => { if (n) { parts.push([l, n]); v += n; } };
  switch (type) {
    case 'farm': { add('Field', 0.6); if (s.terrain[y * s.w + x] === T.FERTILE) add('Rich soil', 0.3); if (cnt.water) add('Water nearby', 0.12); add('Neighbouring farms', 0.06 * Math.min(2, cnt.farm)); break; }
    case 'lumber': add(`Forest tiles ×${Math.min(5, cnt.forest)}`, 0.2 * Math.min(5, cnt.forest)); break;
    case 'quarry': add('Quarry face', 0.34); add('Hills around', 0.06 * Math.min(3, cnt.hill)); break;
    case 'mine': add('Seam', 0.22); add('Hills around', 0.06 * Math.min(3, cnt.hill)); break;
    case 'market': { add('Stalls', 0.14); add('Cottages around', 0.06 * Math.min(5, cnt.cottage)); if (cnt.wall) add('Walls choke trade', -v * 0.25 * Math.min(3, cnt.wall)); break; }
    case 'monastery': { add('Cloister', 0.3); add('Quiet woods & water', 0.07 * Math.min(3, cnt.forest + cnt.water)); add('Noisy neighbours', -0.1 * Math.min(2, cnt.noisy + cnt.barracks)); v = Math.max(0.08, v); break; }
    case 'university': add('Lecture halls', 0.6); add('Scholars nearby', 0.12 * Math.min(3, cnt.school)); break;
    case 'cottage': { if (cnt.market) add('Market close by', 6); if (cnt.holy || cnt.school) add('Bells & books close by', 6);
      // small reasons that already exist in the Dark Age: the keep's shelter, a well-side, the fields
      if (!econCfg.legacy) { if (cnt.keep) add('Under the keep\'s walls', 3); if (cnt.water) add('Water close by', 2); if (cnt.farm) add('Beside the fields', 2); } if (cnt.noisy) add('Mine or quarry next door', -8); if (cnt.barracks) add('Barracks next door', -4); break; }
  }
  return { v, parts };
}

export function territory(s: State, k: number, x: number, y: number, future?:{x:number;y:number}) {
  let own = !!future && Math.max(Math.abs(future.x-x),Math.abs(future.y-y))<=2;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const b = bAtXY(s, x + dx, y + dy); if (!b) continue; if (b.owner === k) own = true; else return false; }
  return own;
}
export function canPlace(s: State, k: Kingdom, type: BType, x: number, y: number, future?:{x:number;y:number}): string {
  if (x < 0 || y < 0 || x >= s.w || y >= s.h) return 'Off the map';
  if (s.decree === 'nowalls' && (type === 'wall' || type === 'tower')) return 'No walls or towers may be built: this week\'s decree.';
  const i = y * s.w + x; const t = s.terrain[i];
  if (k.human && !s.headless && !s.explored[i]) return 'Unexplored';
  if (s.bAt[i]) return 'Occupied';
  if (s.camps && s.camps.some(c => c.x === x && c.y === y)) return 'Outlaws hold this ground';
  if (s.sites && s.sites.some(c => c.x === x && c.y === y)) return 'Something of note stands here: send a company to it';
  if (s.sites && s.sites.some(c => c.sk === 'village' && Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) <= 1)) return 'The village\'s own fields: leave them be';
  if (type === 'harbor') {
    const issue = harborSite(s, x, y);
    if (issue) return issue;
  } else if (B[type].on === 'hill') { if (t !== T.HILL) return 'Needs a hill'; } else if (t !== T.GRASS && t !== T.FERTILE) return t === T.FOREST ? 'Forest in the way' : t === T.HILL ? 'Too rocky' : 'Water';
  if (!territory(s, k.id, x, y, future)) return 'Outside your lands';
  if (type === 'lumber' && yieldAt(s, k.id, type, x, y).v <= 0) return 'No forest beside it';
  if (B[type].unique && countOf(s, k.id, type)) return 'Only one allowed';
  // a cathedral needs open ground: it cannot shelter under the keep's archers, so it has to be defended in the field
  if (type === 'cathedral' && Math.max(Math.abs(x - k.hx), Math.abs(y - k.hy)) < 4) return 'Too close to the keep; a cathedral needs open ground four tiles away';
  return '';
}
export const FOUNDING_TIMBER = 15;
export const FRONTIER_GOLD_PER_MIN = 3;
const FOUNDING_STONE = 20;
const LOCAL_HOUSING = 2;
const FRONTIER_LEARNING_PER_MIN = 6;
type Founding = 'local' | 'frontier';

// Founding and chapter deliveries fill whole slots, then sell the surplus.
// A founding load brings 5 gold. Other goods use the base market price.
export function rewardDelivery(resource: Exclude<ResKey, 'gold'>, amount: number, room: number) {
  const kept = Math.min(amount, Math.max(0, Math.floor(room + 1e-7)));
  const sold = amount - kept;
  const price = resource === 'timber' ? 5 / FOUNDING_TIMBER : resource === 'stone' ? 5 / FOUNDING_STONE : TRADE.price[resource]!;
  return { kept, sold, gold: Math.round(100 * sold * price) / 100 };
}
function delivery(type: 'lumber'|'quarry', room: number) {
  const resource = type === 'lumber' ? 'timber' : 'stone';
  const amount = type === 'lumber' ? FOUNDING_TIMBER : FOUNDING_STONE;
  const { kept, sold, gold } = rewardDelivery(resource, amount, room);
  const label = [kept && '+'+kept+' '+resource, gold && '+'+gold+' gold'].filter(Boolean).join(' · ');
  return {resource,kept,sold,gold,label};
}

export function foundingLabel(type: BType, district: Founding, s?: State, paid = false): string {
  const local = district === 'local';
  if (type === 'farm') return local ? `+${LOCAL_HOUSING} housing` : '+1 army slot';
  if (type !== 'lumber' && type !== 'quarry') return '';
  if (!local) return type === 'lumber' ? `+${FRONTIER_LEARNING_PER_MIN} learning/min` : `+${FRONTIER_GOLD_PER_MIN} gold/min`;
  const k=s?.kingdoms[0], res=type==='lumber'?'timber':'stone';
  const room=s && k ? storeCap(s,k)-k.res[res]+(paid ? 0 : costOfB(s,k,type)[res] ?? 0) : Infinity;
  return delivery(type,room).label+' once';
}

function district(k: Kingdom, x: number, y: number): Founding {
  return Math.abs(x - k.hx) + Math.abs(y - k.hy) <= 3 ? 'local' : 'frontier';
}

// A preview never reserves a site. Commit only when the player actually
// pays for the first building of that type, even with several crews at work.
export function foundingSite(s: State, type: BType, x: number, y: number): Founding | undefined {
  if (s.multiplayer || !s.opening || s.tutorial || s.headless || !s.kingdoms[0].human || s.founding?.[type] !== undefined) return;
  if (type === 'farm' || type === 'lumber' || type === 'quarry') return district(s.kingdoms[0], x, y);
}
export function foundingBenefit(s: State, b: Building): Founding | undefined {
  if (b.owner !== 0 || s.founding?.[b.type] !== b.id || s.bAt[b.y * s.w + b.x] !== b.id) return;
  return district(s.kingdoms[0], b.x, b.y);
}

function finishConstruction(s: State, b: Building) {
  b.prog = 1;
  const k = s.kingdoms[b.owner];
  const benefit = foundingBenefit(s, b);
  if (benefit) {
    let reward = foundingLabel(b.type, benefit);
    if (benefit === 'local' && (b.type === 'lumber' || b.type === 'quarry')) {
      const res = b.type === 'lumber' ? 'timber' : 'stone';
      const lot = delivery(b.type,storeCap(s,k)-k.res[res]);
      k.res[res] += lot.kept;
      k.res.gold += lot.gold;
      if (!lot.kept) reward = 'No room. Sold for 5 gold';
      else if (lot.sold) reward = lot.label+' (sold '+lot.sold+' surplus '+res+')';
    }
    const where = benefit === 'local' ? 'near the keep' : 'farther out';
    const note = benefit === 'local' ? ' Needs one fewer worker.' : '';
    toast(s, 0, `${B[b.type].name} ${where} · ${reward}.${note}`, 'good', b.x, b.y);
  }
  k.rates = computeRates(s, k);
}

// Reusing a plot permanently retires its old rebuild offer, even when the
// new builder is a rival. A refused placement must leave the offer intact.
function retireRuins(s: State, x: number, y: number) {
  if (s.sackedVillages?.length)
    s.sackedVillages = s.sackedVillages.filter(r => r.x !== x || r.y !== y);
  for (const k of s.kingdoms) if (k.ruins?.length)
    k.ruins = k.ruins.filter(r => r.x !== x || r.y !== y);
}
export function placeBuilding(s: State, k: Kingdom, type: BType, x: number, y: number, free = false): Building | null {
  if (!free) { if (!unlockedB(k, type) || canPlace(s, k, type, x, y)) return null; const c = costOfB(s, k, type); if (!canAfford(k, c)) return null; pay(k, c); if (k.freeB?.[type]) k.freeB[type]!--; }
  retireRuins(s, x, y);
  // All courts begin with the same defences. A stronger keep takes research.
  const hpMul = (type === 'keep' || type === 'wall' || type === 'tower') && has(k, 'fortification') ? 1.6 : 1;
  const fort = type === 'keep' || type === 'tower' ? rulerOf(k)?.fort ?? 1 : 1;
  const b: Building = { id: s.nextId++, type, owner: k.id, x, y, hp: B[type].hp * hpMul * fort, maxHp: B[type].hp * hpMul * fort, prog: free ? 1 : 0, stage: 0 };
  if (!free && k.id === 0 && foundingSite(s, type, x, y)) (s.founding ??= {})[type] = b.id;
  s.buildings.push(b); s.bAt[y * s.w + x] = b.id; cache.delete(s); k.stats.built++;
  if (type === 'cathedral') { chronicle(s, `${k.name} laid the first stone of a Great Cathedral.`, 'wonder'); if (!k.human) toast(s, 0, `${k.name} has begun a Great Cathedral!`, 'warn', x, y);
    else if (!econCfg.legacy) toast(s, k.id, `The site is laid. ${CATH_RULES} The masons draw supplies as they build each stage.`, 'info', x, y, undefined, 'The cathedral\'s stages'); if (k.human) { k.loyBuff += CATH_START.loy; toast(s, k.id, `The first stone of the Great Cathedral is laid. The whole valley comes to watch: +${CATH_START.loy} loyalty for a while. Five stages lie ahead, and every rival court will count the days.`, 'good', x, y, 'ev_masons', 'The first stone'); } }
  return b;
}
export function demolish(s: State, b: Building) { if (b.type !== 'keep') removeBuilding(s, b, true); }
function removeBuilding(s: State, b: Building, own = false) {
  const i = s.buildings.indexOf(b); if (i < 0) return;
  if(b.garrison)leaveTower(s,b,!own);
  retireRuins(s, b.x, b.y); // older saves can still list ruins beneath a building
  if (!own && b.type !== 'keep' && b.type !== 'cathedral' && b.type !== 'wall' && (isDone(b) || b.prog > 0)) { const k = s.kingdoms[b.owner]; if (k && k.alive) { const r = (k.ruins ??= []); r.push({ type: b.type, x: b.x, y: b.y }); if (r.length > 40) r.shift(); } } /* burned, not pulled down: it can be rebuilt in one go */ s.buildings.splice(i, 1); s.bAt[b.y * s.w + b.x] = 0; cache.delete(s);
  // A player can issue several orders in the same paused tick. Revoke
  // housing, storage and training slots before accepting the next one.
  const owner = s.kingdoms[b.owner];
  if (owner?.alive && (isDone(b) || s.founding?.[b.type] === b.id)) {
    const stored = isDone(b) && (b.type === 'granary' || !!tierDef(b)?.extra?.foodCap), larder = owner.rates.foodCap, yard = storeCap(s, owner);
    owner.rates = computeRates(s, owner);
    if (stored) { // what a lost store held goes with it
      if (owner.rates.foodCap < larder) owner.res.food = Math.min(owner.res.food, owner.rates.foodCap);
      if (b.type === 'granary') for (const g of ['timber', 'stone', 'iron'] as ResKey[]) owner.res[g] = Math.min(owner.res[g], Math.max(storeCap(s, owner), owner.res[g] - (yard + STORE.perGranary - storeCap(s, owner))));
    }
  }
  s.rubble.push({ x: b.x, y: b.y, t: s.time }); if (s.rubble.length > 30) s.rubble.shift();
}

// ---------- the late-game economy: building upgrades, the market exchange, feasts, the cathedral's stages, The Flowering's works, road perks ----------
const tierOf = (b: { tier?: number }) => b.tier ?? 1;
/** The tier a building stands at (undefined for buildings that have no tiers). */
export const tierDef = (b: { type: BType; tier?: number }): TierDef | undefined => TIERS[b.type]?.[tierOf(b) - 1];
// A local founder shares one hand with the keep, even after specialisation.
function workCrew(b: Building, benefit: Founding | undefined) {
  const required = tierDef(b)?.workers ?? B[b.type].workers;
  return Math.max(0, required - (benefit === 'local' ? 1 : 0));
}
export function siteWorkers(s: State, b: Building) {
  return workCrew(b, foundingBenefit(s, b));
}
const housingOf = (b: Building) => tierDef(b)?.housing ?? B[b.type].housing ?? 0;
export const tierMul = (b: { type: BType; tier?: number }) => tierDef(b)?.mul ?? 1;
function around(s: State, b: { owner: number; x: number; y: number }) {
  const c = { water: 0, forest: 0, hill: 0, farm: 0, granary: 0, cottage: 0, market: 0, holy: 0, keep: 0, noisy: 0, barracks: 0, quarry: 0, mine: 0 };
  for (const [dx, dy] of N8) { const nx = b.x + dx, ny = b.y + dy; if (nx < 0 || ny < 0 || nx >= s.w || ny >= s.h) continue; const t = s.terrain[ny * s.w + nx], nb = bAtXY(s, nx, ny);
    if (t === T.WATER || t === T.FORD) c.water++; if (t === T.FOREST) c.forest++; if (t === T.HILL && !nb) c.hill++;
    if (nb && nb.owner === b.owner) { const ty = nb.type; if (ty === 'farm') c.farm++; if (ty === 'granary') c.granary++; if (ty === 'cottage') c.cottage++; if (ty === 'market') c.market++;
      if (ty === 'monastery' || ty === 'cathedral' || ty === 'university') c.holy++; if (ty === 'keep') c.keep++; if (ty === 'mine' || ty === 'quarry') c.noisy++; if (ty === 'barracks') c.barracks++; if (ty === 'quarry') c.quarry++; if (ty === 'mine') c.mine++; } }
  return c;
}
/** Does this building meet a tier's neighbour (or study) condition? */
export function needMet(s: State, k: Kingdom, b: Building, need?: string): boolean {
  if (!need) return true; const c = around(s, b);
  switch (need) {
    case 'water_or_farm': return c.water > 0 || c.farm > 0;
    case 'granary_or_2farms': return c.granary > 0 || c.farm >= 2;
    case 'forest3': return c.forest >= 3;
    case 'hills2': return c.hill >= 2;
    case 'quarry_or_mine': return c.quarry + c.mine > 0;
    case 'cottages3': return c.cottage >= 3;
    case 'cottages4': return c.cottage >= 4;
    case 'quiet': return c.noisy + c.barracks === 0;
    case 'market_or_holy': return c.market + c.holy + c.keep > 0;
    case 'market_and_holy': return c.market > 0 && c.holy + c.keep > 0;
    default: return has(k, need); // a study
  }
}
export interface UpOpt { tier: number; def: TierDef; cost: Cost; why: string; afford: boolean; ok: boolean; }
export interface UpInfo { tier: number; cur?: TierDef; opts: UpOpt[]; why: string; busy: boolean; ok: boolean; }
/** A building is specialised once, into one of two kinds (tier 2 or 3). Everything the sheet needs; why is '' when only the price can stand in the way. */
export function upgradeInfo(s: State, k: Kingdom, b: Building): UpInfo {
  const ts = TIERS[b.type], tier = tierOf(b);
  if (!ts) return { tier, opts: [], why: 'It has no upgrades.', busy: false, ok: false };
  const cur = ts[tier - 1], busy = b.up !== undefined;
  if (tier > 1) return { tier, cur, opts: [], why: `A ${cur.name}: specialised for good.`, busy, ok: false };
  const m = UPGRADE_PACE(s.pace), base = !isDone(b) ? 'Finish building it first.' : busy ? 'The builders are at work on it.' : '';
  const opts = [1, 2].map(i => { const def = ts[i], cost: Cost = {}; if (!k.freeSpec) for (const r of RES) if (def.cost[r]) cost[r] = Math.round(def.cost[r]! * m / 5) * 5; const afford = canAfford(k, cost);
    const why = base || (k.era < def.era ? `Needs the ${ERA_NAMES[def.era]}.` : !needMet(s, k, b, def.need) ? `Needs ${NEED_TEXT[def.need!] ?? def.need}.` : '');
    return { tier: i + 1, def, cost, why, afford, ok: !why && afford }; });
  return { tier, cur, opts, why: base, busy, ok: opts.some(o => o.ok) };
}
export const canUpgradeNow = (s: State, k: Kingdom, b: Building) => b.owner === k.id && !!TIERS[b.type] && tierOf(b) === 1 && upgradeInfo(s, k, b).ok;
/** Pay for a specialisation (to = 2 or 3); the builders (and idle labourers) finish it while the building goes on working. '' when begun. */
export function startUpgrade(s: State, k: Kingdom, b: Building, to = 2): string {
  const u = upgradeInfo(s, k, b), o = u.opts.find(x => x.tier === to); if (!o) return u.why || 'It cannot be upgraded.'; if (o.why) return o.why; if (!o.afford) return 'Not enough resources.';
  pay(k, o.cost); if (k.freeSpec) k.freeSpec--; b.up = 0; b.upTo = to; k.stats.ups = (k.stats.ups ?? 0) + 1; return '';
}
/** The All button buys the entire quoted group or leaves the treasury untouched. */
export function upgradeAll(s: State, k: Kingdom, type: BType, to: number): number {
  const all = upgradeAllInfo(s, k, type, to);
  if (!all.n || !canAfford(k, all.cost)) return 0;
  let n = 0;
  for (const b of s.buildings) if (b.owner === k.id && b.type === type && !startUpgrade(s,k,b,to)) n++;
  return n;
}
/** How many buildings of this kind could take this specialisation now (ignoring price), and what all of them would cost. */
export function upgradeAllInfo(s: State, k: Kingdom, type: BType, to: number): { n: number; cost: Cost } { const cost: Cost = {}; let n = 0; let free = k.freeSpec ?? 0; const paying = { ...k, freeSpec: 0 };
  for (const b of s.buildings) if (b.owner === k.id && b.type === type) { const o = upgradeInfo(s, paying, b).opts.find(x => x.tier === to); if (!o || o.why) continue; n++; if (free > 0) { free--; continue; } for (const r of RES) if (o.cost[r]) cost[r] = (cost[r] ?? 0) + o.cost[r]!; } return { n, cost }; }
/** Extra gold and iron scale with staffing, unlike storage or housing. */
export function upgradeEffect(def: TierDef, staff: number): string {
  const text = def.desc ?? '';
  const resource = def.extra?.gold ? 'gold' : def.extra?.iron ? 'iron' : null;
  if (!resource) return text;
  const full = def.extra![resource]!;
  const earned = Math.round(full * staff * 10) / 10;
  const rate = staff < 1 ? `at ${Math.round(staff * 100)}% staff (${full} fully staffed)` : 'fully staffed';
  return `${text}, +${earned} ${resource}/min ${rate}`;
}
function finishUpgrade(s: State, b: Building) {
  const k = s.kingdoms[b.owner], was = tierDef(b);
  b.tier = b.upTo ?? tierOf(b) + 1; b.up = undefined; b.upTo = undefined;
  const now = tierDef(b)!;
  k.rates = computeRates(s, k); const d = B[b.type];
  toast(s, b.owner, `${d.name} upgraded to ${now.name} · ${upgradeEffect(now, staffed(k,b.type))}.${now.workers > (was?.workers ?? 0) ? ' It needs one more worker.' : ''}`, 'good', b.x, b.y);
}

// ---- storage, great works and rebuilding: sinks for the late game
/** Timber, stone and iron each stop at this: more with every age and every granary. */
export function storeCap(s: State, k: Kingdom): number { return STORE.base[Math.min(3, k.era)] + STORE.perGranary * countOf(s, k.id, 'granary', true) + (hasBoon(k, 'patron') ? BOON_FX.store : 0); }
/** Preview the same storage limits the economy applies after this building goes. */
export function demolitionStorage(s: State, b: Building) {
  if (!isDone(b)) return;
  const granary = b.type === 'granary';
  const food = granary ? STORE.foodPerGranary : tierDef(b)?.extra?.foodCap;
  if (!food) return;
  const k = s.kingdoms[b.owner];
  const foodCap = k.rates.foodCap - food;
  const yard = granary ? storeCap(s, k) - STORE.perGranary : undefined;
  const losses: string[] = [];
  for (const r of TRADE_RES) {
    const cap = r === 'food' ? foodCap : yard;
    if (cap === undefined || k.res[r] <= cap) continue;
    const lost = Math.floor(k.res[r]) - cap;
    losses.push(`${lost || 'less than 1'} ${r}`);
  }
  return { foodCap, yard, losses };
}
export const SELL_STEPS = [0, 300, 600, 1000]; // Standing orders sell whole lots above this reserve (0 = off).
const RISES = new Set(['monument', 'bell', 'wing', 'siege', 'guildhall', 'aqueduct', 'charter_cathedral', 'charter_learning', 'charter_conquest']);
// A guild can quote different materials for the same work. Pace, rising
// prices, eligibility and the limit on each work apply to both bills.
export function civicCost(s: State, k: Kingdom, id: string, materials = CIVIC[id].cost): Cost {
  const n = k.civic?.[id] ?? 0, m = UPGRADE_PACE(s.pace) * (RISES.has(id) ? Math.pow(1.35, n) : 1), c: Cost = {};
  for (const r of RES) if (materials[r]) c[r] = Math.round(materials[r]! * m / 5) * 5;
  if (id === 'festival' && c.food) c.food = Math.round(c.food * (1 + 0.5 * recentFeasts(s, k)) / 5) * 5;
  return c;
}
/** '' if this great work can be raised now. */
export function civicWhy(s: State, k: Kingdom, id: string, bill = civicCost(s, k, id)): string {
  const d = CIVIC[id], n = k.civic?.[id] ?? 0, road = k.road ?? (k.human ? '' : k.ai.aim); if (n >= d.max) return 'Done, as many as there can be.';
  if (d.road && d.road !== '*' && d.road !== road) return 'For another road.'; if (k.era < 1) return 'Needs the Feudal Age.';
  if (id === 'festival' && (k.warn.festival ?? -1e9) + 180 > s.time) return `Again in ${Math.ceil((k.warn.festival ?? 0) + 180 - s.time)}s.`;
  if (id === 'garrison') { const p = guardTarget(s, k); if (!p) return road === 'learning' ? 'Manuscripts are carried home, not held.' : 'Your road\'s prize has not appeared yet.'; }
  return canAfford(k, bill) ? '' : 'Not enough resources.';
}
function guardTarget(s: State, k: Kingdom): Project | undefined { const road = k.road ?? (k.human ? '' : k.ai.aim), kind = road === 'cathedral' ? 'marble' : road === 'conquest' ? 'hold' : ''; const ps = (s.proj ?? []).filter(p => p.kind === kind); return ps.sort((a, b) => (a.owner === k.id ? 0 : 1) - (b.owner === k.id ? 0 : 1) || Math.hypot(a.x - k.hx, a.y - k.hy) - Math.hypot(b.x - k.hx, b.y - k.hy))[0]; }
export function buildCivic(s: State, k: Kingdom, id: string, bill = civicCost(s, k, id)): string {
  const why = civicWhy(s, k, id, bill); if (why) return why; pay(k, bill); (k.civic ??= {})[id] = (k.civic[id] ?? 0) + 1; k.stats.ups = (k.stats.ups ?? 0) + 1;
  if (id === 'festival') { favour(k, 14); feasted(s, k); k.warn.festival = s.time; k.civic.festival = 0; }
  if (id === 'garrison') { k.civic.garrison = 0; const p = guardTarget(s, k)!; const c = spawnCompany(s, k, 'militia'); c.stance = 1; c.proj = p.id; orderCompany(s, c, { kind: 'hold', tx: p.x, ty: p.y + 1, k: -1 }); c.proj = p.id; return `Hired guards march for ${p.name}. They hold it for you while they live.`; }
  k.rates = computeRates(s, k); return `${CIVIC[id].name}: done. ${CIVIC[id].desc}.`;
}
/** Round 13: gold that finishes a building still going up: `RUSH.share` of its listed cost for the part left, at least `RUSH.min`. */
export function rushPrice(b: Building): number { const c = B[b.type].cost; let sum = 0; for (const r of RES) sum += c[r] ?? 0; return Math.max(RUSH.min, Math.round(sum * (1 - Math.max(0, b.prog)) * RUSH.share / 5) * 5); }
export function rushWhy(s: State, k: Kingdom, b: Building): string { if (b.owner !== k.id || b.type === 'cathedral' || isDone(b) || getB(s, b.id) !== b) return 'Nothing to hurry.'; const p = rushPrice(b); return k.res.gold >= p ? '' : `The artisans want ${p} gold.`; }
export function rushBuilding(s: State, k: Kingdom, b: Building): string { const why = rushWhy(s, k, b); if (why) return why; k.res.gold -= rushPrice(b); k.stats.ups = (k.stats.ups ?? 0) + 1; finishConstruction(s, b); return ''; }
// Saves made before plots were retired can contain several losses at one
// address. Resolve them newest first, before checking eligibility or price.
function latestRuins(s: State, k: Kingdom) {
  const seen = new Set<number>(), history = k.ruins ?? [];
  const result: typeof history = [];
  for (let i = history.length - 1; i >= 0; i--) {
    const r = history[i], tile = r.y * s.w + r.x;
    if (s.bAt[tile] || seen.has(tile)) continue;
    seen.add(tile);
    result.push(r);
  }
  return result.reverse();
}
/** Buildings burned by raiders, rioters or war that can be raised again where they stood, and what that costs now. */
export function ruinsInfo(s: State, k: Kingdom): { list: { type: BType; x: number; y: number }[]; cost: Cost } {
  const list = latestRuins(s,k).filter(r => !canPlace(s, k, r.type, r.x, r.y)).sort((a, b) => ruinRank(a.type) - ruinRank(b.type));
  const cost: Cost = {}; const n: Record<string, number> = {}; const sh = ruinShare(s, k);
  const payer = { ...k, res: { ...k.res } };
  for (const r of list) {
    const seen = n[r.type] ?? 0;
    const c = substituteMaterials(payer, ruinBill(s,k,r.type,sh,seen));
    n[r.type] = seen + 1;
    for (const x of RES) if (c[x]) cost[x] = (cost[x] ?? 0) + c[x]!;
    pay(payer,c);
  }
  return { list, cost };
}
const ruinRank = (t: BType) => RUIN_FIRST[t] ?? 9;
/** Rebuilding costs this share of the price: half while the aid after a razing lasts. */
export const ruinShare = (s: State, k: Kingdom) => (k.aidUntil ?? 0) > s.time ? RAZE.aid : 1;
function ruinBill(s:State,k:Kingdom,type:BType,share:number,extra=0) {
  const cost=buildBill(s,k,type,countOf(s,k.id,type)+extra);
  for (const r of RES) if (cost[r]) cost[r]=Math.round(cost[r]! * share);
  return cost;
}
/** One ruin's price paid from what is in store: timber that is short is made up in stone (RAZE.stone a timber), then gold (RAZE.gold); stone that is short, in gold. null if even so it cannot be paid. */
export function ruinPrice(k: Kingdom, c: Cost): Cost | null {
  const bill = substituteMaterials(k,c);
  return canAfford(k,bill) ? bill : null;
}
function substituteMaterials(k: Kingdom, c: Cost): Cost {
  const p: Cost = {}; for (const r of RES) if (c[r]) p[r] = c[r];
  const st = Math.max(0, (p.timber ?? 0) - Math.floor(k.res.timber)); if (st > 0) { p.timber = (p.timber ?? 0) - st; const sp = Math.min(Math.max(0, Math.floor(k.res.stone) - (p.stone ?? 0)), Math.ceil(st * RAZE.stone)); p.stone = (p.stone ?? 0) + sp; const left = st - sp / RAZE.stone; if (left > 0.01) p.gold = (p.gold ?? 0) + Math.ceil(left * RAZE.gold); }
  const ss = Math.max(0, (p.stone ?? 0) - Math.floor(k.res.stone)); if (ss > 0) { p.stone = (p.stone ?? 0) - ss; p.gold = (p.gold ?? 0) + Math.ceil(ss * RAZE.gold); }
  for (const r of RES) if (p[r] !== undefined) { p[r] = Math.max(0, Math.round(p[r]!)); if (!p[r]) delete p[r]; }
  return p;
}
/** Why the ruins cannot be rebuilt now: hostile companies within 8 tiles of any of them ('' = they can). */
export function ruinsWhy(s: State, k: Kingdom): string { const list = ruinsInfo(s, k).list; const foe = s.companies.find(c => hostile(s, k.id, c.owner) && list.some(r => Math.hypot(c.x - r.x - 0.5, c.y - r.y - 0.5) < 8)); return foe ? `Not while ${foe.owner < 0 ? 'outlaws' : s.kingdoms[foe.owner].name + "'s companies"} stand among them: the masons would build into the fire.` : ''; }
/** Only rebuild sites in the current quote. One site can extend the border
 * into another ruin, which must wait until the player sees its price. */
export function rebuildRuins(s: State, k: Kingdom): number {
  if (ruinsWhy(s, k)) return 0;
  const offered = ruinsInfo(s, k).list, share = ruinShare(s, k);
  k.ruins = latestRuins(s,k); // placeBuilding retires only successful orders
  let n = 0;
  for (const r of offered) {
    if (s.bAt[r.y * s.w + r.x]) continue;
    const price = ruinPrice(k, ruinBill(s, k, r.type, share));
    if (!price || canPlace(s, k, r.type, r.x, r.y)) continue;
    const b = placeBuilding(s, k, r.type, r.x, r.y, true);
    if (!b) continue;
    pay(k, price);
    b.prog = 0;
    n++;
  }
  return n;
}
/** Peace after a bad razing: carpenters from across the valley (rebuilding at half price), the people rally (loyalty held up, no riots), and no demands or hosts for a while. */
function razeAid(s: State, k: Kingdom) {
  const ruins = ruinsInfo(s, k).list.length, stand = s.buildings.filter(b => b.owner === k.id).length, peak = k.peakB ?? stand;
  if (!(ruins >= RAZE.ruins && ruins >= RAZE.share * (ruins + stand)) && !(peak - stand >= RAZE.ruins && stand < peak * (1 - RAZE.share))) return; /* many ruins, or a quarter of the town gone */
  k.aidUntil = s.time + RAZE.aidSecs; k.rallyUntil = s.time + RAZE.floorSecs; k.rebuildUntil = s.time + RAZE.grace; k.rates = computeRates(s, k); chronicle(s, `${k.name} began to rebuild after the war.`, 'peace');
  toast(s, k.id, `The people rally to rebuild. Tap your keep to rebuild at half price for ${RAZE.aidSecs / 60} minutes. Loyalty stays at ${RAZE.floor} or more for ${RAZE.floorSecs / 60} minutes. Rulers make no demands for ${RAZE.grace / 60} minutes.`, 'good', k.hx, k.hy, undefined, 'A way back');
}

// ---- the market exchange
const marketsOf = (s: State, k: Kingdom) => countOf(s, k.id, 'market', true);
export const tradeLot = (k: Kingdom) => Math.round(TRADE.lot * (1 + 0.5 * Math.max(0, k.era - 1)));
// Reserve room for a whole lot. Both food capacity and lot size change over time.
export function foodReserve(k: Kingdom) {
  return Math.max(0, Math.min(k.sellAbove ?? 0, k.rates.foodCap - tradeLot(k)));
}
/** One lot of a good: what it fetches (sell) or costs (buy) in gold right now. Prices sag as you sell and climb as you buy, and recover with time. */
export function tradeQuote(s: State, k: Kingdom, r: ResKey, buy: boolean): { lot: number; gold: number; mul: number } {
  const lot = tradeLot(k), p = k.mkt?.[r] ?? 0;
  const price = (level: number) => level < 0 ? Math.pow(TRADE.drop, -level) : Math.pow(TRADE.rise, level);
  const mul = price(p);
  const charter = has(k, 'merchant_charter'), more = 1 + 0.05 * Math.min(3, Math.max(0, marketsOf(s, k) - 1)), xch = s.buildings.some(b => b.owner === k.id && b.type === 'market' && tierDef(b)?.extra?.trade) ? 0.1 : 0; // an Exchange betters every trade
  const base = (TRADE.price[r] ?? 0) * lot;
  const buyAt = (level:number) => Math.max(1, Math.round(base * price(level) * TRADE.spread * (charter ? .9 : 1) * (1 - xch)));
  // Buying moves the market one step up. Even with all bonuses stacked,
  // a sale must not pay more than buying back that same lot would cost.
  const offer = Math.round(base * mul * more * (charter ? 1.1 : 1) * (1 + xch));
  const gold = buy ? buyAt(p) : Math.max(1, Math.min(offer, buyAt(p-1)-1));
  return {lot, mul, gold};
}
/** Sell or buy one lot at your market. '' when done, otherwise why not. */
export function trade(s: State, k: Kingdom, r: ResKey, buy: boolean): string {
  if (!TRADE.price[r]) return 'That is not traded.'; if (!marketsOf(s, k)) return 'You need a finished market to trade.';
  const q = tradeQuote(s, k, r, buy);
  if (buy) { if (k.res.gold < q.gold) return `A lot of ${q.lot} ${r} costs ${q.gold} gold.`; if (r === 'food' && k.res.food + q.lot > k.rates.foodCap) return 'The larder has no room for it.'; if (r !== 'food' && k.res[r] + q.lot > storeCap(s, k)) return 'Your yards have no room for it.'; k.res.gold -= q.gold; k.res[r] += q.lot; }
  else { if (k.res[r] < q.lot) return `You need ${q.lot} ${r} to sell a lot.`; k.res[r] -= q.lot; k.res.gold += q.gold; }
  (k.mkt ??= {})[r] = (k.mkt[r] ?? 0) + (buy ? 1 : -1); k.stats.trades = (k.stats.trades ?? 0) + 1; return '';
}
/** Round 12: sell lots of a full store down to FULL_GO.keep of its cap (at most FULL_GO.lots); returns the gold it fetched and the lots sold. */
export function sellSurplus(s: State, k: Kingdom, g: ResKey): { lots: number; gold: number; why: string } {
  const cap = g === 'food' ? k.rates.foodCap : storeCap(s, k), lot = tradeLot(k); let lots = 0, gold = 0, why = '';
  while (lots < FULL_GO.lots && k.res[g] - lot >= cap * FULL_GO.keep) { const q = tradeQuote(s, k, g, false).gold; why = trade(s, k, g, false); if (why) break; lots++; gold += q; }
  return { lots, gold, why: lots ? '' : why || 'There is nothing above half the store to sell.' };
}
/** Round 12: the one button a "store is full" toast carries: a feast for food, else a great work you can pay for, else selling the surplus at a market. */
export function fullUse(s: State, k: Kingdom, g: ResKey): { a: string; label: string } | undefined {
  const mkt = marketsOf(s, k) > 0, road = k.road ?? '';
  if (g === 'food') { if (!canFeast(s, k)) return { a: 'feast', label: 'Hold a feast' }; return mkt ? { a: 'sellsurplus:food', label: 'Sell some food' } : undefined; }
  const work = Object.keys(CIVIC).find(id => id !== 'festival' && id !== 'garrison' && !CIVIC[id].gold && (CIVIC[id].road === '' || CIVIC[id].road === road || (CIVIC[id].road === '*' && (road === 'cathedral' || road === 'conquest'))) && !civicWhy(s, k, id));
  if (work) return { a: 'civic:' + work, label: /^(Raise|Hold|Build|Endow|Found)\b/.test(CIVIC[work].name) ? CIVIC[work].name : `Raise ${CIVIC[work].name.toLowerCase()}` };
  return mkt && g !== 'gold' ? { a: 'sellsurplus:' + g, label: `Sell ${g}` } : undefined;
}
// ---- feasts: a full larder becomes loyalty. Feasts and festivals close together cost more, and all favours together stop at FAVOUR_MAX.
export const favour = (k: Kingdom, n: number) => { k.loyBuff = Math.min(FAVOUR_MAX, k.loyBuff + n); };
export const recentFeasts = (s: State, k: Kingdom) => (k.feastLog ?? []).filter(t => s.time - t < FEAST.window).length;
export const feastCost = (s: State, k: Kingdom) => FEAST.food + FEAST.step * recentFeasts(s, k);
function feasted(s: State, k: Kingdom) { k.feastLog = [...(k.feastLog ?? []).filter(t => s.time - t < FEAST.window), s.time]; }
export function canFeast(s: State, k: Kingdom): string { const w = (k.feastAt ?? -1e9) + FEAST.gap - s.time; if (w > 0) return `The people are still full from the last feast. Again in ${Math.ceil(w)}s.`; const c = feastCost(s, k); if (k.res.food < c) return `A feast needs ${c} food.`; return ''; }
export function holdFeast(s: State, k: Kingdom): string { const why = canFeast(s, k); if (why) return why; k.res.food -= feastCost(s, k); favour(k, FEAST.loy); feasted(s, k); k.feastAt = s.time; k.stats.feasts = (k.stats.feasts ?? 0) + 1; if (k.human) chronicle(s, 'You held a feast for the whole realm.', 'note'); return ''; }

// ---- the Great Cathedral: a site fee, then five stages that the masons build from your stores as the stone and gold arrive
export const cathedralOf = (s: State, k: Kingdom) => s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
export const MASON_KEEP: Cost = { gold: 40 }; // the masons leave this much in the strongroom for wages and patrons
/** What the masons leave in the stores: wages, and for the player a purse for a tribute (a demand on the table, or the usual size of one), so building never leaves the realm defenceless. */
// ---- tribute: the warlord's price (it stops climbing after TRIBUTE.capPaid payments), the purse the masons keep for it, and the tributary who pays by the minute
export function tributeDemand(_s: State, k: Kingdom, o: Kingdom): number {
  const paid = Math.min(TRIBUTE.capPaid, k.ai.paid ?? 0);
  const base = 60 + 40 * Math.max(k.era, o.era);
  return Math.round(base * (1 + 0.6 * paid) / 5) * 5;
}
/** The largest price a warlike rival could name the player next (0 if none would). */
export function nextTribute(s: State): number { const h = s.kingdoms[0]; let m = 0; for (const k of s.kingdoms) if (k.alive && k.id && (k.personality === 'warlord' || k.ai.aim === 'conquest') && h.tributary !== k.id && !s.pact[k.id][0]) m = Math.max(m, tributeDemand(s, k, h)); return m; }
/** Gold a second a tributary pays: a share of its gold income, never under the floor for its age (worked out with the rates). */
export const tributaryRate = (k: Kingdom) => k.tribRate ?? TRIBUTE.tributary.floor[Math.min(3, k.era)] / 60;
/** How much walls and towers around the keep count against a warlord weighing whether to threaten you. */
export function deterrence(s: State, k: Kingdom, seen: (b: Building) => boolean): number {
  let t = 0, w = 0;
  for (const b of s.buildings) if (b.owner === k.id && seen(b) && isDone(b) && Math.max(Math.abs(b.x - k.hx), Math.abs(b.y - k.hy)) <= 5) {
    if (b.type === 'tower') t++;
    else if (b.type === 'wall') w++;
  }
  return t * TRIBUTE.tower + Math.min(TRIBUTE.wallMax, w) * TRIBUTE.wall;
}
export function masonKeep(s: State, k: Kingdom, r: ResKey): number { return (MASON_KEEP[r] ?? 0) + (demandPurse(s, k, false)[r] ?? 0); }
/** What the player's realm keeps back for the next demand: the next warlord's tribute; once a host could be sent (from 33 minutes, while a warlike rival has not been paid off), its price;
 *  and while a demand's card is up, that demand. dear: the host's own price (the optional sinks, endowed scholars and bought stone, keep this); otherwise its cheapest answer, hired guards (the masons keep this). */
export function demandPurse(s: State, k: Kingdom, dear: boolean): Cost {
  if (!k.human || s.headless) return {}; const c: Cost = { gold: nextTribute(s) }, e = s.event, d = e?.data ?? {}, guards = EVENTS.lastpush.choices[1].cost!;
  if (hostCould(s, k)) { if (dear) c.gold = Math.max(c.gold!, hostPrice(k)); else { c.gold = Math.max(c.gold!, guards.gold!); c.stone = guards.stone; } }
  if (e?.id === 'tribute') c.gold = Math.max(c.gold!, (d.amount ?? 0) + 10);
  if (e?.id === 'lastpush') { c.gold = Math.max(c.gold!, (dear ? d.amount ?? 0 : guards.gold!) + 10); c.stone = Math.max(c.stone ?? 0, guards.stone!); }
  if (e?.id === 'coalition' && d.amount) c.gold = Math.max(c.gold!, d.amount + 10);
  return c;
}
/** The price of sending the host home, fixed by the age of the defending realm. */
export const hostPrice = (k: Kingdom) => 400 + 150 * k.era;
function hostCould(s: State, k: Kingdom): boolean { if (s.time < 33 * 60 || s.difficulty === 0 || (k.rebuildUntil ?? 0) > s.time) return false; return s.kingdoms.some(o => o.alive && o.id !== k.id && !o.human && (o.personality === 'warlord' || o.ai.aim === 'conquest') && !o.ai.pushPaid && !s.pact[o.id][k.id]); }
/** A demand's card is up: the optional sinks wait for the answer. */
export const demandCardUp = (s: State) => !!s.event && ['tribute', 'lastpush', 'coalition'].includes(s.event.id);
/** What an optional sink (endowed scholars, bought stone) leaves in store: what the masons hold, and the host's whole price. */
export const sinkKeep = (s: State, k: Kingdom, r: ResKey) => Math.max(masonHold(s, k, r), (MASON_KEEP[r] ?? 0) + (demandPurse(s, k, true)[r] ?? 0));
/** What the masons keep back: wages and the tribute purse (masonKeep), and while they build, the price of the next stage's cheapest paid way, so the gate can be paid the moment the stage is done. */
const masonHold = (s: State, k: Kingdom, r: ResKey) => { const h = masonKeep(s, k, r) + (gateReserve(s, k)?.cost[r] ?? 0); return r === 'gold' ? Math.min(h, CATHEDRAL.holdGold) : h; }; // gold: the masons never hold back more than this, so a tribute purse cannot stall them for good
/** The next stage's cheapest paid way, put aside by the masons while they build the stage before it (nothing once its city task is done, or while they wait at a gate). */
export function gateReserve(s: State, k: Kingdom): { cost: Cost; label: string } | null {
  if (econCfg.legacy || !k.human || s.headless) return null; /* the player's masons (rivals fund their gates their own way) */ const b = cathedralOf(s, k); if (!b || b.prog < 0 || b.stage + 1 >= CATHEDRAL_STAGES) return null; const g = CATH_GATES[b.stage + 1]; if (!g) return null;
  if (g.opts.some(o => { const t = siteTask(s, b, o.need); return t && t[0] >= t[1]; })) return null;
  let best: { cost: Cost; label: string } | null = null, bv = Infinity;
  for (const o of g.opts) { const c = pacedCost(s, o.cost); if (!c || o.need) continue; const v = RES.reduce((a, r) => a + (c[r] ?? 0), 0); if (v < bv) { bv = v; best = { cost: c, label: o.label }; } }
  return best;
}
/** One stage's bill, drawn by the masons as they work (the Road of the Spire pays 15% less). */
export function stageBill(s: State, k: Kingdom): Cost { const m = s.pace * (k.road === 'cathedral' ? ROAD_PERK.spire.stage : 1), c: Cost = {}; for (const r of RES) if (CATHEDRAL.bill[r]) c[r] = Math.round(CATHEDRAL.bill[r]! * m / 5) * 5; return c; }
/** Seconds a stage takes when the masons lack nothing (idle labourers make it shorter). */
/** The late race (LATE in data.ts): 1 until the clock passes `from`, then up to 1.15 (Squire), 1.6 (Knight) or 1.8 (King). */
export const lateMul = (s: State) => 1 + Math.min(LATE.max[s.difficulty], Math.max(0, (s.time - LATE.from) / 60 * LATE.per[s.difficulty]));
/** How much a rival's masons or scholars are slowed or hurried with a human in the game. King's extra pace is for solo reigns only. */
const withHuman = (s: State, what: 'slow' | 'learn') => s.headless || (s.multiplayer && s.difficulty === 2) ? 1 : WITH_HUMAN[what][s.difficulty];
export const stageSecs = (s: State, k: Kingdom) => CATHEDRAL.stageTime * s.pace / lateMul(s) / (1 + ((k.rates?.labour ?? 1) - 1) * CATHEDRAL.labour) / (projOf(s, k.id, 'marble') ? 1.3 : 1) / (1 + 0.1 * (k.civic?.bell ?? 0)) / (1 + CHARTER.fx.cathedral * (k.road === 'cathedral' ? (k.civic?.charter_cathedral ?? 0) : 0)) / (siteMulNow(s, k) || 1) / ((k.rushUntil ?? 0) > s.time ? RUSH_FX.masons : 1) * (k.human ? 1 : CATHEDRAL.rivalSlow[s.difficulty] * withHuman(s, 'slow')); // marble from the hill: masons 30% faster; a site decision may speed or slow them for a while
const pacedCost = (s: State, c?: Cost) => { if (!c) return undefined; const o: Cost = {}; for (const r of RES) if (c[r]) o[r] = Math.round(c[r]! * s.pace / 5) * 5; return o; };
/** The gate rules in a sentence, for the site's placement and its first toast. */
export const CATH_RULES = 'Waive entry fees with 3 cottages within 3 tiles (stage 2), a market within 3 (stage 3) and a monastery within 4 (stage 4).';
/** A city task of a stage: 'type:n:r' = n of your buildings of that type within r tiles of the site. Returns [have, need]. */
export function siteTask(s: State, b: Building, need?: string): [number, number] | null { if (!need || !need.includes(':')) return null; const [t, n, r] = need.split(':'); let have = 0; for (const o of s.buildings) if (o.owner === b.owner && o.type === t && isDone(o) && Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) <= +r) have++; return [have, +n]; }
/** What the next stage asks for before the masons may start it, and each way to give it ('' why = can be done now). */
export function cathedralGate(s: State, k: Kingdom, b: Building) {
  if (b.prog !== -1 || b.stage >= CATHEDRAL_STAGES) return null; const g = CATH_GATES[b.stage]; if (!g) return null;
  return { stage: b.stage + 1, name: g.name, text: g.text, opts: g.opts.map(o => { const cost = pacedCost(s, o.cost), learn = o.learning ? Math.round(o.learning * s.pace / 5) * 5 : 0;
    const task = siteTask(s, b, o.need), TN: Record<string, string> = { cottage: 'cottages', market: 'market', monastery: 'monastery' }; const tt = o.need ? o.need.split(':') : [];
    const why = task && task[0] < task[1] ? `${task[0]} of ${task[1]} ${TN[tt[0]] ?? tt[0]} within ${tt[2]} tiles of the site so far.` : cost && !canAfford(k, cost) ? `Short of ${RES.filter(r => (cost[r] ?? 0) > k.res[r]).map(r => `${Math.ceil(cost[r]! - k.res[r])} ${r}`).join(', ')}.` : learn && (!k.researching || k.rprog < learn) ? `Needs ${learn} learning done on your current study.` : '';
    return { label: o.label, hint: o.hint, cost, learn, why, loy: o.loy ?? 0, free: !!task, task }; }) };
}
/** A stage waiting on a city task starts by itself the moment the task is done (checked by the projects' once-a-second step too). */
export function cathTaskCheck(s: State, b: Building) { if (b.prog !== -1 || b.stage >= CATHEDRAL_STAGES) return; const g = CATH_GATES[b.stage]; if (!g) return; const i = g.opts.findIndex(o => { const t = siteTask(s, b, o.need); return t && t[0] >= t[1]; }); if (i >= 0) fundCathedral(s, s.kingdoms[b.owner], i); }
/** Give the next stage what it asks (opt: which way; without it, the first way that works) so the masons can begin. */
export function fundCathedral(s: State, k: Kingdom, opt?: number): boolean {
  if (econCfg.legacy) { const b = cathedralOf(s, k); if (!b || b.prog !== -1) return false; const c = costOfB(s, k, 'cathedral'); if (!canAfford(k, c)) return false; pay(k, c); b.prog = 0; return true; }
  const b = cathedralOf(s, k); if (!b) return false; const g = cathedralGate(s, k, b); if (!g) return false;
  for (const i of opt !== undefined ? [opt] : g.opts.map((_, j) => j)) { const o = g.opts[i]; if (!o || o.why) continue;
    if (o.cost) pay(k, o.cost); if (o.learn) k.rprog = Math.max(0, k.rprog - o.learn); if (o.loy) k.loyBuff += o.loy; b.prog = 0;
    toast(s, k.id, `${g.name}: done. The masons begin stage ${g.stage} of ${CATHEDRAL_STAGES}, ${CATH_STAGE_NAMES[g.stage - 1].toLowerCase()}.`, 'good', b.x, b.y);
    return true; }
  return false;
}
const cathUnderFire = (s: State, b: Building) => b.hp < b.maxHp * 0.6 || s.time - (b.hurtAt ?? -1e9) < 15;
/** A few words on how the cathedral stands, for the race line and the sheet. */
export function cathedralStatus(s: State, k: Kingdom, b: Building): string {
  if (b.stage >= CATHEDRAL_STAGES) return 'complete'; if (b.prog === -1) { const g = CATH_GATES[b.stage]; return g ? `waiting for ${g.name.replace(/^(The|A) /, '').toLowerCase()}` : 'waiting'; }
  if (cathUnderFire(s, b)) return b.hp < b.maxHp * 0.6 ? 'burning: masons have fled' : 'under attack: masons wait'; if (b.rest) return 'masons resting'; if (siteMulNow(s, k) === 0) return 'masons on strike'; if (k.cathShort && (k.cathPace ?? 1) < 0.9) return `masons short of ${k.cathShort}`; return 'building';
}
/** Seconds until this realm's cathedral could be finished at its present income: the stages' own time, or the bill less the stores over the income, whichever is longer, plus a little for each stage's requirement. */
export function cathedralEta(s: State, k: Kingdom): number {
  const b = cathedralOf(s, k); if (!b) return Infinity; if (b.stage >= CATHEDRAL_STAGES) return 0;
  const left = CATHEDRAL_STAGES - b.stage - Math.max(0, b.prog), bill = stageBill(s, k); let t = left * stageSecs(s, k);
  for (const r of RES) { const need = (bill[r] ?? 0) * left - Math.max(0, k.res[r] - masonHold(s, k, r)); if (need > 0) { const inc = k.rates?.net[r] ?? 0; if (inc < 0.03) return Infinity; /* stalled: nothing coming in */ t = Math.max(t, need / inc); } }
  return t + (CATHEDRAL_STAGES - b.stage - (b.prog >= 0 ? 1 : 0)) * 15;
}
/** The masons take each stage's bill from the stores as it arrives: stone, timber, gold and iron in step, as fast as the scarcest allows. */
function masons(s: State, b: Building) {
  const k = s.kingdoms[b.owner]; if (b.rest) { k.cathShort = ''; return; }
  if (cathUnderFire(s, b)) return; // the masons down tools while the site burns or is under attack
  if (siteMulNow(s, k) === 0) { k.cathShort = ''; return; } /* on strike */
  // The final tick often covers only part of a work step. Charge exactly
  // the remaining fraction, even when the stage speed changes mid-build.
  const bill = stageBill(s, k), dp = Math.min(1 - b.prog, DT / stageSecs(s, k) * (rulerOf(k)?.mason ?? 1));
  let f = 1, short = '';
  for (const r of RES) { const want = (bill[r] ?? 0) * dp; if (want <= 0) continue; const have = Math.max(0, k.res[r] - masonHold(s, k, r)); if (have < want) { const g = have / want; if (g < f) { f = g; short = r; } } }
  for (const r of RES) if (bill[r]) k.res[r] = Math.max(0, k.res[r] - bill[r]! * dp * f);
  b.prog += dp * f;
  // Summing thousands of small payments can exhaust the exact bill a
  // few trillionths short, including in checkpoints saved before this fix.
  if (b.prog >= 1 - 1e-10) b.prog = 1;
  k.cathPace = (k.cathPace ?? 1) * 0.97 + f * 0.03;
  if (b.prog === 1) k.cathShort = '';
  else if (f < 0.98) k.cathShort = short;
  else if (k.cathPace > 0.95) k.cathShort = '';
}
// ---- the Spire's late stages: a decision at the site every minute or so while stages 3 to 5 are under way (rivals answer by themselves)
const siteMulNow = (s: State, k: Kingdom) => (k.siteUntil ?? 0) > s.time ? k.siteMul ?? 1 : 1;
function siteBoost(s: State, k: Kingdom, mul: number, secs: number) { k.siteMul = mul; k.siteUntil = s.time + secs; }
/** Outlaws make for the cathedral site from a few tiles off; they strike it (the masons down tools) and ride off with what they can carry. */
function siteRaid(s: State, k: Kingdom, b: Building, n: number): boolean {
  let at: [number, number] | null = null; for (let i = 0; i < 60 && !at; i++) { const a = rnd(s) * Math.PI * 2, r = 6 + rnd(s) * 3, x = Math.round(b.x + Math.cos(a) * r), y = Math.round(b.y + Math.sin(a) * r); if (x > 0 && y > 0 && x < s.w - 1 && y < s.h - 1 && walkable(s, x, y) && !s.bAt[y * s.w + x] && s.terrain[y * s.w + x] !== T.FOREST) at = [x, y]; }
  if (!at) return false; for (let i = 0; i < n; i++) spawnOutlaw(s, 'bandits', at[0], at[1], { kind: 'raid', tx: b.x, ty: b.y, k: k.id, id: b.id, px: at[0], py: at[1] }, -1);
  toast(s, k.id, `Outlaws make for your cathedral site: ${n} ${n === 1 ? 'band' : 'bands'}. Send companies there; the masons down tools while it is struck.`, 'bad', at[0], at[1]); return true;
}
const siteB = (s: State, d: any) => getB(s, d.b);
const SITE_NAME = (d: any) => (CATH_STAGE_NAMES[(d.stage ?? 3) - 1] ?? 'the work').toLowerCase();
/** The site's decisions: which stage (absent: any from stage 3), the choice that comes to pass unanswered, the choices a rival takes when it can spare the price (in order), and the sums at this pace. */
const SITE_DEFS: Record<string, { stage?: number; dflt: number; ai: number[]; ok?: (s: State, k: Kingdom, b: Building) => boolean; data: (s: State, k: Kingdom, b: Building) => any }> = {
  site_strike: { dflt: 2, ai: [0, 1], data: (s, _k, b) => ({ g: Math.round((40 + 15 * (b.stage + 1)) * s.pace / 5) * 5, f: Math.round(100 * s.pace / 5) * 5 }) },
  site_patron: { dflt: 2, ai: [], data: s => { const g = Math.round(160 * s.pace / 10) * 10; return { g, r: Math.round(g * 1.5 / 10) * 10, patron: ['Master Aldous, a wool merchant', 'Dame Isolde, a widow of the cloth trade', 'Brother Anselm\'s rich cousin', 'Ser Osric, a banker from the coast'][Math.floor(rnd(s) * 4)] }; } },
  site_master: { dflt: 2, ai: [0, 1], data: s => ({ g: Math.round(110 * s.pace / 5) * 5, f: Math.round(90 * s.pace / 5) * 5, t: Math.round(40 * s.pace / 5) * 5 }) },
  site_glass: { stage: 3, dflt: 2, ai: [1], data: s => ({ g: Math.round(90 * s.pace / 5) * 5 }) },
  site_reliquary: { stage: 4, dflt: 2, ai: [1], data: s => ({ g: Math.round(130 * s.pace / 5) * 5, t: Math.round(100 * s.pace / 5) * 5 }) },
  site_bells: { stage: 5, dflt: 2, ai: [0, 1], data: s => ({ g: Math.round(50 * s.pace / 5) * 5, i: Math.round(50 * s.pace / 5) * 5, f: Math.round(80 * s.pace / 5) * 5 }) },
  site_raid: { dflt: 1, ai: [0], data: (s, k, b) => ({ g: Math.round((50 + 20 * (b.stage + 1)) * s.pace / 5) * 5, n: Math.max(1, (b.stage >= 4 ? 3 : 2) - (k.siteWatch ? 1 : 0)), watch: !!k.siteWatch }) },
  site_bell: { dflt: 1, ai: [0], ok: (_s, k) => (k.civic?.bell ?? 0) < CIVIC.bell.max, data: (s, k) => ({ cost: civicCost(s, k, 'bell') }) },
};
const siteGap = (s: State) => SITE_EV.gap[0] + rnd(s) * (SITE_EV.gap[1] - SITE_EV.gap[0]);
/** Every minute or so while the masons work on stages 3 to 5: one decision at the site, on a card for the player (unanswered, its default comes to pass), answered at once by a rival. */
function siteEvents(s: State, b: Building) {
  if (econCfg.legacy || b.stage < SITE_EV.from || b.stage >= CATHEDRAL_STAGES || b.prog < 0.03 || b.prog > 0.97 || b.rest) return;
  const k = s.kingdoms[b.owner]; if (!k || !k.alive) return; if (b.evAt === undefined) { b.evAt = s.time + siteGap(s); return; } if (s.time < b.evAt) return;
  const human = k.human && !s.headless; if (human && (s.event || s.tut >= 0)) { b.evAt = s.time + 8; return; } /* another card is up: this one waits its turn */
  const ids = Object.keys(SITE_DEFS).filter(id => id !== b.evLast && s.time - (k.warn['ev_' + id] ?? -1e9) > 240 /* none comes twice in four minutes */ && (SITE_DEFS[id].stage === undefined || SITE_DEFS[id].stage === b.stage + 1) && (!SITE_DEFS[id].ok || SITE_DEFS[id].ok!(s, k, b)));
  b.evAt = s.time + siteGap(s); if (!ids.length) return; let id = ids[Math.floor(rnd(s) * ids.length)]; if (human && b.evLast !== 'site_raid' && rnd(s) < ANSWER.siteRaid[s.difficulty]) id = 'site_raid'; const sd = SITE_DEFS[id]; b.evLast = id; k.warn['ev_' + id] = s.time;
  const d = { ...sd.data(s, k, b), b: b.id, stage: b.stage + 1, dflt: sd.dflt };
  if (human) { if (offerEvent(s, id, d)) { s.event!.until = s.time + SITE_EV.card; s.nextEventAt = Math.max(s.nextEventAt, s.time + 75); } return; }
  const def = EVENTS[id]; let pick = sd.dflt, price: Cost | undefined;
  for (const i of sd.ai) { const c = def.choices[i].costFn ? def.choices[i].costFn!(d) : def.choices[i].cost; if (!c || RES.every(r => !c[r] || k.res[r] >= c[r]! * 2 + (r === 'gold' ? 100 : 0))) { pick = i; price = c; break; } }
  if (price) pay(k, price); def.choices[pick].run(s, k, d);
}
/** A patron's loan falls due: what the treasury holds is paid, and what it cannot pay costs loyalty. */
function payDebt(s: State, k: Kingdom) {
  const due = k.debt ?? 0, paid = Math.min(due, Math.max(0, Math.floor(k.res.gold))), left = due - paid; k.res.gold -= paid; k.debt = 0; k.debtAt = undefined;
  if (left > 0) { const l = Math.min(12, Math.ceil(left / 25)); k.grudge = (k.grudge ?? 0) + l; toast(s, k.id, `The patron's loan fell due: ${paid} gold paid, ${left} not. The town hears of it: −${l} loyalty for a while.`, 'bad'); }
  else toast(s, k.id, `The patron's loan is repaid: ${paid} gold.`, 'info');
}
function stageDone(s: State, b: Building) {
  b.stage++; b.prog = b.stage < CATHEDRAL_STAGES ? -1 : 1; const k = s.kingdoms[b.owner];
  chronicle(s, `${k.name} finished stage ${b.stage} of 5 of its cathedral.`, 'wonder');
  const g = b.stage < CATHEDRAL_STAGES ? CATH_GATES[b.stage] : null;
  toast(s, b.owner, g ? `Cathedral stage ${b.stage} of 5 complete. Next, ${CATH_STAGE_NAMES[b.stage].toLowerCase()}: ${g.text} Tap the cathedral.` : 'The cathedral is complete!', 'good', b.x, b.y);
  if (!k.human && b.stage >= 2) toast(s, 0, `${k.name}'s cathedral: stage ${b.stage} of 5. Stop them or be eclipsed.`, 'warn', b.x, b.y);
  if (g && !econCfg.legacy) cathTaskCheck(s, b); // a task already done is taken at once
}

// ---- The Flowering, in four acts: the study stops at each mark until the realm chooses one of two ways to open the next act (WORKS in data.ts)
export const pendingWork = (k: Kingdom) => k.works ? k.works.findIndex(v => v === -1) : -1;
export const workCost = (s: State, i: number, opt: number) => pacedCost(s, WORKS[i]?.opts[opt]?.cost);
/** Learning put into The Flowering, whether it is being studied now or set aside. */
export const flowerDone = (k: Kingdom) => k.researching === 'the_flowering' ? k.rprog : k.kept?.the_flowering ?? 0;
export const flowerFrac = (s: State, k: Kingdom) => flowerDone(k) / techCost(s, 'the_flowering');
export const flowering = (k: Kingdom) => k.researching === 'the_flowering' || flowerDone(k) > 0;
/** The act the work is in, 1 to 4. */
export const actNow = (s: State, k: Kingdom) => { const p = pendingWork(k); return p >= 0 ? p + 1 : 1 + WORKS.filter(w => flowerFrac(s, k) >= w.at - 1e-9).length; };
export function workNeed(s: State, k: Kingdom, i: number, opt: number): [number, number] | null {
  const n = WORKS[i]?.opts[opt]?.need; if (!n) return null; let have = 0;
  for (const b of s.buildings) if (b.owner === k.id && n.types.includes(b.type) && isDone(b) && (!n.quiet || needMet(s, k, b, 'quiet'))) have++;
  return [have, n.n];
}
export function workWhy(s: State, k: Kingdom, i: number, opt: number): string {
  if (!WORKS[i]?.opts[opt] || !k.works || k.works[i] !== -1) return 'Nothing to choose.';
  const need = workNeed(s, k, i, opt); if (need && need[0] < need[1]) return `${need[0]} of ${WORKS[i].opts[opt].need!.text} so far.`;
  const c = workCost(s, i, opt); return c && !canAfford(k, c) ? `Short of ${RES.filter(r => (c[r] ?? 0) > k.res[r]).map(r => `${Math.ceil(c[r]! - k.res[r])} ${r}`).join(', ')}.` : '';
}
export function chooseWork(s: State, k: Kingdom, i: number, opt: number): string {
  const why = workWhy(s, k, i, opt); if (why) return why; const w = WORKS[i], c = workCost(s, i, opt);
  if (c) pay(k, c); k.works![i] = opt;
  if (k.researching === 'the_flowering') { k.rprog += k.spare ?? 0; k.spare = 0; }
  k.rates = computeRates(s, k);
  if (k.human) chronicle(s, `${w.name}: ${w.opts[opt].label.toLowerCase()}.`, 'wonder'); else toast(s, 0, `${k.name} opened ${w.name}: act ${i + 2} of 4 of The Flowering has begun.`, 'warn', k.hx, k.hy);
  return '';
}
function flowerWorks(s: State, k: Kingdom) {
  if (k.researching !== 'the_flowering') return; const total = techCost(s, 'the_flowering'); const wk = (k.works ??= []);
  k.actFrom ??= WORKS.filter(w => k.rprog >= w.at * total).length; // a save from before the acts: what is already studied never closes
  const i = WORKS.findIndex((w, i) => i >= k.actFrom! && !(wk[i] >= 0) && k.rprog >= w.at * total);
  if (i < 0) return;
  const mark = WORKS[i].at * total; k.spare = Math.min(total * ACT.spare, (k.spare ?? 0) + k.rprog - mark); k.rprog = mark;
  if (wk[i] === -1) return;
  wk[i] = -1; k.actAt = s.time;
  toast(s, k.id, `Act ${i + 1} of The Flowering is complete. Choose how to open ${WORKS[i].name}. Other studies may be taken up meanwhile.`, 'good', undefined, undefined, undefined, undefined, { a: 'tab:learn', label: 'Choose' });
  if (!k.human) toast(s, 0, `${k.name}'s Flowering finished act ${i + 1} of 4.`, 'warn', k.hx, k.hy);
}

// ---- defence paid for with the economy: the levy (people and food) and sellswords (gold alone)
export function levyWhy(s: State, k: Kingdom): string { const w = (k.levyAt ?? -1e9) + LEVY.gap - s.time; if (w > 0) return `The levy was called lately. Again in ${Math.ceil(w)}s.`; if (k.pop < LEVY.people + 4) return 'Too few people to call up.'; if (!canAfford(k, LEVY.cost)) return `Needs ${LEVY.cost.food} food and ${LEVY.cost.timber} timber.`; return ''; }
/** Two companies of spearmen at once, over the company limit, from the people: they muster at the keep, or guard the building they were called to. */
export function callLevy(s: State, k: Kingdom, at?: Building): string {
  const why = levyWhy(s, k); if (why) return why; pay(k, LEVY.cost); k.pop -= LEVY.people; k.levyAt = s.time; const cs: Company[] = [];
  for (let i = 0; i < LEVY.companies; i++) cs.push(spawnCompany(s, k, 'militia')); if (at && at.type !== 'keep') orderGroup(s, cs, 'guard', at.x, at.y, { id: at.id }); return '';
}
// ---- house signatures: Rowan Vale's muster and Greyhaven's hired crossbows
export function musterWhy(s: State, k: Kingdom): string { if (houseOf(s, k.id) !== 'vale') return 'Only Rowan Vale can muster.'; if (k.freeLevy === k.era + 1) return k.era < 3 ? 'Mustered in this age. The next age brings another.' : 'Mustered in this age.'; return ''; }
export function callMuster(s: State, k: Kingdom): string { const why = musterWhy(s, k); if (why) return why; k.freeLevy = k.era + 1; for (let i = 0; i < HOUSE_SIG.muster.companies; i++) spawnCompany(s, k, 'militia'); chronicle(s, 'The Vale answered your muster.', 'note'); return ''; }
export function bowsWhy(s: State, k: Kingdom): string { if (houseOf(s, k.id) !== 'haven') return 'Only Greyhaven can hire crossbows.'; const w = (k.bowsAt ?? -1e9) + HOUSE_SIG.bows.gap - s.time; if (w > 0) return `The next company lands in ${Math.ceil(w)}s.`; if (armyOver(s, k)) return `Your army is over its limit already. ${armyInfo(s, k).fix}`; if (k.res.gold < HOUSE_SIG.bows.gold) return `They want ${HOUSE_SIG.bows.gold} gold.`; return ''; }
export function hireBows(s: State, k: Kingdom): string { const why = bowsWhy(s, k); if (why) return why; k.res.gold -= HOUSE_SIG.bows.gold; k.bowsAt = s.time; spawnCompany(s, k, 'archers'); return ''; }
const shields = (s: State, c: Company, ranged: boolean) => ranged && c.type === 'militia' && houseOf(s, c.owner) === 'anvil' ? HOUSE_SIG.shields : 1;
export function swordsWhy(s: State, k: Kingdom): string { const w = (k.swordsAt ?? -1e9) + SELLSWORDS.gap - s.time; if (w > 0) return `No more sellswords on the road for ${Math.ceil(w)}s.`; if (armyOver(s, k)) return `Your army is ${hireOver(k)} over its limit already. ${armyInfo(s, k).fix}`; if (k.res.gold < SELLSWORDS.gold) return `They want ${SELLSWORDS.gold} gold.`; return ''; }
export const swordsType = (k: Kingdom): UType => has(k, 'fletching') ? 'archers' : 'militia';
/** Hired men may take the army this many companies over its limit (more on the Road of the Sword). */
export const hireOver = (k: Kingdom) => SELLSWORDS.over + (k.road === 'conquest' ? SELLSWORDS.roadOver : 0);
const armyOver = (s: State, k: Kingdom) => armyRoster(s, k.id).length + k.training.length >= k.rates.capCompanies + hireOver(k);
/** A trebuchet and its crew, hired for gold alone (Siege Engineering). */
export function siegeHireWhy(s: State, k: Kingdom): string { if (!has(k, 'siege_engineering')) return 'Needs Siege Engineering.'; const w = (k.siegeAt ?? -1e9) + SELLSWORDS.siegeGap - s.time; if (w > 0) return `The engineers are still on the road: again in ${Math.ceil(w)}s.`; if (armyOver(s, k)) return `Your army is ${hireOver(k)} over its limit already.`; if (k.res.gold < SELLSWORDS.siege) return `They want ${SELLSWORDS.siege} gold.`; return ''; }
export function hireSiege(s: State, k: Kingdom): string { const why = siegeHireWhy(s, k); if (why) return why; k.res.gold -= SELLSWORDS.siege; k.siegeAt = s.time; spawnCompany(s, k, 'siege'); return ''; }
/** Endowed scholars are paid only while the treasury holds this much (wages, the tribute purse and a little more). */
export const endowFloor = (s: State, k: Kingdom) => sinkKeep(s, k, 'gold') + ENDOW.floor;
/** Is gold piling up with nothing to spend it on? (past the age's mark, above what the masons keep) */
export const goldIdle = (s: State, k: Kingdom) => k.res.gold > IDLE_GOLD.at[Math.min(3, k.era)] + masonKeep(s, k, 'gold');
/** "Buy stone when short": every few seconds the masons buy a lot of stone at the market when stone holds them back (or a stage's paid way waits on stone alone), while gold lasts above what they keep and the price is not run up too far. */
/** Gold that has piled up for a while gets one word on what it could do on the player's road (again after ten minutes if none of it was taken up). */
function idleGoldHint(s: State, k: Kingdom) {
  if (!goldIdle(s, k)) { delete k.warn.idleG; return; } k.warn.idleG ??= s.time; if (s.time - k.warn.idleG < IDLE_GOLD.secs) return;
  if (k.warn.idleGold !== undefined && (s.time - k.warn.idleGold < 600 || k.endow || k.buyStone)) return; k.warn.idleGold = s.time;
  const c = cathedralOf(s, k), road = k.road ?? '', g = Math.floor(k.res.gold / 100) * 100;
  const use = road === 'cathedral' && c ? 'Let the masons buy stone when short (tap the cathedral), raise a bell tower, or endow your scholars in Learn.'
    : road === 'learning' ? 'Endow your scholars in Learn: gold for faster study.'
    : road === 'conquest' ? `Hire sellswords${has(k, 'siege_engineering') ? ' or a trebuchet crew' : ''} at the keep: on the Road of the Sword they may go ${hireOver(k)} companies over the limit.`
    : 'Buy what runs short at a market, endow your scholars in Learn, or hire sellswords at the keep.';
  toast(s, k.id, `Your treasury is idle: over ${g} gold. ${use} Tap the gold to see every use, or buy your road's royal charter in Realm.`, 'warn', road === 'cathedral' && c ? c.x : k.hx, road === 'cathedral' && c ? c.y : k.hy, 'ico_gold', 'Idle gold');
}
function masonsBuy(s: State, k: Kingdom) {
  const b = cathedralOf(s, k); if (!b || b.rest || b.stage >= CATHEDRAL_STAGES || s.time - (k.buyAt ?? -1e9) < IDLE_GOLD.buyGap || demandCardUp(s)) return; /* a demand's card is up: wait for the answer */
  let want = false;
  if (b.prog >= 0) { const per = (stageBill(s, k).stone ?? 0) / stageSecs(s, k); want = k.res.stone - masonHold(s, k, 'stone') < per * 10; }
  else { const g = cathedralGate(s, k, b); want = !!g && g.opts.every(o => o.why) && g.opts.some(o => !!o.cost && !o.free && (o.cost.stone ?? 0) > k.res.stone && RES.every(r => r === 'stone' || (o.cost![r] ?? 0) <= k.res[r])); }
  if (!want) return; const q = tradeQuote(s, k, 'stone', true); if (q.mul > IDLE_GOLD.buyMul || k.res.gold - q.gold < sinkKeep(s, k, 'gold')) return;
  if (!trade(s, k, 'stone', true)) k.buyAt = s.time;
}
/** A company hired for gold alone (archers once you know Fletching): no people, no iron, at once. */
export function hireSellswords(s: State, k: Kingdom): string { const why = swordsWhy(s, k); if (why) return why; k.res.gold -= SELLSWORDS.gold; k.swordsAt = s.time; spawnCompany(s, k, swordsType(k)); return ''; }

// ---- roads: committing to one buys a perk; turning to another drops it and costs loyalty for a while
export const ROAD_PERK_TEXT: Record<string, string> = { learning: 'Universities cost a quarter less; all learning +10%.', cathedral: 'Cathedral stages cost 15% less; Cathedral Architecture is studied 40% faster.', conquest: 'Companies cost 15% less; each of your first two barracks fields 3 companies instead of 2.' };
export function setRoad(s: State, k: Kingdom, road: string) {
  if (k.road === road) return; const was = k.road; k.road = road;
  if (was) { k.unrest = (k.unrest ?? 0) + ROAD_PERK.switchLoy; toast(s, k.id, `Switching roads lowered the loyalty target by ${ROAD_PERK.switchLoy}. It recovers 3 points per minute. The new perk replaces the old one.`, 'warn'); }
  k.rates = computeRates(s, k);
}

// ---- cottage placement: the real change to the realm's loyalty, not the cottage's own score
export function cottageLoyalty(s: State, k: Kingdom, b: Building) {
  return Math.max(-10, Math.min(12, yieldAt(s, k.id, 'cottage', b.x, b.y).v + (tierDef(b)?.loy ?? 0)));
}
export function cottageLoyDelta(s: State, k: Kingdom, x: number, y: number): number {
  let sum = 0, n = 0; for (const b of s.buildings) if (b.owner === k.id && b.type === 'cottage') { n++; sum += cottageLoyalty(s, k, b); }
  const v = Math.max(-10, Math.min(12, yieldAt(s, k.id, 'cottage', x, y).v)); return (sum + v) / (n + 1) - (n ? sum / n : 0);
}

// ---- rivals (and the measuring stand-in) use the same economy: feast, trade, upgrade, choose works
// measuring scripts only: ai switches the rulers' use of the new economy off; legacy restores the economy rules as they were before the late-game pass (A/B tests)
export const econCfg = { ai: true, legacy: false };
export function aiEconomy(s: State, k: Kingdom) {
  if (econCfg.legacy) return;
  if (!econCfg.ai) { if (!k.road && k.era >= 1 && k.ai.aim && k.human) k.road = k.ai.aim; aiWorks(s, k); return; }
  // road perks reward the player's commitment in the mission chain; rivals do not take them (measured: with perks the warlords win half the AI-only games)
  if (!k.road && k.era >= 1 && k.ai.aim && k.human) k.road = k.ai.aim;
  aiWorks(s, k);
  const r = k.rates; if (!r) return; const cath = cathedralOf(s, k);
  if (!s.multiplayer && k.res.food >= r.foodCap * 0.95 && k.loyalty < FEAST.below && k.pop >= r.popCap - 1) holdFeast(s, k); // a remedy for a restless realm, not a way to squeeze heavier taxes
  if (marketsOf(s, k)) {
    const glut = 700 + 250 * k.era, purse = 200 + 100 * k.era; // sell a glut only while the purse is light: gold that sits unspent is no better than stone
    if (k.res.gold < purse) for (const g of TRADE_RES) { const full = g === 'food' ? k.res.food >= r.foodCap * 0.95 && r.net.food > 0 && k.pop >= r.popCap - 1 : k.res[g] > (pendingWork(k) >= 0 ? 600 : glut); /* an act waits on gold: sell sooner */ /* a full larder is kept while it still draws settlers */ if (full && !trade(s, k, g, false)) break; }
    if (k.res.gold > ECON16.buy + 150 * k.era) { const short = (['timber', 'stone'] as ResKey[]).filter(g => k.res[g] < 160).sort((a, b) => k.res[a] - k.res[b])[0]; if (short) trade(s, k, short, true); } // idle gold buys what is short
    if (cath && cath.prog >= 0 && k.cathShort && k.cathShort !== 'gold' && (k.cathPace ?? 1) < 0.7 && k.res.gold > 260) trade(s, k, k.cathShort as ResKey, true);
  }
  // yards nearly full: a great work for the realm's road, else a monument
  if (!s.multiplayer) { const cap = storeCap(s, k); if ((['timber', 'stone', 'iron'] as ResKey[]).some(g => k.res[g] > cap * STORE.useAt)) { const road = k.ai.aim; const w = road === 'cathedral' ? 'bell' : road === 'learning' ? 'wing' : 'siege'; if (!civicWhy(s, k, w)) buildCivic(s, k, w); else if (!civicWhy(s, k, 'monument')) buildCivic(s, k, 'monument'); } }
  if (s.buildings.some(b => b.owner === k.id && b.up !== undefined)) return; // one upgrade at a time
  // only out of a real surplus, so new buildings (monasteries, universities, the cathedral) are never starved by upgrades; the realm's aim decides what comes first
  const spare = k.pop - r.need, homesFull = k.pop >= r.popCap - 2, keep: Cost = { timber: 160 + 110 * k.era, stone: 160 + 110 * k.era + (k.ai.aim === 'cathedral' ? 250 : 0), gold: 120 + 120 * k.era, iron: 60 };
  // Match economies have no great works to save up for. Leave space for
  // ordinary production rather than waiting on a campaign-sized stockpile.
  if(s.multiplayer){
    const reserve=160+35*k.era;
    keep.timber=Math.min(keep.timber!,reserve);
    keep.stone=Math.min(keep.stone!,reserve);
  }
  const fav: Record<string, BType[]> = { learning: ['monastery', 'market'], cathedral: ['quarry', 'market', 'mine'], conquest: ['mine', 'farm'] }; let best: Building | null = null, bt = 2, bc = 1e9;
  for (const b of s.buildings) if (b.owner === k.id && TIERS[b.type] && isDone(b)) {
    const u = upgradeInfo(s, k, b); if (!u.ok) continue;
    for (const o of u.opts) { if (!o.ok) continue; const extra = o.def.workers - u.cur!.workers; // the big specialisation when there are hands for it, else the light one
      const townhouse = b.type === 'cottage' && o.tier === 2 && r.net.food > 0.5 && k.res.food >= r.foodCap * 0.7; // surplus food feeds a townhouse
      if (b.type === 'cottage' ? !homesFull && !townhouse : extra > spare) continue;
      if (RES.some(x => (o.cost[x] ?? 0) > 0 && k.res[x] - o.cost[x]! < (keep[x] ?? 0))) continue;
      const c = (RES.reduce((a, x) => a + (o.cost[x] ?? 0), 0) || 1 + o.tier) * ((fav[k.ai.aim] ?? []).includes(b.type) || townhouse || (b.type === 'farm' && r.net.food < 0.3) ? 0.5 : 1) * (o.tier === 2 ? 1 : 1.2); if (c < bc) { bc = c; best = b; bt = o.tier; } } }
  if (best) startUpgrade(s, k, best, bt);
}

/** A rival (and the measuring stand-in) opens an act by its buildings when it can, else pays; then takes the work up again. */
function aiWorks(s: State, k: Kingdom) {
  const pw = pendingWork(k); if (pw < 0) return;
  if (chooseWork(s, k, pw, 1) && chooseWork(s, k, pw, 0)) return;
  if (k.kept?.the_flowering !== undefined) setResearch(s, k, 'the_flowering');
}

// ---------- economy ----------
/** The loyalty parts that pull it down now, worst first (name and points). */
export function loyaltyDrags(k: Kingdom, n = 4): [string, number][] { return k.rates.parts.loyalty.filter(p => p[1] < -0.05).sort((a, b) => a[1] - b[1]).slice(0, n); }
/** Is loyalty sinking toward a lower target (more than LOYALTY.fall below where it stands)? */
export const loyaltyFalling = (k: Kingdom) => k.rates.loyTarget < k.loyalty - LOYALTY.fall;
/** One line for the news: loyalty now, the worst cause, and where to look. */
export function loyaltyNudge(k: Kingdom): string { const d = loyaltyDrags(k, 1)[0]; return `Loyalty is ${Math.round(k.loyalty)} and ${loyaltyFalling(k) ? 'falling' : 'low'}${d ? `: ${d[0].toLowerCase()} costs ${Math.abs(Math.round(d[1]))}` : ''}. Below ${LOYALTY.riot} the people riot. Tap the heart at the top for what lifts it.`; }
/** The army limit in companies: a base, 2 per FINISHED barracks (one still going up counts for nothing), 1 per age, +1 per barracks on the Road of the Sword; never above ARMY.max (+2 on the Sword road). Companies in training count against it. */
export function armyCap(k: Kingdom, barracks: number, frontierFarm = k.rates?.frontierFarm): number { const sword = k.road === 'conquest', ch = sword ? (k.civic?.charter_conquest ?? 0) * CHARTER.fx.conquest : 0; return Math.min(ARMY.max + (sword ? ROAD_PERK.sword.maxExtra : 0) + ch, ARMY.base + (frontierFarm ? 1 : 0) + (hasBoon(k, 'army') ? BOON_FX.companies : 0) + ARMY.perBarracks * barracks + (sword ? Math.min(ROAD_PERK.sword.maxExtra, ROAD_PERK.sword.perBarracks * barracks) : 0) + ARMY.perAge * k.era + ch); }
/** Everything the Army sheet and the refusals say about the limit: the sum, what raises it, and whether it is already as high as it goes. */
export function armyInfo(s: State, k: Kingdom) {
  const done = countOf(s, k.id, 'barracks', true), going = countOf(s, k.id, 'barracks') - done, sword = k.road === 'conquest', raised = armyRoster(s, k.id).length, training = k.training.length;
  const cap = k.rates.capCompanies, max = ARMY.max + (sword ? ROAD_PERK.sword.maxExtra + (k.civic?.charter_conquest ?? 0) * CHARTER.fx.conquest : 0), perB = armyCap(k, done + 1) - armyCap(k, done) /* what one more finished barracks really adds, after the Sword-road and realm caps */;
  const sum = `${ARMY.base} to start${k.rates.frontierFarm ? ' + 1 frontier farm' : ''} + ${ARMY.perBarracks} per finished barracks (${done}${sword ? `, +${ROAD_PERK.sword.perBarracks} more each on the Sword road, up to +${ROAD_PERK.sword.maxExtra}` : ''}) + ${ARMY.perAge} per age after the Dark Age (${k.era})`;
  const atMax = cap >= max, full = raised + training >= cap;
  const fix = atMax ? `That is the most any realm can field (${max}).` : going ? `${going} barracks ${going === 1 ? 'is' : 'are'} still being built and count once finished.` : perB > 0 ? `Barracks +${perB} · New age +${ARMY.perAge}.` : `More barracks add nothing now; each new age adds ${ARMY.perAge}.`;
  return { cap, max, raised, training, done, going, perB, sum, atMax, full, fix, free: Math.max(0, cap - raised - training) };
}
// Keep the projected output on a building's card aligned with the treasury.
export function outputMultiplier(s: State, k: Kingdom, type: BType) {
  switch (type) {
    case 'farm': return has(k, 'crop_rotation') ? 1.25 : 1;
    case 'lumber': return (has(k, 'forestry') ? 1.25 : 1) * ECON16.lumber;
    case 'quarry': return has(k, 'masonry') ? 1.25 : 1;
    case 'monastery': return has(k, 'scriptoria') ? 1.3 : 1;
    case 'market': {
      const pacts = s.pact[k.id].reduce((a, b) => a + b, 0);
      return (has(k, 'merchant_charter') ? 1.4 : 1) * (has(k, 'guilds') ? ECON16.guilds : 1)
        * (1 + 0.15 * pacts) * (k.works?.[2] === 1 ? 1.3 : 1) * (hasBoon(k, 'charter') ? 1 + BOON_FX.market : 1);
    }
    default: return 1;
  }
}
// Gross tax income at this instant, before banking, edicts and upkeep.
export function taxTerms(k:Kingdom, level=k.tax) {
  const perPerson=[.005,.009,.015][level] * (has(k,'royal_demesne')?1.3:1) * (.6+.008*k.loyalty);
  return {income:perPerson*k.pop, loyalty:[7,0,-12][level]};
}
// A Granary farm adds storage. Only a completed Granary protects the fields.
export function winterCropFactor(s: State, k: Kingdom, hasGranary?: boolean) {
  if (s.time >= k.famineUntil) return 1;
  return (hasGranary ?? countOf(s, k.id, 'granary', true) > 0) ? .7 : .4;
}
export function edictYield(k: Kingdom, type: BType) {
  if (k.edict === 'harvest' && type === 'farm') return .25;
  if (k.edict === 'works' && (type === 'lumber' || type === 'quarry')) return .2;
  if (k.edict === 'fairs' && type === 'lumber') return -.2;
  return 0;
}
export function computeRates(s: State, k: Kingdom): Rates {
  const parts: Record<string, [string, number][]> = { food: [], timber: [], stone: [], iron: [], gold: [], learning: [], loyalty: [], pop: [] };
  const sums: Record<string, number> = {}; const cnt: Record<string, number> = {};
  let need = 0, cap = 0, happy = 0, cottages = 0, foodCap = 250, barracks = 0, unis = 0, monasteries = 0, markets = 0, cathedralStage = 0, infirm = 0;
  const mine: Building[] = [];
  let priorityJobs = 0;
  let localHousing = 0, frontierFarm = false, hasGranary = false, townhouses = 0;
  const owed = s.multiplayer ? 0 : arrearsLevel(k);
  for (const b of s.buildings) if (b.owner === k.id && isDone(b)) {
    const benefit = foundingBenefit(s, b);
    const crew = workCrew(b,benefit);
    mine.push(b); need += crew; cap += housingOf(b);
    if (!s.multiplayer && k.priority && B[b.type].out === k.priority) priorityJobs += crew;
    if (benefit === 'local' && b.type === 'farm') localHousing = LOCAL_HOUSING;
    if (benefit === 'frontier') {
      if (b.type === 'farm') frontierFarm = true;
      if (b.type === 'lumber') parts.learning.push(['Frontier lumber camp', FRONTIER_LEARNING_PER_MIN / 60]);
      if (b.type === 'quarry') parts.gold.push(['Frontier quarry', FRONTIER_GOLD_PER_MIN / 60]);
    }
    if (b.type === 'cottage') { cottages++; happy += cottageLoyalty(s, k, b); if (b.tier === 2) townhouses++; }
    if (b.type === 'granary') { foodCap += STORE.foodPerGranary; hasGranary = true; }
    if (b.type === 'barracks') barracks++; if (b.type === 'university') unis++;
    if (b.type === 'monastery') monasteries++; if (b.type === 'market') markets++; if (b.type === 'cathedral') cathedralStage = b.stage; if (b.type === 'infirmary') infirm++;
  }
  const staff = need > 0 ? Math.min(1, k.pop / need) : 1;
  const staffing = allocation(k,need,priorityJobs);
  const crewRate = (b: Building) => staffing ? (B[b.type].out === staffing.first ? staffing.favored : staffing.other) : staff;
  const loyMul = 0.7 + 0.006 * k.loyalty;
  const famine = winterCropFactor(s, k, hasGranary);
  const tmul: Record<string, number> = {
    farm: outputMultiplier(s, k, 'farm') * famine, lumber: outputMultiplier(s, k, 'lumber'),
    quarry: outputMultiplier(s, k, 'quarry'), mine: 1, market: outputMultiplier(s, k, 'market'),
    monastery: outputMultiplier(s, k, 'monastery'), university: 1,
  };
  const wk = k.works ?? [];
  const ups: Record<string, number> = {};
  let mk = 0; for (const b of mine) { const o = B[b.type].out; if (!o || (b.seized ?? 0) > s.time) continue; let y = yieldAt(s, k.id, b.type, b.x, b.y).v * tmul[b.type] * crewRate(b) * loyMul * tierMul(b); if (b.type === 'market' && ++mk > 3) y *= 0.5; if (b.type === 'university' && owed >= 3) y = 0; /* unpaid colleges shut */ /* a fourth market and beyond compete for the same trade */ sums[b.type] = (sums[b.type] ?? 0) + y; cnt[b.type] = (cnt[b.type] ?? 0) + 1; if (tierOf(b) > 1) ups[b.type] = (ups[b.type] ?? 0) + 1; }
  const put = (key: string, label: string, v: number) => { if (Math.abs(v) > 0.0005) parts[key].push([label, v]); };
  for (const t of Object.keys(sums)) put(B[t as BType].out!, `${B[t as BType].plural} ×${cnt[t]}${ups[t] ? ` (${ups[t]} upgraded)` : ''}`, sums[t]);
  // what specialisations add besides their output: gold for dressed stone and garden produce, iron from charcoal, larder room, a hospice's goodwill
  { const ex: Record<string, [number, string]> = {}; let hosp = 0;
    for (const b of mine) { const e = tierDef(b)?.extra; if (!e) continue; const nm = tierDef(b)!.name; if (e.gold) ex[nm] = [(ex[nm]?.[0] ?? 0) + e.gold * (staffing ? crewRate(b) : 1), 'gold']; if (e.iron) ex[nm] = [(ex[nm]?.[0] ?? 0) + e.iron * (staffing ? crewRate(b) : 1), 'iron']; if (e.foodCap) foodCap += e.foodCap; if (e.loyalty) hosp += e.loyalty; }
    for (const [nm, [v, r]] of Object.entries(ex)) put(r, `${nm}s`, v / 60 * (staffing ? 1 : staff)); if (hosp) put('loyalty', 'Hospices', Math.min(6, hosp)); }
  { const gh = k.civic?.guildhall ?? 0, aq = k.civic?.aqueduct ?? 0; if (gh) put('gold', `Guildhalls ×${gh}`, gh * CIVIC_FX.guildhall.gold / 60); if (aq) cap += aq * CIVIC_FX.aqueduct.homes; }
  const ed = k.edict;
  for (const type of ['farm', 'lumber', 'quarry'] as const) {
    const change = edictYield(k, type);
    if (change) put(B[type].out!, EDICTS[ed].name, (sums[type] ?? 0) * change);
  }
  put('food', 'Keep gardens', 0.4); put('timber', 'Keep woodlot', ECON16.woodlot); put('gold', 'Keep tolls', 0.12); put('learning', 'Court scribes', 0.6);
  put('food', `${k.pop} people eat`, -0.045 * k.pop);
  if (famine < 1 && !econCfg.legacy) put('food', 'Hard winter: cold hearths, hungry mouths', -0.045 * k.pop * ((hasGranary ? CALAMITY.winter.eatGranary : CALAMITY.winter.eat) - 1));
  if (wk[1] === 1) put('gold', 'Painters\' commissions', 25 / 60);
  if (townhouses && !s.multiplayer) { // townhouses eat more, and while fed they pay it back in gold and learning
    if (k.unfed) parts.food.push([`${townhouses} hungry townhouses: no gold or learning until ${TOWNHOUSE.refill} food`, 0]);
    else { put('food', `Townhouses ×${townhouses} eat well`, -townhouses * TOWNHOUSE.eat / 60); put('gold', `Fed townhouses ×${townhouses}`, townhouses * TOWNHOUSE.gold / 60); put('learning', `Fed townhouses ×${townhouses}`, townhouses * TOWNHOUSE.learn / 60); } }
  if (hasBoon(k, 'patron')) foodCap += BOON_FX.store;
  if (projOf(s, k.id, 'marble')) put('stone', 'Marble from the hill', 25 / 60); // The Painters' Academy
  const tax = taxTerms(k);
  put('gold', ['Light taxes', 'Fair taxes', 'Heavy taxes'][k.tax], tax.income);
  let uf = 0, ug = 0, nc = 0; for (const c of armyRoster(s, k.id)) { uf += U[c.type].food; ug += U[c.type].gold; nc++; }
  put('food', `${nc} companies eat`, -uf); put('gold', 'Soldiers\' pay', -ug); put('gold', 'University salaries', -0.5 * unis);
  // the new learning of the Renaissance needs patrons: gold has a use to the very end
  if (k.researching && TECH[k.researching].era === 3) put('gold', 'Patrons of the new learning', -0.9);
  const sum = (key: string) => parts[key].reduce((a, p) => a + p[1], 0);
  { const g = parts.gold.filter(p => p[1] > 0).reduce((a, p) => a + p[1], 0); if (has(k, 'banking')) put('gold', 'Banking', g * 0.25); if (ed === 'fairs') put('gold', 'Market Fairs', g * 0.25); if (ed === 'works') put('gold', 'Great Works', -g * 0.2); }
  const lmul = (has(k, 'scholasticism') ? 0.25 : 0) + (has(k, 'printing_press') ? 0.4 : 0); let endowG = 0; /* gold a second the endowed scholars cost (or would) */
  { const base = sum('learning'); if (lmul) put('learning', has(k, 'printing_press') ? 'Printed books' : 'Scholasticism', base * lmul); if (ed === 'scholars') put('learning', 'Scholars\' Peace', base * 0.25); if (ed === 'harvest') put('learning', 'Harvest Edict', -base * 0.2);
    // road perks and The Flowering's works
    if (k.road === 'learning') put('learning', 'Road of the Book', base * ROAD_PERK.book.learn);
    if (k.road === 'cathedral' && k.researching === 'cathedral_architecture') put('learning', 'Road of the Spire', base * (1 / ROAD_PERK.spire.arch - 1));
    if (k.civic?.charter_learning && k.road === 'learning') put('learning', `Charter of the scriptorium ×${k.civic.charter_learning}`, base * CHARTER.fx.learning * k.civic.charter_learning);
    if (hasBoon(k, 'patron')) put('learning', 'Patronage', base * BOON_FX.study); if ((k.rushUntil ?? 0) > s.time) put('learning', 'Royal favour', base * RUSH_FX.learn);
    if (k.civic?.wing) put('learning', `Library wings ×${k.civic.wing}`, base * 0.05 * k.civic.wing);
    { const mn = projOf(s, k.id, 'manuscript'); if (mn) put('learning', `Lost manuscripts ×${mn}`, base * mn * ((k.road ?? (k.human ? '' : k.ai.aim)) === 'learning' ? 0.1 : 0.05)); }
    if (wk[0] === 0) put('learning', 'The Great Library', base * 0.15); if (wk[2] === 0) put('learning', 'The Observatory', base * 0.2);
    endowG = base * ENDOW.share * ENDOW.price; if (k.endow && k.researching && k.res.gold > endowFloor(s, k) && !demandCardUp(s)) { put('learning', 'Endowed scholars', base * ENDOW.share); put('gold', 'Endowed scholars', -endowG); } }
  if (!s.multiplayer && k.id===0 && s.dominion?.house) {
    const house=HOUSES[s.dominion.house];
    const gross=parts[house.resource].reduce((n,[,v])=>n+Math.max(0,v),0);
    put(house.resource,house.name,gross*house.bonus);
  }
  { const r = rulerOf(k), d = s.decree; const gross = (key: string) => parts[key].reduce((n, [, v]) => n + Math.max(0, v), 0);
    if (r) for (const key of ['food', 'timber', 'gold', 'learning'] as const) if (r[key]) put(key, r.trait, gross(key) * (r[key]! - 1));
    if (d === 'lean') put('food', DECREES.lean.name, -(sums.farm ?? 0) * (1 - DECREE_FX.lean));
    if (d === 'winter') { put('stone', DECREES.winter.name, gross('stone') * (DECREE_FX.ore - 1)); put('iron', DECREES.winter.name, gross('iron') * (DECREE_FX.ore - 1)); }
    if (d === 'opengold') put('gold', DECREES.opengold.name, gross('gold') * (DECREE_FX.goldMul - 1));
    if (d === 'quills') { put('learning', DECREES.quills.name, gross('learning') * (DECREE_FX.quills - 1)); put('gold', DECREES.quills.name, -gross('gold') * (1 - DECREE_FX.quillGold)); } }
  if (famine < 1) parts.food.push(['Hard winter (farms)', 0]);
  if (staff < 1) for (const key of ['food', 'timber', 'stone', 'iron', 'gold', 'learning']) parts[key].push([`Only ${Math.round(staff * 100)}% of jobs filled`, 0]);
  // loyalty
  put('loyalty', 'The crown\'s due', 55); put('loyalty', ['Light taxes', 'Fair taxes', 'Heavy taxes'][k.tax], tax.loyalty);
  if (cottages) put('loyalty', 'Where the cottages stand', happy / cottages);
  put('loyalty', 'Monasteries', Math.min(5, monasteries)); put('loyalty', 'Cathedral rising', cathedralStage * 2);
  if (has(k, 'folk_moots')) put('loyalty', 'Folk moots', 8);
  if (ed === 'war') put('loyalty', 'War Footing', -8);
  if (k.starving) put('loyalty', 'Starvation', -25);
  if (s.time < k.plagueUntil) put('loyalty', 'Plague', countOf(s, k.id, 'infirmary', true) ? -10 : -14);
  put('loyalty', 'War weariness', -Math.min(20, k.weariness)); put('loyalty', 'Festivals & favours', Math.min(FAVOUR_MAX, k.loyBuff));
  if (owed) put('loyalty', 'Unpaid wages', -ARREARS.loy[owed - 1]);
  { const idle0 = Math.max(0, k.pop - need); if (!econCfg.legacy && idle0 > LABOUR.settle) put('loyalty', `${idle0 - LABOUR.settle} idle hands beyond the labourers' work`, -Math.min(LABOUR.idleLoyMax, (idle0 - LABOUR.settle) * LABOUR.idleLoy)); }
  if (k.unrest) put('loyalty', 'The court changed its road', -k.unrest);
  if (k.grudge) put('loyalty', 'Grumbling over the cathedral works', -k.grudge);
  if (k.tributary !== undefined && s.kingdoms[k.tributary]) { const inc = parts.gold.filter(p => p[1] > 0).reduce((a, p) => a + p[1], 0); k.tribRate = Math.max(TRIBUTE.tributary.floor[Math.min(3, k.era)] / 60, inc * TRIBUTE.tributary.share); put('gold', `Tribute to ${s.kingdoms[k.tributary].name} (${Math.round(TRIBUTE.tributary.share * 100)}% of income)`, -tributaryRate(k)); put('loyalty', 'A tributary of another crown', -TRIBUTE.tributary.loy); }
  if (wk[0] === 1) put('loyalty', 'The Great Library, open to all', 6); if (wk[1] === 0) put('loyalty', 'Frescoes in every church', 8);
  if (k.era >= 2) put('loyalty', 'Crowded, restless towns', -Math.max(0, Math.min(22, (k.pop - 40) * 0.4 - markets * 2.5)));
  if ((k.rallyUntil ?? 0) > s.time) { const cur = sum('loyalty'); if (cur < RAZE.floor) put('loyalty', 'The people rally to rebuild', RAZE.floor - cur); }
  // people beyond the jobs are not wasted: they turn labourer and speed every building site, upgrade and the cathedral's masons
  const idle = Math.max(0, k.pop - need), labour = econCfg.legacy ? 1 : 1 + Math.min(LABOUR.max, idle * LABOUR.per);
  parts.pop.push(['Homes', cap]);
  put('pop', 'Local farm', localHousing);
  parts.pop.push(['Jobs to fill', -need]); if (idle) parts.pop.push([`Idle hands, now labourers (building +${Math.round((labour - 1) * 100)}% faster)`, idle]);
  return {
    ...(staffing && {staffing}),
    net: { food: sum('food'), timber: sum('timber'), stone: sum('stone'), iron: sum('iron'), gold: sum('gold') }, learning: sum('learning'),
    popCap: cap + localHousing, need, staff, loyTarget: Math.max(0, Math.min(100, sum('loyalty'))), foodCap, capCompanies: armyCap(k, barracks, frontierFarm), frontierFarm, parts, idle, labour, endow: endowG,
  };
}

// ---- plague moves from cottage to cottage: crowded rows carry it, infirmaries contain it
const infirmaryNear = (s: State, k: Kingdom, b: Building) => s.buildings.some(o => o.owner === k.id && (o.type === 'infirmary' || !!tierDef(o)?.extra?.hospice) && isDone(o) && Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) <= CALAMITY.plague.near);
export const sickCottages = (s: State, k: number) => s.buildings.filter(b => b.owner === k && b.type === 'cottage' && (b.sick ?? 0) > 0).length;
function startPlague(s: State, k: Kingdom) {
  const cots = s.buildings.filter(b => b.owner === k.id && b.type === 'cottage' && isDone(b)); const anyInf = countOf(s, k.id, 'infirmary', true) > 0;
  if (!cots.length) { k.plagueUntil = s.time + (anyInf ? 15 : 32); toast(s, k.id, anyInf ? 'Your herbalists blunt the worst of it.' : 'Your people are dying. An infirmary would have halved the toll.', 'bad', undefined, undefined, 'ev_plague', 'Plague'); return; }
  // it arrives where the houses are packed tightest
  const dense = cots.map(b => ({ b, n: around(s, b).cottage + rnd(s) * 0.9 })).sort((a, b) => b.n - a.n); const seeds = dense.slice(0, cots.length > 8 ? 2 : 1).map(d => d.b);
  for (const b of seeds) b.sick = s.time; k.plagueUntil = s.time + CALAMITY.plague.maxLen; k.plagueAcc = 0; k.plagues = (k.plagues ?? 0) + 1;
  // a plague takes at most a share of the people it finds (less for a first plague, less with an infirmary), so it bites but never empties the realm
  k.plagueDead = 0; k.plagueCap = Math.max(2, Math.round(k.pop * (k.plagues <= 1 ? CALAMITY.plague.capFirst : anyInf ? CALAMITY.plague.capInf : CALAMITY.plague.cap)));
  toast(s, k.id, `Plague has reached ${seeds.length > 1 ? 'two of your cottages' : 'one of your cottages'}. It spreads to the houses that touch them and may take up to ${k.plagueCap} of your ${k.pop} people; no settlers come while it lasts. Houses near an infirmary rarely catch it and mend twice as fast.${anyInf ? '' : ' You have no infirmary.'}`, 'bad', seeds[0].x, seeds[0].y, 'ev_plague', 'Plague');
  if (k.human) chronicle(s, 'Plague came to your realm.', 'bad');
}
function plagueStep(s: State, k: Kingdom) {
  if (s.time >= k.plagueUntil) { for (const b of s.buildings) if (b.owner === k.id && b.sick !== undefined) b.sick = undefined; return; }
  const P = CALAMITY.plague, cots = s.buildings.filter(b => b.owner === k.id && b.type === 'cottage'), mild = (k.plagues ?? 1) <= 1 ? P.first : 1; // the first plague is milder
  if (!cots.some(b => b.sick !== undefined)) { if (k.pop > 4) k.pop -= 1; return; } // an old save, or a realm without cottages: the old, even toll
  let sick = 0;
  for (const b of cots) { if ((b.sick ?? 0) <= 0) continue; if (b.sick === s.time) { sick++; continue; } const near = infirmaryNear(s, k, b);
    if (s.time - b.sick! > (near ? P.sickNear : P.sick)) { b.sick = -1; continue; } sick++;
    for (const [dx, dy] of N8) { const o = bAtXY(s, b.x + dx, b.y + dy); if (!o || o.owner !== k.id || o.type !== 'cottage' || o.sick !== undefined) continue; if (rnd(s) < (infirmaryNear(s, k, o) ? P.spreadNear : P.spread) * mild) { o.sick = s.time; } } }
  const bare = !countOf(s, k.id, 'infirmary', true); // without any infirmary the sick houses lose people faster
  // each sick house loses a person every deathEvery seconds (faster with no infirmary at all), but never more than one every few seconds in all, and never past the plague's toll
  k.plagueAcc = Math.min(P.deathEvery * P.maxPer5s, (k.plagueAcc ?? 0) + 5 * sick * mild * (bare ? P.deathEvery / P.deathBare : 1)); const cap = k.plagueCap ?? Math.max(2, Math.round(k.pop * P.cap));
  while (k.plagueAcc >= P.deathEvery) { k.plagueAcc -= P.deathEvery; if (k.pop > 6 && (k.plagueDead ?? 0) < cap) { k.pop--; k.plagueDead = (k.plagueDead ?? 0) + 1; } }
  if (sick && throttled(s, k, 'plagueNews', 30)) toast(s, k.id, `Plague: ${sick} ${sick === 1 ? 'house' : 'houses'} sick, ${k.plagueDead ?? 0} dead so far (it will take at most ${cap}).${bare ? ' An infirmary would contain it.' : ''}`, 'warn');
  if (!sick) { k.plagueUntil = s.time; for (const b of cots) b.sick = undefined; toast(s, k.id, `The plague has burned itself out. It took ${k.plagueDead ?? 0} ${(k.plagueDead ?? 0) === 1 ? 'life' : 'lives'}; settlers will come again now.`, 'good'); }
}

// Apply every multiplier to the same rate. A raid slows even an unpaid scholar,
// but can never erase a second of work or send the research bar backwards.
export const WAR_DRAG = 0.35;
/** How far unpaid wages have gone: 0 (paid) to 3. See ARREARS in data.ts. */
export const arrearsLevel = (k: Kingdom) => ARREARS.at.filter(t => (k.arrears ?? 0) >= t).length;
/** Seconds until the treasury is empty at this rate (Infinity while it holds or grows). */
export const dryIn = (k: Kingdom) => k.rates.net.gold < -1e-6 && k.res.gold > 0.5 ? k.res.gold / -k.rates.net.gold : Infinity;
function treasury(s: State, k: Kingdom, r: Rates) {
  const was = arrearsLevel(k), broke = k.res.gold <= 0.5 && r.net.gold < 0;
  k.arrears = broke ? Math.min((k.arrears ?? 0) + DT, ARREARS.at[2]) : Math.max(0, (k.arrears ?? 0) - 3 * DT);
  if (!k.arrears) k.arrears = undefined;
  const now = arrearsLevel(k);
  if (now > was) { toast(s, k.id, [`Wages are unpaid: ${ARREARS.loy[0]} less loyalty. Sell goods, ease spending or raise taxes.`, `Still unpaid: ${ARREARS.loy[1]} less loyalty, training stops and soldiers begin to desert.`, `Long unpaid: ${ARREARS.loy[2]} less loyalty and your universities shut their doors.`][now - 1], 'bad', undefined, undefined, undefined, undefined, { a: 'chip:gold', label: 'Gold' }); }
  else if (!broke && dryIn(k) < ARREARS.warn && throttled(s, k, 'dry', 150)) toast(s, k.id, `Your treasury runs dry in about ${Math.ceil(dryIn(k))}s. Unpaid wages cost loyalty, then soldiers.`, 'warn', undefined, undefined, undefined, undefined, { a: 'chip:gold', label: 'Gold' });
}
export const warSlowed = (s: State, k: Kingdom) => s.time - (k.ai.razedAt ?? -1e9) < 120 && s.war[k.id].some(Boolean);
export function researchRate(s: State, k: Kingdom, techId = k.researching) {
  const unpaid = techId && TECH[techId].era === 3 && k.res.gold <= 0;
  const difficulty = k.human ? 1 : RIVAL_LEARN[s.difficulty] * withHuman(s, 'learn');
  const local = practicalStudy(s, k, techId)?.active ? 1 + PRACTICE_BONUS : 1;
  return k.rates.learning * local * (unpaid ? 0.5 : 1) * lateMul(s) * difficulty * (warSlowed(s, k) ? 1 - WAR_DRAG : 1);
}
function econ(s: State, k: Kingdom) {
  if ((s.tick + (s.multiplayer ? 0 : k.id)) % 5 === 0) k.rates = computeRates(s, k);
  const r = k.rates;
  // Production never fills a store past its cap. What was bought or rewarded above it is kept until spent.
  const yardCap = storeCap(s, k); let wasted: ResKey[] = [];
  for (const key of RES) {
    const was = k.res[key]; let v = Math.max(0, was + r.net[key] * DT);
    const cap = key === 'food' ? r.foodCap : key === 'gold' || econCfg.legacy ? Infinity : yardCap;
    if (v > was && v > cap) { v = Math.max(was, cap); wasted.push(key); }
    k.res[key] = v;
  }
  if (k.vassalOf !== undefined && !s.multiplayer) payTribute(s, k);
  // a full larder: food above the cap is lost, so say so once, and let it draw settlers faster (or be eaten at a feast, or sold)
  const larderFull = k.res.food >= r.foodCap - 0.5;
  if (wasted.includes('food') && r.net.food > 0.02 && !k.warn.foodwaste) { k.warn.foodwaste = s.time; toast(s, k.id, 'The larder is full and food is going to waste. Hold a feast, sell it at a market, or build a granary. A full larder also draws settlers faster.', 'warn', undefined, undefined, undefined, undefined, k.human ? fullUse(s, k, 'food') : undefined); }
  if (!s.multiplayer) {
    if (k.res.food < TOWNHOUSE.empty) k.unfed = true; else if (k.unfed && k.res.food >= TOWNHOUSE.refill) k.unfed = undefined;
    treasury(s, k, r);
    if (hasBoon(k, 'guild') && s.time >= (k.specAt ?? 0)) { k.specAt = s.time + BOON_FX.spec; if ((k.freeSpec ?? 0) < BOON_FX.specMax) { k.freeSpec = (k.freeSpec ?? 0) + 1; toast(s, k.id, 'Your guilds offer a free specialisation: tap a building to use it.', 'good'); } }
    if (s.tut < 0 && boonDue(k)) { if (!k.human || s.headless) grantBoon(s, k, aiBoon(s, k)); else if (s.time - (k.boonAt ??= s.time) >= BOON_FX.wait) grantBoon(s, k, aiBoon(s, k)); }
  }
  if (!econCfg.legacy) { // standing orders at the market sell what piles up; the yards hold only so much
    if (k.sellAbove && (s.tick + k.id) % 25 === 11) for (const g of TRADE_RES) { const top = g === 'food' ? foodReserve(k) : k.sellAbove; if (k.res[g] >= top + tradeLot(k) && !trade(s, k, g, false)) break; }
    if (k.buyStone && (s.tick + k.id) % 5 === 2) masonsBuy(s, k);
    if (!s.multiplayer && k.human && !s.headless && (s.tick + k.id) % 25 === 4) idleGoldHint(s, k);
    const cap = yardCap; for (const g of ['timber', 'stone', 'iron'] as ResKey[]) if (wasted.includes(g)) { if (r.net[g] > 0 && (k.warn['full' + g] === undefined || s.time - k.warn['full' + g] > 240)) { k.warn['full' + g] = s.time; toast(s, k.id, `Your yards are full: ${g} is going to waste (${cap} is all you can store). A granary stores goods too; a standing order at the market sells the surplus; great works at the keep spend it.`, 'bad', undefined, undefined, undefined, undefined, k.human ? fullUse(s, k, g) : undefined); } } }
  if (k.mkt) for (const g of TRADE_RES) { const p = k.mkt[g]; if (p) k.mkt[g] = Math.abs(p) <= DT / TRADE.recover ? 0 : p - Math.sign(p) * DT / TRADE.recover; } // prices recover
  if (k.unrest) k.unrest = Math.max(0, k.unrest - 0.05 * DT);
  if (k.grudge) k.grudge = Math.max(0, k.grudge - 0.05 * DT);
  if (k.human && (s.tick + k.id) % 50 === 0) { let n = 0; for (const b of s.buildings) if (b.owner === k.id) n++; k.peakB = Math.max((k.peakB ?? 0) * 0.999, n); } /* the most the town has stood (slowly forgotten), to tell a razing */
  if ((k.rallyUntil ?? 0) > s.time) k.loyalty = Math.max(k.loyalty, RAZE.floor); /* the people rally to rebuild: no riots */
  if (k.debt && s.time >= (k.debtAt ?? 0)) payDebt(s, k);
  if (k.tributary !== undefined) { const f = s.kingdoms[k.tributary]; if (!f || !f.alive || s.war[k.id][f.id]) k.tributary = undefined;
    else if (k.res.gold <= 0.5 && r.net.gold < 0) { k.tributary = undefined; toast(s, k.id, `Your treasury is empty: the payments to ${f.name} have stopped, and with them the tributary. Expect a new demand.`, 'bad'); }
    else { f.res.gold += tributaryRate(k) * DT; s.truce[k.id][f.id] = s.truce[f.id][k.id] = Math.max(s.truce[k.id][f.id], s.time + 60); } }
  const wasStarving = k.starving; k.starving = k.res.food <= 0 && r.net.food < 0;
  if (k.starving && !wasStarving) { toast(s, k.id, 'The granaries are empty. Your people are starving.', 'bad'); }
  // people
  k.popAcc += DT;
  if (k.starving) { if (k.popAcc >= 6) { k.popAcc = 0; k.pop = Math.max(2, k.pop - 1); } }
  else if (k.pop > r.popCap) { if (k.popAcc >= 4) { k.popAcc = 0; k.pop--; } }
  else if (k.pop < r.popCap && k.res.food > 15 && k.loyalty >= 25 && (econCfg.legacy || ((r.idle ?? 0) < LABOUR.settle && s.time >= k.plagueUntil))) { /* and none come to a plague town */ /* settlers come for work: not while ten already have none */ if (k.popAcc >= (k.loyalty > 70 ? 4 : 5.5) * (larderFull && !econCfg.legacy ? 0.6 : 1)) { k.popAcc = 0; k.pop++; } }
  else k.popAcc = 0;
  if (econCfg.legacy) { if (s.time < k.plagueUntil && s.tick % 25 === 0 && k.pop > 4) k.pop -= 1; } else if (s.tick % 25 === (k.id * 3) % 25) plagueStep(s, k);
  k.loyalty += Math.sign(r.loyTarget - k.loyalty) * Math.min(Math.abs(r.loyTarget - k.loyalty), 1.2 * DT);
  k.weariness = Math.max(0, k.weariness - 0.06 * DT); k.loyBuff = Math.max(0, Math.min(FAVOUR_MAX, k.loyBuff) - 0.05 * DT);
  // unrest
  if (k.loyalty < 35 && throttled(s, k, 'unrest', 45)) { if (k.loyalty < 25) toast(s, k.id, 'Mobs are burning buildings. Tap the heart at the top: it says what is pulling loyalty down and what lifts it.', 'bad', undefined, undefined, 'ev_revolt', 'Revolt!'); else toast(s, k.id, loyaltyNudge(k), 'bad'); } else if (k.human && (k.loyalty < LOYALTY.low || (loyaltyFalling(k) && k.loyalty < 60)) && throttled(s, k, 'loynudge', LOYALTY.nudgeGap)) toast(s, k.id, loyaltyNudge(k), 'warn');
  if (k.loyalty < 25) { k.revoltT += DT; if (k.revoltT > 22) { k.revoltT = 0; const own = s.buildings.filter(b => b.owner === k.id && b.type !== 'keep' && b.type !== 'cathedral'); if (own.length) { const b = own[Math.floor(rnd(s) * own.length)]; toast(s, k.id, `Rioters burned a ${B[b.type].name}.`, 'bad', b.x, b.y); k.stats.lost++; removeBuilding(s, b); } } } else k.revoltT = 0;
  // research
  if (k.researching) {
    const unpaid = TECH[k.researching].era === 3 && k.res.gold <= 0;
    if (unpaid && throttled(s, k, 'patrons', 60)) toast(s, k.id, 'Your patrons are unpaid. Renaissance studies crawl at half speed until there is gold again.', 'warn');
    k.rprog += researchRate(s, k) * DT; const t = TECH[k.researching]; if (t.final) flowerWorks(s, k);
    if (k.rprog >= techCost(s, k.researching)) {
      k.spare = (k.spare ?? 0) + k.rprog - techCost(s, k.researching); // carried into the next study
      k.techs.push(k.researching); k.rprog = 0;
      if (t.advance) { k.era++; chronicle(s, `${k.name} entered the ${ERA_NAMES[k.era]}.`, 'era'); toast(s, k.id, ['', 'Stone keeps rise and lords swear oaths. Plague now travels the roads.', 'Castles, cathedrals and crowded towns. Keep your people content.', 'Printing, banking and patrons to be paid. The last race has begun.'][k.era], 'good', undefined, undefined, 'era_' + k.era, ERA_NAMES[k.era]); if (!k.human) toast(s, 0, `${k.name} entered the ${ERA_NAMES[k.era]}.`, 'info'); }
      else toast(s, k.id, `${t.name} mastered. Choose a new study.`, 'good');
      if (k.researching === 'fortification') for (const b of s.buildings) if (b.owner === k.id && (b.type === 'keep' || b.type === 'wall' || b.type === 'tower')) { b.hp *= 1.6; b.maxHp *= 1.6; }
      k.researching = null;
    }
  }
  // calamities, announced well ahead with something to do about them (the mission tracker shows it as an objective)
  if (!k.calWarned && s.time > k.nextCalamity - (econCfg.legacy ? 25 : CALAMITY.warn)) {
    k.calWarned = true; k.calamity = k.era >= 1 && rnd(s) < 0.5 ? 'plague' : 'famine'; k.calFood = CALAMITY.winter.readyFood;
    if (k.calamity === 'plague') toast(s, k.id, 'Plague warning. Build an infirmary near your cottages.', 'warn');
    else if (countOf(s,k.id,'granary',true)) toast(s,k.id,'Winter is coming. Your granary is ready.','info');
    else if (k.res.food >= k.calFood) toast(s,k.id,`Winter is coming. Keep ${k.calFood} food in reserve.`,'info');
    else toast(s,k.id,`Winter warning. Store ${k.calFood} food or build a granary.`,'warn');
  }
  if (s.time > k.nextCalamity) {
    if (econCfg.legacy) { if (k.calamity === 'plague') k.plagueUntil = s.time + (countOf(s, k.id, 'infirmary', true) ? 15 : 32); else k.famineUntil = s.time + 40; }
    else if (k.calamity === 'plague') startPlague(s, k);
    else { const gran = countOf(s, k.id, 'granary', true) > 0, ready = gran || k.res.food >= (k.calFood ?? CALAMITY.winter.readyFood); const lost = Math.round(k.res.food * (gran ? CALAMITY.winter.spoilGranary : CALAMITY.winter.spoil));
      k.res.food -= lost; k.famineUntil = s.time + CALAMITY.winter.len; if (ready) k.loyBuff += 4;
      toast(s, k.id, `${lost ? `Frost and rats spoiled ${lost} food. ` : ''}${gran ? 'Your granary keeps most of it safe and the fields suffer less.' : 'Farms yield little and the cold makes everyone eat more. A granary would have kept more.'}${ready ? ' The people trust your full stores: +4 loyalty.' : ''}`, 'bad', undefined, undefined, 'ev_famine', 'A hard winter'); }
    k.nextCalamity = s.time + 170 + rnd(s) * 90; k.calWarned = false;
  }
  if ((!k.human || s.headless) && (s.tick + k.id * 7) % 25 === 0) aiEconomy(s, k); // rivals feast, trade, upgrade and choose works by the same rules
  // training
  if (k.training.length && (s.multiplayer || arrearsLevel(k) < 2)) { // nobody drills unpaid
    // No successor gets the same tick as the trainee it just replaced.
    let active = Math.min(k.training.length, trainingLanes(s,k));
    for (let i=0; i<active;) {
      const q = k.training[i];
      q.t -= trainingStep(k, s.time);
      if (q.t > 1e-8) { i++; continue; }
      k.training.splice(i,1);
      active--;
      joinBanner(s,k,spawnCompany(s,k,q.type));
    }
  }
}

export function availableTechs(k: Kingdom): string[] {
  const eraCount = k.techs.filter(t => TECH[t].era === k.era && !TECH[t].advance).length;
  return Object.keys(TECH).filter(id => { const t = TECH[id];
    if (k.techs.includes(id) || t.era > k.era) return false; if (t.excl && k.techs.includes(t.excl)) return false;
    if (t.req && !t.req.every(r => k.techs.includes(r))) return false; if (t.advance && (t.era !== k.era || eraCount < ADVANCE_NEEDS)) return false; return true; });
}
// Only offer studies with a working benefit under the shared victory rules.
export const matchStudy = (id: string) => id !== 'herbalism' && id !== 'cathedral_architecture' && id !== 'the_flowering';
export function setResearch(s: State, k: Kingdom, id: string) {
  if (s.multiplayer && !matchStudy(id)) return false;
  if (!availableTechs(k).includes(id)) return false;
  if (k.researching !== id) { const begun = k.kept?.[id] !== undefined;
    if (k.researching && k.rprog > 0) (k.kept ??= {})[k.researching] = k.rprog; // a study set aside keeps its progress
    k.researching = id; k.rprog = (k.kept?.[id] ?? 0) + (k.spare ?? 0); k.spare = 0; if (k.kept) delete k.kept[id];
    if (TECH[id].final && !begun) { k.actFrom ??= 0; chronicle(s, `${k.name} began The Flowering.`, 'wonder'); if (!k.human) toast(s, 0, `${k.name} has begun The Flowering, a golden age of learning!`, 'warn', k.hx, k.hy); } }
  k.autoStudy = undefined; if (k.rq) k.rq = k.rq.filter(q => q !== id);
  return true;
}
// ---- the study queue (up to three after the current one), and scholars who pick the road's next study after 10 idle seconds
export const RQ_MAX = 3;
export function queueStudy(k: Kingdom, id: string): boolean { const q = k.rq ??= []; const i = q.indexOf(id); if (i >= 0) { q.splice(i, 1); return false; } if (q.length >= RQ_MAX || id === k.researching || k.techs.includes(id)) return false; q.push(id); return true; }
const ROAD_STUDY: Record<string, string[]> = {
  conquest: ['militia_drill', 'fletching', 'iron_working', 'siege_engineering', 'knighthood', 'fortification', 'crop_rotation', 'forestry', 'masonry', 'guilds'],
  cathedral: ['masonry', 'crop_rotation', 'guilds', 'cathedral_architecture', 'forestry', 'iron_working', 'scriptoria', 'herbalism', 'banking'],
  learning: ['scriptoria', 'crop_rotation', 'guilds', 'universities', 'forestry', 'herbalism', 'printing_press', 'banking', 'the_flowering'],
  '': ['crop_rotation', 'forestry', 'masonry', 'scriptoria', 'guilds', 'iron_working', 'herbalism', 'fletching', 'universities', 'banking'],
};
/** Studies that belong to one road: auto-study never picks them for a realm on another road (or on none). */
const SIGNATURE: Record<string, string[]> = { conquest: ['knighthood', 'siege_engineering', 'fortification'], cathedral: ['cathedral_architecture'], learning: ['universities', 'printing_press', 'the_flowering'] };
function studyQueue(s: State, k: Kingdom) {
  if (k.researching) { k.idleAt = undefined; return; }
  const av = availableTechs(k); if (!av.length) return;
  while (k.rq && k.rq.length) { const id = k.rq.shift()!; if (av.includes(id)) { setResearch(s, k, id); toast(s, 0, `Your scholars turn to ${TECH[id].name}, the next study in your queue.`, 'info'); return; } }
  if (k.idleAt === undefined) { k.idleAt = s.time; return; } if (k.id === 0 && !k.chosen) return; if (s.time - k.idleAt < (k.id === 0 ? 45 : s.tut >= 0 ? 30 : 10)) return; /* the first study is always the player's choice; later the scholars wait 45 s */ // round 9: the tutorial used to hold the scholars idle for ever; now they wait 30 s for the player's choice there
  // never a study that forbids another for good, never the last great work unasked; the road's own studies first, then the cheapest
  const road = ((s as any).mis?.road ?? '') as string; const ok = av.filter(id => !TECH[id].excl && (!TECH[id].final || road === 'learning') && (k.id !== 0 || !/plague/i.test(TECH[id].desc)));
  const plague = k.calWarned && k.calamity === 'plague' && !countOf(s, k.id, 'infirmary') ? ['herbalism'] : []; // a plague on the roads: the infirmary's study first
  // the next age first on every road (an age opens everything else); the fallback never takes another road's signature study
  const adv = ok.filter(id => TECH[id].advance), foreign = Object.keys(SIGNATURE).filter(r => r !== road).flatMap(r => SIGNATURE[r]).filter(id => !(SIGNATURE[road] ?? []).includes(id));
  const pref = [...plague, ...adv, ...(ROAD_STUDY[road] ?? ROAD_STUDY[''])]; let pick = pref.find(id => ok.includes(id)) ?? ok.filter(id => !TECH[id].advance && !foreign.includes(id)).sort((a, b) => techCost(s, a) - techCost(s, b))[0];
  // the next age must never be out of reach: when only another road's studies (or one of a forbidding pair) are left
  // and the age still wants one more, take the cheapest of those, and say why
  let why = '';
  if (!pick && !adv.length && k.era < 3) { const need = k.techs.filter(id => TECH[id].era === k.era && !TECH[id].advance).length < ADVANCE_NEEDS;
    const any = av.filter(id => !TECH[id].advance && !TECH[id].final && TECH[id].era === k.era).sort((a, b2) => (TECH[a].excl ? 1 : 0) - (TECH[b2].excl ? 1 : 0) || techCost(s, a) - techCost(s, b2));
    if (need && any.length) { pick = any[0]; why = ` It is not a study of your road, but one more study of this age is needed to open the ${ERA_NAMES[k.era + 1]}.`; } }
  // round 9: scholars are never left idle: when nothing above fits (the Renaissance on a road whose signature studies are another's, or only one of a forbidding pair left) the cheapest study there is is taken, and the card says what it forbids
  if (!pick) { const rest = av.filter(id => !TECH[id].final || road === 'learning').sort((a, b2) => (TECH[a].excl ? 1 : 0) - (TECH[b2].excl ? 1 : 0) || techCost(s, a) - techCost(s, b2)); pick = rest[0]; if (pick && TECH[pick].excl) why = ` It forbids ${TECH[TECH[pick].excl!].name} for good if you finish it.`; else if (pick) why = ' Nothing else was open to you.'; }
  if (k.id === 0 && pick && (TECH[pick].excl || /plague/i.test(TECH[pick].desc))) return; /* never a pick with a downside for the player: they wait for a choice */
  if (!pick) return; setResearch(s, k, pick); k.autoStudy = pick; k.idleAt = undefined;
  toast(s, 0, `Your idle scholars took up ${TECH[pick].name} on their own.${why} Open Learn to choose another; nothing is lost if you change it now.`, 'info');
}

// ---------- armies ----------
const trainingStep = (k: Kingdom, now = 0) => DT * (k.edict === 'war' ? 1.4 : 1) * (hasBoon(k, 'army') ? BOON_FX.train : 1) * ((k.rushUntil ?? 0) > now ? RUSH_FX.train : 1);
export function trainingSeconds(k: Kingdom, index = 0, now = 0) {
  const remaining = k.training[index]?.t ?? 0;
  return Math.max(0, Math.ceil((remaining - 1e-8) / trainingStep(k, now))) * DT;
}
export function trainCompany(s: State, k: Kingdom, type: UType): string {
  if (!unlockedU(k, type)) return 'Not yet discovered';
  if (!s.multiplayer && arrearsLevel(k) >= 2) return 'No one will enlist while wages go unpaid. Put gold in the treasury first.';
  if (U[type].barracks && countOf(s, k.id, 'barracks', true) === 0) return 'Needs a barracks';
  { const ai = armyInfo(s, k); if (ai.full) return `Company limit reached: ${ai.raised + ai.training} of ${ai.cap}${ai.training ? ` (${ai.training} in training)` : ''}. ${ai.fix}`; }
  if (k.pop < 5) return 'Too few people to recruit';
  const c = costOfU(k, type); if (!canAfford(k, c)) return 'Not enough resources';
  if (k.smithy?.kits) k.smithy.kits--;
  pay(k, c); k.pop -= 2; k.training.push({ type, t: U[type].time });
  k.rates=computeRates(s,k);
  return '';
}
export function spawnCompany(s: State, k: Kingdom, type: UType) {
  const hp = U[type].hp * (type === 'militia' && has(k, 'militia_drill') ? 1.25 : 1) * (rulerOf(k)?.hp ?? 1);
  const c: Company = { id: s.nextId++, owner: k.id, type, x: k.hx + 0.5 + (rnd(s) - 0.5), y: k.hy + 1.4 + rnd(s) * 0.4, hp, maxHp: hp, order: { kind: 'hold', tx: k.hx, ty: k.hy + 1, k: -1 }, path: [], repath: 0, fight: 0 };
  s.companies.push(c);
  const [sx, sy] = homeSlot(s, k, c);
  if (!walkable(s, c.x, c.y)) { c.x = sx + .5; c.y = sy + .5; }
  c.order = { kind: 'hold', tx: sx, ty: sy, k: -1 };
  toast(s, k.id, `${U[type].name} are ready for orders.`, 'good', k.hx, k.hy);
  if (!s.multiplayer && k.id===0 && k.banners?.reinforce) meetGeneral(s,c);
  else if (k.rally) {
    const others=companiesOf(s,k.id).filter(o=>o!==c && (o.order.kind==='hold'||o.order.kind==='move'));
    const reachable=formationAccess(s,[c]);
    const spots=formationCandidates(s,k.rally.x,k.rally.y).filter(([x,y])=>reachable(c,x,y));
    const dest=spots.find(([x,y])=>others.every(o=>o.order.tx!==x||o.order.ty!==y))??spots[0];
    if(dest) c.order={kind:'move',tx:dest[0],ty:dest[1],k:-1};
    else toast(s,k.id,'Rally point cut off. New troops are waiting at the keep.','warn',k.hx,k.hy);
  }
  return c;
}
export function orderCompany(s: State, c: Company, o: Order) {
  if ((o.kind === 'raid' || o.kind === 'assault' || o.kind === 'attack') && o.k >= 0 && c.owner >= 0 && !s.war[c.owner][o.k]) {
    if (s.multiplayer) return; // Only room diplomacy can change sides.
    declareWar(s, c.owner, o.k);
  }
  if (c.owner===0 && o.kind==='attack' && o.tt==='c' && s.tut>=0) {
    const scout=s.companies.find(e=>e.id===o.id && e.tut);
    if (scout) scout.awaitingOrder=false;
  }
  if(c.billet!==undefined)c.billet=undefined;
  if(c.camped)c.camped=undefined;
  const old = c.order;
  // Keep a returning watch from immediately pursuing the very band it just left.
  if(old.rescue && o===c.then && c.owner===0 && !s.multiplayer)c.returnedFrom=old.id;
  else if(c.returnedFrom!==undefined)delete c.returnedFrom;
  // A repeated order on the same target keeps its windup. A fresh order can
  // disengage immediately, but cannot reset recovery to gain an extra hit.
  if (old.kind !== o.kind || old.id !== o.id || old.tt !== o.tt || old.k !== o.k ||
      (o.kind !== 'attack' && (old.tx !== o.tx || old.ty !== o.ty))) {
    cancelWindup(c);
    c.braceAt = undefined;
  }
  if (o.kind === 'move' || o.kind === 'recall') cancelWindup(c);
  c.order = o; c.path = []; c.repath = 0; c.resume = undefined; c.tgt = undefined; c.stuck = 0; c.pace = undefined; c.form = undefined; c.then = undefined;
  if (!['amove', 'raid', 'assault', 'patrol'].includes(o.kind)) c.cmdAt = s.time; /* a hand order (move, hold, attack this one...): Auto skills leaves the company to you for 20 s */
}
/** Several companies sent to one place together set off so they arrive together: the furthest (or slowest) at full speed, the rest held back to match. */
export function keepTogether(cs: Company[], tx: number, ty: number) {
  if (cs.length < 2) return; const T = Math.max(...cs.map(c => Math.hypot(c.x - tx, c.y - ty) / U[c.type].speed)); if (T <= 0.5) return;
  for (const c of cs) c.pace = Math.max(0.35, Math.min(U[c.type].speed, Math.hypot(c.x - tx, c.y - ty) / T));
}
function formationCandidates(s: State, tx: number, ty: number, firm = false, radius = 4) {
  const slots: [number, number, number][] = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const x = tx + dx, y = ty + dy, i = y * s.w + x;
    if (!walkable(s, x, y) || s.bAt[i] || s.camps?.some(q => q.x === x && q.y === y)) continue;
    const soft = firm ? (s.terrain[i] === T.FORD ? 6 : s.terrain[i] === T.FOREST ? 3 : 0) : 0;
    slots.push([x, y, dx * dx + dy * dy * 1.1 + (dy < 0 ? 0.05 : 0) + soft]);
  }
  return slots.sort((a, b) => a[2] - b[2]);
}
/** n distinct free tiles around a target, nearest first, so a group stands in formation instead of on one spot. */
export function formationSlots(s: State, tx: number, ty: number, n: number, firm = false): [number, number][] {
  const out = formationCandidates(s, tx, ty, firm).slice(0, n).map(v => [v[0], v[1]] as [number, number]);
  while (out.length < n) out.push(out[0] ?? [Math.max(0, Math.min(s.w - 1, tx)), Math.max(0, Math.min(s.h - 1, ty))]); return out;
}
// One flood per connected group for this order. Use the same steps and
// impassable walls as findPath, without running A* for every possible slot.
export function formationAccess(s: State, cs: Company[]) {
  const regions = new Map<number, Int32Array>();
  for (const c of cs) {
    let area = regions.get(c.owner);
    if (!area) regions.set(c.owner, area = new Int32Array(s.w * s.h));
    const start = Math.floor(c.y) * s.w + Math.floor(c.x);
    if (area[start] || !walkable(s, c.x, c.y)) continue;
    // A neutral wall built under a company can be left but not re-entered.
    if (s.bAt[start] && buildingStepCost(s, c.owner, s.bAt[start]) === Infinity) continue;
    const queue = [start];
    area[start] = start + 1;
    for (const i of queue) {
      const x = i % s.w, y = Math.floor(i / s.w);
      for (const [dx, dy] of N8) {
        const nx = x + dx, ny = y + dy, j = ny * s.w + nx;
        if (area[j] || !canStep(s, x, y, nx, ny)) continue;
        if (s.bAt[j] && buildingStepCost(s, c.owner, s.bAt[j]) === Infinity) continue;
        area[j] = area[start];
        queue.push(j);
      }
    }
  }
  return (c: Company, x: number, y: number) => {
    const area = regions.get(c.owner)!;
    const id = area[Math.floor(c.y) * s.w + Math.floor(c.x)];
    return id ? area[y * s.w + x] === id : canReach(s, c, x, y);
  };
}
/** Keep the front rank between a target and the archers and siege train.
 * Sort only the nearest reachable footprint. Sorting the entire search
 * radius could send the front rank several tiles past the destination. */
export function orderGroup(s: State, cs: Company[], kind: 'move' | 'amove' | 'hold' | 'guard' | 'patrol', tx: number, ty: number, extra: Partial<Order> = {}) {
  const assigned=planGroup(s,cs,kind,tx,ty,extra);
  for(const {c,o} of assigned)orderCompany(s,c,o);
  if(kind==='move'||kind==='amove')keepTogether(assigned.map(a=>a.c),tx+.5,ty+.5);
}
// Used by both the planner and ordinary orders. Previewing slots never moves a company.
export function planGroup(s:State,cs:Company[],kind:'move'|'amove'|'hold'|'guard'|'patrol',tx:number,ty:number,extra:Partial<Order>={},line?:Facing,strict=false){
  // A single-file bank can need more than four tiles. Keep looking past
  // disconnected ground until each company has a reachable slot.
  const radius = Math.max(4, cs.length - 1);
  const slots = formationCandidates(s, tx, ty, false, radius);
  const far = kind === 'patrol' && extra.px !== undefined && extra.py !== undefined
    ? formationCandidates(s, extra.px, extra.py, false, radius) : undefined;
  const reachable = formationAccess(s, cs);
  if(strict&&cs.some(c=>!reachable(c,tx,ty)))return [];
  const rank = (c:Company) => c.type==='siege' ? 2 : c.type==='archers' ? 1 : 0;
  const dx = line?.dy ?? cs.reduce((v,c)=>v+tx+.5-c.x,0);
  const dy = line ? -line.dx : cs.reduce((v,c)=>v+ty+.5-c.y,0);
  const form = (kind==='amove'||kind==='move'||kind==='guard') &&
    Math.hypot(dx,dy) > cs.length && cs.some(c=>rank(c)!==rank(cs[0]));
  const realm = cs.length>1 && (kind==='move'||kind==='amove') && cs.every(c=>c.owner===cs[0].owner)
    ? s.kingdoms[cs[0].owner] : undefined;
  const slot=realm?.banners?.shapes?selectedBanner(s,realm,cs):-1;
  const shape=realm?.banners?.shapes?.[slot]??realm?.banners?.shape;
  if(line) {
    arrange('Line',slots,cs.length,tx,ty,dx,dy,line.width);
  } else if (shape && shape!=='Ranks') {
    arrange(shape,slots,cs.length,tx,ty,dx,dy);
  } else if (form) {
    // Compare radial distance without the map's horizontal sorting bias.
    // On ties prefer the axis of travel, including north and south.
    const along = ([x,y]:number[])=>(x-tx)*dx+(y-ty)*dy;
    const depth = ([x,y]:number[])=> (x-tx)**2+(y-ty)**2;
    const front = slots.filter(([x,y])=>cs.some(c=>reachable(c,x,y)))
      .sort((a,b)=>depth(a)-depth(b)||Math.abs(along(b))-Math.abs(along(a))||along(b)-along(a))
      .slice(0,cs.length);
    const chosen = new Set(front);
    const rest = slots.filter(v=>!chosen.has(v));
    front.sort((a,b)=>(b[0]-a[0])*dx+(b[1]-a[1])*dy);
    slots.splice(0,slots.length,...front,...rest);
  }
  const left = cs.slice(), assigned: {c:Company;o:Order}[] = [];
  for (const [x, y] of slots) {
    if (!left.length) break;
    let bi = -1, bd = Infinity;
    for (let i = 0; i < left.length; i++) {
      const c = left[i], d = Math.hypot(c.x - x - .5, c.y - y - .5);
      const cost = d + (form ? rank(c) * (s.w+s.h) : 0);
      if (cost < bd && reachable(c, x, y)) { bd = cost; bi = i; }
    }
    if (bi < 0) continue;
    const c = left.splice(bi, 1)[0];
    const o: Order = { kind, tx: x, ty: y, k: -1, ...extra };
    if (far) {
      let i = far.findIndex(([px, py]) => px === extra.px! + x - tx && py === extra.py! + y - ty && reachable(c, px, py));
      if (i < 0) i = far.findIndex(([px, py]) => (px !== x || py !== y) && reachable(c, px, py));
      if (i < 0) continue;
      [o.px, o.py] = far.splice(i, 1)[0];
    }
    assigned.push({c,o});
  }
  return assigned;
}
/** Can this company walk to that tile at all? (Used to refuse an order instead of leaving troops standing.) */
export function canReach(s: State, c: Company, tx: number, ty: number) {
  const cx = Math.floor(c.x), cy = Math.floor(c.y);
  return walkable(s, tx, ty) && ((cx === tx && cy === ty) || findPath(s, c.owner, cx, cy, tx, ty, c.type).length > 0);
}
function shoreTarget(s: State, x: number, y: number) {
  return s.terrain[y * s.w + x] === T.WATER && bAtXY(s, x, y)?.type === 'harbor';
}
function buildingStepCost(s: State, owner: number, id: number) {
  const b = getB(s, id);
  if (!b || b.owner === owner) return 0;
  if (b.type === 'wall') return hostile(s, owner, b.owner) ? 29 : Infinity;
  return 2;
}
export function findPath(s: State, owner: number, sx: number, sy: number, tx: number, ty: number, type: UType = 'militia'): number[] {
  return landPath(s, sx, sy, tx, ty, type, shoreTarget(s, tx, ty), id => buildingStepCost(s, owner, id));
}
export function hurtCompany(s: State, c: Company, dmg: number, by: number, attacker?: Company | 'general', garrison?:Company) {
  // Settle each loss once, including passengers already off the field.
  if(c.hp<=0)return;
  if (s.multiplayer && by >= 0 && !hostile(s, by, c.owner)) return;
  const src = attacker === 'general' ? undefined : attacker;
  const k = c.owner >= 0 ? s.kingdoms[c.owner] : null; let flanked = false;
  if (src) { // the ground, the shield wall, a rout and the angle of the blow all change what lands
    const t = s.terrain[Math.floor(c.y) * s.w + Math.floor(c.x)], ranged = U[src.type].range > 1.5;
    if (ranged && t === T.FOREST) dmg *= TACT.forestCover;
    if (t === T.FORD) dmg *= TACT.fordExposed;
    flanked = isFlanked(s, c, src);
    if (ranged && c.type === 'knights' && abilityOn(s, c)) dmg *= TACT.chargeArrows;
    if (walled(s, c)) dmg *= TACT.wallTaken * (ranged ? TACT.wallArrows : 1);
    else if (!ranged && !flanked && braced(s, c)) dmg *= FORMATION.braceTaken;
    if (c.route !== undefined) dmg *= TACT.routeTaken;
    if (flanked) {
      dmg *= TACT.flankDmg;
      if (s.time - (c.flank ?? -9) > 2) cev(s, 'flank', c);
      c.flank = s.time;
    }
    c.prevAtk = { id: src.id, a: Math.atan2(src.y - c.y, src.x - c.x), t: s.time };
  }
  if(dmg>0&&by===0&&c.owner!==0)swornHit(s,src??garrison,c.id);
  // Credit the blow which turns a band back before it can steal.
  // Remember the building before a rout changes the band's order.
  const defended=!s.multiplayer&&by===0&&c.owner<0&&c.order.kind==='raid'&&c.order.k===0&&
    c.hp>=c.maxHp*OUTLAW.flee&&c.order.id ? getB(s,c.order.id) : undefined;
  const loss = dmg / c.maxHp * 100;
  disrupt(c, loss * FORMATION.loss * (flanked ? 1.5 : 1));
  const pressure = 1 + FORMATION.maxNerveLoss * (1 - (c.cohesion ?? 100) / 100);
  c.hp -= dmg; c.fight = s.time;
  loseNerve(s, c, loss * TACT.morLoss * pressure * (flanked ? TACT.flankMor : 1) * (src ? 1 : 0.4));
  if (src) { c.hitBy = src.id; c.hitAt = s.time; if (k) k.alarm = { x: c.x, y: c.y, t: s.time }; } // a company under attack calls its neighbours
  if(defended?.owner===0&&defended.hp>0&&dmg>0&&(c.hp<c.maxHp*OUTLAW.flee||c.route!==undefined))
  {
    // One defence credit per band. Prefer participating Wardens even if
    // another friendly company landed the last blow in the same skirmish.
    const wardens=armyRoster(s,0).find(u=>{
      const oath=u.honors?.oath,hit=oath?.contact;
      return u.owner===0&&u.hp>0&&oath?.kind==='rescues'&&hit?.id===c.id&&s.time-hit.at<=5;
    });
    recordDefence(s,wardens??src??garrison??(c.hitAt!==undefined&&s.time-c.hitAt<=4?
      s.companies.find(u=>u.id===c.hitBy&&u.owner===0&&u.hp>0):undefined),B[defended.type].name);
  }
  // A pursuing troop only needs to land a blow to make a band drop its sack.
  // Passive fort fire still has to defeat the raiders to recover anything.
  const dropped=c.stolen&&by===0&&!s.multiplayer&&dmg>0&&(attacker||garrison||c.hp<=0)?c.stolen:undefined;
  if(dropped){
    delete c.stolen;
    // Cancel pending attacks and release only the watch dispatched for this sack.
    releaseWatch(s,c);
    if(c.hp>0)returnBag(s,c,dropped,attacker??garrison);
  }
  if (c.hp <= 0) { const i = s.companies.indexOf(c); if (i >= 0) s.companies.splice(i, 1);
    if(c.stolen)releaseWatch(s,c); // A rival may have landed the killing blow.
    memorial(s,c,by<0&&!src);
    if(i>=0){
      recordWin(s,by,src??garrison,attacker==='general'?'general':undefined,'company');
      assist(s,by,c.id,src??garrison);
    }
    cev(s, 'kill', c, by, attacker === 'general' ? attacker : src?.id);
    if (!k) {
      if (by === 0 && i >= 0 && s.saga?.pledge?.goal === 'battle') s.saga.outlaws++;
      const loot = c.tut && by === 0 ? OUTLAW.tutorial.loot : 0; if (loot) s.kingdoms[0].res.gold += loot;
      if (by === 0 && !dropped) toast(s, 0, `Your men cut down the ${U[c.type].name.toLowerCase()}.${loot ? ` +${loot} gold.` : ''}`, 'good', Math.floor(c.x), Math.floor(c.y));
      if (i >= 0) {
        if(dropped)returnBag(s,c,dropped,attacker??garrison);
        delayGarrison(s,c);
        finishOutlawRaid(s, c.order);
      }
      return;
    }
    k.stats.losses++; if (k.human) { const l = (k.lossT ??= []); l.push(s.time); while (l.length && s.time - l[0] > 120) l.shift(); const left = armyRoster(s, k.id).length; if (l.length >= 3 && left <= l.length) k.armyLostAt = s.time; } /* three or more fallen in two minutes, and fewer left than fell: the army is broken */
    k.weariness += by < 0 ? 1 : 4; if (by >= 0) s.kingdoms[by].stats.kills++;
    toast(s, c.owner, `Your ${U[c.type].name} were destroyed.`, 'bad', Math.floor(c.x), Math.floor(c.y)); }
}
/** Credit by damage share, not by the last blow: each realm's share of the damage, and the realm that earned the prize (the most damage). */
function shares(rec: Record<number, number> | undefined, last: number): { share: Map<number, number>; best: number } {
  const share = new Map<number, number>(); let tot = 0; if (rec) for (const key of Object.keys(rec)) { const v = rec[+key]; if (v > 0) { share.set(+key, v); tot += v; } }
  if (!tot) { share.set(last, 1); return { share, best: last }; } let best = last, bv = -1; for (const [o, v] of share) { share.set(o, v / tot); if (v > bv) { bv = v; best = o; } } return { share, best };
}
const addDmg = (x: { dmgBy?: Record<number, number> }, by: number, dmg: number) => { if (by < 0) return; const r = x.dmgBy ??= {}; r[by] = (r[by] ?? 0) + dmg; };
function releaseWatch(s:State,carrier:Company){
  for(const guard of s.companies)if(guard.order.rescue && guard.order.id===carrier.id && guard.then)
    orderCompany(s,guard,guard.then);
}
function returnBag(s:State,c:Company,bag:Supplies,attacker?:Company|'general'){
  const x=Math.floor(c.x), y=Math.floor(c.y), visible=seesTile(s,0,x,y);
  // Area damage can dislodge a sack without revealing the carrier.
  toast(s,0,recoverSupplies(s,bag,attacker,c.hp<=0),'receipt',visible?x:undefined,visible?y:undefined);
}
function recoverSupplies(s: State, bag: Supplies, attacker: Company | 'general' | undefined, decisive:boolean) {
  const k = s.kingdoms[0];
  k.res.food += bag.food;
  k.res.gold += bag.gold;
  const note = 'Recovered ' + supplyText(bag);
  chronicle(s, note + ' stolen by bandits.', 'war');
  const earned=attacker==='general'&&!rescuePoint(s);
  recordRescue(s, 0, typeof attacker === 'object' ? attacker : undefined, attacker === 'general' ? attacker : undefined,decisive);
  return earned&&rescuePoint(s)?note+' · +1 training point':note;
}
/** All camp hits, including the general's, settle the same hoard exactly once. */
export function hurtCamp(s: State, cp: Camp, dmg: number, by: number, attacker?: Company | 'general') {
  if (cp.kind !== 'camp' || cp.hp <= 0 || !s.camps || !s.kingdoms[by] ||
      !Number.isFinite(dmg) || dmg <= 0) return;
  const i = s.camps.indexOf(cp);
  if (i < 0) return;
  if(by===0&&typeof attacker==='object')swornHit(s,attacker,cp.id);
  addDmg(cp, by, Math.min(cp.hp, dmg));
  cp.hp = Math.max(0, cp.hp - dmg);
  if (cp.hp > 0) return;
  s.camps.splice(i, 1);
  s.campAt = s.time + OUTLAW.respawn + rnd(s) * OUTLAW.respawnRand;
  for (const g of s.generals ?? []) {
    if (g.field?.target?.type === 'camp' && g.field.target.id === cp.id) setOrder(g, 'hold');
  }
  // Only this camp's bands scatter. Keep the original home tile for the
  // retreat, even if the camp was destroyed mid-raid or during a windup.
  for (const c of s.companies) {
    const o = c.order;
    if (c.owner < 0 && c.camp === cp.id) {
      // Scattering bands abandon stolen supplies when their lair falls.
      if(c.stolen)releaseWatch(s,c);
      storeSupplies(c, cp);
      c.swing = undefined;
      c.tgt = undefined;
      c.path = [];
      c.order = { kind: 'recall', tx: cp.x, ty: cp.y, k: -1 };
      finishOutlawRaid(s, o);
    } else if (o.kind === 'attack' && o.tt === 'camp' && o.id === cp.id) {
      holdHere(c);
    }
  }
  s.rubble.push({ x: cp.x, y: cp.y, t: s.time }); if (s.rubble.length > 30) s.rubble.shift();
  // the hoard is split by the damage each realm did; the camp (and any bounty) goes to whoever did the most
  const { share, best } = shares(cp.dmgBy, by); const finisher = by; by = best;
  const k = s.kingdoms[by]; if (!k) return;
  // Apportion whole resources by largest remainder, breaking ties in
  // damage-ledger order. Three equal shares must not create extra loot.
  const award:Cost={};
  for(const r of RES){
    const total=OUTLAW.campLoot[r];
    if(!total)continue;
    const pieces=Array.from(share,([o,f])=>{
      const exact=total*f,amount=Math.floor(exact);
      return {o,amount,remainder:exact-amount};
    }).sort((a,b)=>b.remainder-a.remainder);
    const extra=total-pieces.reduce((n,p)=>n+p.amount,0);
    for(const [i,p] of pieces.entries()){
      const amount=p.amount+(i<extra?1:0);
      s.kingdoms[p.o].res[r]+=amount;
      if(p.o===by)award[r]=amount;
    }
  }
  k.stats.razed++;
  if (cp.kind === 'camp') k.stats.camps = (k.stats.camps ?? 0) + 1;
  if (finisher !== by && (finisher === 0 || by === 0)) toast(s, 0, by === 0 ? `${s.kingdoms[finisher].name} struck the last blow, but the camp is yours: your men did ${Math.round((share.get(0) ?? 0) * 100)}% of the work.` : `${s.kingdoms[by].name} did most of the work on that camp, so the camp and any bounty are theirs; you get ${Math.round((share.get(0) ?? 0) * 100)}% of the hoard.`, 'info', cp.x, cp.y);
  let bounty = 0;
  if (s.bounty?.camp === cp.id) {
    if (by === 0 && s.time <= s.bounty.until) {
      bounty=s.bounty.gold;
      k.res.gold+=bounty;
    }
    s.bounty=null;
  }
  chronicle(s, `${k.human ? 'You' : k.name} burned out a bandit camp.`, 'war');
  const victor = by === finisher ? attacker : undefined;
  if (victor) recordWin(s, by, typeof victor === 'object' ? victor : undefined, victor === 'general' ? victor : undefined, 'camp');
  if(by===finisher)assist(s,by,cp.id,typeof victor==='object'?victor:undefined);
  const recovered = cp.stolen && by === 0 && !s.multiplayer ? ' · ' + recoverSupplies(s, cp.stolen, victor,true) : '';
  delete cp.stolen;
  const loot=lootText(award);
  toast(s, by, `Camp destroyed${recovered} · ${loot}${bounty?' · +'+bounty+' gold bounty':''}${cp.kind==='camp' && k.stats.camps===1?' · Rally training unlocked in Army → General':''}`, 'receipt', cp.x, cp.y);
  if (by!==0 && s.explored[cp.y*s.w+cp.x]) toast(s,0,`${k.name} burned out a bandit camp.`,'info',cp.x,cp.y);
}
const lootText = (c: Cost) => RES.filter(r => c[r]).map(r => `+${c[r]} ${r}`).join(', ');
function gateReady(s: State, b: Building) {
  const repaired = b.hp >= b.maxHp && s.time - (b.hurtAt ?? 0) >= GATE.secs;
  return b.hp >= b.maxHp * 0.99 && (b.gateAt === undefined || repaired);
}
export function hurtBuilding(s: State, b: Building, dmg: number, by: number) {
  if (s.multiplayer && by >= 0 && !hostile(s, by, b.owner)) return;
  if (b.hp >= b.maxHp - 0.5) b.dmgBy = undefined; addDmg(b, by, dmg); // shares count from the moment it was last whole
  // Repeated light blows must not restart the gate timer or flood the news.
  if (b.type === 'keep' && by >= 0 && (s.kingdoms[b.owner].human || s.gateAll)) {
    if (gateReady(s,b)) {
      b.gateAt = s.time;
      if (s.kingdoms[b.owner].human) toast(s, b.owner, `The gate of your keep is under the ram. It will hold about ${GATE.secs} seconds. Call your companies home.`, 'bad', b.x, b.y);
    }
    if (b.gateAt !== undefined && s.time - b.gateAt < GATE.secs) dmg *= GATE.mul;
  }
  if (b.type === 'keep' && s.event?.id === 'fealty' && s.event.data.from === b.owner) dmg = Math.max(0, Math.min(dmg, b.hp - b.maxHp * FEALTY.hold)); // your men hold their fire while the herald waits
  b.hp -= dmg; b.hurtAt = s.time; const k = s.kingdoms[b.owner]; k.alarm = { x: b.x + 0.5, y: b.y + 0.5, t: s.time }; // troops standing nearby come to its defence
  if (throttled(s, k, 'atk' + b.id, 20)) toast(s, b.owner, by < 0 ? `Bandits are pillaging your ${B[b.type].name}!` : `Your ${B[b.type].name} is under attack!`, 'bad', b.x, b.y);
  if (b.type === 'keep' && b.hp > 0 && b.hp < b.maxHp * 0.6 && !k.levied) { k.levied = true; const lv = k.human ? [3, 3, 2][s.difficulty] : 2; for (let i = 0; i < lv; i++) spawnCompany(s, k, i === 2 && has(k, 'fletching') ? 'archers' : 'militia'); toast(s, k.id, `Smiths, farmers and millers take up spears to defend the keep. ${lv === 3 ? 'Three' : 'Two'} companies of levies join you.`, 'warn', k.hx, k.hy, 'ev_laststand', 'The people rise!'); }
  // the folk of an outlying building take up arms too (the human realm, once every four minutes): one company of levies where it is attacked
  if (k.human && !s.headless && by >= 0 && b.type !== 'keep' && b.hp > 0 && b.hp < b.maxHp * 0.6 && k.pop >= 6 && throttled(s, k, 'levyOut', 240)) {
    const c = spawnCompany(s, k, 'militia');
    // At the edge of a river or the map there may be no land south of the building.
    const [dx, dy] = walkable(s, b.x, b.y + 1) ? [0, 1] : N8.find(([x, y]) => walkable(s, b.x + x, b.y + y)) ?? [0, 0];
    const tx = b.x + dx, ty = b.y + dy;
    if (walkable(s, tx, ty)) {
      c.x = tx + .5; c.y = ty + .5;
      c.order = { kind: 'guard', tx, ty, k: -1, id: b.id };
    }
    k.pop -= 2; toast(s, k.id, `The folk of your ${B[b.type].name} take up spears: a company of levies stands to defend it.`, 'warn', b.x, b.y); }
  if (b.hp > 0) return;
  if (by < 0) { if (b.type === 'keep') { b.hp = 1; return; } k.stats.lost++; toast(s, b.owner, `Bandits burned your ${B[b.type].name} to the ground.`, 'bad', b.x, b.y); removeBuilding(s, b); return; } // outlaws never take a keep
  // the realm that did the most damage takes it (a keep, and its treasury), not whoever struck the last blow; plunder is split by share
  // An earlier siege earns no plunder or capture credit after a treaty.
  if (s.multiplayer && b.dmgBy) for (const id of Object.keys(b.dmgBy)) {
    if (!hostile(s, +id, b.owner)) delete b.dmgBy[+id];
  }
  const { share, best } = shares(b.dmgBy, by); const finisher = by; if (b.type === 'keep' && s.kingdoms[best]?.alive && best !== b.owner) by = best;
  const atk = s.kingdoms[by]; atk.stats.razed++; for (const [o, f] of share) { const ko = s.kingdoms[o]; if (ko && o !== b.owner) ko.res.gold += Math.round((35 + 20 * ko.era) * f); } k.stats.lost++; k.weariness += 3;
  if (b.type === 'keep') { if (finisher !== by && (finisher === 0 || by === 0)) toast(s, 0, by === 0 ? `${s.kingdoms[finisher].name} tried to steal your siege with the last blow, but your men did ${Math.round((share.get(0) ?? 0) * 100)}% of the work: the keep is yours.` : `${s.kingdoms[by].name} did most of the work on that keep (${Math.round((share.get(by) ?? 0) * 100)}%), so it is theirs. Your share of the plunder: ${Math.round((share.get(0) ?? 0) * 100)}%.`, by === 0 ? 'good' : 'warn', b.x, b.y);
    eliminate(s, k, atk, share); return; }
  if (b.type === 'cathedral') chronicle(s, `${atk.name} pulled down ${k.name}'s unfinished cathedral.`, 'war');
  toast(s, by, `Your men razed a ${B[b.type].name}. +${35 + 20 * atk.era} gold in plunder.`, 'good', b.x, b.y);
  removeBuilding(s, b);
}
function eliminate(s: State, k: Kingdom, by: Kingdom, share?: Map<number, number>) {
  markDefeated(s, k);
  chronicle(s, `${by.name} stormed the keep of ${k.name}. The realm is no more.`, 'war');
  // the victor carries off the treasury: conquest pays for the next war
  by.stats.keeps = (by.stats.keeps ?? 0) + 1; if (!s.multiplayer && (!by.human || s.headless) && SNOW.rest[s.difficulty] > 0) { by.ai.rest = s.time + SNOW.rest[s.difficulty]; for (const o of s.kingdoms) if (o.alive && (!o.human || s.headless) && o.id !== k.id && o.id !== by.id && s.war[by.id][o.id]) makePeace(s, by.id, o.id, SNOW.rest[s.difficulty]); /* the victor's host is spent: it sues for a truce with the other courts */ }
  // the treasury is split by each besieger's share of the damage (the taker's share at least half)
  if (share && share.size > 1) for (const [o, f] of share) { const ko = s.kingdoms[o]; if (!ko || o === by.id || o === k.id || !ko.alive) continue; const g = Math.round((120 + 0.6 * k.res.gold) * f * 0.8); ko.res.gold += g; toast(s, o, `Your share of the plunder of ${k.name}'s keep: +${g} gold.`, 'good', k.hx, k.hy); }
  { const f = share && share.size > 1 ? Math.max(0.5, share.get(by.id) ?? 0.5) : 1; const loot = Math.round((120 + 0.6 * k.res.gold) * f); by.res.gold += loot; by.res.iron += Math.round(0.5 * k.res.iron * f); by.res.stone += Math.round(0.5 * k.res.stone * f); by.weariness = Math.max(0, by.weariness - 6); toast(s, by.id, `The treasury of ${k.name} is yours: +${loot} gold, and their stores of iron and stone.`, 'good', k.hx, k.hy); }
  toast(s, 0, k.human ? 'Your keep has fallen.' : `${k.name} has fallen to ${by.human ? 'your banners' : by.name}.`, k.human ? 'bad' : 'warn', k.hx, k.hy);
  removeRealm(s, k);
  if (s.multiplayer) checkVictory(s);
  else if (k.human && !s.headless) endReign(s, by, 'conquest', `${by.name} broke your walls and took your keep.`);
  else checkConquest(s, by);
}

// A surrendered realm leaves the map without gifting its treasury to another seat.
export function surrender(s: State, k: Kingdom) {
  if (!s.multiplayer || s.over || !k.alive) return;
  markDefeated(s, k);
  removeRealm(s, k);
  chronicle(s, `${k.name} surrendered.`, 'war');
  checkVictory(s);
}

function markDefeated(s: State, k: Kingdom) {
  k.vassalOf = k.revoltAt = undefined; for (const o of s.kingdoms) if (o.vassalOf === k.id) o.vassalOf = o.revoltAt = undefined;
  k.stats.towersAtFall = countOf(s, k.id, 'tower', true);
  generals(s)[k.id].hp = 0;
  k.alive = false;
}
function removeRealm(s: State, k: Kingdom) {
  for (const b of s.buildings.filter(b => b.owner === k.id)) removeBuilding(s, b);
  s.companies = s.companies.filter(c => c.owner !== k.id);
  if (s.ships) s.ships = s.ships.filter(v => v.owner !== k.id);
  for (const o of s.kingdoms) { s.war[k.id][o.id] = s.war[o.id][k.id] = 0; s.pact[k.id][o.id] = s.pact[o.id][k.id] = 0; }
  // Random town events also carry a peer id. Withdraw only this court's cards.
  if (s.event?.data?.from === k.id && ['wedding', 'heir', 'tribute', 'lastpush', 'pact_offer', 'peace_offer', 'fealty'].includes(s.event.id)) s.event = null;
  if (s.sq?.plan?.k === k.id) s.sq.plan = undefined;
}
function moveToward(s: State, c: Company, tx: number, ty: number, cap = 99) {
  // A ground order can disengage or skirt a line, but cannot pass through it.
  const ground = c.order.kind === 'move' || c.order.kind === 'amove' || c.order.kind === 'patrol' ||
    c.order.kind === 'guard' || c.order.kind === 'hold';
  if (ground && c.route === undefined && screeningLine(s, c, tx, ty)) return;
  const cx = Math.floor(c.x), cy = Math.floor(c.y), gx = Math.floor(tx), gy = Math.floor(ty);
  const budget = Math.min(U[c.type].speed, cap) * (c.stolen ? .78 : 1) * DT * (c.owner >= 0 ? rulerOf(s.kingdoms[c.owner])?.speed ?? 1 : 1) * (s.decree === 'winter' ? DECREE_FX.march : 1) * (1-.18*wear(c)) * (c.route !== undefined ? TACT.routeSpeed : 1) *
    (c.type === 'knights' && abilityOn(s, c) ? CHARGE.speed : 1);
  if (cx === gx && cy === gy) { advanceLand(s, c, tx, ty, budget); return; }
  // From a shore tile, finish closing to melee range without stepping into the harbor.
  const shore = shoreTarget(s, gx, gy);
  if (shore && Math.abs(gx - cx) <= 1 && Math.abs(gy - cy) <= 1) {
    advanceLand(s, c, cx + .5, cy + .5, budget);
    return;
  }
  c.repath -= DT;
  if (c.path[0] === cy * s.w + cx) c.path.shift();
  const goal = gy * s.w + gx, next = c.path[0];
  const offPath = next !== undefined && !canStep(s, cx, cy, next % s.w, Math.floor(next / s.w));
  if (c.repath <= 0 || offPath || (c.path.length && !shore ? c.path[c.path.length - 1] : c.pathTo) !== goal) {
    c.path = findPath(s, c.owner, cx, cy, gx, gy, c.type);
    c.repath = 2.5 + Math.min(2.5, c.path.length * 0.12);
    c.pathTo = !c.path.length || shore ? goal : undefined;
  }
  if (!c.path.length) return;
  const nxt = c.path[0], nb = s.bAt[nxt] ? getB(s, s.bAt[nxt]) : undefined;
  if (nb && nb.owner !== c.owner && nb.type === 'wall' && hostile(s, c.owner, nb.owner)) { beginAttack(s, c, nb); return; }
  advanceLand(s, c, (nxt % s.w) + .5, Math.floor(nxt / s.w) + .5, budget);
}
const vigor = (c: Company) => (0.5 + 0.5 * c.hp / c.maxHp) * fightingPower(c);
function hitBuilding(s: State, c: Company, b: Building, cycle: number) {
  const k = c.owner >= 0 ? s.kingdoms[c.owner] : null;
  const works = k && b.type === 'keep' ?
    1 + .15 * Math.min(2, projOf(s, k.id, 'hold')) + SIEGE.works * (k.civic?.siege ?? 0) : 1;
  const power = c.type === 'siege' ? (k && k.era >= 3 ? 1.25 : 1) * (abilityOn(s, c) ? POTS : 1)
    : isFort(b.type) ? FORT_MUL : 1;
  const perSecond = U[c.type].bld * vigor(c) * strengthFactor(c) * (k ? atkMul(k) * (rulerOf(k)?.bld ?? 1) : 1) *
    (isFort(b.type) ? COMBAT.siegePace : 1);
  hurtBuilding(s, b, perSecond * works * power * cycle, c.owner);
}
function holdHere(c: Company, tx = Math.floor(c.x), ty = Math.floor(c.y)) {
  const trip=c.order.trip,line=trip?.posts[trip.index].line;
  c.order = {kind: 'hold', tx, ty, k: -1};
  if(line)c.order.heading=Math.atan2(line.dy,-line.dx);
  c.path = [];
}
function finishWithdrawal(s: State, c: Company, tx?: number, ty?: number) {
  holdHere(c, tx, ty);
  // If fired on, defend the new post for one alarm interval before pursuing.
  // Otherwise even a successful retreat can reverse on the very next tick.
  if (c.hitAt !== undefined && c.hitAt >= (c.cmdAt ?? s.time) - COMBAT.alarmFor)
    c.order.regroupUntil = s.time + COMBAT.alarmFor;
}
// keeps and towers standing (cached per tick): a fight in their bowshot goes slower
const fortMemo = new WeakMap<State, { tick: number; f: Building[] }>();
function nearFort(s: State, c: { x: number; y: number }): boolean { let m = fortMemo.get(s); if (!m || m.tick !== s.tick) { m = { tick: s.tick, f: s.buildings.filter(b => (b.type === 'keep' || b.type === 'tower') && isDone(b)) }; fortMemo.set(s, m); }
  for (const b of m.f) if (Math.abs(b.x + 0.5 - c.x) < 4.6 && Math.abs(b.y + 0.5 - c.y) < 4.6 && Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y) < 4.6) return true; return false; }
// The leader is identified by seat, including seat zero. Never infer a
// target from a company ID, screen-space hit radius or last-known tile.
function resolveGeneralHit(s:State,c:Company,a:Attack) {
  const g=s.generals?.[a.target.id];
  if(!g||g.owner!==a.target.owner||!s.kingdoms[g.owner].alive||g.hp<=0||g.downUntil>s.time||
      !hostile(s,c.owner,g.owner)||c.route!==undefined||!spots(s,c,g)||
      c.order.tt!=='general'||c.order.id!==g.owner){
    cancelWindup(c);return;
  }
  if(!attackDue(s,a))return;
  a.resolved=true;c.fight=s.time;
  const {x,y,hp}=g, range=rangeOf(s,c), ranged=range>1.5;
  // Like other projectiles, an arrow or stone is committed to the point
  // of release. A sprint across the firing line can evade the strike.
  const evaded=ranged&&Math.hypot(x-a.target.x,y-a.target.y)>(c.type==='siege'?.9:1.15);
  if(evaded||Math.hypot(c.x-x,c.y-y)>range+1e-7||(!ranged&&!meleeLane(s,c,g))){
    recordHit(s,c,g,hp,'miss');return;
  }
  const k=s.kingdoms[c.owner];
  const damage=U[c.type].atk*COMBAT.dmg*vigor(c)*strengthFactor(c)*atkMul(k)*armsAtk(k,c.type)*
    (a.ready-a.started)*(onHillRanged(s,c)?TACT.hillDmg:1)*
    (ranged&&terrainOf(s,g)===T.FOREST?TACT.forestCover:1);
  const d=duel(s,g.owner);
  const received=d?.hero===g?d.receive(s.time,c,damage):damage;
  if(received>0)wound(s,g,received);
  if(g.hp<=0)recordWin(s,c.owner,c,undefined,'general',g.owner);
  // Falling back teleports the leader to the gate. Resolve the impact
  // where the strike happened, never at an unseen recovery location.
  recordHit(s,c,g.hp>0?g:{...g,x,y},hp,received<damage?'block':'hit');
}
// Resolve once, after movement. Never substitute the current nearest target
// for the one shown by the windup. Orders, death, a rout and peace can cancel it.
function resolveAttack(s: State, source: Company | Building) {
  const a = source.swing;
  if (!a || a.resolved) return;
  if (a.target.kind === "ship") return; // Resolved against the fleet in tickNavy.
  if (a.target.kind === 'general') {
    if ('order' in source) resolveGeneralHit(s, source, a);
    else cancelWindup(source);
    return;
  }
  const id = a.target.id;
  const target = a.target.kind === 'company' ? s.companies.find(c => c.id === id)
    : a.target.kind === 'building' ? getB(s, id) : s.camps?.find(c => c.id === id);
  const company = 'order' in source;
  if (!target || target.hp <= 0 || !hostile(s, source.owner, 'owner' in target ? target.owner : -1) ||
      ('owner' in target && target.owner !== a.target.owner) || (company && source.route !== undefined)) {
    cancelWindup(source);
    return;
  }
  // A loaded raider may have entered fog since the windup started.
  if ('order' in target && (target.stolen || !s.multiplayer&&target.owner<0&&target.order.kind==='recall') && source.owner===0 &&
      !seesTile(s,0,Math.floor(target.x),Math.floor(target.y))) {
    cancelWindup(source);
    if (company) source.tgt=undefined;
    return;
  }
  if (!attackDue(s, a)) return;
  a.resolved = true;
  const moving = 'order' in target;
  const ox = source.x + (company ? 0 : .5), oy = source.y + (company ? 0 : .5);
  const tx = target.x + (moving ? 0 : .5), ty = target.y + (moving ? 0 : .5);
  const reach = !company ? (source.type === 'keep' ? 3.3 : 3.6) :
    moving ? rangeOf(s, source) : Math.max(1.45, rangeOf(s, source));
  // A wall blocking the very next path tile can be reached from either
  // corner of the adjoining tile. A ranged company can miss a moving target.
  const wall = 'type' in target && target.type === 'wall' && Math.abs(Math.floor(ox) - target.x) <= 1 && Math.abs(Math.floor(oy) - target.y) <= 1;
  const evaded = moving && reach > 1.5 && Math.hypot(tx - a.target.x, ty - a.target.y) > (source.type === 'siege' ? .9 : 1.15);
  const before = target.hp;
  if (company) source.fight = s.time;
  else source.shot = s.time;
  const screened = company && moving && reach<=1.5 && !meleeLane(s,source,target);
  if (!wall && (Math.hypot(tx - ox, ty - oy) > reach + 1e-7 || evaded || screened)) {
    recordHit(s, source, target, before, 'miss');
    return;
  }
  const cycle = a.ready - a.started;
  let blocked = false;
  if (moving) {
    const shield = walled(s, target);
    if (company) {
      blocked = shield || (U[source.type].range < 1.5 && braced(s, target) && !isFlanked(s, target, source));
      hurtCompany(s, target, dps(s, source, target) * cycle * (nearFort(s, target) ? COMBAT.siegePace : 1) * shields(s, target, U[source.type].range > 1.5), source.owner, source);
      if (source.type === 'knights' && abilityOn(s, source) && source.chgHit !== source.ab) {
        source.chgHit = source.ab;
        if (target.hp > 0) chargeHit(s, source, target, blocked);
      }
    } else {
      blocked = shield;
      const fire = (source.type === 'keep' ? 6 : source.garrison ? 6*fightingPower(source.garrison) : 4) * fireMul(s.kingdoms[source.owner]) *
        (target.type === 'siege' ? .5 : 1) * armsMail(target.owner >= 0 ? s.kingdoms[target.owner] : null) *
        (shield ? TACT.wallFort : 1) * ((source.supp ?? 0) > s.time ? VOLLEY.suppFire : 1) * shields(s, target as Company, true);
      hurtCompany(s, target, fire * cycle, source.owner, undefined, source.garrison);
      target.fortHit = s.time;
    }
  } else if (company) {
    if ('owner' in target) hitBuilding(s, source, target, cycle);
    else hurtCamp(s, target, U[source.type].bld * vigor(source) * strengthFactor(source) *
      atkMul(s.kingdoms[source.owner]) * cycle, source.owner, source);
  }
  recordHit(s, source, target, before, blocked ? 'block' : 'hit');
}
// ---------- tactics: ground, flanks, nerve, routs and abilities (numbers in TACT, ABIL, VOLLEY, CHARGE in data.ts) ----------
const angDiff = (a: number, b: number) => { let d = Math.abs(a - b) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; return d * 180 / Math.PI; };
export const terrainOf = (s: State, c: { x: number; y: number }) => s.terrain[Math.floor(c.y) * s.w + Math.floor(c.x)];
/** Bowmen, brigands and engines standing on a hill shoot further and harder. */
export const onHillRanged = (s: State, c: Company) => U[c.type].range > 1.5 && terrainOf(s, c) === T.HILL;
export const rangeOf = (s: State, c: Company) => U[c.type].range + (onHillRanged(s, c) ? TACT.hillRange : 0);
export const abilityOn = (s: State, c: Company) => c.abOn !== undefined && s.time < c.abOn;
export const walled = (s: State, c: Company) => c.type === 'militia' && abilityOn(s, c);
/** Posted archers and spearmen in Defensive stance engage within reach and stay on their tile. */
export const standsGround = (c: Company) => posted(c) || U[c.type].range > 1.5 && c.type !== 'siege' && c.stance === 1 && (c.order.kind === 'hold' || c.order.kind === 'guard');
function cev(s: State, k: CombatEvent['k'], c: Company, by?: number, source?: number | 'general') {
  if (s.headless) return;
  const l = s.cev ??= [];
  const event: CombatEvent = { id: c.id, by, t: s.time, k, o: c.owner, ty: c.type, x: c.x, y: c.y };
  if (source === 'general') event.byGeneral = true;
  else event.source = source;
  l.push(event);
  if (l.length > 80) l.splice(0, l.length - 80);
}
/** Struck from behind while it fights someone else, or from two sides at once. */
function isFlanked(s: State, c: Company, src: Company) {
  const a = Math.atan2(src.y - c.y, src.x - c.x);
  if (c.tgt !== undefined && c.tgt !== src.id) { const t = s.companies.find(e => e.id === c.tgt); if (t && angDiff(a, Math.atan2(t.y - c.y, t.x - c.x)) > TACT.flankAngle) return true; }
  const p = c.prevAtk; return !!p && p.id !== src.id && s.time - p.t < 1.5 && angDiff(a, p.a) > TACT.flankAngle;
}
function loseNerve(s: State, c: Company, v: number, shock?:Company) {
  if (c.type === 'siege' || c.tut || c.hp <= 0) return; if (c.type === 'knights' && abilityOn(s, c)) v *= TACT.chargeNerve; c.mor = Math.max(0, (c.mor ?? 100) - v);
  if (c.mor < TACT.breakAt && c.route === undefined) {
    // Shock can turn a raider back after the damage step. A band below
    // the retreat threshold was already credited by the damaging blow.
    if(shock?.owner===0 && c.owner<0 && c.order.kind==='raid' && c.order.k===0 &&
       c.hp>=c.maxHp*OUTLAW.flee && c.order.id){
      const site=getB(s,c.order.id);
      if(site?.owner===0&&site.hp>0)recordDefence(s,shock,B[site.type].name);
    }
    rout(s,c);
  }
}
/** A company whose nerve is gone breaks and runs: yours to a rally behind the fight (where they rest and return, as in a fall-back), others home. */
function rout(s: State, c: Company) {
  if(c.billet!==undefined)c.billet=undefined;
  if(c.camped)c.camped=undefined;
  cancelWindup(c); c.braceAt = undefined;
  c.route = s.time; c.tgt = undefined; c.abOn = undefined; c.abT = undefined; cev(s, 'route', c); const k = c.owner >= 0 ? s.kingdoms[c.owner] : null;
  if (!k) {
    delayGarrison(s,c);
    const cp = s.camps?.find(x => x.id === c.camp), old = c.order;
    c.order = { kind: 'recall', tx: cp ? cp.x : (old.px ?? old.tx), ty: cp ? cp.y : (old.py ?? old.ty), k: -1 };
    c.path = [];
    finishOutlawRaid(s, old);
    return;
  }
  const e = s.companies.find(x => x.id === c.hitBy); let dx = c.x - (e ? e.x : c.x), dy = c.y - (e ? e.y : c.y - 1); const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const hx = k.hx - c.x, hy = k.hy - c.y, hl = Math.hypot(hx, hy) || 1; const fx = dx * 0.5 + hx / hl * 0.5, fy = dy * 0.5 + hy / hl * 0.5, fl = Math.hypot(fx, fy) || 1; // away from the blow, and toward home
  const [rx, ry] = formationSlots(s, Math.max(0, Math.min(s.w - 1, Math.round(c.x + fx / fl * 7))), Math.max(0, Math.min(s.h - 1, Math.round(c.y + fy / fl * 7))), 1)[0];
  const o = c.order;
  // A routed watch gives up the chase. Another company can respond, while
  // these troops return to their own post once they regain their nerve.
  const keep = o.rescue ? c.then : o.kind !== 'recall' && o.kind !== 'move' && o.kind !== 'hold' ? { ...o } : c.resume;
  if(o.rescue)c.then=undefined;
  if (k.human || !s.multiplayer) { c.resume = keep; c.rest = s.time; let to: [number, number] = [rx, ry];
    // the rally a few tiles back only if no foe stands near it; otherwise they run for home: the nearest keep or tower of yours
    if (s.companies.some(o => hostile(s, c.owner, o.owner) && Math.hypot(o.x - rx - 0.5, o.y - ry - 0.5) < 6)) { let best: Building | undefined, bd = 1e9; for (const b of s.buildings) if (b.owner === k.id && (b.type === 'keep' || b.type === 'tower') && isDone(b)) { const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (d < bd) { bd = d; best = b; } }
      to = !best || best.type === 'keep' ? homeSlot(s, k, c) : formationSlots(s, best.x, best.y + 1, 1)[0]; }
    c.order = { kind: 'move', tx: to[0], ty: to[1], k: -1 }; } else c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 };
  c.path = []; if (k.human && throttled(s, k, 'rout', 6)) toast(s, k.id, `Your ${U[c.type].name} break and run! They rally ${keep ? 'and return ' : ''}when their nerve comes back.`, 'bad', Math.floor(c.x), Math.floor(c.y));
}
/** Nerve comes back out of the fight, faster at rest; a routed company stands again and, if it was sent somewhere, goes back. Called each tick. */
function nerve(s: State, c: Company, k: Kingdom | null) {
  if (c.mor === undefined) return; const calm = s.time - c.fight > 3; const resting = c.rest !== undefined || c.route !== undefined || (!!k && Math.hypot(c.x - k.hx - 0.5, c.y - k.hy - 0.5) < 3.2);
  if (calm) c.mor = Math.min(100, c.mor + (resting ? TACT.morRest : TACT.morRegen) * DT);
  if (c.route !== undefined && c.mor >= TACT.rallyAt) { c.route = undefined; cev(s, 'rally', c);
    if (c.rest !== undefined && c.resume && c.hp >= c.maxHp * 0.5) { const r = c.resume; c.rest = undefined; c.resume = undefined; c.order = r; c.path = []; if (k && k.human && throttled(s, k, 'rallied', 10)) toast(s, k.id, `Your ${U[c.type].name} rally and return to the fight.`, 'info', Math.floor(c.x), Math.floor(c.y)); } }
  if (c.mor >= 100) c.mor = undefined;
}
/** Why an ability cannot be used now ('' = it can). */
export function abilityWhy(s: State, c: Company): string { const a = ABIL[c.type]; if (!a) return 'No ability'; if (c.route !== undefined) return 'Routing'; const left = (c.ab ?? 0) - s.time; return left > 0 ? `Ready in ${Math.ceil(left)}s` : ''; }
function knownCamp(s: State, k: Kingdom, cp: Camp) {
  return k.human ? !!s.explored[cp.y*s.w+cp.x] : !!k.ai.knownCamps?.includes(cp.id);
}
// Shared live sight only. Avoid building a sight map when the company
// itself can see the tile. Exploration alone never follows a moving unit.
function spots(s: State, c: Company, e: {x:number; y:number}) {
  const x=Math.floor(e.x),y=Math.floor(e.y);
  if(c.owner<0 || (s.decree!=='night'&&(x-Math.floor(c.x))**2 + (y-Math.floor(c.y))**2 <= COMPANY_SIGHT**2+1&&
      clearRay(s,wallMap(s),c.x,c.y,x,y)))return true;
  return seesTile(s,c.owner,x,y);
}
function chargeTarget(s: State, c: Company) {
  // The order is available immediately. Contact (c.tgt) updates on the next
  // tick and may refer to a screening line instead of the intended target.
  const id = c.order.kind === 'attack' && c.order.tt === 'c' ? c.order.id : c.tgt;
  let nearest: Company | undefined, best = Infinity;
  for (const e of s.companies) {
    if (!hostile(s, c.owner, e.owner)) continue;
    const d = Math.hypot(e.x - c.x, e.y - c.y);
    if (d > CHARGE.reach || (e.id !== id && d >= best) || !spots(s,c,e)) continue;
    if (!canReach(s, c, Math.floor(e.x), Math.floor(e.y))) continue;
    if (e.id === id) return e;
    nearest = e;
    best = d;
  }
  return nearest;
}
/** Use a company's ability. A volley needs a spot (tx,ty) within reach. Returns '' or why not. */
export function useAbility(s: State, c: Company, tx?: number, ty?: number): string {
  const why = abilityWhy(s, c); if (why) return why; const a = ABIL[c.type]!;
  if (a.id === 'volley') { if (tx === undefined || ty === undefined) return 'Pick a spot'; if (Math.hypot(tx - c.x, ty - c.y) > VOLLEY.reach + (onHillRanged(s, c) ? TACT.hillRange : 0)) return 'Too far'; c.abT = { x: tx, y: ty, t: s.time + a.dur }; }
  if (a.id === 'charge') {
    const t = chargeTarget(s, c);
    if (!t) return 'No foe within reach';
    const cmd = c.cmdAt;
    const rescue = c.order.rescue && c.order.id === t.id;
    const prev = c.order.kind === 'attack' && c.order.tt === 'c' ? c.then : c.order.kind === 'hold' ? undefined : { ...c.order };
    orderCompany(s, c, { kind: 'attack', tx: Math.floor(t.x), ty: Math.floor(t.y), k: t.owner, id: t.id, tt: 'c' });
    if(rescue)c.order.rescue=true;
    c.then = prev; c.tgt = t.id; c.cmdAt = cmd;
  }
  c.ab = s.time + a.cd; c.abOn = s.time + a.dur; c.chgHit = undefined; cev(s, a.id, c); return '';
}
function chargeHit(s: State, c: Company, foe: Company, blocked: boolean) {
  if (blocked) {
    const before = c.hp, shield = walled(s, foe);
    cev(s, 'shock', c);
    disrupt(c, FORMATION.chargeLoss);
    loseNerve(s, c, CHARGE.mor * (shield ? 1 : .5));
    hurtCompany(s, c, shield ? 12 : 6, foe.owner, foe);
    recordHit(s, foe, c, before, 'hit');
    return;
  }
  disrupt(foe, FORMATION.chargeLoss);
  hurtCompany(s, foe, CHARGE.dmg * COUNTER.knights[foe.type] * vigor(c), c.owner, c); if (s.companies.includes(foe)) { cev(s, 'shock', foe); loseNerve(s, foe, CHARGE.mor, c); }
  for (const e of s.companies) if (e !== foe && e.owner === foe.owner && Math.hypot(e.x - foe.x, e.y - foe.y) < 1.3) loseNerve(s, e, CHARGE.splash, c);
}
/** A volley in the air lands; abilities run out. Called each tick before the company acts. */
function abilities(s: State, c: Company) {
  const v = c.abT;
  if (v && s.time >= v.t) {
    c.abT = undefined;
    c.fight = s.time;
    for (const e of s.companies.slice()) {
      if (!hostile(s, c.owner, e.owner) || Math.hypot(e.x - v.x, e.y - v.y) > VOLLEY.radius) continue;
      const before = e.hp, blocked = walled(s, e);
      hurtCompany(s, e, VOLLEY.dmg * COUNTER.archers[e.type] * (onHillRanged(s, c) ? TACT.hillDmg : 1), c.owner, c); // the wall and a charge's arrow cover count inside
      recordHit(s, c, e, before, blocked ? 'block' : 'hit');
      if (e.hp > 0) loseNerve(s, e, VOLLEY.mor, c);
    }
    for (const b of s.buildings) {
      if ((b.type === 'keep' || b.type === 'tower') && hostile(s, c.owner, b.owner) &&
          Math.hypot(b.x + .5 - v.x, b.y + .5 - v.y) <= VOLLEY.radius + .6) b.supp = s.time + VOLLEY.supp;
    }
  }
  if (c.abOn !== undefined && s.time >= c.abOn) c.abOn = undefined;
}
/** The spot within this bowman company's reach where a volley would catch the most foes (at least minN), or null. */
export function bestVolleySpot(s: State, c: Company, minN = 1): [number, number] | null {
  let best: [number, number] | null = null, bn = minN - 1; const reach = VOLLEY.reach + (onHillRanged(s, c) ? TACT.hillRange : 0);
  for (const e of s.companies) { if (!hostile(s, c.owner, e.owner) || Math.hypot(e.x - c.x, e.y - c.y) > reach || !spots(s,c,e)) continue; let n = 1, sx = e.x, sy = e.y;
    for (const f of s.companies) if (f !== e && hostile(s, c.owner, f.owner) && Math.hypot(f.x - e.x, f.y - e.y) <= VOLLEY.radius * 0.8 && spots(s,c,f)) { n++; sx += f.x; sy += f.y; }
    if (n > bn) { const cx = sx / n, cy = sy / n; const ok = Math.hypot(cx - c.x, cy - c.y) <= reach; bn = n; best = ok ? [cx, cy] : [e.x, e.y]; } }
  return best;
}
/** Rivals use abilities as a sensible player would: a wall against a coming charge, a volley into a clump, a charge at a target in reach, fire pots at a keep. */
/** The player's companies use their abilities by themselves when Auto skills is on (default on at Squire and Knight), except for 30 s after you used one by hand. */
export const autoSkills = (s: State, k: Kingdom) => k.autoAb ?? s.difficulty < 2;
function aiAbility(s: State, c: Company, auto = false) {
  if ((s.tick + c.id) % 5 || !ABIL[c.type]) return;
  if (c.stance===2 && ABIL[c.type]!.id!=='wall') return;
  if (auto) { if (c.ab !== undefined && c.ab !== c.autoUsed && s.time < c.ab - ABIL[c.type]!.cd + 30) return; if (s.time - (c.cmdAt ?? -1e9) < 20) return; // under your hand: no auto skill for 20 s after an order of yours
    const was = c.ab; aiAbilityAct(s, c, true); if (c.ab !== was) c.autoUsed = c.ab; return; }
  aiAbilityAct(s, c, false);
}
function aiAbilityAct(s: State, c: Company, auto: boolean) {
  // a rival needs a moment to see what is happening: abilities only after foes have been near for 2.5 s (Squire), 1.2 s (Knight), 0.5 s (King), so a phone player can answer the opening
  // under fire from the walls in an assault: spearmen lock shields, bowmen sweep the nearest wall-walk (King and Knight only)
  if ((s.difficulty > 0 || auto) && s.time - (c.fortHit ?? -9) < 1.5 && (c.order.kind === 'assault' || c.order.kind === 'raid') && !abilityWhy(s, c)) { const id = ABIL[c.type]!.id;
    if (id === 'wall') { useAbility(s, c); return; }
    if (id === 'volley') { const reach = VOLLEY.reach + (onHillRanged(s, c) ? TACT.hillRange : 0); let fb: Building | undefined, bd = reach; for (const b of s.buildings) if ((b.type === 'keep' || b.type === 'tower') && hostile(s, c.owner, b.owner) && !(b.supp !== undefined && b.supp > s.time)) { const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (d < bd) { bd = d; fb = b; } }
      if (fb && !bestVolleySpot(s, c, 2)) { useAbility(s, c, fb.x + 0.5, fb.y + 0.5); return; } } }
  // rival knights under arrows spur at once: a charge is their shield on the way in
  if (!auto && c.type === 'knights' && c.prevAtk && s.time - c.prevAtk.t < 1.5 && !abilityWhy(s, c)) { const t = s.companies.find(e => e.id === c.prevAtk!.id);
    if (t && t.type === 'archers' && hostile(s, c.owner, t.owner) && !walled(s, t)) { const d = Math.hypot(t.x - c.x, t.y - c.y); if (d > 1.2 && d < 5.5 && (s.difficulty > 0 || d < 3)) { c.tgt = t.id; useAbility(s, c); return; } } }
  let near = false; for (const e of s.companies) if (Math.abs(e.x - c.x) < 6 && Math.abs(e.y - c.y) < 6 && hostile(s, c.owner, e.owner)) { near = true; break; }
  if (!near) { c.seen = undefined; return; } if (c.seen === undefined) c.seen = s.time; if (s.time - c.seen < (auto ? 0.5 : [2.5, 1.2, 0.5][s.difficulty]) || abilityWhy(s, c)) return;
  const id = ABIL[c.type]!.id;
  if (id === 'wall' && !auto && s.difficulty > 0 && c.prevAtk && s.time - c.prevAtk.t < 1 && c.hp < c.maxHp * 0.85 && s.companies.some(e => e.id === c.prevAtk!.id && U[e.type].range > 1.5 && Math.hypot(e.x - c.x, e.y - c.y) > 1.6) && !s.companies.some(e => hostile(s, c.owner, e.owner) && Math.hypot(e.x - c.x, e.y - c.y) < 1.6) && c.order.kind === 'hold') { useAbility(s, c); return; }
  if (id === 'wall') { for (const e of s.companies) if (e.type === 'knights' && hostile(s, c.owner, e.owner) && Math.hypot(e.x - c.x, e.y - c.y) < (abilityOn(s, e) ? 3.5 : 1.8)) { useAbility(s, c); return; } return; }
  if (id === 'volley') { if (auto && s.time - c.seen < 2.5) return; const best = bestVolleySpot(s, c, auto ? 3 : s.difficulty === 2 ? 2 : 3); if (best) useAbility(s, c, best[0], best[1]); return; }
  // yours charge only what a charge is for: bowmen, engines, a company already running or already taken in the flank; never a shield wall or spearmen
  if (id === 'charge' && auto) { let t: Company | undefined, bd = 5.5; for (const e of s.companies) {
      if (c.order.kind === 'attack' && c.order.tt === 'c' && e.id !== c.order.id) continue;
      if (c.returnedFrom===e.id || !hostile(s, c.owner, e.owner) || walled(s, e) || e.type === 'militia') continue; const d = Math.hypot(e.x - c.x, e.y - c.y); if (d <= 1.6 || d >= bd || !spots(s,c,e)) continue;
      if (e.type === 'archers' || e.type === 'siege' || e.route !== undefined || (e.flank !== undefined && s.time - e.flank < 2) || s.companies.some(o => o.owner === c.owner && o !== c && s.time - o.fight < 2 && Math.hypot(o.x - e.x, o.y - e.y) < 1.6 && isFlanked(s, e, c))) { bd = d; t = e; } }
    if (t && canReach(s, c, Math.floor(t.x), Math.floor(t.y))) { c.tgt = t.id; useAbility(s, c); } return; }
  if (id === 'charge') { const t = s.companies.find(e => e.id === c.tgt); if (t && hostile(s, c.owner, t.owner) && !walled(s, t) && !braced(s, t)) { const d = Math.hypot(t.x - c.x, t.y - c.y); if (d > 1.6 && d < 5.5) useAbility(s, c); } return; }
  if (id === 'pots' && c.order.kind === 'assault') { const tk = s.kingdoms[c.order.k], kp = tk ? getB(s, tk.keepId) : undefined; if (kp && Math.hypot(kp.x + 0.5 - c.x, kp.y + 0.5 - c.y) <= U.siege.range + 0.3) useAbility(s, c); }
}
// A melee advance meets a formed line at contact. Project onto the approach
// so a company off to one side, behind us or beyond the target cannot intercept.
function screeningLine(s: State, c: Company, tx: number, ty: number) {
  const reach = U[c.type].range;
  if (reach > 1.5) return;
  const dx = tx - c.x, dy = ty - c.y, length2 = dx * dx + dy * dy;
  let first = length2, screen: Company | undefined;
  for (const line of s.companies) {
    if (line.type !== 'militia' || !hostile(s, c.owner, line.owner)) continue;
    const x = line.x - c.x, y = line.y - c.y, distance2 = x * x + y * y;
    if (distance2 > reach * reach) continue;
    const along = x * dx + y * dy;
    // A right-angle approach to the rear company is a flank. Ordering a
    // march onto the spearmen's own position still meets the line.
    if (along <= distance2 && (tx !== line.x || ty !== line.y)) continue;
    if (along > first || (x * dy - y * dx) ** 2 >= COMBAT.spacing ** 2 * length2) continue;
    if (!canStep(s, Math.floor(c.x), Math.floor(c.y), Math.floor(line.x), Math.floor(line.y))) continue;
    if (!walled(s, line) && (!braced(s, line) || isFlanked(s, line, c))) continue;
    screen = line;
    first = along;
  }
  return screen;
}
// Choose the contact before windup, leaving the order intact if the line breaks.
function engage(s: State, c: Company, foe: Company) {
  foe = screeningLine(s, c, foe.x, foe.y) ?? foe;
  const def = U[c.type], fd = Math.hypot(foe.x - c.x, foe.y - c.y); c.tgt = foe.id;
  if (fd > rangeOf(s, c) || (def.range <= 1.5 && !meleeLane(s,c,foe))) { if (!walled(s, c) && !standsGround(c)) moveToward(s, c, foe.x, foe.y); return; } // a shield wall does not step out of line; bowmen told to defend keep their ground (a hill)
  beginAttack(s, c, foe);
  if (c.swing?.resolved && !standsGround(c) && def.range > 1.5 && U[foe.type].range < 1.5 && fd < COMBAT.kiteAt && c.type !== 'siege') {
    const l = fd || 1, d = def.speed * COMBAT.kiteSpeed * DT;
    const nx = c.x + (c.x - foe.x) / l * d, ny = c.y + (c.y - foe.y) / l * d;
    if (walkable(s, nx, ny) && !s.bAt[Math.floor(ny) * s.w + Math.floor(nx)]) {
      advanceLand(s, c, nx, ny, d); c.path = [];
    }
  }
}
// A nearby target can be a long march away across a river. Only interrupt
// an advance for a local fight. Deliberate attacks can still take a long route.
function localFight(s:State,c:Company,x:number,y:number,distance:number) {
  if (distance <= rangeOf(s,c) && (U[c.type].range>1.5 || meleeLane(s,c,{x,y}))) return true;
  const cx=Math.floor(c.x),cy=Math.floor(c.y),tx=Math.floor(x),ty=Math.floor(y);
  if (canStep(s,cx,cy,tx,ty)) return true;
  const limit=Math.ceil(distance)+2;
  if (c.path[c.path.length-1]===ty*s.w+tx && c.repath>0 && c.path.length<=limit) return true;
  const steps=findPath(s,c.owner,cx,cy,tx,ty,c.type).length;
  return steps>0 && steps<=limit;
}
// the best foe within R of the company (and within L of its post, or beside a cry for help): nearest, but reaching further for the troops it counters
function acquire(s: State, c: Company, R: number, ax: number, ay: number, L: number, al: { x: number; y: number } | null): Company | null {
  // Preference for a counter or a previous target only matters if a
  // stationary defender can actually deliver the blow.
  const fixedReach = walled(s, c) || standsGround(c) ? rangeOf(s, c) : undefined;
  let best: Company | null = null, bs = 1e9;
  const focus = !s.multiplayer && s.difficulty === 2 && c.owner >= 0 && (!s.kingdoms[c.owner].human || s.headless);
  for (const e of s.companies) {
    // Most of the valley is out of reach: rule that out before any costlier question.
    const reach = fixedReach ?? R + (e.id === c.tgt ? 1.5 : 0);
    if (Math.abs(e.x - c.x) > reach || Math.abs(e.y - c.y) > reach) continue;
    if ((e.tut && e.awaitingOrder && s.tut>=0) || !hostile(s, c.owner, e.owner)) continue;
    const d = Math.hypot(e.x - c.x, e.y - c.y);
    if (d > reach) continue;
    if (s.multiplayer ? !spots(s,c,e) : !clearRay(s,wallMap(s),c.x,c.y,e.x,e.y)) continue;
    if (!s.multiplayer && c.owner===0 && e.owner===-1 && e.order.kind==='recall' &&
        (e.id===c.returnedFrom || !spots(s,c,e))) continue;
    if (fixedReach !== undefined && fixedReach<=1.5 && !meleeLane(s,c,e)) continue;
    if (Math.hypot(e.x - ax, e.y - ay) > L && !(al && Math.hypot(e.x - al.x, e.y - al.y) <= 4)) continue;
    if ((c.order.kind==='amove'||c.order.kind==='patrol') && !localFight(s,c,e.x,e.y,d)) continue;
    const sc = d - COMBAT.counterPull * (COUNTER[c.type][e.type] - 1) - (e.id === c.tgt ? COMBAT.stick : 0)
      - (focus ? RIVALS.focus * (1 - e.hp / e.maxHp) : 0); if (sc < bs) { bs = sc; best = e; } }
  return best;
}
// attack-move and patrol also fall on outlaw camps and, in wartime, on unfortified enemy buildings beside the road
function strikeNearby(s: State, c: Company): boolean {
  const def = U[c.type];
  if (s.camps) for (const cp of s.camps) if (cp.kind === 'camp') { const d = Math.hypot(cp.x + 0.5 - c.x, cp.y + 0.5 - c.y); if (d > 2.6 || (d > 1.45 && !localFight(s,c,cp.x+.5,cp.y+.5,d))) continue; if (d <= Math.max(def.range, 1.45)) { beginAttack(s, c, cp); } else moveToward(s, c, cp.x + 0.5, cp.y + 0.5); return true; }
  if (!s.war[c.owner].some(v => v)) return false;
  let tb: Building | undefined, bd = 2.2; for (const b of s.buildings) if (b.owner !== c.owner && s.war[c.owner][b.owner] && !isFort(b.type)) { const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (d < bd && (d <= 1.45 || localFight(s,c,b.x+.5,b.y+.5,d))) { bd = d; tb = b; } }
  if (!tb) return false; if (bd <= Math.max(def.range, 1.45)) beginAttack(s, c, tb); else moveToward(s, c, tb.x + 0.5, tb.y + 0.5); return true;
}
/** The share of its strength below which a company leaves a raid or assault to heal. Rivals on King rotate a hurt company out while fresh ones stand near. */
function hurtShare(s: State, c: Company, k: Kingdom) {
  if (s.multiplayer || k.human) return 0.3;
  if (s.difficulty === 2 && c.hp < c.maxHp * RIVALS.rotate && s.companies.reduce((n, o) => n + (o !== c && o.owner === c.owner && o.type !== 'siege' && o.rest === undefined && o.hp > o.maxHp * 0.7 && Math.hypot(o.x - c.x, o.y - c.y) < 4 ? 1 : 0), 0) >= RIVALS.rotateWith) return RIVALS.rotate;
  return RIVALS.hurt[s.difficulty];
}
// walk to a tile; a company that cannot get any nearer gives up and holds where it stands, instead of pushing at a wall or a shore forever
function marchTo(s: State, c: Company, tx: number, ty: number): boolean {
  if (Math.hypot(c.x - tx - 0.5, c.y - ty - 0.5) <= 0.3) return true; const px = c.x, py = c.y; moveToward(s, c, tx + 0.5, ty + 0.5, c.pace);
  if (px === c.x && py === c.y) { c.stuck = (c.stuck ?? 0) + DT; if (c.stuck > 3) { c.stuck = 0; return true; } } else c.stuck = 0; return false;
}
// Report the last band leaving an intact site. Another court can intercept
// them, and an earlier band may have stolen supplies, so never assume who
// saved the building or how much was lost. Pillage and fire report themselves.
function finishOutlawRaid(s: State, order: Order, stoodDown = false) {
  if (s.headless || order.kind !== 'raid' || order.k !== 0 || !order.id) return;
  const b = getB(s, order.id);
  if (!b || b.owner !== 0 || b.hp <= 0 || s.companies.some(c => c.owner < 0 && c.hp > 0 &&
    c.order.kind === 'raid' && c.order.id === b.id)) return;
  const message = stoodDown ? 'The hired raiders have stood down.' : 'Outlaw raid over.';
  toast(s, 0, `${message} Your ${B[b.type].name} still stands.`, 'good', b.x, b.y);
}
// outlaws: camp guards hold their lair, raiders pillage one building and ride home, everyone fights whoever comes close
function tickOutlaw(s: State, c: Company) {
  if (c.tut && c.awaitingOrder && s.tut>=0) return;
  const def = U[c.type], o = c.order; const cp = s.camps ? s.camps.find(x => x.id === c.camp) : undefined; const hx = cp ? cp.x + 0.5 : (o.px ?? o.tx) + 0.5, hy = cp ? cp.y + 0.5 : (o.py ?? o.ty) + 0.5; // a band without a lair rides back where it came from
  if (o.kind === 'raid' && c.hp < c.maxHp * OUTLAW.flee) {
    c.order = { kind: 'recall', tx: Math.floor(hx), ty: Math.floor(hy), k: -1 };
    c.path = [];
    finishOutlawRaid(s, o);
  }
  if (c.order.kind !== 'recall') { let foe: Company | null = null, fd = c.tut ? 1.6 : OUTLAW.sight;
    for (const e of s.companies) if (e.owner >= 0) { const d = Math.hypot(e.x - c.x, e.y - c.y); if (d < fd + (e.id === c.tgt ? 1 : 0) && (o.kind !== 'hold' || Math.hypot(e.x - hx, e.y - hy) <= OUTLAW.leash)) { fd = d; foe = e; } }
    if (foe) { engage(s, c, foe); return; } }
  c.tgt = undefined;
  if (c.order.kind === 'hold') { if (Math.hypot(c.x - o.tx - 0.5, c.y - o.ty - 0.5) > 0.3) moveToward(s, c, o.tx + 0.5, o.ty + 0.5); return; }
  if (c.order.kind === 'recall') {
    // Packing gives a distant watch time to respond even when playing at 3×.
    if(c.stolen && packing(s,c))return;
    if (Math.hypot(c.x - hx, c.y - hy) > 0.8 && !marchTo(s, c, Math.floor(hx), Math.floor(hy))) return;
    // marchTo also finishes when blocked. A loaded band must physically
    // reach the gate before it can deposit supplies or leave the map.
    if(c.stolen&&Math.hypot(c.x-hx,c.y-hy)>.8)return;
    if(c.stolen)releaseWatch(s,c); // Hired bands leave the map without a camp.
    if (cp?.kind === 'camp'&&c.stolen) {
      if(!cp.stolen && seesTile(s,0,cp.x,cp.y))
        toast(s,0,'The raiders reached camp. Destroy it to recover supplies.','warn',cp.x,cp.y,undefined,undefined,{a:'camp:'+cp.id,label:'Camp'});
      storeSupplies(c, cp);
    }
    const i = s.companies.indexOf(c);
    if (i >= 0) s.companies.splice(i, 1);
    return;
  }
  const b = o.id ? getB(s, o.id) : undefined; if (!b) { c.order = { kind: 'recall', tx: Math.floor(hx), ty: Math.floor(hy), k: -1 }; c.path = []; return; }
  if (Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y) > 1.45) { moveToward(s, c, b.x + 0.5, b.y + 0.5); return; }
  beginAttack(s, c, b); c.pill = (c.pill ?? 0) + DT;
  if (c.pill >= OUTLAW.pillage) {
    const k = s.kingdoms[b.owner], bag = { food: 0, gold: 0 };
    for (const r of ['food', 'gold'] as const) {
      const v = Math.min(k.res[r], OUTLAW.steal[r] ?? 0);
      if (v >= 1) { k.res[r] -= v; bag[r] = v; }
    }
    const took = supplyText(bag);
    if (took && !s.multiplayer && b.owner === 0 && (cp?.kind === 'camp' || c.camp === -1)) c.stolen = {...bag,depart:s.time+(Math.hypot(c.x-hx,c.y-hy)<=3?NEAR_PACK_SECONDS:PACK_SECONDS)};
    const hint = !c.stolen ? 'Post troops nearby to stop future raids.' : cp?.kind === 'camp' ? 'Land a hit or take their camp.' : 'Hit them before they escape.';
    toast(s, b.owner, c.stolen ? `Bandits loading ${took} at your ${B[b.type].name}. ${hint}` : `Bandits rode off from your ${B[b.type].name}${took ? ' with ' + took : ''}. ${took ? hint : 'Nothing was lost.'}`,
      'bad', b.x, b.y, undefined, undefined, c.stolen ? { a: 'supplies:' + c.id, label: 'Find' } : undefined);
    c.order = { kind: 'recall', tx: Math.floor(hx), ty: Math.floor(hy), k: -1 }; c.path = []; }
}
/** Each company called home gets its own tile beside the keep (by its id), so a recalled army does not stack into one untappable pile. */
// each company of a realm has its own tile by the keep (by its place in the muster roll), so a recalled army stands in ranks, not in a heap
const slotCache = new WeakMap<State, Map<number, { key: string; ids: number[]; slots: [number, number][] }>>();
export function homeSlot(s: State, k: Kingdom, c: Company): [number, number] {
  let m = slotCache.get(s); if (!m) { m = new Map(); slotCache.set(s, m); } let e = m.get(k.id); const n = s.companies.reduce((a, o) => a + (o.owner === k.id ? 1 : 0), 0), key = Math.floor(s.tick / 25) + ':' + n + ':' + s.buildings.length; // the roll is re-read every 5 s or when the army or the town changes
  if (!e || e.key !== key) {
    const ids = s.companies.filter(o => o.owner === k.id).map(o => o.id).sort((a, b) => a - b);
    const gateOpen = walkable(s, k.hx, k.hy + 1);
    let slots = formationSlots(s, k.hx, gateOpen ? k.hy + 1 : k.hy, Math.max(10, ids.length));
    if (!gateOpen) {
      // A blocked gate must not place recruits on the opposite bank.
      slots = slots.filter(([x, y]) => canStep(s, k.hx, k.hy, x, y));
      if (!slots.length) slots.push([k.hx, k.hy]);
    }
    e = { key, ids, slots }; m.set(k.id, e);
  }
  const i = e.ids.indexOf(c.id), slot = e.slots[(i < 0 ? c.id : i) % e.slots.length];
  return walkable(s, slot[0], slot[1]) ? slot : [k.hx, k.hy];
}
function desertion(s: State, c: Company, k: Kingdom) {
  if ((k.res.food <= 0 && k.rates.net.food < 0) || (k.res.gold <= 0 && k.rates.net.gold < 0 && (s.multiplayer || arrearsLevel(k) >= 2))) {
    if(c.hp<=.8*DT){hurtCompany(s,c,c.hp,-1);return true;}
    c.hp-=.8*DT;
    if (throttled(s, k, 'desert', 40)) toast(s, k.id, 'Unpaid, unfed soldiers are deserting.', 'bad');
  }
  return false;
}
function pursueGeneral(s:State,c:Company) {
  const o=c.order, g=s.generals?.[o.k];
  if(!g||g.owner!==o.id||!s.kingdoms[g.owner].alive||!hostile(s,c.owner,g.owner)||
      g.hp<=0||g.downUntil>s.time||c.route!==undefined){
    cancelWindup(c);holdHere(c);return;
  }
  if(!spots(s,c,g)){
    // Losing the scout must sever the tracking link and any strike in
    // flight. Search only the last tile that was actually seen.
    orderCompany(s,c,{kind:'move',tx:o.tx,ty:o.ty,k:-1});
    return;
  }
  o.tx=Math.floor(g.x);o.ty=Math.floor(g.y);
  if(c.swing&&!c.swing.resolved)return;
  // A formed line can physically shield its leader from a charge. Keep
  // the original order so opening a gap restores the pursuit.
  const screen=screeningLine(s,c,g.x,g.y);
  if(screen){engage(s,c,screen);return}
  c.tgt=undefined;
  const range=rangeOf(s,c);
  if(Math.hypot(c.x-g.x,c.y-g.y)<=range&&(range>1.5||meleeLane(s,c,g))){
    beginAttack(s,c,g);return;
  }
  if(!walled(s,c)){
    moveToward(s,c,g.x,g.y);
    // A changing shoreline or new wall may sever a route after dispatch.
    if(c.pathTo===o.ty*s.w+o.tx&&!c.path.length&&
        (Math.floor(c.x)!==o.tx||Math.floor(c.y)!==o.ty))holdHere(c);
  }
}
function tickCompany(s: State, c: Company) {
  abilities(s, c); nerve(s, c, c.owner >= 0 ? s.kingdoms[c.owner] : null); // tactics: a volley lands, abilities run out, nerve returns
  expireAttack(s, c);
  if (c.owner < 0) {
    if (c.swing && !c.swing.resolved) {
      if (c.order.kind === 'raid' && c.swing.target.kind === 'building') c.pill = (c.pill ?? 0) + DT;
      return;
    }
    tickOutlaw(s, c); return;
  }
  const k = s.kingdoms[c.owner], def = U[c.type]; const st = c.type === 'siege' ? 2 : c.stance ?? 0, agg = st === 0;
  if(c.order.meeting && !s.multiplayer)meetGeneral(s,c);
  // Old saves can contain an assault winding up before the envoy leaves.
  // Stand down before that blow lands, even between the rival's decisions.
  if (c.order.kind === 'assault' && c.order.k === 0 &&
      ((k.ai.pushAsk === 0 && s.time < (k.ai.pushWhen ?? 0)) || (s.event?.id === 'lastpush' && s.event.data?.from === k.id)))
    orderCompany(s, c, { kind: 'hold', tx: Math.floor(c.x), ty: Math.floor(c.y), k: -1 });
  if (Math.hypot(c.x - k.hx - 0.5, c.y - k.hy - 0.5) < 3.2 && s.time - c.fight > 4) c.hp = Math.min(c.maxHp, c.hp + 2.5 * DT);
  // a battered company resting at its field rally binds its wounds, then goes back to the raid or assault it left
  if (c.rest !== undefined) { if (s.time - c.fight > 5) c.hp = Math.min(c.maxHp, c.hp + COMBAT.fieldHeal * (k.human ? 1 : RIVALS.heal) * DT);
    if (c.hp >= c.maxHp * (k.human ? COMBAT.healed : RIVALS.back) && c.resume && c.route === undefined && s.time - c.fight > 3) { const r = c.resume; c.rest = undefined; c.resume = undefined; c.order = r; c.path = []; if (k.human && throttled(s, k, 'rejoin', 15)) toast(s, k.id, `Your ${def.name} have bound their wounds and ${r.kind==='hold'||r.kind==='guard'?'return to their post':r.kind==='assault'?'rejoin the assault':r.kind==='raid'?'rejoin the raid':'resume their orders'}.`, 'info', Math.floor(c.x), Math.floor(c.y)); }
    else if (!c.resume || (c.order.kind !== 'move' && c.order.kind !== 'hold')) c.rest = undefined; }
  if (desertion(s, c, k)) return;
  if(c.camped&&c.order.kind==='hold'&&c.fatigue&&(c.fight===0||s.time-c.fight>=2))return;
  // defensive stance: badly hurt troops fall back to the keep, heal, and return to what they were doing
  if (st === 1 && c.hp < c.maxHp * COMBAT.fallback && c.order.kind !== 'recall') {
    const was = c.order.rescue && c.then ? c.then : c.order;
    orderCompany(s, c, {kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1});
    if (was.kind !== 'raid' && was.kind !== 'assault' && was.kind !== 'attack') c.resume = was;
    toast(s, k.id, `Your wounded ${def.name} are falling back to heal.`, 'warn', Math.floor(c.x), Math.floor(c.y));
    return;
  }
  // An automatic charge or shield wall would interrupt a withdrawal even
  // after the grace period for hand orders ends.
  const marching = c.order.kind === 'move' || c.order.kind === 'recall';
  const regrouping = (c.order.regroupUntil ?? 0) > s.time;
  if (!marching && !regrouping && c.order.tt!=='general') {
    if (!k.human || s.headless) aiAbility(s, c);
    else if (autoSkills(s, k)) aiAbility(s, c, true);
  }
  const o = c.order;
  if(o.kind==='attack'&&o.tt==='general')return pursueGeneral(s,c);
  if (c.swing && !c.swing.resolved) {
    if (c.route !== undefined || (c.swing.target.kind === 'company' && (marching || (c.stance === 2 && o.kind !== 'attack')))) cancelWindup(c);
    else return;
  }
  // a target the player pointed at: pursued whatever the stance
  if (o.kind === 'attack' && o.tt === 'c' && c.route === undefined) {
    const foe=s.companies.find(e=>e.id===o.id);
    if (!foe || !hostile(s,c.owner,foe.owner) || !spots(s,c,foe) || (o.rescue&&!foe.stolen)) {
      c.tgt=undefined;
      if (o.rescue && c.then) orderCompany(s,c,c.then);
      else if (c.then) { c.order=c.then; c.then=undefined; c.path=[]; }
      else if(foe && hostile(s,c.owner,foe.owner)) {
        c.order={kind:'move',tx:o.tx,ty:o.ty,k:-1};c.path=[];
      } else holdHere(c);
      return;
    }
    o.tx=Math.floor(foe.x);o.ty=Math.floor(foe.y);engage(s,c,foe);return;
  }
  // who to fight unasked: sight R around the company, leash L around its post
  let R = 0, L = 1e9, ax = c.x, ay = c.y;
  switch (o.kind) {
    case 'hold': case 'guard': R = agg ? COMBAT.aggSight : COMBAT.defSight; L = agg ? COMBAT.aggLeash : COMBAT.defLeash; ax = o.tx + 0.5; ay = o.ty + 0.5; break;
    case 'amove': case 'patrol': R = agg ? COMBAT.aggSight : COMBAT.defSight; break;
    case 'raid': case 'assault': R = COMBAT.raidSight;
      // your raid marches as one body to what you pointed at: on the way it answers only blows on itself (or on a company marching with it), not every bandit it passes
      if (k.human && Math.hypot(c.x - o.tx - 0.5, c.y - o.ty - 0.5) > 4.5 && !s.companies.some(e => e.owner === c.owner && e.order.kind === o.kind && e.order.k === o.k && e.order.tx === o.tx && e.order.ty === o.ty && e.hitAt !== undefined && s.time - e.hitAt < 2.5 && Math.hypot(e.x - c.x, e.y - c.y) < 3)) R = 0;
      break;
    case 'attack': R = COMBAT.raidSight; break;
    case 'move': case 'recall': break; // Keep marching under fire, including a wounded company's automatic recall.
    case 'scout': R = c.hitAt !== undefined && s.time - c.hitAt < 4 ? 0 : COMBAT.passSight; break; // a scout that has been struck rides on instead of trading blows
  }
  if (regrouping) { R = L = rangeOf(s, c); ax = c.x; ay = c.y; }
  if (st === 2 || c.route !== undefined) R = 0; // a routing company only runs
  const al = !regrouping && R > 0 && (o.kind === 'hold' || o.kind === 'guard') && k.alarm && s.time - k.alarm.t < COMBAT.alarmFor && Math.hypot(k.alarm.x - ax, k.alarm.y - ay) <= (agg ? COMBAT.alarmAgg : COMBAT.alarmDef) ? k.alarm : null;
  const foe = R > 0 ? acquire(s, c, R, ax, ay, L, al) : null;
  if (foe) { engage(s, c, foe); return; }
  c.tgt = undefined;
  if (walled(s, c)) return; // a shield wall holds its ground until it is lowered
  if (al && !standsGround(c) && Math.hypot(c.x - al.x, c.y - al.y) > 1.5) { moveToward(s, c, al.x, al.y); return; } // bowmen holding a hill do not leave it for a cry for help
  if (o.kind === 'attack') { // an outlaw lair
    const cp = s.camps ? s.camps.find(x => x.id === o.id) : undefined; if (!cp) { holdHere(c); return; }
    const d = Math.hypot(cp.x + 0.5 - c.x, cp.y + 0.5 - c.y);
    if (cp.kind === 'ruin') { if (d > 0.8) { if (marchTo(s, c, cp.x, cp.y)) holdHere(c); } return; } // the hoard is taken once its guards are dead and a company stands on it
    if (d <= Math.max(def.range, 1.45)) { beginAttack(s, c, cp); } else moveToward(s, c, cp.x + 0.5, cp.y + 0.5); return;
  }
  // engines never fall back (they would hand the keep to whoever is still shooting); anyone within 3 tiles of the keep they storm holds on until 15%
  const atKeep = o.kind === 'assault' && (() => { const kb = s.kingdoms[o.k] ? getB(s, s.kingdoms[o.k].keepId) : undefined; return !!kb && Math.hypot(kb.x + 0.5 - c.x, kb.y + 0.5 - c.y) < 3; })();
  if (c.type !== 'siege' && c.hp < c.maxHp * (atKeep ? 0.15 : hurtShare(s, c, k)) && (o.kind === 'raid' || o.kind === 'assault')) {
    // yours fall back to a rally out of bowshot (the assault's form-up line), heal there and return; rivals' go home, where their ruler gives new orders
    const tk2 = s.kingdoms[o.k], tb = o.kind === 'assault' && tk2 ? getB(s, tk2.keepId) : undefined; const gx = tb ? tb.x : o.tx, gy = tb ? tb.y : o.ty;
    if (k.human || !s.multiplayer) { const dx = k.hx - gx, dy = k.hy - gy, l = Math.hypot(dx, dy) || 1, back = o.kind === 'assault' ? COMBAT.formUp + 3 : 7 /* beyond a defender's leash, so they are not chased to the rally */; const [rx, ry] = formationSlots(s, Math.round(gx + dx / l * back), Math.round(gy + dy / l * back), 1)[0];
      c.resume = { ...o }; c.rest = s.time; c.order = { kind: 'move', tx: rx, ty: ry, k: -1 }; c.path = []; c.tgt = undefined; if (k.human && throttled(s, k, 'fallback', 12)) toast(s, k.id, `Your battered ${def.name} fall back to rally out of bowshot. They rejoin when their wounds are bound.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
    c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; toast(s, k.id, `Your battered ${def.name} are falling back.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
  if (o.kind === 'hold' || o.kind === 'guard') { if (o.kind === 'guard' && o.id && !getB(s, o.id)) o.kind = 'hold'; if (!posted(c) && Math.hypot(c.x - o.tx - 0.5, c.y - o.ty - 0.5) > 0.3) moveToward(s, c, o.tx + 0.5, o.ty + 0.5); return; }
  if (o.kind === 'move') { if (marchTo(s, c, o.tx, o.ty) && !nextPost(s,c)) finishWithdrawal(s, c); return; }
  if (o.kind === 'amove') { if (R > 0 && strikeNearby(s, c)) return; if (marchTo(s, c, o.tx, o.ty) && !nextPost(s,c)) holdHere(c); return; }
  if (o.kind === 'patrol') { if (R > 0 && strikeNearby(s, c)) return; const far = !!o.leg && o.px !== undefined && o.py !== undefined; if (marchTo(s, c, far ? o.px! : o.tx, far ? o.py! : o.ty)) o.leg = o.leg ? 0 : 1; return; }
  if (o.kind === 'recall') { const [hx2, hy2] = homeSlot(s, k, c); if (Math.hypot(c.x - hx2 - 0.5, c.y - hy2 - 0.5) > 0.6) moveToward(s, c, hx2 + 0.5, hy2 + 0.5); else if (!c.resume) finishWithdrawal(s, c, hx2, hy2); else if (c.hp >= c.maxHp * COMBAT.healed) { c.order = c.resume; c.resume = undefined; c.path = []; } return; }
  if (o.kind === 'scout') {
    // scouts look, they do not fight: struck, they ride away from the blow, and badly hurt they go home to heal
    if (c.hitAt !== undefined && s.time - c.hitAt < DT * 1.5) {
      if (c.hp < c.maxHp * COMBAT.scoutFlee) { c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; if (throttled(s, k, 'scoutflee', 20)) toast(s, k.id, `Your ${def.name} scouts were mauled and are riding home.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
      const e = s.companies.find(x => x.id === c.hitBy); if (e) { const dx = c.x - e.x, dy = c.y - e.y, l = Math.hypot(dx, dy) || 1; const fx = Math.round(c.x + dx / l * 6), fy = Math.round(c.y + dy / l * 6);
        if (fx >= 1 && fy >= 1 && fx < s.w - 1 && fy < s.h - 1 && walkable(s, fx, fy) && Math.hypot(fx - o.tx, fy - o.ty) > 2) { o.tx = fx; o.ty = fy; c.path = []; c.repath = 0; if (k.human && throttled(s, k, 'scouthit', 20)) toast(s, k.id, `Your ${def.name} scouts were attacked and are pulling back.`, 'warn', Math.floor(c.x), Math.floor(c.y)); } }
    }
    // round 7: a scout turns back before the fight, not after it: an outlaw band, an enemy company or a lair within COMBAT.scoutWary tiles sends it away from them,
    // and a scout already worn below COMBAT.scoutHome of its strength goes home to mend (a lone spearmen company used to ride into a lair and die there)
    { const W = COMBAT.scoutWary; let fx = 0, fy = 0, fd = 1e9; const note = (x: number, y: number, r: number) => { const d = Math.hypot(c.x - x, c.y - y); if (d < r && d < fd) { fd = d; fx = x; fy = y; } };
      for (const e of s.companies) {
        if (e.owner === c.owner || e.type === 'siege' || !hostile(s, k.id, e.owner)) continue;
        if (Math.hypot(c.x-e.x,c.y-e.y) < W && spots(s,c,e)) note(e.x, e.y, W);
      }
      for (const cp of s.camps ?? []) {
        if (Math.hypot(c.x-cp.x-.5,c.y-cp.y-.5) >= W-1) continue;
        if (knownCamp(s,k,cp) || spots(s,c,cp)) {
          // A scout may turn back before the next decision at court.
          if (!k.human && !knownCamp(s,k,cp)) (k.ai.knownCamps ??= []).push(cp.id);
          note(cp.x+.5,cp.y+.5,W-1);
        }
      }
      if (fd < 1e9) { if (c.hp < c.maxHp * COMBAT.scoutHome) { c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; if (k.human && throttled(s, k, 'scoutflee', 20)) toast(s, k.id, `Your ${def.name} scouts met a fight they cannot win and are riding home.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
        const dx = c.x - fx, dy = c.y - fy, l = Math.hypot(dx, dy) || 1, ax = Math.round(c.x + dx / l * 8), ay = Math.round(c.y + dy / l * 8);
        if (ax >= 1 && ay >= 1 && ax < s.w - 1 && ay < s.h - 1 && walkable(s, ax, ay) && (Math.hypot(ax - o.tx, ay - o.ty) > 2 || o.tx < 0)) { o.tx = ax; o.ty = ay; c.path = []; c.repath = 0; if (k.human && throttled(s, k, 'scoutwary', 30)) toast(s, k.id, `Your ${def.name} scouts saw danger ahead and turned away.`, 'info', Math.floor(c.x), Math.floor(c.y)); } } }
    if (o.tx < 0 || Math.hypot(c.x - o.tx - 0.5, c.y - o.ty - 0.5) < 0.6 || (c.repath <= 0 && !c.path.length && o.tx >= 0 && rnd(s) < 0.3)) {
      let best = -1, bs = -1e9;
      // known dangers are given a wide berth: bandit camps and ruins, and the keeps of realms at war with this one
      const danger: [number, number, number][] = []; if (s.camps) for (const cp of s.camps) if (knownCamp(s,k,cp)) danger.push([cp.x, cp.y, 4.2]);
      for (const o2 of s.kingdoms) if (o2.alive && s.war[k.id][o2.id] && (!k.human || s.explored[o2.hy * s.w + o2.hx])) danger.push([o2.hx, o2.hy, 5]);
      if (!k.human) for (const o2 of s.kingdoms) if (o2.alive && o2.id !== k.id && !s.war[k.id][o2.id]) danger.push([o2.hx, o2.hy, 6.5]); // a rival's scouts keep out of towns they are at peace with
      for (let i = 0; i < 24; i++) { const x = 1 + Math.floor(rnd(s) * (s.w - 2)), y = 1 + Math.floor(rnd(s) * (s.h - 2)), j = y * s.w + x; if (s.terrain[j] === T.WATER) continue;
        let sc = (k.human && !s.explored[j] ? 40 : 0) - Math.hypot(x - c.x, y - c.y) * (k.human ? 1 : 0.2) + rnd(s) * 6; for (const [dx, dy, r] of danger) if (Math.hypot(x - dx, y - dy) < r) sc -= 60; if (sc > bs) { bs = sc; best = j; } }
      if (best >= 0) { o.tx = best % s.w; o.ty = Math.floor(best / s.w); c.path = []; c.repath = 0; }
    }
    if (o.tx >= 0) moveToward(s, c, o.tx + 0.5, o.ty + 0.5); return;
  }
  // raid / assault
  const tk = s.kingdoms[o.k]; if (!tk || !tk.alive || !s.war[c.owner][o.k]) { c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; return; }
  let target: Building | undefined;
  if (o.kind === 'assault') target = getB(s, tk.keepId);
  else {
    let bd = 1e9; const pick = o.id !== undefined ? getB(s, o.id) : undefined; if (pick && pick.owner === o.k) { target = pick; bd = -1; } // the building you pointed at stays the target while it stands
    // If the target falls, a rival's raiders can pick another building only in their own sight.
    if (!target) {
      const seen = (b: Building) => k.human || (b.x - Math.floor(c.x)) ** 2 + (b.y - Math.floor(c.y)) ** 2 <= COMPANY_SIGHT ** 2 + 1;
      for (const b of s.buildings) if (b.owner === o.k && b.type !== 'keep' && seen(b)) { const dt = Math.hypot(b.x - o.tx, b.y - o.ty); if (dt > 3.6) continue; const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y) + (b.type === 'wall' ? 6 : 0); if (d < bd) { bd = d; target = b; } }
      if (!target) { for (const b of s.buildings) if (b.owner === o.k && b.type !== 'keep' && b.type !== 'wall' && seen(b)) { const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (d < 8 && d < bd) { bd = d; target = b; } } if (target) { o.tx = target.x; o.ty = target.y; } }
      if (target && !k.human) { o.id = target.id; o.tx = target.x; o.ty = target.y; }
    }
    if (!target) { c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; return; }
  }
  if (!target) return;
  const d = Math.hypot(target.x + 0.5 - c.x, target.y + 0.5 - c.y);
  // an assault forms up out of bowshot until its slow trebuchets arrive, instead of feeding the keep one company at a time
  if (o.kind === 'assault' && c.type !== 'siege' && k.human) { // yours wait further out, where you can see them gather ("Forming up" is drawn over them)
    if (d < COMBAT.formUp + 0.5 && d > 4.2) for (const e of s.companies) if (e.owner === c.owner && e.type === 'siege' && e.order.kind === 'assault' && e.order.k === o.k && Math.hypot(target.x + 0.5 - e.x, target.y + 0.5 - e.y) > COMBAT.formUp + 1.5) { c.form = s.time; return; }
  } else if (o.kind === 'assault' && c.type !== 'siege' && d < 6.5 && d > 4.2) { for (const e of s.companies) if (e.owner === c.owner && e.type === 'siege' && e.order.kind === 'assault' && e.order.k === o.k && Math.hypot(target.x + 0.5 - e.x, target.y + 0.5 - e.y) > 7.5) return; }
  const soft = c.type === 'siege' && (terrainOf(s, c) === T.FORD || terrainOf(s, c) === T.FOREST) && d > 1.8; // an engine does not set up in a ford or among trees: it rolls on to firm ground
  if (d <= Math.max(def.range, 1.45) && !soft) beginAttack(s, c, target); else moveToward(s, c, target.x + 0.5, target.y + 0.5, c.pace);
}

// ---------- outlaws ----------
function freeSpot(s: State, tries: number): [number, number] | null {
  let best: [number, number] | null = null, bs = -1e9; const keeps = s.kingdoms.filter(k => k.alive);
  for (let i = 0; i < tries; i++) { const x = 2 + Math.floor(rnd(s) * (s.w - 4)), y = 2 + Math.floor(rnd(s) * (s.h - 4)), t = s.terrain[y * s.w + x]; const r = rnd(s);
    if ((t !== T.GRASS && t !== T.FERTILE) || s.bAt[y * s.w + x]) continue; const ds = keeps.map(k => Math.hypot(k.hx - x, k.hy - y)).sort((a, b) => a - b);
    if (ds[0] < OUTLAW.keepDist || s.camps!.some(c => Math.hypot(c.x - x, c.y - y) < OUTLAW.apart)) continue; let near = false; for (const b of s.buildings) if (Math.abs(b.x - x) <= 3 && Math.abs(b.y - y) <= 3) { near = true; break; } if (near) continue;
    const sc = -(ds.length > 1 ? ds[1] - ds[0] : 0) + r * 4; if (sc > bs) { bs = sc; best = [x, y]; } } // between realms rather than on one realm's doorstep
  return best;
}
function genCamps(s: State) {
  s.camps = []; const size = s.size; const nC = OUTLAW.camps[size] ?? 2, nR = OUTLAW.ruins[size] ?? 2;
  for (let i = 0; i < nC + nR; i++) { const at = freeSpot(s, 80); if (!at) continue; const camp = i < nC;
    s.camps.push({ id: s.nextId++, kind: camp ? 'camp' : 'ruin', x: at[0], y: at[1], hp: OUTLAW.campHp, maxHp: OUTLAW.campHp, next: Math.max(s.time, 0) + OUTLAW.firstRaid + i * 35 + rnd(s) * 50, gar: 0 }); }
}
function spawnOutlaw(s: State, type: UType, x: number, y: number, order: Order, camp: number): Company {
  const c: Company = { id: s.nextId++, owner: -1, type, x: x + 0.5 + (rnd(s) - 0.5) * 0.8, y: y + 0.9 + rnd(s) * 0.4, hp: U[type].hp, maxHp: U[type].hp, order, path: [], repath: 0, fight: 0, camp };
  if (!walkable(s, c.x, c.y)) c.y = y + .5;
  s.companies.push(c); return c;
}
/** The tutorial's guaranteed first target: one feeble bandit scout, standing a few tiles from the player's keep. */
export function spawnTutorialBandit(s: State): Company | null {
  const old = s.companies.find(c => c.tut); if (old) return old; const k = s.kingdoms[0]; let at: [number, number] | null = null, bd = 1e9;
  // Favour clear ground for the first selection. Retain the old fallback
  // when a crowded or mountainous start leaves no flat site within reach.
  for (let y = k.hy - 5; y <= k.hy + 5; y++) for (let x = k.hx - 5; x <= k.hx + 5; x++) {
    const i = y * s.w + x, terrain = s.terrain[i];
    if (!walkable(s, x, y) || s.bAt[i] || terrain === T.FOREST) continue;
    const difficult = terrain === T.HILL || terrain === T.FORD;
    const edge = Math.min(x,y,s.w-1-x,s.h-1-y) < 3;
    const d = Math.abs(Math.hypot(x-k.hx, y-k.hy-1) - 3.6) + (y < k.hy ? .6 : 0) +
      (difficult ? .95 : 0) + (edge ? .28 : 0) + (s.explored[i] ? 0 : .8);
    if (d < bd && findPath(s, 0, k.hx, k.hy + 1, x, y).length) { bd = d; at = [x,y]; }
  }
  if (!at) return null; const c = spawnOutlaw(s, 'bandits', at[0], at[1], { kind: 'hold', tx: at[0], ty: at[1], k: -1 }, 0); c.x = at[0] + 0.5; c.y = at[1] + 0.5; c.hp = c.maxHp = OUTLAW.tutorial.hp; c.tut = true; c.awaitingOrder=true; return c;
}
/** The tutorial starts with men already in the field, so the first fight comes at once.
 *  They stand between the keep and the scout, clear of the general. */
export function spawnTutorialGuard(s: State, foe: Company) {
  const k = s.kingdoms[0];
  if (s.multiplayer || s.tut < 0 || k.training.length || companiesOf(s, 0).length) return;
  spawnCompany(s, k, 'militia'); s.toasts.pop();
  const c = s.companies[s.companies.length - 1], mx = (k.hx + .5 + foe.x * 2) / 3, my = (k.hy + 1 + foe.y * 2) / 3;
  let at: [number, number] | null = null, bd = 1e9;
  for (let y = Math.floor(my) - 2; y <= Math.floor(my) + 2; y++) for (let x = Math.floor(mx) - 2; x <= Math.floor(mx) + 2; x++) {
    const d = Math.hypot(x + .5 - mx, y + .5 - my);
    if (walkable(s, x, y) && !s.bAt[y * s.w + x] && s.terrain[y * s.w + x] !== T.FOREST && Math.hypot(x + .5 - foe.x, y + .5 - foe.y) > 1.4 && d < bd) { bd = d; at = [x, y]; }
  }
  if (at) { c.x = at[0] + .5; c.y = at[1] + .5; c.order = { kind: 'hold', tx: at[0], ty: at[1], k: -1 }; }
}
// Count from the loss of a guard. Otherwise an established camp with an
// expired timer can replace the defender in the very same simulation tick.
function delayGarrison(s:State,c:Company) {
  if(c.order.kind!=='hold' || !c.camp) return;
  const camp=s.camps?.find(q=>q.id===c.camp && q.kind==='camp');
  if(camp) camp.gar=s.time+OUTLAW.garrisonEvery;
}
function outlaws(s: State) {
  if (!s.camps) genCamps(s); // a save from before there were outlaws
  const camps = s.camps!;
  for (const cp of camps.slice()) {
    const guards = s.companies.filter(c => c.owner < 0 && c.camp === cp.id && c.order.kind === 'hold').length;
    if (cp.kind === 'ruin') {
      if (!cp.gar) { cp.gar = 1; spawnOutlaw(s, 'brigands', cp.x, cp.y, { kind: 'hold', tx: cp.x, ty: cp.y, k: -1 }, cp.id); continue; }
      if (guards) continue; const c = s.companies.find(c => c.owner >= 0 && Math.hypot(c.x - cp.x - 0.5, c.y - cp.y - 0.5) < 1.3); if (!c) continue;
      const k = s.kingdoms[c.owner]; for (const r of RES) k.res[r] += OUTLAW.ruinLoot[r] ?? 0; camps.splice(camps.indexOf(cp), 1);
      toast(s, k.id, `Your ${U[c.type].name} carry a brigands' hoard out of the ruins: ${lootText(OUTLAW.ruinLoot)}.`, 'good', cp.x, cp.y); continue;
    }
    if (guards < (s.time > 900 ? 2 : 1) && s.time >= cp.gar) { cp.gar = s.time + OUTLAW.garrisonEvery; spawnOutlaw(s, 'bandits', cp.x, cp.y, { kind: 'hold', tx: cp.x, ty: cp.y + 1 < s.h && walkable(s, cp.x, cp.y + 1) ? cp.y + 1 : cp.y, k: -1 }, cp.id); }
    if (s.time < cp.next) continue; cp.next = s.time + OUTLAW.raidEvery[0] + rnd(s) * (OUTLAW.raidEvery[1] - OUTLAW.raidEvery[0]);
    // a raid: the nearer realms suffer more often; the player is left alone while the steward is still teaching
    const ks = s.kingdoms.filter(k => k.alive && !(k.human && s.tut >= 0)).sort((a, b) => Math.hypot(a.hx - cp.x, a.hy - cp.y) - Math.hypot(b.hx - cp.x, b.hy - cp.y)); if (!ks.length) continue;
    const k = ks[ks.length > 1 && rnd(s) < 0.35 ? 1 : 0]; let tb: Building | undefined, bd = 1e9;
    for (const b of s.buildings) if (b.owner === k.id && !isFort(b.type) && b.type !== 'cathedral' && isDone(b)) { const d = Math.hypot(b.x - cp.x, b.y - cp.y) - Math.hypot(b.x - k.hx, b.y - k.hy) * 0.5; if (d < bd) { bd = d; tb = b; } }
    if (!tb) continue; const n = k.human ? Math.min(OUTLAW.raidMax, 1 + Math.floor(s.time / OUTLAW.raidGrow)) : Math.min(3, 1 + Math.floor(s.time / 600)); // raids on the human realm keep growing
    for (let i = 0; i < n; i++) spawnOutlaw(s, 'bandits', cp.x, cp.y, { kind: 'raid', tx: tb.x, ty: tb.y, k: k.id, id: tb.id }, cp.id);
    toast(s, k.id, `${n > 1 ? n + ' companies of bandits are' : 'Bandits are'} riding for your ${B[tb.type].name}. Troops posted nearby will fight them; tap the bandits to send more.`, 'warn', tb.x, tb.y);
  }
  if (s.campAt && s.time >= s.campAt) { s.campAt = 0; const size = s.size; const want = OUTLAW.camps[size] ?? 2; if (camps.filter(c => c.kind === 'camp').length < want) { const at = freeSpot(s, 80); if (at) camps.push({ id: s.nextId++, kind: 'camp', x: at[0], y: at[1], hp: OUTLAW.campHp, maxHp: OUTLAW.campHp, next: s.time + OUTLAW.raidEvery[1], gar: 0 });
    if (camps.filter(c => c.kind === 'camp').length < want) s.campAt = s.time + OUTLAW.respawn + rnd(s) * OUTLAW.respawnRand; } } // two camps burned close together are both replaced, one after the other
  if (!s.multiplayer && !s.headless && s.kingdoms[0].alive && s.kingdoms[0].human && s.tut < 0) { probes(s); bounties(s); }
}
/** A hired band answers to its sponsor's treaties, even after it has set out. */
function canSponsor(s: State, by: Kingdom) {
  const h = s.kingdoms[0];
  return by?.alive && by.id !== 0 && h.alive && h.human && !s.headless && s.tut < 0 &&
    s.time >= s.graceUntil && s.time >= (h.rebuildUntil ?? 0) && s.time >= s.truce[by.id][0] &&
    !s.pact[by.id][0] && !(by.ai.wed && s.rel[by.id][0] >= 0) && h.tributary !== by.id;
}
function canHireRaid(s: State, by: Kingdom, n: number) {
  return Number.isInteger(n) && n >= 2 && n <= OUTLAW.probeMax &&
    canSponsor(s, by) && by.res.gold >= n * OUTLAW.probeGold &&
    by.ai.pushAsk !== 0 && by.ai.wary?.k !== 0 && s.sq?.plan?.k !== by.id &&
    !(s.event?.data?.from === by.id && ['tribute', 'lastpush', 'peace_offer'].includes(s.event.id));
}
/** Announce only a scouted target. The saved report fixes the target and headcount
 * even if the scout moves away, a better target appears or the raid size grows. */
function probes(s: State) {
  const plan = s.probe;
  if (plan) {
    const by = s.kingdoms[plan.by], target = getB(s, plan.target);
    if (target?.owner === 0 && Number.isFinite(plan.marchAt) && canHireRaid(s, by, plan.n)) {
      if (s.time < plan.marchAt) return;
      if (launchProbe(s, by, target, plan.n)) { s.probe = undefined; return; }
    }
    s.probe = undefined;
    toast(s, 0, 'The hired raiders have stood down.', 'good', target?.x, target?.y);
    return;
  }
  if (s.time < s.graceUntil + OUTLAW.probeFirst || s.time < (s.probeAt ?? 0)) return;
  const h = s.kingdoms[0], n = Math.min(OUTLAW.probeMax, 2 + Math.floor((s.time - s.graceUntil) / OUTLAW.probeGrow));
  const rivals = s.kingdoms.filter(o => canHireRaid(s, o, n)).sort((a, b) => s.rel[a.id][0] - s.rel[b.id][0]);
  for (const by of rivals) {
    const seen = new Uint8Array(s.w * s.h);
    reveal(s, seen, by.id);
    const score = (b: Building) => Math.hypot(b.x - by.hx, b.y - by.hy) - Math.hypot(b.x - h.hx, b.y - h.hy) * 0.6;
    const target = s.buildings.filter(b => b.owner === 0 && !isFort(b.type) && isDone(b) &&
      (seen[b.y * s.w + b.x] || (b.type === 'cathedral' && b.stage >= 2))).sort((a, b) => score(a) - score(b))[0];
    if (!target) continue;
    s.probe = { by: by.id, target: target.id, n, marchAt: s.time + OUTLAW.probeLead };
    s.probeAt = s.time + OUTLAW.probeEvery[0] + rnd(s) * (OUTLAW.probeEvery[1] - OUTLAW.probeEvery[0]);
    toast(s, 0, `${by.name} is hiring ${n} outlaw bands to raid your ${B[target.type].name}. They ride in ${OUTLAW.probeLead} seconds. Post troops there or build a watchtower nearby.`,
      'warn', target.x, target.y, undefined, undefined, { a: 'tab:army', label: 'Army' });
    return;
  }
  // Give scouts another chance to spot the border between raids.
  s.probeAt = s.time + OUTLAW.probeLead;
}
function launchProbe(s: State, by: Kingdom, tb: Building, n: number) {
  const dx = by.hx - tb.x, dy = by.hy - tb.y, l = Math.hypot(dx, dy) || 1; let at: [number, number] | null = null;
  for (let r = 9; r >= 5 && !at; r--) { const x = Math.round(tb.x + dx / l * r), y = Math.round(tb.y + dy / l * r); if (x >= 1 && y >= 1 && x < s.w - 1 && y < s.h - 1 && walkable(s, x, y) && !s.bAt[y * s.w + x] && findPath(s, -1, x, y, tb.x, tb.y).length) at = [x, y]; }
  if (!at) return false;
  by.res.gold -= n * OUTLAW.probeGold;
  for (let i = 0; i < n; i++) { const c = spawnOutlaw(s, i % 3 === 1 ? 'brigands' : 'bandits', at[0], at[1], { kind: 'raid', tx: tb.x, ty: tb.y, k: 0, id: tb.id, px: at[0], py: at[1] }, -1); c.paid = by.id; }
  toast(s, 0, `${by.name} paid ${n * OUTLAW.probeGold} gold. ${n} outlaw bands are riding for your ${B[tb.type].name}. Fight them without declaring war.`, 'warn', tb.x, tb.y);
  return true;
}
/** Every few minutes the crown's sheriffs put a price on one bandit camp: burn it in time and the bounty is yours. */
function bounties(s: State) {
  if (s.time < 300) return; if (s.bounty && s.time > s.bounty.until) { toast(s, 0, 'The bounty on the bandit camp has lapsed.', 'info'); s.bounty = null; s.bountyAt = s.time + OUTLAW.bountyEvery; }
  if (s.bounty || s.time < (s.bountyAt ?? 0) || !s.camps) return; const k = s.kingdoms[0];
  const cp = s.camps.filter(c => c.kind === 'camp').sort((a, b) => Math.hypot(a.x - k.hx, a.y - k.hy) - Math.hypot(b.x - k.hx, b.y - k.hy))[0]; if (!cp) { s.bountyAt = s.time + 60; return; }
  const gold = OUTLAW.bountyGold + 20 * k.era; s.bounty = { camp: cp.id, until: s.time + OUTLAW.bountyFor, gold }; s.bountyAt = s.time + OUTLAW.bountyEvery + OUTLAW.bountyFor;
  const seen = !!s.explored[cp.y * s.w + cp.x]; toast(s, 0, `Bounty: ${gold} gold for burning the bandit camp ${seen ? 'marked on your map' : 'hidden in the fog (send scouts)'} within ${Math.round(OUTLAW.bountyFor / 60)} minutes.`, 'info', seen ? cp.x : undefined, seen ? cp.y : undefined);
}

// ---------- diplomacy ----------
const clampRel = (v: number) => Math.max(-100, Math.min(100, v));
/** Relations between the human and a rival move with what happens between them; the last few reasons are kept so the Realm sheet can say why. */
export function noteRel(s: State, o: number, v: number, why: string) {
  if (o <= 0 || !s.rel[o]) return; s.rel[o][0] = clampRel(s.rel[o][0] + v); s.rel[0][o] = clampRel(s.rel[0][o] + v);
  const log = (s.relLog ??= {}); const l = (log[o] ??= []); l.unshift([why, Math.round(v), Math.round(s.time)]); if (l.length > 4) l.length = 4;
}
/** What a realm is racing to finish, in words ("cathedral" or "Flowering"). */
export function projectOf(s: State, k: Kingdom) { const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral'); const cath = c ? (c.stage + Math.max(0, c.prog)) / CATHEDRAL_STAGES : 0; return flowering(k) && 0.5 + 0.5 * flowerFrac(s, k) >= cath ? 'Flowering' : 'cathedral'; }
/** The project in the words the rest of the game uses: "Flowering 50%" (as Learn shows it) or "cathedral at stage 3 of 5". */
export function projectText(s: State, k: Kingdom) { if (projectOf(s, k) === 'Flowering') return `Flowering (${Math.floor(flowerFrac(s, k) * 100)}% done)`; const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral'); return `cathedral (stage ${c ? c.stage : 0} of ${CATHEDRAL_STAGES})`; }
/** why: the reason, told to the human when a rival declares on them. */
export function declareWar(s: State, a: number, b: number, why = '') {
  // In a room only a negotiated treaty, expiry or defeat can change sides.
  if (s.multiplayer || a === b || s.war[a][b] || !s.kingdoms[a].alive || !s.kingdoms[b].alive) return;
  if (s.decree === 'peace' && s.time < DECREE_FX.peace) { if (a === 0) toast(s, 0, `The ${DECREES.peace.name} holds for another ${fmtTime(Math.ceil(DECREE_FX.peace - s.time))}. No war may be declared.`, 'warn'); return; }
  if (!s.kingdoms[a].human && s.time < s.truce[a][b]) return;
  releaseVassal(s, a, b); releaseVassal(s, b, a);
  // two rivals do not pile onto the human realm in the same breath: a second declaration waits three minutes after the first
  if (b === 0 && a !== 0 && !s.headless && s.kingdoms[0].human) { const at = s.kingdoms.filter(o => o.id !== a && o.id !== 0 && o.alive && s.war[o.id][0]);
    if (at.some(o => s.time - s.warSince[o.id][0] < 180)) return;
    if (at.length >= [1, 2, 2][s.difficulty]) return; /* no more than one rival at war with you at a time (two on Knight and King) */
    if (at.length && s.time - (s.kingdoms[0].armyLostAt ?? -1e9) < 360) return; /* nobody piles on within 6 min of your army being broken */ } const A = s.kingdoms[a], Bk = s.kingdoms[b]; const hadPact = !!s.pact[a][b], inTruce = s.time < s.truce[a][b];
  for (const c of [...s.companies, ...s.buildings]) {
    if (c.swing && ((c.owner === a && c.swing.target.owner === b) || (c.owner === b && c.swing.target.owner === a)))
      cancelWindup(c);
  }
  if ((a === 0 || b === 0) && s.event?.data?.from === (a || b) && ['pact_offer', 'tribute', 'wedding'].includes(s.event.id)) s.event = null;
  if (s.pact[a][b]) { s.pact[a][b] = s.pact[b][a] = 0; for (const o of s.kingdoms) if (o.id !== a) { s.rel[o.id][a] -= 20; s.rel[a][o.id] -= 20; } chronicle(s, `${A.name} tore up its pact with ${Bk.name}.`, 'war'); }
  // breaking a truce is remembered by every court
  if (a === 0 && inTruce) for (const o of s.kingdoms) if (o.id !== 0 && o.id !== b && o.alive) noteRel(s, o.id, -15, `You broke your truce with ${Bk.name}`);
  if (a === 0 && hadPact) for (const o of s.kingdoms) if (o.id !== 0 && o.id !== b && o.alive) noteRel(s, o.id, 0, `You tore up your pact with ${Bk.name}`);
  s.war[a][b] = s.war[b][a] = 1; s.warSince[a][b] = s.warSince[b][a] = s.time; s.rel[a][b] = s.rel[b][a] = -60; s.truce[a][b] = s.truce[b][a] = 0;
  if (s.saga) sagaDiplomacy(s);
  if (a === 0) noteRel(s, b, 0, inTruce ? 'You broke the truce and declared war' : 'You declared war'); else if (b === 0) noteRel(s, a, 0, why ? `War: ${why.replace(/\.$/, '')}` : 'They declared war');
  if (A.ai.wary && A.ai.wary.k === b) A.ai.wary = undefined;
  chronicle(s, `${A.name} declared war on ${Bk.name}.`, 'war');
  const said = (o: Kingdom) => { const r = rulerOf(o); return r ? ` ${o.ruler}: ${r.lines[1]}` : ''; };
  if (b === 0) toast(s, 0, `${A.name} has declared war on you!${hadPact ? ' They have torn up your trade pact.' : ''}${why ? ' ' + why : ''}${said(A)}`, 'bad', A.hx, A.hy); else if (a !== 0) toast(s, 0, `${A.name} declared war on ${Bk.name}.`, 'info');
  else toast(s, 0, `You are now at war with ${Bk.name}.${hadPact ? ' Your trade pact is torn up, and every court trusts you less.' : ''}${inTruce ? ' You broke a truce: every court trusts you less.' : ''} Their troops will be attacked on sight.${said(Bk)}`, 'bad', Bk.hx, Bk.hy);
}
export function makePeace(s: State, a: number, b: number, truce = 180) {
  if (s.multiplayer || !s.war[a][b]) return;
  s.war[a][b] = s.war[b][a] = 0; s.rel[a][b] = s.rel[b][a] = -10; s.truce[a][b] = s.truce[b][a] = s.time + truce;
  if (s.saga) sagaDiplomacy(s);
  if ((a === 0 || b === 0) && s.event?.data?.from === (a || b) && (s.event.id === 'peace_offer' || s.event.id === 'lastpush')) s.event = null;
  if (a === 0 || b === 0) noteRel(s, a || b, 0, truce > 1e6 ? 'An oath of fealty' : `Peace, with a truce of ${Math.round(truce / 60)} minutes`);
  for (const id of [a, b]) { const h = s.kingdoms[id]; if (h.human && !s.headless && !econCfg.legacy) razeAid(s, h); }
  chronicle(s, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} made peace.`, 'peace');
  if (a === 0 || b === 0) { const o = s.kingdoms[a || b], r = rulerOf(o); if (r && o.alive) toast(s, 0, `${o.ruler}: ${r.lines[2]}`, 'info', o.hx, o.hy); }
  if (a !== 0 && b !== 0) toast(s, 0, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} made peace.`, 'info');
}
// A decision can wait on screen while the world moves on. End a war that
// began since the offer and never shorten a longer truce already in force.
function paidTruce(s: State, payer: number, court: number, seconds: number) {
  const until = Math.max(s.truce[payer][court], s.time + seconds);
  if (s.war[payer][court]) makePeace(s, payer, court, until - s.time);
  s.truce[payer][court] = s.truce[court][payer] = until;
  const ai = s.kingdoms[court].ai;
  if (ai.wary?.k === payer) ai.wary = undefined;
}
export function threat(s: State, k: Kingdom): number {
  const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
  const cath = c ? (c.stage + (c.prog > 0 ? c.prog : 0)) / CATHEDRAL_STAGES : 0;
  const flow = flowering(k) ? 0.5 + 0.5 * flowerFrac(s, k) : 0;
  return Math.max(cath, flow);
}
// Unscouted neighbours are assumed to have a small guard, growing with age.
// Keep a single recent sighting per neighbour, never a live link to its roster.
export const REPORT_LIFE = 90;
export const expectedGuard = (o: Kingdom) => (2 + o.era) * U.militia.hp * U.militia.atk / 100;
export function reportedStrength(s: State, k: Kingdom, o: Kingdom) {
  const report = k.ai.reports?.[o.id];
  return report && s.time - report.at < REPORT_LIFE ? report.power : expectedGuard(o);
}
// Once the player has met the other court, peace talks use the same armies
// that can be compared in Realm. A first encounter still relies on scouts.
export function peaceStrength(s: State, k: Kingdom, o: Kingdom) {
  const known = (k.human || o.human) && s.met?.includes(k.human ? o.id : k.id);
  return known ? strength(s, o.id) : reportedStrength(s, k, o);
}
/** '' if ruler k will make peace with other now; otherwise the honest reason (written for a human asking). */
export function peaceVerdict(s: State, k: Kingdom, other: Kingdom): string {
  const dur = s.time - s.warSince[k.id][other.id], R = k.ruler; if (dur < 60) return `${R} will hear no envoy while the war is barely a minute old. Ask again in ${Math.ceil(60 - dur)}s.`;
  if (s.difficulty === 0 && dur > 180) return ''; // a forgiving rival does not keep a war going for long
  const th = threat(s, other); if (s.difficulty > 0 && th >= 0.55) return `${R} will not make peace while your ${projectText(s, other)} stands so close to victory. Buy peace with gold, or wait until they have done it damage.`;
  const mine = strength(s, k.id), theirs = peaceStrength(s, k, other);
  if (k.personality === 'merchant') return dur > 90 ? '' : `${R} wants this war to cost you something first. Ask again in ${Math.ceil(90 - dur)}s, or buy peace now.`;
  if (k.personality === 'warlord') return mine < 0.7 * theirs || dur > 420 ? '' : `${R} believes the armies are close enough to fight. They yield once they reckon their army is below 70% of yours, or after ${fmtTime(420 - dur)} more of war.`;
  return mine < theirs || dur > 300 ? '' : `${R} still thinks they can win. They yield once they reckon your army outmatches theirs, or after ${fmtTime(300 - dur)} more of war.`;
}
export function aiWantsPeace(s: State, k: Kingdom, other: Kingdom): boolean { return !peaceVerdict(s, k, other); }
export function proposePeace(s: State, from: Kingdom, to: Kingdom): boolean { if (s.multiplayer || !s.war[from.id][to.id]) return false; if (to.human && !s.headless) return false; if (aiWantsPeace(s, to, from)) { makePeace(s, from.id, to.id); if (from.id === 0) noteRel(s, to.id, 3, 'Accepted your envoy'); return true; } return false; }
/** Gold that buys peace at once, whatever the war: dearer when you lead the race or when their army is the stronger, and each time you buy it. */
export function peacePrice(s: State, from: Kingdom, to: Kingdom): number {
  const ratio = Math.max(0.7, Math.min(2, (strength(s, to.id) + 3) / (peaceStrength(s, to, from) + 3))); const lead = threat(s, from) >= 0.45 ? 1.6 : 1;
  const pm = to.personality === 'merchant' ? 0.7 : to.personality === 'warlord' ? 1.3 : 1;
  // Preserve a way out for a razed town even when it cannot pay normal terms.
  if (from.human && s.buildings.filter(b => b.owner === from.id).length < from.stats.built * 0.45) return 20;
  const base = 100 + 40 * to.era + 60 * from.era;
  return Math.round(base * ratio * lead * pm * (1 + 0.25 * (to.ai.sold ?? 0)) / 5) * 5;
}
export function buyPeace(s: State, from: Kingdom, to: Kingdom): string {
  if (s.multiplayer) return 'Room alliances require agreement.';
  if (!s.war[from.id][to.id]) return 'You are not at war.'; const p = peacePrice(s, from, to); if (from.res.gold < p) return `${to.ruler} wants ${p} gold for peace. You have ${Math.floor(from.res.gold)}.`;
  from.res.gold -= p; to.res.gold += p; to.ai.sold = (to.ai.sold ?? 0) + 1; makePeace(s, from.id, to.id, 240); noteRel(s, to.id, 5, `You bought peace for ${p} gold`); return '';
}
/** What a league against the human asks to stand down: dear, and dearer each time one is bought off. */
export function leaguePrice(s: State, members: Kingdom[], L: Kingdom): number {
  const era = Math.max(0, ...members.map(o => o.era)), mul = 1 + 0.75 * (s.coalPaid ?? 0);
  return Math.round(((80 + 60 * era) * members.length * mul + 60 + 40 * L.era) / 5) * 5;
}
/** A court close to winning itself (60%+ of the way) will not be bought out of a league: it marches, and takes nothing. */
export const racing = (s: State, o: Kingdom) => threat(s, o) >= 0.6;
/** Buy one court out of a league against you: a truce, so it stays out until the truce runs out. */
export function buyOut(s: State, me: Kingdom, o: Kingdom, truce = 180): string {
  if (!o.ai.wary || o.ai.wary.k !== me.id) return `${o.name} is not arming against you.`; if (racing(s, o)) return `${o.name} is close to its own ${projectOf(s, o)}: no price will keep it at home, and none of your gold will help it finish.`; const p = leaguePrice(s, [o], me);
  if (me.res.gold < p) return `${o.ruler} wants ${p} gold to stand down. You have ${Math.floor(me.res.gold)}.`;
  me.res.gold -= p; o.res.gold += p; paidTruce(s, me.id, o.id, truce); s.coalPaid = (s.coalPaid ?? 0) + 1; noteRel(s, o.id, 5, `You paid ${p} gold to keep them out of a league`); return '';
}
/** Gifts and envoys buy goodwill: +10 relations, at a price that grows with your purse and with each recent gift to that court. */
export function giftPrice(s: State, from: Kingdom, to: Kingdom) { const recent = (to.ai.gifts ?? []).filter(t => s.time - t < 300).length; return Math.round((40 + 20 * to.era + 0.08 * from.res.gold) * (1 + 0.6 * recent) / 5) * 5; }
export function sendGift(s: State, from: Kingdom, to: Kingdom): string {
  if (s.war[from.id][to.id]) return `${to.ruler} sends your envoy back: you are at war. Buy peace first.`; const last = (to.ai.gifts ?? []).slice(-1)[0];
  if (last !== undefined && s.time - last < 60) return `Your last envoy is still on the road. Another can go in ${Math.ceil(60 - (s.time - last))}s.`;
  const p = giftPrice(s, from, to); if (from.res.gold < p) return `A fitting gift costs ${p} gold. You have ${Math.floor(from.res.gold)}.`;
  from.res.gold -= p; to.res.gold += p; (to.ai.gifts ??= []).push(s.time); if (to.ai.gifts.length > 6) to.ai.gifts.shift(); if (to.id) noteRel(s, to.id, 10, `You sent gifts worth ${p} gold`); else { s.rel[from.id][0] += 10; s.rel[0][from.id] += 10; } return '';
}
/** Pay a court's own masons or scholars to down tools: a rival's cathedral stage or Flowering is set back. Dear, dearer each time, and suspected. */
export function stallPrice(s: State, from: Kingdom, to: Kingdom) { const raw = (150 + 100 * to.era + 0.25 * from.res.gold) * (1 + 0.5 * (to.ai.stalled ?? 0));
  // round 7: never more than a few minutes of the buyer's gross gold income (the price used to outrun a realm's purse late in the match), and never below a floor by the court's age
  const gross = (from.rates?.parts.gold ?? []).filter(q => q[1] > 0).reduce((a, q) => a + q[1], 0);
  const cap = from.human ? Math.max(STALL.floor + STALL.floorEra * to.era, gross * 60 * STALL.incomeMins) : 1e9; return Math.round(Math.min(raw, cap) / 5) * 5; }
/** Round 7: bribing the garrison of a court at war with you (the Sword road's gold sink). */
export function bribePrice(s: State, from: Kingdom, to: Kingdom) { const n = (from.bribes ?? []).filter(x => s.time - x < BRIBE.decay).length; return Math.round((BRIBE.gold + BRIBE.perEra * to.era) * s.pace * (1 + BRIBE.rise * n) / 5) * 5; }
function bribeEffects(s: State, to: Kingdom) { const keep = getB(s, to.keepId); const cut = keep ? Math.max(0, Math.min(keep.hp - keep.maxHp * BRIBE.floorHp, keep.maxHp * BRIBE.hp)) : 0;
  const home = companiesOf(s, to.id).filter(c => c.type !== 'siege' && Math.hypot(c.x - to.hx, c.y - to.hy) < BRIBE.home).slice(0, BRIBE.desert); return { keep, cut, home, levy: !to.levied }; }
export function bribeWhy(s: State, from: Kingdom, to: Kingdom): string {
  if (!to.alive) return `${to.name} has already fallen.`; if (!s.war[from.id][to.id]) return `You are not at war with ${to.name}: bribing its garrison is a weapon of war.`;
  if (s.time - (to.ai.bribedAt ?? -1e9) < BRIBE.gap) return `${to.name}'s captains are still hanging the last turncoats. Try again in ${Math.ceil(BRIBE.gap - (s.time - to.ai.bribedAt!))}s.`;
  const e = bribeEffects(s, to); if (!e.levy && e.cut < 1 && !e.home.length) return `${to.name}'s keep has nothing left to sell: its levy is spent, its gate already broken and no company stands at home.`;
  const p = bribePrice(s, from, to); if (from.res.gold < p) return `The garrison's captains ask ${p} gold. You have ${Math.floor(from.res.gold)}.`; return '';
}
export function bribeGarrison(s: State, from: Kingdom, to: Kingdom): string {
  const why = bribeWhy(s, from, to); if (why) return why; const p = bribePrice(s, from, to), e = bribeEffects(s, to); from.res.gold -= p; (from.bribes ??= []).push(s.time); to.ai.bribedAt = s.time;
  const what: string[] = []; if (e.levy) { to.levied = true; what.push('its levy will not answer the keep\'s call'); }
  if (e.keep && e.cut >= 1) { e.keep.hp -= e.cut; what.push(`the gate is left unbarred (the keep loses ${Math.round(e.cut / e.keep.maxHp * 100)}% of its strength until it is mended)`); }
  for (const q of e.home) { const i = s.companies.indexOf(q); if (i >= 0) s.companies.splice(i, 1); } if (e.home.length) what.push(e.home.length === 1 ? 'a company at home deserts' : `${e.home.length} companies at home desert`);
  chronicle(s, `${from.human ? 'Your' : from.name + '\'s'} gold bought ${to.name}'s garrison: ${what.join(', ')}.`, 'war');
  if (to.id === 0) toast(s, 0, `${from.name} bribed your garrison: ${what.join(', ').replace(/its /g, 'your ')}.`, 'bad', to.hx, to.hy);
  return what.join(', ');
}
/** What a court is racing toward, for saboteurs: its Flowering, its cathedral stage, or (on the Sword road) its siege train. */
export function stallTarget(s: State, to: Kingdom): 'Flowering' | 'cathedral' | 'army' | '' {
  const c = s.buildings.find(b => b.owner === to.id && b.type === 'cathedral'), fl = flowering(to), cath = !!c && c.prog > 0.05 && c.stage < CATHEDRAL_STAGES;
  if (fl && (!cath || projectOf(s, to) === 'Flowering')) return 'Flowering'; if (cath) return 'cathedral';
  const army = companiesOf(s, to.id); if ((to.ai.aim === 'conquest' || (to.stats.keeps ?? 0) > 0) && (army.some(q => q.type === 'siege') || army.length >= 3)) return 'army';
  return '';
}
export function stallWhy(s: State, from: Kingdom, to: Kingdom): string {
  if (s.time < s.truce[from.id][to.id]) return `The truce holds for another ${fmtTime(s.truce[from.id][to.id] - s.time)}.`;
  if (!stallTarget(s, to)) { const c = s.buildings.find(b => b.owner === to.id && b.type === 'cathedral'); return c ? `${to.name}'s masons are idle between stages: there is nothing to stall right now.` : `${to.name} has no great work or siege train under way.`; }
  if (s.time - (to.ai.stallAt ?? -1e9) < 120) return `${to.name} is still hunting the last saboteurs. Try again in ${Math.ceil(120 - (s.time - to.ai.stallAt!))}s.`;
  const p = stallPrice(s, from, to); if (from.res.gold < p) return `Saboteurs ask ${p} gold. You have ${Math.floor(from.res.gold)}.`; return '';
}
/** Seconds of the racer's own progress a price buys: about 1.5 minutes for the smallest bribe, 3 to 4 for a big purse, never more than 5. */
export const stallSecs = (s: State, to: Kingdom, price: number) => Math.min(300, 75 + 0.07 * price / (1 + 0.5 * (to.ai.stalled ?? 0)));
export function stallProject(s: State, from: Kingdom, to: Kingdom): string {
  const why = stallWhy(s, from, to); if (why) return why; const p = stallPrice(s, from, to), secs = stallSecs(s, to, p), tgt = stallTarget(s, to);
  from.res.gold -= p; to.ai.stalled = (to.ai.stalled ?? 0) + 1; to.ai.stallAt = s.time;
  const c = s.buildings.find(b => b.owner === to.id && b.type === 'cathedral'); const m = Math.round(secs / 60 * 10) / 10; let what: string;
  if (tgt === 'Flowering') { const cut = Math.max(0, to.rates?.learning ?? 0) * secs; if (to.researching === 'the_flowering') to.rprog = Math.max(0, to.rprog - cut); else if (to.kept?.the_flowering) to.kept.the_flowering = Math.max(0, to.kept.the_flowering - cut); what = `their scholars lose about ${m} minutes of work on The Flowering`; }
  else if (tgt === 'cathedral') { c!.prog = Math.max(0, c!.prog - secs / Math.max(30, stageSecs(s, to))); what = `their masons lose about ${m} minutes on the cathedral`; }
  else { // a siege train: engines burned in their sheds, or a company bribed to desert
    const army = companiesOf(s, to.id), n = secs >= 180 ? 2 : 1; const gone = army.filter(q => q.type === 'siege').slice(0, n); for (const q of army) if (gone.length < n && q.type !== 'siege' && !gone.includes(q)) gone.push(q);
    for (const q of gone) { const i = s.companies.indexOf(q); if (i >= 0) s.companies.splice(i, 1); }
    what = gone.some(q => q.type === 'siege') ? `${gone.filter(q => q.type === 'siege').length === 1 ? 'a trebuchet burns' : 'two trebuchets burn'} in their sheds${gone.some(q => q.type !== 'siege') ? ' and a company deserts' : ''}` : `${gone.length === 1 ? 'a company deserts' : 'two companies desert'} their banner`; }
  if (from.id === 0) noteRel(s, to.id, -8, 'Suspects your hand in their troubles'); else if (to.id === 0) noteRel(s, from.id, 0, 'Paid saboteurs against you');
  else { s.rel[to.id][from.id] -= 8; s.rel[from.id][to.id] -= 8; }
  chronicle(s, `Saboteurs paid by ${from.human ? 'you' : from.name} struck ${to.human ? 'your realm' : to.name}: ${what}.`, 'war');
  if (to.id === 0) {
    const advice = s.war[from.id][to.id] ? 'Make peace first. ' : '';
    const harm = what.replace(/their/g, 'your').replace(/^./, ch => ch.toUpperCase());
    toast(s, 0, `Saboteurs paid by ${from.name} struck. ${harm}. ${advice}A trade pact or marriage with them blocks sabotage while relations stay at 0 or higher.`,
      'bad', c ? c.x : to.hx, c ? c.y : to.hy, undefined, undefined, { a: 'tab:realm', label: 'Realm' });
  }
  return what;
}
/** A trade pact is negotiated, not given: trust first, then a price in gold. ok means they will sign at that price. */
export function pactTerms(s: State, from: Kingdom, to: Kingdom): { ok: boolean; price: number; why: string } {
  const r = s.rel[to.id][from.id], need = to.personality === 'merchant' ? -25 : to.personality === 'warlord' ? 20 : -5, R = to.ruler;
  const price = Math.round((40 + 30 * to.era + 0.06 * from.res.gold) * (to.personality === 'merchant' ? 0.5 : to.personality === 'warlord' ? 1.5 : 1) * (r >= 40 ? 0.6 : 1) / 5) * 5;
  if (s.war[from.id][to.id]) return { ok: false, price, why: 'You are at war. Make peace first.' };
  if (s.pact[from.id][to.id]) return { ok: false, price, why: 'You already trade.' };
  if (from.human && !s.headless && !(s.met ?? []).includes(to.id)) return { ok: false, price, why: `You have not met ${to.name} yet. Send scouts until they find their lands.` };
  if (r < need) return { ok: false, price, why: `${R} does not trust you enough: relations ${Math.round(r)}, and ${to.personality === 'warlord' ? 'a warlord wants at least +20' : `they want at least ${need}`}. Tribute, a marriage or a few quiet minutes will warm them.` };
  const why = to.personality === 'merchant' ? `${R} loves open roads and asks only ${price} gold as earnest.` : to.personality === 'warlord' ? `${R} trades with those who pay: ${price} gold as earnest.` : `${R} will open the roads for ${price} gold as earnest.`;
  if (from.res.gold < price) return { ok: false, price, why: `${why} You have ${Math.floor(from.res.gold)}.` };
  return { ok: true, price, why };
}
export function proposePact(s: State, from: Kingdom, to: Kingdom): boolean {
  if (s.multiplayer) return false;
  const t = pactTerms(s, from, to); if (!t.ok) return false;
  from.res.gold -= t.price; to.res.gold += t.price; signPact(s, from.id, to.id); if (from.id === 0) noteRel(s, to.id, 0, 'Signed a trade pact with you'); return true;
}
export function signPact(s: State, a: number, b: number) {
  if (s.multiplayer || a === b || s.pact[a][b] || s.war[a][b] || !s.kingdoms[a].alive || !s.kingdoms[b].alive) return;
  if ((a === 0 || b === 0) && s.event?.data?.from === (a || b) && ['pact_offer', 'tribute'].includes(s.event.id)) s.event = null;
  s.pact[a][b] = s.pact[b][a] = 1; s.rel[a][b] += 15; s.rel[b][a] += 15; chronicle(s, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} signed a trade pact.`, 'peace');
  if (s.saga) sagaDiplomacy(s);
}

// ---------- decisions put to the player ----------
const studyRequired = (_s: State, k: Kingdom) => k.researching ? '' : 'Your scholars have no study under way.';
const peaceTruce = (s: State) => [600, 420, 300][s.difficulty];
export interface EventDef { pic?: string; /* the card's picture, if not ev_<id> */ title: string; text: (s: State, d: any) => string; choices: { label: string; cost?: Cost; costFn?: (d: any) => Cost; hint: string; why?: (s: State, k: Kingdom, d: any) => string /* '' or why it cannot be taken */; run: (s: State, k: Kingdom, d: any) => string }[]; ok?: (s: State, k: Kingdom) => boolean; }
function leagueRefusal(_s: State, _k: Kingdom, d: {pay?:number[]; ks:number[]}) {
  return (d.pay ?? d.ks).length ? '' : 'No member will accept an offer.';
}
// A pact or marriage connects the courts. The ally still has to honour
// its own truces, which may expire while the player considers the offer.
function answeringAllies(s: State, foe: Kingdom) {
  const ready: Kingdom[] = [], blocked: string[] = [];
  for (const o of s.kingdoms) {
    if (!o.alive || !o.id || o.id === foe.id || !(s.pact[0][o.id] || (o.ai.wed && s.rel[o.id][0] >= 0))) continue;
    const remaining = s.truce[o.id][foe.id] - s.time;
    if (s.war[o.id][foe.id]) blocked.push(`${o.name} is already at war with ${foe.name}.`);
    else if (remaining > 0) blocked.push(`${o.name} has a truce with ${foe.name} for another ${fmtTime(Math.ceil(remaining))}.`);
    else ready.push(o);
  }
  return { ready, why: ready.length ? '' : blocked.join(' ') || 'No ally to call. Seek a trade pact or a marriage in good standing.' };
}
function buyLeague(s: State, k: Kingdom | undefined, d: any): string {
  // only the courts that take the price stand down; a court close to its own victory takes nothing and marches anyway
  const pay = (d.pay ?? d.ks) as number[], gold = k === undefined ? 0 : (d.gold ? d.amount ?? 0 : 0);
  for (const id of pay) { const o = s.kingdoms[id]; if (!o.alive) continue; paidTruce(s, 0, id, d.truce); o.res.gold += Math.round(gold / pay.length); noteRel(s, id, 5, 'You paid them to stay out of a league'); }
  s.coalPaid = (s.coalPaid ?? 0) + 1; s.leagueAt = undefined; chronicle(s, 'You bought off a league of rival courts.', 'peace');
  return `They take your price and stand down for ${Math.round(d.truce / 60)} minutes. If you still lead when it runs out, they will gather again, and ask more.`;
}
// A pending village parley keeps its original price, even when its
// former trading partner falls. Older saves did not store the 20g quote.
export const villageQuote=(offer:{price?:number})=>offer.price===60?60:20;
export const EVENTS: Record<string, EventDef> = {
  fealty: { pic: 'ev_laststand', title: 'A herald kneels', text: (s, d) => { const f = s.kingdoms[d.from]; return `${f.ruler} of ${f.name} offers to swear fealty. Their field army is broken and their keep is failing. As your vassal they keep their town, pay you ${Math.round(FEALTY.tribute * 100)}% of all they earn, make no war on you, and count toward your conquest. Let your army fall well below theirs and they rise again.`; }, choices: [
    { label: 'Take their oath', hint: 'A vassal: tribute every minute, and one rival fewer to conquer', run: (s, k, d) => { const f = s.kingdoms[d.from]; if (!f.alive) return 'Too late.'; swearFealty(s, f, k); return `${f.ruler} kneels. ${f.name} is your vassal and pays ${Math.round(FEALTY.tribute * 100)}% of its income.`; } },
    { label: 'Fight on', hint: 'No oath: storm the keep for its treasury', run: () => 'The herald rides back. It is to be settled by the sword.' }] },
  wanderers: { title: 'Wanderers at the gate', text: () => 'Four families driven from the hills ask to settle on your land.', ok: (_s, k) => k.pop + 4 <= k.rates.popCap, choices: [
    { label: 'Take them in', cost: { food: 40 }, hint: '+4 people, −40 food', run: (_s, k) => { k.pop += 4; return 'They are raising roofs already.'; } },
    { label: 'Turn them away', hint: 'Nothing changes', run: () => 'They trudge on down the road.' }] },
  merchant: { title: 'A caravan passes', text: (_s, d) => `A trader offers ${90 * (d.m ?? 1)} timber for ${35 * (d.m ?? 1)} gold, or ${70 * (d.m ?? 1)} stone for ${40 * (d.m ?? 1)} gold.`, ok: (_s, k) => k.res.gold >= 20, choices: [
    { label: 'Buy timber', costFn: d => ({ gold: 35 * (d.m ?? 1) }), hint: 'Timber for gold', run: (_s, k, d) => { k.res.timber += 90 * (d.m ?? 1); return 'Carts of seasoned oak roll in.'; } },
    { label: 'Buy stone', costFn: d => ({ gold: 40 * (d.m ?? 1) }), hint: 'Stone for gold', run: (_s, k, d) => { k.res.stone += 70 * (d.m ?? 1); return 'Cut stone is stacked by the keep.'; } },
    { label: 'Wave him on', hint: 'Nothing changes', run: () => 'The caravan rolls on.' }] },
  tourney: { title: 'A tournament?', text: () => 'Your steward suggests a tourney to lift the people\'s spirits.', choices: [
    { label: 'Hold the tourney', cost: { gold: 45, food: 30 }, hint: '+12 loyalty for a while', run: (_s, k) => { k.loyBuff += 12; return 'Lances splinter and the crowd roars.'; } },
    { label: 'Too costly', hint: 'Nothing changes', run: () => 'The lists stay empty.' }] },
  relic: { title: 'A pilgrim\'s books', text: () => 'A pilgrim will part with a chest of rare manuscripts.', ok: (_s, k) => !!k.researching, choices: [
    { label: 'Buy the books', cost: { gold: 50 }, hint: 'A leap in your current study', why: studyRequired, run: (_s, k) => { k.rprog += 35 + k.era * 45; return 'Your scribes are copying day and night.'; } },
    { label: 'Decline', hint: 'Nothing changes', run: () => 'He carries them to another court.' }] },
  harvest: { title: 'A fat harvest', text: () => 'The barns are bursting. What shall be done with the surplus?', choices: [
    { label: 'Throw a feast', hint: '+9 loyalty for a while', run: (_s, k) => { k.loyBuff += 9; return 'They will sing of it all winter.'; } },
    { label: 'Fill the larder', hint: '+80 food', run: (_s, k) => { k.res.food += 80; return 'Sacks are stacked to the rafters.'; } }] },
  bandits: { title: 'Bandits on the road', text: () => 'Outlaws are robbing your carts in the woods.', choices: [
    { label: 'Pay them off', cost: { gold: 30 }, hint: '−30 gold', run: () => 'They melt back into the trees. For now.' },
    { label: 'Hunt them down', hint: 'A company takes wounds; without soldiers, the people suffer', run: (s, k) => { const c = companiesOf(s, k.id)[0]; if (c) { c.hp = Math.max(10, c.hp - 40); k.res.gold += 30; return 'Your soldiers return bloodied, with the bandits\' loot. +30 gold.'; } k.weariness += 6; return 'With no soldiers to send, the robberies go on.'; } }] },
  deserters: { title: 'Sellswords for hire', text: () => 'A band of veteran spearmen offer you their service.', ok: (s, k) => armyRoster(s, k.id).length + k.training.length < k.rates.capCompanies && ((s.met ?? []).length > 0 || s.time >= EVENT_GATE.deserters) /* round 8: not during the first build */, choices: [
    { label: 'Hire them', cost: { gold: 35 }, hint: 'A company of spearmen, at once', run: (s, k) => { spawnCompany(s, k, 'militia'); return 'They swear on your banner.'; } },
    { label: 'Send them off', hint: 'Nothing changes', run: () => 'They shrug and march on.' }] },
  comet: { title: 'A comet in the sky', text: () => 'A burning star hangs over the valley. The people look to you for its meaning.', choices: [
    { label: 'A blessing!', hint: '+8 loyalty for a while', run: (_s, k) => { k.loyBuff += 8; return 'Bells ring. The people take heart.'; } },
    { label: 'Let the monks study it', hint: 'A leap in your current study', why: studyRequired, run: (_s, k) => { k.rprog += 30 + k.era * 40; return 'Your scribes chart its path night after night.'; } }] },
  wolves: { title: 'Wolves at the fold', text: () => 'A hard-eyed pack is taking sheep at the edge of your fields.', choices: [
    { label: 'Send soldiers', hint: 'A company takes wounds; +40 food', why: (s, k) => companiesOf(s, k.id).length ? '' : 'You have no soldiers to send.', run: (s, k) => { const c = companiesOf(s, k.id)[0]; if (!c) { k.res.food = Math.max(0, k.res.food - 40); return 'You have no soldiers. The wolves feast. −40 food.'; } c.hp = Math.max(10, c.hp - 25); k.res.food += 40; return 'The pack is driven off and there is venison besides.'; } },
    { label: 'Bear the losses', hint: '−40 food', run: (_s, k) => { k.res.food = Math.max(0, k.res.food - 40); return 'The shepherds mutter, but the wolves move on.'; } }] },
  scholar: { title: 'A wandering scholar', text: () => 'A learned traveller with a donkey-load of scrolls asks for a season\'s bed and board.', ok: (_s, k) => !!k.researching, choices: [
    { label: 'Host him', cost: { food: 30, gold: 20 }, hint: 'A big leap in your current study', why: studyRequired, run: (_s, k) => { k.rprog += 45 + k.era * 55; return 'He teaches your scribes things they had never dreamed of.'; } },
    { label: 'Send him on', hint: 'Nothing changes', run: () => 'He tips his cap and takes the south road.' }] },
  spring: { title: 'A healing spring', text: () => 'Pilgrims are gathering at a spring in your woods. They say it cures the sick.', choices: [
    { label: 'Raise a shrine', cost: { stone: 40 }, hint: '+10 loyalty for a while', run: (_s, k) => { k.loyBuff += 10; return 'Candles burn there day and night.'; } },
    { label: 'Charge for the water', hint: '+50 gold, the people grumble', run: (_s, k) => { k.res.gold += 50; k.weariness += 4; return 'The coin is good. The muttering is not.'; } }] },
  fire: { title: 'Fire in the thatch!', text: () => 'A cooking fire has caught a roof and the wind is rising.', ok: (s, k) => countOf(s, k.id, 'cottage', true) > 0, choices: [
    { label: 'Everyone to the buckets', cost: { timber: 30 }, hint: '−30 timber to rebuild what scorched', run: () => 'A hard night, but every home still stands.' },
    { label: 'Let it burn out', hint: 'You lose a cottage', run: (s, k) => { const c = s.buildings.find(b => b.owner === k.id && b.type === 'cottage'); if (c) { removeBuilding(s, c); k.stats.lost++; } return 'By dawn one cottage is ash.'; } }] },
  troupe: { title: 'Players and a dancing bear', text: () => 'A troupe of jugglers and musicians asks leave to perform in your square.', choices: [
    { label: 'Pay for a show', cost: { gold: 25 }, hint: '+8 loyalty for a while', run: (_s, k) => { k.loyBuff += 8; return 'Nobody gets any work done for two days. Nobody minds.'; } },
    { label: 'No idlers here', hint: 'Nothing changes', run: () => 'They move on to a merrier town.' }] },
  smugglers: { title: 'Smugglers in the cove', text: () => 'Your reeve has caught river smugglers with a boat full of goods.', choices: [
    { label: 'Seize the lot', hint: '+70 gold', run: (_s, k) => { k.res.gold += 70; return 'The cargo fills your strongroom.'; } },
    { label: 'Take a quiet cut', hint: '+30 gold, +40 timber', run: (_s, k) => { k.res.gold += 30; k.res.timber += 40; return 'They will be back, and they will pay again.'; } }] },
  masons: { title: 'Master masons', text: (_s, d) => `A travelling lodge of masons offers a season of work: ${130 * (d.m ?? 1)} stone for ${60 * (d.m ?? 1)} gold.`, ok: (_s, k) => k.res.gold >= 30, choices: [
    { label: 'Hire the lodge', costFn: d => ({ gold: 60 * (d.m ?? 1) }), hint: 'Stone for gold', run: (_s, k, d) => { k.res.stone += 130 * (d.m ?? 1); return 'Dressed stone piles up by the keep.'; } },
    { label: 'Too dear', hint: 'Nothing changes', run: () => 'They roll up their plans and go.' }] },
  wedding: { title: 'A marriage of houses', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} proposes a wedding between your families. Joined houses do not make war on each other, nor join a league against each other, while relations stay friendly.`, choices: [
    { label: 'Give a dowry', cost: { gold: 60 }, hint: 'Relations +45; they will not turn on you while relations stay above 0', run: (s, _k, d) => { const f = s.kingdoms[d.from]; noteRel(s, d.from, 45, 'Your houses were joined by marriage'); f.ai.wed = s.time; chronicle(s, `Your house was joined by marriage to ${f.name}.`, 'peace'); return `The feast lasts three days. ${f.name} will not turn on you while relations stay friendly. Keep the peace with them and they keep faith.`; } },
    { label: 'Politely decline', hint: 'Relations −5', run: (s, _k, d) => { noteRel(s, d.from, -5, 'You declined a marriage'); return 'The envoy hides his disappointment well.'; } }] },
  heir: { title: 'A claimant at your door', text: (s, d) => `A young noble with a signet ring claims the throne of ${s.kingdoms[d.from].name} and begs your protection.`, choices: [
    { label: 'Shelter him', hint: 'His followers join you; his rival is furious (relations −35)', run: (s, k, d) => { noteRel(s, d.from, -35, 'You sheltered a claimant to their throne'); if (armyRoster(s, 0).length + k.training.length < k.rates.capCompanies) { spawnCompany(s, k, 'militia'); return 'His sworn spearmen take your colours.'; } k.res.gold += 40; return 'His followers have no room in your ranks, but they pay for their keep. +40 gold.'; } },
    { label: 'Hand him over', hint: '+50 gold, relations +25', run: (s, k, d) => { k.res.gold += 50; noteRel(s, d.from, 25, 'You handed them a claimant'); return 'A purse arrives with a curt note of thanks.'; } }] },
  tribute: { title: 'An ultimatum', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} demands ${d.amount} gold${d.paid ? ' in tribute once more' : ''}. "Pay, or we come and take it." Pay for a truce lasting ${fmtTime(d.truce ?? 300)}. Their army, hired bands and saboteurs will stand down. They may ask again when the truce ends. Refuse and they declare war.`, choices: [
    { label: 'Pay the tribute', costFn: d => ({ gold: d.amount }), hint: 'A truce for the time paid; relations +12', run: (s, _k, d) => { const f = s.kingdoms[d.from]; f.res.gold += d.amount; f.ai.paid = (f.ai.paid ?? 0) + 1; f.ai.paidAt = s.time; paidTruce(s, 0, f.id, d.truce ?? 300); noteRel(s, d.from, 12, `You paid ${d.amount} gold in tribute`); chronicle(s, `You paid tribute to ${f.name}.`, 'peace'); return `They take the chest and ride off. The truce lasts ${fmtTime(d.truce ?? 300)}. Expect another demand when it ends.`; } },
    { label: 'Pay in stone and timber', costFn: d => ({ stone: Math.round(d.amount * 1.2 / 5) * 5, timber: Math.round(d.amount * 0.6 / 5) * 5 }), hint: 'The same truce: stone worth 1.2× the gold and timber 0.6×', run: (s, k, d) => EVENTS.tribute.choices[0].run(s, k, d).replace('the chest', 'the carts') },
    { label: 'Become their tributary', hint: '15% of your gold income every minute (at least 20/40/60/80 by age) instead; no more demands; −6 loyalty while it lasts', run: (s, k, d) => { const f = s.kingdoms[d.from]; k.tributary = f.id; paidTruce(s, 0, f.id, 120); noteRel(s, f.id, 10, 'You became their tributary'); chronicle(s, `You became a tributary of ${f.name}.`, 'peace'); return `You will send ${f.name} ${Math.round(tributaryRate(k) * 60)} gold a minute. They will make no more demands while it comes. The keep can end it.`; } },
    { label: 'Not one coin', hint: 'It means war', run: (s, _k, d) => { declareWar(s, d.from, 0, 'You would not pay their tribute.'); return 'The envoy smiles thinly. "So be it."'; } }] },
  // the cathedral site's decisions (stages 3 to 5): see SITE_DEFS for when they come, the default when unanswered, and what a rival chooses
  site_strike: { pic: 'ev_masons', title: 'The masons strike', text: (_s, d) => `The masons' guild has laid down its tools on ${SITE_NAME(d)}: the work is hard and the wages thin. Unanswered, they sit idle for a minute and the town grumbles.`, choices: [
    { label: 'Pay their bonus', costFn: d => ({ gold: d.g }), hint: 'Back to work at once, a fifth faster for a minute', run: (s, k) => { siteBoost(s, k, 1.2, 60); return 'The guild-master pockets the purse. Chisels ring again.'; } },
    { label: 'Feed the lodge', costFn: d => ({ food: d.f }), hint: 'Back to work at once; +3 loyalty for a while', run: (_s, k) => { k.loyBuff += 3; return 'Roast mutton and ale win them over.'; } },
    { label: 'Wait them out', hint: 'The masons sit idle for a minute; −4 loyalty for a while', run: (s, k) => { siteBoost(s, k, 0, 60); k.grudge = (k.grudge ?? 0) + 4; return 'The site falls silent for a minute, and the town talks of nothing else.'; } }] },
  site_patron: { pic: 'ev_merchant', title: 'A patron\'s purse', text: (_s, d) => `${d.patron} offers ${d.g} gold toward the works now, to be repaid with ${d.r} in five minutes. Or half of it as a gift, if the patron's arms are carved over the west door.`, choices: [
    { label: 'Take the loan', hint: 'Gold now; half as much again is due in five minutes, and what cannot be paid costs loyalty', run: (s, k, d) => { k.res.gold += d.g; k.debt = (k.debt ?? 0) + d.r; k.debtAt = s.time + 300; return `${d.g} gold for the works. ${d.r} falls due in five minutes.`; } },
    { label: 'Carve the patron\'s arms', hint: 'Half as a gift; −5 loyalty for a while: the bishop frowns', run: (_s, k, d) => { const g = Math.round(d.g / 2); k.res.gold += g; k.grudge = (k.grudge ?? 0) + 5; return `${g} gold, and a merchant's arms over the west door. The bishop is not pleased.`; } },
    { label: 'Decline', hint: 'Nothing owed', run: () => 'The patron takes the purse elsewhere.' }] },
  site_master: { pic: 'ev_masons', title: 'A master builder', text: (_s, d) => `A master builder from the cathedral towns offers his crew for ${SITE_NAME(d)}: ${d.g} gold for a season's work, or bed and board for his apprentices.`, choices: [
    { label: 'Hire his crew', costFn: d => ({ gold: d.g }), hint: 'The masons work 40% faster for 90 s', run: (s, k) => { siteBoost(s, k, 1.4, 90); return 'His crew raise scaffolds by nightfall.'; } },
    { label: 'Bed and board', costFn: d => ({ food: d.f, timber: d.t }), hint: 'The masons work 15% faster for 90 s', run: (s, k) => { siteBoost(s, k, 1.15, 90); return 'His apprentices join the lodge.'; } },
    { label: 'Send him on', hint: 'Nothing changes', run: () => 'He rides on to a richer bishop.' }] },
  site_glass: { pic: 'ev_relic', title: 'Painted glass', text: () => 'A glazier offers to paint the life of the saint into the great windows. It is slow, fine work. Or the masons can set clear glass and press on.', choices: [
    { label: 'Paint the saint', costFn: d => ({ gold: d.g }), hint: '+8 loyalty for a while; the masons slow by a fifth for 90 s while he works', run: (s, k) => { k.loyBuff += 8; siteBoost(s, k, 0.8, 90); return 'Pilgrims already gather to watch him paint.'; } },
    { label: 'Clear glass, quickly', hint: 'The masons work 25% faster for a minute; −2 loyalty for a while', run: (s, k) => { siteBoost(s, k, 1.25, 60); k.grudge = (k.grudge ?? 0) + 2; return 'Clear glass goes in, pane after pane.'; } },
    { label: 'Leave it to the masons', hint: 'Nothing changes', run: () => 'The glazier packs his colours.' }] },
  site_reliquary: { pic: 'ev_relic', title: 'A reliquary', text: () => 'Goldsmiths offer a reliquary of gold and garnets for the altar\'s relic; the carvers offer one of oak.', choices: [
    { label: 'Gold and garnets', costFn: d => ({ gold: d.g }), hint: '+10 loyalty for a while', run: (_s, k) => { k.loyBuff += 10; return 'It glitters in the candlelight. The people come to see.'; } },
    { label: 'Carved oak', costFn: d => ({ timber: d.t }), hint: '+4 loyalty for a while', run: (_s, k) => { k.loyBuff += 4; return 'A humble box, finely carved.'; } },
    { label: 'Keep its old box', hint: 'Nothing changes', run: () => 'The relic waits in its battered box.' }] },
  site_bells: { pic: 'ev_masons', title: 'The great bells', text: () => 'A bell-founder offers to cast bells that call the whole town to the last of the works.', choices: [
    { label: 'Cast them in bronze', costFn: d => ({ gold: d.g, iron: d.i }), hint: 'The masons work 30% faster for two minutes', run: (s, k) => { siteBoost(s, k, 1.3, 120); return 'The bells ring at dawn, and the town turns out to work.'; } },
    { label: 'Hire criers', costFn: d => ({ food: d.f }), hint: 'The masons work 10% faster for two minutes', run: (s, k) => { siteBoost(s, k, 1.1, 120); return 'Criers call the town to the site.'; } },
    { label: 'No bells yet', hint: 'Nothing changes', run: () => 'The founder banks his furnace.' }] },
  site_raid: { pic: 'ev_bandits', title: 'Raiders eye the site', text: (_s, d) => `Outlaws have heard of the gold on the cathedral site and mean to come by night: ${d.n} ${d.n === 1 ? 'band' : 'bands'}${d.watch ? ', fewer than they hoped, for your bell tower\'s watch has seen them' : ''}. Unanswered, they come.`, choices: [
    { label: 'Pay them to stay away', costFn: d => ({ gold: d.g }), hint: 'No raid', run: () => 'A purse left at the crossroads. They ride elsewhere.' },
    { label: 'Let them come, and meet them', hint: 'They make for the site: send companies there. The masons down tools while it is struck', run: (s, k, d) => { const b = siteB(s, d); return b && siteRaid(s, k, b, d.n) ? 'Ready your companies at the site.' : 'They lost their nerve and never came.'; } }] },
  site_bell: { pic: 'ev_masons', title: 'A bell tower', text: () => 'The master of the works proposes a bell tower beside the site: its bells set the masons\' hours, and its watch sees raiders coming.', choices: [
    { label: 'Raise it now', costFn: d => d.cost, hint: 'Masons 10% faster for good; raids on the site come smaller', run: (s, k) => { (k.civic ??= {}).bell = (k.civic.bell ?? 0) + 1; k.siteWatch = true; k.rates = computeRates(s, k); return 'A bell tower rises beside the cathedral.'; } },
    { label: 'Not now', hint: 'Nothing changes', run: () => 'The master rolls up his drawings.' }] },
  lastpush: { title: 'A host gathers', text: (s, d) => {
    const f = s.kingdoms[d.from];
    if (s.war[0][f.id]) return `${f.ruler} of ${f.name} sends terms. Raiders already in the field may still strike your lands. No new host will march from ${f.name}, and its army will not storm your keep until the envoy’s time runs out.`;
    return `${f.ruler} of ${f.name} is gathering a host to march on you. ${d.why}${d.trib ? ' Your tribute will not save you this time.' : ''} You have until the envoy’s time runs out.`;
  }, choices: [
    { label: 'Pay the host off, once', costFn: d => ({ gold: d.amount }), hint: 'They stand down for ten minutes (and make peace, if at war); they will not take your gold a second time', run: (s, _k, d) => { const f = s.kingdoms[d.from]; paidTruce(s, 0, f.id, 600); f.res.gold += d.amount; f.ai.pushPaid = true; f.ai.pushAsk = undefined; noteRel(s, f.id, 8, 'You paid off their host'); chronicle(s, `You paid ${f.name} to send its host home.`, 'peace'); return 'The chest is loaded onto a wagon. The host goes home, for now.'; } },
    { label: 'Hire guards for the keep', cost: { gold: 220, stone: 150 }, hint: 'Two companies of guards (spears and bows) defend the keep, even over the army limit', run: (s, k) => { for (const t of ['militia', 'archers'] as UType[]) { const c = spawnCompany(s, k, t); c.stance = 1; } return 'Hired guards take the walls of your keep. The host is coming.'; } },
    { label: 'Call in your allies', hint: 'Allies by pact or marriage declare war unless bound by a truce.',
      why: (s, _k, d) => answeringAllies(s, s.kingdoms[d.from]).why,
      run: (s, _k, d) => {
        const foe = s.kingdoms[d.from], { ready } = answeringAllies(s, foe);
        for (const o of ready) declareWar(s, o.id, foe.id, 'They answer your call.');
        const joined = ready.filter(o => s.war[o.id][foe.id]).map(o => o.name);
        return joined.length ? `${joined.join(' and ')} declared war on ${foe.name}.` : 'No ally answered the call.';
      } },
    { label: 'Make ready', hint: 'Use the time left to raise walls and towers or call the levy', run: () => 'The envoy departs empty-handed. You still have until the deadline to prepare.' }] },
  peace_offer: { title: 'An envoy under a white flag', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} offers peace and a truce of ${peaceTruce(s) / 60} minutes${d.gold ? `, and ${d.gold} gold to seal it` : ''}. ${d.why ?? ''}`, choices: [
    { label: 'Accept peace', hint: 'The war ends; a truce of 5 minutes (King) to 10 (Squire)', run: (s, k, d) => { makePeace(s, 0, d.from, peaceTruce(s)); noteRel(s, d.from, 5, 'You accepted their peace'); const g = Math.min(d.gold ?? 0, Math.floor(s.kingdoms[d.from].res.gold)); if (g > 0) { s.kingdoms[d.from].res.gold -= g; k.res.gold += g; return `The banners are furled, and their envoy leaves ${g} gold.`; } return 'The banners are furled.'; } },
    { label: 'Refuse', hint: 'The war goes on; relations −8', run: (s, _k, d) => { noteRel(s, d.from, -8, 'You turned their envoy away'); return 'The envoy rides home with your answer. They will not ask again until the war has changed.'; } }] },
  pact_offer: { title: 'A trade pact', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} proposes open roads between your markets: both realms' markets earn 15% more, and a partner in good standing will not join a league against you.`, choices: [
    { label: 'Sign the pact', hint: 'Both realms: markets +15%; relations +15', run: (s, _k, d) => { if (!s.war[0][d.from]) signPact(s, 0, d.from); noteRel(s, d.from, 0, 'Signed a trade pact with you'); return 'Caravans are already on the road.'; } },
    { label: 'Decline', hint: 'Relations −5', run: (s, _k, d) => { noteRel(s, d.from, -5, 'You declined their trade pact'); return 'The envoy bows stiffly and leaves.'; } }] },
  // a league against a leader is announced before it marches, and can be bought off
  coalition: { title: 'A league against you', text: (s, d) => `${(d.ks as number[]).map(i => s.kingdoms[i].name).join(' and ')} ${d.ks.length > 1 ? 'have sworn' : 'has sworn'} to stop your ${d.what} before it is finished. ${d.ks.length > 1 ? 'Their armies march' : 'Its army marches'} ${d.secs ? `${d.secs} seconds after this warning` : 'soon'}.${d.stay ? ` ${d.stay}` : ''} ${(d.skip ?? []).map((x: string) => ' ' + x).join('')}${(d.pay ?? d.ks).length ? ` Pay ${d.amount} gold, or ${d.stone} stone and ${d.timber} timber, and ${(d.pay ?? d.ks).length < d.ks.length ? (d.pay as number[]).map(i => s.kingdoms[i].name).join(' and ') : 'they'} stay${(d.pay ?? d.ks).length === 1 && (d.pay ?? d.ks).length < d.ks.length ? 's' : ''} out for ${Math.round(d.truce / 60)} minutes.` : ' No price will stop them.'}`, choices: [
    { label: 'Pay them off', why: leagueRefusal, costFn: d => ((d.pay ?? d.ks).length ? { gold: d.amount } : {}), hint: 'Gold to the courts that take it; a truce with each', run: (s, k, d) => buyLeague(s, k, { ...d, gold: 1 }) },
    { label: 'Give stone and timber', why: leagueRefusal, costFn: d => ((d.pay ?? d.ks).length ? { stone: d.stone, timber: d.timber } : {}), hint: 'The same truce, paid in building stuff', run: (s, k, d) => buyLeague(s, k, { ...d, gold: 0 }) },
    { label: 'Let them come', hint: 'War when the time is up', run: () => 'Your captains sharpen their swords. Call your companies home and guard what they will strike first.' }] },
  // a free village found in the fog
  village: { title: 'A free village', text: (s, d) => {
    const v=s.sites?.find(x=>x.id===d.id);
    return `The elders of ${v?.name ?? 'the village'} offer a trade route for ${villageQuote(d)} gold. Their carts bring you food and gold every minute. You can also hire their young men or sack the village. Every court would hear of the raid.`;
  }, choices: [
    { label: 'Trade with them', costFn: d => ({ gold: villageQuote(d) }), hint: 'Every minute: +15 gold, +10 food (more each age)', run: (s, _k, d) => { const v = s.sites?.find(x => x.id === d.id); if (!v) return 'The village is gone.'; v.friend = 0; v.next = s.time + 60;
      chronicle(s, `${v.name} opened its market to your people.`);
      return `${v.name} sends a cart each minute. In Army, tired companies nearby can use the next cart to recover at once.`; } },
    { label: 'Hire their men', cost: { gold: 45 }, hint: '45 gold: a company of spearmen at once', run: (s, k, d) => { const v = s.sites?.find(x => x.id === d.id); if (v) v.asked = s.time; if (armyRoster(s, 0).length + k.training.length >= k.rates.capCompanies) { k.res.gold += 45; return 'Your army is at its limit: they stay at home. Build a barracks first.'; } if (!v) { k.res.gold += 45; return 'The village is gone.'; }
      const company = spawnCompany(s, k, 'militia');
      company.origin = v.name;
      chronicle(s, `The spearmen of ${v.name} joined your army.`, 'war');
      return `The spearmen of ${v.name} have mustered at your keep.`; } },
    { label: 'Sack it', hint: '+120 gold, +80 food; every court trusts you less', run: (s, k, d) => { const v = s.sites?.find(x => x.id === d.id); if (!v) return 'The village is gone.'; s.sites!.splice(s.sites!.indexOf(v), 1); k.res.gold += 120; k.res.food += 80; for (const o of s.kingdoms) if (o.id && o.alive) noteRel(s, o.id, -10, `You sacked ${v.name}`); // The old embassy no longer has a destination.
      if (s.dominion?.envoys) delete s.dominion.envoys[v.id];
      (s.sackedVillages ??= []).push({ x:v.x, y:v.y, name:v.name, t:s.time });
      chronicle(s, `You sacked ${v.name}. Every rival court lost 10 trust.`, 'war'); return `${v.name} burns. +120 gold, +80 food. Every court has heard of it.`; } }] },
};
Object.assign(EVENTS, moreEvents({ spawnCompany, companiesOf, removeBuilding, countOf, noteRel, chronicle, makePeace, random: rnd,
  leading: s => s.kingdoms.filter(o => o.id && o.alive && threat(s, o) >= .3 && (s.met ?? []).includes(o.id)).sort((a, b) => threat(s, b) - threat(s, a))[0] ?? null }));
export const EVENT_POOL = ['wanderers', 'merchant', 'tourney', 'relic', 'harvest', 'bandits', 'deserters', 'comet', 'wolves', 'scholar', 'spring', 'fire', 'troupe', 'smugglers', 'masons', 'wedding', 'heir', ...MORE_POOL, ...VENTURES, ...CHAIN_STARTS];
// how likely a card is, given what the realm needs right now
function eventWeight(id: string, s: State, k: Kingdom): number {
  const low = k.loyalty < 50, rich = k.res.gold > 300 + 200 * k.era;
  if (VENTURES.includes(id)) return rich ? 5 : 2;
  switch (id) {
    case 'tourney': case 'troupe': case 'spring': return low ? 3 : 1;
    case 'merchant': case 'masons': return rich ? 2.5 : 1;
    case 'harvest': return k.res.food < 80 ? 2.5 : 1;
    case 'wanderers': return k.rates.staff < 1 ? 3 : 1;
    case 'deserters': case 'bandits': return s.war[0].some(v => v) ? 2 : 1;
    case 'wedding': return s.rel[0].some((v, i) => i > 0 && v < 0) ? 2 : 1;
    case 'smugglers': return 0.7;
    default: return 1;
  }
}
/** Does the card offer a choice the realm can take now (no unmet 'why', cost within the stores)? Every card must, or it is not drawn. */
export function eventTakeable(s: State, k: Kingdom, id: string, data: any = {}): boolean {
  const d = EVENTS[id]; return !!d && d.choices.some(c => { const cost = c.costFn ? c.costFn(data) : c.cost; return !(c.why && c.why(s, k, data)) && (!cost || canAfford(k, cost)); });
}
export function offerEvent(s: State, id: string, data: any = {}) { if (s.multiplayer || s.over || s.headless || s.event || !eventTakeable(s, s.kingdoms[0], id, data)) return false; s.event = { id, until: s.time + 45, data }; return true; }
/** A menu can extend the envoy's clock between the rival's turns. Remember
 * the displayed deadline on a reload and when answering the card early. */
export function syncHostDeadline(s: State, e: GameEvent) {
  const f = s.kingdoms[e.data.from];
  f.ai.pushAsk = 0;
  f.ai.pushWhen = Math.max(f.ai.pushWhen ?? 0, e.until);
  f.warn.push ??= f.ai.push ?? s.time;
}
export function resolveEvent(s: State, idx: number): string {
  const e = s.event; if (!e) return ''; const def = EVENTS[e.id], k = s.kingdoms[0], ch = def.choices[idx]; s.event = null;
  if (!ch) return ''; { const why = ch.why ? ch.why(s, k, e.data) : ''; if (why) { s.event = e; return why; } } const cost = ch.costFn ? ch.costFn(e.data) : ch.cost; if (cost) { if (!canAfford(k, cost)) { s.event = e; return 'You cannot afford that.'; } pay(k, cost); }
  if (e.id === 'lastpush') syncHostDeadline(s, e);
  return ch.run(s, k, e.data);
}

// ---------- ambitions: always something to aim at ----------
interface AmbDef { label: (t: number) => string; make: (s: State, k: Kingdom) => number | null; cur: (s: State, k: Kingdom) => number; reward: Cost; loy?: number; }
export const AMB: Record<string, AmbDef> = {
  pop: { label: t => `Grow your realm to ${t} people`, make: (_s, k) => Math.ceil((k.pop + 6) / 5) * 5, cur: (_s, k) => k.pop, reward: { gold: 60 } },
  studies: { label: t => `Master ${t} studies in all`, make: (_s, k) => k.techs.length + (k.era >= 1 ? 1 : 2), cur: (_s, k) => k.techs.length, reward: { gold: 70 } },
  explore: { label: t => `Uncover ${t}% of the map`, make: s => { const c = Math.round(s.explored.reduce((a, b) => a + b, 0) / s.explored.length * 100); return c < 85 ? Math.min(95, Math.ceil((c + 15) / 5) * 5) : null; }, cur: s => Math.round(s.explored.reduce((a, b) => a + b, 0) / s.explored.length * 100), reward: { timber: 70, food: 40 } },
  army: { label: t => `Field ${t} companies at once`, make: (s, k) => { const n = armyRoster(s, k.id).length; return n < 6 && n + 2 <= k.rates.capCompanies ? n + 2 : null; }, cur: (s, k) => armyRoster(s, k.id).length, reward: { food: 80 } },
  loyalty: { label: t => `Raise loyalty to ${t}`, make: (_s, k) => k.loyalty < 68 ? 72 : null, cur: (_s, k) => Math.round(k.loyalty), reward: { gold: 60 } },
  stone: { label: t => `Stockpile ${t} stone`, make: (_s, k) => k.rates.net.stone > 0.05 ? Math.ceil((k.res.stone + 100) / 50) * 50 : null, cur: (_s, k) => Math.floor(k.res.stone), reward: { timber: 90 } },
  era: { label: () => 'Lead your people into the next age', make: (_s, k) => k.era < 3 ? k.era + 1 : null, cur: (_s, k) => k.era, reward: { gold: 120 } },
  raze: { label: () => 'Burn a rival\'s building', make: (s, k) => s.buildings.some(b => b.owner > 0 && s.war[0][b.owner] && s.explored[b.y * s.w + b.x]) ? k.stats.razed + 1 : null, cur: (_s, k) => k.stats.razed, reward: { gold: 90 } },
  market: { label: t => `Ring one market with ${t} cottages`, make: (s, k) => { if (!unlockedB(k, 'market')) return null; const c = bestMarket(s); return c < 4 ? Math.max(3, c + 1) : null; }, cur: s => bestMarket(s), reward: {}, loy: 12 },
  farms: { label: t => `Grow ${t} food a minute from farms`, make: (s, k) => k.res.food >= k.rates.foodCap * 0.85 ? null : Math.ceil((farmFood(s, k) * 60 + 25) / 10) * 10, cur: (s, k) => Math.round(farmFood(s, k) * 60), reward: { gold: 50 } },
  pact: { label: () => 'Sign a trade pact with a rival', make: s => s.pact[0].some(v => v) || !s.kingdoms.some(o => o.id && o.alive && (s.met ?? []).includes(o.id) && !s.war[0][o.id] && s.rel[o.id][0] >= (o.personality === 'merchant' ? -25 : o.personality === 'warlord' ? 20 : -5)) ? null : 1, cur: s => s.pact[0].some(v => v) ? 1 : 0, reward: { gold: 70 } },
};
function bestMarket(s: State) { let m = 0; for (const b of s.buildings) if (b.owner === 0 && b.type === 'market') { let c = 0; for (const [dx, dy] of N8) { const nb = bAtXY(s, b.x + dx, b.y + dy); if (nb && nb.owner === 0 && nb.type === 'cottage') c++; } m = Math.max(m, c); } return m; }
function farmFood(s: State, k: Kingdom) { const p = k.rates.parts.food.find(x => x[0].startsWith('Farms')); return p ? p[1] : 0; }
export const AMB_LIMIT = 270; // seconds an ambition stays before it is swapped for another
function ambitions(s: State) {
  const k = s.kingdoms[0]; if (!k.alive || s.tut >= 0) return;
  if (!s.amb) { if (s.time < s.ambAt) return; const ids = Object.keys(AMB).filter(id => id !== s.ambLast); for (let tries = 0; tries < 12; tries++) { const id = ids[Math.floor(rnd(s) * ids.length)]; const t = AMB[id].make(s, k); if (t !== null && AMB[id].cur(s, k) < t) { s.amb = { id, target: t, until: s.time + AMB_LIMIT }; s.ambLast = id; return; } } return; }
  const d = AMB[s.amb.id];
  if (d.cur(s, k) < s.amb.target) { // not done: after a few minutes the court loses interest and a new ambition takes its place
    if (s.amb.until !== undefined && s.time > s.amb.until) { toast(s, 0, `The court tires of an old ambition: ${d.label(s.amb.target).toLowerCase()}. A new one will be set.`, 'info'); s.amb = null; s.ambAt = s.time + 6; }
    return; }
  for (const r of RES) k.res[r] += d.reward[r] ?? 0; if (d.loy) k.loyBuff += d.loy; s.ambDone++;
  toast(s, 0, `Ambition fulfilled: ${d.label(s.amb.target)}. ${ambReward(d)}`, 'good'); chronicle(s, `You fulfilled an ambition: ${d.label(s.amb.target).toLowerCase()}.`, 'note'); s.amb = null; s.ambAt = s.time + 10;
}
export const ambReward = (d: AmbDef) => (RES.filter(r => d.reward[r]).map(r => `+${d.reward[r]} ${r}`).concat(d.loy ? [`+${d.loy} loyalty for a while`] : [])).join(', ');

// ---------- world step ----------
export let aiHook: (s: State, k: Kingdom) => void = () => { };
export const setAiHook = (f: (s: State, k: Kingdom) => void) => { aiHook = f; };
// the mission chain (src/sim/missions.ts) registers itself here; it only acts for the human seat of a non-headless game
// exploration and first contact (src/sim/sites.ts) registers itself here; it runs once a second for every game
export let siteHook: (s: State) => void = () => { };
// the roads' mid-game projects (src/sim/projects.ts) register here; they run once a second for every game
export let projectHook: (s: State) => void = () => { };
export const setProjectHook = (f: (s: State) => void) => { projectHook = f; };
/** Projects a realm holds, by kind (manuscripts recovered, the marble hill, border holds). */
export const projOf = (s: State, k: number, kind: Project['kind']) => (s.proj ?? []).filter(p => p.kind === kind && p.owner === k).length;
export const setSiteHook = (f: (s: State) => void) => { siteHook = f; };
export let missionHook: (s: State) => void = () => { };
export const setMissionHook = (f: (s: State) => void) => { missionHook = f; };

/** Learning toward The Flowering: what is done and what the whole road costs (three studies and the advance in each age,
 *  then the Printing Press and The Flowering itself), in learning points at this pace. */
export function learningPath(s: State, k: Kingdom): { done: number; total: number } {
  let done = 0, total = 0;
  for (let e = 0; e < 3; e++) { const ids = Object.keys(TECH).filter(id => TECH[id].era === e && !TECH[id].advance), adv = Object.keys(TECH).find(id => TECH[id].era === e && TECH[id].advance)!;
    const avg = ids.reduce((a, id) => a + techCost(s, id), 0) / ids.length, need = ADVANCE_NEEDS * avg + techCost(s, adv); total += need;
    if (k.era > e) { done += need; continue; } if (k.era < e) continue;
    const n = Math.min(ADVANCE_NEEDS, k.techs.filter(id => TECH[id].era === e && !TECH[id].advance).length); done += n * avg;
    if (k.researching && TECH[k.researching].era === e) done += Math.min(k.rprog, k.researching === adv ? techCost(s, adv) : n < ADVANCE_NEEDS ? avg : 0); }
  const pp = techCost(s, 'printing_press'), fl = techCost(s, 'the_flowering'); total += pp + fl;
  if (k.era >= 3) { done += has(k, 'printing_press') ? pp : k.researching === 'printing_press' ? k.rprog : 0; done += has(k, 'the_flowering') ? fl : flowerDone(k); }
  return { done: Math.min(done, total), total };
}
export function victoryInfo(s: State, k: Kingdom) {
  const total = s.kingdoms.length - 1, dead = s.kingdoms.filter(o => !o.alive && o.id !== k.id).length;
  const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
  const lp = learningPath(s, k);
  // the Sword road counts only the keeps this realm took itself (one that fell to someone else is no credit), unless it stands alone
  return { conquest: total ? (dead >= total ? 1 : Math.min(1, (k.stats.keeps ?? 0) / total)) : 0, cathedral: c ? Math.min(1, (c.stage + Math.max(0, c.prog)) / CATHEDRAL_STAGES) : 0,
    learning: k.techs.includes('the_flowering') ? 1 : lp.done / lp.total };
}
// Report the nearest incoming threat and count only that court's attackers.
// A retreating column, a parked engine or an army marching on a third realm
// should not use up the warning for the next attack.
function warnApproach(s:State) {
  const home=s.kingdoms[0];
  if (!home.alive) return;
  const distance=(c:Company)=>Math.hypot(c.x-home.hx-.5,c.y-home.hy-.5);
  const troops=s.companies.filter(c=>{
    if (c.owner<=0 || !s.war[0][c.owner] || c.route!==undefined || c.hp<=0) return false;
    const o=c.order;
    if (o.kind==='amove') return (o.k===0 || (o.k===-1 && s.kingdoms[c.owner].ai.muster?.k===0)) &&
      Math.hypot(o.tx-home.hx,o.ty-home.hy)<distance(c);
    return o.k===0 && (o.kind==='assault'||o.kind==='raid'||o.kind==='attack');
  }).sort((a,b)=>distance(a)-distance(b));
  if (!troops.length) return;
  const engines=troops.filter(c=>c.type==='siege' && distance(c)<GATE.engines);
  const host=troops.filter(c=>distance(c)<GATE.hostNear);
  const closest=engines[0] ?? host.find(c=>host.filter(u=>c.owner===u.owner).length>=GATE.host);
  if (closest && throttled(s,home,'engines',GATE.gap)) {
    const count=(engines.length ? engines : host).filter(c=>c.owner===closest.owner).length;
    const name=s.kingdoms[closest.owner].name;
    const what=engines.length ? count+' trebuchet'+(count===1?'':'s') : count+' companies';
    const keep=getB(s,home.keepId);
    let gate='';
    if (engines.length && keep) {
      const left=keep.gateAt===undefined ? 0 : Math.ceil(keep.gateAt+GATE.secs-s.time);
      gate=gateReady(s,keep) ? 'Your gate reduces damage for '+GATE.secs+'s after the first hit. '
        : left>0 ? 'Gate protection has '+left+'s left. ' : 'Your gate is exposed. ';
    }
    const message=name+' is attacking with '+what+'. The nearest is '+Math.ceil(distance(closest))+
      ' tiles from your keep. '+gate+'Call your companies home.';
    toast(s,0,message,'bad',Math.floor(closest.x),Math.floor(closest.y));
    home.warn.sighted=s.time;
  } else if (distance(troops[0])<10 && throttled(s,home,'sighted',90)) {
    const near=troops[0];
    toast(s,0,s.kingdoms[near.owner].name+' is marching on your lands. Call your companies home.','bad',Math.floor(near.x),Math.floor(near.y));
  }
}
export const prestige = (s: State, k: Kingdom) => Math.round(k.pop + s.buildings.filter(b => b.owner === k.id && (!s.multiplayer || isDone(b))).length * 2 + k.techs.length * 8 + victoryInfo(s, k).cathedral * 150 + k.stats.kills * 5 + k.stats.razed * 3 + (k.stats.keeps ?? 0) * 90 + projOf(s, k.id, 'hold') * 20 + (k.civic?.monument ?? 0) * 25 + (k.id === 0 && !s.headless && !s.multiplayer ? s.ambDone * 10 : 0));

export const firstSide = (s: State, k: Kingdom) => s.teams ? k.id < 2 : k.human;

export function teamPrestige(s: State, human: boolean): number {
  return s.kingdoms.reduce((sum, k) => k.alive && firstSide(s, k) === human ? sum + prestige(s, k) : sum, 0);
}

function finishTeam(s: State, human: boolean, type: 'conquest' | 'prestige', result: string) {
  const winner = s.kingdoms.find(k => k.alive && firstSide(s, k) === human)!;
  const side = s.teams ? (human ? 'The lions' : 'The stags') : human ? 'The allied rulers' : 'The computer rulers';
  endReign(s, winner, type, `${side} ${result}`);
}

export function step(s: State) {
  if (s.over) return;
  s.tick++; s.time += DT;
  // Avoid a whole extra second on the reign clock after thousands of fractional steps.
  if (Math.abs(s.limit - s.time) < 1e-7) s.time = s.limit;
  for (const k of s.kingdoms) if (k.alive) econ(s, k);
  if (!s.multiplayer) stewardTick(s,s.kingdoms[0]);
  let completedCathedral: number | undefined;
  for (const b of s.buildings) {
    if (b.type === 'cathedral') {
      if (b.prog === -1 && s.tick % 25 === 7 && !econCfg.legacy) cathTaskCheck(s, b);
      if (s.tick % 25 === 13) siteEvents(s, b);
      if (b.prog >= 0 && b.stage < CATHEDRAL_STAGES) { if (econCfg.legacy) b.prog += DT / (B.cathedral.time * s.pace); else masons(s, b); if (b.prog >= 1) stageDone(s, b); } // the masons build as the stone and gold arrive
      if (b.stage >= CATHEDRAL_STAGES) completedCathedral = Math.min(completedCathedral ?? b.owner, b.owner);
    } else if (b.prog < 1) { b.prog += DT / B[b.type].time * (s.kingdoms[b.owner].rates?.labour ?? 1); if (b.prog >= 1) finishConstruction(s, b); } // idle labourers speed every site
    else if (b.up !== undefined) { const nx = TIERS[b.type]?.[(b.upTo ?? tierOf(b) + 1) - 1]; if (!nx) b.up = undefined; else { b.up += DT / nx.time * (s.kingdoms[b.owner].rates?.labour ?? 1); if (b.up >= 1) finishUpgrade(s, b); } }
    if (b.hp < b.maxHp && s.tick % 5 === 0) b.hp = Math.min(b.maxHp, b.hp + 1.5);
  }
  // The first completed road wins on its own tick, even between HUD refreshes.
  // Check before combat can raze a completed cathedral or take the scholar's keep.
  checkVictory(s, completedCathedral);
  if (s.over) return;
  const human = s.kingdoms[0];
  if (!s.multiplayer && human.alive && human.human && !s.headless) studyQueue(s, human);
  // Disband paid raiders before movement or impact, including blows in old
  // saves. Independent camp and site raiders have no sponsor to call them off.
  for (let i = s.companies.length - 1; i >= 0; i--) {
    const by = s.companies[i].paid;
    if (by !== undefined && !canSponsor(s, s.kingdoms[by])) {
      const [band] = s.companies.splice(i, 1);
      if(band.stolen)releaseWatch(s,band);
      finishOutlawRaid(s, band.order, true);
    }
  }
  tickGenerals(s);
  formations(s);
  for (const v of s.ships ?? []) {
    if(!s.multiplayer&&v.passenger)honorVeteran(s,v.passenger);
    if (v.passenger && desertion(s, v.passenger, s.kingdoms[v.owner])) {
      v.passenger = v.landing = undefined;
    }
  }
  if(!s.multiplayer)for(const b of s.buildings)if(b.garrison){
    honorVeteran(s,b.garrison);
    if(desertion(s,b.garrison,s.kingdoms[b.owner]))b.garrison=undefined;
    else if(b.garrison.fatigue)fatigue(b.garrison,-DT*3);
  }
  const acting = s.companies.slice();
  for (const c of acting) {
    if (c.hp > 0 && (c.owner < 0 || s.kingdoms[c.owner].alive)) {
      if(!s.multiplayer&&c.owner>=0){
        const {x,y}=c;
        if(c.owner===0&&!c.honors?.name&&(c.xp??0)>=200)honorVeteran(s,c);
        if(startDuty(s,c))continue;
        if(c.honors?.oath)farmWatch(s,c);
        tickCompany(s,c);
        finishDuty(s,c,x,y);
      }else tickCompany(s,c);
    }
    if (s.over) return;
  }
  for (const c of acting) {
    if (c.swing && !c.swing.resolved && c.hp > 0 && (c.owner < 0 || s.kingdoms[c.owner].alive)) resolveAttack(s, c);
    if (s.over) return;
  }
  // companies of one side standing on top of each other are eased apart, so a group reads as a group
  { const cs = s.companies, grid = new Map<number, number[]>(); // bucketed by tile, so only neighbours are compared (it was every pair, every tick)
    for (let i = 0; i < cs.length; i++) { const key = Math.floor(cs[i].x) + Math.floor(cs[i].y) * 4096; const l = grid.get(key); if (l) l.push(i); else grid.set(key, [i]); }
    const near: number[] = [];
    for (let i = 0; i < cs.length; i++) { near.length = 0; const gx = Math.floor(cs[i].x), gy = Math.floor(cs[i].y); for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const l = grid.get(gx + ox + (gy + oy) * 4096); if (l) for (const j of l) if (j > i) near.push(j); } near.sort((p, q) => p - q);
    for (const j of near) { const a = cs[i], b = cs[j]; if (a.owner !== b.owner) continue; let dx = b.x - a.x, dy = b.y - a.y; if (Math.abs(dx) > COMBAT.spacing || Math.abs(dy) > COMBAT.spacing) continue; let d = Math.hypot(dx, dy); if (d >= COMBAT.spacing) continue;
      const posted = (c: Company) => c.order.kind === 'hold' || c.order.kind === 'guard' || c.order.kind === 'recall'; if (posted(a) && posted(b) && (a.order.kind === 'recall' || b.order.kind === 'recall' || (a.order.tx === b.order.tx && a.order.ty === b.order.ty))) continue; // sharing a post on purpose
      if (d < 0.01) { dx = ((a.id * 7 + b.id) % 5) - 2 || 1; dy = ((a.id + b.id * 3) % 5) - 2; d = Math.hypot(dx, dy); } const m = COMBAT.push * DT / 2 / d;
      // Two ranks may need to cross on the way to their assigned
      // posts. Repulsion must not equal a slow company's entire stride.
      const push = (c:Company)=>c.order.kind==='move' && c.pace!==undefined
        ? Math.min(m,c.pace*DT*.22/d) : m;
      const ma=push(a),mb=push(b);
      // Ranks crossing an occupied post can make room inside that tile,
      // but must never shove a stationary company out of its chosen cover.
      const ease = (c:Company, delta:number) => {
        const x=Math.floor(c.x), y=Math.floor(c.y);
        const nx=c.x+dx*delta, ny=c.y+dy*delta;
        if(c.order.kind==='hold' && c.order.tx===x && c.order.ty===y){
          c.x=Math.max(x+.02,Math.min(x+.98,nx));
          c.y=Math.max(y+.02,Math.min(y+.98,ny));
        }else if(canStep(s,x,y,Math.floor(nx),Math.floor(ny))){
          c.x=nx; c.y=ny;
        }
      };
      ease(a,-ma); ease(b,mb);
    }
  }
  }
  if (s.tick % 5 === 0) outlaws(s);
  if (!s.multiplayer && s.tick % 5 === 1) siteHook(s);
  if (!s.multiplayer && s.tick % 5 === 3) projectHook(s);
  // keeps and towers shoot
  for (const b of s.buildings) if ((b.type === 'keep' || b.type === 'tower') && isDone(b)) {
    expireAttack(s, b);
    if (b.swing) { resolveAttack(s, b); continue; }
    let foe: Company | null = null, fd = b.type === 'keep' ? 3.3 : 3.6; for (const c of s.companies) if (Math.abs(c.x - b.x - 0.5) < fd && Math.abs(c.y - b.y - 0.5) < fd && !(c.tut && c.awaitingOrder && s.tut>=0) && hostile(s, b.owner, c.owner)) { const d = Math.hypot(c.x - b.x - 0.5, c.y - b.y - 0.5); if (d < fd && clearRay(s,wallMap(s),b.x,b.y,c.x,c.y)) {
      if(!s.multiplayer && b.owner===0 && c.owner<0 && c.order.kind==='recall' &&
          !seesTile(s,0,Math.floor(c.x),Math.floor(c.y)))continue;
      fd = d; foe = c;
    } }
    if (foe) beginAttack(s, b, foe);
  }
  tickNavy(s);
  if (s.tick % 5 === 0 && !s.multiplayer) { tickRaids(s); tickFealty(s); if (s.over) return; }
  if (s.tick % 5 === 0) {
    if (!s.multiplayer && !s.headless) { reveal(s);
      warnApproach(s);
    }
    for (const k of s.kingdoms) for (const o of s.kingdoms) if (k.id !== o.id && s.pact[k.id][o.id]) s.rel[k.id][o.id] = Math.min(100, s.rel[k.id][o.id] + 0.05); else if (k.id !== o.id && !s.war[k.id][o.id] && s.rel[k.id][o.id] < 0) s.rel[k.id][o.id] += 0.03;
  }
  if (s.time >= s.limit) {
    if (s.coop || s.teams) {
      const players = teamPrestige(s, true), rivals = teamPrestige(s, false);
      if (players === rivals) {
        const human = mulberry(s.seed ^ 0x43524f57)() < .5;
        return finishTeam(s, human, 'prestige', `won the draw after both sides earned ${players} prestige.`);
      }
      return finishTeam(s, players > rivals, 'prestige',
        `won on combined prestige, ${Math.max(players, rivals)} to ${Math.min(players, rivals)}.`);
    }
    const ranked = s.kingdoms.filter(k => k.alive).sort((a, b) => prestige(s, b) - prestige(s, a));
    let best = ranked[0];
    if (s.multiplayer) {
      const tied = ranked.filter(k => prestige(s, k) === prestige(s, best));
      if (tied.length > 1) {
        best = tied[Math.floor(mulberry(s.seed ^ 0x43524f57)() * tied.length)];
        return endReign(s, best, 'prestige', `The leaders tied on prestige. ${best.name} won the draw for the crown.`);
      }
    }
    return endReign(s, best, 'prestige', `When the chroniclers closed their books, ${best.name} was judged the greatest realm.`);
  }
  for (const k of s.kingdoms) if (k.alive && s.time >= k.ai.next &&
    (s.multiplayer ? s.coop && !k.human : !k.human || s.headless)) aiHook(s, k);
  if (s.multiplayer) return;
  // decisions for the human ruler
  if (!s.headless) {
    if (s.event && s.time > s.event.until) { const e = s.event; if (e.data?.dflt !== undefined && EVENTS[e.id]) { const msg = resolveEvent(s, e.data.dflt); toast(s, 0, `${EVENTS[e.id].title}: no answer came. ${msg}`, 'warn'); } s.event = null; } /* a site decision left unanswered: its default comes to pass */
    if (s.tick%5===0) { tickEnvoys(s); tickLandings(s); }
    if (s.saga) tickSaga(s);
    if (s.tick % 5 === 0) { ambitions(s); missionHook(s); }
    // nothing interrupts the steward: decision cards and calamities wait until the tutorial is over
    if (s.tut >= 0) { s.nextEventAt = Math.max(s.nextEventAt, s.time + 50); const hk = s.kingdoms[0]; hk.nextCalamity = Math.max(hk.nextCalamity, s.time + 150); }
    const due = s.tut < 0 && !s.event ? s.later?.find(l => l.at <= s.time) : undefined;
    if (due && offerEvent(s, due.id, due.data)) { s.later = s.later!.filter(l => l !== due); s.nextEventAt = Math.max(s.nextEventAt, s.time + 60); }
    if (!s.event && s.time >= s.nextEventAt) {
      const k = s.kingdoms[0]; const stat = s.evStat ?? (s.evStat = {}); const pool = EVENT_POOL.filter(id => (!EVENTS[id].ok || EVENTS[id].ok!(s, k)) && (stat[id]?.n ?? 0) < (CHAIN_STARTS.includes(id) ? 1 : EVENT_RULES.caps[id] ?? 99) && s.time - (stat[id]?.t ?? -1e9) >= EVENT_RULES.gap && eventTakeable(s, k, id));
      let used = s.evUsed ?? (s.evUsed = []); let ids = pool.filter(id => !used.includes(id));
      if (!ids.length) { used = s.evUsed = []; ids = pool.filter(id => id !== s.lastEvent); } // the whole pool has been seen: shuffle again
      const peers = s.kingdoms.filter(o => o.alive && o.id !== 0 && !s.war[0][o.id] && (s.met ?? []).includes(o.id)); /* envoys come from courts you have met */ if (!peers.length) ids = ids.filter(id => id !== 'wedding' && id !== 'heir');
      if (ids.length) { const ws = ids.map(id => eventWeight(id, s, k) * (EVENT_RULES.kin.some(f => f.includes(id) && f.includes(s.lastEvent)) ? EVENT_RULES.kinMul : 1)); let r = rnd(s) * ws.reduce((a, b) => a + b, 0); let pick = ids[ids.length - 1]; for (let n = 0; n < ids.length; n++) { r -= ws[n]; if (r <= 0) { pick = ids[n]; break; } }
        offerEvent(s, pick, { from: peers.length ? peers[Math.floor(rnd(s) * peers.length)].id : 0, m: 1 + k.era }); used.push(pick); s.lastEvent = pick; const st = stat[pick] ?? (stat[pick] = { n: 0, t: 0 }); st.n++; st.t = s.time; }
      s.nextEventAt = s.time + (s.time > VENTURE.from ? 95 + rnd(s) * 50 : 130 + rnd(s) * 70);
    }
  }
}
const COMPANY_SIGHT = 4;
export function reveal(s: State, target: number[] | Uint8Array = s.explored, owner = 0) {
  // Terrain is charted. Each side still needs its own lookouts.
  if (s.multiplayer && target === s.explored) {
    target.fill(1);
    return;
  }
  const obstacles=wallMap(s);
  const mark = (cx: number, cy: number, r: number) => { for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(s.h - 1, cy + r); y++) for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(s.w - 1, cx + r); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 1 && (!obstacles||clearRay(s,obstacles,cx,cy,x,y))) target[y * s.w + x] = 1; };
  lookouts(s,owner,mark);
}

// Pursuit checks one tile at a time. Share the same source radii as
// reveal(), but skip the full map allocation and stop at the first scout.
// No cross-order cache: a treaty can be ratified in the middle of a tick.
export function seesTile(s:State,owner:number,x:number,y:number){
  if(x<0||y<0||x>=s.w||y>=s.h)return false;
  const obstacles=wallMap(s);
  return lookouts(s,owner,(cx,cy,r)=>(x-cx)**2+(y-cy)**2<=r*r+1&&clearRay(s,obstacles,cx,cy,x,y));
}
function lookouts(s:State,owner:number,visit:(x:number,y:number,r:number)=>boolean|void){
  const mask = sightOwners(s, owner);
  const shares = (u: {owner: number; hp: number}) => s.multiplayer
    ? u.owner >= 0 && (mask & (1 << u.owner)) && u.hp > 0
    : u.owner === owner;
  const dim = s.decree === 'night' ? DECREE_FX.night : 0, wardens = houseOf(s, owner) === 'archive' ? HOUSE_SIG.wardens : COMPANY_SIGHT;
  for (const b of s.buildings) if ((s.multiplayer||b.type!=='wall') && shares(b) && visit(b.x, b.y, (b.type === 'tower' ? 6 : b.type === 'keep' ? 5 : 3) - (b.type === 'keep' || b.type === 'tower' ? dim : 1 * +!!dim))) return true;
  for (const v of s.ships ?? []) if (shares(v) && visit(Math.floor(v.x), Math.floor(v.y), (v.type === 'cutter' ? CUTTER_SIGHT : 3) - dim)) return true;
  for (const c of s.companies) if (shares(c) && visit(Math.floor(c.x), Math.floor(c.y), (c.type === 'militia' ? wardens : COMPANY_SIGHT) - dim)) return true;
  for (const g of s.multiplayer ? s.generals ?? [] : generals(s)) {
    if (shares(g) && g.hp > 0 && s.kingdoms[g.owner].alive && (!s.multiplayer || g.downUntil <= s.time) &&
        visit(Math.floor(g.x), Math.floor(g.y), GENERAL.sight)) return true;
  }
  return false;
}
export function endReign(s: State, k: Kingdom, type: string, why: string) {
  s.over = { winner: k.id, type, time: s.time, why };
  s.event = null;
  if (!s.multiplayer && !s.headless) missionHook(s);
  chronicle(s, why, 'end');
}
function checkVictory(s: State, completedCathedral?: number) {
  if (s.coop || s.teams) {
    const human = s.kingdoms.some(k => k.alive && firstSide(s, k));
    const rival = s.kingdoms.some(k => k.alive && !firstSide(s, k));
    if (human !== rival) finishTeam(s, human, 'conquest', 'have taken every opposing keep.');
    return;
  }
  // Keep the existing kingdom order as the tie-breaker within a single tick.
  let last: Kingdom | undefined, alive = 0;
  for (const k of s.kingdoms) if (k.alive) { last = k; alive++; }
  if (alive === 1 && last) return endReign(s, last, 'conquest', `${last.name} stands alone. Every rival keep has fallen.`);
  if (s.multiplayer) return;
  for (const k of s.kingdoms) if (k.alive) {
    if (k.id === completedCathedral) return endReign(s, k, 'cathedral', `${k.name} completed the Great Cathedral. Pilgrims and princes alike bend the knee.`);
    if (has(k, 'the_flowering')) return endReign(s, k, 'learning', `${k.name} brought about The Flowering, a golden age no sword could answer.`);
  }
}

// ---------- new game ----------
export interface GameOpts extends Charter { decree?: Decree; players?: number; coop?: boolean; teams?: boolean; layout?: Layout; pace?: 'short' | 'standard' | 'long'; seed: number; size: MapSize; difficulty: number; tutorial: boolean; headless?: boolean; personalities?: Personality[]; }
export function newGame(o: GameOpts): State {
  const { dim, rivals } = MAP_SIZES[o.size], nK = o.players ?? rivals + 1;
  const { terrain, starts } = genMap(o.seed, dim, dim, nK, o.layout, o.coop || o.teams);
  const s: State = {
    ...(o.coop ? { coop: true, multiplayer: true } : {}),
    ...(o.teams ? { teams: true, multiplayer: true } : {}),
    v: 1, layout: o.layout ?? 'classic', seed: o.seed, rng: (o.seed * 2654435761) >>> 0, tick: 0, time: 0, w: dim, h: dim, size: o.size, terrain, bAt: new Array(dim * dim).fill(0),
    buildings: [], companies: [], kingdoms: [], war: [], pact: [], rel: [], warSince: [], truce: [], explored: new Array(dim * dim).fill(0), log: [], toasts: [], toastN: 0,
    event: null, nextEventAt: o.tutorial ? 230 : 80, over: null, difficulty: o.difficulty, nextId: 1, tutorial: o.tutorial, headless: !!o.headless,
    graceUntil: [900, 540, 360][o.difficulty] + (o.tutorial ? 120 : 0), rubble: [], tut: o.tutorial ? 0 : -1, lastEvent: '', pace: PACE[o.pace ?? 'standard'].pace, limit: PACE[o.pace ?? 'standard'].limit, amb: null, ambAt: 20, ambLast: '', ambDone: 0,
  };
  const pool: Personality[] = ['warlord', 'expansionist', 'merchant'];
  const order = o.personalities ?? (() => { const p = pool.slice(); for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } if (nK === 3 && p[2] === 'warlord') { const j = rnd(s) < 0.5 ? 0 : 1; [p[2], p[j]] = [p[j], p[2]]; } /* with only two rivals, one is always a warlord */ return ['expansionist' as Personality, ...p]; })();
  const styleFor: Record<Personality, number> = { warlord: 1, expansionist: 2, merchant: 3 };
  for (let i = 0; i < nK; i++) {
    const p = order[i % order.length]; const st = i === 0 && !o.headless ? STYLES[0] : STYLES[styleFor[p]];
    const k: Kingdom = {
      id: i, name: o.headless ? `${st.name} ${i}` : st.name, ruler: st.ruler, color: i === 0 ? STYLES[0].color : st.color, personality: p, human: o.coop ? i < nK / 2 : i === 0 && !o.headless, alive: true,
      res: { food: 120, timber: 160, stone: 40, iron: 0, gold: 60 }, pop: 6, popAcc: 0, loyalty: 55, tax: 1, era: 0, techs: [], researching: null, rprog: 0,
      keepId: 0, hx: starts[i][0], hy: starts[i][1], weariness: 0, loyBuff: 0, famineUntil: 0, plagueUntil: 0, nextCalamity: 210 + rnd(s) * 80 + (o.tutorial ? 120 : 0), calamity: 'famine', calWarned: false,
      revoltT: 0, starving: false, training: [], rates: null as any, ai: { next: 3 + i, aim: '', target: -1, lastPeaceAsk: 0, demand: 0 }, edict: 'none', edictAt: 0, levied: false, stats: { built: 0, razed: 0, lost: 0, kills: 0, losses: 0 }, warn: {},
    };
    s.kingdoms.push(k);
  }
  if (o.decree && !o.players && !o.coop && !o.teams) s.decree = o.decree;
  // Each solo game draws one ruler for each temperament from the map seed, apart from every other random draw.
  if (!o.headless && !o.players && !o.coop && !o.teams && !o.personalities) {
    const roll = mulberry(o.seed ^ 0x52554c45), ids = Object.keys(RULERS), used = new Set<string>();
    for (const k of s.kingdoms) if (k.id) {
      const free = ids.filter(id => RULERS[id].p === k.personality && !used.has(id)); if (!free.length) continue;
      k.trait = free[Math.floor(roll() * free.length)]; used.add(k.trait); k.ruler = RULERS[k.trait].name; k.color = RULERS[k.trait].color;
    }
  }
  for (const k of s.kingdoms) { s.war.push(s.kingdoms.map(() => 0)); s.pact.push(s.kingdoms.map(() => 0)); s.warSince.push(s.kingdoms.map(() => 0)); s.truce.push(s.kingdoms.map(() => 0)); s.rel.push(s.kingdoms.map(o2 => o2.personality === 'warlord' || k.personality === 'warlord' ? -15 : 5)); }
  if(!o.players)inherit(s,o);
  for (const k of s.kingdoms) { const like = rulerOf(k)?.rel; if (like) { s.rel[0][k.id] += like; s.rel[k.id][0] += like; } if (s.decree === 'opengold') k.res.gold += DECREE_FX.gold; }
  for (const k of s.kingdoms) { const b = placeBuilding(s, k, 'keep', k.hx, k.hy, true)!; k.keepId = b.id; k.stats.built = 0; k.rates = computeRates(s, k); }
  genCamps(s); generals(s); reveal(s);
  chronicle(s, o.headless ? 'The chronicle begins.' : 'You raised your banner over a wooden hall and a handful of huts.', 'start');
  return s;
}
