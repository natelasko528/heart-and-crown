// PORT=7812 VIEW=2d node scripts/qa.mjs scripts/steward-play.mjs
import assert from 'node:assert/strict';

export const waitUntil='load';
export default async function exercise({page,wait,state,tapSel,viewMode,shot}) {
  const tap = async sel => {
    await page.waitForSelector(sel,{visible:true, timeout:6000});
    await page.$eval(sel,el => el.scrollIntoView({block:'center',behavior:'instant'}));
    await wait(100);
    assert(await tapSel(sel,{wait:240}),sel);
  };
  const order = name => tap('[data-a="steward:'+name+'"]');
  const realm = () => page.evaluate(()=>window.__hc.app.s.kingdoms[0]);
  const review = async name => {
    const size = await page.$eval('#steward',e=>[e.clientWidth,e.scrollWidth,Math.min(...[...e.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height))]);
    assert(size[0] >= size[1]-1 && size[2] >= 44, name+' size '+size.join(','));
    await shot(viewMode+'-steward-'+name);
  };
  for(const id of ['new','pace:short','tut:0','start','brief-go']){
    if(id==='tut:0') await page.$eval('#seed',el=>el.value='1739');
    await tap('[data-s="'+id+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'),{timeout:60000});
  await tap('#clock');
  assert.equal((await state()).speed,0);
  await tap('#nav-realm');
  await tap('#realm-steward');
  await order('job-food');
  assert.equal((await realm()).priority,'food');
  await review('workers');
  await order('forge');
  await order('batch-1');
  assert.equal((await realm()).smithy.remaining,1);
  await review('forge');
  await order('batch-0');
  assert.equal((await realm()).smithy.remaining,0);
  await order('history');
  await order('history-timber');
  assert.equal(await page.$$eval('#steward svg',a=>a.length),3);
  await review('history');
  await order('plots');
  await tap('#steward [data-a="tab:build"]');
  await tap('#card-farm');
  await tap('#suggest');
  await tap('#pinfo');
  const stock = (await realm()).res;
  await tap('#steward-queue');
  assert.deepEqual((await realm()).res,stock);
  assert.equal((await realm()).worksPlan.sites[0].type,'farm');
  await order('start');
  assert.equal((await realm()).worksPlan.running,true);
  await review('queue');
  await order('pause');
  assert.equal((await realm()).worksPlan.running,false);
  await tap('#steward [data-a^="steward:cancel-"]');
  assert.equal((await realm()).worksPlan.sites.length,0);
  for(const [width,height] of [[320,568],[844,390]]){
    await page.setViewport({...page.viewport(),width,height});
    await wait(300);
    for(const t of ['jobs','forge','history','plots']){
      await order(t);
      await review(t+'-'+width);
    }
  }
}
