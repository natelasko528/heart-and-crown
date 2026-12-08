// Headless-capable simulation. State is one plain serializable object; nothing here touches the DOM.
import { TACT, ABIL, VOLLEY, CHARGE, POTS, WARS, AUTO_AB, ODDS, SIEGE } from './data'; // tactics; rivals at war (round 5)
import { B, BType, U, UType, TECH, RES, ResKey, Cost, T, DT, COUNTER, CATHEDRAL_STAGES, PACE, STYLES, Personality, ADVANCE_NEEDS, ERA_NAMES, EDICTS, FORT_MUL, isFort, COMBAT, OUTLAW, ARMS, TIERS, TierDef, UPGRADE_PACE, NEED_TEXT, LEVY, SELLSWORDS, STORE, TRIBUTE, CIVIC, TRADE, TRADE_RES, FEAST, LABOUR, CATHEDRAL, CATH_GATES, CATH_STAGE_NAMES, WORKS, ROAD_PERK, CALAMITY } from './data';
import { genMap } from './mapgen';
import { FLOWER, LODGE, GOLDUSE, PRESTIGE, ALLY } from './data'; // economy round 5
import { WARCOST, STALL, BRIBE } from './data'; // round 6: war against a racer costs it

export interface Building { id: number; type: BType; owner: number; x: number; y: number; hp: number; maxHp: number; prog: number; stage: number; shot?: number /* when a keep or tower last shot (drawn as arrows) */; hurtAt?: number /* last struck */; supp?: number /* a keep or tower whose wall-walk a volley has just swept shoots half as hard until then */; dmgBy?: Record<number, number> /* damage taken from each realm since it was last whole: who gets the credit */;
  // economy, all optional so older saves load: upgrade tier (1 if absent) and upgrade progress (0..1 while upgrading); plague (time fallen sick, or -1 once recovered); a cathedral whose masons rest
  tier?: number; up?: number; upTo?: number; sick?: number; rest?: boolean; }
// Orders. move: go there, ignoring foes unless struck. amove: go there, fighting anything hostile on the way. attack: a chosen company
// (tt 'c') or outlaw lair (tt 'camp'), by id. patrol: walk between (tx,ty) and (px,py). guard: stand by a friendly building (id).
export interface Order { kind: 'hold' | 'scout' | 'raid' | 'assault' | 'recall' | 'move' | 'amove' | 'attack' | 'patrol' | 'guard'; tx: number; ty: number; k: number; id?: number; tt?: 'c' | 'camp'; px?: number; py?: number; leg?: number; }
// Outlaw lairs: bandit camps send raids at every realm; ruins hold loot guarded by brigands. They belong to no realm (owner -1).
export interface CombatEvent { t: number; k: 'flank' | 'route' | 'rally' | 'wall' | 'volley' | 'charge' | 'pots' | 'kill' | 'shock'; o: number; ty: UType; x: number; y: number }
export interface Camp { id: number; kind: 'camp' | 'ruin'; x: number; y: number; hp: number; maxHp: number; next: number; gar: number; dmgBy?: Record<number, number>; }
export interface Company { id: number; owner: number; type: UType; x: number; y: number; hp: number; maxHp: number; order: Order; path: number[]; repath: number; fight: number;
  // all optional, so older saves load: stance (0 aggressive, 1 defensive, 2 hold fire), current target, the order to resume after healing, who struck last and when, outlaw bookkeeping
  stance?: number; tgt?: number; resume?: Order; hitBy?: number; hitAt?: number; stuck?: number; camp?: number; pill?: number; tut?: boolean;
  // a group order marches at its slowest member's pace; an assault that waits for its trebuchets marks when it last waited; a probe band names who paid it
  pace?: number; form?: number; paid?: number; rest?: number /* battered, healing at a field rally before resuming its order */;
  // tactics (see the section of that name): nerve 0..100, when it broke and ran, when it was last flanked and by whom it was struck before; its ability: ready at, active until, a volley in the air, the charge that already struck
  mor?: number; route?: number; flank?: number; prevAtk?: { id: number; a: number; t: number }; ab?: number; abOn?: number; abT?: { x: number; y: number; t: number }; chgHit?: number; seen?: number; fortHit?: number /* last struck by a keep or tower */; then?: Order /* the order a charge interrupted: taken up again once its target is down */ /* rivals: since when foes have been near (their abilities wait a moment) */;
  proj?: number /* sent to a mid-game project (src/sim/projects.ts): the rulers' own orders leave it be */;
  noPath?: number; /* the tile no path was found to, lately */ abSav?: number; abFort?: number; abBrk?: number; /* round 5: what a shield wall turned aside (all harm, of it from walls), charges broken on it, for the readout when it is lowered */ }
export interface Rates { net: Record<ResKey, number>; learning: number; popCap: number; need: number; staff: number; loyTarget: number; foodCap: number; capCompanies: number; parts: Record<string, [string, number][]>; idle?: number; labour?: number; }
export interface Kingdom {
  id: number; name: string; ruler: string; color: string; personality: Personality; human: boolean; alive: boolean;
  res: Record<ResKey, number>; pop: number; popAcc: number; loyalty: number; tax: number; era: number;
  techs: string[]; researching: string | null; rprog: number; keepId: number; hx: number; hy: number;
  weariness: number; loyBuff: number; famineUntil: number; plagueUntil: number; nextCalamity: number; calamity: string; calWarned: boolean;
  revoltT: number; starving: boolean; training: { type: UType; t: number }[]; rates: Rates;
  autoAb?: boolean; // round 5: the human's companies use their abilities on their own (undefined = on; round 6: on for every difficulty)
  ai: { next: number; aim: string; target: number; lastPeaceAsk: number; demand: number; paid?: number; fallUntil?: number; campAt?: number; push?: number /* when its final push was declared */; muster?: { x: number; y: number; t: number; k: number; go?: number };
    // diplomacy memory, all optional so older saves load: when the last tribute was paid; a marriage with the human house;
    // a league forming against a leader (who, since when); envoys sent to each realm and the war situation they saw; peace sold
    paidAt?: number; wed?: number; wary?: { k: number; at: number }; askAt?: Record<number, number>; askKey?: Record<number, string>; askN?: Record<number, number>; askWar?: Record<number, number>; sold?: number;
    gifts?: number[]; stalled?: number; stallAt?: number; sabAt?: number; bribedAt?: number /* round 6: when its garrison was last bribed */;
    // round 5: when the human last refused this ruler's tribute; a deal it has announced it will break (whom, when it marches, which deal; done once it has);
    // the first wave of a war forced by the clock on King marches smaller
    refused?: number; oath?: { k: number; at: number; what: string; asked?: number; warned?: number; done?: number }; firstWave?: number; warOn?: number };
  alarm?: { x: number; y: number; t: number }; rally?: { x: number; y: number };
  edict: string; edictAt: number; levied: boolean;
  stats: { built: number; razed: number; lost: number; kills: number; losses: number; keeps?: number; cathBest?: number /* highest cathedral stage ever finished, even if razed since */; ups?: number; trades?: number; feasts?: number; proj?: number };
  warn: Record<string, number>;
  arms?: Record<string, number>; waveAt?: number; waveWarn?: number; waveWarnT?: number; waveN?: number; // armoury tiers bought (see ARMS in data.ts); a rival's next wave against the human realm
  // the late-game economy (all optional, so older saves load): market price pressure per good (lots, + bought / − sold); when the last feast was held;
  // the road this ruler has committed to (its perk) and the loyalty lost by changing it; The Flowering's works (−1 reached, 0/1 the choice made);
  // what the cathedral's masons are short of; the food a winter warning asked for; plague deaths owed
  mkt?: Partial<Record<ResKey, number>>; feastAt?: number; tributary?: number; sellAbove?: number; civic?: Record<string, number>; ruins?: { type: BType; x: number; y: number }[]; plagues?: number; levyAt?: number; swordsAt?: number; road?: string; unrest?: number; works?: number[]; lodge?: number /* stone the masons hold back for the cathedral */; goldGross?: number; buys?: Record<string, number[]> /* times of recent road purchases (fund scholars, buy stone) */; cathShort?: string; full?: ResKey[] /* goods going to waste right now (the chips show FULL) */; cathPace?: number; raided?: number /* round 6: enemy companies on this realm's land (WARCOST) */; calFood?: number; plagueAcc?: number;
  rq?: string[]; idleAt?: number; autoStudy?: string; // studies queued after the current one; since when the scholars have been idle; a study the scholars took up on their own
}
/** A road's mid-game project on the map (src/sim/projects.ts): a lost manuscript to recover, the marble hill or a border hold to take and keep. owner: who has it (-1 none); cap/capBy: a capture under way. */
export interface Project { id: number; kind: 'manuscript' | 'marble' | 'hold'; x: number; y: number; name: string; owner: number; cap?: number; capBy?: number; cont?: number; seen?: number; warnAt?: number; }
export interface GameEvent { id: string; until: number; data: any; }
export interface State {
  v: number; seed: number; rng: number; tick: number; time: number; w: number; h: number; size: string;
  terrain: number[]; bAt: number[]; buildings: Building[]; companies: Company[]; kingdoms: Kingdom[];
  war: number[][]; pact: number[][]; rel: number[][]; warSince: number[][]; truce: number[][]; peaceAt?: number; // round 6: when the last peace envoy came to the human
  explored: number[]; log: { t: number; text: string; kind: string }[];
  toasts: { n: number; t: number; text: string; kind: string; x?: number; y?: number; pic?: string; title?: string }[]; toastN: number;
  event: GameEvent | null; nextEventAt: number;
  over: null | { winner: number; type: string; time: number; why: string };
  difficulty: number; nextId: number; tutorial: boolean; headless: boolean; graceUntil: number;
  rubble: { x: number; y: number; t: number }[]; tut: number; lastEvent: string; pace: number; limit: number; amb: { id: string; target: number; until?: number } | null; ambAt: number; evUsed?: string[]; ambLast: string; ambDone: number;
  camps?: Camp[]; campAt?: number; proj?: Project[]; projAt?: number; // the roads' mid-game projects (optional: older saves load)
  cev?: CombatEvent[]; // recent tactical events for the HUD (human games only): flanks, routs, abilities, losses
  bounty?: { camp: number; until: number; gold: number } | null; bountyAt?: number; probeAt?: number; // things to fight without a war (human realm only)
  // diplomacy and exploration (optional, so older saves load): rival courts the human has met; why each rival feels as it does
  // about the human ([reason, change, time]); places worth finding in the fog; leagues bought off; Squire's guaranteed pressure
  met?: number[]; relLog?: Record<number, [string, number, number][]>; sites?: Site[]; coalPaid?: number; leagueAt?: number; allyAt?: Record<number, number> /* when the human was last asked to join an alliance against each leader */;
  eta?: Record<string, [number, number]>; // smoothed time-to-victory per realm and road: [average seconds, typical error]
  sq?: { trib?: number; raid?: number; cath?: number; plan?: { k: number; at: number; b: number } };
  warOnHuman?: number; // round 5: when a rival first declared war on the human realm (King's war clock, WARS.warBy)
}
/** Things in the fog worth the trip: a free village (trade, recruit or sack), an abandoned abbey (its books finish a study),
 *  a shrine with a relic (loyalty and gold), a cache (stone, iron, timber or gold). Claimed by walking a company onto it. */
export interface Site { id: number; sk: 'village' | 'abbey' | 'shrine' | 'cache'; x: number; y: number; name: string; res?: ResKey; amt?: number; friend?: number; seen?: number; asked?: number; next?: number; }

// ---------- utilities ----------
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
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export function toast(s: State, k: number, text: string, kind = 'info', x?: number, y?: number, pic?: string, title?: string) {
  if (s.headless || k !== 0) return;
  s.toasts.push({ n: ++s.toastN, t: s.time, text, kind, x, y, pic, title }); if (s.toasts.length > 40) s.toasts.shift();
}
export function chronicle(s: State, text: string, kind = 'note') { s.log.push({ t: s.time, text, kind }); if (s.log.length > 400) s.log.splice(1, 1); }
function throttled(s: State, k: Kingdom, key: string, gap: number) { if ((k.warn[key] ?? -1e9) + gap > s.time) return false; k.warn[key] = s.time; return true; }
export const countOf = (s: State, k: number, type: BType, doneOnly = false) => { let n = 0; for (const b of s.buildings) if (b.owner === k && b.type === type && (!doneOnly || isDone(b))) n++; return n; };
export const canAfford = (k: Kingdom, c: Cost) => RES.every(r => k.res[r] >= (c[r] ?? 0) - 1e-6);
const pay = (k: Kingdom, c: Cost) => { for (const r of RES) k.res[r] -= c[r] ?? 0; };
export const unlockedB = (k: Kingdom, t: BType) => k.era >= B[t].era && (!B[t].tech || has(k, B[t].tech!));
export const unlockedU = (k: Kingdom, t: UType) => !U[t].tech || has(k, U[t].tech!);
export function costOfB(s: State, k: Kingdom, type: BType): Cost {
  const n = countOf(s, k.id, type); let mul = type === 'cathedral' ? s.pace : type === 'wall' ? 1 + 0.03 * n : 1 + 0.15 * n;
  if (type === 'university' && k.road === 'learning') mul *= ROAD_PERK.book.uni; // the Road of the Book
  const base = type === 'cathedral' && !econCfg.legacy ? CATHEDRAL.site : B[type].cost; // the cathedral's placement is only its site fee: the stages are paid as the masons work
  const c: Cost = {}; for (const r of RES) if (base[r]) c[r] = Math.round(base[r]! * mul / 5) * 5; return c;
}
export function costOfU(k: Kingdom, type: UType): Cost {
  const c: Cost = {}; const mul = (has(k, 'levy_law') ? 0.75 : 1) * (k.road === 'conquest' ? ROAD_PERK.sword.unit : 1); // the Road of the Sword
  for (const r of RES) if (U[type].cost[r]) c[r] = Math.round(U[type].cost[r]! * mul / 5) * 5; return c;
}
export const techCost = (s: State, id: string) => Math.round(TECH[id].cost * (TECH[id].era === 0 ? 1 : s.pace) / 5) * 5;
export const atkMul = (k: Kingdom) => (has(k, 'crusading_zeal') ? 1.2 : 1) * (k.edict === 'war' ? 1.2 : k.edict === 'scholars' ? 0.8 : 1);
export function setEdict(s: State, k: Kingdom, id: string) { if (!EDICTS[id] || id === k.edict || s.time < k.edictAt) return false; k.edict = id; k.edictAt = s.time + 120; k.rates = computeRates(s, k); return true; }
export const strength = (s: State, k: number) => { let v = 0; for (const c of s.companies) if (c.owner === k) v += c.hp * U[c.type].atk / 100 + (c.type === 'siege' ? 4 : 0); return v; };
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
  return U[c.type].atk * (c.tut ? OUTLAW.tutorial.atk / U[c.type].atk : 1) * COUNTER[c.type][foe.type] * vigor(c) * (k ? atkMul(k) * armsAtk(k, c.type) : 1) * drill * armsMail(fk) * COMBAT.dmg * (onHillRanged(s, c) ? TACT.hillDmg : 1);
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
/** A forecast of an assault on a realm's keep by these companies, before they are sent (round 6, calibrated on the real storms of scripts/siege.ts).
 *  Trebuchets outrange keeps and towers, so a storm is two contests: the escort against everyone who defends the keep (its garrison, the companies
 *  that would come home in time, the levy, what it can still train) under the fire of its keep and towers; and the engines' time to break it against
 *  the time the escort holds. ratio >= 1.5 likely, 0.85-1.5 close, under 0.85 likely to fail.
 *  more: trebuchets that would make it likely, only as many as the army limit leaves room for; towers: towers near the keep; back: companies coming home;
 *  plan: the steps (in order) that would make it at least close, each of them possible for this realm now, and the ratio after them. */
export interface Odds { ratio: number; more: number; towers: number; back: number; share: number; plan: { step: string; ratio: number }[] }
export function assaultOdds(s: State, cs: Company[], tkId: number, what?: { towers?: number; works?: number; garrison?: number; engines?: number; escort?: number }): Odds {
  const tk = s.kingdoms[tkId], kb = tk ? getB(s, tk.keepId) : undefined; if (!kb || !cs.length) return { ratio: 0, more: 0, towers: 0, back: 0, share: 0, plan: [] };
  const k = cs[0].owner >= 0 ? s.kingdoms[cs[0].owner] : null, am = k ? atkMul(k) : 1, era = k && k.era >= 3 ? 1.25 : 1;
  const works = k ? 1 + 0.15 * Math.min(2, projOf(s, k.id, 'hold')) + SIEGE.works * (what?.works ?? k.civic?.siege ?? 0) : 1;
  const engine = U.siege.bld * am * era * works * 1.08; // fire pots part of the time
  const at = { x: kb.x + 0.5, y: kb.y + 0.5, r: 4.6 };
  const towerList = s.buildings.filter(b => b.owner === tkId && b.type === 'tower' && isDone(b) && Math.hypot(b.x + 0.5 - at.x, b.y + 0.5 - at.y) < 4.6);
  const towers = towerList.length, tw = what?.towers ?? towers, kk = tk;
  const fire = ((kb ? 6 : 0) + 4 * tw) * fireMul(kk) * armsMail(k) * ODDS.fireShare; // the escort fights the sally partly under the walls
  let hit = 0, nE = 0; const esc: Company[] = [];
  for (const c of cs) if (c.type === 'siege') { nE++; hit += engine * vigor(c); } else esc.push(c);
  if (what?.engines) { nE += what.engines; hit += engine * what.engines; }
  if (what?.escort) for (let i = 0; i < what.escort; i++) esc.push({ ...esc[i % Math.max(1, esc.length)] ?? { owner: k?.id ?? 0, type: 'militia', hp: U.militia.hp, maxHp: U.militia.hp } as Company });
  // the defenders: at home, coming home in time (round 5), the levy at 60%, and companies it can still raise while the keep stands
  const def: Company[] = []; const ghost = (type: UType, f = 1): Company => ({ owner: tkId, type, x: at.x, y: at.y, hp: U[type].hp * f, maxHp: U[type].hp } as Company);
  const breakT = kb.hp / Math.max(0.1, hit); let back = 0;
  { const meT = cs.reduce((m, c) => Math.max(m, Math.hypot(c.x - at.x, c.y - at.y) / U[c.type].speed), 0); let home = 0;
    for (const c of s.companies) { if (c.owner !== tkId || c.type === 'siege') continue; const d = Math.hypot(c.x - at.x, c.y - at.y);
      if (d < 7) { home++; if (what?.garrison === undefined || home <= what.garrison) def.push(c); continue; }
      const eta = d / U[c.type].speed - meT; // it starts home when the attackers are sighted; they must march too
      const share = Math.max(0, Math.min(1, (breakT - Math.max(0, eta)) / breakT)) * (c.order.kind === 'recall' || d < ODDS.backReach ? 1 : ODDS.backAway); if (share < 0.15) continue; back++; def.push({ ...c, hp: c.hp * share }); } }
  if (!tk.levied && kb.hp > kb.maxHp * 0.6) { const lv = tk.human ? [3, 3, 2][s.difficulty] : LEVY.companies; for (let i = 0; i < lv; i++) def.push(ghost('militia')); }
  const room = Math.max(0, Math.min(ODDS.train, (tk.rates?.capCompanies ?? 0) - companiesOf(s, tkId).length - tk.training.length)); for (let i = 0; i < room + tk.training.length && i < ODDS.train; i++) def.push(ghost('militia', 0.8));
  const fight = weigh(s, esc, def, 0, fire); const share = esc.length ? fight.share : 0;
  // how long the escort holds the field (longer the more it outweighs the defence), against the time the engines need
  const holdT = ODDS.hold * Math.min(ODDS.holdMax, Math.pow(share / Math.max(0.05, 1 - share), ODDS.pow));
  const ratio = nE ? holdT / Math.max(1, breakT) : 0;
  let more = 0; const free = k ? Math.max(0, (k.rates?.capCompanies ?? 14) - companiesOf(s, k.id).length - k.training.length) : 99;
  if (ratio < 1.5 && !what) { for (let m = 1; m <= free; m++) if (assaultOdds(s, cs, tkId, { engines: m }).ratio >= 1.5) { more = m; break; } }
  // a plan the player can carry out: break the towers (engines outrange them), Siege works on the Sword road, more engines or escort while the limit allows
  const plan: { step: string; ratio: number }[] = [];
  if (ratio < 1.5 && !what && k) { const w: { towers?: number; works?: number; garrison?: number; engines?: number; escort?: number } = {}; let r = ratio;
    const tryStep = (step: string, mod: () => void) => { if (r >= 1.5) return; const keep = { ...w }; mod(); const r2 = assaultOdds(s, cs, tkId, w).ratio; if (r2 > r * 1.08) { plan.push({ step, ratio: r2 }); r = r2; } else Object.assign(w, keep); };
    if (towers) tryStep(`break the ${towers > 1 ? `${towers} towers` : 'tower'} first (your trebuchets outrange them)`, () => { w.towers = 0; });
    const wk = k.civic?.siege ?? 0; if (k.road === 'conquest' && wk < CIVIC.siege.max) tryStep(`build Siege works at your keep${wk ? ' again' : ''} (+${Math.round(SIEGE.works * 100)}% against keeps each)`, () => { w.works = CIVIC.siege.max; });
    let used = 0; for (let m = 1; m <= free && r < 1.5; m++) { const e = Math.min(m, Math.max(0, 5 - nE)); w.engines = e; w.escort = m - e; const r2 = assaultOdds(s, cs, tkId, w).ratio; if (r2 >= 1.5 || m === free) { if (r2 > r * 1.08) { plan.push({ step: `bring ${[e ? `${e} more trebuchet${e > 1 ? 's' : ''}` : '', m - e ? `${m - e} more compan${m - e > 1 ? 'ies' : 'y'}` : ''].filter(Boolean).join(' and ')}`, ratio: r2 }); r = r2; used = m; } else { w.engines = 0; w.escort = 0; } break; } }
    const homeN = def.filter(c => c.id !== undefined && Math.hypot(c.x - at.x, c.y - at.y) < 7).length; if (homeN >= 3) tryStep(`draw out and beat the ${homeN} companies at their keep first (raid a farm nearby)`, () => { w.garrison = 0; });
    if (!used && r < 1.5 && k.road !== 'conquest' && free === 0 && (k.rates?.capCompanies ?? 0) < 14 + ROAD_PERK.sword.maxExtra) plan.push({ step: 'take the Road of the Sword: its barracks field more companies', ratio: r }); }
  return { ratio, more, towers, back, share, plan };
}
const fireMul = (k: Kingdom) => (has(k, 'fortification') ? 1.25 : 1) * (has(k, 'gunnery') ? 1.3 : 1) * (1 + ARMS.walls.per * armsTier(k, 'walls')) * COMBAT.fire;
export const companiesOf = (s: State, k: number) => s.companies.filter(c => c.owner === k);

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

export function territory(s: State, k: number, x: number, y: number) {
  let own = false;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const b = bAtXY(s, x + dx, y + dy); if (!b) continue; if (b.owner === k) own = true; else return false; }
  return own;
}
export function canPlace(s: State, k: Kingdom, type: BType, x: number, y: number): string {
  if (x < 0 || y < 0 || x >= s.w || y >= s.h) return 'Off the map';
  const i = y * s.w + x; const t = s.terrain[i];
  if (k.human && !s.headless && !s.explored[i]) return 'Unexplored';
  if (s.bAt[i]) return 'Occupied';
  if (s.camps && s.camps.some(c => c.x === x && c.y === y)) return 'Outlaws hold this ground';
  if (s.sites && s.sites.some(c => c.x === x && c.y === y)) return 'Something of note stands here: send a company to it';
  if (s.sites && s.sites.some(c => c.sk === 'village' && Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) <= 1)) return 'The village\'s own fields: leave them be';
  if (B[type].on === 'hill') { if (t !== T.HILL) return 'Needs a hill'; } else if (t !== T.GRASS && t !== T.FERTILE) return t === T.FOREST ? 'Forest in the way' : t === T.HILL ? 'Too rocky' : 'Water';
  if (!territory(s, k.id, x, y)) return 'Outside your lands';
  if (type === 'lumber' && yieldAt(s, k.id, type, x, y).v <= 0) return 'No forest beside it';
  if (B[type].unique && countOf(s, k.id, type)) return 'Only one allowed';
  // a cathedral needs open ground: it cannot shelter under the keep's archers, so it has to be defended in the field
  if (type === 'cathedral' && Math.max(Math.abs(x - k.hx), Math.abs(y - k.hy)) < 4) return 'Too close to the keep; a cathedral needs open ground four tiles away';
  return '';
}
export function placeBuilding(s: State, k: Kingdom, type: BType, x: number, y: number, free = false): Building | null {
  if (!free) { if (!unlockedB(k, type) || canPlace(s, k, type, x, y)) return null; const c = costOfB(s, k, type); if (!canAfford(k, c)) return null; pay(k, c); }
  const hpMul = (type === 'keep' || type === 'wall' || type === 'tower') && has(k, 'fortification') ? 1.6 : 1;
  const b: Building = { id: s.nextId++, type, owner: k.id, x, y, hp: B[type].hp * hpMul, maxHp: B[type].hp * hpMul, prog: free ? 1 : 0, stage: 0 };
  s.buildings.push(b); s.bAt[y * s.w + x] = b.id; cache.delete(s); k.stats.built++;
  if (type === 'cathedral') { chronicle(s, `${k.name} laid the first stone of a Great Cathedral.`, 'wonder'); if (!k.human) toast(s, 0, `${k.name} has begun a Great Cathedral!`, 'warn', x, y); }
  return b;
}
export function demolish(s: State, b: Building) { if (b.type !== 'keep') removeBuilding(s, b, true); }
function removeBuilding(s: State, b: Building, own = false) {
  const i = s.buildings.indexOf(b); if (i < 0) return;
  if (!own && b.type !== 'keep' && b.type !== 'cathedral' && b.type !== 'wall' && isDone(b)) { const k = s.kingdoms[b.owner]; if (k && k.alive) { const r = (k.ruins ??= []); r.push({ type: b.type, x: b.x, y: b.y }); if (r.length > 40) r.shift(); } } /* burned, not pulled down: it can be rebuilt in one go */ s.buildings.splice(i, 1); s.bAt[b.y * s.w + b.x] = 0; cache.delete(s);
  s.rubble.push({ x: b.x, y: b.y, t: s.time }); if (s.rubble.length > 30) s.rubble.shift();
}

// ---------- the late-game economy: building upgrades, the market exchange, feasts, the cathedral's stages, The Flowering's works, road perks ----------
const tierOf = (b: { tier?: number }) => b.tier ?? 1;
/** The tier a building stands at (undefined for buildings that have no tiers). */
export const tierDef = (b: { type: BType; tier?: number }): TierDef | undefined => TIERS[b.type]?.[tierOf(b) - 1];
const workersOf = (b: Building) => tierDef(b)?.workers ?? B[b.type].workers;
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
  const opts = [1, 2].map(i => { const def = ts[i], cost: Cost = {}; for (const r of RES) if (def.cost[r]) cost[r] = Math.round(def.cost[r]! * m / 5) * 5; const afford = canAfford(k, cost);
    const why = base || (k.era < def.era ? `Needs the ${ERA_NAMES[def.era]}.` : !needMet(s, k, b, def.need) ? `Needs ${NEED_TEXT[def.need!] ?? def.need}.` : '');
    return { tier: i + 1, def, cost, why, afford, ok: !why && afford }; });
  return { tier, cur, opts, why: base, busy, ok: opts.some(o => o.ok) };
}
export const canUpgradeNow = (s: State, k: Kingdom, b: Building) => b.owner === k.id && !!TIERS[b.type] && tierOf(b) === 1 && upgradeInfo(s, k, b).ok;
/** Pay for a specialisation (to = 2 or 3); the builders (and idle labourers) finish it while the building goes on working. '' when begun. */
export function startUpgrade(s: State, k: Kingdom, b: Building, to = 2): string {
  const u = upgradeInfo(s, k, b), o = u.opts.find(x => x.tier === to); if (!o) return u.why || 'It cannot be upgraded.'; if (o.why) return o.why; if (!o.afford) return 'Not enough resources.';
  pay(k, o.cost); b.up = 0; b.upTo = to; k.stats.ups = (k.stats.ups ?? 0) + 1; return '';
}
/** The same specialisation for every building of this kind that can take it and that you can pay for, cheapest first. Returns how many were begun. */
export function upgradeAll(s: State, k: Kingdom, type: BType, to: number): number { let n = 0; for (const b of s.buildings) if (b.owner === k.id && b.type === type && !startUpgrade(s, k, b, to)) n++; return n; }
/** How many buildings of this kind could take this specialisation now (ignoring price), and what all of them would cost. */
export function upgradeAllInfo(s: State, k: Kingdom, type: BType, to: number): { n: number; cost: Cost } { const cost: Cost = {}; let n = 0;
  for (const b of s.buildings) if (b.owner === k.id && b.type === type) { const o = upgradeInfo(s, k, b).opts.find(x => x.tier === to); if (!o || o.why) continue; n++; for (const r of RES) if (o.cost[r]) cost[r] = (cost[r] ?? 0) + o.cost[r]!; } return { n, cost }; }
function finishUpgrade(s: State, b: Building) {
  const k = s.kingdoms[b.owner], was = tierDef(b), y = B[b.type].out ? yieldAt(s, b.owner, b.type, b.x, b.y).v : 0; b.tier = b.upTo ?? tierOf(b) + 1; b.up = undefined; b.upTo = undefined; const now = tierDef(b)!;
  k.rates = computeRates(s, k); const d = B[b.type];
  toast(s, b.owner, `Your ${d.name} is now a ${now.name}${now.desc ? `: ${now.desc}` : ''}.${now.workers > (was?.workers ?? 0) ? ' It needs one more worker.' : ''}`, 'good', b.x, b.y); void y;
}

// ---- storage, great works and rebuilding: sinks for the late game
/** Timber, stone and iron each stop at this: more with every age and every granary. */
export function storeCap(s: State, k: Kingdom): number { return STORE.base[Math.min(3, k.era)] + STORE.perGranary * countOf(s, k.id, 'granary', true); }
export const SELL_STEPS = [0, 300, 600, 1000]; // standing order: sell anything above this (0 = off)
const RISES = new Set(['monument', 'bell', 'wing', 'siege']);
export function civicCost(s: State, k: Kingdom, id: string): Cost { const d = CIVIC[id], n = k.civic?.[id] ?? 0, m = UPGRADE_PACE(s.pace) * (RISES.has(id) ? Math.pow(1.35, n) : 1), c: Cost = {}; for (const r of RES) if (d.cost[r]) c[r] = Math.round(d.cost[r]! * m / 5) * 5; return c; }
/** '' if this great work can be raised now. */
export function civicWhy(s: State, k: Kingdom, id: string): string {
  const d = CIVIC[id], n = k.civic?.[id] ?? 0, road = k.road ?? (k.human ? '' : k.ai.aim); if (n >= d.max) return 'Done, as many as there can be.';
  if (d.road && d.road !== '*' && d.road !== road) return 'For another road.'; if (k.era < 1) return 'Needs the Feudal Age.';
  if (id === 'festival' && (k.warn.festival ?? -1e9) + 180 > s.time) return `Again in ${Math.ceil((k.warn.festival ?? 0) + 180 - s.time)}s.`;
  if (id === 'garrison') { const p = guardTarget(s, k); if (!p) return road === 'learning' ? 'Manuscripts are carried home, not held.' : 'Your road\'s prize has not appeared yet.'; }
  return canAfford(k, civicCost(s, k, id)) ? '' : 'Not enough resources.';
}
function guardTarget(s: State, k: Kingdom): Project | undefined { const road = k.road ?? (k.human ? '' : k.ai.aim), kind = road === 'cathedral' ? 'marble' : road === 'conquest' ? 'hold' : ''; const ps = (s.proj ?? []).filter(p => p.kind === kind); return ps.sort((a, b) => (a.owner === k.id ? 0 : 1) - (b.owner === k.id ? 0 : 1) || Math.hypot(a.x - k.hx, a.y - k.hy) - Math.hypot(b.x - k.hx, b.y - k.hy))[0]; }
export function buildCivic(s: State, k: Kingdom, id: string): string {
  const why = civicWhy(s, k, id); if (why) return why; pay(k, civicCost(s, k, id)); (k.civic ??= {})[id] = (k.civic[id] ?? 0) + 1; k.stats.ups = (k.stats.ups ?? 0) + 1;
  if (id === 'festival') { k.loyBuff += 14; k.warn.festival = s.time; k.civic.festival = 0; }
  if (id === 'garrison') { k.civic.garrison = 0; const p = guardTarget(s, k)!; const c = spawnCompany(s, k, 'militia'); c.stance = 1; c.proj = p.id; orderCompany(s, c, { kind: 'hold', tx: p.x, ty: p.y + 1, k: -1 }); c.proj = p.id; return `Hired guards march for ${p.name}. They hold it for you while they live.`; }
  k.rates = computeRates(s, k); return `${CIVIC[id].name}: done. ${CIVIC[id].desc}.`;
}
/** Buildings burned by raiders, rioters or war that can be raised again where they stood, and what that costs now. */
export function ruinsInfo(s: State, k: Kingdom): { list: { type: BType; x: number; y: number }[]; cost: Cost } {
  const list = (k.ruins ?? []).filter(r => !s.bAt[r.y * s.w + r.x] && !canPlace(s, k, r.type, r.x, r.y)); const cost: Cost = {}; const n: Record<string, number> = {};
  for (const r of list) { const c = B[r.type].cost, m = 1 + 0.15 * (countOf(s, k.id, r.type) + (n[r.type] ?? 0)); n[r.type] = (n[r.type] ?? 0) + 1; for (const x of RES) if (c[x]) cost[x] = (cost[x] ?? 0) + Math.round(c[x]! * m / 5) * 5; }
  return { list, cost };
}
/** Rebuild every ruin you can pay for, in the order they fell; the rest stay on the list. Returns how many were begun. */
export function rebuildRuins(s: State, k: Kingdom): number { let n = 0; const left: { type: BType; x: number; y: number }[] = []; for (const r of k.ruins ?? []) { if (s.bAt[r.y * s.w + r.x] || canPlace(s, k, r.type, r.x, r.y)) continue; if (placeBuilding(s, k, r.type, r.x, r.y)) n++; else left.push(r); } k.ruins = left; return n; }

// ---- the market exchange
const marketsOf = (s: State, k: Kingdom) => countOf(s, k.id, 'market', true);
export const tradeLot = (k: Kingdom) => Math.round(TRADE.lot * (1 + 0.5 * Math.max(0, k.era - 1)));
/** One lot of a good: what it fetches (sell) or costs (buy) in gold right now. Prices sag as you sell and climb as you buy, and recover with time. */
export function tradeQuote(s: State, k: Kingdom, r: ResKey, buy: boolean): { lot: number; gold: number; mul: number } {
  const lot = tradeLot(k), p = k.mkt?.[r] ?? 0, mul = p < 0 ? Math.pow(TRADE.drop, -p) : Math.pow(TRADE.rise, p);
  const charter = has(k, 'merchant_charter'), more = 1 + 0.05 * Math.min(3, Math.max(0, marketsOf(s, k) - 1)), xch = s.buildings.some(b => b.owner === k.id && b.type === 'market' && tierDef(b)?.extra?.trade) ? 0.1 : 0; // an Exchange betters every trade
  const base = (TRADE.price[r] ?? 0) * lot * mul;
  return { lot, mul, gold: Math.max(1, Math.round(buy ? base * TRADE.spread * (charter ? 0.9 : 1) * (1 - xch) : base * more * (charter ? 1.1 : 1) * (1 + xch))) };
}
/** Sell or buy one lot at your market. '' when done, otherwise why not. */
export function trade(s: State, k: Kingdom, r: ResKey, buy: boolean): string {
  if (!TRADE.price[r]) return 'That is not traded.'; if (!marketsOf(s, k)) return 'You need a finished market to trade.';
  const q = tradeQuote(s, k, r, buy);
  if (buy) { if (k.res.gold < q.gold) return `A lot of ${q.lot} ${r} costs ${q.gold} gold.`; if (r === 'food' && k.res.food + q.lot > k.rates.foodCap) return 'The larder has no room for it.'; if (r !== 'food' && k.res[r] + q.lot > storeCap(s, k)) return 'Your yards have no room for it.'; k.res.gold -= q.gold; k.res[r] += q.lot; }
  else { if (k.res[r] < q.lot) return `You need ${q.lot} ${r} to sell a lot.`; k.res[r] -= q.lot; k.res.gold += q.gold; }
  (k.mkt ??= {})[r] = (k.mkt[r] ?? 0) + (buy ? 1 : -1); k.stats.trades = (k.stats.trades ?? 0) + 1; return '';
}
// ---- feasts: a full larder becomes loyalty
export function canFeast(s: State, k: Kingdom): string { const w = (k.feastAt ?? -1e9) + FEAST.gap - s.time; if (w > 0) return `The people are still full from the last feast. Again in ${Math.ceil(w)}s.`; if (k.res.food < FEAST.food) return `A feast needs ${FEAST.food} food.`; return ''; }
export function holdFeast(s: State, k: Kingdom): string { const why = canFeast(s, k); if (why) return why; k.res.food -= FEAST.food; k.loyBuff += FEAST.loy; k.feastAt = s.time; k.stats.feasts = (k.stats.feasts ?? 0) + 1; if (k.human) chronicle(s, 'You held a feast for the whole realm.', 'note'); return ''; }

// ---- the Great Cathedral: a site fee, then five stages that the masons build from your stores as the stone and gold arrive
export const cathedralOf = (s: State, k: Kingdom) => s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
export const MASON_KEEP: Cost = { gold: 40 }; // the masons leave this much in the strongroom for wages and patrons
/** What the masons leave in the stores: wages, and for the player a purse for a tribute (a demand on the table, or the usual size of one), so building never leaves the realm defenceless. */
// ---- tribute: the warlord's price (it stops climbing after TRIBUTE.capPaid payments), the purse the masons keep for it, and the tributary who pays by the minute
export function tributeDemand(s: State, k: Kingdom, o: Kingdom): number { const paid = Math.min(TRIBUTE.capPaid, k.ai.paid ?? 0); return Math.round(Math.max(60 + k.era * 40, 0.25 * o.res.gold) * (1 + 0.6 * paid) / 5) * 5; }
/** The largest price a warlike rival could name the player next (0 if none would). */
export function nextTribute(s: State): number { const h = s.kingdoms[0]; let m = 0; for (const k of s.kingdoms) if (k.alive && k.id && (k.personality === 'warlord' || k.ai.aim === 'conquest') && h.tributary !== k.id && !s.pact[k.id][0]) m = Math.max(m, tributeDemand(s, k, h)); return m; }
export const tributaryRate = (k: Kingdom) => Math.max((TRIBUTE.tributary.gold + TRIBUTE.tributary.perEra * k.era) / 60, TRIBUTE.tributary.share * (k.goldGross ?? 0)); // a fixed sum, or a share of the gold coming in, whichever is more
/** How much walls and towers around the keep count against a warlord weighing whether to threaten you. */
export function deterrence(s: State, k: Kingdom): number { let t = 0, w = 0; for (const b of s.buildings) if (b.owner === k.id && isDone(b) && Math.max(Math.abs(b.x - k.hx), Math.abs(b.y - k.hy)) <= 5) { if (b.type === 'tower') t++; else if (b.type === 'wall') w++; } return t * TRIBUTE.tower + Math.min(TRIBUTE.wallMax, w) * TRIBUTE.wall; }
/** The deal that keeps ruler k from marching on o, in words ('' = none): a truce running, a trade pact, a tributary paying k, a marriage in
 *  good standing, or tribute paid to k and not refused since (the human only for the last three). */
export function dealWith(s: State, k: Kingdom, o: Kingdom): string {
  if (o.human && o.tributary === k.id) return 'tributary deal'; if (s.time < s.truce[k.id][o.id]) return 'truce'; if (s.pact[k.id][o.id]) return 'trade pact';
  if (o.human && k.ai.wed && s.rel[k.id][o.id] >= 0) return 'marriage'; if (o.human && (k.ai.paid ?? 0) > 0 && !((k.ai.refused ?? -1) > (k.ai.paidAt ?? 0))) return 'tribute you paid'; return '';
}
/** A friendly court that would take the field against k for the human (relations >= WARS.push.allyRel, or a pact or marriage), or undefined. */
export function allyAgainst(s: State, k: Kingdom): Kingdom | undefined { return s.kingdoms.filter(o => o.alive && !o.human && o.id !== k.id && !s.war[o.id][0] && !s.war[o.id][k.id] && (s.rel[o.id][0] >= WARS.push.allyRel || s.pact[o.id][0] || (o.ai.wed && s.rel[o.id][0] >= 0))).sort((a, b) => s.rel[b.id][0] - s.rel[a.id][0])[0]; }
/** The price of renewing a deal a ruler has said it will break. */
export const renewPrice = (s: State, k: Kingdom) => Math.round(tributeDemand(s, k, s.kingdoms[0]) * WARS.push.renewMul / 5) * 5;
export function masonKeep(s: State, k: Kingdom, r: ResKey): number {
  if (r !== 'gold') return MASON_KEEP[r] ?? 0; let g = MASON_KEEP.gold ?? 0;
  if (k.human && !s.headless) { g += nextTribute(s); if (s.event?.id === 'tribute') g = Math.max(g, (s.event.data?.amount ?? 0) + 10); } // a purse for the next warlord's price, as he will name it
  return g;
}
/** One stage's bill, drawn by the masons as they work (the Road of the Spire pays 15% less). */
export function stageBill(s: State, k: Kingdom): Cost { const m = s.pace * (k.road === 'cathedral' ? ROAD_PERK.spire.stage : 1), c: Cost = {}; for (const r of RES) if (CATHEDRAL.bill[r]) c[r] = Math.round(CATHEDRAL.bill[r]! * m / 5) * 5; return c; }
/** How much stone the masons' lodge may hold back: one stage's stone, while a cathedral is unfinished (0 otherwise). */
export function lodgeMax(s: State, k: Kingdom): number { const c = cathedralOf(s, k); return c && c.stage < CATHEDRAL_STAGES && !econCfg.legacy ? (stageBill(s, k).stone ?? 0) * LODGE.max : 0; }
/** Seconds a stage takes when the masons lack nothing (idle labourers make it shorter). */
export const stageSecs = (s: State, k: Kingdom) => CATHEDRAL.stageTime * s.pace / (1 + ((k.rates?.labour ?? 1) - 1) * CATHEDRAL.labour) / (projOf(s, k.id, 'marble') ? 1.3 : 1) / (1 + 0.1 * (k.civic?.bell ?? 0)); // marble from the hill: masons 30% faster
/** Round 6: enemy companies of realms at war with k standing within WARCOST.raidR tiles of one of its buildings. */
export function raidersOn(s: State, k: Kingdom): number {
  let n = 0; const R = WARCOST.raidR; for (const c of s.companies) { if (c.owner < 0 || c.owner === k.id || !s.war[k.id][c.owner]) continue;
    for (const b of s.buildings) if (b.owner === k.id && Math.abs(c.x - b.x - 0.5) < R && Math.abs(c.y - b.y - 0.5) < R) { n++; break; } }
  return n;
}
/** Round 6: the share of their pace the cathedral's masons keep in wartime: each war calls some to the walls, raiders on the land drive them off. */
export function masonsWar(s: State, k: Kingdom): { mul: number; wars: number; raided: boolean } {
  const wars = s.kingdoms.filter(o => o.alive && o.id !== k.id && s.war[k.id][o.id]).length, raided = !!k.raided;
  return { mul: (1 - WARCOST.cathWars[Math.min(wars, WARCOST.cathWars.length - 1)]) * (raided ? 1 - WARCOST.masons : 1), wars, raided };
}
const pacedCost = (s: State, c?: Cost) => { if (!c) return undefined; const o: Cost = {}; for (const r of RES) if (c[r]) o[r] = Math.round(c[r]! * s.pace / 5) * 5; return o; };
/** A city task of a stage: 'type:n:r' = n of your buildings of that type within r tiles of the site. Returns [have, need]. */
export function siteTask(s: State, b: Building, need?: string): [number, number] | null { if (!need || !need.includes(':')) return null; const [t, n, r] = need.split(':'); let have = 0; for (const o of s.buildings) if (o.owner === b.owner && o.type === t && isDone(o) && Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) <= +r) have++; return [have, +n]; }
/** What the next stage asks for before the masons may start it, and each way to give it ('' why = can be done now). */
export function cathedralGate(s: State, k: Kingdom, b: Building) {
  if (b.prog !== -1 || b.stage >= CATHEDRAL_STAGES) return null; const g = CATH_GATES[b.stage]; if (!g) return null;
  return { stage: b.stage + 1, name: g.name, text: g.text, opts: g.opts.map(o => { const cost = pacedCost(s, o.cost), learn = o.learning ? Math.round(o.learning * s.pace / 5) * 5 : 0;
    const task = siteTask(s, b, o.need), TN: Record<string, string> = { cottage: 'cottages', market: 'market', monastery: 'monastery' }; const tt = o.need ? o.need.split(':') : [];
    const why = task && task[0] < task[1] ? `${task[0]} of ${task[1]} ${TN[tt[0]] ?? tt[0]} within ${tt[2]} tiles of the site so far.` : cost && !canAfford(k, cost) ? 'Not enough resources.' : learn && (!k.researching || k.rprog < learn) ? `Needs ${learn} learning done on your current study.` : '';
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
    toast(s, k.id, `${g.name}: done. The masons begin stage ${g.stage} of ${CATHEDRAL_STAGES}, ${CATH_STAGE_NAMES[g.stage - 1].toLowerCase()}.`, 'good', b.x, b.y); return true; }
  return false;
}
const cathUnderFire = (s: State, b: Building) => b.hp < b.maxHp * 0.6 || s.time - (b.hurtAt ?? -1e9) < 15;
/** A few words on how the cathedral stands, for the race line and the sheet. */
export function cathedralStatus(s: State, k: Kingdom, b: Building): string {
  if (b.stage >= CATHEDRAL_STAGES) return 'complete'; if (b.prog === -1) { const g = CATH_GATES[b.stage]; return g ? `waiting for ${g.name.replace(/^(The|A) /, '').toLowerCase()}` : 'waiting'; }
  if (cathUnderFire(s, b)) return b.hp < b.maxHp * 0.6 ? 'burning: masons have fled' : 'under attack: masons wait'; if (b.rest) return 'masons resting'; { const w = masonsWar(s, k); if (w.raided) return 'raiders on the land: masons slowed'; if (w.wars) return `at war: masons ${Math.round((1 - w.mul) * 100)}% slower`; } if (k.cathShort && (k.cathPace ?? 1) < 0.9) return `masons short of ${k.cathShort}`; return 'building';
}
/** Seconds until this realm's cathedral could be finished at its present income: the stages' own time, or the bill less the stores over the income, whichever is longer, plus a little for each stage's requirement. */
export function cathedralEta(s: State, k: Kingdom): number {
  const b = cathedralOf(s, k); if (!b) return Infinity; if (b.stage >= CATHEDRAL_STAGES) return 0;
  const left = CATHEDRAL_STAGES - b.stage - Math.max(0, b.prog), bill = stageBill(s, k); let t = left * stageSecs(s, k) / Math.max(0.3, masonsWar(s, k).mul);
  for (const r of RES) { const need = (bill[r] ?? 0) * left - Math.max(0, k.res[r] - masonKeep(s, k, r)) - (r === 'stone' ? k.lodge ?? 0 : 0); if (need > 0) { const inc = k.rates?.net[r] ?? 0; if (inc < 0.03) return Infinity; /* stalled: nothing coming in */ t = Math.max(t, need / inc); } }
  return t + (CATHEDRAL_STAGES - b.stage - (b.prog >= 0 ? 1 : 0)) * 15;
}
/** Round 6: the good the stages left need and nothing brings in (the reason cathedralEta says stalled), with how much more is needed. */
export function cathStall(s: State, k: Kingdom): { res: ResKey; need: number } | null {
  const b = cathedralOf(s, k); if (!b || b.stage >= CATHEDRAL_STAGES) return null; const left = CATHEDRAL_STAGES - b.stage - Math.max(0, b.prog), bill = stageBill(s, k);
  for (const r of RES) { const need = (bill[r] ?? 0) * left - Math.max(0, k.res[r] - masonKeep(s, k, r)) - (r === 'stone' ? k.lodge ?? 0 : 0); if (need > 0 && (k.rates?.net[r] ?? 0) < 0.03) return { res: r, need: Math.ceil(need / 5) * 5 }; }
  return null;
}
/** The masons take each stage's bill from the stores as it arrives: stone, timber, gold and iron in step, as fast as the scarcest allows. */
function masons(s: State, b: Building) {
  const k = s.kingdoms[b.owner]; if (b.rest) { k.cathShort = ''; return; }
  if (cathUnderFire(s, b)) return; // the masons down tools while the site burns or is under attack
  const bill = stageBill(s, k), dp = DT / stageSecs(s, k) * masonsWar(s, k).mul; let f = 1, short = '';
  for (const r of RES) { const want = (bill[r] ?? 0) * dp; if (want <= 0) continue; const have = Math.max(0, k.res[r] - masonKeep(s, k, r)) + (r === 'stone' ? k.lodge ?? 0 : 0); if (have < want) { const g = have / want; if (g < f) { f = g; short = r; } } }
  for (const r of RES) { let take = (bill[r] ?? 0) * dp * f; if (r === 'stone' && k.lodge) { const l = Math.min(k.lodge, take); k.lodge -= l; take -= l; } k.res[r] -= take; }
  b.prog += dp * f; k.cathPace = (k.cathPace ?? 1) * 0.97 + f * 0.03; if (f < 0.98) k.cathShort = short; else if ((k.cathPace ?? 1) > 0.95) k.cathShort = '';
}
function stageDone(s: State, b: Building) {
  b.stage++; b.prog = b.stage < CATHEDRAL_STAGES ? -1 : 1; const k = s.kingdoms[b.owner]; k.stats.cathBest = Math.max(k.stats.cathBest ?? 0, b.stage);
  chronicle(s, `${k.name} finished stage ${b.stage} of 5 of its cathedral.`, 'wonder');
  const g = b.stage < CATHEDRAL_STAGES ? CATH_GATES[b.stage] : null;
  toast(s, b.owner, g ? `Cathedral stage ${b.stage} of 5 complete. Next, ${CATH_STAGE_NAMES[b.stage].toLowerCase()}: ${g.text} Tap the cathedral.` : 'The cathedral is complete!', 'good', b.x, b.y);
  if (!k.human && b.stage >= 2) toast(s, 0, `${k.name}'s cathedral: stage ${b.stage} of 5. Stop them or be eclipsed.`, 'warn', b.x, b.y);
  if (g && !econCfg.legacy) cathTaskCheck(s, b); // a task already done is taken at once
}

// ---- The Flowering, in four parts: three named works, each with a choice, then the golden age itself
export const pendingWork = (k: Kingdom) => k.works ? k.works.findIndex(v => v === -1) : -1;
export const workCost = (s: State, i: number, opt: number) => pacedCost(s, WORKS[i]?.opts[opt]?.cost);
export function chooseWork(s: State, k: Kingdom, i: number, opt: number): string {
  const w = WORKS[i]; if (!w || !k.works || k.works[i] !== -1 || !w.opts[opt]) return 'Nothing to choose.'; const c = workCost(s, i, opt);
  if (c && !canAfford(k, c)) return 'Not enough resources.'; if (c) pay(k, c); k.works[i] = opt; k.rates = computeRates(s, k);
  if (k.human) chronicle(s, `${w.name}: ${w.opts[opt].label.toLowerCase()}.`, 'wonder'); return '';
}
function flowerWorks(s: State, k: Kingdom) {
  if (k.researching !== 'the_flowering') return; const f = k.rprog / techCost(s, 'the_flowering'); const wk = (k.works ??= []);
  WORKS.forEach((w, i) => { if (f >= w.at && wk[i] === undefined) { wk[i] = -1; toast(s, k.id, `${w.name} is finished. ${w.desc} Choose what to make of it in Learn.`, 'good', undefined, undefined, 'tech_the_flowering', w.name); if (!k.human) toast(s, 0, `${k.name} finished ${w.name}: The Flowering is ${Math.round(w.at * 100)}% done.`, 'warn', k.hx, k.hy); } });
}

/** A school (university or monastery) burned by an enemy while its realm works on The Flowering: books and scholars lost, a share of the whole study undone. */
function schoolBurned(s: State, k: Kingdom, b: Building, by: Kingdom) {
  const f = FLOWER.burn[b.type]; if (!f || k.researching !== 'the_flowering') return; const fl = techCost(s, 'the_flowering'), cut = Math.min(k.rprog, fl * f); if (cut <= 0) return; k.rprog -= cut;
  const pct = Math.round(cut / fl * 100); chronicle(s, `${by.human ? 'You' : by.name} burned ${k.human ? 'your' : k.name + '\'s'} ${B[b.type].name.toLowerCase()}: The Flowering loses ${pct}%.`, 'war');
  if (k.id === 0) toast(s, 0, `Your ${B[b.type].name} burned with its books: The Flowering loses ${pct}% (now ${Math.floor(k.rprog / fl * 100)}%).`, 'bad', b.x, b.y);
  else if (by.id === 0) toast(s, 0, `${k.name}'s ${B[b.type].name} burned with its books: their Flowering loses ${pct}% (now ${Math.floor(k.rprog / fl * 100)}%).`, 'good', b.x, b.y);
}

// ---- defence paid for with the economy: the levy (people and food) and sellswords (gold alone)
export function levyWhy(s: State, k: Kingdom): string { const w = (k.levyAt ?? -1e9) + LEVY.gap - s.time; if (w > 0) return `The levy was called lately. Again in ${Math.ceil(w)}s.`; if (k.pop < LEVY.people + 4) return 'Too few people to call up.'; if (!canAfford(k, LEVY.cost)) return `Needs ${LEVY.cost.food} food and ${LEVY.cost.timber} timber.`; return ''; }
/** Two companies of spearmen at once, over the company limit, from the people: they muster at the keep, or guard the building they were called to. */
export function callLevy(s: State, k: Kingdom, at?: Building): string {
  const why = levyWhy(s, k); if (why) return why; pay(k, LEVY.cost); k.pop -= LEVY.people; k.levyAt = s.time; const cs: Company[] = [];
  for (let i = 0; i < LEVY.companies; i++) cs.push(spawnCompany(s, k, 'militia')); if (at && at.type !== 'keep') orderGroup(s, cs, 'guard', at.x, at.y, { id: at.id }); return '';
}
export function swordsWhy(s: State, k: Kingdom): string { const w = (k.swordsAt ?? -1e9) + SELLSWORDS.gap - s.time; if (w > 0) return `No more sellswords on the road for ${Math.ceil(w)}s.`; if (companiesOf(s, k.id).length + k.training.length >= k.rates.capCompanies + SELLSWORDS.over) return `Your army is ${SELLSWORDS.over} over its limit already. Each barracks fields 2 more companies.`; if (k.res.gold < SELLSWORDS.gold) return `They want ${SELLSWORDS.gold} gold.`; return ''; }
export const swordsType = (k: Kingdom): UType => has(k, 'fletching') ? 'archers' : 'militia';
/** A company hired for gold alone (archers once you know Fletching): no people, no iron, at once. */
export function hireSellswords(s: State, k: Kingdom): string { const why = swordsWhy(s, k); if (why) return why; k.res.gold -= SELLSWORDS.gold; k.swordsAt = s.time; spawnCompany(s, k, swordsType(k)); return ''; }

// ---- gold on every road: fund scholars (Book), buy stone for the masons' lodge (Spire), sellswords (Sword, above). Each buy soon after the last costs more.
export function goldBuyPrice(s: State, k: Kingdom, what: 'scholars' | 'stone'): number { const n = (k.buys?.[what] ?? []).filter(t => s.time - t < GOLDUSE.decay).length; return Math.round(GOLDUSE[what].gold * s.pace * (1 + GOLDUSE.rise * n) / 5) * 5; }
/** Learning a purse of scholars adds to the current study: GOLDUSE.scholars.secs of the realm's own learning (at least `min`). */
export const scholarsGain = (s: State, k: Kingdom) => Math.round(Math.max(GOLDUSE.scholars.min, (k.rates?.learning ?? 0) * GOLDUSE.scholars.secs));
export function scholarsWhy(s: State, k: Kingdom): string { if (!k.researching) return 'Choose a study first: the scholars need something to work on.'; const p = goldBuyPrice(s, k, 'scholars'); return k.res.gold < p ? `Scholars ask ${p} gold. You have ${Math.floor(k.res.gold)}.` : ''; }
export function fundScholars(s: State, k: Kingdom): string { const why = scholarsWhy(s, k); if (why) return why; const p = goldBuyPrice(s, k, 'scholars'), g = scholarsGain(s, k); k.res.gold -= p; k.rprog += g; ((k.buys ??= {}).scholars ??= []).push(s.time); k.buys.scholars = k.buys.scholars.slice(-6); return ''; }
export const stoneLot = (s: State) => Math.round(GOLDUSE.stone.stone * s.pace / 5) * 5;
export function stoneWhy(s: State, k: Kingdom): string { const m = lodgeMax(s, k); if (!m) return 'Only for an unfinished cathedral: its masons keep the stone in their lodge.'; if ((k.lodge ?? 0) >= m - 1) return 'The masons\' lodge is full: it holds one stage\'s stone.'; const p = goldBuyPrice(s, k, 'stone'); return k.res.gold < p ? `A lot of stone costs ${p} gold. You have ${Math.floor(k.res.gold)}.` : ''; }
/** Stone bought straight into the masons' lodge: it never fills the yard, and only the cathedral uses it. */
export function buyLodgeStone(s: State, k: Kingdom): string { const why = stoneWhy(s, k); if (why) return why; const p = goldBuyPrice(s, k, 'stone'); k.res.gold -= p; k.lodge = Math.min(lodgeMax(s, k), (k.lodge ?? 0) + stoneLot(s)); ((k.buys ??= {}).stone ??= []).push(s.time); k.buys.stone = k.buys.stone.slice(-6); return ''; }
/** Gold beyond what the masons, the next tribute and the purse's own cushion need: the treasury is idle. */
export const idleGold = (s: State, k: Kingdom) => Math.max(0, k.res.gold - GOLDUSE.idle - masonKeep(s, k, 'gold'));

// ---- roads: committing to one buys a perk; turning to another drops it and costs loyalty for a while
export const ROAD_PERK_TEXT: Record<string, string> = { learning: 'Universities cost a quarter less; all learning +10%.', cathedral: 'Cathedral stages cost 15% less; Cathedral Architecture is studied 40% faster.', conquest: 'Companies cost 15% less; each of your first two barracks fields 3 companies instead of 2.' };
export function setRoad(s: State, k: Kingdom, road: string) {
  if (k.road === road) return; const was = k.road; k.road = road; k.rates = computeRates(s, k);
  if (was) { k.unrest = ROAD_PERK.switchLoy; toast(s, k.id, `The court grumbles at the change of road: −${ROAD_PERK.switchLoy} loyalty for a while, and the old road's perk is gone.`, 'warn'); }
}

// ---- cottage placement: the real change to the realm's loyalty, not the cottage's own score
export function cottageLoyDelta(s: State, k: Kingdom, x: number, y: number): number {
  let sum = 0, n = 0; for (const b of s.buildings) if (b.owner === k.id && b.type === 'cottage' && isDone(b)) { n++; sum += Math.max(-10, Math.min(12, yieldAt(s, k.id, 'cottage', b.x, b.y).v + (tierDef(b)?.loy ?? 0))); }
  const v = Math.max(-10, Math.min(12, yieldAt(s, k.id, 'cottage', x, y).v)); return (sum + v) / (n + 1) - (n ? sum / n : 0);
}

// ---- rivals (and the measuring stand-in) use the same economy: feast, trade, upgrade, choose works
// measuring scripts only: ai switches the rulers' use of the new economy off; legacy restores the economy rules as they were before the late-game pass (A/B tests)
export const econCfg = { ai: true, legacy: false };
export function aiEconomy(s: State, k: Kingdom) {
  if (econCfg.legacy) return;
  if (!econCfg.ai) { if (!k.road && k.era >= 1 && k.ai.aim && k.human) k.road = k.ai.aim; const pw = pendingWork(k); if (pw >= 0) chooseWork(s, k, pw, 1); return; }
  // road perks reward the player's commitment in the mission chain; rivals do not take them (measured: with perks the warlords win half the AI-only games)
  if (!k.road && k.era >= 1 && k.ai.aim && k.human) k.road = k.ai.aim;
  const pw = pendingWork(k); if (pw >= 0 && chooseWork(s, k, pw, 0)) chooseWork(s, k, pw, 1);
  const r = k.rates; if (!r) return; const cath = cathedralOf(s, k);
  if (k.res.food >= r.foodCap * 0.95 && k.loyalty < 45 && k.pop >= r.popCap - 1) holdFeast(s, k); // a remedy for a restless realm, not a way to squeeze heavier taxes
  if (marketsOf(s, k)) {
    const glut = 700 + 250 * k.era, purse = 200 + 100 * k.era; // sell a glut only while the purse is light: gold that sits unspent is no better than stone
    if (k.res.gold < purse) for (const g of TRADE_RES) { const full = g === 'food' ? k.res.food >= r.foodCap * 0.95 && r.net.food > 0 && k.pop >= r.popCap - 1 : k.res[g] > glut; /* a full larder is kept while it still draws settlers */ if (full && !trade(s, k, g, false)) break; }
    if (cath && cath.prog >= 0 && k.cathShort && k.cathShort !== 'gold' && (k.cathPace ?? 1) < 0.7 && k.res.gold > 260) trade(s, k, k.cathShort as ResKey, true);
  }
  // yards nearly full: a great work for the realm's road, else a monument
  { const cap = storeCap(s, k); if ((['timber', 'stone', 'iron'] as ResKey[]).some(g => k.res[g] > cap * 0.85)) { const road = k.ai.aim; const w = road === 'cathedral' ? 'bell' : road === 'learning' ? 'wing' : 'siege'; if (!civicWhy(s, k, w)) buildCivic(s, k, w); else if (!civicWhy(s, k, 'monument')) buildCivic(s, k, 'monument'); } }
  if (s.buildings.some(b => b.owner === k.id && b.up !== undefined)) return; // one upgrade at a time
  // only out of a real surplus, so new buildings (monasteries, universities, the cathedral) are never starved by upgrades; the realm's aim decides what comes first
  const spare = k.pop - r.need, homesFull = k.pop >= r.popCap - 2, keep: Cost = { timber: 160 + 110 * k.era, stone: 160 + 110 * k.era + (k.ai.aim === 'cathedral' ? 250 : 0), gold: 120 + 120 * k.era, iron: 60 };
  const fav: Record<string, BType[]> = { learning: ['monastery', 'market'], cathedral: ['quarry', 'market', 'mine'], conquest: ['mine', 'farm'] }; let best: Building | null = null, bt = 2, bc = 1e9;
  for (const b of s.buildings) if (b.owner === k.id && TIERS[b.type] && isDone(b)) {
    const u = upgradeInfo(s, k, b); if (!u.ok) continue;
    for (const o of u.opts) { if (!o.ok) continue; const extra = o.def.workers - u.cur!.workers; // the big specialisation when there are hands for it, else the light one
      if (b.type === 'cottage' ? !homesFull : extra > spare) continue;
      if (RES.some(x => (o.cost[x] ?? 0) > 0 && k.res[x] - o.cost[x]! < (keep[x] ?? 0))) continue;
      const c = RES.reduce((a, x) => a + (o.cost[x] ?? 0), 0) * ((fav[k.ai.aim] ?? []).includes(b.type) || (b.type === 'farm' && r.net.food < 0.3) ? 0.5 : 1) * (o.tier === 2 ? 1 : 1.2); if (c < bc) { bc = c; best = b; bt = o.tier; } } }
  if (best) startUpgrade(s, k, best, bt);
}

// ---------- economy ----------
export function computeRates(s: State, k: Kingdom): Rates {
  const parts: Record<string, [string, number][]> = { food: [], timber: [], stone: [], iron: [], gold: [], learning: [], loyalty: [], pop: [] };
  const sums: Record<string, number> = {}; const cnt: Record<string, number> = {};
  let need = 0, cap = 0, happy = 0, cottages = 0, foodCap = 250, barracks = 0, unis = 0, monasteries = 0, markets = 0, cathedralStage = 0, infirm = 0;
  const mine: Building[] = [];
  for (const b of s.buildings) if (b.owner === k.id && isDone(b)) {
    mine.push(b); need += workersOf(b); cap += housingOf(b); // upgrade tiers add jobs and homes
    if (b.type === 'cottage') { cottages++; happy += Math.max(-10, Math.min(12, yieldAt(s, k.id, 'cottage', b.x, b.y).v + (tierDef(b)?.loy ?? 0))); }
    if (b.type === 'granary') foodCap += 250; if (b.type === 'barracks') barracks++; if (b.type === 'university') unis++;
    if (b.type === 'monastery') monasteries++; if (b.type === 'market') markets++; if (b.type === 'cathedral') cathedralStage = b.stage; if (b.type === 'infirmary') infirm++;
  }
  const staff = need > 0 ? Math.min(1, k.pop / need) : 1;
  const loyMul = 0.7 + 0.006 * k.loyalty;
  const famine = s.time < k.famineUntil ? (foodCap > 250 ? 0.7 : 0.4) : 1;
  const pacts = s.pact[k.id].reduce((a, b) => a + b, 0);
  const tmul: Record<string, number> = {
    farm: (has(k, 'crop_rotation') ? 1.25 : 1) * famine, lumber: has(k, 'forestry') ? 1.25 : 1, quarry: has(k, 'masonry') ? 1.25 : 1, mine: 1,
    market: (has(k, 'merchant_charter') ? 1.4 : 1) * (1 + 0.15 * pacts), monastery: has(k, 'scriptoria') ? 1.3 : 1, university: 1,
  };
  const wk = k.works ?? []; if (wk[2] === 1) tmul.market *= 1.3; // The Observatory: teach the navigators
  const ups: Record<string, number> = {};
  let mk = 0; for (const b of mine) { const o = B[b.type].out; if (!o) continue; let y = yieldAt(s, k.id, b.type, b.x, b.y).v * tmul[b.type] * staff * loyMul * tierMul(b); if (b.type === 'market' && ++mk > 3) y *= 0.5; /* a fourth market and beyond compete for the same trade */ sums[b.type] = (sums[b.type] ?? 0) + y; cnt[b.type] = (cnt[b.type] ?? 0) + 1; if (tierOf(b) > 1) ups[b.type] = (ups[b.type] ?? 0) + 1; }
  const put = (key: string, label: string, v: number) => { if (Math.abs(v) > 0.0005) parts[key].push([label, v]); };
  for (const t of Object.keys(sums)) put(B[t as BType].out!, `${B[t as BType].plural} ×${cnt[t]}${ups[t] ? ` (${ups[t]} upgraded)` : ''}`, sums[t]);
  // what specialisations add besides their output: gold for dressed stone and garden produce, iron from charcoal, larder room, a hospice's goodwill
  { const ex: Record<string, [number, string]> = {}; let hosp = 0;
    for (const b of mine) { const e = tierDef(b)?.extra; if (!e) continue; const nm = tierDef(b)!.name; if (e.gold) ex[nm] = [(ex[nm]?.[0] ?? 0) + e.gold, 'gold']; if (e.iron) ex[nm] = [(ex[nm]?.[0] ?? 0) + e.iron, 'iron']; if (e.foodCap) foodCap += e.foodCap; if (e.loyalty) hosp += e.loyalty; }
    for (const [nm, [v, r]] of Object.entries(ex)) put(r, `${nm}s`, v / 60 * staff); if (hosp) put('loyalty', 'Hospices', Math.min(6, hosp)); }
  const ed = k.edict;
  if (ed === 'harvest') put('food', 'Harvest Edict', (sums.farm ?? 0) * 0.25);
  if (ed === 'works') { put('timber', 'Great Works', (sums.lumber ?? 0) * 0.2); put('stone', 'Great Works', (sums.quarry ?? 0) * 0.2); }
  if (ed === 'fairs') put('timber', 'Market Fairs', -(sums.lumber ?? 0) * 0.2);
  put('food', 'Keep gardens', 0.4); put('timber', 'Keep woodlot', 0.25); put('gold', 'Keep tolls', 0.12); put('learning', 'Court scribes', 0.6);
  put('food', `${k.pop} people eat`, -0.045 * k.pop);
  if (famine < 1 && !econCfg.legacy) put('food', 'Hard winter: cold hearths, hungry mouths', -0.045 * k.pop * ((foodCap > 250 ? CALAMITY.winter.eatGranary : CALAMITY.winter.eat) - 1));
  if (wk[1] === 1) put('gold', 'Painters\' commissions', 25 / 60);
  if (projOf(s, k.id, 'marble')) put('stone', 'Marble from the hill', 25 / 60); // The Painters' Academy
  const taxRate = [0.005, 0.009, 0.015][k.tax] * (has(k, 'royal_demesne') ? 1.3 : 1) * (0.6 + 0.008 * k.loyalty);
  put('gold', ['Light taxes', 'Fair taxes', 'Heavy taxes'][k.tax], taxRate * k.pop);
  let uf = 0, ug = 0, nc = 0; for (const c of s.companies) if (c.owner === k.id) { uf += U[c.type].food; ug += U[c.type].gold; nc++; }
  put('food', `${nc} companies eat`, -uf); put('gold', 'Soldiers\' pay', -ug); put('gold', 'University salaries', -0.5 * unis);
  // the new learning of the Renaissance needs patrons: gold has a use to the very end
  if (k.researching && TECH[k.researching].era === 3) put('gold', 'Patrons of the new learning', -0.9);
  const sum = (key: string) => parts[key].reduce((a, p) => a + p[1], 0);
  { const g = parts.gold.filter(p => p[1] > 0).reduce((a, p) => a + p[1], 0); if (has(k, 'banking')) put('gold', 'Banking', g * 0.25); if (ed === 'fairs') put('gold', 'Market Fairs', g * 0.25); if (ed === 'works') put('gold', 'Great Works', -g * 0.2); }
  const lmul = (has(k, 'scholasticism') ? 0.25 : 0) + (has(k, 'printing_press') ? 0.4 : 0);
  { const base = sum('learning'); if (lmul) put('learning', has(k, 'printing_press') ? 'Printed books' : 'Scholasticism', base * lmul); if (ed === 'scholars') put('learning', 'Scholars\' Peace', base * 0.25); if (ed === 'harvest') put('learning', 'Harvest Edict', -base * 0.2);
    // road perks and The Flowering's works
    if (k.road === 'learning') put('learning', 'Road of the Book', base * ROAD_PERK.book.learn);
    if (k.road === 'cathedral' && k.researching === 'cathedral_architecture') put('learning', 'Road of the Spire', base * (1 / ROAD_PERK.spire.arch - 1));
    if (k.civic?.wing) put('learning', `Library wings ×${k.civic.wing}`, base * 0.05 * k.civic.wing);
    { const mn = projOf(s, k.id, 'manuscript'); if (mn) put('learning', `Lost manuscripts ×${mn}`, base * mn * ((k.road ?? (k.human ? '' : k.ai.aim)) === 'learning' ? 0.1 : 0.05)); }
    if (wk[0] === 0) put('learning', 'The Great Library', base * 0.15); if (wk[2] === 0) put('learning', 'The Observatory', base * 0.2);
    if (k.researching === 'the_flowering') { const wars = s.kingdoms.filter(o => o.alive && o.id !== k.id && s.war[k.id][o.id]).length; if (wars) put('learning', `At war: scholars called to the walls (${wars === 1 ? 'one war' : wars + ' wars'})`, -sum('learning') * FLOWER.wars[Math.min(wars, FLOWER.wars.length - 1)]); }
    // round 6: enemy companies on the realm's land drive the scholars of the last studies into the keep
    k.raided = raidersOn(s, k); if (k.raided && (k.researching === 'the_flowering' || k.researching === 'printing_press')) put('learning', `Raiders on your land: scholars shelter (${k.raided === 1 ? 'one company' : k.raided + ' companies'})`, -sum('learning') * WARCOST.learn); }
  if (famine < 1) parts.food.push(['Hard winter (farms)', 0]);
  if (staff < 1) for (const key of ['food', 'timber', 'stone', 'iron', 'gold', 'learning']) parts[key].push([`Only ${Math.round(staff * 100)}% of jobs filled`, 0]);
  // loyalty
  put('loyalty', 'The crown\'s due', 55); put('loyalty', ['Light taxes', 'Fair taxes', 'Heavy taxes'][k.tax], [7, 0, -12][k.tax]);
  if (cottages) put('loyalty', 'Where the cottages stand', happy / cottages);
  put('loyalty', 'Monasteries', Math.min(5, monasteries)); put('loyalty', 'Cathedral rising', cathedralStage * 2);
  if (has(k, 'folk_moots')) put('loyalty', 'Folk moots', 8);
  if (ed === 'war') put('loyalty', 'War Footing', -8);
  if (k.starving) put('loyalty', 'Starvation', -25);
  if (s.time < k.plagueUntil) put('loyalty', 'Plague', countOf(s, k.id, 'infirmary', true) ? -10 : -14);
  put('loyalty', 'War weariness', -Math.min(20, k.weariness)); put('loyalty', 'Festivals & favours', k.loyBuff);
  { const idle0 = Math.max(0, k.pop - need); if (!econCfg.legacy && idle0 > LABOUR.settle) put('loyalty', `${idle0 - LABOUR.settle} idle hands beyond the labourers' work`, -Math.min(LABOUR.idleLoyMax, (idle0 - LABOUR.settle) * LABOUR.idleLoy)); }
  if (k.unrest) put('loyalty', 'The court changed its road', -k.unrest);
  k.goldGross = parts.gold.filter(p => p[1] > 0).reduce((a, p) => a + p[1], 0);
  if (k.tributary !== undefined && s.kingdoms[k.tributary]) { put('gold', `Tribute to ${s.kingdoms[k.tributary].name}`, -tributaryRate(k)); put('loyalty', 'A tributary of another crown', -TRIBUTE.tributary.loy); }
  if (wk[0] === 1) put('loyalty', 'The Great Library, open to all', 6); if (wk[1] === 0) put('loyalty', 'Frescoes in every church', 8);
  if (k.era >= 2) put('loyalty', 'Crowded, restless towns', -Math.max(0, Math.min(22, (k.pop - 40) * 0.4 - markets * 2.5)));
  // people beyond the jobs are not wasted: they turn labourer and speed every building site, upgrade and the cathedral's masons
  const idle = Math.max(0, k.pop - need), labour = econCfg.legacy ? 1 : 1 + Math.min(LABOUR.max, idle * LABOUR.per);
  parts.pop.push(['Homes', cap]); parts.pop.push(['Jobs to fill', -need]); if (idle) parts.pop.push([`Idle hands, now labourers (building +${Math.round((labour - 1) * 100)}% faster)`, idle]);
  return {
    net: { food: sum('food'), timber: sum('timber'), stone: sum('stone'), iron: sum('iron'), gold: sum('gold') }, learning: sum('learning'),
    popCap: cap, need, staff, loyTarget: Math.max(0, Math.min(100, sum('loyalty'))), foodCap, capCompanies: Math.min(14 + (k.road === 'conquest' ? ROAD_PERK.sword.maxExtra : 0) /* round 6: the Sword road's barracks field more than the usual limit */, 2 + 2 * barracks + (k.road === 'conquest' ? Math.min(ROAD_PERK.sword.maxExtra, ROAD_PERK.sword.perBarracks * barracks) : 0) + k.era) /* +1 per age from the Feudal Age (GDD 3.5); the Road of the Sword: +1 per barracks */, parts, idle, labour,
  };
}

// ---- plague moves from cottage to cottage: crowded rows carry it, infirmaries contain it
const infirmaryNear = (s: State, k: Kingdom, b: Building) => s.buildings.some(o => o.owner === k.id && (o.type === 'infirmary' || !!tierDef(o)?.extra?.hospice) && isDone(o) && Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) <= CALAMITY.plague.near);
/** An infirmary placed at x,y: how many of the homes would lie within its reach, and how many of those have no cover now. */
export function infirmaryReach(s: State, k: Kingdom, x: number, y: number) { let homes = 0, bare = 0; for (const b of s.buildings) if (b.owner === k.id && b.type === 'cottage' && isDone(b) && Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) <= CALAMITY.plague.near) { homes++; if (!infirmaryNear(s, k, b)) bare++; } return { homes, bare }; }
/** Plague cover, for the advice: homes standing, how many lie within reach of a finished infirmary (or hospice), infirmaries still being built,
 *  whether that is enough (CALAMITY.plague.coverOk of the homes, or at most bareOk outside), and the middle of the homes left bare. */
export function plagueCover(s: State, k: Kingdom) {
  const cots = s.buildings.filter(b => b.owner === k.id && b.type === 'cottage' && isDone(b)), bare = cots.filter(b => !infirmaryNear(s, k, b));
  const building = s.buildings.filter(b => b.owner === k.id && b.type === 'infirmary' && !isDone(b)).length, P = CALAMITY.plague;
  const at: [number, number] | null = bare.length ? [Math.round(bare.reduce((a, b) => a + b.x, 0) / bare.length), Math.round(bare.reduce((a, b) => a + b.y, 0) / bare.length)] : null;
  return { cots: cots.length, covered: cots.length - bare.length, bare: bare.length, building, enough: building > 0 || bare.length <= P.bareOk || (cots.length - bare.length) >= cots.length * P.coverOk, at };
}
export const sickCottages = (s: State, k: number) => s.buildings.filter(b => b.owner === k && b.type === 'cottage' && (b.sick ?? 0) > 0).length;
function startPlague(s: State, k: Kingdom) {
  const cots = s.buildings.filter(b => b.owner === k.id && b.type === 'cottage' && isDone(b)); const anyInf = countOf(s, k.id, 'infirmary', true) > 0;
  if (!cots.length) { k.plagueUntil = s.time + (anyInf ? 15 : 32); toast(s, k.id, anyInf ? 'Your herbalists blunt the worst of it.' : 'Your people are dying. An infirmary would have halved the toll.', 'bad', undefined, undefined, 'ev_plague', 'Plague'); return; }
  // it arrives where the houses are packed tightest
  const dense = cots.map(b => ({ b, n: around(s, b).cottage + rnd(s) * 0.9 })).sort((a, b) => b.n - a.n); const seeds = dense.slice(0, cots.length > 8 ? 2 : 1).map(d => d.b);
  for (const b of seeds) b.sick = s.time; k.plagueUntil = s.time + CALAMITY.plague.maxLen; k.plagueAcc = 0; k.plagues = (k.plagues ?? 0) + 1;
  toast(s, k.id, `Plague has reached ${seeds.length > 1 ? 'two of your cottages' : 'one of your cottages'}. It spreads to the houses that touch them; houses near an infirmary rarely catch it and mend twice as fast.${anyInf ? '' : ' You have no infirmary.'}`, 'bad', seeds[0].x, seeds[0].y, 'ev_plague', 'Plague');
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
  k.plagueAcc = (k.plagueAcc ?? 0) + 5 * sick * mild * (bare ? P.deathEvery / 7 : 1); while (k.plagueAcc >= P.deathEvery) { k.plagueAcc -= P.deathEvery; if (k.pop > 4) k.pop--; }
  if (!sick) { k.plagueUntil = s.time; for (const b of cots) b.sick = undefined; toast(s, k.id, 'The plague has burned itself out.', 'good'); }
}

function econ(s: State, k: Kingdom) {
  if ((s.tick + k.id) % 5 === 0) k.rates = computeRates(s, k);
  const r = k.rates;
  for (const key of RES) k.res[key] = Math.max(0, k.res[key] + r.net[key] * DT);
  // a full larder: food above the cap is lost, so say so once, and let it draw settlers faster (or be eaten at a feast, or sold)
  const larderFull = k.res.food >= r.foodCap - 0.5;
  const wasting: ResKey[] = k.res.food > r.foodCap && r.net.food > 0.02 ? ['food'] : [];
  k.res.food = Math.min(k.res.food, r.foodCap);
  if (!econCfg.legacy) { // standing orders at the market sell what piles up; the yards hold only so much
    if (k.sellAbove && (s.tick + k.id) % 25 === 11) for (const g of TRADE_RES) { const top = g === 'food' ? Math.min(k.sellAbove, r.foodCap - 40) : k.sellAbove; if (k.res[g] > top + tradeLot(k) && !trade(s, k, g, false)) break; }
    const cap = storeCap(s, k), lmax = lodgeMax(s, k), cb = lmax ? cathedralOf(s, k) : undefined;
    // the masons hold back stone for the next stage: a share of the income while a stage waits on its requirement, and whatever the yard cannot hold
    if (cb && cb.prog === -1 && !cb.rest && r.net.stone > 0 && (k.lodge ?? 0) < lmax) { const mv = Math.min(r.net.stone * DT * LODGE.gate, k.res.stone, lmax - (k.lodge ?? 0)); k.res.stone -= mv; k.lodge = (k.lodge ?? 0) + mv; }
    for (const g of ['timber', 'stone', 'iron'] as ResKey[]) if (k.res[g] > cap) { let over = k.res[g] - cap; if (g === 'stone' && lmax) { const mv = Math.min(over, Math.max(0, lmax - (k.lodge ?? 0))); k.lodge = (k.lodge ?? 0) + mv; over -= mv; } k.res[g] = cap; if (over > 0.001 && r.net[g] > 0) wasting.push(g); } }
  // full stores: one toast naming everything going to waste, when something new fills up (the chips show FULL for as long as it lasts)
  if (k.human) { const was = k.full ?? []; if (wasting.some(g => !was.includes(g)) && s.time - (k.warn.full ?? -1e9) > STORE.toastGap) { k.warn.full = s.time;
      const list = wasting.map(g => g === 'food' ? 'food (the larder)' : g); const yards = wasting.some(g => g !== 'food');
      toast(s, k.id, `Full: ${list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] + ' are' : list[0] + ' is'} going to waste. ${wasting.includes('food') ? 'Hold a feast (tap the bread), ' : ''}${yards ? 'spend it on great works at the keep, ' : ''}sell it at a market, or build a granary for more room.`, 'warn', undefined, undefined, undefined, 'Stores full');
    } k.full = wasting;
    // idle gold: say once in a while what it could buy on the realm's road
    if ((s.tick + k.id) % 25 === 3 && s.time - (k.warn.idleGold ?? -1e9) > GOLDUSE.nag && idleGold(s, k) > 0 && s.time > 600) { k.warn.idleGold = s.time; const road = k.road ?? '';
      toast(s, k.id, `${Math.floor(k.res.gold)} gold sits in the treasury. ${road === 'learning' ? 'Fund scholars in Learn to speed your study.' : road === 'cathedral' ? 'Buy stone for the masons\' lodge at the cathedral.' : road === 'conquest' ? (s.war[k.id].some(v => v) ? 'Bribe an enemy garrison (Realm) or hire sellswords (Army).' : 'Hire sellswords in Army; at war, bribe an enemy garrison in Realm.') : 'Fund scholars (Learn), buy stone for a cathedral, or hire sellswords (Army).'} Tap the gold chip for every use.`, 'info', undefined, undefined, undefined, 'Idle gold'); } }
  if (k.mkt) for (const g of TRADE_RES) { const p = k.mkt[g]; if (p) k.mkt[g] = Math.abs(p) <= DT / TRADE.recover ? 0 : p - Math.sign(p) * DT / TRADE.recover; } // prices recover
  if (k.unrest) k.unrest = Math.max(0, k.unrest - 0.05 * DT);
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
  k.weariness = Math.max(0, k.weariness - 0.06 * DT); k.loyBuff = Math.max(0, k.loyBuff - 0.05 * DT);
  // unrest
  if (k.loyalty < 35 && throttled(s, k, 'unrest', 45)) { if (k.loyalty < 25) toast(s, k.id, 'Mobs are burning buildings. Lower taxes, feed them, or hold a tourney.', 'bad', undefined, undefined, 'ev_revolt', 'Revolt!'); else toast(s, k.id, 'Loyalty is failing. Below 25 the people will revolt.', 'bad'); }
  if (k.loyalty < 25) { k.revoltT += DT; if (k.revoltT > 22) { k.revoltT = 0; const own = s.buildings.filter(b => b.owner === k.id && b.type !== 'keep' && b.type !== 'cathedral'); if (own.length) { const b = own[Math.floor(rnd(s) * own.length)]; toast(s, k.id, `Rioters burned a ${B[b.type].name}.`, 'bad', b.x, b.y); k.stats.lost++; removeBuilding(s, b); } } } else k.revoltT = 0;
  // research
  if (k.researching) {
    const unpaid = TECH[k.researching].era === 3 && k.res.gold <= 0;
    if (unpaid && throttled(s, k, 'patrons', 60)) toast(s, k.id, 'Your patrons are unpaid. Renaissance studies crawl at half speed until there is gold again.', 'warn');
    k.rprog += r.learning * (unpaid ? 0.5 : 1) * DT; const t = TECH[k.researching]; if (t.final) flowerWorks(s, k);
    if (k.rprog >= techCost(s, k.researching)) {
      k.techs.push(k.researching); k.rprog = 0;
      if (t.advance) { k.era++; chronicle(s, `${k.name} entered the ${ERA_NAMES[k.era]}.`, 'era'); toast(s, k.id, ['', 'Stone keeps rise and lords swear oaths. Plague now travels the roads.', 'Castles, cathedrals and crowded towns. Keep your people content.', 'Printing, banking and patrons to be paid. The last race has begun.'][k.era], 'good', undefined, undefined, 'era_' + k.era, ERA_NAMES[k.era]); if (!k.human) toast(s, 0, `${k.name} entered the ${ERA_NAMES[k.era]}.`, 'info'); }
      else toast(s, k.id, `${t.name} mastered. Choose a new study.`, 'good');
      if (k.researching === 'fortification') for (const b of s.buildings) if (b.owner === k.id && (b.type === 'keep' || b.type === 'wall' || b.type === 'tower')) { b.hp *= 1.6; b.maxHp *= 1.6; }
      k.researching = null;
    }
  }
  // calamities, announced well ahead with something to do about them (the mission tracker shows it as an objective)
  if (!k.calWarned && s.time > k.nextCalamity - (econCfg.legacy ? 25 : CALAMITY.warn)) {
    k.calWarned = true; k.calamity = k.era >= 1 && rnd(s) < 0.5 ? 'plague' : 'famine'; k.calFood = CALAMITY.winter.readyFood; const left = fmtTime(Math.max(0, k.nextCalamity - s.time));
    toast(s, k.id, k.calamity === 'plague' ? `Travellers speak of plague on the roads. It will reach you in about ${left}. It spreads from cottage to cottage: an infirmary near your homes contains it.` : `The elders smell a hard winter coming in about ${left}. Frost spoils stored food and the cold makes people eat more: fill the larder to ${k.calFood} or build a granary.`, 'warn');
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
  if (k.training.length) { const q = k.training[0]; q.t -= DT * (k.edict === 'war' ? 1.4 : 1); if (q.t <= 0) { k.training.shift(); spawnCompany(s, k, q.type); } }
}

export function availableTechs(k: Kingdom): string[] {
  const eraCount = k.techs.filter(t => TECH[t].era === k.era && !TECH[t].advance).length;
  return Object.keys(TECH).filter(id => { const t = TECH[id];
    if (k.techs.includes(id) || t.era > k.era) return false; if (t.excl && k.techs.includes(t.excl)) return false;
    if (t.req && !t.req.every(r => k.techs.includes(r))) return false; if (t.advance && (t.era !== k.era || eraCount < ADVANCE_NEEDS)) return false; return true; });
}
export function setResearch(s: State, k: Kingdom, id: string) {
  if (!availableTechs(k).includes(id)) return false;
  if (k.researching !== id) { k.researching = id; k.rprog = 0; if (TECH[id].final) { chronicle(s, `${k.name} began The Flowering.`, 'wonder'); if (!k.human) toast(s, 0, `${k.name} has begun The Flowering, a golden age of learning!`, 'warn', k.hx, k.hy); } }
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
  if (k.idleAt === undefined) { k.idleAt = s.time; return; } if (s.time - k.idleAt < 10 || s.tut >= 0) return;
  // never a study that forbids another for good, never the last great work unasked; the road's own studies first, then the cheapest
  const road = ((s as any).mis?.road ?? '') as string; const ok = av.filter(id => !TECH[id].excl && (!TECH[id].final || road === 'learning'));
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
  if (!pick) return; setResearch(s, k, pick); k.autoStudy = pick; k.idleAt = undefined;
  toast(s, 0, `Your idle scholars took up ${TECH[pick].name} on their own.${why} Open Learn to choose another; nothing is lost if you change it now.`, 'info');
}

// ---------- armies ----------
export function trainCompany(s: State, k: Kingdom, type: UType): string {
  if (!unlockedU(k, type)) return 'Not yet discovered';
  if (U[type].barracks && countOf(s, k.id, 'barracks', true) === 0) return 'Needs a barracks';
  if (companiesOf(s, k.id).length + k.training.length >= k.rates.capCompanies) return 'Company limit reached. Build barracks.';
  if (k.pop < 5) return 'Too few people to recruit';
  const c = costOfU(k, type); if (!canAfford(k, c)) return 'Not enough resources';
  pay(k, c); k.pop -= 2; k.training.push({ type, t: U[type].time }); return '';
}
function spawnCompany(s: State, k: Kingdom, type: UType) {
  const hp = U[type].hp * (type === 'militia' && has(k, 'militia_drill') ? 1.25 : 1);
  const c: Company = { id: s.nextId++, owner: k.id, type, x: k.hx + 0.5 + (rnd(s) - 0.5), y: k.hy + 1.4 + rnd(s) * 0.4, hp, maxHp: hp, order: { kind: 'hold', tx: k.hx, ty: k.hy + 1, k: -1 }, path: [], repath: 0, fight: 0 };
  s.companies.push(c); toast(s, k.id, `${U[type].name} are ready for orders.`, 'good', k.hx, k.hy);
  if (k.rally) { const [rx, ry] = formationSlots(s, k.rally.x, k.rally.y, 1 + companiesOf(s, k.id).filter(o => o !== c && o.order.kind === 'hold' && Math.hypot(o.order.tx - k.rally!.x, o.order.ty - k.rally!.y) < 3).length).pop()!; c.order = { kind: 'move', tx: rx, ty: ry, k: -1 }; }
  return c;
}
export function orderCompany(s: State, c: Company, o: Order) {
  if ((o.kind === 'raid' || o.kind === 'assault' || o.kind === 'attack') && o.k >= 0 && c.owner >= 0 && !s.war[c.owner][o.k]) declareWar(s, c.owner, o.k);
  c.order = o; c.path = []; c.repath = 0; c.resume = undefined; c.tgt = undefined; c.stuck = 0; c.pace = undefined; c.form = undefined; c.then = undefined;
}
/** Several companies sent to one place together set off so they arrive together: the furthest (or slowest) at full speed, the rest held back to match. */
export function keepTogether(cs: Company[], tx: number, ty: number) {
  if (cs.length < 2) return; const T = Math.max(...cs.map(c => Math.hypot(c.x - tx, c.y - ty) / U[c.type].speed)); if (T <= 0.5) return;
  for (const c of cs) c.pace = Math.max(0.35, Math.min(U[c.type].speed, Math.hypot(c.x - tx, c.y - ty) / T));
}
const walkable = (s: State, x: number, y: number) => x >= 0 && y >= 0 && x < s.w && y < s.h && s.terrain[Math.floor(y) * s.w + Math.floor(x)] !== T.WATER;
/** n distinct free tiles around a target, nearest first, so a group stands in formation instead of on one spot. */
export function formationSlots(s: State, tx: number, ty: number, n: number, r = 4): [number, number][] {
  const c: [number, number, number][] = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const x = tx + dx, y = ty + dy; if (!walkable(s, x, y) || s.bAt[y * s.w + x] || (s.camps && s.camps.some(q => q.x === x && q.y === y))) continue; c.push([x, y, dx * dx + dy * dy * 1.1 + (dy < 0 ? 0.05 : 0)]); }
  c.sort((a, b) => a[2] - b[2]); const out = c.slice(0, n).map(v => [v[0], v[1]] as [number, number]);
  while (out.length < n) out.push(out[0] ?? [Math.max(0, Math.min(s.w - 1, tx)), Math.max(0, Math.min(s.h - 1, ty))]); return out;
}
/** One order for several companies: each gets its own place in the formation, the nearest company taking the nearest place. */
export function orderGroup(s: State, cs: Company[], kind: 'move' | 'amove' | 'hold' | 'guard' | 'patrol', tx: number, ty: number, extra: Partial<Order> = {}) {
  const left = cs.slice(); const slots = formationSlots(s, tx, ty, left.length);
  for (const [x, y] of slots) { let bi = 0, bd = 1e9; left.forEach((c, i) => { const d = Math.hypot(c.x - x - 0.5, c.y - y - 0.5); if (d < bd) { bd = d; bi = i; } }); const c = left.splice(bi, 1)[0]; if (!c) break;
    const o: Order = { kind, tx: x, ty: y, k: -1, ...extra };
    if (kind === 'patrol' && extra.px !== undefined && extra.py !== undefined) { const px = extra.px + x - tx, py = extra.py + y - ty; if (walkable(s, px, py) && !s.bAt[py * s.w + px]) { o.px = px; o.py = py; } }
    orderCompany(s, c, o); }
  if (kind === 'move' || kind === 'amove') keepTogether(cs, tx + 0.5, ty + 0.5); // a group order is one body: nobody arrives alone
}
/** Can this company walk to that tile at all? (Used to refuse an order instead of leaving troops standing.) */
export function canReach(s: State, c: Company, tx: number, ty: number) { const cx = Math.floor(c.x), cy = Math.floor(c.y); return (cx === tx && cy === ty) || findPath(s, c.owner, cx, cy, tx, ty).length > 0; }
function tileCost(s: State, owner: number, i: number): number {
  const t = s.terrain[i]; if (t === T.WATER) return Infinity;
  let c = t === T.GRASS || t === T.FERTILE ? 1 : 1.6;
  const id = s.bAt[i]; if (id) { const b = getB(s, id)!; if (b.owner === owner) return c; if (b.type === 'wall') return hostile(s, owner, b.owner) ? 30 : Infinity; c += 2; }
  return c;
}
// pathfinding scratch, reused between calls (a fresh full-map array per call was a large share of each tick): seen[i] === stamp marks this search's tiles
let PF = { n: 0, g: new Float32Array(0), f: new Float32Array(0), prev: new Int32Array(0), seen: new Int32Array(0), heap: new Int32Array(0), hk: new Float32Array(0), stamp: 0 };
/** A* over 8 neighbours (octile distance is a lower bound: every step costs at least 1, a diagonal at least 1.41), same costs as before. */
export function findPath(s: State, owner: number, sx: number, sy: number, tx: number, ty: number): number[] {
  const w = s.w, n = w * s.h, start = sy * w + sx, goal = ty * w + tx; if (start === goal) return [];
  if (PF.n !== n) PF = { n, g: new Float32Array(n), f: new Float32Array(n), prev: new Int32Array(n), seen: new Int32Array(n), heap: new Int32Array(n * 8 + 8), hk: new Float32Array(n * 8 + 8), stamp: 0 };
  const { g, f, prev, seen, heap, hk } = PF; const st = ++PF.stamp; let hn = 0;
  const hh = (i: number) => { const dx = Math.abs(i % w - tx), dy = Math.abs(((i / w) | 0) - ty); return dx + dy - 0.59 * Math.min(dx, dy); };
  const push = (i: number) => { let c = hn++; heap[c] = i; hk[c] = f[i]; while (c > 0) { const p = (c - 1) >> 1; if (hk[p] <= hk[c]) break; const t = heap[p]; heap[p] = heap[c]; heap[c] = t; const tk = hk[p]; hk[p] = hk[c]; hk[c] = tk; c = p; } };
  let topK = 0; const pop = () => { const top = heap[0]; topK = hk[0]; --hn; if (hn) { heap[0] = heap[hn]; hk[0] = hk[hn]; let p = 0; for (;;) { let m = p; const l = 2 * p + 1, r = l + 1; if (l < hn && hk[l] < hk[m]) m = l; if (r < hn && hk[r] < hk[m]) m = r; if (m === p) break; const t = heap[p]; heap[p] = heap[m]; heap[m] = t; const tk = hk[p]; hk[p] = hk[m]; hk[m] = tk; p = m; } } return top; };
  seen[start] = st; g[start] = 0; f[start] = hh(start); prev[start] = -1; push(start); let found = false;
  while (hn) {
    const i = pop(); if (i === goal) { found = true; break; } const x = i % w, y = (i / w) | 0, gi = g[i];
    if (topK > f[i] + 1e-4) continue; // a stale heap entry (the tile was reached more cheaply since)
    for (let d = 0; d < 8; d++) { const nx = x + N8[d][0], ny = y + N8[d][1]; if (nx < 0 || ny < 0 || nx >= w || ny >= s.h) continue; const j = ny * w + nx;
      let c = j === goal ? 1 : tileCost(s, owner, j); if (c === Infinity) continue;
      if (d >= 4) { if (s.terrain[y * w + nx] === T.WATER || s.terrain[ny * w + x] === T.WATER) continue; c *= 1.41; }
      const nd = gi + c; if (seen[j] !== st || nd < g[j]) { seen[j] = st; g[j] = nd; f[j] = nd + hh(j); prev[j] = i; if (hn >= heap.length) { const h2 = new Int32Array(heap.length * 2), k2 = new Float32Array(heap.length * 2); h2.set(heap); k2.set(hk); PF.heap = h2; PF.hk = k2; return findPath(s, owner, sx, sy, tx, ty); } push(j); } }
  }
  if (!found) return []; const path: number[] = []; for (let i = goal; i !== start; i = prev[i]) path.push(i); return path.reverse();
}
function hurtCompany(s: State, c: Company, dmg: number, by: number, src?: Company) {
  const k = c.owner >= 0 ? s.kingdoms[c.owner] : null; let flanked = false;
  if (src) { // the ground, the shield wall, a rout and the angle of the blow all change what lands
    const t = s.terrain[Math.floor(c.y) * s.w + Math.floor(c.x)], ranged = U[src.type].range > 1.5;
    if (ranged && t === T.FOREST) dmg *= TACT.forestCover; if (t === T.FORD) dmg *= TACT.fordExposed; if (walled(s, c)) { c.abSav = (c.abSav ?? 0) + dmg * (1 - TACT.wallTaken); dmg *= TACT.wallTaken; } if (c.route !== undefined) dmg *= TACT.routeTaken;
    flanked = isFlanked(s, c, src); if (flanked) { dmg *= TACT.flankDmg; if (s.time - (c.flank ?? -9) > 2) cev(s, 'flank', c); c.flank = s.time; }
    c.prevAtk = { id: src.id, a: Math.atan2(src.y - c.y, src.x - c.x), t: s.time };
  }
  c.hp -= dmg; c.fight = s.time; loseNerve(s, c, dmg / c.maxHp * 100 * TACT.morLoss * (flanked ? TACT.flankMor : 1) * (src ? 1 : 0.4)); /* arrows from walls frighten less than men at your flank */
  if (src) { c.hitBy = src.id; c.hitAt = s.time; if (k) k.alarm = { x: c.x, y: c.y, t: s.time }; } // a company under attack calls its neighbours
  if (c.hp <= 0) { const i = s.companies.indexOf(c); if (i >= 0) s.companies.splice(i, 1);
    if (!k) { if (by === 0) toast(s, 0, `Your men cut down the ${U[c.type].name.toLowerCase()}.`, 'good', Math.floor(c.x), Math.floor(c.y)); return; } // outlaws: no realm mourns them
    k.stats.losses++; k.weariness += by < 0 ? 1 : 4; if (by >= 0) s.kingdoms[by].stats.kills++; cev(s, 'kill', c);
    toast(s, c.owner, `Your ${U[c.type].name} were destroyed.`, 'bad', Math.floor(c.x), Math.floor(c.y)); }
}
/** Credit by damage share, not by the last blow: each realm's share of the damage, and the realm that earned the prize (the most damage). */
function shares(rec: Record<number, number> | undefined, last: number): { share: Map<number, number>; best: number } {
  const share = new Map<number, number>(); let tot = 0; if (rec) for (const key of Object.keys(rec)) { const v = rec[+key]; if (v > 0) { share.set(+key, v); tot += v; } }
  if (!tot) { share.set(last, 1); return { share, best: last }; } let best = last, bv = -1; for (const [o, v] of share) { share.set(o, v / tot); if (v > bv) { bv = v; best = o; } } return { share, best };
}
const addDmg = (x: { dmgBy?: Record<number, number> }, by: number, dmg: number) => { if (by < 0) return; const r = x.dmgBy ??= {}; r[by] = (r[by] ?? 0) + dmg; };
function hurtCamp(s: State, cp: Camp, dmg: number, by: number) {
  addDmg(cp, by, dmg); cp.hp -= dmg; if (cp.hp > 0 || !s.camps) return; const i = s.camps.indexOf(cp); if (i < 0) return; s.camps.splice(i, 1); s.campAt = s.time + OUTLAW.respawn + rnd(s) * OUTLAW.respawnRand;
  s.rubble.push({ x: cp.x, y: cp.y, t: s.time }); if (s.rubble.length > 30) s.rubble.shift();
  // the hoard is split by the damage each realm did; the camp (and any bounty) goes to whoever did the most
  const { share, best } = shares(cp.dmgBy, by); const finisher = by; by = best;
  const k = s.kingdoms[by]; if (!k) return; for (const [o, f] of share) { const ko = s.kingdoms[o]; if (ko) for (const r of RES) ko.res[r] += Math.round((OUTLAW.campLoot[r] ?? 0) * f); } k.stats.razed++;
  if (finisher !== by && (finisher === 0 || by === 0)) toast(s, 0, by === 0 ? `${s.kingdoms[finisher].name} struck the last blow, but the camp is yours: your men did ${Math.round((share.get(0) ?? 0) * 100)}% of the work.` : `${s.kingdoms[by].name} did most of the work on that camp, so the camp and any bounty are theirs; you get ${Math.round((share.get(0) ?? 0) * 100)}% of the hoard.`, 'info', cp.x, cp.y);
  if (s.bounty && s.bounty.camp === cp.id) { if (by === 0 && s.time <= s.bounty.until) { k.res.gold += s.bounty.gold; toast(s, 0, `The bounty is yours: +${s.bounty.gold} gold from the crown's sheriffs.`, 'good', cp.x, cp.y); } s.bounty = null; }
  chronicle(s, `${k.human ? 'You' : k.name} burned out a bandit camp.`, 'war');
  toast(s, by, `The bandit camp burns. ${(share.get(by) ?? 1) > 0.99 ? `Their hoard is yours: ${lootText(OUTLAW.campLoot)}` : `Your share of the hoard: ${Math.round((share.get(by) ?? 1) * 100)}%`}.`, 'good', cp.x, cp.y); if (by !== 0 && s.explored[cp.y * s.w + cp.x]) toast(s, 0, `${k.name} burned out a bandit camp.`, 'info', cp.x, cp.y);
}
const lootText = (c: Cost) => RES.filter(r => c[r]).map(r => `+${c[r]} ${r}`).join(', ');
function hurtBuilding(s: State, b: Building, dmg: number, by: number) {
  if (b.hp >= b.maxHp - 0.5) b.dmgBy = undefined; addDmg(b, by, dmg); // shares count from the moment it was last whole
  b.hp -= dmg; b.hurtAt = s.time; const k = s.kingdoms[b.owner]; k.alarm = { x: b.x + 0.5, y: b.y + 0.5, t: s.time }; // troops standing nearby come to its defence
  if (throttled(s, k, 'atk' + b.id, 20)) toast(s, b.owner, by < 0 ? `Bandits are pillaging your ${B[b.type].name}!` : `Your ${B[b.type].name} is under attack!`, 'bad', b.x, b.y);
  if (b.type === 'keep' && b.hp > 0 && b.hp < b.maxHp * 0.6 && !k.levied) { k.levied = true; const lv = k.human ? [3, 3, 2][s.difficulty] : 2; for (let i = 0; i < lv; i++) spawnCompany(s, k, i === 2 && has(k, 'fletching') ? 'archers' : 'militia'); toast(s, k.id, `Smiths, farmers and millers take up spears to defend the keep. ${lv === 3 ? 'Three' : 'Two'} companies of levies join you.`, 'warn', k.hx, k.hy, 'ev_laststand', 'The people rise!'); }
  // the folk of an outlying building take up arms too (the human realm, once every four minutes): one company of levies where it is attacked
  if (k.human && !s.headless && by >= 0 && b.type !== 'keep' && b.hp > 0 && b.hp < b.maxHp * 0.6 && k.pop >= 6 && throttled(s, k, 'levyOut', 240)) { const c = spawnCompany(s, k, 'militia'); c.x = b.x + 0.5; c.y = b.y + 1.2; c.order = { kind: 'guard', tx: b.x, ty: b.y + 1 < s.h ? b.y + 1 : b.y, k: -1, id: b.id }; k.pop -= 2; toast(s, k.id, `The folk of your ${B[b.type].name} take up spears: a company of levies stands to defend it.`, 'warn', b.x, b.y); }
  if (b.hp > 0) return;
  if (by < 0) { if (b.type === 'keep') { b.hp = 1; return; } k.stats.lost++; toast(s, b.owner, `Bandits burned your ${B[b.type].name} to the ground.`, 'bad', b.x, b.y); removeBuilding(s, b); return; } // outlaws never take a keep
  // the realm that did the most damage takes it (a keep, and its treasury), not whoever struck the last blow; plunder is split by share
  const { share, best } = shares(b.dmgBy, by); const finisher = by; if (b.type === 'keep' && s.kingdoms[best]?.alive && best !== b.owner) by = best;
  const atk = s.kingdoms[by]; atk.stats.razed++; for (const [o, f] of share) { const ko = s.kingdoms[o]; if (ko && o !== b.owner) ko.res.gold += Math.round((35 + 20 * ko.era) * f); } k.stats.lost++; k.weariness += 3;
  if (b.type === 'keep') { if (finisher !== by && (finisher === 0 || by === 0)) toast(s, 0, by === 0 ? `${s.kingdoms[finisher].name} tried to steal your siege with the last blow, but your men did ${Math.round((share.get(0) ?? 0) * 100)}% of the work: the keep is yours.` : `${s.kingdoms[by].name} did most of the work on that keep (${Math.round((share.get(by) ?? 0) * 100)}%), so it is theirs. Your share of the plunder: ${Math.round((share.get(0) ?? 0) * 100)}%.`, by === 0 ? 'good' : 'warn', b.x, b.y);
    eliminate(s, k, atk, share); return; }
  if (b.type === 'cathedral') chronicle(s, `${atk.name} pulled down ${k.name}'s unfinished cathedral.`, 'war');
  schoolBurned(s, k, b, atk); // economy: a school burned sets back The Flowering
  toast(s, by, `Your men razed a ${B[b.type].name}. +${35 + 20 * atk.era} gold in plunder.`, 'good', b.x, b.y);
  removeBuilding(s, b);
}
function eliminate(s: State, k: Kingdom, by: Kingdom, share?: Map<number, number>) {
  k.alive = false; chronicle(s, `${by.name} stormed the keep of ${k.name}. The realm is no more.`, 'war');
  // the victor carries off the treasury: conquest pays for the next war
  by.stats.keeps = (by.stats.keeps ?? 0) + 1;
  // the treasury is split by each besieger's share of the damage (the taker's share at least half)
  if (share && share.size > 1) for (const [o, f] of share) { const ko = s.kingdoms[o]; if (!ko || o === by.id || o === k.id || !ko.alive) continue; const g = Math.round((120 + 0.6 * k.res.gold) * f * 0.8); ko.res.gold += g; toast(s, o, `Your share of the plunder of ${k.name}'s keep: +${g} gold.`, 'good', k.hx, k.hy); }
  { const f = share && share.size > 1 ? Math.max(0.5, share.get(by.id) ?? 0.5) : 1; const loot = Math.round((120 + 0.6 * k.res.gold) * f); by.res.gold += loot; by.res.iron += Math.round(0.5 * k.res.iron * f); by.res.stone += Math.round(0.5 * k.res.stone * f); by.weariness = Math.max(0, by.weariness - 6); toast(s, by.id, `The treasury of ${k.name} is yours: +${loot} gold, and their stores of iron and stone.`, 'good', k.hx, k.hy); }
  toast(s, 0, k.human ? 'Your keep has fallen.' : `${k.name} has fallen to ${by.human ? 'your banners' : by.name}.`, k.human ? 'bad' : 'warn', k.hx, k.hy);
  for (const b of s.buildings.filter(b => b.owner === k.id)) removeBuilding(s, b);
  s.companies = s.companies.filter(c => c.owner !== k.id);
  for (const o of s.kingdoms) { s.war[k.id][o.id] = s.war[o.id][k.id] = 0; s.pact[k.id][o.id] = s.pact[o.id][k.id] = 0; }
  if (k.human && !s.headless) s.over = { winner: by.id, type: 'conquest', time: s.time, why: `${by.name} broke your walls and took your keep.` };
}
function moveToward(s: State, c: Company, tx: number, ty: number, cap = 99) {
  const cx = Math.floor(c.x), cy = Math.floor(c.y); const gx = Math.floor(tx), gy = Math.floor(ty); const spd = Math.min(U[c.type].speed, cap);
  if (cx === gx && cy === gy) { stepTo(c, tx, ty, spd * DT); return; }
  c.repath -= DT;
  if (!c.path.length || c.repath <= 0 || c.path[c.path.length - 1] !== gy * s.w + gx) {
    if (!c.path.length && c.noPath === gy * s.w + gx && c.repath > 0) return; // round 5: no way there was found a moment ago: do not search the whole map again every tick (it did, for each such company)
    c.path = findPath(s, c.owner, cx, cy, gx, gy); c.repath = 2.5; c.noPath = c.path.length ? undefined : gy * s.w + gx; }
  if (!c.path.length) return;
  let nxt = c.path[0]; if (nxt === cy * s.w + cx) { c.path.shift(); if (!c.path.length) return; nxt = c.path[0]; }
  const nb = s.bAt[nxt] ? getB(s, s.bAt[nxt]) : undefined;
  if (nb && nb.owner !== c.owner && nb.type === 'wall' && hostile(s, c.owner, nb.owner)) { strikeBuilding(s, c, nb); return; }
  const t = s.terrain[cy * s.w + cx]; const slow = (t === T.FOREST ? TACT.forestSlow : t === T.HILL ? TACT.hillSlow : t === T.FORD ? TACT.fordSlow : 1) * (c.route !== undefined ? TACT.routeSpeed : 1) * (c.type === 'knights' && abilityOn(s, c) ? CHARGE.speed : 1);
  stepTo(c, (nxt % s.w) + 0.5, Math.floor(nxt / s.w) + 0.5, spd * slow * DT);
}
function stepTo(c: Company, tx: number, ty: number, d: number) { const dx = tx - c.x, dy = ty - c.y, l = Math.hypot(dx, dy); if (l <= d) { c.x = tx; c.y = ty; } else { c.x += dx / l * d; c.y += dy / l * d; } }
const vigor = (c: Company) => 0.5 + 0.5 * c.hp / c.maxHp;
function strikeBuilding(s: State, c: Company, b: Building) { const k = c.owner >= 0 ? s.kingdoms[c.owner] : null; c.fight = s.time; hurtBuilding(s, b, U[c.type].bld * vigor(c) * (k ? atkMul(k) : 1) * (k && b.type === 'keep' ? 1 + 0.15 * Math.min(2, projOf(s, k.id, 'hold')) + SIEGE.works * (k.civic?.siege ?? 0) : 1) /* border holds: a staged siege */ * (c.type === 'siege' ? (k && k.era >= 3 ? 1.25 : 1) * (abilityOn(s, c) ? POTS : 1) /* fire pots */ : isFort(b.type) ? FORT_MUL : 1) * DT, c.owner); }
const holdHere = (c: Company) => { c.order = { kind: 'hold', tx: Math.floor(c.x), ty: Math.floor(c.y), k: -1 }; c.path = []; };
function strike(s: State, c: Company, foe: Company) {
  hurtCompany(s, foe, dps(s, c, foe) * DT, c.owner, c); c.fight = s.time; // see dps(): counters, studies, armoury, mail and the pace of fights (COMBAT.dmg)
  if (c.type === 'knights' && abilityOn(s, c) && c.chgHit !== c.ab && s.companies.includes(foe)) chargeHit(s, c, foe); // the first blow of a charge
}
// ---------- tactics: ground, flanks, nerve, routs and abilities (numbers in TACT, ABIL, VOLLEY, CHARGE in data.ts) ----------
const angDiff = (a: number, b: number) => { let d = Math.abs(a - b) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; return d * 180 / Math.PI; };
export const terrainOf = (s: State, c: { x: number; y: number }) => s.terrain[Math.floor(c.y) * s.w + Math.floor(c.x)];
/** Bowmen, brigands and engines standing on a hill shoot further and harder. */
export const onHillRanged = (s: State, c: Company) => U[c.type].range > 1.5 && terrainOf(s, c) === T.HILL;
export const rangeOf = (s: State, c: Company) => U[c.type].range + (onHillRanged(s, c) ? TACT.hillRange : 0);
export const abilityOn = (s: State, c: Company) => c.abOn !== undefined && s.time < c.abOn;
export const walled = (s: State, c: Company) => c.type === 'militia' && abilityOn(s, c);
/** Bowmen in the Defend stance, posted somewhere, shoot what comes into range and do not leave their ground (so a hill can be held). */
// round 6: bowmen posted on a hill hold it in any stance (they used to walk off it to chase or give ground, and the hill did nothing)
export const standsGround = (c: Company, s?: State) => U[c.type].range > 1.5 && c.type !== 'siege' && (c.stance === 1 || (!!s && TACT.hillHold && terrainOf(s, c) === T.HILL)) && (c.order.kind === 'hold' || c.order.kind === 'guard');
function cev(s: State, k: CombatEvent['k'], c: Company) { if (s.headless) return; const l = s.cev ??= []; l.push({ t: s.time, k, o: c.owner, ty: c.type, x: c.x, y: c.y }); if (l.length > 80) l.splice(0, l.length - 80); }
/** Struck from behind while it fights someone else, or from two sides at once. */
function isFlanked(s: State, c: Company, src: Company) {
  const a = Math.atan2(src.y - c.y, src.x - c.x);
  if (c.tgt !== undefined && c.tgt !== src.id) { const t = s.companies.find(e => e.id === c.tgt); if (t && angDiff(a, Math.atan2(t.y - c.y, t.x - c.x)) > TACT.flankAngle) return true; }
  const p = c.prevAtk; return !!p && p.id !== src.id && s.time - p.t < 1.5 && angDiff(a, p.a) > TACT.flankAngle;
}
function loseNerve(s: State, c: Company, v: number) {
  if (c.type === 'siege' || c.tut || c.hp <= 0) return; c.mor = Math.max(0, (c.mor ?? 100) - v);
  if (c.mor < TACT.breakAt && c.route === undefined) rout(s, c);
}
/** A company whose nerve is gone breaks and runs: yours to a rally behind the fight (where they rest and return, as in a fall-back), others home. */
function rout(s: State, c: Company) {
  c.route = s.time; c.tgt = undefined; c.abOn = undefined; c.abT = undefined; cev(s, 'route', c); const k = c.owner >= 0 ? s.kingdoms[c.owner] : null;
  if (!k) { const cp = s.camps?.find(x => x.id === c.camp); c.order = { kind: 'recall', tx: cp ? cp.x : (c.order.px ?? c.order.tx), ty: cp ? cp.y : (c.order.py ?? c.order.ty), k: -1 }; c.path = []; return; }
  const e = s.companies.find(x => x.id === c.hitBy); let dx = c.x - (e ? e.x : c.x), dy = c.y - (e ? e.y : c.y - 1); const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const hx = k.hx - c.x, hy = k.hy - c.y, hl = Math.hypot(hx, hy) || 1; const fx = dx * 0.5 + hx / hl * 0.5, fy = dy * 0.5 + hy / hl * 0.5, fl = Math.hypot(fx, fy) || 1; // away from the blow, and toward home
  const [rx, ry] = formationSlots(s, Math.max(0, Math.min(s.w - 1, Math.round(c.x + fx / fl * 7))), Math.max(0, Math.min(s.h - 1, Math.round(c.y + fy / fl * 7))), 1)[0];
  const o = c.order; const keep = o.kind !== 'recall' && o.kind !== 'move' && o.kind !== 'hold' ? { ...o } : c.resume;
  if (k.human) { c.resume = keep; c.rest = s.time; c.order = { kind: 'move', tx: rx, ty: ry, k: -1 }; } else c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 };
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
/** Use a company's ability. A volley needs a spot (tx,ty) within reach. Returns '' or why not. */
export function useAbility(s: State, c: Company, tx?: number, ty?: number): string {
  const why = abilityWhy(s, c); if (why) return why; const a = ABIL[c.type]!;
  if (a.id === 'volley') { if (tx === undefined || ty === undefined) return 'Pick a spot'; if (Math.hypot(tx - c.x, ty - c.y) > VOLLEY.reach + (onHillRanged(s, c) ? TACT.hillRange : 0)) return 'Too far'; c.abT = { x: tx, y: ty, t: s.time + a.dur }; }
  if (a.id === 'charge') { let t = s.companies.find(e => e.id === c.tgt && hostile(s, c.owner, e.owner)); if (!t) { let bd: number = CHARGE.reach; for (const e of s.companies) if (hostile(s, c.owner, e.owner)) { const d = Math.hypot(e.x - c.x, e.y - c.y); if (d < bd) { bd = d; t = e; } } }
    if (!t) return 'No foe within reach'; const prev = c.order.kind === 'attack' && c.order.tt === 'c' ? c.then : c.order.kind === 'hold' ? undefined : { ...c.order }; orderCompany(s, c, { kind: 'attack', tx: Math.floor(t.x), ty: Math.floor(t.y), k: t.owner, id: t.id, tt: 'c' }); c.then = prev; c.tgt = t.id; }
  c.ab = s.time + a.cd; c.abOn = s.time + a.dur; c.chgHit = undefined; c.abSav = c.abFort = c.abBrk = undefined; cev(s, a.id, c); return '';
}
function chargeHit(s: State, c: Company, foe: Company) {
  c.chgHit = c.ab; if (walled(s, foe)) { foe.abBrk = (foe.abBrk ?? 0) + 1; cev(s, 'shock', c); loseNerve(s, c, CHARGE.mor); hurtCompany(s, c, 12, foe.owner, foe); return; } // a charge breaks on a shield wall
  hurtCompany(s, foe, CHARGE.dmg * COUNTER.knights[foe.type] * vigor(c), c.owner, c); if (s.companies.includes(foe)) { cev(s, 'shock', foe); loseNerve(s, foe, CHARGE.mor); }
  for (const e of s.companies) if (e !== foe && e.owner === foe.owner && Math.hypot(e.x - foe.x, e.y - foe.y) < 1.3) loseNerve(s, e, CHARGE.splash);
}
/** A volley in the air lands; abilities run out. Called each tick before the company acts. */
function abilities(s: State, c: Company) {
  const v = c.abT; if (v && s.time >= v.t) { c.abT = undefined; c.fight = s.time; let hit = 0, harm = 0, broke = 0, walls = 0; for (const e of s.companies.slice()) if (hostile(s, c.owner, e.owner) && Math.hypot(e.x - v.x, e.y - v.y) <= VOLLEY.radius) { const hp0 = e.hp, rt = e.route; hurtCompany(s, e, VOLLEY.dmg * COUNTER.archers[e.type] * (onHillRanged(s, c) ? TACT.hillDmg : 1), c.owner, c); hit++; harm += hp0 - Math.max(0, e.hp); if (s.companies.includes(e)) loseNerve(s, e, VOLLEY.mor); if (rt === undefined && e.route !== undefined) broke++; }
    for (const b of s.buildings) if ((b.type === 'keep' || b.type === 'tower') && hostile(s, c.owner, b.owner) && Math.hypot(b.x + 0.5 - v.x, b.y + 0.5 - v.y) <= VOLLEY.radius + 0.6) { b.supp = s.time + VOLLEY.supp; walls++; }
    // round 5: say what it did, in one short line (your volleys only)
    if (c.owner === 0 && s.kingdoms[0].human && throttled(s, s.kingdoms[0], 'rdvol', 3)) toast(s, 0, hit || walls ? `Volley: ${hit ? `${hit} ${hit > 1 ? 'companies' : 'company'} hit for ${Math.round(harm)} harm${broke ? `, ${broke} broke and ran` : ''}` : 'no one under it'}${walls ? `${hit ? '; ' : ', but '}the ${walls > 1 ? 'walls\' archers' : 'archers on the wall'} keep their heads down for ${VOLLEY.supp} s (fire ${Math.round((1 - VOLLEY.suppFire) * 100)}% less)` : ''}.` : 'Volley: it fell on empty ground.', hit || walls ? 'good' : 'info', Math.floor(v.x), Math.floor(v.y)); }
  if (c.abOn !== undefined && s.time >= c.abOn) { c.abOn = undefined;
    if (c.type === 'militia') { const sv = Math.round(c.abSav ?? 0), fo = Math.round(c.abFort ?? 0), br = c.abBrk ?? 0; c.abSav = c.abFort = c.abBrk = undefined; // round 5: the shield wall is lowered: what it turned aside
      if (c.owner === 0 && s.kingdoms[0].human && (sv >= 1 || br) && throttled(s, s.kingdoms[0], 'rdwall', 3)) toast(s, 0, `Shield wall turned aside ${sv} harm${fo ? ` (${fo} of it arrows from the walls)` : ''}${br ? `${sv ? ' and' : ''} broke ${br > 1 ? br + ' charges' : 'a charge'}` : ''}.`, 'good', Math.floor(c.x), Math.floor(c.y)); } }
}
/** The spot within this bowman company's reach where a volley would catch the most foes (at least minN), or null. */
export function bestVolleySpot(s: State, c: Company, minN = 1): [number, number] | null {
  let best: [number, number] | null = null, bn = minN - 1; const reach = VOLLEY.reach + (onHillRanged(s, c) ? TACT.hillRange : 0);
  for (const e of s.companies) { if (!hostile(s, c.owner, e.owner) || Math.hypot(e.x - c.x, e.y - c.y) > reach) continue; let n = 1, sx = e.x, sy = e.y;
    for (const f of s.companies) if (f !== e && hostile(s, c.owner, f.owner) && Math.hypot(f.x - e.x, f.y - e.y) <= VOLLEY.radius * 0.8) { n++; sx += f.x; sy += f.y; }
    if (n > bn) { const cx = sx / n, cy = sy / n; const ok = Math.hypot(cx - c.x, cy - c.y) <= reach; bn = n; best = ok ? [cx, cy] : [e.x, e.y]; } }
  return best;
}
/** Rivals use abilities as a sensible player would: a wall against a coming charge, a volley into a clump, a charge at a target in reach, fire pots at a keep. */
/** Round 5: do the human's companies use their abilities on their own? (Army tab toggle; on by default for Squire and Knight.) */
export const autoAbOn = (s: State, k: Kingdom) => k.autoAb ?? AUTO_AB.byDiff[s.difficulty];
function aiAbility(s: State, c: Company, auto = false) {
  if ((s.tick + c.id) % 5 || !ABIL[c.type]) return;
  // your companies on their own: never while marching, called home, scouting, holding fire or binding wounds (an ability would stop or turn them)
  if (auto && (c.stance === 2 || c.rest !== undefined || ['move', 'recall', 'scout'].includes(c.order.kind))) return;
  // a rival needs a moment to see what is happening: abilities only after foes have been near for 2.5 s (Squire), 1.2 s (Knight), 0.5 s (King), so a phone player can answer the opening
  // under fire from the walls in an assault: spearmen lock shields, bowmen sweep the nearest wall-walk (King and Knight only)
  if ((auto || s.difficulty > 0) && s.time - (c.fortHit ?? -9) < 1.5 && (c.order.kind === 'assault' || c.order.kind === 'raid' || (auto && c.order.kind === 'attack')) && !abilityWhy(s, c)) { const id = ABIL[c.type]!.id;
    if (id === 'wall') { useAbility(s, c); return; }
    if (id === 'volley') { const reach = VOLLEY.reach + (onHillRanged(s, c) ? TACT.hillRange : 0); let fb: Building | undefined, bd = reach; for (const b of s.buildings) if ((b.type === 'keep' || b.type === 'tower') && hostile(s, c.owner, b.owner) && !(b.supp !== undefined && b.supp > s.time)) { const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (d < bd) { bd = d; fb = b; } }
      if (fb && !bestVolleySpot(s, c, 2)) { useAbility(s, c, fb.x + 0.5, fb.y + 0.5); return; } } }
  let near = false; for (const e of s.companies) if (Math.abs(e.x - c.x) < 6 && Math.abs(e.y - c.y) < 6 && hostile(s, c.owner, e.owner)) { near = true; break; }
  if (!near) { c.seen = undefined; return; } if (c.seen === undefined) c.seen = s.time; if (s.time - c.seen < (auto ? AUTO_AB.react : [2.5, 1.2, 0.5][s.difficulty]) || abilityWhy(s, c)) return;
  const id = ABIL[c.type]!.id;
  if (id === 'wall') { for (const e of s.companies) if (e.type === 'knights' && hostile(s, c.owner, e.owner) && Math.hypot(e.x - c.x, e.y - c.y) < (abilityOn(s, e) ? 3.5 : 1.8)) { useAbility(s, c); return; } return; }
  if (id === 'volley') { const best = bestVolleySpot(s, c, auto ? AUTO_AB.volleyN : s.difficulty === 2 ? 2 : 3); if (best) useAbility(s, c, best[0], best[1]); return; }
  if (id === 'charge') { if (auto && (c.stance ?? 0) !== 0) return; /* yours charge only in the Charge stance */ const t = s.companies.find(e => e.id === c.tgt); if (t && hostile(s, c.owner, t.owner) && !walled(s, t)) { const d = Math.hypot(t.x - c.x, t.y - c.y); if (d > 1.6 && d < 5.5) useAbility(s, c); } return; }
  if (id === 'pots' && c.order.kind === 'assault') { const tk = s.kingdoms[c.order.k], kp = tk ? getB(s, tk.keepId) : undefined; if (kp && Math.hypot(kp.x + 0.5 - c.x, kp.y + 0.5 - c.y) <= U.siege.range + 0.3) useAbility(s, c); }
}
// close with a foe and fight; archers give ground before melee troops instead of standing toe to toe
function engage(s: State, c: Company, foe: Company) {
  const def = U[c.type], fd = Math.hypot(foe.x - c.x, foe.y - c.y); c.tgt = foe.id;
  if (fd > rangeOf(s, c)) { if (!walled(s, c) && !standsGround(c, s)) moveToward(s, c, foe.x, foe.y); return; } // a shield wall does not step out of line; bowmen told to defend keep their ground (a hill)
  strike(s, c, foe);
  if (def.range > 1.5 && U[foe.type].range < 1.5 && fd < COMBAT.kiteAt && c.type !== 'siege') { const l = fd || 1, d = def.speed * COMBAT.kiteSpeed * DT, nx = c.x + (c.x - foe.x) / l * d, ny = c.y + (c.y - foe.y) / l * d; if (walkable(s, nx, ny) && !s.bAt[Math.floor(ny) * s.w + Math.floor(nx)]) { c.x = nx; c.y = ny; c.path = []; } }
}
// the best foe within R of the company (and within L of its post, or beside a cry for help): nearest, but reaching further for the troops it counters
function acquire(s: State, c: Company, R: number, ax: number, ay: number, L: number, al: { x: number; y: number } | null): Company | null {
  let best: Company | null = null, bs = 1e9;
  const RR = R + 1.5; for (const e of s.companies) { if (Math.abs(e.x - c.x) > RR || Math.abs(e.y - c.y) > RR || !hostile(s, c.owner, e.owner)) continue; const d = Math.hypot(e.x - c.x, e.y - c.y); if (d > R + (e.id === c.tgt ? 1.5 : 0)) continue; // a cheap box test first: most companies are far away
    if (Math.hypot(e.x - ax, e.y - ay) > L && !(al && Math.hypot(e.x - al.x, e.y - al.y) <= 4)) continue;
    const sc = d - COMBAT.counterPull * (COUNTER[c.type][e.type] - 1) - (e.id === c.tgt ? COMBAT.stick : 0); if (sc < bs) { bs = sc; best = e; } }
  return best;
}
// attack-move and patrol also fall on outlaw camps and, in wartime, on unfortified enemy buildings beside the road
function strikeNearby(s: State, c: Company): boolean {
  const def = U[c.type];
  if (s.camps) for (const cp of s.camps) if (cp.kind === 'camp') { const d = Math.hypot(cp.x + 0.5 - c.x, cp.y + 0.5 - c.y); if (d > 2.6) continue; if (d <= Math.max(def.range, 1.45)) { c.fight = s.time; hurtCamp(s, cp, def.bld * vigor(c) * atkMul(s.kingdoms[c.owner]) * DT, c.owner); } else moveToward(s, c, cp.x + 0.5, cp.y + 0.5); return true; }
  if (!s.war[c.owner].some(v => v)) return false;
  let tb: Building | undefined, bd = 2.2; for (const b of s.buildings) if (b.owner !== c.owner && s.war[c.owner][b.owner] && !isFort(b.type)) { const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (d < bd) { bd = d; tb = b; } }
  if (!tb) return false; if (bd <= Math.max(def.range, 1.45)) strikeBuilding(s, c, tb); else moveToward(s, c, tb.x + 0.5, tb.y + 0.5); return true;
}
// walk to a tile; a company that cannot get any nearer gives up and holds where it stands, instead of pushing at a wall or a shore forever
function marchTo(s: State, c: Company, tx: number, ty: number): boolean {
  if (Math.hypot(c.x - tx - 0.5, c.y - ty - 0.5) <= 0.3) return true; const px = c.x, py = c.y; moveToward(s, c, tx + 0.5, ty + 0.5, c.pace);
  if (px === c.x && py === c.y) { c.stuck = (c.stuck ?? 0) + DT; if (c.stuck > 3) { c.stuck = 0; return true; } } else c.stuck = 0; return false;
}
// outlaws: camp guards hold their lair, raiders pillage one building and ride home, everyone fights whoever comes close
function tickOutlaw(s: State, c: Company) {
  const def = U[c.type], o = c.order; const cp = s.camps ? s.camps.find(x => x.id === c.camp) : undefined; const hx = cp ? cp.x + 0.5 : (o.px ?? o.tx) + 0.5, hy = cp ? cp.y + 0.5 : (o.py ?? o.ty) + 0.5; // a band without a lair rides back where it came from
  if (o.kind === 'raid' && c.hp < c.maxHp * OUTLAW.flee) { c.order = { kind: 'recall', tx: Math.floor(hx), ty: Math.floor(hy), k: -1 }; c.path = []; }
  if (c.order.kind !== 'recall') { let foe: Company | null = null, fd = c.tut ? 1.6 : OUTLAW.sight;
    for (const e of s.companies) if (e.owner >= 0 && Math.abs(e.x - c.x) < fd + 1 && Math.abs(e.y - c.y) < fd + 1) { const d = Math.hypot(e.x - c.x, e.y - c.y); if (d < fd + (e.id === c.tgt ? 1 : 0) && (o.kind !== 'hold' || Math.hypot(e.x - hx, e.y - hy) <= OUTLAW.leash)) { fd = d; foe = e; } }
    if (foe) { engage(s, c, foe); return; } }
  c.tgt = undefined;
  if (c.order.kind === 'hold') { if (Math.hypot(c.x - o.tx - 0.5, c.y - o.ty - 0.5) > 0.3) moveToward(s, c, o.tx + 0.5, o.ty + 0.5); return; }
  if (c.order.kind === 'recall') { if (Math.hypot(c.x - hx, c.y - hy) > 0.8 && !marchTo(s, c, Math.floor(hx), Math.floor(hy))) return; const i = s.companies.indexOf(c); if (i >= 0) s.companies.splice(i, 1); return; }
  const b = o.id ? getB(s, o.id) : undefined; if (!b) { c.order = { kind: 'recall', tx: Math.floor(hx), ty: Math.floor(hy), k: -1 }; c.path = []; return; }
  if (Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y) > 1.45) { moveToward(s, c, b.x + 0.5, b.y + 0.5); return; }
  strikeBuilding(s, c, b); c.pill = (c.pill ?? 0) + DT;
  if (c.pill >= OUTLAW.pillage) { const k = s.kingdoms[b.owner]; const took: string[] = []; for (const r of RES) { const v = Math.min(k.res[r], OUTLAW.steal[r] ?? 0); if (v >= 1) { k.res[r] -= v; took.push(`${Math.round(v)} ${r}`); } }
    toast(s, b.owner, `Bandits rode off from your ${B[b.type].name}${took.length ? ' with ' + took.join(' and ') : ''}. Troops posted nearby would have stopped them.`, 'bad', b.x, b.y);
    c.order = { kind: 'recall', tx: Math.floor(hx), ty: Math.floor(hy), k: -1 }; c.path = []; }
}
const homeSlots = new WeakMap<Kingdom, { key: number; slots: [number, number][] }>(); // the home tiles, worked out again only when buildings come or go (it ran per recalled company per tick)
const homeRank = new WeakMap<State, { tick: number; r: Map<number, number> }>(); // each company's place among its realm's companies, once a tick
/** Each company called home gets its own tile beside the keep (its place among its realm's companies, COMBAT.homeSlots tiles), so a recalled army stands in formation, not in a pile. */
export function homeSlot(s: State, k: Kingdom, c: Company): [number, number] {
  const key = s.buildings.length * 100003 + k.hx * 997 + k.hy + (s.camps?.length ?? 0) * 7; let h = homeSlots.get(k); if (!h || h.key !== key) { h = { key, slots: formationSlots(s, k.hx, k.hy + 1, COMBAT.homeSlots, 6) }; homeSlots.set(k, h); } // a wider search (6 tiles), so a keep by the shore or the hills still has a tile for each
  let hr = homeRank.get(s); if (!hr || hr.tick !== s.tick) { const r = new Map<number, number>(), n: Record<number, number> = {}; for (const o of s.companies) if (o.owner >= 0) r.set(o.id, n[o.owner] = (n[o.owner] ?? -1) + 1); hr = { tick: s.tick, r }; homeRank.set(s, hr); }
  return h.slots[(hr.r.get(c.id) ?? c.id) % h.slots.length];
}
function tickCompany(s: State, c: Company) {
  abilities(s, c); nerve(s, c, c.owner >= 0 ? s.kingdoms[c.owner] : null); // tactics: a volley lands, abilities run out, nerve returns
  if (c.owner < 0) { tickOutlaw(s, c); return; }
  if (!s.kingdoms[c.owner].human || s.headless) aiAbility(s, c); else if (autoAbOn(s, s.kingdoms[c.owner])) aiAbility(s, c, true);
  const k = s.kingdoms[c.owner], def = U[c.type], o = c.order; const st = c.type === 'siege' ? 2 : c.stance ?? 0, agg = st === 0;
  if (Math.hypot(c.x - k.hx - 0.5, c.y - k.hy - 0.5) < 3.2 && s.time - c.fight > 4) c.hp = Math.min(c.maxHp, c.hp + 2.5 * DT);
  // a battered company resting at its field rally binds its wounds, then goes back to the raid or assault it left
  if (c.rest !== undefined) { if (s.time - c.fight > 5) c.hp = Math.min(c.maxHp, c.hp + COMBAT.fieldHeal * DT);
    if (c.hp >= c.maxHp * COMBAT.healed && c.resume && c.route === undefined && s.time - c.fight > 3) { const r = c.resume; c.rest = undefined; c.resume = undefined; c.order = r; c.path = []; if (k.human && throttled(s, k, 'rejoin', 15)) toast(s, k.id, `Your ${def.name} have bound their wounds and rejoin the ${r.kind === 'assault' ? 'assault' : 'raid'}.`, 'info', Math.floor(c.x), Math.floor(c.y)); }
    else if (!c.resume || (c.order.kind !== 'move' && c.order.kind !== 'hold')) c.rest = undefined; }
  if ((k.res.food <= 0 && k.rates.net.food < 0) || (k.res.gold <= 0 && k.rates.net.gold < 0)) { c.hp -= 0.8 * DT; if (c.hp <= 0) { hurtCompany(s, c, 1, -1); return; } if (throttled(s, k, 'desert', 40)) toast(s, k.id, 'Unpaid, unfed soldiers are deserting.', 'bad'); }
  // defensive stance: badly hurt troops fall back to the keep, heal, and return to what they were doing
  if (st === 1 && c.type !== 'siege' && c.hp < c.maxHp * COMBAT.fallback && o.kind !== 'recall') { const was = o.kind === 'raid' || o.kind === 'assault' || o.kind === 'attack' ? undefined : o; c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.resume = was; c.path = []; c.tgt = undefined; toast(s, k.id, `Your wounded ${def.name} are falling back to heal.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
  // a target the player pointed at: pursued whatever the stance
  if (o.kind === 'attack' && o.tt === 'c' && c.route === undefined) { const foe = s.companies.find(e => e.id === o.id); if (!foe || !hostile(s, c.owner, foe.owner)) { if (c.then) { c.order = c.then; c.then = undefined; c.path = []; } else holdHere(c); return; } o.tx = Math.floor(foe.x); o.ty = Math.floor(foe.y); engage(s, c, foe); return; }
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
    case 'recall': R = COMBAT.passSight; break;
    case 'scout': R = c.hitAt !== undefined && s.time - c.hitAt < 4 ? 0 : COMBAT.passSight; break; // a scout that has been struck rides on instead of trading blows
    case 'move': R = c.rest === undefined && c.hitAt !== undefined && s.time - c.hitAt < 2 ? def.range + 1.5 : 0; break; /* a company falling back to its rally does not turn to fight */ // on the march they only hit back
  }
  if (st === 2 || c.route !== undefined) R = 0; // a routing company only runs
  const al = R > 0 && (o.kind === 'hold' || o.kind === 'guard') && k.alarm && s.time - k.alarm.t < COMBAT.alarmFor && Math.hypot(k.alarm.x - ax, k.alarm.y - ay) <= (agg ? COMBAT.alarmAgg : COMBAT.alarmDef) ? k.alarm : null;
  const foe = R > 0 ? acquire(s, c, walled(s, c) || standsGround(c, s) ? rangeOf(s, c) + 0.4 : R, ax, ay, L, al) : null;
  if (foe) { engage(s, c, foe); return; }
  if (walled(s, c)) return; // a shield wall holds its ground until it is lowered
  c.tgt = undefined;
  if (al && !standsGround(c, s) && Math.hypot(c.x - al.x, c.y - al.y) > 1.5) { moveToward(s, c, al.x, al.y); return; } // bowmen holding a hill do not leave it for a cry for help
  if (o.kind === 'attack') { // an outlaw lair
    const cp = s.camps ? s.camps.find(x => x.id === o.id) : undefined; if (!cp) { holdHere(c); return; }
    const d = Math.hypot(cp.x + 0.5 - c.x, cp.y + 0.5 - c.y);
    if (cp.kind === 'ruin') { if (d > 0.8) { if (marchTo(s, c, cp.x, cp.y)) holdHere(c); } return; } // the hoard is taken once its guards are dead and a company stands on it
    if (d <= Math.max(def.range, 1.45)) { c.fight = s.time; hurtCamp(s, cp, def.bld * vigor(c) * atkMul(k) * DT, c.owner); } else moveToward(s, c, cp.x + 0.5, cp.y + 0.5); return;
  }
  // engines never fall back (they would hand the keep to whoever is still shooting); anyone within 3 tiles of the keep they storm holds on until 15%
  const atKeep = o.kind === 'assault' && (() => { const kb = s.kingdoms[o.k] ? getB(s, s.kingdoms[o.k].keepId) : undefined; return !!kb && Math.hypot(kb.x + 0.5 - c.x, kb.y + 0.5 - c.y) < 3; })();
  if (c.type !== 'siege' && c.hp < c.maxHp * (atKeep ? 0.15 : 0.3) && (o.kind === 'raid' || o.kind === 'assault')) {
    // yours fall back to a rally out of bowshot (the assault's form-up line), heal there and return; rivals' go home, where their ruler gives new orders
    const tk2 = s.kingdoms[o.k], tb = o.kind === 'assault' && tk2 ? getB(s, tk2.keepId) : undefined; const gx = tb ? tb.x : o.tx, gy = tb ? tb.y : o.ty;
    if (k.human) { const dx = k.hx - gx, dy = k.hy - gy, l = Math.hypot(dx, dy) || 1, back = o.kind === 'assault' ? COMBAT.formUp + 3 : 7 /* beyond a defender's leash, so they are not chased to the rally */; const [rx, ry] = formationSlots(s, Math.round(gx + dx / l * back), Math.round(gy + dy / l * back), 1)[0];
      c.resume = { ...o }; c.rest = s.time; c.order = { kind: 'move', tx: rx, ty: ry, k: -1 }; c.path = []; c.tgt = undefined; if (throttled(s, k, 'fallback', 12)) toast(s, k.id, `Your battered ${def.name} fall back to rally out of bowshot. They rejoin when their wounds are bound.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
    c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; toast(s, k.id, `Your battered ${def.name} are falling back.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
  if (o.kind === 'hold' || o.kind === 'guard') { if (o.kind === 'guard' && o.id && !getB(s, o.id)) o.kind = 'hold'; if (Math.hypot(c.x - o.tx - 0.5, c.y - o.ty - 0.5) > 0.3) moveToward(s, c, o.tx + 0.5, o.ty + 0.5); return; }
  if (o.kind === 'move' || o.kind === 'amove') { if (o.kind === 'amove' && R > 0 && strikeNearby(s, c)) return; if (marchTo(s, c, o.tx, o.ty)) holdHere(c); return; }
  if (o.kind === 'patrol') { if (R > 0 && strikeNearby(s, c)) return; const far = !!o.leg && o.px !== undefined && o.py !== undefined; if (marchTo(s, c, far ? o.px! : o.tx, far ? o.py! : o.ty)) o.leg = o.leg ? 0 : 1; return; }
  if (o.kind === 'recall') { const [hx2, hy2] = homeSlot(s, k, c); if (Math.hypot(c.x - hx2 - 0.5, c.y - hy2 - 0.5) > 0.6) moveToward(s, c, hx2 + 0.5, hy2 + 0.5); else if (!c.resume) c.order = { kind: 'hold', tx: hx2, ty: hy2, k: -1 }; else if (c.hp >= c.maxHp * COMBAT.healed) { c.order = c.resume; c.resume = undefined; c.path = []; } return; }
  if (o.kind === 'scout') {
    // scouts look, they do not fight: struck, they ride away from the blow, and badly hurt they go home to heal
    if (c.hitAt !== undefined && s.time - c.hitAt < DT * 1.5) {
      if (c.hp < c.maxHp * COMBAT.scoutFlee) { c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; if (throttled(s, k, 'scoutflee', 20)) toast(s, k.id, `Your ${def.name} scouts were mauled and are riding home.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
      const e = s.companies.find(x => x.id === c.hitBy); if (e) { const dx = c.x - e.x, dy = c.y - e.y, l = Math.hypot(dx, dy) || 1; const fx = Math.round(c.x + dx / l * 6), fy = Math.round(c.y + dy / l * 6);
        if (fx >= 1 && fy >= 1 && fx < s.w - 1 && fy < s.h - 1 && walkable(s, fx, fy) && Math.hypot(fx - o.tx, fy - o.ty) > 2) { o.tx = fx; o.ty = fy; c.path = []; c.repath = 0; if (k.human && throttled(s, k, 'scouthit', 20)) toast(s, k.id, `Your ${def.name} scouts were attacked and are pulling back.`, 'warn', Math.floor(c.x), Math.floor(c.y)); } }
    }
    if (o.tx < 0 || Math.hypot(c.x - o.tx - 0.5, c.y - o.ty - 0.5) < 0.6 || (c.repath <= 0 && !c.path.length && o.tx >= 0 && rnd(s) < 0.3)) {
      let best = -1, bs = -1e9;
      // known dangers are given a wide berth: bandit camps and ruins, and the keeps of realms at war with this one
      const danger: [number, number, number][] = []; if (s.camps) for (const cp of s.camps) if (!k.human || s.explored[cp.y * s.w + cp.x]) danger.push([cp.x, cp.y, 4.2]);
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
    if (!target) for (const b of s.buildings) if (b.owner === o.k && b.type !== 'keep' && Math.abs(b.x - o.tx) <= 3.6 && Math.abs(b.y - o.ty) <= 3.6) { const dt = Math.hypot(b.x - o.tx, b.y - o.ty); if (dt > 3.6) continue; const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y) + (b.type === 'wall' ? 6 : 0); if (d < bd) { bd = d; target = b; } }
    if (!target) { for (const b of s.buildings) if (b.owner === o.k && b.type !== 'keep' && b.type !== 'wall') { const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (d < 8 && d < bd) { bd = d; target = b; } } if (target) { o.tx = target.x; o.ty = target.y; } }
    if (!target) { c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; return; }
  }
  if (!target) return;
  const d = Math.hypot(target.x + 0.5 - c.x, target.y + 0.5 - c.y);
  // an assault forms up out of bowshot until its slow trebuchets arrive, instead of feeding the keep one company at a time
  if (o.kind === 'assault' && c.type !== 'siege' && k.human) { // yours wait further out, where you can see them gather ("Forming up" is drawn over them)
    if (d < COMBAT.formUp + 0.5 && d > 4.2) for (const e of s.companies) if (e.owner === c.owner && e.type === 'siege' && e.order.kind === 'assault' && e.order.k === o.k && Math.hypot(target.x + 0.5 - e.x, target.y + 0.5 - e.y) > COMBAT.formUp + 1.5) { c.form = s.time; return; }
  } else if (o.kind === 'assault' && c.type !== 'siege' && d < 6.5 && d > 4.2) { for (const e of s.companies) if (e.owner === c.owner && e.type === 'siege' && e.order.kind === 'assault' && e.order.k === o.k && Math.hypot(target.x + 0.5 - e.x, target.y + 0.5 - e.y) > 7.5) return; }
  if (d <= Math.max(def.range, 1.45)) strikeBuilding(s, c, target); else moveToward(s, c, target.x + 0.5, target.y + 0.5, c.pace);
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
  s.camps = []; const size = s.size as 'small' | 'medium' | 'large'; const nC = OUTLAW.camps[size] ?? 2, nR = OUTLAW.ruins[size] ?? 2;
  for (let i = 0; i < nC + nR; i++) { const at = freeSpot(s, 80); if (!at) continue; const camp = i < nC;
    s.camps.push({ id: s.nextId++, kind: camp ? 'camp' : 'ruin', x: at[0], y: at[1], hp: OUTLAW.campHp, maxHp: OUTLAW.campHp, next: Math.max(s.time, 0) + OUTLAW.firstRaid + i * 35 + rnd(s) * 50, gar: 0 }); }
}
function spawnOutlaw(s: State, type: UType, x: number, y: number, order: Order, camp: number): Company {
  const c: Company = { id: s.nextId++, owner: -1, type, x: x + 0.5 + (rnd(s) - 0.5) * 0.8, y: y + 0.9 + rnd(s) * 0.4, hp: U[type].hp, maxHp: U[type].hp, order, path: [], repath: 0, fight: 0, camp };
  s.companies.push(c); return c;
}
/** The tutorial's guaranteed first target: one feeble bandit scout, standing a few tiles from the player's keep. */
export function spawnTutorialBandit(s: State): Company | null {
  const old = s.companies.find(c => c.tut); if (old) return old; const k = s.kingdoms[0]; let at: [number, number] | null = null, bd = 1e9;
  for (let y = k.hy - 5; y <= k.hy + 5; y++) for (let x = k.hx - 5; x <= k.hx + 5; x++) { if (!walkable(s, x, y) || s.bAt[y * s.w + x] || s.terrain[y * s.w + x] === T.FOREST) continue; const d = Math.abs(Math.hypot(x - k.hx, y - k.hy - 1) - 3.6) + (y < k.hy ? 0.6 : 0); if (d < bd && findPath(s, 0, k.hx, k.hy + 1, x, y).length) { bd = d; at = [x, y]; } }
  if (!at) return null; const c = spawnOutlaw(s, 'bandits', at[0], at[1], { kind: 'hold', tx: at[0], ty: at[1], k: -1 }, 0); c.x = at[0] + 0.5; c.y = at[1] + 0.5; c.hp = c.maxHp = OUTLAW.tutorial.hp; c.tut = true; return c;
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
  if (s.campAt && s.time >= s.campAt) { s.campAt = 0; const size = s.size as 'small' | 'medium' | 'large'; const want = OUTLAW.camps[size] ?? 2; if (camps.filter(c => c.kind === 'camp').length < want) { const at = freeSpot(s, 80); if (at) camps.push({ id: s.nextId++, kind: 'camp', x: at[0], y: at[1], hp: OUTLAW.campHp, maxHp: OUTLAW.campHp, next: s.time + OUTLAW.raidEvery[1], gar: 0 });
    if (camps.filter(c => c.kind === 'camp').length < want) s.campAt = s.time + OUTLAW.respawn + rnd(s) * OUTLAW.respawnRand; } } // two camps burned close together are both replaced, one after the other
  if (!s.headless && s.kingdoms[0].alive && s.kingdoms[0].human && s.tut < 0) { probes(s); bounties(s); }
}
/** After the grace period, free companies in a rival's pay probe the human realm's border. They are outlaws: hostile to all, and no war is declared. */
function probes(s: State) {
  const k = s.kingdoms[0]; if (s.time < s.graceUntil + OUTLAW.probeFirst) return; if (s.probeAt === undefined) { s.probeAt = s.time; return; } if (s.time < s.probeAt) return;
  s.probeAt = s.time + OUTLAW.probeEvery[0] + rnd(s) * (OUTLAW.probeEvery[1] - OUTLAW.probeEvery[0]);
  const rivals = s.kingdoms.filter(o => o.alive && o.id !== 0 && !s.pact[0][o.id]); if (!rivals.length) return;
  const by = rivals.sort((a, b) => s.rel[a.id][0] - s.rel[b.id][0])[0]; // the rival who likes you least pays for it
  // their target: an outlying building on the side facing the paymaster
  let tb: Building | undefined, bs = -1e9; for (const b of s.buildings) if (b.owner === 0 && !isFort(b.type) && isDone(b)) { const sc = -Math.hypot(b.x - by.hx, b.y - by.hy) + Math.hypot(b.x - k.hx, b.y - k.hy) * 0.6; if (sc > bs) { bs = sc; tb = b; } }
  if (!tb) return; const dx = by.hx - tb.x, dy = by.hy - tb.y, l = Math.hypot(dx, dy) || 1; let at: [number, number] | null = null;
  for (let r = 9; r >= 5 && !at; r--) { const x = Math.round(tb.x + dx / l * r), y = Math.round(tb.y + dy / l * r); if (x >= 1 && y >= 1 && x < s.w - 1 && y < s.h - 1 && walkable(s, x, y) && !s.bAt[y * s.w + x] && findPath(s, -1, x, y, tb.x, tb.y).length) at = [x, y]; }
  if (!at) return; const n = Math.min(OUTLAW.probeMax, 2 + Math.floor((s.time - s.graceUntil) / OUTLAW.probeGrow));
  for (let i = 0; i < n; i++) { const c = spawnOutlaw(s, i % 3 === 1 ? 'brigands' : 'bandits', at[0], at[1], { kind: 'raid', tx: tb.x, ty: tb.y, k: 0, id: tb.id, px: at[0], py: at[1] }, -1); c.paid = by.id; }
  toast(s, 0, `${n} free companies in ${by.name}'s pay are probing your border, riding for your ${B[tb.type].name}. They are outlaws: fight them without a war.`, 'warn', tb.x, tb.y);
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
export function projectOf(s: State, k: Kingdom) { const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral'); const cath = c ? (c.stage + Math.max(0, c.prog)) / CATHEDRAL_STAGES : 0; return k.researching === 'the_flowering' && 0.5 + 0.5 * k.rprog / techCost(s, 'the_flowering') >= cath ? 'Flowering' : 'cathedral'; }
/** The project in the words the rest of the game uses: "Flowering 50%" (as Learn shows it) or "cathedral at stage 3 of 5". */
export function projectText(s: State, k: Kingdom) { if (projectOf(s, k) === 'Flowering') return `Flowering (${Math.floor(k.rprog / techCost(s, 'the_flowering') * 100)}% done)`; const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral'); return `cathedral (stage ${c ? c.stage : 0} of ${CATHEDRAL_STAGES})`; }
/** why: the reason, told to the human when a rival declares on them. */
export function declareWar(s: State, a: number, b: number, why = '') {
  if (a === b || s.war[a][b]) return;
  // two rivals do not pile onto the human realm in the same breath: a second declaration waits three minutes after the first
  if (b === 0 && a !== 0 && !s.headless && s.kingdoms[0].human && s.kingdoms.some(o => o.id !== a && o.id !== 0 && s.war[o.id][0] && s.time - s.warSince[o.id][0] < 180)) return; const A = s.kingdoms[a], Bk = s.kingdoms[b]; const hadPact = !!s.pact[a][b], inTruce = s.time < s.truce[a][b];
  if (s.pact[a][b]) { s.pact[a][b] = s.pact[b][a] = 0; for (const o of s.kingdoms) if (o.id !== a) { s.rel[o.id][a] -= 20; s.rel[a][o.id] -= 20; } chronicle(s, `${A.name} tore up its pact with ${Bk.name}.`, 'war'); }
  // breaking a truce is remembered by every court
  if (a === 0 && inTruce) for (const o of s.kingdoms) if (o.id !== 0 && o.id !== b && o.alive) noteRel(s, o.id, -15, `You broke your truce with ${Bk.name}`);
  if (a === 0 && hadPact) for (const o of s.kingdoms) if (o.id !== 0 && o.id !== b && o.alive) noteRel(s, o.id, 0, `You tore up your pact with ${Bk.name}`);
  if (b === 0 && a !== 0) s.warOnHuman ??= s.time;
  s.war[a][b] = s.war[b][a] = 1; s.warSince[a][b] = s.warSince[b][a] = s.time; s.rel[a][b] = s.rel[b][a] = -60; s.truce[a][b] = s.truce[b][a] = 0;
  if (a === 0) noteRel(s, b, 0, inTruce ? 'You broke the truce and declared war' : 'You declared war'); else if (b === 0) noteRel(s, a, 0, why ? `War: ${why.replace(/\.$/, '')}` : 'They declared war');
  if (A.ai.wary && A.ai.wary.k === b) A.ai.wary = undefined;
  chronicle(s, `${A.name} declared war on ${Bk.name}.`, 'war');
  if (b === 0) toast(s, 0, `${A.name} has declared war on you!${hadPact ? ' They have torn up your trade pact.' : ''}${why ? ' ' + why : ''}`, 'bad', A.hx, A.hy); else if (a !== 0) toast(s, 0, `${A.name} declared war on ${Bk.name}.`, 'info');
  else toast(s, 0, `You are now at war with ${Bk.name}.${hadPact ? ' Your trade pact is torn up, and every court trusts you less.' : ''}${inTruce ? ' You broke a truce: every court trusts you less.' : ''} Their troops will be attacked on sight.`, 'bad', Bk.hx, Bk.hy);
}
export function makePeace(s: State, a: number, b: number, truce = 180) {
  if (!s.war[a][b]) return; s.war[a][b] = s.war[b][a] = 0; s.rel[a][b] = s.rel[b][a] = -10; s.truce[a][b] = s.truce[b][a] = s.time + truce;
  if (a === 0 || b === 0) noteRel(s, a || b, 0, `Peace, with a truce of ${Math.round(truce / 60)} minutes`);
  chronicle(s, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} made peace.`, 'peace');
  if (a !== 0 && b !== 0) toast(s, 0, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} made peace.`, 'info');
}
export function threat(s: State, k: Kingdom): number {
  const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
  const cath = c ? (c.stage + (c.prog > 0 ? c.prog : 0)) / CATHEDRAL_STAGES : 0;
  const flow = k.researching === 'the_flowering' ? 0.5 + 0.5 * k.rprog / techCost(s, 'the_flowering') : 0;
  return Math.max(cath, flow);
}
/** '' if ruler k will make peace with other now; otherwise the honest reason (written for a human asking). */
export function peaceVerdict(s: State, k: Kingdom, other: Kingdom): string {
  const dur = s.time - s.warSince[k.id][other.id], R = k.ruler; if (dur < 60) return `${R} will hear no envoy while the war is barely a minute old. Ask again in ${Math.ceil(60 - dur)}s.`;
  if (s.difficulty === 0 && dur > 180) return ''; // a forgiving rival does not keep a war going for long
  const th = threat(s, other); if (s.difficulty > 0 && th >= 0.55) return `${R} will not make peace while your ${projectText(s, other)} stands so close to victory. Buy peace with gold, or wait until they have done it damage.`;
  const mine = strength(s, k.id), theirs = strength(s, other.id);
  if (k.personality === 'merchant') return dur > 90 ? '' : `${R} wants this war to cost you something first. Ask again in ${Math.ceil(90 - dur)}s, or buy peace now.`;
  if (k.personality === 'warlord') return mine < 0.7 * theirs || dur > 420 ? '' : `${R}'s army is ${mine > theirs ? 'stronger than yours' : 'a match for yours'} and they mean to use it. They yield once their army falls below 70% of yours, or after ${fmtTime(420 - dur)} more of war.`;
  return mine < theirs || dur > 300 ? '' : `${R} still fields the stronger army. They yield once yours outmatches theirs, or after ${fmtTime(300 - dur)} more of war.`;
}
export function aiWantsPeace(s: State, k: Kingdom, other: Kingdom): boolean { return !peaceVerdict(s, k, other); }
export function proposePeace(s: State, from: Kingdom, to: Kingdom): boolean { if (!s.war[from.id][to.id]) return false; if (to.human && !s.headless) return false; if (aiWantsPeace(s, to, from)) { makePeace(s, from.id, to.id); if (from.id === 0) noteRel(s, to.id, 3, 'Accepted your envoy'); return true; } return false; }
/** Gold that buys peace at once, whatever the war: dearer when you lead the race or when their army is the stronger, and each time you buy it. */
export function peacePrice(s: State, from: Kingdom, to: Kingdom): number {
  const ratio = Math.max(0.7, Math.min(2, (strength(s, to.id) + 3) / (strength(s, from.id) + 3))); const lead = threat(s, from) >= 0.45 ? 1.6 : 1;
  const pm = to.personality === 'merchant' ? 0.7 : to.personality === 'warlord' ? 1.3 : 1;
  const p = Math.round((60 + 40 * to.era + 0.25 * from.res.gold) * ratio * lead * pm * (1 + 0.25 * (to.ai.sold ?? 0)) / 5) * 5;
  // a realm that has lost most of its buildings can still buy its way out: never more than 60% of what is in its purse (and at least 20 gold)
  const left = s.buildings.filter(b => b.owner === from.id).length; if (from.human && left < from.stats.built * 0.45) return Math.max(20, Math.min(p, Math.round(from.res.gold * 0.6 / 5) * 5));
  return p;
}
export function buyPeace(s: State, from: Kingdom, to: Kingdom): string {
  if (!s.war[from.id][to.id]) return 'You are not at war.'; const p = peacePrice(s, from, to); if (from.res.gold < p) return `${to.ruler} wants ${p} gold for peace. You have ${Math.floor(from.res.gold)}.`;
  from.res.gold -= p; to.res.gold += p; to.ai.sold = (to.ai.sold ?? 0) + 1; makePeace(s, from.id, to.id, 240); noteRel(s, to.id, 5, `You bought peace for ${p} gold`); return '';
}
/** What a league against the human asks to stand down: dear, and dearer each time one is bought off. */
export function leaguePrice(s: State, members: Kingdom[], L: Kingdom): number {
  const era = Math.max(0, ...members.map(o => o.era)), mul = 1 + 0.75 * (s.coalPaid ?? 0);
  return Math.round(((80 + 60 * era) * members.length * mul + 0.3 * L.res.gold) / 5) * 5; // a full purse pays more: gold must stay a dilemma
}
/** A court close to winning itself (60%+ of the way) will not be bought out of a league: it marches, and takes nothing. */
export const racing = (s: State, o: Kingdom) => threat(s, o) >= 0.6;
/** Buy one court out of a league against you: a truce, so it stays out until the truce runs out. */
export function buyOut(s: State, me: Kingdom, o: Kingdom, truce = 180): string {
  if (!o.ai.wary || o.ai.wary.k !== me.id) return `${o.name} is not arming against you.`; if (racing(s, o)) return `${o.name} is close to its own ${projectOf(s, o)}: no price will keep it at home, and none of your gold will help it finish.`; const p = leaguePrice(s, [o], me);
  if (me.res.gold < p) return `${o.ruler} wants ${p} gold to stand down. You have ${Math.floor(me.res.gold)}.`;
  me.res.gold -= p; o.res.gold += p; o.ai.wary = undefined; s.truce[me.id][o.id] = s.truce[o.id][me.id] = s.time + truce; s.coalPaid = (s.coalPaid ?? 0) + 1; noteRel(s, o.id, 5, `You paid ${p} gold to keep them out of a league`); return '';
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
  const cap = from.human ? Math.max(STALL.floor + STALL.floorEra * to.era, (from.goldGross ?? 0) * 60 * STALL.incomeMins) : Infinity; // round 6: for the player, never more than a few minutes of income (rivals pay as before)
  return Math.round(Math.min(raw, cap) / 5) * 5; }
/** Round 6: bribing the garrison of a court at war with you (the Sword road's gold sink). */
export function bribePrice(s: State, from: Kingdom, to: Kingdom) { const n = (from.buys?.bribe ?? []).filter(t => s.time - t < BRIBE.decay).length; return Math.round((BRIBE.gold + BRIBE.perEra * to.era) * s.pace * (1 + BRIBE.rise * n) / 5) * 5; }
function bribeEffects(s: State, to: Kingdom) { const keep = getB(s, to.keepId); const cut = keep ? Math.max(0, Math.min(keep.hp - keep.maxHp * BRIBE.floorHp, keep.maxHp * BRIBE.hp)) : 0;
  const home = companiesOf(s, to.id).filter(c => c.type !== 'siege' && Math.hypot(c.x - to.hx, c.y - to.hy) < BRIBE.home).slice(0, BRIBE.desert); return { keep, cut, home, levy: !to.levied }; }
export function bribeWhy(s: State, from: Kingdom, to: Kingdom): string {
  if (!to.alive) return `${to.name} has already fallen.`; if (!s.war[from.id][to.id]) return `You are not at war with ${to.name}: bribing its garrison is a weapon of war.`;
  if (s.time - (to.ai.bribedAt ?? -1e9) < BRIBE.gap) return `${to.name}'s captains are still hanging the last turncoats. Try again in ${Math.ceil(BRIBE.gap - (s.time - to.ai.bribedAt!))}s.`;
  const e = bribeEffects(s, to); if (!e.levy && e.cut < 1 && !e.home.length) return `${to.name}'s keep has nothing left to sell: its levy is spent, its gate already broken and no company stands at home.`;
  const p = bribePrice(s, from, to); if (from.res.gold < p) return `The garrison's captains ask ${p} gold. You have ${Math.floor(from.res.gold)}.`; return '';
}
export function bribeGarrison(s: State, from: Kingdom, to: Kingdom): string {
  const why = bribeWhy(s, from, to); if (why) return why; const p = bribePrice(s, from, to), e = bribeEffects(s, to); from.res.gold -= p; ((from.buys ??= {}).bribe ??= []).push(s.time); to.ai.bribedAt = s.time;
  const what: string[] = []; if (e.levy) { to.levied = true; what.push('its levy will not answer the keep\'s call'); }
  if (e.keep && e.cut >= 1) { e.keep.hp -= e.cut; what.push(`the gate is left unbarred (the keep loses ${Math.round(e.cut / e.keep.maxHp * 100)}% of its strength until it is mended)`); }
  for (const q of e.home) { const i = s.companies.indexOf(q); if (i >= 0) s.companies.splice(i, 1); } if (e.home.length) what.push(e.home.length === 1 ? 'a company at home deserts' : `${e.home.length} companies at home desert`);
  chronicle(s, `${from.human ? 'Your' : from.name + '\'s'} gold bought ${to.name}'s garrison: ${what.join(', ')}.`, 'war');
  if (to.id === 0) toast(s, 0, `${from.name} bribed your garrison: ${what.join(', ').replace(/its /g, 'your ')}.`, 'bad', to.hx, to.hy);
  return what.join(', ');
}
/** What a court is racing toward, for saboteurs: its Flowering, its cathedral stage, or (on the Sword road) its siege train. */
export function stallTarget(s: State, to: Kingdom): 'Flowering' | 'cathedral' | 'army' | '' {
  const c = s.buildings.find(b => b.owner === to.id && b.type === 'cathedral'), fl = to.researching === 'the_flowering', cath = !!c && c.prog > 0.05 && c.stage < CATHEDRAL_STAGES;
  if (fl && (!cath || projectOf(s, to) === 'Flowering')) return 'Flowering'; if (cath) return 'cathedral';
  const army = companiesOf(s, to.id); if ((to.ai.aim === 'conquest' || (to.stats.keeps ?? 0) > 0) && (army.some(q => q.type === 'siege') || army.length >= 3)) return 'army';
  return '';
}
export function stallWhy(s: State, from: Kingdom, to: Kingdom): string {
  if (!stallTarget(s, to)) { const c = s.buildings.find(b => b.owner === to.id && b.type === 'cathedral'); return c ? `${to.name}'s masons are idle between stages: there is nothing to stall right now.` : `${to.name} has no great work or siege train under way.`; }
  if (s.time - (to.ai.stallAt ?? -1e9) < 120) return `${to.name} is still hunting the last saboteurs. Try again in ${Math.ceil(120 - (s.time - to.ai.stallAt!))}s.`;
  const p = stallPrice(s, from, to); if (from.res.gold < p) return `Saboteurs ask ${p} gold. You have ${Math.floor(from.res.gold)}.`; return '';
}
/** Seconds of the racer's own progress a price buys: about 1.5 minutes for the smallest bribe, 3 to 4 for a big purse, never more than 5. */
export const stallSecs = (s: State, to: Kingdom, price: number) => Math.min(300, 75 + 0.07 * price / (1 + 0.5 * (to.ai.stalled ?? 0)));
export function stallProject(s: State, from: Kingdom, to: Kingdom, paid = 0 /* already paid elsewhere (the alliance card): no price, no cooldown */): string {
  const why = paid ? (stallTarget(s, to) ? '' : `${to.name} has nothing under way to sabotage.`) : stallWhy(s, from, to); if (why) return why; const p = paid || stallPrice(s, from, to), secs = stallSecs(s, to, p), tgt = stallTarget(s, to);
  if (!paid) from.res.gold -= p; to.ai.stalled = (to.ai.stalled ?? 0) + 1; to.ai.stallAt = s.time;
  const c = s.buildings.find(b => b.owner === to.id && b.type === 'cathedral'); const m = Math.round(secs / 60 * 10) / 10; let what: string;
  if (tgt === 'Flowering') { const cut = Math.max(0, to.rates?.learning ?? 0) * secs * FLOWER.stall; to.rprog = Math.max(0, to.rprog - cut); what = `their scholars lose about ${m} minutes of work on The Flowering`; }
  else if (tgt === 'cathedral') { c!.prog = Math.max(0, c!.prog - secs / Math.max(30, stageSecs(s, to))); what = `their masons lose about ${m} minutes on the cathedral`; }
  else { // a siege train: engines burned in their sheds, or a company bribed to desert
    const army = companiesOf(s, to.id), n = secs >= 180 ? 2 : 1; const gone = army.filter(q => q.type === 'siege').slice(0, n); for (const q of army) if (gone.length < n && q.type !== 'siege' && !gone.includes(q)) gone.push(q);
    for (const q of gone) { const i = s.companies.indexOf(q); if (i >= 0) s.companies.splice(i, 1); }
    what = gone.some(q => q.type === 'siege') ? `${gone.filter(q => q.type === 'siege').length === 1 ? 'a trebuchet burns' : 'two trebuchets burn'} in their sheds${gone.some(q => q.type !== 'siege') ? ' and a company deserts' : ''}` : `${gone.length === 1 ? 'a company deserts' : 'two companies desert'} their banner`; }
  if (from.id === 0) noteRel(s, to.id, -8, 'Suspects your hand in their troubles'); else if (to.id === 0) noteRel(s, from.id, 0, 'Paid saboteurs against you');
  else { s.rel[to.id][from.id] -= 8; s.rel[from.id][to.id] -= 8; }
  chronicle(s, `Saboteurs paid by ${from.human ? 'you' : from.name} struck ${to.human ? 'your realm' : to.name}: ${what}.`, 'war');
  if (to.id === 0) toast(s, 0, `Saboteurs paid by ${from.name} struck: ${what.replace(/their/g, 'your')}. Goodwill (gifts in Realm) makes it harder to buy them.`, 'bad', c ? c.x : to.hx, c ? c.y : to.hy);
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
  const t = pactTerms(s, from, to); if (!t.ok) return false;
  from.res.gold -= t.price; to.res.gold += t.price; signPact(s, from.id, to.id); if (from.id === 0) noteRel(s, to.id, 0, 'Signed a trade pact with you'); return true;
}
export function signPact(s: State, a: number, b: number) { s.pact[a][b] = s.pact[b][a] = 1; s.rel[a][b] += 15; s.rel[b][a] += 15; chronicle(s, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} signed a trade pact.`, 'peace'); }

// ---------- decisions put to the player ----------
/** The human joins the courts' war on a runaway rival court: war on the leader, a subsidy from the allies, and their goodwill. */
function joinAlliance(s: State, k: Kingdom, d: any): string {
  const L = s.kingdoms[d.k]; if (!L.alive) return `${L.name} has already fallen.`; if (!s.war[0][L.id]) declareWar(s, 0, L.id);
  let got = 0; for (const i of d.ks as number[]) { const o = s.kingdoms[i]; if (!o.alive) continue; const g = Math.min(Math.floor(o.res.gold * 0.5), ALLY.subsidy + ALLY.perEra * o.era); o.res.gold -= g; got += g; noteRel(s, i, ALLY.rel, `You joined the alliance against ${L.name}`); s.truce[0][i] = s.truce[i][0] = Math.max(s.truce[0][i], s.time + ALLY.truce); }
  k.res.gold += got; chronicle(s, `You joined the alliance against ${L.name}.`, 'war');
  return `You join the alliance against ${L.name}${got ? `; the allies send ${got} gold for the war` : ''}. ${projectOf(s, L) === 'Flowering' && L.researching === 'the_flowering' ? 'Burn their universities and monasteries: each one burned undoes part of The Flowering.' : (L.stats.keeps ?? 0) > 0 && threat(s, L) < 0.45 ? 'Keep its army busy: raid its farms and barracks.' : 'Raze the cathedral site: it sends the masons back to the last stage.'}`;
}
/** Gold sent to the allies instead of troops: saboteurs strike the leader at once (a war of others' making, paid by you). */
function fundAlliance(s: State, k: Kingdom, L: Kingdom, gold: number): string {
  if (!stallTarget(s, L)) { k.res.gold += gold; return `${L.name} has nothing under way to sabotage just now: your gold stays in your treasury.`; }
  return `Your ${gold} gold pays the allies' saboteurs: ${stallProject(s, k, L, gold).replace(/^their/, `${L.name}'s`)}.`;
}
export interface EventDef { title: string; text: (s: State, d: any) => string; choices: { label: string; cost?: Cost; costFn?: (d: any) => Cost; hint: string; run: (s: State, k: Kingdom, d: any) => string }[]; ok?: (s: State, k: Kingdom) => boolean; pic?: string /* picture other than ev_<id> */; }
function buyLeague(s: State, k: Kingdom | undefined, d: any): string {
  // only the courts that take the price stand down; a court close to its own victory takes nothing and marches anyway
  const pay = (d.pay ?? d.ks) as number[], gold = k === undefined ? 0 : (d.gold ? d.amount ?? 0 : 0);
  for (const id of pay) { const o = s.kingdoms[id]; if (!o.alive) continue; s.truce[0][id] = s.truce[id][0] = s.time + d.truce; o.ai.wary = undefined; o.res.gold += Math.round(gold / pay.length); noteRel(s, id, 5, 'You paid them to stay out of a league'); }
  s.coalPaid = (s.coalPaid ?? 0) + 1; s.leagueAt = undefined; chronicle(s, 'You bought off a league of rival courts.', 'peace');
  return `They take your price and stand down for ${Math.round(d.truce / 60)} minutes. If you still lead when it runs out, they will gather again, and ask more.`;
}
export const EVENTS: Record<string, EventDef> = {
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
    { label: 'Buy the books', cost: { gold: 50 }, hint: 'A leap in your current study', run: (_s, k) => { k.rprog += 35 + k.era * 45; return 'Your scribes are copying day and night.'; } },
    { label: 'Decline', hint: 'Nothing changes', run: () => 'He carries them to another court.' }] },
  harvest: { title: 'A fat harvest', text: () => 'The barns are bursting. What shall be done with the surplus?', choices: [
    { label: 'Throw a feast', hint: '+9 loyalty for a while', run: (_s, k) => { k.loyBuff += 9; return 'They will sing of it all winter.'; } },
    { label: 'Fill the larder', hint: '+80 food', run: (_s, k) => { k.res.food += 80; return 'Sacks are stacked to the rafters.'; } }] },
  bandits: { title: 'Bandits on the road', text: () => 'Outlaws are robbing your carts in the woods.', choices: [
    { label: 'Pay them off', cost: { gold: 30 }, hint: '−30 gold', run: () => 'They melt back into the trees. For now.' },
    { label: 'Hunt them down', hint: 'A company takes wounds; without soldiers, the people suffer', run: (s, k) => { const c = companiesOf(s, k.id)[0]; if (c) { c.hp = Math.max(10, c.hp - 40); k.res.gold += 30; return 'Your soldiers return bloodied, with the bandits\' loot. +30 gold.'; } k.weariness += 6; return 'With no soldiers to send, the robberies go on.'; } }] },
  deserters: { title: 'Sellswords for hire', text: () => 'A band of veteran spearmen offer you their service.', ok: (s, k) => companiesOf(s, k.id).length + k.training.length < k.rates.capCompanies, choices: [
    { label: 'Hire them', cost: { gold: 35 }, hint: 'A company of spearmen, at once', run: (s, k) => { spawnCompany(s, k, 'militia'); return 'They swear on your banner.'; } },
    { label: 'Send them off', hint: 'Nothing changes', run: () => 'They shrug and march on.' }] },
  comet: { title: 'A comet in the sky', text: () => 'A burning star hangs over the valley. The people look to you for its meaning.', choices: [
    { label: 'A blessing!', hint: '+8 loyalty for a while', run: (_s, k) => { k.loyBuff += 8; return 'Bells ring. The people take heart.'; } },
    { label: 'Let the monks study it', hint: 'A leap in your current study', run: (_s, k) => { k.rprog += 30 + k.era * 40; return 'Your scribes chart its path night after night.'; } }] },
  wolves: { title: 'Wolves at the fold', text: () => 'A hard-eyed pack is taking sheep at the edge of your fields.', choices: [
    { label: 'Send soldiers', hint: 'A company takes wounds; +40 food', run: (s, k) => { const c = companiesOf(s, k.id)[0]; if (!c) { k.res.food = Math.max(0, k.res.food - 40); return 'You have no soldiers. The wolves feast. −40 food.'; } c.hp = Math.max(10, c.hp - 25); k.res.food += 40; return 'The pack is driven off and there is venison besides.'; } },
    { label: 'Bear the losses', hint: '−40 food', run: (_s, k) => { k.res.food = Math.max(0, k.res.food - 40); return 'The shepherds mutter, but the wolves move on.'; } }] },
  scholar: { title: 'A wandering scholar', text: () => 'A learned traveller with a donkey-load of scrolls asks for a season\'s bed and board.', ok: (_s, k) => !!k.researching, choices: [
    { label: 'Host him', cost: { food: 30, gold: 20 }, hint: 'A big leap in your current study', run: (_s, k) => { k.rprog += 45 + k.era * 55; return 'He teaches your scribes things they had never dreamed of.'; } },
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
    { label: 'Shelter him', hint: 'His followers join you; his rival is furious (relations −35)', run: (s, k, d) => { noteRel(s, d.from, -35, 'You sheltered a claimant to their throne'); if (companiesOf(s, 0).length + k.training.length < k.rates.capCompanies) { spawnCompany(s, k, 'militia'); return 'His sworn spearmen take your colours.'; } k.res.gold += 40; return 'His followers have no room in your ranks, but they pay for their keep. +40 gold.'; } },
    { label: 'Hand him over', hint: '+50 gold, relations +25', run: (s, k, d) => { k.res.gold += 50; noteRel(s, d.from, 25, 'You handed them a claimant'); return 'A purse arrives with a curt note of thanks.'; } }] },
  tribute: { title: 'An ultimatum', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} demands ${d.amount} gold${d.paid ? ', more than last time' : ''}. "Pay, or we come and take it." Paid, it buys ${Math.round((d.truce ?? 300) / 60)} minutes in which they will not attack you; then they will ask again. Refused, it is war at once.`, choices: [
    { label: 'Pay the tribute', costFn: d => ({ gold: d.amount }), hint: 'A truce for the time paid; relations +12', run: (s, _k, d) => { const f = s.kingdoms[d.from]; f.res.gold += d.amount; f.ai.paid = (f.ai.paid ?? 0) + 1; f.ai.paidAt = s.time; s.truce[0][d.from] = s.truce[d.from][0] = s.time + (d.truce ?? 300); noteRel(s, d.from, 12, `You paid ${d.amount} gold in tribute`); chronicle(s, `You paid tribute to ${f.name}.`, 'peace'); return `They take the chest and ride off. They will not attack you for ${Math.round((d.truce ?? 300) / 60)} minutes; then they will be back for more.`; } },
    { label: 'Pay in stone and timber', costFn: d => ({ stone: Math.round(d.amount * 1.2 / 5) * 5, timber: Math.round(d.amount * 0.6 / 5) * 5 }), hint: 'The same truce: stone worth 1.2× the gold and timber 0.6×', run: (s, k, d) => EVENTS.tribute.choices[0].run(s, k, d).replace('the chest', 'the carts') },
    { label: 'Become their tributary', hint: 'A fixed sum every minute instead, no more demands; −6 loyalty while it lasts', run: (s, k, d) => { const f = s.kingdoms[d.from]; k.tributary = f.id; s.truce[0][f.id] = s.truce[f.id][0] = s.time + 120; noteRel(s, f.id, 10, 'You became their tributary'); chronicle(s, `You became a tributary of ${f.name}.`, 'peace'); return `You will send ${f.name} ${Math.round(tributaryRate(k) * 60)} gold a minute. They will make no more demands while it comes. The keep can end it.`; } },
    { label: 'Not one coin', hint: 'It means war', run: (s, _k, d) => { const f = s.kingdoms[d.from]; f.ai.refused = s.time; declareWar(s, d.from, 0, 'You would not pay their tribute.'); if (s.war[d.from][0]) { f.ai.target = 0; if (d.clock) f.ai.firstWave = 1; } return 'The envoy smiles thinly. "So be it."'; } }] },
  // round 5: a ruler bound to you by a deal says, minutes ahead, that it will break it (the late conquest push against a leading realm)
  oathbreak: { title: 'An oath about to break', text: (s, d) => { const f = s.kingdoms[d.from]; return `${f.ruler} of ${f.name} sends word that your ${d.what} no longer binds them: you are too close to winning. Their whole host and its engines march on your keep in about ${Math.max(1, Math.round((d.at - s.time) / 60))} minutes. Renew the deal for ${d.renew} gold${d.ally !== undefined ? `, ask ${s.kingdoms[d.ally].name} to take the field against them,` : ''} or make ready: towers, walls and hired guards near the keep may give them pause.`; }, choices: [
    { label: 'Renew the deal', costFn: d => ({ gold: d.renew }), hint: 'They stand down; a truce for 6 minutes', run: (s, _k, d) => { const f = s.kingdoms[d.from]; f.res.gold += d.renew; f.ai.oath = undefined; f.ai.push = s.time; s.truce[0][d.from] = s.truce[d.from][0] = Math.max(s.truce[0][d.from], s.time + WARS.push.renewTruce); noteRel(s, d.from, 5, 'You renewed your deal with gold'); chronicle(s, `You paid ${f.name} to keep its word.`, 'peace'); return `${f.ruler} takes the gold and swears again. They will not march for ${Math.round(WARS.push.renewTruce / 60)} minutes.`; } },
    { label: 'Call on an ally', costFn: d => (d.ally !== undefined ? { gold: WARS.push.allyGold } : { gold: 999999 }), hint: 'A friendly court takes the field against them', run: (s, _k, d) => { const a = s.kingdoms[d.ally], f = s.kingdoms[d.from]; if (!a || !a.alive) return 'No court answers.'; a.res.gold += WARS.push.allyGold; declareWar(s, a.id, f.id); a.ai.target = f.id; noteRel(s, a.id, 5, 'You paid them to stand by you'); return `${a.name} takes your gold and marches on ${f.name}. With a war on its own doorstep, ${f.ruler} must look to it first.`; } },
    { label: 'Make ready', hint: 'Call your companies home; towers, walls and hired guards near the keep may make them hold off', run: (s, _k, d) => `Make ready: call your companies home, raise towers by the keep, hire sellswords. ${s.kingdoms[d.from].name} marches in about ${Math.max(1, Math.round((d.at - s.time) / 60))} minutes.` }] },
  peace_offer: { title: 'An envoy under a white flag', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} offers peace and a truce of three minutes${d.gold ? `, and ${d.gold} gold to seal it` : ''}. ${d.why ?? ''}`, choices: [
    { label: 'Accept peace', hint: 'The war ends; a 3-minute truce', run: (s, k, d) => { makePeace(s, 0, d.from); noteRel(s, d.from, 5, 'You accepted their peace'); const g = Math.min(d.gold ?? 0, Math.floor(s.kingdoms[d.from].res.gold)); if (g > 0) { s.kingdoms[d.from].res.gold -= g; k.res.gold += g; return `The banners are furled, and their envoy leaves ${g} gold.`; } return 'The banners are furled.'; } },
    { label: 'Refuse', hint: 'The war goes on; relations −8', run: (s, _k, d) => { noteRel(s, d.from, -8, 'You turned their envoy away'); return 'The envoy rides home with your answer. They will not ask again until the war has changed.'; } }] },
  // the courts ask the human to join them against a rival court that is running away with the race (ai.ts allianceCall)
  alliance: { title: 'An alliance against the leader', pic: 'ev_coalition', text: (s, d) => { const L = s.kingdoms[d.k]; return `${(d.ks as number[]).map(i => s.kingdoms[i].name).join(' and ')} ${d.ks.length > 1 ? 'have' : 'has'} taken up arms against ${L.name}: ${d.what}. If no one stops ${L.name}, it wins the valley. Their envoys ask you to join them, or to pay ${d.fund} gold toward their war.`; }, choices: [
    { label: 'Join the alliance', hint: 'War on the leader; the allies send gold and trust you more', run: (s, k, d) => joinAlliance(s, k, d) },
    { label: 'Pay for their war', costFn: d => ({ gold: d.fund }), hint: 'No war of your own: saboteurs set the leader back', run: (s, k, d) => { const L = s.kingdoms[d.k]; for (const i of d.ks as number[]) noteRel(s, i, ALLY.rel / 2, `You paid toward the war on ${L.name}`); return fundAlliance(s, k, L, d.fund); } },
    { label: 'Stay out', hint: 'They fight on without you', run: (s, _k, d) => `You keep out of it. ${s.kingdoms[d.k].name} fights the alliance alone.` }] },
  pact_offer: { title: 'A trade pact', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} proposes open roads between your markets: both realms' markets earn 15% more, and a partner in good standing will not join a league against you.`, choices: [
    { label: 'Sign the pact', hint: 'Both realms: markets +15%; relations +15', run: (s, _k, d) => { if (!s.war[0][d.from]) signPact(s, 0, d.from); noteRel(s, d.from, 0, 'Signed a trade pact with you'); return 'Caravans are already on the road.'; } },
    { label: 'Decline', hint: 'Relations −5', run: (s, _k, d) => { noteRel(s, d.from, -5, 'You declined their trade pact'); return 'The envoy bows stiffly and leaves.'; } }] },
  // a league against a leader is announced before it marches, and can be bought off
  coalition: { title: 'A league against you', text: (s, d) => `${(d.ks as number[]).map(i => s.kingdoms[i].name).join(' and ')} ${d.ks.length > 1 ? 'have sworn' : 'has sworn'} to stop your ${d.what} before it is finished. ${d.ks.length > 1 ? 'Their armies march' : 'Its army marches'} ${d.secs ? `${d.secs} seconds after this warning` : 'soon'}.${d.stay ? ` ${d.stay}` : ''} ${(d.skip ?? []).map((x: string) => ' ' + x).join('')}${(d.pay ?? d.ks).length ? ` Pay ${d.amount} gold, or ${d.stone} stone and ${d.timber} timber, and ${(d.pay ?? d.ks).length < d.ks.length ? (d.pay as number[]).map(i => s.kingdoms[i].name).join(' and ') : 'they'} stay${(d.pay ?? d.ks).length === 1 && (d.pay ?? d.ks).length < d.ks.length ? 's' : ''} out for ${Math.round(d.truce / 60)} minutes.` : ' No price will stop them.'}`, choices: [
    { label: 'Pay them off', costFn: d => ({ gold: (d.pay ?? d.ks).length ? d.amount : 999999 }), hint: 'Gold to the courts that take it; a truce with each', run: (s, k, d) => buyLeague(s, k, { ...d, gold: 1 }) },
    { label: 'Give stone and timber', costFn: d => ((d.pay ?? d.ks).length ? { stone: d.stone, timber: d.timber } : { stone: 999999 }), hint: 'The same truce, paid in building stuff', run: (s, k, d) => buyLeague(s, k, { ...d, gold: 0 }) },
    { label: 'Let them come', hint: 'War when the time is up', run: () => 'Your captains sharpen their swords. Call your companies home and guard what they will strike first.' }] },
  // a free village found in the fog
  village: { title: 'A free village', text: (s, d) => { const v = s.sites?.find(x => x.id === d.id); const f = v && v.friend !== undefined && v.friend > 0 ? s.kingdoms[v.friend] : null; return `The elders of ${v?.name ?? 'the village'} come out to meet your men.${f ? ` They already send their carts to ${f.name}; for 60 gold they would send them to you instead.` : ' For 20 gold to seal it, their carts bring you food and gold every minute.'} Or hire their young men, or take what they have by force: every court would hear of it.`; }, choices: [
    { label: 'Trade with them', costFn: d => ({ gold: d.price ?? 20 }), hint: 'Every minute: +15 gold, +10 food (more each age)', run: (s, _k, d) => { const v = s.sites?.find(x => x.id === d.id); if (!v) return 'The village is gone.'; v.friend = 0; v.next = s.time + 60; return `${v.name} will send its carts to your market every minute.`; } },
    { label: 'Hire their men', cost: { gold: 45 }, hint: '45 gold: a company of spearmen at once', run: (s, k, d) => { const v = s.sites?.find(x => x.id === d.id); if (v) v.asked = s.time; if (companiesOf(s, 0).length + k.training.length >= k.rates.capCompanies) { k.res.gold += 45; return 'Your army is at its limit: they stay at home. Build a barracks first.'; } spawnCompany(s, k, 'militia'); return 'Thirty young men shoulder spears and follow your banner.'; } },
    { label: 'Sack it', hint: '+120 gold, +80 food; every court trusts you less', run: (s, k, d) => { const v = s.sites?.find(x => x.id === d.id); if (!v) return 'The village is gone.'; s.sites!.splice(s.sites!.indexOf(v), 1); k.res.gold += 120; k.res.food += 80; for (const o of s.kingdoms) if (o.id && o.alive) noteRel(s, o.id, -10, `You sacked ${v.name}`); s.rubble.push({ x: v.x, y: v.y, t: s.time }); chronicle(s, `You sacked the village of ${v.name}.`, 'war'); return `${v.name} burns. +120 gold, +80 food. Every court has heard of it.`; } }] },
};
export const EVENT_POOL = ['wanderers', 'merchant', 'tourney', 'relic', 'harvest', 'bandits', 'deserters', 'comet', 'wolves', 'scholar', 'spring', 'fire', 'troupe', 'smugglers', 'masons', 'wedding', 'heir'];
// how likely a card is, given what the realm needs right now
function eventWeight(id: string, s: State, k: Kingdom): number {
  const low = k.loyalty < 50, rich = k.res.gold > 300 + 200 * k.era;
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
/** Round 6: why the courts say a rival court leads, in true numbers (keeps stormed, cathedral stage, Flowering done); '' while it is not yet far enough along for the alliance card. */
export function allianceReason(s: State, L: Kingdom): string {
  const total = s.kingdoms.length - 1, kp = L.stats.keeps ?? 0, c = cathedralOf(s, L), cath = c ? (c.stage + Math.max(0, c.prog)) / CATHEDRAL_STAGES : 0;
  const fl = L.researching === 'the_flowering' ? L.rprog / techCost(s, 'the_flowering') : 0, flow = fl ? 0.5 + 0.5 * fl : 0, keeps = kp ? 0.5 + 0.5 * kp / total : 0;
  const best = Math.max(cath, flow, keeps); if (best < ALLY.minLead) return '';
  const close = best >= ALLY.close ? 'close to victory' : 'well on the way to victory';
  if (keeps >= best) return `it has stormed ${kp} of ${total} keeps${kp >= total - 1 ? ' and needs only one more' : ''}`;
  if (cath >= best) return `its cathedral is at stage ${c!.stage} of ${CATHEDRAL_STAGES}${c!.prog > 0 ? ` and rising` : ''}, ${close}`;
  return `its Flowering is ${Math.floor(fl * 100)}% done, ${close}`;
}
export function offerEvent(s: State, id: string, data: any = {}) { if (s.headless || s.event) return false;
  if (id === 'alliance') { const why = allianceReason(s, s.kingdoms[data.k]); if (!why) return false; data.what = why; } // round 6: the real reason, and never for a Flowering 1% done
  s.event = { id, until: s.time + 45, data }; return true; }
export function resolveEvent(s: State, idx: number): string {
  const e = s.event; if (!e) return ''; const def = EVENTS[e.id], k = s.kingdoms[0], ch = def.choices[idx]; s.event = null;
  if (!ch) return ''; const cost = ch.costFn ? ch.costFn(e.data) : ch.cost; if (cost) { if (!canAfford(k, cost)) { s.event = e; return 'You cannot afford that.'; } pay(k, cost); }
  return ch.run(s, k, e.data);
}

// ---------- ambitions: always something to aim at ----------
interface AmbDef { label: (t: number) => string; make: (s: State, k: Kingdom) => number | null; cur: (s: State, k: Kingdom) => number; reward: Cost; loy?: number; }
export const AMB: Record<string, AmbDef> = {
  pop: { label: t => `Grow your realm to ${t} people`, make: (_s, k) => Math.ceil((k.pop + 6) / 5) * 5, cur: (_s, k) => k.pop, reward: { gold: 60 } },
  studies: { label: t => `Master ${t} studies in all`, make: (_s, k) => k.techs.length + (k.era >= 1 ? 1 : 2), cur: (_s, k) => k.techs.length, reward: { gold: 70 } },
  explore: { label: t => `Uncover ${t}% of the map`, make: s => { const c = Math.round(s.explored.reduce((a, b) => a + b, 0) / s.explored.length * 100); return c < 85 ? Math.min(95, Math.ceil((c + 15) / 5) * 5) : null; }, cur: s => Math.round(s.explored.reduce((a, b) => a + b, 0) / s.explored.length * 100), reward: { timber: 70, food: 40 } },
  army: { label: t => `Field ${t} companies at once`, make: (s, k) => { const n = companiesOf(s, k.id).length; return n < 6 && n + 2 <= k.rates.capCompanies ? n + 2 : null; }, cur: (s, k) => companiesOf(s, k.id).length, reward: { food: 80 } },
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
  if (k.era >= 3) { done += has(k, 'printing_press') ? pp : k.researching === 'printing_press' ? k.rprog : 0; done += has(k, 'the_flowering') ? fl : k.researching === 'the_flowering' ? k.rprog : 0; }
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
export const prestige = (s: State, k: Kingdom) => Math.round(k.pop + s.buildings.filter(b => b.owner === k.id).length * 2 + k.techs.length * 8 + victoryInfo(s, k).cathedral * PRESTIGE.cathedral + (k.researching === 'the_flowering' ? k.rprog / techCost(s, 'the_flowering') * PRESTIGE.flower : 0) + k.stats.kills * PRESTIGE.kill + k.stats.razed * 3 + (k.stats.keeps ?? 0) * 90 + projOf(s, k.id, 'hold') * 20 + projOf(s, k.id, 'manuscript') * PRESTIGE.manuscript + projOf(s, k.id, 'marble') * PRESTIGE.marble + (k.works ?? []).filter(v => v !== undefined).length * PRESTIGE.work + (k.civic?.monument ?? 0) * 25 + (k.id === 0 && !s.headless ? s.ambDone * 10 : 0));

export function step(s: State) {
  if (s.over) return;
  s.tick++; s.time += DT;
  for (const k of s.kingdoms) if (k.alive) econ(s, k);
  { const hk = s.kingdoms[0]; if (hk.alive && hk.human && !s.headless) studyQueue(s, hk); } // queued studies, and scholars who choose for themselves when left idle
  for (const b of s.buildings) {
    if (b.type === 'cathedral') {
      if (b.prog === -1 && s.tick % 25 === 7 && !econCfg.legacy) cathTaskCheck(s, b);
      if (b.prog >= 0 && b.stage < CATHEDRAL_STAGES) { if (econCfg.legacy) b.prog += DT / (B.cathedral.time * s.pace); else masons(s, b); if (b.prog >= 1) stageDone(s, b); } // the masons build as the stone and gold arrive
    } else if (b.prog < 1) { b.prog += DT / B[b.type].time * (s.kingdoms[b.owner].rates?.labour ?? 1); if (b.prog >= 1) { b.prog = 1; s.kingdoms[b.owner].rates = computeRates(s, s.kingdoms[b.owner]); } } // idle labourers speed every site
    else if (b.up !== undefined) { const nx = TIERS[b.type]?.[(b.upTo ?? tierOf(b) + 1) - 1]; if (!nx) b.up = undefined; else { b.up += DT / nx.time * (s.kingdoms[b.owner].rates?.labour ?? 1); if (b.up >= 1) finishUpgrade(s, b); } }
    if (b.hp < b.maxHp && s.tick % 5 === 0) b.hp = Math.min(b.maxHp, b.hp + 1.5);
  }
  for (const c of s.companies.slice()) if (c.hp > 0) tickCompany(s, c);
  // companies of one side standing on top of each other are eased apart, so a group reads as a group
  { const cs = s.companies; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const a = cs[i], b = cs[j]; if (a.owner !== b.owner) continue; let dx = b.x - a.x, dy = b.y - a.y; if (Math.abs(dx) > COMBAT.spacing || Math.abs(dy) > COMBAT.spacing) continue; let d = Math.hypot(dx, dy); if (d >= COMBAT.spacing) continue;
      const posted = (c: Company) => c.order.kind === 'hold' || c.order.kind === 'guard' || c.order.kind === 'recall'; if (posted(a) && posted(b) && (a.order.kind === 'recall' || b.order.kind === 'recall' || (a.order.tx === b.order.tx && a.order.ty === b.order.ty))) continue; // sharing a post on purpose
      if (d < 0.01) { dx = ((a.id * 7 + b.id) % 5) - 2 || 1; dy = ((a.id + b.id * 3) % 5) - 2; d = Math.hypot(dx, dy); } const m = COMBAT.push * DT / 2 / d;
      if (walkable(s, a.x - dx * m, a.y - dy * m)) { a.x -= dx * m; a.y -= dy * m; } if (walkable(s, b.x + dx * m, b.y + dy * m)) { b.x += dx * m; b.y += dy * m; } } }
  if (s.tick % 5 === 0) outlaws(s);
  if (s.tick % 5 === 1) siteHook(s);
  if (s.tick % 5 === 3) projectHook(s);
  // keeps and towers shoot
  for (const b of s.buildings) if ((b.type === 'keep' || b.type === 'tower') && isDone(b)) {
    let foe: Company | null = null, fd = b.type === 'keep' ? 3.3 : 3.6; for (const c of s.companies) if (Math.abs(c.x - b.x - 0.5) < 3.6 && Math.abs(c.y - b.y - 0.5) < 3.6 && hostile(s, b.owner, c.owner)) { const d = Math.hypot(c.x - b.x - 0.5, c.y - b.y - 0.5); if (d < fd) { fd = d; foe = c; } }
    if (foe) { const raw = (b.type === 'keep' ? 6 : 4) * fireMul(s.kingdoms[b.owner]) * (foe.type === 'siege' ? 0.5 : 1) * armsMail(foe.owner >= 0 ? s.kingdoms[foe.owner] : null) * (b.supp !== undefined && b.supp > s.time ? VOLLEY.suppFire : 1) * DT; const wl = walled(s, foe); if (wl) { const sv = raw * (1 - TACT.wallFort); foe.abSav = (foe.abSav ?? 0) + sv; foe.abFort = (foe.abFort ?? 0) + sv; } hurtCompany(s, foe, raw * (wl ? TACT.wallFort : 1), b.owner); b.shot = s.time; foe.fortHit = s.time; } // locked shields turn arrows from the walls too; a volley on the wall-walk keeps heads down
  }
  if (s.tick % 5 === 0) {
    if (!s.headless) { reveal(s);
      // a siege should be seen coming: warn while the enemy is still on the march
      const hk = s.kingdoms[0]; if (hk.alive) { const near = s.companies.find(c => c.owner !== 0 && s.war[0][c.owner] && Math.hypot(c.x - hk.hx, c.y - hk.hy) < 10); if (near && throttled(s, hk, 'sighted', 90)) toast(s, 0, `Enemy banners sighted: ${s.kingdoms[near.owner].name} is marching on your lands. Call your companies home.`, 'bad', Math.floor(near.x), Math.floor(near.y)); } }
    for (const k of s.kingdoms) for (const o of s.kingdoms) if (k.id !== o.id && s.pact[k.id][o.id]) s.rel[k.id][o.id] = Math.min(100, s.rel[k.id][o.id] + 0.05); else if (k.id !== o.id && !s.war[k.id][o.id] && s.rel[k.id][o.id] < 0) s.rel[k.id][o.id] += 0.03;
    checkVictory(s);
  }
  for (const k of s.kingdoms) if (k.alive && (!k.human || s.headless) && s.time >= k.ai.next) aiHook(s, k);
  // decisions for the human ruler
  if (!s.headless) {
    if (s.event && s.time > s.event.until) s.event = null;
    if (s.tick % 5 === 0) { ambitions(s); missionHook(s); }
    // nothing interrupts the steward: decision cards and calamities wait until the tutorial is over
    if (s.tut >= 0) { s.nextEventAt = Math.max(s.nextEventAt, s.time + 50); const hk = s.kingdoms[0]; hk.nextCalamity = Math.max(hk.nextCalamity, s.time + 150); }
    if (!s.event && s.time >= s.nextEventAt) {
      const k = s.kingdoms[0]; const pool = EVENT_POOL.filter(id => !EVENTS[id].ok || EVENTS[id].ok!(s, k));
      let used = s.evUsed ?? (s.evUsed = []); let ids = pool.filter(id => !used.includes(id));
      if (!ids.length) { used = s.evUsed = []; ids = pool.filter(id => id !== s.lastEvent); } // the whole pool has been seen: shuffle again
      const peers = s.kingdoms.filter(o => o.alive && o.id !== 0 && !s.war[0][o.id] && (s.met ?? []).includes(o.id)); /* envoys come from courts you have met */ if (!peers.length) ids = ids.filter(id => id !== 'wedding' && id !== 'heir');
      if (ids.length) { const ws = ids.map(id => eventWeight(id, s, k)); let r = rnd(s) * ws.reduce((a, b) => a + b, 0); let pick = ids[ids.length - 1]; for (let n = 0; n < ids.length; n++) { r -= ws[n]; if (r <= 0) { pick = ids[n]; break; } }
        offerEvent(s, pick, { from: peers.length ? peers[Math.floor(rnd(s) * peers.length)].id : 0, m: 1 + k.era }); used.push(pick); s.lastEvent = pick; }
      s.nextEventAt = s.time + 130 + rnd(s) * 70;
    }
  }
}
function reveal(s: State) {
  const mark = (cx: number, cy: number, r: number) => { for (let y = Math.max(0, cy - r); y <= Math.min(s.h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(s.w - 1, cx + r); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 1) s.explored[y * s.w + x] = 1; };
  for (const b of s.buildings) if (b.owner === 0) mark(b.x, b.y, b.type === 'tower' ? 6 : b.type === 'keep' ? 5 : 3);
  for (const c of s.companies) if (c.owner === 0) mark(Math.floor(c.x), Math.floor(c.y), 4);
}
function checkVictory(s: State) {
  const alive = s.kingdoms.filter(k => k.alive);
  const end = (k: Kingdom, type: string, why: string) => { s.over = { winner: k.id, type, time: s.time, why }; chronicle(s, why, 'end'); };
  if (alive.length === 1) return end(alive[0], 'conquest', `${alive[0].name} stands alone. Every rival keep has fallen.`);
  for (const k of alive) {
    const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
    if (c && c.stage >= CATHEDRAL_STAGES) return end(k, 'cathedral', `${k.name} completed the Great Cathedral. Pilgrims and princes alike bend the knee.`);
    if (k.techs.includes('the_flowering')) return end(k, 'learning', `${k.name} brought about The Flowering, a golden age no sword could answer.`);
  }
  if (s.time >= s.limit) { const best = alive.slice().sort((a, b) => prestige(s, b) - prestige(s, a))[0]; return end(best, 'prestige', `When the chroniclers closed their books, ${best.name} was judged the greatest realm.`); }
}

// ---------- new game ----------
export interface GameOpts { pace?: 'short' | 'standard' | 'long'; seed: number; size: 'small' | 'medium' | 'large'; difficulty: number; tutorial: boolean; headless?: boolean; personalities?: Personality[]; }
export function newGame(o: GameOpts): State {
  const dim = { small: 28, medium: 34, large: 42 }[o.size], nK = o.size === 'small' ? 3 : 4;
  const { terrain, starts } = genMap(o.seed, dim, dim, nK);
  const s: State = {
    v: 1, seed: o.seed, rng: (o.seed * 2654435761) >>> 0, tick: 0, time: 0, w: dim, h: dim, size: o.size, terrain, bAt: new Array(dim * dim).fill(0),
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
      id: i, name: o.headless ? `${st.name} ${i}` : st.name, ruler: st.ruler, color: i === 0 ? STYLES[0].color : st.color, personality: p, human: i === 0 && !o.headless, alive: true,
      res: { food: 120, timber: 160, stone: 40, iron: 0, gold: 60 }, pop: 6, popAcc: 0, loyalty: 55, tax: 1, era: 0, techs: [], researching: null, rprog: 0,
      keepId: 0, hx: starts[i][0], hy: starts[i][1], weariness: 0, loyBuff: 0, famineUntil: 0, plagueUntil: 0, nextCalamity: 210 + rnd(s) * 80 + (o.tutorial ? 120 : 0), calamity: 'famine', calWarned: false,
      revoltT: 0, starving: false, training: [], rates: null as any, ai: { next: 3 + i, aim: '', target: -1, lastPeaceAsk: 0, demand: 0 }, edict: 'none', edictAt: 0, levied: false, stats: { built: 0, razed: 0, lost: 0, kills: 0, losses: 0 }, warn: {},
    };
    s.kingdoms.push(k);
  }
  for (const k of s.kingdoms) { s.war.push(s.kingdoms.map(() => 0)); s.pact.push(s.kingdoms.map(() => 0)); s.warSince.push(s.kingdoms.map(() => 0)); s.truce.push(s.kingdoms.map(() => 0)); s.rel.push(s.kingdoms.map(o2 => o2.personality === 'warlord' || k.personality === 'warlord' ? -15 : 5)); }
  for (const k of s.kingdoms) { const b = placeBuilding(s, k, 'keep', k.hx, k.hy, true)!; k.keepId = b.id; k.stats.built = 0; k.rates = computeRates(s, k); }
  genCamps(s); reveal(s);
  chronicle(s, o.headless ? 'The chronicle begins.' : 'You raised your banner over a wooden hall and a handful of huts.', 'start');
  return s;
}
