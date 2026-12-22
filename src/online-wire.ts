// An invitation grants a single seat. The fragment key never goes to the server.
// Both transports carry the same sequence and cumulative acknowledgments, so a
// temporary route change can neither duplicate a purchase nor skip a command.
import { CONTENT } from './sim/data';
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function inviteKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>alphabet[v&31]).join('');
}
export function parseKey(raw:string) {
  const code=raw.trim().split('#join=').pop()!.toUpperCase().replace(/[\s-]/g,'');
  return /^[A-HJ-NP-Z2-9]{24}$/.test(code)?code:'';
}
const text=new TextEncoder(), decoder=new TextDecoder();
// Version 13 also names the content number: builds that know different things must not share a simulation.
// Reject other peers before accepting votes or gameplay orders.
const version=13;
const maxWire=18000;
const maxPending=160;
const grace=40000;
const token=(v:unknown)=>typeof v==='string' && parseKey(v)===v && v.length===24;
const direction=(host:boolean)=>host?'h':'g';
type Hooks={message:(payload:unknown)=>void; chat?:(payload:unknown)=>void; failed:(why:string)=>void; ready:()=>void};
type Packet={v:number;c:number;from:string;to:string;n:number;echo:number;ack:number;base:number;items:unknown[];chatBase?:number;chatAck?:number;chat?:unknown[];sdp?:string;bye?:boolean;receiving?:boolean};

export class SeatLink {
  readonly code:string;
  readonly host:boolean;
  private hooks:Hooks;
  private me=inviteKey();
  private peer='';
  private base=0;
  private read=0;
  private last=0;
  private serial=0;
  private stopped=false;
  private draining=false;
  private deadline=0;
  private readonly finalize=()=>this.close();
  private queue:unknown[]=[];
  private chatQueue:{item:unknown;size:number;received?:()=>void}[]=[];
  private chatBase=0;
  private chatRead=0;
  private address='';
  private key?:CryptoKey;
  private pc?:RTCPeerConnection;
  private channel?:RTCDataChannel;
  private description='';
  private negotiating=false;
  private directFailed=false;
  private remoteReady=false;
  private publishTimer=0;
  private advertised=false;
  private busy=false;
  private due=0;
  private timer=0;
  private directAt=0;
  private sending=false;
  private born=performance.now();
  private loadingUntil=0;
  // Poll the lobby at the same cadence as a four-seat match. A 650 ms
  // interval rounds up to 800 ms, delaying a fresh vote or fallback ack.
  private relayInterval=550;
  loading(yes:boolean,seats?:number){
    this.loadingUntil=yes?performance.now()+60000:0;
    // The pump runs every 200 ms. Poll active duels every other pump, while
    // leaving room under the shared IP limit for six links in larger matches.
    if(seats)this.relayInterval=seats===2?350:550;
  }
  private heard=this.born;
  // A guest can keep posting while losing every reply. Echo the last packet
  // number, including heartbeats, so both ends detect a broken return path.
  private echoed=0;
  private confirmed=this.born;
  private get contact(){return this.bound?Math.min(this.heard,this.confirmed):this.heard}
  private bound=false;
  get connected(){return this.bound && !this.stopped}
  private get receiving(){return this.directAt>0 && this.channel?.readyState==='open' && performance.now()-this.directAt<3200}
  // An open channel and fresh inbound messages alone cannot detect a one-way
  // outage. Both sides must confirm direct receipt before suspending the relay.
  get direct(){return this.receiving && this.sending}
  get retrySeconds(){return Math.max(0,Math.ceil((Math.max(this.loadingUntil,this.contact+grace)-performance.now())/1000))}
  get stalled(){return performance.now()-this.contact>6000}
  constructor(host:boolean,code:string,hooks:Hooks){
    this.code=code;this.host=host;this.hooks=hooks;
    void this.open().catch(()=>this.fail('This browser needs a secure connection. Open the game over HTTPS.'));
  }
  private async open(){
    const digest=(prefix:string)=>crypto.subtle.digest('SHA-256',text.encode(prefix+this.code));
    this.address=Array.from(new Uint8Array(await digest('hc-address:')),v=>v.toString(16).padStart(2,'0')).join('');
    this.key=await crypto.subtle.importKey('raw',await digest('hc-key:'),'AES-GCM',false,['encrypt','decrypt']);
    if(this.stopped)return;
    if(this.host)void this.negotiate();
    this.timer=window.setInterval(()=>this.pump(),200);
    this.pump();
  }
  // A direct data channel is an optimization. ICE failures must not prevent play.
  private async negotiate(remote?:string){
    if(this.negotiating||this.stopped||this.directFailed||typeof RTCPeerConnection==='undefined')return;
    this.negotiating=true;
    try{
      if(!this.pc) {
        const pc=this.pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
        const ch=this.channel=pc.createDataChannel('hc1',{negotiated:true,id:0,ordered:true});
        ch.onmessage=e=>{if(typeof e.data==='string' && e.data.length<=maxWire) {
          try{this.accept(JSON.parse(e.data),true)}catch{this.fail('Invalid message from the other player.')}
        }};
        ch.onclose=()=>{this.due=0};
        ch.onerror=()=>{this.due=0};
        pc.onicecandidate=e=>{if(!e.candidate)this.publishSDP()};
        if(!this.host && remote){
          await pc.setRemoteDescription({type:'offer',sdp:remote});
          this.remoteReady=true;
        }
        if(pc!==this.pc)return;
        await pc.setLocalDescription(this.host?await pc.createOffer():await pc.createAnswer());
        if(pc!==this.pc||this.description)return;
        if(pc.iceGatheringState==='complete')this.publishSDP();
        else this.publishTimer=window.setTimeout(()=>this.publishSDP(),2600);
      } else if(this.host && remote && !this.remoteReady) {
        await this.pc.setRemoteDescription({type:'answer',sdp:remote});
        this.remoteReady=true;
      }
    }catch{this.releaseDirect()}
    finally{this.negotiating=false}
  }
  // A host can close an unused invite while ICE is gathering. Firefox
  // throws even on reading localDescription after close. Cancel both
  // publication paths and never inspect a disposed peer on relay fallback.
  private releaseDirect(){
    clearTimeout(this.publishTimer);
    this.directFailed=true;
    this.description='';
    this.channel=undefined;
    const pc=this.pc;
    this.pc=undefined;
    if(pc){pc.onicecandidate=null;pc.close()}
  }
  private publishSDP(){
    const pc=this.pc;
    if(!pc||this.stopped||this.description||pc.signalingState==='closed')return;
    try{
      const sdp=pc.localDescription?.sdp;
      if(sdp&&sdp.length<=7000){
        clearTimeout(this.publishTimer);
        this.description=sdp;this.due=0;
      }
    }catch{this.releaseDirect()}
  }
  send(data:unknown){
    if(this.stopped)return;
    // Reserve space for a single final delivery including every pending
    // action. Defer failure until a host has broadcast this tick to all seats.
    if(this.queue.length>=maxPending || text.encode(JSON.stringify([...this.queue,data])).length>maxWire-400){
      queueMicrotask(()=>this.fail('Connection too slow. The room closed safely.'));
      return;
    }
    this.queue.push(data);
    if(this.channel?.readyState==='open')this.transmit();
    else if(this.queue.length===1)this.due=Math.min(this.due,performance.now()+150);
  }
  // A separate sequence gives orders first claim on every packet. Congested
  // chat can refuse a new message but can never evict orders or close a room.
  sendChat(item:unknown,received?:()=>void){
    if(!this.connected||this.stalled||this.draining||this.chatQueue.length>=32)return false;
    const size=text.encode(JSON.stringify(item)).length+1;
    if(size>5200||size+this.chatQueue.reduce((n,v)=>n+v.size,0)>24000)return false;
    this.chatQueue.push({item,size,received});
    if(this.chatQueue.length===1&&this.direct)this.transmit(false,true);
    return true;
  }
  private packet(sdp:boolean,bye=false,chat=true):Packet {
    const packet:Packet={v:version,c:CONTENT,from:this.me,to:this.peer,n:++this.serial,echo:this.last,ack:this.read,
      base:this.base,items:this.queue.slice(0,bye?maxPending:60)};
    packet.receiving=this.receiving;
    if(bye)packet.bye=true;
    if(this.chatRead)packet.chatAck=this.chatRead;
    if(!bye && sdp && this.description)packet.sdp=this.description;
    while(packet.items.length && text.encode(JSON.stringify(packet)).length>maxWire-100)packet.items.pop();
    if(chat&&!bye&&!this.draining&&this.chatQueue.length){
      packet.chatBase=this.chatBase;
      packet.chat=[];
      let spare=maxWire-100-text.encode(JSON.stringify(packet)).length;
      for(const {size,item} of this.chatQueue){
        if(size>spare)break;
        packet.chat.push(item);
        spare-=size;
      }
    }
    return packet;
  }
  private transmit(bye=false,chat=false){
    const ch=this.channel;
    if(ch?.readyState==='open' && ch.bufferedAmount<60000){
      try{ch.send(JSON.stringify(this.packet(false,bye,chat)))}catch{this.due=0}
    }
  }
  private accept(p:Packet,direct=false){
    if(this.stopped || !p || !token(p.from) || !Number.isSafeInteger(p.n) || p.n<1)return;
    if(p.v!==version||p.c!==CONTENT){this.fail('Different game versions. Refresh both games and invite again.');return}
    if(p.to!==this.me && p.to!==''){
      if(!this.host && !this.peer)this.fail('That seat is taken. Ask the host for a fresh invite.');
      return;
    }
    if(this.host && !p.to)return;
    if((this.peer && p.from!==this.peer)||p.n<=this.last)return;
    if(!Number.isSafeInteger(p.ack)||p.ack<0||p.ack>this.base+this.queue.length||
      !Number.isSafeInteger(p.base)||p.base<0||p.base>this.read||!Array.isArray(p.items)||p.items.length>(p.bye===true?maxPending:60))return;
    this.peer=p.from; this.last=p.n;this.heard=performance.now();
    if(!this.bound)this.confirmed=this.heard;
    if(Number.isSafeInteger(p.echo)&&p.echo>this.echoed&&p.echo<=this.serial){
      this.echoed=p.echo;this.confirmed=this.heard;
    }
    if(direct)this.directAt=this.heard;
    this.sending=p.receiving===true;
    if(typeof p.sdp==='string' && p.sdp.length<=7000 && !this.remoteReady)
      void this.negotiate(p.sdp);
    if(p.ack>this.base){this.queue.splice(0,p.ack-this.base);this.base=p.ack}
    const ack=p.chatAck;
    if(ack!==undefined&&Number.isSafeInteger(ack)&&ack>this.chatBase&&ack<=this.chatBase+this.chatQueue.length){
      const delivered=this.chatQueue.splice(0,ack-this.chatBase);
      this.chatBase=ack;
      for(const item of delivered){
        try{item.received?.()}catch{console.warn('Could not confirm chat delivery.')}
      }
    }
    if(p.to && !this.bound){this.bound=true;this.due=0;this.hooks.ready()}
    if(this.bound){
      for(let i=this.read-p.base;i<p.items.length && !this.stopped;i++){
        this.read++;this.hooks.message(p.items[i]);
      }
      const start=p.chatBase;
      if(start!==undefined&&Number.isSafeInteger(start)&&start>=0&&start<=this.chatRead&&Array.isArray(p.chat)&&p.chat.length<=32){
        for(let i=this.chatRead-start;i<p.chat.length&&!this.stopped;i++){
          this.chatRead++;
          // Keep an optional UI or media error out of the gameplay decoder.
          try{this.hooks.chat?.(p.chat[i])}
          catch{console.warn('Could not process a chat update.')}
        }
      }
    }
    if(this.draining && !this.queue.length)this.close();
    if(p.bye)this.fail('The other player left.');
  }
  private pump(){
    const now=performance.now();
    if(this.stopped)return;
    if(!this.bound && now-this.born>(this.host?300000:24000)){
      this.fail(this.host?'Invitation expired. Create another invite.':'No answer. Check the code or ask the host for another invite.');return
    }
    if(this.bound && now>this.loadingUntil && now-this.contact>grace){this.fail('Lost connection to the other player.');return}
    this.transmit(false,true);
    if(this.direct||this.busy||this.due>now)return;
    this.busy=true;
    this.due=now+(this.bound?this.relayInterval:this.peer?550:1100);
    void this.exchange().catch(()=>{
      if(!this.advertised && performance.now()-this.born>9000)this.fail('Room service unavailable. Check the connection and try again.');
    }).finally(()=>{this.busy=false});
  }
  private async exchange(bye=false){
    const side=direction(this.host);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:text.encode(side)},this.key!,
      text.encode(JSON.stringify(this.packet(true,bye))));
    const box=btoa(String.fromCharCode(...iv,...new Uint8Array(cipher)));
    const control=new AbortController(),timeout=window.setTimeout(()=>control.abort(),4800);
    try{
      const response=await fetch('/api/room',{method:'POST',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json','X-HC-Room':'1'},body:JSON.stringify({key:this.address,side,box,end:bye}),
        signal:control.signal,keepalive:bye||this.draining});
      if(!response.ok)throw Error();
      const other=await response.json();
      this.advertised=true;
      if(this.stopped||typeof other!=='string'||other.length>24600)return;
      const bytes=Uint8Array.from(atob(other),c=>c.charCodeAt(0));
      const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:text.encode(direction(!this.host))},
        this.key!,bytes.slice(12));
      try { this.accept(JSON.parse(decoder.decode(plaintext))) }
      catch { this.fail('Could not process match data. Refresh the game and invite again.') }
    }finally{clearTimeout(timeout)}
  }
  private fail(why:string){if(!this.stopped){this.close(false);this.hooks.failed(why)}}
  // A host returning to the title immediately after the last order should
  // leave the transport alive long enough to receive the final acknowledgment.
  flush(){
    if(this.stopped||this.draining)return;
    if(!this.bound||!this.queue.length){this.close();return}
    this.draining=true;
    this.hooks={ready(){},failed(){},message(){}};
    this.due=0;
    this.deadline=window.setTimeout(this.finalize,24000);
    window.addEventListener('pagehide',this.finalize,{once:true});
    this.pump();
  }
  close(announce=true){
    if(this.stopped)return;
    this.stopped=true;clearInterval(this.timer);this.chatQueue.length=0;
    if(this.draining){
      clearTimeout(this.deadline);
      window.removeEventListener('pagehide',this.finalize);
    }
    // A cancelled duplicate invite has no claim on the guest mailbox.
    if(announce && this.key && (this.host||this.bound)){
      this.transmit(true);
      void this.exchange(true).catch(()=>{});
    }
    this.releaseDirect();
  }
}
