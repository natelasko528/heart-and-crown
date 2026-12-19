import { app, img } from './app';
import { generalMap } from './hero-view';
import { companyAnchor, fieldHit, selectables, type ArmySet, type BoxMode } from './box-touch';
import { canLeadArmy } from './sim/army-orders';
import { leaderFeet } from './general-markers';
import { generals } from './sim/generals';
import { U } from './sim/data';
import type { Company, State } from './sim/sim';
import './solo-selection.css';

// Touch selections and their history belong to this view, never to a save.
export function soloArmy(s:State):ArmySet {
  return {ids:app.sel, general:generalMap.army===s||generalMap.realm===s};
}
export function eligibleSelection(s:State, selection:ArmySet):ArmySet {
  const available=new Set(selectables(s,0).map(c=>c.id));
  return {ids:selection.ids.filter(id=>available.has(id)), general:selection.general&&canLeadArmy(s,0)};
}

const any=(group:ArmySet)=>group.general||!!group.ids.length;
const same=(a:ArmySet,b:ArmySet)=>a.general===b.general&&a.ids.length===b.ids.length&&a.ids.every(id=>b.ids.includes(id));

export const selectionTools = {
  mode:'replace' as BoxMode,
  protect:false,
  generalTools:false,
  nearby:undefined as ArmySet|undefined,
  current:undefined as ArmySet|undefined,
  previous:undefined as ArmySet|undefined,
  reset(){
    this.mode='replace';
    this.protect=this.generalTools=false;
    this.nearby=this.current=this.previous=undefined;
  },
  // Remember the last two distinct, non-empty memberships, including a
  // general-only selection. Opening a sheet or watching a building doesn't
  // erase the army. Never issue an order when restoring a selection.
  remember(s:State) {
    const next=soloArmy(s);
    if(!any(next)||this.current&&same(this.current,next))return;
    this.previous=this.current;
    this.current={ids:next.ids.slice(),general:next.general};
  },
  recall(s:State) {
    const current=soloArmy(s);
    const prior=any(current)?this.previous:this.current;
    if(!prior)return;
    const valid=eligibleSelection(s,prior);
    if(any(valid)&&!same(current,valid))return valid;
  },
  // Preserve the first tap and double-tap semantics. If several friendly
  // markers overlap, offer their identities directly in the command bar.
  showNearby(s:State,id:number|'general'){
    this.nearby=undefined;
    if(s.tut>=0)return;
    const canvas=document.getElementById('c')!, bounds=canvas.getBoundingClientRect();
    const companies=selectables(s,0), lead=canLeadArmy(s,0)?leaderFeet(generals(s)[0]):null;
    const unit=companies.find(c=>c.id===id);
    const anchor=id==='general'?lead:unit&&companyAnchor(unit);
    if(!anchor)return;
    const close=([x,y]:[number,number])=>Math.hypot(x-anchor[0],y-anchor[1])<=30&&fieldHit(canvas,x,y,bounds);
    const ids=companies.filter(c=>c===unit||close(companyAnchor(c))).map(c=>c.id);
    const general=!!lead&&(id==='general'||close(lead));
    if(ids.length+Number(general)>1)this.nearby={ids,general};
  },
  queue(mode:BoxMode){
    app.boxNext=!app.boxNext||mode!==this.mode;
    this.mode=mode;
    this.generalTools=false;
  },
  status() {
    return app.boxNext ? this.mode==='add'?'Drag to add':this.mode==='remove'?'Drag to remove':'Drag a box to select'
      : this.protect?'Map taps select only':'';
  }
};

export function boxTools(s:State){
  const box=(mode:BoxMode,label:string)=>`<button id="selbox${mode==='replace'?'':'-'+mode}" data-a="selbox:${mode}" aria-pressed="${app.boxNext&&selectionTools.mode===mode}">${label}</button>`;
  return `<div class="box-tools" role="group" aria-label="Selection tools">
    ${box('replace','Box')}${box('add','+ Box')}${box('remove','− Box')}
    <button id="selection-only" data-a="select-only" aria-pressed="${selectionTools.protect}" title="Stop map taps from issuing orders">Select only</button>
    <button id="sel-previous" data-a="sel-previous" aria-label="Recall previous selection" aria-keyshortcuts="Backspace" title="Previous selection (Backspace)" ${selectionTools.recall(s)?'':'disabled'}>Previous</button>
  </div>`;
}

function portrait(c:Company){
  return `<i class="unit-portrait ${c.type}" style="background-image:url('${img('card_'+c.type)}')" aria-hidden="true"></i>`;
}

export function nearbyTools(s:State) {
  if(!selectionTools.nearby)return '';
  const {ids,general}=eligibleSelection(s,selectionTools.nearby);
  const count=ids.length+Number(general);
  if(count<2)return '';
  const current=soloArmy(s);
  const items=s.companies.filter(c=>ids.includes(c.id)).map(c=>{
    const label=U[c.type].name+' #'+c.id+' · '+Math.ceil(c.hp)+' HP';
    return `<button id="nearby-${c.id}" data-a="nearby:${c.id}" aria-label="Select ${label}" title="${label}" aria-pressed="${current.ids.includes(c.id)}">
      ${portrait(c)}#${c.id}</button>`;
  }).join('');
  const lead=general?`<button id="nearby-general" data-a="nearby:general" aria-label="Select general" aria-pressed="${current.general}">
    <i class="hero-medal" data-portrait="${generals(s)[0].officer?.id??'rowan'}" aria-hidden="true"></i>Gen.</button>`:'';
  return `<div id="nearby-units" role="group" aria-label="Choose among overlapping units">
    <button id="nearby-all" data-a="nearby:all" aria-label="Select all ${count} nearby units">All ${count}<br>here</button>
    ${lead}${items}</div>`;
}

export function rosterTools(sel:Company[],general:boolean) {
  if(sel.length+Number(general)<2)return '';
  const button=(action:string,id:string,label:string,art:string)=>
    `<button id="unselect-${id}" data-a="${action}" aria-label="Remove ${label} from selection" title="Remove ${label}">
      ${art}${id==='general'?'Gen.':'#'+id} <b aria-hidden="true">×</b></button>`;
  const leader=general?button('commander-toggle','general','General',
    `<i class="hero-medal" data-portrait="${generals(app.s!)[0].officer?.id??'rowan'}" aria-hidden="true"></i>`):'';
  const units=sel.map(c=>button('unselect:'+c.id,String(c.id),U[c.type].name+' #'+c.id,portrait(c))).join('');
  return `<div role="group" class="kchips solo-roster" aria-label="Remove units from selection">${leader}${units}</div>`;
}
