import { enemyAtTile, generalAtPointer, visibleLeader } from './rival';
import { generalName } from './sim/generals';
import { liveMap } from './minimap';
import { snowDepth } from './sim/snow';
import { marchFactor } from './sim/terrain';
import { duty, postParty } from './online-troops';
import { bindBoxTouch, isToolTap, companyAnchor, fieldHit, selectables, type ArmySet, type BoxMode } from './box-touch';
import './online-quests.css';
import { historyPanel, bindHistory, beaconBrief, beaconLayer } from './online-history';
import { beaconClock } from './online-dominion';
import { questPanel, questNotice, questLine, questShortcut } from './online-quests';
import { app, img, inputText } from './app';
import { escapeText } from './court';
import { canLeadArmy } from './sim/army-orders';
import { generalMap } from './hero-view';
import { hitGeneral, leaderFeet } from './general-markers';
import { battleTime } from './world/time';
import { caravanAt, escortCount, treatyView, type Cargo } from './online-treaties';
import { caravanLayer, exchange, improvements, negotiation, updatePrices, updateTreaty } from './online-council';
import { SKIRMISH_BUILDINGS, type Order } from './online-match';
import { bestSite, buildingSprite, centerOn, clampCam, orderMark, placeTiles, screenToTile } from './render';
import { B, FORMATION, TIERS, ERA_NAMES, RES, TECH, U, UNIT_ORDER, type BType, type Cost, type UType } from './sim/data';
import { walkable } from './sim/terrain';
import { braced } from './sim/battle';
import { fieldLabel } from './sim/general-orders';
import { armyInfo, matchStudy, availableTechs, countOf, bAtXY, canAfford, canPlace, companiesOf, costOfB, costOfU,
  firstSide, fmtTime, getB, prestige, storeCap, teamPrestige, tradeQuote, techCost, trainingSeconds, unlockedB, unlockedU, type Company, type State } from './sim/sim';
import { project, active, centre, density, dragAngles, homeZoom, pan, pick, prepare3D, view, zoom } from './world/view';
import './online-hud.css';
import { drawChart } from './online-chart';
import './online-chart.css';
import { frameCompanies, inspectCompany, nextCompany } from './online-framing';
import { matchSquads } from './online-squads';
import './online-squads.css';
import './online-realms.css';
import { roomHero } from './online-hero';
import { matchFleet } from './online-fleet';
import './online-pocket.css';
import './online-selection.css';
import './online-nearby.css';

type Panel = 'partial' | 'chart' | 'group' | 'quests' | 'fleet' | 'ledger' | 'treaty' | 'upgrades' | 'exchange' | '' | 'build' | 'recruit' | 'study' | 'scores' | 'menu' | 'forfeit' | 'result';
type Point = { x: number; y: number };
type Mode = 'move' | 'attack' | 'scout' | 'guard' | 'patrol';
const picture = (id: string, alt = '') => `<img draggable="false" alt="${alt}" src="${img(id)}">`;
const button = (id: string, body: string, cls = '') => `<button type="button" data-match="${id}" class="${cls}">${body}</button>`;
const action = (id: string, name: string, icon: string) => button(id, `${picture(icon)}${name}`);
const costs = (bill: Cost) => RES.filter(r => bill[r]).map(r => `<span>${picture('ico_' + r, r)}${bill[r]}</span>`).join('');
const stat = (key: string) => `<span data-stat="${key}"></span>`;

const close = button('close', '<span aria-label="Close">×</span>', 'mh-close');

export function matchHud(root: HTMLElement, s: State, seat: number, send: (o: Order, reply?:(accepted:boolean)=>void) => void, leave: () => void, names?: readonly string[]) {
  const me = s.kingdoms[seat], player = (id: number) => escapeText(names?.[id] || s.kingdoms[id].name);
  const teamGame=s.coop||s.teams;
  const goal = s.beaconControl?'Hold two beacons for three minutes. Open Quests to find them.':s.teams ? (seat<2?'Lions':'Stags')+' · Break both enemy keeps or win on combined prestige.' :
    s.escorted!==undefined ? 'Guard three caravans to win early. Open Quests for escort instructions.' : teamGame ? 'Defeat all AI keeps together or win on combined prestige.' : 'Last keep or highest prestige wins. Allies still compete for one crown.';
  const relation = (id:number) => treatyView(s,seat,id);
  const peers = s.kingdoms.filter(k=>k.human&&k.id!==seat);
  const hasAlly = ()=>peers.some(k=>relation(k.id).allied);
  let target=-1, building=-1, pageKey='';
  let lastWarning='';
  let partial:(Point & {order:'patrol'|'guard'; ids:number[]; total:number})|undefined;
  let firstPost: Point|undefined;
  let secondPost: (Point & {pending:boolean; ids:number[]})|undefined;
  let guardPost:Point|undefined;
  function clearPosts(){guardPost=firstPost=secondPost=undefined}
  let marking:''|'attack'|'defend'='';
  const remaining=()=>Math.max(0,Math.ceil((25-s.tick+(s.signals?.[seat]?.tick??-100))/5));
  const received=(id:number)=>{
    const sig=s.signals?.[id];
    if(sig&&sig.recipients.includes(seat)&&relation(id).allied&&s.tick-sig.tick<75)return sig;
  };
  const receipts=new Map<number,string>(), signals=new Map<number,number>();
  const group=new Set<number>();
  let groupLeader=false;
  const leaderSelected=()=>generalMap.army===s;
  const general = () => s.generals?.[seat];
  const units = () => companiesOf(s, seat).filter(c => c.hp > 0);
  const home = () => centerOn(me.hx, me.hy, .49);
  const hud = document.createElement('div');
  hud.className = 'mh';
  hud.innerHTML = `
    <div class="mh-map" aria-label="Battlefield"></div>
    <div class="mh-top">
      ${button('home', `${picture('banner_' + seat)}<span><b>${player(seat)}</b><small>${stat('keep')}</small></span>`)}
      <button class="mh-stock" data-match="ledger" aria-label="Resources, income and loyalty" title="Resources, income and loyalty">
        ${[...RES, 'pop'].map(r => `<span>${picture('ico_' + r, r)}<small aria-hidden="true" class="mh-stock-name">${r==='pop'?'People':r}</small>${stat(r)}</span>`).join('')}</button>
      ${button('scores', `${picture('ui_pact')}<span><b>Realms</b><small>${stat('time')}</small></span>`)}
      ${action('menu', 'Menu', 'ui_menu')}
    </div>
    ${button('quests',picture('ui_goal')+'<span><b>Quest</b> '+stat('quest')+'</span>','mh-quest-button')}
    <button type="button" class="mh-quest-button mh-squad-open" data-match="squads" aria-keyshortcuts="G" title="Group companies (G)">
      ${picture('ui_muster')}Squads<kbd>G</kbd></button>
    <button type="button" hidden class="mh-quest-button mh-squad-open" data-match="signal" title="Send an allied signal">
      ${picture('ui_pact')}${stat('call')}</button>
    <div class="mh-bottom">
      <div class="mh-nearby" hidden role="group" aria-label="Choose among overlapping units"></div>
      <div class="mh-box-prompt" hidden>
        <span role="status"><b>${stat('box-title')}</b> · Drag around your troops</span>
        ${button('box-cancel','Cancel')}
      </div>
      <div class="mh-select-only" hidden>
        <span role="status"><b>Select only</b> · ${stat('safe-count')}</span>
        ${button('selection-group','Group')}${button('selection-done','Done','mh-primary')}
      </div>
      <div class="mh-dock">${action('build','Build','ui_build')}${action('recruit','Recruit','ui_muster')}${action('study','Study','ui_learn')}${action('army','Army','ui_army')}${action('fleet','Fleet','ui_fleet')}${action('general','General','ui_goal')}${action('scores','Realms','ui_pact')}</div>
      <div class="mh-orders"></div>
      <div class="mh-fieldslots" role="group" aria-label="Field shortcuts" hidden>
        ${[1,2,3].map(n=>button('slot:'+n,'<b>'+n+'</b><span></span>')).join('')}
        ${button('locate','<span>Find</span><i aria-hidden="true"></i><small></small>')}
      </div>
    </div>
    <div class="mh-layer" hidden></div>
    <div class="mh-toast" role="status" hidden></div>`;
  root.replaceChildren(hud);
  const postPin=document.createElement('div');
  postPin.className='mh-pin mh-post';
  postPin.textContent='Patrol start';
  postPin.hidden=true;
  hud.prepend(postPin);
  const pins=peers.map(k=>{
    const pin=document.createElement('div');
    pin.className='mh-pin';pin.hidden=true;
    hud.prepend(pin);
    return {id:k.id,pin};
  });
  function updatePins(){
    if(firstPost&&mode==='patrol'){
      const [x,y]=project(firstPost.x+.5,firstPost.y+.5);
      postPin.hidden=false;
      postPin.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-100%)';
    }else if(!postPin.hidden)postPin.hidden=true;
    for(const {pin,id} of pins){
      const sig=received(id);
      if(!sig||s.over||!me.alive){if(!pin.hidden)pin.hidden=true;continue}
      const [x,y]=project(sig.x+.5,sig.y+.5);
      pin.hidden=false;
      pin.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-100%)';
      const keep=s.kingdoms.find(k=>k.hx===sig.x && k.hy===sig.y);
      const caption=(keep?keep.name+' · ':'')+(sig.call==='attack'?'Attack':'Defend')+' · '+Math.ceil((75-s.tick+sig.tick)/5)+'s';
      if(pin.textContent!==caption){
        pin.textContent=caption;pin.classList.toggle('mh-pin-attack',sig.call==='attack');
        pin.style.borderColor=s.kingdoms[id].color;
      }
    }
  }
  let following=-1;
  const track=document.createElement('button');
  track.className='mh-tracking';
  track.hidden=true;
  track.dataset.match='unfollow';
  hud.append(track);
  function unfollow(){following=-1;track.hidden=true}
  function trackRoute(){
    if(following<0)return;
    const {route:r,alliance}=relation(following);
    const pos=r&&caravanAt(s,r,battleTime(s));
    if(!r||!pos||s.over)return unfollow();
    centerOn(pos.x-.5,pos.y-.5,.5);
    const last=r.next>=Math.min(s.limit,alliance?.until??Infinity)-1e-7;
    const count=escortCount(s,seat,following,pos);
    const status=count?count+(count===1?' escort':' escorts'):'Unguarded';
    const label=(last?'Route ends':r.raider!==undefined?'Ambush · Retry':(r.paused?'Retry':'Caravan')+' · '+status)+' · '+Math.max(0,Math.ceil((last?Math.min(s.limit,r.until):r.next)-s.time))+'s · Stop following ×';
    if(track.textContent!==label)track.textContent=label;
    track.hidden=false;
  }
  const questButton=hud.querySelector<HTMLButtonElement>('.mh-quest-button')!;
  let lastQuest=questNotice(s),chapterHTML='';
  const roads=caravanLayer(hud,s,seat), beacons=beaconLayer(hud,s);
  const find = (selector: string) => hud.querySelector<HTMLElement>(selector)!;
  const squadOpen=find('[data-match=squads]');
  const signalOpen=find('[data-match=signal]') as HTMLButtonElement;
  const map = find('.mh-map'), dock = find('.mh-dock'), orders = find('.mh-orders');
  const layer = find('.mh-layer'), toast = find('.mh-toast');
  const top = find('.mh-top'), bottom = find('.mh-bottom');
  const boxPrompt=find('.mh-box-prompt'), safePrompt=find('.mh-select-only');
  const chooser=find('.mh-nearby');
  let nearby:ArmySet|undefined;
  function dismissNearby(){
    if(!nearby)return;
    nearby=undefined;
    chooser.hidden=true;
    chooser.replaceChildren();
    fieldShortcuts();
  }
  let boxMode: BoxMode|null=null;
  let lastCompanyTap: {id:number; at:number}|undefined;
  function clearBox(){
    if(!boxMode)return;
    boxMode=null;
    boxPrompt.hidden=true;
    fieldShortcuts();
  }
  function interruptSelection(){
    dismissNearby();
    lastCompanyTap=undefined;
    control.cancel();
    clearBox();
  }
  find('[data-match="home"]').title = 'Find my keep';
  let previousFocus: HTMLElement | null = null;

  let panel: Panel = '',exchangeOrigin:Panel='';
  let folded=false;
  let commander = false, mode: Mode = 'move', lastTick = -1, seenEnd = '', timer = 0;
  let rival:number|undefined,focusRequest=0;
  const commanding = () => commander || !!app.sel.length;
  const selection=():ArmySet=>({ids:app.sel,general:commander||leaderSelected()});
  // Keep two distinct groups per match. A recall is a local selection, never
  // a network command or a camera move. Dead and unavailable units drop out.
  let current: ArmySet|undefined, previousGroup: ArmySet|undefined;
  const sameGroup=(a:ArmySet,b:ArmySet)=>a.general===b.general&&
    a.ids.length===b.ids.length&&a.ids.every(id=>b.ids.includes(id));
  function remember(){
    const next=selection();
    if(!commanding()||current&&sameGroup(current,next))return;
    previousGroup=current;
    current={ids:next.ids.slice(),general:next.general};
  }
  function priorSelection(){
    const prior=commanding()?previousGroup:current;
    if(!prior)return;
    const eligible=new Set(selectables(s,seat).map(c=>c.id));
    const valid={ids:prior.ids.filter(id=>eligible.has(id)),general:prior.general&&canLeadArmy(s,seat)};
    if((valid.general||valid.ids.length)&&!sameGroup(valid,selection()))return valid;
  }
  function applyArmy({ids,general}:ArmySet){
    if(ids.length)select(false,ids,false,undefined,general);
    else if(general)select(true,[],false);
    else {reset();commandBar()}
  }
  const set = (key: string, value: string | number) => {
    const node = hud.querySelector(`[data-stat="${key}"]`);
    if (node && node.textContent !== String(value)) node.textContent = String(value);
  };
  function notice(message: string, duration=3400) {
    if(hero.notice(message))return;
    // An earlier command may finish after a different sheet opens. Leave
    // its title and current selection intact when the relay confirms it.
    const feedback=message==='Order accepted'||message==='Order sent…';
    if(feedback){
      if(panel||commanding()||marking||app.place||fleet.active())return;
      duration=1100;
    }
    clearTimeout(timer);
    const note=layer.querySelector<HTMLElement>('.mh-note');
    if(note){
      note.textContent=inputText(message);
      timer=window.setTimeout(()=>{note.textContent=''},duration);
      return;
    }
    toast.toggleAttribute('data-receipt',feedback);
    toast.textContent = inputText(message);
    toast.hidden = !message;
    timer = window.setTimeout(() => { toast.hidden = true; }, duration);
  }
  const hero=roomHero(hud,s,seat,send,notice);
  const fleet=matchFleet(hud,s,seat,send,notice);
  const shortcutsBar=find('.mh-fieldslots'), locate=find('[data-match=locate]');
  const locateTitle=locate.querySelector('span')!,locateDetail=locate.querySelector('small')!;
  let lastLocated:number|undefined,nextLocated:number|undefined;
  function fieldBounds(){
    const frame=map.getBoundingClientRect(),origin=frame.top;
    const strip=top.getBoundingClientRect().bottom;
    const shortcut=(signalOpen.hidden?squadOpen:signalOpen).getBoundingClientRect();
    app.onlineShortcut=shortcut.width?{left:shortcut.left-frame.left,bottom:shortcut.bottom-origin}:null;
    const start=Math.max(strip,questButton.getBoundingClientRect().bottom,shortcut.bottom);
    const edge=boxMode||!safePrompt.hidden||shortcutsBar.hidden?bottom:shortcutsBar;
    return {strip:strip-origin,start:start-origin,end:edge.getBoundingClientRect().top-origin};
  }
  function visit(c:Company){
    lastLocated=c.id;
    const {start,end}=fieldBounds();
    inspectCompany(c,start,end,clampCam);
    updateLocator();
  }
  function updateLocator(){
    if(shortcutsBar.hidden||locate.hidden)return;
    const {start,end}=fieldBounds();
    const {next,direction,count}=nextCompany(units().filter(c=>app.sel.includes(c.id)),lastLocated,start,end);
    nextLocated=next?.id;
    if(!next)return;
    const label='Find #'+next.id;
    const arrow=locate.querySelector('i')!;
    const angle=direction===undefined?'':'rotate('+direction+'deg)';
    if(arrow.style.transform!==angle)arrow.style.transform=angle;
    if(arrow.hidden!==!angle)arrow.hidden=!angle;
    const detail=count?count+' offscreen':'';
    if(locateTitle.textContent!==label)locateTitle.textContent=label;
    if(locateDetail.textContent!==detail)locateDetail.textContent=detail;
  }
  let squadSlot:number|undefined;
  const squads=matchSquads(s,seat,()=>panel==='group' ? group : app.sel,(ids,focus,slot)=>{
    unfollow();open('');select(false,ids,focus,slot);
  },notice);
  function shortcuts(e:KeyboardEvent) {
    if(document.querySelector('.mh-communications[open]'))return;
    // The gesture handler owns map contacts before the hold timer expires.
    // Don't let a shortcut retarget a ground tap that's still in flight.
    if(control.tracking()){
      if(e.key!=='Escape'&&/^(Digit[123]|Key[AGM])$/.test(e.code)){
        interruptSelection();
        e.preventDefault();
      }
      return;
    }
    if(e.defaultPrevented||s.over||!me.alive||document.hidden||hero.active()||fleet.active()||
       app.place||marking||pointers.size||(panel&&panel!=='group'))return;
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyA'&&!e.altKey&&!e.shiftKey&&!e.repeat&&!e.isComposing &&
       !(e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))){
      e.preventDefault();handle(panel==='group'?'all':'army');return;
    }
    if(commander&&e.code!=='KeyG')return;
    if(!panel&&e.code==='KeyM'&&!e.repeat&&!e.isComposing&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey){
      e.preventDefault();handle('chart');return;
    }
    if(!panel&&e.code==='KeyG'&&!e.repeat&&!e.isComposing&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey){
      e.preventDefault();handle(commander?'group':'squads');return;
    }
    if(squads.hotkey(e))e.preventDefault();
  }
  function reset() {
    dismissNearby();
    rival=undefined;focusRequest++;
    fleet.reset();
    marking='';clearPosts();
    nextLocated=lastLocated=squadSlot=undefined;
    folded=false;
    app.sel = [];
    app.selC = 0;
    commander = false;
    generalMap.select(null);generalMap.army=null;
    app.place = null;
    mode = 'move';
  }
  function commandBar() {
    const placing = app.place?.type;
    if(mode!=='move'||marking||placing||rival!==undefined||fleet.active()||s.over||!me.alive)safePrompt.hidden=true;
    remember();
    if(toast.hasAttribute('data-receipt'))toast.hidden=true;
    dock.hidden = rival!==undefined || !!marking || !!placing || commanding() || fleet.active();
    orders.hidden = !dock.hidden;
    map.classList.toggle('mh-aim', dock.hidden);
    hud.classList.toggle('mh-field-command',commanding()||rival!==undefined);
    hud.classList.remove('mh-in-contact');
    if(marking){
      orders.innerHTML=`<div class="mh-instruction">${inputText('Tap a location to signal allies')}${close}</div>
        <div class="mh-pair">${button('mark:attack','Attack')}${button('mark:defend','Defend')}</div>`;
      find('[data-match="mark:'+marking+'"]').setAttribute('aria-pressed','true');
    } else if(rival!==undefined){
      const portrait=s.kingdoms[rival].human?picture('banner_'+rival):picture('ui_war');
      orders.innerHTML=`<div class="mh-rival">
        <div class="mh-instruction">${portrait}<div><b>${escapeText(generalName(s,rival))}</b>
        <small>${stat('relation')} · ${player(rival)}</small></div>
        <span class="mh-rival-hp">${stat('rival-hp')}<i aria-hidden="true"></i></span>${close}</div>
        <div class="mh-pair">${button('focus-army','Attack with army','mh-primary')}${button('focus-leader','Attack with general')}</div>
      </div>`;
    } else if (placing) {
      orders.innerHTML = `<div class="mh-instruction"><span><b>${B[placing].name}</b> · ${inputText('Tap a lit site')}</span>${close}</div>
        <div class="mh-place"><div class="mh-cost">${costs(costOfB(s,me,placing))}</div>${button('confirm', 'Build here','mh-primary')}</div>`;
    } else if(fleet.active()){
      orders.innerHTML=fleet.bar();
    } else if (commanding()) {
      const summary=`<button type="button" data-match="fold" class="mh-command-label" aria-expanded="${!folded}" title="${folded?'Show':'Hide'} orders">`;
      orders.innerHTML = `<div class="mh-instruction">${summary}
          <b>${stat('squad')}${stat('identity')}</b>
          <span class="mh-guidance">${stat('selected')}${stat('cue')}</span>
        </button>${mode==='patrol'&&secondPost&&!secondPost.pending?button('retry','Retry','mh-shortcut'):''}${commander||secondPost?'':button('chart','Map','mh-shortcut')}${button('group','Group','mh-shortcut')}${close}</div>
        <div class="mh-dock"${folded?' hidden':''}>${action('move','Move','ui_compass')}${action('attack','Attack','ord_assault')}
        ${commander ? action('rally','Rally','ui_goal') : action('scout','Scout','ord_scout')}${action('hold','Hold','ord_hold')}${action('recall','Recall','ord_recall')}${commander?action('hero','First person','ui_army'):action('guard','Guard','ui_muster')+action('patrol','Patrol','ui_speed')}</div>`;
      find(`[data-match="${mode}"]`).setAttribute('aria-pressed','true');
    } else orders.replaceChildren();
    refresh();
  }
  function requirement(id: string) {
    if (panel === 'build') {
      const type = id as BType;
      if (!unlockedB(me,type)) return B[type].tech ? TECH[B[type].tech!].name : ERA_NAMES[B[type].era];
      return canAfford(me,costOfB(s,me,type)) ? '' : 'Need supplies';
    }
    const type = id as UType, army = armyInfo(s, me);
    if (!unlockedU(me,type)) return TECH[U[type].tech!].name;
    if (U[type].barracks && !army.done) return 'Build barracks';
    if (army.full) return 'Army full';
    if (me.pop < 5) return 'Need 5 people';
    return canAfford(me,costOfU(me,type)) ? '' : 'Need supplies';
  }
  const card = (id: string, icon: string, name: string, detail: string, price: string) =>
    button(id, `${picture(icon)}<span><b>${name}</b><small>${detail}</small><span class="mh-cost">${price}</span></span>`, 'mh-card');
  const studies = () => availableTechs(me).filter(matchStudy);
  function catalog() {
    if (panel === 'build') return SKIRMISH_BUILDINGS.map(type => card('place:' + type,
      buildingSprite(s, {type, owner:seat}), B[type].name, B[type].desc.split('.')[0], costs(costOfB(s,me,type)))).join('');
    if (panel === 'recruit') return UNIT_ORDER.map(type => card('train:' + type,
      'card_' + type, U[type].name, U[type].desc.split('.')[0], costs(costOfU(me,type)))).join('');
    return studies().map(id => card('research:' + id, 'tech_' + id, TECH[id].name, id==='feudalism'?'Enter the Feudal Age.':TECH[id].desc,
      `${picture('ico_learning','learning')}${techCost(s,id)}`)).join('') || 'All studies complete.';
  }
  // Defeat clears the war flags, but a spectator still belongs to the human team.
  const friendly = (k: State['kingdoms'][number]) => teamGame ? firstSide(s,k)===firstSide(s,me) : k.id===seat || relation(k.id).allied;
  function standings() {
    const signal = panel==='scores' && me.alive && !s.over && hasAlly();
    const side = (name:string, label:string, allied:boolean) => {
      // Keep the living rulers in seat order so changes in prestige never move their controls.
      const realms=s.kingdoms.filter(k=>friendly(k)===allied).sort((a,b)=>Number(b.alive)-Number(a.alive));
      if(!realms.length)return {link:'',rows:''};
      const link=button('side:'+name,`${label} <span>${realms.length}</span>`,'mh-side-link');
      const rows=`<div class="mh-side mh-${name}" role="group" aria-label="${label}">${realms.map(entry).join('')}</div>`;
      return {link,rows};
    };
    function entry(k: State['kingdoms'][number]) {
      const id=k.id;
      const diplo=panel==='scores'&&!s.over&&me.alive&&k.alive&&k.human&&id!==seat&&(!s.teams||friendly(k));
      const ping=signal&&k.alive;
      return `<div class="mh-entry${k.human?' mh-human':''}${diplo?' mh-envoy':''}" style="--realm-color:${k.color}">
        ${button('jump:'+id,`
          ${picture(k.human?'banner_'+id:'ui_war')}<span><b>${player(id)}${!k.human?' · AI':''}</b>
          <small>${stat('status'+id)}</small><small class="mh-signal">${stat('alert'+id)}</small></span><strong>${stat('score'+id)}</strong> ›`,'mh-realm')}
        ${ping&&diplo&&friendly(k)?`<button data-match="follow-call:${id}" class="mh-call" hidden></button>`:''}
        ${diplo||ping?`<div class="mh-pair">
          ${diplo?button('treaty:'+id,stat('deal'+id),'mh-deal'):''}
          ${ping?button('ping:'+id,friendly(k)?'Call defense':'Mark attack'):''}</div>`:''}
      </div>`;
    }
    const friends=side('friendly','Your side',true),enemies=side('enemy',teamGame?'Enemies':'Rivals',false);
    return {
      links:friends.link+enemies.link,
      rows:`<div class="mh-sides${teamGame?' mh-teams':''}">${friends.rows}${enemies.rows}</div>`
    };
  }
  let realmSide='friendly';
  let realmObserver:ResizeObserver|undefined;
  function watchStandings(){
    const scroller=find('.mh-scroll'), cue=find('.mh-cue');
    const links=layer.querySelectorAll<HTMLButtonElement>('.mh-side-link');
    const sides=find('.mh-sides');
    const update=()=>{
      const paged=s.kingdoms.length>4&&links.length===2&&innerWidth<620;
      scroller.classList.toggle('mh-paged',paged);
      for(const group of sides.querySelectorAll<HTMLElement>('.mh-side')){
        group.hidden=paged&&!group.classList.contains('mh-'+realmSide);
      }
      const limit=scroller.scrollHeight-scroller.clientHeight;
      cue.hidden=limit<=2;
      const label=scroller.scrollTop>=limit-2?'Scroll ↑':'Scroll ↓';
      if(cue.textContent!==label)cue.textContent=label;
      for(const link of links){
        link.disabled=!paged&&cue.hidden;
        if(paged)link.setAttribute('aria-pressed',String(link.dataset.match==='side:'+realmSide));
        else link.removeAttribute('aria-pressed');
      }
    };
    // A rules disclosure, an incoming call or a rotation can change either height without scrolling.
    realmObserver=new ResizeObserver(update);
    realmObserver.observe(scroller);
    realmObserver.observe(find('.mh-standings'));
    scroller.addEventListener('scroll',update,{passive:true});
    scroller.addEventListener('sidechange',update);
    update();
  }
  function contentKey(){

    if(panel==='treaty'){
      const {offer,route,alliance}=relation(target);
      return [target,s.kingdoms[target].alive,offer?.id,route?.id,alliance?.id,alliance?.ending].join('/');
    }
    if(panel==='scores')return s.kingdoms.map(k=>Number(k.alive)+':'+k.id+':'+s.war[seat][k.id]).join(',');
    if(panel==='exchange')return me.era+'/'+countOf(s,seat,'market',true)+'/'+countOf(s,seat,'market')+'/'+RES.slice(0,4).map(r=>tradeQuote(s,me,r,true).gold+'/'+tradeQuote(s,me,r,false).gold).join(',');
    if(panel==='upgrades')return improvements(s,seat,building);
    return '';
  }
  function open(next: Panel) {
    if(next)interruptSelection();
    if (!panel && next && document.activeElement instanceof HTMLElement) previousFocus = document.activeElement;
    const showRules=next===panel && !!layer.querySelector('.mh-rules:not([hidden])');
    realmObserver?.disconnect();
    realmObserver=undefined;
    if(next!=='partial')partial=undefined;
    panel = next; pageKey=contentKey();
    questButton.hidden=!!panel;
    squadOpen.hidden=!!panel||dock.hidden;
    signalOpen.hidden=true;
    shortcutsBar.hidden=true;
    top.inert = bottom.inert = !!panel;
    layer.hidden = !panel;
    layer.replaceChildren();
    toast.hidden = true;
    if (!panel) {
      previousFocus?.focus({preventScroll:true});
      previousFocus = null;
      fieldShortcuts();
      return;
    }
    let title = '', body = '', legend = '', footer = '';
    if(panel==='partial'&&partial){
      const {ids,total,order}=partial;
      title='Split the squad?';
      const verb=order==='guard'?'Guard with ':firstPost?'Patrol with ':'Select ';
      body=`<p>Only ${ids.length} of ${total} companies can reach ${order==='guard'?'this post':firstPost?'both points':'this start'}.</p>
        <p>Keep ${ids.map(id=>'#'+id).join(', ')} selected. The others keep their orders. Your saved squads stay intact.</p>
        <div class="mh-pair">${button('close','Cancel')}${button('split',verb+ids.length,'mh-primary')}</div>`;
    }else if(panel==='chart'){
      title='Field map';
      body=`<canvas aria-label="Battlefield, north at top. Use the company buttons to jump." style="--chart-aspect:${s.w/s.h};aspect-ratio:var(--chart-aspect)"></canvas>
        <div class="mh-guide">
          <b>${inputText('Tap the map to look around')}</b>
          <div class="mh-map-key">
            <span>Selected</span><span>Yours</span><span>Allies</span><span>Foes in sight</span>
          </div>
          <div class="mh-chart-list"></div>
          ${button('home','Find my keep','mh-shortcut')}
          <small>North up · Orders stay active</small>
        </div>`;
    }else if(panel==='group'){
      title='Group & squads';
      body=`<div class="mh-company-tools">
        <div class="mh-pair">${button('all','All')}${button('none','Clear')}${button('with-general','General')}${button('lead',stat('lead'),'mh-primary')}</div>
        <div class="mh-box-tools" role="group" aria-label="Select a box on the map">
          <b>Drag on map</b><small>${stat('box-count')}</small>
          <div>${button('box:replace','Replace')}${button('box:add','Add')}${button('box:remove','Remove')}</div>
          <div>${button('select-only','Select only')}${button('previous','Previous')}</div>
        </div>
        <div class="mh-pair mh-tactics">
          ${button('lead:guard','Guard a post')}${button('lead:patrol','Patrol two points')}
          <button data-match="tactic-help" type="button" aria-label="Guard and Patrol tips" aria-expanded="false">?</button>
        </div>
        <div class="mh-tips" hidden>
          <p><b>Guard</b> keeps archers in place. Spearmen with ${FORMATION.braceMin}+ cohesion brace after ${FORMATION.brace} seconds on dry ground.</p>
          <p><b>Patrol</b> covers two points. Troops fight nearby enemies and bandit camps, then resume their route. Foes can lure them away. Guard gates and bridges instead.</p>
          <p><b>Snow</b> slows marches most in the hills. Check each company’s pace in the roster.</p>
        </div>
        ${squads.sheet()}</div>
        <div class="mh-company-list"><div class="mh-roster"></div>
        ${button('recruit','Recruit companies','mh-primary')}</div>`;
    }else if(panel==='quests'){
      title='Quests';chapterHTML=questPanel(s,seat,player);
      body=s.beaconControl?beaconBrief(s)+'<div class="mh-quest-live">'+chapterHTML+'</div>':chapterHTML;
    }else if(panel==='fleet'){
      title='Fleet';body=fleet.sheet();
    }else if(panel==='ledger'){
      title='Economy';
      body=`<div class="mh-balances"><b>Resource</b><b>In store</b><b>Per min</b>
        ${RES.map(r=>`<span>${picture('ico_'+r)}${r}</span>${stat('amount'+r)}${stat('rate'+r)}`).join('')}</div>
        <div class="mh-receipt">${stat('work')}<br>${stat('loyalty')}<br>${stat('advice')}</div>
        <p>Rates exclude trades and aid. Below 25 loyalty, rioters can burn buildings.</p>
        <div class="mh-pair">${button('exchange','Market exchange')}${button('scores','Alliances & trade','mh-primary')}</div>`;
    }else if(panel==='treaty'){
      title='Diplomacy';
      body=negotiation(s,seat,target,player(target));
    }else if(panel==='exchange'){
      title='Market exchange';
      body=exchange(s,seat);
    }else if(panel==='upgrades'){
      title='Improvements';
      body=improvements(s,seat,building);
    }else if (panel === 'menu') {
      title = 'Private match';
      body = `<p>${goal}</p><p>${inputText('Drag to pan. Pinch or scroll to zoom. Tap Army or General to give orders. Your banner finds your keep. Tap resources to check income and loyalty.')}</p>
        <p><b>Selection</b> · Hold still, then drag around your troops, or use Shift and drag with a mouse. Double-tap a company to select its kind in view. In Squads or Group, use a box to replace, add or remove troops. Select only blocks map orders until you tap Done. Previous restores your last group.</p>
        <p><b>Army</b> selects troops and your general. Use Group to leave the general behind. <b>Squads (G)</b> saves companies only. Tap the squad name above its orders to hide or show the controls.</p>
        <p>${inputText('Tap an enemy general to inspect them. With troops selected, tap the enemy to pursue. Losing sight ends the pursuit.')}</p>
        <p><b>Field map (M)</b> lets you jump to any listed company or location. The clock keeps running.</p>
        ${button('close', 'Return to battle','mh-primary')}
        ${me.alive?button('chart','Open field map'):''}
        ${view.failed?'':button('view',app.settings.three?'Switch to 2D for performance':'Switch to 3D')}
        ${button('exit', me.alive ? 'Surrender or leave' : 'Leave match','mh-danger')}`;
    } else if (panel === 'forfeit') {
      title = 'Leave the match?';
      body = `<p>${seat === 0 ? 'You host this match. Leaving closes it for everyone.' : 'Leaving is permanent.'}
        ${me.alive ? 'Surrender to concede your keep.' : ''}</p>
        ${button('close',me.alive ? 'Keep playing' : 'Keep watching','mh-primary')}${me.alive ? button('surrender','Surrender','mh-danger') : ''}${button('leave','Leave for title','mh-danger')}`;
    } else if (panel === 'scores' || panel === 'result') {
      const win = s.over && (teamGame?friendly(s.kingdoms[s.over.winner]):s.over.winner===seat);
      title = panel==='scores' ? 'Realms & trade' : !s.over ? 'Keep fallen' : win ? teamGame?'Team victory':'Victory' : teamGame?'Team defeat':'Defeat';
      const result = s.over ? `${escapeText(s.over.why)}` : 'Your keep has fallen. The other realms are still fighting.';
      const {links,rows}=standings();
      legend=`<div class="mh-legend">${links}${button('side:more','Scroll ↓','mh-cue')}
        <small>${inputText('Tap a realm to find its keep.')}</small>
        <button class="mh-how" data-match="prestige" aria-expanded="${showRules}" aria-controls="mh-prestige">Prestige ?</button></div>`;
      body = `<div class="mh-standings${s.kingdoms.length>4?' mh-many':''}">
        <div class="mh-jump-tip">${inputText('Tap a realm name to find its keep.')}</div>
        <div class="mh-rules" id="mh-prestige" ${showRules?'':'hidden'}><span class="mh-compact-goal">${goal} </span>Population +1 each · Finished building +2 · Study +8 · Kill +5 · Raze +3 · Keep capture +90.
          ${teamGame?'Add scores for surviving teammates.':'Each surviving ruler competes individually.'} A seeded draw breaks ties at the deadline.</div>
        <div class="mh-overview">
          ${panel==='result'?picture(win?'screen_victory':'screen_defeat'):''}
          <div><p>${panel==='result'?result:goal}</p>
            ${teamGame?`<div class="mh-totals"><span>Surviving realms · </span>${stat('teams')}</div>`:''}</div>
          ${panel==='scores'&&me.alive&&!s.over?`<div class="mh-pair mh-economy">${button('exchange',picture('market')+'Market exchange')}${hasAlly()?button('mark:defend','Signal map'):button('home','Find my keep')}</div>`:''}
        </div>${panel==='result'&&s.over?historyPanel(s):''}${rows}</div>`;
      if(panel==='result')footer=s.over?
        '<div class="room-again">'+button('leave','Return to title')+'<button class="mh-primary" data-room="rematch">Rematch</button></div>':
        button('exit','Return to title','mh-primary');
    } else {
      title = panel === 'build' ? 'Build' : panel === 'recruit' ? 'Recruit' : 'Study';
      body = `<div class="mh-sub">${stat('summary')}</div><div class="mh-list">${catalog()}</div>`;
    }
    layer.innerHTML = `<section role="dialog" aria-modal="true" aria-label="${title}" class="mh-sheet mh-${panel}">
      <div class="mh-heading"><b>${title}${panel==='scores'&&teamGame?'<small class="mh-compact-total" data-stat="compact-teams"></small>':''}</b><div class="mh-note" role="status"></div>${panel==='quests'?button('quest-task','','mh-shortcut'):''}${panel==='group'?button('close','Cancel','mh-close mh-cancel'):close}</div>${legend}<div class="mh-scroll">${body}</div>${footer}</section>`;
    if(panel==='result')bindHistory(layer,s);
    if(panel==='chart'){
      const canvas=find('.mh-chart canvas');
      canvas.onclick=e=>{
        const r=canvas.getBoundingClientRect();
        const x=(e.clientX-r.left)/r.width*s.w,y=(e.clientY-r.top)/r.height*s.h;
        open('');centerOn(x-.5,y-.5,.46);updateLocator();
      };
    }
    if(panel==='forfeit'){
      // A repeat tap on the menu opener must never end a live match.
      for(const b of layer.querySelectorAll<HTMLButtonElement>('.mh-danger')){
        b.disabled=true;
        window.setTimeout(()=>{b.disabled=false},420);
      }
    }
    refresh();
    if(panel==='result'||panel==='scores')watchStandings();
    find('.mh-heading .mh-close').focus({preventScroll:true});
  }
  // Update counters and costs in place so a tick never replaces a pressed button.
  let previousTechs = '';
  function fieldShortcuts() {
    const hide=!!(nearby||boxMode||!safePrompt.hidden||rival!==undefined||panel||marking||app.place||fleet.active()||commander||s.over||!me.alive||following>=0);
    let show=false;
    if(!hide){
      show=squads.field(shortcutsBar,squadSlot);
      const members=app.sel.length?units().filter(c=>app.sel.includes(c.id)):[];
      if(locate.hidden!==!members.length)locate.hidden=!members.length;
      if(members.length){
        if(!locate.title)locate.title='Cycle through the selected companies without changing orders';
        show=true;
      }
    }
    if(shortcutsBar.hidden===show)shortcutsBar.hidden=!show;
    updateLocator();
  }
  const orderNames={hold:'Holding',scout:'Scouting',raid:'Raiding',assault:'Assault',recall:'Returning',
    move:'Moving',amove:'Advancing',attack:'Attacking',patrol:'Patrolling',guard:'Guarding'};
  function assignment(c:Company,status=duty(s,c)){
    if(status)return status;
    if(braced(s,c))return 'Braced';
    return c.stance===1&&c.braceAt!==undefined?'Bracing':orderNames[c.order.kind];
  }
  function refresh() {
    lastTick = s.tick;
    if(pageKey!==contentKey()){
      const position=find('.mh-scroll').scrollTop;
      open(panel);
      find('.mh-scroll').scrollTop=position;
      return;
    }
    if(panel==='chart'){
      const list=find('.mh-chart-list');
      const companies=units().filter(c=>!app.sel.length||app.sel.includes(c.id));
      drawChart(find('.mh-chart canvas') as HTMLCanvasElement,s,seat,app.sel);
      for(const row of list.querySelectorAll<HTMLButtonElement>('button')){
        if(!companies.some(c=>'view-unit:'+c.id===row.dataset.match))row.remove();
      }
      for(const c of companies){
        const id='view-unit:'+c.id;
        const row=list.querySelector<HTMLButtonElement>('[data-match="'+id+'"]');
        const caption='#'+c.id+' '+U[c.type].name+' · '+Math.ceil(c.hp)+' HP · '+assignment(c);
        if(!row)list.insertAdjacentHTML('beforeend',button(id,caption));
        else if(row.textContent!==caption)row.textContent=caption;
      }
    }
    if(panel==='group'){
      // Keep each live button and squad editor mounted while troops arrive or leave.
      const ready=units(), roster=find('.mh-roster');
      for(const node of roster.querySelectorAll<HTMLButtonElement>('[data-match]')){
        const id=Number(node.dataset.match!.split(':')[1]);
        if(!ready.some(c=>c.id===id)){node.remove();group.delete(id)}
      }
      let count=0;
      for(const c of ready){
        const id='unit:'+c.id;
        let ctrl=roster.querySelector<HTMLButtonElement>('[data-match="'+id+'"]');
        if(!ctrl){
          roster.insertAdjacentHTML('beforeend',button(id,
            picture('card_'+c.type)+`<span>${U[c.type].name} · #${c.id}<small>${stat('unit'+c.id)}</small><i></i></span>${stat('tick'+c.id)}`));
          ctrl=roster.lastElementChild as HTMLButtonElement;
        }
        ctrl.style.setProperty('--hp',Math.min(100,c.hp*100/c.maxHp)+'%');
        const status=duty(s,c);
        if(status)group.delete(c.id);
        const chosen=group.has(c.id);
        if(chosen)count++;
        ctrl.disabled=!!status;
        ctrl.setAttribute('aria-pressed',String(chosen));
        set('tick'+c.id,chosen?'✓':'');
        const cohesion=c.type==='militia'&&!status?' · '+Math.floor(c.cohesion??100)+' cohesion':'';
        const depth=status?0:snowDepth(s,c.x,c.y);
        const snow=depth>.03?(depth>.74?' · Deep hill snow · ':' · Snow · ')+Math.round(marchFactor(s,c)*100)+'% pace':'';
        set('unit'+c.id,Math.ceil(c.hp)+' HP · '+assignment(c,status)+cohesion+snow+' · '+Math.floor(c.x)+', '+Math.floor(c.y));
      }
      const leader=find('[data-match=with-general]') as HTMLButtonElement;
      leader.disabled=!canLeadArmy(s,seat);
      if(leader.disabled)groupLeader=false;
      leader.setAttribute('aria-pressed',String(groupLeader));
      leader.title=leader.disabled?'General unavailable':groupLeader?'Remove general from group':'Add general to group';
      const fieldCount=ready.filter(c=>app.sel.includes(c.id)&&!duty(s,c)).length+
        Number((commander||leaderSelected())&&!leader.disabled);
      set('box-count',fieldCount?fieldCount+' selected on field':'No field selection');
      (find('[data-match="box:remove"]') as HTMLButtonElement).disabled=!fieldCount;
      (find('[data-match="previous"]') as HTMLButtonElement).disabled=!priorSelection();
      find('[data-match="select-only"]').setAttribute('aria-pressed',String(!safePrompt.hidden));
      squads.refresh(layer);
      set('lead','Select '+(count+Number(groupLeader)));
      for(const b of layer.querySelectorAll<HTMLButtonElement>('[data-match^="lead"]'))
        b.disabled=!count&&(!groupLeader||b.dataset.match!=='lead');
    }
    const newQuest=questNotice(s);
    if(lastQuest!==newQuest){
      lastQuest=newQuest;
      if(newQuest&&!panel)notice(newQuest,5100);
    }
    set('quest',s.beaconControl?beaconClock(s):questLine(s,seat));
    if(panel==='quests'){
      const shortcut=find('[data-match="quest-task"]');
      const label=questShortcut(s,units().length>0);
      if(shortcut.textContent!==label)shortcut.textContent=label;
      shortcut.hidden=!label;
      // Keep beacon targets mounted while the quest countdown changes,
      // including when a finger is down across a simulation tick.
      if(s.beaconControl){
        const clock=find('.mq-goal b'),title='Dominion · '+beaconClock(s);
        if(clock.textContent!==title)clock.textContent=title;
        s.beaconControl.posts.forEach((p,i)=>{
          const button=find('[data-match="beacon:'+i+'"]');
          const label=String.fromCharCode(65+i)+' · '+(p.owner<0?p.owner===-2?'Contested':'Open':s.kingdoms[p.owner].name);
          if(button.textContent!==label)button.textContent=label;
        });
      }
      const markup=questPanel(s,seat,player);
      if(markup!==chapterHTML){
        const scroll=find('.mh-scroll'),pos=scroll.scrollTop;
        (s.beaconControl?find('.mh-quest-live'):scroll).innerHTML=chapterHTML=markup;scroll.scrollTop=pos;
      }
    }
    if(panel==='exchange')updatePrices(s,seat,layer,set);
    if(panel==='fleet')fleet.refresh(layer);
    if(panel==='treaty')updateTreaty(s,seat,target,layer,set);
    if(me.alive&&!s.over){
      let waiting=false;
      for(const k of peers){
        const {receipt,offer,allied}=relation(k.id);
        const incoming=offer&&offer.from!==seat;
        if(incoming)waiting=true;
        if(receipt&&receipt!==receipts.get(k.id)){
          receipts.set(k.id,receipt);
          if(panel!=='treaty'||target!==k.id)notice(incoming?`${names?.[k.id]||k.name} sent an offer. ${panel==='scores'?'Choose Review offer.':'Open Realms.'}`:receipt,5000);
        }
        const ping=s.signals?.[k.id];
        if(allied&&ping?.recipients.includes(seat)&&signals.get(k.id)!==ping.tick&&s.tick-ping.tick<50){
          signals.set(k.id,ping.tick);
          const where=s.kingdoms.find(o=>o.hx===ping.x&&o.hy===ping.y);
          notice(`${names?.[k.id]||k.name} · ${ping.call==='attack'?'Attack':'Defend'} ${where?.name??'here'} (${ping.x}, ${ping.y}) · View in Realms`,5500);
          orderMark(ping.x+.5,ping.y+.5,ping.call==='attack'?'atk':'guard');
        }
      }
      hud.classList.toggle('mh-incoming',waiting);
    }
    const keep = getB(s,me.keepId);
    set('keep', me.alive && keep ? `Keep · ${Math.ceil(keep.hp/keep.maxHp*100)}%` : 'Spectating');
    set('time',fmtTime(Math.max(0, Math.ceil(s.limit-s.time))));
    for (const r of RES) set(r, Math.floor(me.res[r]));
    set('pop',`${me.pop}/${me.rates.popCap}`);
    const rates=me.rates;
    const trouble=me.starving?'Starvation':me.loyalty<25?'Revolt':me.loyalty<35?'Low loyalty':
      rates.net.food<0 && me.res.food < -rates.net.food*60?'Low food':'';
    const advice=me.starving||trouble==='Low food'?'Build a farm or ask an ally for food.':
      trouble?'Feed your people and build a monastery.':rates.need>me.pop?'More workers needed. Leave space for new settlers.':
      me.pop>=rates.popCap?'Build a cottage to welcome more settlers.':'Your people have room to grow.';
    if(me.alive && trouble!==lastWarning){
      lastWarning=trouble;
      top.classList.toggle('mh-warning',!!trouble);
      if(trouble)notice(trouble+'. '+advice,5500);
    }
    if(panel==='ledger'){
      for(const r of RES){
        const cap=r==='food'?rates.foodCap:r==='gold'?null:storeCap(s,me);
        const rate=Math.round(rates.net[r]*60);
        set('amount'+r,Math.floor(me.res[r])+(cap?' / '+cap:''));
        set('rate'+r,(rate>0?'+':'')+rate);
      }
      set('work',me.pop+' people · '+rates.popCap+' beds · '+rates.need+' jobs');
      set('loyalty','Loyalty '+Math.floor(me.loyalty)+' · Trending toward '+Math.round(rates.loyTarget));
      set('advice',(trouble?trouble+'. ':'')+advice);
    }
    const trainee = me.training[0];
    dock.style.setProperty('--mh-training', trainee ? 100*(1-trainee.t/U[trainee.type].time)+'%' : '0%');
    dock.style.setProperty('--mh-study', me.researching ? 100*me.rprog/techCost(s,me.researching)+'%' : '0%');
    fieldShortcuts();
    const fieldCall=safePrompt.hidden&&!boxMode&&commanding()&&!marking&&!panel&&me.alive&&!s.over&&hasAlly();
    if(signalOpen.hidden===fieldCall)signalOpen.hidden=!fieldCall;
    if(fieldCall){
      const left=remaining();
      signalOpen.disabled=!!left;
      set('call',left?'Signal '+left+'s':'Signal');
    }
    if(rival!==undefined){
      const opponent=visibleLeader(s,seat,rival);
      if(!opponent){
        reset();commandBar();notice('General no longer in sight.');return;
      }
      const hostile=!!s.war[seat][rival];
      set('relation',hostile?'Enemy general':'At peace');
      set('rival-hp',Math.ceil(opponent.hp)+' HP');
      find('.mh-rival-hp i').style.setProperty('--health',Math.ceil(100*opponent.hp/opponent.maxHp)+'%');
      find('.mh-rival .mh-pair').hidden=!hostile;
      (find('[data-match=focus-leader]') as HTMLButtonElement).disabled=!canLeadArmy(s,seat);
      (find('[data-match=focus-army]') as HTMLButtonElement).disabled=!units().some(c=>!duty(s,c));
    }
    if(!safePrompt.hidden&&!commanding())set('safe-count','Tap your troops');
    if (commanding()) {
      const g = general(), selected = selectables(s,seat).filter(c => app.sel.includes(c.id));
      if(selected.length!==app.sel.length){
        app.sel=selected.map(c=>c.id);
        app.selC=app.sel[0]??0;
      }
      if(leaderSelected()&&!canLeadArmy(s,seat))generalMap.army=null;
      if(leaderSelected()&&!selected.length){
        select(true,[],false);
        return;
      }
      if (commander ? !g || g.hp <= 0 : !selected.length) {
        reset(); commandBar(); notice('No units left in this selection.'); return;
      }
      const available=selected.filter(c=>!duty(s,c));
      const ready=available.length;
      if(!safePrompt.hidden)set('safe-count',String(ready+Number(commander||leaderSelected()))+' selected');
      const name=squads.label(available.map(c=>c.id),squadSlot);
      const mix=new Map<UType,number>();
      if(ready>1)for(const c of available)mix.set(c.type,(mix.get(c.type)??0)+1);
      const types=Array.from(mix,([type,count])=>count+'\u00a0'+U[type].name);
      set('squad',[leaderSelected()?'General':name,...types].filter(Boolean).join(' · '));
      const blocked=!commander&&!ready;
      for(const b of orders.querySelectorAll<HTMLButtonElement>('.mh-dock button, [data-match="retry"]')){
        if(b.disabled!==blocked)b.disabled=blocked;
      }
      const single=ready===1 ? available[0] : undefined;
      set('identity',commander ? 'General · '+fieldLabel(g!) : single ? `${U[single.type].name}\u00a0#${single.id}` : '');
      const bracing=available.filter(c=>braced(s,c)).length;
      const who = commander ? Math.ceil(g!.hp)+' HP'
        : leaderSelected() ? (ready+1)+' ready'+(ready!==selected.length?' · '+(selected.length-ready)+' busy':'')
        : ready!==selected.length ? ready+' ready · '+(selected.length-ready)+' busy'
        : bracing ? (single ? Math.ceil(single.hp)+' HP · Braced' : bracing+'/'+ready+' braced')
        : single ? Math.ceil(single.hp)+' HP' : ready+' ready';
      const cue=blocked?'Check Group':mode==='move'?'Tap to move':mode==='attack'?'Tap to attack'
        :mode==='guard'?'Tap to guard':mode==='scout'?'Tap to scout'
        :secondPost?.pending?'Sending patrol…':firstPost?'Tap patrol end':'Tap patrol start';
      // The host, rather than the outgoing tap, determines the current
      // target. Suppress live health immediately when the target leaves sight.
      const target=g?.field?.target;
      const focusId=commander&&target?.type==='general'?target.id:
        available.find(c=>c.order.tt==='general'&&c.order.kind==='attack')?.order.id;
      const focused=focusId!==undefined&&s.war[seat][focusId]&&(mode==='move'||mode==='attack')&&visibleLeader(s,seat,focusId);
      set('selected',who);
      hud.classList.toggle('mh-in-contact',!!focused);
      set('cue',focused?'Target '+Math.ceil(focused.hp)+' HP':inputText(cue));
    }
    if (panel === 'scores' || panel === 'result') {
      if(teamGame){
        const score=(s.teams?'Lions ':'Humans ')+teamPrestige(s,true)+' pts · '+(s.teams?'Stags ':'AI ')+teamPrestige(s,false)+' pts';
        set('teams',score);set('compact-teams',score);
      }
      for(const b of layer.querySelectorAll<HTMLButtonElement>('.mh-call')){
        const sig=received(Number(b.dataset.match!.split(':')[1]));
        b.hidden=!sig;
        if(sig){
          const label='View '+sig.call+' signal · '+sig.x+', '+sig.y;
          if(b.textContent!==label)b.textContent=label;
        }
      }
      for(const b of layer.querySelectorAll<HTMLButtonElement>('[data-match^="ping:"],[data-match^="mark:"]')){
        const [type,id]=b.dataset.match!.split(':');
        const label=type==='mark'?'Signal map':s.war[seat][Number(id)]?'Mark attack':'Call defense';
        const time=remaining();
        b.disabled=!!time;
        const value=label+(time?' · '+time+'s':'');
        if(b.textContent!==value)b.textContent=value;
      }
      for (const k of s.kingdoms) {
        const {offer,allied,route,alliance}=relation(k.id);
        set('deal'+k.id,offer?(offer.from===seat?'Offer sent':'Review offer'):route?'Trade route':allied?'Trade & aid':'Negotiate alliance');
        set('score'+k.id,prestige(s,k));
        const sender = peers.find(p=>{
          const sig=s.signals?.[p.id];
          return sig && s.tick-sig.tick<75 && sig.x===k.hx && sig.y===k.hy &&
            sig.recipients.includes(seat) && relation(p.id).allied;
        });
        set('alert'+k.id,sender && !s.over ? (names?.[sender.id] || sender.name)+' calls for '+(s.signals![sender.id].call==='attack'?'an attack':'defense') : '');
        const won = s.over && (teamGame ? firstSide(s,s.kingdoms[s.over.winner]) === firstSide(s,k) : s.over.winner === k.id);
        const status = won ? teamGame?'Winning team':'Winner' : !k.alive ? 'Defeated' : ERA_NAMES[k.era];
        const side=k.id===seat?'You · ':!k.alive?''
          :teamGame?(friendly(k)?'Ally · ':'Enemy · ')
          :!me.alive||s.over?'Rival · '
          :alliance?(alliance.ending?'War in ':'Ally for ')+fmtTime(Math.max(0,Math.ceil(alliance.until-s.time)))+' · '
          :s.war[seat][k.id]?'At war · ':'Truce · ';
        set('status'+k.id,side+(k.human?k.name+' · ':'')+status);
      }
    } else if (panel === 'study') {
      const id = me.researching, key = me.techs.join(',');
      if (previousTechs !== key) { find('.mh-list').innerHTML = catalog(); previousTechs = key; }
      set('summary',id ? `${TECH[id].name} · ${Math.floor(me.rprog)}/${techCost(s,id)}. Switching resets progress.`
        : `${ERA_NAMES[me.era]} · Choose a study`);
      for (const el of layer.querySelectorAll<HTMLButtonElement>('.mh-card')) el.disabled = el.dataset.match === 'research:' + id;
    } else if (panel === 'build' || panel === 'recruit') {
      const a = armyInfo(s, me), training = me.training[0];
      set('summary',panel === 'build' ? `${ERA_NAMES[me.era]} · ${me.pop} people · ${me.rates.need} jobs`
        : `${a.raised+a.training}/${a.cap} companies · ${training ? U[training.type].name + ' in ' + Math.ceil(trainingSeconds(me)) + 's' : a.full ? a.fix : '2 people per company'}`);
      for (const el of layer.querySelectorAll<HTMLButtonElement>('.mh-card')) {
        const id = el.dataset.match!.split(':')[1], why = requirement(id);
        if (el.dataset.why === why) continue;
        el.dataset.why = why;
        el.disabled = !!why;
        const cost = panel === 'build' ? costOfB(s,me,id as BType) : costOfU(me,id as UType);
        el.querySelector('.mh-cost')!.innerHTML = why && why !== 'Need supplies' ? why : costs(cost);
      }
    }
  }
  function chooseSite(type: BType) {
    reset();
    const site = bestSite(s,placeTiles(s,type).list);
    if (!site) { notice('No free sites in your lands.'); return; }
    app.place = {type,x:site.x,y:site.y};
    open('');
    centerOn(site.x,site.y,.48);
    commandBar();
  }
  function select(lead: boolean, ids: number[], focus: boolean, slot?:number, includeLeader=false) {
    const unit = lead ? general() : units().find(c => c.id === ids[0]);
    if (!unit || unit.hp <= 0) { notice(lead ? 'The general is recovering.' : 'Recruit your first company.'); return; }
    reset();
    commander = lead;
    if (lead) generalMap.select(s);
    else if(includeLeader&&canLeadArmy(s,seat))generalMap.army=s;
    squadSlot=slot;
    app.sel = ids;
    app.selC = ids[0] ?? 0;
    commandBar();
    if (!focus) return;
    if (lead || (ids.length<2&&!leaderSelected())) {centerOn(unit.x-.5,unit.y-.5,.46);updateLocator();return}
    const roster=new Map(units().map(c=>[c.id,c]));
    const members=ids.map(id=>roster.get(id)).filter(c=>c!==undefined);
    const {start,end}=fieldBounds();
    const leader=general();
    frameCompanies(leaderSelected()&&leader?[...members,leader]:members,start,end,clampCam);
    updateLocator();
  }
  // Resolve against the latest visible position on the host. Only mark the
  // confirmed target if the player hasn't switched tools or issued a new order.
  function focusEnemy(enemy:number){
    if(!visibleLeader(s,seat,enemy))return notice('General no longer in sight.');
    if(!s.war[seat][enemy])return notice('At peace with this general.');
    const ids=units().filter(c=>app.sel.includes(c.id)&&!duty(s,c)).map(c=>c.id);
    if(!commander&&!ids.length)return notice('No companies ready. Check Group for their status.');
    const request=++focusRequest;
    send({kind:'focus',enemy,ids,withGeneral:commander||leaderSelected()},accepted=>{
      if(!accepted||request!==focusRequest)return;
      const g=visibleLeader(s,seat,enemy);
      if(g&&s.war[seat][enemy])orderMark(g.x,g.y,'atk');
    });
  }
  function issue(order: Mode | 'recall' | 'hold', x = 0, y = 0, retry?:number[]) {
    focusRequest++;
    if (commander) {
      if (order === 'scout'||order==='guard'||order==='patrol') return;
      send({kind:'general',mode:order,x,y});
    } else {
      const ready = units().filter(c => app.sel.includes(c.id) && !duty(s,c)).map(c => c.id);
      if(retry?.some(id=>!ready.includes(id)))return notice('Patrol changed. Tap a new endpoint for ready companies.');
      const ids=retry??ready;
      const party=leaderSelected()?{withGeneral:true as const}:{};
      if (!ids.length) { notice('No companies ready. Check Group for their status.'); return; }
      if(order==='guard'||order==='patrol'){
        if(secondPost?.pending)return notice('Waiting for patrol confirmation.');
        if(!walkable(s,x,y))return notice('Choose land or a ford.');
        const {reachable,startLost}=postParty(s,seat,ids,{x,y},firstPost);
        if(startLost){
          clearPosts();commandBar();return notice('The start is out of reach. Pick a new patrol start.');
        }
        if(!reachable.length)return notice('No selected company can reach that point.');
        if(reachable.length!==ids.length){
          if(retry)return notice('Route changed. Choose a new point.');
          partial={order,x,y,ids:reachable,total:ids.length};
          open('partial');return;
        }
        if(order==='guard'){
          // A delayed reply must not mark an old destination after switching
          // tools, recalling a different squad or sending a newer order.
          const pending=guardPost={x,y};
          send({kind:'troops',ids,...party,mode:order,x,y},accepted=>{
            if(guardPost!==pending)return;
            guardPost=undefined;
            if(accepted&&mode==='guard')orderMark(x+.5,y+.5,'guard');
          });
          return;
        }
        if(!firstPost){
          firstPost={x,y};orderMark(x+.5,y+.5,'guard');refresh();return;
        }
        const post=firstPost;
        if(x===post.x&&y===post.y)return notice('Choose a different end point.');
        const end=secondPost={x,y,ids,pending:true};
        commandBar();
        send({kind:'troops',ids,...party,mode:order,x:post.x,y:post.y,px:x,py:y},accepted=>{
          if(mode!=='patrol'||firstPost!==post||secondPost!==end)return;
          if(accepted){clearPosts();mode='move';orderMark(x+.5,y+.5,'move')}
          else secondPost.pending=false;
          commandBar();
        });
        return;
      }else send({kind:'troops',ids,...party,mode:order,x,y});
    }
    if (order === 'recall' || order === 'hold') { reset(); commandBar(); }
    else orderMark(x+.5,y+.5,order === 'attack' ? 'atk' : 'move');
  }
  function back() {
    if(boxMode||control.tracking()){interruptSelection();return}
    if(nearby){interruptSelection();return}
    if(mini.back()||hero.back())return;
    if(!panel&&!safePrompt.hidden){safePrompt.hidden=true;commandBar();return}
    if(following>=0)return unfollow();
    if(!panel&&marking){marking='';commandBar();return}
    if(!panel&&mode==='patrol'&&firstPost){clearPosts();commandBar();notice('Patrol start cleared.');return}
    if(panel==='exchange')open(exchangeOrigin);
    else if(panel==='treaty')open('scores');
    else if (panel) open('');
    else if (rival!==undefined || commanding() || fleet.active() || app.place) { reset(); commandBar(); }
    else open(s.over ? 'result' : 'menu');
  }
  const originalView=app.settings.three;
  let manualView=new URLSearchParams(location.search).get('view')==='3d';
  function switchView() {
    const [x,y]=centre();
    app.settings.three=!app.settings.three;
    if(!app.settings.three)app.cam.z=Math.min(1.5,app.cam.z);
    void prepare3D();
    centerOn(x-.5,y-.5,.5);
  }
  function handle(action: string) {
    const [id,arg] = action.split(':');
    if(id==='nearby'&&nearby){
      const group=nearby;
      interruptSelection();
      // Recheck after the tap. A unit may have died or boarded in the meantime.
      const ids=selectables(s,seat).filter(c=>group.ids.includes(c.id)&&(arg==='all'||arg===String(c.id))).map(c=>c.id);
      const leader=(arg==='all'||arg==='general')&&group.general&&canLeadArmy(s,seat);
      if(ids.length||leader)applyArmy({ids,general:leader});
      else notice('That unit is no longer available.');
      return;
    }
    if(id!=='close')interruptSelection();
    unfollow();
    if(id==='unfollow')return;
    if (id === 'close') return back();
    if(id==='beacon'){
      const post=s.beaconControl?.posts[Number(arg)];
      if(post){open('');centerOn(post.x,post.y,.5)}
      return;
    }
    if(id==='quest-task'){
      const task=questShortcut(s,units().length>0);
      if(task){
        open('');
        if(task==='Army'){
          const ready=units().filter(c=>!duty(s,c));
          if(!ready.length)return handle('recruit');
          group.clear();groupLeader=leaderSelected();
          for(const c of ready)if(app.sel.includes(c.id))group.add(c.id);
          if(!group.size)for(const c of ready.slice(0,2))group.add(c.id);
          open('group');
        }else handle(task.toLowerCase());
      }
      return;
    }
    if(id==='prestige'){
      const rules=find('.mh-rules');
      rules.hidden=!rules.hidden;
      if(!rules.hidden)find('.mh-scroll').scrollTop=0;
      find('.mh-how').setAttribute('aria-expanded',String(!rules.hidden));return;
    }
    if(id==='side'){
      const scroll=find('.mh-scroll');
      if(arg==='more'){
        scroll.scrollTop=scroll.scrollTop+scroll.clientHeight>=scroll.scrollHeight-2?0:scroll.scrollTop+scroll.clientHeight*.8;
      }else if(scroll.classList.contains('mh-paged')){
        realmSide=arg;
        scroll.scrollTop=0;
        scroll.dispatchEvent(new Event('sidechange'));
      }else{
        const first=find('.mh-'+arg+' .mh-realm');
        first.scrollIntoView({block:'start'});
        first.focus({preventScroll:true});
      }
      return;
    }
    if (id === 'quests')return open('quests');
    if (id === 'menu') return open(s.over ? 'result' : 'menu');
    if (id === 'view') {
      manualView=true;
      switchView();
      open('');
      return;
    }
    if (id === 'exit') return open('forfeit');
    if (id === 'leave') return leave();
    if (id === 'scores') return open('scores');
    if (id === 'home') { open(''); home(); return; }
    if (id === 'jump') {
      const k = s.kingdoms[Number(arg)];
      open('');
      centerOn(k.hx,k.hy,.5);
      // Finding a keep is a camera action. Keep the current tool and waypoints.
      notice(`${k.name} · ${k.alive ? 'Keep' : 'Fallen'}`);
      return;
    }
    if (s.over || !me.alive) return open('result');
    if(id==='fleet'){reset();commandBar();open('fleet');return}
    if(id==='ship'){fleet.handle(action,()=>open(''),commandBar);return}
    const cargo=(selector:string)=>(find(`[data-cargo="${selector}"]`) as HTMLSelectElement).value as Cargo;
    const part=action.split(':');
    switch (id) {
      case 'selection-done': safePrompt.hidden=true;commandBar();break;
      case 'selection-group':return handle('group');
      case 'select-only':
        safePrompt.hidden=!safePrompt.hidden;
        open('');
        clearPosts();focusRequest++;mode='move';commandBar();
        break;
      case 'previous': {
        const prior=priorSelection();
        if(prior){open('');applyArmy(prior)}
        else refresh();
        break;
      }
      case 'box-cancel':return;
      case 'box':
        if(panel==='group'&&(arg==='replace'||arg==='add'||arg==='remove')){
          open('');
          clearPosts();
          focusRequest++;
          mode='move';
          boxMode=arg;
          set('box-title',arg==='add'?'Add':arg==='remove'?'Remove':'Replace');
          boxPrompt.hidden=false;
          commandBar();
        }
        break;
      case 'treaty': target=Number(arg);open('treaty');break;
      case 'ally': send({kind:'treaty',target,action:id});break;
      case 'accept': case 'decline': case 'withdraw': case 'cancel': case 'end':
        send({kind:'treaty',target,action:id,id:Number(arg)});break;
      case 'gift': send({kind:'treaty',target,action:'gift',give:cargo('aid')});break;
      case 'trade': send({kind:'treaty',target,action:'trade',give:cargo('give'),want:cargo('want')});break;
      case 'trace': {
        const path=relation(target).route?.path;
        if(!path?.length)return notice('No open road. The caravan will try again.');
        reset();commandBar();open('');following=target;trackRoute();break;
      }
      case 'signal': case 'mark':
        if(!hasAlly())return notice('You need an ally to send signals.');
        if(!commanding())reset();
        open('');
        marking=(id==='signal'?mode:arg)==='attack'?'attack':'defend';
        commandBar();break;
      case 'follow-call': {
        const sig=received(Number(arg));
        if(!sig)return notice('Signal expired.');
        open('');centerOn(sig.x,sig.y,.5);
        orderMark(sig.x+.5,sig.y+.5,sig.call==='attack'?'atk':'guard');
        notice((sig.call==='attack'?'Attack':'Defend')+' signal · '+sig.x+', '+sig.y+(commanding()?' · Orders unchanged':''));
        break;
      }
      case 'ping': {
        const k=s.kingdoms[Number(arg)];
        send({kind:'signal',x:k.hx,y:k.hy,call:s.war[seat][k.id]?'attack':'defend'});
        break;
      }
      case 'exchange': exchangeOrigin=panel;open('exchange');break;
      case 'market': send({kind:'market',cargo:arg as Cargo,buy:part[2]==='1',gold:Number(part[3]),lot:Number(part[4])});break;
      case 'upgrade': send({kind:'upgrade',building:Number(arg),tier:Number(part[2]) as 2|3});break;
      case 'hero': hero.enter();break;
      case 'rally': send({kind:'rally'});break;
      case 'surrender': open(''); send({kind:'surrender'}); break;
      case 'ledger': case 'study': case 'build': case 'recruit': open(id); break;
      case 'place': chooseSite(arg as BType); break;
      case 'confirm':
        if (app.place) {
          const {type,x,y} = app.place;
          const why = canPlace(s,me,type,x,y);
          if (why) { notice(why); return; }
          send({kind:'build',type,x,y});
          reset(); commandBar();
        }
        break;
      case 'train': send({kind:'train',type:arg as UType}); break;
      case 'research': open(''); send({kind:'research',id:arg}); break;
      case 'split': {
        const post=partial;
        if(!post||panel!=='partial')break;
        open('');
        const {order,x,y,ids}=post;
        if(mode!==order||postParty(s,seat,ids,post,firstPost).reachable.length!==ids.length){
          notice('The group changed. Choose a new point.');break;
        }
        app.sel=ids;app.selC=ids[0];squadSlot=lastLocated=undefined;
        commandBar();issue(order,x,y,ids);
        break;
      }
      case 'tactic-help': {
        if(panel!=='group')break;
        const tips=find('.mh-tips');
        tips.hidden=!tips.hidden;
        find('[data-match=tactic-help]').setAttribute('aria-expanded',String(!tips.hidden));
        if(!tips.hidden)tips.scrollIntoView({block:'nearest',behavior:'instant'});
        break;
      }
      case 'fold': {
        const toggle=orders.querySelector<HTMLButtonElement>('[data-match=fold]');
        if(!toggle)break;
        folded=!folded;
        toggle.setAttribute('aria-expanded',String(!folded));
        toggle.title=folded?'Show orders':'Hide orders';
        find('.mh-orders .mh-dock').hidden=folded;
        updateLocator();
        break;
      }
      case 'chart': open('chart');break;
      case 'view-unit': {
        const member=units().find(c=>c.id===Number(arg));
        if(member){
          open('');visit(member);
        }
        break;
      }
      case 'slot': squads.recall(Number(arg)-1,true);break;
      case 'locate': {
        const members=units().filter(c=>app.sel.includes(c.id));
        if(!members.length)break;
        const c=members.find(c=>c.id===nextLocated)??members[0];
        visit(c);
        notice(U[c.type].name+' #'+c.id+' · '+Math.ceil(c.hp)+' HP',1500);
        break;
      }
      case 'squads':
        group.clear();groupLeader=leaderSelected();
        for(const c of units())if(!app.sel.length||app.sel.includes(c.id))group.add(c.id);
        open('group');break;
      case 'with-general':
        groupLeader=!groupLeader&&canLeadArmy(s,seat);refresh();break;
      case 'group': case 'all': case 'none':
        group.clear();
        groupLeader=id==='all'?canLeadArmy(s,seat):id==='group'&&(commander||leaderSelected());
        if(id!=='none')for(const c of units())if(id==='all'||app.sel.includes(c.id))group.add(c.id);
        if(id==='group')open('group');else refresh();
        break;
      case 'unit':
        if(group.has(+arg))group.delete(+arg);else group.add(+arg);
        refresh();break;
      case 'lead': {
        const ids=units().filter(c=>group.has(c.id)&&!duty(s,c)).map(c=>c.id);
        if(!ids.length&&groupLeader&&!arg&&canLeadArmy(s,seat)){
          open('');select(true,[],true);
        }else if(ids.length){
          open('');select(false,ids,true,squadSlot,groupLeader);
          if(arg==='guard'||arg==='patrol'){mode=arg;commandBar()}
        }
        break;
      }
      case 'focus-leader': case 'focus-army': {
        if(rival===undefined)return;
        const enemy=rival;
        if(!visibleLeader(s,seat,enemy)||!s.war[seat][enemy])return refresh();
        const lead=id==='focus-leader';
        const ids=lead?[]:units().filter(c=>!duty(s,c)).map(c=>c.id);
        if(lead?!canLeadArmy(s,seat):!ids.length)return refresh();
        // Preserve the view of the opponent instead of jumping home.
        select(lead,ids,false,undefined,!lead);
        return focusEnemy(enemy);
      }
      case 'army':
        if(!units().some(c=>!duty(s,c))&&canLeadArmy(s,seat))select(true,[],true);
        else if(!units().length&&(squads.hasSaved()||squads.hasUndo())){group.clear();groupLeader=false;open('group')}
        else select(false,selectables(s,seat).map(c => c.id),true,undefined,true);
        break;
      case 'general': select(true,[],true); break;
      case 'retry':
        if(mode==='patrol'&&secondPost&&!secondPost.pending)issue(mode,secondPost.x,secondPost.y,secondPost.ids);
        break;
      case 'guard': case 'patrol': case 'move': case 'attack': case 'scout': focusRequest++;clearPosts();mode = id; commandBar(); break;
      case 'hold': case 'recall': issue(id); break;
    }
  }
  let placed: {x:number;y:number;time:number}|undefined;
  hud.addEventListener('change',()=>{if(panel==='treaty')refresh()});
  hud.addEventListener('click', e => {
    if(placed && e.detail && e.timeStamp-placed.time<350 && Math.hypot(e.clientX-placed.x,e.clientY-placed.y)<18)return;
    const el = (e.target as Element).closest<HTMLButtonElement>('[data-match]');
    if (el) {
      handle(el.dataset.match!);
      if (el.dataset.match==='confirm' && !app.place) placed={x:e.clientX,y:e.clientY,time:e.timeStamp};
    }
    else if (e.target === layer) back();
  });
  // First tap still selects immediately. Keep the compact alternatives in
  // place while the match runs, including when the selected company is moving.
  function chooseAt(unit:Company|'general',touch?:PointerEvent){
    const lead=unit==='general';
    const pick=()=>select(lead,lead?[]:[unit.id],false);
    if(!touch)return pick();
    if(!lead)lastCompanyTap={id:unit.id,at:touch.timeStamp};
    const frame=map.getBoundingClientRect();
    const feet=canLeadArmy(s,seat)?leaderFeet(general()!):undefined;
    const anchor=lead?feet:companyAnchor(unit);
    if(!anchor)return;
    const near=([x,y]:[number,number])=>Math.hypot(x-anchor[0],y-anchor[1])<=30&&fieldHit(map,x,y,frame);
    const members=selectables(s,seat).filter(c=>c===unit||near(companyAnchor(c)));
    const leader=!!feet&&(lead||near(feet));
    pick();
    const count=members.length+Number(leader);
    if(count<2)return;
    nearby={ids:members.map(c=>c.id),general:leader};
    const item=(id:string,label:string,art:string,text:string,selected:boolean)=>
      `<button type="button" data-match="nearby:${id}" aria-label="${label}" aria-pressed="${selected}">${art}${text}</button>`;
    chooser.innerHTML=button('nearby:all','All '+count+'<br>here')+
      '<div>'+(leader?item('general','Select general','<i class="hero-medal" aria-hidden="true"></i>','Gen.',lead):'')+
      members.map(c=>item(String(c.id),'Select '+U[c.type].name+' #'+c.id,picture('card_'+c.type),'#'+c.id,c===unit)).join('')+
      '</div>'+button('close','Done');
    chooser.hidden=false;
    fieldShortcuts();
  }
  function tap(px: number, py: number, touch?: PointerEvent) {
    const previous=lastCompanyTap;
    lastCompanyTap=undefined;
    if (s.over || !me.alive || panel) return;
    // A ground tap dismisses the choices without ordering the active unit.
    // The same-type second tap is still allowed through.
    const choosing=!!nearby;
    if(choosing)dismissNearby();
    if(!choosing&&safePrompt.hidden&&!marking&&!app.place&&!fleet.active()&&(mode==='attack'||mode==='move')){
      const enemy=generalAtPointer(s,px,py,seat);
      if(enemy!==undefined){
        if(commanding())return focusEnemy(enemy);
        reset();rival=enemy;toast.hidden=true;commandBar();return;
      }
      if(rival!==undefined){reset();commandBar()}
    }
    // A second tap on the same company is a local selection, never a Move
    // broadcast. Keep the first tap immediate and leave active orders alone.
    if(!choosing&&(!safePrompt.hidden||touch&&!commanding())&&mode==='move'&&canLeadArmy(s,seat)&&hitGeneral(s,px,py,seat)){
      return chooseAt('general',touch);
    }
    if((touch||!safePrompt.hidden)&&mode==='move'){
      const frame=map.getBoundingClientRect();
      const candidates=selectables(s,seat);
      const repeat=previous&&touch&&touch.timeStamp-previous.at<480?previous.id:undefined;
      let nearest: Company|undefined, radius=commanding()&&safePrompt.hidden?12:Math.max(19,density()*.42);
      for(const c of candidates){
        const [x,y]=companyAnchor(c), distance=Math.hypot(px-x,py-y);
        const same=c.id===repeat&&distance<=Math.max(22,density()*.48);
        if((same||distance<=radius)&&fieldHit(map,x,y,frame)){
          if(same){
            const peers=candidates.filter(other=>other.type===c.type&&fieldHit(map,...companyAnchor(other),frame));
            select(false,peers.map(p=>p.id),false);
            return;
          }
          nearest=c;radius=distance;
        }
      }
      // When orders are showing, a precise tap on another friendly formation
      // changes selection. Ground taps, even nearby, still send the order.
      if(nearest&&!choosing)return chooseAt(nearest,touch);
    }
    if(choosing)return;
    if(!safePrompt.hidden){notice('Select only · Tap friendly troops or Done for orders.',1900);return}
    const [fx,fy] = marking || app.place || commanding() && mode !== 'attack' ? screenToTile(px,py) : pick(px,py);
    const x = Math.floor(fx), y = Math.floor(fy);
    if(marking){
      if(x<0||y<0||x>=s.w||y>=s.h)return notice('Choose a tile on the map.');
      if(!hasAlly()){marking='';commandBar();return notice('You have no allies.')}
      const keep=s.kingdoms.find(k=>k.hx===x&&k.hy===y);
      if(keep&&(!keep.alive||!!s.war[seat][keep.id] !== (marking==='attack')))return notice('Choose an enemy to attack or a friend to defend.');
      send({kind:'signal',x,y,call:marking});
      orderMark(x+.5,y+.5,marking==='attack'?'atk':'guard');
      marking='';commandBar();
    } else if (app.place) {
      const why = canPlace(s,me,app.place.type,x,y);
      if (why) { notice(why); return; }
      app.place.x = x;
      app.place.y = y;
      toast.hidden = true;
    } else if(fleet.active()){fleet.aim(x,y);
    } else if (commanding()) {
      if (x<0 || x>=s.w || y<0 || y>=s.h) { notice('Choose a tile on the map.'); return; }
      issue(mode,x,y);
    } else if (fleet.pick(fx,fy)){commandBar();}
    else if (hitGeneral(s,px,py,seat)) select(true,[],false);
    else {
      const dist = (p: Point) => Math.hypot(p.x-fx,p.y-fy);
      const c = selectables(s,seat).sort((a,b) => dist(a)-dist(b))[0];
      if (c && dist(c) < Math.max(.55,21/density())){
        return chooseAt(c,touch);
      }
      const b = bAtXY(s,x,y);
      if(b?.owner===seat && b.type==='harbor')return open('fleet');
      if (b?.owner===seat && (TIERS[b.type]||b.type==='market')) { building=b.id;open('upgrades');return; }
      if (b) notice(`${s.kingdoms[b.owner].name} · ${B[b.type].name} · ${Math.ceil(b.hp)}/${b.maxHp} HP`);
    }
  }
  const canBox=()=>me.alive&&!s.over&&!panel&&!marking&&!app.place&&!fleet.active()&&
    rival===undefined&&mode==='move'&&!hero.active()&&!view.pending&&!root.querySelector('dialog[open]');
  const control=bindBoxTouch(map,{
    field:()=>({s,seat}),
    enabled:canBox,
    selected:selection,
    immediate:()=>boxMode,
    consume:clearBox,
    apply:applyArmy,
    tap,
    interrupt:()=>{lastCompanyTap=undefined;dismissNearby()},
    start:unfollow,
    shiftBox:true
  });
  const pointers = new Map<number,Point>();
  const point = (e: PointerEvent | WheelEvent) => {
    const r = map.getBoundingClientRect();
    return {x:e.clientX-r.left,y:e.clientY-r.top};
  };
  let toolDown:PointerEvent|undefined;
  let drag = 0;
  map.onpointerdown = e => {
    lastCompanyTap=undefined;
    unfollow();
    if (e.isPrimary) pointers.clear();
    map.setPointerCapture(e.pointerId);
    toolDown=e;
    pointers.set(e.pointerId, point(e));
    drag = pointers.size > 1 ? Infinity : 0;
  };
  map.onpointermove = e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = point(e), dx = p.x-prev.x, dy = p.y-prev.y;
    pointers.set(e.pointerId,p);
    drag += Math.hypot(dx,dy);
    const other = [...pointers.values()].find(q => q !== p);
    if (other) {
      const dist = (v: Point) => Math.max(10,Math.hypot(v.x-other.x,v.y-other.y));
      zoom((p.x+other.x)/2,(p.y+other.y)/2,dist(p)/dist(prev),0,dx/2,dy/2);
    } else if (drag > 7) {
      if (active() && (e.altKey || e.buttons === 4)) dragAngles(dx,dy);
      else pan(-dx,-dy);
    }
    clampCam();
  };
  map.onpointerup = e => {
    if (!pointers.delete(e.pointerId) || drag > 7 || pointers.size || !isToolTap(map,toolDown,e)) return;
    const p = point(e);
    if (e.button === 2 && app.place) back();
    else tap(p.x,p.y);
  };
  map.onlostpointercapture = map.onpointercancel = e => { pointers.delete(e.pointerId); };
  map.oncontextmenu = e => e.preventDefault();
  map.onwheel = e => {
    e.preventDefault();
    if(control.tracking())return;
    const p = point(e);
    zoom(p.x,p.y,Math.exp(Math.max(-.5,Math.min(.5,-e.deltaY*(e.deltaMode ? .032 : .002)))));
    clampCam();
  };

  const mini=liveMap(root,s,seat,{
    bounds(){
      // The right-hand map can share a row with left-aligned objectives.
      // liveMap measures shortcut collisions separately from camera framing.
      const {strip,end}=fieldBounds();
      return {top:strip+6,bottom:end,w:view.width};
    },
    pan:()=>{interruptSelection();unfollow()},
    order:()=>nearby||!safePrompt.hidden||boxMode?'':fleet.active()?'Order ship':!commanding()?'':mode==='move'?(commander?'Send general':'Move selection'):
      ({guard:'Guard',patrol:'Patrol',attack:'Attack',scout:'Scout'})[mode],
    canFocus:()=>!nearby&&safePrompt.hidden&&!boxMode&&!fleet.active()&&(!commanding()||mode==='attack'||mode==='move'),
    send(kind,x,y,preferredOwner){
      if(nearby||!safePrompt.hidden||boxMode)return;
      interruptSelection();
      unfollow();
      if(kind==='army'||kind==='general')handle(kind);
      if(fleet.active()){
        if(!app.sail)app.sail='move';
        fleet.aim(x,y);commandBar();
      }else if(commanding()){
        const enemy=mode==='move'||mode==='attack'?(preferredOwner??enemyAtTile(s,seat,x,y)):undefined;
        if(enemy!==undefined)focusEnemy(enemy);
        else issue(mode,x,y);
      }
    }
  });
  function update() {
    if((nearby||boxMode||control.active()||lastCompanyTap)&&!canBox())interruptSelection();
    if(hero.update()){mini.update(false);return}
    mini.update(!panel&&!app.place&&!marking&&!hud.querySelector('dialog[open]'));
    if(fleet.update())commandBar();
    const hideQuest=!!(s.over||panel||!me.alive||!!marking||!!app.place||fleet.active());
    if(questButton.hidden!==hideQuest)questButton.hidden=hideQuest;
    const hideSquads=hideQuest||!!boxMode||!safePrompt.hidden||dock.hidden||following>=0;
    if(squadOpen.hidden!==hideSquads)squadOpen.hidden=hideSquads;
    trackRoute();roads();beacons();updatePins();
    const end = s.over ? 'over' : !me.alive ? 'fallen' : '';
    if (end !== seenEnd) {
      seenEnd = end;
      reset(); commandBar(); open('result');
      dock.innerHTML = action('scores','Standings','ui_realm') + action('menu',s.over ? 'Results' : 'Menu','ui_menu');
    }
    // Never rotate the world under a placement, a tap or a drag. A player
    // can opt back into 3D for this match, even on a software renderer.
    if (!manualView && !s.over && !panel && !pointers.size && !control.tracking() && !boxMode && !app.place &&
        active() && view.world?.overloaded && !document.hidden) {
      switchView();
      notice('Switched to 2D for smoother play. Restore 3D in Menu.',6000);
    }
    if (s.tick !== lastTick) refresh();
  }
  reset();
  app.cam.z = active() ? homeZoom() : innerWidth >= 900 ? 1.4 : 1;
  home();
  commandBar();
  window.addEventListener('keydown',shortcuts,true);
  notice(goal);
  update();
  return { update, notice, back, destroy() {
    control.destroy();
    realmObserver?.disconnect();
    window.removeEventListener('keydown',shortcuts,true);
    clearTimeout(timer); mini.destroy(); hero.destroy(); reset(); hud.remove();
    if(app.settings.three!==originalView){
      app.settings.three=originalView;
      void prepare3D();
    }
  } };
}
