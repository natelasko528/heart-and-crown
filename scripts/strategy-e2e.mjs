// Run with node scripts/qa.mjs scripts/strategy-e2e.mjs. Preload a previous
// victory to exercise a replay, then take the river from a fresh starting town.
import assert from 'node:assert/strict';
export const waitUntil = 'domcontentloaded';
export default async function strategy({page, evalJs, wait, state, tapSel, tapXY, drag, ff, shot, VW, VH, viewMode}) {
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

  const show = async (name, sel='#sheet') => {
    await wait(205);
    console.log(name, await page.$eval(sel, e=>e.innerText.replace(/\s+/g,' ')));
    await shot(name);
  };
  const button = s=>'[data-s="'+s+'"]';
  const previous = {seed:1739, size:'small', difficulty:1, tutorial:false, pace:'short',
    road:'conquest', score:121, time:410, won:true};
  await evalJs(r=>localStorage.setItem('hc_reigns_v1',JSON.stringify([r])),previous);
  await page.reload({waitUntil:'domcontentloaded'});
  for(const s of ['history','replay:0','goal:0']) await tap(button(s));
  await show('replay','#screen');
  await tap(button('start'));
  await show('mission','#screen');
  await tap(button('brief-go'));
  await until(()=>window.__hc.app.s && !window.__hc.view.pending);
  await tap('#clock');
  assert.equal((await state()).speed,0);
  const realm = ()=>evalJs(()=>{
    const {s, place, ship}=window.__hc.app;
    return {seed:s.seed,challenge:s.challenge,place,ship,ships:s.ships??[],explored:s.explored.filter(Boolean).length,
      resources:s.kingdoms[0].res, buildings:s.buildings.filter(b=>b.owner===0).map(b=>b.type)};
  });
  const start = await realm();
  assert.equal(start.seed,1739);
  assert.ok(start.challenge);
  console.log('Opening',start.challenge,start.resources);
  await tap('#nav-build');
  await tap('#card-farm');
  await show('preview');
  await tap('#suggest');
  await show('site');
  const first = await realm();
  assert.ok(first.place.x>=0);
  assert.deepEqual(first.resources,start.resources);
  await tap('#pback');
  await tap('#nav-army');
  await show('army');
  await tap('#fleet-open');
  await show('fleet');
  await tap('#fleet-build');
  await tile(5,7);
  await show('harbor');
  await tap('#confirm');
  assert.equal((await realm()).buildings.filter(t=>t==='harbor').length,1);
  await ff(16);
  await until(()=>document.querySelector('#launch-cutter:not(:disabled)'));
  await show('shipyard');
  const before = await realm();
  await tap('#launch-cutter');
  const after = await realm();
  assert.equal(before.resources.timber-after.resources.timber,45);
  assert.equal(before.resources.gold-after.resources.gold,20);
  await ff(13);
  const {ships:[cutter], ships} = await realm();
  assert.equal(ships.length,1);
  assert.equal(cutter.type,'cutter');
  await tap('#ship-'+cutter.id);
  await show('command','#cmd');
  const known=(await realm()).explored;
  await tap('#ship-explore');
  assert.ok((await realm()).ships[0].order.survey!==undefined);
  await show('sailing','#cmd');
  const framed = await evalJs(()=>{
    const {app,project}=window.__hc;
    const {tx,ty}=app.s.ships[0].order;
    const [u,v]=project(tx+.5,ty+.5);
    const c=document.getElementById('c').getBoundingClientRect();
    return document.elementFromPoint(u+c.left,v+c.top)?.id;
  });
  assert.equal(framed,'c','Survey endpoint should be clear of the order panel');
  await ff(14);
  const arrived = await realm();
  console.log('Exploration',known,arrived.explored,arrived.ships[0].order);
  assert.equal(arrived.ships[0].order.kind,'hold');
  assert.ok(arrived.explored>known);
  await show('arrival','#cmd');
  const beforeGrant = await realm();
  await tap('#grant-stone');
  const collected = await realm();
  assert.equal(collected.resources.stone-beforeGrant.resources.stone,20);
  assert.equal(collected.resources.timber,beforeGrant.resources.timber);
  assert.equal(await page.$('#grant-timber'),null);
  await show('paid','#cmd');
  assert.ok(await page.$eval('#toasts .receipt',el=>el.offsetHeight>0 && el.innerText.includes('20 stone')));
  console.log('Survey reward collected once, stone',beforeGrant.resources.stone,'→',collected.resources.stone);

  for (let i=2;i<=3;i++) {
    const alt = i===2 && await page.$('#ship-alternate');
    await tap(alt ? '#ship-alternate' : '#ship-explore');
    await ff(16);
    await until(n=>new Set(window.__hc.app.s.riverCharts).size===n,i);
    assert.equal(await page.$('#grant-stone'),null);
    assert.equal((await realm()).ships[0].order.kind,'hold');
  }
  await tap('#ship-yard');
  await show('charter');
  assert.match(await page.$eval('#sheet',e=>e.innerText),/Trade charter earned/);
}
