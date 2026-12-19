import { ABIL } from '../sim/data';
import { battleEvents, type Building, type Company, type State } from '../sim/sim';
import { battleTime, launchFraction } from './time';

type Cue = 'clash' | 'arrows' | 'trebuchet' | 'impact' | 'hit';
type Listener = (s: State, x: number, y: number) => boolean;
type Mixer = Record<Cue, () => void> & { positional?:(cue:Cue,x:number,y:number)=>void };
function play(mixer:Mixer,cue:Cue,x:number,y:number){
  if(mixer.positional)mixer.positional(cue,x,y);
  else mixer[cue]();
}
const last = new WeakMap<State, { time:number; id:number; tick:number }>();

// Cross the animation's release time once. A delayed callback would keep
// playing during a pause, or after the attack had been cancelled.
export function battleAudio(s: State, enabled: boolean, hears: Listener, mixer: Mixer) {
  const now = battleTime(s);
  let cursor = last.get(s);
  if (!cursor || cursor.time > now) {
    const hits = battleEvents(s);
    cursor = { time: now, tick: s.time, id: hits[hits.length - 1]?.id ?? 0 };
    last.set(s, cursor);
    return;
  }
  const previous = cursor.time;
  cursor.time = now;
  if (s.time !== cursor.tick) {
    cursor.tick = s.time;
    for (const e of battleEvents(s)) {
      if (e.id <= cursor.id) continue;
      cursor.id = e.id;
      if (!enabled || e.result === 'miss' || now - e.t > .45 || !hears(s,e.tx,e.ty)) continue;
      if (e.type === 'siege') play(mixer,'impact',e.tx,e.ty);
      else if (e.result === 'block' || (e.kind === 'company' && launchFraction(e.type) === null)) play(mixer,'clash',e.tx,e.ty);
      else play(mixer,'hit',e.tx,e.ty);
    }
  }
  if (!enabled || previous === now || now - previous > 1) return;
  for (const c of s.companies) {
    if (c.abT) {
      const launch = c.abT.t - ABIL.archers!.dur * .80;
      if (previous < launch && launch <= now && hears(s,c.x,c.y)) play(mixer,'arrows',c.x,c.y);
    } else if (c.swing) release(c);
  }
  for (const b of s.buildings) if (b.swing) release(b);

  for(const v of s.ships??[]){
    if(v.aimAt===undefined)continue;
    const at=v.aimAt-.3;
    if(previous<at && at<=now && hears(s,v.x,v.y))play(mixer,'arrows',v.x,v.y);
  }

  function release(c: Company | Building) {
    const a = c.swing, fraction = launchFraction(c.type);
    if (!a || a.resolved || fraction === null) return;
    const at = a.started + (a.impact - a.started) * fraction;
    const offset = 'order' in c ? 0 : .5;
    if (previous < at && at <= now && hears(s, c.x + offset, c.y + offset)) {
      if (c.type === 'siege') play(mixer,'trebuchet',c.x+offset,c.y+offset);
      else play(mixer,'arrows',c.x+offset,c.y+offset);
    }
  }
}
