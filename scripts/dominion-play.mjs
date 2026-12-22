// Touch regression. Seed first contact, discovery and victory to reach late
// UI without playing out an entire reign. All transactions use real buttons.
import assert from 'node:assert/strict';
export const waitUntil='domcontentloaded';
export default async function dominion({page,tapSel,shot,wait,evalJs,ff}){
  async function tap(selector){
    const sel=selector.startsWith('#')?selector:'[data-s="'+selector+'"]';
    const el=await page.waitForSelector(sel,{visible:true,timeout:32000});
    await el.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    await wait(135);
    assert(await el.evaluate(e=>{const r=e.getBoundingClientRect();return !e.disabled&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),selector);
    assert(await tapSel(sel));
  }
  await tap('new');
  await page.$eval('#seed',e=>{e.value='4242'});
  await tap('more');await tap('journey:campaign');await tap('house:anvil');
  await shot('house');
  await tap('tut:0');await tap('start');await tap('brief-go');
  await page.waitForFunction(()=>__hc.app.s&&!__hc.view.pending,{timeout:50000});
  await ff(3);
  const id=await evalJs(()=>{
    const s=__hc.app.s;
    s.met=[1];
    const v=s.sites.find(v=>v.sk==='village');
    s.explored[v.y*s.w+v.x]=1;
    __hc.app.speed=0;
    __hc.app.ui++;
    return v.id;
  });
  assert.equal(await evalJs(()=>__hc.app.s.dominion.house),'anvil');
  await tap('#nav-realm');await tap('#realm-embassy');await shot('embassy');
  await tap('embassy:safe');await shot('counteroffer');
  const untouched=await evalJs(()=>__hc.app.s.kingdoms[0].res);
  await tap('embassy:counter');
  assert.deepEqual(await evalJs(()=>__hc.app.s.kingdoms[0].res),untouched);
  await tap('embassy:clear');await tap('embassy:give,timber');await tap('embassy:give,timber');
  await tap('embassy:take,stone');await tap('embassy:give,gold');await shot('offer');
  const before=await evalJs(()=>__hc.app.s.kingdoms[0].res);
  await tap('embassy:sign');
  const after=await evalJs(()=>__hc.app.s.kingdoms[0].res);
  assert(Math.abs(before.timber-after.timber-40)<1e-6&&Math.abs(before.gold-after.gold-10)<1e-6&&Math.abs(after.stone-before.stone-10)<1e-6);
  await tap('embassy:villages');await tap('embassy:envoy,'+id);
  await shot('envoy');
  assert.equal(await evalJs(()=>__hc.app.s.dominion.envoys[Object.keys(__hc.app.s.dominion.envoys)[0]].from),0);
  await tap('embassy-close');
  await evalJs(()=>{const s=__hc.app.s;s.over={winner:0,type:'conquest',time:s.time,why:'The valley is secured.'}});
  await page.waitForSelector('[data-s="passage:tide"]',{visible:true});
  await shot('branch');
  if(process.env.RESTORE_CHAPTER==='1'){
    await tap('title');
    await page.reload({waitUntil:'domcontentloaded'});
    await tap('history');
    await page.waitForSelector('[data-s="continue-chapter:0:tide"]',{visible:true});
    await shot('archive');
    await tap('continue-chapter:0:pass');
    await tap('brief-go');
    await page.waitForFunction(()=>__hc.app.s?.dominion?.chapter==='pass');
    assert.equal(await evalJs(()=>__hc.app.s.dominion.house),'anvil');
    assert.equal(await evalJs(()=>__hc.app.s.layout),'classic');
    console.log('Victory closed, reloaded, both choices in the Hall. The hidden abbey reopened with the same house.');
    return;
  }
  await tap('passage:tide');await shot('next');await tap('brief-go');
  await page.waitForFunction(()=>__hc.app.s?.dominion?.chapter==='tide');
  assert.equal(await evalJs(()=>__hc.app.s.layout),'straits');
  assert.equal(await evalJs(()=>__hc.app.s.dominion.house),'anvil');
  console.log('Setup, treaty, envoy, campaign victory and Straits chapter passed.');
}
