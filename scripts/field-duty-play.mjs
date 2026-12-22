// Stage five companies. Issue all commands through the live controls.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function duty({page,evalJs,shot,tapSel,ff,wait}){
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:45000});
    await page.$eval(selector,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    await evalJs(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
    const [w,h,hit]=await page.evaluate(selector=>{ // one round trip: the clock may be rebuilt between a lookup and a read
      const e=document.querySelector(selector),r=e.getBoundingClientRect();
      return [r.width,r.height,e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
    },selector);
    assert(hit && w>=43.99 && h>=43.99,selector+' blocked or small '+[w,h,hit]);
    assert(await tapSel(selector));
  };
  for(const key of ['new','tut:0'])await tap('[data-s="'+key+'"]');
  await page.$eval('#seed',e=>{e.value='1739';e.dispatchEvent(new Event('input',{bubbles:true}))});
  for(const key of ['start','brief-go'])await tap('[data-s="'+key+'"]');
  await tap('#clock');
  await evalJs(()=>{
    const {app,sim}=__hc,s=app.s,k=s.kingdoms[0];
    s.companies=[];s.camps=[];s.explored.fill(1);s.terrain.fill(0);
    for(const realm of s.kingdoms)realm.ai.next=1e9;
    sim.placeBuilding(s,k,'tower',14,14,true);
    for(const type of ['militia','siege']){
      const c=sim.spawnCompany(s,k,type);
      c.x=12.5;c.y=14.5;c.fatigue=65;c.xp=100;
      c.order={kind:'hold',tx:12,ty:14,k:-1};
      if(type==='siege')c.ammo=0;
    }
    s.time=4;s.tick=20;app.ui++;
  });
  const action=a=>tap('[data-a="'+a+'"]');
  await tap('#nav-army');await tap('#selall-sheet');
  await action('encamp');
  assert(await evalJs(()=>__hc.app.s.companies.every(c=>c.camped)));
  await ff(9);await wait(420);
  assert(await evalJs(()=>__hc.app.s.companies.every(c=>!c.fatigue)));
  await action('rearm');
  assert(await evalJs(()=>__hc.app.s.companies[1].order.kind==='move'));
  await action('station');
  await ff(6);await wait(420);
  assert(await evalJs(()=>__hc.app.s.buildings.some(b=>b.garrison)));
  await page.$eval('.field-duty',e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  await shot('garrison');
  await tap('[data-a^="sortie:"]');
  assert(await evalJs(()=>__hc.app.s.companies.length===2&&!__hc.app.s.buildings.some(b=>b.garrison)));
  console.log('Field orders passed rest, resupply, tower approach and exit by touch.');
}
