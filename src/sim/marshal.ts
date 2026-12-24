// Optional campaign data. The officer's permanent record and the Crown's
// transferable assets survive changes of command. Live inputs never do.
import type { General } from './generals';
import type { OfficerState } from './officers';
import type { State } from './sim';

type Officer = OfficerState['id'];
export const branches = {
  marshal:['Rally gives +5 morale','Rally recharges 6s sooner'],
  vanguard:['Strikes deal +10% damage','Dodge costs 10 less stamina'],
} as const;
export const traits = {
  orator:{label:'Orator',goal:'Rally two companies together',effect:'+5 cohesion on later rallies'},
  hunter:{label:'Camp breaker',goal:'Deliver the final blow to a bandit camp',effect:'+20% damage against camps'},
} as const;
export const kit = {
  sword:{name:'Castle steel',effect:'+10% strike damage',cost:18},
  retinue:{name:'Surgical retinue',effect:'+1 HP per second during recovery out of combat',cost:24},
} as const;
export type Branch = keyof typeof branches;
export type Asset = keyof typeof kit;
type Trait = keyof typeof traits;
export type RecordBook = {
  service?:Partial<Record<Officer,import('./honors').Service>>;
  marshal:number;
  vanguard:number;
  deeds: {id:Officer;trait:Trait}[];
  sword?: Officer;
  retinue?: Officer;
  // Regeneration is a function of the simulation clock, even outside POV.
  exertion?: {at:number;remaining:number};
};
export const currentOfficer=(g:General):Officer=>g.officer?.id??'rowan';
export const emptyBook=():RecordBook=>({marshal:0,vanguard:0,deeds:[]});
export const book=(s:State,g:General)=>!s.multiplayer&&g.owner===0?g.command:undefined;
// Personal leadership can fund the final branch. Only the first rescue
// counts, even if the officer changes or multiple sacks fall together.
export const rescuePoint=(s:State)=>!s.multiplayer && Object.values(s.generals?.[0]?.command?.service??{}).some(v=>v?.rescues>0);
export function allowance(s:State){
  const {era,stats}=s.kingdoms[0];
  return 1+Number(era>0)+Number((stats.camps??0)>0||stats.kills>=5)+Number(rescuePoint(s));
}
export function validBook(s:State,g:General) {
  const b=g.command;
  if(b===undefined)return true;
  if(!b||typeof b!=='object'||Array.isArray(b)||g.owner!==0||s.multiplayer)return false;
  const officer=(id:unknown)=>id==='rowan'||id==='hugh'||id==='edith'||id==='maud';
  if(![b.marshal,b.vanguard].every(n=>Number.isInteger(n)&&n>=0&&n<=2)||b.marshal+b.vanguard>allowance(s))return false;
  if(!Array.isArray(b.deeds)||b.deeds.length>8||!b.deeds.every(d=>d&&officer(d.id)&&(d.trait==='hunter'||d.trait==='orator'))||
    new Set(b.deeds.map(d=>d.id+'-'+d.trait)).size!==b.deeds.length)return false;
  if(b.sword!==undefined&&!officer(b.sword)||b.retinue!==undefined&&!officer(b.retinue))return false;
  const e=b.exertion;
  return e===undefined||!!e&&Number.isFinite(e.at)&&e.at>=0&&e.at<=s.time&&Number.isFinite(e.remaining)&&e.remaining>=0&&e.remaining<=100;
}
export function hasTrait(s:State,g:General,trait:Trait){
  return !!book(s,g)?.deeds.some(d=>d.id===currentOfficer(g)&&d.trait===trait);
}
export function earnTrait(s:State,g:General,trait:Trait){
  const id=currentOfficer(g);
  if(g.owner!==0||s.multiplayer||id==='captain'||hasTrait(s,g,trait))return false;
  (g.command??=emptyBook()).deeds.push({id,trait});
  return true;
}
export function develop(s:State,action:string){
  const g=s.generals?.[0];
  if(!g||s.multiplayer||s.over||!s.kingdoms[0].alive)return 'Available in your active solo realm.';
  if(g.hp<=0||g.hurtAt+8>s.time)return 'Stay unharmed for eight seconds after recovery to change training or gear.';
  const b=g.command??emptyBook(), officer=currentOfficer(g);
  if(action==='marshal'||action==='vanguard'){
    if(b[action]>=2||b.marshal+b.vanguard>=allowance(s))return 'No training point available.';
    b[action]++;
  }else if(action==='reset'){
    if(g.readyAt>s.time)return 'Wait for Rally to recharge before retraining.';
    b.marshal=b.vanguard=0;
  }else if(action==='sword'||action==='retinue'){
    if(officer==='captain')return 'Hire a general before assigning the Crown’s equipment.';
    if(b[action]===officer)return 'Already assigned.';
    const cost=b[action]?0:kit[action].cost;
    if(s.kingdoms[0].res.gold<cost)return 'You need '+cost+' gold.';
    s.kingdoms[0].res.gold-=cost;
    b[action]=officer;
  }else return 'Unknown command.';
  g.command=b;
  return '';
}
export function strikeFactor(s:State,g:General,camp:boolean){
  const b=book(s,g);
  if(!b)return 1;
  return 1+(b.vanguard>0 ? .1 : 0)+(b.sword===currentOfficer(g) ? .1 : 0)+(camp&&hasTrait(s,g,'hunter') ? .2 : 0);
}
export function rallyDelay(s:State,g:General,base:number){
  return base-(book(s,g)?.marshal===2?6:0);
}
export function stamina(s:State,g:General){
  const last=book(s,g)?.exertion;
  return last?Math.min(100,last.remaining+Math.max(0,s.time-last.at-.6)*20):100;
}
export const dodgeCost=(s:State,g:General)=>book(s,g)?.vanguard===2?30:40;
