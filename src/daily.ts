// The Daily Realm and the Weekly Decree: what a date gives. Pure, so the same date is the same realm everywhere.
import { DECREES, type Decree, type MapSize } from './sim/data';
import { HOUSES, type House } from './sim/dominion';
import { mulberry } from './sim/mapgen';
import type { Setup } from './court';

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const noon = (key: string) => new Date(key + 'T12:00:00Z').getTime();
/** The day `n` days from `key` (calendar arithmetic, so clock changes never skip a day). */
export const shiftDay = (key: string, n: number) => new Date(noon(key) + n * 86400000).toISOString().slice(0, 10);
/** A week is named by its Monday. */
export const weekKey = (day = dayKey()) => shiftDay(day, -((new Date(noon(day)).getUTCDay() + 6) % 7));

function roll(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  const r = mulberry(h >>> 0);
  return <T>(list: readonly T[]) => list[Math.floor(r() * list.length)];
}
function setup(text: string, sizes: MapSize[]): Setup {
  const pick = roll(text), seeds = Array.from({ length: 999 }, (_, i) => i);
  const house = pick(Object.keys(HOUSES) as House[]), size = pick(sizes), layout = pick(['classic', 'classic', 'straits'] as const);
  const seed = 1 + pick(seeds) * 1000 + pick(seeds);
  return { ...(house === 'vale' ? {} : { house }), seed, size, layout, difficulty: 1, pace: 'standard', tutorial: false };
}
export const dailyRealm = (day = dayKey()) => setup('daily ' + day, ['small', 'medium', 'large']);
export function weeklyDecree(day = dayKey()) {
  const week = weekKey(day), ids = Object.keys(DECREES) as Decree[];
  const n = Math.round((noon(week) - noon('2026-01-05')) / (7 * 86400000));
  const decree = ids[((n % ids.length) + ids.length) % ids.length];
  return { week, decree, setup: { ...setup('week ' + week, ['small', 'medium']), decree } as Setup };
}
