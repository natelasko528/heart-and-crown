import { app, img } from './app';
import { escapeText as esc } from './court';
import { defaultMinutes, defaults, validRules, type MatchRules, createMatch, tickMatch, applyOrder, matchDigest, type Order } from './online-match';
import { MatchPlayback, renderRemainder } from './online-time';
import { matchHud } from './online-hud';
import { chatProtocol } from './chat-protocol';
import { roomChat } from './online-chat';
import { SeatLink, inviteKey, parseKey } from './online-wire';
import { resetVisuals } from './render';
import { duel } from './sim/duel';
import { setAngles } from './world/view';
import { DT } from './sim/data';
import { sfx } from './audio';
import { isNative } from './platform';
import { type Ballot, isLayout, canStart, enoughSeats, sameRules, validRoster, validMask, mapBallot } from './online-lobby';
import { fragments, Journal, JOURNAL_LIMIT, Playback, Receiver } from './online-journal';
import { saveReplay, watch } from './online-history';
import { discard, remember, takeTicket, validTicketKey, type Ticket } from './online-recovery';
import './online.css';

type Seat=Ballot & {wire:SeatLink;name:string;seat:number;ready:boolean;allow:number;reset:number;warned?:number;
  key?:string;standby?:SeatLink;until?:number;
  transfer?:{parts:string[];next:number;digest:string};
};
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
  let journal:Journal|undefined, watchFrame:(()=>number)|undefined;
  let ticket='',savedAt=0;
  let recovering:Ticket|undefined, receiving:Receiver|undefined;
  let backlog:Record<string,unknown>[]=[];
  let rules:MatchRules={...defaults};
  let revision=0, mySeat=0, approved=0, round=0, rematch=0, disconnected=false;
  let votes:(MatchRules['layout']|null)[]=[];
  // A host snapshot can announce a group decision, but cannot give consent
  // on this device. Track the player's own button presses across revisions.
  let confirmedRevision=-1, confirmedRound=-1;
  const liveRoom=()=>!disconnected&&players.every(p=>p.wire.connected);
  const bit=()=>1<<mySeat;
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
  let phase:'home'|'host'|'guest'|'recover'|'watch'|'match'|'closed'='home';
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
    if(ticket)discard();
    ticket='';recovering=receiving=journal=watchFrame=undefined;backlog=[];
    chat?.destroy();chat=undefined;
    playback = new MatchPlayback(); hostTickAt = Infinity; advanceHost = undefined;
    clearInterval(tickTimer);invite?.close();invite=undefined;
    for(const p of players){
      p.standby?.close(false);
      if(host && state?.over)p.wire.flush();
      else p.wire.close();
    }
    pending=undefined;
    revision=mySeat=approved=round=rematch=0;confirmedRevision=confirmedRound=-1;disconnected=false;votes=[];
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
    page('Multiplayer','<p><b>2–4 human players · Private match</b><br>Compete solo, play 2v2 or team up against AI kingdoms. Negotiate alliances, send aid and open trade routes.</p>'+
      '<label>Commander name · up to 20 characters<input id="seat-name" maxlength="20" autocomplete="off" placeholder="Optional" value="'+esc(name)+'"></label>'+
      (code?'':'<div class="room-actions">'+button('host','Host a match',true)+'</div>')+
      '<label>Invitation'+clean(code)+'</label>'+button('join','Join match',!!code)+
      (code?button('clear','Host a different match'):'')+
      '<p class="room-fine">Guests can refresh this tab within 40 seconds. The host must stay in the match. WebRTC can share your network address with players. Play with trusted friends. Each device simulates the whole map, including hidden troops. The host relays all text, including ally messages, and voice invitations. Voice is optional and connects directly to other participants.</p>'+
      '<input type="file" id="room-replay" accept=".json,application/json" hidden style="display:none">'+
      '<div class="room-actions">'+button('watch','Watch replay')+button('exit','Back to title')+'</div>');
    byId('room-replay')!.addEventListener('change',event=>{
      const file=(event.target as HTMLInputElement).files?.[0];
      if(file)void loadReplay(file);
    });
    root.querySelector('.room-card')!.classList.add('room-home');
    note(info);
  }
  async function loadReplay(file:File){
    const form=byId('room-replay');
    try{
      if(file.size>JOURNAL_LIMIT)throw new Error();
      const recording=new Playback(await file.text());
      if(phase!=='home'||form!==byId('room-replay'))return;
      phase='watch';app.s=recording.state;app.onlineSeat=0;app.speed=1;
      setAngles();resetVisuals();
      watchFrame=watch(root,recording,()=>home(),()=>home('Replay failed validation. Choose a recording from this version.'));
    }catch{
      if(phase==='home'&&form===byId('room-replay'))home('Could not read this replay. Choose a recording from this version.');
    }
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
    // Before the header, keep the unspent ticket's original expiry. Once
    // the host rotates it, only the new capability can resume a partial body.
    if(!host&&phase==='recover'&&recovering&&
      remember(ticket||recovering.key,recovering.seat,recovering.seed,recovering.round,
        ticket?undefined:recovering.expires)){
      recovering=receiving=undefined;
      players[0].wire.close(false);
      return;
    }
    if(!host&&ticket&&state&&!state.over&&state.kingdoms[mySeat]?.alive&&
      remember(ticket,mySeat,state.seed,round)){
      // Closing a tab and refreshing both trigger pagehide. Intentional
      // Leave and Surrender still close normally and invalidate the ticket.
      players[0].wire.close(false);
      chat?.destroy();chat=undefined;
      return;
    }
    if(state?.over){
      for(const p of players)p.wire.close();
    }else finish('This window left the match.');
  }
  window.addEventListener('pagehide',onHide);
  // Consent belongs to exactly one set of rules and seats. When a vote
  // changes the winning map, in-flight approvals for the old map expire.
  function refresh(changed=false){
    const hostVote=input('map-type');
    if(!isLayout(hostVote))return;
    votes=[hostVote,...players.map(p=>p.vote??null)];
    const {layout}=mapBallot(votes);
    if(changed||layout!==rules.layout){
      rules={...rules,layout};revision++;
      for(const p of players)p.approved=false;
    }
    approved=players.reduce((m,p,i)=>p.approved?m|(1<<(i+1)):m,0);
    roster();
  }
  function roster(){
    const list=byId('room-list');if(!list)return;
    const labels=host?[name,...players.map(p=>p.name)]:names;
    const escort=rules.mode==='escort', coop=rules.mode==='coop'||escort, teams=rules.mode==='teams';
    const tally=mapBallot(votes);
    const plan=rules.mode==='dominion'?'Hold two of three beacons for three minutes to claim the crown.':teams?'Lions vs Stags · Four seats required. Allies share sight and prestige.':
      escort?'Trade with allies. Guard three caravans for an early team victory.':
      coop?'Each team shares scout vision. Defeat all AI keeps or lead on team prestige.':
      'One crown. Form temporary alliances. Win by conquest or prestige.';
    const map=rules.layout==='classic'?'Valley':'Straits';
    const level=['Squire','Knight','King'][rules.difficulty];
    const n=labels.length;
    byId('seat-count')!.textContent=n+' / 4 humans'+(coop?' · '+(n>1?n+' AI kingdoms':'1 AI per player'):teams?' · Locked 2v2':' · Versus');
    if(host){
      for(const el of root.querySelectorAll<HTMLElement>('[data-mode]'))
        el.setAttribute('aria-pressed',String(el.dataset.mode===rules.mode));
      byId('level')!.hidden=!coop;
      byId('room-plan')!.textContent=plan;
    }else{
      byId('room-plan')!.textContent=(coop?(escort?'Escort':'Co-op vs AI')+' · '+level+' · Team victory':teams?'2v2 · Team victory':rules.mode==='dominion'?'Dominion':'Versus · Individual victory')+' · '+map+' · '+rules.minutes+' min';
    }
    byId('room-tally')!.textContent=map+' selected · Valley '+tally.classic+' / Straits '+tally.straits+' · Host breaks ties';
    if(!host){
      const ready=!!(approved&bit());
      byId('waiting')!.textContent='Joined. '+(ready?'Ready. Waiting for the host.':plan+' Confirm when ready.');
      const control=root.querySelector<HTMLButtonElement>('[data-room=ready]')!;
      control.textContent=ready?'Unready':'Ready';
      control.setAttribute('aria-pressed',String(ready));
      control.disabled=false;
      for(const el of root.querySelectorAll<HTMLButtonElement>('[data-vote]')){
        el.disabled=false;el.setAttribute('aria-pressed',String(el.dataset.vote===votes[mySeat]));
      }
    }
    list.innerHTML=labels.map((n,i)=>'<li><img alt="" src="'+img('banner_'+i)+'"><b>'+(teams?(i<2?'Lion':'Stag')+' · ':(i+1)+'. ')+esc(n)+'</b><small>'+
      (i===0?'Host':((approved&(1<<i))?'Ready':'Waiting')+(host?' · <span data-peer="'+(i-1)+'">'+wireName(players[i-1].wire)+'</span>':''))+
      '</small>'+(host&&i?'<button aria-label="Remove '+esc(n)+'" data-room="drop:'+i+'">Remove</button>':'')+'</li>').join('');
    const start=root.querySelector<HTMLButtonElement>('[data-room="start"]');
    if(start){
      start.disabled=!canStart(rules.mode,players);
      start.textContent=teams&&n<4?'Need four seats':start.disabled&&n>1?'Waiting for ready':'Start match';
    }
    if(host)players.forEach((p,i)=>{
      p.seat=i+1;
      p.wire.send({t:'roster',seat:p.seat,names:labels,rules:{...rules},revision,approved,votes});
    });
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
          <button data-mode="teams" data-room="teams"><img alt="" src="${img('ui_war')}">2v2</button>
          <button data-mode="escort" data-room="escort"><img alt="" src="${img('ui_pact')}">Escort</button>
          <button data-mode="dominion" data-room="dominion">Dominion</button>
        </div>
        <p id="room-plan"></p>
        <div class="room-options">
          <label>Your vote<select id="map-type"><option value="classic">Valley</option><option value="straits">Straits</option></select></label>
          <label>Time<select id="duration"><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option></select></label>
          <label id="level">AI level<select id="difficulty"><option value="0">Squire</option><option value="1" selected>Knight</option><option value="2">King</option></select></label>
        </div>
      </div>
      <div class="room-roster"><div id="room-tally" role="status"></div><strong id="seat-count"></strong><ol id="room-list"></ol></div>
      <div id="room-invite"></div>
      <div class="room-actions">${button('cancel','Leave')}<button class="btn go" data-room="start" disabled>Start match</button></div>`);
    byId('room-plan')!.parentElement!.addEventListener('change',e=>{
      if(e.target===byId('duration'))durationChosen=true;
      const next={...rules,layout:input('map-type'),minutes:Number(input('duration')),difficulty:Number(input('difficulty'))};
      if(validRules(next)){const changed=next.minutes!==rules.minutes||next.difficulty!==rules.difficulty;rules={...next,layout:rules.layout};refresh(changed)}
    });
    const actions=root.querySelector('.room-card > .room-actions')!;
    const footer=document.createElement('footer');
    actions.replaceWith(footer);
    footer.append(byId('room-note')!,actions);
    refresh(true);offer();
  }
  function join(key:string){
    host=false;phase='guest';
    page('War council','<p id="room-plan" role="status"></p><strong id="seat-count"></strong><ol id="room-list"></ol><p id="waiting">Connecting to the host…</p>'+
      '<div id="room-tally" role="status"></div><div class="room-modes" role="group" aria-label="Map vote"><button data-vote="classic" data-room="vote:classic" disabled>Vote Valley</button><button data-vote="straits" data-room="vote:straits" disabled>Vote Straits</button></div>'+
      '<div class="room-actions">'+button('cancel','Leave room')+'<button class="btn go" data-room="ready" disabled>Ready</button></div>');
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
        else {disconnected=true;finish('The host disconnected. Start a new match to play again.')}
      }
    });
  }
  // A standby rendezvous exists only while the original link is stalled.
  // It uses a different random capability, never the old invitation or the
  // original mailbox, and cannot be bound to any other seat.
  function standby(p:Seat){
    if(p.standby||!p.key||p.wire.retrySeconds<=0)return;
    // Give this returning tab a host-issued successor before consuming the
    // current key. A reload during compression can then reach the new link.
    const key=p.key,successor=inviteKey();
    const wire=p.standby=new SeatLink(true,key,{
      ready:()=>wire.send({t:'reserve',key:successor,seat:p.seat,round}),
      chat:data=>{if(p.wire===wire&&p.ready)chat?.receive(p.seat,data)},
      message:data=>{
        if(p.wire===wire){receive(p,data);return}
        if(!data||typeof data!=='object'||!state||state.over||p.standby!==wire||p.key!==key||
          !p.wire.connected||!p.wire.stalled||p.wire.retrySeconds<=0||!state.kingdoms[p.seat].alive)return;
        const m=data as Record<string,unknown>;
        if(m.t!=='return'||m.key!==successor||m.seed!==state.seed||m.seat!==p.seat||m.round!==round||typeof m.gzip!=='boolean')return;
        p.standby=undefined;p.key=successor;
        p.wire.close(false);p.wire=wire;p.ready=false;
        p.transfer=undefined;
        p.until??=performance.now()+120000; // A retry cannot extend the recovery deadline.
        wire.loading(true,names.length);
        void sendCheckpoint(p,m.gzip);
      },
      failed:()=>{
        if(p.wire===wire)lost(p);
        else if(p.standby===wire)p.standby=undefined;
      }
    });
  }
  async function sendCheckpoint(p:Seat,gzip:boolean){
    const wire=p.wire, frozen=state!;
    try{
      // Capture synchronously at the paused 5 Hz boundary. Only concessions
      // and control releases can pass the pause, sequenced after this cut.
      const digest=matchDigest(frozen),tick=frozen.tick;
      const transfer=await fragments(journal!.snapshot(frozen),gzip);
      if(frozen!==state||p.wire!==wire||!wire.connected)return;
      p.transfer={parts:transfer.parts,next:0,digest};
      wire.send({t:'checkpoint',seat:p.seat,key:p.key,round,revision,names,digest,tick,
        count:transfer.parts.length,gzip:transfer.gzip});
    }catch{
      if(p.wire===wire&&players.includes(p)){wire.close();lost(p)}
    }
  }
  function restoreGuest(previous:Ticket){
    host=false;phase='recover';recovering=previous;
    page('Rejoining the field','<p id="recovery" role="status">Waiting for the host to pause the match…</p>'+button('cancel','Cancel'));
    const p:Seat={wire:null!,seat:0,name:'',ready:false,allow:0,reset:0};
    players.push(p);
    p.wire=new SeatLink(false,previous.key,{
      ready:()=>{},
      message:data=>receive(p,data),
      chat:data=>{if(players.includes(p)&&phase==='match')chat?.receive(0,data)},
      failed:()=>{
        if(!players.includes(p))return;
        disconnected=true;playback.flush();
        finish(phase==='recover'?'This return ticket expired or was already used.':'The host disconnected.');
      }
    });
  }
  function receiveCheckpoint(p:Seat,m:Record<string,unknown>){
    const t=recovering;
    if(!t)return;
    try{
      if(m.t==='reserve'){
        if(ticket||m.seat!==t.seat||m.round!==t.round||!validTicketKey(m.key)||m.key===t.key)throw new Error();
        ticket=m.key;
        remember(ticket,t.seat,t.seed,t.round);
        p.wire.send({t:'return',key:ticket,seed:t.seed,seat:t.seat,round:t.round,
          gzip:typeof DecompressionStream!=='undefined'});
        return;
      }
      if(m.t==='checkpoint'){
        if(!ticket||m.key!==ticket||receiving||!rosterOK(m.names)||m.seat!==t.seat||t.seat>=m.names.length||
          m.round!==t.round||typeof m.revision!=='number'||!Number.isSafeInteger(m.revision)||
          !validTicketKey(m.key)||m.key===t.key||typeof m.digest!=='string'||typeof m.tick!=='number')throw new Error();
        names=m.names;revision=m.revision;ticket=m.key;
        receiving=new Receiver(m.count,m.gzip);
        recoveryDigest=m.digest;recoveryTick=m.tick;
        // Store only the fresh capability. No game state is installed until
        // the complete journal is replayed and the final digest matches.
        remember(ticket,t.seat,t.seed,t.round);
        p.wire.loading(true,names.length);
      }else if(m.t==='part'&&receiving){
        receiving.add(m.index,m.part);
        if(receiving.complete){void installCheckpoint(p,t,receiving);return}
      }else{
        if(backlog.length>=64)throw new Error();
        backlog.push(m);return;
      }
      byId('recovery')!.textContent='Restoring orders · '+receiving.next+' / '+receiving.count;
      p.wire.send({t:'part',round:t.round,index:receiving.next});
    }catch{finish('The host checkpoint could not be verified.')}
  }
  let recoveryDigest='',recoveryTick=0;
  async function installCheckpoint(p:Seat,t:Ticket,parts:Receiver){
    const current=()=>phase==='recover'&&recovering===t&&players.includes(p);
    try{
      const recording=new Playback(await parts.read());
      if(!current())return;
      if(recording.target!==recoveryTick||recording.state.seed!==t.seed||recording.journal.players!==names.length)throw new Error();
      await recording.restore(current,(tick,total)=>{
        byId('recovery')!.textContent='Verifying the field · '+Math.floor(100*tick/total)+'%';
      });
      if(!current())return;
      if(matchDigest(recording.state)!==recoveryDigest||recording.state.over||
        !recording.state.kingdoms[t.seat].alive)throw new Error();
      rules=recording.journal.rules;round=t.round-1;name=names[t.seat];
      recovering=receiving=undefined;
      begin(t.seed,t.seat,recording);
      const pending=backlog;backlog=[];
      for(const message of pending)receive(p,message);
    }catch{if(current())finish('The checkpoint failed validation. No unverified orders were applied.')}
  }
  function lost(p:Seat){
    if(!players.includes(p))return;
    p.key=undefined;p.transfer=undefined;p.standby?.close(false);p.standby=undefined;
    if(phase==='host'){
      players=players.filter(v=>v!==p);refresh(true);if(!invite)offer();
      note(p.name+' left the council.');
    } else if(state) {
      disconnected=true;
      broadcast({t:'rematch',round,rematch,closed:true});
      if(state.over)return;
      commit(p.seat,{kind:'surrender'});
      hud?.notice(p.name+' disconnected.');
    }
  }
  function start(){
    if(state?.over){
      if(!liveRoom()||rematch!==(1<<names.length)-1)return;
    }else if(phase!=='host'||!canStart(rules.mode,players))return;
    if(!players.length||players.some(p=>p.wire.stalled))return note('Wait for players to reconnect or remove them.');
    invite?.close();invite=undefined;
    const draw=crypto.getRandomValues(new Uint32Array(1))[0]||1;
    const seed=draw===state?.seed?(draw%0xffffffff)+1:draw;
    names=[name,...players.map(p=>p.name)];
    players.forEach((p,i)=>{
      p.seat=i+1;p.key=inviteKey();p.standby?.close(false);p.standby=undefined;
      p.wire.send({t:'start',seat:p.seat,seed,names,rules,revision,round:round+1,key:p.key});
    });
    begin(seed,0);
  }
  function begin(seed:number,seat:number,restored?:Playback){
    clearInterval(tickTimer);advanceHost=undefined;hostTickAt=Infinity;
    chat?.destroy();chat=undefined;hud?.destroy();hud=undefined;
    playback=new MatchPlayback();pending=undefined;lastWait='';lastSeat=0;
    mySeat=seat;rematch=0;round++;
    for(const p of players){p.ready=false;p.allow=p.reset=0;p.warned=undefined}
    // Allow time for first-time shader compilation before the shared clock starts.
    for(const player of players)player.wire.loading(true,names.length);
    state=restored?.state??createMatch({seed,players:names.length,...rules});phase='match';
    journal=restored?.journal??new Journal(seed,names.length,rules);
    if(!host){
      if(location.pathname!=='/multiplayer')history.replaceState(null,'','/multiplayer'+location.search);
      remember(ticket,seat,seed,round);savedAt=performance.now();
    }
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
        players[0].wire.send({t:'order',round,order,request:reply?serial:undefined});
        if(order.kind!=='hero'&&!players[0].wire.direct)hud?.notice('Order sent…');
      }
    },leave,names);
    if(!host){players[0].wire.send({t:'ready',round,digest:restored?matchDigest(state):undefined});return}
    const starting=performance.now();
    let last=starting,elapsed=0;
    // Drive due ticks before drawing, so the interval's scheduling jitter
    // never holds a pose at the end of its stride. The timer also runs when
    // the host browser suspends animation frames in a background tab.
    advanceHost=(now)=>{
      const s=state;
      if(!s||s.over)return;
      for(const p of players){
        if((p.ready||p.until!==undefined)&&p.wire.stalled&&p.wire.connected&&s.kingdoms[p.seat].alive)standby(p);
        else if(p.standby){p.standby.close(false);p.standby=undefined}
      }
      if(now-starting>60000){
        for(const p of players)if(!p.ready && p.wire.connected&&now>(p.until??0)){p.wire.close();lost(p)}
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
    for(const p of players)p.wire.send(data);
  }
  function rematchVote(seat:number,yes:boolean){
    if(!state?.over||!liveRoom())return;
    const mask=yes?rematch|(1<<seat):rematch&~(1<<seat);
    if(mask===rematch)return;
    rematch=mask;
    broadcast({t:'rematch',round,rematch,closed:false});
    start();
  }
  function showRematch(){
    const button=root.querySelector<HTMLButtonElement>('[data-room=rematch]');
    if(!button)return;
    const count=names.filter((_,i)=>rematch&(1<<i)).length;
    const yes=!!(rematch&bit());
    const label=liveRoom()?(yes?'Cancel':'Rematch')+' · '+count+'/'+names.length:'A player left';
    if(button.textContent!==label)button.textContent=label;
    button.disabled=!liveRoom();
    button.setAttribute('aria-pressed',String(yes));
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
    }else{
      const seq=journal!.length;
      journal!.append(state.tick,seat,order as Order);
      broadcast({...accepted,seq});
    }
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
        refresh(true);offer();note(p.name+' joined.');return;
      }
      if(!players.includes(p))return;
      if(phase==='host'){
        if(m.revision!==revision)return;
        if(m.t==='consent'&&typeof m.yes==='boolean'&&m.yes!==p.approved){
          p.approved=m.yes;refresh();
        }else if(m.t==='vote'&&isLayout(m.vote)&&p.vote!==m.vote){
          p.vote=m.vote;refresh();
        }
        return;
      }
      if(!state||m.round!==round)return;
      if(m.t==='again'&&typeof m.yes==='boolean'){rematchVote(p.seat,m.yes);return}
      if(m.t==='part'&&p.transfer){
        const t=p.transfer;
        if(m.index===t.next&&t.next<t.parts.length){
          const index=t.next++;
          p.wire.send({t:'part',index,part:t.parts[index]});
        }
        return;
      }
      if(m.t==='ready'){
        if(p.until&&(!p.transfer||p.transfer.next!==p.transfer.parts.length||p.transfer.digest!==m.digest))return;
        const restored=!!p.transfer;
        p.transfer=undefined;p.until=undefined;p.ready=true;p.wire.loading(false);
        // A fresh tab rejoins on the map. Journal the old controller's
        // release after the checkpoint so its last sprint or held draw
        // cannot continue, and the new tab can take command immediately.
        if(restored&&duel(state,p.seat))commit(p.seat,{kind:'hero',action:'leave'});
        return;
      }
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
    if(phase==='recover'){receiveCheckpoint(p,m);return}
    if(m.t==='roster'&&phase==='guest'&&validRules(m.rules)&&rosterOK(m.names)){
      if(!validRoster(m,m.names.length,m.rules))return;
      revision=m.revision as number;mySeat=m.seat as number;votes=m.votes as typeof votes;approved=m.approved as number;
      rules=m.rules;names=m.names;roster();return;
    }
    if(m.t==='rematch'&&m.round===round&&validMask(m.rematch,names.length)){
      if(m.closed===true)disconnected=true;
      rematch=m.rematch;return;
    }
    if(m.t==='start'&&(phase==='guest'?confirmedRevision!==revision:confirmedRound!==round)){
      finish('The match changed before you confirmed. Rejoin with a fresh invitation.',true);return;
    }
    if(m.t==='start'&&m.round===round+1&&m.revision===revision&&m.seat===mySeat&&
      (phase==='guest'?!!(approved&bit()):state?.over&&rematch===(1<<names.length)-1)&&
      validRules(m.rules)&&sameRules(rules,m.rules)&&enoughSeats(rules.mode,names.length)&&
      rosterOK(m.names)&&m.names.length===names.length&&m.names.every((n,i)=>n===names[i])&&
      typeof m.seed==='number'&&Number.isInteger(m.seed)&&m.seed>0&&m.seed<=0xffffffff){
      if(!validTicketKey(m.key))return finish('Missing private return ticket.');
      ticket=m.key;begin(m.seed,mySeat);return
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
    if(m.t==='accepted'&&m.tick===state.tick&&typeof m.seat==='number'&&
      ((m.order as Order|null)?.kind==='signal'||m.seq===journal!.length)&&
      !applyOrder(state,m.seat,m.order)&&consistent()){
      journal!.append(state.tick,m.seat,m.order as Order);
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
    if(action==='watch'&&phase==='home'){byId('room-replay')?.click();return}
    if(action==='download'&&state?.over&&journal){
      try{saveReplay(journal.snapshot(state))}catch{hud?.notice('Could not save this recording.')}
      return;
    }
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
    if(phase==='guest'&&mySeat>0){
      if(action==='ready'){
        const yes=!(approved&bit());
        confirmedRevision=yes?revision:-1;
        players[0].wire.send({t:'consent',yes,revision});
      }
      if(action.startsWith('vote:'))players[0].wire.send({t:'vote',vote:action.slice(5),revision});
      return;
    }
    if(action==='rematch'&&state?.over&&liveRoom()){
      const yes=!(rematch&bit());
      if(host)rematchVote(0,yes);
      else {
        confirmedRound=yes?round:-1;
        players[0].wire.send({t:'again',yes,round});
      }
      return;
    }
    if(phase!=='host')return;
    if(action==='versus'||action==='coop'||action==='teams'||action==='escort'||action==='dominion'){
      if(action===rules.mode)return;
      rules={...rules,mode:action,minutes:durationChosen?rules.minutes:defaultMinutes(action)};
      (byId('duration') as HTMLSelectElement).value=String(rules.minutes);
      refresh(true);return;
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
  const previous=takeTicket();
  if(!code&&previous&&!isNative())restoreGuest(previous);
  return {
    remainder(){
      if(watchFrame)return watchFrame();
      if(!state||state.over)return 0;
      const now=performance.now();
      if(!host)return playback.advance(now);
      advanceHost?.(now);
      return renderRemainder(now,hostTickAt);
    },
    frame(){
      if(ticket&&state){
        if(state.over||!state.kingdoms[mySeat].alive){discard();ticket=''}
        else if(performance.now()>savedAt+2500&&!players[0].wire.stalled){
          savedAt=performance.now();remember(ticket,mySeat,state.seed,round);
        }
      }
      if(state?.over&&chat){chat.destroy();chat=undefined}
      hud?.update();
      if(state?.over){
        showRematch();
        if(host&&rematch===(1<<names.length)-1)start();
      }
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
