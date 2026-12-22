import assert from 'node:assert/strict';

export const waitUntil = 'load';
export default async function direct({page,tapSel,tapXY,evalJs,shot,ff,viewMode,VW,VH}) {
  const depth = viewMode==='3d';
  const tap=async s=>{
    await page.waitForSelector(s,{visible:true,timeout:45000});
    await page.$eval(s,el=>el.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert.ok(await tapSel(s),s);
  };
  const frame=()=>evalJs(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  await tap('[data-s="new"]');
  await tap('[data-s="more"]');await tap('#seed');
  await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');await page.keyboard.type('1739');
  for(const s of ['tut:0','start','brief-go'])await tap('[data-s="'+s+'"]');
  await page.waitForFunction(()=>window.__hc?.app.s && !window.__hc.view.pending && document.querySelector('#clock'),{timeout:60000});
  await tap('#clock');
  assert.equal(await evalJs(()=>__hc.app.speed),0);
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),depth);

  const status=()=>evalJs(()=>{const {app}=__hc;const h=app.s.generals[0];return {x:h.x,y:h.y,hp:h.hp,cool:h.readyAt,order:h.order,field:h.field?.kind,name:h.officer?.name,gold:app.s.kingdoms[0].res.gold,speed:app.speed}});
  await tap('#nav-army');
  await tap('#general-open');
  await shot('management');
  await tap('#hero-select');
  await frame();
  await page.waitForSelector('#field-focus');
  await shot('orders');
  assert.equal((await status()).speed,0);
  await tap('#field-attack');
  assert.equal(await page.$eval('#field-attack',e=>e.getAttribute('aria-pressed')),'true');
  await tap('#field-attack');
  await tap('#field-explore');
  assert.equal((await status()).field,'explore');
  console.log('PASS Explore and cancel attack');
  await tap('#field-hold');
  assert.equal((await status()).field,undefined);
  const point=await evalJs(()=>{
    const {app,project}=__hc,h=app.s.generals[0],r=document.querySelector('#c').getBoundingClientRect();
    const [x,y]=project(h.x+1,h.y);return [x+r.left,y+r.top];
  });
  await tapXY(...point);
  console.log('MOVE',point,await status());
  assert.equal((await status()).field,'move');
  await shot('go');
  const old=await status();
  await tap('#field-clock');
  await page.waitForFunction(at=>__hc.app.s.generals[0].x>at+.3,{timeout:10000},old.x);
  await tap('#field-clock');
  await tap('#field-rally');
  const before=await status();
  assert.ok(before.cool>0);
  await tap('#field-manage');await tap('#hero-roster');
  await shot('officers');
  await tap('#officer-name');
  await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');
  await page.keyboard.type('Helena Thorn');await tap('#officer-rename');
  assert.equal((await status()).name,'Helena Thorn');
  await tap('#officer-fire');await tap('#officer-cancel');
  assert.equal((await status()).name,'Helena Thorn');
  await tap('#officer-fire');await tap('#officer-confirm');
  assert.equal((await status()).name,'Alden Pike');
  await tap('#officer-hire-edith');await shot('confirm');await tap('#officer-confirm');
  const after=await status();
  assert.equal(after.name,'Edith Bell');
  assert.ok(Math.abs(before.gold-after.gold-32)<1e-6);
  assert.equal(after.cool,before.cool);
  await tap('#officer-back');await tap('[data-hero="map"]');
  assert.equal(await page.$eval('#field-focus b',e=>e.textContent),after.name);
  console.log('PASS map order, resume, pause, Rally, rename, cancel, fire, hire and persistence');
  await shot('new-general');
  if(depth||process.env.HERO_GL==='1'){
    await tap('#field-enter');
    await page.waitForSelector('#hero-layer.field',{visible:true,timeout:60000});
    assert.equal(await page.$eval('.hero-life strong',e=>e.textContent),after.name);
    await shot('first');
    await tap('#hero-map');await frame();
    assert.equal(await page.$eval('#field-focus b',e=>e.textContent),after.name);
    console.log('PASS direct entry and return');
  }
  await tap('#field-close');
  assert.equal(await evalJs(()=>!!document.querySelector('#field-focus')),false);
  // Leave and reopen the actual saved game, including the previous
  // officer's custom name. The same appointment must not charge twice.
  if (await evalJs(()=>__hc.app.speed)) await tap('#clock');
  const officer=()=>evalJs(()=>__hc.app.s.generals[0].officer);
  const appointment=await officer(), paid=await status();
  assert.equal(appointment.aliases.rowan,'Helena Thorn');
  await tap('#nav-menu');
  await tap('[data-a="quit"]');
  await page.waitForSelector('[data-s="continue"]',{visible:true,timeout:45000});
  await page.reload({waitUntil:'load',timeout:90000});
  await tap('[data-s="continue"]');
  await page.waitForFunction(()=>window.__hc?.app.s && !window.__hc.view.pending && document.querySelector('#clock'),{timeout:60000});
  assert.deepEqual(await officer(),appointment);
  assert.deepEqual(await status(),paid);
  console.log('PASS save, reload and Continue retain names, term, gold, HP, position, orders and Rally cooldown');
}
