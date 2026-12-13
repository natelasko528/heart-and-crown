// VIEW=3d INPUT=mouse VW=1050 VH=740 DPR=1 node scripts/qa.mjs scripts/graphics-recovery.mjs
// Force a real context loss in a running local game. A normal 2D launch is
// covered separately by the default end-to-end suite.
import assert from 'node:assert/strict';
export default async function recovery({page,viewMode,key,shot}) {
  assert.equal(viewMode,'3d');
  const wait=fn=>page.waitForFunction(fn,{timeout:60000});
  const click=async selector=>{
    const el=await page.waitForSelector(selector,{visible:true});
    await el.click();
  };
  await wait(()=>window.__hc.view.world && document.querySelector('#app.landscape'));
  await click('[data-s="new"]');
  await page.$eval('#seed',el=>el.value='2748');
  for(const name of ['tut:0','start','brief-go'])await click('[data-s="'+name+'"]');
  await wait(()=>window.__hc.app.s && !document.querySelector('#screen.on'));
  await key(' ');
  const original=await page.evaluate(()=>JSON.stringify(window.__hc.app.s));
  assert.equal(await page.evaluate(()=>window.__hc.app.speed),0);
  for(const enabled of [false,true]){
    if(!await page.evaluate(()=>window.__hc.app.tab==='menu'))await key('m');
    await click('#menu-settings');
    await click('#set-three');
    await click('[data-s="set-close"]');
    await page.waitForFunction(value=>document.querySelector('#app').classList.contains('depth')===value,{},enabled);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.equal(await page.evaluate(s=>JSON.stringify(window.__hc.app.s)===s,original),true);
    console.log('Retained the paused realm after switching to',enabled?'3D':'2D');
  }
  await page.evaluate(()=>{
    const gl=document.querySelector('#valley').getContext('webgl2');
    const ext=gl.getExtension('WEBGL_lose_context');
    if(!ext)throw Error('Cannot simulate loss of graphics context');
    ext.loseContext();
  });
  await wait(()=>window.__hc.view.failed && !window.__hc.view.world && !document.querySelector('#app.depth'));
  assert.ok(await page.evaluate(s=>JSON.stringify(window.__hc.app.s)===s,original));
  await shot('recovered');
  await key(' ');
  await wait(()=>window.__hc.app.s.time>0 && window.__hc.app.speed===1);
  if(await page.evaluate(()=>!!window.__hc.app.tab))await key('Escape');
  await key('b');
  await page.waitForSelector('#card-farm',{visible:true});
  console.log('The map recovered from WebGL loss, resumed and opened Build in 2D');
}
