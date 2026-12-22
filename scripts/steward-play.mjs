// PORT=7812 VIEW=2d node scripts/qa.mjs scripts/steward-play.mjs
import assert from 'node:assert/strict';

export const waitUntil='load';
export default async function exercise({page,wait,state,tapSel,viewMode,shot,ff}) {
  const tap = async sel => {
    await page.waitForSelector(sel,{visible:true, timeout:6000});
    await page.$eval(sel,el => el.scrollIntoView({block:'center',behavior:'instant'}));
    await wait(100);
    assert(await tapSel(sel,{wait:240}),sel);
  };
  const order = name => tap('[data-a="steward:'+name+'"]');
  const realm = () => page.evaluate(()=>window.__hc.app.s.kingdoms[0]);
  // Transforms can return 43.999985 CSS pixels for a 44px box.
  const review = async name => {
    const size = await page.$eval('#steward',e=>[e.clientWidth,e.scrollWidth,Math.min(...[...e.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height))]);
    assert(size[0] >= size[1]-1 && size[2] >= 44-0.001, name+' size '+size.join(','));
    if(name.startsWith('history') || name.startsWith('jobs')){
      const visible = await page.evaluate(()=>{
        const selector=document.querySelector('.sw-res')
          ? '.sw-res button,.sw-charts figure:first-child'
          : '.sw-jobs button:nth-child(-n+2)';
        const sh=document.querySelector('#sheet'), bounds=sh.getBoundingClientRect();
        const bottom=Math.min(bounds.bottom,document.querySelector('#nav').getBoundingClientRect().top);
        const top=sh.querySelector('h2').getBoundingClientRect().bottom;
        return [...document.querySelectorAll(selector)].filter(el=>{
          const r=el.getBoundingClientRect();
          return r.top<top-1||r.bottom>bottom-3||r.width<44-0.001||r.height<44-0.001||
            !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }).map(el=>[el.innerText,el.getBoundingClientRect().toJSON(),top,bottom]);
      });
      assert.deepEqual(visible,[],name+' needs full graph or first job row above the footer');
    }
    await shot(viewMode+'-steward-'+name);
  };
  for(const id of ['new','more','pace:short','tut:0','start','brief-go']){
    if(id==='tut:0') await page.$eval('#seed',el=>el.value='1739');
    await tap('[data-s="'+id+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'),{timeout:60000});
  await tap('#clock');
  assert.equal((await state()).speed,0);
  await ff(21); // collect two stock samples before opening Trends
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
  const graph = await page.$eval('.sw-charts figure',el=>({
    caption:el.querySelector('figcaption').innerText,
    samples:el.querySelector('polyline').points.numberOfItems,
    labels:el.querySelector('.sw-line').innerText,
  }));
  const k=await realm(), change=k.res.timber-k.ledger[0].stock[1];
  assert(graph.samples>=3);
  const rounded=n=>Number(n.toFixed(1));
  assert(graph.caption.includes('Timber '+rounded(k.res.timber)));
  assert(graph.caption.includes('Change +'+rounded(change)));
  assert(graph.caption.includes('+'+rounded(k.rates.net.timber*60)+'/min'));
  assert.match(graph.labels,/Scale/);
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
  for(const [width,height] of [[320,568],[568,320],[844,390]]){
    await page.setViewport({...page.viewport(),width,height});
    await wait(300);
    for(const t of ['jobs','forge','history','plots']){
      await order(t);
      if(t==='history'){
        await order('history-gold');
        assert.equal(await page.$eval('.sw-res [aria-pressed=true]',b=>b.innerText),'Gold');
      }
      await review(t+'-'+width);
    }
  }
  // Start a late-economy fixture with two completed barracks. Queue each
  // company by touch and verify that both timers advance on the same tick.
  await page.setViewport({...page.viewport(),width:390,height:844});
  await wait(350);
  await page.evaluate(()=>{
    const {app,sim}=__hc,s=app.s,k=s.kingdoms[0];
    k.res.food=200;k.res.timber=200;k.pop=8;
    for(let n=0;n<2;n++){
      let placed=false;
      for(let y=0;y<s.h&&!placed;y++)for(let x=0;x<s.w&&!placed;x++){
        if(!sim.canPlace(s,k,'barracks',x,y))placed=!!sim.placeBuilding(s,k,'barracks',x,y,true);
      }
      if(!placed)throw Error('No barracks site');
    }
    k.rates=sim.computeRates(s,k);
    app.ui++;
  });
  await tap('#nav-army');
  await tap('#train-militia');
  await tap('#train-militia');
  const initial=(await realm()).training;
  assert.equal(initial.length,2);
  await ff(2);
  const trained=(await realm()).training;
  assert(trained.every((unit,i)=>unit.t<initial[i].t));
  await tap('#nav-realm');
  await tap('#realm-steward');
  await order('forge');
  const lanes=await page.waitForFunction(()=>[...document.querySelectorAll('#steward h3')].some(h=>h.textContent==='Training · 2 / 2'));
  await lanes.dispose();
  await page.$eval('#steward h3:last-of-type',el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await wait(220);
  await review('parallel');
  console.log('PASS Steward worker priority, smithy, build plan controls, dual training and sample-based trends at phone and landscape sizes.');
}
