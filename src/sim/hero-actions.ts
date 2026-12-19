import { hostile, seesTile, type Company, type State } from './sim';
import { GENERAL, type General } from './generals';
import { duel } from './duel';
import { dodgeCost, emptyBook, stamina } from './marshal';
import { DT } from './data';

type Mark=General|Company;
const locks=new WeakMap<General,Mark>();
const bursts=new WeakMap<General,{at:number;dx:number;dy:number}>();

function visible(s:State,g:General,t:Mark){
  return t.hp>0&&(t.owner<0||s.kingdoms[t.owner]?.alive)&&hostile(s,g.owner,t.owner)&&
    Math.hypot(t.x-g.x,t.y-g.y)<=GENERAL.sight&&seesTile(s,g.owner,Math.floor(t.x),Math.floor(t.y));
}
export function locked(s:State,g:General){
  if(s.multiplayer||g.owner!==0)return;
  const t=locks.get(g);
  if(!t)return;
  if(visible(s,g,t)&&('downUntil' in t?s.generals?.[t.owner]===t:s.companies.includes(t)))return t;
  locks.delete(g);
}
export function lockTarget(s:State,next=false){
  const g=s.generals?.[0];
  if(!g||s.over||s.multiplayer||g.hp<=0||duel(s)?.hero!==g)return 'No active duel.';
  const current=locked(s,g);
  if(current&&!next){locks.delete(g);return 'Free look'}
  const options=[...s.companies,...s.generals!].filter(t=>visible(s,g,t));
  if(!options.length)return 'No visible foes within four tiles.';
  // Acquire the most central foe, then follow stable roster order so moving
  // enemies cannot repeatedly steal focus from the next target.
  const score=(t:Mark)=>{
    const a=Math.atan2(t.x-g.x,g.y-t.y)-g.yaw;
    return 1-Math.cos(a)+Math.hypot(t.x-g.x,t.y-g.y)*.1;
  };
  const pick=current?options[(options.indexOf(current)+1)%options.length]:
    options.reduce((best,t)=>score(t)<score(best)?t:best);
  locks.set(g,pick);
  return current===pick?'Only one foe in sight':'';
}

export function dodge(s:State,right:number,forward:number,yaw:number){
  const g=s.generals?.[0];
  if(!g||s.over||s.multiplayer||g.hp<=0||duel(s)?.hero!==g||![right,forward,yaw].every(Number.isFinite))return 'Cannot dodge now.';
  const left=stamina(s,g), cost=dodgeCost(s,g);
  if(g.command?.exertion&&s.time-g.command.exertion.at<.59)return 'Recovering';
  if(left<cost)return 'Need '+cost+' stamina';
  // No stick input means a backward step. Freeze the vector on commitment
  // so a change in facing during lock-on cannot bend the dodge.
  if(Math.hypot(right,forward)<.1){right=0;forward=-1}
  const norm=Math.hypot(right,forward),c=Math.cos(yaw),t=Math.sin(yaw);
  if(!Number.isFinite(norm))return 'Invalid direction.';
  (g.command??=emptyBook()).exertion={at:s.time,remaining:left-cost};
  bursts.set(g,{at:s.time,dx:(right*c+forward*t)/norm,dy:(right*t-forward*c)/norm});
  return '';
}
export function burst(s:State,g:General){
  if(s.multiplayer||g.owner!==0)return;
  const b=bursts.get(g);
  if(b&&s.time-b.at<=2*DT+1e-6)return b;
}
export function evading(g:General,now:number){
  const b=bursts.get(g);
  return !!b&&now>=b.at&&now-b.at<=DT+1e-6;
}
export function endActions(g:General){bursts.delete(g);locks.delete(g)}
