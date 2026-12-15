import type { BattleState, Company } from '../sim/sim';
import { launchFraction } from './time';

export const wildlife=['deer','hare','sheep','cow','duck'] as const;
export type Animal=typeof wildlife[number];
export const keys=['militia','archers','knights','siege','bandits','brigands'] as const;
export type Family=typeof keys[number];
// A Volley aims at a point without creating a combat target or a swing.
export type FrameAttack=Pick<BattleState,'started'|'impact'|'braced'> & {target?:Pick<Company,'x'|'y'>};
// World pixels per Blender unit at 1x zoom, before the backing scale.
export const scale={militia:90,archers:99,knights:63,siege:54,crew:44,bandits:90,brigands:99,
  porter:39,deer:64,hare:48,sheep:59,cow:64,duck:38};
const tau=Math.PI*2;
// At 3× and 30 fps adjacent samples are 100 ms apart in simulation time.
// Reserve at least one sample after the actual release for the contact pose.
const contactDuration=3/30;
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
export function smoothStep(t:number) {
  const p=clamp(t);
  return p*p*(3-2*p);
}

// The 16-step walk loops, then eight idle poses lead into the preparation.
// Contact is frame 34. Recovery, four hit reactions and four brace poses
// complete the sequence. Only the simulation clock advances these clips.
export function companyFrame(key:Family, attack:FrameAttack, cycle:number, moving:number, brace:number,
                             age:number, t:number, reduced:boolean, crew:boolean) {
  if(reduced)return attack.braced || brace>.5 ? 47 : 16;
  const reacting=age>=0 && age<.36;
  if(attack.target) {
    const source=crew?'siege':key;
    const launch=launchFraction(source) ?? 1;
    const preparation=attack.impact-attack.started;
    const release=attack.started+launch*preparation;
    const elapsed=t-release;
    // A hit can interrupt a ready stance, but cannot erase a simultaneous
    // strike or release. Ranged units recover as the projectile travels.
    if(elapsed < -1e-7) {
      const p=clamp((t-attack.started)/Math.max(.01,launch*preparation));
      return p<.62 ? 24+Math.round(4*smoothStep(p/.62)) : 28+Math.round(5*smoothStep((p-.62)/.38));
    }
    const settle=source==='siege' ? .92 : launch<1 ? .37 : .45;
    if(elapsed<contactDuration)return 34;
    if(elapsed<settle && !reacting)return 35+Math.round(4*smoothStep((elapsed-contactDuration)/(settle-contactDuration)));
  }
  if(reacting){
    const reaction=smoothStep(age/.072)*(1-smoothStep((age-.072)/.288));
    if(reaction>.08)return 40+Math.round(3*reaction);
  }
  if(brace>.1)return 44+Math.round(3*brace);
  if(moving>.08)return Math.round(16*cycle/tau)&15;
  return 16+(Math.floor(t*3.44+cycle*1.27)&7);
}
