import { commandLink, commandSchool, fieldActions } from './marshal-ui';
import { develop, dodgeCost, rallyDelay, stamina } from './sim/marshal';
import { dodge, locked, lockTarget } from './sim/hero-actions';
import { U } from './sim/data';
import { buttonLabel, getConfig, suspendPad, type PadFrame } from './pad-state';
import { app } from './app';
import { keyboardButton } from './focus';
import { haptic } from './platform';
import { beginDuel, duel, shield } from './sim/duel';
import { sfx } from './audio';
import { pov, generalMap } from './hero-view';
import { showRoster } from './officer-ui';
import { officerBonus } from './sim/officers';
import { fieldLabel } from './sim/general-orders';
import { GENERAL, inspiredBy, callGuard, campTarget, commandOrder, generalName, generals, rallyGeneral, rallyTrainingEarned,
  trainRally, setGeneralControl, directContact, strikeTarget } from './sim/generals';
import { toast, hostile, reveal, fmtTime, type State } from './sim/sim';
import { battleTime } from './world/time';
import { prepare3D, view } from './world/view';
import './hero.css';
import './field.css';

// The room shares the field controls and effects. Its callbacks send intent
// to the host, which is the only place allowed to advance combat.
type RoomControls={
  seat:number;
  drive:(x:number,y:number,yaw:number,heldStrike:boolean)=>void;
  action:(id:string,yaw:number)=>void;
  leave:()=>void;
};
let room:RoomControls|undefined;
let current:State|null=null;
let loading=false;
let pressedInside=false;
let resume=0;
let savedCamera={...app.cam};
let drag=-1, stick=-1, prevX=0, prevY=0, strafe=0, forward=0;
const held=new Set<string>();
let hintUntil=0;
let strikeFinger=-1,dragLength=0,parryHeard=-100;
let hurtHeard=-100;
let padX=0,padY=0,padStrike=false,padLabels='';
let padDown=false;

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
    <header><i class="hero-medal" data-portrait="${h.officer?.id??'rowan'}" aria-hidden="true"></i><div><small>GENERAL OF THE REALM</small><h2>${name}</h2>
    <span>${down?'Recovering at the keep':h.field?fieldLabel(h):status[h.order]}</span></div>
    <button data-hero="map" aria-label="Close">×</button></header>
    <article>
    <div class="hero-line"><strong>${Math.ceil(h.hp)} / ${h.maxHp} HP</strong><span>${down?'Returns in '+down+'s':allies+' '+(allies===1?'company':'companies')+' inspired'}</span></div>
    <div class="hero-bar"><i style="width:${100*h.hp/h.maxHp}%"></i></div>
    <p class="hero-aura"><b>${bonus.label}</b> · ${bonus.radius?`${boosts} per second within ${bonus.radius} tiles.`:'Hire an officer for a leadership bonus.'}</p>
    <button data-hero="roster" id="hero-roster">Officers <span>Rename · Hire · Dismiss ›</span></button>
    ${commandLink(s)}
    ${down?'':`<div class="hero-commands">${command('hold','Hold')}${command('follow','Follow army')}${command('recall','Recall')}</div>
    <button id="hero-rally-order" data-hero="rally" ${cool?'disabled':''}>${cool?'Rally ready in '+cool+'s':'Rally nearby companies'}</button>
    <p>Restore morale and cohesion within ${GENERAL.rallyRadius} tiles for ${GENERAL.rallyDuration} seconds. Rally recharges in ${rallyDelay(s,h,GENERAL.rallyCooldown)} seconds.</p>
    ${rallyTrainingEarned(s)?`<div id="hero-training" role="group" aria-label="Rally training">
      <p><b>Rally training</b> · ${cool?'Change training when Rally is ready.':'Your first camp victory earned a bonus. Choose one for each Rally.'}</p>
      <button id="hero-courage" data-hero="courage" aria-pressed="${h.rallyTraining==='courage'}" ${cool?'disabled':''}>Courage<small>+${GENERAL.rallyBonus} morale</small></button>
      <button id="hero-discipline" data-hero="discipline" aria-pressed="${h.rallyTraining==='discipline'}" ${cool?'disabled':''}>Discipline<small>+${GENERAL.rallyBonus} cohesion</small></button>
    </div>`:''}`}
    ${down?'':'<button data-hero="select" id="hero-select">Command on the map</button>'}
    <div id="hero-hint" role="status">${down?'Return to the map and resume time to recover.':view.failed?'First person requires WebGL 2. Map orders are available.':''}</div>
    ${down||view.failed?'<button class="hero-enter" data-hero="map">Back to map</button>':`<button class="hero-enter" id="hero-enter" data-hero="enter" autofocus>Take control <span>First person · 1×</span></button>
    <p>${coarse()?'Move with the left stick and drag to look.':'Move with WASD. Drag or use arrows to look.'} Lock faces a foe. Next switches targets. Dodge costs ${dodgeCost(s,h)} stamina. Hold a direction to evade or release to backstep.</p>`}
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

export function showRoomField(s:State,controls:RoomControls){
  if(current || !s.multiplayer || !duel(s,controls.seat))return false;
  if(!layer.isConnected)root().append(layer);
  current=s;
  room=controls;
  pressedInside=false;
  savedCamera={...app.cam};
  start(s);
  layer.showModal();
  layer.focus({preventScroll:true});
  measureHeading();
  return true;
}

export function updateRoomField(s:State,dt:number){
  if(!room || current!==s)return;
  drive(s,dt);
  readout(s);
}

export function fieldMessage(message:string){if(room)hint(message)}
export function fieldImpact(label:string){if(room)text('impact',label)}

function start(s:State) {
  const h=generals(s)[room?.seat??0];
  loading=false;
  pov.realm=s;
  pov.session++;
  pov.yaw=h.yaw;
  pov.pitch=-.075;
  pov.signal=-1000;
  hurtHeard=h.hurtAt;
  parryHeard=-100;
  if(!room)beginDuel(s,h);
  padX=padY=0;padStrike=padDown=false;padLabels='';
  suspendPad();
  root().classList.add('hero-active');
  layer.classList.add('field');
  layer.innerHTML=`<div id="hero-look" aria-label="Drag to look around"></div>
    <header id="hero-head">
      <div class="hero-life">
        <i class="hero-medal" aria-hidden="true" data-portrait="${h.officer?.id??'rowan'}"></i>
        <div class="hero-plate"><strong></strong><span id="hero-health"></span>
          <div class="hero-bar"><i id="hero-fill"></i></div>
        </div>
      </div>
      <div class="hero-home" title="Direction and distance to your keep"><span id="hero-arrow">➤</span><span id="hero-distance"></span></div>
      ${room?'<span id="hero-clock" aria-label="Time remaining"></span>':'<button data-hero="pause" id="hero-pause" aria-label="Pause"></button>'}<button data-hero="map" id="hero-map" aria-label="Return to map"><i class="hero-medal"></i><span>Map</span> ${key('Esc')}</button>
    </header>
    <button id="hero-decision" data-hero="map" hidden>Decision waiting · Map</button>
    <div id="hero-hint" role="status"></div><i id="hero-aim"></i>
    <div id="hero-impact" aria-live="polite"></div>
    <div id="hero-stick" aria-label="Movement stick"><i id="hero-thumb"></i></div>
    <div id="hero-foot">${key('WASD')} Move　${key('↔ ↕')} Look　${room?'':key('P')+' Pause'}</div>
    ${room?'':fieldActions}
    <div id="hero-tools">
      <button data-hero="guard"><i class="hero-medal"></i>${key('G')}<span id="hero-guard"></span></button>
      <button data-hero="rally"><i class="hero-medal"></i>${key('R')}<span id="hero-rally"></span></button>
      <button data-hero="shield" title="Raise shield · Time the block for a counter"><i class="hero-medal"></i>${key('F')}<span id="hero-shield">Shield</span></button>
      <button data-hero="strike"><i class="hero-medal"></i>${key('Space')}<span id="hero-strike"></span></button>
    </div>`;
  if(!room)app.speed=1;
  app.ui++;
  drive(s,0);
  readout(s);
  measureHeading();
  layer.querySelector('.hero-life strong')!.textContent=generalName(s,h.owner);
  hint(coarse()?'Drag to look · Hold Strike to chain hits':'Drag to look · Hold Space to chain · F to block',4300);
}

function measureHeading(){
  if(!pov.realm)return;
  const end=layer.querySelector('.hero-life')!.getBoundingClientRect();
  const clearance=Math.min(view.width*.5-end.right,el(room?'clock':'pause').getBoundingClientRect().left-view.width*.5);
  pov.headingY=clearance>132?Math.round(end.top+end.height*.46):Math.round(end.bottom+25);
}
addEventListener('resize',()=>{if(pov.realm)requestAnimationFrame(measureHeading)});

export function clearHeroInput(){
  drag=stick=strikeFinger=-1;
  forward=strafe=0;
  held.clear();
  padX=padY=0;padStrike=false;
  suspendPad();
  pov.walking=false;
  if(pov.realm){
    el('thumb').style.transform='';
    if(room){room.drive(0,0,pov.yaw,false);return}
    const d=duel(pov.realm);
    if(d)d.queued=false;
    setGeneralControl(pov.realm,0,{dx:0,dy:0,yaw:pov.yaw});
  }
}
export function leaveGeneral(){
  if(!current)return false;
  const s=current,field=pov.realm===s;
  const paused=field&&!app.speed, session=room;
  room=undefined;
  if(field&&!session){
    padDown=false;
    setGeneralControl(s,0,null);
    if(generalMap.realm===s)generalMap.focus=true;
  }
  pov.realm=null;
  current=null;
  clearHeroInput();
  layer.close();
  layer.classList.remove('field','using-pad');
  root().classList.remove('hero-active');
  if(view.field){
    view.field=false;
    void prepare3D();
    if(app.s===s)Object.assign(app.cam,savedCamera);
  }
  loading=false;
  if(session)session.leave();
  else if(app.s===s&&!s.over)app.speed=paused?0:resume;
  app.ui++;
  return true;
}

function action(id:string){
  const s=current;
  if(!s)return;
  if(id==='map'){leaveGeneral();return}
  if(loading||s!==app.s||s.over)return;
  if(room){room.action(id,pov.yaw);return}
  const h=generals(s)[0];
  const field=pov.realm===s;
  if(!field && id==='select'){
    leaveGeneral();generalMap.select(s,true);app.ui++;return;
  }
  if(!field&&id==='council'){council(s);layer.scrollTop=0;el('career').focus({preventScroll:true});return}
  if(!field&&(id==='career'||id.startsWith('train-'))){
    const error=id==='career'?'':develop(s,id.slice(6));
    if(error)sfx.deny();
    const scroll=layer.scrollTop;
    el('card').innerHTML=commandSchool(s,error||(id==='career'?'':'Updated. Changes apply to this realm.'));
    layer.scrollTop=id==='career'||error?0:scroll;
    el('card').querySelector<HTMLElement>('#school-back')?.focus({preventScroll:true});
    app.ui++;return;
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
  if(!field && (id==='courage'||id==='discipline')){
    why=trainRally(s,id);
    if(!why)for(const option of el('training').querySelectorAll('button')){
      option.setAttribute('aria-pressed',String(option.dataset.hero===h.rallyTraining));
    }
  }else if(id==='rally'){
    why=rallyGeneral(s,0);
    if(!why){
      pov.signal=battleTime(s);
      sfx.horn();
      if(field)hint(h.rallyTraining?'Rally · +'+GENERAL.rallyBonus+' extra '+(h.rallyTraining==='courage'?'morale':'cohesion'):'Rally · Morale rising within 4 tiles');
      else {toast(s,0,'Rally active for 10 seconds within 4 tiles.','good',h.x,h.y);leaveGeneral()}
    }
  }else if(field&&(id==='lock'||id==='switch')){
    const message=lockTarget(s,id==='switch');
    if(message)hint(message,1300);
    drive(s,0);
  }else if(field&&id==='dodge'){
    const [x,f]=moveAxes();
    why=dodge(s,x,f,pov.yaw);
    if(!why){haptic(12);hint(x||f?'Dodge':'Backstep',520)}
  }else if(field&&id==='strike'){
    drive(s,0);
    swing(s);
  }else if(field&&id==='shield'){
    const d=duel(s);
    if(d?.raise(battleTime(s))){
      sfx.heroDefend(false);
      hint('Shield up · Face the attack',750);
    }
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

function swing(s:State){
  const d=duel(s);
  if(d?.start(battleTime(s))){
    sfx.heroAttack(d.index);
    if(!d.hit?.camp || !d.hit.down)hint('');
  }
}
// Resolve after the simulation has advanced and before drawing that exact
// frame. Do not trade a late frame for a second hit or a second sound.
export function heroFrame(s:State){
  if(room)return;
  const d=duel(s);
  if(!d || s!==pov.realm || s.over)return;
  const now=battleTime(s),g=d.hero;
  if(g.hp<=0)return;
  if(app.speed){
    if(g.hurtAt>hurtHeard){
      hurtHeard=g.hurtAt;
      if(g.hurtAt!==d.defended)sfx.heroHurt();
    }
    if(d.defended>parryHeard){
      parryHeard=d.defended;
      if(d.perfect){sfx.heroDefend(true);hint('Timed block · Counter now',1000);haptic(14)}
      else sfx.heroContact(0,true);
    }
    const gold=s.kingdoms[0].res.gold, camps=s.kingdoms[0].stats.camps??0;
    const contact=d.resolve(now,power=>directContact(s,g,power));
    if(contact){
      if(d.hit){
        sfx.heroContact(d.index,d.hit.blocked);
        haptic(d.index===2?18:9);
        const label=d.hit.camp?'Camp':d.hit.down?'Defeated':d.hit.blocked?'Guarded':d.counter?'Counter':d.index===2?'Finisher':'Hit';
        text('impact',label+'  −'+Number(d.hit.damage.toFixed(1)));
        if(d.hit.camp && d.hit.down){
          const earned=Math.round(s.kingdoms[0].res.gold-gold);
          const training=!camps&&rallyTrainingEarned(s)?' · Rally training unlocked in Army → General':'';
          hint('Bandit camp destroyed'+(earned>0?' · +'+earned+' gold':'')+training,training?4500:2350);
        }
      }else if(!padStrike && strikeFinger<0 && !held.has(' ')) hint(strikeHint(s),1200);
    }
    if(!contact&&!d.attacking(now)&&(d.queued||strikeFinger>=0||padStrike||held.has(' ')))swing(s);
  }
  readout(s);
}

function strikeHint(s:State) {
  const h=generals(s)[0],sight=new Uint8Array(s.w*s.h);
  reveal(s,sight,0);
  let distance=GENERAL.sight+0.001, angle=0, seen=false;
  const camps=(s.camps??[]).filter(cp=>cp.kind==='camp' && cp.hp>0).map(campTarget);
  for(const u of [...s.companies,...generals(s),...camps]){
    if('owner' in u && (u.hp<=0||!hostile(s,0,u.owner)||(u.owner>0&&!s.kingdoms[u.owner].alive)))continue;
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
// Pad movement has its own axes so disconnection cannot release an
// unrelated touchscreen gesture or keyboard command.
export function heroPad(pad:PadFrame|null,dt:number){
  const s=pov.realm;
  if(!s||room)return;
  padX=padY=0;padStrike=false;
  const options=getConfig(),bindings=options.bindings.field;
  const keys=pad?pad.style+':'+pov.session:'';
  if(keys!==padLabels){
    padLabels=keys;
    layer.classList.toggle('using-pad',!!pad);
    for(const [action,original] of Object.entries({strike:'Space',shield:'F',rally:'R',escort:'G',map:'Esc',lock:'L',switch:'Q',dodge:'Shift'})){
      const id=action==='escort'?'guard':action;
      const key=layer.querySelector('[data-hero="'+id+'"] kbd');
      if(key)key.textContent=pad?buttonLabel(bindings[action],pad.style):original;
    }
    if(pad){
      const button=(id:string)=>buttonLabel(bindings[id],pad.style);
      hint(button('strike')+' Strike · '+button('shield')+' Shield · '+button('pause')+' Pause',3900);
    }
  }
  if(!pad){
    if(padDown){
      const fight=duel(s);
      if(fight)fight.queued=false;
    }
    padDown=false;
    return;
  }
  padDown=true;
  const pressed=(name:string)=>pad.pressed.has(bindings[name]);
  if(pressed('map')||pressed('back')){leaveGeneral();return}
  if(pressed('pause')){action('pause');return}
  if(!app.speed)return;
  const [x,y,turn,pitch]=pad.axes;
  padX=x;padY=y;
  const speed=options.sensitivity*Math.min(.09,dt);
  const curve=(value:number)=>value*(.43+.57*Math.abs(value));
  if(turn||pitch)look(curve(turn)*speed*2.86,curve(pitch)*speed*(options.invertY?-2:2));
  if(pressed('lock'))action('lock');
  if(pressed('switch'))action('switch');
  if(pressed('dodge'))action('dodge');
  if(pressed('escort'))action('guard');
  if(pressed('rally'))action('rally');
  if(pressed('shield'))action('shield');
  padStrike=pad.down.has(bindings.strike);
  if(pressed('strike'))action('strike');
}
function moveAxes(){
  const down=(id:string)=>Number(held.has(id));
  return [strafe+padX+down('d')-down('a'),forward-padY+down('w')-down('s')];
}
function drive(s:State,dt:number){
  const down=(id:string)=>Number(held.has(id));
  const input=!!app.speed;
  if(input)look((down('arrowright')-down('arrowleft'))*dt*2.1,(down('arrowdown')-down('arrowup'))*dt*1.6);
  const [x,f]=input?moveAxes():[0,0];
  if(!room&&input){
    const h=generals(s)[0],target=locked(s,h);
    if(target){
      const angle=Math.atan2(target.x-h.x,h.y-target.y)-pov.yaw;
      const max=dt*7;
      pov.yaw+=Math.max(-max,Math.min(max,Math.atan2(Math.sin(angle),Math.cos(angle))));
    }
  }
  const c=Math.cos(pov.yaw),t=Math.sin(pov.yaw);
  pov.walking=Math.hypot(x,f)>.01;
  if(room)room.drive(x*c+f*t,x*t-f*c,pov.yaw,strikeFinger>=0||held.has(' '));
  else setGeneralControl(s,0,{dx:x*c+f*t,dy:x*t-f*c,yaw:pov.yaw});
}
function readout(s:State){
  const h=generals(s)[room?.seat??0],k=s.kingdoms[h.owner];
  const a=k.hx+.5-h.x,b=k.hy+.5-h.y;
  const cool=seconds(h.readyAt,s),buff=seconds(h.rallyUntil,s);
  text('health',`${Math.ceil(h.hp)} HP`);
  el('fill').style.width=`${100*h.hp/h.maxHp}%`;
  el('arrow').style.transform=`rotate(${Math.atan2(b,a)-pov.yaw}rad)`;
  text('distance',`Keep ${Math.round(Math.hypot(a,b))}`);
  const label=app.speed?'Pause':'Resume';
  if(room)text('clock',fmtTime(Math.max(0,Math.ceil(s.limit-s.time))));
  else if(el('pause').getAttribute('aria-label')!==label)el('pause').setAttribute('aria-label',label);
  text('guard',h.guards.length?`Release ${h.guards.length}`:'Escort');
  text('rally',buff?`Rallied ${buff}s`:cool?`Rally ${cool}s`:'Rally');
  const d=duel(s,h.owner),now=battleTime(s);
  if(!d)return;
  if(!room){
    const target=locked(s,h),level=Math.floor(stamina(s,h));
    const lock=el('lock'),label=lock.querySelector('span')!;
    if(lock.getAttribute('aria-pressed')!==String(!!target)){
      lock.setAttribute('aria-pressed',String(!!target));
      label.textContent=target?'Unlock':'Lock';
    }
    text('target',target?('downUntil' in target?generalName(s,target.owner):U[target.type].name)+' · '+Math.ceil(target.hp)+' HP · '+Math.hypot(target.x-h.x,target.y-h.y).toFixed(1)+' tiles':'');
    text('energy',level+' stamina');
    for(const button of layer.querySelectorAll<HTMLButtonElement>('#hero-finesse button'))
      button.disabled=!app.speed||(button.dataset.hero==='dodge'&&(level<dodgeCost(s,h)||s.time-(h.command?.exertion?.at??-1)<.59));
  }
  const recovering=d.attacking(now);
  const ready=!!app.speed&&!recovering&&!!strikeTarget(s,room?{...h,yaw:pov.yaw}:h);
  const landed=!!d.hit && now-d.contact<.42;
  const raise=d.shielded(now),cd=Math.max(0,(h.shieldReady??0)-now);
  const timing=!!app.speed&&d.danger(now);
  const blockNow=timing&&!cd&&!raise;
  const follow=!!d.hit&&now-d.contact<1.55&&d.index<2;
  text('strike',recovering ? d.queued?'Queued':d.index===2?'Finish':'Strike' :
      blockNow?'Strike':d.counterUntil>now?'Counter':ready?(follow?(d.index===1?'Finish':'Follow up'):'Strike now'):'Strike');
  text('shield',raise?'Raised':cd>0?'Shield '+Math.ceil(cd):timing?'Block now':'Shield');
  el('aim').classList.toggle('ready',ready);
  el('aim').classList.toggle('landed',landed&&now-d.contact<.18);
  el('impact').hidden=!landed;
  const meter=(id:string,part:number)=>{
    const btn=el(id).parentElement!;
    btn.style.setProperty('--charge',(Math.min(1,Math.max(0,part))*100).toFixed(1)+'%');
    return btn;
  };
  for(const button of layer.querySelectorAll<HTMLButtonElement>('#hero-tools button'))button.disabled=!app.speed;
  const hit=meter('strike',recovering?1-(d.ready-now)/d.stroke.duration:1);
  hit.classList.toggle('ready',ready&&!blockNow);
  hit.classList.toggle('cool',recovering);
  const guard=meter('shield',1-cd/shield.recovery);
  guard.classList.toggle('charged',raise);
  guard.classList.toggle('prompt',blockNow);
  guard.classList.toggle('cool',cd>0);
  const horn=meter('rally',1-(h.readyAt-s.time)/rallyDelay(s,h,GENERAL.rallyCooldown));
  horn.classList.toggle('charged',!!buff);
  horn.classList.toggle('cool',!!cool&&!buff);
  el('guard').parentElement!.classList.toggle('charged',!!h.guards.length);
  el('decision').hidden=!!room||!s.event;
  if(performance.now()>hintUntil)text('hint',app.speed?'':'Paused');
}
export function updateHero(s:State|null,dt:number,covered:boolean) {
  if(room||!current)return false;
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
  const id=button.dataset.hero!;
  if(pov.realm&&(id==='strike'||id==='shield'||id==='dodge'||id==='lock'||id==='switch')){
    if(!e.detail)action(id); // keyboard or assistive activation
    return;
  }
  sfx.tap();
  action(id);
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
  if(!pov.realm)return;
  const target=e.target as HTMLElement;
  const button=target.closest<HTMLElement>('button[data-hero]')?.dataset.hero;
  if(e.button===2&&target===el('look')){e.preventDefault();action('shield');return}
  if(e.button!==0)return;
  // A second touch (while the movement stick is held) doesn't generate
  // a compatibility click. Dispatch combat actions on physical contact.
  if(button==='strike'||button==='shield'||button==='lock'||button==='switch'||button==='dodge'){
    if(target.closest('button:disabled'))return;
    e.preventDefault();
    if(button==='strike'&&app.speed){
      if(strikeFinger>=0)return;
      strikeFinger=e.pointerId;
      layer.setPointerCapture(e.pointerId);
    }
    action(button);
    return;
  }
  if(!app.speed)return;
  if(target.closest('#hero-stick')&&stick<0){
    stick=e.pointerId;
    moveStick(e.clientX,e.clientY);
  }else if(target===el('look')&&drag<0){
    dragLength=0;
    drag=e.pointerId;prevX=e.clientX;prevY=e.clientY;
  }else return;
  e.preventDefault();
  layer.setPointerCapture(e.pointerId);
});
layer.addEventListener('pointermove',e=>{
  if(e.pointerId===stick)moveStick(e.clientX,e.clientY);
  else if(e.pointerId===drag){
    const k=3.55/Math.max(360,Math.min(1000,view.width));
    dragLength+=Math.hypot(e.clientX-prevX,e.clientY-prevY);
    look((e.clientX-prevX)*k,(e.clientY-prevY)*k);
    prevX=e.clientX;prevY=e.clientY;
  }
});
for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)layer.addEventListener(type,e=>{
  if(e.pointerId===stick){stick=-1;strafe=forward=0;el('thumb').style.transform=''}
  if(e.pointerId===drag){
    drag=-1;
    if(type==='pointerup'&&dragLength<7&&app.speed)action('strike');
  }
  if(e.pointerId===strikeFinger)strikeFinger=-1;
});
addEventListener('keydown',e=>{
  if(!current)return;
  if(room && (document.querySelector('.mh-communications[open]') ||
      e.key==='Enter' || e.code==='KeyV'))return;
  e.stopImmediatePropagation();
  if(e.metaKey||e.altKey||e.ctrlKey)return;
  const code=e.key.toLowerCase();
  if(code==='escape'){e.preventDefault();if(!e.repeat)leaveGeneral();return}
  if(!pov.realm)return;
  if((code===' '||code==='enter') && e.target instanceof HTMLButtonElement){
    if(!keyboardButton(e.target) || e.repeat)e.preventDefault();
    if(keyboardButton(e.target) || code==='enter')return;
  }
  const id:Record<string,string>={' ':'strike',g:'guard',r:'rally',p:'pause',j:'map',f:'shield'};
  if(!room)Object.assign(id,{l:'lock',q:'switch',shift:'dodge'});
  if(code in id){
    e.preventDefault();
    if(!e.repeat){
      if(code===' '&&app.speed)held.add(code);
      action(id[code]);
    }
    return;
  }
  if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(code)){
    e.preventDefault();if(!e.repeat&&app.speed)held.add(code);
  }
},true);
addEventListener('keyup',e=>held.delete(e.key.toLowerCase()));
for(const type of ['blur','resize'])addEventListener(type,clearHeroInput);
