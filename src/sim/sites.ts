// The fog holds things worth the trip: free villages (trade, recruit or sack), an abandoned abbey whose books finish a study,
// a shrine with a relic, caches of stone, iron, timber or gold. Also first contact: meeting a rival court reveals its capital.
// Runs once a second for every game (see setSiteHook in sim.ts); the AI's scouts can claim sites too.
import { State, Kingdom, Site, rnd, toast, chronicle, techCost, setSiteHook, offerEvent, findPath, threat } from './sim';
import { T, TECH, PERSONALITY_BLURB, ResKey } from './data';
import { trackEtas, SOUR_AT, coolRate, WAR_DRAG, warSlowed } from './diplo';

const COUNTS: Record<string, { village: number; abbey: number; shrine: number; cache: number }> = {
  small: { village: 1, abbey: 1, shrine: 1, cache: 2 }, medium: { village: 2, abbey: 1, shrine: 1, cache: 3 }, large: { village: 2, abbey: 2, shrine: 1, cache: 4 },
};
const VILLAGES = ['Ashby', 'Thornwick', 'Millbrook', 'Oakhollow', 'Fenmere'];
const CACHES: [ResKey, number, string][] = [['stone', 200, 'Old quarry'], ['iron', 110, 'Abandoned mine'], ['timber', 200, 'Woodcutters\' stacks'], ['gold', 110, 'Wrecked barge']];
export const SITE_TEXT: Record<Site['sk'], string> = {
  village: 'It belongs to no realm. Send a company to parley: trade for gold and food every minute, hire its men, or sack it.',
  abbey: 'Its library is intact: the first company to reach it carries home books that finish the study under way.',
  shrine: 'It keeps a saint\'s relic: the first company to reach it brings it home, for loyalty and pilgrims\' gold.',
  cache: 'Goods were left there: the first company to reach it hauls them home.',
};
export const siteReward = (v: Site) => v.sk === 'cache' ? `+${v.amt} ${v.res}` : v.sk === 'abbey' ? 'finishes your current study' : v.sk === 'shrine' ? '+15 loyalty for a while, +40 gold' : 'trade, men or plunder';

function spot(s: State, minKeep: number, between: boolean): [number, number] | null {
  let best: [number, number] | null = null, bs = -1e9; const keeps = s.kingdoms; const h = s.kingdoms[0];
  for (let i = 0; i < 140; i++) { const x = 2 + Math.floor(rnd(s) * (s.w - 4)), y = 2 + Math.floor(rnd(s) * (s.h - 4)), t = s.terrain[y * s.w + x]; const r = rnd(s);
    if ((t !== T.GRASS && t !== T.FERTILE) || s.bAt[y * s.w + x]) continue;
    const ds = keeps.map(k => Math.hypot(k.hx - x, k.hy - y)).sort((a, b) => a - b); if (ds[0] < minKeep) continue;
    if ((s.camps ?? []).some(c => Math.hypot(c.x - x, c.y - y) < 3.5) || (s.sites ?? []).some(c => Math.hypot(c.x - x, c.y - y) < 4.5)) continue;
    const sc = (between ? -(ds.length > 1 ? ds[1] - ds[0] : 0) : 0) + r * 6; if (sc > bs && findPath(s, 0, h.hx, h.hy + 1, x, y).length) { bs = sc; best = [x, y]; } }
  return best;
}
export function genSites(s: State) {
  s.sites = []; const n = COUNTS[s.size] ?? COUNTS.medium; let vi = Math.floor(rnd(s) * VILLAGES.length), ci = Math.floor(rnd(s) * CACHES.length);
  const add = (sk: Site['sk'], minKeep: number, between: boolean, extra: Partial<Site>) => { const at = spot(s, minKeep, between); if (at) s.sites!.push({ id: s.nextId++, sk, x: at[0], y: at[1], name: '', ...extra } as Site); };
  for (let i = 0; i < n.village; i++) add('village', 8, true, { name: VILLAGES[vi++ % VILLAGES.length] });
  for (let i = 0; i < n.abbey; i++) add('abbey', 8, true, { name: 'Ruined abbey' });
  for (let i = 0; i < n.shrine; i++) add('shrine', 7, false, { name: 'Wayside shrine' });
  for (let i = 0; i < n.cache; i++) { const [res, amt, name] = CACHES[ci++ % CACHES.length]; add('cache', 6, false, { res, amt, name }); }
}

const reveal = (s: State, cx: number, cy: number, r: number) => { for (let y = Math.max(0, cy - r); y <= Math.min(s.h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(s.w - 1, cx + r); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + 1) s.explored[y * s.w + x] = 1; };
/** First contact with a rival court: its capital is revealed and its aim is shown in Realm from now on. */
export function meet(s: State, o: Kingdom, how: string, quiet = false) {
  const m = (s.met ??= []); if (m.includes(o.id)) return; m.push(o.id); reveal(s, o.hx, o.hy, 3); if (quiet) return;
  toast(s, 0, `${how} You have met ${o.ruler} of ${o.name}. ${PERSONALITY_BLURB[o.personality]} Their court lies here; Realm now shows their mood and aim.`, 'info', o.hx, o.hy, 'ruler_' + ({ warlord: 1, expansionist: 2, merchant: 3 } as Record<string, number>)[o.personality], `${o.name} found`);
  chronicle(s, `You made contact with ${o.name}.`, 'note');
}
/** The nearest rival not yet met (for the scouting objective's fallback). */
export function meetNearest(s: State, how: string) { const h = s.kingdoms[0]; const o = s.kingdoms.filter(k => k.alive && k.id !== 0 && !(s.met ?? []).includes(k.id)).sort((a, b) => Math.hypot(a.hx - h.hx, a.hy - h.hy) - Math.hypot(b.hx - h.hx, b.hy - h.hy))[0]; if (o) meet(s, o, how); return o; }

function contact(s: State) {
  const quiet = !s.met && s.time > 30; // a realm saved before first contact existed: the courts it already knew are met, without fanfare
  const m = s.met ?? []; const mine = s.companies.filter(c => c.owner === 0);
  for (const o of s.kingdoms) { if (o.id === 0 || !o.alive || m.includes(o.id)) continue;
    let hit = s.buildings.some(b => b.owner === o.id && s.explored[b.y * s.w + b.x]);
    if (!hit) hit = s.companies.some(c => c.owner === o.id && (mine.some(q => Math.hypot(q.x - c.x, q.y - c.y) < 4.5) || s.buildings.some(b => b.owner === 0 && Math.hypot(b.x - c.x, b.y - c.y) < 4)));
    if (hit) meet(s, o, 'Your men have crossed paths with strangers.', quiet);
    // what every court hears of: a cathedral past its second stage, or The Flowering begun
    else if (o.researching === 'the_flowering') meet(s, o, `Word of ${o.name}'s Flowering spreads through the valley.`, quiet); }
  if (!s.met) s.met = [];
  for (const b of s.buildings) if (b.type === 'cathedral' && b.owner !== 0 && b.stage >= 2 && !s.explored[b.y * s.w + b.x]) {
    reveal(s, b.x, b.y, 1); const o = s.kingdoms[b.owner]; toast(s, 0, `Pilgrims tell where ${o.name}'s cathedral rises: stage ${b.stage} of 5. Raze it before it is finished.`, 'warn', b.x, b.y); if (!(s.met ?? []).includes(o.id)) meet(s, o, 'The pilgrims know their court too.'); }
}
function claim(s: State, v: Site, k: Kingdom) {
  s.sites!.splice(s.sites!.indexOf(v), 1); s.rubble.push({ x: v.x, y: v.y, t: s.time - 60 }); let what = '';
  if (v.sk === 'cache') { const amt = Math.round(v.amt! * (1 + 0.4 * k.era) / 5) * 5; k.res[v.res!] += amt; what = `+${amt} ${v.res}`; }
  else if (v.sk === 'shrine') { k.loyBuff += 15; k.res.gold += 40; what = 'the relic draws pilgrims: +15 loyalty for a while, +40 gold'; }
  else if (v.sk === 'abbey') { if (k.researching) { const t = TECH[k.researching]; k.rprog = Math.max(k.rprog, techCost(s, k.researching)); what = `its books finish ${t.name}`; } else { k.res.gold += 90; what = 'its books sell for 90 gold (choose a study first next time: they would have finished it)'; } }
  if (k.id === 0) { toast(s, 0, `Your men reached the ${v.name.toLowerCase()}: ${what}.`, 'good', v.x, v.y); chronicle(s, `Your scouts found ${v.name.toLowerCase()}: ${what}.`, 'note'); }
  else if (s.explored[v.y * s.w + v.x]) toast(s, 0, `${k.name}'s men reached the ${v.name.toLowerCase()} before yours.`, 'info', v.x, v.y);
}
/** Friends sour on a runaway leader: once the human is well on the way to winning (60%+), even a trade partner or an in-law
 *  cools by 12 a minute, so a pact or a marriage buys time, not immunity. Shown in Realm as it happens. */
function sour(s: State) {
  const me = s.kingdoms[0]; const th = threat(s, me); if (th < SOUR_AT) return;
  for (const o of s.kingdoms) if (o.id && o.alive && !s.war[o.id][0] && s.rel[o.id][0] > -30) { const was = s.rel[o.id][0], d = coolRate(s, o), ally = !!(o.ai.wed || s.pact[o.id][0]); s.rel[o.id][0] -= d; s.rel[0][o.id] -= d;
    const why = `Fears you are about to win (−${Math.round(d * 60)}/min)`; const l = (s.relLog ??= {})[o.id] ??= []; if (!l.length || l[0][0] !== why) { l.unshift([why, 0, Math.round(s.time)]); if (l.length > 4) l.length = 4; }
    // a friend turning: say so the moment their goodwill runs out, while there is still time to act
    if (ally && was >= 0 && s.rel[o.id][0] < 0) toast(s, 0, `${o.name} no longer trusts you: your ${o.ai.wed ? 'marriage' : 'trade pact'} will not keep them out of a league against you. Gifts in Realm can win them back.`, 'bad', o.hx, o.hy, undefined, `${o.name} turns cold`); }
}
/** Great works are hurt by war: every monastery or university lost sets The Flowering back (5% and 8% of it; a tenth of any
 *  other study under way), and while a realm at war has had buildings razed in the last two minutes its scholars lose a third
 *  of their pace. The same for every realm, the human too. */
function schools(s: State) {
  for (const k of s.kingdoms) { if (!k.alive) continue;
    let mon = 0, uni = 0; for (const b of s.buildings) if (b.owner === k.id && b.prog >= 1) { if (b.type === 'monastery') mon++; else if (b.type === 'university') uni++; }
    const was = k.ai.schools; k.ai.schools = [mon, uni];
    if (k.ai.lostSeen === undefined) k.ai.lostSeen = k.stats.lost; if (k.stats.lost > k.ai.lostSeen) { k.ai.lostSeen = k.stats.lost; if (s.war[k.id].some(v => v)) k.ai.razedAt = s.time; }
    if (was && k.researching && (mon < was[0] || uni < was[1])) { const lm = Math.max(0, was[0] - mon), lu = Math.max(0, was[1] - uni), fl = k.researching === 'the_flowering';
      const share = fl ? 0.05 * lm + 0.08 * lu : 0.1 * (lm + lu), cut = techCost(s, k.researching) * share; k.rprog = Math.max(0, k.rprog - cut);
      if (fl && cut > 0 && !s.headless) { const what = `${lu ? (lu > 1 ? `${lu} universities` : 'a university') : ''}${lu && lm ? ' and ' : ''}${lm ? (lm > 1 ? `${lm} monasteries` : 'a monastery') : ''}`;
        if (k.id === 0) toast(s, 0, `You lost ${what}: The Flowering is set back ${Math.round(share * 100)}%.`, 'bad'); else if ((s.met ?? []).includes(k.id)) toast(s, 0, `${k.name} lost ${what}: its Flowering is set back ${Math.round(share * 100)}%.`, 'good', k.hx, k.hy); } }
    if (k.researching && warSlowed(s, k)) k.rprog = Math.max(0, k.rprog - Math.max(0, k.rates?.learning ?? 0) * WAR_DRAG); }
}
function sitesStep(s: State) {
  if (!s.sites) genSites(s); const human = !s.headless && s.kingdoms[0].human && s.kingdoms[0].alive;
  if (human) { contact(s); sour(s); }
  schools(s);
  trackEtas(s);
  for (const v of s.sites!.slice()) {
    if (human && !v.seen && s.explored[v.y * s.w + v.x]) { v.seen = 1; toast(s, 0, `Your scouts found ${v.sk === 'village' ? `the village of ${v.name}` : `${/^[aeiou]/i.test(v.name) ? 'an' : 'a'} ${v.name.toLowerCase()}`}. ${SITE_TEXT[v.sk]}`, 'info', v.x, v.y); }
    const near = (r: number) => s.companies.filter(c => c.owner >= 0 && Math.hypot(c.x - v.x - 0.5, c.y - v.y - 0.5) < r);
    if (v.sk !== 'village') { const c = near(0.8)[0]; if (c) claim(s, v, s.kingdoms[c.owner]); continue; }
    // a village: its friend gets carts every minute; the first realm to come by befriends it, unless it is the human, who is asked
    if (v.friend !== undefined && !s.kingdoms[v.friend]?.alive) v.friend = undefined;
    if (v.friend !== undefined && s.time >= (v.next ?? 0)) { const k = s.kingdoms[v.friend]; v.next = s.time + 60; k.res.gold += 15 + 5 * k.era; k.res.food += 10 + 5 * k.era; }
    for (const c of near(1.7)) { if (c.owner === 0) { if (human && s.tut < 0 && v.friend !== 0 && !s.event && (!v.asked || s.time - v.asked > 240) && offerEvent(s, 'village', { id: v.id, price: v.friend !== undefined ? 60 : 20 })) v.asked = s.time; }
      else if (v.friend === undefined) { v.friend = c.owner; v.next = s.time + 60; if (human && s.explored[v.y * s.w + v.x]) toast(s, 0, `${s.kingdoms[c.owner].name} now trades with ${v.name}.`, 'info', v.x, v.y); } }
  }
}
setSiteHook(sitesStep);
