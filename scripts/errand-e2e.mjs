// From a fresh Straits map to a completed quest, using the actual touch controls.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function errand({page,tapSel,shot,ff,wait,evalJs}){
  async function tap(selector){
    await page.waitForSelector(selector,{visible:true});
    await page.$eval(selector,el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.waitForFunction(selector=>{
      const el=document.querySelector(selector), b=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    },{},selector);
    assert(await tapSel(selector),selector);
  }
  const setup=id=>tap('[data-s="'+id+'"]');
  const choose=id=>tap('[data-s="saga-act"][data-id="'+id+'"]');
  await setup('new');
  await setup('more');
  await setup('layout:straits');
  await setup('tut:0');
  await page.$eval('#seed',e=>{e.value='1739';e.dispatchEvent(new Event('input',{bubbles:true}))});
  await shot('new-realm');
  await setup('start');
  await tap('#brief-saga');
  assert.equal(await evalJs(()=>__hc.app.s.layout),'straits');
  for(const id of ['solo','court-1','ride'])await choose(id);
  await page.waitForSelector('[data-s="saga-ride:task"]',{visible:true});
  assert(!await evalJs(()=>__hc.app.s.generals[0].field),'Reading a quest cannot issue an order');
  await shot('quest');
  await setup('saga-ride:task');
  await page.waitForSelector('#field-focus',{visible:true});
  assert.equal(await evalJs(()=>__hc.app.s.generals[0].field?.kind),'move');
  await wait(420);
  await shot('dispatch');
  await ff(15);
  await wait(450);
  await tap('#field-close');
  await tap('#saga-pin');
  await page.waitForSelector('#saga-task.complete');
  await choose('claim');
  assert.deepEqual(await evalJs(()=>__hc.app.s.saga.choices),['ride']);
  await shot('new-lead');
  console.log('Straits, deliberate dispatch, arrival, report and second act passed.');
}
