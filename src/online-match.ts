import { issueGeneralAttack } from './sim/target-general';
import { leadArmy } from './sim/army-orders';
import { duty } from './online-troops';
import { fieldVisible } from './sim/field-sight';
// A room replays accepted orders in host sequence, before the next fixed tick.
// Seat identity belongs to the connection. Orders cannot supply a player or state.
import './sim/ai';
import { tickQuests, questDigest } from './online-quests';
import { applyHero, tickHeroes, heroDigest, releaseHero, type HeroOrder } from './sim/room-hero';
import { applyFleetOrder, type FleetOrder } from './sim/navy';
import { applyTreaty, tickTreaties, treatyDigest, type TreatyOrder, type Cargo, CARGO } from './online-treaties';
import { BUILD_ORDER, CALAMITY, UNIT_ORDER, type BType, type UType } from './sim/data';
import { issueFieldOrder } from './sim/general-orders';
import { commandOrder, rallyGeneral } from './sim/generals';
import { bAtXY, canPlace, canReach, chronicle, computeRates, hostile, newGame,
  orderCompany, orderGroup, placeBuilding, setResearch, spawnCompany, step, surrender,
  startUpgrade, trade, tradeQuote, trainCompany, unlockedB, type Layout, type Kingdom, type Order as CompanyOrder, type State } from './sim/sim';
import { placeBeacons, tickBeacons } from './online-dominion';
import { walkable } from './sim/terrain';

export type MatchRules = {
  mode: 'versus' | 'coop' | 'teams' | 'escort' | 'dominion';
  layout: Layout;
  minutes: 15 | 30 | 45;
  difficulty: 0 | 1 | 2;
};
export const defaultMinutes = (mode: MatchRules['mode']) => mode==='coop'||mode==='escort' ? 30 : 15;
export const defaults: MatchRules = { mode:'versus', layout:'classic', minutes:defaultMinutes('versus'), difficulty:1 };
export type MatchConfig = { seed: number; players: number } & Partial<MatchRules>;
export function validRules(input: unknown): input is MatchRules {
  if(!input || typeof input!=='object' || Array.isArray(input))return false;
  const r=input as MatchRules;
  return Object.keys(r).length===4 && (r.mode==='versus'||r.mode==='coop'||r.mode==='teams'||r.mode==='escort'||r.mode==='dominion') &&
    (r.layout==='classic'||r.layout==='straits') && [15,30,45].includes(r.minutes) &&
    [0,1,2].includes(r.difficulty);
}
declare module './sim/sim' {
  interface State { signals?: Record<number,{recipients:number[];tick:number;x:number;y:number;call:'attack'|'defend'}> }
}
export type Order =
  | { kind: 'build'; type: BType; x: number; y: number }
  | { kind: 'train'; type: UType }
  | { kind: 'research'; id: string }
  | { kind: 'troops'; ids: number[]; withGeneral?:true; mode: 'move' | 'attack' | 'scout' | 'guard' | 'patrol' | 'hold' | 'recall'; x: number; y: number; px?:number; py?:number }
  | { kind:'focus'; enemy:number; ids:number[]; withGeneral:boolean }
  | { kind: 'general'; mode: 'move' | 'attack' | 'hold' | 'recall'; x: number; y: number }
  | FleetOrder | HeroOrder | TreatyOrder
  | { kind:'rally' }
  | { kind:'market'; cargo:Cargo; buy:boolean; gold:number; lot:number }
  | { kind:'upgrade'; building:number; tier:2|3 }
  | { kind:'signal'; call:'attack'|'defend'; x:number; y:number }
  | { kind: 'surrender' };

export const MATCH_SECONDS = 15 * 60;
export const SKIRMISH_BUILDINGS: BType[] = BUILD_ORDER.filter(t => t !== 'cathedral' && t !== 'infirmary');

export function createMatch({ seed, players, ...options }: MatchConfig): State {
  const rules = {...defaults,minutes:defaultMinutes(options.mode ?? 'versus'),...options};
  if(!validRules(rules)) throw new RangeError('Invalid match rules');
  const teams = rules.mode==='teams', coop = rules.mode==='coop'||rules.mode==='escort', total = coop ? players*2 : players;
  if (!Number.isInteger(players) || players < 2 || players > 4 || (teams && players !== 4) ||
      !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Invalid match settings');
  const s = newGame({ seed, players: total, coop, teams, layout:rules.layout,
    size: coop ? players===4?'grand':'large' : players===4?'medium':'small',
    pace: 'short', difficulty: coop ? rules.difficulty : 1, tutorial: false,
    personalities: ['expansionist', 'warlord', 'expansionist', 'merchant'].slice(0,players)
      .concat(['warlord','expansionist','merchant','warlord']) as import('./sim/data').Personality[] });
  s.multiplayer = true;
  if (rules.mode==='escort') s.escorted=0;
  s.limit = rules.minutes*60;
  s.graceUntil = 0;
  s.explored.fill(1);
  s.log.length = 0;
  s.kingdoms[0].name = 'Hearthvale';
  s.kingdoms[0].ruler = 'Rowan Vale';
  for (const k of s.kingdoms) {
    k.human = k.id < players;
    // There is no individual ability hotbar in a room, even on King.
    if(k.human) k.autoAb = true;
    if(!k.human){
      const i=k.id-players;
      k.name=['Ironfell','Ashgate','Sunspire','Frostmere'][i];
      k.ruler=['Viggo','Wulfric','Sabine','Hilda'][i];
      k.color=['#ea8436','#28afa4','#ce4e85','#998355'][i];
    }
    k.nextCalamity = s.limit + CALAMITY.warn;
    s.war[k.id] = s.kingdoms.map(other => Number(teams ? (k.id<2)!==(other.id<2) : coop ? k.human !== (other.id<players) : k.id !== other.id));
    // The usual recruit jitter would give the opening companies different starts.
    const first = spawnCompany(s, k, 'militia');
    first.x = first.order.tx + .5;
    first.y = first.order.ty + .5;
    k.rates = computeRates(s, k);
  }
  if(rules.mode==='dominion')placeBeacons(s);
  chronicle(s, s.beaconControl?'Hold two beacons for three minutes to win Dominion.':teams ? 'Lions against Stags. Break both rival keeps or lead on team prestige.' :
    s.escorted!==undefined ? 'Open a trade route with an ally. Escort three caravans for an early team victory.' :
    coop ? 'Break the AI keeps together or lead on team prestige.' : 'The crowns are at war. The last keep standing wins.', 'start');
  tickQuests(s);
  return s;
}

export function tickMatch(s: State): void {
  step(s);
  tickHeroes(s);
  tickTreaties(s);
  tickBeacons(s);
  tickQuests(s);
}

const invalid = 'Invalid order';
const onMap = (s: State, x: number, y: number) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < s.w && y < s.h;

export function applyOrder(s: State, seat: number, input: unknown): string {
  if (!s.multiplayer || !Number.isInteger(seat) || seat < 0 || seat >= s.kingdoms.length) return 'Invalid seat';
  const k = s.kingdoms[seat];
  if (s.over || !k.alive || !k.human) return 'This realm can no longer give orders';
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid;

  // Only accept the exact wire fields. Forwarding extra properties would let
  // a guest smuggle unverified data into every other player's replay.
  const keys = Object.keys(input);
  const fields = (...names: string[]) => keys.length === names.length + 1 &&
    keys.includes('kind') && names.every(name => keys.includes(name));
  const o = input as Order;
  switch (o.kind) {
    case 'build': {
      if (!fields('type', 'x', 'y') || !SKIRMISH_BUILDINGS.includes(o.type) || !onMap(s, o.x, o.y)) return invalid;
      if (!unlockedB(k, o.type)) return 'Not yet discovered';
      const why = canPlace(s, k, o.type, o.x, o.y);
      if (why) return why;
      return placeBuilding(s, k, o.type, o.x, o.y) ? '' : 'Not enough resources';
    }
    case 'train':
      if (!fields('type') || !UNIT_ORDER.includes(o.type)) return invalid;
      return trainCompany(s, k, o.type);
    case 'research':
      if (!fields('id') || typeof o.id !== 'string') return invalid;
      return setResearch(s, k, o.id) ? '' : 'That study is unavailable';
    // Coordinates can already be stale when a guest's tap arrives. Resolve
    // the targeted commander and validate sight on the authoritative tick.
    case 'focus': {
      if(!fields('ids','enemy','withGeneral')||!Number.isSafeInteger(o.enemy))return invalid;
      return issueGeneralAttack(s,seat,o.ids,o.enemy,o.withGeneral);
    }
    case 'general': {
      if (!fields('mode', 'x', 'y') || !onMap(s, o.x, o.y)) return invalid;
      if (o.mode === 'move' || o.mode === 'attack') return issueFieldOrder(s, seat, o.mode, o.x, o.y);
      if (o.mode !== 'hold' && o.mode !== 'recall') return invalid;
      return commandOrder(s, seat, o.mode);
    }
    case 'troops': {
      if(!onMap(s,o.x,o.y))return invalid;
      const flag=keys.includes('withGeneral');
      if(flag&&o.withGeneral!==true)return invalid;
      const required=['mode','x','y','ids',...(flag?['withGeneral']:[])];
      if(o.mode==='patrol'){
        if(!fields(...required,'px','py')||
          !onMap(s,o.px!,o.py!)||o.px===o.x&&o.py===o.y)return invalid;
      }else if(!fields(...required))return invalid;
      return troops(s, k, o);
    }
    case 'fleet': {
      // A successful pickup replaces Guard with a march to the barge.
      // Keep the reference in case an adjacent company boards immediately.
      const passenger=o.action==='load'?s.companies.find(c=>c.id===o.company):undefined;
      const why=applyFleetOrder(s,seat,o);
      if(!why && passenger?.stance===1)delete passenger.stance;
      return why;
    }
    case 'hero': return applyHero(s,seat,o);
    case 'treaty':
      return applyTreaty(s,seat,o);
    case 'rally':
      return fields() ? rallyGeneral(s,seat) : invalid;
    case 'market': {
      if(!fields('cargo','buy','gold','lot') || !CARGO.includes(o.cargo) || typeof o.buy!=='boolean' ||
         !Number.isSafeInteger(o.gold)||!Number.isSafeInteger(o.lot))return invalid;
      const quote=tradeQuote(s,k,o.cargo,o.buy);
      if(quote.gold!==o.gold||quote.lot!==o.lot)return 'Price or quantity changed. Check the new quote.';
      return trade(s,k,o.cargo,o.buy);
    }
    case 'upgrade': {
      if(!fields('building','tier')||!Number.isSafeInteger(o.building)||![2,3].includes(o.tier))return invalid;
      const b=s.buildings.find(b=>b.id===o.building && b.owner===seat);
      return b ? startUpgrade(s,k,b,o.tier) : 'Select your own building';
    }
    case 'signal': {
      if(!fields('call','x','y') || !onMap(s,o.x,o.y) || !['attack','defend'].includes(o.call))return invalid;
      const keep=s.kingdoms.find(k=>k.hx===o.x && k.hy===o.y);
      const eligible=(id:number)=>!keep||keep.alive && !!s.war[id][keep.id]===(o.call==='attack');
      if(!eligible(seat))return 'Choose a matching attack or defense target';
      const recipients=s.kingdoms.filter(k=>k.human && k.alive && k.id!==seat && !s.war[seat][k.id] && eligible(k.id)).map(k=>k.id);
      if(!recipients.length)return 'No allies can answer this signal';
      if(s.tick-(s.signals?.[seat]?.tick??-100)<25)return 'Wait 5 seconds between signals';
      (s.signals??={})[seat]={recipients,tick:s.tick,x:o.x,y:o.y,call:o.call};
      return '';
    }
    case 'surrender':
      if (!fields()) return invalid;
      releaseHero(s,seat);
      surrender(s, k);
      return '';
    default:
      return invalid;
  }
}

function troops(s: State, k: Kingdom, { ids, withGeneral, mode, x, y, px, py }: Extract<Order, {kind: 'troops'}>): string {
  if (!Array.isArray(ids) || !ids.length || ids.length > s.companies.length ||
      !ids.every(Number.isSafeInteger) || new Set(ids).size !== ids.length) return invalid;
  const cs = s.companies.filter(c => c.owner === k.id && c.hp > 0 && ids.includes(c.id));
  if (cs.length !== ids.length) return 'Choose only your own companies';
  for(const c of cs) {
    const status=duty(s,c);
    if(status==='Regrouping')return 'Routing companies must regroup first';
    if(status==='Boarding')return 'Boarding in progress. Hold the barge to cancel pickup.';
    if(status)return 'Company on assignment';
  }
  const stationary=mode==='hold'||mode==='recall';
  const far=mode==='patrol'&&px!==undefined&&py!==undefined?{px,py}:undefined;
  if(!stationary){
    if (mode !== 'attack' && mode !== 'move' && mode !== 'scout' && mode!=='patrol' && mode!=='guard') return invalid;
    if (!walkable(s, x, y) || !cs.every(c => canReach(s, c, x, y))) return 'Choose reachable land or a ford';
    if(far&&(!walkable(s,far.px,far.py)||!cs.every(c=>canReach(s,c,far.px,far.py))))
      return 'Choose reachable patrol points';
  }
  if(withGeneral){
    const why=leadArmy(s,k.id,mode,x,y,cs[0]);
    if(why)return 'General: '+why+'. Deselect the general in Group to send only troops.';
  }
  // Guard uses the same defensive stance as solo. A replacement order
  // releases the post only after every company and waypoint has passed.
  for (const c of cs) {
    if(mode==='guard')c.stance=1;
    else if(c.stance===1)delete c.stance;
  }
  if (stationary) {
    for (const c of cs) orderCompany(s, c, { kind: mode, k: -1,
      tx: mode === 'hold' ? Math.floor(c.x) : k.hx, ty: mode === 'hold' ? Math.floor(c.y) : k.hy + 1 });
    return '';
  }
  if(mode==='guard'||mode==='patrol'){
    const previous=cs.map(c=>c.order);
    orderGroup(s,cs,mode,x,y,far);
    cs.forEach((c,i)=>{
      if(c.order===previous[i])orderCompany(s,c,{kind:mode,tx:x,ty:y,k:-1,...far});
    });
    return '';
  }
  const target = mode === 'attack' ? attackTarget(s, k.id, x, y) : undefined;
  if (target || mode === 'scout') {
    // Each order is mutable as a target moves or a scout turns away.
    for (const c of cs) orderCompany(s, c, target ? { ...target } : { kind: 'scout', tx: x, ty: y, k: -1 });
  } else {
    const kind = mode === 'move' ? 'move' : 'amove';
    const previous = cs.map(c => c.order);
    orderGroup(s, cs, kind, x, y);
    // In a dense town the formation planner can run out of empty slots.
    cs.forEach((c, i) => {
      if (c.order === previous[i]) orderCompany(s, c, { kind, tx: x, ty: y, k: -1 });
    });
  }
  return '';
}

function attackTarget(s: State, seat: number, tx: number, ty: number): CompanyOrder | undefined {
  const b = bAtXY(s, tx, ty);
  if (b && hostile(s, seat, b.owner))
    return { kind: b.type === 'keep' ? 'assault' : 'raid', id: b.id, k: b.owner, tx, ty };
  const camp = s.camps?.find(cp => cp.x === tx && cp.y === ty);
  if (camp) return { kind: 'attack', tt: 'camp', id: camp.id, k: -1, tx, ty };
  if(!fieldVisible(s,seat,tx,ty))return;
  const foe = s.companies.find(c => c.hp > 0 && hostile(s, seat, c.owner) &&
    Math.floor(c.x) === tx && Math.floor(c.y) === ty);
  if (foe) return { kind: 'attack', tt: 'c', id: foe.id, k: foe.owner, tx, ty };
}

// A quick replay checksum, independent of camera frame rate, local labels,
// toasts, combat effects and the order a client enumerates object properties.
// Exclude private map signals. They never affect simulation or other orders.
export function matchDigest(s: State): string {
  const state = [
    s.seed, s.coop, s.teams, s.escorted, s.beaconControl, s.difficulty, s.limit, s.layout, treatyDigest(s), questDigest(s),
    s.pact, s.rel, s.truce, s.warSince, s.tick, s.rng, s.nextId, s.terrain, s.war, s.over?.winner, s.over?.type,
    s.kingdoms.map(k => [k.alive, k.res, k.pop, k.popAcc, k.loyalty, k.era, k.techs,
      k.researching, k.rprog, k.training, k.stats, k.weariness, k.alarm, k.levied,
      k.human, k.autoAb, k.human ? null : k.ai, k.mkt, k.rates.net, k.rates.learning, k.rates.capCompanies]),
    s.buildings.map(({ shot, ...b }) => b),
    s.companies, s.ships, heroDigest(s), s.camps, s.campAt,
    s.generals?.map(({ yaw, ...g }) => g),
  ];
  const wire = JSON.stringify(state, (_, v) => {
    if (typeof v === 'number') return Math.round(v * 1000);
    if (v && typeof v === 'object' && !Array.isArray(v))
      return Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]]));
    return v;
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < wire.length; i++) hash = Math.imul(hash ^ wire.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}
