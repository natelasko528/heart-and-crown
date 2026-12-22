import { RES, type Cost, type ResKey } from './data';
import { chronicle, storeCap, toast, type State, type Site } from './sim';

// These are solo rules. An absent charter is the original, unmodified realm.
export const HOUSES = {
  vale:    {name:'Rowan Vale', rule:'Balanced stores and production. Muster: 2 free spearmen once in each age.', resource:'food', bonus:0, start:{}},
  anvil:   {name:'Ironfell', rule:'+20 stone, −20 timber. Quarries yield 18% more stone. Shieldbearers: spearmen take 40% less arrow harm.', resource:'stone', bonus:.18, start:{stone:20,timber:-20}},
  haven:   {name:'Greyhaven', rule:'+30 timber, −15 stone. Gold income and barge takings rise 10%. Hire crossbows at once for 90 gold.', resource:'gold', bonus:.1, start:{timber:30,stone:-15}},
  archive: {name:'Larkmere', rule:'+25 food, −15 gold. Scholars learn 12% faster. Wardens: spearmen see 6 tiles far.', resource:'learning', bonus:.12, start:{food:25,gold:-15}},
} as const;
export type House = keyof typeof HOUSES;
export const CHAPTERS = {
  oath:{name:'I · The broken seal', story:'Win this realm to decide who carries your banner into exile.', supplies:{}, next:['tide','pass']},
  tide:{name:'II · The salt road', story:'The ferrymen open a crossing. Take the Straits with 55 extra timber for a harbor.', supplies:{timber:55}, next:['harbor']},
  pass:{name:'II · The hidden abbey', story:'The archivists shelter your house. Claim the valley with 35 extra gold to fund your scholars.', supplies:{gold:35}, next:['script']},
  harbor:{name:'III · The inland crown', story:'The fleet sends masons upriver. Defend a new valley with 35 extra stone and win your crown.', supplies:{stone:35}, next:[]},
  script:{name:'III · The drowned library', story:'Recover the last charter across the Straits. The abbey sends 25 gold and 30 timber.', supplies:{gold:25,timber:30}, next:[]},
} as const;
export type Chapter = keyof typeof CHAPTERS;
export type Charter = {house?:House; chapter?:Chapter};
export type Envoy = {scores:number[]; holder:number; due:number; from:number};
export type Voyage = {ship:number; troop:number; enemy:number; until:number; sailed?:boolean; withdraw?:boolean; trade?:number};
export interface Dominion extends Charter {
  exchanges?:Record<number,number>;
  envoys?:Record<number,Envoy>;
  rivalAt?:number;
  voyage?:Voyage;
  sailAt?:number;
}
export function validCharter(c:Charter) {
  return (c.house===undefined||typeof c.house==='string'&&Object.prototype.hasOwnProperty.call(HOUSES,c.house))&&
    (c.chapter===undefined||typeof c.chapter==='string'&&Object.prototype.hasOwnProperty.call(CHAPTERS,c.chapter));
}
export function validDominion(s:State) {
  const d=s.dominion;
  if(d===undefined)return true;
  if(!d||typeof d!=='object'||Array.isArray(d)||!validCharter(d))return false;
  const num=(v:number)=>Number.isFinite(v)&&v>=0;
  const owner=(n:number)=>Number.isInteger(n)&&!!s.kingdoms[n];
  if(d.exchanges!==undefined&&(!d.exchanges||typeof d.exchanges!=='object'||!Object.entries(d.exchanges).every(([k,t])=>owner(+k)&&num(t))))return false;
  if(d.envoys!==undefined&&(!d.envoys||typeof d.envoys!=='object'||!Object.entries(d.envoys).every(([id,v])=>
    s.sites?.some(a=>a.id===+id&&a.sk==='village')&&v&&Array.isArray(v.scores)&&v.scores.length===s.kingdoms.length&&
    v.scores.every(score=>Number.isInteger(score)&&score>=0&&score<=9)&&num(v.due)&&(v.from===-1||owner(v.from))&&(v.holder===-1||owner(v.holder)))))return false;
  const trip=d.voyage;
  return [d.rivalAt,d.sailAt].every(t=>t===undefined||num(t))&&
    (trip===undefined||!!trip&&[trip.ship,trip.troop].every(i=>Number.isSafeInteger(i)&&i>0)&&num(trip.until)&&owner(trip.enemy)&&
    (trip.trade===undefined||Number.isInteger(trip.trade)&&trip.trade>=0&&trip.trade<s.w*s.h)&&(trip.withdraw===undefined||typeof trip.withdraw==='boolean')&&(trip.sailed===undefined||typeof trip.sailed==='boolean'));
}
export function charter(s:State):Charter {
  const d=s.dominion;
  return {...(d?.house?{house:d.house}:{}),...(d?.chapter?{chapter:d.chapter}:{})};
}
export function inherit(s:State,c:Charter) {
  if(s.multiplayer||s.headless||s.dominion||!validCharter(c)||(!c.chapter&&(!c.house||c.house==='vale')))return;
  const k=s.kingdoms[0], house=HOUSES[c.house??'vale'];
  s.dominion={house:c.house,chapter:c.chapter};
  k.name=house.name;
  const gifts:Cost=house.start, supplies:Cost=c.chapter?CHAPTERS[c.chapter].supplies:{};
  for(const r of RES)k.res[r]+=(gifts[r]??0)+(supplies[r]??0);
}
export function nextRealm(s:State,choice:string){
  if(!s.over||s.over.winner!==0||s.multiplayer)return;
  return nextChapter({...charter(s),seed:s.seed,won:true},choice);
}
export function nextChapter(result:Charter & {seed:number;won:boolean},choice:string){
  const {chapter,house,seed,won}=result;
  if(!won||!chapter)return;
  const next:Chapter|undefined=CHAPTERS[chapter].next.find(id=>id===choice);
  if(!next)return;
  // Distinct deterministic routes, independent of simulation random draws.
  const sea=next==='tide'||next==='script';
  return {chapter:next,house,tutorial:false,seed:1+(seed-1+(sea?73841:157361))%999999,
    layout:sea?'straits' as const:'classic' as const};
}

// Trade in lots. Each positive value leaves our stores, negative values arrive.
// Separate the quote from signing and revalidate every term before writing.
export type Offer={lots:Cost;safe:boolean};
export const LOT:Record<ResKey,number>={food:20,timber:20,stone:10,iron:5,gold:10};
const VALUE:Record<ResKey,number>={food:7,timber:9,stone:9,iron:10,gold:10};
export function negotiate(s:State,other:number,offer:Offer) {
  const me=s.kingdoms[0], rival=s.kingdoms[other], lots=offer?.lots;
  if(s.multiplayer||s.over||!me.alive||!other||!rival?.alive||!s.met?.includes(other)||s.war[0][other])return 'Choose a known court at peace.';
  if(!lots||typeof lots!=='object'||Array.isArray(lots)||typeof offer.safe!=='boolean'||
    Object.keys(lots).some(r=>!RES.includes(r as ResKey))||!RES.every(r=>Number.isInteger(lots[r]??0)&&Math.abs(lots[r]??0)<=5))return 'Use up to five whole lots per resource.';
  const cooldown=Math.ceil((s.dominion?.exchanges?.[other]??0)-s.time);
  if(cooldown>0)return 'Their caravan returns in '+cooldown+'s.';
  let give=0,take=0;
  const wants=rival.personality==='merchant'?'gold':rival.personality==='warlord'?'iron':'stone';
  for(const r of RES){
    const n=lots[r]??0, units=n*LOT[r];
    if(!n)continue;
    if(me.res[r]<units)return 'Your stores lack '+r+'.';
    if(rival.res[r]<-units)return 'They cannot spare that much '+r+'.';
    const receiving=units>0?rival:me;
    if(r!=='gold'&&receiving.res[r]+Math.abs(units)>(r==='food'?receiving.rates.foodCap:storeCap(s,receiving)))return 'There is too little room for '+r+'.';
    if(n>0)give+=n*VALUE[r]*(r===wants?1.25:1);
    else take-=n*VALUE[r];
  }
  if(!give||!take)return 'Offer goods and request different goods in return.';
  if(offer.safe&&s.truce[0][other]>s.time+60)return 'Safe passage is already in force.';
  const premium=s.pact[0][other]?1:s.rel[other][0]<0?1.25:1.1;
  const short=Math.ceil(take*premium+(offer.safe?20:0)-give-1e-6);
  return short>0?'Counteroffer · They favor '+wants+'. Offer more goods or reduce your request.':'';
}
// A rival can suggest a specific affordable addition. Reviewing it changes
// the unsigned draft only. Prefer the smallest number of added lots.
export function counteroffer(s:State,other:number,offer:Offer) {
  if(!negotiate(s,other,offer).startsWith('Counteroffer'))return;
  for(let add=1;add<=5;add++)for(const r of RES){
    const n=offer.lots[r]??0;
    if(n<0||n+add>5)continue;
    const revised={safe:offer.safe,lots:{...offer.lots,[r]:n+add}};
    if(!negotiate(s,other,revised))return {revised,extra:(add*LOT[r])+' '+r};
  }
}
export function sign(s:State,other:number,offer:Offer) {
  const why=negotiate(s,other,offer);
  if(why)return why;
  const me=s.kingdoms[0], rival=s.kingdoms[other];
  for(const r of RES){
    const amount=(offer.lots[r]??0)*LOT[r];
    me.res[r]-=amount;
    rival.res[r]+=amount;
  }
  if(offer.safe)s.truce[0][other]=s.truce[other][0]=s.time+120;
  s.rel[0][other]=s.rel[other][0]=Math.min(100,s.rel[other][0]+3);
  const d=s.dominion??={};
  (d.exchanges??={})[other]=s.time+60;
  me.stats.trades=(me.stats.trades??0)+1;
  chronicle(s,'Your caravan exchanged goods with '+rival.name+(offer.safe?' under two minutes of safe passage.':'.'));
  return '';
}

export const envoyCost=15;
export function influence(s:State,v:Site):Envoy{
  const record=s.dominion?.envoys?.[v.id], holder=v.friend??-1;
  if(record?.holder===holder)return record;
  // Direct village decisions can change the allegiance while an envoy travels.
  return {scores:s.kingdoms.map(k=>k.id===holder?2:0),holder,due:record?.due??0,from:record?.from??-1};
}
export function sendEnvoy(s:State,id:number,from=0){
  const v=s.sites?.find(v=>v.sk==='village'&&v.id===id), k=s.kingdoms[from];
  if(s.multiplayer||s.over||!k?.alive||!v||!s.explored[v.y*s.w+v.x])return 'Discover a village first.';
  if(s.event?.id==='village'&&s.event.data.id===id)return 'Answer the village at court first.';
  const record=influence(s,v);
  if(record.from!==-1)return 'An envoy is already on the road.';
  if(k.res.gold<envoyCost)return 'Each embassy costs 15 gold.';
  if(record.scores[from]>=9)return 'Your influence is at its peak.';
  k.res.gold-=envoyCost;
  const d=s.dominion??={};
  (d.envoys??={})[id]={...record,from,due:s.time+Math.ceil(8+Math.hypot(k.hx-v.x,k.hy-v.y))};
  d.rivalAt??=s.time+70;
  return '';
}
export function tickEnvoys(s:State){
  const d=s.dominion;
  if(s.multiplayer||!d?.envoys||!s.sites||s.over)return;
  const villages=s.sites.filter(v=>v.sk==='village'&&d.envoys![v.id]);
  for(const v of villages){
    const record:Envoy=d.envoys[v.id]=influence(s,v);
    if(record.from===-1||record.due>s.time||s.event?.id==='village'&&s.event.data.id===v.id)continue;
    const owner=record.from;
    record.from=-1;
    if(!s.kingdoms[owner]?.alive)continue;
    const scores=record.scores;
    for(const k of s.kingdoms)scores[k.id]=k.id===owner?Math.min(9,scores[k.id]+2):k.alive?Math.max(0,scores[k.id]-1):0;
    const lead=scores[owner]>Math.max(...scores.filter((_,i)=>i!==owner));
    if(lead&&scores[owner]>=3&&v.friend!==owner){
      v.friend=record.holder=owner;v.next=s.time+60;
      const note=v.name+' now sends carts to '+(owner===0?'your market':s.met?.includes(owner)?s.kingdoms[owner].name:'a rival')+'.';
      toast(s,0,note,owner===0?'good':'warn',v.x,v.y);chronicle(s,note);
    }else toast(s,0,(owner?'A rival gained':'You gained')+' influence in '+v.name+'.','info',v.x,v.y);
  }
  if(s.time<(d.rivalAt??Infinity))return;
  d.rivalAt=s.time+100;
  // Rivals pay the same fare. One counterbid per season, only at contested sites.
  for(const v of villages){
    const rival=s.kingdoms.filter(k=>k.id&&k.alive&&k.res.gold>=65&&s.met?.includes(k.id))
      .sort((a,b)=>Math.hypot(a.hx-v.x,a.hy-v.y)-Math.hypot(b.hx-v.x,b.hy-v.y))[0];
    if(rival&&influence(s,v).scores[rival.id]<5&&!sendEnvoy(s,v.id,rival.id))break;
  }
}
