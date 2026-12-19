import './box-touch.css';
import { app } from './app';
import { type ArmySet, type BoxMode, type Member, type Point, combine, holdDelay, inside, Press, spansBox } from './box-model';
import { canLeadArmy } from './sim/army-orders';
import { generals } from './sim/generals';
import type { Company, State } from './sim/sim';
import { duty } from './online-troops';
import { active, pan, project, view, zoom } from './world/view';
import { altitude } from './world/altitude';
import { clampCam, drawnPosition } from './render';
import { leaderFeet } from './general-markers';
import { haptic } from './platform';

export type { ArmySet, BoxMode };
type Field = {s:State;seat:number};
interface Hooks {
  field:()=>Field;
  enabled:()=>boolean;
  selected:()=>ArmySet;
  immediate:()=>BoxMode|null;
  consume:()=>void;
  apply:(army:ArmySet)=>void;
  tap:(x:number,y:number,e:PointerEvent)=>void;
  interrupt:()=>void;
  start:()=>void;
  shiftBox?:boolean;
}

export function selectables(s:State,seat:number):Company[] {
  if(!s.kingdoms[seat]?.alive)return [];
  return s.companies.filter(c=>c.owner===seat&&c.hp>0&&!duty(s,c));
}
export function companyAnchor(c:Company):[number,number] {
  if(active()){
    const [x,y]=view.world?.companyCentre(c.id)??[c.x,c.y];
    return project(x,y,app.s?altitude(app.s,x,y):0);
  }
  const [x,y]=drawnPosition(c)??[c.x,c.y];
  return project(x,y);
}
export function fieldHit(map:HTMLElement,x:number,y:number,r=map.getBoundingClientRect()){
  if(x<0||x>=r.width||y<0||y>=r.height)return false;
  const el=document.elementFromPoint(x+r.left,y+r.top);
  return !!el && map.contains(el);
}
// A tool can request the next tap without opting into drag selection.
// Pointer capture routes even a release over HUD chrome back to the map.
export function isToolTap(map:HTMLElement,down:PointerEvent|undefined,up:PointerEvent){
  if(up.pointerType==='mouse')return true;
  if(!down||down.pointerId!==up.pointerId||up.timeStamp-down.timeStamp>=holdDelay(app.settings.boxDelay)||
    Math.hypot(up.clientX-down.clientX,up.clientY-down.clientY)>=10)return false;
  const r=map.getBoundingClientRect();
  return fieldHit(map,up.clientX-r.left,up.clientY-r.top,r);
}
const clamp=(v:number,min:number,max:number)=>Math.min(Math.max(min,v),Math.max(min,max));
let armed=false;
export const isBoxActive=()=>armed;
type Mark = Point & {id:Member};

// Read all screen positions before updating the preview. Never change selection,
// orders, protocol state or simulation time in response to a hover.
function snapshot(map:HTMLElement,r:DOMRect,field:Field,start:Point,end:Point,prior:ArmySet,mode:BoxMode) {
  const {s,seat}=field;
  const members:Member[]=[], marks:Mark[]=[];
  // Waiting for the drag threshold needs no per-company projections.
  if(!spansBox(start,end))return {marks,army:prior};
  const add=(id:Member,[x,y]:[number,number])=>{
    members.push(id);
    if(inside(start,end,{x,y})&&fieldHit(map,x,y,r))marks.push({x,y,id});
  };
  for(const c of selectables(s,seat))add(c.id,companyAnchor(c));
  if(canLeadArmy(s,seat))add('general',leaderFeet(generals(s)[seat]));
  return {marks,army:combine(mode,prior,members,marks.map(m=>m.id))};
}

function preview(){
  const root=document.createElement('div');
  root.id='touch-box';
  root.innerHTML='<i class="box-progress"></i><div class="box-frame"></div><div class="box-count" role="status"></div>';
  const frame=root.querySelector<HTMLElement>('.box-frame')!;
  const wheel=root.querySelector<HTMLElement>('.box-progress')!;
  const label=root.querySelector<HTMLElement>('.box-count')!;
  const pins=new Map<Member,HTMLElement>();
  function position(e:HTMLElement,x:number,y:number){
    e.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0)';
  }
  function mount(r:DOMRect,state:'press'|'armed'){
    if(!root.isConnected)document.body.appendChild(root);
    if(root.dataset.state!==state)root.dataset.state=state;
    position(root,r.left,r.top);
    root.style.width=r.width+'px';
    root.style.height=r.height+'px';
  }
  return {
    progress(r:DOMRect,a:Point,t:number){
      mount(r,'press');
      wheel.style.setProperty('--turn',Math.round(t*360)+'deg');
      position(wheel,clamp(a.x-17,4,r.width-38),a.y>88?a.y-75:a.y+37);
    },
    draw(r:DOMRect,a:Point,b:Point,mode:BoxMode,{marks,army}:ReturnType<typeof snapshot>){
      const chart=document.getElementById('minimap')?.getBoundingClientRect();
      mount(r,'armed');
      if(root.dataset.mode!==mode)root.dataset.mode=mode;
      position(frame,Math.min(a.x,b.x),Math.min(a.y,b.y));
      frame.style.width=Math.abs(a.x-b.x)+'px';
      frame.style.height=Math.abs(a.y-b.y)+'px';
      const visible=new Set(marks.map(m=>m.id));
      for(const [id,pin] of pins)if(!visible.has(id)){pin.remove();pins.delete(id)}
      const stacks=new Map<string,{pin:HTMLElement;count:number}>();
      for(const {id,x,y} of marks){
        let pin=pins.get(id);
        if(!pin){
          pin=document.createElement('i');
          pin.className='box-mark'+(id==='general'?' leader':'');
          pin.dataset.unit=String(id);
          root.append(pin);
          pins.set(id,pin);
        }
        position(pin,x,y);
        const key=Math.round(x/20)+','+Math.round(y/18);
        pin.removeAttribute('data-stack');
        const stack=stacks.get(key);
        if(stack)stack.pin.dataset.stack=String(++stack.count);
        else stacks.set(key,{pin,count:1});
      }
      const count=army.ids.length+Number(army.general);
      if(root.dataset.count!==String(count))root.dataset.count=String(count);
      const verb=mode==='replace'?'Select':mode==='add'?'Add':'Remove';
      const troops=army.ids.length;
      const composition=army.general?(troops?count+' · incl. General':'General'):troops+' '+(troops===1?'company':'companies');
      const caption=verb+' · '+(marks.length?composition:spansBox(a,b)?'None inside':'Drag a box');
      if(label.textContent!==caption)label.textContent=caption;
      // Keep the caption outside the drag and leave room for raised banners.
      // On a short landscape field prefer the margin clear of selection pins.
      const above=Math.min(a.y,b.y)-100,below=Math.max(a.y,b.y)+48;
      const x=clamp((a.x+b.x)/2-94,5,r.width-193);
      const free=(y:number)=>marks.every(m=>m.x<x-20||m.x>x+208||m.y<y-18||m.y>y+64);
      const space=[above,below,50,r.height-96,5,r.height-41].filter(y=>y>=5&&y<=r.height-41&&free(y));
      const y=space.find(y=>!chart?.width||x+192<=chart.left-r.left||x>=chart.right-r.left+4||
        y>=chart.bottom-r.top+4||y+40<=chart.top-r.top);
      position(label,x,y??space[0]??5);
    },
    clear(){root.remove();for(const pin of pins.values())pin.remove();pins.clear()}
  };
}

// Own a contact stream from down to its last up. Ordinary desktop and special
// map tools fall through to their existing handlers at pointerdown.
export function bindBoxTouch(map:HTMLElement,h:Hooks){
  const stop=new AbortController();
  const options={capture:true,signal:stop.signal};
  const pointers=new Map<number,Point>();
  const ui=preview();
  let press:Press|undefined,field:Field|undefined,rect:DOMRect,prior:ArmySet,mode:BoxMode;
  let end:Point,explicit=false,live=false,discard=false,twist=0,turning=false;
  let raf=0,began=0;
  const local=(e:PointerEvent)=>({x:e.clientX-rect.left,y:e.clientY-rect.top});
  const bounded=(p:Point)=>({x:clamp(p.x,0,rect.width),y:clamp(p.y,0,rect.height)});
  const valid=()=>!!field&&map.isConnected&&h.enabled()&&h.field().s===field.s&&h.field().seat===field.seat;
  const read=()=>snapshot(map,rect,field!,press!.origin,bounded(end),prior,mode);
  function hide(){
    cancelAnimationFrame(raf);raf=0;
    if(live)armed=false;
    live=false;
    ui.clear();
  }
  function finish(){
    hide();
    press=undefined;
    if(explicit){explicit=false;h.consume()}
  }
  function cancel(){
    if(!pointers.size&&!press)return;
    discard=true;
    h.interrupt();
    finish();
  }
  function draw(now:number){
    if(!press||!valid()){cancel();return}
    if(now>=press.deadline)press.sample(end,now);
    if(press.armed){
      if(!live){
        live=armed=true;
        h.interrupt();
        haptic(12);
      }
      ui.draw(rect,press.origin,bounded(end),mode,read());
    }else if(now-began>=42){
      ui.progress(rect,press.origin,clamp((now-began)/(press.deadline-began),0,1));
    }
  }
  function tick(now:number){
    raf=0;
    if(!press||press.panning)return;
    draw(now);
    if(press&&!press.panning)raf=requestAnimationFrame(tick);
  }
  function down(e:PointerEvent){
    const mouse=e.pointerType==='mouse';
    if(!pointers.size){
      if(!h.enabled())return;
      const next=h.immediate();
      if(mouse&&(e.button!==0||(!next&&!(e.shiftKey&&h.shiftBox))))return;
      if(!e.isPrimary)return;
      h.start();
      // Stop camera easing at the view the finger actually touched.
      if(active()){view.target=view.yaw;view.tilt=view.pitch}
      field=h.field();
      prior=h.selected();
      prior={ids:prior.ids.slice(),general:prior.general};
      rect=map.getBoundingClientRect();
      end=local(e);
      mode=next??'replace';
      explicit=!!next;
      discard=turning=false;twist=0;
      began=e.timeStamp;
      const fast=explicit||mouse;
      press=new Press(end,fast?-Infinity:began+holdDelay(app.settings.boxDelay),fast);
    }else{
      h.interrupt();
      finish();
      twist=0;turning=false;
      if(pointers.size>1)discard=true;
    }
    e.stopImmediatePropagation();
    if(e.cancelable)e.preventDefault();
    try{map.setPointerCapture(e.pointerId)}catch{ /* capture may be lost to the browser */ }
    pointers.set(e.pointerId,local(e));
    if(press){
      if(press.armed)draw(performance.now());
      if(press)raf=requestAnimationFrame(tick);
    }
  }
  function sample(e:PointerEvent,p:Point){
    if(!press||discard)return;
    const wasPan=press.panning;
    press.sample(p,e.timeStamp);
    if(press.panning){
      if(!wasPan){hide();h.interrupt()}
      const from=wasPan?end:press.origin;
      const dx=from.x-p.x,dy=from.y-p.y;
      if(dx||dy){pan(dx,dy);app.flags.moved+=Math.abs(dx)+Math.abs(dy);clampCam()}
    }
    end=p;
  }
  function move(e:PointerEvent){
    const from=pointers.get(e.pointerId);
    if(!from)return;
    e.stopImmediatePropagation();
    if(discard)return;
    if(!valid()){cancel();return}
    const p=local(e);
    pointers.set(e.pointerId,p);
    if(press){
      for(const item of e.getCoalescedEvents?.()??[])sample(item,local(item));
      sample(e,p);
    }else if(pointers.size===2){
      const q=[...pointers.values()].find(v=>v!==p)!;
      const a=from.x-q.x,b=from.y-q.y,c=p.x-q.x,d=p.y-q.y;
      const was=Math.hypot(a,b),gap=Math.hypot(c,d);
      if(Math.min(was,gap)<=14){twist=0;turning=false;return}
      twist+=Math.atan2(a*d-b*c,a*c+b*d);
      if(Math.abs(twist)>.055)turning=true;
      zoom(q.x+c/2,q.y+d/2,gap/was,turning?twist:0,(p.x-from.x)/2,(p.y-from.y)/2);
      if(turning)twist=0;
      app.flags.moved+=30;
      clampCam();
    }
  }
  function up(e:PointerEvent){
    if(!pointers.delete(e.pointerId))return;
    e.stopImmediatePropagation();
    if(e.type!=='pointerup'||discard||pointers.size||!press||!valid()){
      discard=true;
      finish();
      h.interrupt();
      return;
    }
    const p=local(e);
    sample(e,p);
    if(press.armed){
      const result=read();
      h.interrupt();
      finish();
      if(result.marks.length)h.apply(result.army);
    }else{
      const tap=!press.panning&&fieldHit(map,p.x,p.y,rect);
      finish();
      if(tap)h.tap(p.x,p.y,e);
    }
  }
  function reset(){
    cancel();
    pointers.clear();
  }
  map.addEventListener('pointerdown',down,options);
  map.addEventListener('pointermove',move,options);
  for(const event of ['pointerup','lostpointercapture','pointercancel'] as const)map.addEventListener(event,up,options);
  // A second finger on a HUD control can move the camera without
  // reaching the map's pinch handler. Never commit against a changed view.
  document.addEventListener('pointerdown',e=>{
    if(pointers.size&&e.target instanceof Node&&!map.contains(e.target))cancel();
  },options);
  window.addEventListener('hc-camera',cancel,options);
  window.addEventListener('blur',reset,options);
  window.addEventListener('resize',cancel,options);
  document.addEventListener('visibilitychange',reset,options);
  return {cancel,active:()=>live,tracking:()=>pointers.size>0,destroy(){reset();stop.abort()}};
}
