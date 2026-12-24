// The Royal Annals: what carries over from reign to reign. Its own storage key, read defensively,
// cleared with everything else by "delete all save data" (every hc_ key). Unlocks are looks only.
import { prestige, fmtTime, type State } from './sim/sim';
import { remembered } from './sim/honors';
import { DECREES } from './sim/data';
import { HOUSES, CHAPTERS } from './sim/dominion';
import { SAGA_ACTS } from './sim/saga-story';
import { dayKey, shiftDay, weekKey, dailyRealm, weeklyDecree } from './daily';

export const ANNALS_KEY = 'hc_annals_v1';
type Fact = string;
export const DEEDS: { id: string; name: string; text: string; fact: Fact; goal: number }[] = [
  ['crown', 'First crown', 'Win a reign.', 'wins', 1],
  ['sword', 'By the Sword', 'Win by taking every rival keep.', 'road_conquest', 1],
  ['spire', 'By the Spire', 'Win by finishing the Great Cathedral.', 'road_cathedral', 1],
  ['book', 'By the Book', 'Win by The Flowering.', 'road_learning', 1],
  ['vale', 'Heart of the Vale', 'Win as Rowan Vale.', 'house_vale', 1],
  ['anvil', 'Iron will', 'Win as Ironfell.', 'house_anvil', 1],
  ['haven', 'Harbour master', 'Win as Greyhaven.', 'house_haven', 1],
  ['archive', 'Keeper of pages', 'Win as Larkmere.', 'house_archive', 1],
  ['squire', 'Spurs earned', 'Win against Squire rivals.', 'diff_0', 1],
  ['knight', 'Knight of the realm', 'Win against Knight rivals.', 'diff_1', 1],
  ['king', 'Kingslayer', 'Win against King rivals.', 'diff_2', 1],
  ['three', 'Three crowns', 'Win one map by all three roads.', 'mapRoads', 3],
  ['unbroken', 'Unbroken', 'Win without losing a building.', 'unbroken', 1],
  ['peace', 'Peacemaker', 'Win without ever being at war.', 'peace', 1],
  ['swift', 'Swift reign', 'Win in under 25 minutes.', 'swift', 1],
  ['saga', 'The sealed register', 'Finish a reign with the saga told to its end.', 'saga', 1],
  ['chronicle', 'Three realms', 'Win a third chapter of the campaign.', 'campaign', 1],
  ['admiral', 'Admiral', 'Win with two or more ships afloat.', 'naval', 1],
  ['keeps', 'Keep breaker', 'Take three rival keeps, over any number of reigns.', 'keeps', 3],
  ['trade', 'Merchant prince', 'Make 10 trades in one reign.', 'trades', 10],
  ['champion', 'Champion', 'Strike down an enemy general.', 'felled', 1],
  ['grand', 'Lord of the wide land', 'Win on a Grand map.', 'grand', 1],
  ['daily', 'Faithful', 'Score the Daily Realm three days running.', 'streak', 3],
  ['decree', 'Law-abiding', 'Win under a weekly decree.', 'decree', 1],
].map(([id, name, text, fact, goal]) => ({ id, name, text, fact, goal }) as { id: string; name: string; text: string; fact: string; goal: number });
export const TITLES: [number, string][] = [[0, 'Reeve'], [6, 'Baron'], [16, 'Earl'], [32, 'Duke'], [52, 'Prince'], [76, 'High King']];
export const BANNERS: { id: string; name: string; color: string; renown: number }[] = [
  { id: 'blue', name: 'Royal blue', color: '#3b6fd6', renown: 0 }, { id: 'sky', name: 'Summer sky', color: '#2f9fd0', renown: 6 },
  { id: 'ivory', name: 'Ivory', color: '#e6dcc0', renown: 16 }, { id: 'midnight', name: 'Midnight', color: '#27408f', renown: 32 },
  { id: 'slate', name: 'Slate', color: '#6b7385', renown: 52 }, { id: 'sable', name: 'Sable', color: '#2b2b33', renown: 76 },
];
export const DEED_RENOWN = 2;

type Score = { score: number; won: boolean; road: string; time: number };
type Day = { started?: true; first?: Score; best: number };
export type Summary = { id: string; deeds: string[]; renown: number; daily?: string };
export type Annals = { v: 1; renown: number; deeds: Record<string, string>; facts: Record<string, number>; maps: Record<string, string[]>;
  seen: Summary[]; daily: Record<string, Day>; weekly: Record<string, { best: number; won: boolean }>; banner: string };

const empty = (): Annals => ({ v: 1, renown: 0, deeds: {}, facts: {}, maps: {}, seen: [], daily: {}, weekly: {}, banner: 'blue' });
const record = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown): v is number => Number.isFinite(v) && (v as number) >= 0 && (v as number) <= Number.MAX_SAFE_INTEGER;
const DATE = /^\d{4}-\d\d-\d\d$/;
const own = <T>(o: unknown, ok: (key: string, v: any) => boolean) => Object.fromEntries(Object.entries(record(o) ? o : {}).filter(([k, v]) => k !== '__proto__' && ok(k, v))) as Record<string, T>;
const score = (v: any): v is Score => record(v) && count(v.score) && typeof v.won === 'boolean' && typeof v.road === 'string' && count(v.time);
/** Whatever is damaged is dropped; the rest is kept. */
export function annals(): Annals {
  const a = empty();
  try {
    const j = JSON.parse(localStorage.getItem(ANNALS_KEY) || 'null');
    if (!record(j) || j.v !== 1) return a;
    if (count(j.renown)) a.renown = j.renown;
    a.deeds = own(j.deeds, (k, v) => DEEDS.some(d => d.id === k) && typeof v === 'string' && DATE.test(v));
    a.facts = own(j.facts, (_k, v) => count(v));
    a.maps = own(j.maps, (_k, v) => Array.isArray(v) && v.every(r => typeof r === 'string'));
    a.daily = own<Day>(j.daily, (k, v) => DATE.test(k) && record(v) && count(v.best) && (v.first === undefined || score(v.first)));
    a.weekly = own(j.weekly, (k, v) => DATE.test(k) && record(v) && count(v.best) && typeof v.won === 'boolean');
    if (Array.isArray(j.seen)) a.seen = j.seen.filter((v: any) => record(v) && typeof v.id === 'string' && count(v.renown) && Array.isArray(v.deeds) && v.deeds.every((d: unknown) => typeof d === 'string'));
    if (BANNERS.some(b => b.id === j.banner && b.renown <= a.renown)) a.banner = j.banner;
  } catch { /* damaged or unavailable: start fresh */ }
  return a;
}
function write(a: Annals) {
  // Keep the file small: the latest 60 days, 30 weeks and 200 maps.
  const tail = <T>(o: Record<string, T>, n: number, sort = false) => Object.fromEntries((sort ? Object.entries(o).sort() : Object.entries(o)).slice(-n));
  try { localStorage.setItem(ANNALS_KEY, JSON.stringify({ ...a, daily: tail(a.daily, 60, true), weekly: tail(a.weekly, 30, true), maps: tail(a.maps, 200), seen: a.seen.slice(-20) })); return true; }
  catch { return false; }
}
export const titleFor = (renown: number) => TITLES.filter(t => renown >= t[0]).slice(-1)[0][1];
export const bannerColor = () => BANNERS.find(b => b.id === annals().banner)!.color;
export function setBanner(id: string) { const a = annals(); if (BANNERS.some(b => b.id === id && b.renown <= a.renown)) { a.banner = id; write(a); } }
export const have = (a: Annals, d: typeof DEEDS[number]) => Math.min(d.goal, a.facts[d.fact] ?? 0);
/** The unearned deed closest to done (first in the list when tied). */
export const nextDeed = (a: Annals) => DEEDS.filter(d => !a.deeds[d.id]).sort((x, y) => have(a, y) / y.goal - have(a, x) / x.goal)[0];

/** Days in a row, ending today or yesterday, whose Daily Realm was scored. */
export function streak(a: Annals, today = dayKey()) {
  let day = a.daily[today]?.first ? today : shiftDay(today, -1), n = 0;
  while (a.daily[day]?.first) { n++; day = shiftDay(day, -1); }
  return n;
}
export const dailyScore = (s: State) => { const o = s.over!; return prestige(s, s.kingdoms[0]) + (o.winner === 0 ? 500 + Math.max(0, Math.floor((s.limit - o.time) / 60)) * 10 : 0); };
/** A first Daily Realm try is spent the moment it begins, so restarting cannot reroll it. */
export function beginContest(s: State) {
  if (!s.daily) return;
  const a = annals(), day = a.daily[s.daily.key] ??= { best: 0 };
  s.daily.first = !day.started; day.started = true; write(a);
}

/** Enter a finished reign once. Returns what it earned. */
export function chronicleReign(s: State): Summary | undefined {
  const o = s.over; if (!o || s.multiplayer) return;
  const id = `${s.seed}:${s.size}:${s.difficulty}:${o.time.toFixed(1)}:${o.type}:${o.winner}`;
  const a = annals(), old = a.seen.find(v => v.id === id);
  if (old) return old;
  const k = s.kingdoms[0], won = o.winner === 0, f = a.facts;
  const add = (fact: string, n = 1) => { f[fact] = (f[fact] ?? 0) + n; };
  const top = (fact: string, n: number) => { f[fact] = Math.max(f[fact] ?? 0, n); };
  const summary: Summary = { id, deeds: [], renown: won ? s.difficulty + 1 : 0 };
  add('reigns'); add('seconds', Math.round(o.time)); add('kills', k.stats.kills); add('losses', k.stats.losses); add('built', k.stats.built); add('razed', k.stats.razed);
  add('keeps', k.stats.keeps ?? 0); add('felled', k.stats.felled ?? 0); top('trades', k.stats.trades ?? 0); top('best', prestige(s, k));
  if (s.saga?.choices.length === SAGA_ACTS) add('saga');
  if (won) {
    add('wins'); add('road_' + o.type); add('house_' + (s.dominion?.house ?? 'vale')); add('diff_' + s.difficulty);
    if (o.type !== 'prestige') {
      const map = `${s.seed}|${s.size}|${s.layout ?? 'classic'}`, roads = a.maps[map] ??= [];
      if (!roads.includes(o.type)) roads.push(o.type);
      top('mapRoads', roads.length);
    }
    if (!k.stats.lost) add('unbroken');
    if (!s.warSince[0].some(v => v)) add('peace');
    if (o.time < 25 * 60) add('swift');
    if (!f.fastest || o.time < f.fastest) f.fastest = o.time;
    const chapter = s.dominion?.chapter; if (chapter && !CHAPTERS[chapter].next.length) add('campaign');
    if ((s.ships ?? []).filter(v => v.owner === 0 && v.hp > 0).length >= 2) add('naval');
    if (s.size === 'grand') add('grand');
    if (s.decree) add('decree');
  }
  if (s.daily) {
    const day = a.daily[s.daily.key] ??= { best: 0 }, points = dailyScore(s);
    day.best = Math.max(day.best, points); day.started = true;
    if (s.daily.first && !day.first) { day.first = { score: points, won, road: o.type, time: o.time }; summary.daily = s.daily.key; }
    top('streak', streak(a, s.daily.key));
  }
  if (s.decree) {
    const week = weekKey(), w = a.weekly[week] ??= { best: 0, won: false };
    w.best = Math.max(w.best, dailyScore(s)); w.won ||= won;
  }
  for (const d of DEEDS) if (!a.deeds[d.id] && (f[d.fact] ?? 0) >= d.goal) { a.deeds[d.id] = dayKey(); summary.deeds.push(d.id); summary.renown += DEED_RENOWN; }
  a.renown += summary.renown;
  a.seen.push(summary);
  write(a);
  return summary;
}

// ---------- pages ----------
const bar = (n: number, of: number) => `<div class="bar y"><u style="width:${Math.round(100 * n / of)}%"></u></div>`;
function nextHtml(a: Annals) {
  const d = nextDeed(a);
  return d ? `<div class="deed next"><b>Next deed · ${d.name}</b><span>${d.text} ${have(a, d)}/${d.goal}</span>${bar(have(a, d), d.goal)}</div>` : '<p>Every deed is written. The chroniclers bow.</p>';
}
function rankLine(a: Annals) {
  const up = TITLES.find(t => t[0] > a.renown);
  return `<b>${titleFor(a.renown)}</b> · ${a.renown} renown${up ? ` · ${up[0] - a.renown} more to ${up[1]}` : ''}`;
}
/** For the end of a reign: what it added to the Annals. */
export function annalsEndHtml(s: State) {
  const sum = chronicleReign(s); if (!sum) return '';
  const a = annals(), before = titleFor(a.renown - sum.renown);
  const deeds = sum.deeds.map(id => DEEDS.find(d => d.id === id)!).filter(Boolean);
  return `<section class="annals-end" id="annals-end"><label class="f">The Royal Annals</label>
    <p>+${sum.renown} renown. ${rankLine(a)}${before !== titleFor(a.renown) ? '. <b>A new title, and a new banner in the Annals.</b>' : ''}</p>
    ${remembered(s).map(e=>`<div class="deed done"><b>${fmtTime(e.t)} · Remembered in this reign</b><span>${e.text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</span></div>`).join('')}
    ${deeds.map(d => `<div class="deed done"><b>✓ Deed earned · ${d.name}</b><span>${d.text}</span></div>`).join('')}
    ${nextHtml(a)}${s.daily ? dailyResult(a, s.daily.key) : ''}</section>`;
}
const page = (title: string, sub: string, body: string) => `<div class="mbar"><button class="btn sm skipb" data-s="title">Back to title</button></div>
  <h1>${title}<small>${sub}</small></h1><div class="panel parch annals">${body}</div>`;
export function annalsHtml() {
  const a = annals(), f = a.facts, n = (k: string) => f[k] ?? 0, hours = n('seconds') / 3600;
  const kv = (label: string, v: string | number) => `<div class="kv"><span>${label}</span><b>${v}</b></div>`;
  return page('Royal Annals', `${Object.keys(a.deeds).length} of ${DEEDS.length} deeds`, `<p>${rankLine(a)}</p>${nextHtml(a)}
    <label class="f">Banner colour</label><div class="banners">${BANNERS.map(b => `<button class="btn" data-s="banner:${b.id}" aria-pressed="${a.banner === b.id}" ${b.renown > a.renown ? 'disabled' : ''}><i style="background:${b.color}"></i>${b.name}<small>${b.renown > a.renown ? `${b.renown} renown` : a.banner === b.id ? 'Flying' : 'Tap to fly'}</small></button>`).join('')}</div>
    <label class="f">Lifetime</label>${kv('Reigns finished', n('reigns'))}${kv('Victories', n('wins'))}${kv('Time on the throne', hours >= 1 ? hours.toFixed(1) + ' hours' : Math.round(n('seconds') / 60) + (Math.round(n('seconds') / 60) === 1 ? ' minute' : ' minutes'))}
    ${kv('Fastest victory', f.fastest ? fmtTime(f.fastest) : 'None yet')}${kv('Best prestige', n('best'))}${kv('Buildings raised', n('built'))}${kv('Companies slain / lost', `${n('kills')} / ${n('losses')}`)}${kv('Keeps taken', n('keeps'))}
    <label class="f">Deeds · ${DEED_RENOWN} renown each. A victory adds 1, 2 or 3 by rivals.</label><div class="deeds">${DEEDS.map(d => a.deeds[d.id]
    ? `<div class="deed done"><b>✓ ${d.name}</b><span>${d.text}</span></div>` : `<div class="deed"><b>${d.name}</b><span>${d.text} ${have(a, d)}/${d.goal}</span></div>`).join('')}</div>`);
}
const ROAD = { conquest: 'the Sword', cathedral: 'the Spire', learning: 'the Book', prestige: 'prestige' } as Record<string, string>;
/** A line to share: the day and the score, nothing about the player. */
export function shareLine(a: Annals, key: string) {
  const r = a.daily[key]?.first; if (!r) return '';
  return `Hearth & Crown · Daily Realm ${key} · ${r.won ? 'Won by ' : 'Lost to '}${ROAD[r.road] ?? r.road} in ${fmtTime(r.time)} · ${r.score} points · Streak ${streak(a, key)}`;
}
function dailyResult(a: Annals, key: string) {
  const d = a.daily[key], line = shareLine(a, key);
  if (!d) return '';
  return `<div class="deed daily-result"><b>${d.first ? `Scored first try · ${d.first.score} points` : d.started ? 'First try not finished, so no score today' : 'Not tried yet'}</b>
    <span>Best today ${d.best} · Streak ${streak(a, key)} ${streak(a, key) === 1 ? 'day' : 'days'}</span></div>
    ${line ? `<p class="share-line" id="share-line">${line.replace('&', '&amp;')}</p><button class="btn" data-s="share-daily:${key}" id="share-daily">Copy the share line</button>` : ''}`;
}
const houseName = (h?: string) => HOUSES[(h ?? 'vale') as keyof typeof HOUSES].name;
const sizeName = (s: string) => s[0].toUpperCase() + s.slice(1);
export function dailyHtml(day = dayKey()) {
  const a = annals(), d = dailyRealm(day), w = weeklyDecree(day), week = a.weekly[w.week];
  const about = (o: typeof d) => `${houseName(o.house)} · ${sizeName(o.size)} map · ${o.layout === 'straits' ? 'Straits' : 'Valley'} · Knight rivals · 50 min`;
  return page('Daily Realm', 'The same realm for everyone today', `
    <label class="f">Today · ${day}</label><p><b>${about(d)}</b></p><p>Your first try is the one that counts. Points: your prestige, plus 500 for a victory and 10 for each minute left.</p>
    ${a.daily[day] ? dailyResult(a, day) : `<p>Streak ${streak(a, day)} ${streak(a, day) === 1 ? 'day' : 'days'}.</p>`}
    <button class="btn go" data-s="contest:daily" id="play-daily">${a.daily[day]?.started ? 'Play again for practice' : 'Play today\'s realm'}<small>${a.daily[day]?.started ? 'Not scored' : 'Scored'}</small></button>
    <label class="f">This week's decree</label><div class="deed decree"><b>${DECREES[w.decree].name}</b><span>${DECREES[w.decree].rule}</span></div>
    <p>${about(w.setup)}${week ? ` · Best ${week.best} points${week.won ? ' · Won' : ''}` : ''}</p>
    <button class="btn go" data-s="contest:decree" id="play-decree">Play under the ${DECREES[w.decree].name}<small>Any number of tries</small></button>`);
}
/** The buttons under the title's main buttons. */
export function titleExtra(): string {
  const a = annals(), days = streak(a);
  return `<div class="play-modes"><button class="btn" data-s="daily" id="title-daily">Daily realm<small>${days ? `Streak ${days}` : 'New each day'}</small></button>
    <button class="btn" data-s="annals" id="title-annals">Annals<small>${titleFor(a.renown)} · ${Object.keys(a.deeds).length}/${DEEDS.length} deeds</small></button></div>`;
}
