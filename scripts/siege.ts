// Siege bench: how long does a keep stand against a given army, with and without defences?
//   npx tsx scripts/siege.ts
import { newGame, step, placeBuilding, declareWar, orderCompany, getB, canPlace, assaultOdds, formationSlots, keepTogether } from '../src/sim/sim';
import '../src/sim/ai';
import { U, UType } from '../src/sim/data';
function run(label: string, army: UType[], o: { towers?: number; garrison?: UType[]; fort?: boolean; era?: number; gun?: boolean; walls?: number; mail?: number; away?: UType[] } = {}) {
  const s = newGame({ seed: 4242, size: 'small', difficulty: 1, tutorial: false, headless: true }); const d = s.kingdoms[0], a = s.kingdoms[1]; for (const k of s.kingdoms) k.ai.next = 1e9;
  a.era = o.era ?? 2; if (o.gun) { d.era = 3; d.techs.push('gunnery'); } if (o.walls) (d.arms ??= {}).walls = o.walls; if (o.mail) (a.arms ??= {}).mail = o.mail; if (o.fort) { d.techs.push('fortification'); const kb = getB(s, d.keepId)!; kb.hp *= 1.6; kb.maxHp *= 1.6; }
  let t = o.towers ?? 0; for (let r = 1; r <= 2 && t > 0; r++) for (let dy = -r; dy <= r && t > 0; dy++) for (let dx = -r; dx <= r && t > 0; dx++) if (!canPlace(s, d, 'tower', d.hx + dx, d.hy + dy)) { placeBuilding(s, d, 'tower', d.hx + dx, d.hy + dy, true); t--; }
  const mk = (owner: number, type: UType, x: number, y: number) => { const c = { id: s.nextId++, owner, type, x, y, hp: U[type].hp, maxHp: U[type].hp, order: { kind: 'hold' as const, tx: d.hx, ty: d.hy + 1, k: -1 }, path: [], repath: 0, fight: 0 }; s.companies.push(c); return c; };
  (o.garrison ?? []).forEach((ty, i) => mk(0, ty, d.hx + 0.5 + i * 0.3, d.hy + 1.5));
  // round 5: the defender's army away from home, called back when the attackers march (the forecast should count it)
  (o.away ?? []).forEach((ty, i) => { const x = Math.max(1, Math.min(s.w - 2, d.hx - 12)), y = Math.max(1, Math.min(s.h - 2, d.hy - 8 + i * 0.3)); orderCompany(s, mk(0, ty, x + 0.5, y + 0.5), { kind: 'recall', tx: d.hx, ty: d.hy + 1, k: -1 }); });
  declareWar(s, 1, 0); army.forEach((ty, i) => orderCompany(s, mk(1, ty, d.hx + 5 + (i % 3) * 0.4, d.hy + 4 + (i % 9) * 0.2) /* past nine they stand in a second rank (the 12th used to start on a tile it could not leave) */, { kind: 'assault', tx: d.hx, ty: d.hy, k: 0 }));
  const fc = assaultOdds(s, s.companies.filter(c => c.owner === 1), 0); // the forecast the player is shown before sending them
  let first = 0; const kb = getB(s, d.keepId)!; const max = kb.maxHp;
  while (d.alive && s.time < 600 && s.companies.some(c => c.owner === 1)) { step(s); for (const k of s.kingdoms) k.ai.next = 1e9; if (!first && kb.hp < max) first = s.time; if (process.argv[2] && s.tick % 50 === 0) console.log('   t', Math.round(s.time), 'keep', Math.round(kb.hp), 'atk', s.companies.filter(c => c.owner === 1).map(c => c.type[0] + Math.round(c.hp) + c.order.kind[0]).join(' '), 'def', s.companies.filter(c => c.owner === 0).map(c => c.type[0] + Math.round(c.hp)).join(' ')); }
  const left = s.companies.filter(c => c.owner === 1).length;
  console.log(label.padEnd(58), d.alive ? `keep HOLDS (${Math.round(getB(s, d.keepId)!.hp)}/${max} hp, attackers left ${left}, ${Math.round(s.time)}s)` : `keep falls ${Math.round(s.time - first)}s after first hit (attackers left ${left}/${army.length})`, `| forecast ${fc.ratio.toFixed(2)}${fc.more ? ` (+${fc.more} treb)` : ''} share ${fc.share.toFixed(2)}`);
}
const full: UType[] = ['knights', 'knights', 'knights', 'militia', 'militia', 'siege', 'siege'];
run('7 companies (3 kn, 2 sp, 2 treb) vs bare keep', full);
run('same vs keep + 2 towers', full, { towers: 2 });
run('same vs keep + 2 towers + 3 garrison (sp, sp, ar)', full, { towers: 2, garrison: ['militia', 'militia', 'archers'] });
run('same vs fortified keep + 2 towers + 4 garrison', full, { towers: 2, fort: true, garrison: ['militia', 'militia', 'archers', 'knights'] });
run('6 knights, no trebuchets, vs bare keep', ['knights', 'knights', 'knights', 'knights', 'knights', 'knights']);
run('4 spearmen (early rush) vs bare keep', ['militia', 'militia', 'militia', 'militia']);
run('Renaissance: 4 treb + 4 knights vs bare keep', ['siege', 'siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'knights'], { era: 3 });
run('Renaissance: same vs fortified keep, 3 towers, 4 garrison', ['siege', 'siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'knights'], { era: 3, fort: true, towers: 3, garrison: ['militia', 'militia', 'militia', 'archers'] });
run('2 treb alone vs keep + 1 garrison spearmen', ['siege', 'siege'], { garrison: ['militia'] });
run('9 companies (3 treb, 4 kn, 2 sp) vs keep + 2 towers', ['siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'knights', 'militia', 'militia'], { towers: 2 });
run('same vs keep + 2 towers + 3 garrison (sp, sp, ar)', ['siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'knights', 'militia', 'militia'], { towers: 2, garrison: ['militia', 'militia', 'archers'] });
run('same vs fortified keep + 3 towers + 4 garrison', ['siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'knights', 'militia', 'militia'], { towers: 3, fort: true, garrison: ['militia', 'militia', 'archers', 'knights'] });
// late game: Stone Fortification, Master Gunners and arrow slits on the defender's side (the civ reviewer's lost assault)
const late: UType[] = ['siege', 'siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'knights', 'archers', 'archers', 'militia', 'militia'];
run('Late: 12 (4 treb, 4 kn, 2 ar, 2 sp) vs fortified keep, 2 towers, 3 garrison', late, { era: 3, fort: true, towers: 2, garrison: ['militia', 'militia', 'archers'] });
run('Late: same vs fortified + gunners + slits 2, 3 towers, 4 garrison', late, { era: 3, fort: true, gun: true, walls: 2, towers: 3, garrison: ['militia', 'militia', 'archers', 'knights'], mail: 2 });
run('Late: 6 treb + 6 escort vs the same', ['siege', 'siege', 'siege', 'siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'archers', 'archers', 'militia'], { era: 3, fort: true, gun: true, walls: 2, towers: 3, garrison: ['militia', 'militia', 'archers', 'knights'], mail: 2 });
run('Late: 2 treb + 6 escort vs the same (too few engines)', ['siege', 'siege', 'knights', 'knights', 'knights', 'archers', 'archers', 'militia'], { era: 3, fort: true, gun: true, walls: 2, towers: 3, garrison: ['militia', 'militia', 'archers', 'knights'], mail: 2 });
run('7 companies vs bare keep, 4 of its companies 14 tiles away coming home', full, { away: ['militia', 'archers', 'militia', 'knights'] });
// round 6: what a Knight court's keep looks like at 25-45 minutes (scripts probe: fortified, 2 towers, 6-8 companies at home, arrow slits 0-2)
// against a player at the army cap (13) with 4 trebuchets: the Civ tester's storms
const knight13: UType[] = ['siege', 'siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'archers', 'archers', 'archers', 'militia', 'militia', 'militia'];
const kGar: UType[] = ['militia', 'militia', 'militia', 'militia', 'archers', 'archers', 'knights'];
run('Knight: 13 (4 treb) vs fortified keep, 2 towers, 7 garrison', knight13, { era: 2, fort: true, towers: 2, garrison: kGar });
run('Knight: same, slits 1', knight13, { era: 2, fort: true, towers: 2, garrison: kGar, walls: 1 });
run('Knight: 13 (4 treb) vs fortified keep, 2 towers, 4 garrison', knight13, { era: 2, fort: true, towers: 2, garrison: kGar.slice(0, 4) });
run('Knight: 13 (4 treb) vs fortified keep, no towers, 7 garrison', knight13, { era: 2, fort: true, garrison: kGar });
// round 6: a storm as the player makes it: seat 0 (human, Knight) marches 15 tiles to the keep of a court whose ruler is awake (it recalls, levies,
// hires sellswords and uses abilities), at the pace of the slowest, forming up out of bowshot. Repeated over several map seeds.
function runReal(label: string, army: UType[], o: { towers?: number; garrison?: UType[]; fort?: boolean; era?: number; walls?: number; seeds?: number; civic?: number; diff?: number; towersFirst?: boolean; road?: string } = {}) {
  let wins = 0, fcs: string[] = [], left: number[] = [], times: number[] = [];
  for (let n = 0; n < (o.seeds ?? 10); n++) {
    const s = newGame({ seed: 900 + n * 17, size: 'small', difficulty: o.diff ?? 1, tutorial: false }); const a = s.kingdoms[0], d = s.kingdoms[1];
    s.graceUntil = 0; for (const k of s.kingdoms) k.ai.next = 1e9; a.era = d.era = o.era ?? 2; if (o.road) a.road = o.road; if (o.civic) (a.civic ??= {}).siege = o.civic; if (o.walls) (d.arms ??= {}).walls = o.walls;
    if (o.fort) { d.techs.push('fortification'); const kb = getB(s, d.keepId)!; kb.hp *= 1.6; kb.maxHp *= 1.6; }
    let t = o.towers ?? 0; for (let r = 1; r <= 2 && t > 0; r++) for (let dy = -r; dy <= r && t > 0; dy++) for (let dx = -r; dx <= r && t > 0; dx++) if (!canPlace(s, d, 'tower', d.hx + dx, d.hy + dy)) { placeBuilding(s, d, 'tower', d.hx + dx, d.hy + dy, true); t--; }
    s.companies = s.companies.filter(c => c.owner !== 0 && c.owner !== 1);
    const mk = (owner: number, type: UType, x: number, y: number) => { const c = { id: s.nextId++, owner, type, x, y, hp: U[type].hp, maxHp: U[type].hp, order: { kind: 'hold' as const, tx: Math.floor(x), ty: Math.floor(y), k: -1 }, path: [], repath: 0, fight: 0 }; s.companies.push(c); return c; };
    (o.garrison ?? []).forEach((ty, i) => mk(1, ty, d.hx + 0.5 + (i % 4) * 0.3 - 0.5, d.hy + 1.5 + Math.floor(i / 4) * 0.4));
    // the army stands 15 tiles from the keep, on the way from home
    const dx = a.hx - d.hx, dy = a.hy - d.hy, l = Math.hypot(dx, dy); const slots = formationSlots(s, Math.round(d.hx + dx / l * 15), Math.round(d.hy + dy / l * 15), army.length);
    const cs = army.map((ty, i) => mk(0, ty, slots[i][0] + 0.5, slots[i][1] + 0.5));
    declareWar(s, 0, 1); d.ai.next = s.time + 1; const fc = assaultOdds(s, cs, 1);
    if (n === 0 && process.env.PLANS) console.log('   plan:', fc.plan.map(p => `${p.step} -> ${p.ratio.toFixed(2)}`).join(' | ') || '-');
    const kb = getB(s, d.keepId)!;
    if (o.towersFirst) for (const tw of s.buildings.filter(b => b.owner === 1 && b.type === 'tower')) { // the plan's first step: break each tower (a raid on it), then storm
      const mine = () => s.companies.filter(c => c.owner === 0); for (const c of mine()) orderCompany(s, c, { kind: 'raid', tx: tw.x, ty: tw.y, k: 1, id: tw.id }); keepTogether(mine(), tw.x + 0.5, tw.y + 0.5);
      while (getB(s, tw.id) && s.time < 300 && mine().length) { step(s); for (const k of s.kingdoms) if (k.id !== 1) k.ai.next = 1e9; s.event = null as any; } }
    const live = s.companies.filter(c => c.owner === 0); for (const c of live) orderCompany(s, c, { kind: 'assault', tx: kb.x, ty: kb.y, k: 1 }); keepTogether(live, kb.x + 0.5, kb.y + 0.5);
    let first = 0; while (d.alive && s.time < 420 && s.companies.some(c => c.owner === 0 && c.order.kind !== 'recall')) { step(s); for (const k of s.kingdoms) if (k.id !== 1) k.ai.next = 1e9; s.event = null as any; if (!first && kb.hp < kb.maxHp) first = s.time;
      if (process.env.TRACE && label.includes(process.env.TRACE) && n === +(process.env.SEED ?? 0) && s.tick % 50 === 0) console.log('   t', Math.round(s.time), 'keep', Math.round(kb.hp), 'atk', s.companies.filter(c => c.owner === 0).map(c => c.type[0] + Math.round(c.hp) + c.order.kind[0] + '@' + Math.hypot(c.x - kb.x - .5, c.y - kb.y - .5).toFixed(1)).join(' '), 'def', s.companies.filter(c => c.owner === 1).map(c => c.type[0] + Math.round(c.hp) + '@' + Math.hypot(c.x - kb.x - .5, c.y - kb.y - .5).toFixed(1)).join(' ')); }
    if (!d.alive) { wins++; times.push(Math.round(s.time - first)); } left.push(s.companies.filter(c => c.owner === 0).length); fcs.push(fc.ratio.toFixed(2) + (fc.more ? `+${fc.more}t` : '') + ' s' + fc.share.toFixed(2));
  }
  console.log(label.padEnd(58), `taken ${wins}/${o.seeds ?? 10}`, `| left ${left.join(',')}`, `| fall after ${times.join(',')}s`, `| forecast ${fcs.join(' ')}`);
}
if (process.env.TREB) U.siege.range = +process.env.TREB;
if (process.env.REAL !== '0') {
  console.log('--- real storms (human attacker, ruler awake) ---');
  runReal('Real: 7 (2 treb) vs bare keep', full, {});
  runReal('Real: 13 (4 treb) vs fortified keep, 2 towers, 7 garrison', knight13, { fort: true, towers: 2, garrison: kGar });
  runReal('Real: 13 (4 treb) vs fortified keep, 2 towers, 4 garrison', knight13, { fort: true, towers: 2, garrison: kGar.slice(0, 4) });
  runReal('Real: 13 (4 treb) vs fortified keep, 0 towers, 7 garrison', knight13, { fort: true, garrison: kGar });
}
if (process.env.PLAN) {
  const k5: UType[] = ['siege', 'siege', 'siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'archers', 'archers', 'militia', 'militia', 'militia'];
  runReal('Plan: 13 (4 treb) + 2 siege works vs fort, 2 towers, 7 gar', knight13, { fort: true, towers: 2, garrison: kGar, civic: 2 });
  runReal('Plan: 13 (4 treb) + 2 siege works vs fort, 0 towers, 7 gar', knight13, { fort: true, garrison: kGar, civic: 2 });
  runReal('Plan: 13 (4 treb) break towers, then storm', knight13, { fort: true, towers: 2, garrison: kGar, towersFirst: true });
  runReal('Plan: 13 (4 treb) + 2 works: break towers, then storm', knight13, { fort: true, towers: 2, garrison: kGar, civic: 2, towersFirst: true });
  runReal('Plan: 13 (5 treb) + 2 works vs fort, 2 towers, 7 gar', k5, { fort: true, towers: 2, garrison: kGar, civic: 2 });
  runReal('Plan: 13 (5 treb) + 2 works vs fort, 0 towers, 7 gar', k5, { fort: true, garrison: kGar, civic: 2 });
}
if (process.env.MATRIX) { // forecast against outcome over many armies and keeps
  const A: Record<string, UType[]> = { '7/2t': full, '9/3t': ['siege', 'siege', 'siege', 'knights', 'knights', 'knights', 'knights', 'militia', 'militia'], '13/4t': knight13, '13/2t': ['siege', 'siege', 'knights', 'knights', 'knights', 'knights', 'archers', 'archers', 'archers', 'militia', 'militia', 'militia', 'militia'], '10/4t': ['siege', 'siege', 'siege', 'siege', 'knights', 'knights', 'archers', 'archers', 'militia', 'militia'], '13/6t': ['siege', 'siege', 'siege', 'siege', 'siege', 'siege', 'knights', 'knights', 'archers', 'archers', 'militia', 'militia', 'militia'] };
  const K: Record<string, any> = { bare: {}, '2tw': { towers: 2 }, '2tw+3g': { towers: 2, garrison: kGar.slice(0, 3) }, 'F+2tw+4g': { fort: true, towers: 2, garrison: kGar.slice(0, 4) }, 'F+2tw+7g': { fort: true, towers: 2, garrison: kGar }, 'F+0tw+7g': { fort: true, garrison: kGar }, 'F+3tw+7g+s2': { fort: true, towers: 3, garrison: kGar, walls: 2 } };
  const only = process.env.MATRIX.split(',').filter(x => x !== '1');
  for (const a in A) for (const k in K) if (!only.length || only.includes(a) || only.includes(k)) runReal(`M ${a} vs ${k}`, A[a], { ...K[k], seeds: +(process.env.SEEDS ?? 8) });
}
