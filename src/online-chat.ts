import type { State } from './sim/sim';
import { cleanChat, type ChatIn, type ChatOut, type Scope } from './chat-protocol';
import { clearHeroInput } from './hero';
import { voiceChat } from './online-voice';
import './online-chat.css';

type Channel=Scope|'voice';
const svg=(path:string)=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
const bubble=svg('M5 3h14q2 0 2 2v10q0 2-2 2h-8l-6 4v-4q-2 0-2-2V5q0-2 2-2ZM7 8h10M7 12h6');
const mic=svg('M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M8 22h8');
const quiet=svg('M9 5a3 3 0 0 1 6 0v4M9 9v2a3 3 0 0 0 4 3M5 10v1a7 7 0 0 0 11 6M19 12v-2M12 18v4M8 22h8M2 2l20 20');
const launcher=`<button type="button" class="mc-open" aria-label="Open text and voice chat" title="Chat (Enter)" aria-haspopup="dialog" aria-keyshortcuts="Enter">
    ${bubble}Chat<span hidden></span></button>
    <button type="button" class="mc-mic" hidden aria-keyshortcuts="V"></button>`;

// Names, packet contents and platform messages never go through HTML.
const markup=`<header><strong>${bubble}Match chat</strong><button type="button" class="mc-close" aria-label="Close chat">${svg('M6 6l12 12M18 6 6 18')}</button></header>
  <nav aria-label="Chat channels">
    <button type="button" data-channel="room">Room<span hidden></span></button>
    <button type="button" data-channel="allies">Allies<span hidden></span></button>
    <button type="button" data-channel="voice">${mic}Voice<span hidden></span></button>
  </nav>
  <section class="mc-text">
    <button type="button" class="mc-privacy mc-live" hidden>Room mic live · Mute</button>
    <div class="mc-audience" aria-live="polite"></div>
    <button type="button" class="mc-review" hidden>Use listed allies</button>
    <div class="mc-log" role="log" aria-live="polite" aria-relevant="additions"></div>
    <form autocomplete="off">
      <input type="text" maxlength="240" enterkeyhint="send" aria-label="Message" autocomplete="off">
      <button type="submit" class="mc-gold">Send</button>
    </form>
  </section>
  <section class="mc-voice" hidden>
    <h3>Room voice</h3>
    <p>Everyone on the call can hear you, including opponents. Voice may share your network address with other players.</p>
    <div class="mc-controls">
      <button type="button" class="mc-gold" data-call="join">Join muted</button>
      <button type="button" data-call="mic" hidden></button>
      <button type="button" data-call="leave" hidden>Leave voice</button>
    </div>
    <p class="mc-health" role="status"></p>
    <button type="button" data-call="play" hidden>Play audio</button>
    <div class="mc-list"></div>
  </section>
  <div class="mc-notice" role="status"></div>`;

export function roomChat(root:HTMLElement,s:State,seat:number,names:string[],out:ChatOut):ChatIn {
  const dialog=document.createElement('dialog');
  dialog.className='mh-communications';
  dialog.ariaLabel='Match chat';
  dialog.innerHTML=markup;
  const el=<T extends HTMLElement=HTMLElement>(selector:string)=>dialog.querySelector<T>(selector)!;
  const log=el('.mc-log'), audience=el('.mc-audience'), note=el('.mc-notice'), privacy=el('.mc-privacy');
  const form=el<HTMLFormElement>('form'), input=el<HTMLInputElement>('input'), send=el<HTMLButtonElement>('[type=submit]');
  const tabs=Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-channel]'));
  const micButton=el<HTMLButtonElement>('[data-call=mic]'), join=el<HTMLButtonElement>('[data-call=join]');
  const deleted=new Set<number>();
  let channel:Channel='room',destroyed=false, audienceKey='',peerKey='',micKey='';
  let reason='',latest:Scope='room';
  const history:{[key in Scope]:HTMLElement[]}={room:[],allies:[]};
  const drafts={room:'',allies:''}, unread={room:0,allies:0};
  const label=(id:number)=>id===seat?'You':names[id];
  const voice=voiceChat(seat,names.length,out.voice,voiceChanged);
  const makeControls=()=>{
    const bar=document.createElement('div');
    bar.className='mc-bar';
    bar.innerHTML=launcher;
    const opener=bar.querySelector<HTMLButtonElement>('.mc-open')!;
    const toggle=bar.querySelector<HTMLButtonElement>('.mc-mic')!;
    opener.onclick=()=>show(false);
    toggle.onclick=()=>voice.toggleMic();
    return {bar,opener,toggle,badge:opener.querySelector('span')!};
  };
  const map=makeControls(), field=makeControls();

  function badge(node:HTMLElement,count:number){
    node.hidden=!count;
    node.textContent=count>9?'9+':String(count);
  }
  function counts(){
    const total=unread.room+unread.allies;
    for(const entry of [map,field]){
      badge(entry.badge,total);
      entry.opener.ariaLabel='Open text and voice chat'+(total?', '+total+' unread':'');
    }
    for(const tab of tabs){
      const id=tab.dataset.channel as Channel;
      badge(tab.querySelector('span')!,id==='voice'?voice.state().peers.length:unread[id]);
    }
  }
  function voiceChanged(){
    if(destroyed)return;
    const v=voice.state();
    const key=[v.joined,v.muted,v.pending,v.blocked].join();
    if(micKey!==key){
      micKey=key;
      const hot=v.joined&&!v.muted;
      privacy.hidden=!hot;
      for(const {toggle} of [map,field]){
        toggle.hidden=!v.joined;
        toggle.classList.toggle('mc-live',hot);
        toggle.innerHTML=hot?mic+'Live':quiet+'Muted';
        toggle.title=toggle.ariaLabel=(hot?'Mute':'Unmute')+' microphone (V)';
      }
      const tab=el('[data-channel=voice]');
      tab.classList.toggle('mc-live',hot);
      tab.title=hot?'Your mic is live':v.joined?'Your mic is muted':'Room voice';
      join.hidden=v.joined||v.pending;
      join.disabled=!v.supported;
      micButton.hidden=!v.joined;
      micButton.classList.toggle('mc-live',hot);
      micButton.innerHTML=hot?mic+'Mute mic':quiet+'Unmute mic';
      el('[data-call=leave]').hidden=!(v.joined||v.pending);
      el('[data-call=leave]').textContent=v.pending?'Cancel':'Leave voice';
      el('[data-call=play]').hidden=!v.blocked;
    }
    el('.mc-health').textContent=v.message||(v.pending?'Waiting for microphone permission…':
      v.joined?(v.muted?'Your mic is muted.':'Your mic is live.'):'Join to talk. Your mic starts muted.');
    const signature=Number(v.joined)+JSON.stringify(v.peers);
    if(signature!==peerKey){
      peerKey=signature;
      const list=el('.mc-list');
      const rows=v.peers.map(p=>{
        const row=document.createElement('div'),name=document.createElement('b'),state=document.createElement('small');
        name.textContent=label(p.seat);
        state.textContent=({waiting:'In voice',connecting:'Connecting…',connected:'Connected',failed:'Unable to connect'})[p.status];
        name.append(state);row.append(name);
        if(v.joined){
          const b=document.createElement('button');
          b.type='button';
          b.textContent=p.muted?'Unmute':'Mute';
          b.ariaLabel=b.textContent+' '+label(p.seat)+' for me';
          b.onclick=()=>voice.mutePeer(p.seat);
          row.append(b);
        }
        return row;
      });
      list.replaceChildren(...rows);
      if(!rows.length)list.textContent='No one else has joined voice yet.';
      counts();
    }
  }

  // A saved draft belongs to the names the player saw when typing began.
  // Do not silently readdress it during a tab switch or a change of treaty.
  const review=el<HTMLButtonElement>('.mc-review');
  const roster=()=>[...out.allies()].sort((a,b)=>a-b);
  let shown:number[]=[],bound:number[]|undefined,changed=false;
  const pending:Partial<Record<Scope,number>>={};
  const delivery={room:'',allies:''};
  const receipts=new Map<number,{who:HTMLElement,timer:number}>();
  function delivered(id:number){
    const entry=receipts.get(id);
    if(!entry)return;
    clearTimeout(entry.timer);
    entry.who.textContent='You · Delivered';
    receipts.delete(id);
  }
  function notice(message:string){note.textContent=reason=message}
  function draft(){
    if(channel==='voice')return;
    const team=channel==='allies', value=input.value;
    drafts[channel]=value;
    if(team){
      if(!value.trim()){bound=undefined;changed=false}
      else if(!bound)bound=shown.slice();
    }
    const waiting=pending[channel]!==undefined;
    review.hidden=!team||!changed||waiting;
    review.disabled=!shown.length;
    input.readOnly=waiting;
    send.disabled=input.disabled||!value.trim()||waiting||team&&(changed||!shown.length);
    const remaining=240-value.length;
    note.textContent=waiting?'Sending…':
      team&&changed?'Allies changed. Check the names before sending.':
      reason||delivery[channel]||(remaining<31?remaining+' characters left':'');
  }
  function recipients(){
    const allies=roster();
    if(bound&&bound.join()!==allies.join())changed=true;
    if(channel==='voice')return;
    const team=channel==='allies';
    const ids=team?allies:names.map((_,i)=>i).filter(i=>i!==seat&&!deleted.has(i));
    const key=channel+ids.join()+':'+changed;
    if(key===audienceKey)return;
    audienceKey=key;
    if(team)shown=ids;
    audience.textContent=team?(ids.length?'To '+ids.map(label).join(', ')+'. The host relays messages.':
      'No human allies. Form an alliance in Realms or play Co-op.'):'Everyone in this match, including opponents.';
    input.disabled=!ids.length&&!input.value;
    input.placeholder=team?'Message allies':'Message everyone';
    input.ariaLabel=input.placeholder;
    draft();
  }
  review.onclick=()=>{
    if(channel!=='allies'||pending.allies!==undefined||!shown.length)return;
    if(shown.join()!==roster().join()){recipients();return}
    bound=shown.slice();changed=false;delivery.allies='';notice('');draft();
  };
  function finishDelivery(scope:Scope,problem:string){
    if(pending[scope]===undefined)return;
    clearTimeout(pending[scope]);
    delete pending[scope];delivery[scope]=problem;
    if(!problem){
      drafts[scope]='';
      if(scope==='allies'){bound=undefined;changed=false}
      if(channel===scope)input.value='';
    }else if(scope==='allies'&&problem.startsWith('Your allies changed'))changed=true;
    if(channel===scope){audienceKey='';recipients()}
  }
  function record(from:number,scope:Scope,text:string,id:number){
    const row=document.createElement('div'),who=document.createElement('b'),words=document.createElement('span');
    row.className=from===seat?'mc-self':'mc-other';
    who.textContent=label(from);
    if(from===seat){
      who.textContent='You · Sending…';
      const timer=window.setTimeout(()=>{
        who.textContent='You · Delivery unconfirmed';
        receipts.delete(id);
      },12000);
      receipts.set(id,{who,timer});
    }
    words.textContent=text;
    words.dir='auto';
    row.append(who,words);
    const lines=history[scope];
    lines.push(row);
    if(lines.length>80)lines.shift()!.remove();
    if(dialog.open&&channel===scope){
      const follow=from===seat||log.scrollHeight-log.clientHeight-log.scrollTop<38;
      if(lines.length===1)log.replaceChildren();
      log.append(row);
      if(follow)log.scrollTop=log.scrollHeight;
    }else if(from!==seat){
      unread[scope]++;latest=scope;counts();
    }
  }
  function change(next:Channel){
    channel=next;
    for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab.dataset.channel===channel));
    el('.mc-text').hidden=next==='voice';
    el('.mc-voice').hidden=next!=='voice';
    notice('');
    if(next==='voice'){
      voiceChanged();
    }else{
      unread[next]=0;
      log.replaceChildren(...history[next]);
      if(!history[next].length){
        const intro=document.createElement('p');
        intro.textContent=next==='room'?'Share a plan with the room.':'Coordinate with your allies.';
        log.append(intro);
      }
      audienceKey='';
      input.value=drafts[next];recipients();
      log.scrollTop=log.scrollHeight;
    }
    counts();
  }
  for(const tab of tabs)tab.onclick=()=>change(tab.dataset.channel as Channel);
  form.onsubmit=e=>{
    e.preventDefault();
    if(channel==='voice'||send.disabled)return;
    const scope=channel,team=scope==='allies';
    if(pending[scope]!==undefined)return;
    const body=cleanChat(input.value);
    if(team){
      recipients();
      if(changed||!bound||send.disabled)return;
    }
    delivery[scope]='';
    const waitForHost=seat!==0;
    const receipt=(problem:string)=>finishDelivery(scope,problem);
    if(waitForHost){
      pending[scope]=window.setTimeout(()=>receipt('No confirmation. Check chat before sending again.'),12000);
    }
    // The host can receive a partial delivery warning during this call.
    // Only clear the previous status before handing off a new message.
    notice('');
    const problem=out.text(channel,body,team?bound:undefined,waitForHost?receipt:undefined);
    if(problem){
      if(waitForHost)receipt(problem);
      recipients();notice(problem);return;
    }
    if(!waitForHost)input.value='';
    draft();input.focus({preventScroll:true});
  };
  // Layout resizing is asynchronous on iOS and Android when the keyboard
  // covers the map. Keep the composer and latest line in view.
  input.onfocus=()=>{log.scrollTop=log.scrollHeight};
  input.oninput=()=>{if(channel!=='voice')delivery[channel]='';notice('');draft()};
  join.onclick=async()=>{
    await voice.join();
    if(dialog.open&&channel==='voice'&&voice.state().joined)micButton.focus({preventScroll:true});
  };
  privacy.onclick=micButton.onclick=()=>voice.toggleMic();
  el('[data-call=leave]').onclick=()=>voice.leave();
  el('[data-call=play]').onclick=()=>voice.retryAudio();
  el('.mc-close').onclick=()=>back();
  dialog.oncancel=e=>{e.preventDefault();back()};
  dialog.onclick=e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)back();
  };
  function resize(){
    if(!dialog.open)return;
    const follow=document.activeElement===input&&log.scrollHeight-log.clientHeight-log.scrollTop<38;
    const vp=window.visualViewport;
    dialog.style.setProperty('--mc-height',(vp?.height??innerHeight)+'px');
    dialog.style.setProperty('--mc-offset',(vp?.offsetTop??0)+'px');
    dialog.classList.toggle('mc-short',(vp?.height??innerHeight)<380);
    if(follow)log.scrollTop=log.scrollHeight;
  }
  function show(typing:boolean){
    if(destroyed||dialog.open||!dialog.isConnected)return;
    if(field.bar.isConnected)clearHeroInput();
    const next=unread[latest]?latest:unread.room?'room':unread.allies?'allies':typing&&channel==='voice'?'room':channel;
    dialog.showModal();resize();change(next);
    if(typing&&!input.disabled)input.focus({preventScroll:true});
  }
  function back(){
    if(!dialog.open)return false;
    dialog.close();
    return true;
  }
  function key(e:KeyboardEvent){
    if(dialog.open){
      e.stopImmediatePropagation();
      if(e.key==='Escape'&&!e.isComposing){e.preventDefault();back()}
      if(e.key==='Enter'&&e.repeat)e.preventDefault();
      return;
    }
    if(e.defaultPrevented||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||
       (e.target instanceof HTMLElement&&e.target.closest('input,textarea,select,[contenteditable]')))return;
    if(e.code==='KeyV'&&voice.state().joined){
      e.preventDefault();voice.toggleMic();return;
    }
    if(e.key!=='Enter'||root.querySelector('.mh-layer:not([hidden]),.mh-field-wait[open],.mm-pop[open]')||
        (e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible')))return;
    e.preventDefault();show(true);
  }
  function update(){
    if(destroyed)return;
    // First person owns a separate modal layer. Keep the live mic switch
    // within that layer so it remains visible and tappable in combat.
    const hero=document.querySelector('#hero-layer.field[open]');
    if(hero&&!hero.contains(field.bar))hero.append(field.bar);
    if(!hero&&field.bar.isConnected)field.bar.remove();
    names.forEach((_,id)=>{
      if(id!==seat&&!deleted.has(id)&&!s.kingdoms[id].alive){
        deleted.add(id);voice.remove(id);
      }
    });
    if(dialog.open||bound)recipients();
  }
  queueMicrotask(()=>{
    if(destroyed)return;
    root.querySelector('.mh-top [data-match=menu]')?.before(map.bar);
    root.append(dialog);
    voiceChanged();update();
  });
  const viewport=window.visualViewport;
  viewport?.addEventListener('resize',resize);
  viewport?.addEventListener('scroll',resize);
  window.addEventListener('keydown',key,true);
  return {
    text:record,delivered,voice:(from,signal)=>voice.receive(from,signal),update,back,
    voiceFailed:voice.forwardFailed,notice,
    destroy(){
      destroyed=true;
      window.removeEventListener('keydown',key,true);
      viewport?.removeEventListener('resize',resize);
      viewport?.removeEventListener('scroll',resize);
      clearTimeout(pending.room);clearTimeout(pending.allies);
      for(const entry of receipts.values())clearTimeout(entry.timer);
      receipts.clear();voice.destroy();back();dialog.remove();map.bar.remove();field.bar.remove();
    }
  };
}
