import { view } from './world/view';
import { app, img } from './app';
import { ERA_NAMES, PACE, MAP_SIZES, type MapSize } from './sim/data';
import { fmtTime, prestige, type State } from './sim/sim';
import { goalTitle, recordTime, type Replay } from './challenge';

const archive = 'hc_reigns_v1';
const limit = 12;
const ranks = ['Squire', 'Knight', 'King'];
const roads = { conquest: 'Conquest', cathedral: 'Great Cathedral', learning: 'The Flowering', prestige: 'Prestige' };
const sizes = Object.keys(MAP_SIZES) as MapSize[];
export type Setup = { seed: number; size: MapSize; difficulty: number; pace: keyof typeof PACE; tutorial: boolean };
export type Reign = Setup & { won: boolean; score: number; time: number; road: keyof typeof roads };
export const escapeText = (s: unknown) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function valid(r: Reign) {
  return r && Number.isSafeInteger(r.seed) && r.seed > 0 && r.seed <= 999999 && sizes.includes(r.size)
    && Number.isInteger(r.difficulty) && !!ranks[r.difficulty] && typeof r.tutorial === 'boolean'
    && typeof r.pace === 'string' && Object.keys(PACE).includes(r.pace)
    && typeof r.road === 'string' && Object.keys(roads).includes(r.road)
    && typeof r.won === 'boolean' && Number.isSafeInteger(r.score) && r.score >= 0 && r.score < Number.MAX_SAFE_INTEGER
    && Number.isFinite(r.time) && Math.round(r.time * 10) > 0 && Math.round(r.time * 10) <= PACE[r.pace].limit * 10;
}
export function recent(): Reign[] {
  try {
    const list = JSON.parse(localStorage.getItem(archive) || '[]');
    return Array.isArray(list) ? list.filter(valid).slice(0, limit) : [];
  } catch { return []; }
}
export function setupFor(s: State): Setup {
  const pace = (Object.keys(PACE) as (keyof typeof PACE)[]).find(p => PACE[p].limit === s.limit) ?? 'standard';
  return { seed: s.seed, size: sizes.find(v => v === s.size) ?? 'small', difficulty: s.difficulty, pace, tutorial: !!s.tutorial };
}
export function resultFor(s: State): Reign {
  const o = s.over!;
  return { ...setupFor(s), won: o.winner === 0, score: prestige(s, s.kingdoms[0]), time: o.time, road: o.type as Reign['road'] };
}
export function remember(s: State) {
  const record = resultFor(s);
  if (!valid(record)) return false;
  try { localStorage.setItem(archive, JSON.stringify([record, ...recent()].slice(0, limit))); return true; }
  catch { return false; }
}

export function archiveHtml(list: Reign[]) {
  const total = list.length, wins = list.filter(r => r.won).length;
  const best = Math.max(0, ...list.map(r => r.score));
  return `<div class="mbar"><button class="btn sm skipb" data-s="history-close">Back to title</button></div>
    <h1>Hall of Reigns<small>Last ${total} on this device · ${wins} ${wins === 1 ? 'victory' : 'victories'} · Best prestige ${best}</small></h1>
    <div class="panel parch"><div class="list">${list.map((r, i) =>
      `<button class="item" data-s="replay:${i}"><img class="ic" src="${img('diff_' + r.difficulty)}" alt="">
      <span class="t"><b>${r.won ? 'Victory' : 'Defeat'} · ${roads[r.road]}</b>
      ${recordTime(r.time)} · ${r.score} prestige<br>${ranks[r.difficulty]} · ${r.size} · ${PACE[r.pace].name} · #${r.seed}</span>
      <strong>Replay ›</strong></button>`).join('')}</div>
    <p>Replay the same map to try a personal goal. Changing the rules clears the goal.</p></div>`;
}

export function titleHtml(sv: State | null, note: string, speed: number) {
  const k = sv?.kingdoms[0];
  const paused = (sv as (State & { resume?: { paused?: boolean } }) | null)?.resume?.paused;
  const st = app.settings;
  return `<div class="court">
    <div class="insignia" aria-hidden="true"><img src="${img('diff_2')}" alt=""></div>
    <h1>Hearth <span>&amp;</span> Crown<small>Raise a hamlet into a kingdom.</small></h1>
    ${note ? `<div class="panel parch" id="save-note" role="alert"><p style="margin:0">${escapeText(note)}</p></div>` : ''}
    <div class="stack">
      ${sv && k ? `<button class="btn go resume" data-s="continue">Continue your reign<small>${ERA_NAMES[k.era] ?? 'Realm'} · ${fmtTime(sv.time)} · ${k.techs.length} ${k.techs.length === 1 ? 'study' : 'studies'}${paused ? ' · Paused' : speed > 1 ? ' · ' + speed + '×' : ''}</small></button>` : ''}
      <button class="btn ${sv ? '' : 'go'}" data-s="new">New realm</button>
      ${recent().length ? '<button class="btn" data-s="history">Hall of Reigns</button>' : ''}
      <div class="row sound-row">
        ${view.failed ? '<button class="grow" disabled title="3D requires WebGL 2">2D view</button>' : '<button class="grow" id="view-toggle" data-s="view" aria-pressed="'+st.three+'">'+(st.three?'3D':'2D')+' view</button>'}
        <button class="grow" data-s="sound" aria-pressed="${st.sound}">Sound ${st.sound ? 'on' : 'off'}</button>
        <button class="grow" data-s="music" aria-pressed="${st.music > 0}">Music ${st.music > 0 ? 'on' : 'off'}</button>
      </div>
      <div class="row links"><button class="grow" data-s="settings" id="title-settings">Settings</button><button class="grow" data-s="about" id="title-about">About &amp; privacy</button></div>
    </div></div>`;
}

function replayHtml({ source: r, goals, picked }: Replay) {
  return `<fieldset class="replay-pick">
    <legend>Replay #${r.seed} · ${r.won ? 'Victory · ' + roads[r.road] : 'Defeat'} · ${recordTime(r.time)} · ${r.score} prestige</legend>
    <div class="seg">${goals.map((g, i) => `<button data-s="goal:${i}" aria-pressed="${g === picked}" class="${g === picked ? 'on' : ''}">${goalTitle(g)}
      <small>${g.kind === 'road' ? roads[g.road] : g.kind === 'time' ? 'Beat your best time' : 'Beat your best score'}</small></button>`).join('')}</div>
    <small>Optional goal · Changing the setup clears it.</small></fieldset>`;
}

export function setupHtml(o: Setup, replay?: Replay) {
  const group = (name: string, heading: string, current: string | number, items: [string | number, string, string, string][]) =>
    `<fieldset><legend>${heading}</legend><div class="seg">${items.map(([v, icon, label, hint]) =>
      `<button data-s="${name}:${v}" aria-pressed="${current === v}" class="${current === v ? 'on' : ''}">
      ${icon ? `<img src="${img(icon)}" alt="">` : ''}${label}<small>${hint}</small></button>`).join('')}</div></fieldset>`;
  return `<div class="setup"><h1>A new realm</h1>
    <div class="panel parch">
    ${replay ? replayHtml(replay) : ''}
    ${group('diff', 'Rivals', o.difficulty, [
      [0, 'diff_0', 'Squire', 'Slow to attack'], [1, 'diff_1', 'Knight', 'Form alliances'], [2, 'diff_2', 'King', 'Counter your army']])}
    ${group('size', 'Map', o.size, sizes.map(size => {
      const { dim, rivals } = MAP_SIZES[size];
      const label = size[0].toUpperCase() + size.slice(1);
      return [size, size === 'grand' ? 'size_large' : 'size_' + size, label, `${dim}×${dim} <span>${rivals} rivals</span>`];
    }))}
    ${group('pace', 'Time limit at 1× speed', o.pace, [
      ['short', 'ui_speed', 'Short', '40 min'], ['standard', 'ui_time', 'Standard', '50 min'], ['long', 'ui_pause', 'Long', '1 hr 50 min']])}
    ${group('tut', 'Tutorial', +o.tutorial, [[1, '', 'On', 'Guided start'], [0, '', 'Off', 'Rule on your own']])}
    <div class="row seedrow"><label for="seed">Map seed</label><input id="seed" inputmode="numeric" required pattern="0*[1-9][0-9]*" title="Use a number from 1 to 999999" maxlength="6" value="${o.seed}">
    <button class="btn" data-s="reseed" aria-label="Roll a new map seed">Roll</button></div>
    </div>
    <div class="row embark"><button class="btn" data-s="title">Back</button><button class="btn go grow" data-s="start">Raise the banner</button></div></div>`;
}
