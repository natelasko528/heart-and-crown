import {
  actionLabels, bind, buttonLabel, getConfig, isPadSaved, resetBindings, setOption, suspendPad,
  type Mode, type PadFrame, type PadOption, type PadStyle,
} from './pad-state';
import './pad-settings.css';

const tabs = {map:'Map', field:'First person', sticks:'Sticks', connect:'Connect'};
type Page = keyof typeof tabs;
const names = {xbox:'Xbox', ps:'PlayStation', generic:'Generic'};
const axisNames = {leftX:'Left horizontal', leftY:'Left vertical', rightX:'Right horizontal', rightY:'Right vertical'};
type Pending = {action:string, mode:Mode, expires:number} | {reset:true};

let dialog:HTMLDialogElement|undefined;
let controller:PadFrame|null=null;
let page:Page='map', pending:Pending|undefined;
let previous:HTMLElement|null=null;
let moveDelay=0, moveKey=-1;
const $ = <T extends HTMLElement=HTMLElement>(id:string)=>dialog!.querySelector<T>('#pad-'+id)!;
const style=():PadStyle=>{
  const name=getConfig().style;
  return name==='auto'?controller?.style??'xbox':name;
};
const label=(i:number)=>buttonLabel(i,style());
const family=(name:PadStyle)=>names[name];

function device(){
  const available=typeof navigator.getGamepads==='function';
  $('connected').textContent=controller
    ? `${family(controller.style)} · ${controller.standard?'Connected':'Custom layout'}`
    : available?'Pair in Bluetooth settings, then press a button.':'Gamepad access unavailable in this browser.';
  $('connected').classList.toggle('ready',!!controller);
}
function notice(message=''){
  const hint=controller?`D-pad to move · ${label(0)} select · ${label(1)} back`:'Changes save automatically on this device.';
  $('note').textContent=message||hint;
  if (!isPadSaved()) $('note').textContent='Storage unavailable. Changes last for this session.';
}
function actionPanel(mode:Mode){
  const map=mode==='map';
  const actions=Object.entries(actionLabels[mode]).map(([action,name])=>
    `<button data-pad-action="${action}" class="pad-command"><span>${name}</span><kbd></kbd></button>`);
  return `<div class="pad-summary">
    <span><b>Left stick</b>${map?'Move cursor':'Move'}</span>
    <span><b>Right stick</b>${map?'Pan camera':'Look around'}</span>
    </div>
    <p>Choose an action, then press a button. Assigned buttons swap places.</p>
    <p id="pad-warning" hidden>Buttons marked ! are unavailable on this controller. Choose a different button to use those actions.</p>
    <div class="pad-commands">${actions.join('')}</div>
    <p>${map?'Zoom works in both views. Rotate the camera in 3D.':'Hold Strike to chain attacks. Time your shield to counter.'}
    <span id="pad-pause"></span> pauses a live game.</p>`;
}
function sticksPanel(){
  const cfg=getConfig();
  const axis=(Object.keys(axisNames) as Array<keyof typeof axisNames>).map(key=>{
    const options=Array.from({length:32},(_,n)=>`<option value="${n}" ${n===cfg[key]?'selected':''}>Axis ${n+1}</option>`);
    return `<label>${axisNames[key]}<select data-pad-option="${key}">${options.join('')}</select></label>`;
  });
  const slider=(key:'sensitivity'|'deadzone',title:string,min:number,max:number)=>
    `<label class="pad-range">${title}<output id="pad-${key}-value">${Math.round(cfg[key]*100)}%</output>
      <input type="range" data-pad-option="${key}" min="${min}" max="${max}" step="1" value="${Math.round(cfg[key]*100)}"></label>`;
  return `<div class="pad-monitors">
      <span><i><b id="pad-left"></b></i>Left stick</span><span><i><b id="pad-right"></b></i>Right stick</span>
    </div>
    ${slider('sensitivity','Look sensitivity',25,300)}
    ${slider('deadzone','Stick dead zone',5,50)}
    <p>Increase the dead zone if the cursor moves on its own.</p>
    <label class="pad-check"><input type="checkbox" data-pad-option="invertY" ${cfg.invertY?'checked':''}>Invert vertical look</label>
    <h3>Axis assignment</h3>
    <p>Move one stick at a time to identify its axis. Assigning an axis that’s in use swaps the two.</p>
    <div id="pad-signal"></div>
    <div class="pad-axes">${axis.join('')}</div>`;
}
function connectPanel(){
  return `<h3>Pair your controller</h3>
    <p>Hold the Xbox Pair button until the light blinks. On PlayStation, hold PS and Create (DualSense) or PS and Share (DualShock 4).</p>
    <dl>
      <dt>Windows</dt><dd>Settings → Bluetooth &amp; devices → Add device → Bluetooth</dd>
      <dt>Mac</dt><dd>System Settings → Bluetooth</dd>
      <dt>Android</dt><dd>Settings → Connected devices → Pair new device</dd>
      <dt>iPhone or iPad</dt><dd>Settings → Bluetooth</dd>
    </dl>
    <p>Select your controller, return to the game and press a face button. You can also use a compatible USB controller.</p>
    <p>If the game can’t see it, check browser permissions and try a current browser over HTTPS. Some system buttons are reserved.</p>
    <h3>Check the connection</h3>
    <div id="pad-signal"></div>
    <p>In this setup menu, use the D-pad to move, ${label(0)} to select and ${label(1)} to go back. These controls stay fixed when you remap gameplay.</p>`;
}

function render(resetScroll=false){
  const body=$('body');
  const y=resetScroll?0:body.scrollTop;
  for(const button of dialog!.querySelectorAll<HTMLElement>('[data-pad-tab]')){
    button.setAttribute('aria-pressed',String(button.dataset.padTab===page));
  }
  body.innerHTML=page==='sticks'?sticksPanel():page==='connect'?connectPanel():actionPanel(page);
  if(page==='connect')body.tabIndex=0;
  else body.removeAttribute('tabindex');
  if(page==='map'||page==='field')updateLabels();
  body.scrollTop=y;
  device();
}
function chooseTab(tab:Page){
  page=tab;
  notice();
  render(true);
}
function focus(el:HTMLElement|null){
  if(!el)return;
  el.focus({preventScroll:true});
  el.scrollIntoView({block:'nearest',inline:'nearest'});
}
function promptFor(request:Pending,el:HTMLElement){
  previous=el;
  pending=request;
  $('panel').inert=true;
  const pane=$('prompt');
  pane.hidden=false;
  if('action' in request){
    const {mode,action}=request;
    const options=Array.from({length:64},(_,i)=>`<option value="${i}">${label(i)}</option>`);
    pane.innerHTML=`<h3>${actionLabels[mode][action]}</h3>
      <p>Press any button or choose one below. Assigned buttons swap places. Wait 15 seconds to cancel.</p>
      <select id="pad-choose" aria-label="Choose a button"><option value="">Choose a button…</option>${options.join('')}</select>
      <button id="pad-cancel">Cancel</button>`;
  }else{
    pane.innerHTML=`<h3>Restore defaults?</h3><p>This resets your map and first-person buttons, stick settings and button labels.</p>
      <button id="pad-confirm-reset">Restore defaults</button><button id="pad-cancel">Cancel</button>`;
  }
  const card=document.createElement('div');
  card.append(...pane.childNodes);
  pane.append(card);
  focus($('cancel'));
}
function dismissPrompt(message=''){
  pending=undefined;
  $('panel').inert=false;
  $('prompt').hidden=true;
  $('prompt').replaceChildren();
  focus(previous);
  previous=null;
  notice(message);
}
function assign(code:number){
  if(!pending||!('action' in pending))return;
  const {mode,action}=pending;
  const keys=getConfig().bindings[mode],old=keys[action];
  const other=Object.keys(keys).find(key=>key!==action&&keys[key]===code);
  if(!bind(mode,action,code))return;
  const name=actionLabels[mode][action];
  dismissPrompt(other?`${name} now uses ${label(code)}. ${actionLabels[mode][other]} moved to ${label(old)}.`:`${name} now uses ${label(code)}.`);
  updateLabels();
}
function updateLabels(){
  if(page==='map'||page==='field'){
    const cfg=getConfig().bindings[page];
    let missing=false;
    for(const row of dialog!.querySelectorAll<HTMLElement>('[data-pad-action]')){
      const code=cfg[row.dataset.padAction!];
      const cap=row.querySelector('kbd')!;
      const unavailable=!!controller&&code>=controller.buttons.length;
      missing||=unavailable;
      cap.textContent=label(code);
      cap.classList.toggle('unavailable',unavailable);
    }
    $('warning').hidden=!missing;
    $('pause').textContent=label(cfg.pause);
  }else if(page==='connect')render();
}
function change(el:HTMLInputElement|HTMLSelectElement){
  if(el.id==='pad-choose'){
    if(el.value!=='')assign(Number(el.value));
    return;
  }
  const key=el.dataset.padOption as PadOption;
  const value=el instanceof HTMLInputElement?el.type==='checkbox'?el.checked:Number(el.value)/100:key==='style'?el.value:Number(el.value);
  if(!setOption(key,value))return;
  if(key==='style')updateLabels();
  else if(key==='sensitivity'||key==='deadzone')$(key+'-value').textContent=el.value+'%';
  else if(key in axisNames){
    const cfg=getConfig();
    for(const select of $('body').querySelectorAll('select')){
      const axis=select.dataset.padOption as keyof typeof axisNames;
      select.value=String(cfg[axis]);
    }
  }
  notice();
}
function click(e:MouseEvent){
  const el=(e.target as HTMLElement).closest('button');
  if(!el)return;
  if(el.dataset.padTab)chooseTab(el.dataset.padTab as Page);
  else if(el.id==='pad-close')closePadSettings();
  else if(el.dataset.padAction&&(page==='map'||page==='field')){
    promptFor({mode:page,action:el.dataset.padAction,expires:performance.now()+15000},el);
  }else if(el.id==='pad-reset')promptFor({reset:true},el);
  else if(el.id==='pad-cancel')dismissPrompt();
  else if(el.id==='pad-confirm-reset'){
    resetBindings();
    $<HTMLSelectElement>('style').value='auto';
    dismissPrompt('Restored all controller defaults.');
    render();
  }
}
function create(){
  const d=document.createElement('dialog');
  d.id='pad-settings';
  d.setAttribute('aria-labelledby','pad-title');
  d.innerHTML=`<div id="pad-panel">
    <header><div><h2 id="pad-title">Controller</h2><div id="pad-connected" role="status"></div></div>
      <button id="pad-close" aria-label="Close controller settings">Done</button></header>
    <div class="pad-tabs" role="group" aria-label="Controller settings">
      ${Object.entries(tabs).map(([key,name])=>`<button data-pad-tab="${key}">${name}</button>`).join('')}
    </div>
    <div id="pad-body"></div>
    <footer><label>Button labels<select id="pad-style" data-pad-option="style">
      <option value="auto">Auto</option>${Object.entries(names).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}
      </select></label><button id="pad-reset">Restore defaults</button>
      <div id="pad-note" role="status"></div></footer>
    </div><div id="pad-prompt" role="group" aria-label="Confirm controller change" hidden></div>`;
  d.addEventListener('click',click);
  d.addEventListener('change',e=>{const el=e.target as HTMLInputElement|HTMLSelectElement;if(el.type!=='range')change(el)});
  d.addEventListener('input',e=>{const el=e.target as HTMLInputElement;if(el.type==='range')change(el)});
  d.addEventListener('cancel',e=>{e.preventDefault();closePadSettings()});
  d.addEventListener('keydown',e=>e.stopPropagation());
  d.addEventListener('pointerdown',()=>d.classList.remove('using-pad'));
  d.addEventListener('touchmove',e=>e.stopPropagation(),{passive:true});
  document.body.append(d);
  return d;
}

export function openPadSettings(){
  dialog??=create();
  if(dialog.open)return;
  controller=null;
  moveKey=-1;
  $<HTMLSelectElement>('style').value=getConfig().style;
  chooseTab('map');
  dialog.showModal();
  focus(dialog.querySelector('[data-pad-tab="map"]'));
}
export function padSettingsOpen(){return !!dialog?.open}
export function closePadSettings(){
  if(!dialog?.open)return;
  if(pending){dismissPrompt();return}
  dialog.close();
  suspendPad();
}

function navigate(dir:number){
  const el=document.activeElement as HTMLElement;
  const horizontal=dir===14||dir===15;
  const delta=dir===12||dir===14?-1:1;
  const body=$('body');
  if(!horizontal&&el===body){
    const start=body.scrollTop;
    body.scrollTop+=delta*body.clientHeight*.75;
    if(start!==body.scrollTop)return;
  }
  if(horizontal&&el instanceof HTMLSelectElement){
    const index=Math.min(el.options.length-1,Math.max(0,el.selectedIndex+delta));
    if(index!==el.selectedIndex){
      el.selectedIndex=index;
      change(el);
    }
    return;
  }
  if(horizontal&&el instanceof HTMLInputElement&&el.type==='range'){
    if(delta<0)el.stepDown();else el.stepUp();
    change(el);
    return;
  }
  const controls=Array.from((pending?$('prompt'):$('panel')).querySelectorAll<HTMLElement>('button,select,input,[tabindex="0"]'));
  const index=controls.indexOf(el);
  if(!horizontal&&!pending){
    const first=controls.find(c=>body.contains(c));
    const tab=dialog!.querySelector<HTMLElement>('[data-pad-tab][aria-pressed="true"]');
    if(el.dataset.padTab){focus(delta>0?first??null:$('close'));return}
    if(el===first&&delta<0){focus(tab);return}
    if(el.dataset.padAction&&window.matchMedia('(min-width:561px)').matches){
      const next=controls[index+delta*2];
      focus(next?.dataset.padAction?next:delta>0?$('style'):tab);
      return;
    }
  }
  focus(controls[(index+delta+controls.length)%controls.length]);
}
function signal(pad:PadFrame|null){
  if(page==='map'||page==='field')return;
  if(page==='sticks'){
    for(const [index,id] of ['left','right'].entries()){
      $(id).style.transform=`translate(${(pad?.axes[index*2]??0)*20}px,${(pad?.axes[index*2+1]??0)*20}px)`;
    }
  }
  const key=pad?.down.values().next().value;
  const moving=pad?.rawAxes.flatMap((v,i)=>Math.abs(v)>.28?[`Axis ${i+1} · ${Math.round(v*100)}%`]:[]);
  const text=key!==undefined?`Button ${key+1} · ${label(key)}`:moving?.join('  /  ')||(pad?'Move a stick or press a button.':'Waiting for a controller.');
  if($('signal').textContent!==text)$('signal').textContent=text;
}

export function updatePadSettings(pad:PadFrame|null,dt:number){
  if(!dialog?.open)return;
  const replaced=controller?.index!==pad?.index||controller?.id!==pad?.id||controller?.style!==pad?.style;
  const before=controller;
  controller=pad;
  if(replaced){
    device();updateLabels();notice();
    if(before&&pending&&'action' in pending){
      dismissPrompt('Controller changed. Choose an action to try again.');
      return;
    }
  }
  if(pending&&'action' in pending){
    if(performance.now()>=pending.expires)dismissPrompt('No button received. Your bindings are unchanged.');
    else{
      const code=pad?.pressed.values().next().value;
      if(code!==undefined)assign(code);
    }
    return;
  }
  signal(pad);
  if(!pad)return;
  if(pad.pressed.has(1)){closePadSettings();return}
  if(pad.pressed.has(0)){
    const el=document.activeElement;
    if(el instanceof HTMLElement&&dialog.contains(el)&&!(el instanceof HTMLSelectElement))el.click();
    return;
  }
  const dir=[12,13,14,15].find(n=>pad.down.has(n))??-1;
  moveDelay-=dt;
  if(dir>=0&&(pad.pressed.has(dir)||dir!==moveKey||moveDelay<=0)){
    dialog.classList.add('using-pad');
    navigate(dir);
    moveDelay=dir===moveKey?.10:.38;
  }
  moveKey=dir;
}
