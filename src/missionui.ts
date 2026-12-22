import './opening.css';
import { sagaInvite, sagaPin, sagaResult } from './saga';
import { challengeHtml, challengeLabel, goalTitle, openingAdvice } from './challenge';
import { replaceContents, pressed } from './focus';
// Missions on screen: the objective tracker under the top bar, the mission page, the briefing, "show me where",
// and the cause-and-effect feedback when a building starts doing something. State logic is in sim/missions.ts.
import { app, img } from './app';
import { State, Kingdom, Building, isDone, AMB, ambReward, fmtTime } from './sim/sim';
import { faceOf, rulerOf, B, ROAD_PERK, ERA_NAMES, CATHEDRAL_STAGES, Personality, paceName, BType } from './sim/data';
import * as M from './sim/missions';
import { floatText, ping, placeTiles } from './render';
import { openTab, closeSheet, centreTile, say, startPlace, showPlaceGoal } from './ui';
import { unlockedB, costOfB, canAfford, civicWhy, buildCivic, availableTechs, companiesOf } from './sim/sim';
import { sfx } from './audio';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const pct = (f: number) => Math.round(Math.max(0, Math.min(1, f)) * 100);
const rulerIdx = (k: Kingdom) => Math.max(1, faceOf(k));
export const mflags = { opened: false }; // has the player opened the mission page (the tutorial waits for it)
let openPage: () => void = () => { }; export const setMissionPage = (f: () => void) => { openPage = f; };

// ---------- "show me": move the camera or light the control that the objective needs ----------
let lastSaid = { text: '', at: 0 };
/** a tile the next placement should start next to ("build a cottage toward these hills") */
export let placeAim: { t: [number, number]; until: number } | null = null; export const clearPlaceAim = () => { placeAim = null; };
let guide: { sels: string[]; nav: string; until: number; scrolled: boolean } | null = null; let lit: Element[] = [];
// On replays give the chosen path a first move. Only point to a panel or
// preview a site. There is no automatic purchase or forced road selection.
function firstMove(s: State): { label: string; where: M.Where; hint: string } | undefined {
  const goal = s.challenge, k=s.kingdoms[0];
  if (s.opening || app.place || s.tutorial || goal?.kind !== 'road' || s.time > 180 || s.over) return;
  if (goal.road === 'cathedral' && !s.buildings.some(b=>!b.owner && b.type==='quarry')) {
    if (placeTiles(s, 'quarry').list.length) return {label:'Spire · Quarry', where:{tab:'build',sel:'#card-quarry'},hint:'Stone funds each stage of your Cathedral.'};
    if (!s.companies.some(c=>!c.owner)) return {label:'Spire · Scout', where:{tab:'army',sel:'#train-militia'},hint:'Scout for hills and stone caches.'};
  }
  if (goal.road === 'conquest' && !s.companies.some(c=>!c.owner))
    return {label:'Sword · Muster', where:{tab:'army',sel:'#train-militia'},hint:'Train spearmen to scout the road to a rival keep.'};
  if (goal.road === 'learning' && !k.researching && !k.techs.length)
    return {label:'Book · Study', where:{tab:'learn'},hint:'Compare research times and choose a first study.'};
}

// Never leave the player with only a wait to do.
function waiting(s: State, id: string) {
  const w = M.objectiveStep(s, id)?.where, k = s.kingdoms[0];
  if (!w || w.act || w.panel) return !w;
  return !(w.tab || w.tile || w.chip || w.sel) || w.chip === 'pop' || w.tab === 'learn' && !!k.researching;
}
function sideAction(s: State): { label: string; where: M.Where; hint: string } {
  const k = s.kingdoms[0], troops = companiesOf(s, 0);
  if (!k.researching && availableTechs(k).length) return { label: 'Start a study', where: { tab: 'learn' }, hint: 'Choose any study.' };
  if (troops.some(c => c.order.kind === 'hold')) return { label: 'Scout the fog', where: { tile: [Math.floor(troops[0].x), Math.floor(troops[0].y)], sel: '#cmd-scout,#cmd-more,#armyall' }, hint: 'Select your company, tap More, then Scout.' };
  if (canAfford(k, costOfB(s, k, 'farm')) && placeTiles(s, 'farm').list.length) return { label: 'Add another farm', where: { tab: 'build', sel: '#card-farm' }, hint: 'More food brings more settlers.' };
  return { label: 'Raise a company', where: { tab: 'army', sel: '#train-militia' }, hint: 'Soldiers hold the keep and scout the valley.' };
}
/** The half sheet behind the goal line: the next step, its button, and the whole page behind "More". */
export function goalSheetHtml(s: State): string {
  const p = M.chapterProgress(s), objs = M.activeObjectives(s, 2);
  const row = (o: M.ObjView, first: boolean) => `<button class="item${o.urgent ? ' urgent' : first ? ' sel' : ''}" data-a="mgo:${o.id}" id="goal-${o.id}"><span class="t"><b>${esc(o.label)}${o.txt ? ` <em>${esc(o.txt)}</em>` : ''}</b>${first ? esc(o.why) : ''}<div class="bar y"><u style="width:${pct(o.frac)}%"></u></div></span><i class="go">${waiting(s, o.id) ? 'Waiting' : 'Show me ›'}</i></button>`;
  const idle = objs.every(o => waiting(s, o.id));
  return `<p class="goal-chapter">${p.ch < M.CHAPTER_COUNT ? `Chapter ${p.ch + 1} · ${esc(p.title)} · ${p.done}/${p.total}` : esc(p.title)}</p>
    <div class="list">${objs.map((o, i) => row(o, i === 0)).join('')}
    ${idle ? `<button class="btn go" data-a="mgo:side" id="goal-side">Meanwhile: ${sideAction(s).label} ›</button>` : ''}
    <button class="btn" data-a="mis" id="goal-more">More: all goals and rivals</button></div>`;
}

export function missionGo(s: State, id: string) {
  if (id === 'side') { const a = sideAction(s); goWhere(a.where, a.hint); return; }
  if (id === 'personal') {
    const move = firstMove(s);
    if (move) goWhere(move.where,move.hint);
    return;
  }
  const st = M.objectiveStep(s, id);
  if (!st) { say('That objective has changed. Check the mission banner for the next step.'); return; }
  if ((id === 'ring' || id === 'square') && st.where.sel === '#card-cottage') {
    const required = id === 'square' ? 2 : 3;
    // A cottage beside any market earns a bonus, but the objective counts homes around one market.
    const sites = placeTiles(s, 'cottage').list;
    const rings = s.buildings.filter(b => b.owner === 0 && b.type === 'market').map(market => {
      const touches = (b: { x: number; y: number }) => Math.max(Math.abs(b.x - market.x), Math.abs(b.y - market.y)) === 1;
      const homes = s.buildings.filter(b => b.owner === 0 && b.type === 'cottage' && touches(b)).length;
      return { market, homes, room: sites.filter(touches).length };
    });
    const target = rings.filter(r => r.room && r.homes + r.room >= required).sort((a, b) => b.homes - a.homes)[0];
    if (target) {
      const near: [number, number] = [target.market.x, target.market.y];
      st.where.place = { type: 'cottage', near, within: 1.5, label: 'Cottage beside this market' };
    } else if (rings.length) {
      goWhere({ tab: 'build', sel: '#card-market' }, 'Your markets have no room for a full ring. Build a market with room for cottages beside it.');
      return;
    }
  }
  goWhere(st.where, st.hint || st.why);
}
/** Show the player where to act: open the tab or page, centre the tile, light the control, and say the words once. */
export function goWhere(w: M.Where, said: string) {
  if (w.panel) {
    openPage();
    document.getElementById('road-conquest')?.scrollIntoView({ block: 'center' });
    return;
  }
  if (w.act === 'buystone') { const k = app.s?.kingdoms[0]; if (k && !k.buyStone) { k.buyStone = true; say('"Buy stone when short" is on: the masons buy stone at your market whenever it holds them back. You can switch it off in the cathedral\'s sheet.', 'good'); sfx.place(); } } // round 9: the toggle sat below the fold of the cathedral sheet; the row switches it on itself
  if (w.act === 'quest') { const s = app.s; if (s) { const why = M.questGive(s); if (why) { sfx.deny(); say(why, 'warn'); } else sfx.coins(); } return; }
  if (w.act?.startsWith('charter:')) { const s = app.s, k = s?.kingdoms[0]; if (s && k) { const why = civicWhy(s, k, w.act.slice(8)); if (why) { sfx.deny(); say(why, 'warn'); } else { sfx.place(); say(buildCivic(s, k, w.act.slice(8)), 'good'); } } return; }
  if (w.act?.startsWith('road:')) { const s = app.s; if (s) { M.chooseRoad(s, w.act.slice(5) as M.Road); sfx.good(); } return; } // round 12: the road nudge takes the road itself
  placeAim = w.aim ? { t: w.aim, until: performance.now() + 120000 } : null;
  // round 15: a build objective starts placement itself (valid tiles lit) when the building is unlocked, affordable and has a free tile; otherwise it opens the Build sheet as before
  const cm = !w.place && w.tab === 'build' && w.sel ? /^#card-(\w+)$/.exec(w.sel) : null; const bt = cm ? cm[1] as BType : null;
  const wp = w.place ?? (bt && B[bt] && app.s && placeTiles(app.s, bt).list.length ? { type: bt, near: (w.aim ?? 'keep') as 'keep' | [number, number], within: 99, label: B[bt].name } : undefined);
  if (wp && app.s) {
    const s = app.s, k = s.kingdoms[0];
    if (unlockedB(k, wp.type) && canAfford(k, costOfB(s, k, wp.type))) {
      const near: [number, number] = wp.near === 'keep' ? [k.hx, k.hy] : wp.near;
      closeSheet(); centreTile(...near);
      if (w.place || w.aim) ping(...near);
      startPlace(wp.type);
      app.goal = { type: wp.type, near, within: wp.within, label: wp.label };
      guide = null;
      showPlaceGoal();
      // Placement is already open. Explain the highlighted sites instead of sending players back to Build.
      const text = w.aim ? 'This cottage extends your lands toward the hills. Confirm the site or choose another.'
        : wp.type === 'tower' ? 'Build on a gold tile to protect your keep.'
        : said.trim().replace(/Open Build, choose [^,]+, tap a glowing tile, then confirm\.$/, '').trim();
      if (text) { lastSaid = { text, at: performance.now() }; say(text, 'info'); }
      app.ui++; return;
    }
  }
  if (w.tile) { closeSheet(); centreTile(w.tile[0], w.tile[1]); ping(w.tile[0], w.tile[1]); }
  else if (w.tab) { if (app.tab !== w.tab || app.place || app.selB || app.breakdown || app.order) { closeSheet(); openTab(w.tab); } }
  else if (w.chip) { closeSheet(); app.breakdown = w.chip; }
  guide = { sels: w.sel ? w.sel.split(',') : w.chip ? ['#chip-' + w.chip] : [], nav: w.tab ? '#nav-' + w.tab : '', until: performance.now() + 14000, scrolled: false };
  const text = said.trim(), now = performance.now();
  if (text !== lastSaid.text || now - lastSaid.at > 6000) {
    lastSaid = { text, at: now };
    // Keep requested scout instructions visible through selection and a pending event.
    say(text, guide.sels[0] === '#cmd-scout' ? 'warn' : 'info');
  }
  app.ui++;
}
function applyGuide(s: State) {
  for (const g of lit) g.classList.remove('pulse'); lit = [];
  if (!guide) return;
  if (guide.sels[0] === '#cmd-scout' && s.companies.some(c => app.sel.includes(c.id) && c.order.kind === 'scout')) {
    guide = null; return; // Scout closes More. Don't prompt the player to reopen it.
  }
  const study = app.tab === 'learn' && guide.sels[0]?.startsWith('#tech-');
  if (performance.now() > guide.until || (s.tut >= 0 && !study) || s.over) { guide = null; return; }
  let el: HTMLElement | null = null;
  if (app.place) el = document.querySelector(app.place.x >= 0 ? '#confirm' : '#nothing');
  else { for (const sel of guide.sels) { const e = document.querySelector(sel) as HTMLElement | null; if (e && e.offsetWidth && !e.hidden) { el = e; break; } } if (!el && guide.nav && guide.sels.length && !app.tab) el = document.querySelector(guide.nav); }
  if (!el) return; el.classList.add('pulse'); lit.push(el);
  if (!guide.scrolled && el.closest('#sheet')) { guide.scrolled = true; const row = el.closest('.cards') as HTMLElement | null; if (row) row.scrollLeft = Math.max(0, el.offsetLeft - row.clientWidth / 2 + el.offsetWidth / 2); else el.scrollIntoView({ block: study ? 'center' : 'nearest' }); }
}

// ---------- the tracker ----------
const VERDICT: Record<string, string> = { ahead: 'You lead', even: 'Even', behind: 'Behind', danger: 'Danger' };
const lastCur: Record<string, number> = {}, tickAt: Record<string, number> = {}; let lastHtml = '', lastChapter = -1, chapterFlash = 0;
function objRow(o: M.ObjView, first: boolean, now: number) {
  const key = o.id; const v = o.cur + o.frac; if (lastCur[key] !== undefined && v > lastCur[key] + 0.004 && o.target > 1) tickAt[key] = now; lastCur[key] = v;
  return `<button class="mobj${o.urgent ? ' urgent' : ''}${now - (tickAt[key] ?? -9999) < 1600 ? ' tick' : ''}" data-a="mgo:${o.id}" id="mo-${o.id}"><span class="mk">${o.urgent ? '!' : first ? '➤' : '○'}</span><span class="l">${esc(o.label)}</span>${o.txt ? `<b>${esc(o.txt)}</b>` : ''}<i>${o.go ? esc(o.go) : 'Show me ›'}</i><u style="width:${pct(o.frac)}%"></u></button>`;
}
function race3(r: M.Race) { return `<span class="race3" aria-hidden="true">${r.roads.map(x => `<span><img src="${img(M.ROADS[x.road].icon)}" alt=""><u><u class="me" style="width:${pct(x.me)}%"></u><u class="rv" style="width:${pct(x.rival)}%"></u></u></span>`).join('')}</span>`; }
// The phone shortcut and mission header must suggest the same action. Keep
// commands that spend resources or choose a road in their explicit controls.
function nextObjective(s: State, candidates: M.ObjView[]) {
  return candidates.find(o => {
    const step = M.objectiveStep(s, o.id);
    return step && !step.where.act;
  });
}
/** mode: full = header and objectives; mini = one tappable row; line = one line of text that takes no touches (placing, orders, open sheets). */
export function trackerHtml(s: State, mode: 'full' | 'mini' | 'line'): string {
  const p = M.chapterProgress(s), r = M.race(s), now = performance.now(); const rows = innerHeight >= 780 ? 2 : 1;
  // a short screen has one row: it keeps the road's next step, and the most pressing alert rides in the header in red
  const phone = innerWidth < 600;
  // During the guided tutorial the whole banner must still open the mission.
  const planning = (app.tab==='army' || app.tab==='learn' || app.tab==='build') &&
    !app.place && !app.order && !s.over && s.kingdoms[0].alive;
  const quick = phone && (mode !== 'line' || planning) && s.tut < 0;
  const short = !phone && mode === 'full' && rows === 1, note = short ? M.headerNote(s) : null;
  const objs = M.activeObjectives(s, quick ? rows + 1 : mode === 'full' ? rows : 1, short).map(item=>{
    if(item.id!=='prep')return item;
    // Put the deadline and target before any explanation. The mission page
    // can show the alternative of building a granary as well.
    const k=s.kingdoms[0], left=fmtTime(Math.max(0,k.nextCalamity-s.time));
    const label=k.calamity==='plague' ? 'Plague '+left+' · Infirmary' : 'Winter '+left+' · '+item.target+' food';
    return {...item,label,txt:''};
  });
  const o = objs[0];
  const placing = app.place && !o?.urgent && !app.goal && s.tut < 0 ? B[app.place.type].name + ' site' : '';
  const move = o?.urgent || note?.urgent || r.verdict === 'danger' ? undefined : firstMove(s);
  const chap = p.ch < M.CHAPTER_COUNT ? `${p.ch + 1} · ${esc(p.title)}` : esc(p.title);
  // round 14: the folded rows can be peeked in every mode (the ▾ is always there), also under a battle chip, a notice or while commanding
  const challenge = challengeLabel(s);
  const shortGoal = challenge.replace(/^Goal · /, '');
  const record = s.challenge?.kind === 'time' && shortGoal;
  if (quick) {
    const next = nextObjective(s, objs.slice(0,2));
    const idle = !move && !!next && objs.slice(0,2).every(o => waiting(s, o.id));
    const target = move ? 'personal' : idle ? undefined : next?.id;
    const label = target === 'frontier' && innerWidth < 365 ? 'Scout land'
      : move?.label ?? next?.label ?? o?.label ?? p.title;
    // Reveal the remaining tasks. Repeating the same button in the first
    // expanded row would leave no room to see a second task on small phones.
    const more = objs.filter(o => o.id !== target);
    const action = target ? shortGoal && (innerWidth < 365 || shortGoal.length > 11) ? 'Go' : 'Show me' : idle ? 'Meanwhile' : 'Your mission';
    const progress = p.total ? `${p.done}/${p.total}` : '✓';
    // Give the task its own count. The left button identifies the chapter.
    const task = move ? undefined : next ?? o;
    const count = task?.txt.match(/^\d+(?:\/\d+|%)/)?.[0];
    const amount = count && !label.includes(count) ? count : '';
    return `<div class="mission-mini${next?.urgent || r.verdict === 'danger' ? ' urgent' : ''}">
      <button id="mis-head" data-a="mis" style="--chapter-progress:${p.total ? 100*p.done/p.total : 100}%" aria-label="Your mission, chapter ${chap}, ${progress} objectives" title="${chap} · ${progress}">
        <img src="${img('ui_goal')}" alt=""><b>${p.total ? 'Ch. ' + (p.ch + 1) : '✓'}</b>
      </button>
      <button id="mis-next" data-a="${target ? 'mgo:' + target : 'mis'}">
        <strong><b>${esc(label)}</b>${amount ? `<em>${esc(amount)}</em>` : ''}</strong><span>${shortGoal ? esc(shortGoal) + ' · ' : ''}${action} ›</span>
      </button>
      ${sagaPin(s)}
      <button id="mis-peek" class="pk" data-a="mispeek" aria-label="Show or hide the objectives">▾</button>
    </div>${(more.length ? more : objs).slice(0, rows).map((x, i) => objRow(x, i === 0, now)).join('')}`;
  }
  const peekRows = mode === 'full' || !phone ? '' : M.activeObjectives(s, rows, false).map((x, i) => objRow(x, i === 0, now)).join(''), pk = !phone ? '' : `<span class="pk" data-a="mispeek" id="mis-peek" role="button" tabindex="0" aria-label="Show or hide the objectives">▾</span>`;
  if (mode === 'line') return `<div class="mline v-${r.verdict}" data-a="mis" id="mis-line" role="button" tabindex="0"><img src="${img('ui_goal')}" alt=""><span>${placing || (move ? move.label : o ? `${esc(o.label)}${o.txt ? ` <b>${esc(o.txt)}</b>` : ''}` : chap)}</span>${(() => { const u = o && o.urgent ? o : M.activeObjectives(s, 4, false).find(x => x.urgent); return u ? `<button class="mshow" data-a="mgo:${u.id}" id="mline-go">Show ›</button>` : record ? `<i class="record">${esc(record)}</i>` : `<i>${VERDICT[r.verdict]}</i>`; })()}${pk}</div>${peekRows}`; /* in a war the line keeps a Show › for the defence (the most pressing objective) */
  if (mode === 'mini') return `<button class="mhead mini v-${r.verdict}" data-a="mis" id="mis-head"><img src="${img('ui_goal')}" alt=""><span class="t"><b>${move ? move.label : chap} <em>${p.done}/${p.total}</em></b><span class="rc">${record ? esc(record) : o ? `${esc(o.label)}${o.txt ? ` <b>${esc(o.txt)}</b>` : ''}` : esc(r.headline)}</span></span>${race3(r)}${pk}<span class="chev">☰</span></button>${peekRows}`;
  const pin = sagaPin(s);
  return `${pin?'<div class="saga-track">':''}<button class="mhead v-${r.verdict}${now < chapterFlash ? ' tick' : ''}" data-a="mis" id="mis-head"><img src="${img('ui_goal')}" alt=""><span class="t"><b>${chap} <em>${p.done}/${p.total}</em></b><span class="rc">${note && (!record || note.urgent) ? (note.urgent ? `<b class="ralert">! ${esc(note.text)}</b>` : `<b class="rnote">${esc(note.text)}</b>`) : `<u class="dot"></u>${esc(challenge || r.headline)}`}</span></span>${race3(r)}<span class="pk" data-a="mispeek" id="mis-peek" role="button" tabindex="0" aria-label="Show or hide the objectives">▾</span><span class="chev">☰</span></button>${pin}${pin?'</div>':''}${objs.map((x, i) => objRow(x, i === 0, now)).join('')}`;
}

// ---------- cause and effect ----------
const seen = new WeakMap<State, Map<number, { done: number; out: number }>>(); const gains: Record<string, { until: number; text: string }> = {}; let fbAt = 0;
function gain(res: string, text: string) { gains[res] = { until: performance.now() + 2600, text }; }
function feedback(s: State, k: Kingdom) {
  const now = performance.now(); if (now - fbAt < 400) return; fbAt = now;
  let m = seen.get(s); if (!m) { m = new Map(); seen.set(s, m); for (const b of s.buildings) if (b.owner === 0) m.set(b.id, { done: doneLevel(b), out: doneLevel(b) ? Math.round(M.baseOutput(s, k, b)) : 0 }); return; }
  for (const b of s.buildings) if (b.owner === 0) {
    const done = doneLevel(b), out = done && B[b.type].out ? Math.round(M.baseOutput(s, k, b)) : 0, p = m.get(b.id); if (!p) { m.set(b.id, { done, out: 0 }); continue; }
    if (done > p.done) { if (b.type === 'cathedral') floatText(b.x, b.y, `Stage ${b.stage} of ${CATHEDRAL_STAGES} complete`, '#ffd24a'); else { const t = M.builtText(s, k, b); floatText(b.x, b.y, t.text, undefined, B[b.type].plural); if (t.res) gain(t.res, t.text); } }
    else if (done && p.done && out !== p.out) { const d = out - p.out, res = B[b.type].out!; floatText(b.x, b.y, `${d > 0 ? '+' : '−'}${Math.abs(d)} ${res} a minute`, d > 0 ? '#b9f29a' : '#ff9d8f', B[b.type].plural); if (d > 0) gain(res, `+${d}`); }
    p.done = done; p.out = out;
  }
}
const doneLevel = (b: Building) => b.type === 'cathedral' ? b.stage : isDone(b) ? 1 : 0;
function applyGains() {
  const now = performance.now();
  for (const key of Object.keys(gains)) { const g = gains[key]; const el = key === 'learning' ? document.querySelector('#strip .study') : document.getElementById('chip-' + key); const on = now < g.until; if (!on) delete gains[key]; if (!el) continue;
    el.classList.toggle('gain', on); let badge = el.querySelector('.gainb'); if (on && !badge) el.insertAdjacentHTML('beforeend', `<em class="gainb">${esc(g.text.replace(/ a minute$/, '/min'))}</em>`); else if (!on && badge) badge.remove(); }
}
/** One line for a building's info sheet: what it is doing for you at this moment. */
export function nowLine(s: State, k: Kingdom, b: Building) { const t = M.buildingNow(s, k, b); return t ? `<p class="nowline"><img src="${img('ui_goal')}" alt=""><span>${esc(t)}</span></p>` : ''; }


// ---------- phones: the objective rows stay folded under the one-line header, and peek when something changes or when asked ----------
const PEEK_NEWS_MS = 4500, PEEK_ASKED_MS = 8000; const ROAD_PEEK_EVERY_MS = 180000; let lastQuest = '', roadPeekAt = -1e9, peekUntil = 0, askedUntil = 0, peekKey = '', peekHooked = false;
/** the ▾ in the header: show the objectives for a few seconds, or fold them again */
export function togglePeek() { const now = performance.now(), open = !!document.getElementById('mis')?.classList.contains('peek'); peekUntil = askedUntil = open ? 0 : now + PEEK_ASKED_MS; app.ui++; }
function peekCheck(el: HTMLElement, s: State, mode: string, html: string) {
  const now = performance.now();
  if (!peekHooked) { peekHooked = true; document.getElementById('c')?.addEventListener('pointerdown', () => { peekUntil = 0; askedUntil = 0; }); } // a touch on the map folds it away
  const urgent = (html.match(/mobj urgent" data-a="mgo:(\w+)"/g) ?? []).join(','), key = urgent + '|' + M.race(s).verdict + '|' + M.chapterProgress(s).done;
  if (key !== peekKey) { if (peekKey && (urgent || /behind|danger/.test(key))) peekUntil = Math.max(peekUntil, now + PEEK_NEWS_MS); peekKey = key; }
  if (now < chapterFlash || Object.values(tickAt).some(t => now - t < 1600)) peekUntil = Math.max(peekUntil, now + PEEK_NEWS_MS);
  { const qid = M.questId(s); if (qid && qid !== lastQuest) peekUntil = Math.max(peekUntil, now + PEEK_NEWS_MS + 2000); lastQuest = qid; } // round 13: a new commission peeks once
  if (html.includes('id="mo-road"') || html.includes('id="mo-charter"')) { if (now - roadPeekAt > ROAD_PEEK_EVERY_MS) { roadPeekAt = now; peekUntil = Math.max(peekUntil, now + PEEK_NEWS_MS + 2000); } } else roadPeekAt = -1e9; // round 12: the road nudge peeks when it first appears and every 3 minutes after
  // Phone objectives unfold on demand so a new quest never obscures a tap.
  const peeking = now < (mode === 'full' && innerWidth >= 600 ? peekUntil : askedUntil);
  el.classList.toggle('peek', peeking);
  const peek = document.getElementById('mis-peek');
  if (peek && peek.getAttribute('aria-expanded') !== String(peeking)) peek.setAttribute('aria-expanded', String(peeking)); // news peeks only the full tracker; a tap on the ▾ peeks in any mode
}

/** Called from ui.refresh() four times a second. */
export function missionRefresh(s: State, k: Kingdom, st: { busy: boolean; mapMode: boolean; card: boolean }) {
  const el = document.getElementById('mis'); if (!el) return;
  const ms = M.missionState(s); if (lastChapter >= 0 && ms.ch > lastChapter) chapterFlash = performance.now() + 2500; lastChapter = ms.ch;
  const tutBanner = s.tut >= 0 && !app.tab && !app.selB && !app.breakdown; // the tutorial points at the banner: a skirmish of your scouts must not fold it away
  const mode = s.over || !k.alive || st.mapMode || (st.busy && !tutBanner) ? 'line' : s.tut >= 0 ? 'mini' : app.selC ? 'line' : st.card || (innerWidth>=600 && innerHeight<=500) ? 'mini' : 'full'; // one line of text whenever the map is being worked on
  if (!pressed(el)) {
    const html = trackerHtml(s, mode);
    if (html !== lastHtml) { lastHtml = html; replaceContents(el, html); }
    peekCheck(el, s, mode, html);
  }
  feedback(s, k); applyGains(); applyGuide(s);
}
export function resetMissionUI() {
  placeAim = null; lastSaid = { text: '', at: 0 }; roadAsk.r = ''; lastQuest = ''; roadPeekAt = -1e9;
  guide = null; lit = []; lastHtml = ''; lastChapter = -1; chapterFlash = 0; peekUntil = 0; askedUntil = 0; peekKey = ''; mflags.opened = false; for (const o of [lastCur, tickAt, gains]) for (const key of Object.keys(o)) delete (o as any)[key]; }

// ---------- full-screen pages (shown by main.ts in #screen; buttons use data-s) ----------
const RIVAL_PLAN: Record<Personality, string> = {
  warlord: 'A warlord. Will try to win by the sword: a demand for tribute, raids, then an assault on the weakest keep.',
  expansionist: 'An expansionist. Grows wide and studies hard: most often wins by The Flowering.',
  merchant: 'A merchant prince. Trades, signs pacts and most often saves for a Great Cathedral.',
};
/** A road is chosen with two taps (the first arms it), so a stray tap on the mission page never commits the realm. */
export const roadAsk = { r: '', at: 0 };
const WIN_SHORT: Record<M.Road, string> = { conquest: 'Take their keeps', cathedral: 'Raise a cathedral', learning: 'Finish The Flowering' };
function roadsHtml() { return M.ROAD_ORDER.map(r => `<div class="item"><img class="ic" src="${img(M.ROADS[r].icon)}" alt=""><span class="t"><b>${M.ROADS[r].name}</b>${M.ROADS[r].win}</span></div>`).join(''); }
const openingNames: Record<M.Opening,string> = {
  hearth:'Hearth', conquest:'Sword', cathedral:'Spire', learning:'Book',
};
function openingPicker(s:State, advice:string) {
  const active=M.openingOf(s);
  const buttons = M.OPENINGS.map(plan=>{
    const icon = plan==='hearth' ? 'ui_build' : M.ROADS[plan].icon;
    return `<button data-s="opening:${plan}" aria-pressed="${plan===active}" aria-controls="opening-steps">
      <img src="${img(icon)}" alt="">${openingNames[plan]}</button>`;
  }).join('');
  const plan = [0,1,2].map(i=>{
    const ch=M.chapterInfo(i,s);
    return `<div class="opening-step"><span aria-hidden="true">${['I','II','III'][i]}</span>
      <div><b>${esc(ch.title)}</b><p>${esc(ch.intro)}</p><strong>${esc(ch.reward)}</strong></div></div>`;
  }).join('');
  return `<section class="parch opening-panel" aria-labelledby="opening-title">
    <h1 id="opening-title">Choose an opening</h1>
    <div class="opening-options" role="group" aria-label="Opening plans">${buttons}</div>
    ${s.challenge ? `<div class="opening-summary" aria-live="polite">
      <div><small>First 3 chapters</small><b>${openingNames[active]} opening</b></div>
      <div><small>Replay goal</small><b>${esc(goalTitle(s.challenge))}</b></div>
    </div>` : '<p class="opening-freedom">Your first three chapters change. Every victory stays open.</p>'}
    <details class="brief-more"><summary>What this opening does</summary><div id="opening-steps" aria-live="polite">${plan}
      ${advice ? `<div class="opening-advice"><b>Map #${s.seed} · ${openingNames[active]}</b><p>${esc(advice)}</p></div>` : ''}
    </div></details>
  </section>`;
}
export function briefingHtml(s: State, fresh: boolean): string {
  const rivals = s.kingdoms.filter(o => o.id !== 0);
  const advice = openingAdvice(s);
  const picker = fresh && !s.tutorial;
  return `<div class="mbar briefing-actions">
      ${fresh ? '<button class="btn sm skipb" data-s="brief-back">‹ Back to setup</button>' : ''}
      <button class="btn sm skipb${fresh ? ' go' : ''}" data-s="brief-go">${fresh ? 'Start reign' : 'Close'} ›</button>
    </div>${picker && (s.daily || s.decree) ? `<div class="panel parch" id="contest-note">${challengeHtml(s)}</div>` : ''}${sagaInvite(s, fresh?'start':'mission')}${picker ? openingPicker(s,advice) : '<h1 style="font-size:30px">Your mission<small>Win one of three ways before a rival does.</small></h1>'}
    <div class="panel parch">
    <div class="win-three">${M.ROAD_ORDER.map(r => `<span><img src="${img(M.ROADS[r].icon)}" alt=""><b>${openingNames[r]}</b><small>${WIN_SHORT[r]}</small></span>`).join('')}</div>
    ${picker ? '' : challengeHtml(s)}
    ${!picker && advice ? `<p class="valley-advice"><b>Map #${s.seed} · Opening move</b><br>${esc(advice)}</p>` : ''}
    <details class="brief-more"><summary>Rules and rivals</summary>
    <label class="f">Three ways to win</label><div class="list">${roadsHtml()}</div><p class="note" style="margin:6px 0 0">If nobody has won when the ${paceName(s.limit)} reign's limit of ${Math.round(s.limit / 60)} minutes runs out (most end sooner), the chroniclers crown the realm with the most prestige.</p>
    <label class="f">Your rivals <span class="note">· meet them and Realm shows their real aim</span></label><div class="list">${rivals.map(o => `<div class="item${o.alive ? '' : ' done'}"><img class="portrait" src="${img('ruler_' + rulerIdx(o))}" alt=""><span class="t"><b>${esc(o.ruler)} of ${esc(o.name)}</b>${o.alive ? (RIVAL_PLAN[o.personality] ?? '') + (rulerOf(o) ? ' Scouts will tell you their ruler\'s trait.' : '') : 'Their keep has fallen.'}</span></div>`).join('')}</div>
    <label class="f">How you will be guided</label><div class="item"><img class="ic" src="${img('ui_goal')}" alt=""><span class="t">The <b style="display:inline">mission banner</b> shows your next goal. Tap it for the action.</span></div></details></div>
    <div class="stack"><button class="btn go" data-s="brief-go">${fresh ? 'Begin · ' + esc(M.chapterInfo(0,s).title) : 'Back to the realm'}</button></div>`;
}
function raceHtml(s: State, r: M.Race) {
  const row = (x: M.RoadRace) => `<div class="rrow"><img src="${img(M.ROADS[x.road].icon)}" alt=""><div class="grow"><b>${M.ROADS[x.road].name}</b><div class="rl"><span>You</span><b>${esc(x.meTxt)}</b></div><div class="bar"><u style="width:${pct(x.me)}%"></u></div>${x.rivalId >= 0 ? `<div class="rl"><span>${esc(s.kingdoms[x.rivalId].name)}</span><b>${esc(x.rivalTxt)}</b></div><div class="bar r"><u style="width:${pct(x.rival)}%"></u></div>` : ''}</div></div>`;
  const eta = (t: M.Threat) => M.etaText(t);
  // who could win first: every realm far enough along to win, soonest first, and you
  const list = r.threats.slice(0, 3).map(t => ({ ...t, me: false })).concat(r.mine ? [{ ...r.mine, me: true }] : []).sort((a, b) => a.secs - b.secs);
  const th = list.length ? `<div class="threats">${list.map(t => `<div class="th${t.me ? ' me' : ''}"><img src="${img(M.ROADS[t.road].icon)}" alt=""><b>${t.me ? 'You' : esc(s.kingdoms[t.k].name)}: ${esc(t.txt)}</b><em>${eta(t)}</em></div>`).join('')}</div><p class="note" style="margin:0 0 4px">Estimated time to victory at the present pace, averaged over the last minute or so; the range shows how much it has wobbled.</p>` : '';
  const a = r.alert, d = r.danger;
  return `<div class="verdict v-${r.verdict}"><b>${VERDICT[r.verdict]}</b><span>${esc(r.headline)}</span></div>${th}${r.roads.map(row).join('')}${r.clock ? `<p class="note" style="margin:6px 0 0">${esc(r.clock)}</p>` : ''}
    ${a ? `<button class="item urgent" data-s="mgo:alert" id="mp-alert" style="margin-top:8px"><span class="mk">!</span><span class="t"><b>${esc(a.goal)}</b>${esc(a.why)}<i class="go">Show me ›</i></span></button>` : `<p class="note" style="margin:6px 0 0">${r.verdict === 'behind' ? 'No rival is close to winning yet. Press on with your objectives to close the gap.' : 'No rival is close to winning. Keep to your objectives.'}</p>`}
    ${r.league ? `<p class="league${s.kingdoms.some(o => o.alive && o.ai.wary && o.ai.wary.k === 0) ? ' hot' : ''}" style="margin-top:8px">${esc(r.league)}</p>` : ''}
    ${d ? `<label class="f">Danger at home</label><button class="item${d.level >= 2 ? ' urgent' : ''}" data-s="mgo:danger" id="mp-danger"><span class="mk">!</span><span class="t"><b>${esc(d.goal)}</b>${esc(d.why)}<i class="go">Show me ›</i></span></button>` : ''}`;
}
export function missionPageHtml(s: State): string {
  // Closing the page cancels any unresolved road switch. Rerenders on the same page keep it armed.
  if (!document.querySelector('#screen [data-s="mis-close"]')) roadAsk.r = '';
  mflags.opened = true; const ms = M.missionState(s), r = M.race(s), k = s.kingdoms[0];
  const objHtml = (o: M.ObjView, first: boolean) => o.done || o.skipped ? `<div class="item done"><span class="mk">${o.done ? '✓' : '–'}</span><span class="t"><b>${esc(o.label)}</b>${o.skipped ? 'Set aside.' : ''}</span></div>`
    : `<div class="orow"><button class="item${first ? ' sel' : ''}" data-s="mgo:${o.id}" id="mp-${o.id}"><span class="mk">${first ? '➤' : '○'}</span><span class="t"><b>${esc(o.label)}${o.txt ? ` <em>${esc(o.txt)}</em>` : ''}</b>${esc(o.why)}<div class="bar y"><u style="width:${pct(o.frac)}%"></u></div><i class="go">Show me where ›</i></span></button>${o.canSkip ? `<button class="btn sm" data-s="mskip:${o.id}">Set aside${o.opt || ms.passed?.includes(ms.ch) ? '' : '<br>Lose reward'}</button>` : ''}</div>`;
  const progress = M.chapterProgress(s);
  const chapters = Array.from({ length: M.CHAPTER_COUNT }, (_, i) => { const c = M.chapterInfo(i,s); const done = ms.chDone.includes(i), cur = i === ms.ch, passed = ms.passed?.includes(i); const tag = done ? '<span class="pill pact">DONE</span>' : cur ? `<span class="pill war">NOW</span>${progress.total ? `<span class="chapter-count">${progress.done}/${progress.total}</span>` : ''}` : passed ? '<span class="pill">PASSED</span>' : '<span class="pill peace">LATER</span>';
    let body = '';
    if (cur) { const objs = M.chapterObjectives(s, i); let first = true; body = `<p class="note chapter-intro" style="margin:2px 0 6px">${esc(c.intro)}</p><div class="list">${objs.map(o => { const h = objHtml(o, first && !o.done && !o.skipped); if (!o.done && !o.skipped) first = false; return h; }).join('')}</div>${i >= 3 && !ms.road ? '<p class="note" style="margin:6px 0 0">The milestones of your road appear here once you have chosen it.</p>' : ''}`; }
    else if (!done) body = `<p class="note" style="margin:2px 0 0">${esc(c.intro)}</p>`;
    return `<div class="chap${cur ? ' cur' : ''}"><label class="f">Chapter ${i + 1} · ${esc(c.title)} ${tag}</label>${body}${c.reward ? `<p class="note chapter-pay" style="margin:4px 0 0">${passed ? 'No reward. You set aside a required objective.' : `${done ? 'Reward received' : 'Reward'}: ${c.reward}.`}</p>` : i === M.CHAPTER_COUNT - 1 ? '<p class="note chapter-pay" style="margin:4px 0 0">Reward: the crown.</p>' : ''}</div>`; }).join('');
  const canChoose = M.roadOpen(s), wait = M.roadWait(s);
  const next = nextObjective(s, M.activeObjectives(s, 2));
  const opening = next?.urgent || r.verdict === 'danger' ? undefined : firstMove(s);
  const jump = opening ? `<button class="btn sm go" data-s="mgo:personal" id="mission-next" style="flex:1;margin-right:8px">Show · ${opening.label} ›</button>` : next ? `<button class="btn sm go" data-s="mgo:${next.id}" id="mission-next" style="flex:1;min-width:0;margin-right:8px">
    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${next.urgent ? '⚠' : 'Next ·'} ${esc(next.label)}</span> ›</button>` : '';
  const offer = M.patronOffer(s);
  const roads = `<section class="mission-roads"><label class="f">Your road to victory${wait ? ' · Pledged for ' + fmtTime(wait) : ''}${ms.road ? '' : canChoose ? ' <span class="pill war">CHOOSE ONE</span>' : ''}</label>${offer ? `<p class="note">${esc(offer)}</p>` : ''}<div class="list">${M.ROAD_ORDER.map(rd => { const R = M.ROADS[rd], on = ms.road === rd;
    return `<button class="item${on ? ' sel' : ''}" data-s="road:${rd}" id="road-${rd}" ${canChoose && !wait && !on ? '' : 'disabled'}><img class="ic" src="${img(R.icon)}" alt=""><span class="t"><b>${R.name}${on ? ' <span class="pill pact">YOUR ROAD</span>' : ''}</b>${R.win} ${R.needs}${canChoose && !wait && !on ? (roadAsk.r === rd && performance.now() - roadAsk.at < 6000 ? `<i class="go" style="color:#b3312a">${ms.road ? `Tap again to switch. Loyalty target −${ROAD_PERK.switchLoy}, recovering 3 per minute.` : 'Tap again to pledge for one minute.'} ›</i>` : `<i class="go">${ms.road ? `Switch road · −${ROAD_PERK.switchLoy} loyalty target ›` : 'Choose this road ›'}</i>`) : ''}</span></button>`; }).join('')}</div>${canChoose ? (ms.road ? '<p class="note" style="margin:6px 0 0">Each choice lasts at least one minute. Switching replaces the perk and temporarily lowers the loyalty target.</p>' : '') : '<p class="note" style="margin:6px 0 0">Choose a road in chapter 3 or after four minutes, whichever comes first. Your opening leaves all three roads open.</p>'}<p class="mission-tie note">If time runs out, prestige decides.</p></section>`;
  const am = s.amb ? AMB[s.amb.id] : null;
  const side = am ? `<label class="f">Side goal from your court</label><div class="item"><img class="ic" src="${img('ui_goal')}" alt=""><span class="t"><b>${esc(am.label(s.amb!.target))} <em>${Math.min(am.cur(s, k), s.amb!.target)}/${s.amb!.target}</em></b>Optional. Reward: ${ambReward(am) || 'prestige'}. It lapses in ${fmtTime(Math.max(0, (s.amb!.until ?? s.time) - s.time))}.</span></div>` : '';
  return `<div class="mbar">${jump}<button class="btn sm skipb" data-s="mis-close">Close ›</button></div><h1 class="mission-title" style="font-size:30px">Your mission<small>${ERA_NAMES[k.era]} · ${fmtTime(s.time)} of ${fmtTime(s.limit)}<span>. Win by sword, spire or book. If time runs out, prestige decides.</span></small></h1>
    ${sagaInvite(s, 'mission')}
    <div class="mcols"><div class="panel parch">${challengeHtml(s)}<section class="standings"><label class="f" style="margin-top:0">Who is winning</label>${raceHtml(s, r)}</section></div>
    <div class="panel parch">${canChoose ? roads : ''}${chapters}${canChoose ? '' : roads}${side}</div></div>
    <div class="stack"><button class="btn go" data-s="mis-close">Back to the realm</button><button class="btn" data-s="brief">Read the briefing again</button></div>`;
}
export function endReportHtml(s: State): string {
  const e = M.endReport(s);
  const DID: Record<string, string> = { conquest: s.kingdoms[0].alive ? (s.kingdoms.some(o => o.alive && o.vassalOf === 0) ? 'saw every rival fallen or sworn' : 'outlasted every other court') : 'captured your keep', cathedral: 'raised the Great Cathedral through all five stages', learning: 'completed The Flowering' }; const who = e.winner === 'You' ? 'You' : esc(e.winner);
  const head = `<div class="row" style="align-items:center"><img src="${img(e.icon)}" width="44" height="44" alt=""><p style="margin:0"><b>${e.road === 'prestige' ? `${who} won on prestige.` : `${who} won by the ${e.roadName}.`}</b> ${e.road === 'prestige' ? 'Nobody finished a road before the chroniclers closed their books.' : `${e.won ? 'You' : 'They'} ${DID[e.road]}.`}${e.myRoad ? (e.myRoad === e.road && e.won ? '' : ` You pledged to the ${M.ROADS[e.myRoad].name}.`) : e.won ? ' You won without a pledge.' : ' You made no pledge.'}</p></div>`;
  const table = `<label class="f">How far each realm got</label><div class="endt"><div class="h"><span></span>${M.ROAD_ORDER.map(r => `<span><img src="${img(M.ROADS[r].icon)}" alt="${M.ROADS[r].name}"></span>`).join('')}</div>${e.rows.map(row => `<div class="${row.winner ? 'win' : ''}"><span><b>${esc(row.name)}</b>${row.alive ? '' : ' †'}<small>prestige ${row.prestige}</small></span>${M.ROAD_ORDER.map((r, i) => `<span><u><u style="width:${pct(row.v[r])}%"></u></u><small>${esc(row.txt[i].replace(' rival keeps taken', ' keeps taken').replace(/, \d+ fell to others/, '').replace(/ of \d+ studies/, ' studies').replace(', building', '').replace(', awaiting gold', ''))}</small></span>`).join('')}</div>`).join('')}</div>`;
  const chaps = `<label class="f">Your chapters</label><div class="chaps">${e.chapters.map((c, i) => `<span class="${c.done ? 'ok' : c.current ? 'cur' : ''}">${c.done ? '✓' : c.current ? '➤' : '○'} ${i + 1}. ${esc(c.title)}${c.passed ? ' · no reward' : ''}${c.current && c.total ? ` (${c.n}/${c.total})` : ''}</span>`).join('')}</div>`;
  const tip = `<section class="next-reign"><label class="f">For next time</label><p>${esc(e.tip)}</p></section>`;
  return sagaResult(s) + (e.won ? head + table + chaps + tip : tip + head + table + chaps);
}
