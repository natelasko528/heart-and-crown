import { app, img, inputHtml } from './app';
import { newGame, step, State, canPlace, prestige, fmtTime, victoryInfo, companiesOf } from './sim/sim';
import './sim/ai';
import { DT, B, ERA_NAMES } from './sim/data';
import { initRender, draw, screenToTile, centerOn, clampCam, resetVisuals, viewSize, renderDebug, fitKnown } from './render';
import { bootProgress, bootTitleUp, bootReady, whenReady, preloadArt, bootAlive, bootSlow, bootFailed } from './boot';
import { initUI, refresh, resetUI, closeSheet, openTab, say, mapTap, noteMapTap, boxSelect, selectArmy, hoverAt, isWide, cardNow, keepArrow } from './ui';
import { sfx, music, audioAway } from './audio';
import './sim/missions';
import { briefingHtml, missionPageHtml, endReportHtml, missionGo, setMissionPage, roadAsk } from './missionui';
import { ownProgress } from './sim/missions';
import { chooseRoad, skipObjective, Road } from './sim/missions';
import { registerServiceWorker, initLifecycle, haptic } from './platform';
import { loadSettings, saveSettings, deleteAllData, settingsHtml, aboutHtml, privacyHtml, KEYS } from './settings';

const SAVE = KEYS.save; const $ = (id: string) => document.getElementById(id)!;
const screen = $('screen'); let endShown = false;
loadSettings();
function save() { const s = app.s; if (!s) return; try { if (s.over) localStorage.removeItem(SAVE); else { localStorage.setItem(SAVE, JSON.stringify(s)); localStorage.setItem(SPEED, String(app.speed > 0 ? app.speed : speedAway > 0 ? speedAway : 1)); } } catch { } } // round 8: the speed you were playing at comes back with the save
const SPEED = 'hc_speed'; const savedSpeed = () => { try { const v = +(localStorage.getItem(SPEED) || 1); return v === 2 || v === 3 ? v : 1; } catch { return 1; } };
// ---- saves: a damaged save, or one from another version of the game, never crashes the game. It is moved aside
//      (hc_save_v1_unreadable, erased by "Delete all save data"), the title says so once, and a new realm can start.
let saveNote = '';
const SAVE_GONE = 'Your saved realm could not be read (it may be damaged, or from another version of the game), so it has been set aside. A new realm awaits.';
function setAside(raw: string, why = SAVE_GONE) { try { if (!localStorage.getItem(KEYS.unreadable)) localStorage.setItem(KEYS.unreadable, raw); /* keep the first set-aside copy: a later bad save never overwrites it */ localStorage.removeItem(SAVE); } catch { try { localStorage.removeItem(SAVE); } catch { } } saveNote = why; console.warn('save set aside:', why); }
function looksLikeSave(j: any): boolean { const k = j?.kingdoms?.[0]; return !!k && typeof k.era === 'number' && Array.isArray(k.techs) && Array.isArray(j.buildings) && Array.isArray(j.companies) && typeof j.time === 'number' && typeof j.w === 'number' && typeof j.h === 'number' && j.w * j.h > 0; }
function loadSave(): State | null {
  let raw: string | null = null; try { raw = localStorage.getItem(SAVE); } catch { return null; } if (!raw) return null;
  let j: any; try { j = JSON.parse(raw); } catch { setAside(raw); return null; }
  if (!j || typeof j !== 'object') { setAside(raw); return null; }
  if (j.over) return null;
  if (j.v !== 1) { setAside(raw, typeof j.v === 'number' && j.v > 1 ? 'Your saved realm was made by a newer version of the game and cannot be continued here. It has been set aside.' : SAVE_GONE); return null; }
  if (!looksLikeSave(j)) { setAside(raw); return null; }
  return j;
}
/** Continue a saved realm, after a trial run on a copy: if the copy cannot even take a few steps the save is set aside. */
function continueSave(sv: State) {
  const raw = JSON.stringify(sv);
  try { const probe = JSON.parse(raw) as State; for (let i = 0; i < 3; i++) step(probe); start(sv); app.speed = savedSpeed(); }
  catch (e) { console.error(e); app.s = null; setAside(raw); title(); }
}
function show(html: string, bg: string) { screen.style.backgroundImage = `url(${img(bg)})`; screen.innerHTML = inputHtml(`<div class="shade">${html}</div>`); screen.classList.add('on'); screen.scrollTop = 0; requestAnimationFrame(scrollCue); }
/** Round 8: a page taller than the screen says so: a fade with 'More below' that goes once the end is reached. */
function scrollCue() { const sh = screen.querySelector('.shade'); if (!sh || !screen.classList.contains('on') || screen.scrollHeight <= screen.clientHeight + 6) return; sh.insertAdjacentHTML('beforeend', '<div class="scrollcue" id="scrollcue" aria-hidden="true"><span>▾ More below</span></div>'); cueUpdate(); }
function cueUpdate() { const c = document.getElementById('scrollcue'); if (c) c.classList.toggle('off', screen.scrollTop + screen.clientHeight >= screen.scrollHeight - 12); }
screen.addEventListener('scroll', cueUpdate, { passive: true });
function hide() { screen.classList.remove('on'); screen.innerHTML = ''; }
// ---- missions: the briefing before the map appears, and the mission page (both pause the realm while they are open) ----
let pending: State | null = null; // a new realm waiting behind its briefing
function briefing(s: State, fresh: boolean) { show(briefingHtml(s, fresh), 'screen_newgame'); }
let pageCard = '';
function missionPage() { const s = app.s; if (!s) return; pageCard = cardNow(); const y = screen.classList.contains('on') ? screen.scrollTop : 0; show(missionPageHtml(s), 'screen_chronicle'); screen.scrollTop = y; }
function backToRealm() { hide(); app.ui++; refresh(); }
setMissionPage(missionPage);
function start(s: State) { app.s = s; endShown = false; app.speed = 1; closeSheet(); resetVisuals(); resetUI(); app.flags = { moved: 0, breakdown: false, realm: false }; app.cam.z = innerWidth < 500 ? 1.15 : isWide() && innerWidth >= 1280 ? 1.05 : 0.95; if (innerWidth >= 600) app.cam.z = Math.max(1, Math.min(1.9, 1.4 * fitKnown(s, innerWidth - (innerWidth >= 900 ? 390 : 0), innerHeight - 110))); /* tablets and desktops: the known land fills the view */ const k = s.kingdoms[0]; centerOn(k.hx, k.hy); hide(); refresh(); music.setState(musicState(s)); }

// what the score should know about the realm: war, danger close to home, calamity
function musicState(s: State) {
  const k = s.kingdoms[0]; let danger = companiesOf(s, 0).some(c => s.time - c.fight < 2) || s.companies.some(c => c.owner !== 0 && (c.owner < 0 || s.war[0][c.owner]) && Math.hypot(c.x - k.hx, c.y - k.hy) < 7);
  if (!danger) for (const key in k.warn) if (key.startsWith('atk') && s.time - k.warn[key] < 21) { danger = true; break; }
  return { screen: 'game' as const, era: k.era, war: s.war[0].some(v => v), danger, calamity: s.time < k.famineUntil || s.time < k.plagueUntil || k.loyalty < 25 };
}
function title() {
  app.s = null; const sv = loadSave(); music.setState({ screen: 'title' }); const note = saveNote; saveNote = '';
  show(`<h1>Hearth &amp; Crown<small>Raise a hamlet into a kingdom. Outbuild, outthink or outfight your rivals.</small></h1>
    ${note ? `<div class="panel parch" id="save-note"><p style="margin:0">${note}</p></div>` : ''}
    <div class="stack">${sv ? `<button class="btn go" data-s="continue">Continue your reign<small>${sv.kingdoms[0].name} · ${ERA_NAMES[sv.kingdoms[0].era]}, ${fmtTime(sv.time)}${savedSpeed() > 1 ? ` · ${savedSpeed()}×` : ''}</small></button>` : ''}
    <button class="btn ${sv ? '' : 'go'}" data-s="new">New realm</button>
    <div class="row"><button class="btn grow" data-s="sound">Sound: ${app.settings.sound ? 'on' : 'off'}</button><button class="btn grow" data-s="music">Music: ${app.settings.music > 0 ? 'on' : 'off'}</button></div>
    <div class="row"><button class="btn grow" data-s="settings" id="title-settings">Settings</button><button class="btn grow" data-s="about" id="title-about">About &amp; privacy</button></div></div>`, 'screen_title');
}
const opts = { pace: 'standard' as 'short' | 'standard' | 'long', difficulty: 1, size: 'small' as 'small' | 'medium' | 'large', seed: Math.floor(Math.random() * 99999) + 1, tutorial: (() => { try { return !localStorage.getItem('hc_tut_done'); } catch { return true; } })() };
function newScreen() {
  music.setState({ screen: 'title' });
  const seg = (name: string, items: [string | number, string, string, string][], cur: any) => `<div class="seg">${items.map(([v, ic, l, h]) => `<button data-s="${name}:${v}" class="${cur === v ? 'on' : ''}"><img src="${img(ic)}" alt="">${l}<small>${h}</small></button>`).join('')}</div>`;
  show(`<h1 style="font-size:30px">A new realm</h1><div class="panel parch">
    <label class="f" style="margin-top:0">Rivals</label>${seg('diff', [[0, 'diff_0', 'Squire', 'Slow, careless, forgiving'], [1, 'diff_1', 'Knight', 'Plan their towns, unite against a leader'], [2, 'diff_2', 'King', 'Perfect layouts, counter your army']], opts.difficulty)}
    <label class="f">Map</label>${seg('size', [['small', 'size_small', 'Small', '2 rivals'], ['medium', 'size_medium', 'Medium', '3 rivals'], ['large', 'size_large', 'Large', '3 rivals, room to roam']], opts.size)}
    <label class="f">Length of reign</label>${seg('pace', [['short', 'ui_speed', 'Short', 'About 30 min, ends by 40'], ['standard', 'ui_time', 'Standard', 'About 35 to 45 min, ends by 50'], ['long', 'ui_pause', 'Long', 'An hour or more, ends by 110']] as any, opts.pace)}
    <label class="f">Map seed</label><div class="row"><input id="seed" inputmode="numeric" maxlength="6" value="${opts.seed}" style="flex:1;min-height:48px;border-radius:10px;border:1.5px solid #a58c58;padding:0 12px;font:600 17px system-ui;background:#fff7e0;user-select:text;-webkit-user-select:text"><button class="btn" data-s="reseed">Roll</button></div>
    <label class="f">Tutorial</label><div class="seg"><button data-s="tut:1" class="${opts.tutorial ? 'on' : ''}" style="min-height:52px"><span>On</span><small>Three minutes, learn by doing</small></button><button data-s="tut:0" class="${opts.tutorial ? '' : 'on'}" style="min-height:52px"><span>Off</span><small>I know my way</small></button></div>
    </div><div class="stack"><button class="btn go" data-s="start">Raise the banner</button><button class="btn" data-s="title">Back</button></div>`, 'screen_newgame');
}
// ---- settings, about, privacy: full-screen pages over the title or the realm (the realm waits while they are open) ----
let pageFrom: 'title' | 'game' = 'title', delAsk = 0, setNote = '';
function settingsPage(keepScroll = false) { const y = keepScroll ? screen.scrollTop : 0; show(settingsHtml({ confirming: delAsk > 0, inGame: !!app.s, note: setNote }), app.s ? 'screen_chronicle' : 'screen_title'); screen.scrollTop = y; }
function aboutPage() { show(aboutHtml(!!app.s), app.s ? 'screen_chronicle' : 'screen_title'); }
function privacyPage() { screen.style.backgroundImage = 'none'; screen.innerHTML = privacyHtml(); screen.classList.add('on'); screen.scrollTop = 0; }
function openSettings() { pageFrom = app.s ? 'game' : 'title'; delAsk = 0; setNote = ''; settingsPage(); }
function openAbout() { pageFrom = app.s ? 'game' : 'title'; aboutPage(); }
function leavePage() { if (pageFrom === 'game' && app.s) backToRealm(); else title(); }
function endScreen(s: State) {
  const o = s.over!, w = s.kingdoms[o.winner], won = o.winner === 0, k = s.kingdoms[0];
  const bg = !won ? 'screen_defeat' : o.type === 'conquest' ? 'screen_conquest' : o.type === 'learning' ? 'screen_learning' : o.type === 'prestige' ? 'screen_prestige' : 'screen_victory';
  const v = victoryInfo(s, k);
  const lesson = won ? '' : o.type === 'cathedral' ? `${ownProgress(s)} A raid on their building site, or a faster quarry and market economy, would have changed this.` : o.type === 'learning' ? `${ownProgress(s)} Their monasteries and universities out-studied yours. Raiding them, or more monasteries of your own in quiet woods, would have slowed The Flowering.` : o.type === 'conquest' ? (k.alive ? 'They took every keep but yours had no answer. Walls, towers and the right counter-troops hold a keep.' : 'Your keep fell. Watchtowers, walls and a company holding at home buy time; spears stop knights, archers stop spears.') : `Your prestige was ${prestige(s, k)} to their ${prestige(s, w)}. People, buildings, studies and cathedral stages all count.`;
  const line = (e: { t: number; text: string; kind: string }) => `<div class="${e.kind}"><b>${fmtTime(e.t)}</b><span>${e.text.replace(/</g, '&lt;')}</span></div>`;
  show(`<h1>${won ? 'Victory' : 'Defeat'}<small>${o.why}</small></h1>
    <div class="panel parch">${endReportHtml(s)}<label class="f">Your reign in numbers</label><p style="margin:0 0 6px">${won ? `Your reign lasted ${fmtTime(o.time)} and ended in the ${ERA_NAMES[k.era]}.` : lesson}</p>
    <div class="kv"><span>People</span><b>${k.pop}</b></div><div class="kv"><span>Buildings raised / lost</span><b>${k.stats.built} / ${k.stats.lost}</b></div><div class="kv"><span>Studies mastered</span><b>${k.techs.length}</b></div><div class="kv"><span>Enemy buildings razed</span><b>${k.stats.razed}</b></div><div class="kv"><span>Companies slain / lost</span><b>${k.stats.kills} / ${k.stats.losses}</b></div><div class="kv tot"><span>Prestige</span><b>${prestige(s, k)}</b></div>
    <label class="f">The chronicle of your reign</label><div class="timeline">${s.log.map(line).join('')}</div></div>
    <div class="stack pin"><button class="btn go" data-s="again">Play again with a new strategy</button><button class="btn" data-s="title">Title</button></div>`, bg);
  (won ? sfx.fanfare : sfx.dirge)(); music.setState({ screen: 'end', won }); try { localStorage.removeItem(SAVE); } catch { }
}
screen.addEventListener('click', ev => {
  const el = (ev.target as HTMLElement).closest('[data-s]') as HTMLElement | null; if (!el) return; const [a, arg] = el.dataset.s!.split(':'); sfx.tap();
  const readSeed = () => { const i = document.getElementById('seed') as HTMLInputElement | null; if (i) opts.seed = Math.max(1, parseInt(i.value.replace(/\D/g, '')) || 1) % 1000000; };
  if (a === 'continue') { const sv = loadSave(); if (sv) whenReady(() => continueSave(sv)); else title(); }
  else if (a === 'new' || a === 'again') { opts.seed = Math.floor(Math.random() * 99999) + 1; if (a === 'again') opts.tutorial = false; newScreen(); }
  else if (a === 'title') title();
  else if (a === 'sound') { app.settings.sound = !app.settings.sound; saveSettings(); title(); }
  else if (a === 'settings') openSettings();
  else if (a === 'set') { const st = app.settings; if (arg === 'sound') st.sound = !st.sound; else if (arg === 'haptics') { st.haptics = st.haptics === false; if (st.haptics) haptic(30); } else if (arg === 'shake') st.shake = st.shake === false; saveSettings(); settingsPage(true); }
  else if (a === 'vol') { const [, which, v] = el.dataset.s!.split(':'); if (which === 'music') app.settings.music = +v; else { app.settings.sfxVol = +v; sfx.done(); } saveSettings(); settingsPage(true); }
  else if (a === 'del-ask') { delAsk = performance.now(); setNote = ''; settingsPage(true); }
  else if (a === 'del-no') { delAsk = 0; settingsPage(true); }
  else if (a === 'del-yes') { if (delAsk > 0 && performance.now() - delAsk > 300) { delAsk = 0; const inGame = !!app.s; app.s = null; pending = null; deleteAllData(); opts.tutorial = true; setNote = inGame ? 'All saved data has been deleted, including the realm you were playing.' : 'All saved data has been deleted from this device.'; pageFrom = 'title'; settingsPage(); } }
  else if (a === 'set-close' || a === 'about-close') { if (a === 'about-close' && screen.dataset.back === 'settings') { screen.dataset.back = ''; settingsPage(); } else leavePage(); }
  else if (a === 'about') { if (screen.querySelector('[data-s="set-close"]')) screen.dataset.back = 'settings'; else { screen.dataset.back = ''; pageFrom = app.s ? 'game' : 'title'; } aboutPage(); }
  else if (a === 'privacy') privacyPage();
  else if (a === 'privacy-close') aboutPage();
  else if (a === 'music') { const st = app.settings as typeof app.settings & { musicWas?: number }; if (st.music > 0) { st.musicWas = st.music; st.music = 0; } else st.music = st.musicWas || 0.75; /* switching back on restores the volume chosen in the menu */ saveSettings(); title(); }
  else if (a === 'diff') { readSeed(); opts.difficulty = +arg; newScreen(); } else if (a === 'size') { readSeed(); opts.size = arg as any; newScreen(); } else if (a === 'pace') { readSeed(); opts.pace = arg as any; newScreen(); } else if (a === 'tut') { readSeed(); opts.tutorial = arg === '1'; newScreen(); }
  else if (a === 'reseed') { opts.seed = Math.floor(Math.random() * 99999) + 1; newScreen(); }
  else if (a === 'start') { readSeed(); try { localStorage.setItem('hc_tut_done', '1'); } catch { } pending = newGame({ pace: opts.pace, seed: opts.seed, size: opts.size, difficulty: opts.difficulty, tutorial: opts.tutorial }); briefing(pending, true); }
  else if (a === 'brief-go') { const g = pending; pending = null; if (g) whenReady(() => { start(g); sfx.horn(); save(); }); else backToRealm(); }
  else if (a === 'brief') { if (app.s) briefing(app.s, false); }
  else if (a === 'mis-close') backToRealm();
  else if (a === 'mgo') { const s = app.s; if (s) { backToRealm(); missionGo(s, arg); refresh(); } }
  else if (a === 'road') { const s = app.s; const t = performance.now(); if (s) { if (roadAsk.r !== arg || t - roadAsk.at > 6000) { roadAsk.r = arg; roadAsk.at = t; missionPage(); } else if (t - roadAsk.at > 450) { roadAsk.r = ''; chooseRoad(s, arg as Road); sfx.horn(); missionPage(); screen.scrollTop = 0; } } } // two taps: the first asks
  else if (a === 'mskip') { const s = app.s; if (s) { skipObjective(s, arg); missionPage(); } }
});

// ---- pointer. Touch: one finger pans, two pinch, a tap selects, a long press drags a box. Mouse: a click selects, places and orders;
//      a left drag on the map pans (so do the middle and right buttons), a right click orders the selected companies (march, attack, guard)
//      or cancels placement, Shift+drag draws a selection box, Shift+click adds to the selection, the wheel zooms at the cursor. ----
const cv = $('c') as HTMLCanvasElement; const ptr = new Map<number, { x: number; y: number }>(); let moved = 0, downAt = 0, pinch = 0, multi = false, lastWhy = 0, lpT = 0, lasso = false, mbtn = 0; // a long press starts a drag-box that selects companies
const tip = $('tip');
function hideTip() { tip.innerHTML = ''; app.hover = null; cv.style.cursor = ''; }
cv.addEventListener('pointerdown', e => { const mouse = e.pointerType === 'mouse'; if (mouse && e.button > 2) return; hideTip(); if (e.isPrimary) ptr.clear(); /* a lost pointerup must not turn the next touch into a pinch */ try { cv.setPointerCapture(e.pointerId); } catch { } ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); clearTimeout(lpT); lasso = false; app.lasso = null; mbtn = mouse ? e.button : 0;
  if (ptr.size === 1) { moved = 0; downAt = performance.now(); multi = false; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (mouse) { if (e.button === 0 && e.shiftKey && app.s && !app.place && !screen.classList.contains('on')) { lasso = true; app.lasso = { x0: x, y0: y, x1: x, y1: y }; } else if (e.button === 0 && app.s) cv.style.cursor = 'grab'; else if (app.s) cv.style.cursor = 'grabbing'; } // Shift+drag is the mouse's drag-box
    else if (app.boxNext && app.s && !app.place && !app.order && !screen.classList.contains('on')) { lasso = true; app.lasso = { x0: x, y0: y, x1: x, y1: y }; } // the Box chip: this drag is a selection box at once
    else lpT = window.setTimeout(() => { if (ptr.size === 1 && moved < 12 && app.s && !app.place && !app.order && !screen.classList.contains('on')) { lasso = true; app.lasso = { x0: x, y0: y, x1: x, y1: y }; haptic(12); sfx.tap(); } }, 420); } else { multi = true; const [a, b] = [...ptr.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
cv.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); // no middle-click auto-scroll
cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !ptr.size) hideTip(); });
function hover(e: PointerEvent) {
  const s = app.s; if (!s || screen.classList.contains('on')) { hideTip(); return; } const r = cv.getBoundingClientRect(), [fx, fy] = screenToTile(e.clientX - r.left, e.clientY - r.top); const h = hoverAt(s, fx, fy); cv.style.cursor = h.cur; tip.innerHTML = inputHtml(h.tip);
  if (h.tip) { const w = tip.offsetWidth, hh = tip.offsetHeight; tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, e.clientX + 14)) + 'px'; tip.style.top = (e.clientY + 18 + hh > innerHeight ? e.clientY - hh - 10 : e.clientY + 18) + 'px'; } }
cv.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') hover(e); return; } if (!app.s) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (lasso && app.lasso && ptr.size === 1) { const r = cv.getBoundingClientRect(); app.lasso.x1 = e.clientX - r.left; app.lasso.y1 = e.clientY - r.top; p.x = e.clientX; p.y = e.clientY; return; } // the box grows; the map stays put
  if (ptr.size === 1) { moved += Math.abs(dx) + Math.abs(dy); if (!(e.pointerType === 'mouse' && moved < 6)) { app.cam.x -= dx / app.cam.z; app.cam.y -= dy / app.cam.z; app.flags.moved += Math.abs(dx) + Math.abs(dy); if (e.pointerType === 'mouse') cv.style.cursor = 'grabbing'; } } // a mouse click that drifts a few pixels is still a click
  p.x = e.clientX; p.y = e.clientY;
  if (ptr.size === 2) { const [a, b] = [...ptr.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const r = cv.getBoundingClientRect(); if (pinch > 0) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinch); pinch = d; app.flags.moved += 30; }
  clampCam();
});
const up = (e: PointerEvent) => { const had = ptr.has(e.pointerId); ptr.delete(e.pointerId); clearTimeout(lpT); const L = lasso ? app.lasso : null; if (L) app.boxNext = false; lasso = false; app.lasso = null; const mouse = e.pointerType === 'mouse'; if (mouse) cv.style.cursor = ''; if (!had || !app.s) return;
  if (L && Math.abs(L.x1 - L.x0) + Math.abs(L.y1 - L.y0) > 28) { noteMapTap(e.clientX, e.clientY); boxSelect(app.s, L.x0, L.y0, L.x1, L.y1); refresh(); return; } // a press that never moved is still a tap
  if (ptr.size === 0 && !multi && moved < (mouse ? 6 : 12) && performance.now() - downAt < 4000) { const r = cv.getBoundingClientRect(); noteMapTap(e.clientX, e.clientY); if (mouse && mbtn === 2) rightClick(e.clientX - r.left, e.clientY - r.top); else if (!mouse || mbtn === 0) tap(e.clientX - r.left, e.clientY - r.top, mouse && (e.shiftKey || e.ctrlKey || e.metaKey)); } };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); clearTimeout(lpT); lasso = false; app.lasso = null; });
// the wheel zooms at the cursor; a trackpad pinch arrives as a wheel with Ctrl held and small steps
cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(), d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY; zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-Math.max(-300, Math.min(300, d)) * (e.ctrlKey ? 0.012 : 0.0016))); clampCam(); hideTip(); }, { passive: false });
function zoomAt(px: number, py: number, f: number) { const c = app.cam, z0 = c.z, z1 = Math.max(0.34, Math.min(innerWidth >= 600 ? 2 : 1.5, z0 * f)); const wx = px / z0 + c.x, wy = py / z0 + c.y; c.z = z1; c.x = wx - px / z1; c.y = wy - py / z1; }
function tap(px: number, py: number, add = false) {
  const s = app.s!; const [fx, fy] = screenToTile(px, py); const tx = Math.floor(fx), ty = Math.floor(fy); if (tx < 0 || ty < 0 || tx >= s.w || ty >= s.h) return; sfx.tap();
  if (app.place) { const why = canPlace(s, s.kingdoms[0], app.place.type, tx, ty); if (!why) { app.place.x = tx; app.place.y = ty; } else if (performance.now() - lastWhy > 900) { lastWhy = performance.now(); say(`Can't build there: ${why.toLowerCase()}.`, 'warn'); sfx.deny(); } app.ui++; refresh(); return; }
  mapTap(s, fx, fy, false, add); // selection, orders, attacks, and looking at things: see ui.ts
  app.ui++; refresh();
}
/** Right click: cancels a placement or a waiting order; with companies selected it orders them where you clicked (march, attack, guard, go home). */
function rightClick(px: number, py: number) {
  const s = app.s!; if (app.place || app.order) { app.place = null; app.order = null; app.ui++; refresh(); sfx.tap(); return; }
  if (!app.sel.length) return; const [fx, fy] = screenToTile(px, py); if (fx < 0 || fy < 0 || fx >= s.w || fy >= s.h) return; sfx.tap(); mapTap(s, fx, fy, true); app.ui++; refresh();
}
// ---- keyboard (desktop and tablets with a keyboard): Space pause, 1 2 3 speed, B build, T or Shift+A army, L learn, R realm, M menu,
//      Esc closes what is open (then the menu), arrows and W A S D pan, + and - zoom, H home, Enter confirms a placement or the steward's Go on ----
const held = new Set<string>(); const PAN: Record<string, [number, number]> = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
const press = (sel: string) => { const el = document.querySelector(sel) as HTMLElement | null; if (el && !el.hasAttribute('disabled')) el.click(); };
const typing = (t: EventTarget | null) => { const el = t as HTMLElement | null; return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable); };
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !typing(e.target) && app.s && !screen.classList.contains('on')) { e.preventDefault(); if (!e.repeat) selectArmy(app.s); refresh(); return; } // Ctrl+A: the whole army
  if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return; const key = e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase(), pageOn = screen.classList.contains('on');
  if (key === 'escape') { if (!e.repeat && androidBack()) e.preventDefault(); return; }
  if (!app.s || pageOn) return;
  const tabs: Record<string, string> = { b: 'build', t: 'army', l: 'learn', r: 'realm', m: 'menu' }; if (e.shiftKey && key === 'a') { press('#nav-army'); e.preventDefault(); return; }
  if (key === ' ' || key === 'spacebar') { e.preventDefault(); if (!e.repeat) press('#clock'); }
  else if (key === '1' || key === '2' || key === '3') { if (!e.repeat) press(`[data-a="speed:${key}"]`); }
  else if (tabs[key] && !e.repeat) { press('#nav-' + tabs[key]); e.preventDefault(); }
  else if (key === 'h' && !e.repeat) press('#home');
  else if (key === 'enter' && !e.repeat && (app.place ? app.place.x >= 0 : !!document.querySelector('#tut [data-a="tutnext"]'))) { e.preventDefault(); press(app.place ? '#confirm' : '#tut [data-a="tutnext"]'); } // Enter: confirm the chosen tile, or carry on with the steward
  else if (key === '+' || key === '=' || key === '-' || key === '_') { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, key === '+' || key === '=' ? 1.15 : 1 / 1.15); clampCam(); }
  else if (PAN[key]) { e.preventDefault(); held.add(key); }
});
addEventListener('keyup', e => { held.delete(e.key.toLowerCase()); if (e.key === ' ' && !typing(e.target) && app.s) e.preventDefault(); /* a focused button must not also "click" on Space */ });
addEventListener('blur', () => held.clear());
/** Held pan keys move the map in the frame loop: about 900 screen pixels a second, double with Shift. */
function keyPan(dt: number) { if (!held.size || !app.s || screen.classList.contains('on')) return; let vx = 0, vy = 0; for (const k of held) { const d = PAN[k]; if (d) { vx += d[0]; vy += d[1]; } } if (!vx && !vy) return; const v = (shiftDown ? 1800 : 900) * dt / app.cam.z; app.cam.x += vx * v; app.cam.y += vy * v; app.flags.moved += Math.abs(vx * v) + Math.abs(vy * v); clampCam(); }
let shiftDown = false; addEventListener('keydown', e => { shiftDown = e.shiftKey; }); addEventListener('keyup', e => { shiftDown = e.shiftKey; });
void B; void viewSize;

// ---- main loop: fixed-step simulation, rendering every frame ----
let lastT = 0, acc = 0, uiT = 0, saveT = 0, lastUi = -1, musT = 0;
let frameErrs = 0;
function frame(t: number) { requestAnimationFrame(frame); try { frameBody(t); frameErrs = 0; } catch (e) { if (frameErrs++ < 5) console.error(e); } }
function frameBody(t: number) {
  const dt = Math.min(0.1, (t - lastT) / 1000 || 0); lastT = t; const s = app.s; keyPan(dt);
  if (s && !s.over && !screen.classList.contains('on')) { acc += dt * app.speed; let n = 0; while (acc >= DT && n++ < 12) { step(s); acc -= DT; } if (n >= 12) acc = 0; }
  if (!screen.classList.contains('on')) draw(dt, t / 1000); // nothing to paint behind a full-screen page
  if (s && screen.classList.contains('on') && screen.querySelector('[data-s="mis-close"]')) { const ck = cardNow(); if (ck && ck !== pageCard) backToRealm(); }   // a decision card or notice arrived behind the mission page: bring the map and the card back
  if (s) keepArrow(s, screen.classList.contains('on') || !!s.over);
  if (s) { uiT += dt; if (uiT > 0.25 || lastUi !== app.ui) { uiT = 0; lastUi = app.ui; refresh(); } saveT += dt; if (saveT > 5) { saveT = 0; save(); } musT += dt; if (musT > 1 && !s.over) { musT = 0; music.setState(musicState(s)); }
    if (s.over && !endShown) { endShown = true; setTimeout(() => endScreen(s), 900); } }
}
// ---- the app in the background: save at once, pause the realm and the sound. Back within a few seconds, it carries on;
//      after longer it stays paused until the player resumes it, so no raid lands unseen.
let awayAt = 0, speedAway = -1;
initLifecycle({
  background() { save(); audioAway(true); awayAt = performance.now(); if (app.s && !app.s.over && app.speed > 0) { speedAway = app.speed; app.speed = 0; app.ui++; } },
  foreground() { audioAway(false); const s = app.s; if (s && speedAway > 0 && app.speed === 0) { if (performance.now() - awayAt < 5000) app.speed = speedAway; else say('Paused while you were away. Tap 1× to carry on.', 'info'); app.ui++; } speedAway = -1; lastT = 0; },
  back: androidBack,
});
/** Android back: close whatever is open, step back through pages, open the menu on the bare map. Never leaves a realm. */
function androidBack(): boolean {
  const s = app.s, on = screen.classList.contains('on'), sv = (sel: string) => !!screen.querySelector(sel);
  if (on) {
    if (sv('[data-s="privacy-close"]')) aboutPage();
    else if (sv('[data-s="about-close"]')) { if (screen.dataset.back === 'settings') { screen.dataset.back = ''; settingsPage(); } else leavePage(); }
    else if (sv('[data-s="set-close"]')) { if (delAsk) { delAsk = 0; settingsPage(true); } else leavePage(); }
    else if (sv('[data-s="mis-close"]')) backToRealm();
    else if (sv('[data-s="brief-go"]')) { if (pending) { pending = null; newScreen(); } else backToRealm(); }
    else if (sv('[data-s="start"]')) title();
    else if (sv('[data-s="again"]')) title();        // the end-of-reign report: the reign is over
    else if (s) return true;
    else return false;                              // the title screen: let the app go to the background
    sfx.tap(); return true;
  }
  if (!s) return false;
  if (app.place || app.order || app.selB || app.breakdown || app.tab || app.sel.length || app.selE || app.ask) {
    if (app.tab && !app.place && !app.order && !app.selB && !app.breakdown) closeSheet();
    else { app.place = null; app.order = null; app.selB = 0; app.breakdown = ''; app.ask = null; if (!app.tab) { app.sel = []; app.selC = 0; app.selE = 0; } }
    app.ui++; refresh(); sfx.tap(); return true;
  }
  openTab('menu'); app.ui++; refresh(); sfx.tap(); return true;
}
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, e => e.preventDefault());
// phones: no long-press menu on the map, no page rubber-banding from drags that start outside a scrolling panel (iOS before 16 ignores overscroll-behavior)
document.getElementById('app')!.addEventListener('contextmenu', e => e.preventDefault()); // a right click is an order, not a browser menu
const scrolls = (el: Element | null): boolean => { for (; el && el !== document.body; el = el.parentElement) { if (el.tagName === 'INPUT') return true; const o = getComputedStyle(el); if ((/auto|scroll/.test(o.overflowY) && el.scrollHeight > el.clientHeight + 1) || (/auto|scroll/.test(o.overflowX) && el.scrollWidth > el.clientWidth + 1)) return true; } return false; };
document.addEventListener('touchmove', e => { if (e.cancelable && !scrolls(e.target as Element | null)) e.preventDefault(); }, { passive: false });
addEventListener('blur', () => ptr.clear());
initUI({ quit: title, save, missions: missionPage, briefing: () => { if (app.s) briefing(app.s, false); }, settings: openSettings, about: openAbout });
// the title appears as soon as this script runs; the map art (most of the download) loads behind it
title(); bootAlive(); bootTitleUp(); requestAnimationFrame(frame); preloadArt();
const loadMap = () => { initRender(cv, bootProgress, bootSlow).then(bootReady, e => { console.warn('map art failed', e); bootFailed(loadMap); }); };
loadMap();
// offline play; an update that arrived last time is applied now, but only before the player has touched anything
let touched = false; addEventListener('pointerdown', () => { touched = true; }, { capture: true, once: true });
registerServiceWorker(() => !app.s && !pending && !touched);
import * as simApi from './sim/sim';
(window as any).__hc = { app, step, newGame, sim: simApi, center: centerOn, render: renderDebug, back: androidBack };
