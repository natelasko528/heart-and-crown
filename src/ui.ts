// HUD and bottom sheets. Everything you act with sits in the lower part of the screen.
import { app, img, Tab } from './app';
import { B, BType, BUILD_ORDER, U, UNIT_ORDER, UType, TECH, RES, ResKey, Cost, ERA_NAMES, CATHEDRAL_STAGES, PERSONALITY_BLURB, ADVANCE_NEEDS, STYLES, EDICTS } from './sim/data';
import { State, Kingdom, getB, unlockedB, unlockedU, costOfB, costOfU, canAfford, canPlace, yieldAt, placeBuilding, demolish, fundCathedral, availableTechs, setResearch, trainCompany, companiesOf, orderCompany, declareWar, proposePeace, proposePact, EVENTS, resolveEvent, victoryInfo, prestige, strength, fmtTime, countOf, toast, isDone, has, techCost, setEdict, AMB, ambReward } from './sim/sim';
import { buildingSprite, centerOn, placeTiles } from './render';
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

export function openTab(t: Tab) { app.tab = app.tab === t ? '' : t; app.place = null; app.selB = 0; app.order = null; app.breakdown = ''; if (t !== 'army') app.selC = 0; if (t === 'realm') app.flags.realm = true; app.ui++; }
export function closeSheet() { app.tab = ''; app.place = null; app.selB = 0; app.selC = 0; app.order = null; app.breakdown = ''; app.ui++; }

export function initUI(actions: { quit: () => void; save: () => void }) {
  $('nav').innerHTML = ([['build', 'Build'], ['army', 'Army'], ['learn', 'Learn'], ['realm', 'Realm'], ['menu', 'Menu']] as [Tab, string][]).map(([t, l]) => `<button data-a="tab:${t}" id="nav-${t}"><img src="${img('ui_' + t)}" alt="">${l}</button>`).join('');
  document.getElementById('app')!.addEventListener('click', ev => {
    const el = (ev.target as HTMLElement).closest('[data-a]') as HTMLElement | null; if (!el || el.hasAttribute('disabled')) return;
    const [a, arg] = el.dataset.a!.split(':'); const s = app.s; if (!s) return; const k = s.kingdoms[0]; sfx.tap();
    switch (a) {
      case 'tab': openTab(arg as Tab); break;
      case 'close': closeSheet(); break;
      case 'speed': app.speed = +arg; break;
      case 'home': centerOn(k.hx, k.hy); break;
      case 'chip': app.breakdown = app.breakdown === arg ? '' : arg; app.flags.breakdown = true; app.place = null; app.selB = 0; break;
      case 'build': app.place = app.place?.type === arg ? null : { type: arg as BType, x: -1, y: -1 }; break;
      case 'confirm': { const p = app.place; if (p && p.x >= 0) { if (placeBuilding(s, k, p.type, p.x, p.y)) { sfx.place(); p.x = -1; } else { sfx.deny(); say('You cannot build that there right now.', 'warn'); } } break; }
      case 'demolish': { const b = getB(s, app.selB); if (b) { if (el.dataset.sure) { demolish(s, b); app.selB = 0; } else { el.dataset.sure = '1'; el.innerHTML = 'Tap again to pull it down'; return; } } break; }
      case 'fund': if (fundCathedral(s, k)) sfx.place(); else { sfx.deny(); say('Not enough to fund the next stage.', 'warn'); } break;
      case 'tech': if (setResearch(s, k, arg)) sfx.done(); break;
      case 'train': { const r = trainCompany(s, k, arg as UType); if (r) { sfx.deny(); say(r, 'warn'); } else sfx.place(); break; }
      case 'selc': app.selC = app.selC === +arg ? 0 : +arg; app.order = null; if (app.selC > 0) { const c = s.companies.find(c => c.id === app.selC); if (c) centerOn(Math.floor(c.x), Math.floor(c.y), 0.3); } break;
      case 'ord': order(s, arg); break;
      case 'tax': k.tax = +arg; break;
      case 'edict': if (setEdict(s, k, arg)) { sfx.horn(); say(`${EDICTS[arg].name} is proclaimed across the realm.`, 'info'); } else { sfx.deny(); say(`The heralds are still on the road. A new edict can be proclaimed in ${Math.ceil(k.edictAt - s.time)}s.`, 'warn'); } break;
      case 'war': if (el.dataset.sure) { declareWar(s, 0, +arg); sfx.horn(); } else { el.dataset.sure = '1'; el.innerHTML = 'Tap again to declare war'; return; } break;
      case 'peace': if (proposePeace(s, k, s.kingdoms[+arg])) { say(`${s.kingdoms[+arg].ruler} accepts your peace.`, 'good'); sfx.good(); } else { say(`${s.kingdoms[+arg].ruler} refuses. They think they are winning.`, 'warn'); sfx.deny(); } break;
      case 'pact': if (proposePact(s, k, s.kingdoms[+arg])) { say(`A trade pact is signed with ${s.kingdoms[+arg].name}. Markets +15%.`, 'good'); sfx.good(); } else { say(`${s.kingdoms[+arg].ruler} does not trust you enough for a pact.`, 'warn'); sfx.deny(); } break;
      case 'ev': { const msg = resolveEvent(s, +arg); if (msg) say(msg, 'info'); break; }
      case 'raidb': { const b = getB(s, app.selB); if (b) sendAll(s, arg as 'raid' | 'assault', b.x, b.y, b.owner); break; }
      case 'sound': app.settings.sound = !app.settings.sound; try { localStorage.setItem('hc_settings', JSON.stringify(app.settings)); } catch { } break;
      case 'quit': actions.save(); actions.quit(); break;
      case 'noticeok': notice = null; break;
      case 'tutnext': s.tut++; break;
      case 'tutskip': s.tut = -1; break;
      case 'toast': { const [x, y] = arg.split(',').map(Number); centerOn(x, y); break; }
    }
    app.ui++; refresh();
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

let notice: { at: number; html: string } | null = null;
let shownToast = 0; const liveToasts: { n: number; at: number; html: string }[] = [];
export function refresh() {
  const s = app.s; if (!s) return; const k = s.kingdoms[0], r = k.rates;
  // resource chips
  const chip = (key: string, val: string, net?: number, bad = false) => `<button class="chip${bad ? ' bad' : ''}" data-a="chip:${key}" id="chip-${key}"><img src="${img(ICON[key])}" alt="${NAME[key]}"><b>${val}</b>${net !== undefined && Math.abs(net) > 0.004 ? `<i class="${net >= 0 ? 'up' : 'dn'}">${rate(net)}</i>` : ''}</button>`;
  set('chips', RES.map(x => chip(x, num(k.res[x]), r.net[x], x === 'food' && (k.starving || (r.net.food < 0 && k.res.food < 40)))).join('') + chip('pop', `${k.pop}/${r.popCap}`, undefined, r.staff < 0.7) + chip('loyalty', `${Math.round(k.loyalty)}`, undefined, k.loyalty < 35));
  const t = k.researching ? TECH[k.researching] : null; const left = s.limit - s.time; const tc = k.researching ? techCost(s, k.researching) : 1;
  const am = s.amb ? AMB[s.amb.id] : null; const amHtml = am ? `<div class="amb"><img src="${img('ui_goal')}" alt=""><span>${esc(am.label(s.amb!.target))} <b>${Math.min(am.cur(s, k), s.amb!.target)}/${s.amb!.target}</b></span><i>${ambReward(am)}</i></div>` : '';
  set('strip', `<span class="era">${ERA_NAMES[k.era]}</span><button class="study" data-a="tab:learn">${t ? `<u style="width:${Math.min(100, k.rprog / tc * 100).toFixed(0)}%"></u><span>📖 ${esc(t.name)}</span>` : '<span>⚠ No study chosen. Tap to pick</span>'}</button><span class="clock">${left < 300 ? '⌛ ' + fmtTime(Math.max(0, left)) : fmtTime(s.time)}</span>`);
  set('amb', amHtml);
  set('speed', [[0, '❚❚'], [1, '1×'], [2, '2×'], [3, '3×']].map(([v, l]) => `<button data-a="speed:${v}" class="${app.speed === v ? 'on' : ''}" aria-label="Speed ${l}">${l}</button>`).join(''));
  for (const tb of ['build', 'army', 'learn', 'realm', 'menu']) $('nav-' + tb).className = app.tab === tb ? 'on' : '';
  const dot = (id: string, on: boolean) => { const el = $('nav-' + id); const has2 = !!el.querySelector('.dot'); if (on && !has2) el.insertAdjacentHTML('beforeend', '<span class="dot"></span>'); else if (!on && has2) el.querySelector('.dot')!.remove(); };
  dot('learn', !k.researching && availableTechs(k).length > 0); dot('army', companiesOf(s, 0).some(c => s.time - c.fight < 2)); dot('build', !!s.buildings.find(b => b.owner === 0 && b.type === 'cathedral' && b.prog === -1));
  // toasts
  for (const ts of s.toasts) if (ts.n > shownToast) { shownToast = ts.n; if (ts.pic) { notice = { at: performance.now(), html: `<div class="pic" style="background-image:url(${img(ts.pic)});height:120px"><h3>${esc(ts.title ?? '')}</h3></div><p>${esc(ts.text)}</p><div class="ch"><button class="btn" data-a="noticeok" style="flex:1;min-height:48px">So be it</button></div>` }; (ts.kind === 'bad' ? sfx.bad : sfx.good)(); continue; } liveToasts.push({ n: ts.n, at: performance.now(), html: `<div class="toast ${ts.kind}" ${ts.x !== undefined ? `data-a="toast:${ts.x},${ts.y}"` : ''}>${esc(ts.text)}${ts.x !== undefined ? ' ›' : ''}</div>` }); (ts.kind === 'bad' ? sfx.bad : ts.kind === 'warn' ? sfx.warn : ts.kind === 'good' ? sfx.done : sfx.tap)(); }
  while (liveToasts.length && (performance.now() - liveToasts[0].at > 6500 || liveToasts.length > 3)) liveToasts.shift();
  set('toasts', liveToasts.map(x => x.html).join(''));
  // decision card
  const ev = s.event; const evEl = $('event');
  if (notice && performance.now() - notice.at > 9000) notice = null;
  const busy = !!(app.tab || app.selB || app.breakdown || app.place || app.order);
  evEl.className = 'parch' + (ev && busy ? ' mini' : '');
  if (notice && !ev) { evEl.style.display = busy ? 'none' : ''; set('event', notice.html); }
  else if (ev && busy) { evEl.style.display = ''; set('event', `<button data-a="close"><img src="${img('ev_' + ev.id)}" alt="">${esc(EVENTS[ev.id].title)}<i>${Math.max(0, Math.ceil(ev.until - s.time))}s · tap to decide</i></button>`); }
  else if (ev) { const d = EVENTS[ev.id]; evEl.style.display = ''; const pct = Math.max(0, (ev.until - s.time) / 45 * 100);
    if (set('event', `<div class="pic" style="background-image:url(${img('ev_' + ev.id)})"><h3>${esc(d.title)}</h3></div><div class="timer"><u id="evt"></u></div><p>${esc(d.text(s, ev.data))}</p><div class="ch">${d.choices.map((c, i) => `<button class="btn" data-a="ev:${i}" ${(c.costFn ? !canAfford(k, c.costFn(ev.data)) : c.cost && !canAfford(k, c.cost)) ? 'disabled' : ''}>${esc(c.label)}<small>${esc(c.hint)}</small></button>`).join('')}</div>`)) sfx.warn();
    const u = document.getElementById('evt'); if (u) u.style.width = pct + '%';
  } else { evEl.style.display = 'none'; last.event = ''; }
  set('sheet', sheet(s, k));
  tutorial(s, k);
}
export function resetUI() { notice = null; shownToast = app.s ? app.s.toastN : 0; liveToasts.length = 0; for (const key of Object.keys(last)) delete last[key]; }

function head(title: string, icon?: string) { return `<h2>${icon ? `<img src="${img(icon)}" width="28" height="28" alt="">` : ''}${title}<button class="x" data-a="close" aria-label="Close">×</button></h2>`; }
function kv(parts: [string, number][], unit: string, perMin = true) { return parts.map(([l, v]) => `<div class="kv"><span>${esc(l)}</span>${v === 0 ? '' : `<b class="${v >= 0 ? 'p' : 'n'}">${v >= 0 ? '+' : '−'}${Math.abs(perMin ? v * 60 : v).toFixed(perMin ? 1 : 0)}${unit}</b>`}</div>`).join(''); }

function sheet(s: State, k: Kingdom): string {
  const r = k.rates;
  if (app.breakdown) return breakdown(s, k, app.breakdown);
  if (app.selB) { const b = getB(s, app.selB); if (b) return buildingSheet(s, k, b); app.selB = 0; }
  switch (app.tab) {
    case 'build': return buildSheet(s, k);
    case 'army': return armySheet(s, k);
    case 'learn': return learnSheet(s, k);
    case 'realm': return realmSheet(s, k);
    case 'menu': return `${head('Menu', 'ui_menu')}<div class="list">
      <button class="item" data-a="sound"><img class="ic" src="${img('ui_sound')}" alt=""><span class="t"><b>Sound: ${app.settings.sound ? 'on' : 'off'}</b>Tap to switch.</span></button>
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
    return `<button class="card${app.place?.type === t ? ' sel' : ''}${!un || uniqueDone ? ' lock' : ''}${un && !canAfford(k, c) ? ' poor' : ''}" data-a="build:${t}" ${!un || uniqueDone ? 'disabled' : ''} id="card-${t}"><img class="sp" src="${img(buildingSprite(s, { type: t, owner: 0 }))}" alt=""><b>${d.name}</b>${un ? (uniqueDone ? '<small>Built</small>' : costHtml(k, c)) : `<small>${why}</small>`}</button>`; }).join('');
  let detail = '<p class="note">Pick something to build. Costs rise a little with each one of a kind.</p>';
  const p = app.place;
  if (p) { const d = B[p.type]; const pc = placeTiles(s, p.type);
    if (p.x >= 0) { const y = yieldAt(s, 0, p.type, p.x, p.y); const unit = p.type === 'cottage' ? ' loyalty' : d.out ? ' ' + d.out + '/min' : ''; const c = costOfB(s, k, p.type); const ok = canAfford(k, c) && !canPlace(s, k, p.type, p.x, p.y);
      const partsHtml = y.parts.length ? y.parts.map(([l, v]) => `<div class="kv"><span>${esc(l)}</span><b class="${v >= 0 ? 'p' : 'n'}">${v >= 0 ? '+' : '−'}${Math.abs(p.type === 'cottage' ? v : v * 60).toFixed(p.type === 'cottage' ? 0 : 1)}</b></div>`).join('') + (d.out || p.type === 'cottage' ? `<div class="kv tot"><span>Here it gives</span><b>${(p.type === 'cottage' ? y.v : y.v * 60).toFixed(p.type === 'cottage' ? 0 : 1)}${unit}</b></div>` : '') : '';
      detail = `${partsHtml}<div class="row" style="margin-top:8px"><button class="btn go wide" data-a="confirm" id="confirm" ${ok ? '' : 'disabled'}>${canAfford(k, c) ? 'Build ' + d.name + ' here' : 'Not enough resources'}</button></div>`; }
    else detail = `<p><b>${d.name}.</b> ${d.desc}${d.workers ? ` Needs ${d.workers} workers.` : ''}</p><p class="note">${pc.list.length ? (d.out || p.type === 'cottage' ? 'Tap a glowing tile. The number on each is what it would give there. Greener is better.' : 'Tap a glowing tile.') : (p.type === 'quarry' || p.type === 'mine' ? 'No free hill inside your lands. Build toward the hills to claim them.' : p.type === 'lumber' ? 'No free tile beside a forest in your lands. Build toward the woods.' : 'No free tile in your lands. Buildings claim the land two tiles around them.')}</p>`;
  }
  return head('Build', 'ui_build') + `<div class="cards" id="cards">${cards}</div>${detail}`;
}

function buildingSheet(s: State, k: Kingdom, b: any): string {
  const d = B[b.type as BType], own = b.owner === 0, o = s.kingdoms[b.owner];
  let body = `<div class="row"><img src="${img(buildingSprite(s, b))}" width="72" height="72" alt="" style="object-fit:contain"><div class="grow"><p style="margin:0">${own ? d.desc : `Belongs to ${o.name}.`}</p><div class="bar ${b.hp / b.maxHp > 0.5 ? 'g' : 'r'}"><u style="width:${b.hp / b.maxHp * 100}%"></u></div></div></div>`;
  if (own) {
    if (b.type === 'cathedral') { const c = costOfB(s, k, 'cathedral'); body += `<p><b>Stage ${Math.min(CATHEDRAL_STAGES, b.stage + (b.prog >= 0 ? 1 : 0))} of ${CATHEDRAL_STAGES}.</b> ${b.prog === -1 ? 'The masons await your gold.' : 'The masons are at work.'}</p>${b.prog === -1 ? `<button class="btn go" style="width:100%" data-a="fund" ${canAfford(k, c) ? '' : 'disabled'}>Fund stage ${b.stage + 1}&nbsp;${costHtml(k, c)}</button>` : `<div class="bar y"><u style="width:${Math.max(0, b.prog) * 100}%"></u></div>`}`; }
    else if (!isDone(b)) body += `<p class="note">Under construction: ${Math.round(b.prog * 100)}%.</p>`;
    else if (d.out || b.type === 'cottage') { const y = yieldAt(s, 0, b.type, b.x, b.y); body += y.parts.map(([l, v]) => `<div class="kv"><span>${esc(l)}</span><b class="${v >= 0 ? 'p' : 'n'}">${v >= 0 ? '+' : '−'}${Math.abs(b.type === 'cottage' ? v : v * 60).toFixed(b.type === 'cottage' ? 0 : 1)}</b></div>`).join('') + `<p class="note">${b.type === 'cottage' ? 'Loyalty from this cottage\'s surroundings.' : `Base yield each minute, before staffing (${Math.round(k.rates.staff * 100)}%), loyalty and studies.`}</p>`; }
    if (b.type !== 'keep') body += `<button class="btn" data-a="demolish" style="margin-top:6px;width:100%"><img src="${img('ui_demolish')}" width="24" height="24" alt="">Pull it down</button>`;
  } else {
    const war = s.war[0][b.owner]; const n = companiesOf(s, 0).length;
    body += `<p class="note">${war ? 'You are at war.' : 'You are at peace. Attacking will declare war.'} ${n ? `${n} ${n === 1 ? 'company' : 'companies'} ready.` : 'You have no companies yet.'}</p><div class="row">${b.type !== 'keep' ? `<button class="btn war wide" data-a="raidb:raid" ${n ? '' : 'disabled'}><img src="${img('ord_raid')}" width="26" height="26" alt="">Raid this</button>` : ''}<button class="btn war wide" data-a="raidb:assault" ${n ? '' : 'disabled'}><img src="${img('ord_assault')}" width="26" height="26" alt="">Assault their keep</button></div>`;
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
  const one = mine.find(c => c.id === app.selC); const pic = one ? `<div class="pic" style="height:74px;border-radius:10px;margin-top:8px;background:url(${img('card_' + one.type)}) center 30%/cover"></div><p class="note" style="margin:4px 0 0">${U[one.type].desc}</p>` : '';
  const orders = sel ? `${pic}<div class="row" style="gap:5px;margin:8px 0 4px">${ob('hold', 'Hold')}${ob('scout', 'Scout')}${ob('raid', 'Raid')}${ob('recall', 'Recall')}</div><p class="note">${app.order?.kind === 'hold' ? 'Now tap the map where they should stand guard.' : app.order?.kind === 'raid' ? 'Now tap a rival building to burn, or their keep to assault it.' : 'Give an order. They carry it out on their own and fall back when badly hurt.'}</p>` : mine.length ? '<p class="note">Tap a company to give it orders.</p>' : '<p class="note">You have no soldiers. Spearmen can be raised without a barracks.</p>';
  return head(`Army ${mine.length + k.training.length}/${cap}`, 'ui_army') + (mine.length > 1 ? `<div class="tabs"><button data-a="selc:-1" class="${selAll ? 'on' : ''}">Order all companies at once</button></div>` : '') + `<div class="list">${rows}</div>${orders}${q}<div class="cards" style="margin-top:6px">${train}</div><p class="note">Spears beat knights. Knights beat archers. Archers beat spears. Trebuchets break walls and are helpless alone.</p>`;
}

function learnSheet(s: State, k: Kingdom): string {
  const av = availableTechs(k); const lr = k.rates.learning;
  const item = (id: string, state: string) => { const t = TECH[id]; const cur = k.researching === id; const cost = techCost(s, id); const eta = lr > 0 ? Math.ceil((cost - (cur ? k.rprog : 0)) / lr) : 0;
    return `<button class="item ${cur ? 'sel' : ''} ${state}" data-a="tech:${id}" id="tech-${id}" ${state ? 'disabled' : ''}><img class="ic" src="${img('tech_' + id)}" alt=""><span class="t"><b>${t.name}${t.advance ? ' ⟫' : ''}</b>${t.desc}${state === 'lock' ? `<br><i>${lockWhy(k, id)}</i>` : ''}${cur ? `<div class="bar"><u style="width:${k.rprog / cost * 100}%"></u></div>` : ''}</span>${state ? '' : `<span style="text-align:right;font:600 12px system-ui"><img src="${img('ico_learning')}" width="16" height="16" alt=""> ${cost}<br>${fmtTime(eta)}</span>`}</button>`; };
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
      <div class="row" style="flex:1 1 100%">${war ? `<button class="btn wide" data-a="peace:${o.id}"><img src="${img('ui_peace')}" width="24" height="24" alt="">Offer peace</button>` : `<button class="btn war wide" data-a="war:${o.id}"><img src="${img('ui_war')}" width="24" height="24" alt="">Declare war</button>${pact ? '' : `<button class="btn wide" data-a="pact:${o.id}"><img src="${img('ui_pact')}" width="24" height="24" alt="">Trade pact</button>`}`}</div></div>`; }).join('');
  const rank = s.kingdoms.filter(o => o.alive).sort((a, b) => prestige(s, b) - prestige(s, a)).map((o, i) => `${i + 1}. ${o.human ? 'You' : o.name} (${prestige(s, o)})`).join(' · ');
  const wait = Math.ceil(k.edictAt - s.time);
  const edicts = Object.keys(EDICTS).map(id => `<button class="item${k.edict === id ? ' sel' : ''}" data-a="edict:${id}" id="ed-${id}"><img class="ic" src="${img('ed_' + id)}" alt=""><span class="t"><b>${EDICTS[id].name}${k.edict === id ? ' · in force' : ''}</b>${EDICTS[id].desc}</span></button>`).join('');
  return head('Realm', 'ui_realm') + `<label class="f" style="margin-top:0">Royal edict ${wait > 0 ? `<span class="note">· next change in ${wait}s</span>` : '<span class="note">· one at a time</span>'}</label><div class="list">${edicts}</div><label class="f">Taxes</label><div class="seg">${taxes}</div>
    <label class="f">Your roads to victory</label><div class="item"><img class="ic" src="${img('banner_0')}" alt=""><span class="t">${vb(k)}<span class="note">Sword: rival keeps taken. Spire: cathedral stages. Book: studies toward The Flowering.</span></span></div>
    <label class="f">Rival courts</label><div class="list">${rivals}</div>
    <p class="note" style="margin-top:8px">If no one wins by ${s.limit / 60}:00, prestige decides. ${rank}</p>`;
}

// ---- the three-minute tutorial: learn by doing ----
interface Step { text: string; glow?: string; done?: (s: State, k: Kingdom) => boolean; mood?: string; }
const STEPS: Step[] = [
  { text: 'Welcome, my lord. This hall and a handful of huts are yours. I am your steward; let me show you the realm. It will take three minutes.', mood: 'advisor_happy' },
  { text: 'Drag the map with one thumb to look around. Pinch with two fingers to zoom.', done: () => app.flags.moved > 140 },
  { text: 'Your people must eat. Tap <b>Build</b>, then choose <b>Farm</b>.', glow: '#nav-build,#card-farm', done: () => app.place?.type === 'farm' || countOf(app.s!, 0, 'farm') > 0 },
  { text: 'Glowing tiles are your land. The number is the food a farm would grow there each minute. Rich soil and water help. Tap the greenest, then <b>Build Farm here</b>.', glow: '#confirm', done: s => countOf(s, 0, 'farm') > 0 },
  { text: 'Now timber. Choose <b>Lumber Camp</b> and place it where the most forest touches it.', glow: '#card-lumber,#confirm', done: s => countOf(s, 0, 'lumber') > 0 },
  { text: 'Buildings need workers. Build a <b>Cottage</b> so more people can settle. Where you put it matters later: cottages love markets and hate mines.', glow: '#card-cottage,#confirm', done: s => countOf(s, 0, 'cottage') > 0 },
  { text: 'Every number explains itself. Tap the <b>bread</b> at the top to see what feeds your larder and what drains it.', glow: '#chip-food', done: () => app.flags.breakdown },
  { text: 'Knowledge moves you through the ages. Open <b>Learn</b> and choose your first study.', glow: '#nav-learn', done: (_s, k) => !!k.researching || k.techs.length > 0 },
  { text: 'The land beyond is hidden. Open <b>Army</b> and raise a company of <b>Spearmen</b>.', glow: '#nav-army,#train-militia', done: (s, k) => k.training.length > 0 || companiesOf(s, 0).length > 0 },
  { text: 'When they muster, tap the company, then <b>Scout</b>. You give the order; they do the rest.', glow: '#ord-scout', done: s => companiesOf(s, 0).some(c => c.order.kind === 'scout') },
  { text: 'Open <b>Realm</b> to set taxes, deal with rival courts and see the three roads to victory: conquest, the cathedral, or learning.', glow: '#nav-realm', done: () => app.flags.realm },
  { text: 'You can pause or speed time at the lower right, and still give orders while paused. Your rivals will leave you in peace for a few minutes. Rule well, my lord.', mood: 'advisor_happy' },
];
let glowing: Element[] = [];
function tutorial(s: State, k: Kingdom) {
  const el = $('tut'); for (const g of glowing) g.classList.remove('pulse'); glowing = [];
  if (s.tut < 0 || s.tut >= STEPS.length || s.over) { if (s.tut >= STEPS.length) s.tut = -1; el.className = 'parch'; last.tut = ''; return; }
  let st = STEPS[s.tut]; while (st.done && st.done(s, k)) { s.tut++; sfx.done(); if (s.tut >= STEPS.length) { s.tut = -1; el.className = 'parch'; return; } st = STEPS[s.tut]; }
  el.className = 'parch on';
  set('tut', `<img src="${img(st.mood ?? 'advisor')}" alt=""><div class="t"><span class="who">Steward · ${s.tut + 1} of ${STEPS.length}</span>${st.text}<div class="row">${st.done ? '' : `<button class="btn go" data-a="tutnext">${s.tut === STEPS.length - 1 ? 'Begin my reign' : 'Go on'}</button>`}<button class="skip" data-a="tutskip">Skip tutorial</button></div></div>`);
  if (st.glow) for (const sel of st.glow.split(',')) { const g = document.querySelector(sel); if (g) { g.classList.add('pulse'); glowing.push(g); } }
}
