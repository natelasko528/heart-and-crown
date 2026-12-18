import assert from 'node:assert/strict';
import { applyOrder, createMatch, matchDigest, tickMatch } from '../src/online-match';
import { applyTreaty, TERMS, tickTreaties } from '../src/online-treaties';
import { chartContacts, chartLabel } from '../src/online-chart';
import { fieldVisible, sightOwners } from '../src/sim/field-sight';
import { visibleUnits } from '../src/sim/general-orders';
import { companiesOf, reveal, type State } from '../src/sim/sim';

const s = createMatch({players: 3, seed: 724});
const [a,b,c] = s.kingdoms, scout = companiesOf(s,1)[0], foe = companiesOf(s,0)[0];
const spot = (seat:number) => fieldVisible(s,seat,foe.x,foe.y);
const chart = s.explored.slice(), initial = structuredClone(s);
assert(spot(0) && !spot(1) && !spot(2));
assert.deepEqual(s,initial);
const contact=(seat:number)=>chartContacts(s,seat).find(m=>m.x===foe.x && m.y===foe.y);
assert.equal(contact(1),undefined);
const home = {x:scout.x,y:scout.y};
scout.x = foe.x + 4; scout.y = foe.y;
assert(spot(1) && !spot(2));
assert.equal(contact(1)?.ally,false);
assert(visibleUnits(s,s.generals![1]).includes(foe));
scout.hp = 0;
assert(!spot(1));
scout.hp = scout.maxHp;
Object.assign(scout,home);
assert(!spot(1));
assert(!visibleUnits(s,s.generals![1]).includes(foe));

const leader = s.generals![1], gate = {x:leader.x,y:leader.y};
leader.x = foe.x; leader.y = foe.y;
assert(spot(1));
leader.downUntil = s.time + 1;
assert(!spot(1));
Object.assign(leader,gate,{downUntil:0});
s.ships = [{id:s.nextId++,owner:1,type:'cutter',hp:10,maxHp:10,home:0,
  x:foe.x,y:foe.y,heading:0,path:[],cargo:0,order:{kind:'hold',tx:0,ty:0}}];
assert(spot(1) && !spot(2));
s.ships[0].hp=0;
assert(!spot(1));
s.ships=[];

function ally(s:State,from:number,target:number) {
  const before = sightOwners(s,from);
  assert.equal(applyTreaty(s,from,{kind:'treaty',action:'ally',target}),'');
  assert.equal(sightOwners(s,from),before);
  const id = s.treaties!.serial;
  assert.equal(applyTreaty(s,target,{kind:'treaty',action:'accept',target:from,id}),'');
  return id;
}
const id = ally(s,0,1);
assert.equal(contact(1)?.ally,true);
assert(spot(1) && !spot(2));
ally(s,1,2);
assert(fieldVisible(s,1,c.hx,c.hy) && fieldVisible(s,2,b.hx,b.hy));
assert(!fieldVisible(s,0,c.hx,c.hy) && !spot(2));
assert.equal(contact(2),undefined);
s.time = TERMS.lock;
assert.equal(applyTreaty(s,0,{kind:'treaty',action:'end',target:1,id}),'');
assert(spot(1));
s.time += TERMS.notice;
tickTreaties(s);
assert(!spot(1));
assert.equal(contact(1),undefined);
assert.deepEqual(s.explored,chart);

const attack = {kind:'troops',mode:'attack',ids:[scout.id],x:Math.floor(foe.x),y:Math.floor(foe.y)} as const;
assert.equal(applyOrder(s,1,{...attack,ids:[scout.id]}),'');
assert.equal(scout.order.kind,'amove');
assert.equal(applyOrder(s,1,{kind:'general',mode:'attack',x:attack.x,y:attack.y}),'');
assert.equal(leader.field?.target,undefined);
leader.x=foe.x; leader.y=foe.y;
assert.equal(applyOrder(s,1,{...attack,ids:[scout.id]}),'');
assert.equal(scout.order.id,foe.id);
Object.assign(leader,gate);
tickMatch(s);
assert.equal(scout.order.kind,'move');
assert.equal(scout.order.id,undefined);

const team = createMatch({players:2,seed:724,mode:'coop'});
const mate = team.kingdoms[1];
assert(fieldVisible(team,0,mate.hx,mate.hy));
assert(chartContacts(team,0).some(c=>c.ally));
mate.alive=false;
assert(!fieldVisible(team,0,mate.hx,mate.hy));
const ai = new Uint8Array(team.w*team.h);
reveal(team,ai,2);
assert(!ai.every(Boolean));
const cpuMate=team.kingdoms[3];
assert(ai[cpuMate.hy*team.w+cpuMate.hx]);
assert(!ai[team.kingdoms[0].hy*team.w+team.kingdoms[0].hx]);
for(const layout of ['classic','straits'] as const)for(const difficulty of [0,1,2] as const){
  const m=createMatch({players:2,seed:42,mode:'coop',layout,difficulty});
  const vis=m.kingdoms.map(k=>{
    const v=new Uint8Array(m.w*m.h);
    reveal(m,v,k.id);
    assert(v.some(Boolean)&&!v.every(Boolean));
    return v;
  });
  assert.deepEqual(vis[0],vis[1]);assert.deepEqual(vis[2],vis[3]);
  assert.notDeepEqual(vis[0],vis[2]);
}
const before = matchDigest(team);
for(const seat of [1,0,1]) fieldVisible(team,seat,a.hx,a.hy);
assert.equal(matchDigest(team),before);
console.log('Field sight passed for movement, losses, naval scouts, alliances, blind orders and co-op.');
// The whole terrain and fixed landmarks are charted in multiplayer, even
// under the dimmed veil. Only moving enemies require live scouting.
const known=createMatch({players:2,seed:724});
const enemy=known.kingdoms[0], unit=companiesOf(known,1)[0];
const strike=(x:number,y:number)=>{
  assert(known.explored[y*known.w+x]);
  assert(!fieldVisible(known,1,x,y));
  assert.equal(applyOrder(known,1,{kind:'troops',mode:'attack',ids:[unit.id],x,y}),'');
  return unit.order;
};
const keep=known.buildings.find(b=>b.owner===0&&b.type==='keep')!;
const assault=strike(enemy.hx,enemy.hy);
assert.equal(assault.kind,'assault');
assert.equal(assault.id,keep.id);
const outpost={id:known.nextId++,kind:'camp' as const,x:enemy.hx,y:enemy.hy+1,hp:50,maxHp:50,gar:1,next:60};
known.camps=[outpost];
const raid=strike(outpost.x,outpost.y);
assert.equal(raid.tt,'camp');
assert.equal(raid.id,outpost.id);
console.log('Charted keeps and camps remain valid targets without identifying concealed troops.');

// Hidden movement must not alter the set of marks or displace other labels.
// Use a fresh four-seat room and visit every possible local perspective.
for(const mode of ['versus','coop'] as const){
  const battle=createMatch({players:4,mode,seed:724});
  for(let seat=0;seat<4;seat++){
    const foe=battle.companies.find(c=>c.owner>=0&&battle.war[seat][c.owner]&&!fieldVisible(battle,seat,c.x,c.y))!;
    const base=chartContacts(battle,seat);
    const original=foe.x;
    foe.x=Math.floor(original)+.15;
    assert.deepEqual(chartContacts(battle,seat),base);
    foe.x=original;
    const digest=matchDigest(battle);
    for(let i=0;i<8;i++)chartContacts(battle,seat);
    assert.equal(matchDigest(battle),digest);
  }
}
console.log('Chart checks passed for hidden movement and replay across four human seats in both modes.');

// Two defenders beside a corner keep on a 320 px phone. Both numbers
// should fit around the cluster, including when the map is mirrored.
for(const sx of [-1,1])for(const sy of [-1,1]){
  const at=(x:number,y:number,size:number)=>({x:120+sx*(x-120),y:120+sy*(y-120),w:size,h:size});
  const pair=[at(38,209,14),at(26,212,14)];
  const marks=[...pair,at(32,190,12)];
  for(const c of pair){
    const label=chartLabel(c.x,c.y,32,18,240,240,marks);
    assert(label);
    assert(label.x>=16&&label.x<=224&&label.y>=9&&label.y<=231);
    assert(marks.every(b=>Math.abs(b.x-label.x)>=(b.w+32)/2||Math.abs(b.y-label.y)>=(b.h+18)/2));
    marks.push(label);
  }
}
console.log('Both company numbers fit around all four corner keeps.');
