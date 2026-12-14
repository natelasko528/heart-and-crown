// Destinations that a human player can see and reach. Explore only known
// water. The same distances drive map markers and the suggested run.
import type { State } from './sim/sim';
import { isWater, tradeFigures, TRADE_MIN, type Ship } from './sim/navy';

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

export function tradeChoices(s: State, v: Ship, chart?:ReadonlyMap<number,number>) {
  const port=s.buildings.find(b=>b.id===v.home && b.owner===v.owner);
  if (!port) return {};
  let best: (ReturnType<typeof tradeFigures> & {x:number; y:number}) | undefined;
  let bulk:typeof best;
  let previous=0;
  for (const [i,steps] of chart??knownWater(s,port)) {
    // Each breadth-first layer pays the same. Prefer a shorter run on ties.
    if (steps<TRADE_MIN || steps===previous) continue;
    previous=steps;
    const next={...tradeFigures(s,v.owner,steps),x:i%s.w,y:Math.floor(i/s.w)};
    if(!bulk || next.gold>bulk.gold)bulk=next;
    if (!best || best.gold * next.seconds < next.gold * best.seconds)
      best=next;
  }
  return {best,bulk:best===bulk ? undefined : bulk};
}
