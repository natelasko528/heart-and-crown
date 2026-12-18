import { duty } from './online-troops';
import './online-quests.css';
import { questPanel, questNotice, questLine, questShortcut } from './online-quests';
import { app, img, inputText } from './app';
import { escapeText } from './court';
import { generalMap } from './hero-view';
import { hitGeneral } from './general-markers';
import { battleTime } from './world/time';
import { caravanAt, escortCount, treatyView, type Cargo } from './online-treaties';
import { caravanLayer, exchange, improvements, negotiation, updatePrices, updateTreaty } from './online-council';
import { SKIRMISH_BUILDINGS, type Order } from './online-match';
import { bestSite, buildingSprite, centerOn, clampCam, orderMark, placeTiles, screenToTile } from './render';
import { B, TIERS, ERA_NAMES, RES, TECH, U, UNIT_ORDER, type BType, type Cost, type UType } from './sim/data';
import { walkable } from './sim/terrain';
import { fieldLabel } from './sim/general-orders';
import { armyInfo, matchStudy, availableTechs, countOf, bAtXY, canAfford, canPlace, companiesOf, costOfB, costOfU,
  fmtTime, getB, prestige, storeCap, teamPrestige, tradeQuote, techCost, trainingSeconds, unlockedB, unlockedU, type State } from './sim/sim';
import { project, active, centre, density, dragAngles, homeZoom, pan, pick, prepare3D, view, zoom } from './world/view';
import './online-hud.css';
import { matchSquads } from './online-squads';
import './online-squads.css';
import './online-realms.css';
import { roomHero } from './online-hero';
import { matchFleet } from './online-fleet';

type Panel = 'group' | 'quests' | 'fleet' | 'ledger' | 'treaty' | 'upgrades' | 'exchange' | '' | 'build' | 'recruit' | 'study' | 'scores' | 'menu' | 'forfeit' | 'result';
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
  const goal = s.coop ? 'Defeat all AI keeps together or win on combined prestige.' : 'Last keep or highest prestige wins. Allies still compete for one crown.';
  const relation = (id:number) => treatyView(s,seat,id);
  const peers = s.kingdoms.filter(k=>k.human&&k.id!==seat);
  const hasAlly = ()=>peers.some(k=>relation(k.id).allied);
  let target=-1, building=-1, pageKey='';
  let lastWarning='';
  let firstPost: Point|undefined;
  let secondPost: (Point & {pending:boolean; ids:number[]})|undefined;
  function clearPatrol(){firstPost=secondPost=undefined}
  let marking:''|'attack'|'defend'='';
  const remaining=()=>Math.max(0,Math.ceil((25-s.tick+(s.signals?.[seat]?.tick??-100))/5));
  const received=(id:number)=>{
    const sig=s.signals?.[id];
    if(sig&&sig.recipients.includes(seat)&&relation(id).allied&&s.tick-sig.tick<75)return sig;
  };
  const receipts=new Map<number,string>(), signals=new Map<number,number>();
  const group=new Set<number>();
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
        ${[...RES, 'pop'].map(r => `<span>${picture('ico_' + r, r)}${stat(r)}</span>`).join('')}</button>
      ${button('scores', `${picture('ui_pact')}<span><b>Realms</b><small>${stat('time')}</small></span>`)}
      ${action('menu', 'Menu', 'ui_menu')}
    </div>
    ${button('quests',picture('ui_goal')+'<span><b>Quest</b> '+stat('quest')+'</span>','mh-quest-button')}
    <button type="button" class="mh-quest-button mh-squad-open" data-match="squads" aria-keyshortcuts="G" title="Group companies (G)">
      ${picture('ui_muster')}Squads<kbd>G</kbd></button>
    <button type="button" hidden class="mh-quest-button mh-squad-open" data-match="signal" title="Send an allied signal">
      ${picture('ui_pact')}${stat('call')}</button>
    <div class="mh-bottom">
      <div class="mh-dock">${action('build','Build','ui_build')}${action('recruit','Recruit','ui_muster')}${action('study','Study','ui_learn')}${action('army','Army','ui_army')}${action('fleet','Fleet','ui_fleet')}${action('general','General','ui_goal')}${action('scores','Realms','ui_pact')}</div>
      <div class="mh-orders"></div>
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
  const roads=caravanLayer(hud,s,seat);
  const find = (selector: string) => hud.querySelector<HTMLElement>(selector)!;
  const squadOpen=find('[data-match=squads]');
  const signalOpen=find('[data-match=signal]') as HTMLButtonElement;
  const map = find('.mh-map'), dock = find('.mh-dock'), orders = find('.mh-orders');
  const layer = find('.mh-layer'), toast = find('.mh-toast');
  const top = find('.mh-top'), bottom = find('.mh-bottom');
  find('[data-match="home"]').title = 'Find my keep';
  let previousFocus: HTMLElement | null = null;

  let panel: Panel = '',exchangeOrigin:Panel='';
  let commander = false, mode: Mode = 'move', lastTick = -1, seenEnd = '', timer = 0;
  const commanding = () => commander || !!app.sel.length;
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
  let squadSlot:number|undefined;
  const squads=matchSquads(s,seat,()=>panel==='group' ? group : app.sel,(ids,focus,slot)=>{
    unfollow();open('');select(false,ids,focus,slot);
  },notice);
  function shortcuts(e:KeyboardEvent) {
    if(e.defaultPrevented||s.over||!me.alive||document.hidden||hero.active()||fleet.active()||commander||
       app.place||marking||pointers.size||(panel&&panel!=='group'))return;
    if(!panel&&e.code==='KeyG'&&!e.repeat&&!e.isComposing&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey){
      e.preventDefault();handle('squads');return;
    }
    if(squads.hotkey(e))e.preventDefault();
  }
  function reset() {
    fleet.reset();
    marking='';clearPatrol();
    squadSlot=undefined;
    app.sel = [];
    app.selC = 0;
    commander = false;
    generalMap.select(null);
    app.place = null;
    mode = 'move';
  }
  function commandBar() {
    const placing = app.place?.type;
    if(toast.hasAttribute('data-receipt'))toast.hidden=true;
    dock.hidden = !!marking || !!placing || commanding() || fleet.active();
    orders.hidden = !dock.hidden;
    map.classList.toggle('mh-aim', dock.hidden);
    if(marking){
      orders.innerHTML=`<div class="mh-instruction">${inputText('Tap a location to signal allies')}${close}</div>
        <div class="mh-pair">${button('mark:attack','Attack')}${button('mark:defend','Defend')}</div>`;
      find('[data-match="mark:'+marking+'"]').setAttribute('aria-pressed','true');
    } else if (placing) {
      orders.innerHTML = `<div class="mh-instruction"><span><b>${B[placing].name}</b> · ${inputText('Tap a lit site')}</span>${close}</div>
        <div class="mh-place"><div class="mh-cost">${costs(costOfB(s,me,placing))}</div>${button('confirm', 'Build here','mh-primary')}</div>`;
    } else if(fleet.active()){
      orders.innerHTML=fleet.bar();
    } else if (commanding()) {
      orders.innerHTML = `<div class="mh-instruction"><span class="mh-command-label"><b data-stat="squad"></b>${stat('selected')}</span>${mode==='patrol'&&secondPost&&!secondPost.pending?button('retry','Retry','mh-shortcut'):''}${commander?'':button('group','Group','mh-shortcut')}${close}</div>
        <div class="mh-dock">${action('move','Move','ui_compass')}${action('attack','Attack','ord_assault')}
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
  const friendly = (k: State['kingdoms'][number]) => s.coop ? k.human : k.id===seat || relation(k.id).allied;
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
      const diplo=panel==='scores'&&!s.over&&me.alive&&k.alive&&k.human&&id!==seat;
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
    const friends=side('friendly','Your side',true),enemies=side('enemy',s.coop?'Enemies':'Rivals',false);
    return {
      links:friends.link+enemies.link,
      rows:`<div class="mh-sides${s.coop?' mh-teams':''}">${friends.rows}${enemies.rows}</div>`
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
    if (!panel && next && document.activeElement instanceof HTMLElement) previousFocus = document.activeElement;
    const showRules=next===panel && !!layer.querySelector('.mh-rules:not([hidden])');
    realmObserver?.disconnect();
    realmObserver=undefined;
    panel = next; pageKey=contentKey();
    questButton.hidden=!!panel;
    squadOpen.hidden=!!panel||dock.hidden;
    signalOpen.hidden=true;
    top.inert = bottom.inert = !!panel;
    layer.hidden = !panel;
    layer.replaceChildren();
    toast.hidden = true;
    if (!panel) {
      previousFocus?.focus({preventScroll:true});
      previousFocus = null;
      return;
    }
    let title = '', body = '', legend = '', footer = '';
    if(panel==='group'){
      title='Group & squads';
      body=`<div class="mh-company-tools">
        <div class="mh-pair">${button('all','All')}${button('none','Clear')}${button('lead',stat('lead'),'mh-primary')}</div>
        <div class="mh-pair mh-tactics">${button('lead:guard','Guard a post')}${button('lead:patrol','Patrol two points')}</div>
        ${squads.sheet()}</div>
        <div class="mh-company-list"><div class="mh-roster"></div>
        ${button('recruit','Recruit companies','mh-primary')}
        <p>Select to command the checked companies. Cancel keeps your previous selection. Saved squads stay available.</p></div>`;
    }else if(panel==='quests'){
      title='Quests';chapterHTML=questPanel(s,seat,player);body=chapterHTML;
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
      body = `<p>${goal}</p><p>${inputText('Drag to pan. Pinch or scroll to zoom. Select Army or General, then tap the map. Choose Squads to save patrols and defenders. Press G on a keyboard. Your banner centers your keep. Tap resources to see income and loyalty.')}</p><p>The clock keeps running.</p>
        ${button('close', 'Return to battle','mh-primary')}
        ${view.failed?'':button('view',app.settings.three?'Switch to 2D for performance':'Switch to 3D')}
        ${button('exit', me.alive ? 'Surrender or leave' : 'Leave match','mh-danger')}`;
    } else if (panel === 'forfeit') {
      title = 'Leave the match?';
      body = `<p>${seat === 0 ? 'You host this match. Leaving closes it for everyone.' : 'Leaving is permanent.'}
        ${me.alive ? 'Surrender to concede your keep.' : ''}</p>
        ${button('close',me.alive ? 'Keep playing' : 'Keep watching','mh-primary')}${me.alive ? button('surrender','Surrender','mh-danger') : ''}${button('leave','Leave for title','mh-danger')}`;
    } else if (panel === 'scores' || panel === 'result') {
      const win = s.over && (s.coop?s.kingdoms[s.over.winner].human:s.over.winner===seat);
      title = panel==='scores' ? 'Realms & trade' : !s.over ? 'Keep fallen' : win ? s.coop?'Team victory':'Victory' : s.coop?'Team defeat':'Defeat';
      const result = s.over ? `${escapeText(s.over.why)}` : 'Your keep has fallen. The other realms are still fighting.';
      const {links,rows}=standings();
      legend=`<div class="mh-legend">${links}${button('side:more','Scroll ↓','mh-cue')}
        <small>${inputText('Tap a realm to find its keep.')}</small>
        <button class="mh-how" data-match="prestige" aria-expanded="${showRules}" aria-controls="mh-prestige">Prestige ?</button></div>`;
      body = `<div class="mh-standings${s.kingdoms.length>4?' mh-many':''}">
        <div class="mh-jump-tip">${inputText('Tap a realm name to find its keep.')}</div>
        <div class="mh-rules" id="mh-prestige" ${showRules?'':'hidden'}><span class="mh-compact-goal">${goal} </span>Population +1 each · Finished building +2 · Study +8 · Kill +5 · Raze +3 · Keep capture +90.
          ${s.coop?'Add scores for surviving teammates.':'Each surviving ruler competes individually.'} A seeded draw breaks ties at the deadline.</div>
        <div class="mh-overview">
          ${panel==='result'?picture(win?'screen_victory':'screen_defeat'):''}
          <div><p>${panel==='result'?result:goal}</p>
            ${s.coop?`<div class="mh-totals"><span>Surviving realms · </span>${stat('teams')}</div>`:''}</div>
          ${panel==='scores'&&me.alive&&!s.over?`<div class="mh-pair mh-economy">${button('exchange',picture('market')+'Market exchange')}${hasAlly()?button('mark:defend','Signal map'):button('home','Find my keep')}</div>`:''}
        </div>${rows}</div>`;
      if(panel==='result')footer=button(s.over?'leave':'exit','Return to title','mh-primary');
    } else {
      title = panel === 'build' ? 'Build' : panel === 'recruit' ? 'Recruit' : 'Study';
      body = `<div class="mh-sub">${stat('summary')}</div><div class="mh-list">${catalog()}</div>`;
    }
    layer.innerHTML = `<section role="dialog" aria-modal="true" aria-label="${title}" class="mh-sheet mh-${panel}">
      <div class="mh-heading"><b>${title}${panel==='scores'&&s.coop?'<small class="mh-compact-total" data-stat="compact-teams"></small>':''}</b><div class="mh-note" role="status"></div>${panel==='quests'?button('quest-task','','mh-shortcut'):''}${panel==='group'?button('close','Cancel','mh-close mh-cancel'):close}</div>${legend}<div class="mh-scroll">${body}</div>${footer}</section>`;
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
  function refresh() {
    lastTick = s.tick;
    if(pageKey!==contentKey()){
      const position=find('.mh-scroll').scrollTop;
      open(panel);
      find('.mh-scroll').scrollTop=position;
      return;
    }
    if(panel==='group'){
      // Keep each live button and squad editor mounted while troops arrive or leave.
      const ready=units(), roster=find('.mh-roster');
      for(const node of roster.querySelectorAll<HTMLButtonElement>('[data-match]')){
        const id=Number(node.dataset.match!.split(':')[1]);
        if(!ready.some(c=>c.id===id)){node.remove();group.delete(id)}
      }
      const orders={hold:'Holding',scout:'Scouting',raid:'Raiding',assault:'Assault',recall:'Returning',
        move:'Moving',amove:'Advancing',attack:'Attacking',patrol:'Patrolling',guard:'Guarding'};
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
        set('unit'+c.id,Math.ceil(c.hp)+' HP · '+(status||orders[c.order.kind])+' · '+Math.floor(c.x)+', '+Math.floor(c.y));
      }
      squads.refresh(layer);
      set('lead','Select '+count);
      for(const b of layer.querySelectorAll<HTMLButtonElement>('[data-match^="lead"]'))b.disabled=count===0;
    }
    const newQuest=questNotice(s);
    if(lastQuest!==newQuest){
      lastQuest=newQuest;
      if(newQuest&&!panel)notice(newQuest,5100);
    }
    set('quest',questLine(s,seat));
    if(panel==='quests'){
      const shortcut=find('[data-match="quest-task"]');
      const label=questShortcut(s,units().length>0);
      if(shortcut.textContent!==label)shortcut.textContent=label;
      shortcut.hidden=!label;
      const markup=questPanel(s,seat,player);
      if(markup!==chapterHTML){
        const scroll=find('.mh-scroll'),pos=scroll.scrollTop;
        scroll.innerHTML=chapterHTML=markup;scroll.scrollTop=pos;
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
    const fieldCall=commanding()&&!marking&&!panel&&me.alive&&!s.over&&hasAlly();
    if(signalOpen.hidden===fieldCall)signalOpen.hidden=!fieldCall;
    if(fieldCall){
      const left=remaining();
      signalOpen.disabled=!!left;
      set('call',left?'Signal '+left+'s':'Signal');
    }
    if (commanding()) {
      const g = general(), selected = units().filter(c => app.sel.includes(c.id));
      if (commander ? !g || g.hp <= 0 : !selected.length) {
        reset(); commandBar(); notice('No units left in this selection.'); return;
      }
      const available=selected.filter(c=>!duty(s,c));
      const ready=available.length;
      const name=squads.label(available.map(c=>c.id),squadSlot);
      const mix=new Map<UType,number>();
      if(ready>1)for(const c of available)mix.set(c.type,(mix.get(c.type)??0)+1);
      const types=Array.from(mix,([type,count])=>count+' '+U[type].name);
      set('squad',[name,...types].filter(Boolean).join(' · '));
      const blocked=!commander&&!ready;
      for(const b of orders.querySelectorAll<HTMLButtonElement>('.mh-dock button, [data-match="retry"]')){
        if(b.disabled!==blocked)b.disabled=blocked;
      }
      const who = commander ? `General · ${Math.ceil(g!.hp)} HP · ${fieldLabel(g!)}`
        : ready!==selected.length ? ready+' ready · '+(selected.length-ready)+' busy'
        : ready===1 ? `${U[selected[0].type].name} #${selected[0].id} · ${Math.ceil(selected[0].hp)} HP`
        : ready+' companies';
      const cue=blocked?'Check Group':mode==='move'?'Tap to move':mode==='attack'?'Tap to attack'
        :mode==='guard'?'Tap a guard post':mode==='scout'?'Tap to scout'
        :secondPost?.pending?'Sending patrol…':firstPost?'Tap patrol end':'Tap patrol start';
      set('selected',inputText(who+' · '+cue));
    }
    if (panel === 'scores' || panel === 'result') {
      if(s.coop){
        const score='Humans '+teamPrestige(s,true)+' pts · AI '+teamPrestige(s,false)+' pts';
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
        const won = s.over && (s.coop ? s.kingdoms[s.over.winner].human === k.human : s.over.winner === k.id);
        const status = won ? s.coop?'Winning team':'Winner' : !k.alive ? 'Defeated' : ERA_NAMES[k.era];
        const side=k.id===seat?'You · ':!k.alive?''
          :s.coop?(friendly(k)?'Ally · ':'Enemy · ')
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
  function select(lead: boolean, ids: number[], focus: boolean, slot?:number) {
    const unit = lead ? general() : units().find(c => c.id === ids[0]);
    if (!unit || unit.hp <= 0) { notice(lead ? 'The general is recovering.' : 'Recruit your first company.'); return; }
    reset();
    commander = lead;
    if (lead) generalMap.select(s);
    squadSlot=slot;
    app.sel = ids;
    app.selC = ids[0] ?? 0;
    if (focus) centerOn(unit.x-.5,unit.y-.5,.46);
    commandBar();
  }
  function issue(order: Mode | 'recall' | 'hold', x = 0, y = 0, retry?:number[]) {
    if (commander) {
      if (order === 'scout'||order==='guard'||order==='patrol') return;
      send({kind:'general',mode:order,x,y});
    } else {
      const ready = units().filter(c => app.sel.includes(c.id) && !duty(s,c)).map(c => c.id);
      if(retry?.some(id=>!ready.includes(id)))return notice('Patrol changed. Tap a new endpoint for ready companies.');
      const ids=retry??ready;
      if (!ids.length) { notice('No companies ready. Check Group for their status.'); return; }
      if(order==='patrol'){
        if(!walkable(s,x,y))return notice('Choose land or a ford for your patrol.');
        if(!firstPost){
          firstPost={x,y};orderMark(x+.5,y+.5,'guard');refresh();return;
        }
        const post=firstPost;
        if(secondPost?.pending)return notice('Waiting for patrol confirmation.');
        if(x===post.x&&y===post.y)return notice('Choose a different end point.');
        const end=secondPost={x,y,ids,pending:true};
        commandBar();
        send({kind:'troops',ids,mode:order,x:post.x,y:post.y,px:x,py:y},accepted=>{
          if(mode!=='patrol'||firstPost!==post||secondPost!==end)return;
          if(accepted){clearPatrol();mode='move';orderMark(x+.5,y+.5,'move')}
          else secondPost.pending=false;
          commandBar();
        });
        return;
      }else send({kind:'troops',ids,mode:order,x,y});
    }
    if (order === 'recall' || order === 'hold') { reset(); commandBar(); }
    else orderMark(x+.5,y+.5,order === 'attack' ? 'atk' : order==='guard'?'guard':'move');
  }
  function back() {
    if(hero.back())return;
    if(following>=0)return unfollow();
    if(!panel&&marking){marking='';commandBar();return}
    if(!panel&&mode==='patrol'&&firstPost){clearPatrol();commandBar();notice('Patrol start cleared.');return}
    if(panel==='exchange')open(exchangeOrigin);
    else if(panel==='treaty')open('scores');
    else if (panel) open('');
    else if (commanding() || fleet.active() || app.place) { reset(); commandBar(); }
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
    unfollow();
    if(id==='unfollow')return;
    if (id === 'close') return back();
    if(id==='quest-task'){
      const task=questShortcut(s,units().length>0);
      if(task){
        open('');
        if(task==='Army'){
          const ready=units().filter(c=>!duty(s,c));
          if(!ready.length)return handle('recruit');
          group.clear();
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
      case 'squads':
        group.clear();
        for(const c of units())if(!app.sel.length||app.sel.includes(c.id))group.add(c.id);
        open('group');break;
      case 'group': case 'all': case 'none':
        group.clear();
        if(id!=='none')for(const c of units())if(id==='all'||app.sel.includes(c.id))group.add(c.id);
        if(id==='group')open('group');else refresh();
        break;
      case 'unit':
        if(group.has(+arg))group.delete(+arg);else group.add(+arg);
        refresh();break;
      case 'lead': {
        const ids=units().filter(c=>group.has(c.id)&&!duty(s,c)).map(c=>c.id);
        if(ids.length){
          open('');select(false,ids,true,squadSlot);
          if(arg==='guard'||arg==='patrol'){mode=arg;commandBar()}
        }
        break;
      }
      case 'army':
        if(!units().length&&(squads.hasSaved()||squads.hasUndo())){group.clear();open('group')}
        else select(false,units().map(c => c.id),true);
        break;
      case 'general': select(true,[],true); break;
      case 'retry':
        if(mode==='patrol'&&secondPost&&!secondPost.pending)issue(mode,secondPost.x,secondPost.y,secondPost.ids);
        break;
      case 'guard': case 'patrol': case 'move': case 'attack': case 'scout': clearPatrol();mode = id; commandBar(); break;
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
  function tap(px: number, py: number) {
    if (s.over || !me.alive || panel) return;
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
      const c = units().sort((a,b) => dist(a)-dist(b))[0];
      if (c && dist(c) < Math.max(.55,21/density())) return select(false,[c.id],false);
      const b = bAtXY(s,x,y);
      if(b?.owner===seat && b.type==='harbor')return open('fleet');
      if (b?.owner===seat && (TIERS[b.type]||b.type==='market')) { building=b.id;open('upgrades');return; }
      if (b) notice(`${s.kingdoms[b.owner].name} · ${B[b.type].name} · ${Math.ceil(b.hp)}/${b.maxHp} HP`);
    }
  }
  const pointers = new Map<number,Point>();
  const point = (e: PointerEvent | WheelEvent) => {
    const r = map.getBoundingClientRect();
    return {x:e.clientX-r.left,y:e.clientY-r.top};
  };
  let drag = 0;
  map.onpointerdown = e => {
    unfollow();
    if (e.isPrimary) pointers.clear();
    map.setPointerCapture(e.pointerId);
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
    if (!pointers.delete(e.pointerId) || drag > 7 || pointers.size) return;
    const p = point(e);
    if (e.button === 2 && app.place) back();
    else tap(p.x,p.y);
  };
  map.onlostpointercapture = map.onpointercancel = e => { pointers.delete(e.pointerId); };
  map.oncontextmenu = e => e.preventDefault();
  map.onwheel = e => {
    e.preventDefault();
    const p = point(e);
    zoom(p.x,p.y,Math.exp(Math.max(-.5,Math.min(.5,-e.deltaY*(e.deltaMode ? .032 : .002)))));
    clampCam();
  };

  function update() {
    if(hero.update())return;
    if(fleet.update())commandBar();
    const hideQuest=!!(s.over||panel||!me.alive||!!marking||!!app.place||fleet.active());
    if(questButton.hidden!==hideQuest)questButton.hidden=hideQuest;
    const hideSquads=hideQuest||dock.hidden||following>=0;
    if(squadOpen.hidden!==hideSquads)squadOpen.hidden=hideSquads;
    trackRoute();roads();updatePins();
    const end = s.over ? 'over' : !me.alive ? 'fallen' : '';
    if (end !== seenEnd) {
      seenEnd = end;
      reset(); commandBar(); open('result');
      dock.innerHTML = action('scores','Standings','ui_realm') + action('menu',s.over ? 'Results' : 'Menu','ui_menu');
    }
    // Never rotate the world under a placement, a tap or a drag. A player
    // can opt back into 3D for this match, even on a software renderer.
    if (!manualView && !s.over && !panel && !pointers.size && !app.place &&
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
    realmObserver?.disconnect();
    window.removeEventListener('keydown',shortcuts,true);
    clearTimeout(timer); hero.destroy(); reset(); hud.remove();
    if(app.settings.three!==originalView){
      app.settings.three=originalView;
      void prepare3D();
    }
  } };
}
