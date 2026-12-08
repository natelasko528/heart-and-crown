// Round 6: is manual micro (a hill for the bowmen, shield wall, volley, a flanking charge) at least as good as letting the captains use abilities on
// their own, and does the hill count? An even fight on open ground next to a hill, the human (seat 0) defending against a rival's wave.
//   npx tsx scripts/micro.ts [seeds]
import { newGame, step, declareWar, orderCompany, useAbility, bestVolleySpot, abilityWhy, terrainOf, onHillRanged } from '../src/sim/sim';
import '../src/sim/ai';
import { U, UType, T, TACT } from '../src/sim/data';
if (process.env.HILLHOLD === '0') (TACT as any).hillHold = false; if (process.env.HILLDMG) (TACT as any).hillDmg = +process.env.HILLDMG; if (process.env.HILLRANGE) (TACT as any).hillRange = +process.env.HILLRANGE; // A/B: the round 5 rule (only the Defend stance held a hill)
const seeds = +(process.argv[2] ?? 12);
type Mode = { name: string; auto: boolean; hill: boolean; manual: boolean };
const modes: Mode[] = [{ name: 'no abilities, flat', auto: false, hill: false, manual: false }, { name: 'auto, flat', auto: true, hill: false, manual: false },
  { name: 'no abilities, bowmen on hill', auto: false, hill: true, manual: false }, { name: 'auto, bowmen on hill', auto: true, hill: true, manual: false },
  { name: 'manual: hill + wall + volley + flank', auto: false, hill: true, manual: true }];
const mine: UType[] = ['archers', 'archers', 'militia', 'militia', 'knights'], theirs: UType[] = ['knights', 'militia', 'archers', 'militia', 'archers'];
for (const m of modes) {
  let won = 0, hpMine = 0, hpTheirs = 0, onHill = 0, n = 0;
  for (let g = 0; g < seeds * 3 && n < seeds; g++) {
    const s = newGame({ seed: 300 + g * 11, size: 'small', difficulty: 2, tutorial: false }); for (const k of s.kingdoms) k.ai.next = 1e9; s.graceUntil = 0; s.companies = [];
    // a hill tile with open ground two tiles east of it (the defenders' line) and room for the attackers further east
    let hx = -1, hy = -1; for (let y = 4; y < s.h - 4 && hx < 0; y++) for (let x = 4; x < s.w - 10; x++) { const t = (dx: number, dy = 0) => s.terrain[(y + dy) * s.w + x + dx];
      if (t(0) === T.HILL && t(0, 1) === T.HILL && [2, 3, 5, 6, 7, 8].every(dx => t(dx) === T.GRASS && t(dx, 1) === T.GRASS) && !s.bAt[y * s.w + x] && !s.bAt[(y + 1) * s.w + x]) { hx = x; hy = y; break; } }
    if (hx < 0) continue; n++;
    s.kingdoms[0].autoAb = m.auto; declareWar(s, 1, 0);
    const mk = (owner: number, type: UType, x: number, y: number) => { const c: any = { id: s.nextId++, owner, type, x, y, hp: U[type].hp, maxHp: U[type].hp, order: { kind: 'hold', tx: Math.floor(x), ty: Math.floor(y), k: -1 }, path: [], repath: 0, fight: 0 }; s.companies.push(c); return c; };
    const me = mine.map((t, i) => t === 'archers' ? mk(0, t, (m.hill ? hx : hx + 1) + 0.5, hy + i + 0.5) : t === 'knights' ? mk(0, t, hx + 1.5, hy - 2.5) : mk(0, t, hx + 2.5, hy + (i - 2) + 0.5));
    const foe = theirs.map((t, i) => { const c = mk(1, t, hx + 8.5, hy - 1 + i * 0.8); orderCompany(s, c, { kind: 'amove', tx: hx + 1, ty: hy, k: -1 }); return c; });
    for (let t = 0; t < 900 && me.some(c => s.companies.includes(c)) && foe.some(c => s.companies.includes(c)); t++) { step(s); for (const k of s.kingdoms) k.ai.next = 1e9;
      if (m.manual && t % 2 === 0) for (const c of me) { if (!s.companies.includes(c) || abilityWhy(s, c)) continue; const near = foe.filter(e => s.companies.includes(e) && Math.hypot(e.x - c.x, e.y - c.y) < 2.2);
        if (c.type === 'militia' && near.some(e => e.type === 'knights' || e.type === 'archers')) useAbility(s, c); // lock shields when the horse comes on, or under arrows
        if (c.type === 'archers') { const v = bestVolleySpot(s, c, 2); if (v) useAbility(s, c, v[0], v[1]); }
        if (c.type === 'knights' && foe.some(e => s.companies.includes(e) && e.type !== 'militia' && s.time - e.fight < 1 && Math.hypot(e.x - c.x, e.y - c.y) < 4)) { const t2 = foe.filter(e => s.companies.includes(e) && e.type !== 'militia' && s.time - e.fight < 1).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]; c.tgt = t2.id; useAbility(s, c); } } // into the flank of whoever is already fighting
      if (t % 10 === 0) onHill += me.filter(c => s.companies.includes(c) && c.type === 'archers' && onHillRanged(s, c)).length; }
    const hp = (cs: any[]) => cs.filter(c => s.companies.includes(c)).reduce((a, c) => a + c.hp / c.maxHp, 0);
    const a = hp(me), b = hp(foe); hpMine += a; hpTheirs += b; if (a > b) won++;
  }
  console.log(m.name.padEnd(40), `won ${won}/${n}`, `strength left: yours ${(hpMine / n).toFixed(2)} theirs ${(hpTheirs / n).toFixed(2)}`, m.hill ? `bowmen on the hill ${(onHill / n).toFixed(0)} samples` : '');
}
