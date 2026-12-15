// A staged encounter in the built game. The two armies and initial clock
// are fixed, then all movement, timing and damage use the regular simulation.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import { checkPhoneHud } from './hud-check.mjs';

export const waitUntil='load';
export default async function animation({page,viewMode,wait,shot,tapSel,ff,VW,VH}) {
  const tap=async sel=>{
    await page.waitForSelector(sel,{visible:true});
    assert.ok(await tapSel(sel,{wait:250}),sel);
  };
  if(viewMode==='3d')await page.waitForFunction(()=>!!window.__hc?.view.world,{timeout:60000});
  await tap('[data-s="new"]');
  await tap('[data-s="tut:0"]');
  await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}));});
  for(const id of ['start','brief-go'])await tap('[data-s="'+id+'"]');
  await page.waitForFunction(()=>!!window.__hc?.app.s);
  await page.evaluate(()=>{
    const {app}=window.__hc,s=app.s,k=s.kingdoms[0];
    app.speed=0;
    s.time=7;
    s.companies.push({id:s.nextId++,type:'militia',owner:0,x:k.hx+.5,y:k.hy+1.5,hp:110,maxHp:110,
      order:{kind:'hold',tx:k.hx,ty:k.hy+1,k:-1},fight:0,path:[],repath:0});
    app.ui++;
  });
  await tap('#armyall');
  await tap('#cmd-more');
  await tap('#cmd-brace');
  await ff(2);
  await page.waitForFunction(()=>document.getElementById('cmd-info')?.textContent.includes('braced'));
  await page.evaluate(()=>{
    const {app,sim,center}=window.__hc,s=app.s;
    const mine=s.companies.find(c=>!c.owner), foe=sim.spawnTutorialBandit(s);
    foe.hp=foe.maxHp=140;foe.tut=false;foe.x=mine.x+.98;foe.y=mine.y+.1;
    foe.order={kind:'hold',tx:Math.floor(foe.x),ty:Math.floor(foe.y),k:-1};
    app.cam.z=2.15; center(mine.x,mine.y-.4,.42);app.ui++;
  });
  await ff(1.8);
  // Advancing the simulation directly can leave the last unpaused image in
  // the compositor. Wait for a real draw and presentation even on a busy GPU.
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  await wait(1000);
  await checkPhoneHud(page,'Paused battle','#cmd-info','#cmd-pause','#cmd-more');
  const snap=async()=>{
    const image=await page.screenshot({clip:{x:8,y:Math.round(VH*.27),width:VW-16,height:Math.round(VH*.28)}});
    return createHash('sha256').update(image).digest('hex');
  };
  const clock=()=>page.evaluate(()=>window.__hc.app.s.time);
  const paused=await clock(), first=await snap();
  await shot('braced');
  await wait(550);
  assert.equal(await clock(),paused);
  assert.equal(await snap(),first,'paused battlefield kept animating');
  await tap('#cmd-pause');
  await page.waitForFunction(t=>window.__hc.app.s.time>t+.8,{},paused);
  assert.notEqual(await snap(),first,'battlefield never advanced');
  assert.ok(await page.evaluate(()=>window.__hc.sim.battleEvents(window.__hc.app.s).length>0));
  await tap('#cmd-pause');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await wait(450);
  const start=await clock();
  await shot('reduced');
  await tap('#cmd-pause');
  await page.waitForFunction(t=>window.__hc.app.s.time>t+.8,{},start);
  assert.equal(await page.evaluate(()=>document.getElementById('app').getAnimations({subtree:true}).length),0);
  await checkPhoneHud(page,'Reduced motion','#cmd-pause','#cmd-more');
  console.log(viewMode,'stable pause, live damage, resume and reduced motion passed');
}
