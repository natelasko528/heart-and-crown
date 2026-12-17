import { app, img, inputText } from './app';
import { escapeText } from './court';
import { generalMap } from './hero-view';
import { hitGeneral } from './general-markers';
import { MATCH_SECONDS, SKIRMISH_BUILDINGS, type Order } from './online-match';
import { bestSite, buildingSprite, centerOn, clampCam, orderMark, placeTiles, screenToTile } from './render';
import { B, ERA_NAMES, RES, TECH, U, UNIT_ORDER, type BType, type Cost, type UType } from './sim/data';
import { fieldLabel } from './sim/general-orders';
import { armyInfo, availableTechs, bAtXY, canAfford, canPlace, companiesOf, costOfB, costOfU,
  fmtTime, getB, prestige, techCost, trainingSeconds, unlockedB, unlockedU, type State } from './sim/sim';
import { active, centre, density, dragAngles, homeZoom, pan, pick, prepare3D, view, zoom } from './world/view';
import './online-hud.css';

type Panel = '' | 'build' | 'recruit' | 'study' | 'scores' | 'menu' | 'forfeit' | 'result';
type Point = { x: number; y: number };
type Mode = 'move' | 'attack' | 'scout';
const picture = (id: string, alt = '') => `<img draggable="false" alt="${alt}" src="${img(id)}">`;
const button = (id: string, body: string, cls = '') => `<button type="button" data-match="${id}" class="${cls}">${body}</button>`;
const action = (id: string, name: string, icon: string) => button(id, `${picture(icon)}${name}`);
const costs = (bill: Cost) => RES.filter(r => bill[r]).map(r => `<span>${picture('ico_' + r, r)}${bill[r]}</span>`).join('');
const stat = (key: string) => `<span data-stat="${key}"></span>`;
const goal = 'Be the last keep standing or lead in prestige when time runs out.';
const close = button('close', '<span aria-label="Close">×</span>', 'mh-close');

export function matchHud(root: HTMLElement, s: State, seat: number, send: (o: Order) => void, leave: () => void, names?: readonly string[]) {
  const me = s.kingdoms[seat], player = (id: number) => escapeText(names?.[id] || s.kingdoms[id].name);
  const general = () => s.generals?.[seat];
  const units = () => companiesOf(s, seat).filter(c => c.hp > 0);
  const home = () => centerOn(me.hx, me.hy, .49);
  const hud = document.createElement('div');
  hud.className = 'mh';
  hud.innerHTML = `
    <div class="mh-map" aria-label="Battlefield"></div>
    <div class="mh-top">
      ${button('home', `${picture('banner_' + seat)}<span><b>${player(seat)}</b><small>${stat('keep')}</small></span>`)}
      <div class="mh-stock">${[...RES, 'pop'].map(r => `<div title="${r === 'pop' ? 'Population' : r}">${picture('ico_' + r, r)}${stat(r)}</div>`).join('')}</div>
      ${button('scores', `${picture('ui_time')}<span><b>${stat('time')}</b><small>Standings</small></span>`)}
      ${action('menu', 'Menu', 'ui_menu')}
    </div>
    <div class="mh-bottom">
      <div class="mh-dock">${action('build','Build','ui_build')}${action('recruit','Recruit','ui_muster')}${action('study','Study','ui_learn')}${action('army','Army','ui_army')}${action('general','General','ui_goal')}${action('scores','Rivals','ui_realm')}</div>
      <div class="mh-orders"></div>
    </div>
    <div class="mh-layer" hidden></div>
    <div class="mh-toast" role="status" hidden></div>`;
  root.replaceChildren(hud);
  const find = (selector: string) => hud.querySelector<HTMLElement>(selector)!;
  const map = find('.mh-map'), dock = find('.mh-dock'), orders = find('.mh-orders');
  const layer = find('.mh-layer'), toast = find('.mh-toast');
  const top = find('.mh-top'), bottom = find('.mh-bottom');
  find('[data-match="home"]').title = 'Find my keep';
  let previousFocus: HTMLElement | null = null;

  let panel: Panel = '';
  let commander = false, mode: Mode = 'move', lastTick = -1, seenEnd = '', timer = 0;
  const commanding = () => commander || !!app.sel.length;
  const set = (key: string, value: string | number) => {
    const node = hud.querySelector(`[data-stat="${key}"]`);
    if (node && node.textContent !== String(value)) node.textContent = String(value);
  };
  function notice(message: string, duration=3400) {
    clearTimeout(timer);
    toast.textContent = inputText(message);
    toast.hidden = !message;
    timer = window.setTimeout(() => { toast.hidden = true; }, duration);
  }
  function reset() {
    app.sel = [];
    app.selC = 0;
    commander = false;
    generalMap.select(null);
    app.place = null;
    mode = 'move';
  }
  function commandBar() {
    const placing = app.place?.type;
    dock.hidden = !!placing || commanding();
    orders.hidden = !dock.hidden;
    map.classList.toggle('mh-aim', dock.hidden);
    if (placing) {
      orders.innerHTML = `<div class="mh-instruction"><span><b>${B[placing].name}</b> · ${inputText('Tap a lit site')}</span>${close}</div>
        <div class="mh-place"><div class="mh-cost">${costs(costOfB(s,me,placing))}</div>${button('confirm', 'Build here','mh-primary')}</div>`;
    } else if (commanding()) {
      orders.innerHTML = `<div class="mh-instruction">${stat('selected')}${close}</div>
        <div class="mh-dock">${action('move','Move','ui_compass')}${action('attack','Attack','ord_assault')}
        ${commander ? '' : action('scout','Scout','ord_scout')}${action('hold','Hold','ord_hold')}${action('recall','Recall','ord_recall')}${action('scores','Rivals','ui_realm')}</div>`;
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
  const studies = () => availableTechs(me).filter(id => !TECH[id].final);
  function catalog() {
    if (panel === 'build') return SKIRMISH_BUILDINGS.map(type => card('place:' + type,
      buildingSprite(s, {type, owner:seat}), B[type].name, B[type].desc.split('.')[0], costs(costOfB(s,me,type)))).join('');
    if (panel === 'recruit') return UNIT_ORDER.map(type => card('train:' + type,
      'card_' + type, U[type].name, U[type].desc.split('.')[0], costs(costOfU(me,type)))).join('');
    return studies().map(id => card('research:' + id, 'tech_' + id, TECH[id].name, TECH[id].desc,
      `${picture('ico_learning','learning')}${techCost(s,id)}`)).join('') || 'All studies complete.';
  }
  function standings() {
    return s.kingdoms.map(k => button('jump:' + k.id, `
      ${picture('banner_' + k.id)}<span><b>${player(k.id)}${k.id === seat ? ' (you)' : ''}</b><small>${stat('status' + k.id)}</small></span>
      <strong>${stat('score' + k.id)}</strong> ›`, 'mh-realm')).join('');
  }
  function open(next: Panel) {
    if (!panel && next && document.activeElement instanceof HTMLElement) previousFocus = document.activeElement;
    panel = next;
    top.inert = bottom.inert = !!panel;
    layer.hidden = !panel;
    layer.replaceChildren();
    toast.hidden = true;
    if (!panel) {
      previousFocus?.focus({preventScroll:true});
      previousFocus = null;
      return;
    }
    let title = '', body = '';
    if (panel === 'menu') {
      title = 'Private match';
      body = `<p>${goal}</p><p>${inputText('Drag to pan. Pinch or scroll to zoom. Select Army or General, then tap the map. Your banner centers your keep.')}</p><p>The clock keeps running.</p>
        ${button('close', 'Return to battle','mh-primary')}
        ${view.failed?'':button('view',app.settings.three?'Switch to 2D for performance':'Switch to 3D')}
        ${button('exit', me.alive ? 'Surrender or leave' : 'Leave match','mh-danger')}`;
    } else if (panel === 'forfeit') {
      title = 'Leave the match?';
      body = `<p>${seat === 0 ? 'You host this match. Leaving closes it for everyone.' : 'Leaving is permanent.'}
        ${me.alive ? 'Surrender to concede your keep.' : ''}</p>
        ${button('close',me.alive ? 'Keep playing' : 'Keep watching','mh-primary')}${me.alive ? button('surrender','Surrender','mh-danger') : ''}${button('leave','Leave for title','mh-danger')}`;
    } else if (panel === 'scores' || panel === 'result') {
      const win = s.over?.winner === seat;
      title = panel === 'scores' ? 'Standings' : win ? 'Victory' : 'Defeat';
      const result = s.over ? `${escapeText(s.over.why)}` : 'Your keep has fallen. The other realms are still fighting.';
      body = `${panel === 'result' ? picture(win ? 'screen_victory' : 'screen_defeat') : ''}
        <p>${panel === 'result' ? result : goal + ' Grow your population, build, study and win battles to gain prestige.'}</p>
        <div class="mh-legend">Find a keep · ${s.kingdoms.length} realms <span>Prestige</span></div>${standings()}
        ${panel === 'result' ? button(s.over ? 'leave' : 'exit', 'Return to title', 'mh-primary') : ''}`;
    } else {
      title = panel === 'build' ? 'Build' : panel === 'recruit' ? 'Recruit' : 'Study';
      body = `<div class="mh-sub">${stat('summary')}</div><div class="mh-list">${catalog()}</div>`;
    }
    layer.innerHTML = `<section role="dialog" aria-modal="true" aria-label="${title}" class="mh-sheet mh-${panel}">
      <div class="mh-heading"><b>${title}</b>${close}</div><div class="mh-scroll">${body}</div></section>`;
    if(panel==='forfeit'){
      // A repeat tap on the menu opener must never end a live match.
      for(const b of layer.querySelectorAll<HTMLButtonElement>('.mh-danger')){
        b.disabled=true;
        window.setTimeout(()=>{b.disabled=false},420);
      }
    }
    refresh();
    if(panel==='result'){
      const scroller=find('.mh-scroll');
      const line=find('.mh-legend');
      const hint=document.createElement('span');
      hint.textContent='Scroll ↓';
      line.insertBefore(hint,line.lastElementChild);
      const cue=()=>{hint.hidden=scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-2};
      scroller.addEventListener('scroll',cue,{passive:true});
      cue();
    }
    find('.mh-heading .mh-close').focus({preventScroll:true});
  }
  // Update counters and costs in place so a tick never replaces a pressed button.
  let previousTechs = '';
  function refresh() {
    lastTick = s.tick;
    const keep = getB(s,me.keepId);
    set('keep', me.alive && keep ? `Keep · ${Math.ceil(keep.hp/keep.maxHp*100)}%` : 'Spectating');
    set('time',fmtTime(Math.max(0, Math.ceil(MATCH_SECONDS-s.time))));
    for (const r of RES) set(r, Math.floor(me.res[r]));
    set('pop',`${me.pop}/${me.rates.popCap}`);
    const trainee = me.training[0];
    dock.style.setProperty('--mh-training', trainee ? 100*(1-trainee.t/U[trainee.type].time)+'%' : '0%');
    dock.style.setProperty('--mh-study', me.researching ? 100*me.rprog/techCost(s,me.researching)+'%' : '0%');
    if (commanding()) {
      const g = general(), selected = units().filter(c => app.sel.includes(c.id));
      if (commander ? !g || g.hp <= 0 : !selected.length) {
        reset(); commandBar(); notice('No units left in this selection.'); return;
      }
      const who = commander ? `General · ${Math.ceil(g!.hp)} HP · ${fieldLabel(g!)}`
        : selected.length === 1 ? `${U[selected[0].type].name} · ${Math.ceil(selected[0].hp)} HP` : selected.length + ' companies';
      set('selected',inputText(who + (mode === 'move' ? ' · Tap to move' : mode === 'attack' ? ' · Tap to attack' : ' · Tap to scout')));
    }
    if (panel === 'scores' || panel === 'result') {
      for (const k of s.kingdoms) {
        set('score'+k.id,prestige(s,k));
        const status = s.over?.winner === k.id ? 'Winner' : !k.alive ? 'Defeated' : ERA_NAMES[k.era];
        set('status'+k.id,names?.[k.id] ? k.name + ' · ' + status : status);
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
  function select(lead: boolean, ids: number[], focus: boolean) {
    const unit = lead ? general() : units().find(c => c.id === ids[0]);
    if (!unit || unit.hp <= 0) { notice(lead ? 'The general is recovering.' : 'Recruit your first company.'); return; }
    reset();
    commander = lead;
    if (lead) generalMap.select(s);
    app.sel = ids;
    app.selC = ids[0] ?? 0;
    if (focus) centerOn(unit.x-.5,unit.y-.5,.46);
    commandBar();
  }
  function issue(order: Mode | 'recall' | 'hold', x = 0, y = 0) {
    if (commander) {
      if (order === 'scout') return;
      send({kind:'general',mode:order,x,y});
    } else {
      const ids = units().filter(c => app.sel.includes(c.id) && c.route === undefined).map(c => c.id);
      if (!ids.length) { notice('Your companies are regrouping.'); return; }
      send({kind:'troops',ids,mode:order,x,y});
    }
    if (order === 'recall' || order === 'hold') { reset(); commandBar(); }
    else orderMark(x+.5,y+.5,order === 'attack' ? 'atk' : 'move');
  }
  function back() {
    if (panel) open('');
    else if (commanding() || app.place) { reset(); commandBar(); }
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
    if (id === 'close') return back();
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
      if (commanding() && k.id !== seat) { mode = 'attack'; commandBar(); }
      notice(`${k.name} · ${k.alive ? 'Keep' : 'Fallen'}`);
      return;
    }
    if (s.over || !me.alive) return open('result');
    switch (id) {
      case 'surrender': open(''); send({kind:'surrender'}); break;
      case 'study': case 'build': case 'recruit': open(id); break;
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
      case 'army': select(false,units().map(c => c.id),true); break;
      case 'general': select(true,[],true); break;
      case 'move': case 'attack': case 'scout': mode = id; commandBar(); break;
      case 'hold': case 'recall': issue(id); break;
    }
  }
  let placed: {x:number;y:number;time:number}|undefined;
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
    const [fx,fy] = app.place || commanding() && mode !== 'attack' ? screenToTile(px,py) : pick(px,py);
    const x = Math.floor(fx), y = Math.floor(fy);
    if (app.place) {
      const why = canPlace(s,me,app.place.type,x,y);
      if (why) { notice(why); return; }
      app.place.x = x;
      app.place.y = y;
      toast.hidden = true;
    } else if (commanding()) {
      if (x<0 || x>=s.w || y<0 || y>=s.h) { notice('Choose a tile on the map.'); return; }
      issue(mode,x,y);
    } else if (hitGeneral(s,px,py,seat)) select(true,[],false);
    else {
      const dist = (p: Point) => Math.hypot(p.x-fx,p.y-fy);
      const c = units().sort((a,b) => dist(a)-dist(b))[0];
      if (c && dist(c) < Math.max(.55,21/density())) return select(false,[c.id],false);
      const b = bAtXY(s,x,y);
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
  notice(goal);
  update();
  return { update, notice, back, destroy() {
    clearTimeout(timer); reset(); hud.remove();
    if(app.settings.three!==originalView){
      app.settings.three=originalView;
      void prepare3D();
    }
  } };
}
