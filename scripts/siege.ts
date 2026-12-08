// Siege bench: how long does a keep stand against a given army, with and without defences?
//   npx tsx scripts/siege.ts
import { newGame, step, placeBuilding, declareWar, orderCompany, getB, canPlace, assaultOdds } from '../src/sim/sim';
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
  console.log(label.padEnd(58), d.alive ? `keep HOLDS (${Math.round(getB(s, d.keepId)!.hp)}/${max} hp, attackers left ${left}, ${Math.round(s.time)}s)` : `keep falls ${Math.round(s.time - first)}s after first hit (attackers left ${left}/${army.length})`, `| forecast ${fc.ratio.toFixed(2)}${fc.more ? ` (+${fc.more} treb)` : ''}`);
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
