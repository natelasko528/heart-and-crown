import { app } from './app';
import { getConfig, type PadFrame } from './pad-state';
import './pad-map.css';

export interface MapHooks {
  pan(x:number,y:number,dt:number):void;
  zoom(direction:number,x:number,y:number,dt:number):void;
  rotate(direction:number):void;
  tap(x:number,y:number):void;
  box(x0:number,y0:number,x1:number,y1:number):void;
  shortcut(name:string):void;
  mapOpen():boolean;
  back():void;
}

const controls='button, input, textarea, select, summary, [role="button"], label[for^="atlas-"]';
const directions:Record<string,[number,number]>={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
const bound=(x:number,min:number,max:number)=>Math.max(min,Math.min(max,x));
const curve=(x:number)=>x*(.22+.78*Math.abs(x));
const cursor=document.createElement('div');
cursor.id='pad-pointer';
cursor.setAttribute('aria-hidden','true');
cursor.innerHTML=`<svg viewBox="-16 -16 32 32" fill="currentColor" stroke="#211508" stroke-width="1.6">
  <circle r="9.5" fill="none" stroke-width="3.6"/>
  <circle r="9.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <path d="M0-15l3 5-3 4-3-4zM0 15l3-5-3-4-3 4zM-15 0l5-3 4 3-4 3zM15 0l-5-3-4 3 4 3z"/>
  <circle r="2.4" fill="#fff8d9"/>
</svg>`;

let x=0,y=0, idle=0, repeat='', delay=0, source=-1;
let root:HTMLElement|null=null, marked:HTMLElement|null=null, navigating=false;
let box:typeof app.lasso=null;
function mark(el:HTMLElement|null){
  if(el===marked&&(!el||el.classList.contains('pad-target')))return;
  marked?.classList.remove('pad-target');
  marked=el;
  el?.classList.add('pad-target');
}
function cancelBox(){
  if(box&&box===app.lasso)app.lasso=null;
  box=null;
}
function clear(){
  if(source===-1)return;
  source=-1;repeat='';idle=0;navigating=false;root=null;
  cancelBox();mark(null);cursor.remove();
}
// A real finger or mouse owns the interface as soon as it moves.
for(const event of ['pointerdown','pointermove','keydown','resize'])window.addEventListener(event,clear,true);
window.addEventListener('blur',clear);

function enabled(el:HTMLElement){
  return !el.closest('[hidden],[inert],[aria-hidden="true"]')&&
    !el.matches(':disabled,[disabled],[aria-disabled="true"]')&&el.getClientRects().length>0&&
    getComputedStyle(el).visibility==='visible';
}
function scope(){
  const modal=document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  return modal[modal.length-1]??document.querySelector<HTMLElement>('#tut.on.over,#screen.on')??
    document.querySelector<HTMLElement>('#app.cardup #event')??document.getElementById('app')!;
}
function hit(layer:HTMLElement){
  const el=document.elementFromPoint(x,y);
  return el&&layer.contains(el)?el:null;
}
function center(el:HTMLElement){
  const r=el.getBoundingClientRect();
  return {x:r.left+r.width/2,y:r.top+r.height/2};
}
function focus(el:HTMLElement){
  el.focus({preventScroll:true});
  el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  let at=center(el);
  // Sticky headers and the footer can cover a scrolled list item's centre.
  if(!el.contains(document.elementFromPoint(at.x,at.y))){
    el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    at=center(el);
  }
  x=at.x;y=at.y;
  navigating=true;cursor.remove();mark(el);
}
function adjust(el:HTMLElement,dir:number){
  if(el instanceof HTMLSelectElement){
    const n=el.options.length;
    if(!n)return false;
    el.selectedIndex=(el.selectedIndex+dir+n)%n;
  }else if(el instanceof HTMLInputElement&&el.type==='range'){
    el.stepUp(dir);
  }else return false;
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
  return true;
}
function initial(layer:HTMLElement){
  const auto=layer.querySelector<HTMLElement>('#hero-enter');
  if(auto&&enabled(auto))return auto;
  const preferred='#hero-roster, [data-s="continue"], [data-s="new"], [data-s="brief-go"], #set-controller, #confirm, #sheet .cards button, #cmd button';
  return Array.from(layer.querySelectorAll<HTMLElement>(preferred)).find(enabled);
}
function navigate(layer:HTMLElement,key:string){
  const [dx,dy]=directions[key];
  const options=Array.from(layer.querySelectorAll<HTMLElement>(controls)).filter(enabled);
  const active=marked&&options.includes(marked)?marked:null;
  if(!active){
    const first=initial(layer)??layer.querySelector<HTMLElement>('#sheet button:not([disabled]),#nav-build');
    if(first&&options.includes(first)){focus(first);return}
    if(options.length)focus(options[0]);
    return;
  }
  if(dx&&adjust(active,dx))return;
  const a=center(active);
  let distance=Infinity,next:HTMLElement|undefined;
  for(const other of options){
    if(other===active)continue;
    const b=center(other),rx=b.x-a.x,ry=b.y-a.y;
    const along=dx*rx+dy*ry;
    if(along<4)continue;
    const side=Math.abs(dx*ry-dy*rx);
    const score=along+side*1.75+(side>along*1.6?200:0);
    if(score<distance){next=other;distance=score}
  }
  if(next)focus(next);
  else if(options.length>1)focus(options[(options.indexOf(active)+(dx+dy)+options.length)%options.length]);
}
// A stick over a settings page or a scrollable shelf must not pan the map behind it.
function scroll(layer:HTMLElement,dx:number,dy:number){
  let node=hit(layer);
  while(node&&layer.contains(node)){
    const vertical=dy&&node.scrollHeight>node.clientHeight+1&&/auto|scroll/.test(getComputedStyle(node).overflowY);
    const horizontal=dx&&node.scrollWidth>node.clientWidth+1&&/auto|scroll/.test(getComputedStyle(node).overflowX);
    if(vertical||horizontal){
      node.scrollBy({left:dx,top:dy,behavior:'instant'});
      return true;
    }
    node=node.parentElement;
  }
  return false;
}
function point(layer:HTMLElement){
  // A native dialog is in the top layer. A body-level cursor would be hidden.
  const parent=layer instanceof HTMLDialogElement?layer:document.body;
  if(parent!==cursor.parentElement)parent.append(cursor);
  cursor.style.transform='translate('+x+'px,'+y+'px)';
  const el=hit(layer)?.closest<HTMLElement>(controls);
  mark(el&&enabled(el)?el:null);
}
function activate(layer:HTMLElement,game:boolean,r:DOMRect,hooks:MapHooks){
  const target=hit(layer);
  if(marked&&enabled(marked)&&(navigating||marked.contains(target))){
    const control=marked;
    const placing=app.place||app.order;
    if(!adjust(control,1)){
      if(control.matches('input,textarea'))control.focus();
      control.click();
    }
    if(game&&!placing&&(app.place||app.order)){
      // A card starts a placement. Give the next press to the map.
      navigating=false;
      x=r.left+r.width*.5;y=r.top+r.height*.5;
      point(layer);
    }
    return;
  }
  if(target?.closest('#survey,#minimap .mm-large')){
    target.dispatchEvent(new MouseEvent('click',{clientX:x,clientY:y,bubbles:true}));
  }else if(game&&target?.matches('#c,#valley')){
    const px=x-r.left,py=y-r.top;
    if(app.boxNext&&!app.place&&!app.order)box=app.lasso={x0:px,y0:py,x1:px,y1:py};
    else hooks.tap(px,py);
  }
}

export function mapPad(pad:PadFrame|null,dt:number,hooks:MapHooks){
  if(!pad){clear();return}
  if(source!==pad.index)clear();
  const [lx,ly,rx,ry]=pad.axes;
  const bindings=getConfig().bindings.map;
  const pressed=(name:string)=>pad.pressed.has(bindings[name]);
  const held=(name:string)=>pad.down.has(bindings[name]);
  const step=Object.keys(directions).find(held)??'';
  if(!step)repeat='';
  const zoom=Number(held('zoomIn'))-Number(held('zoomOut'));
  if(navigating&&marked&&!marked.isConnected){
    // Refreshing a live panel can replace a button with a new element.
    // Reuse only its restored focus, never its old screen coordinates.
    const el=document.activeElement;
    if(el instanceof HTMLElement&&el.matches(controls)&&root?.contains(el))mark(el);
    else {mark(null);navigating=false}
  }
  if(!lx&&!ly&&!rx&&!ry&&!step&&!zoom&&!pad.pressed.size&&!box){
    if(source!==-1&&cursor.isConnected&&(idle+=dt)>6){
      cursor.remove();mark(null);
    }
    return;
  }
  source=pad.index;idle=0;
  const layer=scope(),game=layer.id==='app'&&hooks.mapOpen();
  const r=layer.getBoundingClientRect();
  if(root!==layer){
    cancelBox();mark(null);root=layer;navigating=false;repeat='';
    x=r.left+r.width*.5;y=r.top+r.height*.5;
    cursor.remove();
  }
  dt=bound(dt,0,.075);
  if(pressed('back')){
    const cancel=!!box||(game&&app.boxNext);
    clear();
    if(cancel){app.boxNext=false;app.ui++}else hooks.back();
    return;
  }
  if(box&&(!game||app.lasso!==box)){cancelBox();return}
  if(!box&&game){
    for(const name of ['pause','build','army','general','home','overview']){
      if(!pressed(name))continue;
      hooks.shortcut(name); mark(null);cursor.remove();navigating=false;
      return;
    }
    if(pressed('rotateLeft')||pressed('rotateRight'))hooks.rotate(pressed('rotateLeft')?-1:1);
    if(zoom)hooks.zoom(zoom,x-r.left,y-r.top,dt);
  }
  if(!box&&step&&!pressed('select')){
    delay-=dt;
    if(repeat!==step||delay<=0){
      delay=repeat===step?.13:.37;repeat=step;
      navigate(layer,step);
    }
    return;
  }
  if(lx||ly){
    const speed=bound(Math.max(r.width,r.height)*.9,460,1350)*dt;
    x=bound(x+curve(lx)*speed,r.left+1,r.right-1);
    y=bound(y+curve(ly)*speed,r.top+1,r.bottom-1);
    navigating=false;
  }
  if(!box){
    if((rx||ry)&&scroll(layer,curve(rx)*650*dt,curve(ry)*650*dt)){
      navigating=false;
    }else if(game){
      const side=lx<0&&x<=r.left+2?lx:lx>0&&x>=r.right-2?lx:0;
      const edge=ly<0&&y<=r.top+2?ly:ly>0&&y>=r.bottom-2?ly:0;
      if(side||edge||rx||ry)hooks.pan(curve(rx||side),curve(ry||edge),dt);
    }
  }
  if(!game&&!navigating&&!cursor.isConnected&&!lx&&!ly&&pressed('select')){
    const control=initial(layer);
    if(control)focus(control);
  }
  if(!navigating)point(layer);
  if(box){
    box.x1=x-r.left;box.y1=y-r.top;
    if(!held('select')){
      const {x0,y0,x1,y1}=box;
      cancelBox();app.boxNext=false;
      if(pad.released.has(bindings.select))hooks.box(x0,y0,x1,y1);
    }
  }else if(pressed('select'))activate(layer,game,r,hooks);
}
