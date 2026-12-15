// Give the player sight of one real village. All orders are issued via the UI.
import assert from 'node:assert/strict';
export const waitUntil = 'load';

export default async function expedition({page,evalJs,tapSel,shot,ff}) {
  const tap = async selector => {
    await page.waitForSelector(selector,{visible:true,timeout:30000});
    await page.$eval(selector, el=>el.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert.ok(await tapSel(selector),selector);
  };
  await tap('[data-s="new"]');
  await page.$eval('#seed',el=>{
    el.value='1739';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  for(const id of ['tut:0','start','brief-go'])await tap('[data-s="'+id+'"]');
  await page.waitForFunction(()=>window.__hc?.app.s && !window.__hc.view.pending && document.querySelector('#clock'));
  await tap('#clock');
  await ff(1);
  const site=await evalJs(()=>{
    const {s}=window.__hc.app;
    const village=s.sites.find(v=>v.sk==='village');
    s.explored[village.y*s.w+village.x]=1;
    return village;
  });
  await tap('#nav-realm');
  await tap('#realm-atlas');
  const send='[data-s="dispatch:'+site.id+'"]';
  await page.waitForSelector(send);
  assert.equal(await page.$$eval('.atlas .dispatch',els=>els.every(el=>{
    const {s}=window.__hc.app;
    const site=s.sites.find(v=>v.id===+el.dataset.s.split(':')[1]);
    return !!s.explored[site.y*s.w+site.x] && el.getBoundingClientRect().height>=44;
  })),true,'destinations respect fog and touch target size');
  await shot('expedition');
  await tap(send);
  await page.waitForSelector('#field-focus',{visible:true});
  const read=()=>evalJs(()=>{
    const {app}=window.__hc,h=app.s.generals[0];
    return {order:h.field, speed:app.speed, event:app.s.event?.data.id};
  });
  const order=await read();
  assert.deepEqual(order.order,{kind:'move',x:site.x,y:site.y});
  assert.equal(order.speed,0);
  await shot('route');
  for(let i=0;i<50 && (await read()).event!==site.id;i++)await ff(1);
  assert.equal((await read()).event,site.id);
  console.log('PASS one tap dispatch from the survey, march and village meeting');
}
