// Reading the rival courts: who leads the race and how soon they could win, who would join a league against a leader and
// why (or why not), how each ruler feels about you and what they are doing now. Pure state reads, no DOM, no changes.
import { State, Kingdom, threat, strength, companiesOf, techCost, learningPath, fmtTime, projectOf, has, cathedralEta, cathedralStatus } from './sim';
import { B, CATHEDRAL_STAGES, ERA_NAMES } from './data';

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
  for (const k of s.kingdoms) if (k.alive) { const v = threat(s, k); if (v > bv) { bv = v; best = k; } }
  return best;
}
/** '' if ruler k would join a league against `o`; otherwise why not. */
export function leagueWhy(s: State, k: Kingdom, o: Kingdom): string {
  if (!CONTAINS[s.difficulty]) return 'On Squire, the courts do not unite against a leader';
  if (s.war[k.id][o.id]) return 'Already at war with you';
  if (s.time < s.truce[k.id][o.id]) return `Bound by truce for ${fmtTime(s.truce[k.id][o.id] - s.time)}`;
  const r = s.rel[k.id][o.id];
  // a pact holds a court back only from a league against the human (between rival courts, trade never outweighs the crown)
  if (o.human && s.pact[k.id][o.id] && r >= 0) return `Keeps faith with your trade pact (relations ${Math.round(r)}${threat(s, o) >= 0.6 ? ', falling' : ''})`;
  if (o.human && k.ai.wed && r >= 0) return `Bound to you by marriage (relations ${Math.round(r)}${threat(s, o) >= 0.6 ? ', falling' : ''})`;
  if (s.time < 360) return 'Too early in the reign';
  return '';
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
  const j = join.length ? `${names(join)} will turn on you (${join.map(o => joinWhy(o, me)).join('; ')})` : 'no court will turn on you';
  const head = th >= CONTAIN ? `You lead the race: ${j}.` : `Once you lead the race (${what}), ${j}.`;
  const st = stay.length ? ` ${stay.map(x => `${x.k.name}: ${x.why.toLowerCase()}.`).join(' ')}` : '';
  return `${head}${st}`;
}
export const names = (ks: Kingdom[]) => ks.length <= 1 ? (ks[0]?.name ?? '') : ks.slice(0, -1).map(k => k.name).join(', ') + ' and ' + ks[ks.length - 1].name;

// ---------- how soon could a realm win? ----------
export interface Eta { road: 'conquest' | 'cathedral' | 'learning'; secs: number; txt: string; real: boolean }
/** Estimated seconds to victory on each road from the realm's real progress and income. real: far enough along to be a threat. */
export function etas(s: State, k: Kingdom): Eta[] {
  const out: Eta[] = [];
  const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
  // the cathedral's own estimate (economy code): stage time, or the bill less the stores over the income, whichever is longer
  if (c) out.push({ road: 'cathedral', secs: cathedralEta(s, k), txt: `cathedral stage ${c.stage} of ${CATHEDRAL_STAGES}, ${cathedralStatus(s, k, c)}`, real: c.stage >= 1 });
  const lp = learningPath(s, k), rate = Math.max(0.01, k.rates?.learning ?? 0.01);
  const fl = k.researching === 'the_flowering';
  out.push({ road: 'learning', secs: (lp.total - lp.done) / rate * (k.era >= 3 && k.res.gold <= 0 ? 2 : 1), txt: fl ? `The Flowering ${Math.floor(k.rprog / techCost(s, 'the_flowering') * 100)}%` : `${ERA_NAMES[k.era]}, ${Math.round(lp.done / lp.total * 100)}% of the learning`, real: fl });
  const rivals = s.kingdoms.filter(o => o.alive && o.id !== k.id).length, taken = k.stats.keeps ?? 0;
  out.push({ road: 'conquest', secs: rivals * 480, txt: `${taken} ${taken === 1 ? 'keep' : 'keeps'} taken, ${rivals} left`, real: taken > 0 && rivals > 0 });
  return out.sort((a, b) => a.secs - b.secs);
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
  const th = threat(s, me); if (th >= 0.3 && !s.war[o.id][0]) out.push(`Wary of your ${projectOf(s, me)} (${Math.round(th * 100)}% to victory)`);
  for (const [why, v] of s.relLog?.[o.id] ?? []) out.push(v ? `${why} ${v > 0 ? '+' : '−'}${Math.abs(v)}` : why);
  if (!out.length) out.push(o.personality === 'warlord' ? 'A warlord distrusts every neighbour' : 'No dealings yet');
  return out.slice(0, 4);
}
const AIM_NAME: Record<string, string> = { conquest: 'conquest: storming every keep', cathedral: 'the Great Cathedral', learning: 'The Flowering' };
export const aimName = (o: Kingdom) => AIM_NAME[o.ai.aim] ?? 'not yet decided';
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
