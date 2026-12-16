// PORT=6391 VIEW=2d node scripts/qa.mjs scripts/phone-readability.mjs
import assert from 'node:assert/strict';
import { checkPhoneHud } from './hud-check.mjs';

export const waitUntil='load';
export default async function exercise({page,wait,state,tapSel,viewMode,shot}){
  async function tap(sel){
    await page.waitForSelector(sel,{visible:true});
    if(sel.startsWith('[data-s=')) await page.$eval(sel,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert.ok(await tapSel(sel,{wait:280}),sel);
  }
  for(const id of ['new','pace:short','tut:0','start','brief-go']){
    if(id==='tut:0') await page.$eval('#seed',el=>el.value='1739');
    await tap('[data-s="'+id+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'),{timeout:60000});
  await tap('#clock');
  assert.equal((await state()).speed,0);
  for(const [width,height] of [[320,568],[390,844],[844,390],[568,320]]){
    await page.setViewport({...page.viewport(),width,height});
    await wait(400);
    await checkPhoneHud(page,'map','#clock','#nav-build');
    const visible=await page.$$eval('#clock,#speed [data-a="speed:t"]',els=>els.filter(el=>el.clientWidth>0).length);
    assert.equal(visible,1,'Only one Resume at '+width);
    await shot(viewMode+'-map-'+width);
    if(width===320){
      await tap('#speed-picker');
      assert.equal((await state()).speed,0,'Opening speed choices must leave the game paused');
      await tap('#speed.open [data-a="speed:2"]');
      assert.equal((await state()).speed,2);
      await tap('#clock');
    }

    await tap('#nav-build');
    await page.waitForSelector('#card-lumber',{visible:true});
    await shot(viewMode+'-build-'+width);
    if(width===844){
      const playable=await page.evaluate(()=>document.querySelector('#sheet').getBoundingClientRect().top-document.querySelector('#top').getBoundingClientRect().bottom);
      assert.ok(playable>=154,'Landscape map leaves '+playable+'px above Build');
    }
    const issues=await page.evaluate(()=>{
      const errors=[];
      for(const [sel,min] of [['#chips .stock-name',12],['#nav button',14],['#cards .card b',14],['#cards .cost',13]]){
        const els=[...document.querySelectorAll(sel)];
        if(!els.length) errors.push([sel,'missing']);
        for(const el of els){
          if(!el.getBoundingClientRect().width||parseFloat(getComputedStyle(el).fontSize)<min)
            errors.push([sel,el.textContent,'hidden or too small']);
        }
      }
      const nav=document.getElementById('nav').getBoundingClientRect();
      for(const card of document.querySelectorAll('#cards .card')){
        const r=card.getBoundingClientRect();
        if(r.left<innerWidth&&r.right>0&&r.bottom>nav.top+1) errors.push([card.id,'covered by navigation']);
      }
      return errors;
    });
    assert.deepEqual(issues,[],'Build and HUD at '+width+'×'+height);
    await tap('#sheet h2 .x');
  }

  // The horizontal placement bar must allow switching previews before committing.
  await tap('#mis-next');
  for(const site of ['local','frontier']){
    const sel='[data-a="suggest:'+site+'"]';
    await tap(sel);
    await page.waitForSelector(sel+'[aria-pressed="true"]',{visible:true});
    await checkPhoneHud(page,'placement',sel,'#confirm');
  }
  await shot(viewMode+'-preview-568');
  await tap('#confirm');
  assert.ok((await state()).buildings.some(id=>id.startsWith('farm@')),'Farm placed');
}
