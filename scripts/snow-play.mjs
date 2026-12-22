// Play a paused solo match, set snow through Settings, then advance normal
// simulation ticks for a short march in either renderer.
import assert from 'node:assert/strict';
export const waitUntil='domcontentloaded';
export default async function snowPlay({page,tapSel,ff,wait,shot,viewMode}){
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:65000});
    await page.$eval(selector,e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    assert(await tapSel(selector),selector);
  };
  await tap('[data-s="new"]');
  await tap('[data-s="more"]');await tap('[data-s="pace:short"]');
  await tap('#seed');await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');
  await page.keyboard.type('1739');
  for(const a of ['tut:0','start','brief-go'])await tap('[data-s="'+a+'"]');
  await page.waitForFunction(()=>window.__hc.app.s&&!window.__hc.view.pending,{timeout:75000});
  assert.equal(await page.evaluate(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  await tap('#clock');
  await tap('#nav-army');await tap('#train-militia');await ff(16);await wait(550);await tap('#sheet .x');
  await tap('#nav-menu');await tap('#menu-settings');
  await page.select('#set-weather','snow');
  assert.equal(await page.evaluate(()=>__hc.app.s.snowMode),'snow');
  await tap('[data-s="set-close"]');
  if(await page.$('#sheet .x'))await tap('#sheet .x');
  await wait(1400);
  await shot('winter');
  await tap('#armyall');
  await page.waitForFunction(()=>document.querySelector('#cmd-info')?.textContent.includes('General + 1')&&
    document.querySelector('#cmd-info')?.textContent.includes('% pace'));
  await shot('winter-orders');
  await tap('#cmd-x');
  const info=await page.evaluate(()=>{
    const {app,sim,center}=__hc,{s}=app;
    const c=s.companies.find(v=>v.owner===0);
    const k=s.kingdoms[0],x=Math.floor(c.x),y=Math.floor(c.y);
    const targets=[];
    for(let i=0;i<s.w*s.h;i++){
      const u=i%s.w,v=Math.floor(i/s.w);
      if(s.terrain[i]>1||s.bAt[i]||!s.explored[i])continue;
      const dist=Math.hypot(x-u,y-v);
      if(dist<3||dist>4.8)continue;
      const path=sim.findPath(s,0,x,y,u,v);
      if(path.length&&path.length<6)targets.push({u,v,weight:path.filter(j=>s.terrain[j]<2&&!s.bAt[j]).length+.3*Math.abs(x-u)});
    }
    const t=targets.sort((a,b)=>b.weight-a.weight)[0];
    sim.orderCompany(s,c,{kind:'move',tx:t.u,ty:t.v,k:-1});
    app.cam.z=app.settings.three?1.55:1.4;center((x+t.u)/2,(y+t.v)/2,.44);
    return {x:c.x,y:c.y,u:t.u,v:t.v,pace:sim.marchFactor(s,c)};
  });
  assert(info.pace<1);
  console.log('March',info);
  for(let i=0;i<10;i++){
    await ff(.4);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  }
  await wait(600);await shot('tracks');
  const result=await page.evaluate(()=>{const c=__hc.app.s.companies.find(v=>v.owner===0);return [c.x,c.y]});
  assert(Math.hypot(info.x-result[0],info.y-result[1])>1);
  console.log('Settings, snow and marching passed',viewMode,result);
}
