// Coordinates and thresholds are CSS pixels, independent of render resolution.
export type Point = { x:number; y:number };
export type BoxMode = 'replace' | 'add' | 'remove';
export type ArmySet = {ids:number[]; general:boolean};
export type Member = number | 'general';
export const panRadius = 10, boxRadius = 12;
export const holdChoices = [250,350,500,650] as const;
export function holdDelay(value:unknown) {
  return holdChoices.find(v=>v===value) ?? 350;
}
export function inside(a:Point,b:Point,p:Point) {
  return p.x>=Math.min(a.x,b.x) && p.x<=Math.max(a.x,b.x) &&
         p.y>=Math.min(a.y,b.y) && p.y<=Math.max(a.y,b.y);
}
export function spansBox(a:Point,b:Point) {
  return Math.hypot(b.x-a.x,b.y-a.y)>=boxRadius;
}

// A pan cannot turn back into an order or a box. A coalesced sample recorded
// before the deadline can still prove a pan even if the arm timer ran first.
export class Press {
  panning=false;
  armed=false;
  constructor(readonly origin:Point,readonly deadline:number,immediate=false) {
    this.armed=immediate;
  }
  sample(p:Point,time:number) {
    if(time<this.deadline && Math.hypot(p.x-this.origin.x,p.y-this.origin.y)>=panRadius){
      this.panning=true;
      this.armed=false;
    }
    // Use the contact timestamp, including for a release queued before a
    // delayed frame. A busy renderer must not turn a quick tap into a hold.
    this.armed=!this.panning && time>=this.deadline;
  }
}

export function combine(mode:BoxMode,prior:ArmySet,eligible:Member[],hits:Member[]):ArmySet {
  const allowed=new Set(eligible);
  const result=new Set<Member>();
  if(mode!=='replace'||!hits.length){
    for(const id of prior.ids)if(allowed.has(id))result.add(id);
    if(prior.general&&allowed.has('general'))result.add('general');
  }
  for(const id of hits)if(allowed.has(id)){
    if(mode==='remove')result.delete(id);
    else result.add(id);
  }
  const general=result.delete('general');
  return {ids:[...result] as number[],general};
}
