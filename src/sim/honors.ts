import { contests,enterStandard,tally,validVictory,type Contest,type SharedVictory } from './standards';
// Solo honors are cosmetic. Use existing unit IDs, never the simulation RNG.
import { armyRoster, getB, isDone, chronicle, toast, type Company, type State } from './sim';
import { currentOfficer, emptyBook } from './marshal';
import { GENERAL, generalName, type General } from './generals';
import { duel } from './duel';
import { DT } from './data';
import { rank } from './readiness';

export type Honors = {
  name?: string;
  oath?: {kind:Contest; title:string; kept:number; watch?:number; contact?:{id:number;at:number}};
  wins:number;
  beside:number;
  rescues:number;
  defended?:number;
  first?:SharedVictory;
};
export type Service = { wins:number; personal:number; stands:number; rescues:number; rivals:number };
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export const validCompanyName=(s:unknown)=>typeof s==='string'&&/^[A-Za-z][A-Za-z0-9 ]{0,47}$/.test(s);
export function validHonors(s:State,c:Company){
  const h=c.honors;
  if(c.origin===undefined&&h===undefined)return true;
  if(s.multiplayer||c.owner!==0||c.origin!==undefined&&!validCompanyName(c.origin))return false;
  return h===undefined||!!h&&typeof h==='object'&&!Array.isArray(h)&&[h.wins,h.beside,h.rescues].every(count)&&
    (h.oath===undefined||!!h.oath&&contests.includes(h.oath.kind)&&validCompanyName(h.oath.title)&&count(h.oath.kept)&&h.oath.kept<=2&&rank(c)>=h.oath.kept&&
      (h.oath.watch===undefined||h.oath.kind==='rescues'&&count(h.oath.watch)&&h.oath.watch<=WATCH_TICKS&&
        h.oath.watch<=s.tick&&(h.oath.watch<WATCH_TICKS||h.oath.kept>0))&&
      tally(h,h.oath.kind)+Number(h.oath.watch===WATCH_TICKS)>=h.oath.kept&&
      (!h.oath.kept||!!s.swornDeeds?.[h.oath.kind])&&
      (h.oath.contact===undefined||!!h.oath.contact&&Number.isSafeInteger(h.oath.contact.id)&&h.oath.contact.id>0&&
        h.oath.contact.id<s.nextId&&h.oath.contact.id!==c.id&&Number.isFinite(h.oath.contact.at)&&h.oath.contact.at>=0&&h.oath.contact.at<=s.time)&&
      !s.daily&&!s.decree&&s.tut<0&&(!h.name||h.name===h.oath.title))&&
    (h.first===undefined||h.beside>0&&validVictory(h.first)&&h.first.at<=s.time)&&
    (h.defended===undefined||count(h.defended))&&h.beside<=h.wins&&(h.name===undefined||rank(c)===2&&validCompanyName(h.name));
}
export function validService(g:General){
  const r=g.command?.service;
  if(r===undefined)return true;
  return !!r&&typeof r==='object'&&!Array.isArray(r)&&Object.entries(r).every(([id,v])=>
    ['rowan','hugh','edith','maud','captain'].includes(id)&&!!v&&typeof v==='object'&&!Array.isArray(v)&&
    [v.wins,v.personal,v.stands,v.rescues,v.rivals].every(count)&&Math.max(v.personal,v.stands,v.rivals)<=v.wins);
}
const history=(c:Company)=>c.honors??={wins:0,beside:0,rescues:0};
const service=(g:General)=>{
  const b=g.command??=emptyBook();
  return (b.service??={})[currentOfficer(g)]??={wins:0,personal:0,stands:0,rescues:0,rivals:0};
};
const houses=['Redwater','High Fell','White Oak','Blackthorn','Greyhaven','Stoneford','Longmere','Oak Ridge'];
const beasts=['Wolves','Falcons','Stags','Ravens','Bears','Hounds'];
export const vows={away:'Vanguard',beside:'Kingsguard',rescues:'Wardens'};
function titleFor(s:State,c:Company,title:string){
  const home=c.origin??houses[((s.seed+c.id)>>>0)%houses.length];
  const taken=new Set(armyRoster(s,0).map(other=>other.honors?.name??other.honors?.oath?.title));
  // Preserve the name of a fallen record holder when they are succeeded.
  for(const mark of [...Object.values(s.standards??{}),...Object.values(s.swornDeeds??{})])taken.add(mark.name);
  const base=title+' of '+home.slice(0,24);
  let name=base;
  for(let i=2;taken.has(name)||s.log.some(e=>e.kind==='war'&&(e.text.startsWith('The '+name+' fell ')||e.text.startsWith('The '+name+' were lost ')));i++) name=base+' '+i;
  return name;
}
export function canSwear(s:State,c:Company){
  return !s.multiplayer&&!s.daily&&!s.decree&&!s.over&&s.tut<0&&c.owner===0&&c.hp>0&&rank(c)<2&&
    s.companies.includes(c)&&!armyRoster(s,0).some(u=>u.honors?.oath);
}
export function swear(s:State,c:Company,key:string){
  const kind=contests.find(v=>v===key);
  if(!kind||!canSwear(s,c)||kind==='rescues'&&c.type==='siege')return false;
  const title=titleFor(s,c,vows[kind]);
  history(c).oath={kind,title,kept:0};
  chronicle(s,'The '+title+' swore their oath to the Crown.','war');
  return true;
}
// Guarding a working farm can earn the first Warden rank, once. Only
// actual fighting or recovery can earn the second and set road records.
export const WATCH_TICKS=Math.round(45/DT);
export function farmWatch(s:State,c:Company){
  const oath=c.honors?.oath;
  if(!oath||oath.kind!=='rescues'||oath.kept||c.owner!==0||s.multiplayer||c.hp<=0||
    c.order.kind!=='guard'||!c.order.id||c.route!==undefined||c.camped||c.stance===2)return;
  const farm=getB(s,c.order.id);
  if(!farm||farm.type!=='farm'||farm.owner!==0||farm.hp<=0||!isDone(farm)||
    Math.hypot(c.x-farm.x-.5,c.y-farm.y-.5)>2)return;
  oath.watch=(oath.watch??0)+1;
  if(oath.watch===WATCH_TICKS)keepOath(s,c,'rescues');
}
function keepOath(s:State,c:Company,kind:Contest){
  const oath=c.honors?.oath;
  if(!oath||oath.kind!==kind||c.hp<=0||oath.kept>=2)return;
  oath.kept++;
  // An alternative path to the same two ranks. No bonus beyond the veteran cap.
  const xp=c.xp??0;
  c.xp=Math.min(200,Math.max(oath.kept===1?80:200,xp+40));
  if(oath.kept===1){
    (s.swornDeeds??={})[kind]??={name:oath.title,at:s.time};
    const text=oath.title+' kept their oath · '+(kind==='away'?'Independent victory':kind==='beside'?'Victory with '+generalName(s,0):oath.watch===WATCH_TICKS?'Guarded a farm for 45 seconds':'Road defended');
    chronicle(s,text,'war');
    toast(s,0,'Oath kept · '+oath.title+' · '+(c.xp<200?'Seasoned':'Veteran'),'receipt',c.x,c.y);
  }
  if(c.xp===200)honorVeteran(s,c);
}
export function honorVeteran(s:State,c:Company){
  if(c.owner!==0||s.multiplayer||rank(c)!==2||c.honors?.name||c.hp<=0)return;
  const h=history(c);
  const name=h.oath?.title??titleFor(s,c,h.rescues||h.defended?'Wardens':h.beside?'Lions':beasts[c.id%beasts.length]);
  h.name=name;
  enterStandard(s,c);
  const story=h.defended?' They turned back '+h.defended+(h.defended===1?' raiding party.':' raiding parties.'):
    h.rescues?' They brought the stolen supplies home.':'';
  chronicle(s,'The '+name+' earned their veteran standard.'+story,'war');
  toast(s,0,'Veteran standard earned · '+name,'good',c.x,c.y);
}
export function memorial(s:State,c:Company,attrition:boolean){
  const h=c.honors;
  if(!s.multiplayer&&c.owner===0&&h?.oath&&!h.name)
    chronicle(s,'The '+h.oath.title+' fell before earning their veteran standard.','war');
  if(!s.multiplayer&&c.owner===0&&h?.name)
    chronicle(s,'The '+h.name+(attrition?' were lost on campaign.':' fell in battle.')+' Victories '+h.wins+' · Beside the general '+h.beside+' · Rescues '+h.rescues+(h.defended?' · Raids stopped '+h.defended:'')+'.','war');
}
const recent=new WeakMap<State,{message:string;rescue?:boolean}>();
export const feat=(s:State)=>recent.get(s);
type Result='company'|'camp'|'general';
export function recordWin(s:State,by:number,src:Company|undefined,attacker:'general'|undefined,result:Result,rival?:number){
  if(s.multiplayer||by!==0)return;
  const g=s.generals?.[0];
  if(src?.owner===0){
    const h=history(src);
    h.wins++;
    const nearby=g&&g.hp>0&&g.downUntil<=s.time&&Math.hypot(g.x-src.x,g.y-src.y)<=GENERAL.rallyRadius;
    if(nearby){
      h.beside++;
      if(h.beside===1)h.first={officer:generalName(s,0),at:s.time};
      if(h.name&&h.beside===1){
        const msg=h.name+' won their first victory beside '+generalName(s,0)+'.';
        chronicle(s,msg,'war');
        toast(s,0,msg,'good',src.x,src.y);
      }
    }
    keepOath(s,src,nearby?'beside':'away');
    enterStandard(s,src);
  }
  if(!g||attacker!=='general'||g.hp<=0)return;
  const r=service(g), direct=duel(s,0)?.hero===g, stand=g.hp<=g.maxHp*.2;
  r.wins++;
  if(direct)r.personal++;
  if(stand)r.stands++;
  if(result==='general')r.rivals++;
  const deed=result==='general'&&rival!==undefined?'Defeated '+generalName(s,rival):
    result==='camp'?'Broke a bandit camp':'Defeated a company';
  const msg=(stand?'Last stand · ':'')+deed;
  if(stand||result!=='company'||direct&&r.personal===1){
    chronicle(s,generalName(s,0)+' · '+msg+(direct?' in person':'')+'.','war');
    if(!direct)toast(s,0,msg,'good',g.x,g.y);
  }
  if(direct)recent.set(s,{message:msg});
}
// Credit participation on the same target, including when the general
// delivers the final blow. A sworn company only remembers its latest hit.
export function swornHit(s:State,c:Company|undefined,id:number){
  const oath=c?.honors?.oath;
  if(oath&&c?.owner===0&&!s.multiplayer)oath.contact={id,at:s.time};
}
export function assist(s:State,by:number,id:number,finisher?:Company){
  if(by!==0||s.multiplayer||finisher?.honors?.oath)return;
  const c=armyRoster(s,0).find(u=>u.honors?.oath);
  const hit=c?.honors?.oath?.contact;
  if(!c||c.hp<=0||!hit||hit.id!==id||s.time-hit.at>5)return;
  delete c.honors!.oath!.contact;
  recordWin(s,0,c,undefined,'company');
}
export function recordDefence(s:State,c:Company|undefined,site:string){
  if(!c||c.owner!==0||s.multiplayer)return;
  const h=history(c);
  h.defended=(h.defended??0)+1;
  keepOath(s,c,'rescues');
  if(h.defended===1){
    const subject=h.name?'The '+h.name:c.origin?'Troops from '+c.origin:'Your troops';
    const story=subject+' saved the '+site.toLowerCase()+' from raiders.';
    chronicle(s,story,'war');
    toast(s,0,story,'good',c.x,c.y);
  }
  enterStandard(s,c);
}
export function recordRescue(s:State,by:number,src?:Company,attacker?:'general',decisive=false){
  if(s.multiplayer||by!==0)return;
  if(src?.owner===0){
    const h=history(src);
    h.rescues++;
    keepOath(s,src,'rescues');
    enterStandard(s,src);
    if(h.name&&h.rescues===1)chronicle(s,'The '+h.name+' brought the stolen supplies home.','war');
  }
  const g=s.generals?.[0];
  if(g&&attacker==='general'){
    service(g).rescues++;
    chronicle(s,generalName(s,0)+' rescued the stolen supplies.','war');
    if(duel(s,0)?.hero===g)recent.set(s,{message:(decisive&&g.hp<=g.maxHp*.2?'Last stand · ':'')+'Supplies recovered',rescue:true});
  }
}

/** Draw a short epilogue from actual deeds without copying the whole log into the Annals. */
export function remembered(s:State){
  if(s.multiplayer)return [];
  const entries=s.log.slice().reverse().filter(e=>e.kind==='war');
  const standard=entries.find(e=>/ kept their oath | fell before earning | fell in battle\. Victories | were lost on campaign\. Victories | brought the stolen supplies home\.| from raiders\.| won their first victory beside /.test(e.text))
    ??entries.find(e=>e.text.includes('earned their veteran standard.'));
  const officer=entries.find(e=>/ · Last stand · | · Defeated | · Broke a bandit camp| rescued the stolen supplies\./.test(e.text));
  return [standard,officer].filter((e):e is State['log'][number]=>!!e);
}
