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
  for(const id of ['new','more','pace:short','tut:0','start','brief-go']){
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
    assert.equal(await page.$$eval('#chips .stock-name',labels=>labels.filter(e=>e.offsetWidth).length),7,'Resource names on the idle map');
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
    for(const [type,end] of [['monastery','cathedral'],['barracks','tower'],['market','infirmary'],['quarry','granary'],['cottage','lumber']]){
      const sel='build-sections button[data-first='+type+']';
      await tap(sel);
      if([390,844,568].includes(width)&&['monastery','barracks'].includes(type))await shot(viewMode+'-'+type+'-'+width);
      assert.equal(await page.$eval(sel,b=>b.getAttribute('aria-current')),'true','active '+sel+' '+width);
      if(width>=600){
        const members=await page.$$eval('#cards .in-section',cards=>cards.map(c=>c.id));
        assert.equal(members.length,3);
        assert.equal(members[0],'card-'+type);
        assert.equal(members[2],'card-'+end);
        const band=await page.$eval('#build-bands .current',el=>el.textContent);
        assert.equal(band,await page.$eval(sel,el=>el.textContent),'Visible buildings match the selected section');
      }
      for(const id of [type,end]){
        assert.ok(await page.$eval('#card-'+id,c=>{
          const r=c.getBoundingClientRect(), tray=document.getElementById('cards').getBoundingClientRect();
          return r.left>=tray.left-1&&r.right<=tray.right+1;
        }),id+' fully visible '+width);
      }
    }
    if(width===844||width===568){
      const playable=await page.evaluate(()=>document.querySelector('#sheet').getBoundingClientRect().top-document.querySelector('#top').getBoundingClientRect().bottom);
      assert.ok(playable>=(width===844?154:160),'Landscape map leaves '+playable+'px above Build');
    }
    if(width===568){
      await tap('#build-tabs');
      await checkPhoneHud(page,'navigation from Build','#nav-army','#build-tabs');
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
    // Held sideways the bar docks beside the map: the land left of it is open to the bottom edge.
    const land=await page.evaluate(()=>{const bar=document.getElementById('bottom').getBoundingClientRect(),top=document.getElementById('chips').getBoundingClientRect().bottom;return {width:bar.left>=300?bar.left:innerWidth,height:bar.left>=300?innerHeight-top:bar.top-top}});
    assert(land.height>=120&&land.width>=300,'Placement should leave visible land on both sides of the plot, got '+JSON.stringify(land));
  }
  await shot(viewMode+'-preview-568');
  await tap('#confirm');
  assert.ok((await state()).buildings.some(id=>id.startsWith('farm@')),'Farm placed');
}
