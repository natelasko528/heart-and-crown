import { DT } from '../sim/data';
import type { State } from '../sim/sim';

const frames=new WeakMap<State,number>();

// The main loop supplies its remaining simulation seconds once per frame.
// Every layer then uses the same instant, even during a pause or speed change.
export function setBattleTime(s:State,remainder:number) {
  // Adding a nearly full remainder to a large timestamp can round up to
  // the next tick. Stay just below it so the pose never snaps back a tick.
  frames.set(s,s.time+Math.max(0,Math.min(DT-1e-9,remainder)));
}

export function battleTime(s:State) {
  const time=frames.get(s);
  return time!==undefined && time>=s.time && time<s.time+DT ? time : s.time;
}

// Fraction of the preparation pose at which a projectile leaves the formation.
export function launchFraction(type:string) {
  if (type === 'siege') return .18;
  return type === 'keep' || type === 'tower' || type === 'cutter' || type === 'archers' || type === 'brigands' ? .25 : null;
}
