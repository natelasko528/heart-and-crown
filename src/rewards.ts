// Overhaul (first ten minutes): a two-second painted banner for the moments worth
// marking. It takes no taps, never sits on a control and needs no answer. The
// full words stay in the News journal.
import './rewards.css';
import { img } from './app';
import { RES, ERA_NAMES, type ResKey } from './sim/data';
import { sfx } from './audio';
import type { State } from './sim/sim';

const SHOW_MS = 2400;
interface Banner { kind: string; pic: string; title: string; line: string; sound?: () => void; loot: ResKey[] }
const queue: Banner[] = [];
let shown: Banner | undefined, until = 0;
const fought = new WeakSet<State>();
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const paid = (text: string) => RES.filter(r => new RegExp(`\\d+ ${r}\\b`).test(text));

/** Turn a news line into a banner. True when the banner replaces the toast or card. */
export function rewardNews(s: State, ts: State['toasts'][number]): boolean {
  if (s.multiplayer || ts.kind === 'bad') return false;
  let b: Banner | undefined;
  const done = /^Chapter (\d+) complete$/.exec(ts.title ?? '') ?? /^(.+) complete · /.exec(ts.text);
  if (done) {
    const next = /Next, chapter \d+: ([^.]+)\./.exec(ts.text)?.[1];
    b = { kind: 'chapter', pic: 'ev_ambition', title: ts.title ?? `${done[1]} complete`, line: ts.reward || ts.text.split(' · ').slice(1).join(' · ') || (next ? 'Next: ' + next : ''), sound: sfx.ambition, loot: paid(ts.reward ?? ts.text) };
  } else if (ts.pic?.startsWith('era_')) {
    b = { kind: 'age', pic: ts.pic, title: ts.title ?? ERA_NAMES[Number(ts.pic.slice(4))], line: ts.text.split('. ')[0].replace(/\.$/, '') + '.', sound: sfx.age, loot: [] };
  } else if (/ mastered\./.test(ts.text)) {
    b = { kind: 'study', pic: 'ui_learn', title: ts.text.split(' mastered.')[0] + ' mastered', line: /Choose a new study/.test(ts.text) ? 'Choose a new study in Learn' : '', sound: sfx.study, loot: [] };
  } else if (/has fallen to your banners|^Camp destroyed/.test(ts.text)) {
    b = { kind: 'victory', pic: 'screen_victory', title: 'Great victory', line: ts.text.split(' · ').slice(0, 2).join(' · '), sound: sfx.fanfare, loot: paid(ts.text) };
  } else if (/^Your men cut down/.test(ts.text) && !fought.has(s) && !s.kingdoms[0].stats.kills && !s.kingdoms[0].stats.camps) {
    fought.add(s);
    b = { kind: 'fight', pic: 'screen_conquest', title: 'First fight won', line: /\+\d+ gold/.exec(ts.text)?.[0] ?? 'The road is clear', sound: sfx.fanfare, loot: paid(ts.text) };
  }
  if (!b) return false;
  if (queue.length > 2) queue.shift();
  queue.push(b);
  return true;
}
export function resetRewards() { queue.length = 0; shown = undefined; until = 0; document.getElementById('banner')?.remove(); document.getElementById('app')?.style.removeProperty('--banH'); }

/** The icons of what was paid arc from the banner to their place in the top bar. */
function fly(from: DOMRect, loot: ResKey[]) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const app = document.getElementById('app')!, base = app.getBoundingClientRect();
  for (const [i, r] of loot.entries()) {
    const to = document.getElementById('chip-' + r)?.getBoundingClientRect(); if (!to?.width) continue;
    for (let n = 0; n < 3; n++) {
      const coin = document.createElement('img'); coin.className = 'flyer'; coin.alt = ''; coin.src = img('ico_' + r);
      const x = from.left + from.width / 2 - base.left - 12, y = from.top + from.height / 2 - base.top - 12;
      coin.style.left = x + 'px'; coin.style.top = y + 'px';
      app.append(coin);
      const run = coin.animate([{ transform: 'translate(0,0) scale(1.2)', opacity: 0 }, { opacity: 1, offset: .15 },
        { transform: `translate(${to.left + to.width / 2 - base.left - 12 - x}px,${to.top + to.height / 2 - base.top - 12 - y}px) scale(.8)`, opacity: .9 }],
        { duration: 750, delay: 350 + i * 120 + n * 90, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'both' });
      run.onfinish = run.oncancel = () => coin.remove();
    }
  }
}
/** Called on every HUD refresh. `covered`: a full page or card is up, so the banner waits. */
export function rewardBanner(covered: boolean) {
  const app = document.getElementById('app')!, now = performance.now();
  let el = document.getElementById('banner');
  if (el && now > until) { el.remove(); el = null; shown = undefined; app.style.removeProperty('--banH'); }
  if (!el && !covered && queue.length) {
    shown = queue.shift()!; until = now + SHOW_MS * (shown.kind === 'study' ? .75 : 1);
    el = document.createElement('div'); el.id = 'banner'; el.className = shown.kind; el.setAttribute('role', 'status');
    el.innerHTML = `<img src="${img(shown.pic)}" alt=""><span><b>${esc(shown.title)}</b>${shown.line ? `<small>${esc(shown.line)}</small>` : ''}</span>`;
    app.append(el);
    shown.sound?.();
    place(app, el);
    fly(el.getBoundingClientRect(), shown.loot);
  }
  if (el) { el.hidden = covered; place(app, el); }
}
/** Sit on the open map, under the top bar, the mission line and the steward. */
function place(app: HTMLElement, el: HTMLElement) {
  const base = app.getBoundingClientRect();
  let top = 0;
  for (const id of ['top', 'mis', 'tut']) {
    const r = document.getElementById(id)?.getBoundingClientRect();
    if (r?.height) top = Math.max(top, r.bottom - base.top);
  }
  el.style.top = Math.ceil(top + 4) + 'px';
  // stay clear of the chart or its button in the corner of the map
  el.style.right = '';
  const own = el.getBoundingClientRect();
  for (const map of document.querySelectorAll('#minimap .mm-tray, #minimap .mm-restore')) {
    const r = map.getBoundingClientRect();
    if (r.width && r.top < own.bottom && r.bottom > own.top && r.left < own.right) el.style.right = Math.ceil(base.right - r.left + 6) + 'px';
  }
  app.style.setProperty('--banH', el.hidden ? '0px' : el.offsetHeight + 4 + 'px');
}
