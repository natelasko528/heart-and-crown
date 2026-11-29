// HUD and bottom sheets. Everything you act with sits in the lower part of the screen.
import { app, img, Tab } from './app';
import { B, BType, BUILD_ORDER, U, UNIT_ORDER, UType, TECH, RES, ResKey, Cost, ERA_NAMES, CATHEDRAL_STAGES, PERSONALITY_BLURB, ADVANCE_NEEDS, STYLES, EDICTS } from './sim/data';
import { State, Kingdom, getB, unlockedB, unlockedU, costOfB, costOfU, canAfford, canPlace, yieldAt, placeBuilding, demolish, fundCathedral, availableTechs, setResearch, trainCompany, companiesOf, orderCompany, declareWar, proposePeace, proposePact, EVENTS, resolveEvent, victoryInfo, prestige, strength, fmtTime, countOf, toast, isDone, has, techCost, setEdict, AMB, ambReward } from './sim/sim';
import { buildingSprite, centerOn, placeTiles, clampCam, TS } from './render';
import { sfx } from './audio';

const $ = (id: string) => document.getElementById(id)!;
const last: Record<string, string> = {};
function set(id: string, html: string) { if (last[id] !== html) { last[id] = html; $(id).innerHTML = html; return true; } return false; }
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const num = (v: number) => v >= 10000 ? (v / 1000).toFixed(0) + 'k' : Math.floor(v).toString();
const rate = (v: number) => (v >= 0 ? '+' : '−') + Math.abs(v * 60).toFixed(0);
const ICON: Record<string, string> = { food: 'ico_food', timber: 'ico_timber', stone: 'ico_stone', iron: 'ico_iron', gold: 'ico_gold', pop: 'ico_pop', loyalty: 'ico_loyalty', learning: 'ico_learning' };
const NAME: Record<string, string> = { food: 'Food', timber: 'Timber', stone: 'Stone', iron: 'Iron', gold: 'Gold', pop: 'People', loyalty: 'Loyalty', learning: 'Learning' };
function costHtml(k: Kingdom, c: Cost) { const p = RES.filter(r => c[r]).map(r => `<span class="${k.res[r] < c[r]! ? 'no' : ''}"><img src="${img(ICON[r])}" alt="${r}">${c[r]}</span>`).join(''); return `<div class="cost">${p || '<span>Free</span>'}</div>`; }
export function say(text: string, kind = 'info', x?: number, y?: number) { const s = app.s; if (s) toast(s, 0, text, kind, x, y); }
const rulerIdx = (k: Kingdom) => Math.max(1, STYLES.findIndex(x => x.color === k.color));

// ---- UI-only state that must outlive the sheet being rebuilt several times a second ----
let armed: { key: string; at: number; until: number } | null = null; // a pending "tap again to confirm"
const isArmed = (key: string) => !!armed && armed.key === key && performance.now() < armed.until;
const arm = (key: string) => { armed = { key, at: performance.now(), until: performance.now() + 6000 }; };
// a confirmation only counts after a short pause, so a double tap can never both arm and confirm
const confirmed = (key: string) => isArmed(key) && performance.now() - armed!.at > 450;
let mapTapAt = 0; // when a finger last lifted from the map
let placeInfo = false, builtHere = 0, lastSpeed = 1, sheetKind = '', placeKey = '', layoutKey = '', sheetTouch = false, sheetScrollAt = 0;
const rowX: Record<string, number> = {}; // scroll position of each card row
// the part of the screen where the map can be seen and touched (canvas pixels)
function freeWindow() { const a = $('app').getBoundingClientRect(), tut = $('tut'); let top = $('top').getBoundingClientRect().bottom; if (tut.classList.contains('on')) top = Math.max(top, tut.getBoundingClientRect().bottom); const bot = $('bottom').getBoundingClientRect().top; return { top: top - a.top + 6, bottom: Math.max(top - a.top + 66, bot - a.top - 6), w: a.width }; }
function camTo(wx: number, wy: number) { const f = freeWindow(), z = app.cam.z; app.cam.x = wx - f.w / 2 / z; app.cam.y = wy - (f.top + f.bottom) / 2 / z; clampCam(); }
export function centreTile(tx: number, ty: number) { camTo((tx + 0.5) * TS, (ty + 0.5) * TS); }
// bring the glowing tiles of the building being placed into the visible map area
function focusPlace(s: State) {
  const p = app.place; if (!p) return; const pc = placeTiles(s, p.type); if (!pc.list.length) return; const k = s.kingdoms[0];
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, best = pc.list[0], bs = -1e9;
  for (const t of pc.list) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y); const sc = t.v * 1000 - Math.hypot(t.x - k.hx, t.y - k.hy); if (sc > bs) { bs = sc; best = t; } }
  const f = freeWindow(), fw = f.w - 16, fh = f.bottom - f.top - 16; const fit = Math.min(fw / ((x1 - x0 + 1) * TS), fh / ((y1 - y0 + 1) * TS));
  let z = app.cam.z; if (fit < z) z = Math.max(0.72, fit); if (z < 0.6) z = 0.72; app.cam.z = z; // never so small that the numbers cannot be read
  let cx = (x0 + x1 + 1) / 2 * TS, cy = (y0 + y1 + 1) / 2 * TS; const hx = Math.max(0, fw / 2 / z - TS), hy = Math.max(0, fh / 2 / z - TS), bx = (best.x + 0.5) * TS, by = (best.y + 0.5) * TS;
  cx = Math.max(bx - hx, Math.min(bx + hx, cx)); cy = Math.max(by - hy, Math.min(by + hy, cy)); camTo(cx, cy);
}
function keepTileVisible(tx: number, ty: number) { const f = freeWindow(), z = app.cam.z, m = TS * z * 0.75; const sx = ((tx + 0.5) * TS - app.cam.x) * z, sy = ((ty + 0.5) * TS - app.cam.y) * z; let dx = 0, dy = 0; if (sx < m) dx = sx - m; else if (sx > f.w - m) dx = sx - (f.w - m); if (sy < f.top + m) dy = sy - (f.top + m); else if (sy > f.bottom - m) dy = sy - (f.bottom - m); if (dx || dy) { app.cam.x += dx / z; app.cam.y += dy / z; clampCam(); } }

export function openTab(t: Tab) { const showing = app.tab === t && !app.breakdown && !app.selB && !app.place && !app.order; app.tab = showing ? '' : t; app.place = null; app.selB = 0; app.order = null; app.breakdown = ''; if (t !== 'army') app.selC = 0; if (t === 'realm') app.flags.realm = true; app.ui++; }
export function closeSheet() { app.tab = ''; app.place = null; app.selB = 0; app.selC = 0; app.order = null; app.breakdown = ''; app.ui++; }

export function initUI(actions: { quit: () => void; save: () => void }) {
  $('nav').innerHTML = ([['build', 'Build'], ['army', 'Army'], ['learn', 'Learn'], ['realm', 'Realm'], ['menu', 'Menu']] as [Tab, string][]).map(([t, l]) => `<button data-a="tab:${t}" id="nav-${t}"><img src="${img('ui_' + t)}" alt="">${l}</button>`).join('');
  // the sheet is not rebuilt under a finger that is scrolling it: a rebuild would cut the scroll short
  const shEl = $('sheet'); const touching = (e: TouchEvent) => { sheetTouch = e.touches.length > 0; if (!sheetTouch) app.ui++; };
  for (const t of ['touchstart', 'touchend', 'touchcancel'] as const) shEl.addEventListener(t, touching, { passive: true });
  shEl.addEventListener('scroll', () => { sheetScrollAt = performance.now(); }, { capture: true, passive: true });
  // A tap on the map can open a sheet under the same finger. The click that belongs to that touch must not press a button on it.
  $('c').addEventListener('pointerup', () => { mapTapAt = performance.now(); });
  // A sideways swipe that nothing can scroll is the browser's "back" gesture, which would leave the game. Swallow it.
  let tx0 = 0, ty0 = 0, trow: HTMLElement | null = null;
  document.addEventListener('touchstart', e => { const t = e.touches[0]; tx0 = t.clientX; ty0 = t.clientY; trow = (e.target as HTMLElement).closest?.('.cards') as HTMLElement | null; }, { passive: true });
  document.addEventListener('touchmove', e => { if (!e.cancelable || e.touches.length !== 1) return; const t = e.touches[0], dx = t.clientX - tx0, dy = t.clientY - ty0; if (Math.abs(dx) <= Math.abs(dy)) return;
    if (!trow || (dx > 0 ? trow.scrollLeft <= 0 : trow.scrollLeft >= trow.scrollWidth - trow.clientWidth - 1)) e.preventDefault(); }, { passive: false });
  document.getElementById('app')!.addEventListener('click', ev => {
    const el = (ev.target as HTMLElement).closest('[data-a]') as HTMLElement | null; if (!el || el.hasAttribute('disabled')) return;
    if (performance.now() - mapTapAt < 350) return;
    const [a, arg] = el.dataset.a!.split(':'); const s = app.s; if (!s) return; const k = s.kingdoms[0]; sfx.tap();
    switch (a) {
      case 'tab': openTab(arg as Tab); break;
      case 'close': closeSheet(); break;
      case 'speed': app.speed = arg === 't' ? (app.speed ? 0 : lastSpeed) : +arg; if (app.speed) lastSpeed = app.speed; break;
      case 'home': centreTile(k.hx, k.hy); break;
      case 'chip': app.breakdown = app.breakdown === arg ? '' : arg; app.flags.breakdown = true; app.place = null; app.order = null; app.selB = 0; break;
      case 'build': app.place = app.place?.type === arg ? null : { type: arg as BType, x: -1, y: -1 }; placeInfo = false; builtHere = 0; app.order = null; app.selB = 0; app.breakdown = ''; break;
      case 'pinfo': placeInfo = !placeInfo; break;
      case 'confirm': { const p = app.place; if (p && p.x >= 0) { if (placeBuilding(s, k, p.type, p.x, p.y)) { sfx.place(); p.x = -1; builtHere++; if (s.tut >= 0) app.place = null; } else { sfx.deny(); say('You cannot build that there right now.', 'warn'); } } break; }
      case 'demolish': { const b = getB(s, app.selB); if (b) { const key = 'demolish:' + b.id; if (confirmed(key)) { armed = null; demolish(s, b); app.selB = 0; } else if (!isArmed(key)) arm(key); } break; }
      case 'disarm': armed = null; break;
      case 'fund': if (fundCathedral(s, k)) sfx.place(); else { sfx.deny(); say('Not enough to fund the next stage.', 'warn'); } break;
      case 'tech': { const key = 'tech:' + arg; if (k.researching && k.researching !== arg && k.rprog > techCost(s, k.researching) * 0.1 && !isArmed(key)) arm(key); else { armed = null; if (setResearch(s, k, arg)) sfx.done(); } break; }
      case 'train': { const r = trainCompany(s, k, arg as UType); if (r) { sfx.deny(); say(r, 'warn'); } else sfx.place(); break; }
      case 'selc': app.selC = app.selC === +arg ? 0 : +arg; app.order = null; break;
      case 'find': { const c = s.companies.find(c => c.id === app.selC) ?? companiesOf(s, 0)[0]; if (c) centreTile(Math.floor(c.x), Math.floor(c.y)); break; }
      case 'ord': order(s, arg); break;
      case 'tax': k.tax = +arg; break;
      case 'edict': if (setEdict(s, k, arg)) { sfx.horn(); say(`${EDICTS[arg].name} is proclaimed across the realm.`, 'info'); } else { sfx.deny(); say(`The heralds are still on the road. A new edict can be proclaimed in ${Math.ceil(k.edictAt - s.time)}s.`, 'warn'); } break;
      case 'war': { const key = 'war:' + arg; if (confirmed(key)) { armed = null; declareWar(s, 0, +arg); sfx.horn(); } else if (!isArmed(key)) arm(key); break; }
      case 'peace': if (proposePeace(s, k, s.kingdoms[+arg])) { say(`${s.kingdoms[+arg].ruler} accepts your peace.`, 'good'); sfx.good(); } else { say(`${s.kingdoms[+arg].ruler} refuses. They think they are winning.`, 'warn'); sfx.deny(); } break;
      case 'pact': if (proposePact(s, k, s.kingdoms[+arg])) { say(`A trade pact is signed with ${s.kingdoms[+arg].name}. Markets +15%.`, 'good'); sfx.good(); } else { say(`${s.kingdoms[+arg].ruler} does not trust you enough for a pact.`, 'warn'); sfx.deny(); } break;
      case 'ev': { const msg = resolveEvent(s, +arg); if (msg) say(msg, 'info'); break; }
      case 'raidb': { const b = getB(s, app.selB); if (b) { const key = 'atk:' + arg + b.id; if (s.war[0][b.owner] || confirmed(key)) { armed = null; sendAll(s, arg as 'raid' | 'assault', b.x, b.y, b.owner); } else if (!isArmed(key)) arm(key); } break; } // at peace this starts a war, so it asks first
      case 'sound': app.settings.sound = !app.settings.sound; try { localStorage.setItem('hc_settings', JSON.stringify(app.settings)); } catch { } break;
      case 'mus': case 'sfxv': app.settings[a === 'mus' ? 'music' : 'sfxVol'] = +arg; try { localStorage.setItem('hc_settings', JSON.stringify(app.settings)); } catch { } if (a === 'sfxv') sfx.done(); break;
      case 'quit': actions.save(); actions.quit(); break;
      case 'noticeok': notice = noticeQ.shift() ?? null; if (notice) notice.at = performance.now(); break;
      case 'tutnext': s.tut++; if (s.tut === STEPS.length - 1) closeSheet(); break;
      case 'evopen': closeSheet(); break;
      case 'tutskip': s.tut = -1; break;
      case 'toast': { const [x, y] = arg.split(',').map(Number); if (s.explored[y * s.w + x]) centreTile(x, y); else say('That place lies beyond the fog. Send scouts to see it.', 'info'); break; }
    }
    app.ui++; refresh();
    if (a === 'build' && app.place) focusPlace(s); // after the sheet has shrunk to the placement bar
  });
}
function order(s: State, kind: string) {
  const mine = companiesOf(s, 0); const sel = app.selC === -1 ? mine : mine.filter(c => c.id === app.selC); if (!sel.length) return;
  const k = s.kingdoms[0];
  if (kind === 'scout') { for (const c of sel) if (c.type !== 'siege') orderCompany(s, c, { kind: 'scout', tx: -1, ty: -1, k: -1 }); say('They ride out to see what lies beyond the fog.', 'info'); app.order = null; }
  else if (kind === 'recall') { for (const c of sel) orderCompany(s, c, { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }); app.order = null; }
  else app.order = app.order?.kind === kind ? null : { kind: kind as any };
}
export function sendAll(s: State, kind: 'raid' | 'assault', x: number, y: number, target: number) {
  const mine = companiesOf(s, 0).filter(c => app.selC > 0 ? c.id === app.selC : true); if (!mine.length) { say('You have no companies. Train some in the Army tab.', 'warn'); return; }
  const tk = s.kingdoms[target]; for (const c of mine) orderCompany(s, c, { kind, tx: kind === 'assault' ? tk.hx : x, ty: kind === 'assault' ? tk.hy : y, k: target }); sfx.horn();
  say(kind === 'assault' ? `Your banners march on the keep of ${tk.name}.` : `Your companies ride to raid ${tk.name}.`, 'info'); app.order = null;
}
// a tap on the map while giving an order
export function orderTap(s: State, tx: number, ty: number): boolean {
  if (!app.order) return false; const mine = companiesOf(s, 0); const sel = app.selC === -1 ? mine : mine.filter(c => c.id === app.selC);
  if (app.order.kind === 'hold') { sel.forEach((c, i) => orderCompany(s, c, { kind: 'hold', tx: Math.max(0, Math.min(s.w - 1, tx + (i % 2))), ty: Math.max(0, Math.min(s.h - 1, ty + (i >> 1))), k: -1 })); say('They will hold that ground and fight whoever comes near.', 'info'); app.order = null; return true; }
  let best: any = null, bd = 2.6; for (const b of s.buildings) if (b.owner !== 0) { const d = Math.hypot(b.x - tx, b.y - ty); if (d < bd) { bd = d; best = b; } }
  if (!best) { say('Tap one of a rival\'s buildings to raid it.', 'warn'); return true; }
  const keep = best.type === 'keep'; for (const c of sel) orderCompany(s, c, { kind: keep ? 'assault' : 'raid', tx: best.x, ty: best.y, k: best.owner }); sfx.horn(); say(keep ? `Your men march on the keep of ${s.kingdoms[best.owner].name}.` : `Your men ride to burn that ${B[best.type as BType].name}.`, 'info'); app.order = null; return true;
}

interface Notice { at: number; born: number; title: string; html: string }
let notice: Notice | null = null; const noticeQ: Notice[] = []; // announcements wait their turn; none is dropped unread
let shownToast = 0; const liveToasts: { n: number; at: number; html: string }[] = [];
export function refresh() {
  const s = app.s; if (!s) return; const k = s.kingdoms[0], r = k.rates;
  // resource chips
  const chip = (key: string, val: string, net?: number, bad = false) => `<button class="chip${bad ? ' bad' : ''}" data-a="chip:${key}" id="chip-${key}"><img src="${img(ICON[key])}" alt="${NAME[key]}"><b>${val}</b>${net !== undefined && Math.abs(net) > 0.004 ? `<i class="${net >= 0 ? 'up' : 'dn'}">${rate(net)}</i>` : ''}</button>`;
  set('chips', RES.map(x => chip(x, num(k.res[x]), r.net[x], x === 'food' && (k.starving || (r.net.food < 0 && k.res.food < 40)))).join('') + chip('pop', `${k.pop}/${r.popCap}`, undefined, r.staff < 0.7) + chip('loyalty', `${Math.round(k.loyalty)}`, undefined, k.loyalty < 35));
  const t = k.researching ? TECH[k.researching] : null; const left = s.limit - s.time; const tc = k.researching ? techCost(s, k.researching) : 1;
  const am = s.amb ? AMB[s.amb.id] : null; const amHtml = am ? `<div class="amb"><img src="${img('ui_goal')}" alt=""><span>${esc(am.label(s.amb!.target))} <b>${Math.min(am.cur(s, k), s.amb!.target)}/${s.amb!.target}</b></span><i>${ambReward(am)}</i></div>` : '';
  set('strip', `<span class="era">${ERA_NAMES[k.era]}</span><button class="study" data-a="tab:learn"><div>${t ? `<u style="width:${Math.min(100, k.rprog / tc * 100).toFixed(0)}%"></u><span>📖 ${esc(t.name)}</span>` : '<span>⚠ No study chosen. Tap to pick</span>'}</div></button><button class="clock${app.speed === 0 ? ' paused' : ''}" data-a="speed:t" id="clock" aria-label="Pause or resume"><span>${app.speed === 0 ? '❚❚ Paused' : left < 300 ? '⌛ ' + fmtTime(Math.max(0, left)) : fmtTime(s.time)}</span></button>`);
  set('amb', amHtml);
  set('speed', [[0, '❚❚'], [1, '1×'], [2, '2×'], [3, '3×']].map(([v, l]) => `<button data-a="speed:${v}" class="${app.speed === v ? 'on' : ''}" aria-label="Speed ${l}">${l}</button>`).join(''));
  for (const tb of ['build', 'army', 'learn', 'realm', 'menu']) $('nav-' + tb).className = app.tab === tb ? 'on' : '';
  const dot = (id: string, on: boolean) => { const el = $('nav-' + id); const has2 = !!el.querySelector('.dot'); if (on && !has2) el.insertAdjacentHTML('beforeend', '<span class="dot"></span>'); else if (!on && has2) el.querySelector('.dot')!.remove(); };
  dot('learn', !k.researching && availableTechs(k).length > 0); dot('army', companiesOf(s, 0).some(c => s.time - c.fight < 2)); dot('build', !!s.buildings.find(b => b.owner === 0 && b.type === 'cathedral' && b.prog === -1));
  // toasts
  for (const ts of s.toasts) if (ts.n > shownToast) { shownToast = ts.n; if (ts.pic) { noticeQ.push({ at: performance.now(), born: performance.now(), title: ts.title ?? 'News', html: `<div class="pic tall" style="background-image:url(${img(ts.pic)})"><h3>${esc(ts.title ?? '')}</h3></div><p>${esc(ts.text)}</p><div class="ch"><button class="btn" data-a="noticeok" style="flex:1;min-height:48px">So be it</button></div>` }); sfx.toast(ts); continue; } liveToasts.push({ n: ts.n, at: performance.now(), html: `<div class="toast ${ts.kind}" ${ts.x !== undefined ? `data-a="toast:${ts.x},${ts.y}"` : ''}>${esc(ts.text)}${ts.x !== undefined ? ' ›' : ''}</div>` }); sfx.toast(ts); }
  // what is open decides how much room everything else may take
  const busy = !!(app.tab || app.selB || app.breakdown || app.place || app.order), mapMode = !!(app.place || app.order), now = performance.now();
  const appEl = $('app'); appEl.classList.toggle('busy', busy); appEl.classList.toggle('mapmode', mapMode); appEl.classList.toggle('cardup', !busy && !!(s.event || notice));
  const maxT = mapMode || (busy && (s.event || notice)) ? 1 : busy ? 2 : 3;
  while (liveToasts.length && (now - liveToasts[0].at > 6500 || liveToasts.length > maxT)) liveToasts.shift();
  // decision card and announcements: a full card when the map is free, a small pill under the top bar while a sheet is open
  const ev = s.event; const evEl = $('event'); let pill = '';
  if (!notice && noticeQ.length) { notice = noticeQ.shift()!; notice.at = now; }
  if (notice) { if (busy || ev) notice.at = now; else if (now - notice.at > 9000) { notice = noticeQ.shift() ?? null; if (notice) notice.at = now; } } // the 9 seconds only run while it can be read
  evEl.className = 'parch';
  if (ev && busy) { evEl.style.display = 'none'; last.event = ''; pill = `<button class="toast warn" data-a="evopen" id="evpill"><img src="${img('ev_' + ev.id)}" alt=""><span><b>${esc(EVENTS[ev.id].title)}</b> · ${Math.max(0, Math.ceil(ev.until - s.time))}s to decide ›</span></button>`; }
  else if (ev) { const d = EVENTS[ev.id]; evEl.style.display = ''; const pct = Math.max(0, (ev.until - s.time) / 45 * 100);
    if (set('event', `<div class="pic" style="background-image:url(${img('ev_' + ev.id)})"><h3>${esc(d.title)}</h3></div><div class="timer"><u id="evt"></u></div><p>${esc(d.text(s, ev.data))}</p><div class="ch">${d.choices.map((c, i) => `<button class="btn" data-a="ev:${i}" ${(c.costFn ? !canAfford(k, c.costFn(ev.data)) : c.cost && !canAfford(k, c.cost)) ? 'disabled' : ''}>${esc(c.label)}<small>${esc(c.hint)}</small></button>`).join('')}</div>`)) sfx.card(ev.id + ev.until);
    const u = document.getElementById('evt'); if (u) u.style.width = pct + '%';
  }
  else if (notice && busy) { evEl.style.display = 'none'; last.event = ''; pill = `<button class="toast bad" data-a="evopen" id="evpill"><span><b>${esc(notice.title)}</b> · tap to read ›</span></button>`; }
  else if (notice) { evEl.style.display = ''; set('event', notice.html); }
  else { evEl.style.display = 'none'; last.event = ''; }
  set('toasts', pill + liveToasts.map(x => x.html).join(''));
  // the sheet: keep each card row where the finger left it, and start a different sheet from its top
  const sh = $('sheet'); const row = sh.querySelector('.cards') as HTMLElement | null; if (row && row.id) rowX[row.id] = row.scrollLeft;
  const kind = app.place ? 'place' : app.order ? 'order' : app.breakdown ? 'b:' + app.breakdown : app.selB ? 'sel' + app.selB : app.tab + (app.tab === 'army' ? app.selC : '');
  const holdSheet = kind === sheetKind && (sheetTouch || now - sheetScrollAt < 180);
  if (!holdSheet && set('sheet', sheet(s, k))) { const r2 = sh.querySelector('.cards') as HTMLElement | null; if (r2 && r2.id && rowX[r2.id]) r2.scrollLeft = rowX[r2.id]; }
  if (kind !== sheetKind) { sheetKind = kind; sh.scrollTop = 0; }
  tutorial(s, k);
  // tell the CSS how tall the top bar and the steward card are, so toasts and the card never sit under them
  const tutEl = $('tut'); const lk = $('top').offsetHeight + ':' + (tutEl.classList.contains('on') ? tutEl.offsetHeight + 6 : 0);
  if (lk !== layoutKey) { layoutKey = lk; const [a, b] = lk.split(':'); appEl.style.setProperty('--topH', a + 'px'); appEl.style.setProperty('--tutH', b + 'px'); }
  // a chosen tile must never end up under the placement bar
  const pk = app.place && app.place.x >= 0 ? app.place.x + ',' + app.place.y : ''; if (pk !== placeKey) { placeKey = pk; if (pk) keepTileVisible(app.place!.x, app.place!.y); }
}
export function resetUI() { notice = null; noticeQ.length = 0; armed = null; placeInfo = false; builtHere = 0; sheetKind = ''; placeKey = ''; for (const key of Object.keys(rowX)) delete rowX[key]; shownToast = app.s ? app.s.toastN : 0; liveToasts.length = 0; for (const key of Object.keys(last)) delete last[key]; }

function volRow(label: string, act: string, cur: number) { return `<div class="item" style="flex-wrap:wrap;opacity:${app.settings.sound ? 1 : 0.5}"><span class="t" style="flex:1 1 100%"><b>${label} volume</b></span><div class="seg" style="flex:1 1 100%">${[0, 0.25, 0.5, 0.75, 1].map(v => `<button data-a="${act}:${v}" id="${act}-${v * 100}" class="${Math.abs(cur - v) < 0.13 ? 'on' : ''}" style="min-height:48px;font-size:14px">${v ? v * 100 + '%' : 'Off'}</button>`).join('')}</div></div>`; }
function head(title: string, icon?: string) { return `<h2>${icon ? `<img src="${img(icon)}" width="28" height="28" alt="">` : ''}${title}<button class="x" data-a="close" aria-label="Close">×</button></h2>`; }
function kv(parts: [string, number][], unit: string, perMin = true) { return parts.map(([l, v]) => `<div class="kv"><span>${esc(l)}</span>${v === 0 ? '' : `<b class="${v >= 0 ? 'p' : 'n'}">${v >= 0 ? '+' : '−'}${Math.abs(perMin ? v * 60 : v).toFixed(perMin ? 1 : 0)}${unit}</b>`}</div>`).join(''); }

function sheet(s: State, k: Kingdom): string {
  const r = k.rates;
  if (app.place) return placeBar(s, k);
  if (app.order) return orderBar();
  if (app.breakdown) return breakdown(s, k, app.breakdown);
  if (app.selB) { const b = getB(s, app.selB); if (b) return buildingSheet(s, k, b); app.selB = 0; }
  switch (app.tab) {
    case 'build': return buildSheet(s, k);
    case 'army': return armySheet(s, k);
    case 'learn': return learnSheet(s, k);
    case 'realm': return realmSheet(s, k);
    case 'menu': return `${head('Menu', 'ui_menu')}<div class="list">
      <button class="item" data-a="sound"><img class="ic" src="${img('ui_sound')}" alt=""><span class="t"><b>Sound: ${app.settings.sound ? 'on' : 'off'}</b>Tap to switch.</span></button>
      ${volRow('Music', 'mus', app.settings.music)}${volRow('Effects', 'sfxv', app.settings.sfxVol)}
      <button class="item" data-a="quit"><img class="ic" src="${img('ui_home')}" alt=""><span class="t"><b>Save and leave</b>Your realm is saved every few seconds. Continue any time from the title screen.</span></button></div>
      <p class="note" style="margin-top:8px">Three roads to victory: storm every rival keep, finish the Great Cathedral, or complete The Flowering. If none is done in ${s.limit / 60} minutes, the chroniclers crown the most prestigious realm. Map seed ${s.seed}.</p>`;
  }
  void r; return '';
}

function breakdown(s: State, k: Kingdom, key: string): string {
  const r = k.rates; let body = '';
  if (key === 'pop') body = `<p>People fill jobs. Homes let more people settle; they come while there is food and loyalty is above 25.</p>
    <div class="kv"><span>People</span><b>${k.pop}</b></div><div class="kv"><span>Room in homes</span><b>${r.popCap}</b></div><div class="kv"><span>Jobs to fill</span><b>${r.need}</b></div>
    <div class="kv tot"><span>Jobs filled</span><b class="${r.staff < 1 ? 'n' : 'p'}">${Math.round(r.staff * 100)}%</b></div>
    <p class="note">${r.staff < 1 ? 'Every building is working short-handed. Build cottages.' : k.pop >= r.popCap ? 'Homes are full. Build cottages to grow.' : 'New settlers are arriving.'} Each company you train takes 2 people.</p>`;
  else if (key === 'loyalty') body = `<p>Loyalty drifts toward its target. At ${Math.round(k.loyalty)}, your people work at ${Math.round((0.7 + 0.006 * k.loyalty) * 100)}% and pay ${Math.round((0.6 + 0.008 * k.loyalty) * 100)}% of their taxes. Below 25 they riot.</p>${kv(r.parts.loyalty, '', false)}<div class="kv tot"><span>Heading toward</span><b>${Math.round(r.loyTarget)}</b></div>`;
  else { const net = key === 'learning' ? r.learning : r.net[key as ResKey]; const have = key === 'learning' ? '' : `<div class="kv"><span>In store</span><b>${num(k.res[key as ResKey])}${key === 'food' ? ' / ' + r.foodCap : ''}</b></div>`;
    body = `${have}${kv(r.parts[key], '')}<div class="kv tot"><span>Each minute</span><b class="${net >= 0 ? 'p' : 'n'}">${net >= 0 ? '+' : '−'}${Math.abs(net * 60).toFixed(1)}</b></div><p class="note">Output also rises and falls with loyalty (now ×${(0.7 + 0.006 * k.loyalty).toFixed(2)}).${key === 'food' && net < 0 ? ' You are eating more than you grow.' : ''}</p>`; }
  return head(NAME[key] ?? key, ICON[key]) + body;
}

function buildSheet(s: State, k: Kingdom): string {
  const cards = BUILD_ORDER.map(t => { const un = unlockedB(k, t), c = costOfB(s, k, t), d = B[t]; const uniqueDone = d.unique && countOf(s, 0, t) > 0;
    const why = k.era < d.era ? ERA_NAMES[d.era] : d.tech && !has(k, d.tech) ? 'Needs ' + TECH[d.tech].name : '';
    return `<button class="card${!un || uniqueDone ? ' lock' : ''}${un && !canAfford(k, c) ? ' poor' : ''}" data-a="build:${t}" ${!un || uniqueDone ? 'disabled' : ''} id="card-${t}"><img class="sp" src="${img(buildingSprite(s, { type: t, owner: 0 }))}" alt=""><b>${d.name}</b>${un ? (uniqueDone ? '<small>Built</small>' : costHtml(k, c)) : `<small>${why}</small>`}</button>`; }).join('');
  return head('Build', 'ui_build') + `<div class="cards" id="cards">${cards}</div><p class="note" style="margin:0">Pick a building, then choose its place on the map. Each one of a kind costs a little more.</p>`;
}
// While a building is being placed the sheet shrinks to this bar, so the map is free. The card list comes back with Back / Done.
function placeBar(s: State, k: Kingdom): string {
  const p = app.place!, d = B[p.type], pc = placeTiles(s, p.type), c = costOfB(s, k, p.type), afford = canAfford(k, c), cot = p.type === 'cottage';
  const showV = !!d.out || cot; const unit = cot ? ' loyalty' : d.out ? ' ' + d.out + ' a minute' : ''; const chosen = p.x >= 0;
  const hint = !pc.list.length ? (p.type === 'quarry' || p.type === 'mine' ? 'No free hill inside your lands. Build toward the hills to claim them.' : p.type === 'lumber' ? 'No free tile beside a forest in your lands. Build toward the woods.' : 'No free tile in your lands. Buildings claim the land two tiles around them.')
    : chosen ? 'Tap another tile to move it.' : !afford ? 'You cannot afford it yet, but you may pick the spot.' : builtHere ? 'Built. Tap another glowing tile for one more, or Done.' : showV ? `Tap a glowing tile. The number is the${cot ? ' loyalty' : ' ' + d.out} it gives there.` : 'Tap a glowing tile.';
  let info = '', act = '';
  const y = chosen ? yieldAt(s, 0, p.type, p.x, p.y) : null; const val = (v: number) => (cot ? v : v * 60).toFixed(cot ? 0 : 1);
  if (placeInfo) info = `<div class="pinfo"><p>${d.desc}${d.workers ? ` Needs ${d.workers} workers.` : ''}</p>${y && y.parts.length ? y.parts.map(([l, v]) => `<div class="kv"><span>${esc(l)}</span><b class="${v >= 0 ? 'p' : 'n'}">${v >= 0 ? '+' : '−'}${val(Math.abs(v))}</b></div>`).join('') + (showV ? `<div class="kv tot"><span>Here it gives</span><b>${val(y.v)}${unit}</b></div>` : '') : ''}</div>`;
  if (chosen) { const ok = afford && !canPlace(s, k, p.type, p.x, p.y); act = `<div class="row act"><button class="btn go wide" data-a="confirm" id="confirm" ${ok ? '' : 'disabled'}>${afford ? 'Build ' + d.name + ' here' : 'Not enough resources'}${showV && y ? `<small>gives ${val(y.v)}${unit}</small>` : ''}</button></div>`; }
  return `<div class="pbar"><div class="row"><button class="pmain" data-a="pinfo" id="pinfo" aria-label="About this building"><img src="${img(buildingSprite(s, { type: p.type, owner: 0 }))}" alt=""><span class="t"><b>${d.name}</b>${costHtml(k, c)}<span class="note">${hint}</span></span><span class="i">${placeInfo ? '×' : 'i'}</span></button><button class="btn sm" data-a="build:${p.type}" id="pback">${builtHere ? 'Done' : 'Back'}</button></div>${info}${act}</div>`;
}
// Same idea while an order waits for a tap on the map.
function orderBar(): string { const kind = app.order!.kind, hold = kind === 'hold';
  return `<div class="pbar"><div class="row"><div class="pmain"><img src="${img('ord_' + kind)}" alt=""><span class="t"><b>${hold ? 'Hold ground' : 'Raid'}</b><span class="note">${hold ? 'Tap the map where they should stand guard.' : 'Tap a rival building to burn it, or their keep to assault it.'}</span></span></div><button class="btn sm" data-a="ord:${kind}" id="pback">Cancel</button></div></div>`;
}

function buildingSheet(s: State, k: Kingdom, b: any): string {
  const d = B[b.type as BType], own = b.owner === 0, o = s.kingdoms[b.owner];
  let body = `<div class="row"><img src="${img(buildingSprite(s, b))}" width="72" height="72" alt="" style="object-fit:contain"><div class="grow"><p style="margin:0">${own ? d.desc : `Belongs to ${o.name}.`}</p><div class="bar ${b.hp / b.maxHp > 0.5 ? 'g' : 'r'}"><u style="width:${b.hp / b.maxHp * 100}%"></u></div></div></div>`;
  if (own) {
    if (b.type === 'cathedral') { const c = costOfB(s, k, 'cathedral'); body += `<p><b>Stage ${Math.min(CATHEDRAL_STAGES, b.stage + (b.prog >= 0 ? 1 : 0))} of ${CATHEDRAL_STAGES}.</b> ${b.prog === -1 ? 'The masons await your gold.' : 'The masons are at work.'}</p>${b.prog === -1 ? `<button class="btn go" style="width:100%" data-a="fund" ${canAfford(k, c) ? '' : 'disabled'}>Fund stage ${b.stage + 1}&nbsp;${costHtml(k, c)}</button>` : `<div class="bar y"><u style="width:${Math.max(0, b.prog) * 100}%"></u></div>`}`; }
    else if (!isDone(b)) body += `<p class="note">Under construction: ${Math.round(b.prog * 100)}%.</p>`;
    else if (d.out || b.type === 'cottage') { const y = yieldAt(s, 0, b.type, b.x, b.y); body += y.parts.map(([l, v]) => `<div class="kv"><span>${esc(l)}</span><b class="${v >= 0 ? 'p' : 'n'}">${v >= 0 ? '+' : '−'}${Math.abs(b.type === 'cottage' ? v : v * 60).toFixed(b.type === 'cottage' ? 0 : 1)}</b></div>`).join('') + `<p class="note">${b.type === 'cottage' ? 'Loyalty from this cottage\'s surroundings.' : `Base yield each minute, before staffing (${Math.round(k.rates.staff * 100)}%), loyalty and studies.`}</p>`; }
    if (b.type !== 'keep') body += isArmed('demolish:' + b.id) ? `<div class="row act"><button class="btn wide" data-a="disarm" id="keepit" style="flex:2">Keep it</button><button class="btn war wide" data-a="demolish" id="demolish">Yes, pull it down</button></div>` : `<div class="row act"><button class="btn wide" data-a="demolish" id="demolish"><img src="${img('ui_demolish')}" width="24" height="24" alt="">Pull it down</button></div>`;
  } else {
    const war = s.war[0][b.owner]; const n = companiesOf(s, 0).length;
    body += `<p class="note">${war ? 'You are at war.' : 'You are at peace. Attacking will declare war.'} ${n ? `${n} ${n === 1 ? 'company' : 'companies'} ready.` : 'You have no companies yet.'}</p><div class="row">${b.type !== 'keep' ? `<button class="btn war wide" data-a="raidb:raid" ${n ? '' : 'disabled'}><img src="${img('ord_raid')}" width="26" height="26" alt="">${isArmed('atk:raid' + b.id) ? 'Tap again: this means war' : 'Raid this'}</button>` : ''}<button class="btn war wide" data-a="raidb:assault" ${n ? '' : 'disabled'}><img src="${img('ord_assault')}" width="26" height="26" alt="">${isArmed('atk:assault' + b.id) ? 'Tap again: this means war' : 'Assault their keep'}</button></div>`;
  }
  return head(own ? d.name : `${o.name}: ${d.name}`) + body;
}

const ORDER_TEXT: Record<string, string> = { hold: 'Holding ground', scout: 'Scouting', raid: 'Raiding', assault: 'Assaulting a keep', recall: 'Marching home' };
function armySheet(s: State, k: Kingdom): string {
  const mine = companiesOf(s, 0), cap = k.rates.capCompanies; const selAll = app.selC === -1; const sel = selAll || mine.some(c => c.id === app.selC);
  const train = UNIT_ORDER.map(t => { const d = U[t], un = unlockedU(k, t), c = costOfU(k, t); const needB = d.barracks && countOf(s, 0, 'barracks', true) === 0;
    return `<button class="card${!un || needB ? ' lock' : ''}${un && !canAfford(k, c) ? ' poor' : ''}" data-a="train:${t}" id="train-${t}" ${un && !needB ? '' : 'disabled'}><img class="sp" src="${img(t)}" alt=""><b>${d.name}</b>${un ? (needB ? '<small>Needs a barracks</small>' : costHtml(k, c)) : `<small>Needs ${TECH[d.tech!].name}</small>`}</button>`; }).join('');
  const q = k.training.length ? `<p class="note">Training ${U[k.training[0].type].name}: ${Math.ceil(k.training[0].t)}s${k.training.length > 1 ? ` (+${k.training.length - 1} waiting)` : ''}</p>` : '';
  const rows = mine.map(c => `<button class="item${app.selC === c.id || selAll ? ' sel' : ''}" data-a="selc:${c.id}" id="co-${c.id}"><img class="ic" src="${img(c.type)}" alt=""><span class="t"><b>${U[c.type].name}</b>${ORDER_TEXT[c.order.kind]}${s.time - c.fight < 2 ? ' · <b style="display:inline;color:#b3312a">fighting</b>' : ''}<div class="bar ${c.hp / c.maxHp > 0.5 ? 'g' : 'r'}"><u style="width:${c.hp / c.maxHp * 100}%"></u></div></span></button>`).join('');
  const ob = (kind: string, label: string) => `<button class="btn wide${app.order?.kind === kind ? ' go' : ''}" data-a="ord:${kind}" id="ord-${kind}" style="flex-direction:column;gap:0;padding:4px 2px;font-size:12.5px"><img src="${img('ord_' + kind)}" width="26" height="26" alt="">${label}</button>`;
  const one = mine.find(c => c.id === app.selC); const pic = one ? `<div class="pic cpic" style="height:74px;border-radius:10px;margin:0 0 6px;background:url(${img('card_' + one.type)}) center 30%/cover"></div>` : '';
  const find = `<button class="btn wide" data-a="find" id="ord-find" aria-label="Show them on the map" style="flex-direction:column;gap:0;padding:4px 2px;font-size:12.5px"><span style="font-size:20px;line-height:26px">◎</span>Find</button>`;
  // the orders sit right under the header, so they can never be pushed below the fold by the company list
  const orders = sel ? `${pic}<div class="row" style="gap:5px;margin:2px 0 4px">${ob('hold', 'Hold')}${ob('scout', 'Scout')}${ob('raid', 'Raid')}${ob('recall', 'Recall')}${find}</div><p class="note" style="margin:2px 0 8px">${one ? U[one.type].desc + ' ' : 'All companies. '}Give an order; they carry it out on their own and fall back when badly hurt.</p>` : mine.length ? '<p class="note" style="margin-top:0">Tap a company to give it orders.</p>' : '<p class="note" style="margin-top:0">You have no soldiers. Spearmen can be raised without a barracks.</p>';
  return head(`Army ${mine.length + k.training.length}/${cap}`, 'ui_army') + orders + (mine.length > 1 ? `<div class="tabs"><button data-a="selc:-1" class="${selAll ? 'on' : ''}">Order all companies at once</button></div>` : '') + `<div class="list">${rows}</div>${q}<div class="cards" id="traincards" style="margin-top:6px">${train}</div><p class="note">Spears beat knights. Knights beat archers. Archers beat spears. Trebuchets break walls and are helpless alone.</p>`;
}

function learnSheet(s: State, k: Kingdom): string {
  const av = availableTechs(k); const lr = k.rates.learning;
  const item = (id: string, state: string) => { const t = TECH[id]; const cur = k.researching === id; const cost = techCost(s, id); const eta = lr > 0 ? Math.ceil((cost - (cur ? k.rprog : 0)) / lr) : 0;
    return `<button class="item ${cur ? 'sel' : ''} ${state}" data-a="tech:${id}" id="tech-${id}" ${state ? 'disabled' : ''}><img class="ic" src="${img('tech_' + id)}" alt=""><span class="t"><b>${t.name}${t.advance ? ' ⟫' : ''}</b>${t.desc}${state === 'lock' ? `<br><i>${lockWhy(k, id)}</i>` : ''}${isArmed('tech:' + id) ? `<br><i style="color:#b3312a;font-weight:700">Tap again to switch. Progress on ${k.researching ? TECH[k.researching].name : 'the current study'} will be lost.</i>` : ''}${cur ? `<div class="bar"><u style="width:${k.rprog / cost * 100}%"></u></div>` : ''}</span>${state ? '' : `<span style="text-align:right;font:600 12px system-ui"><img src="${img('ico_learning')}" width="16" height="16" alt=""> ${cost}<br>${fmtTime(eta)}</span>`}</button>`; };
  const locked = Object.keys(TECH).filter(id => !k.techs.includes(id) && !av.includes(id) && TECH[id].era <= k.era + 0 && !(TECH[id].excl && k.techs.includes(TECH[id].excl!)));
  const sorted = av.slice().sort((a, b) => (k.researching === a ? -1 : 0) - (k.researching === b ? -1 : 0) || (TECH[a].advance ? 1 : 0) - (TECH[b].advance ? 1 : 0));
  return head('Learn', 'ui_learn') + `<p class="note">Learning: ${(lr * 60).toFixed(1)} a minute. ${k.researching ? 'Switching study abandons its progress.' : '<b>Choose a study.</b>'} Some studies forbid another for good.</p><div class="list">${sorted.map(id => item(id, '')).join('')}${locked.map(id => item(id, 'lock')).join('')}</div><p class="note" style="margin-top:8px">Mastered: ${k.techs.map(t => TECH[t].name).join(', ') || 'nothing yet'}.</p>`;
}
function lockWhy(k: Kingdom, id: string) { const t = TECH[id]; if (t.advance) { const n = k.techs.filter(x => TECH[x].era === k.era && !TECH[x].advance).length; return `Master ${ADVANCE_NEEDS - n} more ${ADVANCE_NEEDS - n === 1 ? 'study' : 'studies'} of this age first.`; } if (t.req) return 'Needs ' + t.req.filter(r => !k.techs.includes(r)).map(r => TECH[r].name).join(', ') + '.'; return ''; }

function realmSheet(s: State, k: Kingdom): string {
  const taxes = [['Light', 'tax_low', 'Less gold, +7 loyalty'], ['Fair', 'tax_mid', 'Balanced'], ['Heavy', 'tax_high', 'More gold, −12 loyalty']].map(([l, ic, h], i) => `<button data-a="tax:${i}" class="${k.tax === i ? 'on' : ''}"><img src="${img(ic)}" alt="">${l}<small>${h}</small></button>`).join('');
  const vb = (o: Kingdom) => { const v = victoryInfo(s, o); const b = (ic: string, f: number, cls: string) => `<div class="row" style="gap:4px"><img src="${img(ic)}" width="18" height="18" alt=""><div class="bar ${cls} grow" style="margin:0"><u style="width:${f * 100}%"></u></div></div>`; return b('vic_conquest', v.conquest, 'r') + b('vic_cathedral', v.cathedral, 'y') + b('vic_learning', v.learning, ''); };
  const mine = strength(s, 0);
  const rivals = s.kingdoms.filter(o => o.id !== 0).map(o => { if (!o.alive) return `<div class="item done"><img class="portrait" src="${img('ruler_' + rulerIdx(o))}" alt="" style="filter:grayscale(1)"><span class="t"><b>${o.name}</b>Their keep has fallen.</span></div>`;
    const war = s.war[0][o.id], pact = s.pact[0][o.id]; const th = strength(s, o.id); const cmp = th > mine * 1.3 + 3 ? 'Their army is stronger than yours.' : th < mine * 0.75 ? 'Their army is weaker than yours.' : 'Your armies are evenly matched.';
    return `<div class="item" style="flex-wrap:wrap"><img class="portrait" src="${img('ruler_' + rulerIdx(o) + (war ? '_war' : pact ? '_pact' : ''))}" alt=""><span class="t"><b>${o.ruler} of ${o.name} <span class="pill ${war ? 'war' : pact ? 'pact' : 'peace'}">${war ? 'WAR' : pact ? 'PACT' : 'PEACE'}</span></b>${PERSONALITY_BLURB[o.personality]} ${ERA_NAMES[o.era]}. ${cmp}</span><div style="flex:1 1 100%">${vb(o)}</div>
      <div class="row" style="flex:1 1 100%">${war ? `<button class="btn wide" data-a="peace:${o.id}"><img src="${img('ui_peace')}" width="24" height="24" alt="">Offer peace</button>` : `${isArmed('war:' + o.id) ? `<button class="btn wide" data-a="disarm">Stay at peace</button><button class="btn war wide" data-a="war:${o.id}" id="waryes-${o.id}">Yes, declare war</button>` : `<button class="btn war wide" data-a="war:${o.id}"><img src="${img('ui_war')}" width="24" height="24" alt="">Declare war</button>${pact ? '' : `<button class="btn wide" data-a="pact:${o.id}"><img src="${img('ui_pact')}" width="24" height="24" alt="">Trade pact</button>`}`}`}</div></div>`; }).join('');
  const rank = s.kingdoms.filter(o => o.alive).sort((a, b) => prestige(s, b) - prestige(s, a)).map((o, i) => `${i + 1}. ${o.human ? 'You' : o.name} (${prestige(s, o)})`).join(' · ');
  const wait = Math.ceil(k.edictAt - s.time);
  const edicts = Object.keys(EDICTS).map(id => `<button class="item${k.edict === id ? ' sel' : ''}" data-a="edict:${id}" id="ed-${id}"><img class="ic" src="${img('ed_' + id)}" alt=""><span class="t"><b>${EDICTS[id].name}${k.edict === id ? ' · in force' : ''}</b>${EDICTS[id].desc}</span></button>`).join('');
  return head('Realm', 'ui_realm') + `<label class="f" style="margin-top:0">Royal edict ${wait > 0 ? `<span class="note">· next change in ${wait}s</span>` : '<span class="note">· one at a time</span>'}</label><div class="list">${edicts}</div><label class="f">Taxes</label><div class="seg">${taxes}</div>
    <label class="f">Your roads to victory</label><div class="item"><img class="ic" src="${img('banner_0')}" alt=""><span class="t">${vb(k)}<span class="note">Sword: rival keeps taken. Spire: cathedral stages. Book: studies toward The Flowering.</span></span></div>
    <label class="f">Rival courts</label><div class="list">${rivals}</div>
    <p class="note" style="margin-top:8px">If no one wins by ${s.limit / 60}:00, prestige decides. ${rank}</p>`;
}

// ---- the three-minute tutorial: learn by doing ----
// Each step says what to do NEXT from wherever the player actually is, and lights the one control to tap.
type Hint = [text: string, glow: string];
interface Step { text: string | ((s: State, k: Kingdom) => Hint); glow?: string; done?: (s: State, k: Kingdom) => boolean; mood?: string; }
const listOpen = (t: Tab) => app.tab === t && !app.place && !app.order && !app.breakdown && !app.selB;
function buildStep(type: BType, why: string, where: string) {
  return (): Hint => { const n = B[type].name, p = app.place;
    if (p && p.type === type) return p.x >= 0 ? [`Good. Now tap <b>Build ${n} here</b>.`, '#confirm'] : [where, ''];
    if (p) return [`That is a different building. Tap <b>Back</b>, then choose <b>${n}</b>.`, '#pback'];
    if (listOpen('build')) return [`${why} Choose <b>${n}</b>.`, '#card-' + type];
    return [`${why} Tap <b>Build</b>, then choose <b>${n}</b>.`, '#nav-build']; };
}
const STEPS: Step[] = [
  { text: 'Welcome, my lord. This hall and a handful of huts are yours. I am your steward; let me show you the realm. It will take three minutes.', mood: 'advisor_happy' },
  { text: 'Drag the map with one thumb to look around. Pinch with two fingers to zoom.', done: () => app.flags.moved > 140 },
  { text: buildStep('farm', 'Your people must eat.', 'Glowing tiles are your land; the number is the food a farm would grow there each minute. <b>Tap the greenest tile.</b>'), done: s => countOf(s, 0, 'farm') > 0 },
  { text: buildStep('lumber', 'Now timber.', 'Tap a glowing tile. The more forest beside it, the more timber it cuts.'), done: s => countOf(s, 0, 'lumber') > 0 },
  { text: buildStep('cottage', 'Buildings need workers, and workers need homes.', 'Tap a glowing tile for the cottage. Later it will matter where: cottages love markets and hate mines.'), done: s => countOf(s, 0, 'cottage') > 0 },
  { text: 'Every number explains itself. Tap the <b>bread</b> at the top to see what feeds your larder and what drains it.', glow: '#chip-food', done: () => app.flags.breakdown },
  { text: () => listOpen('learn') ? ['Choose your first study. Any of them will serve you.', '#sheet .item:not([disabled])'] : ['Knowledge moves you through the ages. Open <b>Learn</b>.', '#nav-learn'], done: (_s, k) => !!k.researching || k.techs.length > 0 },
  { text: () => listOpen('army') ? ['Raise a company of <b>Spearmen</b>.', '#train-militia'] : ['The land beyond is hidden. Open <b>Army</b>.', '#nav-army'], done: (s, k) => k.training.length > 0 || companiesOf(s, 0).length > 0 },
  { text: s => { const mine = companiesOf(s, 0); if (!mine.length) return ['Your spearmen are mustering. They will be ready in a few moments.', ''];
      if (app.order) return ['Not that order. Tap <b>Cancel</b>.', '#pback']; if (!listOpen('army')) return ['Your spearmen are ready. Open <b>Army</b>.', '#nav-army'];
      if (app.selC !== -1 && !mine.some(c => c.id === app.selC)) return ['Tap the company to select it.', '#co-' + mine[0].id];
      return ['Now tap <b>Scout</b>. You give the order; they do the rest.', '#ord-scout']; }, done: s => companiesOf(s, 0).some(c => c.order.kind === 'scout') },
  { text: 'Last, your court. Open <b>Realm</b>.', glow: '#nav-realm', done: () => app.flags.realm },
  { text: 'Edicts, taxes, rival courts and the three roads to victory (conquest, the cathedral, learning) all live here. Look through it, then tap <b>Go on</b>.' },
  { text: 'You can pause or change the speed of time with the buttons at the lower right, and still give orders while paused. Your rivals will leave you in peace for a few minutes. Rule well, my lord.', glow: '#speed', mood: 'advisor_happy' },
];
let glowing: Element[] = [];
function tutorial(s: State, k: Kingdom) {
  const el = $('tut'); for (const g of glowing) g.classList.remove('pulse'); glowing = [];
  if (s.tut < 0 || s.tut >= STEPS.length || s.over) { if (s.tut >= STEPS.length) s.tut = -1; el.className = 'parch'; last.tut = ''; return; }
  let st = STEPS[s.tut]; while (st.done && st.done(s, k)) { s.tut++; sfx.done(); if (s.tut >= STEPS.length) { s.tut = -1; el.className = 'parch'; return; } st = STEPS[s.tut]; }
  const [text, glow] = typeof st.text === 'function' ? st.text(s, k) : [st.text, st.glow ?? ''];
  // with a sheet or the placement bar open the card shrinks to a strip, so it never hides what it is talking about
  el.className = 'parch on' + (app.tab || app.selB || app.breakdown || app.place || app.order ? ' mini' : '');
  set('tut', `<img src="${img(st.mood ?? 'advisor')}" alt=""><div class="t"><span class="who">Steward · ${s.tut + 1} of ${STEPS.length}</span>${text}<div class="row">${st.done ? '' : `<button class="btn go" data-a="tutnext">${s.tut === STEPS.length - 1 ? 'Begin my reign' : 'Go on'}</button>`}<button class="skip" data-a="tutskip">Skip tutorial</button></div></div>`);
  if (glow) for (const sel of glow.split(',')) { const g = document.querySelector(sel); if (g) { g.classList.add('pulse'); glowing.push(g); } }
}
