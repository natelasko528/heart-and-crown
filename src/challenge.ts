import { previewStudy } from './sim/studies';
import { tradeRoute, SURVEY_GRANT, SHIPS } from './sim/navy';
import { PACE, DECREES } from './sim/data';
import type { Reign, Setup } from './court';
import { chapterInfo, ROAD_ORDER, ROADS, type Road } from './sim/missions';
import { canPlace, costOfB, yieldAt, fmtTime, prestige, victoryInfo, type State } from './sim/sim';

// The target travels with this save, even if the old result leaves the Hall.
type Goal = { kind: 'road'; road: Road } | { kind: 'time'; before: number; road?: Road } | { kind: 'prestige'; above: number };
declare module './sim/sim' { interface State { challenge?: Goal } }
export type Replay = { source: Reign; goals: Goal[]; times:BestTimes; picked?: Goal };

export function sameSetup(a: Setup, b: Setup) {
  return (a.house??'vale')===(b.house??'vale') && a.decree===b.decree && a.chapter===b.chapter && (a.layout ?? 'classic') === (b.layout ?? 'classic') && a.seed === b.seed && a.size === b.size && a.difficulty === b.difficulty && a.pace === b.pace && a.tutorial === b.tutorial;
}

// Compare in tenths to distinguish adjacent 0.2s turns without floating point drift.
const tenths = (seconds: number) => Math.round(seconds * 10);
const raceTime = (t: number) => fmtTime(Math.floor(t / 10)) + (t % 10 ? '.' + t % 10 : '');
export const recordTime = (seconds: number) => raceTime(tenths(seconds));
// Times are in seconds. Carry the fastest victory on each path forward
// while this exact map and ruleset remain in the device's Hall of Reigns.
export type BestTimes = Partial<Record<Reign['road'],number>>;
export function bestTimes(source:Reign, history:Reign[]): BestTimes {
  const times:BestTimes={};
  const limit=PACE[source.pace].limit;
  function consider(road:Reign['road'], seconds?:number) {
    if(typeof seconds!=='number'||!Number.isFinite(seconds)||tenths(seconds)<1||tenths(seconds)>limit*10)return;
    times[road]=Math.min(times[road]??Infinity,seconds);
  }
  for(const r of [source,...history]){
    if(!sameSetup(source,r))continue;
    if(r.won)consider(r.road,r.time);
    for(const path of [...ROAD_ORDER,'prestige'] as const)consider(path,r.bestTimes?.[path]);
  }
  return times;
}

// Preserve the familiar recent list. Older victories only need one entry
// per ruleset, containing all of its personal bests. Avoid a second write
// that could leave the Hall out of sync when a device runs out of space.
export const RECENT_REIGNS = 12;
export const RECORD_MAPS = 48;
export function retainResults(record:Reign, history:Reign[]) {
  const all = [record,...history];
  const kept = all.slice(0,RECENT_REIGNS);
  kept[0] = {...record, bestTimes:bestTimes(record,history)};
  for (const r of all.slice(RECENT_REIGNS)) {
    if (kept.length >= RECENT_REIGNS + RECORD_MAPS) break;
    const existing = kept.findIndex(k=>sameSetup(k,r));
    const times = bestTimes(r,all);
    if (Object.keys(times).length===0) continue;
    if (existing>=0) kept[existing]={...kept[existing],bestTimes:times};
    else kept.push({...r,bestTimes:times});
  }
  return kept;
}

export function replayFor(source: Reign, history: Reign[]): Replay {
  const matches = [source, ...history.filter(r => sameSetup(source, r))];
  const times = bestTimes(source, history);
  const wins = Object.values(times);
  const choices = ROAD_ORDER.filter(r => !source.won || source.road !== r);
  // Offer every other path, prioritising victories still missing on this setup.
  // A loss or prestige win leaves all three paths available.
  const won = new Set(Object.keys(times));
  choices.sort((a, b) => Number(won.has(a)) - Number(won.has(b)));
  const goals = choices.map<Goal>(road => ({ kind: 'road', road }));
  const record: Goal = wins.length
    ? { kind: 'time', before: Math.min(...wins.map(tenths)) }
    : { kind: 'prestige', above: Math.max(...matches.map(r => r.score)) };
  // Keep the suggested path and the record at their established action IDs.
  goals.splice(1, 0, record);
  return { source, goals, times };
}

// A named race must use that victory path, even if a different victory
// arrives sooner. The overall record is still available for any win.
export function pickRace(replay:Replay, name:string) {
  const overall=replay.goals[1];
  if(overall?.kind!=='time')return false;
  if(name==='any'){replay.picked=overall;return true;}
  const road=ROAD_ORDER.find(path=>path===name);
  const t=road && replay.times[road];
  if(!road || !t)return false;
  replay.picked={kind:'time',road,before:tenths(t)};
  return true;
}

// Treat saved targets as untrusted, independently of the underlying playable save.
function target(s: State): Goal | undefined {
  const g = s.challenge;
  if (g?.kind === 'road' && ROAD_ORDER.includes(g.road)) return g;
  if (g?.kind === 'time' && (g.road===undefined||ROAD_ORDER.includes(g.road)) && Number.isSafeInteger(g.before) && g.before > 0 && g.before <= tenths(s.limit)) return g;
  if (g?.kind === 'prestige' && Number.isSafeInteger(g.above) && g.above >= 0 && g.above < Number.MAX_SAFE_INTEGER) return g;
}

export const roadNames = { conquest: 'Sword', cathedral: 'Spire', learning: 'Book' };
const progress = (s: State, road: Road) => Math.floor(victoryInfo(s, s.kingdoms[0])[road] * 100) + '%';
export function goalTitle(g: Goal) {
  if (g.kind === 'time') return `${g.road ? roadNames[g.road] : 'Win'} before ${raceTime(g.before)}`;
  if (g.kind === 'prestige') return `Win with ${g.above + 1}+ prestige`;
  return `Win by the ${roadNames[g.road]}`;
}

// Opening chapters are milestones, separate from actual victory progress.
// Never count a quarry as a stage of the cathedral or a scout as a keep.
function preparation(s:State, road:Road) {
  if (s.opening !== road || s.over) return;
  const completed = (s.mis?.chDone ?? []).filter(i => i < 3);
  const n = completed.length;
  if (s.mis?.passed?.some(i => i < 3) && (s.mis?.ch ?? 0) >= 3) return;
  if (n === 3 && victoryInfo(s,s.kingdoms[0])[road] > 0) return;
  return {
    short: n === 0 ? 'Opening' : n === 3 ? 'Ready' : 'Prep ' + n + '/3',
    detail: n ? `✓ ${chapterInfo(completed[n - 1],s).title} · ${n}/3 opening chapters` : '',
  };
}

// The Daily Realm and the decree are named where a personal goal would be.
const contestName = (s: State) => s.daily ? `Daily · ${s.daily.first ? 'scored try' : 'practice'}` : s.decree ? DECREES[s.decree].name : '';
const contestHtml = (s: State) => (s.daily ? `<div class="replay-goal"><b>Daily Realm · ${s.daily.key}</b><br>${s.daily.first ? 'This is your scored try.' : 'Practice: today\'s score is already set.'}</div>` : '') +
  (s.decree && DECREES[s.decree] ? `<div class="replay-goal"><b>Weekly decree · ${DECREES[s.decree].name}</b><br>${DECREES[s.decree].rule}</div>` : '');
export function challengeLabel(s: State): string {
  const g = target(s);
  if (!g) return contestName(s);
  if (g.kind === 'time') {
    const left = g.before - tenths(s.time);
    return left > 0 ? `Goal · ${g.road?roadNames[g.road]+' ':''}${fmtTime(Math.ceil(left / 10))} left` : 'Record missed';
  }
  if (g.kind === 'prestige') return `Prestige · ${prestige(s, s.kingdoms[0])}/${g.above + 1}`;
  const prep = preparation(s,g.road);
  return `Goal · ${roadNames[g.road]} ${prep?.short ?? progress(s, g.road)}`;
}

export function challengeHtml(s: State): string {
  const g = target(s);
  if (!g) return contestHtml(s);
  const o = s.over, won = o?.winner === 0;
  let met: boolean, detail: string, expired = false;
  if (g.kind === 'time') {
    const elapsed = tenths(o?.time ?? s.time);
    const pathMatches=!g.road || o?.type===g.road;
    met = won && pathMatches && elapsed < g.before;
    expired = !o && elapsed >= g.before;
    detail = o ? `Finish · ${raceTime(elapsed)}` : expired
      ? 'The record stands. You can still win this match.'
      : `${raceTime(g.before - elapsed)} left to beat your record.`;
    if (met) detail += ` · ${raceTime(g.before - elapsed)} faster`;
    else if(won && !pathMatches && g.road)detail += ` · This race requires ${roadNames[g.road]}.`;
    else if (won && elapsed === g.before) detail += ' · Tied your best';
  } else if (g.kind === 'prestige') {
    const score = prestige(s, s.kingdoms[0]);
    met = won && score > g.above;
    detail = `Your prestige · ${score}` + (met ? ` (+${score - g.above})` : '');
  } else {
    met = won && o.type === g.road;
    const prep = preparation(s,g.road);
    const status = prep ? (prep.detail ? `<strong>${prep.detail}</strong><br>` : '') : progress(s, g.road) + ' · ';
    detail = !o ? status + ROADS[g.road].win : met ? `Victory at ${recordTime(o.time)}` : `Your progress · ${progress(s, g.road)}`;
  }
  const heading = expired ? 'Record missed' : !o ? 'Personal goal' : met ? 'Goal met' : 'Goal missed';
  const title = expired && g.kind === 'time' ? recordTime(g.before / 10) : goalTitle(g);
  return contestHtml(s) + `<div class="replay-goal${met ? ' met' : ''}"><b>${heading} · ${title}</b><br>${detail}</div>`;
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
  const plan = s.opening ?? (g?.kind === 'road' ? g.road : 'hearth');
  if (plan !== 'hearth') {
    if (plan === 'cathedral') {
      if (!hills) return 'No free hills in reach. Expand toward stone or scout for a cache to fund the Cathedral.';
      const quarry = `A quarry can yield ${stone} stone/min here. `;
      if (farm) return quarry + 'Claim the riverside farm for faster research or reserve your timber for stone.';
      if (!route || s.surveyGrant) return quarry + 'Secure stone first, then scout for a cache.';
      const port = costOfB(s,k,'harbor'), cutter = SHIPS.cutter.cost;
      const timberCost = (port.timber ?? 0) + (cutter.timber ?? 0);
      const goldCost = (port.gold ?? 0) + (cutter.gold ?? 0);
      return quarry + `Harbor and cutter cost ${timberCost} timber, ${goldCost} gold and ${port.stone ?? 0} stone. First survey pays ${SURVEY_GRANT.stone} stone or ${SURVEY_GRANT.timber} timber.`;
    }
    if (plan === 'conquest') return route ?
      'You have a trade route. Spend early timber on a harbor to pay troops, or raise spearmen now to scout a rival.' :
      'Scout the passes with spearmen. Save a hill for iron before filling it with a quarry.';
    if (plan === 'learning') return farm ?
      'A riverside farm here can speed up Crop Rotation. Start a longer study before claiming an abbey.' :
      'Send scouts beyond your borders. Let the monks of an abbey finish a long study for you.';
  }
  if (farm) return 'A fertile riverbank can speed up Crop Rotation. Look for ✦ when placing a farm.';
  if (route) return `A barge can earn ${route} gold per trip here. The same timber could train scouts to find a cache.`;
  if (timber) return `A camp by these woods can yield ${timber} timber per minute. Save room for a cottage away from industry.`;
  return 'Train spearmen to scout the fog. The first company to a cache claims its supplies.';
}
