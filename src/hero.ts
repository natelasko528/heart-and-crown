import { feat } from './sim/honors';
import { armoryView, cameraDefault, medal, nextWeapon, shortName, steadyCamera } from './armory-ui';
import { equip, upgradeCost, isWeapon, level, weapon, weapons, weaponIds, type Weapon } from './sim/armory';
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
  drive:(x:number,y:number,yaw:number,heldStrike:boolean,sprint:boolean)=>void;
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
let padDown=false, padSprint=false, stickSprint=false, pendingDraw=false;
let kit:Weapon|undefined, kitSpeed=0, kitSignature='', kitHelp='';
pov.reduced=cameraDefault();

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

// Keep a deed separate from the fast-changing interaction hints. At most one
// exceptional deed waits behind another, so a melee cannot build a backlog.
type Deed={title:string; detail:string; rare:boolean};
let shown:Deed|undefined, pending:Deed|undefined, deedTime=0, deedFrame=0;
function announce(deed:Deed){
  if(shown?.rare){
    if(deed.rare)pending=deed;
    return;
  }
  shown=deed;
  deedTime=deed.rare?4800:3200;
  deedFrame=performance.now();
  const banner=el('deed');
  banner.hidden=false;
  banner.classList.toggle('rare',deed.rare);
  banner.classList.toggle('still',pov.reduced);
  text('deed-title',deed.title);
  text('deed-detail',deed.detail);
}
function advanceDeed(){
  const now=performance.now();
  // A paused, hidden or stalled frame is not time spent reading.
  if(app.speed&&!kit&&!document.hidden)deedTime-=Math.min(350,now-deedFrame);
  deedFrame=now;
  if(deedTime>0)return;
  shown=undefined;
  el('deed').hidden=true;
  if(pending){announce(pending);pending=undefined}
}

function kitRefresh(s:State,force=false){
  if(!kit)return;
  const g=generals(s)[room?.seat??0],id=weapon(g);
  const gold=Math.floor(s.kingdoms[g.owner].res.gold);
  const signature=[id,kit,level(g,kit),kitHelp].join('/');
  const box=layer.querySelector<HTMLElement>('#armory')!;
  if(!force&&signature===kitSignature){
    // A live income tick must not replace a button between touch down and up.
    const amount=box.querySelector('#arm-gold')!;
    if(amount.textContent!==gold+' gold'){
      amount.textContent=gold+' gold';
      const btn=box.querySelector<HTMLButtonElement>('[data-hero^="upgrade:"]')!;
      const cost=upgradeCost[level(g,kit)];
      btn.disabled=!cost||gold<cost;
    }
    return;
  }
  const focus=(document.activeElement as HTMLElement)?.dataset.hero;
  kitSignature=signature;
  box.innerHTML=armoryView(s,g,kit,kitHelp);
  const btn=Array.from(box.querySelectorAll<HTMLButtonElement>('button:enabled')).find(b=>b.dataset.hero===focus);
  (btn??box.querySelector<HTMLElement>('[data-hero="inspect:'+kit+'"]'))?.focus({preventScroll:true});
}
function armNote(message:string){
  const note=layer.querySelector('#arm-feedback');
  if(note)note.textContent=message;
}
function closeKit(){
  if(!kit)return;
  kit=undefined;
  layer.classList.remove('kitting');
  layer.querySelector('#armory')?.remove();
  if(!room&&pov.realm)app.speed=kitSpeed;
  (pov.realm?layer:layer.querySelector<HTMLElement>('#arm-open'))?.focus({preventScroll:true});
}
function armAction(s:State,id:string){
  const g=generals(s)[room?.seat??0];
  if(id==='armory'){
    if(kit){closeKit();return true}
    kitSpeed=app.speed;
    clearHeroInput();
    if(pov.realm&&!room)app.speed=0;
    kit=weapon(g);
    layer.classList.add('kitting');
    layer.insertAdjacentHTML('beforeend','<section id="armory" aria-labelledby="arm-title"></section>');
    layer.scrollTop=0;
    kitRefresh(s,true);
    return true;
  }
  if(id==='close-kit'){closeKit();return true}
  if(id==='steady'){steadyCamera();kitRefresh(s,true);return true}
  if(id==='cycle')id='equip:'+nextWeapon(weapon(g));
  const [op,item]=id.split(':');
  if(!isWeapon(item))return false;
  if(op==='inspect'&&kit){kit=item;kitRefresh(s);return true}
  if(op!=='equip'&&op!=='upgrade')return false;
  const upgrade=op==='upgrade';
  if(!upgrade&&item!==weapon(g))cancelDraw();
  if(room)room.action(id,pov.yaw);
  else{
    const err=equip(s,g,item,upgrade);
    if(err){
      sfx.deny();
      if(kit)armNote(err);else hint(err);
      return true;
    }
    if(!pov.realm)councilWeapon(g);
    app.ui++;
  }
  if(kit){
    kitRefresh(s);
    if(!room)armNote(upgrade?'Upgraded to rank '+level(g,item):weapons[item].name+' equipped');
  }else if(!room)hint(weaponTip(item),2400);
  return true;
}
function weaponTip(id:Weapon){
  if(weapons[id].ranged)return 'Hold '+(id==='bow'?'Draw':'Wind')+' to load · Release to fire';
  return weapons[id].name+' · '+weapons[id].reach+' tiles';
}
function councilWeapon(g:ReturnType<typeof generals>[number]){
  const id=weapon(g);
  layer.querySelector('#arm-open')!.innerHTML=medal(id)+' Armory <span>'+weapons[id].name+' ›</span>';
}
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
    <button data-hero="armory" id="arm-open"></button>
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
  councilWeapon(h);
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

export function fieldMessage(message:string){if(room){if(kit)armNote(message);else hint(message)}}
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
  pendingDraw=stickSprint=padSprint=false;
  kitHelp='';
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
    <div id="hero-deed" role="status" aria-atomic="true" hidden>
      <strong id="hero-deed-title"></strong><span id="hero-deed-detail"></span>
    </div>
    <div id="hero-hint" role="status"></div><i id="hero-aim"></i>
    <div id="hero-impact" aria-live="polite"></div>
    <div id="hero-stick" aria-label="Movement stick"><i id="hero-thumb"></i></div>
    <button data-hero="armory" id="arm-open" title="Armory · B. Next weapon · E">
      ${medal(weapon(h))}<span><span id="hero-weapon"></span><small id="hero-ammo"></small></span>${key('B')}
    </button>
    <div id="hero-foot">${key('WASD')} Move　${key('↔ ↕')} Look　${key('C')} Sprint　${key('E')} Weapon　${room?'':key('P')+' Pause'}</div>
    ${room?'':fieldActions}
    <div id="hero-tools">
      <button data-hero="guard"><i class="hero-medal"></i>${key('G')}<span id="hero-guard"></span></button>
      <button data-hero="rally"><i class="hero-medal"></i>${key('R')}<span id="hero-rally"></span></button>
      <button data-hero="shield" title="Guard · Time the block for a counter"><i class="hero-medal"></i>${key('F')}<span id="hero-shield">Shield</span></button>
      <button data-hero="strike"><i class="hero-medal arm-medal" data-weapon="${weapon(h)}"></i>${key('Space')}<span id="hero-strike"></span></button>
    </div>`;
  if(!room)app.speed=1;
  app.ui++;
  drive(s,0);
  readout(s);
  measureHeading();
  layer.querySelector('.hero-life strong')!.textContent=generalName(s,h.owner);
  hint(weapons[weapon(h)].ranged?weaponTip(weapon(h)):coarse()?'Drag to look · Push past the stick to sprint':'Drag to look · Hold Space to chain · F to block',4300);
}

function measureHeading(){
  if(!pov.realm)return;
  const end=layer.querySelector('.hero-life')!.getBoundingClientRect();
  const clearance=Math.min(view.width*.5-end.right,el(room?'clock':'pause').getBoundingClientRect().left-view.width*.5);
  pov.headingY=clearance>132?Math.round(end.top+end.height*.46):Math.round(end.bottom+25);
}
addEventListener('resize',()=>{if(pov.realm)requestAnimationFrame(measureHeading)});

function cancelDraw(){
  const s=pov.realm;
  if(!s)return;
  const d=duel(s,room?.seat??0);
  if((pendingDraw||d?.drawing)&&room)room.action('cancel',pov.yaw);
  else d?.cancel(battleTime(s));
  pendingDraw=false;
}
function releaseDraw(){
  const s=pov.realm;
  if(!s||kit||!app.speed)return;
  const d=duel(s,room?.seat??0);
  if(!pendingDraw&&!d?.drawing)return;
  pendingDraw=false;
  if(room){room.action('release',pov.yaw);return}
  if(!d?.drawing)return;
  drive(s,0);
  if(d.release(battleTime(s))){
    sfx.looseString(d.swungWeapon==='crossbow');
    haptic(9);
  }else hint('Hold until loaded, then release',1300);
}
export function clearHeroInput(){
  cancelDraw();
  pov.sprinting=padSprint=stickSprint=false;
  drag=stick=strikeFinger=-1;
  forward=strafe=0;
  held.clear();
  padX=padY=0;padStrike=false;
  suspendPad();
  pov.walking=false;
  if(pov.realm){
    el('thumb').style.transform='';
    el('stick').classList.remove('sprinting');
    if(room){room.drive(0,0,pov.yaw,false,false);return}
    const d=duel(pov.realm);
    if(d)d.queued=false;
    setGeneralControl(pov.realm,0,{dx:0,dy:0,yaw:pov.yaw});
  }
}
export function leaveGeneral(){
  if(!current)return false;
  closeKit();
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
  shown=pending=undefined;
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
  if((id==='armory'||id==='close-kit'||id==='steady'||id==='cycle'||id.includes(':'))&&armAction(s,id))return;
  if(kit)return;
  if(room){
    if(id==='strike'&&weapons[weapon(generals(s)[room.seat])].ranged)pendingDraw=true;
    if(id==='shield')pendingDraw=false;
    room.action(id,pov.yaw);return;
  }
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
      hint((weapon(h)==='sword'?'Shield up':'Guard up')+' · Face the attack',750);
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
    if(d.drawing)sfx.drawString(d.swungWeapon==='crossbow');
    else sfx.heroAttack(d.index,d.swungWeapon,d.form);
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
    const {food,gold}=s.kingdoms[0].res, camps=s.kingdoms[0].stats.camps??0;
    const before=feat(s);
    const contact=d.resolve(now,power=>directContact(s,g,power));
    if(contact){
      if(d.hit){
        sfx.heroContact(d.index,d.hit.blocked,d.swungWeapon);
        haptic(d.index===2?18:9);
        const label=d.hit.camp?'Camp':d.hit.down?'Defeated':d.hit.blocked?'Guarded':d.counter?'Counter':d.index===2?'Finisher':'Hit';
        text('impact',label+'  −'+Number(d.hit.damage.toFixed(1)));
        const after=feat(s),result=after!==before?after:undefined;
        const camp=!!d.hit.camp&&d.hit.down;
        if(camp||result){
          const stand=result?.message.startsWith('Last stand · ');
          const title=stand?'Last stand':result?.rescue?'Supplies recovered':camp?'Camp destroyed':'Victory';
          const lines=[];
          if(camp&&!result)lines.push('Camp claimed by another realm');
          if(camp&&title!=='Camp destroyed')lines.push('Camp destroyed');
          if(result&&(!camp||(stand&&result.rescue))){
            const deed=result.message.replace(/^Last stand · /,'');
            if(deed!==title)lines.push(deed);
          }
          const foodGain=Math.round(s.kingdoms[0].res.food-food),goldGain=Math.round(s.kingdoms[0].res.gold-gold);
          if(foodGain>0)lines.push('+'+foodGain+' food');
          if(goldGain>0)lines.push('+'+goldGain+' gold');
          announce({title,detail:lines.join(' · '),rare:!!(stand||result?.rescue||camp)});
          if(camp&&!camps&&rallyTrainingEarned(s))hint('Rally training unlocked in Army → General',4800);
        }
      }else if(!padStrike && strikeFinger<0 && !held.has(' ')) hint(strikeHint(s),1200);
    }
    if(!weapons[weapon(g)].ranged&&!contact&&!d.attacking(now)&&(d.queued||strikeFinger>=0||padStrike||held.has(' ')))swing(s);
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
  if(weapons[weapon(h)].ranged)return 'Shot missed · Keep a clear line to the target';
  if(Math.abs(angle)>Math.PI/3)return angle>0?'Turn right toward the red diamond →':'← Turn left toward the red diamond';
  if(distance>weapons[weapon(h)].reach)return 'Move closer · '+distance.toFixed(1)+' tiles away';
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
  if(!s)return;
  const wasStriking=padStrike;
  padX=padY=0;padStrike=padSprint=false;
  const options=getConfig(),bindings=options.bindings.field;
  const keys=pad?pad.style+':'+pov.session:'';
  if(keys!==padLabels){
    padLabels=keys;
    layer.classList.toggle('using-pad',!!pad);
    for(const [action,original] of Object.entries({strike:'Space',shield:'F',rally:'R',escort:'G',map:'Esc',lock:'L',switch:'Q',dodge:'Shift',armory:'B'})){
      const id=action==='escort'?'guard':action;
      const key=layer.querySelector('[data-hero="'+id+'"] kbd');
      if(key)key.textContent=pad?buttonLabel(bindings[action],pad.style):original;
    }
    kitHelp='';
    if(pad){
      const button=(id:string)=>buttonLabel(bindings[id],pad.style);
      kitHelp=button('cycle')+' Browse · '+button('strike')+' Equip · '+button('escort')+' Upgrade · '+button('back')+' Close';
      hint(button('strike')+' Attack · '+button('cycle')+' Weapon · '+button('armory')+' Armory',3900);
    }
  }
  if(!pad){
    if(padDown){
      if(wasStriking)cancelDraw();
      const fight=duel(s,room?.seat??0);
      if(fight&&!room)fight.queued=false;
    }
    padDown=false;
    return;
  }
  padDown=true;
  const pressed=(name:string)=>pad.pressed.has(bindings[name]);
  if(kit){
    if(pressed('back')||pressed('map')||pressed('armory'))closeKit();
    else if(pressed('cycle')||pressed('shield'))action('inspect:'+nextWeapon(kit,pressed('shield')?-1:1));
    else if(pressed('strike'))action('equip:'+kit);
    else if(pressed('escort'))action('upgrade:'+kit);
    else if(pressed('rally'))action('steady');
    return;
  }
  if(pressed('armory')){action('armory');return}
  if(pressed('map')||pressed('back')){leaveGeneral();return}
  if(pressed('pause')){action('pause');return}
  if(!app.speed)return;
  const [x,y,turn,pitch]=pad.axes;
  padX=x;padY=y;
  const speed=options.sensitivity*Math.min(.09,dt);
  const curve=(value:number)=>value*(.43+.57*Math.abs(value));
  if(turn||pitch)look(curve(turn)*speed*2.86,curve(pitch)*speed*(options.invertY?-2:2));
  padSprint=pad.down.has(bindings.sprint);
  if(pressed('cycle'))action('cycle');
  if(!room){
    if(pressed('lock'))action('lock');
    if(pressed('switch'))action('switch');
    if(pressed('dodge'))action('dodge');
  }
  if(pressed('escort'))action('guard');
  if(pressed('rally'))action('rally');
  if(pressed('shield'))action('shield');
  padStrike=pad.down.has(bindings.strike);
  if(pressed('strike'))action('strike');
  if(pad.released.has(bindings.strike))releaseDraw();
}
function moveAxes(){
  const down=(id:string)=>Number(held.has(id));
  return [strafe+padX+down('d')-down('a'),forward-padY+down('w')-down('s')];
}
function drive(s:State,dt:number){
  const down=(id:string)=>Number(held.has(id));
  const input=!!app.speed&&!kit;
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
  const d=duel(s,room?.seat??0);
  const sprint=pov.walking&&(padSprint||stickSprint||held.has('c'));
  pov.sprinting=sprint&&!d?.attacking(s.time)&&!d?.shielded(s.time);
  if(room)room.drive(x*c+f*t,x*t-f*c,pov.yaw,strikeFinger>=0||held.has(' ')||padStrike,sprint);
  else setGeneralControl(s,0,{dx:x*c+f*t,dy:x*t-f*c,yaw:pov.yaw,sprint});
}
function readout(s:State){
  const h=generals(s)[room?.seat??0],k=s.kingdoms[h.owner];
  if(shown)advanceDeed();
  if(kit){kitRefresh(s);return}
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
  const id=weapon(h),ranged=weapons[id].ranged,draw=d.draw(now),recovering=d.attacking(now);
  const icon=layer.querySelector<HTMLElement>('#arm-open i')!;
  if(icon.dataset.weapon!==id){
    icon.dataset.weapon=id;
    layer.querySelector<HTMLElement>('[data-hero="strike"] i')!.dataset.weapon=id;
    hint(weaponTip(id),2000);
  }
  text('weapon',shortName[id]+(level(h)?' +'+level(h):''));
  text('ammo',ranged?(draw>=1?'1 loaded':d.drawing?Math.floor(draw*100)+'%':id==='bow'?'Arrows ∞':'Bolts ∞'):'Armory');
  const firing=!!d.flight;
  const loaded=d.drawing&&draw>=1;
  const ready=!!app.speed&&(!recovering||loaded)&&!!strikeTarget(s,room?{...h,yaw:pov.yaw}:h);
  const landed=!!d.hit && now-d.contact<.42;
  const raise=d.shielded(now),cd=Math.max(0,(h.shieldReady??0)-now);
  const timing=!!app.speed&&d.danger(now);
  const blockNow=timing&&!cd&&!raise;
  const follow=!!d.hit&&now-d.contact<1.55&&d.index<2;
  text('strike',ranged?(loaded?'Release':d.drawing?(id==='bow'?'Drawing':'Winding'):firing?'Fired':recovering?'Recover':id==='bow'?'Draw':'Wind'):
      recovering ? d.queued?'Queued':d.index===2?'Finish':'Strike' :
      blockNow?'Strike':d.counterUntil>now?'Counter':ready?(follow&&id==='sword'?(d.index===1?'Finish':'Follow up'):'Strike now'):'Strike');
  const guardName=id==='sword'?'Shield':'Guard';
  text('shield',raise?'Raised':cd>0?guardName+' '+Math.ceil(cd):timing?'Block now':guardName);
  el('aim').classList.toggle('ready',ready);
  el('aim').classList.toggle('landed',landed&&now-d.contact<.18);
  el('impact').hidden=!landed;
  const meter=(id:string,part:number)=>{
    const btn=el(id).parentElement!;
    btn.style.setProperty('--charge',(Math.min(1,Math.max(0,part))*100).toFixed(1)+'%');
    return btn;
  };
  for(const button of layer.querySelectorAll<HTMLButtonElement>('#hero-tools button'))button.disabled=!app.speed;
  const hit=meter('strike',d.drawing?draw:recovering?1-(d.ready-now)/(ranged?weapons[id].recovery:d.stroke.duration):1);
  hit.classList.toggle('ready',loaded||ready&&!blockNow);
  hit.classList.toggle('cool',recovering&&!loaded);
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

layer.addEventListener('cancel',e=>{e.preventDefault();if(kit)closeKit();else leaveGeneral()});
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
    if(!e.detail)tapAction(id); // keyboard or assistive activation
    return;
  }
  sfx.tap();
  action(id);
});
// A tap on the view or an assistive click can load and fire on separate
// activations. The attack button, Space and the trigger all use hold/release.
function tapAction(id:string){
  if(id==='strike'&&pov.realm&&(pendingDraw||duel(pov.realm,room?.seat??0)?.drawing))releaseDraw();
  else action(id);
}
function moveStick(x:number,y:number){
  const box=el('stick').getBoundingClientRect();
  x-=box.left+box.width/2;
  y-=box.top+box.height/2;
  const r=box.width*.34, length=Math.hypot(x,y);
  stickSprint=length>box.width*.56;
  el('stick').classList.toggle('sprinting',stickSprint);
  const scale=Math.min(1,length/r)/Math.max(1,length);
  strafe=length<5?0:x*scale;
  forward=length<5?0:-y*scale;
  el('thumb').style.transform=`translate(${strafe*r}px,${-forward*r}px)`;
}
layer.addEventListener('pointerdown',e=>{
  pressedInside=true;
  if(!pov.realm||kit)return;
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
  if(e.pointerId===stick){stick=-1;stickSprint=false;el('stick').classList.remove('sprinting');strafe=forward=0;el('thumb').style.transform=''}
  if(e.pointerId===drag){
    drag=-1;
    if(type==='pointerup'&&dragLength<7&&app.speed)tapAction('strike');
  }
  if(e.pointerId===strikeFinger){
    strikeFinger=-1;
    if(type==='pointerup')releaseDraw();else cancelDraw();
  }
});
addEventListener('keydown',e=>{
  if(!current)return;
  if(room && (document.querySelector('.mh-communications[open]') ||
      e.key==='Enter' || e.code==='KeyV'))return;
  e.stopImmediatePropagation();
  if(e.metaKey||e.altKey||e.ctrlKey)return;
  const code=e.key.toLowerCase();
  if(kit){
    if(code==='escape'||code==='b'){e.preventDefault();if(!e.repeat)closeKit()}
    else if(/^[1-5]$/.test(code))action('inspect:'+weaponIds[Number(code)-1]);
    else if(code==='arrowright'||code==='arrowleft'){
      e.preventDefault();action('inspect:'+nextWeapon(kit,code==='arrowright'?1:-1));
    }
    return;
  }
  if(code==='escape'){e.preventDefault();if(!e.repeat)leaveGeneral();return}
  if(!pov.realm)return;
  if((code===' '||code==='enter') && e.target instanceof HTMLButtonElement){
    if(!keyboardButton(e.target) || e.repeat)e.preventDefault();
    if(keyboardButton(e.target) || code==='enter')return;
  }
  if(/^[1-5]$/.test(code)){
    e.preventDefault();
    if(!e.repeat)action('equip:'+weaponIds[Number(code)-1]);
    return;
  }
  const id:Record<string,string>={b:'armory',e:'cycle',' ':'strike',g:'guard',r:'rally',p:'pause',j:'map',f:'shield'};
  if(!room)Object.assign(id,{l:'lock',q:'switch',shift:'dodge'});
  if(code in id){
    e.preventDefault();
    if(!e.repeat){
      if(code===' '&&app.speed)held.add(code);
      action(id[code]);
    }
    return;
  }
  if(['w','a','s','d','c','arrowup','arrowdown','arrowleft','arrowright'].includes(code)){
    e.preventDefault();if(!e.repeat&&app.speed)held.add(code);
  }
},true);
addEventListener('keyup',e=>{
  if(held.delete(e.key.toLowerCase())&&e.key===' ')releaseDraw();
});
for(const type of ['blur','resize'])addEventListener(type,clearHeroInput);
