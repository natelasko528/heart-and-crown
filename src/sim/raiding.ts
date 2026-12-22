// Raiding (solo): troops beside an undefended workplace stop its work and carry off its goods; rivals send raid parties. Numbers in RAID in data.ts.
import { B, RAID, U } from './data';
import { chronicle, getB, hostile, isDone, orderCompany, rnd, toast, type Building, type Company, type Kingdom, type State } from './sim';

const gap = (b: Building, c: { x: number; y: number }) => Math.hypot(c.x - b.x - 0.5, c.y - b.y - 0.5);
/** Is a workplace watched: troops of its realm (or an ally's) close by, or a finished tower or keep in reach. */
export function guarded(s: State, b: Building) {
  return s.companies.some(c => c.owner >= 0 && !hostile(s, c.owner, b.owner) && (c.owner === b.owner || !!s.pact[c.owner][b.owner]) && c.route === undefined && gap(b, c) <= RAID.guard) ||
    s.buildings.some(t => t.owner === b.owner && (t.type === 'tower' || t.type === 'keep') && isDone(t) && Math.hypot(t.x - b.x, t.y - b.y) <= RAID.tower);
}
export const lootOf = (s: State, b: Building): [string, number] | undefined => { const g = RAID.goods[b.type]; return g && [g[0], Math.round(g[1] * (1 + RAID.perEra * s.kingdoms[b.owner].era))]; };
/** The human realm's workplaces under the looters' hands, and the rivals' under yours (for labels and the warning chip). */
export const looting = (s: State) => s.buildings.filter(b => b.loot !== undefined && (b.seized ?? 0) > s.time);

function loot(s: State) {
  for (const b of s.buildings) {
    const goods = RAID.goods[b.type];
    if (!goods) continue;
    let raider: Company | undefined;
    if (isDone(b) && s.time >= (b.looted ?? -1e9) + RAID.rest)
      for (const c of s.companies) if (c.owner >= 0 && c.type !== 'siege' && c.route === undefined && gap(b, c) <= RAID.reach && hostile(s, c.owner, b.owner)) { raider = c; break; }
    if (!raider || guarded(s, b)) { b.loot = undefined; b.seized = undefined; continue; }
    const k = s.kingdoms[b.owner], thief = s.kingdoms[raider.owner], [res, amt] = lootOf(s, b)!, name = B[b.type].name;
    b.loot = (b.loot ?? 0) + 1; b.seized = s.time + 1.2;
    if (b.loot === 1) {
      if (k.human) toast(s, k.id, `${thief.name} is looting your ${name}: work has stopped, and in ${RAID.secs} seconds they carry off ${amt} ${res}. Troops beside it or a watchtower stop them.`, 'bad', b.x, b.y);
      else if (thief.human) toast(s, thief.id, `Your men are looting ${k.name}'s ${name}: hold here ${RAID.secs} seconds to carry off ${amt} ${res}.`, 'info', b.x, b.y);
    }
    if (b.loot < RAID.secs) continue;
    const key = res as keyof Kingdom['res'], took = Math.floor(Math.min(amt, k.res[key]));
    // what the raiders cannot find in the stores they strip from the place itself: the prize is the same
    k.res[key] -= took; thief.res[key] += amt; b.loot = b.seized = undefined; b.looted = s.time;
    if (k.human) { chronicle(s, `${thief.name} looted your ${name}.`, 'war'); toast(s, k.id, `${thief.name} rode off with ${took} ${res} from your ${name}.`, 'bad', b.x, b.y); }
    else if (thief.human) toast(s, thief.id, `Looted ${k.name}'s ${name} · +${amt} ${res}`, 'receipt', b.x, b.y);
  }
}
/** Home again once the party has its loot, is spent, or has been away too long. */
function recall(s: State) {
  for (const c of s.companies) {
    if (c.party === undefined) continue;
    const o = c.order, b = o.kind === 'raid' && o.id !== undefined ? getB(s, o.id) : undefined;
    if (c.rest !== undefined || c.route !== undefined) continue;
    if (s.time < c.party && b && !(b.looted !== undefined && s.time - b.looted < RAID.rest) && c.hp > c.maxHp * 0.4) continue;
    c.party = undefined;
    if (o.kind === 'raid') { const k = s.kingdoms[c.owner]; orderCompany(s, c, { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }); }
  }
}
function send(s: State, k: Kingdom) {
  const foes = s.kingdoms.filter(o => o.alive && o.id !== k.id && s.war[k.id][o.id] && s.time >= (o.rebuildUntil ?? 0));
  const o = foes.find(f => f.human && !s.headless) ?? foes[Math.floor(rnd(s) * foes.length)];
  if (!o) return false;
  const free = s.companies.filter(c => c.owner === k.id && c.type !== 'siege' && c.hp > c.maxHp * 0.7 && c.proj === undefined && c.route === undefined && c.rest === undefined && c.supply === undefined && c.party === undefined && !['assault', 'raid'].includes(c.order.kind))
    .sort((a, b) => U[b.type].speed - U[a.type].speed || a.id - b.id);
  const n = Math.min(RAID.party[s.difficulty], free.length - 1);
  if (n < 1) return false;
  // the outlying, unwatched workplaces first
  const marks = s.buildings.filter(b => b.owner === o.id && RAID.goods[b.type] && isDone(b) && !(b.looted !== undefined && s.time - b.looted < RAID.rest) && !guarded(s, b))
    .sort((a, b) => Math.hypot(b.x - o.hx, b.y - o.hy) - Math.hypot(a.x - o.hx, a.y - o.hy) || a.id - b.id);
  const b = marks[Math.floor(rnd(s) * Math.min(3, marks.length))];
  if (!b) return false;
  for (const c of free.slice(0, n)) { orderCompany(s, c, { kind: 'raid', tx: b.x, ty: b.y, k: o.id, id: b.id }); c.party = s.time + RAID.out; }
  if (o.human) toast(s, o.id, `${k.name} sends a raid party after your ${B[b.type].name}.`, 'warn', b.x, b.y);
  return true;
}
/** Once a second on the solo clock. */
export function tickRaids(s: State) {
  loot(s);
  recall(s);
  if (s.time < s.graceUntil || s.tutorial && s.tut >= 0) return;
  const every = RAID.every[s.difficulty];
  for (const k of s.kingdoms) {
    if (!k.alive || (k.human && !s.headless) || k.vassalOf !== undefined) continue;
    k.raidNext ??= s.time + every * (0.3 + ((s.seed + k.id * 17) % 50) / 100); // no draw from the seeded stream until a party rides
    if (s.time < k.raidNext) continue;
    k.raidNext = s.time + (send(s, k) ? every * (0.85 + rnd(s) * 0.3) : 30);
  }
}
