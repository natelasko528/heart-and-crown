import { app, img } from './app';
import { newGame, step, State, canPlace, prestige, fmtTime, victoryInfo, companiesOf } from './sim/sim';
import './sim/ai';
import { DT, B, ERA_NAMES } from './sim/data';
import { initRender, draw, screenToTile, centerOn, clampCam, resetVisuals, viewSize, renderDebug } from './render';
import { bootProgress, bootTitleUp, bootReady, whenReady, preloadArt, bootAlive, bootSlow, bootFailed } from './boot';
import { initUI, refresh, resetUI, closeSheet, say, mapTap, noteMapTap, boxSelect } from './ui';
import { sfx, music } from './audio';
import './sim/missions';
import { briefingHtml, missionPageHtml, endReportHtml, missionGo, setMissionPage, roadAsk } from './missionui';
import { ownProgress } from './sim/missions';
import { chooseRoad, skipObjective, Road } from './sim/missions';
import { registerServiceWorker } from './platform';

const SAVE = 'hc_save_v1'; const $ = (id: string) => document.getElementById(id)!;
const screen = $('screen'); let endShown = false;
try { Object.assign(app.settings, JSON.parse(localStorage.getItem('hc_settings') || '{}')); } catch { }
function save() { const s = app.s; if (!s) return; try { if (s.over) localStorage.removeItem(SAVE); else localStorage.setItem(SAVE, JSON.stringify(s)); } catch { } }
function loadSave(): State | null { try { const j = JSON.parse(localStorage.getItem(SAVE) || 'null'); return j && j.v === 1 && !j.over ? j : null; } catch { return null; } }
function show(html: string, bg: string) { screen.style.backgroundImage = `url(${img(bg)})`; screen.innerHTML = `<div class="shade">${html}</div>`; screen.classList.add('on'); screen.scrollTop = 0; }
function hide() { screen.classList.remove('on'); screen.innerHTML = ''; }
// ---- missions: the briefing before the map appears, and the mission page (both pause the realm while they are open) ----
let pending: State | null = null; // a new realm waiting behind its briefing
function briefing(s: State, fresh: boolean) { show(briefingHtml(s, fresh), 'screen_newgame'); }
function missionPage() { const s = app.s; if (!s) return; const y = screen.classList.contains('on') ? screen.scrollTop : 0; show(missionPageHtml(s), 'screen_chronicle'); screen.scrollTop = y; }
function backToRealm() { hide(); app.ui++; refresh(); }
setMissionPage(missionPage);
function start(s: State) { app.s = s; endShown = false; app.speed = 1; closeSheet(); resetVisuals(); resetUI(); app.flags = { moved: 0, breakdown: false, realm: false }; app.cam.z = innerWidth < 500 ? 1.15 : 0.95; const k = s.kingdoms[0]; centerOn(k.hx, k.hy); hide(); refresh(); music.setState(musicState(s)); }

// what the score should know about the realm: war, danger close to home, calamity
function musicState(s: State) {
  const k = s.kingdoms[0]; let danger = companiesOf(s, 0).some(c => s.time - c.fight < 2) || s.companies.some(c => c.owner !== 0 && (c.owner < 0 || s.war[0][c.owner]) && Math.hypot(c.x - k.hx, c.y - k.hy) < 7);
  if (!danger) for (const key in k.warn) if (key.startsWith('atk') && s.time - k.warn[key] < 21) { danger = true; break; }
  return { screen: 'game' as const, era: k.era, war: s.war[0].some(v => v), danger, calamity: s.time < k.famineUntil || s.time < k.plagueUntil || k.loyalty < 25 };
}
function title() {
  app.s = null; const sv = loadSave(); music.setState({ screen: 'title' });
  show(`<h1>Hearth &amp; Crown<small>Raise a hamlet into a kingdom. Outbuild, outthink or outfight your rivals.</small></h1>
    <div class="stack">${sv ? `<button class="btn go" data-s="continue">Continue your reign<small>&nbsp;· ${ERA_NAMES[sv.kingdoms[0].era]}, ${fmtTime(sv.time)}</small></button>` : ''}
    <button class="btn ${sv ? '' : 'go'}" data-s="new">New realm</button>
    <div class="row"><button class="btn grow" data-s="sound">Sound: ${app.settings.sound ? 'on' : 'off'}</button><button class="btn grow" data-s="music">Music: ${app.settings.music > 0 ? 'on' : 'off'}</button></div></div>`, 'screen_title');
}
const opts = { pace: 'standard' as 'short' | 'standard' | 'long', difficulty: 1, size: 'small' as 'small' | 'medium' | 'large', seed: Math.floor(Math.random() * 99999) + 1, tutorial: (() => { try { return !localStorage.getItem('hc_tut_done'); } catch { return true; } })() };
function newScreen() {
  music.setState({ screen: 'title' });
  const seg = (name: string, items: [string | number, string, string, string][], cur: any) => `<div class="seg">${items.map(([v, ic, l, h]) => `<button data-s="${name}:${v}" class="${cur === v ? 'on' : ''}"><img src="${img(ic)}" alt="">${l}<small>${h}</small></button>`).join('')}</div>`;
  show(`<h1 style="font-size:30px">A new realm</h1><div class="panel parch">
    <label class="f" style="margin-top:0">Rivals</label>${seg('diff', [[0, 'diff_0', 'Squire', 'Slow, careless, forgiving'], [1, 'diff_1', 'Knight', 'Plan their towns, unite against a leader'], [2, 'diff_2', 'King', 'Perfect layouts, counter your army']], opts.difficulty)}
    <label class="f">Map</label>${seg('size', [['small', 'size_small', 'Small', '2 rivals'], ['medium', 'size_medium', 'Medium', '3 rivals'], ['large', 'size_large', 'Large', '3 rivals, room to roam']], opts.size)}
    <label class="f">Length of reign</label>${seg('pace', [['short', 'ui_speed', 'Short', 'About 30 min'], ['standard', 'ui_time', 'Standard', 'About 40 to 55 min'], ['long', 'ui_pause', 'Long', 'An hour or more']] as any, opts.pace)}
    <label class="f">Map seed</label><div class="row"><input id="seed" inputmode="numeric" maxlength="6" value="${opts.seed}" style="flex:1;min-height:48px;border-radius:10px;border:1.5px solid #a58c58;padding:0 12px;font:600 17px system-ui;background:#fff7e0;user-select:text;-webkit-user-select:text"><button class="btn" data-s="reseed">Roll</button></div>
    <label class="f">Tutorial</label><div class="seg"><button data-s="tut:1" class="${opts.tutorial ? 'on' : ''}" style="min-height:52px"><span>On</span><small>Three minutes, learn by doing</small></button><button data-s="tut:0" class="${opts.tutorial ? '' : 'on'}" style="min-height:52px"><span>Off</span><small>I know my way</small></button></div>
    </div><div class="stack"><button class="btn go" data-s="start">Raise the banner</button><button class="btn" data-s="title">Back</button></div>`, 'screen_newgame');
}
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
    <div class="stack"><button class="btn go" data-s="again">Play again with a new strategy</button><button class="btn" data-s="title">Title</button></div>`, bg);
  (won ? sfx.fanfare : sfx.dirge)(); music.setState({ screen: 'end', won }); try { localStorage.removeItem(SAVE); } catch { }
}
screen.addEventListener('click', ev => {
  const el = (ev.target as HTMLElement).closest('[data-s]') as HTMLElement | null; if (!el) return; const [a, arg] = el.dataset.s!.split(':'); sfx.tap();
  const readSeed = () => { const i = document.getElementById('seed') as HTMLInputElement | null; if (i) opts.seed = Math.max(1, parseInt(i.value.replace(/\D/g, '')) || 1) % 1000000; };
  if (a === 'continue') { const sv = loadSave(); if (sv) whenReady(() => start(sv)); }
  else if (a === 'new' || a === 'again') { opts.seed = Math.floor(Math.random() * 99999) + 1; if (a === 'again') opts.tutorial = false; newScreen(); }
  else if (a === 'title') title();
  else if (a === 'sound') { app.settings.sound = !app.settings.sound; try { localStorage.setItem('hc_settings', JSON.stringify(app.settings)); } catch { } title(); }
  else if (a === 'music') { const st = app.settings as typeof app.settings & { musicWas?: number }; if (st.music > 0) { st.musicWas = st.music; st.music = 0; } else st.music = st.musicWas || 0.75; /* switching back on restores the volume chosen in the menu */ try { localStorage.setItem('hc_settings', JSON.stringify(app.settings)); } catch { } title(); }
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

// ---- touch: one finger pans, two pinch, a tap selects ----
const cv = $('c') as HTMLCanvasElement; const ptr = new Map<number, { x: number; y: number }>(); let moved = 0, downAt = 0, pinch = 0, multi = false, lastWhy = 0, lpT = 0, lasso = false; // a long press starts a drag-box that selects companies
cv.addEventListener('pointerdown', e => { if (e.isPrimary) ptr.clear(); /* a lost pointerup must not turn the next touch into a pinch */ try { cv.setPointerCapture(e.pointerId); } catch { } ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); clearTimeout(lpT); lasso = false; app.lasso = null;
  if (ptr.size === 1) { moved = 0; downAt = performance.now(); multi = false; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; lpT = window.setTimeout(() => { if (ptr.size === 1 && moved < 12 && app.s && !app.place && !app.order && !screen.classList.contains('on')) { lasso = true; app.lasso = { x0: x, y0: y, x1: x, y1: y }; try { navigator.vibrate?.(12); } catch { } sfx.tap(); } }, 420); } else { multi = true; const [a, b] = [...ptr.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
cv.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId); if (!p || !app.s) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (lasso && app.lasso && ptr.size === 1) { const r = cv.getBoundingClientRect(); app.lasso.x1 = e.clientX - r.left; app.lasso.y1 = e.clientY - r.top; p.x = e.clientX; p.y = e.clientY; return; } // the box grows; the map stays put
  if (ptr.size === 1) { app.cam.x -= dx / app.cam.z; app.cam.y -= dy / app.cam.z; moved += Math.abs(dx) + Math.abs(dy); app.flags.moved += Math.abs(dx) + Math.abs(dy); }
  p.x = e.clientX; p.y = e.clientY;
  if (ptr.size === 2) { const [a, b] = [...ptr.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const r = cv.getBoundingClientRect(); if (pinch > 0) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, d / pinch); pinch = d; app.flags.moved += 30; }
  clampCam();
});
const up = (e: PointerEvent) => { const had = ptr.has(e.pointerId); ptr.delete(e.pointerId); clearTimeout(lpT); const L = lasso ? app.lasso : null; lasso = false; app.lasso = null; if (!had || !app.s) return;
  if (L && Math.abs(L.x1 - L.x0) + Math.abs(L.y1 - L.y0) > 28) { noteMapTap(e.clientX, e.clientY); boxSelect(app.s, L.x0, L.y0, L.x1, L.y1); refresh(); return; } // a press that never moved is still a tap
  if (ptr.size === 0 && !multi && moved < 12 && performance.now() - downAt < 4000) { const r = cv.getBoundingClientRect(); noteMapTap(e.clientX, e.clientY); tap(e.clientX - r.left, e.clientY - r.top); } };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); clearTimeout(lpT); lasso = false; app.lasso = null; });
cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.12 : 0.89); clampCam(); }, { passive: false });
function zoomAt(px: number, py: number, f: number) { const c = app.cam, z0 = c.z, z1 = Math.max(0.34, Math.min(1.5, z0 * f)); const wx = px / z0 + c.x, wy = py / z0 + c.y; c.z = z1; c.x = wx - px / z1; c.y = wy - py / z1; }
function tap(px: number, py: number) {
  const s = app.s!; const [fx, fy] = screenToTile(px, py); const tx = Math.floor(fx), ty = Math.floor(fy); if (tx < 0 || ty < 0 || tx >= s.w || ty >= s.h) return; sfx.tap();
  if (app.place) { const why = canPlace(s, s.kingdoms[0], app.place.type, tx, ty); if (!why) { app.place.x = tx; app.place.y = ty; } else if (performance.now() - lastWhy > 900) { lastWhy = performance.now(); say(`Can't build there: ${why.toLowerCase()}.`, 'warn'); sfx.deny(); } app.ui++; refresh(); return; }
  mapTap(s, fx, fy); // selection, orders, attacks, and looking at things: see ui.ts
  app.ui++; refresh();
}
void B; void viewSize;

// ---- main loop: fixed-step simulation, rendering every frame ----
let lastT = 0, acc = 0, uiT = 0, saveT = 0, lastUi = -1, musT = 0;
let frameErrs = 0;
function frame(t: number) { requestAnimationFrame(frame); try { frameBody(t); frameErrs = 0; } catch (e) { if (frameErrs++ < 5) console.error(e); } }
function frameBody(t: number) {
  const dt = Math.min(0.1, (t - lastT) / 1000 || 0); lastT = t; const s = app.s;
  if (s && !s.over && !screen.classList.contains('on')) { acc += dt * app.speed; let n = 0; while (acc >= DT && n++ < 12) { step(s); acc -= DT; } if (n >= 12) acc = 0; }
  if (!screen.classList.contains('on')) draw(dt, t / 1000); // nothing to paint behind a full-screen page
  if (s) { uiT += dt; if (uiT > 0.25 || lastUi !== app.ui) { uiT = 0; lastUi = app.ui; refresh(); } saveT += dt; if (saveT > 5) { saveT = 0; save(); } musT += dt; if (musT > 1 && !s.over) { musT = 0; music.setState(musicState(s)); }
    if (s.over && !endShown) { endShown = true; setTimeout(() => endScreen(s), 900); } }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); }); addEventListener('pagehide', save);
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, e => e.preventDefault());
// phones: no long-press menu on the map, no page rubber-banding from drags that start outside a scrolling panel (iOS before 16 ignores overscroll-behavior)
cv.addEventListener('contextmenu', e => e.preventDefault());
const scrolls = (el: Element | null): boolean => { for (; el && el !== document.body; el = el.parentElement) { if (el.tagName === 'INPUT') return true; const o = getComputedStyle(el); if ((/auto|scroll/.test(o.overflowY) && el.scrollHeight > el.clientHeight + 1) || (/auto|scroll/.test(o.overflowX) && el.scrollWidth > el.clientWidth + 1)) return true; } return false; };
document.addEventListener('touchmove', e => { if (e.cancelable && !scrolls(e.target as Element | null)) e.preventDefault(); }, { passive: false });
addEventListener('blur', () => ptr.clear());
initUI({ quit: title, save, missions: missionPage, briefing: () => { if (app.s) briefing(app.s, false); } });
// the title appears as soon as this script runs; the map art (most of the download) loads behind it
title(); bootAlive(); bootTitleUp(); requestAnimationFrame(frame); preloadArt();
const loadMap = () => { initRender(cv, bootProgress, bootSlow).then(bootReady, e => { console.warn('map art failed', e); bootFailed(loadMap); }); };
loadMap();
// offline play; an update that arrived last time is applied now, but only before the player has touched anything
let touched = false; addEventListener('pointerdown', () => { touched = true; }, { capture: true, once: true });
registerServiceWorker(() => !app.s && !pending && !touched);
import * as simApi from './sim/sim';
(window as any).__hc = { app, step, newGame, sim: simApi, center: centerOn, render: renderDebug };
