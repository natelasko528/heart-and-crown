// VIEW=2d or VIEW=3d, VW=390 VH=844 DPR=1 node scripts/qa.mjs scripts/scout-e2e.mjs
import assert from 'node:assert/strict';

export const waitUntil = 'domcontentloaded';
export default async function scout({page, tapSel, ff, state, shot, evalJs, drag, VW, VH, viewMode, wait}) {
  const tap = async selector => {
    await page.waitForSelector(selector, {visible:true, timeout:30000});
    await page.$eval(selector, el=>el.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert.ok(await tapSel(selector), selector);
  };
  const frame = () => evalJs(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const position = () => evalJs(()=>{
    const {app, project} = window.__hc;
    const unit = app.s.companies.find(c=>c.id===app.sel[0]);
    const [x,y] = project(unit.x,unit.y);
    const r = document.getElementById('c').getBoundingClientRect();
    return {cam:app.cam, order:unit.order.kind, x:unit.x, y:unit.y,
      visible:document.elementFromPoint(r.left+x,r.top+y)?.id==='c'};
  });
  await tap('[data-s="new"]');
  await tap('[data-s="more"]');await tap('[data-s="pace:short"]');
  await tap('#seed');
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.type('1739');
  for (const step of ['tut:0','start','brief-go']) await tap('[data-s="'+step+'"]');
  await page.waitForFunction(()=>window.__hc.app.s && !window.__hc.view.pending,{timeout:60000});
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  await tap('#clock');
  assert.equal((await state()).speed,0);
  await tap('#nav-army');
  await tap('#train-militia');
  await ff(16); // Finish training. Only the simulation clock is accelerated.
  await tap('#sheet .x');
  await tap('#armyall');
  await tap('#cmd-more');
  await tap('#cmd-scout');
  const start = await position();
  let moved = false;
  for (let i=0; i<4; i++) {
    await ff(5);
    await wait(400);
    await frame();
    const p = await position();
    assert.equal(p.order,'scout');
    assert.ok(p.visible,'The scout must stay clear of the HUD and the map edges');
    assert.equal(p.cam.z,start.cam.z);
    if (Math.hypot(p.cam.x-start.cam.x,p.cam.y-start.cam.y)>40) moved = true;
  }
  assert.ok(moved,'Camera did not follow the scouting company');
  await shot('following');
  await drag(VW*.8,VH*.45,VW*.15,VH*.45);
  const away = await position();
  assert.ok(!away.visible,'Dragging should let the player look away from the scout');
  await ff(8);
  await frame();
  const after = await position();
  assert.equal(after.order,'scout');
  assert.ok(Math.hypot(after.x-away.x,after.y-away.y)>.2,'The scout stopped moving');
  assert.deepEqual(after.cam,away.cam,'The camera pulled back after a manual pan');
  await tap('#cmd-info');
  assert.equal(await page.$eval('#cmd-focus',e=>e.textContent),'Follow');
  await tap('#cmd-focus');
  await frame();
  assert.ok((await position()).visible,'Following again should bring the scout back into view');
  await tap('#cmd-info');
  await frame();
  assert.equal(await page.$eval('#cmd-focus',e=>e.textContent),'Unfollow');
  await tap('#cmd-focus');
  assert.equal((await position()).order,'scout');
}
