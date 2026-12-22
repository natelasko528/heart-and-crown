import type { State } from './sim/sim';

// Presentation and live inputs never enter a checkpoint. The general's
// location, health, orders and abilities live in the simulation.
export const pov = {
  realm: null as State | null,
  pitch: 0, yaw: 0, headingY: 88,
  signal: -1000,
  walking: false, sprinting: false, reduced: false, session: 0,
};
export function firstPerson(s:State) { return pov.realm === s; }

export const generalMap = {
  // Mixed selection keeps the formation toolbar and its command bindings.
  army: null as State | null,
  realm: null as State | null,
  attack: false, focus: false,
  select(s:State|null, focus=false){
    if(s)this.army=null;
    this.realm=s;this.attack=false;this.focus=focus;
  }
};
