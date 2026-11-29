// Rival rulers. They play by exactly the same rules and prices as the player.
// Difficulty changes how they think (cadence, placement care, countering, ganging up on a leader), never their income.
import { B, BType, U, UType, TECH, T, CATHEDRAL_STAGES, COMBAT } from './data';
import { hostile, formationSlots, Company } from './sim';
import { setEdict } from './sim';
import { toast } from './sim';
import { State, Kingdom, rnd, countOf, canPlace, yieldAt, placeBuilding, costOfB, canAfford, unlockedB, unlockedU, availableTechs, setResearch, trainCompany, companiesOf, orderCompany, strength, declareWar, threat, aiWantsPeace, makePeace, offerEvent, fundCathedral, costOfU, signPact, getB, has, setAiHook, isDone } from './sim';

// Against a human ruler only: once at war, how long they raid before they may storm the keep (seconds), so a first siege is seen coming.
const HUMAN_SIEGE_DELAY = [600, 360, 150];
const D = [
  { interval: 7, sample: 1, army: 0.6, contain: false, counter: false, guard: 0, builds: 1, retreat: true, muster: true },
  { interval: 4, sample: 8, army: 1, contain: true, counter: false, guard: 1, builds: 1, retreat: true, muster: true },
  { interval: 2.5, sample: 999, army: 1.3, contain: true, counter: true, guard: 1, builds: 2, retreat: true, muster: true },
];
// How each ruler fights. nerve: they break off when their strength at the front falls below this share of the enemy's.
// harass: raiding parties split up and go for outlying buildings. home: share of the army kept at home in wartime. camps: companies wanted before burning out bandits.
const WAR: Record<string, { nerve: number; harass: boolean; home: number; camps: number; scouts: number }> = {
  warlord: { nerve: 0.45, harass: false, home: 0.25, camps: 2, scouts: 1 },
  expansionist: { nerve: 0.75, harass: true, home: 0.34, camps: 3, scouts: 2 },
  merchant: { nerve: 0.95, harass: false, home: 0.5, camps: 3, scouts: 1 },
};
const AIMS: Record<string, [string, number][]> = {
  warlord: [['conquest', 0.7], ['cathedral', 0.15], ['learning', 0.15]],
  merchant: [['cathedral', 0.55], ['learning', 0.35], ['conquest', 0.1]],
  expansionist: [['learning', 0.5], ['cathedral', 0.25], ['conquest', 0.25]],
};
const TECH_W: Record<string, Record<string, number>> = {
  conquest: { militia_drill: 9, levy_law: 8, fletching: 9, iron_working: 9, knighthood: 10, crusading_zeal: 9, siege_engineering: 11, gunnery: 3, crop_rotation: 7, forestry: 6, masonry: 5, royal_demesne: 6, guilds: 5, fortification: 4, banking: 5 },
  cathedral: { masonry: 10, cathedral_architecture: 12, guilds: 9, merchant_charter: 9, crop_rotation: 8, forestry: 8, folk_moots: 7, iron_working: 8, scriptoria: 7, banking: 6, herbalism: 5, fortification: 6, fletching: 5, scholasticism: 4, universities: 4 },
  learning: { scriptoria: 10, universities: 12, scholasticism: 11, printing_press: 12, the_flowering: 20, crop_rotation: 8, forestry: 7, masonry: 6, guilds: 8, folk_moots: 7, merchant_charter: 7, herbalism: 5, fletching: 5, banking: 7, fortification: 5 },
};

function think(s: State, k: Kingdom) {
  const d = D[s.difficulty]; k.ai.next = s.time + d.interval * (0.85 + rnd(s) * 0.3);
  if (!k.ai.aim) { let r = rnd(s); for (const [a, p] of AIMS[k.personality]) { r -= p; if (r <= 0) { k.ai.aim = a; break; } } if (!k.ai.aim) k.ai.aim = 'learning'; }
  research(s, k); for (let i = 0; i < d.builds; i++) build(s, k, d); military(s, k, d); diplomacy(s, k, d);
  const atWar = s.war[k.id].some(v => v);
  setEdict(s, k, k.rates.net.food < 0.05 ? 'harvest' : atWar && (k.personality === 'warlord' || k.ai.aim === 'conquest') && k.loyalty > 45 ? 'war' : k.ai.aim === 'learning' && !atWar ? 'scholars' : k.ai.aim === 'cathedral' && k.era >= 2 ? 'works' : k.personality === 'merchant' ? 'fairs' : 'none');
  if (k.tax !== 1 && k.loyalty < 45) k.tax = 1; else if (k.loyalty > 78 && k.tax < 2 && k.ai.aim !== 'learning') k.tax = k.tax + 1; else if (k.loyalty < 38) k.tax = 0;
}
setAiHook(think);

function research(s: State, k: Kingdom) {
  if (k.researching) return; const av = availableTechs(k); if (!av.length) return;
  const w = TECH_W[k.ai.aim]; let best = '', bs = -1;
  const eraDone = k.techs.filter(t => TECH[t].era === k.era && !TECH[t].advance).length;
  for (const id of av) { const t = TECH[id]; let sc = (w[id] ?? 3) * (0.8 + rnd(s) * 0.4);
    if (t.advance) sc = k.ai.aim === 'learning' || eraDone >= 4 ? 14 : 9.5;
    if (t.excl && (w[t.excl] ?? 3) > (w[id] ?? 3)) sc *= 0.3;
    if (sc > bs) { bs = sc; best = id; } }
  if (best) setResearch(s, k, best);
}

function pick(s: State, k: Kingdom, type: BType, sample: number): [number, number] | null {
  const cands: [number, number, number][] = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    if (s.bAt[y * s.w + x] || canPlace(s, k, type, x, y)) continue;
    const dKeep = Math.hypot(x - k.hx, y - k.hy);
    let sc: number;
    if (B[type].out || type === 'cottage') { sc = yieldAt(s, k.id, type, x, y).v * (type === 'cottage' ? 0.1 : 4) - dKeep * 0.08; if (type === 'cottage' || type === 'market' || type === 'monastery' || type === 'university') { if (s.terrain[y * s.w + x] === T.FERTILE) sc -= 0.8; } }
    else if (type === 'tower') sc = -Math.abs(dKeep - 2.5); else sc = -dKeep - (s.terrain[y * s.w + x] === T.FERTILE ? 1.5 : 0);
    cands.push([x, y, sc]);
  }
  if (!cands.length) return null;
  if (sample >= cands.length) { cands.sort((a, b) => b[2] - a[2]); return [cands[0][0], cands[0][1]]; }
  let best = cands[Math.floor(rnd(s) * cands.length)];
  for (let i = 1; i < sample; i++) { const c = cands[Math.floor(rnd(s) * cands.length)]; if (c[2] > best[2]) best = c; }
  return [best[0], best[1]];
}

function build(s: State, k: Kingdom, d: typeof D[0]) {
  const r = k.rates, era = k.era, aim = k.ai.aim; const n = (t: BType) => countOf(s, k.id, t);
  if (s.buildings.filter(b => b.owner === k.id && b.type !== 'cathedral' && b.prog < 1).length >= 2) return;
  fundCathedral(s, k);
  const want: BType[] = []; const mins = s.time / 60;
  const pendingHomes = s.buildings.filter(b => b.owner === k.id && b.type === 'cottage' && b.prog < 1).length * 6;
  if (r.net.food < 0.25 || (k.res.food < 60 && r.net.food < 0.6)) want.push('farm');
  const homes = r.popCap + pendingHomes; const soldiers = companiesOf(s, k.id).length * 2;
  if (homes < 14 || r.need + 3 + soldiers > homes) want.push('cottage');
  // do not keep cutting what is already rotting in the yard
  if (r.net.timber < 0.7 + 0.35 * era && k.res.timber < 700) want.push('lumber');
  if (mins > 1.2 && r.net.stone < 0.4 + 0.3 * era + (aim === 'cathedral' && era >= 2 ? 0.9 : 0) && k.res.stone < (aim === 'cathedral' ? 1800 : 400)) want.push('quarry');
  const monTarget = (aim === 'learning' ? 3 : 2) + era;
  if (mins > 2 && n('monastery') < monTarget) want.push('monastery');
  if (r.net.iron < (aim === 'conquest' ? 0.5 : 0.25) + (aim === 'cathedral' && era >= 2 ? 0.2 : 0) && k.res.iron < 500) want.push('mine');
  if (n('market') < Math.min(aim === 'learning' ? 3 : 4, 1 + Math.floor(n('cottage') / 3)) || (r.net.gold < 0.3 && n('market') < 6)) want.push('market');
  const barT = k.personality === 'warlord' || aim === 'conquest' ? 1 + era + (era >= 1 ? 1 : 0) : (mins > 5 ? 1 + Math.floor(era / 2) : 0);
  if (n('barracks') < barT) want.push('barracks');
  if (era >= 1 && !n('granary')) want.push('granary'); if (!n('infirmary')) want.push('infirmary');
  if (n('university') < (aim === 'learning' ? 4 : 2) && r.net.gold > 0.4) want.push('university');
  if (d.guard && s.war[k.id].some(v => v) && n('tower') < 2) want.push('tower');
  if ((aim === 'cathedral' || (era >= 3 && k.res.stone > 500)) && !n('cathedral')) want.unshift('cathedral');
  // save up for the cathedral instead of frittering stone away
  const saving = n('cathedral') && aim === 'cathedral';
  for (const t of want) {
    if (!unlockedB(k, t)) continue; const c = costOfB(s, k, t); if (!canAfford(k, c)) { if (t === 'farm' || t === 'cottage' || t === 'cathedral') return; continue; }
    if (saving && (c.stone ?? 0) > 0 && t !== 'cathedral' && k.res.stone - (c.stone ?? 0) < 200) continue;
    if (B[t].workers && r.need + B[t].workers > homes + 4 && t !== 'farm') { if (!want.includes('cottage')) want.push('cottage'); continue; }
    const at = pick(s, k, t, d.sample); if (!at) continue;
    placeBuilding(s, k, t, at[0], at[1]); return;
  }
}

function military(s: State, k: Kingdom, d: typeof D[0]) {
  const mine = companiesOf(s, k.id); const mins = s.time / 60; const cap = k.rates.capCompanies;
  const underAttack = s.companies.some(c => c.owner >= 0 && s.war[k.id][c.owner] && Math.hypot(c.x - k.hx, c.y - k.hy) < 8);
  const atWar = s.war[k.id].some(v => v);
  let desired = Math.round(((k.personality === 'warlord' || k.ai.aim === 'conquest' ? 3 : k.personality === 'expansionist' ? 2 : 1) + k.era) * d.army);
  const warlike = k.personality === 'warlord' || k.ai.aim === 'conquest';
  // an easier ruler fields a smaller share of what its barracks allow, even at war
  const full = Math.max(1, Math.round(cap * Math.min(1, d.army)));
  if (warlike && unlockedU(k, 'siege') && k.rates.net.gold > 0.25 && s.difficulty > 0) desired = full; // a siege train takes time to gather: build it before the war
  if (mins < 3) desired = Math.min(desired, 1); if (underAttack) desired = cap; else if (atWar) desired = Math.max(desired, full);
  desired = Math.min(desired, cap);
  if (mine.length + k.training.length < desired && k.pop >= 8 && (k.res.food > 80 || underAttack)) {
    const opts = (['knights', 'archers', 'militia', 'siege'] as UType[]).filter(t => unlockedU(k, t) && (!U[t].barracks || countOf(s, k.id, 'barracks', true) > 0) && canAfford(k, costOfU(k, t)));
    if (opts.length) {
      let choice = opts[Math.floor(rnd(s) * opts.length)];
      const tgt = k.ai.target >= 0 ? companiesOf(s, k.ai.target) : [];
      if (d.counter && tgt.length) { const cnt: Record<string, number> = {}; for (const c of tgt) cnt[c.type] = (cnt[c.type] ?? 0) + 1; const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
        const ctr = ({ militia: 'archers', archers: 'knights', knights: 'militia', siege: 'knights' } as Record<string, UType>)[top]; if (opts.includes(ctr)) choice = ctr; }
      else if (s.difficulty > 0 && opts.includes('knights') && rnd(s) < 0.5) choice = 'knights';
      const engines = mine.filter(c => c.type === 'siege').length + k.training.filter(q => q.type === 'siege').length;
      const wantEngines = warlike ? Math.max(1, Math.round(cap / 3)) : atWar && k.ai.target >= 0 ? (mine.length >= 5 ? 2 : 1) : 0;
      if (opts.includes('siege') && mine.length >= 2 && engines < wantEngines && !underAttack) choice = 'siege';
      else if (choice === 'siege' && engines >= wantEngines) choice = opts.find(o => o !== 'siege') ?? choice;
      trainCompany(s, k, choice);
    }
  }
  // orders
  const tk = k.ai.target >= 0 ? s.kingdoms[k.ai.target] : null;
  if (!tk || !tk.alive || !s.war[k.id][tk.id]) {
    k.ai.target = -1; const enemy = s.kingdoms.find(o => o.alive && s.war[k.id][o.id]); if (enemy) k.ai.target = enemy.id;
  }
  const target = k.ai.target >= 0 ? s.kingdoms[k.ai.target] : null;
  const w = WAR[k.personality]; const home = (c: Company, i: number) => { if (c.order.kind !== 'hold' || Math.hypot(c.order.tx - k.hx, c.order.ty - k.hy) > 3) orderCompany(s, c, { kind: 'hold', tx: k.hx + (i % 3) - 1, ty: k.hy + 1 + (i % 2), k: -1 }); };
  const guards = underAttack ? mine.length : Math.min(mine.length, d.guard ? Math.ceil(mine.length * (target ? w.home : 0.34)) : 0);
  const sorted = mine.slice().sort((a, b) => (a.type === 'archers' ? -1 : 0) - (b.type === 'archers' ? -1 : 0));
  // losing at the front: break off and fall back together rather than die one company at a time
  const away = mine.filter(c => (c.order.kind === 'raid' || c.order.kind === 'assault' || c.order.kind === 'amove') && Math.hypot(c.x - k.hx, c.y - k.hy) > 6);
  const front = away.filter(c => s.time - c.fight < 3);
  if (d.retreat && front.length) {
    const cx = front.reduce((a, c) => a + c.x, 0) / front.length, cy = front.reduce((a, c) => a + c.y, 0) / front.length; let own = 0, foe = 0;
    for (const c of s.companies) { if (Math.hypot(c.x - cx, c.y - cy) > 7) continue; const v = c.hp * U[c.type].atk / 100; if (c.owner === k.id) own += v; else if (hostile(s, k.id, c.owner)) foe += v; }
    if (foe > 0 && own < foe * w.nerve) { for (const c of away) orderCompany(s, c, { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }); k.ai.fallUntil = s.time + 45; k.ai.muster = undefined;
      if (target && target.human) toast(s, 0, `${k.name}'s companies are breaking off and falling back.`, 'good', Math.floor(cx), Math.floor(cy)); return; }
  }
  const regrouping = s.time < (k.ai.fallUntil ?? 0);
  // a cry for help from an outlying building: the home companies march out to it (those posted close by go of their own accord)
  const alarm = !underAttack && k.alarm && s.time - k.alarm.t < 6 && s.buildings.some(b => b.owner === k.id && Math.hypot(b.x - k.alarm!.x, b.y - k.alarm!.y) < 5) ? k.alarm : null;
  // peacetime: burn out a bandit camp that sits too close
  let camp = !target && !underAttack && s.camps ? s.camps.filter(c => c.kind === 'camp' && Math.hypot(c.x - k.hx, c.y - k.hy) < 17).sort((a, b) => Math.hypot(a.x - k.hx, a.y - k.hy) - Math.hypot(b.x - k.hx, b.y - k.hy))[0] : undefined;
  if (camp && (mine.filter(c => c.type !== 'siege' && c.hp > c.maxHp * 0.6).length < w.camps || s.time < (k.ai.campAt ?? 0))) camp = mine.some(c => c.order.kind === 'attack' && c.order.id === camp!.id) ? camp : undefined;
  // peacetime: one company walks the bounds between the two buildings furthest apart
  let beat: [number, number, number, number] | null = null;
  if (!target && mine.length >= 2) { const own = s.buildings.filter(b => b.owner === k.id && b.type !== 'wall'); let bd = 5; for (const a of own) for (const b of own) { const dd = Math.hypot(a.x - b.x, a.y - b.y); if (dd > bd) { bd = dd; beat = [a.x, a.y, b.x, b.y]; } } }
  let sent = 0, onHuman = 0;
  sorted.forEach((c, i) => {
    if (c.order.kind === 'recall') return;
    if (i < guards || !target || regrouping) {
      const idle = c.type !== 'siege' && c.hp > c.maxHp * 0.6;
      if (alarm && idle) { if (!(c.order.kind === 'amove' && Math.hypot(c.order.tx - alarm.x, c.order.ty - alarm.y) < 4) && Math.hypot(c.x - alarm.x, c.y - alarm.y) > 3) orderCompany(s, c, { kind: 'amove', tx: Math.floor(alarm.x), ty: Math.floor(alarm.y), k: -1 }); return; }
      if (c.order.kind === 'amove' && !alarm && k.alarm && s.time - k.alarm.t < 12) return; // still seeing the raiders off
      if (camp && idle && !regrouping && sent < 3 && i >= 1) { sent++; if (!(c.order.kind === 'attack' && c.order.id === camp.id)) { orderCompany(s, c, { kind: 'attack', tx: camp.x, ty: camp.y, k: -1, id: camp.id, tt: 'camp' }); k.ai.campAt = s.time + 100; } return; }
      const fromEnd = mine.length - 1 - i;
      if (!target && fromEnd < w.scouts && !underAttack && c.type !== 'siege' && (fromEnd === 0 || mine.length >= 4)) { if (c.order.kind !== 'scout') orderCompany(s, c, { kind: 'scout', tx: -1, ty: -1, k: -1 }); }
      else if (!target && beat && !underAttack && idle && i === 0 && mine.length >= 3) { if (c.order.kind !== 'patrol') { const [a, b2] = [formationSlots(s, beat[0], beat[1], 1)[0], formationSlots(s, beat[2], beat[3], 1)[0]]; orderCompany(s, c, { kind: 'patrol', tx: a[0], ty: a[1], k: -1, px: b2[0], py: b2[1] }); } }
      else home(c, i);
      return;
    }
    if (c.hp < c.maxHp * 0.55 && Math.hypot(c.x - k.hx, c.y - k.hy) < 4) return; // heal up first
    const attackers = mine.length - guards; const need = s.difficulty === 0 ? 3 : 2;
    if (attackers < need && c.order.kind === 'hold') return;
    if (c.order.k === target.id && (c.order.kind === 'raid' || c.order.kind === 'assault')) { onHuman++; return; }
    // a forgiving ruler sends only a small force against a human realm and keeps the rest at home
    if (target.human && s.difficulty === 0 && onHuman >= 4) { home(c, i); return; }
    if (target.human) onHuman++;
    const mustering = c.order.kind === 'amove' && !!k.ai.muster && k.ai.muster.k === target.id;
    const power = strength(s, k.id), theirs = strength(s, target.id);
    const hasSiege = mine.some(m => m.type === 'siege');
    let kind: 'raid' | 'assault' = 'raid'; let tx = target.hx, ty = target.hy;
    // keeps are fortified: without trebuchets an assault only feeds the keep's archers
    const enginesNow = mine.filter(m => m.type === 'siege').length;
    if (hasSiege && (enginesNow >= 2 && attackers >= 4 && power > theirs + 4)) kind = 'assault';
    // a human realm is raided first and stormed later: the first siege comes after a war that has been felt
    const siegeOk = !target.human || s.time - s.warSince[k.id][target.id] > HUMAN_SIEGE_DELAY[s.difficulty];
    if (kind === 'raid' || c.type === 'siege') {
      const prio: BType[] = threat(s, target) > 0.3 ? ['cathedral', 'university', 'monastery'] : ['farm', 'market', 'lumber', 'mine', 'quarry', 'monastery', 'cottage'];
      let best = null as null | { x: number; y: number }, bs = 1e9;
      for (const b of s.buildings) if (b.owner === target.id && b.type !== 'keep' && b.type !== 'wall') {
        const pi = prio.indexOf(b.type); const sc = Math.hypot(b.x - k.hx, b.y - k.hy) + (pi < 0 ? 30 : s.difficulty === 2 ? pi * 4 : 8) + (b.type === 'cathedral' ? -40 : 0);
        if (sc < bs) { bs = sc; best = b; } }
      // harassers split up and go for whatever lies furthest from the enemy keep
      if (w.harass && kind === 'raid' && c.type !== 'siege') { const outl = s.buildings.filter(b => b.owner === target.id && !['keep', 'wall', 'tower'].includes(b.type)).sort((a, b) => Math.hypot(b.x - target.hx, b.y - target.hy) - Math.hypot(a.x - target.hx, a.y - target.hy)); if (outl.length) best = outl[c.id % Math.min(3, outl.length)]; }
      if (best && kind === 'raid') { tx = best.x; ty = best.y; } else if (!best && siegeOk) kind = 'assault'; else if (!best) { home(c, i); return; }
      if (c.type === 'siege' && kind === 'raid' && power > theirs) kind = 'assault';
    }
    // a siege is prepared: the army gathers out of sight of the keep and storms it together
    if (kind === 'assault' && !siegeOk) { kind = 'raid'; const b = s.buildings.find(bb => bb.owner === target.id && !['keep', 'wall', 'tower'].includes(bb.type)); if (!b) { home(c, i); return; } tx = b.x; ty = b.y; }
    if (kind === 'assault' && d.muster) {
      let m = k.ai.muster; if (!m || m.k !== target.id || s.time - m.t > 200) { const dx = k.hx - target.hx, dy = k.hy - target.hy, l = Math.hypot(dx, dy) || 1; const at = formationSlots(s, Math.round(target.hx + dx / l * COMBAT.musterDist), Math.round(target.hy + dy / l * COMBAT.musterDist), 1)[0]; m = k.ai.muster = { x: at[0], y: at[1], t: s.time, k: target.id }; }
      if (!m.go) { const force = sorted.filter((cc, ii) => ii >= guards && cc.order.kind !== 'recall' && !(cc.order.kind === 'assault' && cc.order.k === target.id)); const there = force.filter(cc => Math.hypot(cc.x - m!.x - 0.5, cc.y - m!.y - 0.5) < 3.5).length;
        if (there >= Math.ceil(force.length * 0.8) || s.time - m.t > 80) m.go = 1; else { if (!mustering) { const sl = formationSlots(s, m.x, m.y, force.length); const at = sl[Math.max(0, force.indexOf(c))] ?? sl[0]; orderCompany(s, c, { kind: 'amove', tx: at[0], ty: at[1], k: -1 }); } return; } }
    } else if (mustering && kind === 'raid') { /* plans changed: fall through and raid */ }
    orderCompany(s, c, { kind, tx, ty, k: target.id });
  });
}

function diplomacy(s: State, k: Kingdom, d: typeof D[0]) {
  const others = s.kingdoms.filter(o => o.alive && o.id !== k.id); const mins = s.time / 60;
  const protectedK = (o: Kingdom) => o.human && s.time < s.graceUntil;
  // sue for peace when a war is going nowhere
  for (const o of others) if (s.war[k.id][o.id] && s.time - k.ai.lastPeaceAsk > 60 && aiWantsPeace(s, k, o)) {
    k.ai.lastPeaceAsk = s.time;
    if (o.human && !s.headless) offerEvent(s, 'peace_offer', { from: k.id }); else if (aiWantsPeace(s, o, k)) makePeace(s, k.id, o.id);
  }
  // gang up on anyone about to win
  if (d.contain) for (const o of others) if (!s.war[k.id][o.id] && threat(s, o) >= 0.45 && mins > 6 && s.time > s.truce[k.id][o.id] - 120) { declareWar(s, k.id, o.id); k.ai.target = o.id; return; }
  if (s.war[k.id].some(v => v)) return;
  const army = companiesOf(s, k.id).length; const power = strength(s, k.id);
  const cand = others.filter(o => !protectedK(o) && !s.pact[k.id][o.id] && s.time > s.truce[k.id][o.id]).sort((a, b) => (strength(s, a.id) + Math.hypot(a.hx - k.hx, a.hy - k.hy) * 0.6) - (strength(s, b.id) + Math.hypot(b.hx - k.hx, b.hy - k.hy) * 0.6));
  const wl = k.personality === 'warlord' || (k.ai.aim === 'conquest' && mins > 11);
  if (cand.length) {
    const o = cand[0], theirs = strength(s, o.id);
    if (wl && mins > (o.human ? [16, 9, 5.5] : [9, 7, 5.5])[s.difficulty] && army >= 3 && power >= theirs * 0.9 + 4) {
      if (o.human && !s.headless) { // a warlord names his price first
        if (s.event && s.event.id === 'tribute') return;
        if (!k.ai.demand || s.time - k.ai.demand > 420) { // the price climbs with every payment and with the size of the purse being squeezed; the truce it buys shrinks
          const paid = k.ai.paid ?? 0; const amount = Math.round(Math.max(60 + k.era * 40, 0.22 * o.res.gold) * (1 + 0.5 * paid) / 5) * 5;
          if (offerEvent(s, 'tribute', { from: k.id, amount, paid, truce: Math.max(150, 300 - 50 * paid) })) k.ai.demand = s.time; return; }
        if (s.time - k.ai.demand < 50) return;
      }
      declareWar(s, k.id, o.id); k.ai.target = o.id; return; }
    if (k.personality === 'expansionist' && mins > 14 && army >= 3 && power >= theirs * 1.6 + 8) { declareWar(s, k.id, o.id); k.ai.target = o.id; return; }
  }
  // merchants court trade
  if (k.personality === 'merchant' && has(k, 'guilds') && rnd(s) < 0.15) {
    const o = others.find(o => !s.pact[k.id][o.id] && !s.war[k.id][o.id] && s.rel[k.id][o.id] > -30 && countOf(s, o.id, 'market', true) > 0);
    if (o) { if (o.human && !s.headless) { if (s.time - k.ai.lastPeaceAsk > 150) { k.ai.lastPeaceAsk = s.time; offerEvent(s, 'pact_offer', { from: k.id }); } } else if (o.personality !== 'warlord') signPact(s, k.id, o.id); }
  }
}
export const _keep = [getB, isDone, CATHEDRAL_STAGES];
