// DIST=/tmp/... VW=320 VH=568 DPR=1 node scripts/qa.mjs scripts/transport-e2e.mjs
// Add VIEW=3d and use a desktop viewport to exercise the 3D map picker.
import assert from 'node:assert/strict';
import { checkPhoneHud } from './hud-check.mjs';

export const waitUntil = 'domcontentloaded';
export default async function transport({ page, evalJs, state, tapSel, tapXY, drag, ff, shot, VW, VH, viewMode }) {
  const timeout = viewMode === '3d' ? 60000 : 18000;
  const until = (fn, ...args) => page.waitForFunction(fn, {timeout}, ...args);
  const tap = async selector => {
    await page.waitForSelector(selector, {visible:true, timeout});
    await page.$eval(selector, e=>e.scrollIntoView({
      block:e.closest('#sheet') && !e.closest('h2') ? 'center' : 'nearest', inline:'nearest', behavior:'instant',
    }));
    await until(sel=>{
      const button = document.querySelector(sel);
      if (!button || button.disabled) return false;
      const r = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }, selector);
    assert.ok(await tapSel(selector), selector);
  };
  // Coordinates are tile centres, projected through the current camera.
  // Pan by dragging if a narrow screen puts an order over the chosen shore.
  const tile = async (x,y) => {
    const cx = VW * (VW >= 900 ? .35 : .5), cy = VH * .43;
    for (let i=0; i<8; i++) {
      const [px,py,hit] = await evalJs((x,y)=>{
        const [u,v] = window.__hc.project(x+.5,y+.5);
        const r = document.getElementById('c').getBoundingClientRect();
        const a = r.left+u, b = r.top+v;
        return [a,b,document.elementFromPoint(a,b)?.id];
      },x,y);
      if (hit==='c') return tapXY(px,py);
      const f = Math.max(1,Math.abs(cx-px)/(.25*VW),Math.abs(cy-py)/(.24*VH));
      await drag(cx,cy,cx+(cx-px)/f,cy+(cy-py)/f);
    }
    assert.fail('Cannot reach tile '+x+','+y);
  };
  const passage = () => evalJs(()=>{
    const {s, ship, sail, sel} = window.__hc.app;
    const barge = s.ships?.find(v=>!v.owner && v.type==='barge');
    return {barge,ship,sail,sel,ground:s.companies.filter(c=>!c.owner)};
  });

  // Only the game clock is accelerated. All construction, training and
  // orders use the same controls as play. Seed 1739 has a river near home.
  console.log('Transport journey', {viewMode, VW, VH});
  await tap('[data-s="new"]');
  await tap('[data-s="more"]');await tap('[data-s="pace:short"]');
  await tap('#seed');
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.type('1739');
  for(const step of ['tut:0','start','brief-go']) await tap('[data-s="'+step+'"]');
  await until(()=>window.__hc.app.s && !window.__hc.view.pending);
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  await tap('#clock');
  assert.equal((await state()).speed,0);
  await tap('#nav-army');
  await tap('#train-militia');
  await tap('#fleet-open');
  await tap('#fleet-build');
  await tile(5,7);
  await tap('#confirm');
  await ff(16);
  const {ground:[company]} = await passage();
  assert.equal(company.type,'militia');
  console.log('Harbor and company ready');
  await tap('#launch-barge');
  await ff(11);
  const {barge} = await passage();
  await tap('#ship-'+barge.id);
  await checkPhoneHud(page,'Boarding','#ship-embark','#ship-trade','#ship-focus','#ship-x');
  assert.equal(await page.$eval('#ship-embark',e=>Number(e.dataset.company)),company.id);
  console.log('Boarding from the bank');
  await shot('boarding');
  await tap('#ship-embark');
  const booked = await passage();
  assert.equal(booked.barge.pickup ?? booked.barge.passenger?.id,company.id);
  if (booked.barge.pickup) {
    // The boarding instructions sit beside Cancel. Reading or touching
    // that description must leave the order and its passenger intact.
    await tap('#transport-info');
    assert.equal((await passage()).barge.pickup, company.id);
    await ff(9);
  }
  const loaded = await passage();
  assert.equal(loaded.barge.passenger?.id,company.id);
  assert.equal(loaded.ground.length,0);
  assert.equal(loaded.ship,barge.id);
  await page.waitForSelector('#ship-land',{visible:true,timeout});
  await until(()=>[...document.querySelectorAll('#toasts .receipt')].some(el=>el.getBoundingClientRect().height && el.textContent.includes('aboard')));
  await checkPhoneHud(page,'Aboard','#ship-land','#ship-home','#ship-stop');
  await tap('#ship-trade');
  assert.equal((await passage()).sail,'','Cannot trade with troops aboard');
  await tap('#ship-land');
  if (VW < 600) {
    assert.ok(await page.$eval('#keepar', e => e.hidden || getComputedStyle(e).visibility === 'hidden'),
      'keep bearing covers the landing area');
  }
  assert.equal((await passage()).sail,'land');
  console.log('Choosing a shore for disembarkation');
  await shot('choose-landing');
  await tile(5,7);
  assert.equal((await passage()).sail,'land','Water should keep landing selection active');
  assert.equal((await passage()).barge.passenger?.id,company.id);

  await tile(6,9);
  const ordered = await passage();
  assert.equal(ordered.sail,'');
  assert.deepEqual(ordered.barge.landing,{x:6,y:9});
  await ff(1);
  const sailing = await passage();
  assert.ok(sailing.barge.y>loaded.barge.y,'Barge sails along the river');
  assert.equal(sailing.barge.passenger?.id,company.id);
  await shot('sailing');
  await tile(sailing.barge.x-.5,sailing.barge.y-.5);
  const reselected=await passage();
  assert.deepEqual(reselected.barge.landing, sailing.barge.landing, 'Selecting the hull must preserve the landing');
  assert.equal(reselected.barge.passenger?.id, company.id);
  assert.deepEqual(reselected.barge.path,sailing.barge.path);
  assert.equal(reselected.barge.cargo,sailing.barge.cargo);
  await ff(7);
  const landed = await passage();
  assert.equal(landed.barge.passenger,undefined);
  assert.equal(landed.barge.landing,undefined);
  assert.equal(landed.ground.length,1);
  await until(()=>[...document.querySelectorAll('#toasts .receipt')].some(el=>el.getBoundingClientRect().height && el.textContent.includes('ashore')));
  assert.match(await page.$eval('#transport-info',el=>el.innerText),/ashore/);
  await shot('ashore');
  const [unit] = landed.ground;
  assert.deepEqual([unit.id,Math.floor(unit.x),Math.floor(unit.y)],[company.id,6,9]);
  await tile(6,9);
  assert.deepEqual((await passage()).sel,[company.id],'Tap the landed company to take command');
  assert.equal((await passage()).ship,0);
  await shot('landed');
  console.log('Embarked, sailed and disembarked', {viewMode,VW,VH,company:company.id,ship:barge.id});
}
