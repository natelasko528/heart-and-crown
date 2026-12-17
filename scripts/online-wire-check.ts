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
const code=inviteKey(); const msgs:any[]=[]; const fails:any[]=[];
let h:any=new SeatLink(true,code,{ready(){},failed(s){fails.push(['host',clock,s])},message(a){msgs.push(['host',a])}});
let g:any=new SeatLink(false,code,{ready(){g.send('hello')},failed(s){fails.push(['guest',clock,s])},message(a){msgs.push(['guest',a])}});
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
h.send('retry');await steps(26,h,g);
assert.equal(msgs[msgs.length-1][1],'retry');
console.log('Symmetric direct outage relay fallback PASS');
dropH=dropG=false;
await steps(10,h,g);assert(h.direct && g.direct);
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
