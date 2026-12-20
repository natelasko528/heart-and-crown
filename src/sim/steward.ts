// The steward's orders belong to the solo realm. Absent fields preserve the
// original staffing, recruitment and construction rules in existing saves.
import { B, DT, RES, type BType, type Cost, type ResKey, type UType } from './data';
import { canAfford, canPlace, computeRates, costOfB, countOf, isDone, placeBuilding, siteWorkers, toast, unlockedB,
  type Kingdom, type State } from './sim';

export const trades = [...RES, 'learning'] as const;
type Trade = typeof trades[number];
export type Plan = { type: BType; x: number; y: number };
type Entry = { tick: number; population: number; stock: number[]; income: number[]; expense: number[] };
type Staffing = { first: Trade; favored: number; other: number };
declare module './sim' {
  interface Kingdom {
    priority?: Trade;
    worksPlan?: { running: boolean; sites: Plan[] };
    smithy?: { kits: number; remaining: number; elapsed: number };
    ledger?: Entry[];
  }
  interface Rates { staffing?: Staffing }
}
const solo = (s: State, k: Kingdom) => !s.multiplayer && k.id === 0 && k.human && k.alive;
export const PLAN_MAX = 8;
export const KIT = { timber: 5, iron: 3, saving: 10, ticks: Math.round(12 / DT), limit: 12 };
const SAMPLE = Math.round(10 / DT), HISTORY = 61;

export function validateSteward(s: State, k: Kingdom) {
  const validTrade = (v: Trade) => trades.includes(v);
  const fraction = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
  const nat = (n: number) => Number.isSafeInteger(n) && n >= 0;
  const plan = k.worksPlan, forge = k.smithy, staffing = k.rates?.staffing;
  if (k.priority !== undefined && !validTrade(k.priority)) return false;
  if (staffing !== undefined && !(staffing && validTrade(staffing.first) && fraction(staffing.favored) && fraction(staffing.other))) return false;
  if (plan !== undefined && !(plan && typeof plan.running === 'boolean' && Array.isArray(plan.sites) &&
      plan.sites.length <= PLAN_MAX && plan.sites.every(p => p && nat(p.x) && nat(p.y) && p.x < s.w && p.y < s.h &&
      typeof p.type === 'string' && Object.prototype.hasOwnProperty.call(B, p.type) && p.type !== 'keep' && p.type !== 'cathedral') &&
      new Set(plan.sites.map(p => p.y * s.w + p.x)).size === plan.sites.length)) return false;
  if (forge !== undefined && !(forge && nat(forge.kits) && nat(forge.remaining) && forge.kits + forge.remaining <= KIT.limit &&
      nat(forge.elapsed) && forge.elapsed < KIT.ticks)) return false;
  return k.ledger === undefined || Array.isArray(k.ledger) && k.ledger.length <= HISTORY &&
    k.ledger.every((row, i, all) => row && nat(row.tick) && row.tick <= s.tick && (!i || row.tick > all[i-1].tick) &&
      nat(row.population) && [row.stock, row.income, row.expense].every(a => Array.isArray(a) && a.length === RES.length && a.every(Number.isFinite)));
}

// Assign workers to the chosen trade first. Everyone else shares the
// remainder proportionally, including jobs with no direct resource output.
export function allocation(k: Kingdom, need: number, priorityJobs: number): Staffing | undefined {
  if (!k.priority || !priorityJobs || need <= k.pop) return;
  const first = Math.min(priorityJobs, k.pop);
  return { first:k.priority, favored:first / priorityJobs, other:need === priorityJobs ? 1 : (k.pop - first) / (need - priorityJobs) };
}
export function staffed(k: Kingdom, type: BType) {
  const policy = k.rates.staffing;
  return policy ? (B[type].out === policy.first ? policy.favored : policy.other) : k.rates.staff;
}
export function jobs(s: State, k: Kingdom, trade: Trade) {
  let count = 0;
  for (const b of s.buildings) if (b.owner === k.id && isDone(b) && B[b.type].out === trade) count += siteWorkers(s,b);
  const allocation = k.rates.staffing;
  const rate = allocation ? (allocation.first === trade ? allocation.favored : allocation.other) : k.rates.staff;
  return { count, filled: count * rate };
}
export function setPriority(s: State, k: Kingdom, value: string) {
  if (!solo(s,k) || (value !== 'equal' && !trades.includes(value as Trade))) return false;
  k.priority = value === 'equal' ? undefined : value as Trade;
  k.rates = computeRates(s,k);
  return true;
}

export function trainingLanes(s: State, k: Kingdom) {
  return solo(s,k) ? Math.max(1, countOf(s,k.id,'barracks',true)) : 1;
}
export function forgeCheck(s: State, k: Kingdom) {
  if (!countOf(s,k.id,'barracks',true)) return 'Build a barracks to house the smithy.';
  if (!k.techs.includes('iron_working')) return 'Study Iron Working to forge equipment.';
  if (k.res.iron < KIT.iron || k.res.timber < KIT.timber) return 'Waiting for timber and iron.';
  return '';
}
export function orderKits(s: State, k: Kingdom, amount: number) {
  if (!solo(s,k) || !Number.isInteger(amount) || amount < 0) return false;
  if (amount + (k.smithy?.kits ?? 0) + (k.smithy?.remaining ?? 0) > KIT.limit) return false;
  const f = k.smithy ??= { kits:0, remaining:0, elapsed:0 };
  if (amount === 0) { f.remaining = f.elapsed = 0; return true; }
  f.remaining += amount;
  return true;
}
// Called on a fresh quote. Consume one kit only when the recruit is accepted.
export function kitDiscount(k: Kingdom, type: UType, bill: Cost) {
  if (!k.smithy?.kits) return;
  const key = type === 'militia' ? 'timber' : 'gold';
  if (bill[key]) bill[key] = Math.max(0, bill[key]! - KIT.saving);
}

export function siteIssue(s: State, k: Kingdom, p: Plan) {
  if (p.type === 'keep' || p.type === 'cathedral' || !unlockedB(k,p.type)) return 'Choose an unlocked ordinary building.';
  if (!Number.isInteger(p.x) || !Number.isInteger(p.y) || p.x < 0 || p.y < 0 || p.x >= s.w || p.y >= s.h) return 'Choose a site first.';
  return canPlace(s,k,p.type,p.x,p.y);
}
export function queueSite(s: State, k: Kingdom, p: Plan): string {
  if (!solo(s,k)) return 'Unavailable.';
  const why = siteIssue(s,k,p);
  if (why) return why;
  const plan = k.worksPlan ??= { running:false, sites:[] };
  if (plan.sites.length >= PLAN_MAX) return 'The eight planning spaces are full.';
  if (plan.sites.some(a => a.x === p.x && a.y === p.y)) return 'This plot is already in your plan.';
  plan.sites.push({type:p.type,x:p.x,y:p.y});
  // Never spend on a newly added plot before the player checks the list.
  plan.running = false;
  return '';
}
// Resolve against the stable tile key. A tick may start a construction job
// while the player is tapping the next row in a scrolling list.
export function adjustPlan(s: State, k: Kingdom, action: string, tile: number) {
  const plan = k.worksPlan;
  if (!solo(s,k) || !plan?.sites.length) return false;
  if (action === 'start' || action === 'pause') {
    plan.running = action === 'start';
    return true;
  }
  const q = plan.sites, i = q.findIndex(item => item.y * s.w + item.x === tile);
  if (i < 0) return false;
  if (action === 'cancel') q.splice(i,1);
  else if (action === 'up' && i > 0) [q[i-1],q[i]] = [q[i],q[i-1]];
  else if (action === 'down' && i < q.length-1) [q[i],q[i+1]] = [q[i+1],q[i]];
  else return false;
  if (!q.length) plan.running = false;
  return true;
}
export function waitingForBuilders(s: State, k: Kingdom) {
  return s.buildings.find(b=>b.owner===k.id && b.type!=='cathedral' && !isDone(b));
}

export function entry(s: State, k: Kingdom): Entry {
  const income: number[] = [], expense: number[] = [];
  for (const r of RES) {
    let incoming = 0, spent = 0;
    for (const [,rate] of k.rates.parts[r]) {
      if (rate > 0) incoming += rate;
      else spent -= rate;
    }
    income.push(incoming * 60);
    expense.push(spent * 60);
  }
  return {tick:s.tick,population:k.pop,stock:RES.map(r=>k.res[r]),income,expense};
}

// Include the current balance even when a purchase lands between samples.
// Replace the last sample in the view only, never mutate the saved ledger.
export function balanceHistory(s: State, k: Kingdom, resource: ResKey) {
  const index = RES.indexOf(resource);
  const current = entry(s,k);
  const rows = (k.ledger ?? []).filter(row => row.tick < current.tick);
  rows.push(current);
  const stock = rows.map(row => row.stock[index]);
  const income = rows.map(row => row.income[index]);
  const expense = rows.map(row => row.expense[index]);
  return {
    rows, stock, income, expense, current: current.stock[index],
    change: current.stock[index] - stock[0],
    net: current.income[index] - current.expense[index],
  };
}

export function stewardTick(s: State, k: Kingdom) {
  if (!solo(s,k)) return;
  const plan = k.worksPlan;
  if (plan?.running && plan.sites.length && s.tick % 5 === 0 && !waitingForBuilders(s,k)) {
    const p = plan.sites[0], why = siteIssue(s,k,p);
    if (why) {
      plan.running = false;
      toast(s,k.id,'Building plan paused. Check the first plot in Realm → Steward.','warn');
    } else if (canAfford(k,costOfB(s,k,p.type)) && placeBuilding(s,k,p.type,p.x,p.y)) {
      plan.sites.shift();
      if (!plan.sites.length) plan.running = false;
      toast(s,k.id,'Work started on the ' + B[p.type].name + '.','good',p.x,p.y);
    }
  }
  const f = k.smithy;
  if (f?.remaining && !forgeCheck(s,k) && ++f.elapsed >= KIT.ticks) {
    k.res.iron -= KIT.iron;
    k.res.timber -= KIT.timber;
    f.kits++;
    f.remaining--;
    f.elapsed = 0;
    if (!f.remaining) toast(s,k.id,'Smithy order complete. Equipment ready for recruitment.','good');
  }
  if (!s.headless && (s.tick === 1 || s.tick % SAMPLE === 0)) {
    const rows = k.ledger ??= [];
    if (rows.length >= HISTORY) rows.shift();
    rows.push(entry(s,k));
  }
}
