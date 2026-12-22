import { app } from './app';
import { MiniatureMap } from './miniature-map';
import { anchor, unproject, view } from './world/view';
import { clampCam } from './render';
import { hostile, type State } from './sim/sim';
import { generalName } from './sim/generals';
import { visibleLeader } from './rival';
import { canLeadArmy } from './sim/army-orders';
import { T } from './sim/data';
import './minimap.css';

type Bounds={top:number;bottom:number;w:number};
type Target={x:number;y:number};
type Dispatch='selection'|'army'|'general';
type Hooks={
  bounds:()=>Bounds;
  order:()=>string;
  send:(kind:Dispatch,x:number,y:number,preferredOwner?:number)=>void;
  canFocus:()=>boolean;
  pan?:()=>void;
};
const icon=(d:string)=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>';
const expand=icon('M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6M5 5l5 5m4 4 5 5');
const mapIcon=icon('M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17');
const closeIcon=icon('M5 5l14 14M19 5 5 19');
const markup=`
  <div class="mm-tray">
    <canvas class="mm-dial" role="button" tabindex="0" aria-label="Live minimap. Tap or drag to look. Enter to enlarge." title="Look around · Drag to pan · Right-click to order"></canvas>
    <div class="mm-tools">
      <button class="mm-fold" aria-label="Collapse minimap" title="Collapse minimap">${icon('M5 12h14')}</button>
      <button class="mm-expand" aria-label="Enlarge minimap" aria-haspopup="dialog" title="Enlarge minimap (N)">${expand}</button>
    </div>
  </div>
  <button hidden class="mm-restore" aria-label="Show minimap" title="Show minimap">${mapIcon}</button>
  <dialog class="mm-pop" aria-label="Live battle map">
    <header>${mapIcon}<strong>Battle map</strong><button hidden class="mm-foe" title="Cycle visible enemy generals (F)">Find foe</button><span class="mm-north">↑ North</span><button class="mm-close" title="Close" aria-label="Close battle map">${closeIcon}</button></header>
    <canvas class="mm-large" tabindex="0" aria-label="Choose a destination by tapping the map or using arrow keys"></canvas>
    <div class="mm-details">
      <div class="mm-legend"><span>● Yours</span><span>■ Ally</span><span>▲ Foe</span><span>◆ Site</span>
        <span>${icon('M2 6l5 4 5-8 5 8 5-4-3 13H5z')} General</span>
        <span>${icon('M3 3h4v4h3V3h4v4h3V3h4v9l-2 2v7h-5v-7h-4v7H5v-7l-2-2z')} Keep</span>
        <span>${icon('M2 21L13 2M11 2l11 19h-7l-3-8-3 8H2L12 4z')} Camp</span><span>${icon('M2 15h20l-4 5H6zM10 15V2l9 10h-9')} Ship</span>
      </div>
      <div class="mm-pin" role="status"></div>
      <div class="mm-actions">
        <button class="mm-look">View</button>
        <button class="mm-general">Send general</button>
        <button class="mm-army">Send army</button>
        <button class="mm-send"></button>
      </div>
    </div>
  </dialog>`;
/** Phones start with the chart folded; either way the choice is remembered. */
const FOLD_KEY='hc_minimap';
function startFolded(){
  try{const v=localStorage.getItem(FOLD_KEY);if(v)return v==='folded'}catch{ /* private browsing */ }
  return matchMedia('(max-width:599px), (max-height:499px) and (pointer:coarse)').matches;
}
function keepFolded(v:boolean){folded=v;try{localStorage.setItem(FOLD_KEY,v?'folded':'open')}catch{ /* private browsing */ }}
let folded=false;

// Created only for a playable battlefield. All state here is local to the
// viewport. The host receives ordinary game orders, never pointer positions.
export function liveMap(parent:HTMLElement,s:State,seat:number,hook:Hooks){
  folded=startFolded();
  const root=document.createElement('section');
  root.id='minimap';root.ariaLabel='Minimap';root.innerHTML=markup;
  parent.append(root);
  const find=<E extends HTMLElement=HTMLElement>(name:string)=>root.querySelector<E>('.mm-'+name)!;
  const tray=find('tray'),restore=find('restore'),dialog=find<HTMLDialogElement>('pop');
  const dial=find<HTMLCanvasElement>('dial'),large=find<HTMLCanvasElement>('large');
  const send=find<HTMLButtonElement>('send'),army=find<HTMLButtonElement>('army'),leader=find<HTMLButtonElement>('general');
  const look=find<HTMLButtonElement>('look'),pin=find('pin');
  const foes=find<HTMLButtonElement>('foe');
  let tracking:number|undefined,lost=false;
  const candidates=()=>hook.canFocus()?(s.generals??[]).filter(g=>hostile(s,seat,g.owner)&&visibleLeader(s,seat,g.owner)):[];
  function follow(){
    if(tracking===undefined)return;
    const g=hook.canFocus()&&hostile(s,seat,tracking)&&visibleLeader(s,seat,tracking);
    if(g)point={x:Math.floor(g.x),y:Math.floor(g.y)};
    else {tracking=undefined;point=undefined;lost=true}
  }
  function cycle(){
    const options=candidates();
    if(!options.length)return;
    tracking=options[(options.findIndex(g=>g.owner===tracking)+1)%options.length].owner;
    lost=false;paint();
  }
  foes.onclick=cycle;
  const art=new MiniatureMap();
  if(s.multiplayer)art.prepare(s,seat);
  let point:Target|undefined,pointTime=0,paintAt=0,layoutAt=0,small=false;
  let width=0,height=0,box:Bounds,stamp='',size=0;
  let shortExpanded=false;
  function layout(){
    const base=parent.getBoundingClientRect();
    box=hook.bounds();
    width=view.width;height=view.height;
    let start=box.top,end=box.bottom;
    // Wide layouts reserve a whole column for orders but leave its upper
    // part clear. Keep the dial on the edge even when selecting an army.
    if(box.w<width-2&&!s.multiplayer){
      const bar=parent.querySelector('#cmd')?.getBoundingClientRect();
      if(bar?.height)end=Math.min(end,bar.top-base.top);
      box.w=width;
    }
    // The orbit strip and multiplayer shortcuts float over the map.
    for(const el of parent.querySelectorAll<HTMLElement>(s.multiplayer?'.mh-squad-open,.mh-quest-button':'#orbit,#mis,#tut.on')){
      const rect=el.getBoundingClientRect();
      if(rect.width&&rect.right-base.left>box.w-202&&rect.bottom-base.top<height*.64)start=Math.max(start,rect.bottom-base.top+6);
    }
    const available=Math.min(end,height)-start-10;
    const max=width<600?Math.round(width*(s.multiplayer ? .255 : .295)):Math.round(Math.min(width*.174,height*.22));
    size=Math.min(Math.max(102,max),184,Math.max(90,Math.floor(available-48)));
    small=available<138;
    // At these sizes a full chart can cover the home garrison during orders.
    const short=s.multiplayer?height<360&&width>height:
      width<=360&&height<=670&&parent.classList.contains('selmode');
    const hideTray=small||folded||(short&&!shortExpanded);
    const key=[start,size,small,hideTray,width,height].join(':');
    if(stamp!==key){
      stamp=key;
      root.style.setProperty('--mm-size',size+'px');
      root.style.top=Math.max(4,Math.ceil(start))+'px';
      tray.hidden=hideTray;
      restore.hidden=!tray.hidden;
      if(!s.multiplayer)parent.style.setProperty("--map-clearance",(tray.hidden?46:size+8)+"px");
      restore.ariaLabel=small?'Open battle map':'Show minimap';
      paintAt=0;
    }
  }
  function describe(){
    const count=candidates().length;
    foes.hidden=!count;
    const text=tracking===undefined?'Find foe':count>1?'Next foe':'Located';
    if(foes.textContent!==text)foes.textContent=text;
    const focus=tracking!==undefined;
    const caption=focus&&hook.order()?'Attack general':hook.order();
    if(focus!==leader.classList.contains('aimed')){
      leader.classList.toggle('aimed',focus);
      leader.textContent=focus?'Attack with general':'Send general';
      army.textContent=focus?'Attack with army':'Send army';
    }
    const available=!!s.generals?.[seat]&&canLeadArmy(s,seat);
    const id=point?point.y*s.w+point.x:-1;
    const charted=id>=0&&!!s.explored[id];
    const land=charted&&s.terrain[id]!==T.WATER;
    const any=s.companies.some(c=>c.owner===seat&&c.hp>0);
    send.hidden=!caption;
    if(send.textContent!==caption)send.textContent=caption;
    army.hidden=leader.hidden=!!caption;
    leader.disabled=!point||!available||!land;
    army.disabled=!point||!any||!land;
    send.disabled=!charted;
    look.disabled=!point;
    let label=lost?'Target lost · Choose another spot':'Choose a spot on the map';
    if(point){
      let region='Unexplored · Scout first';
      if(s.explored[id]){
        region=art.label(id)||
          ['Grassland','Fertile land','Forest','Highlands','Water','Ford'][s.terrain[id]];
      }
      label=tracking===undefined?region+' · '+point.x+', '+point.y:
        generalName(s,tracking)+' · '+Math.ceil(s.generals![tracking].hp)+' HP';
    }
    if(pin.textContent!==label)pin.textContent=label;
  }
  function paint(){
    if(dialog.open)follow();
    const map=dialog.open?large:dial;
    if(!dialog.open&&tray.hidden)return;
    const w=map.clientWidth;
    if(!w)return;
    const px=Math.round(w*Math.min(2,Math.max(1.5,devicePixelRatio)));
    if(map.width!==px||map.height!==px){map.width=map.height=px}
    const {w:right,top,bottom}=box;
    art.draw(map,s,seat,[unproject(0,top),unproject(right,top),unproject(right,bottom),unproject(0,bottom)],
      point&&dialog.open?{x:point.x+.5,y:point.y+.5}:undefined);
    if(dialog.open)describe();
  }
  function move(x:number,y:number){
    hook.pan?.();
    anchor(x,y,box.w/2,(box.top+box.bottom)/2);
    clampCam();app.flags.moved++;
  }
  function close(){
    if(dialog.open)dialog.close();
    tracking=undefined;lost=false;point=undefined;layoutAt=paintAt=0;
  }
  function open(){
    if(root.hidden||dialog.open||!s.kingdoms[seat].alive||s.over||document.querySelector('dialog[open]'))return;
    layout();
    if(performance.now()-pointTime>1800)point=undefined;
    dialog.showModal();large.focus({preventScroll:true});paint();
  }
  function dispatch(kind:Dispatch){
    follow();
    if(lost){paint();return}
    if(!point||s.over||!s.kingdoms[seat].alive||root.hidden)return;
    const {x,y}=point,owner=tracking;
    // Even a rejected order can disclose unseen terrain. Keep View available
    // and show the same scouting hint for mouse, controller and touch.
    if(!s.explored[y*s.w+x]){if(!dialog.open)open();else describe();return}
    close();
    hook.send(kind,x,y,owner);
    point={x,y};pointTime=performance.now();
  }
  function pick(e:PointerEvent|MouseEvent,map:HTMLCanvasElement,pan:boolean){
    const b=map.getBoundingClientRect();
    if(!b.width||!b.height)return;
    const x=Math.min(s.w-.001,Math.max(0,(e.clientX-b.left)*s.w/b.width));
    const y=Math.min(s.h-.001,Math.max(0,(e.clientY-b.top)*s.h/b.height));
    tracking=undefined;lost=false;
    point={x:Math.floor(x),y:Math.floor(y)};pointTime=performance.now();
    if(pan)move(x,y);
    paintAt=0;
    if(map===large)describe();
  }
  for(const map of [dial,large]){
    let dragging:number|undefined;
    map.onpointerdown=e=>{
      if(dragging!==undefined||!e.isPrimary||e.button!==0)return;
      e.preventDefault();dragging=e.pointerId;map.setPointerCapture(dragging);
      pick(e,map,map===dial);
    };
    map.onpointermove=e=>{if(dragging===e.pointerId)pick(e,map,map===dial)};
    map.onpointerup=e=>{if(dragging===e.pointerId){pick(e,map,map===dial);dragging=undefined}};
    map.onpointercancel=map.onlostpointercapture=()=>{dragging=undefined};
    map.oncontextmenu=e=>{
      e.preventDefault();
      if((e as PointerEvent).pointerType==='touch'||dragging!==undefined||!hook.order())return;
      pick(e,map,false);dispatch('selection');
    };
  }
  // The controller's virtual cursor sends a click with screen coordinates.
  // Native pointer clicks were already handled on pointerdown.
  large.onclick=e=>{if(e.detail===0&&(e.clientX||e.clientY))pick(e,large,false)};
  dial.onclick=e=>{if(e.detail===0)open()};
  find('fold').onclick=()=>{keepFolded(true);layout();restore.focus({preventScroll:true})};
  restore.onclick=()=>{if(small)open();else{keepFolded(false);shortExpanded=height<360||width<=360;layout();paint()}};
  find('expand').onclick=open;
  find('close').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close()};
  dialog.onclick=e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
  };
  look.onclick=()=>{follow();if(point){move(point.x+.5,point.y+.5);close()}};
  send.onclick=()=>dispatch('selection');
  leader.onclick=()=>dispatch('general');
  army.onclick=()=>dispatch('army');
  function key(e:KeyboardEvent){
    if(root.hidden||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
    if(!dialog.open){
      if(e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable]'))return;
      const activate=e.target===dial&&['Enter',' '].includes(e.key);
      if(!activate&&e.code!=='KeyN')return;
      if(e.repeat||document.querySelector('dialog[open]'))return;
      e.preventDefault();e.stopImmediatePropagation();open();return;
    }
    e.stopImmediatePropagation();
    if(e.key==='Escape'||e.code==='KeyN'){
      e.preventDefault();if(!e.repeat)close();
    }else if(e.code==='KeyF'){
      e.preventDefault();if(!e.repeat)cycle();
    }else if(e.key.startsWith('Arrow')){
      tracking=undefined;lost=false;
      e.preventDefault();
      const [x,y]=unproject(box.w/2,(box.top+box.bottom)/2);
      const p=point??{x:Math.floor(x),y:Math.floor(y)};
      point={x:Math.max(0,Math.min(s.w-1,p.x+Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'))),
        y:Math.max(0,Math.min(s.h-1,p.y+Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')))};
      paintAt=0;describe();
    }else if(e.key==='Enter'&&e.target===large){e.preventDefault();look.click()}
  }
  window.addEventListener('keydown',key,true);
  function back(){if(!dialog.open)return false;close();return true}
  function update(show:boolean){
    if(!show||s.over||!s.kingdoms[seat].alive){
      if(!root.hidden){close();root.hidden=true}
      return;
    }
    const now=performance.now();
    if(root.hidden){root.hidden=false;layoutAt=paintAt=0}
    if(now>=layoutAt||width!==view.width||height!==view.height){layoutAt=now+180;layout()}
    if(now>=paintAt){paintAt=now+100;paint()}
  }
  return {back,update,destroy(){
    window.removeEventListener('keydown',key,true);close();art.reset();root.remove();
    if(!s.multiplayer)parent.style.removeProperty("--map-clearance");
  }};
}
