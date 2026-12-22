// Run with node scripts/qa.mjs scripts/strategy-e2e.mjs. Preload a previous
// victory to exercise a replay, then take the river from a fresh starting town.
import assert from 'node:assert/strict';
export const waitUntil = 'domcontentloaded';
export async function startReplay({page, evalJs, wait, state, tapSel, tapXY, drag, shot, VW, VH, viewMode}) {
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
  await tap(button('history'));
  await show('hall','.crowns');
  assert.match(await page.$eval('.crowns',e=>e.innerText.replace(/\s+/g,' ')),/1\/3.*Sword.*6:50.*Spire.*Unwon.*Book.*Unwon/);
  await tap(button('hunt:cathedral'));
  assert.match(await page.$eval('.replay-pick',e=>e.innerText),/Spire/);
  await show('replay','#screen');
  assert.ok(await page.$(button('goal:2')));
  await tap(button('start'));
  await show('mission','#screen');
  for (const id of ['hearth','learning','conquest','cathedral']) {
    await tap(button('opening:'+id));
    assert.equal(await page.$eval('[aria-pressed="true"][data-s^="opening:"]',b=>b.dataset.s),'opening:'+id);
    await show('plan-'+id,'#opening-steps');
  }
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
  assert.equal(await evalJs(()=>window.__hc.app.s.opening),'cathedral');
  await show('tracker','#mis');
  await tap('#mis-head');if(page.viewport().width<600)await tap('#goal-more');
  await show('objectives','#screen');
  await tap('#mission-next');
  await show('quarry');
  assert.equal((await realm()).place?.type,'quarry');
  return {realm, show, tap, tile, start, until};
}

export default async function strategy(api) {
  const {page, evalJs, ff}=api;
  const {realm, show, tap, tile, start, until}=await startReplay(api);
  for(const zone of ['local','frontier']){
    await tap('[data-a="suggest:'+zone+'"]');
    await show('quarry-'+zone);
    const preview=await realm();
    assert.equal(preview.place.type,'quarry');
    assert.equal(preview.place.x,zone==='local'?6:7);
    assert.deepEqual(preview.resources,start.resources);
  }
  await tap('#pback');
  console.log('Opening',start.challenge,start.resources);
  if(!await page.$('#card-farm')) await tap('#nav-build');
  await tap('#card-farm');
  await show('preview');
  // A second physical tap at the same coordinates must never confirm a build.
  const choice='[data-a="suggest:frontier"]';
  const [x,y]=await page.$eval(choice, e=>{
    const r=e.getBoundingClientRect();
    return [r.x+r.width/2,r.y+r.height/2];
  });
  await tap(choice);
  assert.equal(await evalJs((x,y)=>document.elementFromPoint(x,y)?.closest('button')?.dataset.a,x,y),'suggest:frontier');
  await api.tapXY(x,y);
  assert.deepEqual((await realm()).buildings,start.buildings);
  await show('frontier-farm');
  const frontier = await realm();
  assert.equal(frontier.place.type,'farm');
  assert.deepEqual(frontier.resources,start.resources);
  await tap('[data-a="suggest:local"]');
  await show('site');
  const first = await realm();
  assert.ok(first.place.x>=0);
  assert.notDeepEqual(first.place,frontier.place);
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
  assert.match(await page.$eval('#ship-focus',e=>e.innerText),/Route ready/);
  assert.match(await page.$eval('.voyage-ticket',e=>e.innerText),/\+5 gold[\s\S]*~36 new tiles[\s\S]*Tap Play[\s\S]*(risk|range|view)/);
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
  if(await page.$('[data-a="charts:routes"]')) {
    await tap('[data-a="charts:routes"]');
    assert(await page.$('#ship-explore'));
    await tap('[data-a="charts:reward"]');
    assert(await page.$('#grant-stone'));
  }
  const beforeGrant = await realm();
  await tap('#grant-stone');
  const collected = await realm();
  assert.equal(collected.resources.stone-beforeGrant.resources.stone,20);
  assert.equal(collected.resources.timber,beforeGrant.resources.timber);
  assert.equal(await page.$('#grant-timber'),null);
  await until(()=>[...document.querySelectorAll('#toasts .receipt')].some(el=>
    el.offsetHeight>0 && el.innerText.includes('20 stone')));
  await show('paid','#cmd');
  console.log('Survey reward collected once, stone',beforeGrant.resources.stone,'→',collected.resources.stone);

  for (let i=2;i<=3;i++) {
    const alt = i===2 && await page.$('#ship-alternate');
    await tap(alt ? '#ship-alternate' : '#ship-explore');
    await ff(16);
    await until(n=>new Set(window.__hc.app.s.riverCharts).size===n,i);
    assert.equal(await page.$('#grant-stone'),null);
    assert.equal((await realm()).ships[0].order.kind,'hold');
  }
  await show('next-chart','#cmd');
  const terms=await page.$eval('#cmd',e=>e.innerText);
  assert.match(terms,/Charter earned/);
  assert.match(terms,/\+3 gold/);
  await tap('#ship-yard');
  await show('charter');
  assert.match(await page.$eval('#sheet',e=>e.innerText),/Trade charter earned/);
  await tap('#launch-barge');
  await ff(11);
  const barge=async()=> (await realm()).ships.find(v=>v.type==='barge');
  for(let j=0;j<16 && !(await barge()).cargo;j++)await ff(1);
  const loaded=await barge();
  assert.ok(loaded.cargo>0);
  await tap('#ship-'+loaded.id);
  await tap('#ship-trade');
  await show('trade-map','#cmd');
  const termsMap=await page.$eval('.trade-plan',e=>e.innerText);
  assert.match(termsMap,/Double rings.*6/);
  assert.match(termsMap,/6 steps.*3 gold/);
  assert.match(termsMap,/Largest load/);
  const offers=await page.$$eval('.trade-plan button',buttons=>buttons.map(b=>b.innerText));
  assert.match(offers[0],/16 gold\/min/);
  assert.match(offers[1],/gold\/min/);
  assert.match(offers[1],/stone\/trip/);
  await tap('#ship-best');
  const rerouted=await barge();
  assert.equal(rerouted.cargo,loaded.cargo,'Pending cargo must reach port first');
  assert.ok(rerouted.order.inbound);
  await show('new-order','#cmd');
  for(let j=0;j<12 && (await barge()).cargo;j++)await ff(1);
  const paid=await barge();
  assert.equal(paid.earned,(loaded.earned??0)+loaded.cargo);
  const min=await page.$eval('#ship-focus',e=>e.innerText);
  console.log('Barge home',loaded.cargo,'credited once.',min.replace(/\s+/g,' '));
  await ff(60);
  const running=await barge();
  assert.ok(running.earned-paid.earned>=12);
  console.log('New route paid',running.earned-paid.earned,'gold over the next minute.');
  await tap('#ship-yard');
  await show('trade-receipt');
  assert.match(await page.$eval('#sheet',e=>e.innerText),/Last trip[\s\S]*\+3 gold/);
  await tap('#ship-'+loaded.id);
  await tap('#ship-trade');
  await tap('#ship-bulk');
  await show('import-order','#cmd');
  assert.match(await page.$eval('#cmd',e=>e.innerText),/9 gold.*8 stone/);
  let importer=await barge();
  for(let j=0;j<60 && !importer.stoneEarned;j++) {
    await ff(1);
    importer=await barge();
  }
  console.log('Stone route',importer.receipt,importer.stoneEarned);
  assert.ok(importer.stoneEarned>=4);
  assert.ok(importer.receipt.stone>=4);
  assert.equal(importer.receipt.gold,9);
  await tap('#ship-yard');
  await show('import-receipt');
  assert.match(await page.$eval('#sheet',e=>e.innerText),/Last trip[\s\S]*stone/);
}
