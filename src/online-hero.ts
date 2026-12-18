import { app } from './app';
import { sfx } from './audio';
import { fieldImpact, fieldMessage, leaveGeneral, showRoomField, updateRoomField } from './hero';
import { pov } from './hero-view';
import type { Order } from './online-match';
import { haptic } from './platform';
import { duel } from './sim/duel';
import { unavailable } from './sim/generals';
import type { State } from './sim/sim';
import { battleTime } from './world/time';
import { prepare3D, view } from './world/view';
import './online-hero.css';

const heading=(yaw:number)=>Math.round(Math.atan2(Math.sin(yaw),Math.cos(yaw))*1000);

export function roomHero(hud:HTMLElement,s:State,seat:number,send:(o:Order)=>void,notice:(message:string)=>void){
  const g=s.generals![seat];
  let phase:'map'|'loading'|'waiting'|'field'='map';
  let destroyed=false, requestedAt=0, lastFrame=0;
  let lastMove={tick:-1,dx:0,dy:0,yaw:0}, lastSwing=-100;
  let heard={attack:-100,shield:-100,parry:-100,hit:-100,hurt:-100,rally:0,guards:0};
  const wait=document.createElement('dialog');
  wait.className='mh-field-wait';
  wait.innerHTML='<span role="status">Loading first person…</span><button type="button">Back to map</button>';
  wait.querySelector('button')!.onclick=()=>back();
  wait.oncancel=e=>{e.preventDefault();back()};

  function enter(){
    if(phase!=='map' || destroyed)return;
    const why=unavailable(s,seat);
    if(why)return notice(why);
    if(view.failed)return notice('First person needs WebGL 2. Map orders are available.');
    phase='loading';
    wait.querySelector('span')!.textContent='Loading first person…';
    hud.append(wait);
    wait.showModal();
    // Keep the map in its current renderer through loading and host approval.
    // Otherwise a 2D guest stalls on a full 3D map before their first frame.
    void prepare3D(false,true);
  }
  function finish(){
    const release=phase==='waiting'||phase==='field';
    phase='map';
    hud.hidden=false;
    wait.close();
    wait.remove();
    if(view.field){view.field=false;void prepare3D()}
    if(!destroyed && release && !unavailable(s,seat))send({kind:'hero',action:'leave'});
  }
  function back(){
    if(phase==='map')return false;
    if(phase==='field')leaveGeneral();
    else finish();
    return true;
  }
  function action(id:string,yaw:number){
    if(phase!=='field' || unavailable(s,seat))return;
    if(id==='rally')send({kind:'rally'});
    else if(id==='guard')send({kind:'hero',action:'guard'});
    else if(id==='shield'||id==='strike'){
      if(id==='strike'){
        if(lastSwing===s.tick)return;
        lastSwing=s.tick;
      }
      send({kind:'hero',action:id,yaw:heading(yaw)});
    }else if(id==='pause')fieldMessage('The match clock keeps running.');
  }
  function drive(x:number,y:number,angle:number,held:boolean){
    if(phase!=='field')return;
    const d=duel(s,seat);
    if(!d || unavailable(s,seat))return;
    const k=100/Math.max(1,Math.hypot(x,y));
    const dx=Math.round(x*k), dy=Math.round(y*k), yaw=heading(angle);
    const moving=!!(dx||dy), stopped=!moving&&!!(lastMove.dx||lastMove.dy);
    const changed=dx!==lastMove.dx || dy!==lastMove.dy || yaw!==lastMove.yaw;
    // Camera look remains local and smooth. Send changes at most once per
    // simulation tick, with an immediate stop on release or loss of focus.
    if(stopped || (changed && lastMove.tick!==s.tick) || s.tick-lastMove.tick>=(moving?3:10)){
      lastMove={tick:s.tick,dx,dy,yaw};
      send({kind:'hero',action:'drive',dx,dy,yaw});
    }
    if(held && !d.queued && s.tick-lastSwing>=3 && d.ready<=s.time+.21)action('strike',angle);
  }
  function effects(){
    const d=duel(s,seat)!;
    if(d.started>heard.attack){heard.attack=d.started;sfx.heroAttack(d.index)}
    if(d.shieldUp>heard.shield){heard.shield=d.shieldUp;sfx.heroDefend(false)}
    if(d.defended>heard.parry){
      heard.parry=d.defended;
      if(d.perfect){sfx.heroDefend(true);fieldMessage('Timed block · Counter now');haptic(14)}
      else sfx.heroContact(0,true);
    }
    if(g.hurtAt>heard.hurt){
      heard.hurt=g.hurtAt;
      if(g.hurtAt!==d.defended)sfx.heroHurt();
    }
    if(g.rallyUntil>heard.rally){
      heard.rally=g.rallyUntil;pov.signal=battleTime(s);sfx.horn();fieldMessage('Rally · Morale rising within 4 tiles');
    }
    if(g.guards.length!==heard.guards){
      heard.guards=g.guards.length;
      fieldMessage(heard.guards?heard.guards+' in your escort':'Escort released');
    }
    if(d.contact>heard.hit){
      heard.hit=d.contact;
      if(!d.hit){fieldMessage('Face a nearby enemy to strike.');return}
      sfx.heroContact(d.index,d.hit.blocked);
      haptic(d.index===2?18:9);
      const label=d.hit.down?'Defeated':d.hit.blocked?'Guarded':d.counter?'Counter':d.index===2?'Finisher':'Hit';
      fieldImpact(label+'  −'+Number(d.hit.damage.toFixed(1)));
      fieldMessage(d.hit.camp && d.hit.down?'Bandit camp destroyed':'');
    }
  }
  function update(){
    if(phase==='map')return false;
    if(s.over || !s.kingdoms[seat].alive || app.s!==s){back();return false}
    const now=performance.now();
    const why=unavailable(s,seat) || (view.failed?'First person unavailable. Returned to the map.':'');
    if(why){back();notice(why);return false}
    if(phase==='loading'){
      if(view.pending || !view.world)return true;
      phase='waiting';requestedAt=now;
      wait.querySelector('span')!.textContent='Taking command…';
      send({kind:'hero',action:'enter'});
    }
    if(phase==='waiting'){
      if(!duel(s,seat)){
        if(now-requestedAt<8000)return true;
        back();notice('Could not take command. Check your connection.');return false;
      }
      wait.close();
      wait.remove();
      hud.hidden=true;
      view.field=true;
      void prepare3D();
      phase='field';
      lastMove={tick:s.tick,dx:0,dy:0,yaw:heading(g.yaw)};
      lastSwing=-100;
      lastFrame=now;
      heard={attack:-100,shield:-100,parry:-100,hit:-100,hurt:g.hurtAt,rally:g.rallyUntil,guards:g.guards.length};
      if(!showRoomField(s,{seat,drive,action,leave:finish})){finish();return false}
    }
    if(!duel(s,seat)){
      back();notice('Direct control expired. Returned to the map.');return false;
    }
    updateRoomField(s,Math.min(.1,(now-lastFrame)/1000));
    lastFrame=now;
    effects();
    return true;
  }
  return {enter,back,update,active:()=>phase!=='map',
    notice(message:string){
      if(phase==='map')return false;
      if(phase==='field')fieldMessage(message);
      else wait.querySelector('span')!.textContent=message;
      return true;
    },
    destroy(){destroyed=true;back()}
  };
}
