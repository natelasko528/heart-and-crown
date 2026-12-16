// Destinations that a human player can see and reach. Explore only known
// water. The same distances drive map markers and the suggested run.
import { hostile, isDone, reveal, type State } from './sim/sim';
import { isWater, tradeFigures, TRADE_MIN, waterRoute, type Ship } from './sim/navy';

export function knownWater(s:State, from:{x:number;y:number}) {
  const start=Math.floor(from.y)*s.w+Math.floor(from.x);
  const reached=new Map([[start,0]]);
  for (const [i,steps] of reached) {
    const x=i%s.w, y=Math.floor(i/s.w);
    for (const [a,b] of [[x+1,y],[x-1,y],[x,y-1],[x,y+1]]) {
      const j=b*s.w+a;
      if (s.explored[j] && !reached.has(j) && isWater(s,a,b)) reached.set(j,steps+1);
    }
  }
  return reached;
}

// Use current sight as well as charted terrain. A remembered coast says
// nothing about a new tower behind the fog. Match navy.ts shoreRange.
function shoreThreats(s: State, owner: number) {
  const forts = s.buildings.filter(b => (b.type === 'tower' || b.type === 'keep') &&
    b.hp > 0 && isDone(b) && s.kingdoms[b.owner]?.alive && hostile(s,b.owner,owner));
  if (!forts.length) return [];
  const visible = new Uint8Array(s.explored.length);
  // reveal lazily creates generals for legacy saves. Keep previews read-only.
  reveal(s.generals ? s : {...s}, visible, owner);
  return forts.filter(b => {
    const cell = b.y*s.w + b.x;
    return visible[cell] && s.explored[cell];
  }).map(b => ({x:b.x, y:b.y, range:b.type === 'keep' ? 3.3 : 3.6}));
}

type Run = ReturnType<typeof tradeFigures> & {x:number; y:number};
export function tradeChoices(s: State, v: Ship, chart?:ReadonlyMap<number,number>) {
  const port=s.buildings.find(b=>b.id===v.home && b.owner===v.owner);
  if (!port) return {};
  const routes=chart??knownWater(s,port);
  let best: Run | undefined;
  let bulk:typeof best;
  let previous=0;
  for (const [i,steps] of routes) {
    // Each breadth-first layer pays the same. Prefer a shorter run on ties.
    if (steps<TRADE_MIN || steps===previous) continue;
    previous=steps;
    const next={...tradeFigures(s,v.owner,steps),x:i%s.w,y:Math.floor(i/s.w)};
    if(!bulk || next.gold>bulk.gold)bulk=next;
    if (!best || best.gold * next.seconds < next.gold * best.seconds)
      best=next;
  }
  // Only break ties at the winning distances. Keep the quoted rate, cargo
  // and time intact even if every available course passes a hostile fort.
  const forts = shoreThreats(s,v.owner);
  const exposed = (cell:number) => forts.some(f =>
    Math.hypot(cell%s.w-f.x, Math.floor(cell/s.w)-f.y) <= f.range);
  const suggest = (run:Run | undefined) => {
    if (!run) return;
    if (forts.length) for (const [cell,steps] of routes) {
      if (steps !== run.steps) continue;
      const x=cell%s.w, y=Math.floor(cell/s.w);
      // Equal-length paths around an island can use different channels on
      // the two legs. Ask the actual navigator for each direction.
      const out=waterRoute(s,port,x,y);
      if (!out || out.some(exposed)) continue;
      const back=waterRoute(s,{owner:v.owner,x,y},port.x,port.y);
      if (back && !back.some(exposed)) return {...run,x,y,danger:false};
    }
    return {...run,danger:forts.length>0};
  };
  return {best:suggest(best),bulk:best===bulk ? undefined : suggest(bulk)};
}
