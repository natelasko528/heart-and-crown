// Siege bench: how long does a keep stand against a given army, with and without defences?
//   npx tsx scripts/siege.ts
import { newGame, step, placeBuilding, declareWar, orderCompany, getB, canPlace, assaultOdds } from '../src/sim/sim';
import '../src/sim/ai';
import { U, UType } from '../src/sim/data';
function run(label: string, army: UType[], o: { dry?: boolean; cap?: number; works?: number; towers?: number; garrison?: UType[]; fort?: boolean; era?: number; gun?: boolean; walls?: number; mail?: number } = {}): any {
  const s = newGame({ seed: 4242, size: 'small', difficulty: 1, tutorial: false, headless: true }); const d = s.kingdoms[0], a = s.kingdoms[1]; for (const k of s.kingdoms) k.ai.next = 1e9; s.gateAll = !process.env.NOGATE;
  a.era = o.era ?? 2; if (o.gun) { d.era = 3; d.techs.push('gunnery'); } if (o.walls) (d.arms ??= {}).walls = o.walls; if (o.mail) (a.arms ??= {}).mail = o.mail; if (o.fort) { d.techs.push('fortification'); const kb = getB(s, d.keepId)!; kb.hp *= 1.6; kb.maxHp *= 1.6; }
  let t = o.towers ?? 0; for (let r = 1; r <= 2 && t > 0; r++) for (let dy = -r; dy <= r && t > 0; dy++) for (let dx = -r; dx <= r && t > 0; dx++) if (!canPlace(s, d, 'tower', d.hx + dx, d.hy + dy)) { placeBuilding(s, d, 'tower', d.hx + dx, d.hy + dy, true); t--; }
  const mk = (owner: number, type: UType, x: number, y: number) => { const c = { id: s.nextId++, owner, type, x, y, hp: U[type].hp, maxHp: U[type].hp, order: { kind: 'hold' as const, tx: d.hx, ty: d.hy + 1, k: -1 }, path: [], repath: 0, fight: 0 }; s.companies.push(c); return c; };
  (o.garrison ?? []).forEach((ty, i) => mk(0, ty, d.hx + 0.5 + i * 0.3, d.hy + 1.5));
  declareWar(s, 1, 0); army.forEach((ty, i) => orderCompany(s, mk(1, ty, d.hx + 5 + (i % 3) * 0.4, d.hy + 4 + (i % 9) * 0.2) /* past nine they stand in a second rank (the 12th used to start on a tile it could not leave) */, { kind: 'assault', tx: d.hx, ty: d.hy, k: 0 }));
  const fc: any = assaultOdds(s, s.companies.filter(c => c.owner === 1), 0); // the forecast the player is shown before sending them
  if (o.cap) d.rates = d.rates ?? ({} as any); for (const k of s.kingdoms) if (k.id === 1 && o.cap) { (k as any).rates = { ...(k.rates ?? {}), capCompanies: o.cap }; }
  if (o.dry || o.works) { const a1 = s.kingdoms[1]; a1.road = 'conquest'; a1.civic = { ...(a1.civic ?? {}), siege: o.works ?? 0 } as any; }
  const fc2 = assaultOdds(s, s.companies.filter(c => c.owner === 1), 0); Object.assign(fc, fc2); if (o.dry) return fc;
  let first = 0; const kb = getB(s, d.keepId)!; const max = kb.maxHp;
  while (d.alive && s.time < 600 && s.companies.some(c => c.owner === 1)) { step(s); for (const k of s.kingdoms) k.ai.next = 1e9; if (!first && kb.hp < max) first = s.time; if (process.argv[2] && s.tick % 50 === 0) console.log('   t', Math.round(s.time), 'keep', Math.round(kb.hp), 'atk', s.companies.filter(c => c.owner === 1).map(c => c.type[0] + Math.round(c.hp) + c.order.kind[0]).join(' '), 'def', s.companies.filter(c => c.owner === 0).map(c => c.type[0] + Math.round(c.hp)).join(' ')); }
  const left = s.companies.filter(c => c.owner === 1).length;
  console.log(label.padEnd(58), d.vassalOf !== undefined ? `realm SWEARS FEALTY ${Math.round(((d as any).swornAt ?? 0) - first)}s after the first blow` : d.alive ? `keep HOLDS (${Math.round(getB(s, d.keepId)!.hp)}/${max} hp, attackers left ${left}, ${Math.round(s.time)}s)` : `keep falls ${Math.round(s.time - first)}s after first hit (attackers left ${left}/${army.length})`, `| forecast ${fc.ratio.toFixed(2)}${fc.more ? ` (+${fc.more} treb)` : ''}${fc.plan.length ? " plan: " + fc.plan.map((p: any) => p.step + " -> " + p.ratio.toFixed(2)).join("; ") : ""}`);
}
if (!process.env.MATRIX) {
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
}
// round 7: MATRIX=1 follows the forecast's own plan (army limit 14, Sword road): for each start the storm is run as it stands and again with every step of the plan carried out
if (process.env.MATRIX) {
  type Sc = [string, UType[], any]; const kn = (n: number): UType[] => Array(n).fill('knights'), tr = (n: number): UType[] => Array(n).fill('siege');
  const scs: Sc[] = [
    ['5 treb + 4 kn vs keep, 2 towers, 3 garrison', [...tr(5), ...kn(4)], { towers: 2, garrison: ['militia', 'militia', 'archers'] }],
    ['3 treb + 5 kn vs fortified keep, 2 towers, 4 garrison', [...tr(3), ...kn(5)], { fort: true, towers: 2, garrison: ['militia', 'militia', 'archers', 'knights'] }],
    ['2 treb + 4 kn vs keep, 3 towers, 3 garrison', [...tr(2), ...kn(4)], { towers: 3, garrison: ['militia', 'militia', 'archers'] }],
    ['6 kn vs keep, 1 tower, 2 garrison (no engines)', kn(6), { towers: 1, garrison: ['militia', 'archers'] }],
    ['Renaissance 3 treb + 5 kn vs fortified, 3 towers, 4 garrison', [...tr(3), ...kn(5)], { era: 3, fort: true, towers: 3, garrison: ['militia', 'militia', 'militia', 'archers'] }],
    ['Late 4 treb + 6 kn vs fort+gunners+slits, 3 towers, 4 garrison', [...tr(4), ...kn(6)], { era: 3, fort: true, gun: true, walls: 2, towers: 3, garrison: ['militia', 'militia', 'archers', 'knights'], mail: 2 }],
  ];
  for (const [label, army, o] of scs) {
    const fc = run(label, army, { ...o, cap: 14, dry: true });
    run(label + '  [as is]', army, { ...o, cap: 14 });
    if (!fc.plan.length) { console.log('   no plan needed'); continue; }
    const w = fc.plan[fc.plan.length - 1].w ?? {}; const a2 = [...army, ...tr(w.engines ?? 0), ...kn(w.escort ?? 0)];
    run(label + '  [plan: ' + fc.plan.map((p: any) => p.step.split(' ').slice(0, 3).join(' ')).join(', ') + ']', a2, { ...o, cap: 14, works: w.works, towers: w.towers === 0 ? 0 : o.towers, garrison: w.garrison === false ? [] : o.garrison });
  }
}
