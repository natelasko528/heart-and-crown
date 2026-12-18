import type {State} from './sim/sim';
import {sightOwners} from './sim/field-sight';
import {validVoiceSignal,type VoiceSignal} from './online-voice';

// The host relays private room traffic. Speech itself uses peer media tracks.
// None of these events are commands, replay inputs, log entries or save data.
export type Scope='room'|'allies';
export interface ChatOut {
  text(scope:Scope,text:string,expected?:readonly number[],receipt?:(problem:string)=>void):string;
  voice(to:number,signal:VoiceSignal):boolean;
  allies():number[];
}
export interface ChatIn {
  text(from:number,scope:Scope,text:string,id:number):void;
  delivered?(id:number):void;
  voice(from:number,signal:VoiceSignal):void;
  voiceFailed(to:number,sid:string):void;
  notice(error:string):void;
  update():void;
  destroy():void;
  back():boolean;
}

const offline='Chat unavailable. Reconnect and try again.';
const alliesChanged='Your allies changed. Check the list before sending again.';
const slow='Messages are coming too fast. Wait a moment.';
const ignored=/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g;
const clean=(v:unknown)=>typeof v==='string'&&v.length<=240?v.replace(ignored,' ').trim():'';
export {clean as cleanChat};
const fields=(m:Record<string,unknown>,...keys:string[])=>Object.keys(m).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(m,k));
function limiter(max:number,rate:number){
  let left=max,stamp=0;
  return (now:number)=>{
    left=Math.min(max,left+Math.max(0,now-stamp)*rate/1000);stamp=now;
    if(left<1)return false;
    left--;return true;
  };
}

// The sender's identity always comes from its bound SeatLink. Guests only
// receive host-stamped events. Never forward an arbitrary guest envelope.
export function chatProtocol(s:State,seat:number,send:(to:number,m:unknown,received?:()=>void)=>boolean,
    mount:(out:ChatOut)=>ChatIn,now=()=>performance.now()){
  const active=(id:unknown):id is number=>typeof id==='number'&&Number.isInteger(id)&&id>=0&&id<4&&
    !s.over&&!!s.kingdoms[id]?.human&&s.kingdoms[id].alive;
  const targets=(from:number,scope:Scope)=>{
    const mask=scope==='allies'?sightOwners(s,from):15;
    return s.kingdoms.filter(k=>k.id!==from&&active(k.id)&&!!(mask&(1<<k.id))).map(k=>k.id);
  };
  const mask=(ids:number[])=>ids.reduce((m,i)=>m|(1<<i),0);
  const rates=Array.from({length:4},()=>({text:limiter(5,1),voice:limiter(24,1.6),warning:limiter(1,1)}));
  let ui:ChatIn|undefined,closed=false,serial=0;
  const last=[0,0,0,0];
  const validId=(id:unknown):id is number=>typeof id==='number'&&Number.isSafeInteger(id)&&id>0;
  // The composer waits on only the newest submission in each channel.
  // Equal text from an older attempt is never a receipt for the new draft.
  const pending=new Map<Scope,{id:number;text:string;reply:(problem:string)=>void}>();
  function settle(scope:Scope,id:number,error:string,text?:string){
    const request=pending.get(scope);
    if(!request||request.id!==id||(!error&&request.text!==text))return;
    pending.delete(scope);
    request.reply(error);
  }
  function feedback(from:number,error:string){
    if(!from)ui?.notice(error);
    else send(from,{kind:'notice',error});
  }
  function routeText(from:number,scope:Scope,text:string,expected:number,id:number){
    const recipients=targets(from,scope);
    // A new ally must not receive a message queued for an old alliance.
    if(scope==='allies'&&mask(recipients)!==expected)return alliesChanged;
    if(!recipients.length)return scope==='allies'?'You have no active allies.':'No other commanders are active.';
    const data={kind:'text',from,scope,text,id};
    // The host echo accepts the draft. Mark it delivered only once every
    // intended peer link has acknowledged the corresponding chat packet.
    let sent=0,waiting=recipients.length,echoed=false;
    function confirm(){
      if(closed||!echoed||waiting!==0)return;
      if(from)send(from,{kind:'delivered',id});
      else ui?.delivered?.(id);
    }
    for(const to of recipients){
      if(!to){ui?.text(from,scope,text,id);sent++;waiting--}
      else if(send(to,data,()=>{waiting--;confirm()}))sent++;
    }
    if(!sent)return offline;
    if(from)send(from,data);
    else ui?.text(from,scope,text,id);
    echoed=true;confirm();
    if(sent<recipients.length)feedback(from,'Some players could not receive that message.');
    return '';
  }
  function routeVoice(from:number,to:number,signal:VoiceSignal){
    if(!to){ui?.voice(from,signal);return !!ui}
    return send(to,{kind:'voice',from,signal});
  }
  function receive(peer:number,payload:unknown){
    if(closed||s.over||!payload||typeof payload!=='object'||Array.isArray(payload))return;
    const m=payload as Record<string,unknown>;
    if(seat!==0){
      if(peer!==0||!ui||!active(seat))return;
      if(m.kind==='delivered'&&validId(m.id)){ui.delivered?.(m.id);return}
      if(m.kind==='notice'&&typeof m.error==='string'){ui.notice(m.error.slice(0,100));return}
      if(m.kind==='voice-failed'&&active(m.to)&&m.to!==seat&&typeof m.sid==='string'&&/^[0-9a-f]{24}$/.test(m.sid)){
        ui.voiceFailed(m.to,m.sid);return;
      }
      if(m.kind==='rejected'&&validId(m.id)&&(m.scope==='room'||m.scope==='allies')&&
          typeof m.error==='string'&&m.error.trim()){
        settle(m.scope,m.id,m.error.slice(0,100));
        return;
      }
      if(!active(m.from))return;
      if(m.kind==='text'&&validId(m.id)&&(m.scope==='room'||m.scope==='allies')){
        const body=clean(m.text);
        if(!body)return;
        if(m.from===seat)settle(m.scope,m.id,'',body);
        ui.text(m.from,m.scope,body,m.id);
      }else if(m.kind==='voice'&&seat!==m.from&&validVoiceSignal(m.signal))ui.voice(m.from,m.signal);
      return;
    }
    if(!peer||!active(peer))return;
    const limit=rates[peer];
    if(m.kind==='text'&&fields(m,'kind','scope','text','expected','id')&&validId(m.id)&&m.id>last[peer]&&
        (m.scope==='room'||m.scope==='allies')&&typeof m.expected==='number'&&Number.isInteger(m.expected)){
      const body=clean(m.text);
      if(!body)return;
      last[peer]=m.id;
      const why=limit.text(now())?routeText(peer,m.scope,body,m.expected,m.id):slow;
      if(why&&(why!==slow||limit.warning(now())))send(peer,{kind:'rejected',scope:m.scope,id:m.id,error:why});
    }else if(m.kind==='voice'&&fields(m,'kind','to','signal')&&active(m.to)&&peer!==m.to&&
        validVoiceSignal(m.signal)){
      const allowed=limit.voice(now());
      const forwarded=allowed&&routeVoice(peer,m.to,m.signal);
      if(!forwarded&&m.signal.kind!=='leave'&&(allowed||limit.warning(now())))
        send(peer,{kind:'voice-failed',to:m.to,sid:m.signal.sid});
    }
  }
  ui=mount({
    allies:()=>active(seat)?targets(seat,'allies'):[],
    text(scope,value,audience,receipt){
      if(closed||!active(seat)||!(scope==='room'||scope==='allies'))return offline;
      const text=clean(value);
      if(!text)return 'Write a message of up to 240 characters.';
      const recipients=targets(seat,scope);
      // Bind the draft to the exact audience the player reviewed. Comparing
      // the size alone would silently admit a new ally in place of an old one.
      if(scope==='allies'&&(!Array.isArray(audience)||audience.length!==recipients.length||
          recipients.some(id=>!audience.includes(id))))return alliesChanged;
      if(!recipients.length)return scope==='allies'?'You have no active allies.':'No other commanders are active.';
      const expected=mask(recipients);
      if(!rates[seat].text(now()))return slow;
      const id=++serial;
      if(!seat)return routeText(0,scope,text,expected,id);
      pending.set(scope,{id,text,reply:receipt??(problem=>{if(problem)ui?.notice(problem)})});
      if(send(0,{kind:'text',scope,text,expected,id}))return '';
      pending.delete(scope);
      return offline;
    },
    voice(to,signal){
      if(closed||!active(seat)||!active(to)||to===seat||!validVoiceSignal(signal)||!rates[seat].voice(now()))return false;
      return seat===0?routeVoice(seat,to,signal):send(0,{kind:'voice',to,signal});
    }
  });
  function detach(){
    pending.clear();
    const current=ui;ui=undefined;current?.destroy();
  }
  return {
    receive,
    back:()=>ui?.back()??false,
    update(){
      // A defeated host still relays between the surviving players.
      if(!active(seat))detach();else ui?.update();
    },
    destroy(){closed=true;detach()}
  };
}
