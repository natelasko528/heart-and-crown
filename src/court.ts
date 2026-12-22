import { CHAPTERS, HOUSES, charter, type Charter, validCharter } from './sim/dominion';
import { isNative } from './platform';
import { view } from './world/view';
import { titleExtra } from './annals';
import { SAGA_ACTS } from './sim/saga-story';
import { DECREES, type Decree } from './sim/data';
import { app, img } from './app';
import { ERA_NAMES, PACE, MAP_SIZES, type MapSize } from './sim/data';
import { fmtTime, prestige, type Layout, type State } from './sim/sim';
import { retainResults, RECENT_REIGNS, RECORD_MAPS, bestTimes, type BestTimes, goalTitle, recordTime, roadNames, type Replay } from './challenge';
import { ROAD_ORDER, ROADS, OPENINGS, openingOf, type Opening } from './sim/missions';

const archive = 'hc_reigns_v1';
const limit = RECENT_REIGNS + RECORD_MAPS;
const ranks = ['Squire', 'Knight', 'King'];
const roads = { conquest: 'Conquest', cathedral: 'Great Cathedral', learning: 'The Flowering', prestige: 'Prestige' };
const sizes = Object.keys(MAP_SIZES) as MapSize[];
export type Setup = Charter & { decree?: Decree; layout?:Layout; seed: number; size: MapSize; difficulty: number; pace: keyof typeof PACE; tutorial: boolean };
export type Reign = Setup & { won: boolean; score: number; time: number; road: keyof typeof roads; bestTimes?: BestTimes; opening?: Opening; saga?: string };
export const escapeText = (s: unknown) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function valid(r: Reign) {
  return r && validCharter(r) && (r.layout===undefined || r.layout==='classic' || r.layout==='straits') && (r.decree===undefined || Object.prototype.hasOwnProperty.call(DECREES, r.decree))
    && (r.saga===undefined || typeof r.saga==='string') && Number.isSafeInteger(r.seed) && r.seed > 0 && r.seed <= 999999 && sizes.includes(r.size)
    && Number.isInteger(r.difficulty) && !!ranks[r.difficulty] && typeof r.tutorial === 'boolean'
    && typeof r.pace === 'string' && Object.keys(PACE).includes(r.pace)
    && typeof r.road === 'string' && Object.keys(roads).includes(r.road)
    && typeof r.won === 'boolean' && Number.isSafeInteger(r.score) && r.score >= 0 && r.score < Number.MAX_SAFE_INTEGER
    && Number.isFinite(r.time) && Math.round(r.time * 10) > 0 && Math.round(r.time * 10) <= PACE[r.pace].limit * 10;
}
// The last choices made on the Customize page, kept for "Play now" and the next visit.
const SETUP_KEY = 'hc_setup';
type Saved = Partial<Pick<Setup, 'difficulty' | 'size' | 'pace' | 'layout' | 'house' | 'tutorial'>> & { campaign?: boolean };
const isNew = () => { try { return !localStorage.getItem('hc_tut_done'); } catch { return true; } };
function savedSetup(): Saved {
  try { const v = JSON.parse(localStorage.getItem(SETUP_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
/** Put the remembered choices (or the defaults) into the setup. The map seed is not remembered. */
export function applySetup(o: Setup) {
  const v = savedSetup();
  o.difficulty = Number.isInteger(v.difficulty) && ranks[v.difficulty!] ? v.difficulty! : 1;
  o.size = sizes.includes(v.size!) ? v.size! : 'small';
  o.pace = Object.keys(PACE).includes(v.pace!) ? v.pace! : 'standard';
  o.layout = v.layout === 'straits' ? 'straits' : undefined;
  o.house = typeof v.house === 'string' && Object.prototype.hasOwnProperty.call(HOUSES, v.house) && v.house !== 'vale' ? v.house : undefined;
  o.chapter = v.campaign ? 'oath' : undefined;
  o.tutorial = typeof v.tutorial === 'boolean' ? v.tutorial : isNew(); // a first-timer is guided
}
/** Remember one choice. The tutorial is only kept when the player picked it. */
export function keepChoice(o: Setup, key: keyof Saved) {
  const v = savedSetup() as Record<string, unknown>;
  v[key] = key === 'campaign' ? !!o.chapter : o[key] ?? (key === 'house' ? 'vale' : 'classic');
  try { localStorage.setItem(SETUP_KEY, JSON.stringify(v)); } catch { /* private browsing */ }
}

export function recent(): Reign[] {
  try {
    const list = JSON.parse(localStorage.getItem(archive) || '[]');
    return Array.isArray(list) ? list.filter(valid).slice(0, limit) : [];
  } catch { return []; }
}
export function setupFor(s: State): Setup {
  const pace = (Object.keys(PACE) as (keyof typeof PACE)[]).find(p => PACE[p].limit === s.limit) ?? 'standard';
  return { ...charter(s), ...(s.layout==='straits' ? { layout:s.layout } : {}), seed: s.seed, ...(s.decree ? { decree: s.decree } : {}), size: sizes.find(v => v === s.size) ?? 'small', difficulty: s.difficulty, pace, tutorial: !!s.tutorial };
}
export function resultFor(s: State): Reign {
  const o = s.over!;
  const saga = s.saga?.choices.length === SAGA_ACTS ? s.saga.journal[s.saga.journal.length - 1]?.title : undefined;
  return { ...setupFor(s), ...(saga ? { saga } : {}), opening: openingOf(s), won: o.winner === 0, score: prestige(s, s.kingdoms[0]), time: o.time, road: o.type as Reign['road'] };
}
export function remember(s: State) {
  const record = resultFor(s);
  if (!valid(record)) return false;
  const history=recent();
  const entries=retainResults(record,history);
  try { localStorage.setItem(archive, JSON.stringify(entries)); return true; }
  catch { return false; }
}

export function crownsHtml(source:Reign, history:Reign[]) {
  const times=bestTimes(source,history);
  const count=ROAD_ORDER.filter(road=>times[road]).length;
  const complete=count===ROAD_ORDER.length;
  return `<section class="crowns${complete?' complete':''}" aria-label="Victory records">
    <div><b>${complete?'Three crowns earned':'Crowns won · '+count+'/3'}</b><span>Map #${source.seed}${source.layout==='straits'?' · Straits':''}</span></div>
    <ul>${ROAD_ORDER.map(road=>{
      const time=times[road];
      const content=`<img src="${img(ROADS[road].icon)}" alt=""><b>${roadNames[road]}</b>
        <span>${time?'✓ '+recordTime(time):'Unwon'}</span>`;
      return time ? `<li class="won"><button data-s="crown:${road}" aria-label="Race ${roadNames[road]} before ${recordTime(time)}">${content}</button></li>` :
        `<li class="open"><button data-s="hunt:${road}" aria-label="Win the ${roadNames[road]} crown">${content}</button></li>`;
    }).join('')}</ul>
    <small>${complete ? 'Tap a crown to race that path’s best time.' : 'Choose an unwon crown to play for it.' + (count ? ' Tap a won crown to race your best.' : '')}</small>
  </section>`;
}

// Legacy entries lack an opening. Leave them unlabelled and only render known names.
function openingLine(r: Reign) {
  if (!r.opening || !OPENINGS.includes(r.opening)) return '';
  const name = r.opening === 'hearth' ? 'Hearth' : roadNames[r.opening];
  return `<br>${name} opening`;
}

// A later defeat on the same map folds an old victory into its records; the chapter stays beaten.
export const beaten = (r: Reign) => r.won || !!Object.keys(r.bestTimes ?? {}).length;
function chapterChoices(r:Reign,index:number){
  if(!beaten(r)||!r.chapter||!CHAPTERS[r.chapter].next.length)return '';
  return `<div class="hc-next"><b>Continue your campaign</b>${CHAPTERS[r.chapter].next.map(id=>
    `<button class="btn" data-s="continue-chapter:${index}:${id}"><b>${CHAPTERS[id].name}</b><small>${CHAPTERS[id].story}</small></button>`).join('')}</div>`;
}
export function archiveHtml(history: Reign[]) {
  const list = history.slice(0,RECENT_REIGNS);
  const older = history.slice(RECENT_REIGNS);
  const shelf = older.length ? `<details class="kept-maps"><summary>Earlier records · ${older.length}</summary><div class="list">${older.map((r,i)=>{
    const times=bestTimes(r,[]);
    const crowns=ROAD_ORDER.filter(road=>times[road]).map(road=>roadNames[road]);
    return `<button class="item" data-s="replay:${i+RECENT_REIGNS}">
      <span class="t"><b>Map #${r.seed}${r.layout==='straits'?' · Straits':''} · ${crowns.length}/3 crowns</b>${ranks[r.difficulty]} · ${r.size} · ${PACE[r.pace].name}${r.tutorial?' · Guided':''}<br>${crowns.join(' · ')||'Prestige'}</span>
      <strong>Replay ›</strong></button>${chapterChoices(r,i+RECENT_REIGNS)}`;
  }).join('')}</div></details>` : '';
  const total = list.length, wins = list.filter(r => r.won).length;
  const best = Math.max(0, ...list.map(r => r.score));
  return `<div class="mbar"><button class="btn sm skipb" data-s="history-close">Back to title</button></div>
    <h1>Hall of Reigns<small>Last ${total} on this device · ${wins} ${wins === 1 ? 'victory' : 'victories'} · Best prestige ${best}</small></h1>
    <div class="panel parch">${list.length ? crownsHtml(list[0],list) : ''}${shelf}<div class="list">${list.map((r, i) =>
      `<button class="item" data-s="replay:${i}"><img class="ic" src="${img('diff_' + r.difficulty)}" alt="">
      <span class="t"><b>${r.won ? 'Victory' : 'Defeat'} · ${roads[r.road]}</b>
      ${recordTime(r.time)} · ${r.score} prestige<br>${ranks[r.difficulty]} · ${r.size} · ${PACE[r.pace].name} · #${r.seed}${r.layout==='straits'?' · Straits':''}${openingLine(r)}${r.decree?'<br>'+DECREES[r.decree].name:''}${r.saga?'<br>Saga · '+escapeText(r.saga):''}${r.house?'<br>'+HOUSES[r.house].name:''}${r.chapter?' · '+CHAPTERS[r.chapter].name:''}</span>
      <strong>Replay ›</strong></button>${chapterChoices(r,i)}`).join('')}</div>
    <p>Changing the rules clears the goal. This device keeps the last ${RECENT_REIGNS} reigns and up to ${RECORD_MAPS} earlier winning maps.</p></div>`;
}

function multiplayerButton(id: string) {
  return `<button class="btn" data-s="online" id="${id}">Multiplayer<small>${isNative() ? 'In the web version' : 'Host or join'}</small></button>`;
}

export function titleHtml(sv: State | null, note: string, speed: number, occupied = 0) {
  const k = sv?.kingdoms[0];
  const paused = (sv as (State & { resume?: { paused?: boolean } }) | null)?.resume?.paused;
  const st = app.settings;
  return `<div class="court">
    <div class="insignia" aria-hidden="true"><img src="${img('diff_2')}" alt=""></div>
    <h1>Hearth <span>&amp;</span> Crown<small>Raise a hamlet into a kingdom.</small></h1>
    ${note ? `<div class="panel parch" id="save-note" role="alert"><p style="margin:0">${escapeText(note)}</p></div>` : ''}
    <div class="stack">
      ${sv && k ? `<button class="btn go resume" data-s="continue">Continue your reign<small>#${sv.seed} · ${ERA_NAMES[k.era] ?? 'Realm'} · ${fmtTime(sv.time)} · ${k.techs.length} ${k.techs.length === 1 ? 'study' : 'studies'}${paused ? ' · Paused' : speed > 1 ? ' · ' + speed + '×' : ''}</small></button>` : ''}
      <button class="btn ${sv ? '' : 'go '}play-now" data-s="playnow" id="play-now">Play now<small>${playNowLine()}</small></button>
      <div class="play-modes">
        <button class="btn" data-s="new">Customize<small>New realm</small></button>
        ${multiplayerButton('multiplayer')}
      </div>
      <div id="title-extra">${titleExtra()}</div>
      ${occupied ? `<button class="btn" data-s="realms">Saved realms · ${occupied}</button>` : ''}
      ${recent().length ? '<button class="btn" data-s="history">Hall of Reigns</button>' : ''}
      <div class="row sound-row">
        ${view.failed ? '<button class="grow" disabled title="3D requires WebGL 2">2D view</button>' : '<button class="grow" id="view-toggle" data-s="view" aria-pressed="'+st.three+'">'+(st.three?'3D':'2D')+' view</button>'}
        <button class="grow" data-s="sound" aria-pressed="${st.sound}">Sound ${st.sound ? 'on' : 'off'}</button>
        <button class="grow" data-s="music" aria-pressed="${st.music > 0}">Music ${st.music > 0 ? 'on' : 'off'}</button>
      </div>
      <div class="row links"><button class="grow" data-s="settings" id="title-settings">Settings</button><button class="grow" data-s="about" id="title-about">About &amp; privacy</button></div>
    </div></div>`;
}

/** What "Play now" will start, in the player's own terms. */
function playNowLine() {
  const o = {} as Setup; applySetup(o);
  const size = o.size[0].toUpperCase() + o.size.slice(1);
  return o.tutorial ? 'Guided first reign' : `${ranks[o.difficulty]} rivals · ${size} map`;
}

function replayHtml({ source: r, goals, picked, times }: Replay) {
  const clock=goals[1];
  if(picked?.kind==='time' && clock?.kind==='time'){
    const races=[undefined,...ROAD_ORDER.filter(road=>times[road])];
    return `<fieldset class="replay-pick racing" aria-label="Race a record">
      <div class="race-title"><button class="race-back" data-s="goal:1">‹ Goals</button><b>${goalTitle(picked)}</b></div>
      <div class="seg">${races.map(road=>`<button data-s="race:${road??'any'}" class="${picked.road===road?'on':''}" aria-pressed="${picked.road===road}">
        <b>${road?roadNames[road]:'Any'}</b><small>${road?recordTime(times[road]!):recordTime(clock.before/10)}</small>
      </button>`).join('')}</div>
    </fieldset>`;
  }
  const cards = goals.map((g, i) => {
    const title = goalTitle(g);
    const face = g.kind === 'road'
      ? `<img src="${img(ROADS[g.road].icon)}" alt=""><b>${roadNames[g.road]}</b><small>${roads[g.road]}</small>`
      : g.kind === 'time'
        ? `<b>Win before</b><small>${recordTime(g.before / 10)}</small>`
        : `<b>Prestige</b><small>${g.above + 1}+</small>`;
    return `<button data-s="goal:${i}" aria-label="${title}" aria-pressed="${g === picked}"
      class="${g.kind === 'road' ? 'path' : 'record'}${g === picked ? ' on' : ''}">${face}</button>`;
  });
  // Put the paths together in reading and keyboard order. Lead with the
  // personal record after a defeat, when there is no previous winning road.
  const [record] = cards.splice(1, 1);
  if (r.won) cards.push(record);
  else cards.unshift(record);
  return `<fieldset class="replay-pick">
    <legend>${r.won ? roads[r.road] + ' victory' : 'Defeat'} · ${recordTime(r.time)} · ${r.score} prestige</legend>
    <div class="seg">${cards.join('')}</div>
    <small>${picked ? goalTitle(picked) + ' · Tap again to clear.' : clock.kind==='time' ? 'Tap Win before to race any crown.' : 'Pick a path or beat your prestige.'}</small></fieldset>`;
}

export function setupHtml(o: Setup, replay?: Replay, more = false) {
  const group = (name: string, heading: string, current: string | number, items: [string | number, string, string, string][]) =>
    `<fieldset class="choice-${name}"><legend>${heading}</legend><div class="seg">${items.map(([v, icon, label, hint]) =>
      `<button data-s="${name}:${v}" aria-pressed="${current === v}" class="${current === v ? 'on' : ''}">
      ${icon ? `<img src="${img(icon)}" alt="">` : ''}${label}<small>${hint}</small></button>`).join('')}</div></fieldset>`;
  return `<div class="setup${replay ? ' rematch' : ''}"><h1>${replay ? `<span class="replay-title">Replay #${replay.source.seed}</span><span class="new-title">A new realm</span>` : 'A new realm'}</h1>
    <div class="panel parch">
    ${replay ? replayHtml(replay) : `<div class="play-modes">
      <span aria-current="page">Single player<small>Choose your map</small></span>
      ${multiplayerButton('multiplayer-setup')}
    </div>`}
    ${o.decree ? `<div class="replay-goal"><b>Weekly decree · ${DECREES[o.decree].name}</b><br>${DECREES[o.decree].rule}</div>` : ''}
    ${group('diff', 'Rivals', o.difficulty, [
      [0, 'diff_0', 'Squire', 'Late raids'], [1, 'diff_1', 'Knight', 'Rivals team up'], [2, 'diff_2', 'King', 'Earlier wars']])}
    ${group('size', 'Map', o.size, sizes.map(size => {
      const { dim, rivals } = MAP_SIZES[size];
      const label = size[0].toUpperCase() + size.slice(1);
      return [size, size === 'grand' ? 'size_large' : 'size_' + size, label, `${dim}×${dim} <span>${rivals} rivals</span>`];
    }))}
    <div class="realm-options">
    ${group('tut', 'Tutorial', +o.tutorial, [[1, '', 'On', 'Guided start'], [0, '', 'Off', 'Play unaided']])}
    </div>
    <details class="setup-more"${more ? ' open' : ''}><summary data-s="more" id="setup-more"><b>More options</b><small>${o.layout === 'straits' ? 'Straits' : 'Valley'} · ${PACE[o.pace].name} · Map #${o.seed}</small></summary>
    ${group('layout', 'Waterways', o.layout ?? 'classic', [
      ['classic', '', 'Valley', 'Corner keeps'], ['straits', '', 'Straits', 'Inland sea']])}
    ${group('journey','Campaign',o.chapter?'campaign':'single',[
      ['single','','Single map','One reign'],['campaign','','Three realms','Choose a path after victory']])}
    ${group('house','House',o.house??'vale',[
      ['vale','','Rowan Vale','Balanced'],['anvil','','Ironfell','Stone'],['haven','','Greyhaven','Commerce'],['archive','','Larkmere','Learning']])}
    <div class="hc-house">${HOUSES[o.house??'vale'].rule}${o.chapter?'<br><b>'+CHAPTERS[o.chapter].name+'</b> · '+CHAPTERS[o.chapter].story:''}</div>
    ${group('pace', 'Time limit at 1× speed', o.pace, [
      ['short', 'ui_speed', 'Short', '40 min'], ['standard', 'ui_time', 'Standard', '50 min'], ['long', 'ui_pause', 'Long', '110 min']])}
    <div class="row seedrow"><label for="seed">Map seed</label><input id="seed" inputmode="numeric" required pattern="0*[1-9][0-9]*" title="Use a number from 1 to 999999" maxlength="6" value="${o.seed}">
    <button class="btn" data-s="reseed" aria-label="Roll a new map seed">Roll</button></div>
    </details>
    </div>
    <div class="row embark"><button class="btn" data-s="title">Back</button><button class="btn go grow" data-s="start">Raise the banner</button></div></div>`;
}
