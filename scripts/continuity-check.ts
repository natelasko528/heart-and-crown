import assert from 'node:assert/strict';
import { applyOrder, createMatch, defaults, matchDigest, tickMatch, type Order } from '../src/online-match';
import { Journal, Playback, Receiver, fragments } from '../src/online-journal';
import { HOLD_TICKS, tickBeacons } from '../src/online-dominion';
import { inviteKey } from '../src/online-wire';
import { remember, takeTicket, TICKET_STORE, TICKET_LIFE } from '../src/online-recovery';
import { canReach } from '../src/sim/sim';

const storage = new Map<string,string>();
Object.assign(globalThis,{sessionStorage:{
  setItem:(key:string,value:string)=>storage.set(key,value),
  getItem:(key:string)=>storage.get(key),removeItem:(key:string)=>storage.delete(key)
}});
assert(remember(inviteKey(),1,12,1));
assert.equal(takeTicket()?.seat,1);
assert.equal(takeTicket(),undefined);
for(const expires of [Date.now()-1,Date.now()+TICKET_LIFE*2]){
  storage.set(TICKET_STORE,JSON.stringify({key:inviteKey(),seat:1,seed:12,round:1,expires}));
  assert.equal(takeTicket(),undefined);
}
for(const layout of ['classic','straits'] as const)for(const players of [2,3,4])for(const seed of [0,1,19,42,909,0xffffffff]){
  const s=createMatch({players,seed,layout,mode:'dominion'});
  assert.equal(s.beaconControl!.posts.length,3);
  for(const p of s.beaconControl!.posts)for(const c of s.companies)assert(canReach(s,c,p.x,p.y));
}
const s=createMatch({players:2,seed:21,mode:'dominion'});
const d=s.beaconControl!;
const [a,b]=d.posts;
const at=(u:{x:number;y:number},p:{x:number;y:number})=>{u.x=p.x+.5;u.y=p.y+.5};
at(s.companies[0],a);at(s.generals![0],b);
for(let i=0;i<HOLD_TICKS-1;i++)tickBeacons(s);
assert.equal(d.ticks,HOLD_TICKS-1);
assert.equal(s.over,null);
at(s.companies[1],a);tickBeacons(s);
assert.equal(a.owner,-2);assert.equal(d.holder,-1);assert.equal(d.ticks,0);
s.companies[1].route=30;
for(let i=0;i<HOLD_TICKS;i++)tickBeacons(s);
assert.equal(s.over!.type,'dominion');assert.equal(s.over!.winner,0);
console.log('Single-use ticket expiry, reachable beacons, contest reset and a full 180-second hold PASS');

const config={...defaults,minutes:45 as const};
const game=createMatch({players:2,seed:45,...config});
const events=new Journal(45,2,config);
const send=(o:Order)=>{
  assert.equal(applyOrder(game,0,o),'');
  events.append(game.tick,0,o);
};
send({kind:'research',id:'masonry'});
const command:Order={kind:'troops',mode:'hold',ids:[game.companies[0].id],x:0,y:0};
for(let i=0;i<700;i++)send(command);
const checkpoint=events.snapshot(game);
assert(!/ticket|chat|voice|ping|invite|signal|message|token|names/.test(checkpoint));
assert.throws(()=>new Receiver(0,false));
assert.throws(()=>new Receiver(99999,false));
for(const compressed of [false,true]){
  const {parts,gzip}=await fragments(checkpoint,compressed);
  assert(parts.length>=1&&(gzip||parts.length>2));
  const receiver=new Receiver(parts.length,gzip);
  assert.throws(()=>receiver.add(1,parts[0]));
  for(const [i,part] of parts.entries()){
    assert(new TextEncoder().encode(JSON.stringify({t:'part',index:i,part})).length<18000);
    await assert.rejects(receiver.read());
    receiver.add(i,part);
    assert.throws(()=>receiver.add(i,part));
  }
  const restored=new Playback(await receiver.read());
  assert.equal(matchDigest(game),matchDigest(restored.state));
  assert.equal(restored.journal.length,events.length);
}
for(const key of ['order','digest','sequence','tick','private']){
  const forged=JSON.parse(checkpoint);
  if(key==='order')forged.commands[0][3].password='invalid';
  if(key==='digest')forged.digest='bad0bad0';
  if(key==='sequence')forged.commands[2][0]=1;
  if(key==='tick')forged.commands[1][1]=1;
  if(key==='private')forged.commands[1][3]={kind:'signal'};
  assert.throws(()=>new Playback(JSON.stringify(forged)));
}
console.log('Interrupted, duplicate, private and invalid chunks rejected. Compressed and plain gameplay checkpoints replayed once.');
while(!game.over){
  if(game.tick===50)send({kind:'surrender'});
  else tickMatch(game);
}
const short=new Playback(events.snapshot(game));
await short.restore(()=>true,()=>{});
assert.deepEqual(short.state.log,game.log);
assert.equal(matchDigest(short.state),matchDigest(game));
const long=createMatch({...config,seed:22,players:2});
const book=new Journal(22,2,config);
while(!long.over){
  if(long.tick===100||long.tick===2200||long.tick===6700){
    const action:Order={kind:'troops',mode:'move',ids:[long.companies[0].id],x:long.kingdoms[0].hx,y:long.kingdoms[0].hy};
    assert.equal(applyOrder(long,0,action),'');book.append(long.tick,0,action);
  }
  tickMatch(long);
}
assert.equal(long.tick,13500);
const replay=new Playback(book.snapshot(long));
await replay.restore(()=>true,()=>{});
assert.equal(matchDigest(replay.state),matchDigest(long));
assert.deepEqual(replay.state.log,long.log);
assert.deepEqual(replay.state.over,long.over);
console.log('Full 45-minute match and command recording matched every timeline event, victory and final digest PASS');
