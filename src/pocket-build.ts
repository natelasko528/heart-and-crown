import './pocket-build.css';
import { B, BUILD_ORDER, type BType } from './sim/data';

// Match the phone's swipe tray. Keep the desktop grid in its original order.
const shelf=matchMedia('(max-width:599px), (orientation:landscape) and (max-height:499px)');
const groups: [string,BType[]][]=[
  ['Village',['cottage','farm','lumber']],
  ['Supply',['quarry','mine','granary']],
  ['Defense',['barracks','wall','tower']],
  ['Town',['market','harbor','infirmary']],
  ['Study',['monastery','university','cathedral']]
];
export const sectionBands = '<div id="build-bands" aria-hidden="true">'+groups.map(([label])=>`<span>${label}</span>`).join('')+'</div>';
const grouped=groups.flatMap(([,types])=>types);
// Keep future buildings reachable until they have a section of their own.
grouped.push(...BUILD_ORDER.filter(t=>!grouped.includes(t)));
export function shelfOrder(){
  return shelf.matches&&!document.documentElement.classList.contains('wide')?grouped:BUILD_ORDER;
}

export function buildSections(ready:number){
  return `<span class="build-ready" title="Unlocked and affordable">${ready} affordable</span>
    <build-sections role="group" aria-label="Jump to buildings">
    ${groups.map(([label,types])=>`<button type="button" aria-label="${label} · ${types.map(t=>B[t].name).join(', ')}" aria-controls="cards" data-first="${types[0]}">${label}</button>`).join('')}
    </build-sections>`;
}

// The simulation can refresh prices or unlock a new card while the tray
// is open. Attach to the new row, not the previous game or its scroll offset.
class BuildSections extends HTMLElement {
  private row?:HTMLElement;
  private bands?:HTMLElement;
  private active?:HTMLButtonElement;
  private jump?:{target:HTMLButtonElement;left:number};
  private resize=new ResizeObserver(()=>this.sync());
  private sync=()=>{
    const row=this.row;
    if(!row?.clientWidth)return;
    const first=row.firstElementChild as HTMLElement;
    if(this.jump&&Math.abs(this.jump.left-row.scrollLeft)>1)this.jump=undefined;
    const chosen=this.jump?.target??[...this.querySelectorAll('button')].reverse().find(b=>{
      const card=row.querySelector<HTMLElement>('#card-'+b.dataset.first);
      return card&&card.offsetLeft-first.offsetLeft<=row.scrollLeft+card.offsetWidth*.5;
    });
    // Project each visible group onto a single caption, including partial
    // groups at the ends. Keep card count and swipe positions unchanged.
    const bands=this.bands;
    if(bands?.offsetWidth){
      const stride=(row.children[1] as HTMLElement).offsetLeft-first.offsetLeft;
      const gap=stride-first.offsetWidth;
      let from=-row.scrollLeft;
      groups.forEach(([,types],i)=>{
        const to=from+types.length*stride;
        const left=Math.max(0,from),right=Math.min(row.clientWidth,to-gap);
        const band=bands.children[i] as HTMLElement;
        band.hidden=right-left<55;
        band.classList.toggle('current',!band.hidden&&types[0]===chosen?.dataset.first);
        if(!band.hidden){
          band.style.left=left+'px';
          band.style.width=right-left+'px';
        }
        from=to;
      });
    }
    if(this.active===chosen)return;
    this.active=chosen;
    const current=groups.find(([,types])=>types[0]===chosen?.dataset.first);
    for(const card of row.querySelectorAll('.card')){
      card.classList.toggle('in-section',!!current?.[1].some(type=>card.id==='card-'+type));
    }
    for(const b of this.querySelectorAll('button')){
      if(b===chosen)b.setAttribute('aria-current','true');
      else b.removeAttribute('aria-current');
    }
  };
  connectedCallback(){
    this.row=this.closest('#sheet')?.querySelector<HTMLElement>('#cards')??undefined;
    if(!this.row)return;
    this.bands=this.closest('#sheet')?.querySelector<HTMLElement>('#build-bands')??undefined;
    this.resize.observe(this.row);
    this.row.addEventListener('scroll',this.sync,{passive:true});
    this.onclick=(event)=>{
      const button=(event.target as HTMLElement).closest('button');
      const row=this.row;
      if(!button||!row)return;
      const card=row.querySelector<HTMLElement>('#card-'+button.dataset.first);
      if(card){
        row.scrollTo({left:card.offsetLeft-(row.firstElementChild as HTMLElement).offsetLeft,behavior:'instant'});
        // A wide tray can show several groups at its rightmost stop.
        this.jump={target:button,left:row.scrollLeft};
        this.sync();
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
          const group=groups.find(([,types])=>types[0]===button.dataset.first);
          for(const type of group?.[1]??[]){
            row.querySelector('#card-'+type)?.animate([{transform:'translateY(2px)'},{transform:'translateY(-2px)'},{transform:'none'}],{duration:220});
          }
        }
      }
    };
    this.sync();
  }
  disconnectedCallback(){
    this.active=undefined;
    this.resize.disconnect();
    this.row?.removeEventListener('scroll',this.sync);
  }
}
if(!customElements.get('build-sections'))customElements.define('build-sections',BuildSections);
