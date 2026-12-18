import assert from 'node:assert/strict';
import {applyOrder,createMatch,matchDigest} from '../src/online-match';
import {treatyView} from '../src/online-treaties';
import {chatProtocol,type ChatOut} from '../src/chat-protocol';

function room(players:number,mode:'coop'|'versus'){
  const state=createMatch({players,seed:623,mode});
  const sent:ChatOut[]=[],logs=Array.from({length:players},()=>[] as unknown[]);
  const messages:{from:number;to:number;data:unknown}[]=[];
  let time=0;
  const disconnected=new Set<number>();
  const pipes=logs.map((log,from)=>chatProtocol(state,from,(to,data)=>{
    assert(to===0||from===0);
    assert(to!==from);
    if(disconnected.has(to))return false;
    messages.push({from,to,data});
    return true;
  },out=>{
    sent.push(out);
    return {
      text(from,scope,body){log.push([from,scope,body])},voice(...v){log.push(v)},notice(v){log.push(v)},
      voiceFailed(to,id){log.push(['voice-failed',to,id])},
      back(){return false},destroy(){log.push('destroyed')},update(){}
    };
  },()=>time));
  function deliver(){
    while(messages.length){
      const {to,from,data}=messages.shift()!;
      pipes[to].receive(from,data);
    }
  }
  function reset(){for(const log of logs)log.length=0;time+=60000}
  return {state,sent,pipes,deliver,logs,reset,messages,disconnected};
}

const join={kind:'join',sid:'a'.repeat(24)} as const;
for(const players of [2,3,4])for(const mode of ['coop','versus'] as const){
  const {state,sent,pipes,deliver,logs,reset}=room(players,mode);
  const digest=matchDigest(state),before=structuredClone(state);
  for(let i=0;i<players;i++){
    const others=logs.map((_,j)=>j).filter(j=>j!==i);
    assert.deepEqual(sent[i].allies(),mode==='coop'?others:[]);
    assert.equal(sent[i].text('room','  North\nbridge! 🛡  '),'');
    deliver();
    for(const log of logs)assert.deepEqual(log,[[i,'room','North bridge! 🛡']]);
    reset();
    for(const to of others){
      assert(sent[i].voice(to,join));deliver();
      logs.forEach((log,j)=>assert.deepEqual(log,j===to?[[i,join]]:[]));
      reset();
    }
    assert(!sent[i].voice(i,join));
    assert(!sent[i].voice(players,join));
    assert(sent[i].text('room','a'.repeat(241)));
    assert(sent[i].text('room','\u0000\u2069 '));
  }
  // Never trust sender, embedded player names, arbitrary payload or AI ids.
  for(const obj of [null,{},[],{kind:'text',from:0,text:'x',scope:'room',expected:0},
      {kind:'text',text:'x',scope:'bogus',expected:0},{kind:'voice',to:2,from:1,signal:join},
      {kind:'voice',to:0,signal:{kind:'offer',sid:'',sdp:'bogus'}},
      {kind:'voice',to:0,signal:{...join,extra:1}},
      {kind:'order',order:{kind:'surrender'}}])pipes[0].receive(1,obj);
  pipes[0].receive(players,{kind:'voice',to:0,signal:join});
  pipes[1].receive(1,{kind:'text',from:0,scope:'room',text:'spoofed'});
  deliver();
  for(const log of logs)assert.deepEqual(log,[]);
  reset();
  for(let i=0;i<5;i++)assert.equal(sent[1].text('room','hello'),'');
  assert(sent[1].text('room','slow down'));
  for(let i=0;i<24;i++)assert(sent[1].voice(0,join));
  assert(!sent[1].voice(0,join));
  deliver();
  assert.equal(logs[0].length,29);
  assert.deepEqual(state,before);
  assert.equal(matchDigest(state),digest);
  reset();
  assert.equal(sent[1].text('room','after cooldown'),'');
  deliver();
  assert.equal(logs[0].length,1);
}
console.log('Two to four players passed seat binding, validation, rate limits, one-peer signaling and digest isolation.');

{
  const {state,sent,pipes,deliver,logs,reset}=room(4,'versus');
  function ally(a:number,b:number){
    assert.equal(applyOrder(state,a,{kind:'treaty',target:b,action:'ally'}),'');
    const id=treatyView(state,a,b).offer!.id;
    assert.equal(applyOrder(state,b,{kind:'treaty',target:a,action:'accept',id}),'');
  }
  assert(sent[1].text('allies','no allies yet',[]));
  ally(1,2);
  const draft=sent[1].allies();
  assert.deepEqual(draft,[2]);
  assert.match(sent[1].text('allies','unspecified audience'),/allies changed/);
  assert.match(sent[1].text('allies','wrong audience',[3]),/allies changed/);
  assert.match(sent[1].text('allies','duplicate audience',[2,2]),/allies changed/);
  assert.equal(sent[1].text('allies','first',draft),'');
  deliver();
  assert.deepEqual(logs,[[],[[1,'allies','first']],[[1,'allies','first']],[]]);
  reset();
  const rejected:string[]=[];
  assert.equal(sent[1].text('allies','queued for two',draft,v=>rejected.push(v)),'');
  ally(1,3);deliver();
  assert.match(rejected[0],/allies changed/);
  // The new ally joined after the player began a second draft. No message
  // can enter the wire until the updated audience is explicitly passed.
  assert.match(sent[1].text('allies','stale draft',draft),/allies changed/);
  assert.match(sent[1].text('allies','replaced ID',[2,2]),/allies changed/);
  deliver();
  assert.equal(rejected.length,1);
  assert.deepEqual(logs[2],[]);assert.deepEqual(logs[3],[]);
  reset();
  state.kingdoms[0].alive=false;
  pipes[0].update();
  assert.deepEqual(logs[0],['destroyed']);
  assert.equal(sent[1].text('allies','new group',[3,2]),'');
  deliver();
  for(const log of logs.slice(1))assert.deepEqual(log,[[1,'allies','new group']]);
  reset();
  state.time+=181;
  assert.deepEqual(sent[1].allies(),[]);
  assert.match(sent[1].text('allies','expired draft',[2,3]),/allies changed/);
  pipes[0].receive(1,{kind:'text',scope:'allies',text:'expired',expected:12,id:99});
  deliver();
  assert.deepEqual(logs[2],[]);assert.deepEqual(logs[3],[]);
  reset();
  assert(sent[1].voice(2,join));
  state.kingdoms[1].alive=false;
  pipes[1].update();deliver();
  assert.deepEqual(logs[1],['destroyed']);
  assert.deepEqual(logs[2],[]);
  assert(sent[1].text('room','eliminated'));
  pipes[1].destroy();
  assert.deepEqual(logs[1],['destroyed']);
}
console.log('Alliance-only delivery, changing recipients, expired treaties, defeated host and departure cleanup passed.');

{
  const {state,sent,deliver,logs}=room(4,'coop');
  const draft=sent[0].allies();
  assert.deepEqual(draft,[1,2,3]);
  state.kingdoms[2].alive=false;
  assert.match(sent[0].text('allies','stale host draft',draft),/allies changed/);
  assert.match(sent[0].text('allies','unreviewed host draft'),/allies changed/);
  deliver();
  assert.deepEqual(logs,[[],[],[],[]]);
  assert.equal(sent[0].text('allies','reviewed host draft',sent[0].allies()),'');
  deliver();
  const accepted=[[0,'allies','reviewed host draft']];
  assert.deepEqual(logs,[accepted,accepted,[],accepted]);
}
console.log('Guest and host drafts require exact ally sets before submission and again at relay time.');

{
  const {sent,pipes,deliver,messages,logs}=room(3,'coop');
  const ack:string[]=[],seat=sent[1],body='Hold the bridge';
  const submit=()=>seat.text('allies',body,seat.allies(),v=>ack.push(v));
  assert.equal(submit(),'');
  const first=messages.shift()!.data as {id:number};
  assert(Number.isSafeInteger(first.id)&&first.id>0);
  pipes[0].receive(1,first);
  const delayed=messages.pop()!.data;
  deliver();
  assert.equal(submit(),'');
  const next=messages.shift()!.data as {id:number};
  assert(next.id>first.id);
  const reject={kind:'rejected',scope:'allies',error:'Rejected',id:first.id};
  // Simulate an old echo and rejection arriving while an identical retry
  // is in flight. Room notices, another seat and wrong bodies never count.
  pipes[1].receive(0,delayed);
  pipes[1].receive(0,reject);
  pipes[1].receive(0,{kind:'notice',error:'No connection',id:next.id});
  pipes[1].receive(0,{...reject,id:next.id,scope:'room'});
  pipes[1].receive(0,{kind:'text',scope:'allies',id:next.id,text:'different',from:1});
  pipes[1].receive(0,{kind:'text',scope:'allies',id:next.id,text:body,from:2});
  assert.deepEqual(ack,[]);
  for(const id of [undefined,-1,0,1.5,Infinity,first.id])pipes[0].receive(1,{...next,id});
  assert.equal(messages.length,0);
  pipes[0].receive(1,next);
  pipes[0].receive(1,next);
  deliver();
  assert.deepEqual(ack,['']);
  assert.equal(logs[0].length,2,'replayed submissions must not duplicate delivery');
  assert.equal(submit(),'');
  const last=messages.shift()!.data as {id:number};
  pipes[0].receive(1,{...last,expected:0});deliver();
  assert.equal(ack.length,2);
  assert.match(ack[1],/allies changed/);
  pipes[1].receive(0,{...reject,id:last.id});
  assert.equal(ack.length,2);
}
{
  const {sent,pipes,deliver,logs,disconnected}=room(3,'coop');
  disconnected.add(2);
  assert(sent[1].voice(2,join));
  deliver();
  assert.deepEqual(logs[1],[['voice-failed',2,join.sid]]);
  assert.deepEqual(logs[2],[]);
  pipes[1].receive(2,{kind:'voice-failed',to:2,sid:join.sid});
  assert.equal(logs[1].length,1,'only the host may report a relay failure');
  assert(!sent[0].voice(2,join),'a host gets the failure directly');
  disconnected.clear();
  assert(sent[1].voice(2,join));deliver();
  assert.deepEqual(logs[2],[[1,join]]);
  assert.equal(logs[1].length,1);
}
console.log('Unique text receipts, stale identical drafts, unrelated notices and failed guest voice forwarding passed.');

{
  const {sent,deliver,logs,disconnected}=room(3,'coop');
  disconnected.add(2);
  assert.equal(sent[0].text('room','Move west'),'');
  assert.match(String(logs[0][logs[0].length-1]),/Some players/);
  deliver();
  assert.deepEqual(logs[1],[[0,'room','Move west']]);
  assert.deepEqual(logs[2],[]);
  disconnected.add(1);
  assert.match(sent[0].text('room','Hold now'),/Reconnect/);
}
console.log('Host receives a partial delivery warning or a full failure when links are down.');
