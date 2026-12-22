import assert from 'node:assert/strict';
import { fieldBattles, reportFights } from '../src/battle-report';
import { generals, strike } from '../src/sim/generals';
import { U, type UType } from '../src/sim/data';
import { step, useAbility, declareWar, hurtCompany, newGame, type Company, type State } from '../src/sim/sim';

function encounter() {
  const s = newGame({ seed: 36614, size: 'small', difficulty: 2, tutorial: false });
  s.companies = [];
  declareWar(s, 0, 1);
  s.time = 664;
  return s;
}

function company(s: State, owner: number, x: number, type: UType = 'militia') {
  const hp = U[type].hp;
  const c: Company = { id: s.nextId++, owner, x, y: 14, type, hp, maxHp: hp, fight: s.time,
    order: { kind: 'hold', tx: x, ty: 14, k: -1 }, path: [], repath: 0 };
  s.companies.push(c);
  return c;
}

function refresh(s: State) {
  const battles = fieldBattles(s);
  reportFights(s, battles);
  return battles;
}

// A lone general has no company id. A decisive strike can happen
// between HUD ticks, and the resulting recap must survive a reload.
for (const contested of [false, true]) {
  const s = encounter(), g = generals(s)[0], foe = company(s, 1, 13);
  Object.assign(g, { x:13, y:15 });
  if (contested) company(s, 1, 14);
  foe.hp = 1;
  refresh(s);
  strike(s, g, foe);
  refresh(s);
  const loaded = structuredClone(s);
  loaded.time += 7;
  refresh(loaded);
  refresh(loaded);
  const outcome = contested ? 'Battle ended' : 'Victory';
  assert.equal(loaded.toasts.filter(t => t.text === outcome + '. You lost 0 companies. They lost 1.').length, 1);
}

// The fifth company joins and falls between HUD updates. Three losses
// survive the old 25 second toast window and the final loss ends the fight.
{
  const s = encounter();
  const first = company(s, 0, 12), second = company(s, 0, 12);
  const a = company(s, 0, 13, 'archers'), b = company(s, 0, 14, 'archers');
  const foe = company(s, 1, 12);
  assert.equal(refresh(s)[0].mine.length, 4);
  const fifth = company(s, 0, 14);
  for (const c of [first, second, fifth]) hurtCompany(s, c, 500, 1);
  for (let i = 0; i < 3; i++) hurtCompany(s, company(s, 1, 13), 500, 0);
  s.time = 712;
  a.hp = 39; b.hp = 33; a.fight = b.fight = a.fortHit = s.time;
  foe.route = s.time;
  for (let i = 0; i < 3; i++) {
    const [battle] = refresh(s);
    assert.equal(battle.mine.length, 2);
    assert.equal(battle.health, 48);
    assert.equal(battle.lost, 3);
    assert.ok(battle.fortFire);
  }
  s.time = 735;
  hurtCompany(s, a, 500, 1);
  b.hp = 24; b.fight = s.time;
  assert.equal(refresh(s)[0].lost, 4);
  s.time = 749;
  hurtCompany(s, b, 500, 1);
  s.time = 765;
  assert.equal(refresh(s).length, 0);
  refresh(s);
  const recaps = s.toasts.filter(t => t.text.startsWith('Defeat.'));
  assert.equal(recaps.length, 1);
  assert.equal(recaps[0].text, 'Defeat. You lost 5 companies. They lost 3. Your companies took fire from fortifications.');
  assert.equal(s.kingdoms[0].stats.losses, 5);
}

// A distant casualty is not a loss in this fight. A retreat is not a death.
{
  const s = encounter();
  const left = company(s, 0, 5), right = company(s, 0, 22);
  const reserve = company(s, 0, 23);
  company(s, 1, 6);
  company(s, 1, 21);
  refresh(s);
  hurtCompany(s, reserve, 500, 1);
  assert.deepEqual(refresh(s).map(b => b.lost), [0, 1]);
  right.x = left.x = 13;
  s.time += 4;
  refresh(s);
  refresh(s);
  assert.ok(!s.toasts.some(t => t.text.includes('You lost')));
  s.time += 3;
  refresh(s);
  assert.equal(s.toasts.filter(t => t.text.includes('You lost')).length, 1);
  assert.equal(s.toasts[s.toasts.length - 1].text, 'Battle ended. You lost 1 company. They lost 0.');
}

// A fort is still dangerous after the last defending company falls.
{
  const s = encounter();
  const c = company(s, 0, 8);
  const foe = company(s, 1, 9);
  refresh(s);
  hurtCompany(s, foe, 500, 0);
  c.fortHit = s.time;
  const [b] = refresh(s);
  assert.equal(b.foes.length, 0);
  assert.equal(b.fortFire, true);
  s.time += 7;
  refresh(s);
  assert.ok(!s.toasts.some(t => t.text.startsWith('Victory.')));
}

console.log('Battle reports passed for sparse updates, simultaneous fights, retreats and fort fire.');

{
  const s=encounter();
  const mine=company(s,0,10);
  company(s,1,11);
  refresh(s);
  mine.order.kind='recall';
  s.time+=7;
  refresh(s);
  assert.equal(s.toasts.filter(t=>t.text.startsWith('Withdrawal. No companies lost.')).length,1);
}

{
  const s=encounter();
  company(s,0,10);
  const enemy=company(s,1,11);
  enemy.route=s.time;
  refresh(s);
  enemy.route=undefined;
  s.time+=7;
  refresh(s);
  assert.equal(s.toasts.filter(t=>t.text.startsWith('Enemy line broke.')).length,1);
}

// The same knights chase a withdrawing archer away from its screen.
{
  const s = encounter();
  const screen = company(s,0,9), archer = company(s,0,10,'archers');
  const cavalry = company(s,1,11,'knights');
  refresh(s);
  s.time += 2;
  archer.x=15; cavalry.x=12;
  archer.order.kind='recall';
  screen.fight=archer.fight=s.time;
  assert.equal(refresh(s).length,2);
  s.time+=7;
  archer.x=21; cavalry.x=20; archer.fight=s.time;
  refresh(s);
  assert(!s.toasts.some(t=>t.text.includes('Withdrawal.')));
  hurtCompany(s,archer,500,1);
  refresh(s);
  s.time+=7;
  refresh(s);
  assert.equal(s.toasts.filter(t=>t.text.includes('lost 1 company.')).length,1);
  assert(!s.toasts.some(t=>t.text.includes('No companies lost.')));
}

{
  const s=encounter(),a=company(s,0,10,'archers'),f=company(s,1,11,'knights');
  f.order={kind:'attack',tt:'c',tx:10,ty:14,k:0,id:a.id};
  a.order.kind='recall';
  refresh(s);
  s.time+=10;
  refresh(s);
  assert(!s.toasts.some(t=>t.text.startsWith('Withdrawal.')));
  hurtCompany(s,a,500,1);
  refresh(s);
  assert.equal(s.toasts.filter(t=>t.text.startsWith('Defeat.')).length,1);
}

// Save immediately after a loss, then again once the event is old. Neither
// the event buffer nor repeated redraws may count the same death twice.
{
  let s = encounter();
  const first = company(s,0,12,'archers');
  const second = company(s,0,13,'archers');
  company(s,1,12);
  refresh(s);
  hurtCompany(s, first, 500, 1);
  assert.equal(refresh(s)[0].lost,1);
  for (const dt of [0,4.2]) {
    s.time += dt;
    for (const c of s.companies) c.fight=s.time;
    s = JSON.parse(JSON.stringify(s));
    assert.equal(refresh(s)[0].lost,1);
  }
  hurtCompany(s,s.companies.find(c=>c.id===second.id)!,500,1);
  refresh(s);
  assert.equal(s.toasts.filter(t => t.text.startsWith('Defeat. You lost 2 companies.')).length,1);
}

// The first impact can resolve an entire encounter between map redraws.
{
  const s = encounter();
  for (const k of s.kingdoms) k.ai.next = 1e6;
  const enemy = company(s,1,15);
  enemy.hp = 40; // five volleys on spearmen do about 50 since the archer counter changed
  const archers = Array.from({length:5},()=>company(s,0,12,'archers'));
  for (const [i,a] of archers.entries()) {
    a.y=12+i;
    a.stance=2;
    assert.equal(useAbility(s,a,enemy.x,enemy.y),'');
  }
  for (let i=0;i<60;i++) { step(s); refresh(s); }
  assert.equal(s.kingdoms[0].stats.kills,1);
  assert.equal(s.toasts.filter(t=>t.text==='Victory. You lost 0 companies. They lost 1.').length,1);
}
