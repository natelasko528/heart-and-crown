// The fog holds things worth the trip: free villages (trade, recruit or sack), an abandoned abbey whose books finish a study,
// a shrine with a relic, caches of stone, iron, timber or gold. Also first contact: meeting a rival court reveals its capital.
// Runs once a second for every game (see setSiteHook in sim.ts); the AI's scouts can claim sites too.
import { villageQuote, State, Kingdom, Site, rnd, toast, chronicle, techCost, setSiteHook, offerEvent, findPath, threat, reveal as liveSight } from './sim';
import { T, TECH, PERSONALITY_BLURB, rulerOf, ResKey, type MapSize } from './data';
import { trackEtas, SOUR_AT, coolRate } from './diplo';

const COUNTS: Record<MapSize, { village: number; abbey: number; shrine: number; cache: number }> = {
  small: { village: 1, abbey: 1, shrine: 1, cache: 2 }, medium: { village: 2, abbey: 1, shrine: 1, cache: 3 }, large: { village: 2, abbey: 2, shrine: 1, cache: 4 },
  grand: { village: 4, abbey: 3, shrine: 2, cache: 7 },
};
const VILLAGES = ['Ashby', 'Thornwick', 'Millbrook', 'Oakhollow', 'Fenmere'];
const CACHES: [ResKey, number, string][] = [['stone', 200, 'Old quarry'], ['iron', 110, 'Abandoned mine'], ['timber', 200, 'Woodcutters\' stacks'], ['gold', 110, 'Wrecked barge']];
const ABBEY_GOLD = 90, RELIC_GOLD = 40, RELIC_LOYALTY = 15, PARLEY_WAIT = 240;
const cacheAmount = (v: Site, k: Kingdom) => Math.round(v.amt! * (1 + 0.4 * k.era) / 5) * 5;
export const cart = (k: Kingdom) => ({ gold: 15 + 5 * k.era, food: 10 + 5 * k.era });
const tradePrice = (v: Site, s: State) => v.friend !== undefined && s.kingdoms[v.friend]?.alive ? 60 : 20;
const waiting = (v: Site, s: State) => !!v.asked && s.time - v.asked <= PARLEY_WAIT;

// Fog is authoritative even on an older save where a discovery has no notification flag.
export const discoveredSites = (s: State) => (s.sites ?? []).filter(v => s.explored[v.y * s.w + v.x] === 1);

/** Quote what our company would get now, using the same rules as its arrival. */
export function siteReward(v: Site, s: State): string {
  const k = s.kingdoms[0];
  switch (v.sk) {
    case 'cache': return `+${cacheAmount(v, k)} ${v.res}`;
    case 'shrine': return `+${RELIC_GOLD} gold and +${RELIC_LOYALTY} temporary loyalty`;
    case 'abbey': return k.researching ? `Finish ${TECH[k.researching].name}` : `+${ABBEY_GOLD} gold or finish a study started before arrival`;
    case 'village': {
      const { gold, food } = cart(k);
      const income = `${gold} gold and ${food} food per minute`;
      if (v.friend === 0) return (v.next??0)>s.time+60+1e-7 ? `Troops supplied · Next cart in ${Math.ceil(v.next!-s.time)}s` : `Trading · ${income}`;
      const offer = s.event?.id === 'village' && s.event.data?.id === v.id ? s.event.data : undefined;
      if (!offer && waiting(v, s)) return `Return in ${Math.floor(PARLEY_WAIT + v.asked! - s.time) + 1}s to negotiate`;
      return `Pay ${offer ? villageQuote(offer) : tradePrice(v, s)} gold for ${income}`;
    }
  }
}

function announce(s: State, v: Site) {
  if (v.seen || !s.explored[v.y * s.w + v.x]) return;
  v.seen = 1;
  const hint = v.sk === 'village' ? 'Visit with your general or a company to negotiate.' : 'Send your general or a company to claim it.';
  const study = v.sk === 'abbey' && !s.kingdoms[0].researching;
  toast(s, 0, `${v.name} · ${siteReward(v, s)}. ${hint}`, 'info', v.x, v.y, undefined, undefined, study ? { a: 'tab:learn', label: 'Learn' } : { a: 'atlas', label: 'Map' });
}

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
  const r = rulerOf(o);
  toast(s, 0, `${how} You have met ${o.ruler} of ${o.name}. ${r ? `${r.lines[0]} ${r.trait}: ${r.desc}` : PERSONALITY_BLURB[o.personality]} Their court lies here; Realm now shows their mood and aim.`, 'info', o.hx, o.hy, 'ruler_' + ({ warlord: 1, expansionist: 2, merchant: 3 } as Record<string, number>)[o.personality], `${o.name} found`);
  chronicle(s, `You made contact with ${o.name}.`, 'note');
}
/** The nearest rival not yet met (for the scouting objective's fallback). */
export function meetNearest(s: State, how: string) { const h = s.kingdoms[0]; const o = s.kingdoms.filter(k => k.alive && k.id !== 0 && !(s.met ?? []).includes(k.id)).sort((a, b) => Math.hypot(a.hx - h.hx, a.hy - h.hy) - Math.hypot(b.hx - h.hx, b.hy - h.hy))[0]; if (o) meet(s, o, how); return o; }

function contact(s: State) {
  const quiet = !s.met && s.time > 30; // a realm saved before first contact existed: the courts it already knew are met, without fanfare
  const m = s.met ?? [];
  const sight = new Uint8Array(s.w * s.h);
  liveSight(s, sight);
  const seen = [...s.companies, ...(s.generals ?? [])].filter(c => c.owner > 0 && c.hp > 0 &&
    sight[Math.floor(c.y) * s.w + Math.floor(c.x)]);
  for (const o of s.kingdoms) { if (o.id === 0 || !o.alive || m.includes(o.id)) continue;
    let hit = s.buildings.some(b => b.owner === o.id && s.explored[b.y * s.w + b.x]);
    if (!hit) hit = seen.some(c => c.owner === o.id);
    if (hit) meet(s, o, 'Your men have crossed paths with strangers.', quiet);
    // what every court hears of: a cathedral past its second stage, or The Flowering begun
    else if (o.researching === 'the_flowering') meet(s, o, `Word of ${o.name}'s Flowering spreads through the valley.`, quiet); }
  if (!s.met) s.met = [];
  for (const b of s.buildings) if (b.type === 'cathedral' && b.owner !== 0 && b.stage >= 2 && !s.explored[b.y * s.w + b.x]) {
    reveal(s, b.x, b.y, 1); const o = s.kingdoms[b.owner]; toast(s, 0, `Pilgrims tell where ${o.name}'s cathedral rises: stage ${b.stage} of 5. Raze it before it is finished.`, 'warn', b.x, b.y); if (!(s.met ?? []).includes(o.id)) meet(s, o, 'The pilgrims know their court too.'); }
}
function claim(s: State, v: Site, k: Kingdom) {
  s.sites!.splice(s.sites!.indexOf(v), 1); s.rubble.push({ x: v.x, y: v.y, t: s.time - 60 }); let what = '';
  if (v.sk === 'cache') { const amt = cacheAmount(v, k); k.res[v.res!] += amt; what = `+${amt} ${v.res}`; }
  else if (v.sk === 'shrine') { k.loyBuff += RELIC_LOYALTY; k.res.gold += RELIC_GOLD; what = `the relic draws pilgrims for +${RELIC_GOLD} gold and +${RELIC_LOYALTY} temporary loyalty`; }
  else if (v.sk === 'abbey') { if (k.researching) { const t = TECH[k.researching]; k.rprog = Math.max(k.rprog, techCost(s, k.researching)); what = `its books finish ${t.name}`; } else { k.res.gold += ABBEY_GOLD; what = `its books sell for ${ABBEY_GOLD} gold. Next time, start a study before arrival to finish it instead`; } }
  if (k.id === 0) { toast(s, 0, `Your men reached the ${v.name.toLowerCase()}: ${what}.`, 'good', v.x, v.y); chronicle(s, `Your scouts found ${v.name.toLowerCase()}: ${what}.`, 'note'); }
  else if (s.explored[v.y * s.w + v.x]) toast(s, 0, `${s.met?.includes(k.id) ? k.name : 'A rival'} reached the ${v.name.toLowerCase()} first.`, 'info', v.x, v.y);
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
  }
}
function sitesStep(s: State) {
  if (!s.sites) genSites(s); const human = !s.headless && s.kingdoms[0].human && s.kingdoms[0].alive;
  if (human) { contact(s); sour(s); }
  schools(s);
  trackEtas(s);
  const visitors = [...s.companies, ...(s.generals ?? [])].filter(c => c.hp > 0 && s.kingdoms[c.owner]?.alive);
  for (const v of s.sites!.slice()) {
    // Keep companies first when two visitors arrive on the same tick.
    const near = (r: number) => visitors.filter(c => Math.hypot(c.x - v.x - 0.5, c.y - v.y - 0.5) < r);
    if (v.sk !== 'village') {
      const visitor = near(0.8)[0];
      if (visitor) claim(s, v, s.kingdoms[visitor.owner]);
      else if (human) announce(s, v);
      continue;
    }
    // a village: its friend gets carts every minute; the first realm to come by befriends it, unless it is the human, who is asked
    if (v.friend !== undefined && !s.kingdoms[v.friend]?.alive) v.friend = undefined;
    if (v.friend !== undefined && s.time >= (v.next ?? 0)) {
      const k = s.kingdoms[v.friend], { gold, food } = cart(k);
      v.next = s.time + 60;
      k.res.gold += gold;
      k.res.food += food;
    }
    for (const c of near(1.7)) {
      if (human && c.owner === 0) {
        if (s.tut < 0 && v.friend !== 0 && !s.event && !waiting(v, s) &&
            offerEvent(s, 'village', { id: v.id, price: tradePrice(v, s) })) v.asked = s.time;
        continue;
      }
      // Leave a live offer at its quoted price until the player answers.
      if (v.friend !== undefined || (s.event?.id === 'village' && s.event.data?.id === v.id)) continue;
      const buyer = s.kingdoms[c.owner], price = tradePrice(v, s);
      if (buyer.res.gold < price) continue;
      buyer.res.gold -= price;
      v.friend = c.owner;
      v.next = s.time + 60;
      if (human && v.seen && s.explored[v.y * s.w + v.x]) {
        const name = s.met?.includes(c.owner) ? buyer.name : 'A rival';
        toast(s, 0, `${name} now trades with ${v.name}.`, 'info', v.x, v.y);
      }
    }
    // Quote the final price if a rival reached the village as the fog lifted.
    if (human) announce(s, v);
  }
}
setSiteHook(sitesStep);
