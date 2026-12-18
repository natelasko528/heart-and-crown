// Compare the drawing commands and offscreen terrain buffers. The browser
// workflow separately checks visual quality and interaction on actual canvas.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { MiniatureMap } from '../src/miniature-map';
import { createMatch } from '../src/online-match';
import { applyTreaty, tickTreaties, TERMS } from '../src/online-treaties';
import { newGame, type State } from '../src/sim/sim';

const calls:unknown[]=[];
let uploads=0;
class Pixels {
  data:Uint8ClampedArray;
  constructor(w:number,h:number){this.data=new Uint8ClampedArray(w*h*4)}
}
class Buffer {
  digest='';
  getContext(){
    return {putImageData:(image:Pixels)=>{uploads++;this.digest=createHash('sha256').update(image.data).digest('hex')}};
  }
}
Object.assign(globalThis,{ImageData:Pixels,document:{createElement:()=>new Buffer()}});
const recorder=new Proxy({},{
  get(_,key){return (...args:unknown[])=>calls.push([key,...args.map(a=>a instanceof Buffer?a.digest:a)])},
  set(_,key,value){calls.push([key,value]);return true}
});
const canvas={width:208,height:208,clientWidth:104,getContext:()=>recorder} as unknown as HTMLCanvasElement;
const painter=new MiniatureMap();
function paint(s:State,seat=0){
  calls.length=0;
  const previous=structuredClone(s);
  painter.draw(canvas,s,seat,[[0,6],[4,0],[10,4],[6,10]]);
  assert.deepEqual(s,previous);
  return JSON.stringify(calls);
}

for(const size of ['small','medium','large','grand'] as const){
  const s=newGame({seed:1739,size,difficulty:1,tutorial:false});
  // Simulate an older save which didn't include generals.
  delete s.generals;
  const first=paint(s);
  const frozen=uploads;
  assert.equal(paint(s),first);
  assert.equal(uploads,frozen,'camera-only redraws reuse terrain and sight bitmaps');
  const known=s.terrain.slice();
  for(let i=0;i<s.terrain.length;i++)if(!s.explored[i])s.terrain[i]=(known[i]+3)%6;
  painter.reset();
  assert.equal(paint(s),first,'even concealed terrain bordering explored tiles stays private');
  const i=s.explored.indexOf(0);
  s.explored[i]=1;
  const expanded=paint(s);
  assert.notEqual(expanded,first);
  painter.reset();
  assert.equal(paint(s),expanded,'incremental reveal matches a fresh raster');
  s.explored[i]=0;
  assert.equal(paint(s),first);
}
console.log('Minimap terrain privacy, legacy saves and incremental exploration passed at all four sizes.');
const s=createMatch({players:4,seed:724});
const troop=s.companies.find(c=>!c.owner)!,leader=s.generals![0];
const hidden=paint(s,1);
troop.x+=.2;leader.y+=.2;
assert.equal(paint(s,1),hidden);
const observer=paint(s,0);
assert.notEqual(observer,hidden);
assert.equal(paint(s,1),hidden,'switching seats cannot retain old sight');
assert.equal(applyTreaty(s,0,{kind:'treaty',action:'ally',target:1}),'');
const id=s.treaties!.pairs[0].offer!.id;
assert.equal(applyTreaty(s,1,{kind:'treaty',action:'accept',target:0,id}),'');
const friends=paint(s,1);
assert.notEqual(friends,hidden);
leader.y+=.6;
assert.notEqual(paint(s,1),friends);
s.time=TERMS.alliance+1;tickTreaties(s);
assert.equal(paint(s,1),hidden);
console.log('Minimap sight and symbols passed concealed movement, seat changes, alliance sharing and expiry.');

// A public opening chart is not a live report from beyond our scouts.
const remote=createMatch({players:2,seed:724});
const home=remote.kingdoms[0],x=home.hx,y=home.hy+1,idx=y*remote.w+x;
remote.camps=[{id:remote.nextId++,kind:'camp',x,y,hp:50,maxHp:50,gar:1,next:60}];
remote.proj=[{id:remote.nextId++,kind:'manuscript',x:x+1,y,owner:-1,name:'Scroll'}];
const opening=paint(remote,1);
assert.equal(painter.label(idx),'Bandit camp (last known)');
assert.equal(painter.label(idx+1),'Scroll (last known)');
remote.tick++;remote.time+=.2;
remote.camps[0].x+=2;
remote.proj[0].owner=0;
assert.equal(paint(remote,1),opening,'remote capture, clearing and respawn must not redraw the chart');
assert.equal(painter.label(idx+2),undefined);
assert.equal(painter.label(idx+1),'Scroll (last known)');
const scout=remote.companies.find(c=>c.owner===1)!;
const origin={x:scout.x,y:scout.y};
scout.x=x+1.5;scout.y=y+.5;
paint(remote,1);
assert.equal(painter.label(idx),undefined);
assert.equal(painter.label(idx+1),undefined);
assert.equal(painter.label(idx+2),'Bandit camp');
Object.assign(scout,origin);
const away=paint(remote,1);
remote.camps=[];
assert.equal(paint(remote,1),away);
assert.equal(painter.label(idx+2),'Bandit camp (last known)');
paint(remote,0);
assert.equal(painter.label(idx+2),undefined);
console.log('Unseen changes stayed off the chart and pin labels until a scout returned.');

// Inspect painted geometry, including the effect of other icons at corner
// starts. The crown must remain distinct from the starting troop and keep.
let minClearance=Infinity;
for(const seed of [1,37,251,724,1739,2100,6201,8123,9084,12232]){
  const room=createMatch({players:4,seed});
  for(let seat=0;seat<4;seat++){
    paint(room,seat);
    let path:number[][]=[];
    const symbols=new Map<number,number[]>();
    for(const [key,...args] of calls as [string,...number[]][]){
      if(key==='beginPath')path=[];
      if(key==='lineTo')path.push(args);
      if(key!=='fill'||![7,16].includes(path.length))continue;
      const center=[0,1].map(i=>(Math.min(...path.map(p=>p[i]))+Math.max(...path.map(p=>p[i])))/2);
      const k=room.kingdoms[seat];
      if(Math.hypot(center[0]-(k.hx+.5)*canvas.width/room.w,center[1]-(k.hy+.5)*canvas.height/room.h)<canvas.width/3)
        symbols.set(path.length,center);
    }
    const crown=symbols.get(7),keep=symbols.get(16),company=room.companies.find(c=>c.owner===seat);
    assert(crown&&keep&&company);
    const troop=[company.x*canvas.width/room.w,company.y*canvas.height/room.h];
    for(const [a,b] of [[crown,keep],[crown,troop],[keep,troop]]){
      const gap=Math.hypot(a[0]-b[0],a[1]-b[1])*canvas.clientWidth/canvas.width;
      minClearance=Math.min(minClearance,gap);
      assert(gap>=13,'Starting symbols overlap at seed '+seed+', seat '+seat+', gap '+gap);
    }
  }
}
console.log('40 multiplayer starts passed, minimum symbol separation',minClearance.toFixed(1),'CSS px.');

const siege=createMatch({players:4,seed:724});
const castle=siege.kingdoms[0],castleIndex=castle.hy*siege.w+castle.hx;
const unobserved=paint(siege,1);
castle.alive=false;
assert.equal(paint(siege,1),unobserved);
assert.equal(painter.label(castleIndex),'Keep (last known)');
const patrol=siege.companies.find(c=>c.owner===1)!;
const originTile={x:patrol.x,y:patrol.y};
Object.assign(patrol,{x:castle.hx+.5,y:castle.hy+1.5});
paint(siege,1);
assert.equal(painter.label(castleIndex),'Fallen keep');
Object.assign(patrol,originTile);
paint(siege,1);
assert.equal(painter.label(castleIndex),'Fallen keep (last known)');
console.log('Charted keeps remember a siege only after observation.');

// Two generals can meet at the same crossing. Keep both crowns distinct
// from each other as well as the company and keep beneath them.
{
  const match=createMatch({players:2,seed:724});
  const [a,b]=match.generals!;
  b.x=a.x;b.y=a.y;
  paint(match);
  const centers:number[][]=[];
  let path:number[][]=[];
  for(const [key,...args] of calls as [string,...number[]][]){
    if(key==='beginPath')path=[];
    if(key==='lineTo')path.push(args);
    if(key==='fill'&&path.length===7)centers.push([0,1].map(i=>
      (Math.min(...path.map(p=>p[i]))+Math.max(...path.map(p=>p[i])))/2));
  }
  assert.equal(centers.length,2);
  const gap=Math.hypot(centers[0][0]-centers[1][0],centers[0][1]-centers[1][1])/2;
  assert(gap>=15,'Crowns overlap at contact');
  console.log('Overlapping generals resolved to distinct map pins',gap.toFixed(1),'CSS px apart.');
}
