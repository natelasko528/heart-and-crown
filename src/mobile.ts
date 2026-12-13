import { app } from './app';
import { sfx } from './audio';
import { active, view } from './world/view';

const phone=matchMedia('(max-width:599px)');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const el=(id:string)=>document.getElementById(id)!;
const icons:Record<string,string>={
  build:'<path d="M7 20v-8l-3 2-2-3 9-8h2l9 8-2 3-3-2v8h-4v-5h-2v5Z"/><path d="m7 12 5-4 5 4M4 21h16"/>',
  army:'<path d="M12 2 3.5 5v6c0 4 3.6 8.6 8.5 11 4.9-2.4 8.5-7 8.5-11V5Z"/><path d="M12 5.5 7 7.4v3.4q0 4.2 5 7.5 5-3.3 5-7.5V7.4ZM12 6v12"/>',
  learn:'<path d="M12 6q-4-3-10-2v15q6-1 10 2 4-3 10-2V4q-6-1-10 2Zm0 0v15"/><path d="M5 8q2-.1 4 1m-4 3q2-.1 4 1m6-4q2-1.1 4-1m-4 5q2-1.1 4-1"/>',
  realm:'<path d="m2 7 5.7 4L12 4l4.3 7L22 7l-3 10H5Zm3.4 13h13.2M10.7 13l1.3-1.5 1.3 1.5-1.3 1.5Z"/><circle cx="12" cy="3.5" r="1"/>',
  menu:'<path d="M3 5.5h18M3 12h18M3 18.5h18"/><path d="m10 5.5 2-2 2 2-2 2ZM10 12l2-2 2 2-2 2Zm0 6.5 2-2 2 2-2 2Z" fill="currentColor"/>',
  home:'<path d="M3 21V11L2 9V5h3v2h3V5h2v5h4V5h2v2h3V5h3v4l-1 2v10h-7v-4a2 2 0 0 0-4 0v4ZM6 12v2m12-2v2M12 9V2l5 1.5-5 2"/>',
  compass:'<circle cx="12" cy="12" r="9"/><path d="m16.5 7.5-2.6 6.4-6.4 2.6 2.6-6.4Zm-6.4 2.6 3.8 3.8M12 1v4m0 14v4M1 12h4m14 0h4"/>',
  view:'<path d="M2 12Q12-2 22 12 12 26 2 12Z"/><circle cx="12" cy="12" r="3.7"/>',
  flag:'<path d="M5 22V3m0 1q4-2 8 0t8 0v10q-4 2-8 0t-8 0Z"/>',
  box:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/><circle cx="12" cy="12" r="2"/>',
};
const glyph=(k:string)=>'<svg aria-hidden="true" focusable="false" class="herald" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65">'+icons[k]+'</svg>';
let cameraOpen=false;
const controls=()=>el('camera-toggle');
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
export function syncSheetControls() {
  const tray = el('sheet');
  const more = el('sheet-scroll') as HTMLButtonElement | null;
  if (more) {
    const atEnd = tray.scrollTop + tray.clientHeight >= tray.scrollHeight - 3;
    // On narrow screens Army has a dedicated Details button and Build pages horizontally.
    const specialized = phone.matches && ['army','build'].includes(tray.dataset.panel ?? '');
    // Ignore bottom padding and the fade when the final line is already visible.
    const end = tray.lastElementChild!.getBoundingClientRect().bottom + tray.scrollTop;
    more.hidden = specialized || tray.scrollHeight <= tray.clientHeight + 3 ||
      end <= tray.getBoundingClientRect().bottom + 1;
    const label = atEnd ? 'Top ↑' : 'More ↓';
    if (more.textContent !== label) more.textContent = label;
  }
  const row = el('cards');
  if (row && phone.matches) {
    const [prev, next] = tray.querySelectorAll<HTMLButtonElement>('.shelf-controls button');
    if (prev) prev.disabled = row.scrollLeft <= 1;
    if (next) next.disabled = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
    const count = el('shelf-page');
    if (count && row.clientWidth) {
      const perPage = Number(getComputedStyle(row).getPropertyValue('--count')) || 3;
      const pages = Math.ceil(row.childElementCount / perPage);
      const current = next?.disabled ? pages : Math.min(pages, 1 + Math.round(row.scrollLeft / row.clientWidth));
      const text = current + ' / ' + pages;
      if (count.textContent !== text) count.textContent = text;
    }
  }
}
export function initMobile(){
  for(const name of ['build','army','learn','realm','menu','home','armyall','boxq','hud','camera-toggle','hide-hud']){
    const button=el(['build','army','learn','realm','menu'].includes(name)?'nav-'+name:name);
    const key:Record<string,string>={'camera-toggle':'compass',hud:'view','hide-hud':'view',armyall:'flag',boxq:'box'};
    button.insertAdjacentHTML('afterbegin',glyph(key[name]??name));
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
  phone.addEventListener('change',()=>{toggleCamera(false);app.ui++});
  window.addEventListener('hc-camera',()=>toggleCamera(false));
}
let previous='',bearing=0;
export function syncHud(kind:string,progress:number,research:string) {
  const root=el('app');
  const hidden=root.classList.contains('hudoff');
  el('hud').setAttribute('aria-pressed',String(hidden));
  el('hud').setAttribute('aria-label',hidden?'Show controls':'Hide interface');
  const tutorial=app.s?.tut??-1;
  root.classList.toggle('guiding',tutorial>=0&&tutorial<12);
  root.classList.toggle('placing',!!app.place||!!app.order);
  if(cameraOpen&&(!active()||root.matches('.busy,.cardup,.hudoff')||el('screen').classList.contains('on')))toggleCamera(false);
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
