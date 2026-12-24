import { beginDuel } from '../src/sim/duel';
import { feat } from '../src/sim/honors';
import { issueFieldOrder } from "../src/sim/general-orders";
import assert from 'node:assert/strict';
import { DT, OUTLAW, T, U } from '../src/sim/data';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { hurtCamp, hurtCompany, seesTile, newGame, spawnCompany, step, type Company, type State } from '../src/sim/sim';

const copy = (s: State): State => JSON.parse(JSON.stringify(s));
function raid(count = 1, camp = true, empty = false) {
  const s = newGame({seed: 4242, size: 'small', difficulty: 1, tutorial: false});
  const k = s.kingdoms[0], b = s.buildings.find(v => v.id === k.keepId)!;
  k.res.food = empty ? 0 : 12.4;
  k.res.gold = empty ? 0 : 50;
  s.terrain.fill(T.GRASS);
  s.companies = [];
  for (const k of s.kingdoms) k.ai.next = 1e9;
  const cp = s.camps!.find(c => c.kind === 'camp')!;
  cp.next = cp.gar = 1e9;
  s.camps = [cp];
  for(let i=0;i<count;i++) {
    const c: Company = {id: s.nextId++, owner: -1, type: 'bandits', x: b.x+.5, y: b.y+1.5,
      hp: U.bandits.hp, maxHp: U.bandits.hp, path: [], fight: 0, repath: 0, camp: camp ? cp.id : -1,
      pill: OUTLAW.pillage - DT, order: {kind:'raid', tx:b.x, ty:b.y, k:0, id:b.id, px:cp.x, py:cp.y}};
    s.companies.push(c);
  }
  step(s);
  assert.equal(s.companies[0].order.kind,'recall');
  return s;
}

for (const home of [true, false]) {
  const s = copy(raid(1,home));
  const [c] = s.companies;
  assert(looksLikeSave(s) && canResume(s));
  assert(s.toasts.some(t=>t.go?.a==='supplies:'+c.id));
  const {food,gold} = s.kingdoms[0].res, bag = c.stolen!;
  assert(bag.food > 0 && bag.food < 25 && bag.gold === 15);
  assert.equal(food,0);
  hurtCompany(s, c, 9999, 0, 'general');
  hurtCompany(s, c, 9999, 0, 'general');
  assert.equal(s.kingdoms[0].res.gold, gold + bag.gold);
  assert.equal(s.kingdoms[0].res.food, food + bag.food);
  assert(!c.stolen && !s.camps![0].stolen);
  assert(looksLikeSave(s));
}

// Two carriers, one stash, one bounty, one recovery. The camp also falls
// safely if one or both carriers are still on their way back.
for (const arrived of [0,1,2]) {
  const source = raid(2), base = source.camps![0];
  const gold = source.companies.reduce((t,c)=>t+c.stolen!.gold,0);
  const food = source.companies.reduce((t,c)=>t+c.stolen!.food,0);
  for (const c of source.companies.slice(0,arrived)) {
    c.x = base.x + .5; c.y = base.y + .5; c.swing = undefined;
  }
  step(source);
  const s = copy(source);
  assert(looksLikeSave(s) && canResume(s));
  const k = s.kingdoms[0], cp = s.camps![0], before = {...k.res};
  assert.equal(s.companies.length, 2-arrived);
  assert.equal(cp.stolen?.gold ?? 0, arrived * 15);
  const troop = spawnCompany(s,k,'militia');
  s.bounty = {camp:cp.id, gold:12, until:100};
  hurtCamp(s,cp,1e5,0,troop);
  hurtCamp(s,cp,1e5,0,troop);
  for (const c of [...s.companies]) if (c.owner === -1) hurtCompany(s,c,1e5,0,troop);
  assert.equal(k.res.gold, before.gold + gold + OUTLAW.campLoot.gold! + 12);
  assert(Math.abs(k.res.food - (before.food + food + OUTLAW.campLoot.food!)) < 1e-8);
  assert.equal(k.stats.camps,1);
  assert(looksLikeSave(s));
}
{
  const s = raid(), cp = s.camps![0];
  const before = {...s.kingdoms[0].res};
  hurtCamp(s, cp, 350, 1);
  hurtCamp(s, cp, 100, 0, 'general');
  assert.equal(s.kingdoms[0].res.gold, before.gold + Math.round(OUTLAW.campLoot.gold! / 6));
  assert(!s.companies[0].stolen);
}
{
  const s = raid(1,true,true);
  assert(!s.companies[0].stolen && !s.toasts.some(t=>t.go?.a.startsWith('supplies:')));
  const normal = raid();
  for(const invalid of [{food:0,gold:0},{food:26,gold:1},{food:-1,gold:5},{food:1,gold:NaN}]) {
    const changed=copy(normal);
    changed.companies[0].stolen=invalid;
    assert(!looksLikeSave(changed));
  }
  delete normal.companies[0].stolen;
  assert(looksLikeSave(normal));
  normal.camps![0].stolen={food:0,gold:1e12};
  assert(!looksLikeSave(normal));
}
console.log('Stolen supplies: exact loss, interception, flight, stash, save validation, contested camp and duplicate suppression passed.');
{
  const s=raid(),carrier=s.companies[0],g=s.generals![0];
  const food=s.kingdoms[0].res.food+carrier.stolen!.food;
  hurtCompany(s,carrier,1,0,'general');
  assert(carrier.hp>0&&!carrier.stolen);
  assert.equal(s.kingdoms[0].res.food,food);
  assert.equal(g.command?.service?.rowan?.rescues,1);
  assert.equal(g.command?.service?.rowan?.wins,0);
  hurtCompany(s,carrier,1,0,'general');
  assert.equal(s.kingdoms[0].res.food,food);
}
{
  const s=raid(),carrier=s.companies[0],guard=spawnCompany(s,s.kingdoms[0],'archers');
  hurtCompany(s,carrier,1e4,0,undefined,guard);
  assert.equal(guard.honors?.rescues,1);
  assert.equal(guard.honors?.wins,1);
}
// The starting general must have time to catch a full-health thief. Change
// distance and response delay, leaving the keep's normal defenses enabled.
{
  const results:number[]=[];
  for(const distance of [5,10,15,20]){
    let caught=0;
    for(const delay of [0,1,3]){
      const s=raid(),band=s.companies[0],k=s.kingdoms[0],camp=s.camps![0],g=s.generals![0];
      const dy=k.hy+distance<s.h-1?1:-1;
      assert(k.hy+dy*distance>=0);
      camp.x=k.hx;camp.y=k.hy+dy*distance;
      band.y=k.hy+.5+dy;band.order.tx=camp.x;band.order.ty=camp.y;
      g.x=k.hx+.5;g.y=k.hy+.5;
      for(let i=0;i<delay/DT;i++)step(s);
      if(s.companies.includes(band)){
        issueFieldOrder(s,0,'attack',Math.floor(band.x),Math.floor(band.y),{type:'company',id:band.id});
        for(let i=0;i<40/DT&&band.stolen&&s.companies.includes(band);i++)step(s);
      }
      if(g.command?.service?.rowan?.rescues) {
        caught++;
        assert(!band.stolen&&!camp.stolen&&!g.field);
      }
    }
    results.push(caught);
  }
  console.log('Full-health catches, 5 to 20 tiles, three delays',results);
  assert(results.every(caught=>caught>=2));
}

for(const lethal of [false,true]){
  const s=raid(),g=s.generals![0];
  g.hp=g.maxHp*.2;beginDuel(s,g);
  hurtCompany(s,s.companies[0],lethal?1000:1,0,'general');
  assert.equal(feat(s)?.message.includes('Last stand'),lethal);
  assert.equal(g.command?.service?.rowan?.stands,Number(lethal));
}
{
  const s=raid(),carrier=s.companies[0],camp=s.camps![0];
  const bad=copy(s);bad.camps![0].dmgBy={9999:100};
  assert(!looksLikeSave(bad));
  const cp=bad.camps![0];
  cp.hp=cp.maxHp-100;
  cp.dmgBy={0:45,1:60};
  assert(!looksLikeSave(bad)&&!canResume(bad));
  cp.dmgBy={0:45,1:55};
  assert(looksLikeSave(bad)&&canResume(bad));
  delete cp.dmgBy;
  assert(looksLikeSave(bad)&&canResume(bad));
  const tx=Math.floor(carrier.x),ty=Math.floor(carrier.y);
  for(let y=ty-1;y<=ty+1;y++)for(let x=tx-1;x<=tx+1;x++)
    if(y!==ty||x!==tx)s.terrain[y*s.w+x]=T.WATER;
  s.buildings=[];s.generals![0].hp=0;s.generals![0].downUntil=50;
  for(let n=0;n<20;n++)step(s);
  assert(!camp.stolen&&carrier.stolen&&s.companies.includes(carrier));
}
{
  const s=raid(),thief=s.companies[0],archers=spawnCompany(s,s.kingdoms[0],'archers');
  s.decree='night';
  Object.assign(archers,{x:16.5,y:16.5,order:{kind:'attack',tt:'c',id:thief.id,k:-1,tx:18,ty:16}});
  Object.assign(thief,{x:20.5,y:16.5});
  assert(!seesTile(s,0,20,16));step(s);
  assert.equal(archers.order.kind,'move');
  assert.equal(archers.order.tx,18,'Search only the last sighting in Long Night');
}
// Winning the camp is a realm reward. Personal honors require the final blow.
{
  const s=raid(),camp=s.camps![0];
  hurtCamp(s,camp,350,0,'general');
  const saved=copy(s),cp=saved.camps![0],before=saved.kingdoms[0].res.gold;
  assert(looksLikeSave(saved));
  hurtCamp(saved,cp,100,1);
  hurtCamp(saved,cp,100,1);
  assert.equal(saved.kingdoms[0].res.gold,before+Math.round(OUTLAW.campLoot.gold!*350/420)+15);
  assert.equal(saved.kingdoms[0].stats.camps,1);
  assert(!saved.generals![0].command?.service);
}
// A carrier leaves sight between the windup and impact. Explored ground
// must not grant a tracking shot or a clickable receipt through the fog.
{
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  s.terrain.fill(T.FOREST);s.companies=[];s.camps=[];s.decree='night';s.explored.fill(1);
  const archers=spawnCompany(s,s.kingdoms[0],'archers');
  const band:Company={id:s.nextId++,owner:-1,type:'bandits',camp:-1,x:18.65,y:16.5,hp:80,maxHp:80,
    order:{kind:'recall',tx:26,ty:16,k:-1},stolen:{gold:15,food:15},path:[],repath:0,fight:0};
  s.companies.push(band);
  Object.assign(archers,{x:16.98,y:16.5,order:{kind:'attack',tt:'c',id:band.id,k:-1,tx:18,ty:16}});
  step(s);
  assert(archers.swing&&!archers.swing.resolved);
  for(let i=0;i<4;i++)step(s);
  assert(!seesTile(s,0,Math.floor(band.x),16));
  assert(band.stolen&&band.hp===80&&!archers.swing&&archers.tgt===undefined);
  assert.equal(archers.order.tx,18);
  hurtCompany(s,band,1,0,archers);
  const receipt=s.toasts.find(t=>t.text.startsWith('Recovered '));
  assert(receipt&&receipt.x===undefined&&receipt.y===undefined);
}
