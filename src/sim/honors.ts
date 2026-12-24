// Solo honors are cosmetic. Use existing unit IDs, never the simulation RNG.
import { armyRoster, chronicle, toast, type Company, type State } from './sim';
import { currentOfficer, emptyBook } from './marshal';
import { GENERAL, generalName, type General } from './generals';
import { duel } from './duel';
import { rank } from './readiness';

export type Honors = {
  name?: string;
  wins:number;
  beside:number;
  rescues:number;
};
export type Service = { wins:number; personal:number; stands:number; rescues:number; rivals:number };
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const word=(s:unknown)=>typeof s==='string'&&/^[A-Za-z][A-Za-z0-9 ]{0,47}$/.test(s);
export function validHonors(s:State,c:Company){
  const h=c.honors;
  if(c.origin===undefined&&h===undefined)return true;
  if(s.multiplayer||c.owner!==0||c.origin!==undefined&&!word(c.origin))return false;
  return h===undefined||!!h&&typeof h==='object'&&!Array.isArray(h)&&[h.wins,h.beside,h.rescues].every(count)&&
    h.beside<=h.wins&&(h.name===undefined||rank(c)===2&&word(h.name));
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
export function honorVeteran(s:State,c:Company){
  if(c.owner!==0||s.multiplayer||rank(c)!==2||c.honors?.name||c.hp<=0)return;
  const h=history(c), home=c.origin??houses[((s.seed+c.id)>>>0)%houses.length];
  const taken=new Set(armyRoster(s,0).map(other=>other.honors?.name));
  const title=h.rescues?'Wardens':h.beside?'Lions':beasts[c.id%beasts.length];
  const base=title+' of '+home.slice(0,24);
  let name=base;
  for(let i=2;taken.has(name);i++) name=base+' '+i;
  h.name=name;
  chronicle(s,'The '+name+' earned their veteran standard.','war');
  toast(s,0,'Veteran standard earned · '+name,'good',c.x,c.y);
}
export function memorial(s:State,c:Company,attrition:boolean){
  const h=c.honors;
  if(!s.multiplayer&&c.owner===0&&h?.name)
    chronicle(s,'The '+h.name+(attrition?' were lost on campaign.':' fell in battle.')+' Victories '+h.wins+' · Beside the general '+h.beside+' · Rescues '+h.rescues+'.','war');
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
    if(g&&g.hp>0&&g.downUntil<=s.time&&Math.hypot(g.x-src.x,g.y-src.y)<=GENERAL.rallyRadius){
      h.beside++;
      if(h.name&&h.beside===1){
        const msg=h.name+' won their first victory beside '+generalName(s,0)+'.';
        chronicle(s,msg,'war');
        toast(s,0,msg,'good',src.x,src.y);
      }
    }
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
export function recordRescue(s:State,by:number,src?:Company,attacker?:'general',decisive=false){
  if(s.multiplayer||by!==0)return;
  if(src?.owner===0){
    const h=history(src);
    h.rescues++;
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
  const standard=entries.find(e=>/ fell in battle\. Victories | were lost on campaign\. Victories | brought the stolen supplies home\.| won their first victory beside /.test(e.text))
    ??entries.find(e=>e.text.endsWith('earned their veteran standard.'));
  const officer=entries.find(e=>/ · Last stand · | · Defeated | · Broke a bandit camp| rescued the stolen supplies\./.test(e.text));
  return [standard,officer].filter((e):e is State['log'][number]=>!!e);
}
