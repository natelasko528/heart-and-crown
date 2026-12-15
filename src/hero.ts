import { app } from './app';
import { sfx } from './audio';
import { pov, generalMap } from './hero-view';
import { showRoster } from './officer-ui';
import { officerBonus } from './sim/officers';
import { fieldLabel } from './sim/general-orders';
import { GENERAL, inspiredBy, callGuard, commandOrder, generalName, generals, rallyGeneral, setGeneralControl, strikeGeneral, strikeTarget } from './sim/generals';
import { toast, hostile, reveal, type State } from './sim/sim';
import { battleTime } from './world/time';
import { prepare3D, view } from './world/view';
import './hero.css';

let current:State|null=null;
let loading=false;
let pressedInside=false;
let resume=0;
let savedCamera={...app.cam};
let drag=-1, stick=-1, prevX=0, prevY=0, strafe=0, forward=0;
const held=new Set<string>();
let hintUntil=0;

const root=()=>document.getElementById('app')!;
const layer=document.createElement('dialog');
layer.id='hero-layer';
layer.setAttribute('aria-label','Command your general');
const el=(id:string)=>layer.querySelector<HTMLElement>('#hero-'+id)!;
const text=(id:string,s:string)=>{const node=el(id);if(node.textContent!==s)node.textContent=s};
const coarse=()=>matchMedia('(pointer: coarse)').matches;
const key=(s:string)=>`<kbd>${s}</kbd>`;
const seconds=(end:number,s:State)=>Math.max(0,Math.ceil(end-s.time-.00001));
const status={hold:'Holding ground',follow:'Following the army',recall:'Returning to the keep'};
const hint=(message:string,ms=2350)=>{
  text('hint',message);
  hintUntil=performance.now()+ms;
};

function council(s:State) {
  const h=generals(s)[0],down=seconds(h.downUntil,s),cool=seconds(h.readyAt,s);
  const bonus=officerBonus(s,0);
  const allies=s.companies.filter(c=>inspiredBy(h,c,bonus.radius)).length;
  const boosts=[bonus.morale?'+'+bonus.morale+' morale':'',bonus.cohesion?'+'+bonus.cohesion+' cohesion':''].filter(Boolean).join(' and ');
  const name=generalName(s,0).replace(/&/g,'&amp;').replace(/</g,'&lt;');
  const command=(id:keyof typeof status,name:string)=>`<button data-hero="${id}" aria-pressed="${h.order===id}">${name}</button>`;
  layer.innerHTML=`<section id="hero-card">
    <header><img src="/marshal.png" alt=""><div><small>GENERAL OF THE REALM</small><h2>${name}</h2>
    <span>${down?'Recovering at the keep':h.field?fieldLabel(h):status[h.order]}</span></div>
    <button data-hero="map" aria-label="Close">×</button></header>
    <article>
    <div class="hero-line"><strong>${Math.ceil(h.hp)} / ${h.maxHp} HP</strong><span>${down?'Returns in '+down+'s':allies+' '+(allies===1?'company':'companies')+' inspired'}</span></div>
    <div class="hero-bar"><i style="width:${100*h.hp/h.maxHp}%"></i></div>
    <p class="hero-aura"><b>${bonus.label}</b> · ${bonus.radius?`${boosts} per second within ${bonus.radius} tiles.`:'Hire an officer for a leadership bonus.'}</p>
    <button data-hero="roster" id="hero-roster">Officers <span>Rename · Hire · Dismiss ›</span></button>
    ${down?'':`<div class="hero-commands">${command('hold','Hold')}${command('follow','Follow army')}${command('recall','Recall')}</div>
    <button id="hero-rally-order" data-hero="rally" ${cool?'disabled':''}>${cool?'Rally ready in '+cool+'s':'Rally nearby companies'}</button>
    <p>Restore morale and cohesion within ${GENERAL.rallyRadius} tiles for ${GENERAL.rallyDuration} seconds. Rally recharges in ${GENERAL.rallyCooldown} seconds.</p>`}
    ${down?'':'<button data-hero="select" id="hero-select">Command on the map</button>'}
    <div id="hero-hint" role="status">${down?'Return to the map and resume time to recover.':view.failed?'First person requires WebGL 2. Map orders are available.':''}</div>
    ${down||view.failed?'<button class="hero-enter" data-hero="map">Back to map</button>':`<button class="hero-enter" id="hero-enter" data-hero="enter" autofocus>Take control <span>First person · 1×</span></button>
    <p>${coarse()?'Move with the left stick and drag to look.':'Move with WASD. Drag or use arrows to look.'} Call an escort to lead up to three companies. Return to the map at any time.</p>`}
    </article></section>`;
}

export function openGeneral(s:State, mode:'council'|'enter'='council') {
  if(current || s.over || s!==app.s || !s.kingdoms[0].alive)return;
  if(!layer.isConnected)root().append(layer);
  current=s;
  savedCamera={...app.cam};
  resume=app.speed;
  app.speed=0;
  app.ui++;
  council(s);
  pressedInside=false;
  layer.showModal();
  layer.scrollTop=0;
  if(mode==='enter')action('enter');
}

function start(s:State) {
  const h=generals(s)[0];
  loading=false;
  pov.realm=s;
  pov.session++;
  pov.yaw=h.yaw;
  pov.pitch=-.075;
  pov.signal=pov.swing=-1000;
  root().classList.add('hero-active');
  layer.classList.add('field');
  layer.innerHTML=`<div id="hero-look" aria-label="Drag to look around"></div>
    <header id="hero-head">
      <div class="hero-life"><strong></strong> <span id="hero-health"></span><div class="hero-bar"><i id="hero-fill"></i></div></div>
      <div class="hero-home" title="Direction and distance to your keep"><span id="hero-arrow">➤</span><span id="hero-distance"></span></div>
      <button data-hero="pause" id="hero-pause" aria-label="Pause"></button><button data-hero="map" id="hero-map">Map ${key('Esc')}</button>
    </header>
    <button id="hero-decision" data-hero="map" hidden>Decision waiting · Map</button>
    <div id="hero-hint" role="status"></div><i id="hero-aim"></i>
    <div id="hero-stick" aria-label="Movement stick"><i id="hero-thumb"></i></div>
    <div id="hero-foot">${key('WASD')} Move　${key('↔ ↕')} Look　${key('P')} Pause</div>
    <div id="hero-tools">
      <button data-hero="guard">${key('G')}<span id="hero-guard"></span></button>
      <button data-hero="rally">${key('R')}<span id="hero-rally"></span></button>
      <button data-hero="strike">${key('Space')}<span id="hero-strike"></span></button>
    </div>`;
  app.speed=1;
  app.ui++;
  drive(s,0);
  readout(s);
  measureHeading();
  layer.querySelector('.hero-life strong')!.textContent=generalName(s,0);
  hint(coarse()?'Left stick to move · Drag to look':'WASD to move · Drag to look',4300);
}

function measureHeading(){
  if(pov.realm)pov.headingY=Math.max(view.height<440?75:88,el('head').getBoundingClientRect().bottom+20);
}
addEventListener('resize',()=>{if(pov.realm)requestAnimationFrame(measureHeading)});

export function clearHeroInput(){
  drag=stick=-1;
  forward=strafe=0;
  held.clear();
  pov.walking=false;
  if(pov.realm){
    el('thumb').style.transform='';
    setGeneralControl(pov.realm,0,{dx:0,dy:0,yaw:pov.yaw});
  }
}
export function leaveGeneral(){
  if(!current)return false;
  const s=current,field=pov.realm===s;
  const paused=field&&!app.speed;
  if(field){
    setGeneralControl(s,0,null);
    if(generalMap.realm===s)generalMap.focus=true;
  }
  pov.realm=null;
  current=null;
  clearHeroInput();
  layer.close();
  layer.classList.remove('field');
  root().classList.remove('hero-active');
  if(view.field){
    view.field=false;
    void prepare3D();
    if(app.s===s)Object.assign(app.cam,savedCamera);
  }
  loading=false;
  if(app.s===s&&!s.over)app.speed=paused?0:resume;
  app.ui++;
  return true;
}

function action(id:string){
  const s=current;
  if(!s)return;
  if(id==='map'){leaveGeneral();return}
  if(loading||s!==app.s||s.over)return;
  const h=generals(s)[0];
  const field=pov.realm===s;
  if(!field && id==='select'){
    leaveGeneral();generalMap.select(s,true);app.ui++;return;
  }
  if(!field && id==='roster'){
    showRoster(s,el('card'),()=>{council(s);layer.scrollTop=0;el('roster').focus({preventScroll:true});app.ui++});
    layer.scrollTop=0;
    return;
  }
  if(field&&id==='pause'){
    clearHeroInput();
    app.speed=app.speed?0:1;
    if(!app.speed)hint('Paused · Resume to move');else hint('');
    readout(s);
    return;
  }
  if(field&&!app.speed){hint('Paused · Resume to give orders');return}
  if(id==='enter'&&!field&&h.hp>0&&!view.failed){
    loading=true;
    text('enter','Loading the 3D world…');
    view.field=true;
    void prepare3D();
    return;
  }
  let why='';
  if(id==='rally'){
    why=rallyGeneral(s,0);
    if(!why){
      pov.signal=battleTime(s);
      sfx.horn();
      if(field)hint('Rally · Morale rising within 4 tiles');
      else {toast(s,0,'Rally active for 10 seconds within 4 tiles.','good',h.x,h.y);leaveGeneral()}
    }
  }else if(field&&id==='strike'){
    drive(s,0);
    why=strikeGeneral(s,0);
    if(!why || why==='Face a nearby enemy')pov.swing=battleTime(s);
    if(why==='Face a nearby enemy')why=strikeHint(s);
    if(!why){sfx.clash();hint('Hit',600)}
  }else if(field&&id==='guard'){
    why=callGuard(s,0);
    if(!why)hint(h.guards.length?`${h.guards.length} in your escort · Following you`:'Escort dismissed · Holding position');
  }else if(!field&&(id==='follow'||id==='recall'||id==='hold')){
    why=commandOrder(s,0,id);
    if(!why){
      toast(s,0,`${generalName(s,0)} · ${status[id]}`,'info',h.x,h.y);
      leaveGeneral();
    }
  }
  if(why){hint(why);sfx.deny()}
  if(field)readout(s);
  app.ui++;
}

function strikeHint(s:State) {
  const h=generals(s)[0],sight=new Uint8Array(s.w*s.h);
  reveal(s,sight,0);
  let distance=GENERAL.sight+0.001, angle=0, seen=false;
  for(const u of [...s.companies,...generals(s)]){
    if(u.hp<=0||!hostile(s,0,u.owner)||(u.owner>0&&!s.kingdoms[u.owner].alive))continue;
    if(!sight[Math.floor(u.y)*s.w+Math.floor(u.x)])continue;
    const d=Math.hypot(u.x-h.x,u.y-h.y);
    if(d>=distance)continue;
    const delta=Math.atan2(u.x-h.x,h.y-u.y)-h.yaw;
    seen=true;distance=d;angle=Math.atan2(Math.sin(delta),Math.cos(delta));
  }
  if(!seen)return 'No enemy nearby. Look for a red diamond.';
  if(Math.abs(angle)>Math.PI/3)return angle>0?'Turn right toward the red diamond →':'← Turn left toward the red diamond';
  if(distance>GENERAL.strikeRange)return 'Move closer · '+distance.toFixed(1)+' tiles away';
  return 'The way is blocked. Approach from another side.';
}
function look(dx:number,dy:number){
  pov.yaw=(pov.yaw+dx)%(2*Math.PI);
  pov.pitch=Math.max(-1.11,Math.min(.95,pov.pitch-dy));
}
function drive(s:State,dt:number){
  const down=(id:string)=>Number(held.has(id));
  const input=!!app.speed;
  if(input)look((down('arrowright')-down('arrowleft'))*dt*2.1,(down('arrowdown')-down('arrowup'))*dt*1.6);
  const x=input?strafe+down('d')-down('a'):0, f=input?forward+down('w')-down('s'):0;
  const c=Math.cos(pov.yaw),t=Math.sin(pov.yaw);
  pov.walking=Math.hypot(x,f)>.01;
  setGeneralControl(s,0,{dx:x*c+f*t,dy:x*t-f*c,yaw:pov.yaw});
}
function readout(s:State){
  const h=generals(s)[0],k=s.kingdoms[0];
  const a=k.hx+.5-h.x,b=k.hy+.5-h.y;
  const cool=seconds(h.readyAt,s),buff=seconds(h.rallyUntil,s);
  text('health',`${Math.ceil(h.hp)} HP`);
  el('fill').style.width=`${100*h.hp/h.maxHp}%`;
  el('arrow').style.transform=`rotate(${Math.atan2(b,a)-pov.yaw}rad)`;
  text('distance',`Keep ${Math.round(Math.hypot(a,b))}`);
  const label=app.speed?'Pause':'Resume';
  if(el('pause').getAttribute('aria-label')!==label)el('pause').setAttribute('aria-label',label);
  text('guard',h.guards.length?`Release ${h.guards.length}`:'Escort');
  text('rally',buff?`Rallied ${buff}s`:cool?`Rally ${cool}s`:'Rally');
  const recovering=h.strikeAt>s.time+.0000001;
  const ready=!!app.speed&&!recovering&&!!strikeTarget(s,h);
  text('strike',recovering?'Recover':ready?'Strike now':'Strike');
  el('aim').classList.toggle('ready',ready);
  el('strike').parentElement!.classList.toggle('ready',ready);
  el('rally').parentElement!.classList.toggle('charged',!!buff);
  el('guard').parentElement!.classList.toggle('charged',!!h.guards.length);
  el('decision').hidden=!s.event;
  if(performance.now()>hintUntil)text('hint',app.speed?'':'Paused');
}
export function updateHero(s:State|null,dt:number,covered:boolean) {
  if(!current)return false;
  if(!s||s!==current||s.over||covered){leaveGeneral();return false}
  if(loading&&!view.pending) {
    if(view.failed||!view.world){loading=false;view.field=false;council(s)}
    else start(s);
  }
  if(pov.realm){
    if(view.failed||generals(s)[0].hp<=0){
      leaveGeneral();
      if(view.failed)toast(s,0,'First person unavailable. Returned to the map.','warn');
      return false;
    }
    drive(s,dt);
    readout(s);
  }
  return true;
}

layer.addEventListener('cancel',e=>{e.preventDefault();leaveGeneral()});
layer.addEventListener('click',e=>{
  e.stopPropagation();
  // A touch released on the map opens this dialog. Its synthetic click can
  // land on a brand new button underneath the finger. Require a fresh press
  // for pointer clicks, while still accepting keyboard and assistive clicks.
  if(e.detail && !pressedInside){e.preventDefault();return}
  pressedInside=false;
  const target=e.target as HTMLElement;
  if(target===layer&&!pov.realm){leaveGeneral();return}
  const button=target.closest<HTMLButtonElement>('button[data-hero]');
  if(!button||button.disabled)return;
  if(e.detail)button.blur();
  sfx.tap();
  action(button.dataset.hero!);
});
function moveStick(x:number,y:number){
  const box=el('stick').getBoundingClientRect();
  x-=box.left+box.width/2;
  y-=box.top+box.height/2;
  const r=box.width*.34, length=Math.hypot(x,y);
  const scale=Math.min(1,length/r)/Math.max(1,length);
  strafe=length<5?0:x*scale;
  forward=length<5?0:-y*scale;
  el('thumb').style.transform=`translate(${strafe*r}px,${-forward*r}px)`;
}
layer.addEventListener('pointerdown',e=>{
  pressedInside=true;
  if(!pov.realm||!app.speed||e.button!==0)return;
  const target=e.target as HTMLElement;
  if(target.closest('#hero-stick')&&stick<0){
    stick=e.pointerId;
    moveStick(e.clientX,e.clientY);
  }else if(target===el('look')&&drag<0){
    drag=e.pointerId;prevX=e.clientX;prevY=e.clientY;
  }else return;
  e.preventDefault();
  layer.setPointerCapture(e.pointerId);
});
layer.addEventListener('pointermove',e=>{
  if(e.pointerId===stick)moveStick(e.clientX,e.clientY);
  else if(e.pointerId===drag){
    const k=3.55/Math.max(360,Math.min(1000,view.width));
    look((e.clientX-prevX)*k,(e.clientY-prevY)*k);
    prevX=e.clientX;prevY=e.clientY;
  }
});
for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)layer.addEventListener(type,e=>{
  if(e.pointerId===stick){stick=-1;strafe=forward=0;el('thumb').style.transform=''}
  if(e.pointerId===drag)drag=-1;
});
addEventListener('keydown',e=>{
  if(!current)return;
  e.stopImmediatePropagation();
  if(e.metaKey||e.altKey||e.ctrlKey)return;
  const code=e.key.toLowerCase();
  if(code==='escape'){e.preventDefault();if(!e.repeat)leaveGeneral();return}
  if(!pov.realm)return;
  if(code===' ' && (e.target as HTMLElement)?.closest?.('button'))return;
  const id:Record<string,string>={' ':'strike',g:'guard',r:'rally',p:'pause',j:'map'};
  if(code in id){e.preventDefault();if(!e.repeat)action(id[code]);return}
  if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(code)){
    e.preventDefault();if(app.speed)held.add(code);
  }
},true);
addEventListener('keyup',e=>held.delete(e.key.toLowerCase()));
for(const type of ['blur','resize'])addEventListener(type,clearHeroInput);
