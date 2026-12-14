import type { State } from './sim/sim';

// Presentation and live inputs never enter a checkpoint. The general's
// location, health, orders and abilities live in the simulation.
export const pov = {
  realm: null as State | null,
  pitch: 0, yaw: 0, headingY: 88,
  swing: -1000, signal: -1000,
  walking: false, session: 0,
};
export function firstPerson(s:State) { return pov.realm === s; }
