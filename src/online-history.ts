import { app } from './app';
import { escapeText } from './court';
import { fmtTime, type State } from './sim/sim';
import { centerOn, clampCam } from './render';
import { active, homeZoom, pan, project, zoom } from './world/view';
import { DT } from './sim/data';
import { beaconClock, POST_RADIUS } from './online-dominion';
import { type Playback } from './online-journal';
import './online-history.css';

export function historyPanel(s:State){
  return `<details class="mh-history"><summary>Timeline · ${s.log.length} events</summary>
    <button data-room="download">Save command replay</button>
    <small>Includes both sides’ orders. No names, chat, voice or ally signals.</small>
    <ol>${s.log.map(e=>`<li><time>${fmtTime(e.t+1e-7)}</time>${escapeText(e.text)}</li>`).join('')}</ol>
    </details>`;
}

export function saveReplay(data:string){
  const file=new Blob([data],{type:'application/json'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(file);
  link.download='hearth-replay-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function beaconLayer(root:HTMLElement,s:State){
  if(!s.beaconControl)return ()=>{};
  const markers=s.beaconControl.posts.map((p,i)=>{
    const label=document.createElement('div');
    label.className='mh-beacon';
    label.textContent=String.fromCharCode(65+i);
    const ring=document.createElement('div');
    ring.className='mh-beacon-zone';
    root.prepend(ring,label);
    return {p,label,ring};
  });
  return ()=>{
    const [ox,oy]=project(0,0),[ax,ay]=project(1,0),[bx,by]=project(0,1);
    const r=POST_RADIUS/50;
    for(const {p,label,ring} of markers){
      const [x,y]=project(p.x+.5,p.y+.5);
      ring.style.transform='matrix('+[(ax-ox)*r,(ay-oy)*r,(bx-ox)*r,(by-oy)*r,x-50,y-50].join(',')+')';
      label.style.transform='translate('+Math.round(x-14)+'px,'+Math.round(y-14)+'px)';
      const owner=String(p.owner);
      if(label.dataset.owner===owner)continue;
      label.dataset.owner=owner;
      ring.style.color=label.style.background=p.owner>=0?s.kingdoms[p.owner].color:p.owner===-2?'#952f1e':'#132626';
    }
  };
}

export function beaconBrief(s:State){
  return !s.beaconControl?'':`<div class="mq-goal">
    <b>Dominion · ${beaconClock(s)}</b>
    <span>Keep troops or a general within ${POST_RADIUS} tiles of two beacons for three uninterrupted minutes. Another ruler in the circle contests it, including an ally. Conquest and prestige still count.</span>
    <div class="mh-beacon-list">${s.beaconControl.posts.map((p,i)=>
      `<button data-match="beacon:${i}">${String.fromCharCode(65+i)} · ${p.owner<0?p.owner===-2?'Contested':'Open':escapeText(s.kingdoms[p.owner].name)}</button>`
    ).join('')}</div></div>`;
}

// Spectating never creates a SeatLink or mounts order controls.
export function watch(root:HTMLElement,record:Playback,exit:()=>void,onError:()=>void){
  const s=record.state;
  const panel=document.createElement('div');
  panel.className='mh mh-watch';
  panel.innerHTML=`<header><b>Replay</b><span role="status"></span><button data-watch="close">Leave</button></header>
    <footer><button data-watch="pause">Pause</button><button data-watch="speed">1×</button>
    <button data-watch="seat"></button><button data-watch="next">Next event</button></footer>`;
  root.replaceChildren(panel);
  const beacons=beaconLayer(panel,s);
  const seat=panel.querySelector<HTMLButtonElement>('[data-watch=seat]')!;
  const status=panel.querySelector('span')!;
  const pause=panel.querySelector<HTMLButtonElement>('[data-watch=pause]')!;
  let speed=1,paused=false,last=performance.now(),elapsed=0,skip=false;
  let event=s.log[s.log.length-1];
  app.cam.z=active()?homeZoom():1;
  function focus(){
    const k=s.kingdoms[app.onlineSeat];
    seat.textContent=k.name;
    centerOn(k.hx,k.hy,.49);
  }
  focus();
  let drag:{id:number;x:number;y:number}|undefined;
  panel.onpointerdown=e=>{
    if(e.target!==panel||!e.isPrimary)return;
    panel.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  panel.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    pan(drag.x-e.clientX,drag.y-e.clientY);clampCam();
    drag.x=e.clientX;drag.y=e.clientY;
  };
  panel.onlostpointercapture=panel.onpointercancel=panel.onpointerup=e=>{
    if(drag?.id===e.pointerId)drag=undefined;
  };
  panel.onwheel=e=>{
    e.preventDefault();
    zoom(e.clientX,e.clientY,Math.exp(Math.max(-.5,Math.min(.5,-e.deltaY*.002))));
    clampCam();
  };
  panel.addEventListener('click',e=>{
    const b=(e.target as Element).closest('button');
    if(!b)return;
    switch(b.dataset.watch){
      case 'close':exit();break;
      case 'seat':app.onlineSeat=(app.onlineSeat+1)%record.journal.players;focus();break;
      case 'pause':paused=!paused;skip=false;pause.textContent=paused?'Play':'Pause';break;
      case 'speed':speed=speed===8?1:speed*2;b.textContent=speed+'×';break;
      case 'next':skip=true;paused=false;event=s.log[s.log.length-1];break;
    }
  });
  return ()=>{
    try{
      const now=performance.now();
      if(!paused)elapsed+=Math.min(.6,(now-last)/1000)*speed;
      last=now;
      while(!record.complete&&!paused&&(elapsed>=DT||skip)&&performance.now()-now<12){
        record.step();elapsed=Math.max(0,elapsed-DT);
        if(skip&&s.log[s.log.length-1]!==event){skip=false;paused=true;pause.textContent='Play'}
      }
      if(record.complete){
        if(!s.over)throw new Error('Incomplete replay');
        pause.disabled=true;
        panel.querySelectorAll<HTMLButtonElement>('[data-watch=next],[data-watch=speed]').forEach(b=>b.disabled=true);
      }
      const text=fmtTime(s.time+1e-7)+' · '+(s.over?.why??s.log[s.log.length-1]?.text??'');
      if(status.textContent!==text)status.textContent=text;
      beacons();
    }catch{onError()}
    return Math.min(DT-1e-6,elapsed);
  };
}
