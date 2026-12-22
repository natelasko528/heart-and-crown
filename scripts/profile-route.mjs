// Run after building. VIEW=2d or 3d DPR=2 VW=390 VH=844 OUT=/tmp/route node scripts/qa.mjs scripts/profile-route.mjs
// A short, matched camera-path smoke test. Browser callbacks are not a device benchmark.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { press } from './box-play.mjs';
export const waitUntil='load';
export default async function profileRoute({page,viewMode,wait,shot}) {
  for(const step of ['new','more','pace:short','tut:0','start','brief-go']){
    if(step==='tut:0')await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}))});
    await press(page,'[data-s="'+step+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'),{timeout:75000});
  await press(page,'#clock');
  assert.equal(await page.evaluate(()=>__hc.app.speed),0);
  const results=[];
  for(const preset of ['battery','balanced','quality']){
    for(const id of ['nav-menu','menu-settings'])await press(page,'#'+id);
    await page.select('#set-rendering',preset);
    await page.select('#set-diagnostics','on');
    await press(page,'[data-s="set-close"]');
    if(await page.$('#sheet .x'))await press(page,'#sheet .x');
    await wait(800);
    const result=await page.evaluate(async()=>{
      const {app,center}=__hc, k=app.s.kingdoms[0];
      const depth=document.getElementById('app').classList.contains('depth');
      const canvas=document.querySelector(depth?'#valley':'#c');
      const step=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      // Hold speed, scene and zoom fixed and repeat precisely the same 36 camera stops.
      app.cam.z=1.06;
      center(k.hx,k.hy,.46);
      for(let i=0;i<6;i++)await step();
      const samples=[],path=[];
      let prev=await step();
      for(let i=0;i<36;i++){
        const angle=2*Math.PI*(i+1)/36;
        const dx=1.8*Math.sin(angle),dy=1.2*(1-Math.cos(angle));
        center(k.hx+dx,k.hy+dy,.46);
        path.push([app.cam.x,app.cam.y].map(v=>Math.round(v*1000)));
        const time=await step();samples.push(Math.round((time-prev)*10)/10);prev=time;
      }
      const sorted=samples.slice().sort((a,b)=>a-b);
      return {preset:app.settings.rendering,mode:depth?'3d':'2d',seed:app.s.seed,tick:app.s.tick,
        viewport:[innerWidth,innerHeight,devicePixelRatio],surface:[canvas.width,canvas.height],
        readout:document.getElementById('frame-meter')?.innerText,
        p50:sorted[17],p95:sorted[34],max:sorted[35],samples,path};
    });
    assert.equal(result.preset,preset);
    assert.equal(result.mode,viewMode);
    assert.equal(result.seed,1739);
    assert.match(result.readout,/FPS.*p95/);
    assert(result.surface.every(n=>n>0));
    assert(result.samples.every(n=>Number.isFinite(n)&&n>=0));
    assert(new Set(result.path.map(String)).size>=12,'Camera did not travel');
    if(results.length){
      assert.equal(result.tick,results[0].tick);
      assert.deepEqual(result.path,results[0].path);
    }
    results.push(result);
    console.log('Camera route',result.mode,preset,result.surface,'p95 ms',result.p95);
    await shot(viewMode+'-'+preset);
  }
  writeFileSync(join(process.env.OUT||'/tmp/qa/out',viewMode+'-route.json'),JSON.stringify(results,null,2));
  console.log('PASS identical camera positions, seed, tick, all three preset selections and frame meter');
}
