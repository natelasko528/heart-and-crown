import { previewStudy } from './sim/studies';
import { tradeRoute, SURVEY_GRANT } from './sim/navy';
import type { Reign, Setup } from './court';
import { ROAD_ORDER, ROADS, type Road } from './sim/missions';
import { canPlace, costOfB, yieldAt, fmtTime, prestige, victoryInfo, type State } from './sim/sim';

// The target travels with this save, even if the old result leaves the Hall.
type Goal = { kind: 'road'; road: Road } | { kind: 'time'; before: number } | { kind: 'prestige'; above: number };
declare module './sim/sim' { interface State { challenge?: Goal } }
export type Replay = { source: Reign; goals: Goal[]; picked?: Goal };

export function sameSetup(a: Setup, b: Setup) {
  return a.seed === b.seed && a.size === b.size && a.difficulty === b.difficulty && a.pace === b.pace && a.tutorial === b.tutorial;
}

// Compare in tenths to distinguish adjacent 0.2s turns without floating point drift.
const tenths = (seconds: number) => Math.round(seconds * 10);
const raceTime = (t: number) => fmtTime(Math.floor(t / 10)) + (t % 10 ? '.' + t % 10 : '');
export const recordTime = (seconds: number) => raceTime(tenths(seconds));
export function replayFor(source: Reign, history: Reign[]): Replay {
  const matches = [source, ...history.filter(r => sameSetup(source, r))];
  const wins = matches.filter(r => r.won);
  const choices = ROAD_ORDER.filter(r => !source.won || source.road !== r);
  const road = choices.find(r => !wins.some(w => w.road === r)) ?? choices[0];
  const record: Goal = wins.length
    ? { kind: 'time', before: Math.min(...wins.map(w => tenths(w.time))) }
    : { kind: 'prestige', above: Math.max(...matches.map(r => r.score)) };
  return { source, goals: [{ kind: 'road', road }, record] };
}

// Treat saved targets as untrusted, independently of the underlying playable save.
function target(s: State): Goal | undefined {
  const g = s.challenge;
  if (g?.kind === 'road' && ROAD_ORDER.includes(g.road)) return g;
  if (g?.kind === 'time' && Number.isSafeInteger(g.before) && g.before > 0 && g.before <= tenths(s.limit)) return g;
  if (g?.kind === 'prestige' && Number.isSafeInteger(g.above) && g.above >= 0 && g.above < Number.MAX_SAFE_INTEGER) return g;
}

const names = { conquest: 'Sword', cathedral: 'Spire', learning: 'Book' };
const progress = (s: State, road: Road) => Math.floor(victoryInfo(s, s.kingdoms[0])[road] * 100) + '%';
export function goalTitle(g: Goal) {
  if (g.kind === 'time') return `Win before ${raceTime(g.before)}`;
  if (g.kind === 'prestige') return `Win with ${g.above + 1}+ prestige`;
  return `Win by the ${names[g.road]}`;
}

export function challengeLabel(s: State): string {
  const g = target(s);
  if (!g) return '';
  if (g.kind === 'time') {
    const left = g.before - tenths(s.time);
    return left > 0 ? `Goal · ${fmtTime(Math.ceil(left / 10))} left` : 'Goal · Time passed';
  }
  if (g.kind === 'prestige') return `Prestige · ${prestige(s, s.kingdoms[0])}/${g.above + 1}`;
  return `Goal · ${names[g.road]} ${progress(s, g.road)}`;
}

export function challengeHtml(s: State): string {
  const g = target(s);
  if (!g) return '';
  const o = s.over, won = o?.winner === 0;
  let met: boolean, detail: string;
  if (g.kind === 'time') {
    const elapsed = tenths(o?.time ?? s.time);
    met = won && elapsed < g.before;
    detail = `${o ? 'Finish' : 'Elapsed'} · ${raceTime(elapsed)}`;
    if (met) detail += ` · ${raceTime(g.before - elapsed)} faster`;
    else if (won && elapsed === g.before) detail += ' · Tied your best';
  } else if (g.kind === 'prestige') {
    const score = prestige(s, s.kingdoms[0]);
    met = won && score > g.above;
    detail = `Your prestige · ${score}` + (met ? ` (+${score - g.above})` : '');
  } else {
    met = won && o.type === g.road;
    detail = !o ? ROADS[g.road].win : met ? `Victory at ${recordTime(o.time)}` : `Your progress · ${progress(s, g.road)}`;
  }
  const heading = !o ? 'Personal goal' : met ? 'Goal met' : 'Goal missed';
  return `<div class="replay-goal${met ? ' met' : ''}"><b>${heading} · ${goalTitle(g)}</b><br>${detail}</div>`;
}

// Only read surveyed, currently buildable land. Two otherwise identical
// replays can support very different openings on opposite banks.
export function openingAdvice(s: State) {
  const g = target(s);
  if (s.time > 120 || s.tutorial || s.over) return '';
  const k = s.kingdoms[0];
  let hills = 0, stone = 0, timber = 0, route = 0, farm = false;
  const study = previewStudy(s, k, 'farm');
  for (let i=0; i<s.explored.length; i++) {
    if (!s.explored[i]) continue;
    const x=i%s.w, y=Math.floor(i/s.w);
    if (!canPlace(s,k,'quarry',x,y)) {
      hills++;
      stone=Math.max(stone,Math.round(yieldAt(s,0,'quarry',x,y).v*60));
    }
    if (!canPlace(s,k,'farm',x,y) && study(x,y).gain) farm=true;
    if (!canPlace(s,k,'lumber',x,y)) timber=Math.max(timber,Math.round(yieldAt(s,0,'lumber',x,y).v*60));
    if (!canPlace(s,k,'harbor',x,y)) route=Math.max(route,tradeRoute(s,{x,y,owner:k.id}).gold);
  }
  const harborCost = costOfB(s,k,'harbor').stone ?? 0;
  if (g?.kind === 'road') {
    if (g.road === 'cathedral') return hills ?
      `A quarry can yield ${stone} stone/min here. ${farm ? 'Claim the riverside farm for faster research or reserve your timber for stone.' : route ? `A harbor costs ${harborCost} stone. The first survey can repay ${SURVEY_GRANT.stone} stone and open up trade.` : 'Secure stone first, then scout for a cache.'}` :
      'No free hills in reach. Expand toward stone or scout for a cache to fund the Cathedral.';
    if (g.road === 'conquest') return route ?
      'You have a trade route. Spend early timber on a harbor to pay troops, or raise spearmen now to scout a rival.' :
      'Scout the passes with spearmen. Save a hill for iron before filling it with a quarry.';
    if (g.road === 'learning') return farm ?
      'A riverside farm here can speed up Crop Rotation. Start a longer study before claiming an abbey.' :
      'Send scouts beyond your borders. Let the monks of an abbey finish a long study for you.';
  }
  if (farm) return 'A fertile riverbank can speed up Crop Rotation. Look for ✦ when placing a farm.';
  if (route) return `A barge can earn ${route} gold per trip here. The same timber could train scouts to find a cache.`;
  if (timber) return `A camp by these woods can yield ${timber} timber per minute. Save room for a cottage away from industry.`;
  return 'Train spearmen to scout the fog. The first company to a cache claims its supplies.';
}
