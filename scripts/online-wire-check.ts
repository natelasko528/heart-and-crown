import {inviteKey,SeatLink} from '../src/online-wire';
import assert from 'node:assert/strict';
import {setImmediate as yieldNow} from 'node:timers/promises';
(globalThis as any).window=globalThis;
const callbacks = new Map(); let clock=1000, counter=0;
(globalThis as any).setInterval=(cb:any)=>{callbacks.set(++counter,cb);return counter};
(globalThis as any).clearInterval=(n:number)=>callbacks.delete(n);
(globalThis as any).performance={now:()=>clock};
let cache:any={}, posts:any={h:0,g:0}, relayDown=false,blockReply="";
globalThis.fetch=async(url,opts)=>{
  assert.equal(url,'/api/room');
  if (relayDown) throw new Error('network paused');
  const {key,box,side,end}=JSON.parse(String(opts?.body));
  const peer=key+(side==='h'?'g':'h');const other=cache[peer+'-end']??cache[peer]??null;
  cache[key+side+(end?'-end':'')]=box;posts[side]++;
  return new Response(JSON.stringify(side===blockReply?null:other));
};
async function steps(n:number,h:any,g:any){
 for (let i=0;i<n;i++){
  clock+=200;
  for (const cb of [...callbacks.values()])cb();
  await new Promise(r=>setTimeout(r,1));
  while (h.busy||g.busy||!h.key||!g.key) await yieldNow();
 }
}
const code=inviteKey(); const msgs:any[]=[]; const fails:any[]=[]; const chat:unknown[]=[];
let h:any=new SeatLink(true,code,{ready(){},failed(s){fails.push(['host',clock,s])},message(a){msgs.push(['host',a])}});
let g:any=new SeatLink(false,code,{ready(){g.send('hello')},failed(s){fails.push(['guest',clock,s])},message(a){msgs.push(['guest',a])},chat(a){chat.push(a)}});
await steps(28,h,g);
assert(h.connected && g.connected);
assert.deepEqual(msgs,[['host','hello']]);msgs.length=0;
relayDown=true;
for(let i=0;i<32;i++){h.send(i);await steps(1,h,g)}
assert(g.stalled && h.stalled);
await steps(120,h,g);
assert(g.connected&&h.connected&&g.retrySeconds>0&&g.retrySeconds<12);
relayDown=false;
await steps(20,h,g);
assert.deepEqual(msgs,Array.from({length:32},(_,i)=>['guest',i]));
console.log('Relay recovery from 30.4s loss PASS; 32 items delivered once in order');
for(const side of ['g','h']){
  blockReply=side;
  const sent=[];
  for(let i=0;i<168;i++){
    if(!h.stalled){const value='tick-'+side+i;h.send(value);sent.push(value)}
    await steps(1,h,g);
  }
  assert(h.stalled&&g.stalled&&h.connected&&g.connected&&sent.length<45);
  blockReply='';
  await steps(20,h,g);
  assert(!h.stalled&&!g.stalled);
  for(const value of sent)assert.equal(msgs.filter(m=>m[1]===value).length,1);
  assert.deepEqual(fails,[]);
}
console.log('One-way relay loss in each direction for 33.6s paused both peers and resumed once PASS');
let dropH=false,dropG=false;
h.channel={readyState:'open',bufferedAmount:0,send(a:string){if(!dropH)g.accept(JSON.parse(a),true)}};
g.channel={readyState:'open',bufferedAmount:0,send(a:string){if(!dropG)h.accept(JSON.parse(a),true)}};
await steps(8,h,g);assert(h.direct && g.direct);
dropH=dropG=true;
let confirmations=0;
assert(h.sendChat('allies',()=>confirmations++));
assert.equal(confirmations,0);
h.send('retry');await steps(26,h,g);
assert.deepEqual(chat,['allies']);
assert.equal(confirmations,1);
assert.equal(msgs[msgs.length-1][1],'retry');
console.log('Symmetric direct outage relay fallback PASS');
dropH=dropG=false;
await steps(10,h,g);assert(h.direct && g.direct);
assert(h.sendChat('room'));
await steps(4,h,g);
assert.deepEqual(chat,['allies','room']);
assert.equal(confirmations,1);
dropH=true; posts={h:0,g:0};h.send('asym');
await steps(122,h,g);
assert.equal(msgs.filter(m=>m[1]==='asym').length,1);
assert.deepEqual(fails,[]);
assert(h.connected && g.connected && posts.h && posts.g);
console.log('One-way direct outage relay fallback PASS');
Object.assign(globalThis,{addEventListener(){},removeEventListener(){}});
h.send('result');
h.flush();
await steps(20,h,g);
assert.equal(msgs.filter(m=>m[1]==='result').length,1);
assert(!h.connected);
console.log('Drained final order before closing PASS');
g.close(false);

// Pagehide can stop timers with more than one ordinary packet outstanding.
// A delayed live write must never supersede the final packet.
const invite=inviteKey(), delivered:number[]=[];
const host=new SeatLink(true,invite,{ready(){},failed:assert.fail,message(){}});
const guest=new SeatLink(false,invite,{ready(){},failed(){},message(v){delivered.push(Number(v))}});
await steps(28,host,guest);
assert(host.connected && guest.connected);
for(let n=0;n<=72;n++)host.send(n);
host.flush();
host.close();
await steps(18,host,guest);
assert.deepEqual(delivered,Array.from({length:73},(_,i)=>i));
guest.close(false);
console.log('Delivered all 73 pending messages on immediate page exit PASS');

// Optional chat has a separate sequence. Fill that queue and force a gameplay
// packet to use the whole remaining budget. Chat must drain behind the order,
// without ever evicting it or turning a chat event into a simulation command.
{
  const key=inviteKey(), order={kind:'order',data:'a'.repeat(14300)};
  const voice=(id:number)=>({kind:'voice',id,data:'b'.repeat(4750)});
  const seen:unknown[]=[], reverse:unknown[]=[];
  const a=new SeatLink(true,key,{ready(){},failed:assert.fail,message(){assert.fail('Unexpected gameplay packet')},chat(v){reverse.push(v)}});
  const b=new SeatLink(false,key,{ready(){},failed(){},message(v){seen.push(v)},chat(v){seen.push(v)}});
  await steps(25,a,b);
  assert(a.connected&&b.connected);
  relayDown=true;
  for(let i=0;i<5;i++)assert(a.sendChat(voice(i)));
  assert(!a.sendChat(voice(5)));
  assert(!a.sendChat('c'.repeat(5200)));
  a.send(order);
  for(let i=0;i<32;i++)assert(b.sendChat(i));
  assert(!b.sendChat(32));
  await steps(36,a,b);
  assert(a.stalled&&b.stalled&&!a.sendChat('later'));
  assert.deepEqual(seen,[]);assert.deepEqual(reverse,[]);
  relayDown=false;
  await steps(48,a,b);
  assert.deepEqual(seen,[order,...Array.from({length:5},(_,i)=>voice(i))]);
  assert.deepEqual(reverse,Array.from({length:32},(_,i)=>i));
  assert(a.connected&&b.connected&&a.sendChat('clear'));
  await steps(10,a,b);
  assert.equal(seen[6],'clear');
  assert.equal(seen.length,7);
  a.close(false);b.close(false);
  console.log('Chat congestion, simultaneous traffic, gameplay priority and independent retry sequences passed.');
}

// A second invitation starts gathering ICE as soon as the first guest joins.
// Starting the match closes that unused invitation before its timer can fire.
// Model Firefox's throwing SDP getters and deliver a late ICE completion.
{
  const original=globalThis.RTCPeerConnection;
  const peers:FakePeer[]=[];
  class FakePeer {
    signalingState='stable';
    iceGatheringState='gathering';
    onicecandidate:((e:{candidate:null})=>void)|null=null;
    constructor(){peers.push(this)}
    createDataChannel(){return {readyState:'connecting'}}
    createOffer(){return Promise.resolve({type:'offer',sdp:'pending'})}
    setLocalDescription(){return Promise.resolve()}
    get localDescription(){
      if(this.signalingState==='closed')throw new Error('Peer connection is closed');
      return {sdp:'pending'};
    }
    close(){this.signalingState='closed'}
  }
  try{
    (globalThis as any).RTCPeerConnection=FakePeer;
    const unused=new SeatLink(true,inviteKey(),{ready(){},failed:assert.fail,message(){}});
    await steps(2,unused,unused);
    const peer=peers[0],late=peer.onicecandidate;
    assert(late);
    unused.close(false);
    assert.equal(peer.signalingState,'closed');
    assert.equal(peer.onicecandidate,null);
    late({candidate:null});
    assert.equal((unused as any).description,'');
    console.log('Closing an unused invitation detaches ICE and ignores late SDP publication.');
  }finally{globalThis.RTCPeerConnection=original}
}

// Earlier peers cannot reserve a reconnect ticket. Ensure the mismatch
// is shown before accepting an order or starting a game.
{
  let error='';
  const link:any=new SeatLink(false,inviteKey(),{failed:(s:string)=>error=s,ready:()=>assert.fail('Unexpected connection'),message:()=>assert.fail('Unexpected order')});
  const packet=link.packet(false);
  assert(packet.v>11);
  link.accept({...packet,from:inviteKey(),v:11},true);
  assert.match(error,/Different game versions/);
  assert(!link.connected);
  console.log('Earlier reconnect clients rejected before replay PASS');
}
