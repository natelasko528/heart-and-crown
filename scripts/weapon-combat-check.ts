import assert from 'node:assert/strict';
import { attackForms, equip, weapons, upgradeCost, level, weapon, weaponIds, type Weapon } from '../src/sim/armory';
import { archery, gesture } from '../src/world/hero-motion';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { appointOfficer, renameOfficer } from '../src/sim/officers';
import { beginDuel } from '../src/sim/duel';
import { declareWar, makePeace, newGame, placeBuilding, type Company } from '../src/sim/sim';
import { directContact, generalName, generals, GENERAL, setGeneralControl, strikeGeneral, strikeTarget, tickGenerals } from '../src/sim/generals';
import { DT, T } from '../src/sim/data';

const near=(a:number,b:number)=>assert(Math.abs(a-b)<1e-5,a+' vs '+b);
function setup(id:Weapon,distance=1) {
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  const [g,rival]=generals(s);
  s.terrain.fill(T.GRASS);
  s.camps=[];
  g.x=13.5;g.y=14.5;g.yaw=0;
  const c:Company={id:s.nextId++,type:'militia',owner:1,x:g.x,y:g.y-distance,hp:100,maxHp:100,
    order:{kind:'hold',tx:13,ty:Math.floor(g.y-distance),k:-1},fight:0,path:[],repath:0};
  s.companies=[c];
  declareWar(s,0,1);
  assert.equal(equip(s,g,id,false),'');
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  const d=beginDuel(s,g);
  const resolve=(at:number)=>d.resolve(at,power=>directContact(s,g,power));
  return {s,g,rival,c,d,resolve};
}

// Space attacks out so the sword combo always resets. Each weapon keeps
// its place through a swap. A repeat press or partial draw can't skip one.
for(const id of weaponIds){
  const {s,d,c,g,resolve}=setup(id);
  const w=weapons[id],forms=attackForms[id];
  for(let i=0;i<=forms.length;i++){
    const expected=forms[i%forms.length],start=i*5;
    assert(d.start(start));
    assert(!d.start(start+.01));
    assert.equal(d.form,expected);
    assert.equal(d.index,0);
    near(d.stroke.impact,w.impact);
    let contact=start+w.impact;
    if(w.ranged){
      const partial=start+.45*w.impact;
      const pose=()=>archery(d,partial,id==='crossbow',false);
      const before=pose();
      assert(!d.release(partial));
      assert.deepEqual(pose(),before);
      assert(!d.flight);
      assert(d.start(start+1));
      assert.equal(d.form,expected);
      contact+=1;
      assert(d.release(contact));
      near(d.ready,contact+w.recovery);
      assert(!d.release(contact));
      contact+=.5;
    }else{
      near(d.ready,contact+w.recovery);
      assert.deepEqual(gesture(d,start,true),gesture(d,contact,true));
      assert(!resolve(contact-.001));
    }
    const hp=c.hp;
    assert(resolve(contact));
    near(hp-c.hp,w.damage);
    assert(!resolve(contact+.1));
    s.time=start+3;
    assert.equal(equip(s,g,id==='axe'?'sword':'axe',false),'');
    assert.equal(equip(s,g,id,false),'');
  }
}
for(const id of ['sword','spear','axe'] as const){
  const {s,d,resolve}=setup(id);
  s.companies=[];
  for(const form of attackForms[id]){
    assert(d.start(d.ready));
    assert.equal(d.form,form);
    assert(resolve(d.ready));
    assert(!d.hit);
  }
}
console.log('PASS independent attack forms through missed strikes, cancelled shots, repeat presses and swaps');

// Old save slots have no armory, and equipping must not spend gold.
// The same officer name and upgrades survive serialization and re-entry.
{
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  const [g]=generals(s),purse=s.kingdoms[0].res;
  assert.equal(renameOfficer(s,"Aline d'Artois"),'');
  const load=()=>JSON.parse(JSON.stringify(s)) as typeof s;
  assert(!g.armory&&canResume(load()));
  assert.equal(weapon(g),'sword');
  purse.gold=0;
  assert(equip(s,g,'bow',true));
  assert(!g.armory);
  purse.gold=1000;
  let left=purse.gold;
  for(const id of weaponIds){
    assert.equal(equip(s,g,id,false),'');
    assert.equal(weapon(g),id);
    for(const [index,cost] of upgradeCost.entries()){
      assert.equal(equip(s,g,id,true),'');
      left-=cost;
      near(purse.gold,left);
      assert.equal(level(g),index+1);
    }
    assert(equip(s,g,id,true));
    near(purse.gold,left);
  }
  const d=beginDuel(s,g);
  assert(d.start(0)&&d.drawing);
  const saved=load(),[copy]=generals(saved);
  assert(looksLikeSave(saved)&&canResume(saved));
  assert.equal(generalName(saved,0),"Aline d'Artois");
  assert.equal(weapon(copy),'crossbow');
  for(const id of weaponIds)assert.equal(level(copy,id),3);
  const back=beginDuel(saved,copy);
  assert(!back.drawing&&!back.flight&&!back.release(9));
  assert(!back.start(.01));
  assert.equal(appointOfficer(saved,'edith'),'');
  assert.equal(weapon(copy),'crossbow');
  assert.equal(level(copy),3);
  const valid={equipped:'sword',levels:{}};
  for(const bad of [null,{},[],{...valid,equipped:'constructor'},{...valid,equipped:['axe']},
    ...[null,[],{sword:4},{axe:-1},{bow:2.5},{spear:'1'},{hammer:1},{constructor:2}].map(levels=>({...valid,levels}))]){
    const malformed=load();
    Object.assign(generals(malformed)[0],{armory:bad});
    assert(!looksLikeSave(malformed),JSON.stringify(bad));
  }
}

for(const id of weaponIds){
  const {s,g,c,d,resolve}=setup(id);
  s.kingdoms[0].res.gold=120;
  for(const _ of upgradeCost)assert.equal(equip(s,g,id,true),'');
  assert(d.start(0));
  if(weapons[id].ranged)assert(d.release(weapons[id].impact));
  assert(resolve(2));
  near(c.hp,100-1.3*weapons[id].damage);
}

for(const id of ['sword','axe','spear'] as const){
  const w=weapons[id];
  const {s,g,c,d,resolve}=setup(id,w.reach);
  assert.equal(strikeTarget(s,g),c);
  assert(d.start(0));
  near(d.ready,w.impact+w.recovery);
  assert(!resolve(w.impact-.005)&&c.hp===100);
  assert(equip(s,g,'bow',false));
  assert(resolve(w.impact));
  near(c.hp,100-w.damage);
  assert(!resolve(d.ready));
  assert(!d.start(d.ready-.005));
  assert(d.start(d.ready));
  // The thrust misses when the target takes a step backward during windup.
  c.y-=.03;
  assert(resolve(d.started+d.stroke.impact));
  assert(!d.hit);
  near(c.hp,100-w.damage);
}
{
  const {s,g,c,d,resolve}=setup('spear',1.8);
  assert.equal(strikeGeneral(s,0),'Face a nearby enemy');
  near(c.hp,100);
  assert(d.start(0));
  s.terrain[13*s.w+13]=T.WATER;
  assert(resolve(d.stroke.impact)&&!d.hit);
  near(c.hp,100);
}

for(const id of ['bow','crossbow'] as const){
  const w=weapons[id];
  const {s,g,c,d,resolve}=setup(id,3);
  assert.equal(strikeTarget(s,g),c);
  assert(!directContact(s,g,10)); // cannot bypass the flight
  assert(d.start(0)&&d.drawing);
  assert(!d.start(.1)&&!d.queued);
  near(d.draw(w.impact*.5),.5);
  assert(!resolve(3));
  near(c.hp,100);
  assert(d.draw(3)===1&&d.release(3));
  assert(!d.release(3)&&!d.drawing);
  const flight=d.flight!;
  assert.equal(flight.weapon,id);
  assert(equip(s,g,'sword',false));
  assert(equip(s,g,id,true));
  g.yaw=Math.PI;g.x+=.5;
  assert(!resolve(3+2/flight.speed));
  near(c.hp,100);
  assert(resolve(3+3/flight.speed));
  near(c.hp,100-w.damage);
  assert(d.hit?.company===c.id&&!d.flight&&!resolve(4));
  near(g.strikeAt,3+w.recovery);
  assert(!d.start(d.ready-.01));
  assert(d.start(d.ready));

  for(const reason of ['early','cancel','guard','impact','switch','leave']){
    const {s,g,d,c,resolve}=setup(id,2);
    assert(d.start(0));
    if(reason==='early')assert(!d.release(.1));
    if(reason==='cancel')assert(d.cancel(.1));
    if(reason==='guard')assert(d.raise(.1));
    if(reason==='impact'){
      d.receive(.1,c,4);
      near(d.stagger,.1);
    }
    if(reason==='switch'){
      s.time=.1;
      assert.equal(equip(s,g,'sword',false),'');
      assert(!d.start(.2));
    }
    if(reason==='leave')setGeneralControl(s,0,null);
    assert(!d.release(10)&&!d.flight);
    resolve(11);
    near(c.hp,100);
  }

  for(const reason of ['wall','ally','peace','dodge','range','leave','behind','water','late interception']){
    const {s,g,d,c,resolve}=setup(id,reason==='range'?w.reach+.01:4);
    if(reason==='behind')g.yaw=Math.PI;
    assert(d.start(0)&&d.release(w.impact));
    const flight=d.flight!;
    assert(!resolve(w.impact+1/flight.speed));
    if(reason==='wall')assert(placeBuilding(s,s.kingdoms[1],'wall',13,12,true));
    if(reason==='water')s.terrain[12*s.w+13]=T.WATER;
    if(reason==='peace')makePeace(s,0,1);
    if(reason==='dodge')c.x+=1;
    if(reason==='leave')setGeneralControl(s,0,null);
    const closer={...c,id:s.nextId++,owner:reason==='ally'?0:1,y:g.y-2};
    if(reason==='ally'||reason==='late interception')s.companies.push(closer);
    // One slow frame must sweep every intervening tile and combatant.
    assert(resolve(w.impact+1));
    near(c.hp,reason==='water'?100-w.damage:100);
    near(closer.hp,reason==='late interception'?100-w.damage:100);
    assert(!resolve(w.impact+2));
  }
  {
    const {s,g,d}=setup(id,3);
    assert(d.start(0)&&d.release(w.impact));
    setGeneralControl(s,0,null);
    setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
    const back=beginDuel(s,g);
    assert(!back.start(w.impact+.01)&&!back.flight);
    assert(back.start(w.impact+w.recovery));
  }
}

// A guard directly over the camp receives the first bolt. Only a later
// shot can destroy the camp and pay out its loot.
{
  const {s,g,c,d,resolve}=setup('crossbow',3);
  c.hp=1;
  const camp={id:s.nextId++,kind:'camp' as const,x:13,y:11,hp:1,maxHp:1,next:1000,gar:0};
  s.camps=[camp];
  assert.equal(strikeTarget(s,g),c);
  assert(d.start(0)&&d.release(1.2)&&resolve(1.6));
  assert(!s.companies.includes(c));
  assert.equal(camp.hp,1);
  assert(d.start(2)&&d.release(3.2)&&resolve(3.6));
  assert(!s.camps.length&&!resolve(4));
  assert.equal(s.kingdoms[0].stats.camps,1);
}

// Projectiles cannot travel through the touching corners of two walls.
for(const sealed of [false,true]){
  const {s,g,c,d,resolve}=setup('bow');
  g.yaw=Math.PI/4;
  c.x=g.x+2;c.y=g.y-2;
  assert(placeBuilding(s,s.kingdoms[1],'wall',14,14,true));
  if(sealed)assert(placeBuilding(s,s.kingdoms[1],'wall',13,13,true));
  assert(d.start(0)&&d.release(1)&&resolve(2));
  near(c.hp,100-(sealed?0:weapons.bow.damage));
}

// Crossbows outrange a general's own scouts. The readiness cue must
// respect vision until another company spots the target.
{
  const {s,g,c}=setup('crossbow',5);
  assert(!strikeTarget(s,g));
  s.companies.push({...c,id:s.nextId++,owner:0,x:c.x+1});
  assert.equal(strikeTarget(s,g),c);
}
for(const id of weaponIds){
  const {c,d}=setup(id);
  assert(d.raise(0));
  assert.equal(d.receive(.2,c,10),0);
  near(d.receive(.6,c,10),id==='sword'?2.8:5.8);
  assert.equal(d.receive(1,c,10),10);
}

// Sprint benefits stop during aiming and blocking. Diagonals are normalized.
for(const state of ['free','drawing','shield']){
  const {s,g,d}=setup('bow',3);
  if(state==='drawing')assert(d.start(0));
  if(state==='shield')assert(d.raise(0));
  setGeneralControl(s,0,{dx:1,dy:1,yaw:0,sprint:true});
  const {x,y}=g;
  tickGenerals(s);
  near(Math.hypot(g.x-x,g.y-y),DT*GENERAL.speed*(state==='free'?1.4:1));
}
console.log('All five weapons passed upgrades, saves, names, contact, recovery, aim, moving targets, obstacles, friendly fire, cancellation, sprint and re-entry.');
