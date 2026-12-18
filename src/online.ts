import { app, img } from './app';
import { escapeText as esc } from './court';
import { defaultMinutes, defaults, validRules, type MatchRules, createMatch, tickMatch, applyOrder, matchDigest, type Order } from './online-match';
import { MatchPlayback, renderRemainder } from './online-time';
import { matchHud } from './online-hud';
import { chatProtocol } from './chat-protocol';
import { roomChat } from './online-chat';
import { SeatLink, inviteKey, parseKey } from './online-wire';
import { resetVisuals } from './render';
import { setAngles } from './world/view';
import { DT } from './sim/data';
import { sfx } from './audio';
import { isNative } from './platform';
import './online.css';

type Seat={wire:SeatLink;name:string;seat:number;ready:boolean;allow:number;reset:number;warned?:number};
const validName=(v:unknown):v is string=>typeof v==='string' && /^[\p{L}\p{N} .'-]{1,20}$/u.test(v) && !!v.trim();
const displayCode=(key:string)=>key.match(/.{4}/g)!.join('-');
const button=(id:string,label:string,go=false)=>'<button class="btn'+(go?' go':'')+'" data-room="'+id+'">'+label+'</button>';
const clean=(key:string)=>'<input id="seat-code" maxlength="500" spellcheck="false" autocomplete="off" autocapitalize="characters" placeholder="Paste a code or invite link" value="'+esc(key).replace(/"/g,'&quot;')+'">';
const wireName=(wire:SeatLink)=>wire.stalled?'Reconnecting…':wire.direct?'Direct':'Relay';
const rosterOK=(v:unknown):v is string[]=>Array.isArray(v)&&v.length>=2&&v.length<=4&&v.every(validName);

export function openOnline(exit:()=>void,code=''){
  const root=document.createElement('div');
  root.id='online';
  root.style.setProperty('--hall','url('+new URL(img('screen_title'),document.baseURI).href+')');
  const game=document.getElementById('app')!;
  game.append(root); game.classList.add('online');
  let closed=false,host=false,name='',state:ReturnType<typeof createMatch>|undefined;
  let hud:ReturnType<typeof matchHud>|undefined, invite:SeatLink|undefined;
  let players:Seat[]=[], names:string[]=[], tickTimer=0;
  let chat:ReturnType<typeof chatProtocol>|undefined;
  let durationChosen=false;
  let rules:MatchRules={...defaults};
  let playback = new MatchPlayback();
  // Only the most recent Guard or Patrol reply may update the field controls.
  // Correlation stays outside the replayed order and never identifies a seat.
  let serial=0, pending:{id:number; reply:(ok:boolean)=>void}|undefined;
  function acknowledge(id:unknown,ok:boolean){
    if(!pending||id!==pending.id)return;
    const {reply}=pending;
    pending=undefined;
    reply(ok);
  }
  let advanceHost: ((now: number) => void) | undefined;
  let hostTickAt = Infinity;
  let phase:'home'|'host'|'guest'|'match'|'closed'='home';
  const byId=(id:string)=>root.querySelector<HTMLElement>('#'+id);
  const input=(id:string)=>root.querySelector<HTMLInputElement>('#'+id)?.value.trim()??'';
  function note(value:string){
    const el=byId('room-note');
    if(!el)return;
    el.textContent=value;
    if(value && phase==='home')el.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function page(title:string,body:string){
    root.innerHTML='<div class="lodging"><section class="room-card"><header><img src="'+img('diff_2')+'" alt=""><div><small>Hearth &amp; Crown</small><h1>'+title+'</h1></div></header>'+body+
    '<div id="room-note" role="status"></div></section></div>';
    root.querySelector('.lodging')!.scrollTop=0;
  }
  function reset(){
    chat?.destroy();chat=undefined;
    playback = new MatchPlayback(); hostTickAt = Infinity; advanceHost = undefined;
    clearInterval(tickTimer);invite?.close();invite=undefined;
    for(const p of players){
      if(host && state?.over)p.wire.flush();
      else p.wire.close();
    }
    pending=undefined;
    lastWait='';lastSeat=0;players=[];names=[];hud?.destroy();hud=undefined;
    root.removeAttribute('data-link');
    state=undefined;app.s=null;app.onlineSeat=0;app.speed=1;
  }
  function home(info=''){
    reset();phase='home';
    if(isNative() || !/^https?:$/.test(location.protocol)){
      page('Private skirmishes','<p>Open <b>heart-and-crown.vercel.app</b> in a browser to host or join a live match. Your offline campaigns stay here.</p>'+button('exit','Back to title'));
      return;
    }
    page('Multiplayer','<p><b>2–4 human players · Private match</b><br>Compete for the crown or team up against AI kingdoms. Negotiate alliances, send aid and open trade routes.</p>'+
      '<label>Commander name · up to 20 characters<input id="seat-name" maxlength="20" autocomplete="off" placeholder="Optional" value="'+esc(name)+'"></label>'+
      (code?'':'<div class="room-actions">'+button('host','Host a match',true)+'</div>')+
      '<label>Invitation'+clean(code)+'</label>'+button('join','Join match',!!code)+
      (code?button('clear','Host a different match'):'')+
      '<p class="room-fine">Live matches have no save slots. The host must stay in the game. WebRTC can share your network address with players. Play with trusted friends. Each device simulates the whole map, including hidden troops. The host relays all text, including ally messages, and voice invitations. Voice is optional and connects directly to other participants.</p>'+
      button('exit','Back to title'));
    root.querySelector('.room-card')!.classList.add('room-home');
    note(info);
  }
  function finish(why:string,desync=false){
    if(closed||phase==='closed'||(state?.over&&!desync))return;
    reset();phase='closed';
    page('Match closed','<p>'+esc(why)+'</p><p>Your saved realms are unchanged.</p>'+button('clear','Multiplayer',true)+button('exit','Back to title'));
  }
  function leave(){
    if(closed)return;
    closed=true;reset();root.remove();game.classList.remove('online');
    window.removeEventListener('pagehide',onHide);exit();
  }
  function onHide(){
    if(closed)return;
    if(state?.over){
      for(const p of players)p.wire.close();
    }else finish('This window left the match.');
  }
  window.addEventListener('pagehide',onHide);
  function roster(){
    const list=byId('room-list');if(!list)return;
    const labels=host?[name,...players.map(p=>p.name)]:names;
    const coop=rules.mode==='coop';
    const map=rules.layout==='classic'?'Valley':'Straits';
    const level=['Squire','Knight','King'][rules.difficulty];
    const n=labels.length;
    byId('seat-count')!.textContent=n+' / 4 humans'+(coop?' · '+(n>1?n+' AI kingdoms':'1 AI per player'):' · Versus');
    if(host){
      for(const el of root.querySelectorAll<HTMLElement>('[data-mode]'))
        el.setAttribute('aria-pressed',String(el.dataset.mode===rules.mode));
      byId('level')!.hidden=!coop;
      byId('room-plan')!.textContent=coop?'Each team shares scout vision. Defeat all AI keeps or lead on team prestige.':'One crown. Form temporary alliances. Win by conquest or prestige.';
    }else{
      byId('room-plan')!.textContent=(coop?'Co-op vs AI · '+level+' · Team victory':'Versus · Individual victory')+' · '+map+' · '+rules.minutes+' min';
    }
    list.innerHTML=labels.map((n,i)=>'<li><img alt="" src="'+img('banner_'+i)+'"><b>'+(i+1)+'. '+esc(n)+'</b><small>'+
      (i===0?'Host':host?'<span data-peer="'+(i-1)+'">'+wireName(players[i-1].wire)+'</span>':'Ready')+
      '</small>'+(host&&i?'<button aria-label="Remove '+esc(n)+'" data-room="drop:'+i+'">Remove</button>':'')+'</li>').join('');
    const start=root.querySelector<HTMLButtonElement>('[data-room="start"]');
    if(start)start.disabled=!players.length;
    if(host)for(const p of players)p.wire.send({t:'roster',names:labels,rules:{...rules}});
  }
  function offer(){
    invite?.close();invite=undefined;
    const entry=byId('room-invite');if(!entry)return;
    if(players.length>=3){entry.textContent='All four seats are filled.';return}
    const key=inviteKey();
    entry.innerHTML='<label>Invite code · 1 guest · 5 min<input id="invite" readonly value="'+displayCode(key)+'"></label>'+
      '<div class="room-actions">'+button('copy','Copy link')+button('code','Copy code')+button('rotate','Renew')+'</div>'+
      '<p class="room-fine">Send the new code to the next friend after each join.</p>';
    const seat:Seat={wire:null!,seat:-1,name:'',ready:false,allow:0,reset:0};
    const wire=invite=seat.wire=new SeatLink(true,key,{
      ready:()=>{},
      message:data=>receive(seat,data),
      chat:data=>{if(players.includes(seat)&&seat.ready)chat?.receive(seat.seat,data)},
      failed:why=>{
        if(invite===wire){invite=undefined;entry.innerHTML=button('rotate','Create new invite');note(why)}
        else lost(seat);
      }
    });
  }
  function hostRoom(){
    host=true;phase='host';
    durationChosen=false;
    rules={...defaults};
    page('War council',`
      <div class="room-rules">
        <div class="room-modes" role="group" aria-label="Match mode">
          <button data-mode="versus" data-room="versus"><img alt="" src="${img('ui_war')}">Versus</button>
          <button data-mode="coop" data-room="coop"><img alt="" src="${img('ui_pact')}">Co-op vs AI</button>
        </div>
        <p id="room-plan"></p>
        <div class="room-options">
          <label>Map<select id="map-type"><option value="classic">Valley</option><option value="straits">Straits</option></select></label>
          <label>Time<select id="duration"><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option></select></label>
          <label id="level">AI level<select id="difficulty"><option value="0">Squire</option><option value="1" selected>Knight</option><option value="2">King</option></select></label>
        </div>
      </div>
      <div class="room-roster"><strong id="seat-count"></strong><ol id="room-list"></ol></div>
      <div id="room-invite"></div>
      <div class="room-actions">${button('cancel','Leave')}<button class="btn go" data-room="start" disabled>Start match</button></div>`);
    byId('room-plan')!.parentElement!.addEventListener('change',e=>{
      if(e.target===byId('duration'))durationChosen=true;
      const next={...rules,layout:input('map-type'),minutes:Number(input('duration')),difficulty:Number(input('difficulty'))};
      if(validRules(next)){rules=next;roster()}
    });
    const actions=root.querySelector('.room-card > .room-actions')!;
    const footer=document.createElement('footer');
    actions.replaceWith(footer);
    footer.append(byId('room-note')!,actions);
    roster();offer();
  }
  function join(key:string){
    host=false;phase='guest';
    page('War council','<p id="room-plan" role="status"></p><strong id="seat-count"></strong><ol id="room-list"></ol><p id="waiting">Connecting to the host…</p>'+button('cancel','Leave room'));
    const seat:Seat={wire:null!,seat:0,name:'',ready:false,allow:0,reset:0};
    players.push(seat);
    seat.wire=new SeatLink(false,key,{
      ready:()=>{seat.wire.send({t:'hello',name});},
      chat:data=>{if(players.includes(seat))chat?.receive(0,data)},
      message:data=>receive(seat,data),
      failed:why=>{
        // The last packet can contain both the result and a goodbye.
        playback.flush();
        if(phase==='guest')home(why==='The other player left.'?'This seat closed. Ask the host for a fresh code.':why);
        else finish('The host disconnected. Start a new match to play again.');
      }
    });
  }
  function lost(p:Seat){
    if(!players.includes(p))return;
    if(phase==='host'){
      players=players.filter(v=>v!==p);roster();if(!invite)offer();
      note(p.name+' left the council.');
    } else if(state && !state.over) {
      commit(p.seat,{kind:'surrender'});
      hud?.notice(p.name+' disconnected.');
    }
  }
  function start(){
    if(!players.length||players.some(p=>p.wire.stalled))return note('Wait for players to reconnect or remove them.');
    invite?.close();invite=undefined;
    const seed=crypto.getRandomValues(new Uint32Array(1))[0]||1;
    names=[name,...players.map(p=>p.name)];
    players.forEach((p,i)=>{p.seat=i+1;p.wire.send({t:'start',seat:p.seat,seed,names,rules})});
    begin(seed,0);
  }
  function begin(seed:number,seat:number){
    // Allow time for first-time shader compilation before the shared clock starts.
    for(const player of players)player.wire.loading(true,names.length);
    state=createMatch({seed,players:names.length,...rules});phase='match';
    app.onlineSeat=seat;app.s=state;app.speed=1;
    setAngles();resetVisuals();root.replaceChildren();
    const current=state;
    chat=chatProtocol(current,seat,(to,data,received)=>{
      if(current!==state||current.over)return false;
      const peer=host?players[to-1]:players[0];
      return peer?.seat===to&&peer.wire.sendChat(data,received);
    },out=>roomChat(root,current,seat,names,out));
    hud=matchHud(root,state,seat,(order,reply)=>{
      if(host){
        const ok=commit(0,order);
        reply?.(!!ok);
      }else if(players[0].wire.stalled){
        hud?.notice('Reconnecting. Try again shortly.');reply?.(false);
      }else{
        if(reply)pending={id:++serial,reply};
        players[0].wire.send({t:'order',order,request:reply?serial:undefined});
        if(order.kind!=='hero'&&!players[0].wire.direct)hud?.notice('Order sent…');
      }
    },leave,names);
    if(!host){players[0].wire.send({t:'ready'});return}
    const starting=performance.now();
    let last=starting,elapsed=0;
    // Drive due ticks before drawing, so the interval's scheduling jitter
    // never holds a pose at the end of its stride. The timer also runs when
    // the host browser suspends animation frames in a background tab.
    advanceHost=(now)=>{
      const s=state;
      if(!s||s.over)return;
      if(now-starting>60000){
        for(const p of players)if(!p.ready && p.wire.connected){p.wire.close();lost(p)}
        if(s.over)return;
      }
      if(waitingForContact()){last=now;return}
      elapsed+=Math.min(.8,(now-last)/1000);last=now;
      if(elapsed<DT)return;
      while(elapsed>=DT && !s.over){tickMatch(s);elapsed-=DT}
      hostTickAt=now-elapsed*1000;
      broadcast({t:'tick',tick:s.tick,digest:s.tick%25===0||s.over?matchDigest(s):undefined});
    };
    tickTimer=window.setInterval(()=>advanceHost?.(performance.now()),50);
  }
  function broadcast(data:unknown){
    for(const p of players){
      p.wire.send(data);
      if(state?.over)p.wire.flush();
    }
  }
  const waitingForContact=()=>players.find(p=>state?.kingdoms[p.seat]?.alive&&p.wire.connected&&(!p.ready||p.wire.stalled));
  function commit(seat:number,order:unknown,request?:number){
    if(!state||state.over)return;
    // A stopped clock cannot be a free planning turn for the host. Only
    // conceding or releasing first-person control is safe during the pause.
    const candidate=order as Order|null;
    const release=candidate?.kind==='surrender'||candidate?.kind==='hero'&&candidate.action==='leave';
    const waiting=!release&&waitingForContact();
    const why=waiting?(waiting.ready?'Match paused. Retry when everyone reconnects.':'Wait for everyone to load.'):applyOrder(state,seat,order);
    if(why){
      if(!seat)hud?.notice(why);
      else players[seat-1]?.wire.send({t:'denied',why,request});
      return;
    }
    const accepted={t:'accepted',tick:state.tick,seat,order,request,digest:state.over?matchDigest(state):undefined};
    if((order as Order).kind==='signal'){
      // Map calls are UI events. Only the sender and eligible allies need
      // the coordinates. The host validates, sequences and rate-limits them.
      const recipients=state.signals![seat].recipients;
      for(const p of players)if(p.seat===seat||recipients.includes(p.seat))p.wire.send(accepted);
    }else broadcast(accepted);
    if(!seat&&(order as Order).kind!=='hero')sfx.tap();
    return true;
  }
  function receive(p:Seat,data:unknown){
    if(closed||!data||typeof data!=='object')return;
    const m=data as Record<string,unknown>;
    if(host){
      if(phase==='host'&&invite===p.wire&&m.t==='hello'&&validName(m.name)){
        const used=[name,...players.map(p=>p.name)].map(n=>n.trim().toLowerCase());
        p.name=m.name.trim();
        for(let suffix=2;used.includes(p.name.toLowerCase());suffix++){
          p.name=m.name.trim().slice(0,18).trim()+' '+suffix;
        }
        p.seat=players.length+1;players.push(p);invite=undefined;
        roster();offer();note(p.name+' joined.');return;
      }
      if(!state||!players.includes(p))return;
      if(m.t==='ready'){p.ready=true;p.wire.loading(false);return}
      if(m.t==='order'&&p.ready){
        // A reconnect can deliver a full batch of previously spaced taps.
        // Permit that burst, cap sustained work, and always process forfeits.
        const now=performance.now();
        p.allow=p.reset?Math.min(60,p.allow+(now-p.reset)*.016):60;
        p.reset=now;
        const request=typeof m.request==='number'&&Number.isSafeInteger(m.request)?m.request:undefined;
        if((m.order as Partial<Order>|null)?.kind==='surrender')commit(p.seat,m.order);
        else if(p.allow>=1){p.allow--;commit(p.seat,m.order,request)}
        // A pending post order must receive a definite outcome even in a burst.
        // Never infer rejection from a timeout while replay is catching up.
        else if(request!==undefined||!p.warned||now-p.warned>1000){
          p.warned=now;
          p.wire.send({t:'denied',request,why:'Too many orders at once. Wait a moment and try again.'});
        }
      }
      return;
    }
    if(m.t==='roster'&&phase==='guest'&&validRules(m.rules)&&rosterOK(m.names)){
      rules=m.rules;names=m.names;roster();byId('waiting')!.textContent='Joined. Waiting for the host to start.';return
    }
    if(m.t==='start'&&phase==='guest'&&validRules(m.rules)&&rosterOK(m.names)&&typeof m.seat==='number'&&Number.isInteger(m.seat)&&
      m.seat>=1&&m.seat<m.names.length&&typeof m.seed==='number'&&Number.isInteger(m.seed)&&m.seed>0&&m.seed<=0xffffffff){
      rules=m.rules;names=m.names;begin(m.seed,m.seat);return
    }
    if(!state||state.over)return;
    if(m.t==='standby'){
      if(typeof m.wait==='number'&&Number.isInteger(m.wait)&&m.wait>=0&&m.wait<=60&&
        typeof m.seat==='number'&&Number.isInteger(m.seat)&&m.seat>0&&m.seat<names.length)
        hud?.notice(m.wait?'Match paused · Waiting for '+names[m.seat]+' · '+m.wait+'s':'Match resumed',1500);
      return;
    }
    if(m.t==='denied' && typeof m.why==='string'){acknowledge(m.request,false);hud?.notice(m.why.slice(0,120));return}
    const match=state;
    playback.push(m.t==='tick',()=>{
      if(state===match && !match.over) replay(m);
    });
    // A surrender can end a game between ticks. Show the result immediately.
    if(m.t==='accepted' && m.digest!==undefined)playback.flush();
  }
  function replay(m:Record<string,unknown>){
    if(!state)return;
    // Compare the ending even if the local replay has already picked a winner.
    // A surrender can end a game without advancing the clock.
    const consistent=()=>m.digest===undefined?!state!.over:m.digest===matchDigest(state!);
    if(m.t==='tick'&&typeof m.tick==='number'&&Number.isInteger(m.tick)&&m.tick>=state.tick&&m.tick<=state.tick+20){
      players[0].wire.loading(false);
      while(state.tick<m.tick&&!state.over)tickMatch(state);
      if(state.tick===m.tick&&consistent())return;
    }
    if(m.t==='accepted'&&m.tick===state.tick&&typeof m.seat==='number'&&!applyOrder(state,m.seat,m.order)&&consistent()){
      if(m.seat===app.onlineSeat&&(m.order as Order).kind!=='hero'){acknowledge(m.request,true);hud?.notice('Order accepted');sfx.tap()}
      return;
    }
    finish('The two maps fell out of sync. Start a new room to play again.',true);
  }
  async function copy(link:boolean){
    if(!invite)return;
    const url=new URL('/multiplayer',location.origin);url.hash='join='+invite.code;
    const value=link?url.href:displayCode(invite.code);
    try{await navigator.clipboard.writeText(value);note(link?'Link copied. Share privately.':'Invitation copied.')}
    catch{(byId('invite') as HTMLInputElement)?.select();note('Copy the selected code and share it privately.')}
  }
  let removeReady=0;
  root.addEventListener('click',event=>{
    const action=(event.target as Element).closest<HTMLButtonElement>('[data-room]')?.dataset.room;
    if(!action)return;
    if(action==='exit'){leave();return}
    if(action==='clear'||action==='cancel'){code='';home();return}
    if(phase==='home'&&(action==='host'||action==='join')){
      const typed=input('seat-name');
      if(typed&&!validName(typed))return note('Use up to 20 letters, numbers, spaces, periods, apostrophes or hyphens.');
      if(!isSecureContext||!crypto.subtle)return note('Multiplayer requires HTTPS.');
      if(!navigator.onLine)return note('You are offline. Connect to play a live match.');
      name=typed||('Ruler '+inviteKey().slice(0,4));
      if(action==='host'){hostRoom();return}
      const key=parseKey(input('seat-code'));
      if(!key)return note('Use the full 24-character invitation from your host.');
      code=displayCode(key);join(key);return;
    }
    if(phase!=='host')return;
    if(action==='versus'||action==='coop'){
      if(action===rules.mode)return;
      rules={...rules,mode:action,minutes:durationChosen?rules.minutes:defaultMinutes(action)};
      (byId('duration') as HTMLSelectElement).value=String(rules.minutes);
      roster();return;
    }
    if(action==='rotate')offer();
    if(action==='code'||action==='copy')void copy(action==='copy');
    if(action==='start')start();
    if(action.startsWith('drop:')){
      // Removing a row moves the next guest under the same finger.
      if(performance.now()<removeReady)return;
      removeReady=performance.now()+500;
      const player=players[Number(action.split(':')[1])-1];
      if(player){player.wire.close();lost(player)}
    }
  });
  let refreshed=0,lastWait='',lastSeat=0;
  home();
  return {
    remainder(){
      if(!state||state.over)return 0;
      const now=performance.now();
      if(!host)return playback.advance(now);
      advanceHost?.(now);
      return renderRemainder(now,hostTickAt);
    },
    frame(){
      if(state?.over&&chat){chat.destroy();chat=undefined}
      hud?.update();
      if(performance.now()-refreshed<500)return;
      refreshed=performance.now();
      chat?.update();
      players.forEach((p,i)=>{
        const span=root.querySelector('[data-peer="'+i+'"]');
        if(span)span.textContent=wireName(p.wire);
      });
      root.dataset.link=players.filter(p=>p.wire.connected).map(p=>wireName(p.wire)).join(',');
      if(state&&!state.over){
        const peer=players.find(p=>(!host||state?.kingdoms[p.seat]?.alive)&&p.wire.connected&&p.wire.stalled);
        if(peer||lastWait){
          const seconds=peer?Math.max(1,peer.wire.retrySeconds):0;
          const tag=peer?peer.seat+'/'+seconds:'';
          if(tag!==lastWait){
            if(peer)lastSeat=peer.seat;
            lastWait=tag;
            hud?.notice(peer?'Paused · Reconnecting · '+(host?peer.name:'Host')+' · '+seconds+'s':'Match resumed',1500);
            if(host)for(const other of players)if(other!==peer&&other.wire.connected)
              other.wire.send({t:'standby',seat:lastSeat,wait:seconds});
          }
        }else if(host&&players.some(p=>p.wire.connected&&!p.ready))hud?.notice('Waiting for players to load…',750);
      }
    },
    back(){if(chat?.back())return;if(hud)hud.back();else if(phase==='home'||phase==='closed')leave();else home()}
  };
}
