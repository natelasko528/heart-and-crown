// Reading the rival courts: who leads the race and how soon they could win, who would join a league against a leader and
// why (or why not), how each ruler feels about you and what they are doing now. Pure state reads, no DOM, no changes.
import { State, Kingdom, threat, strength, companiesOf, techCost, learningPath, fmtTime, projectOf, projectText, has, cathedralEta, cathedralStatus, stageSecs, cathStall } from './sim';
import { B, U, FORT_MUL, CATHEDRAL_STAGES, ERA_NAMES } from './data';

/** A league against a leader forms at this share of the way to victory (cathedral stages, or The Flowering begun). */
export const CONTAIN = 0.45;
/** Seconds between a league's warning to a human leader and its march, by difficulty (Squire never forms one). */
export const WARN_LEAD = [0, 90, 60];
export const LEAGUE_TRUCE = 180;
const CONTAINS = [false, true, true];

export const met = (s: State, id: number) => (s.met ?? []).includes(id);
/** The realm leading the race, if it is far enough along for the others to unite against it. */
export function leader(s: State): Kingdom | null {
  let best: Kingdom | null = null, bv = CONTAIN - 1e-9;
  for (const k of s.kingdoms) if (k.alive) { const v = raceLead(s, k); if (v > bv) { bv = v; best = k; } }
  return best;
}
/** How far a realm is along its road, for the courts deciding whom to stop: its cathedral or Flowering (threat), and for a rival court
 *  its conquest too (from its first keep stormed, as from a Flowering begun), so a runaway warlord is ganged up on as a scholar is. */
export function raceLead(s: State, k: Kingdom): number { const t = threat(s, k); if (k.human) return t; const total = s.kingdoms.length - 1, kp = k.stats.keeps ?? 0; return Math.max(t, total && kp ? 0.5 + 0.5 * kp / total : 0); } // a first keep stormed counts as a Flowering begun
/** '' if ruler k would join a league against `o`; otherwise why not. */
export function leagueWhy(s: State, k: Kingdom, o: Kingdom): string {
  if (!CONTAINS[s.difficulty] && o.human) return 'On Squire, the courts do not unite against you'; // (they still unite against a runaway rival court)
  if (s.war[k.id][o.id]) return 'Already at war with you';
  if (s.time < s.truce[k.id][o.id]) return `Bound by truce for ${fmtTime(s.truce[k.id][o.id] - s.time)}`;
  const r = s.rel[k.id][o.id];
  // a pact holds a court back only from a league against the human (between rival courts, trade never outweighs the crown)
  if (o.human && s.pact[k.id][o.id] && r >= 0) return `Keeps faith with your trade pact while relations hold (${goodwill(s, k, o)})`;
  if (o.human && k.ai.wed && r >= 0) return `Bound to you by marriage while relations hold (${goodwill(s, k, o)})`;
  if (s.time < 360) return 'Too early in the reign';
  return '';
}
/** Friends sour on a runaway leader: past this share of the way to victory, every court's goodwill toward the human falls. */
export const SOUR_AT = 0.6;
/** Goodwill lost per second once the human passes SOUR_AT: a married or trading partner cools more slowly (~5 a minute) than the rest (~12). */
export const coolRate = (s: State, o: Kingdom) => (o.ai.wed || s.pact[o.id][0]) ? 0.08 : 0.2;
/** "relations 45; they cool ~5/min once your Flowering is 20% done, about 9 min of goodwill" */
export function goodwill(s: State, k: Kingdom, me: Kingdom): string {
  const r = Math.max(0, s.rel[k.id][me.id]), rate = coolRate(s, k) * 60, left = Math.ceil(r / rate), th = threat(s, me);
  // round 6: what would sour them, from what the player is really building (or the road chosen); on the Sword road with neither, nothing does
  const cath = s.buildings.some(b => b.owner === me.id && b.type === 'cathedral'), flow = me.researching === 'the_flowering' || me.techs.includes('printing_press') || me.researching === 'printing_press';
  const proj = cath && flow ? projectOf(s, me) : cath ? 'cathedral' : flow ? 'Flowering' : me.road === 'learning' ? 'Flowering' : me.road === 'cathedral' ? 'cathedral' : '';
  if (!proj && th < SOUR_AT) return `relations ${Math.round(r)}, steady: they cool (~${Math.round(rate)}/min) only once a cathedral of yours reaches stage 3 or your Flowering is 20% done`;
  const when = proj === 'Flowering' ? 'your Flowering is 20% done' : 'your cathedral reaches stage 3';
  return th >= SOUR_AT ? `relations ${Math.round(r)}, cooling ~${Math.round(rate)}/min: about ${left} min left; gifts in Realm buy time` : `relations ${Math.round(r)}; they cool ~${Math.round(rate)}/min once ${when}, about ${left} min of goodwill`;
}
const JOIN: Record<string, string> = { warlord: 'sees a chance to cut you down', merchant: 'fears for its trade if you win', expansionist: 'will not let you outgrow the valley' };
export function joinWhy(k: Kingdom, o: Kingdom) { const r = k.ai.wed && o.human ? 'the marriage has soured' : ''; return r || JOIN[k.personality] || 'fears you'; }
/** Rivals and whether each would join a league against the human leader. */
export function leagueAgainstMe(s: State) {
  const me = s.kingdoms[0]; return s.kingdoms.filter(o => o.id !== 0 && o.alive).map(o => { const why = leagueWhy(s, o, me); return { k: o, joins: !why, why: why || joinWhy(o, me) }; });
}
/** One line for the human: who would turn on them, and why, before or while they lead; '' when it does not apply. */
export function leagueForecast(s: State): string {
  const me = s.kingdoms[0]; if (!me.alive || !CONTAINS[s.difficulty]) return '';
  const wary = s.kingdoms.filter(o => o.alive && o.ai.wary && o.ai.wary.k === 0);
  if (wary.length) { const at = Math.min(...wary.map(o => o.ai.wary!.at)) + WARN_LEAD[s.difficulty]; return `${names(wary)} ${wary.length > 1 ? 'march' : 'marches'} on you in ${fmtTime(Math.max(0, at - s.time))} to stop your ${projectOf(s, me)}, unless you pay them off.`; }
  const th = threat(s, me); const c = s.buildings.find(b => b.owner === 0 && b.type === 'cathedral');
  const near = th < CONTAIN && (has(me, 'printing_press') || me.researching === 'printing_press' || (!!c && c.stage >= 1));
  const lead = leader(s);
  if (!near && !(th >= CONTAIN && lead && lead.id === 0)) return '';
  const list = leagueAgainstMe(s), join = list.filter(x => x.joins).map(x => x.k), stay = list.filter(x => !x.joins);
  if (!join.length && stay.every(x => s.war[x.k.id][0])) return ''; // everyone is at war with you already: nothing to forecast
  const what = c && c.stage >= 1 ? (c.stage >= 2 ? `funding cathedral stage ${c.stage + 1}` : 'raising your cathedral past stage 2') : 'beginning The Flowering';
  const j = join.length ? `${names(join)} will turn on you (${join.map(o => joinWhy(o, me)).join('; ')})` : stay.some(x => !s.war[x.k.id][0] && (x.k.ai.wed || s.pact[x.k.id][0])) ? 'no court will turn on you yet' : 'no court will turn on you';
  const head = th >= CONTAIN ? `You lead the race: ${j}.` : `Once you lead the race (${what}), ${j}.`;
  const st = stay.length ? ` ${stay.map(x => `${x.k.name}: ${x.why[0].toLowerCase() + x.why.slice(1)}.`).join(' ')}` : '';
  return `${head}${st}`;
}
export const names = (ks: Kingdom[]) => ks.length <= 1 ? (ks[0]?.name ?? '') : ks.slice(0, -1).map(k => k.name).join(', ') + ' and ' + ks[ks.length - 1].name;

// ---------- how soon could a realm win? ----------
export interface Eta { road: 'conquest' | 'cathedral' | 'learning'; secs: number; txt: string; real: boolean; lo: number; hi: number; stalled?: boolean }
/** Raw estimate of seconds to victory on each road from the realm's progress and income right now (it jumps with every
 *  delivery and payday: use etas(), which smooths it). real: far enough along to be a threat. */
function rawEtas(s: State, k: Kingdom): Omit<Eta, 'lo' | 'hi'>[] {
  const out: Omit<Eta, 'lo' | 'hi'>[] = [];
  const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
  // the cathedral's own estimate (economy code): stage time, or the bill less the stores over the income, whichever is longer
  if (c) { const last = c.stage >= CATHEDRAL_STAGES - 1 && c.stage < CATHEDRAL_STAGES ? `, could finish within ${Math.max(1, Math.ceil((1 - Math.max(0, c.prog)) * stageSecs(s, k) / 60))} min if funded` : '';
    const ce = cathedralEta(s, k), stuck = !(ce < 5400); // an income that cannot pay for the stages left: say stalled, never a four-figure clock
    out.push({ road: 'cathedral', secs: Math.min(5400, ce), stalled: stuck, txt: `cathedral stage ${c.stage} of ${CATHEDRAL_STAGES}, ${stuck ? `stalled: ${(() => { const cs = cathStall(s, k); return cs ? `no ${cs.res} coming in` : cathedralStatus(s, k, c); })()}` : cathedralStatus(s, k, c)}${stuck ? '' : last}`, real: c.stage >= 1 }); }
  const lp = learningPath(s, k), rate = Math.max(0.01, k.rates?.learning ?? 0.01);
  const fl = k.researching === 'the_flowering';
  const ls = (lp.total - lp.done) / rate * (k.era >= 3 && k.res.gold <= 0 ? 2 : 1);
  out.push({ road: 'learning', secs: Math.min(5400, ls), stalled: fl && !(ls < 5400), txt: fl ? `The Flowering ${Math.floor(k.rprog / techCost(s, 'the_flowering') * 100)}%` : `${ERA_NAMES[k.era]}, ${Math.round(lp.done / lp.total * 100)}% of the learning`, real: fl });
  const rivals = s.kingdoms.filter(o => o.alive && o.id !== k.id).length, taken = k.stats.keeps ?? 0, cq = conquestSecs(s, k);
  out.push({ road: 'conquest', secs: cq.secs, stalled: cq.stalled, txt: `${taken} ${taken === 1 ? 'keep' : 'keeps'} taken, ${rivals} left${cq.stalled ? `, stalled: ${cq.why}` : ''}`, real: taken > 0 && rivals > 0 });
  return out;
}
/** How long the realm's siege train would take to break every keep left, weakest first: marching at trebuchet pace, then the
 *  keep's and its towers' hit points over what the army does to stone (trebuchets in full, other troops a quarter). Stalled when
 *  there is no trebuchet, or the defenders (with the levies a keep calls up) outmatch the army. */
export function conquestSecs(s: State, k: Kingdom): { secs: number; stalled: boolean; why: string } {
  const army = companiesOf(s, k.id), engines = army.filter(c => c.type === 'siege').length; const foes = s.kingdoms.filter(o => o.alive && o.id !== k.id).sort((a, b) => strength(s, a.id) - strength(s, b.id));
  if (!foes.length) return { secs: 0, stalled: false, why: '' };
  if (!engines) return { secs: 5400, stalled: true, why: 'no trebuchets' };
  let dps = 0; for (const c of army) dps += U[c.type].bld * (c.type === 'siege' ? (k.era >= 3 ? 1.25 : 1) : FORT_MUL) * (0.5 + 0.5 * c.hp / c.maxHp);
  let t = 0, power = strength(s, k.id), x = k.hx, y = k.hy;
  for (const o of foes) { const keep = s.buildings.find(b => b.id === o.keepId); if (!keep) continue;
    const towers = s.buildings.filter(b => b.owner === o.id && b.type === 'tower' && Math.hypot(b.x - keep.x, b.y - keep.y) < 4.5).reduce((a, b) => a + b.hp, 0);
    const def = strength(s, o.id) + 16; if (power < def * 0.9) return { secs: 5400, stalled: true, why: `${o.name}'s defenders outmatch the army` };
    // a realm it may not attack: a tributary paying by the minute or a trade partner holds it off for as long as that lasts; a truce until it ends
    if (o.tributary === k.id || k.tributary === o.id) return { secs: 5400, stalled: true, why: `bound by ${o.tributary === k.id ? `${o.name}'s` : 'its own'} tribute` };
    if (s.pact[k.id][o.id] && !s.war[k.id][o.id]) return { secs: 5400, stalled: true, why: `bound by a trade pact with ${o.name}` };
    const walk = Math.hypot(keep.x - x, keep.y - y) / U.siege.speed, truce = s.war[k.id][o.id] ? 0 : Math.max(0, s.truce[k.id][o.id] - s.time);
    t = Math.max(t + walk, truce) + (keep.hp + towers * 0.5) / Math.max(1, dps) + 90; power -= def * 0.5; x = keep.x; y = keep.y; }
  return { secs: Math.min(5400, t), stalled: false, why: '' };
}
/** Once a second (from the site hook): a moving average of each estimate that counts down with the clock, and its typical
 *  error, kept in state.eta so a reload shows the same thing. A setback (a razed stage, a stalled study) resets it. */
export function trackEtas(s: State) {
  const m = (s.eta ??= {}); const A = 1 / 40;
  for (const k of s.kingdoms) { if (!k.alive) continue; for (const e of rawEtas(s, k)) { const key = k.id + ':' + e.road, v = m[key];
    if (!v) { m[key] = [e.secs, Math.min(120, e.secs * 0.15)]; continue; }
    const pred = Math.max(0, v[0] - 1), err = e.secs - pred;
    if (err > Math.max(240, pred) || (pred >= 5000 && e.secs < 5000)) { m[key] = [e.secs, Math.min(120, e.secs * 0.15)]; continue; } // a setback, or a stall broken
    v[0] = Math.max(0, pred + A * err); v[1] = v[1] + A * (Math.abs(err) - v[1]); } }
}
/** Estimated seconds to victory on each road, smoothed, with a range (lo-hi) that reflects how much the estimate has wobbled. */
export function etas(s: State, k: Kingdom): Eta[] {
  return rawEtas(s, k).map(e => { const v = s.eta?.[k.id + ':' + e.road]; const secs = v ? v[0] : e.secs, spread = Math.max(30, (v ? v[1] : e.secs * 0.15) * 1.5);
    return { ...e, secs, lo: Math.max(0, secs - spread), hi: secs + spread }; }).sort((a, b) => a.secs - b.secs);
}
/** "~4 min" or "3-7 min". */
export function etaRange(e: { secs: number; lo: number; hi: number; stalled?: boolean }) {
  if (e.stalled) return 'stalled'; if (e.secs >= 5400) return '90+ min'; const lo = Math.max(1, Math.floor(e.lo / 60)), hi = Math.max(lo, Math.ceil(e.hi / 60));
  return hi - lo <= 1 ? (e.secs < 90 ? '~1 min' : `~${Math.round(e.secs / 60)} min`) : `${lo}-${hi} min`;
}
export const fastest = (s: State, k: Kingdom) => etas(s, k)[0];
export const mins = (secs: number) => secs >= 5400 ? 'over 90 min' : secs < 90 ? 'about a minute' : `about ${Math.round(secs / 60)} min`;

// ---------- how a rival feels about you, and what it is doing ----------
export function mood(s: State, o: Kingdom): { v: number; label: string; cls: string } {
  const v = Math.round(s.rel[o.id][0]);
  const label = v >= 40 ? 'Friendly' : v >= 10 ? 'Cordial' : v >= -20 ? 'Wary' : v >= -50 ? 'Hostile' : 'Bitter';
  return { v, label, cls: v >= 10 ? 'pact' : v >= -20 ? 'peace' : 'war' };
}
/** The reasons behind a rival's mood toward you, newest first, plus what holds right now. */
export function moodWhy(s: State, o: Kingdom): string[] {
  const out: string[] = []; const me = s.kingdoms[0];
  if (s.pact[o.id][0]) out.push('Trade pact: warms every minute');
  if (o.ai.wed) out.push(s.rel[o.id][0] >= 0 ? 'Married into your house' : 'Married to you, but soured');
  if (s.time < s.truce[o.id][0] && !s.war[o.id][0]) out.push(`Truce for ${fmtTime(s.truce[o.id][0] - s.time)}`);
  const th = threat(s, me); if (th >= 0.3 && !s.war[o.id][0]) out.push(`Wary of your ${projectText(s, me)}`);
  for (const [why, v] of s.relLog?.[o.id] ?? []) out.push(v ? `${why} ${v > 0 ? '+' : '−'}${Math.abs(v)}` : why);
  if (!out.length) out.push(o.personality === 'warlord' ? 'A warlord distrusts every neighbour' : 'No dealings yet');
  return out.slice(0, 4);
}
const AIM_NAME: Record<string, string> = { conquest: 'conquest: storming every keep', cathedral: 'the Great Cathedral', learning: 'The Flowering' };
const USUAL: Record<string, string> = { warlord: 'conquest', merchant: 'cathedral', expansionist: 'learning' };
const TURNED: Record<string, string> = { conquest: 'the sword', cathedral: 'building', learning: 'learning' };
/** The court's real aim, and a word when it is not the one its kind usually takes ("Wolfmark has turned to building"). */
export const aimName = (o: Kingdom) => { const a = AIM_NAME[o.ai.aim] ?? 'not yet decided'; return USUAL[o.personality] && o.ai.aim && o.ai.aim !== USUAL[o.personality] ? `${a} (${o.name} has turned to ${TURNED[o.ai.aim]}, unlike most ${o.personality}s)` : a; };
/** What the rival is doing right now, in a few words. Before you have met them only what is public is known. */
export function intent(s: State, o: Kingdom): string {
  const plan = s.sq?.plan; if (plan && plan.k === o.id) { const b = s.buildings.find(x => x.id === plan.b); return `Gathering riders to raid your ${b ? B[b.type].name.toLowerCase() : 'lands'} in ${fmtTime(Math.max(0, plan.at - s.time))}`; }
  if (o.ai.wary && o.ai.wary.k === 0) return `Wary of your ${projectOf(s, s.kingdoms[0])}: marches in ${fmtTime(Math.max(0, o.ai.wary.at + WARN_LEAD[s.difficulty] - s.time))} unless paid`;
  const army = companiesOf(s, o.id);
  if (s.war[o.id][0]) { const on = army.filter(c => (c.order.kind === 'raid' || c.order.kind === 'assault') && c.order.k === 0).length;
    if (o.ai.muster && o.ai.muster.k === 0) return 'Massing troops to storm your keep'; return on ? `Raiding your lands with ${on} ${on === 1 ? 'company' : 'companies'}` : 'At war with you, gathering strength'; }
  const foe = s.kingdoms.find(x => x.alive && x.id !== 0 && s.war[o.id][x.id]); if (foe) return `At war with ${foe.name}`;
  if (o.ai.wary) { const t = s.kingdoms[o.ai.wary.k]; return `Wary of ${t.name}'s ${projectOf(s, t)}`; }
  if (!met(s, o.id)) return 'Unknown: you have not met them';
  const c = s.buildings.find(b => b.owner === o.id && b.type === 'cathedral');
  if (o.ai.aim === 'conquest' || (o.personality === 'warlord' && o.ai.aim !== 'cathedral' && o.ai.aim !== 'learning')) return army.length >= 3 ? `Massing troops (${army.length} companies)` : 'Training troops';
  if (o.ai.aim === 'cathedral') return c ? `Raising a cathedral: stage ${c.stage} of ${CATHEDRAL_STAGES}` : o.era >= 2 ? 'Saving stone for a cathedral' : 'Cutting stone, saving for a cathedral';
  if (o.researching === 'the_flowering') return `Working on The Flowering (${Math.floor(o.rprog / techCost(s, 'the_flowering') * 100)}%)`;
  return o.era >= 2 ? 'Filling universities, studying hard' : 'Building cloisters, studying hard';
}
export const armyCmp = (s: State, o: Kingdom) => { const mine = strength(s, 0), th = strength(s, o.id); return th > mine * 1.3 + 3 ? 'Their army is stronger than yours.' : th < mine * 0.75 ? 'Their army is weaker than yours.' : 'Your armies are evenly matched.'; };
