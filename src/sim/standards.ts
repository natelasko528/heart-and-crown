import { proper as officerName } from './officers';
import type { Honors } from './honors';
import { chronicle, toast, type Company, type State } from './sim';

// Three bounded records survive a fallen company and a rotating war log.
// A challenge is a snapshot, independent of later saves and other tabs.
export const contests=['away','beside','rescues'] as const;
export type Contest=typeof contests[number];
export type SharedVictory={officer:string; at:number};
export const validVictory=(v:SharedVictory)=>!!v&&officerName(v.officer)&&Number.isFinite(v.at)&&v.at>=0&&v.at<86400;
export type Mark={name:string; score:number; first?:SharedVictory};
export type OathTimes=Partial<Record<Contest,{name:string;at:number}>>;
export function validTimes(d:OathTimes,until=86400){
  return !!d&&typeof d==='object'&&!Array.isArray(d)&&Object.entries(d).every(([k,v])=>
    contests.some(c=>c===k)&&!!v&&validMark({name:v.name,score:1})&&Number.isFinite(v.at)&&v.at>=0&&v.at<=until);
}
export type Roll=Partial<Record<Contest,Mark>>;
export type Trial=Mark & {kind:Contest};
// One victory can only advance one of the two battle paths.
export function tally(h:Honors|undefined,kind:Contest){
  return !h?0:kind==='away'?h.wins-h.beside:kind==='rescues'?h.rescues+(h.defended??0):h.beside;
}
export const scores={away:'victories away from the general',beside:'victories beside the general',rescues:'raids stopped or sacks recovered'};
export function validMark(m:Mark){
  return !!m && (m.first===undefined||validVictory(m.first)) && typeof m.name==='string' && /^[A-Za-z][A-Za-z0-9 ]{0,47}$/.test(m.name) &&
    Number.isSafeInteger(m.score)&&m.score>0&&m.score<Number.MAX_SAFE_INTEGER;
}
export function validRoll(r:Roll){
  return !!r && typeof r==='object' && !Array.isArray(r) && Object.entries(r).every(([k,v])=>
    contests.includes(k as Contest)&&validMark(v));
}
// Keep an attainable milestone when a long map has set an exceptional best.
export const bannerGoal=(mark:Mark)=>Math.min(3,mark.score);
export const wonBanner=(s:State)=>!!s.standardTrial && (s.standards?.[s.standardTrial.kind]?.score??0)>=bannerGoal(s.standardTrial);
export const surpassed=(s:State)=>!!s.standardTrial && (s.standards?.[s.standardTrial.kind]?.score??0)>s.standardTrial.score;
export function enterStandard(s:State,c:Company){
  const h=c.honors;
  if(!h?.name||c.owner!==0||s.multiplayer)return;
  for(const kind of contests){
    const score=tally(h,kind), before=s.standards?.[kind]?.score??0;
    if(score<=before)continue;
    (s.standards??={})[kind]={name:h.name,score,...(h.first?{first:h.first}:{})};
    const rival=s.standardTrial;
    if(rival?.kind===kind && before<=rival.score && score>rival.score){
      const text=h.name+' broke the record of '+(h.name===rival.name?'their predecessors':rival.name)+' with '+score+' '+scores[kind]+'.';
      chronicle(s,text,'war');
      toast(s,0,text,'good',c.x,c.y);
    }
  }
}
