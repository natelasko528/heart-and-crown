// Reading the rival courts: who leads the race and how soon they could win, who would join a league against a leader and
// why (or why not), how each ruler feels about you and what they are doing now. Pure state reads, no DOM, no changes.
import { State, Kingdom, threat, strength, companiesOf, techCost, learningPath, fmtTime, racing, projectOf, projectText, has, cathedralEta, cathedralStatus, stageSecs, researchRate, warSlowed, flowering, flowerFrac, pendingWork, actNow } from './sim';
import { B, U, FORT_MUL, CATHEDRAL_STAGES, ERA_NAMES, LEAGUE } from './data';

/** A league against a leader forms at this share of the way to victory (cathedral stages, or The Flowering begun): by difficulty (LEAGUE in data.ts). */
export const containAt = (s: State) => LEAGUE.at[s.difficulty];
/** Seconds between a league's warning to a human leader and its march, by difficulty (Squire never forms one). */
export const WARN_LEAD = [0, 120, 60];
export const LEAGUE_TRUCE = 180;
/** When a court arming against the human may actually march: the warning's lead time, and no sooner than three minutes after
 *  another court declared on the human (declareWar spaces declarations on the human realm that way). */
export function marchAt(s: State, o: Kingdom): number {
  const w = o.ai.wary; if (!w) return Infinity; if (o.ai.pushAsk === w.k && o.ai.pushWhen !== undefined) return o.ai.pushWhen; /* its host's countdown already runs: the league keeps it */
  let t = w.at + WARN_LEAD[s.difficulty];
  if (w.k === 0) for (const x of s.kingdoms) if (x.id !== 0 && x.id !== o.id && s.war[x.id][0] && s.time - s.warSince[x.id][0] < 180) t = Math.max(t, s.warSince[x.id][0] + 180);
  return t;
}
const CONTAINS = [false, true, true];

export const met = (s: State, id: number) => (s.met ?? []).includes(id);
/** The realm leading the race, if it is far enough along for the others to unite against it. */
export function leader(s: State): Kingdom | null {
  let best: Kingdom | null = null, bv = containAt(s) - 1e-9;
  for (const k of s.kingdoms) if (k.alive) { const v = threat(s, k); if (v > bv) { bv = v; best = k; } }
  return best;
}
/** '' if ruler k would join a league against `o`; otherwise why not. */
export function leagueWhy(s: State, k: Kingdom, o: Kingdom): string {
  if (!CONTAINS[s.difficulty]) return 'On Squire, the courts do not unite against a leader';
  if (k.vassalOf === o.id) return `Sworn to ${o.human ? 'you' : o.name}`;
  if (s.war[k.id][o.id]) return `Already at war with ${o.human ? 'you' : o.name}`;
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
  const when = projectOf(s, me) === 'Flowering' ? 'your Flowering is 20% done' : 'your cathedral reaches stage 3';
  return th >= SOUR_AT ? `relations ${Math.round(r)}, cooling ~${Math.round(rate)}/min: about ${left} min left; gifts in Realm buy time` : `relations ${Math.round(r)}; they cool ~${Math.round(rate)}/min once ${when}, about ${left} min of goodwill`;
}
const JOIN: Record<string, string> = { warlord: 'sees a chance to cut you down', merchant: 'fears for its trade if you win', expansionist: 'will not let you outgrow the valley' };
export function joinWhy(k: Kingdom, o: Kingdom) { const r = k.ai.wed && o.human ? 'the marriage has soured' : ''; return r || JOIN[k.personality] || 'fears you'; }
/** Rivals and whether each would join a league against the human leader. */
export function leagueAgainstMe(s: State) {
  const me = s.kingdoms[0]; return s.kingdoms.filter(o => o.id !== 0 && o.alive).map(o => { const why = leagueWhy(s, o, me); return { k: o, joins: !why, why: why || joinWhy(o, me) }; });
}
function leagueTrigger(s: State, road: 'cathedral' | 'learning') {
  const at = containAt(s);
  if (road === 'learning') return at <= 0.5 ? 'you start The Flowering' : `The Flowering reaches ${Math.round((at - 0.5) * 200)}%`;
  const stages = at * CATHEDRAL_STAGES;
  return Number.isInteger(stages) ? `you finish cathedral stage ${stages}` : `your cathedral reaches ${Math.round(at * 100)}%`;
}
/** One line for the human: who would turn on them, and why, before or while they lead; '' when it does not apply. */
export function leagueForecast(s: State): string {
  const me = s.kingdoms[0]; if (!me.alive || !CONTAINS[s.difficulty]) return '';
  const wary = s.kingdoms.filter(o => o.alive && o.ai.wary && o.ai.wary.k === 0);
  if (wary.length) {
    const at = Math.min(...wary.map(o => marchAt(s, o)));
    const open = wary.filter(o=>!racing(s,o));
    const advice = !open.length ? 'No court will negotiate. Rally your defenders.' :
      open.length < wary.length ? `Only ${names(open)} will accept payment.` : 'You can still pay them to stand down.';
    return `${names(wary)} ${wary.length > 1 ? 'march' : 'marches'} on you in ${fmtTime(Math.max(0, at - s.time))} to stop your ${projectOf(s, me)}. ${advice}`;
  }
  const th = threat(s, me); const c = s.buildings.find(b => b.owner === 0 && b.type === 'cathedral');
  const near = th < containAt(s) && (has(me, 'printing_press') || me.researching === 'printing_press' || (!!c && c.stage >= 1));
  const lead = leader(s);
  if (!near && !(th >= containAt(s) && lead && lead.id === 0)) return '';
  const list = leagueAgainstMe(s), join = list.filter(x => x.joins).map(x => x.k), stay = list.filter(x => !x.joins);
  if (!join.length && stay.every(x => s.war[x.k.id][0])) return ''; // everyone is at war with you already: nothing to forecast
  const what = leagueTrigger(s, c && c.stage >= 1 ? 'cathedral' : 'learning');
  const j = join.length ? `${names(join)} will turn on you (${join.map(o => joinWhy(o, me)).join('; ')})` : stay.some(x => !s.war[x.k.id][0] && (x.k.ai.wed || s.pact[x.k.id][0])) ? 'no court will turn on you yet' : 'no court will turn on you';
  const head = th >= containAt(s) ? `You lead the race: ${j}.` : `Once you lead the race (${what}), ${j}.`;
  const st = stay.length ? ` ${stay.map(x => `${x.k.name}: ${x.why.toLowerCase()}.`).join(' ')}` : '';
  return `${head}${st}`;
}
/** Plainly, for Realm: is a league forming against you, and if not, why not. */
export function leagueStatus(s: State): string {
  const me = s.kingdoms[0]; if (!me.alive) return '';
  if (!CONTAINS[s.difficulty]) return 'No league can form against you: on Squire the courts do not unite against a leader.';
  const wary = s.kingdoms.filter(o => o.alive && o.ai.wary && o.ai.wary.k === 0);
  if (wary.length) { const at = Math.min(...wary.map(o => marchAt(s, o))); return `A league is forming: ${names(wary)} ${wary.length > 1 ? 'march' : 'marches'} in ${fmtTime(Math.max(0, at - s.time))}.`; }
  const th = threat(s, me), L = leader(s);
  if (th < containAt(s)) return `No league is forming against you. If you lead, courts unite once ${leagueTrigger(s, 'cathedral')} or ${leagueTrigger(s, 'learning')}.`;
  if (L && L.id !== 0) return `No league is forming against you: ${L.name} is nearer victory (its ${projectText(s, L)} against your ${projectText(s, me)}), so the courts move against it first.`;
  if (s.time < 360) return 'No league is forming against you: it is too early in the reign.';
  const list = leagueAgainstMe(s), join = list.filter(x => x.joins).map(x => x.k);
  if (!join.length) return `No league is forming against you: ${list.map(x => `${x.k.name}: ${x.why.charAt(0).toLowerCase() + x.why.slice(1)}`).join('; ')}.`;
  return `A league is about to form: ${names(join)} will give notice within seconds.`;
}
export const names = (ks: Kingdom[]) => ks.length <= 1 ? (ks[0]?.name ?? '') : ks.slice(0, -1).map(k => k.name).join(', ') + ' and ' + ks[ks.length - 1].name;

// ---------- how soon could a realm win? ----------
export { WAR_DRAG, warSlowed } from './sim';
export interface Eta { road: 'conquest' | 'cathedral' | 'learning'; secs: number; txt: string; real: boolean; lo: number; hi: number; stalled?: boolean }
/** Raw estimate of seconds to victory on each road from the realm's progress and income right now (it jumps with every
 *  delivery and payday: use etas(), which smooths it). real: far enough along to be a threat. */
// estimates are asked for many times a tick (the race, the AI's planners, the ETA tracker): worked out once per realm per tick
const etaMemo = new WeakMap<State, { tick: number; m: Map<number, Omit<Eta, 'lo' | 'hi'>[]> }>();
function rawEtas(s: State, k: Kingdom): Omit<Eta, 'lo' | 'hi'>[] { let e = etaMemo.get(s); if (!e || e.tick !== s.tick) { e = { tick: s.tick, m: new Map() }; etaMemo.set(s, e); } let v = e.m.get(k.id); if (!v) { v = rawEtasNow(s, k); e.m.set(k.id, v); } return v; }
function rawEtasNow(s: State, k: Kingdom): Omit<Eta, 'lo' | 'hi'>[] {
  const out: Omit<Eta, 'lo' | 'hi'>[] = [];
  const c = s.buildings.find(b => b.owner === k.id && b.type === 'cathedral');
  // the cathedral's own estimate (economy code): stage time, or the bill less the stores over the income, whichever is longer
  if (c) { const last = c.stage >= CATHEDRAL_STAGES - 1 && c.stage < CATHEDRAL_STAGES ? `, could finish within ${Math.max(1, Math.ceil((1 - Math.max(0, c.prog)) * stageSecs(s, k) / 60))} min if funded` : '';
    const ce = cathedralEta(s, k), stuck = !(ce < 5400); // an income that cannot pay for the stages left: say stalled, never a four-figure clock
    out.push({ road: 'cathedral', secs: Math.min(5400, ce), stalled: stuck, txt: `cathedral stage ${c.stage} of ${CATHEDRAL_STAGES}, ${stuck ? `stalled: ${cathedralStatus(s, k, c)}` : cathedralStatus(s, k, c)}${stuck ? '' : last}`, real: c.stage >= 1 }); }
  const lp = learningPath(s, k), rate = Math.max(0.01, researchRate(s, k, k.era >= 3 ? 'the_flowering' : k.researching));
  const fl = flowering(k), act = pendingWork(k);
  const ls = (lp.total - lp.done) / rate;
  out.push({ road: 'learning', secs: Math.min(5400, ls), stalled: fl && !(ls < 5400), txt: fl ? `The Flowering ${Math.floor(flowerFrac(s, k) * 100)}%, ${act >= 0 ? `waiting to open act ${act + 2}` : `act ${actNow(s, k)} of 4`}` : `${ERA_NAMES[k.era]}, ${Math.round(lp.done / lp.total * 100)}% of the learning`, real: fl });
  const rivals = s.kingdoms.filter(o => o.alive && o.id !== k.id).length, taken = k.stats.keeps ?? 0, cq = conquestSecs(s, k);
  out.push({ road: 'conquest', secs: cq.secs, stalled: cq.stalled, txt: `${taken} ${taken === 1 ? 'keep' : 'keeps'} taken, ${rivals} left${cq.stalled ? `, stalled: ${cq.why}` : ''}`, real: taken > 0 && rivals > 0 });
  return out;
}
/** How long the realm's siege train would take to break every keep left, weakest first: marching at trebuchet pace, then the
 *  keep's and its towers' hit points over what the army does to stone (trebuchets in full, other troops a quarter). Stalled when
 *  there is no trebuchet, or the defenders (with the levies a keep calls up) outmatch the army. */
export function conquestSecs(s: State, k: Kingdom): { secs: number; stalled: boolean; why: string } {
  const army = companiesOf(s, k.id), engines = army.filter(c => c.type === 'siege').length; const foes = s.kingdoms.filter(o => o.alive && o.id !== k.id && o.vassalOf !== k.id).sort((a, b) => strength(s, a.id) - strength(s, b.id));
  if (!foes.length) return { secs: 0, stalled: false, why: '' };
  if (!engines) return { secs: 5400, stalled: true, why: 'no trebuchets' };
  let dps = 0; for (const c of army) dps += U[c.type].bld * (c.type === 'siege' ? (k.era >= 3 ? 1.25 : 1) : FORT_MUL) * (0.5 + 0.5 * c.hp / c.maxHp);
  // a keep it may not march on yet: a truce (tribute paid, peace made) holds to its end; a trade pact, or a marriage with
  // the human in good standing, holds until broken. The open keeps come first, the truce-bound ones when their truce ends.
  const bound = (o: Kingdom): number => s.pact[k.id][o.id] || (o.human && k.ai.wed && s.rel[k.id][o.id] >= 0) || (k.human && o.ai.wed && s.rel[o.id][k.id] >= 0) ? Infinity : s.time < s.truce[k.id][o.id] ? s.truce[k.id][o.id] : 0;
  const order = foes.map(o => ({ o, until: bound(o) })).sort((a, b) => a.until - b.until);
  const tied = order.find(x => x.until === Infinity); if (tied) return { secs: 5400, stalled: true, why: `bound by ${s.pact[k.id][tied.o.id] ? 'a trade pact' : 'marriage'} with ${tied.o.human ? 'you' : tied.o.name}` };
  let t = 0, power = strength(s, k.id), x = k.hx, y = k.hy;
  for (const { o, until } of order) { const keep = s.buildings.find(b => b.id === o.keepId); if (!keep) continue;
    if (until) t = Math.max(t, until - s.time); // it may not march before the truce runs out
    const towers = s.buildings.filter(b => b.owner === o.id && b.type === 'tower' && Math.hypot(b.x - keep.x, b.y - keep.y) < 4.5).reduce((a, b) => a + b.hp, 0);
    const def = strength(s, o.id) + 16; if (power < def * 0.9) return { secs: 5400, stalled: true, why: `${o.human ? 'your' : o.name + '\'s'} defenders outmatch its army` };
    t += Math.hypot(keep.x - x, keep.y - y) / U.siege.speed + (keep.hp + towers * 0.5) / Math.max(1, dps) + 90; power -= def * 0.5; x = keep.x; y = keep.y; }
  // every keep left is behind a truce: say so rather than show a clock
  if (order.every(x => x.until > 0)) { const first = order[0]; return { secs: Math.min(5400, t), stalled: true, why: `bound by truce with ${first.o.human ? 'you' : first.o.name} until ${fmtTime(first.until)}` }; }
  return { secs: Math.min(5400, t), stalled: false, why: '' };
}
/** Once a second (from the site hook): a moving average of each estimate that counts down with the clock, and its typical
 *  error, kept in state.eta so a reload shows the same thing. A setback (a razed stage, a stalled study) resets it. */
export function trackEtas(s: State) {
  for (const k of s.kingdoms) if (k.alive) { const b = (k.best ??= { stage: 0, learn: 0, flower: 0 }); const c = s.buildings.find(x => x.owner === k.id && x.type === 'cathedral');
    if (c) b.stage = Math.max(b.stage, c.stage); const lp = learningPath(s, k); b.learn = Math.max(b.learn, lp.done / lp.total); if (flowering(k)) b.flower = Math.max(b.flower, flowerFrac(s, k)); }
  const m = (s.eta ??= {}); const A = 1 / 40;
  for (const k of s.kingdoms) { if (!k.alive) continue; for (const e of rawEtas(s, k)) { const key = k.id + ':' + e.road, v = m[key];
    if (!v) { m[key] = [e.secs, Math.min(120, e.secs * 0.15)]; continue; }
    const pred = Math.max(0, v[0] - 1), err = e.secs - pred;
    if (err > Math.max(240, pred) || (pred >= 5000 && e.secs < 5000)) { m[key] = [e.secs, Math.min(120, e.secs * 0.15)]; continue; } // a setback, or a stall broken
    v[0] = Math.max(0, pred + A * err); v[1] = v[1] + A * (Math.abs(err) - v[1]); } }
}
/** Estimated seconds to victory on each road, smoothed, with a range (lo-hi) that reflects how much the estimate has wobbled. */
export function etas(s: State, k: Kingdom): Eta[] {
  return rawEtas(s, k).map(e => { const v = s.eta?.[k.id + ':' + e.road]; // Do not let an older rate hide the last few ticks or a newly paid setback.
    const imminent = e.real && e.road === 'learning' && (e.secs < 60 || (v && v[0] < 60));
    const secs = !v || imminent ? e.secs : v[0], spread = Math.max(30, (v ? v[1] : e.secs * 0.15) * 1.5);
    return { ...e, secs, lo: Math.max(0, secs - spread), hi: secs + spread }; }).sort((a, b) => a.secs - b.secs);
}
/** Show seconds in the last minute. Longer forecasts can vary with the next delivery. */
export function etaRange(e: { secs: number; lo: number; hi: number; stalled?: boolean }) {
  if (e.stalled) return 'stalled';
  if (e.secs < 60) return `~${Math.max(1, Math.ceil(e.secs - 1e-6))}s`;
  if (e.secs >= 5400) return '90+ min'; const lo = Math.max(1, Math.floor(e.lo / 60)), hi = Math.max(lo, Math.ceil(e.hi / 60));
  return hi - lo <= 1 ? (e.secs < 90 ? '~1 min' : `~${Math.round(e.secs / 60)} min`) : `${lo}-${hi} min`;
}
export const fastest = (s: State, k: Kingdom) => etas(s, k)[0];
export const mins = (secs: number) => secs >= 5400 ? 'over 90 min' : secs < 60 ? `about ${Math.max(1, Math.ceil(secs - 1e-6))}s` : secs < 90 ? 'about a minute' : `about ${Math.round(secs / 60)} min`;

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
  if (s.time < s.truce[o.id][0] && !s.war[o.id][0]) out.push(o.vassalOf === 0 ? 'Sworn to you' : `Truce for ${fmtTime(s.truce[o.id][0] - s.time)}`);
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
  if (o.ai.wary && o.ai.wary.k === 0) return `Wary of your ${projectOf(s, s.kingdoms[0])}: marches in ${fmtTime(Math.max(0, marchAt(s, o) - s.time))}${racing(s,o)?'. They refuse payment.':' unless paid'}`;
  const army = companiesOf(s, o.id);
  if (s.war[o.id][0]) {
    // A host can march towards the border before it sights a target. Orders
    // to a muster point carry no enemy ID, so check the departing roster.
    const wave = o.ai.waveGo;
    const forming = o.ai.muster?.k === 0 && !o.ai.muster.go;
    const orders = army.filter(c =>
      c.order.k === 0 && ['amove', 'raid', 'assault'].includes(c.order.kind) ||
      forming && c.order.kind === 'amove' && c.order.k === -1 && wave?.k === 0 && wave.ids?.includes(c.id));
    const count = `${orders.length} ${orders.length === 1 ? 'company' : 'companies'}`;
    if (orders.some(c => c.order.kind === 'assault')) return `Storming your keep with ${count}`;
    if (orders.some(c => c.order.kind === 'amove')) return `Marching on your lands with ${count}`;
    if (orders.length) return `Raiding your lands with ${count}`;
    if (forming) return 'Massing troops to storm your keep';
    return 'At war with you, gathering strength';
  }
  const foe = s.kingdoms.find(x => x.alive && x.id !== 0 && s.war[o.id][x.id]); if (foe) return `At war with ${foe.name}${warSlowed(s, o) && o.researching ? '; its studies falter' : ''}`;
  if (o.ai.wary) { const t = s.kingdoms[o.ai.wary.k]; return `Wary of ${t.name}'s ${projectOf(s, t)}`; }
  if (!met(s, o.id)) return 'Unknown: you have not met them';
  const c = s.buildings.find(b => b.owner === o.id && b.type === 'cathedral');
  if (o.ai.aim === 'conquest' || (o.personality === 'warlord' && o.ai.aim !== 'cathedral' && o.ai.aim !== 'learning')) return army.length >= 3 ? `Massing troops (${army.length} companies)` : 'Training troops';
  if (o.ai.aim === 'cathedral') return c ? `Raising a cathedral: stage ${c.stage} of ${CATHEDRAL_STAGES}` : o.era >= 2 ? 'Saving stone for a cathedral' : 'Cutting stone, saving for a cathedral';
  if (flowering(o)) return `Working on The Flowering (${Math.floor(flowerFrac(s, o) * 100)}%)`;
  return o.era >= 2 ? 'Filling universities, studying hard' : 'Building cloisters, studying hard';
}
export const armyCmp = (s: State, o: Kingdom) => { const mine = strength(s, 0), th = strength(s, o.id); return th > mine * 1.3 + 3 ? 'Their army is stronger than yours.' : th < mine * 0.75 ? 'Their army is weaker than yours.' : 'Your armies are evenly matched.'; };
