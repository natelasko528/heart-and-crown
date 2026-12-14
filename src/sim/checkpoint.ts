import { B, DT, ERA_NAMES, RES, T, TECH, U } from './data';
import { EVENTS, step, type Company, type State } from './sim';

const known = (table: object, id: string) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(table, id);
const terrain = new Set<number>(Object.values(T));
const vessel = (type: string) => type === 'cutter' || type === 'barge';

/** Older realms may predate whole systems. If a collection is present, every
 * entry must be safe to read even before the first simulation update. */
export function looksLikeSave(s: State): boolean {
  if (!s || !Number.isSafeInteger(s.w) || !Number.isSafeInteger(s.h) || s.w < 1 || s.h < 1 ||
      !Number.isFinite(s.time) || !Number.isSafeInteger(s.tick) || s.tick < 0) return false;
  const cells = s.w * s.h;
  const onMap = (p: {x:number; y:number}) => p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
    p.x >= 0 && p.x < s.w && p.y >= 0 && p.y < s.h;
  const place = (p: {id:number; x:number; y:number}) => onMap(p) && Number.isSafeInteger(p.id) &&
    Number.isInteger(p.x) && Number.isInteger(p.y);
  const path = (a: number[]) => Array.isArray(a) && a.every(i => Number.isSafeInteger(i) && i >= 0 && i < cells);
  if (![s.terrain, s.bAt, s.explored].every(a => Array.isArray(a) && a.length === cells && a.every(Number.isFinite)) ||
      !s.terrain.every(t => terrain.has(t))) return false;

  const ks = s.kingdoms;
  const owns = (owner: number) => Number.isInteger(owner) && !!ks[owner];
  if (!Array.isArray(ks) || !ks.length || !ks.every((k, i) => k?.id === i && typeof k.name === 'string'
    && typeof k.ruler === 'string' && typeof k.color === 'string' && Number.isInteger(k.era) && !!ERA_NAMES[k.era]
    && Array.isArray(k.techs) && k.techs.every(id => known(TECH, id))
    && Array.isArray(k.training) && k.training.every(q => q && known(U, q.type) && Number.isFinite(q.t))
    && k.rates?.parts && k.stats && k.warn && k.ai
    && RES.every(r => Number.isFinite(k.res?.[r]) && Number.isFinite(k.rates.net?.[r])))) return false;
  if (![s.war, s.warSince, s.pact, s.truce, s.rel].every(a => Array.isArray(a) && a.length === ks.length &&
    a.every(row => Array.isArray(row) && row.length === ks.length))) return false;

  if (s.sites !== undefined && (!Array.isArray(s.sites) || !s.sites.every(v => place(v) && typeof v.name === 'string' &&
    ['village', 'abbey', 'shrine', 'cache'].includes(v.sk)))) return false;
  if (s.proj !== undefined && (!Array.isArray(s.proj) || !s.proj.every(p => place(p) && typeof p.name === 'string' &&
    ['manuscript', 'marble', 'hold'].includes(p.kind) && (p.owner === -1 || owns(p.owner))))) return false;
  if (s.camps !== undefined && (!Array.isArray(s.camps) || !s.camps.every(c => place(c) && (c.kind === 'camp' || c.kind === 'ruin')
    && [c.hp, c.maxHp, c.next, c.gar].every(Number.isFinite)))) return false;
  if (s.cev !== undefined && (!Array.isArray(s.cev) || !s.cev.every(e => e && [e.t, e.x, e.y].every(Number.isFinite)))) return false;
  if (s.mis !== undefined && (!s.mis || !s.mis.base || !s.mis.since ||
    ![s.mis.done, s.mis.skipped, s.mis.chDone].every(Array.isArray))) return false;
  if (s.event && (!known(EVENTS, s.event.id) || !Number.isFinite(s.event.until))) return false;
  if (s.ships !== undefined && (!Array.isArray(s.ships) || !s.ships.every(v => onMap(v) && Number.isSafeInteger(v.id)
    && vessel(v.type) && owns(v.owner) && Number.isSafeInteger(v.home) && [v.hp, v.maxHp, v.cargo, v.heading].every(Number.isFinite)
    && v.maxHp > 0 && path(v.path) && v.order && Number.isInteger(v.order.tx) && Number.isInteger(v.order.ty)
    && ['move', 'patrol', 'trade', 'hold', 'return'].includes(v.order.kind)))) return false;
  const company = (c: Company) => onMap(c) && c.order && path(c.path)
    && (c.owner === -1 || owns(c.owner)) && known(U, c.type);
  if (!Array.isArray(s.companies) || !s.companies.every(company)) return false;
  if (s.ships?.some(v => v.passenger !== undefined || v.pickup !== undefined || v.meeting !== undefined || v.landing !== undefined)) {
    const ids = new Set([...s.companies, ...s.ships].map(unit => unit.id)), assigned = new Set<number>();
    if (!Array.isArray(s.buildings)) return false;
    for (const b of s.buildings) if (b) ids.add(b.id);
    const tile = (p: {x: number; y: number}) => onMap(p) && Number.isInteger(p.x) && Number.isInteger(p.y);
    for (const v of s.ships) {
      const {passenger: c, pickup, meeting, landing} = v;
      if (c !== undefined) {
        if (!company(c) || v.type !== 'barge' || v.cargo !== 0 || c.owner !== v.owner || c.x !== v.x || c.y !== v.y ||
            !Number.isSafeInteger(c.id) || c.id <= 0 || c.id >= s.nextId || ids.has(c.id) || U[c.type].outlaw || !(c.hp > 0 && c.maxHp > 0) ||
            ![c.hp, c.maxHp, c.fight, c.repath].every(Number.isFinite) || c.order.kind !== 'hold' ||
            c.path.length || v.order.kind === 'trade' || v.order.kind === 'patrol') return false;
        ids.add(c.id);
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
  return Array.isArray(s.buildings) && s.buildings.every(b => place(b) && owns(b.owner) && known(B, b.type)
      && (b.launch === undefined || (b.type === 'harbor' && b.launch && vessel(b.launch.type) && Number.isFinite(b.launch.t))))
    && Array.isArray(s.log) && s.log.every(line => line && typeof line.text === 'string' && typeof line.kind === 'string' && Number.isFinite(line.t))
    && Array.isArray(s.toasts) && s.toasts.every(t => t && typeof t.text === 'string' && typeof t.kind === 'string' && Number.isFinite(t.n))
    && Array.isArray(s.rubble) && s.rubble.every(r => r && [r.x, r.y, r.t].every(Number.isFinite));
}

/** Sites, projects and economy run on different ticks of each second. Try
 * every phase on a copy so validation never advances the player's clock. */
export function canResume(s: State) {
  try {
    const probe: State = JSON.parse(JSON.stringify(s));
    for (let i = 0; i < Math.ceil(1 / DT); i++) step(probe);
    return true;
  } catch { return false; }
}
