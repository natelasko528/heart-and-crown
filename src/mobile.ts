import { app, img } from './app';
import { sfx } from './audio';
import { skyAt } from './sky';
import { generalName } from './sim/generals';
import { active, view } from './world/view';

const shelf=matchMedia('(max-width:599px), (orientation:landscape) and (max-height:499px)');
const phone=matchMedia('(max-width:599px)');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const el=(id:string)=>document.getElementById(id)!;
const cloud='<path d="M6 15a4 4 0 0 1 0-8 6 6 0 0 1 11.5 1A3.5 3.5 0 1 1 18 15"/>';
const icons:Record<string,string>={
  sun:'<circle cx="12" cy="12" r="4.8"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  moon:'<path d="M20.5 14.5A9 9 0 1 1 10 3a8.5 8.5 0 0 0 10.5 11.5Z"/>',
  horizon:'<path d="M2 15h20M5 19h14M7 15a5 5 0 0 1 10 0M12 4v2M4 7l1.5 1.5M20 7l-1.5 1.5"/>',
  Cloudy:cloud+'<path d="M6 15h12M7 19h10"/>',
  Mist:'<path d="M6 5h15M2 10h15M6 15h16M3 20h14"/>',
  Snow:cloud+'<path d="M12 12v10m-4-8 8 6m-8 0 8-6"/>',
  Rain:cloud+'<path d="m10 13-3 7m7-6-3 7m5-4-1 3"/>',
  Storm:cloud+'<path d="m13 10-4 6h5l-4 6"/>',
  tabs:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  build:'<path d="M7 20v-8l-3 2-2-3 9-8h2l9 8-2 3-3-2v8h-4v-5h-2v5Z"/><path d="m7 12 5-4 5 4M4 21h16"/>',
  army:'<path d="M12 2 3.5 5v6c0 4 3.6 8.6 8.5 11 4.9-2.4 8.5-7 8.5-11V5Z"/><path d="M12 5.5 7 7.4v3.4q0 4.2 5 7.5 5-3.3 5-7.5V7.4ZM12 6v12"/>',
  learn:'<path d="M12 6q-4-3-10-2v15q6-1 10 2 4-3 10-2V4q-6-1-10 2Zm0 0v15"/><path d="M5 8q2-.1 4 1m-4 3q2-.1 4 1m6-4q2-1.1 4-1m-4 5q2-1.1 4-1"/>',
  realm:'<path d="m2 7 5.7 4L12 4l4.3 7L22 7l-3 10H5Zm3.4 13h13.2M10.7 13l1.3-1.5 1.3 1.5-1.3 1.5Z"/><circle cx="12" cy="3.5" r="1"/>',
  menu:'<path d="M3 5.5h18M3 12h18M3 18.5h18"/><path d="m10 5.5 2-2 2 2-2 2ZM10 12l2-2 2 2-2 2Zm0 6.5 2-2 2 2-2 2Z" fill="currentColor"/>',
  home:'<path d="M3 21V11L2 9V5h3v2h3V5h2v5h4V5h2v2h3V5h3v4l-1 2v10h-7v-4a2 2 0 0 0-4 0v4ZM6 12v2m12-2v2M12 9V2l5 1.5-5 2"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="m16.5 7.5-2.6 6.4-6.4 2.6 2.6-6.4Zm-6.4 2.6 3.8 3.8M12 1v4m0 14v4M1 12h4m14 0h4"/>',
  view:'<path d="M2 12Q12-2 22 12 12 26 2 12Z"/><circle cx="12" cy="12" r="3.7"/>',
  flag:'<path d="M5 22V3m0 1q4-2 8 0t8 0v10q-4 2-8 0t-8 0Z"/>',
  food:'<path d="M4 22 18 8m-9 9c-4 .3-6-3-6-7 4 .5 6.5 3 6 7Zm0 0c3.5 0 6.4 0 7.7 2.6C13 21 10 20 9 17Zm4-4c-3-1-4.5-3.5-4-7 3.2 1.3 4.4 3.5 4 7Zm0 0c3-1 6-.7 8 1.6-3.3 1.6-5.4 1.4-8-1.6Zm3.5-3.5C14.7 6.4 17 4 21 2c0 4-1 6.5-4.5 7.5Z"/>',
  timber:'<circle cx="6" cy="16" r="4"/><circle cx="6" cy="16" r="1"/><path d="m4 12.5 11-6.4a4 4 0 0 1 5 6.4L8 19.6m1.7-5 9-5.2M3 10c-1.2-1.5-1-3.7.5-4.7l5-2.8c2-1.1 4.1-.3 5 1.7M3.5 5.3a3.5 3.5 0 0 1 4 1.8"/>',
  stone:'<path d="M2 12 9 5l10 2 3 7-7 6-11-1Zm0 0 11 1 6-6m-6 6 2 7M7 11l2-2 3 .5"/>',
  iron:'<path d="M2 5h19v5l-3 2h-2v3c0 1 1 2 3 2v3H6v-3c2 0 3-1 3-2v-3H7L2 7Zm0 2h19M9 12h4M6 17h3"/>',
  gold:'<ellipse cx="9" cy="6" rx="6.5" ry="3"/><path d="M2.5 6v10c0 2 2.5 3.2 5.5 3.2M15.5 6v2M2.5 9.5c0 2 4 3.2 6.5 3m-6.5 1c0 1 2 2.2 5 2.4"/><circle cx="16" cy="15.5" r="5.5"/><path d="m16 13 1.5 2.5L16 18l-1.5-2.5Z"/>',
  pop:'<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a7 6 0 0 1 14 0v1ZM16 4a4 4 0 1 1 0 8m2 2c3 1 4 3 4 7h-3"/>',
  loyalty:'<path d="M12 21C8 17 2 13 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 5-6 9-10 13Z"/><path d="M5.5 8A2 2 0 0 1 7 6"/>',
  turn:'<path d="M4 10a8 8 0 1 1 2 8M4 4v6h6"/>',
  closer:'<path d="M4 12h16M12 4v16"/>',
  further:'<path d="M4 12h16"/>',
  hourglass:'<path d="M5 3h14M5 21h14M7 3v3q0 3 5 6 5 3 5 6v3m0-18v3q0 3-5 6-5 3-5 6v3m3-3h4"/>',
  box:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/><circle cx="12" cy="12" r="2"/>',
};
export const glyph=(k:string)=>'<svg aria-hidden="true" focusable="false" class="herald" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65">'+icons[k]+'</svg>';
const skyGlyph=(weather:string,label:string)=>
  glyph(weather!=='Clear'?weather:label==='Night'?'moon':label==='Day'?'sun':'horizon');
// Keep the readout on the same cadence as the elapsed clock in the rail.
export function skyReadout(time:number,seed:number){
  if(innerWidth<1100)return '';
  const {hour,weather,label}=skyAt(Math.floor(time),seed,app.settings,time<(app.s?.kingdoms[0].famineUntil??0));
  const minutes=Math.floor(hour*60+1e-6);
  const hhmm=[Math.floor(minutes/60),minutes%60].map(v=>String(v).padStart(2,'0')).join(':');
  const title=`${hhmm}, ${label} · ${weather}`;
  return `<small class="sky" title="${title}" role="img" aria-label="${title}">${skyGlyph(weather,label)}${hhmm}</small>`;
}
let cameraOpen=false;
const controls=()=>el('camera-toggle');
const speedPicker=document.createElement('button');
function toggleCamera(on:boolean,focus=false){
  cameraOpen=on&&phone.matches&&active();
  el('app').classList.toggle('camera-open',cameraOpen);
  controls().setAttribute('aria-expanded',String(cameraOpen));
  if(focus&&!cameraOpen)controls().focus({preventScroll:true});
}
export function dismissTools(){
  if(cameraOpen){toggleCamera(false,true);return true}
  if(phone.matches&&el('speed').classList.contains('open')){el('speed').classList.remove('open');return true}
  if (phone.matches && el('app').matches('.hudoff:not(.busy,.cardup)') && !el('screen').classList.contains('on')) {
    el('app').classList.remove('hudoff');app.ui++;return true;
  }
  return false;
}
function buildingPage(row: HTMLElement) {
  const perPage=Number(getComputedStyle(row).getPropertyValue('--count')) || 3;
  const pages=Math.ceil(row.childElementCount/perPage);
  const first=row.children[0] as HTMLElement, second=row.children[1] as HTMLElement;
  const stride=second ? second.offsetLeft-first.offsetLeft : row.clientWidth;
  const atEnd=row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
  const current=atEnd ? pages : Math.min(pages-1,1+Math.round(row.scrollLeft/Math.max(1,stride*perPage)));
  return {current,pages,perPage};
}

// Move directly to a whole card. Refreshing costs during smooth scrolling
// used to interrupt the animation and leave the row on the previous page.
export function turnBuildingPage(direction: number) {
  const row=el('cards');
  const {current,pages,perPage}=buildingPage(row);
  const target=Math.min(pages, Math.max(1,current+direction));
  const start=row.children[0] as HTMLElement;
  const card=row.children[(target-1)*perPage] as HTMLElement;
  if (!card) return;
  row.scrollTo({left:card.offsetLeft-start.offsetLeft,behavior:'instant'});
  syncSheetControls();
}

export function syncSheetControls() {
  const tray = el('sheet');
  const more = el('sheet-scroll') as HTMLButtonElement | null;
  if (more) {
    const atEnd = tray.scrollTop + tray.clientHeight >= tray.scrollHeight - 3;
    // On narrow screens Army has a dedicated Details button and Build pages horizontally.
    const specialized = phone.matches && tray.dataset.panel==='army' || shelf.matches && !document.documentElement.classList.contains('wide') && !!el('cards');
    // Ignore bottom padding and the fade when the final line is already visible.
    const end = tray.lastElementChild!.getBoundingClientRect().bottom + tray.scrollTop;
    more.hidden = specialized || tray.scrollHeight <= tray.clientHeight + 3 ||
      end <= tray.getBoundingClientRect().bottom + 1;
    const label = atEnd ? 'Top ↑' : 'More ↓';
    if (more.textContent !== label) more.textContent = label;
  }
  const row = el('cards');
  if (row && shelf.matches) {
    const [prev, next] = tray.querySelectorAll<HTMLButtonElement>('.shelf-controls button');
    if (prev) prev.disabled = row.scrollLeft <= 1;
    if (next) next.disabled = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
    const count = el('shelf-page');
    if (count && row.clientWidth) {
      const {current,pages}=buildingPage(row);
      const text = current + ' / ' + pages;
      if (count.textContent !== text) count.textContent = text;
    }
  }
}
const portrait=document.createElement('button');
export function initMobile(){
  portrait.type='button';
  portrait.id=portrait.dataset.a='pocket-general';
  portrait.hidden=true;
  portrait.innerHTML='<i class="hero-medal" aria-hidden="true"></i><span>General</span>';
  el('home').after(portrait);
  // The closed phone control opens a choice of rates. In a paused game
  // the normal active button would also resume before a rate was chosen.
  const speed=el('speed');
  speedPicker.id='speed-picker';
  speedPicker.className='on';
  speedPicker.textContent='Speed';
  speedPicker.setAttribute('aria-label','Choose game speed');
  speedPicker.addEventListener('click',e=>{
    speed.classList.add('open');
    if(!e.detail)speed.querySelector<HTMLElement>('[data-a="speed:1"]')?.focus({preventScroll:true});
    sfx.tap();
    app.ui++;
  });
  controls().insertAdjacentHTML('beforebegin','<small id="weather-note" hidden></small>');
  for(const name of ['selall','armyall','boxq','hud','camera-toggle','hide-hud']){
    const button=el(name);
    const key:Record<string,string>={'camera-toggle':'compass',hud:'view','hide-hud':'view',selall:'view',armyall:'flag',boxq:'box'};
    const art=name==='camera-toggle'?'ui_compass':name==='armyall'?'ui_muster':'';
    button.insertAdjacentHTML('afterbegin',art?`<img class="herald" src="${img(art)}" alt="">`:glyph(key[name]??name));
  }
  for(const [id,key] of Object.entries({left:'turn',right:'turn',in:'closer',out:'further'})){
    el('orbit-'+id).innerHTML=glyph(key);
  }
  controls().addEventListener('click',()=>{
    toggleCamera(!cameraOpen);
    sfx.tap();
  });
  el('app').addEventListener('pointerdown',e=>{
    if(!phone.matches)return;
    const target=e.target as Element;
    if(cameraOpen&&!target.closest('#camera-toggle,#orbit'))toggleCamera(false);
    if(!target.closest('#speed'))el('speed').classList.remove('open');
  },true);
  const tray = el('sheet');
  new ResizeObserver(syncSheetControls).observe(tray);
  tray.addEventListener('scroll', syncSheetControls, {capture:true,passive:true});
  tray.addEventListener('scroll', ()=>tray.classList.toggle('scrolled',tray.scrollTop>16),{passive:true});
  el('app').addEventListener('click',e=>{
    if((e.target as Element).closest('#hide-hud,#hud')){
      toggleCamera(false);
    }
  });
  phone.addEventListener('change',()=>{toggleCamera(false);speed.classList.remove('open');app.ui++});
  window.addEventListener('hc-camera',()=>toggleCamera(false));
}
// Keep the actual target mounted through hit point, timer and roster changes.
function syncPocket(root:HTMLElement){
  const compact=shelf.matches&&!document.documentElement.classList.contains('wide');
  const buildNav=el('build-tabs');
  if(!buildNav)root.classList.remove('build-nav');
  else buildNav.setAttribute('aria-expanded',String(root.classList.contains('build-nav')));
  const tabs=el('cmd').querySelector('.pocket-tabs');
  if(!compact || !tabs || !root.matches('.selmode:not(.guiding,.mapmode,.cardup)'))
    root.classList.remove('tabs-open');
  if(tabs)tabs.setAttribute('aria-expanded',String(root.classList.contains('tabs-open')));
  const s=app.s, h=s?.generals?.[0];
  portrait.hidden=!compact || !h || root.matches('.hudoff,.busy,.guiding,.cardup,.mapmode');
  if(!s || !h || portrait.hidden)return;
  const hp=Math.ceil(100*h.hp/h.maxHp);
  const wait=Math.ceil(h.downUntil-s.time);
  const officer=h.officer?.id??'rowan';
  const label=generalName(s,0);
  const key=JSON.stringify([hp,wait>0?wait:0,officer,label]);
  if(portrait.dataset.key===key)return;
  portrait.dataset.key=key;
  portrait.disabled=hp<=0 || wait>0;
  portrait.style.setProperty('--health',hp+'%');
  portrait.style.setProperty('--health-color',hp<30?'#ff8066':hp<60?'#ffca65':'#83ddae');
  portrait.querySelector('i')!.dataset.portrait=officer;
  portrait.querySelector('span')!.textContent=portrait.disabled?Math.max(0,wait)+'s':'General';
  portrait.title=portrait.disabled?label+' recovering, '+Math.max(0,wait)+' seconds':'Select and find General '+label+', '+hp+'% health';
  portrait.setAttribute('aria-label',portrait.title);
}
let previous='',bearing=0;
export function syncHud(kind:string,progress:number,research:string) {
  const root=el('app');
  const hidden=root.classList.contains('hudoff');
  // On phones the desktop sky clock is hidden. Use the free space between
  // controls when weather effects are still, yielding it to the army tools.
  const note=el('weather-note');
  note.hidden=!phone.matches || !reduce.matches || hidden || !el('armyall').hidden || el('speed').classList.contains('open');
  if(!note.hidden && app.s){
    const {time,seed,kingdoms}=app.s;
    const {weather,label}=skyAt(time,seed,app.settings,time<kingdoms[0].famineUntil);
    const text=label+' · '+weather;
    if(note.textContent!==text)note.innerHTML=skyGlyph(weather,label)+text;
  }
  el('hud').setAttribute('aria-pressed',String(hidden));
  el('hud').setAttribute('aria-label',hidden?'Show controls':'Hide interface');
  const tutorial=app.s?.tut??-1;
  root.classList.toggle('guiding',tutorial>=0&&tutorial<12);
  // The steward hides the clock during guided play. Keep the normal
  // pause and resume buttons available for those steps.
  if(phone.matches&&!app.speed&&!root.classList.contains('guiding')){
    if(!speedPicker.isConnected)el('speed').prepend(speedPicker);
  }else if(speedPicker.isConnected)speedPicker.remove();
  root.classList.toggle('placing',!!app.place||!!app.order);
  if(cameraOpen&&(!active()||root.matches('.busy,.cardup,.hudoff')||el('screen').classList.contains('on')))toggleCamera(false);
  syncPocket(root);
  const learn=el('nav-learn');
  learn.classList.toggle('studying',progress>=0);
  learn.style.setProperty('--progress',Math.round(progress*100)+'%');
  learn.setAttribute('aria-label',research?'Learn, '+research+', '+Math.round(progress*100)+'% complete':'Learn');
  const sheet=el('sheet');
  if(kind!==previous){
    if(kind&&previous&&!reduce.matches)
      sheet.animate([{opacity:.75,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:145,easing:'ease-out'});
    previous=kind;
  }
  el('top').inert=el('screen').classList.contains('on')||root.matches('.hudoff:not(.busy,.cardup)')&&phone.matches;
}
export function rotateCompass(){
  if(phone.matches&&active()&&controls().firstElementChild){
    const angle=Math.round((view.yaw-.5)*180/Math.PI);
    if(angle!==bearing){
      controls().style.setProperty('--bearing',-angle+'deg');
      bearing=angle;
    }
  }
}
