// Which news deserves the map. Display only: it reads the toasts the sim already writes and never changes them.
// alert = danger, decide = the player must act: both are always shown, and counted if they scroll away unread.
// loss and reward are shown briefly. note (routine news and other courts' business) goes straight to the news log.
export type Tier = 'alert' | 'decide' | 'loss' | 'reward' | 'note';
export interface NewsToast { n: number; t: number; text: string; kind: string; x?: number; y?: number; title?: string; go?: { a: string; label: string } }
export interface NewsItem extends NewsToast { tier: Tier; key: string; cnt: number; read: boolean; done: boolean; vis: number; since: number; last: number }
export const NEWS = {
  life: { alert: 8000, decide: 8000, loss: 4500, reward: 4000, note: 0 } as Record<Tier, number>,
  turn: 4000,      // ms on screen before an alert makes way for the next one waiting
  briefWait: 8000, // ms a loss or reward may wait for room before it is only in the log
  repeat: 60,      // game seconds: the same news again within this is merged without showing again
  repeatDecide: 180,
  stale: 120,      // game seconds after which old danger no longer counts as unread
  keep: 60,        // log entries kept in each of the two halves
};
const DANGER = /under attack|marches on you|march on you|marching on your|march(es)? on you|is gathering|to raid|is sending|uniting against|arming against|declared war on you|now at war|declare war on it|riding for your|pillaging|looting your|from your|gate of your keep|[Yy]our keep has fallen|bribed your garrison|Saboteurs|rise against you|from you\.|contested by|raid your|[Rr]aiders have landed|troop barge|raid party after|starving|Mobs are burning|Rioters burned|[Pp]lague has reached|Plague warning|treasury runs dry|Wages are unpaid|Still unpaid|deserting|eclipsed|Great Cathedral!|begun The Flowering|attacking with/;
const DECIDE = /[Cc]hoose (a new study|how to open)|[Tt]ap your keep to rebuild/;
const LOSS = /were destroyed|break and run|spoiled|sunk\.$|disbanded|to the ground|You lost |^Plague: |fell back to the keep|carried off .* before yours|treasury is idle|no answer came/;
const ROUTINE = /are ready for orders|^Trade barge delivered|scouts (saw|met|were)|falling back|fall back to rally|rally and return|bound their wounds|has recovered at the keep|breaking off and|^Your men cut down|has stood down|have stood down|The raid is off|has no riders/;
/** Where one piece of news belongs. Anything unrecognised that is bad or a warning is treated as danger, never dropped. */
export function tierOf(t: Pick<NewsToast, 'kind' | 'text' | 'go'>): Tier {
  if (ROUTINE.test(t.text)) return 'note';
  if (LOSS.test(t.text)) return t.kind === 'good' || t.kind === 'receipt' ? 'reward' : 'loss';
  if (t.kind === 'receipt') return 'reward';
  const hostile = t.kind === 'bad' || t.kind === 'warn';
  if (hostile && DANGER.test(t.text)) return 'alert';
  // a warning with a button, or a choice to make; a discovery with a Map button is only news
  if (t.go?.label === 'Journal') return 'reward'; // the result of your own battle
  if ((t.go && hostile) || DECIDE.test(t.text)) return 'decide';
  if (hostile) return 'alert';
  if (DANGER.test(t.text) && !/^Your men /.test(t.text)) return 'alert';
  return t.kind === 'good' ? 'reward' : 'note';
}
/** Repeats share a key: the same words with other numbers are the same news. */
export const newsKey = (text: string) => text.replace(/\d+/g, '#');
const urgentTier = (t: Tier) => t === 'alert' || t === 'decide';

export class NewsFeed {
  items: NewsItem[] = [];
  private at = 0;
  /** Take a toast in. quiet: it is already on screen as a card, banner or live chip, so it only goes to the log. */
  add(t: NewsToast, now: number, quiet = false, tier: Tier = tierOf(t)): NewsItem {
    const key = newsKey(t.text), old = this.items.find(i => i.key === key);
    if (old) {
      const fresh = !quiet && tier !== 'note' && t.t - old.last > (tier === 'decide' ? NEWS.repeatDecide : NEWS.repeat);
      this.items.splice(this.items.indexOf(old), 1); this.items.push(old);
      Object.assign(old, { n: t.n, t: t.t, text: t.text, kind: t.kind, x: t.x, y: t.y, go: t.go, last: t.t, cnt: old.cnt + 1, tier });
      if (fresh) Object.assign(old, { done: false, read: false, vis: 0, since: now });
      else if (quiet) old.done = old.read = true;
      return old;
    }
    const item: NewsItem = { ...t, tier, key, cnt: 1, read: quiet || !urgentTier(tier), done: quiet || tier === 'note', vis: 0, since: now, last: t.t };
    this.items.push(item); this.trim(); return item;
  }
  private trim() {
    for (const urgent of [true, false]) {
      let over = this.items.filter(i => urgentTier(i.tier) === urgent).length - NEWS.keep;
      for (let i = 0; over > 0 && i < this.items.length; i++) if (urgentTier(this.items[i].tier) === urgent) { this.items.splice(i--, 1); over--; }
    }
  }
  drop(n: number) { const i = this.items.findIndex(x => x.n === n); if (i >= 0) this.items.splice(i, 1); }
  /** What wants to be on the map now, danger first and oldest first (so each gets its turn), then at most `brief` passing items. */
  pick(now: number, urgent: number, brief: number): NewsItem[] {
    for (const i of this.items) if (!i.done && !urgentTier(i.tier) && !i.vis && now - i.since > NEWS.briefWait) i.done = true;
    const waiting = this.items.filter(i => !i.done);
    const first = waiting.filter(i => urgentTier(i.tier)).sort((a, b) => +(b.tier === 'alert') - +(a.tier === 'alert') || a.since - b.since);
    return [...first.slice(0, urgent), ...waiting.filter(i => !urgentTier(i.tier)).slice(0, brief)];
  }
  /** Call with what was really drawn: only time on screen counts towards expiry. */
  shown(drawn: NewsItem[], now: number, held: (n: number) => boolean = () => false) {
    const dt = Math.min(500, Math.max(0, now - this.at)); this.at = now;
    const queue = this.items.filter(i => !i.done && urgentTier(i.tier)).length, up = drawn.filter(i => urgentTier(i.tier)).length;
    for (const i of drawn) {
      i.vis += dt;
      const life = held(i.n) ? 10000 : urgentTier(i.tier) && queue > up ? NEWS.turn : NEWS.life[i.tier];
      if (i.vis >= life) i.done = true;
    }
  }
  /** Danger and decisions that are not on screen and not yet looked at. */
  unread(time: number, drawn: NewsItem[] = []) { return this.items.filter(i => !i.read && urgentTier(i.tier) && time - i.t <= NEWS.stale && !drawn.includes(i)); }
  read(n?: number) { for (const i of this.items) if (n === undefined || i.n === n) { i.read = true; if (n !== undefined) i.done = true; } }
  /** For the log: opening it reads everything, and what was waiting need not be shown again. */
  readAll() { for (const i of this.items) i.read = i.done = true; }
  reset() { this.items.length = 0; this.at = 0; }
}
export const NEWS_GROUPS: [string, Tier[]][] = [['Danger and decisions', ['alert', 'decide']], ['Losses and gains', ['loss', 'reward']], ['Routine news', ['note']]];
