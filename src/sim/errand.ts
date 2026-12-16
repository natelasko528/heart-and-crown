// A suggestion uses only surveyed terrain. It does not order a march, consume
// a turn or look into the fog to find the far bank.
import { T } from './data';
import { visibleUnits } from './general-orders';
import { blocked } from './generals';
import { N8 } from './terrain';
import type { State } from './sim';

export function onBank(s: State, x: number, y: number, surveyed = false) {
  const i = Math.floor(y) * s.w + Math.floor(x);
  const water = (at: number) => (!surveyed || !!s.explored[at]) && s.terrain[at] === T.WATER;
  return s.terrain[i] === T.FORD || (s.terrain[i] !== T.WATER && (
    (i % s.w !== 0 && water(i-1)) || (i % s.w !== s.w-1 && water(i+1)) ||
    water(i+s.w) || water(i-s.w)));
}

export function errandTile(s: State, goal: 'travel'|'shore', distance: number): [number,number] | undefined {
  const h=s.generals?.[0], k=s.kingdoms[0];
  if (!h || h.hp<=0 || h.downUntil>s.time || s.over) return;
  // An ordinary tap on a visible hostile is an attack. A quest must never
  // pick that tile for the player or reveal the position of unseen troops.
  const occupied=new Set(visibleUnits(s,h).map(u=>Math.floor(u.y)*s.w+Math.floor(u.x)));
  for (const c of s.camps ?? []) occupied.add(c.y*s.w+c.x);
  const open=(i:number)=>s.explored[i] && !occupied.has(i) && s.terrain[i]!==T.WATER && !blocked(s,0,s.bAt[i]);
  const seen=new Uint8Array(s.explored.length);
  const start=Math.floor(h.y)*s.w+Math.floor(h.x);
  const queue=[start];
  seen[start]=1;
  for(let n=0;n<queue.length;n++){
    const i=queue[n], x=i%s.w, y=Math.floor(i/s.w);
    if (open(i) && (goal==='shore' ? onBank(s,x,y,true) : Math.hypot(x-k.hx,y-k.hy)>=distance)) return [x,y];
    for(const [dx,dy] of N8){
      const j=i+dy*s.w+dx;
      if (x+dx<0 || x+dx>=s.w || seen[j] || !open(j)) continue;
      if (dx && dy && !(open(i+dx) && open(i+dy*s.w))) continue;
      seen[j]=1;
      queue.push(j);
    }
  }
}
