import { dispatchWatch, nearestWatch } from '../src/sim/pursuit';
import { placeBuilding, useAbility } from '../src/sim/sim';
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
    delete c.stolen!.depart;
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
  assert(results.every(caught=>caught===3));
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

// A real chain of finished farms extends watch along the road. The general
// starts at the keep. Test time to dispatch before the thief slips into fog.
function outerFarm(distance:number) {
  const s=raid(), band=s.companies[0],k=s.kingdoms[0],g=s.generals![0],cp=s.camps![0];
  const dir=k.hy<s.h/2?1:-1;
  cp.x=k.hx;cp.y=k.hy+(distance+6)*dir;
  for(let j=1;j<=distance;j++)if(!s.bAt[(k.hy+j*dir)*s.w+k.hx])placeBuilding(s,k,'farm',k.hx,k.hy+j*dir,true);
  const b=s.buildings.find(b=>b.x===k.hx&&b.y===k.hy+distance*dir)!;
  g.x=k.hx+.5;g.y=k.hy+.5;
  Object.assign(band,{x:b.x+.5,y:b.y+.5+dir,stolen:undefined,swing:undefined,pill:OUTLAW.pillage-DT,
    order:{kind:'raid',k:0,id:b.id,tx:b.x,ty:b.y,px:cp.x,py:cp.y}});
  k.res.food=k.res.gold=60;
  step(s);
  assert(band.stolen?.depart);
  return s;
}
for(const distance of [5,7,9]){
  const caught:number[]=[];
  for(const delay of [0,1,3,6]){
    const s=outerFarm(distance),g=s.generals![0],band=s.companies[0];
    for(let i=0;i<delay/DT;i++)step(s);
    const why=issueFieldOrder(s,0,'attack',Math.floor(band.x),Math.floor(band.y),{type:'company',id:band.id});
    if(!why)for(let i=0;i<30/DT&&band.stolen&&s.companies.includes(band);i++)step(s);
    if(g.command?.service?.rowan?.rescues)caught.push(delay);
  }
  console.log('Outlying farm',distance,'caught after delays',caught);
  assert([0,1,3].every(t=>caught.includes(t)));
}
{
  const s=outerFarm(9),band=s.companies[0],k=s.kingdoms[0];
  const m=spawnCompany(s,k,'archers'),post={kind:'guard',tx:Math.floor(band.x),ty:Math.floor(band.y)-2,k:-1} as const;
  Object.assign(m,{x:post.tx+.5,y:post.ty+.5,order:post});
  const old=spawnCompany(s,k,'militia');
  old.camped=true;
  assert.equal(nearestWatch(s,band)?.id,m.id);
  assert.equal(dispatchWatch(s,band,m.id),'');
  assert(dispatchWatch(s,band,m.id));
  const saved=copy(s);
  assert(canResume(saved));
  for(const run of [s,saved]){
    for(let i=0;i<2/DT;i++)step(run);
    const guard=run.companies.find(c=>c.id===m.id)!;
    assert.equal(guard.honors?.rescues,1);
    assert.deepEqual(guard.order,post);
    assert(!guard.then);
    assert(!run.companies.find(c=>c.id===band.id)?.stolen);
    assert.equal(run.companies.find(c=>c.id===old.id)?.order.kind,'hold');
  }
  const bad=outerFarm(7);
  bad.companies[0].stolen!.depart=bad.time+100;
  assert(!looksLikeSave(bad));
}
{
  const s=outerFarm(9), k=s.kingdoms[0], target=s.companies[0];
  const g=spawnCompany(s,k,'militia');
  const post={kind:'guard',tx:Math.floor(target.x),ty:Math.floor(target.y)-3,k:-1} as const;
  Object.assign(g,{x:post.tx+.5,y:post.ty+.5,order:post,stance:1});
  s.generals![0].guards=[g.id];
  assert(dispatchWatch(s,target,g.id),'The personal escort has a moving post');
  s.generals![0].guards=[];
  g.proj=1;
  assert(dispatchWatch(s,target,g.id));delete g.proj;
  s.ships=[{pickup:g.id} as NonNullable<State['ships']>[number]];
  assert(dispatchWatch(s,target,g.id));s.ships=[];
  g.hp=g.maxHp*.1;
  assert(dispatchWatch(s,target,g.id));
  g.hp=g.maxHp;
  assert.equal(dispatchWatch(s,target,g.id),'');
  const second=spawnCompany(s,k,'archers');
  assert(dispatchWatch(s,target,second.id),'Duplicate order must not redirect another company');
  g.hp=g.maxHp*.1;
  step(s);
  assert.equal(g.order.kind,'recall');
  assert.deepEqual(g.resume,post);
  assert(!g.then);
  assert(canResume(s));
  console.log('Watch protects boarding, projects, wounded units, repeat dispatch and fallback posts.');
}
for(const routed of [false,true]){
  const s=outerFarm(7),b=s.companies[0],k=s.kingdoms[0];
  const horse=spawnCompany(s,k,'knights'),post={kind:'guard',tx:Math.floor(b.x)+2,ty:Math.floor(b.y),k:-1} as const;
  Object.assign(horse,{x:b.x+2,y:b.y,order:post});
  assert.equal(dispatchWatch(s,b,horse.id),'');
  assert.equal(useAbility(s,horse),'');
  const foot=spawnCompany(s,k,'militia');
  assert(!nearestWatch(s,b)&&horse.order.rescue&&canResume(s));
  for(const id of [-1,0,horse.id,s.nextId,1e8]){
    const bad=copy(s);
    bad.companies.find(c=>c.id===horse.id)!.order.id=id;
    assert(!canResume(bad));
  }
  if(routed){
    horse.mor=1;
    hurtCompany(s,horse,5,-1,b);
    assert(horse.route!==undefined&&!horse.then);
    assert.deepEqual(horse.resume,post);
    assert.equal(dispatchWatch(s,b,foot.id),'');
  }else{
    hurtCompany(s,b,1,0,horse);
    assert(!horse.then&&!b.stolen);
    assert.deepEqual(horse.order,post);
  }
  assert(canResume(s));
}
for(const outcome of ['killed','driven back','already fled','other kingdom'] as const){
  const s=outerFarm(5),b=s.companies[0],unit=spawnCompany(s,s.kingdoms[0],'militia');
  const yard=s.buildings.find(v=>v.type==='farm')!;
  delete b.stolen;
  b.order={kind:'raid',tx:yard.x,ty:yard.y,k:outcome==='other kingdom'?1:0,id:yard.id};
  b.hp=outcome==='already fled'?1:b.maxHp;
  unit.xp=200;
  unit.honors={name:'Falcons of Ashby',wins:0,beside:0,rescues:0};
  const before=s.kingdoms[0].res.gold;
  hurtCompany(s,b,outcome==='driven back'?b.hp-1:1000,0,unit);
  if(outcome==='driven back')assert(b.hp>0);
  hurtCompany(s,b,1000,0,unit);
  const earned=outcome==='killed'||outcome==='driven back'?1:0;
  assert.equal(unit.honors.defended??0,earned);
  assert.equal(s.standards?.rescues?.score??0,earned);
  assert.equal(s.kingdoms[0].res.gold,before);
  assert(canResume(s));
}

// Long Night: a visible target can slip out of cutter sight during aim.
// Stay in range throughout so only the live visibility check stops the shot.
for(const visible of [false,true,'volley'] as const){
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  s.terrain.fill(T.GRASS);s.companies=[];s.camps=[];s.decree='night';s.explored.fill(1);
  s.terrain[16*s.w+16]=T.WATER;
  s.terrain[16*s.w+9]=T.WATER;
  const dock=placeBuilding(s,s.kingdoms[0],'harbor',9,16,true)!;
  const boat:NonNullable<State['ships']>[number]={id:s.nextId++,owner:0,type:'cutter',x:16.5,y:16.5,hp:100,maxHp:100,
    home:dock.id,heading:0,path:[],order:{kind:'hold',tx:16,ty:16},cargo:0};
  s.ships=[boat];
  const thief:Company={id:s.nextId++,owner:-1,type:'bandits',camp:-1,x:visible?18.5:19.01,y:16.5,hp:5,maxHp:80,
    order:{kind:'recall',tx:26,ty:16,k:-1},stolen:{gold:10,food:15,depart:s.time+4},path:[],repath:0,fight:0};
  s.companies.push(thief);
  if(visible==='volley'){
    thief.hp=80;thief.stolen!.depart=0;
    const bows=spawnCompany(s,s.kingdoms[0],'archers');
    Object.assign(bows,{x:15.5,y:16.5,stance:2,abT:{x:18.5,y:16.5,t:.6}});
    for(let n=0;n<2;n++){
      step(s);assert.equal(boat.target,thief.id);
    }
    step(s);
    assert(!seesTile(s,0,19,16)&&!thief.stolen&&!boat.target&&!boat.shot);
    continue;
  }
  step(s);
  assert.equal(boat.target,visible?thief.id:undefined);
  thief.x=19.01;
  for(let n=0;n<5;n++)step(s);
  assert(!seesTile(s,0,19,16)&&thief.hp===5&&thief.stolen&&!boat.target&&!boat.shot);
  thief.x=18.5;
  for(let n=0;n<4;n++)step(s);

  assert(!thief.stolen && boat.shot);
}

// Taking the lair during a watch windup releases the escort immediately.
{
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  s.terrain.fill(T.FOREST);s.companies=[];s.decree='night';s.explored.fill(1);
  const cp=s.camps!.find(c=>c.kind==='camp')!;
  s.camps=[cp];Object.assign(cp,{x:26,y:16,next:1e6,gar:1e6});
  const a=spawnCompany(s,s.kingdoms[0],'archers');
  const post={kind:'hold',tx:16,ty:16,k:-1} as const;
  Object.assign(a,{x:16.98,y:16.5,order:post});
  const b:Company={id:s.nextId++,owner:-1,type:'bandits',camp:cp.id,x:18.65,y:16.5,hp:80,maxHp:80,
    order:{kind:'recall',tx:26,ty:16,k:-1},stolen:{gold:15,food:15},path:[],repath:0,fight:0};
  s.companies.push(b);
  assert.equal(dispatchWatch(s,b,a.id),'');
  step(s);assert(a.swing&&!a.swing.resolved);
  hurtCamp(s,cp,1000,0,'general');
  assert(!a.swing&&a.order===post&&!a.then);
  for(let i=0;i<3;i++)step(s);
  assert.equal(b.hp,80);
}

{
  const s=raid(), cp=s.camps![0];
  s.bounty={camp:cp.id,until:700,gold:60};
  assert(canResume(s));
  for(const gold of ['broken',-5,1e9,1.5]){
    const bad=copy(s);Object.assign(bad.bounty!,{gold});
    assert(!canResume(bad));
  }
}
for(const hp of [55,30]){
  const s=outerFarm(5),b=s.companies[0],unit=spawnCompany(s,s.kingdoms[0],'archers');
  const yard=s.buildings.find(v=>v.type==='farm')!;
  delete b.stolen;
  b.order={kind:'raid',tx:yard.x,ty:yard.y,k:0,id:yard.id};
  b.hp=hp;b.mor=50;
  unit.xp=200;
  unit.honors={name:'Falcons of Ashby',wins:0,beside:0,rescues:0};
  unit.abT={x:b.x,y:b.y,t:s.time};
  step(s);
  assert.equal(unit.honors.defended,1);
  assert.equal(s.standards?.rescues?.score,1);
}
console.log('Bounty validation, secondary morale rout and one defense credit per band passed.');

// Check actual movement after recovering cargo, including a delayed volley in fog.
for(const night of [false,true]){
  const s=raid(1,false),band=s.companies[0],k=s.kingdoms[0];
  if(night)s.decree='night';
  Object.assign(band,{x:night?18.9:19.5,y:16.5,order:{kind:'recall',tx:26,ty:16,k:-1}});
  band.stolen!.depart=night?0:s.time+6;
  const watch=spawnCompany(s,k,night?'militia':'knights');
  Object.assign(watch,{x:16.5,y:16.5,order:{kind:'guard',tx:16,ty:16,k:-1}});
  if(night){
    const bows=spawnCompany(s,k,'archers');
    Object.assign(bows,{x:16.5,y:15.5,stance:2});
    assert.equal(useAbility(s,bows,18.5,16.5),'');
  }
  assert.equal(dispatchWatch(s,band,watch.id),'');
  let furthest=Infinity,hidden=0;
  for(let n=0;n<36;n++){
    step(s);
    if(band.stolen)continue;
    if(!seesTile(s,0,Math.floor(band.x),Math.floor(band.y)))hidden++;
    assert.notEqual(watch.tgt,band.id);
    furthest=Math.min(furthest,watch.x);
    assert(watch.x<=furthest+.2,'Pursuit resumed after recovery');
  }
  console.log({night,x:watch.x,y:watch.y,bag:band.stolen,order:watch.order,hidden});
  assert(!band.stolen&&watch.x<17);
  if(night)assert(hidden>=5);
  assert(canResume(s));
}
console.log('Watch returned without chasing the relieved band or following it into fog.');
{
  const s=raid(1,false),band=s.companies[0],k=s.kingdoms[0];
  for(let y=0;y<s.h;y++)s.terrain[y*s.w+15]=T.WATER;
  Object.assign(band,{x:16.5,y:16.5});
  const foot=spawnCompany(s,k,'militia'),mounted=spawnCompany(s,k,'knights');
  Object.assign(foot,{x:14.5,y:16.5});Object.assign(mounted,{x:19.5,y:16.5});
  assert.equal(nearestWatch(s,band),mounted);
  assert.equal(dispatchWatch(s,band,mounted.id),'');
  assert.equal(foot.order.kind,'hold');
}
{
  const s=raid(1,false),band=s.companies[0],k=s.kingdoms[0],keep=s.buildings.find(b=>b.id===k.keepId)!;
  s.decree='night';s.generals![0].downUntil=s.time+60;s.generals![0].hp=0;
  Object.assign(band,{x:keep.x+3.08,y:keep.y+2.08});
  delete keep.swing;
  for(let i=0;i<5;i++){
    step(s);
    assert(!seesTile(s,0,Math.floor(band.x),Math.floor(band.y)));
    assert(!keep.swing);
  }
}
console.log('Watch chose the reachable bank. Keep never acquired a hidden carrier.');

import {interceptionTime} from '../src/sim/general-orders';
for(const distance of [2,3,4]){
  const s=raid(1,false),band=s.companies[0],k=s.kingdoms[0];
  Object.assign(band,{x:16.5+distance,y:16.5,order:{kind:'recall',tx:26,ty:16,k:-1}});
  band.stolen!.depart=s.time+6;
  const guard=spawnCompany(s,k,'militia');
  Object.assign(guard,{x:16.5,y:16.5,stance:1,order:{kind:'guard',tx:16,ty:16,k:-1}});
  const snapshot=JSON.stringify(s);
  assert(interceptionTime(s,band)!>0);
  assert.equal(JSON.stringify(s),snapshot);
  assert.equal(dispatchWatch(s,band,guard.id),'');
  for(let i=0;i<100;i++)step(s);
  assert.equal(guard.honors?.rescues,1);
  assert(Math.hypot(guard.x-16.5,guard.y-16.5)<.35);
}
console.log('Defensive spearmen completed their return from all three distances. Route preview did not mutate play.');
{
  const s=outerFarm(5),b=s.companies[0],k=s.kingdoms[0];
  const shield=spawnCompany(s,k,'militia'),horse=spawnCompany(s,k,'knights');
  Object.assign(shield,{x:b.x+2,y:b.y,abOn:s.time+10});
  Object.assign(horse,{x:b.x+4,y:b.y});
  assert.equal(nearestWatch(s,b),horse);
  assert(dispatchWatch(s,b,shield.id));assert.equal(dispatchWatch(s,b,horse.id),'');
}
{
  const s=outerFarm(5),b=s.companies[0],k=s.kingdoms[0];
  const a=spawnCompany(s,k,'archers'),other=spawnCompany(s,k,'knights');
  Object.assign(a,{x:b.x+1,y:b.y,order:{kind:'guard',tx:Math.floor(b.x)+1,ty:Math.floor(b.y),k:-1}}); other.stance=2;
  assert.equal(dispatchWatch(s,b,a.id),'');
  assert(canResume(s));
  const wrong=copy(s);
  wrong.companies.find(c=>c.id===a.id)!.order.id=other.id;
  assert(!canResume(wrong));
  const twice=copy(s);
  const guard=twice.companies.find(c=>c.id===other.id)!;
  guard.then=guard.order;guard.order={...a.order};
  assert(!canResume(twice));
}
// The autosave taken on the very tick a watched carrier vanishes must
// restore cleanly, even when the player's watch never lands a hit.
for(const exit of ['rival','escape','truce']){
  const s=outerFarm(5),band=s.companies[0],k=s.kingdoms[0];
  const guard=spawnCompany(s,k,'militia');
  const post={kind:'guard',tx:k.hx,ty:k.hy,k:-1} as const;
  Object.assign(guard,{x:k.hx+.5,y:k.hy+.5,order:post});
  band.camp=-1;
  if(exit==='escape'){
    band.order.tx=Math.floor(band.x);band.order.ty=Math.floor(band.y);
    delete band.swing;band.stolen!.depart=s.time+1;
  }
  if(exit==='truce'){
    band.paid=1;s.truce[1][0]=s.truce[0][1]=s.time+60;
  }
  assert.equal(dispatchWatch(s,band,guard.id),'');
  assert(canResume(copy(s)),exit+' before');
  const gold=k.res.gold;
  if(exit==='escape')for(let i=1;i<Math.round(1/DT);i++){step(s);assert(canResume(copy(s)));}
  if(exit==='rival')hurtCompany(s,band,999,1);
  else step(s);
  assert(!s.companies.includes(band),exit+' removed carrier');
  assert(canResume(copy(s)),exit+' after');
  assert(!guard.then&&guard.order.kind===post.kind&&!guard.order.rescue);
  assert(k.res.gold<gold+1&&!guard.honors?.rescues);
}
console.log('Instant saves after rival kill, lairless escape and truce retained the post without a refund.');
{
  const {swear}=await import('../src/sim/honors');
  for(const delay of [0,6]){
    const s=outerFarm(5),band=s.companies[0],k=s.kingdoms[0],b=s.buildings.find(x=>x.type==='farm')!;
    const w=spawnCompany(s,k,'militia'),other=spawnCompany(s,k,'archers');
    assert(swear(s,w,'rescues'));
    delete band.stolen;
    band.order={kind:'raid',tx:b.x,ty:b.y,k:0,id:b.id};
    hurtCompany(s,band,1,0,w);
    s.time+=delay;
    hurtCompany(s,band,500,0,other);
    assert.equal(w.honors?.defended??0,delay?0:1);
    assert.equal(other.honors?.defended??0,delay?1:0);
  }
}
console.log('Wardens share a successful defence only when they struck the same band recently.');
{
  const s=newGame({seed:1739,difficulty:1,size:'grand',tutorial:false});
  const camp=s.camps!.find(x=>x.kind==='camp')!;
  const total=(key:'gold'|'food')=>s.kingdoms.reduce((n,k)=>n+k.res[key],0);
  const food=total('food'),gold=total('gold');
  for(const owner of [0,1,2])hurtCamp(s,camp,140,owner);
  assert.equal(total('gold')-gold,OUTLAW.campLoot.gold);
  assert.equal(total('food')-food,OUTLAW.campLoot.food);
  (await import("../src/sim/sites")).genSites(s);
  const village=s.sites!.find(x=>x.sk==='village')!;
  for(const price of [undefined,20,60,-100,0,NaN,40]){
    s.event={id:'village',data:{id:village.id,price},until:s.time+20};
    assert.equal(canResume(copy(s)),price===undefined||price===20||price===60,'village price '+price);
  }
}
console.log('Three-way loot conserved. Only valid, current or legacy village quotes accepted.');
{
  const s=raid(),camp=s.camps![0],before=s.kingdoms[0].res.gold;
  delete s.companies[0].stolen;
  hurtCamp(s,camp,3,1);
  hurtCamp(s,camp,417,0);
  assert.equal(s.kingdoms[0].res.gold-before,79);
  assert(s.toasts.some(t=>t.text.includes('Camp destroyed')&&t.text.includes('+79 gold')));
}
console.log('Near-unanimous camp reward receipt matches the apportioned payment.');
