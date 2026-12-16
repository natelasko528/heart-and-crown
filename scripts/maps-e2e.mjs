import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function expedition({page,evalJs,shot,tapSel,wait,ff}){
  const tap=async sel=>{
    await page.waitForSelector(sel,{visible:true,timeout:30000});
    await page.$eval(sel,e=>e.scrollIntoView({block:'center',behavior:'instant'}));await wait(180);
    assert(await tapSel(sel),sel);
  };
  for(const id of ['new','tut:0','start','brief-go']) await tap('[data-s="'+id+'"]');
  await tap('#clock');
  // Stage an unfinished Feudal study. Use the visible Learn menu for the purchase.
  const read=()=>evalJs(()=>{const s=__hc.app.s,k=s.kingdoms[0];return {gold:k.res.gold,value:k.rprog,grant:s.mis.base.fieldPaid}});
  await evalJs(()=>{
    const {app}=__hc,s=app.s,k=s.kingdoms[0];
    s.opening='conquest';s.mis.ch=2;k.era=1;k.researching='fletching';k.rprog=10;app.ui++;
  });
  await tap('#nav-learn');await wait(300);
  const before=await read();
  assert.match(await page.$eval('#sheet',e=>e.innerText),/Watchtower.*0\/45s/);
  await shot('study');
  await tap('#buy-maps');await wait(450);
  const after=await read();
  console.log('Map purchase',before,after);
  assert.equal(before.gold-after.gold,20);
  assert.equal(after.grant,35);
  assert(after.value>before.value);
  assert.equal(await page.$('#buy-maps'),null);
  await shot('delivered');
}
