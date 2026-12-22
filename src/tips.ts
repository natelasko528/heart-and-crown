// Overhaul (first ten minutes): the lessons that left the tutorial. Each is one
// line, shown the first time it matters, once per profile, when nothing else is
// in the alert lane.
import { app, inputText } from './app';
import { companiesOf, type State, type Kingdom } from './sim/sim';

const KEY = 'hc_tips', SHOW_MS = 9000, GAP_MS = 20000;
interface Tip { id: string; text: string; act: string; when: (s: State, k: Kingdom) => boolean }
const TIPS: Tip[] = [
  { id: 'bread', text: 'Food is running down. Tap the bread above to see why.', act: 'chip:food', when: (s, k) => s.time > 20 && k.rates.net.food < 0 && k.res.food < 80 },
  { id: 'homes', text: 'Every bed is taken. A Cottage houses 6 more people.', act: 'tab:build', when: (s, k) => s.time > 20 && k.pop >= k.rates.popCap },
  { id: 'mission', text: 'Tap the goal at the top to see your next step.', act: 'mis', when: (_s, k) => k.techs.length > 0 || !!k.researching },
  { id: 'scout', text: 'Select troops, tap More, then Scout to clear the fog.', act: '', when: s => s.time > 90 && !app.sel.length && companiesOf(s, 0).some(c => c.order.kind === 'hold') },
  { id: 'deselect', text: 'Tap Deselect to lower your orders and see the realm again.', act: '', when: () => app.sel.length > 0 },
  { id: 'march', text: 'Troops selected: tap open ground to march there.', act: '', when: () => app.sel.length > 0 },
  { id: 'army', text: 'Army trains more companies. Two hold better than one.', act: 'tab:army', when: s => s.time > 150 && companiesOf(s, 0).length < 2 },
];
function seen(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return TIPS.map(t => t.id); }
}
let current: { tip: Tip; until: number; s: State; last: number; shown: number } | undefined, quietUntil = 0;
/** A tip counts as told once it has stood on screen this long, or was tapped. */
const READ_MS = 2000;
function remember(id: string) {
  const had = seen();
  if (!had.includes(id)) try { localStorage.setItem(KEY, JSON.stringify([...had, id])); } catch { /* private browsing */ }
}
export function dismissTip() { if (current) remember(current.tip.id); current = undefined; quietUntil = performance.now() + GAP_MS; }
/** The one-line tip to show in the empty alert lane, or nothing. */
export function tipHtml(s: State, k: Kingdom, covered: boolean): string {
  const now = performance.now();
  if (current && (current.s !== s || now > current.until)) { current = undefined; quietUntil = now + GAP_MS; }
  if (s.multiplayer || s.tut >= 0 || s.over || app.place || app.order || app.tab || app.selB || app.breakdown) return '';
  // the lessons about troops are wanted while they are selected, the rest when nothing else is going on
  if (!current && now >= quietUntil) {
    const had = seen();
    const tip = TIPS.find(t => !had.includes(t.id) && (!covered || app.sel.length > 0 && (t.id === 'march' || t.id === 'deselect')) && t.when(s, k));
    if (tip) current = { tip, until: now + SHOW_MS, s, last: now, shown: 0 };
  }
  if (!current) return '';
  current.shown += Math.min(now - current.last, 300); current.last = now; // time behind other alerts does not count
  if (current.shown >= READ_MS) remember(current.tip.id);
  const t = current.tip;
  return `<button class="toast tip" data-a="${t.act || 'tipok'}" id="tip-line" data-tip="${t.id}"><span>${inputText(t.text)}</span><i aria-hidden="true">${t.act ? '›' : '✓'}</i></button>`;
}
