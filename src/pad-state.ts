// The browser supplies an OS-paired controller. Never store the hardware ID,
// connection slot or live inputs with a realm or a control layout.
export type Mode='map'|'field';
export type PadStyle='xbox'|'ps'|'generic';
type Layout<T>=Record<Mode, Record<string,T>>;
export interface PadConfig {
  bindings:Layout<number>;
  leftX:number; leftY:number; rightX:number; rightY:number;
  deadzone:number; sensitivity:number; invertY:boolean; style:'auto'|PadStyle;
}
export type PadOption=Exclude<keyof PadConfig,'bindings'>;
export interface PadFrame {
  id:string; index:number; standard:boolean; style:PadStyle;
  // Physical inputs for setup. Only axes and the three sets drive gameplay.
  rawAxes:number[]; buttons:number[];
  axes:number[]; down:Set<number>; pressed:Set<number>; released:Set<number>;
}

// W3C standard positions, independent of which glyphs are printed on the pad.
export const defaults:Layout<number>={
  map:{select:0,back:1,build:2,army:3,zoomOut:6,zoomIn:7,rotateLeft:4,rotateRight:5,
    general:8,pause:9,home:10,overview:11,up:12,down:13,left:14,right:15},
  field:{strike:7,shield:6,rally:3,escort:2,back:1,pause:9,map:8,dodge:0,lock:11,switch:5,cycle:15,armory:12,sprint:10},
};
export const actionLabels:Layout<string>={
  map:{select:'Select or order',back:'Back or cancel',build:'Build',army:'Army',
    zoomOut:'Zoom out',zoomIn:'Zoom in',rotateLeft:'Rotate left',rotateRight:'Rotate right',
    general:'General',pause:'Pause or resume',home:'Keep',overview:'Overview',
    up:'Up',down:'Down',left:'Left',right:'Right'},
  field:{strike:'Strike',shield:'Shield',rally:'Rally',escort:'Escort',dodge:'Dodge',lock:'Lock target',switch:'Next target',cycle:'Next weapon',armory:'Armory',sprint:'Sprint',
    back:'Back',pause:'Pause or resume',map:'Return to map'},
};
const labels={
  xbox:['A','B','X','Y','LB','RB','LT','RT','View','Menu','LS','RS','↑','↓','←','→','Xbox'],
  ps:['✕','○','□','△','L1','R1','L2','R2','Share','Options','L3','R3','↑','↓','←','→','PS','Touchpad'],
};
export function buttonLabel(index:number,style:PadStyle):string {
  return (style!=='generic'&&labels[style]?.[index])||('Button '+(index+1));
}

const storageKey='hc_controller_v1';
const sticks=['leftX','leftY','rightX','rightY'] as const;
const fresh=():PadConfig=>({bindings:{map:{...defaults.map},field:{...defaults.field}},
  leftX:0,leftY:1,rightX:2,rightY:3,deadzone:.16,sensitivity:1,invertY:false,style:'auto'});
const validIndex=(n:unknown,max:number):n is number=>
  typeof n==='number' && Number.isInteger(n) && n>=0 && n<max;
function validOption(key:PadOption,value:unknown){
  switch(key){
    case 'style':return value==='auto'||value==='xbox'||value==='ps'||value==='generic';
    case 'invertY':return typeof value==='boolean';
    case 'deadzone':return typeof value==='number' && value>=.05 && value<=.5;
    case 'sensitivity':return typeof value==='number' && value>=.25 && value<=3;
    default:return sticks.some(k=>k===key)&&validIndex(value,32);
  }
}
let saved=true;
function readConfig():PadConfig{
  const next=fresh();
  let raw:string|null;
  try {raw=localStorage.getItem(storageKey)}
  catch {saved=false;return next}
  if(!raw)return next;
  try {
    const data=JSON.parse(raw);
    if(!data||typeof data!=='object')return next;
    for(const key of ['style','sensitivity','invertY','deadzone'] as const){
      if(validOption(key,data[key]))Object.assign(next,{[key]:data[key]});
    }
    // Validate together to avoid two actions sharing the same input.
    if(sticks.every(k=>validOption(k,data[k]))&&new Set(sticks.map(k=>data[k])).size===4){
      for(const key of sticks)next[key]=data[key];
    }
    for(const mode of ['map','field'] as const){
      const layout=data.bindings?.[mode], keys=Object.keys(defaults[mode]);
      // Extend a pre-dodge preset without stealing a remapped trigger.
      if(mode==='field'&&layout&&typeof layout==='object'&&['dodge','lock','switch'].every(k=>!(k in layout))){
        const taken=new Set(Object.values(layout));
        for(const k of ['dodge','lock','switch']){
          const free=[defaults.field[k],0,11,5,4,10,12,13,14,15,1,2,3,6,7,8,9].find(n=>!taken.has(n));
          if(free!==undefined){layout[k]=free;taken.add(free)}
        }
      }
      // Older presets may use any of the new defaults for a custom binding.
      if(mode==='field'&&layout&&typeof layout==='object'&&['cycle','armory','sprint'].every(k=>!(k in layout))){
        const used=new Set(Object.values(layout));
        for(const key of ['cycle','armory','sprint']){
          const free=[defaults.field[key],4,10,12,13,14,15,0,1,2,3,5,6,7,8,9,11].find(n=>!used.has(n));
          if(free!==undefined){layout[key]=free;used.add(free)}
        }
      }
      if(layout&&keys.every(k=>validIndex(layout[k],64))&&new Set(keys.map(k=>layout[k])).size===keys.length){
        for(const key of keys)next.bindings[mode][key]=layout[key];
      }
    }
  }catch { /* Invalid JSON leaves the built-in controls available. */ }
  return next;
}
let config=readConfig();
function save(){
  try {localStorage.setItem(storageKey,JSON.stringify(config));saved=true}
  catch {saved=false}
}
export function getConfig():PadConfig{return config}
export function isPadSaved(){return saved}
export function bind(mode:Mode,action:string,button:number):boolean {
  if((mode!=='map'&&mode!=='field')||!validIndex(button,64))return false;
  const keys=config.bindings[mode];
  if(!Object.prototype.hasOwnProperty.call(keys,action))return false;
  const conflict=Object.keys(keys).find(k=>keys[k]===button);
  if(conflict)keys[conflict]=keys[action];
  keys[action]=button;
  save();
  suspendPad();
  return true;
}
export function setOption(key:PadOption,value:unknown):boolean {
  if(!validOption(key,value))return false;
  const conflict=sticks.find(k=>config[k]===value);
  if(sticks.some(k=>k===key)){
    if(conflict)config[conflict]=config[key] as number;
    suspendPad();
  }
  Object.assign(config,{[key]:value});
  save();
  return true;
}
export function resetBindings(mode?:Mode){
  if(mode==='map'||mode==='field')config.bindings[mode]={...defaults[mode]};
  else if(mode===undefined)config=fresh();
  else return;
  save();
  suspendPad();
}
// deleteAllData has already removed all hc_* keys. Do not write one back.
export function clearPadConfig(){
  config=fresh();
  saved=true;
  suspendPad();
}

function glyphs(pad:Gamepad):PadStyle {
  if(config.style!=='auto')return config.style;
  if(/playstation|dualshock|dualsense|sony|wireless controller.*054c|054c[-: ]/i.test(pad.id))return 'ps';
  if(/xbox|xinput|045e[-: ]/i.test(pad.id))return 'xbox';
  return pad.mapping==='standard'?'xbox':'generic';
}
// Filter radially so diagonals cannot move faster than cardinal directions.
// Remap the usable range for slow walking all the way up to full travel.
function stick(axes:number[],x:number,y:number){
  const len=Math.hypot(x,y), zone=config.deadzone;
  const scale=len>zone?(Math.min(len,1)-zone)/((1-zone)*len):0;
  axes.push(x*scale,y*scale);
}
interface Device {
  id:string; previous:Set<number>; ignore:Set<number>; centre:boolean[];
}
const devices=new Map<number,Device>();
let active=-1, blurred=false, retryAt=0;
// Retain the active slot across a pause or mode switch. Re-arm the inputs
// without giving control back to a different, parked controller.
export function suspendPad(){devices.clear();retryAt=0}
if(typeof window!=='undefined'){
  window.addEventListener('blur',()=>{blurred=true;suspendPad()});
  window.addEventListener('focus',()=>{blurred=false;suspendPad()});
  window.addEventListener('gamepaddisconnected',e=>{
    devices.delete(e.gamepad.index);
    if(e.gamepad.index===active)active=-1;
  });
  document.addEventListener('visibilitychange',suspendPad);
}

function sample(pad:Gamepad):PadFrame {
  const prior=devices.get(pad.index);
  const freshSample=prior?.id!==pad.id;
  const state:Device=freshSample
    ? {id:pad.id,previous:new Set(),ignore:new Set(),centre:[true,true]}
    : prior;
  if(freshSample)devices.set(pad.index,state);
  const rawAxes:number[]=[],buttons:number[]=[],axes:number[]=[];
  const down=new Set<number>(),pressed=new Set<number>(),released=new Set<number>();
  for(let i=0;i<Math.min(32,pad.axes.length);i++){
    const x=pad.axes[i];
    rawAxes.push(Number.isFinite(x)?Math.max(-1,Math.min(1,x)):0);
  }
  stick(axes,rawAxes[config.leftX]??0,rawAxes[config.leftY]??0);
  stick(axes,rawAxes[config.rightX]??0,rawAxes[config.rightY]??0);
  for(let i=0;i<2;i++){
    if(!state.centre[i])continue;
    // A stick already deflected on reconnect must return to neutral first.
    state.centre[i]=!!(axes[2*i]||axes[2*i+1]);
    axes[2*i]=axes[2*i+1]=0;
  }
  for(let i=0;i<Math.min(64,pad.buttons.length);i++){
    const b=pad.buttons[i], was=state.previous.has(i);
    const value=Number.isFinite(b.value)?Math.max(0,Math.min(1,b.value)):0;
    buttons.push(value);
    const active=b.pressed||value>=.55||((was||state.ignore.has(i))&&value>.34);
    if(!active){state.ignore.delete(i);continue}
    if(freshSample)state.ignore.add(i);
    if(state.ignore.has(i))continue;
    down.add(i);
    if(!was)pressed.add(i);
  }
  for(const i of state.previous)if(!down.has(i))released.add(i);
  state.previous=down;
  return {id:pad.id,index:pad.index,standard:pad.mapping==='standard',style:glyphs(pad),
    rawAxes,axes,buttons,down,pressed,released};
}


// Browsers may not expose a paired controller until its first button press.
// A second pad can take over from an idle one with a fresh press, never
// through stick drift or a button held during pairing.
export function pollPad():PadFrame|null {
  if(blurred || (typeof document!=='undefined'&&document.hidden) ||
      typeof navigator==='undefined'||typeof navigator.getGamepads!=='function'){
    if(devices.size)suspendPad();
    return null;
  }
  if(retryAt && Date.now()<retryAt)return null;
  let pads:(Gamepad|null)[];
  try {pads=navigator.getGamepads();retryAt=0}
  catch (error) {
    suspendPad();
    // A locked-down iframe can throw on every read. Do not issue a
    // permission-policy violation every frame while the API is blocked.
    if(error instanceof DOMException && error.name==='SecurityError')retryAt=Date.now()+5000;
    return null;
  }
  for(const slot of devices.keys())if(!pads[slot]?.connected)devices.delete(slot);
  let first:PadFrame|null=null,current:PadFrame|null=null,requested:PadFrame|null=null;
  for(const pad of pads){
    if(!pad?.connected)continue;
    const frame=sample(pad);
    first??=frame;
    if(frame.index===active)current=frame;
    else if(frame.pressed.size)requested??=frame;
  }
  const busy=current&&(current.down.size||current.released.size||current.axes.some(Boolean));
  const chosen=busy?current:(requested??current??first);
  active=chosen?.index??-1;
  return chosen;
}
