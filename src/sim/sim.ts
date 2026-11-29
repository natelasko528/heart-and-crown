// Headless-capable simulation. State is one plain serializable object; nothing here touches the DOM.
import { B, BType, U, UType, TECH, RES, ResKey, Cost, T, DT, COUNTER, CATHEDRAL_STAGES, PACE, STYLES, Personality, ADVANCE_NEEDS, ERA_NAMES, EDICTS, FORT_MUL, isFort, COMBAT, OUTLAW } from './data';
import { genMap } from './mapgen';

export interface Building { id: number; type: BType; owner: number; x: number; y: number; hp: number; maxHp: number; prog: number; stage: number; }
// Orders. move: go there, ignoring foes unless struck. amove: go there, fighting anything hostile on the way. attack: a chosen company
// (tt 'c') or outlaw lair (tt 'camp'), by id. patrol: walk between (tx,ty) and (px,py). guard: stand by a friendly building (id).
export interface Order { kind: 'hold' | 'scout' | 'raid' | 'assault' | 'recall' | 'move' | 'amove' | 'attack' | 'patrol' | 'guard'; tx: number; ty: number; k: number; id?: number; tt?: 'c' | 'camp'; px?: number; py?: number; leg?: number; }
// Outlaw lairs: bandit camps send raids at every realm; ruins hold loot guarded by brigands. They belong to no realm (owner -1).
export interface Camp { id: number; kind: 'camp' | 'ruin'; x: number; y: number; hp: number; maxHp: number; next: number; gar: number; }
export interface Company { id: number; owner: number; type: UType; x: number; y: number; hp: number; maxHp: number; order: Order; path: number[]; repath: number; fight: number;
  // all optional, so older saves load: stance (0 aggressive, 1 defensive, 2 hold fire), current target, the order to resume after healing, who struck last and when, outlaw bookkeeping
  stance?: number; tgt?: number; resume?: Order; hitBy?: number; hitAt?: number; stuck?: number; camp?: number; pill?: number; tut?: boolean; }
export interface Rates { net: Record<ResKey, number>; learning: number; popCap: number; need: number; staff: number; loyTarget: number; foodCap: number; capCompanies: number; parts: Record<string, [string, number][]>; }
export interface Kingdom {
  id: number; name: string; ruler: string; color: string; personality: Personality; human: boolean; alive: boolean;
  res: Record<ResKey, number>; pop: number; popAcc: number; loyalty: number; tax: number; era: number;
  techs: string[]; researching: string | null; rprog: number; keepId: number; hx: number; hy: number;
  weariness: number; loyBuff: number; famineUntil: number; plagueUntil: number; nextCalamity: number; calamity: string; calWarned: boolean;
  revoltT: number; starving: boolean; training: { type: UType; t: number }[]; rates: Rates;
  ai: { next: number; aim: string; target: number; lastPeaceAsk: number; demand: number; paid?: number; fallUntil?: number; campAt?: number; muster?: { x: number; y: number; t: number; k: number; go?: number } };
  alarm?: { x: number; y: number; t: number }; rally?: { x: number; y: number };
  edict: string; edictAt: number; levied: boolean;
  stats: { built: number; razed: number; lost: number; kills: number; losses: number; keeps?: number };
  warn: Record<string, number>;
}
export interface GameEvent { id: string; until: number; data: any; }
export interface State {
  v: number; seed: number; rng: number; tick: number; time: number; w: number; h: number; size: string;
  terrain: number[]; bAt: number[]; buildings: Building[]; companies: Company[]; kingdoms: Kingdom[];
  war: number[][]; pact: number[][]; rel: number[][]; warSince: number[][]; truce: number[][];
  explored: number[]; log: { t: number; text: string; kind: string }[];
  toasts: { n: number; t: number; text: string; kind: string; x?: number; y?: number; pic?: string; title?: string }[]; toastN: number;
  event: GameEvent | null; nextEventAt: number;
  over: null | { winner: number; type: string; time: number; why: string };
  difficulty: number; nextId: number; tutorial: boolean; headless: boolean; graceUntil: number;
  rubble: { x: number; y: number; t: number }[]; tut: number; lastEvent: string; pace: number; limit: number; amb: { id: string; target: number; until?: number } | null; ambAt: number; evUsed?: string[]; ambLast: string; ambDone: number;
  camps?: Camp[]; campAt?: number;
}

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
  const n = countOf(s, k.id, type); const mul = type === 'cathedral' ? s.pace : type === 'wall' ? 1 + 0.03 * n : 1 + 0.15 * n;
  const c: Cost = {}; for (const r of RES) if (B[type].cost[r]) c[r] = Math.round(B[type].cost[r]! * mul / 5) * 5; return c;
}
export function costOfU(k: Kingdom, type: UType): Cost {
  const c: Cost = {}; const mul = has(k, 'levy_law') ? 0.75 : 1;
  for (const r of RES) if (U[type].cost[r]) c[r] = Math.round(U[type].cost[r]! * mul / 5) * 5; return c;
}
export const techCost = (s: State, id: string) => Math.round(TECH[id].cost * (TECH[id].era === 0 ? 1 : s.pace) / 5) * 5;
export const atkMul = (k: Kingdom) => (has(k, 'crusading_zeal') ? 1.2 : 1) * (k.edict === 'war' ? 1.2 : k.edict === 'scholars' ? 0.8 : 1);
export function setEdict(s: State, k: Kingdom, id: string) { if (!EDICTS[id] || id === k.edict || s.time < k.edictAt) return false; k.edict = id; k.edictAt = s.time + 120; k.rates = computeRates(s, k); return true; }
export const strength = (s: State, k: number) => { let v = 0; for (const c of s.companies) if (c.owner === k) v += c.hp * U[c.type].atk / 100 + (c.type === 'siege' ? 4 : 0); return v; };
export const companiesOf = (s: State, k: number) => s.companies.filter(c => c.owner === k);

// ---------- adjacency: the layout puzzle ----------
export function yieldAt(s: State, owner: number, type: BType, x: number, y: number): { v: number; parts: [string, number][] } {
  const cnt = { forest: 0, hill: 0, water: 0, farm: 0, cottage: 0, wall: 0, noisy: 0, holy: 0, market: 0, school: 0, barracks: 0 };
  for (const [dx, dy] of N8) {
    const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= s.w || ny >= s.h) continue;
    const t = s.terrain[ny * s.w + nx]; const nb = bAtXY(s, nx, ny);
    if (t === T.FOREST) cnt.forest++; if (t === T.HILL && !nb) cnt.hill++; if (t === T.WATER || t === T.FORD) cnt.water++;
    if (nb && nb.owner === owner) {
      if (nb.type === 'farm') cnt.farm++; if (nb.type === 'cottage') cnt.cottage++; if (nb.type === 'wall') cnt.wall++;
      if (nb.type === 'mine' || nb.type === 'quarry') cnt.noisy++; if (nb.type === 'barracks') cnt.barracks++;
      if (nb.type === 'monastery' || nb.type === 'cathedral') cnt.holy++; if (nb.type === 'market') cnt.market++;
      if (nb.type === 'monastery' || nb.type === 'university') cnt.school++;
    }
  }
  const parts: [string, number][] = []; let v = 0;
  const add = (l: string, n: number) => { if (n) { parts.push([l, n]); v += n; } };
  switch (type) {
    case 'farm': { add('Field', 0.6); if (s.terrain[y * s.w + x] === T.FERTILE) add('Rich soil', 0.3); if (cnt.water) add('Water nearby', 0.12); add('Neighbouring farms', 0.06 * Math.min(2, cnt.farm)); break; }
    case 'lumber': add(`Forest tiles ×${Math.min(5, cnt.forest)}`, 0.2 * Math.min(5, cnt.forest)); break;
    case 'quarry': add('Quarry face', 0.24); add('Hills around', 0.05 * Math.min(3, cnt.hill)); break;
    case 'mine': add('Seam', 0.22); add('Hills around', 0.06 * Math.min(3, cnt.hill)); break;
    case 'market': { add('Stalls', 0.14); add('Cottages around', 0.06 * Math.min(5, cnt.cottage)); if (cnt.wall) add('Walls choke trade', -v * 0.25 * Math.min(3, cnt.wall)); break; }
    case 'monastery': { add('Cloister', 0.3); add('Quiet woods & water', 0.07 * Math.min(3, cnt.forest + cnt.water)); add('Noisy neighbours', -0.1 * Math.min(2, cnt.noisy + cnt.barracks)); v = Math.max(0.08, v); break; }
    case 'university': add('Lecture halls', 0.6); add('Scholars nearby', 0.12 * Math.min(3, cnt.school)); break;
    case 'cottage': { if (cnt.market) add('Market close by', 6); if (cnt.holy || cnt.school) add('Bells & books close by', 6); if (cnt.noisy) add('Mine or quarry next door', -8); if (cnt.barracks) add('Barracks next door', -4); break; }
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
export function demolish(s: State, b: Building) { if (b.type !== 'keep') removeBuilding(s, b); }
function removeBuilding(s: State, b: Building) {
  const i = s.buildings.indexOf(b); if (i < 0) return; s.buildings.splice(i, 1); s.bAt[b.y * s.w + b.x] = 0; cache.delete(s);
  s.rubble.push({ x: b.x, y: b.y, t: s.time }); if (s.rubble.length > 30) s.rubble.shift();
}
export function fundCathedral(s: State, k: Kingdom): boolean {
  const b = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral'); if (!b || b.prog !== -1) return false;
  const c = costOfB(s, k, 'cathedral'); if (!canAfford(k, c)) return false; pay(k, c); b.prog = 0; return true;
}

// ---------- economy ----------
export function computeRates(s: State, k: Kingdom): Rates {
  const parts: Record<string, [string, number][]> = { food: [], timber: [], stone: [], iron: [], gold: [], learning: [], loyalty: [], pop: [] };
  const sums: Record<string, number> = {}; const cnt: Record<string, number> = {};
  let need = 0, cap = 0, happy = 0, cottages = 0, foodCap = 250, barracks = 0, unis = 0, monasteries = 0, markets = 0, cathedralStage = 0, infirm = 0;
  const mine: Building[] = [];
  for (const b of s.buildings) if (b.owner === k.id && isDone(b)) {
    mine.push(b); need += B[b.type].workers; cap += B[b.type].housing ?? 0;
    if (b.type === 'cottage') { cottages++; happy += Math.max(-10, Math.min(12, yieldAt(s, k.id, 'cottage', b.x, b.y).v)); }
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
  let mk = 0; for (const b of mine) { const o = B[b.type].out; if (!o) continue; let y = yieldAt(s, k.id, b.type, b.x, b.y).v * tmul[b.type] * staff * loyMul; if (b.type === 'market' && ++mk > 3) y *= 0.5; /* a fourth market and beyond compete for the same trade */ sums[b.type] = (sums[b.type] ?? 0) + y; cnt[b.type] = (cnt[b.type] ?? 0) + 1; }
  const put = (key: string, label: string, v: number) => { if (Math.abs(v) > 0.0005) parts[key].push([label, v]); };
  for (const t of Object.keys(sums)) put(B[t as BType].out!, `${B[t as BType].plural} ×${cnt[t]}`, sums[t]);
  const ed = k.edict;
  if (ed === 'harvest') put('food', 'Harvest Edict', (sums.farm ?? 0) * 0.25);
  if (ed === 'works') { put('timber', 'Great Works', (sums.lumber ?? 0) * 0.2); put('stone', 'Great Works', (sums.quarry ?? 0) * 0.2); }
  if (ed === 'fairs') put('timber', 'Market Fairs', -(sums.lumber ?? 0) * 0.2);
  put('food', 'Keep gardens', 0.4); put('timber', 'Keep woodlot', 0.25); put('gold', 'Keep tolls', 0.12); put('learning', 'Court scribes', 0.3);
  put('food', `${k.pop} people eat`, -0.045 * k.pop);
  const taxRate = [0.005, 0.009, 0.015][k.tax] * (has(k, 'royal_demesne') ? 1.3 : 1) * (0.6 + 0.008 * k.loyalty);
  put('gold', ['Light taxes', 'Fair taxes', 'Heavy taxes'][k.tax], taxRate * k.pop);
  let uf = 0, ug = 0, nc = 0; for (const c of s.companies) if (c.owner === k.id) { uf += U[c.type].food; ug += U[c.type].gold; nc++; }
  put('food', `${nc} companies eat`, -uf); put('gold', 'Soldiers\' pay', -ug); put('gold', 'University salaries', -0.5 * unis);
  // the new learning of the Renaissance needs patrons: gold has a use to the very end
  if (k.researching && TECH[k.researching].era === 3) put('gold', 'Patrons of the new learning', -0.9);
  const sum = (key: string) => parts[key].reduce((a, p) => a + p[1], 0);
  { const g = parts.gold.filter(p => p[1] > 0).reduce((a, p) => a + p[1], 0); if (has(k, 'banking')) put('gold', 'Banking', g * 0.25); if (ed === 'fairs') put('gold', 'Market Fairs', g * 0.25); if (ed === 'works') put('gold', 'Great Works', -g * 0.2); }
  const lmul = (has(k, 'scholasticism') ? 0.25 : 0) + (has(k, 'printing_press') ? 0.4 : 0);
  { const base = sum('learning'); if (lmul) put('learning', has(k, 'printing_press') ? 'Printed books' : 'Scholasticism', base * lmul); if (ed === 'scholars') put('learning', 'Scholars\' Peace', base * 0.25); if (ed === 'harvest') put('learning', 'Harvest Edict', -base * 0.2); }
  if (famine < 1) parts.food.push(['Hard winter (farms)', 0]);
  if (staff < 1) for (const key of ['food', 'timber', 'stone', 'iron', 'gold', 'learning']) parts[key].push([`Only ${Math.round(staff * 100)}% of jobs filled`, 0]);
  // loyalty
  put('loyalty', 'The crown\'s due', 55); put('loyalty', ['Light taxes', 'Fair taxes', 'Heavy taxes'][k.tax], [7, 0, -12][k.tax]);
  if (cottages) put('loyalty', 'Where the cottages stand', happy / cottages);
  put('loyalty', 'Monasteries', Math.min(5, monasteries)); put('loyalty', 'Cathedral rising', cathedralStage * 2);
  if (has(k, 'folk_moots')) put('loyalty', 'Folk moots', 8);
  if (ed === 'war') put('loyalty', 'War Footing', -8);
  if (k.starving) put('loyalty', 'Starvation', -25);
  if (s.time < k.plagueUntil) put('loyalty', 'Plague', -10);
  put('loyalty', 'War weariness', -Math.min(20, k.weariness)); put('loyalty', 'Festivals & favours', k.loyBuff);
  if (k.era >= 2) put('loyalty', 'Crowded, restless towns', -Math.max(0, Math.min(22, (k.pop - 40) * 0.4 - markets * 2.5)));
  parts.pop.push(['Homes', cap]); parts.pop.push(['Jobs to fill', -need]);
  return {
    net: { food: sum('food'), timber: sum('timber'), stone: sum('stone'), iron: sum('iron'), gold: sum('gold') }, learning: sum('learning'),
    popCap: cap, need, staff, loyTarget: Math.max(0, Math.min(100, sum('loyalty'))), foodCap, capCompanies: 2 + 2 * barracks, parts,
  };
}

function econ(s: State, k: Kingdom) {
  if ((s.tick + k.id) % 5 === 0) k.rates = computeRates(s, k);
  const r = k.rates;
  for (const key of RES) k.res[key] = Math.max(0, k.res[key] + r.net[key] * DT);
  k.res.food = Math.min(k.res.food, r.foodCap);
  const wasStarving = k.starving; k.starving = k.res.food <= 0 && r.net.food < 0;
  if (k.starving && !wasStarving) { toast(s, k.id, 'The granaries are empty. Your people are starving.', 'bad'); }
  // people
  k.popAcc += DT;
  if (k.starving) { if (k.popAcc >= 6) { k.popAcc = 0; k.pop = Math.max(2, k.pop - 1); } }
  else if (k.pop > r.popCap) { if (k.popAcc >= 4) { k.popAcc = 0; k.pop--; } }
  else if (k.pop < r.popCap && k.res.food > 15 && k.loyalty >= 25) { if (k.popAcc >= (k.loyalty > 70 ? 4 : 5.5)) { k.popAcc = 0; k.pop++; } }
  else k.popAcc = 0;
  if (s.time < k.plagueUntil && s.tick % 25 === 0 && k.pop > 4) k.pop -= 1;
  k.loyalty += Math.sign(r.loyTarget - k.loyalty) * Math.min(Math.abs(r.loyTarget - k.loyalty), 1.2 * DT);
  k.weariness = Math.max(0, k.weariness - 0.06 * DT); k.loyBuff = Math.max(0, k.loyBuff - 0.05 * DT);
  // unrest
  if (k.loyalty < 35 && throttled(s, k, 'unrest', 45)) { if (k.loyalty < 25) toast(s, k.id, 'Mobs are burning buildings. Lower taxes, feed them, or hold a tourney.', 'bad', undefined, undefined, 'ev_revolt', 'Revolt!'); else toast(s, k.id, 'Loyalty is failing. Below 25 the people will revolt.', 'bad'); }
  if (k.loyalty < 25) { k.revoltT += DT; if (k.revoltT > 22) { k.revoltT = 0; const own = s.buildings.filter(b => b.owner === k.id && b.type !== 'keep' && b.type !== 'cathedral'); if (own.length) { const b = own[Math.floor(rnd(s) * own.length)]; toast(s, k.id, `Rioters burned a ${B[b.type].name}.`, 'bad', b.x, b.y); k.stats.lost++; removeBuilding(s, b); } } } else k.revoltT = 0;
  // research
  if (k.researching) {
    const unpaid = TECH[k.researching].era === 3 && k.res.gold <= 0;
    if (unpaid && throttled(s, k, 'patrons', 60)) toast(s, k.id, 'Your patrons are unpaid. Renaissance studies crawl at half speed until there is gold again.', 'warn');
    k.rprog += r.learning * (unpaid ? 0.5 : 1) * DT; const t = TECH[k.researching];
    if (k.rprog >= techCost(s, k.researching)) {
      k.techs.push(k.researching); k.rprog = 0;
      if (t.advance) { k.era++; chronicle(s, `${k.name} entered the ${ERA_NAMES[k.era]}.`, 'era'); toast(s, k.id, ['', 'Stone keeps rise and lords swear oaths. Plague now travels the roads.', 'Castles, cathedrals and crowded towns. Keep your people content.', 'Printing, banking and patrons to be paid. The last race has begun.'][k.era], 'good', undefined, undefined, 'era_' + k.era, ERA_NAMES[k.era]); if (!k.human) toast(s, 0, `${k.name} entered the ${ERA_NAMES[k.era]}.`, 'info'); }
      else toast(s, k.id, `${t.name} mastered. Choose a new study.`, 'good');
      if (k.researching === 'fortification') for (const b of s.buildings) if (b.owner === k.id && (b.type === 'keep' || b.type === 'wall' || b.type === 'tower')) { b.hp *= 1.6; b.maxHp *= 1.6; }
      k.researching = null;
    }
  }
  // calamities, announced ahead of time so they can be prepared for
  if (!k.calWarned && s.time > k.nextCalamity - 25) {
    k.calWarned = true; k.calamity = k.era >= 1 && rnd(s) < 0.5 ? 'plague' : 'famine';
    toast(s, k.id, k.calamity === 'plague' ? 'Travellers speak of plague on the roads. It will reach you soon.' : 'The elders smell a hard winter coming. Stock your larder.', 'warn');
  }
  if (s.time > k.nextCalamity) {
    if (k.calamity === 'plague') { const inf = countOf(s, k.id, 'infirmary', true) > 0; k.plagueUntil = s.time + (inf ? 15 : 32); toast(s, k.id, inf ? 'Your herbalists blunt the worst of it.' : 'Your people are dying. An infirmary would have halved the toll.', 'bad', undefined, undefined, 'ev_plague', 'Plague'); if (k.human) chronicle(s, 'Plague swept through your realm.', 'bad'); }
    else { k.famineUntil = s.time + 40; toast(s, k.id, countOf(s, k.id, 'granary', true) ? 'Farms yield less for a while. Your granary softens the blow.' : 'Farms yield little for a while. A granary would have softened it.', 'bad', undefined, undefined, 'ev_famine', 'A hard winter'); }
    k.nextCalamity = s.time + 170 + rnd(s) * 90; k.calWarned = false;
  }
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
  return true;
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
  c.order = o; c.path = []; c.repath = 0; c.resume = undefined; c.tgt = undefined; c.stuck = 0;
}
const walkable = (s: State, x: number, y: number) => x >= 0 && y >= 0 && x < s.w && y < s.h && s.terrain[Math.floor(y) * s.w + Math.floor(x)] !== T.WATER;
/** n distinct free tiles around a target, nearest first, so a group stands in formation instead of on one spot. */
export function formationSlots(s: State, tx: number, ty: number, n: number): [number, number][] {
  const c: [number, number, number][] = [];
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = tx + dx, y = ty + dy; if (!walkable(s, x, y) || s.bAt[y * s.w + x] || (s.camps && s.camps.some(q => q.x === x && q.y === y))) continue; c.push([x, y, dx * dx + dy * dy * 1.1 + (dy < 0 ? 0.05 : 0)]); }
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
}
/** Can this company walk to that tile at all? (Used to refuse an order instead of leaving troops standing.) */
export function canReach(s: State, c: Company, tx: number, ty: number) { const cx = Math.floor(c.x), cy = Math.floor(c.y); return (cx === tx && cy === ty) || findPath(s, c.owner, cx, cy, tx, ty).length > 0; }
function tileCost(s: State, owner: number, i: number): number {
  const t = s.terrain[i]; if (t === T.WATER) return Infinity;
  let c = t === T.GRASS || t === T.FERTILE ? 1 : 1.6;
  const id = s.bAt[i]; if (id) { const b = getB(s, id)!; if (b.owner === owner) return c; if (b.type === 'wall') return hostile(s, owner, b.owner) ? 30 : Infinity; c += 2; }
  return c;
}
export function findPath(s: State, owner: number, sx: number, sy: number, tx: number, ty: number): number[] {
  const w = s.w, n = w * s.h, start = sy * w + sx, goal = ty * w + tx; if (start === goal) return [];
  const dist = new Float32Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1); dist[start] = 0;
  const heap: number[] = [start];
  const push = (i: number) => { heap.push(i); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (dist[heap[p]] <= dist[heap[c]]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let p = 0; for (;;) { let m = p; const l = 2 * p + 1, r = l + 1; if (l < heap.length && dist[heap[l]] < dist[heap[m]]) m = l; if (r < heap.length && dist[heap[r]] < dist[heap[m]]) m = r; if (m === p) break; [heap[p], heap[m]] = [heap[m], heap[p]]; p = m; } } return top; };
  while (heap.length) {
    const i = pop(); if (i === goal) break; const x = i % w, y = (i / w) | 0;
    for (let d = 0; d < 8; d++) { const nx = x + N8[d][0], ny = y + N8[d][1]; if (nx < 0 || ny < 0 || nx >= w || ny >= s.h) continue; const j = ny * w + nx;
      let c = j === goal ? 1 : tileCost(s, owner, j); if (c === Infinity) continue;
      if (d >= 4) { if (s.terrain[y * w + nx] === T.WATER || s.terrain[ny * w + x] === T.WATER) continue; c *= 1.41; }
      const nd = dist[i] + c; if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push(j); } }
  }
  if (prev[goal] < 0) return []; const path: number[] = []; for (let i = goal; i !== start; i = prev[i]) path.push(i); return path.reverse();
}
function hurtCompany(s: State, c: Company, dmg: number, by: number, src?: Company) {
  c.hp -= dmg; c.fight = s.time; const k = c.owner >= 0 ? s.kingdoms[c.owner] : null;
  if (src) { c.hitBy = src.id; c.hitAt = s.time; if (k) k.alarm = { x: c.x, y: c.y, t: s.time }; } // a company under attack calls its neighbours
  if (c.hp <= 0) { const i = s.companies.indexOf(c); if (i >= 0) s.companies.splice(i, 1);
    if (!k) { if (by === 0) toast(s, 0, `Your men cut down the ${U[c.type].name.toLowerCase()}.`, 'good', Math.floor(c.x), Math.floor(c.y)); return; } // outlaws: no realm mourns them
    k.stats.losses++; k.weariness += by < 0 ? 1 : 4; if (by >= 0) s.kingdoms[by].stats.kills++;
    toast(s, c.owner, `Your ${U[c.type].name} were destroyed.`, 'bad', Math.floor(c.x), Math.floor(c.y)); }
}
function hurtCamp(s: State, cp: Camp, dmg: number, by: number) {
  cp.hp -= dmg; if (cp.hp > 0 || !s.camps) return; const i = s.camps.indexOf(cp); if (i < 0) return; s.camps.splice(i, 1); s.campAt = s.time + OUTLAW.respawn;
  s.rubble.push({ x: cp.x, y: cp.y, t: s.time }); if (s.rubble.length > 30) s.rubble.shift();
  const k = s.kingdoms[by]; if (!k) return; for (const r of RES) k.res[r] += OUTLAW.campLoot[r] ?? 0; k.stats.razed++;
  chronicle(s, `${k.human ? 'You' : k.name} burned out a bandit camp.`, 'war');
  toast(s, by, `The bandit camp burns. Their hoard is yours: ${lootText(OUTLAW.campLoot)}.`, 'good', cp.x, cp.y); if (by !== 0 && s.explored[cp.y * s.w + cp.x]) toast(s, 0, `${k.name} burned out a bandit camp.`, 'info', cp.x, cp.y);
}
const lootText = (c: Cost) => RES.filter(r => c[r]).map(r => `+${c[r]} ${r}`).join(', ');
function hurtBuilding(s: State, b: Building, dmg: number, by: number) {
  b.hp -= dmg; const k = s.kingdoms[b.owner]; k.alarm = { x: b.x + 0.5, y: b.y + 0.5, t: s.time }; // troops standing nearby come to its defence
  if (throttled(s, k, 'atk' + b.id, 20)) toast(s, b.owner, by < 0 ? `Bandits are pillaging your ${B[b.type].name}!` : `Your ${B[b.type].name} is under attack!`, 'bad', b.x, b.y);
  if (b.type === 'keep' && b.hp > 0 && b.hp < b.maxHp * 0.6 && !k.levied) { k.levied = true; const lv = k.human ? [3, 3, 2][s.difficulty] : 2; for (let i = 0; i < lv; i++) spawnCompany(s, k, i === 2 && has(k, 'fletching') ? 'archers' : 'militia'); toast(s, k.id, `Smiths, farmers and millers take up spears to defend the keep. ${lv === 3 ? 'Three' : 'Two'} companies of levies join you.`, 'warn', k.hx, k.hy, 'ev_laststand', 'The people rise!'); }
  if (b.hp > 0) return;
  if (by < 0) { if (b.type === 'keep') { b.hp = 1; return; } k.stats.lost++; toast(s, b.owner, `Bandits burned your ${B[b.type].name} to the ground.`, 'bad', b.x, b.y); removeBuilding(s, b); return; } // outlaws never take a keep
  const atk = s.kingdoms[by]; atk.stats.razed++; atk.res.gold += 35 + 20 * atk.era; k.stats.lost++; k.weariness += 3;
  if (b.type === 'keep') { eliminate(s, k, atk); return; }
  if (b.type === 'cathedral') chronicle(s, `${atk.name} pulled down ${k.name}'s unfinished cathedral.`, 'war');
  toast(s, by, `Your men razed a ${B[b.type].name}. +${35 + 20 * atk.era} gold in plunder.`, 'good', b.x, b.y);
  removeBuilding(s, b);
}
function eliminate(s: State, k: Kingdom, by: Kingdom) {
  k.alive = false; chronicle(s, `${by.name} stormed the keep of ${k.name}. The realm is no more.`, 'war');
  // the victor carries off the treasury: conquest pays for the next war
  by.stats.keeps = (by.stats.keeps ?? 0) + 1;
  { const loot = Math.round(120 + 0.6 * k.res.gold); by.res.gold += loot; by.res.iron += Math.round(0.5 * k.res.iron); by.res.stone += Math.round(0.5 * k.res.stone); by.weariness = Math.max(0, by.weariness - 6); toast(s, by.id, `The treasury of ${k.name} is yours: +${loot} gold, and their stores of iron and stone.`, 'good', k.hx, k.hy); }
  toast(s, 0, k.human ? 'Your keep has fallen.' : `${k.name} has fallen to ${by.human ? 'your banners' : by.name}.`, k.human ? 'bad' : 'warn', k.hx, k.hy);
  for (const b of s.buildings.filter(b => b.owner === k.id)) removeBuilding(s, b);
  s.companies = s.companies.filter(c => c.owner !== k.id);
  for (const o of s.kingdoms) { s.war[k.id][o.id] = s.war[o.id][k.id] = 0; s.pact[k.id][o.id] = s.pact[o.id][k.id] = 0; }
  if (k.human && !s.headless) s.over = { winner: by.id, type: 'conquest', time: s.time, why: `${by.name} broke your walls and took your keep.` };
}
function moveToward(s: State, c: Company, tx: number, ty: number) {
  const cx = Math.floor(c.x), cy = Math.floor(c.y); const gx = Math.floor(tx), gy = Math.floor(ty);
  if (cx === gx && cy === gy) { stepTo(c, tx, ty, U[c.type].speed * DT); return; }
  c.repath -= DT;
  if (!c.path.length || c.repath <= 0 || c.path[c.path.length - 1] !== gy * s.w + gx) { c.path = findPath(s, c.owner, cx, cy, gx, gy); c.repath = 2.5; }
  if (!c.path.length) return;
  let nxt = c.path[0]; if (nxt === cy * s.w + cx) { c.path.shift(); if (!c.path.length) return; nxt = c.path[0]; }
  const nb = s.bAt[nxt] ? getB(s, s.bAt[nxt]) : undefined;
  if (nb && nb.owner !== c.owner && nb.type === 'wall' && hostile(s, c.owner, nb.owner)) { strikeBuilding(s, c, nb); return; }
  const t = s.terrain[cy * s.w + cx]; const slow = t === T.FOREST || t === T.HILL || t === T.FORD ? 0.7 : 1;
  stepTo(c, (nxt % s.w) + 0.5, Math.floor(nxt / s.w) + 0.5, U[c.type].speed * slow * DT);
}
function stepTo(c: Company, tx: number, ty: number, d: number) { const dx = tx - c.x, dy = ty - c.y, l = Math.hypot(dx, dy); if (l <= d) { c.x = tx; c.y = ty; } else { c.x += dx / l * d; c.y += dy / l * d; } }
const vigor = (c: Company) => 0.5 + 0.5 * c.hp / c.maxHp;
function strikeBuilding(s: State, c: Company, b: Building) { const k = c.owner >= 0 ? s.kingdoms[c.owner] : null; c.fight = s.time; hurtBuilding(s, b, U[c.type].bld * vigor(c) * (k ? atkMul(k) : 1) * (c.type === 'siege' ? (k && k.era >= 3 ? 1.25 : 1) : isFort(b.type) ? FORT_MUL : 1) * DT, c.owner); }
const holdHere = (c: Company) => { c.order = { kind: 'hold', tx: Math.floor(c.x), ty: Math.floor(c.y), k: -1 }; c.path = []; };
function strike(s: State, c: Company, foe: Company) {
  const k = c.owner >= 0 ? s.kingdoms[c.owner] : null; const drill = k && c.type === 'militia' && has(k, 'militia_drill') ? 1.25 : 1;
  hurtCompany(s, foe, U[c.type].atk * (c.tut ? OUTLAW.tutorial.atk / U[c.type].atk : 1) * COUNTER[c.type][foe.type] * vigor(c) * (k ? atkMul(k) : 1) * drill * DT, c.owner, c); c.fight = s.time;
}
// close with a foe and fight; archers give ground before melee troops instead of standing toe to toe
function engage(s: State, c: Company, foe: Company) {
  const def = U[c.type], fd = Math.hypot(foe.x - c.x, foe.y - c.y); c.tgt = foe.id;
  if (fd > def.range) { moveToward(s, c, foe.x, foe.y); return; }
  strike(s, c, foe);
  if (def.range > 1.5 && U[foe.type].range < 1.5 && fd < COMBAT.kiteAt && c.type !== 'siege') { const l = fd || 1, d = def.speed * COMBAT.kiteSpeed * DT, nx = c.x + (c.x - foe.x) / l * d, ny = c.y + (c.y - foe.y) / l * d; if (walkable(s, nx, ny) && !s.bAt[Math.floor(ny) * s.w + Math.floor(nx)]) { c.x = nx; c.y = ny; c.path = []; } }
}
// the best foe within R of the company (and within L of its post, or beside a cry for help): nearest, but reaching further for the troops it counters
function acquire(s: State, c: Company, R: number, ax: number, ay: number, L: number, al: { x: number; y: number } | null): Company | null {
  let best: Company | null = null, bs = 1e9;
  for (const e of s.companies) { if (!hostile(s, c.owner, e.owner)) continue; const d = Math.hypot(e.x - c.x, e.y - c.y); if (d > R + (e.id === c.tgt ? 1.5 : 0)) continue;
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
  if (Math.hypot(c.x - tx - 0.5, c.y - ty - 0.5) <= 0.3) return true; const px = c.x, py = c.y; moveToward(s, c, tx + 0.5, ty + 0.5);
  if (px === c.x && py === c.y) { c.stuck = (c.stuck ?? 0) + DT; if (c.stuck > 3) { c.stuck = 0; return true; } } else c.stuck = 0; return false;
}
// outlaws: camp guards hold their lair, raiders pillage one building and ride home, everyone fights whoever comes close
function tickOutlaw(s: State, c: Company) {
  const def = U[c.type], o = c.order; const cp = s.camps ? s.camps.find(x => x.id === c.camp) : undefined; const hx = cp ? cp.x + 0.5 : o.tx + 0.5, hy = cp ? cp.y + 0.5 : o.ty + 0.5;
  if (o.kind === 'raid' && c.hp < c.maxHp * OUTLAW.flee) { c.order = { kind: 'recall', tx: Math.floor(hx), ty: Math.floor(hy), k: -1 }; c.path = []; }
  if (c.order.kind !== 'recall') { let foe: Company | null = null, fd = c.tut ? 1.6 : OUTLAW.sight;
    for (const e of s.companies) if (e.owner >= 0) { const d = Math.hypot(e.x - c.x, e.y - c.y); if (d < fd + (e.id === c.tgt ? 1 : 0) && (o.kind !== 'hold' || Math.hypot(e.x - hx, e.y - hy) <= OUTLAW.leash)) { fd = d; foe = e; } }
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
function tickCompany(s: State, c: Company) {
  if (c.owner < 0) { tickOutlaw(s, c); return; }
  const k = s.kingdoms[c.owner], def = U[c.type], o = c.order; const st = c.type === 'siege' ? 2 : c.stance ?? 0, agg = st === 0;
  if (Math.hypot(c.x - k.hx - 0.5, c.y - k.hy - 0.5) < 3.2 && s.time - c.fight > 4) c.hp = Math.min(c.maxHp, c.hp + 2.5 * DT);
  if ((k.res.food <= 0 && k.rates.net.food < 0) || (k.res.gold <= 0 && k.rates.net.gold < 0)) { c.hp -= 0.8 * DT; if (c.hp <= 0) { hurtCompany(s, c, 1, -1); return; } if (throttled(s, k, 'desert', 40)) toast(s, k.id, 'Unpaid, unfed soldiers are deserting.', 'bad'); }
  // defensive stance: badly hurt troops fall back to the keep, heal, and return to what they were doing
  if (st === 1 && c.type !== 'siege' && c.hp < c.maxHp * COMBAT.fallback && o.kind !== 'recall') { const was = o.kind === 'raid' || o.kind === 'assault' || o.kind === 'attack' ? undefined : o; c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.resume = was; c.path = []; c.tgt = undefined; toast(s, k.id, `Your wounded ${def.name} are falling back to heal.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
  // a target the player pointed at: pursued whatever the stance
  if (o.kind === 'attack' && o.tt === 'c') { const foe = s.companies.find(e => e.id === o.id); if (!foe || !hostile(s, c.owner, foe.owner)) { holdHere(c); return; } o.tx = Math.floor(foe.x); o.ty = Math.floor(foe.y); engage(s, c, foe); return; }
  // who to fight unasked: sight R around the company, leash L around its post
  let R = 0, L = 1e9, ax = c.x, ay = c.y;
  switch (o.kind) {
    case 'hold': case 'guard': R = agg ? COMBAT.aggSight : COMBAT.defSight; L = agg ? COMBAT.aggLeash : COMBAT.defLeash; ax = o.tx + 0.5; ay = o.ty + 0.5; break;
    case 'amove': case 'patrol': R = agg ? COMBAT.aggSight : COMBAT.defSight; break;
    case 'raid': case 'assault': case 'attack': R = COMBAT.raidSight; break;
    case 'scout': case 'recall': R = COMBAT.passSight; break;
    case 'move': R = c.hitAt !== undefined && s.time - c.hitAt < 2 ? def.range + 1.5 : 0; break; // on the march they only hit back
  }
  if (st === 2) R = 0;
  const al = R > 0 && (o.kind === 'hold' || o.kind === 'guard') && k.alarm && s.time - k.alarm.t < COMBAT.alarmFor && Math.hypot(k.alarm.x - ax, k.alarm.y - ay) <= (agg ? COMBAT.alarmAgg : COMBAT.alarmDef) ? k.alarm : null;
  const foe = R > 0 ? acquire(s, c, R, ax, ay, L, al) : null;
  if (foe) { engage(s, c, foe); return; }
  c.tgt = undefined;
  if (al && Math.hypot(c.x - al.x, c.y - al.y) > 1.5) { moveToward(s, c, al.x, al.y); return; }
  if (o.kind === 'attack') { // an outlaw lair
    const cp = s.camps ? s.camps.find(x => x.id === o.id) : undefined; if (!cp) { holdHere(c); return; }
    const d = Math.hypot(cp.x + 0.5 - c.x, cp.y + 0.5 - c.y);
    if (cp.kind === 'ruin') { if (d > 0.8) { if (marchTo(s, c, cp.x, cp.y)) holdHere(c); } return; } // the hoard is taken once its guards are dead and a company stands on it
    if (d <= Math.max(def.range, 1.45)) { c.fight = s.time; hurtCamp(s, cp, def.bld * vigor(c) * atkMul(k) * DT, c.owner); } else moveToward(s, c, cp.x + 0.5, cp.y + 0.5); return;
  }
  if (c.hp < c.maxHp * 0.3 && (o.kind === 'raid' || o.kind === 'assault')) { c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; toast(s, k.id, `Your battered ${def.name} are falling back.`, 'warn', Math.floor(c.x), Math.floor(c.y)); return; }
  if (o.kind === 'hold' || o.kind === 'guard') { if (o.kind === 'guard' && o.id && !getB(s, o.id)) o.kind = 'hold'; if (Math.hypot(c.x - o.tx - 0.5, c.y - o.ty - 0.5) > 0.3) moveToward(s, c, o.tx + 0.5, o.ty + 0.5); return; }
  if (o.kind === 'move' || o.kind === 'amove') { if (o.kind === 'amove' && R > 0 && strikeNearby(s, c)) return; if (marchTo(s, c, o.tx, o.ty)) holdHere(c); return; }
  if (o.kind === 'patrol') { if (R > 0 && strikeNearby(s, c)) return; const far = !!o.leg && o.px !== undefined && o.py !== undefined; if (marchTo(s, c, far ? o.px! : o.tx, far ? o.py! : o.ty)) o.leg = o.leg ? 0 : 1; return; }
  if (o.kind === 'recall') { if (Math.hypot(c.x - k.hx - 0.5, c.y - k.hy - 1.5) > 0.6) moveToward(s, c, k.hx + 0.5, k.hy + 1.5); else if (!c.resume) c.order = { kind: 'hold', tx: k.hx, ty: k.hy + 1, k: -1 }; else if (c.hp >= c.maxHp * COMBAT.healed) { c.order = c.resume; c.resume = undefined; c.path = []; } return; }
  if (o.kind === 'scout') {
    if (o.tx < 0 || Math.hypot(c.x - o.tx - 0.5, c.y - o.ty - 0.5) < 0.6 || (c.repath <= 0 && !c.path.length && o.tx >= 0 && rnd(s) < 0.3)) {
      let best = -1, bs = -1e9;
      for (let i = 0; i < 24; i++) { const x = 1 + Math.floor(rnd(s) * (s.w - 2)), y = 1 + Math.floor(rnd(s) * (s.h - 2)), j = y * s.w + x; if (s.terrain[j] === T.WATER) continue;
        const sc = (k.human && !s.explored[j] ? 40 : 0) - Math.hypot(x - c.x, y - c.y) * (k.human ? 1 : 0.2) + rnd(s) * 6; if (sc > bs) { bs = sc; best = j; } }
      if (best >= 0) { o.tx = best % s.w; o.ty = Math.floor(best / s.w); c.path = []; c.repath = 0; }
    }
    if (o.tx >= 0) moveToward(s, c, o.tx + 0.5, o.ty + 0.5); return;
  }
  // raid / assault
  const tk = s.kingdoms[o.k]; if (!tk || !tk.alive || !s.war[c.owner][o.k]) { c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; return; }
  let target: Building | undefined;
  if (o.kind === 'assault') target = getB(s, tk.keepId);
  else {
    let bd = 1e9;
    for (const b of s.buildings) if (b.owner === o.k && b.type !== 'keep') { const dt = Math.hypot(b.x - o.tx, b.y - o.ty); if (dt > 3.6) continue; const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y) + (b.type === 'wall' ? 6 : 0); if (d < bd) { bd = d; target = b; } }
    if (!target) { for (const b of s.buildings) if (b.owner === o.k && b.type !== 'keep' && b.type !== 'wall') { const d = Math.hypot(b.x + 0.5 - c.x, b.y + 0.5 - c.y); if (d < 8 && d < bd) { bd = d; target = b; } } if (target) { o.tx = target.x; o.ty = target.y; } }
    if (!target) { c.order = { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }; c.path = []; return; }
  }
  if (!target) return;
  const d = Math.hypot(target.x + 0.5 - c.x, target.y + 0.5 - c.y);
  // an assault forms up out of bowshot until its slow trebuchets arrive, instead of feeding the keep one company at a time
  if (o.kind === 'assault' && c.type !== 'siege' && d < 6.5 && d > 4.2) { for (const e of s.companies) if (e.owner === c.owner && e.type === 'siege' && e.order.kind === 'assault' && e.order.k === o.k && Math.hypot(target.x + 0.5 - e.x, target.y + 0.5 - e.y) > 7.5) return; }
  if (d <= Math.max(def.range, 1.45)) strikeBuilding(s, c, target); else moveToward(s, c, target.x + 0.5, target.y + 0.5);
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
    if (!tb) continue; const n = Math.min(3, 1 + Math.floor(s.time / OUTLAW.raidGrow));
    for (let i = 0; i < n; i++) spawnOutlaw(s, 'bandits', cp.x, cp.y, { kind: 'raid', tx: tb.x, ty: tb.y, k: k.id, id: tb.id }, cp.id);
    toast(s, k.id, `Bandits are riding for your ${B[tb.type].name}. Troops posted nearby will fight them; tap the bandits to send more.`, 'warn', tb.x, tb.y);
  }
  if (s.campAt && s.time >= s.campAt) { s.campAt = 0; const size = s.size as 'small' | 'medium' | 'large'; if (camps.filter(c => c.kind === 'camp').length < (OUTLAW.camps[size] ?? 2)) { const at = freeSpot(s, 80); if (at) camps.push({ id: s.nextId++, kind: 'camp', x: at[0], y: at[1], hp: OUTLAW.campHp, maxHp: OUTLAW.campHp, next: s.time + OUTLAW.raidEvery[1], gar: 0 }); } }
}

// ---------- diplomacy ----------
export function declareWar(s: State, a: number, b: number) {
  if (a === b || s.war[a][b]) return; const A = s.kingdoms[a], Bk = s.kingdoms[b]; const hadPact = !!s.pact[a][b];
  if (s.pact[a][b]) { s.pact[a][b] = s.pact[b][a] = 0; for (const o of s.kingdoms) if (o.id !== a) { s.rel[o.id][a] -= 20; s.rel[a][o.id] -= 20; } chronicle(s, `${A.name} tore up its pact with ${Bk.name}.`, 'war'); }
  s.war[a][b] = s.war[b][a] = 1; s.warSince[a][b] = s.warSince[b][a] = s.time; s.rel[a][b] = s.rel[b][a] = -60;
  chronicle(s, `${A.name} declared war on ${Bk.name}.`, 'war');
  if (b === 0) toast(s, 0, `${A.name} has declared war on you!${hadPact ? ' They have torn up your trade pact.' : ''}`, 'bad', A.hx, A.hy); else if (a !== 0) toast(s, 0, `${A.name} declared war on ${Bk.name}.`, 'info');
  else toast(s, 0, `You are now at war with ${Bk.name}.${hadPact ? ' Your trade pact is torn up, and every court trusts you less.' : ''} Their troops will be attacked on sight.`, 'bad', Bk.hx, Bk.hy);
}
export function makePeace(s: State, a: number, b: number) {
  if (!s.war[a][b]) return; s.war[a][b] = s.war[b][a] = 0; s.rel[a][b] = s.rel[b][a] = -10; s.truce[a][b] = s.truce[b][a] = s.time + 180;
  chronicle(s, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} made peace.`, 'peace');
  if (a !== 0 && b !== 0) toast(s, 0, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} made peace.`, 'info');
}
export function threat(s: State, k: Kingdom): number {
  const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
  const cath = c ? (c.stage + (c.prog > 0 ? c.prog : 0)) / CATHEDRAL_STAGES : 0;
  const flow = k.researching === 'the_flowering' ? 0.5 + 0.5 * k.rprog / techCost(s, 'the_flowering') : 0;
  return Math.max(cath, flow);
}
export function aiWantsPeace(s: State, k: Kingdom, other: Kingdom): boolean {
  const dur = s.time - s.warSince[k.id][other.id]; if (dur < 60) return false;
  if (s.difficulty > 0 && threat(s, other) >= 0.55) return false;
  const mine = strength(s, k.id), theirs = strength(s, other.id);
  if (k.personality === 'merchant') return dur > 90;
  if (k.personality === 'warlord') return mine < 0.7 * theirs || dur > 420;
  return mine < theirs || dur > 300;
}
export function proposePeace(s: State, from: Kingdom, to: Kingdom): boolean { if (!s.war[from.id][to.id]) return false; if (to.human && !s.headless) return false; if (aiWantsPeace(s, to, from)) { makePeace(s, from.id, to.id); return true; } return false; }
export function proposePact(s: State, from: Kingdom, to: Kingdom): boolean {
  if (s.war[from.id][to.id] || s.pact[from.id][to.id]) return false;
  const ok = to.personality === 'merchant' ? s.rel[to.id][from.id] >= -25 : to.personality === 'warlord' ? s.rel[to.id][from.id] >= 20 : s.rel[to.id][from.id] >= -5;
  if (ok) signPact(s, from.id, to.id); return ok;
}
export function signPact(s: State, a: number, b: number) { s.pact[a][b] = s.pact[b][a] = 1; s.rel[a][b] += 15; s.rel[b][a] += 15; chronicle(s, `${s.kingdoms[a].name} and ${s.kingdoms[b].name} signed a trade pact.`, 'peace'); }

// ---------- decisions put to the player ----------
export interface EventDef { title: string; text: (s: State, d: any) => string; choices: { label: string; cost?: Cost; costFn?: (d: any) => Cost; hint: string; run: (s: State, k: Kingdom, d: any) => string }[]; ok?: (s: State, k: Kingdom) => boolean; }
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
  wedding: { title: 'A marriage of houses', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} proposes a wedding between your families.`, choices: [
    { label: 'Give a dowry', cost: { gold: 60 }, hint: 'They become far friendlier', run: (s, _k, d) => { s.rel[d.from][0] += 45; s.rel[0][d.from] += 45; chronicle(s, `Your house was joined by marriage to ${s.kingdoms[d.from].name}.`, 'peace'); return 'The feast lasts three days. They will think twice before turning on you.'; } },
    { label: 'Politely decline', hint: 'Nothing changes', run: () => 'The envoy hides his disappointment well.' }] },
  heir: { title: 'A claimant at your door', text: (s, d) => `A young noble with a signet ring claims the throne of ${s.kingdoms[d.from].name} and begs your protection.`, choices: [
    { label: 'Shelter him', hint: 'His followers join you; his rival is furious', run: (s, k, d) => { s.rel[d.from][0] -= 35; s.rel[0][d.from] -= 35; if (companiesOf(s, 0).length + k.training.length < k.rates.capCompanies) { spawnCompany(s, k, 'militia'); return 'His sworn spearmen take your colours.'; } k.res.gold += 40; return 'His followers have no room in your ranks, but they pay for their keep. +40 gold.'; } },
    { label: 'Hand him over', hint: '+50 gold and their gratitude', run: (s, k, d) => { k.res.gold += 50; s.rel[d.from][0] += 25; s.rel[0][d.from] += 25; return 'A purse arrives with a curt note of thanks.'; } }] },
  tribute: { title: 'An ultimatum', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} demands ${d.amount} gold${d.paid ? ', more than last time' : ''}. "Pay, or we come and take it." It would buy about ${Math.round((d.truce ?? 300) / 60)} minutes of peace.`, choices: [
    { label: 'Pay the tribute', costFn: d => ({ gold: d.amount }), hint: 'Buys a truce; they will ask for more next time', run: (s, _k, d) => { const f = s.kingdoms[d.from]; f.res.gold += d.amount; f.ai.paid = (f.ai.paid ?? 0) + 1; s.truce[0][d.from] = s.truce[d.from][0] = s.time + (d.truce ?? 300); chronicle(s, `You paid tribute to ${s.kingdoms[d.from].name}.`, 'peace'); return 'They take the chest and ride off. They will be back when it is spent.'; } },
    { label: 'Not one coin', hint: 'It means war', run: (s, _k, d) => { declareWar(s, d.from, 0); return 'The envoy smiles thinly. "So be it."'; } }] },
  peace_offer: { title: 'An envoy under a white flag', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} offers peace.`, choices: [
    { label: 'Accept peace', hint: 'The war ends', run: (s, _k, d) => { makePeace(s, 0, d.from); return 'The banners are furled.'; } },
    { label: 'Refuse', hint: 'The war goes on', run: () => 'The envoy rides home with your answer.' }] },
  pact_offer: { title: 'A trade pact', text: (s, d) => `${s.kingdoms[d.from].ruler} of ${s.kingdoms[d.from].name} proposes open roads between your markets.`, choices: [
    { label: 'Sign the pact', hint: 'Both realms: markets +15%', run: (s, _k, d) => { if (!s.war[0][d.from]) signPact(s, 0, d.from); return 'Caravans are already on the road.'; } },
    { label: 'Decline', hint: 'Nothing changes', run: () => 'The envoy bows stiffly and leaves.' }] },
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
export function offerEvent(s: State, id: string, data: any = {}) { if (s.headless || s.event) return false; s.event = { id, until: s.time + 45, data }; return true; }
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
  army: { label: t => `Field ${t} companies at once`, make: (s, k) => { const n = companiesOf(s, k.id).length; return n < 6 ? n + 2 : null; }, cur: (s, k) => companiesOf(s, k.id).length, reward: { food: 80 } },
  loyalty: { label: t => `Raise loyalty to ${t}`, make: (_s, k) => k.loyalty < 68 ? 72 : null, cur: (_s, k) => Math.round(k.loyalty), reward: { gold: 60 } },
  stone: { label: t => `Stockpile ${t} stone`, make: (_s, k) => Math.ceil((k.res.stone + 100) / 50) * 50, cur: (_s, k) => Math.floor(k.res.stone), reward: { timber: 90 } },
  era: { label: () => 'Lead your people into the next age', make: (_s, k) => k.era < 3 ? k.era + 1 : null, cur: (_s, k) => k.era, reward: { gold: 120 } },
  raze: { label: () => 'Burn a rival\'s building', make: (s, k) => s.war[0].some(v => v) ? k.stats.razed + 1 : null, cur: (_s, k) => k.stats.razed, reward: { gold: 90 } },
  market: { label: t => `Ring one market with ${t} cottages`, make: (s, k) => { if (!unlockedB(k, 'market')) return null; const c = bestMarket(s); return c < 4 ? Math.max(3, c + 1) : null; }, cur: s => bestMarket(s), reward: {}, loy: 12 },
  farms: { label: t => `Grow ${t} food a minute from farms`, make: (s, k) => Math.ceil((farmFood(s, k) * 60 + 25) / 10) * 10, cur: (s, k) => Math.round(farmFood(s, k) * 60), reward: { gold: 50 } },
  pact: { label: () => 'Sign a trade pact with a rival', make: s => s.pact[0].some(v => v) || !s.kingdoms.some(o => o.id && o.alive) ? null : 1, cur: s => s.pact[0].some(v => v) ? 1 : 0, reward: { gold: 70 } },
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
export let missionHook: (s: State) => void = () => { };
export const setMissionHook = (f: (s: State) => void) => { missionHook = f; };

export function victoryInfo(s: State, k: Kingdom) {
  const total = s.kingdoms.length - 1, dead = s.kingdoms.filter(o => !o.alive && o.id !== k.id).length;
  const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
  const eraT = k.techs.length / (Object.keys(TECH).length - 3);
  return { conquest: total ? dead / total : 0, cathedral: c ? Math.min(1, (c.stage + Math.max(0, c.prog)) / CATHEDRAL_STAGES) : 0,
    learning: k.techs.includes('the_flowering') ? 1 : k.researching === 'the_flowering' ? 0.5 + 0.5 * k.rprog / techCost(s, 'the_flowering') : Math.min(0.5, eraT * 0.5) };
}
export const prestige = (s: State, k: Kingdom) => Math.round(k.pop + s.buildings.filter(b => b.owner === k.id).length * 2 + k.techs.length * 8 + victoryInfo(s, k).cathedral * 150 + k.stats.kills * 5 + k.stats.razed * 3 + (k.stats.keeps ?? 0) * 90 + (k.id === 0 && !s.headless ? s.ambDone * 10 : 0));

export function step(s: State) {
  if (s.over) return;
  s.tick++; s.time += DT;
  for (const k of s.kingdoms) if (k.alive) econ(s, k);
  for (const b of s.buildings) {
    if (b.type === 'cathedral') {
      if (b.prog >= 0 && b.stage < CATHEDRAL_STAGES) { b.prog += DT / (B.cathedral.time * s.pace); if (b.prog >= 1) { b.stage++; b.prog = b.stage < CATHEDRAL_STAGES ? -1 : 1; const k = s.kingdoms[b.owner];
        chronicle(s, `${k.name} finished stage ${b.stage} of 5 of its cathedral.`, 'wonder'); toast(s, b.owner, b.stage < CATHEDRAL_STAGES ? `Cathedral stage ${b.stage} of 5 complete. Fund the next.` : 'The cathedral is complete!', 'good', b.x, b.y);
        if (!k.human && b.stage >= 2) toast(s, 0, `${k.name}'s cathedral: stage ${b.stage} of 5. Stop them or be eclipsed.`, 'warn', b.x, b.y); } }
    } else if (b.prog < 1) { b.prog += DT / B[b.type].time; if (b.prog >= 1) { b.prog = 1; s.kingdoms[b.owner].rates = computeRates(s, s.kingdoms[b.owner]); } }
    if (b.hp < b.maxHp && s.tick % 5 === 0) b.hp = Math.min(b.maxHp, b.hp + 1.5);
  }
  for (const c of s.companies.slice()) if (c.hp > 0) tickCompany(s, c);
  // companies of one side standing on top of each other are eased apart, so a group reads as a group
  { const cs = s.companies; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const a = cs[i], b = cs[j]; if (a.owner !== b.owner) continue; let dx = b.x - a.x, dy = b.y - a.y; if (Math.abs(dx) > COMBAT.spacing || Math.abs(dy) > COMBAT.spacing) continue; let d = Math.hypot(dx, dy); if (d >= COMBAT.spacing) continue;
      const posted = (c: Company) => c.order.kind === 'hold' || c.order.kind === 'guard' || c.order.kind === 'recall'; if (posted(a) && posted(b) && (a.order.kind === 'recall' || b.order.kind === 'recall' || (a.order.tx === b.order.tx && a.order.ty === b.order.ty))) continue; // sharing a post on purpose
      if (d < 0.01) { dx = ((a.id * 7 + b.id) % 5) - 2 || 1; dy = ((a.id + b.id * 3) % 5) - 2; d = Math.hypot(dx, dy); } const m = COMBAT.push * DT / 2 / d;
      if (walkable(s, a.x - dx * m, a.y - dy * m)) { a.x -= dx * m; a.y -= dy * m; } if (walkable(s, b.x + dx * m, b.y + dy * m)) { b.x += dx * m; b.y += dy * m; } } }
  if (s.tick % 5 === 0) outlaws(s);
  // keeps and towers shoot
  for (const b of s.buildings) if ((b.type === 'keep' || b.type === 'tower') && isDone(b)) {
    let foe: Company | null = null, fd = b.type === 'keep' ? 3.3 : 3.6; for (const c of s.companies) if (hostile(s, b.owner, c.owner)) { const d = Math.hypot(c.x - b.x - 0.5, c.y - b.y - 0.5); if (d < fd) { fd = d; foe = c; } }
    if (foe) hurtCompany(s, foe, (b.type === 'keep' ? 6 : 4) * (has(s.kingdoms[b.owner], 'fortification') ? 1.25 : 1) * (has(s.kingdoms[b.owner], 'gunnery') ? 1.5 : 1) * (foe.type === 'siege' ? 0.5 : 1) * DT, b.owner);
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
      const peers = s.kingdoms.filter(o => o.alive && o.id !== 0 && !s.war[0][o.id]); if (!peers.length) ids = ids.filter(id => id !== 'wedding' && id !== 'heir');
      if (ids.length) { const ws = ids.map(id => eventWeight(id, s, k)); let r = rnd(s) * ws.reduce((a, b) => a + b, 0); let pick = ids[ids.length - 1]; for (let n = 0; n < ids.length; n++) { r -= ws[n]; if (r <= 0) { pick = ids[n]; break; } }
        offerEvent(s, pick, { from: peers.length ? peers[Math.floor(rnd(s) * peers.length)].id : 0, m: 1 + k.era }); used.push(pick); s.lastEvent = pick; }
      s.nextEventAt = s.time + 70 + rnd(s) * 45;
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
  const order = o.personalities ?? (() => { const p = pool.slice(); for (let i = p.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return ['expansionist' as Personality, ...p]; })();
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
