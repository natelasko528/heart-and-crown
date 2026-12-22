// Run against the built client at phone width. BASELINE=1 with DIST pointing
// at the previous build measures the same keep and army for comparison.
import assert from 'node:assert/strict';
import { checkPhoneHud } from './hud-check.mjs';

export const waitUntil='load';
export default async function pocket({page,wait,tapSel,ff,shot,viewMode}){
  const baseline=!!process.env.BASELINE;
  const sizes=[[390,844],[320,568],[568,320],[844,390],[1024,768],[1280,830]];
  const visible=selector=>page.waitForSelector(selector,{visible:true,timeout:10000});
  const tap=async selector=>{
    await visible(selector);
    if(selector.startsWith('[data-s='))await page.$eval(selector,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert.ok(await tapSel(selector,{wait:330}),selector);
  };
  async function resize(width,height){
    await page.setViewport({...page.viewport(),width,height});
    await wait(460);
  }
  const measure=async(phase)=>{
    const stats=await page.evaluate(()=>{
      const top=Math.ceil(document.getElementById('top').getBoundingClientRect().bottom);
      const bottom=Math.floor(document.getElementById('bottom').getBoundingClientRect().top);
      return innerWidth>=900 ? {width:innerWidth,sidePanel:true} : {width:innerWidth,top,bottom,band:bottom-top};
    });
    console.log(phase,JSON.stringify(stats));
    await shot(phase+'-'+stats.width);
  };
  for(const step of ['new','more','pace:short','tut:0','start','brief-go']){
    if(step==='tut:0')await page.$eval('#seed',el=>el.value='1739');
    await tap('[data-s="'+step+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'),{timeout:65000});
  assert.equal(await page.evaluate(()=>document.getElementById('app').classList.contains('depth')),viewMode==='3d');
  await tap('#clock');
  for(const [w,h] of sizes){
    await resize(w,h);
    await measure('map');
    if(baseline)continue;
    if(w>=900){
      assert.equal(await page.$eval('#pocket-general',e=>e.offsetWidth),0);
      continue;
    }
    await checkPhoneHud(page,'find general','#pocket-general','#nav-army');
    await page.evaluate(()=>__hc.center(__hc.app.s.w-1,__hc.app.s.h-1));
    await wait(120);
    await tap('#pocket-general');
    await visible('#field-focus');
    await checkPhoneHud(page,'lead','#field-focus','#field-clock','.pocket-tabs');
    const centered=await page.evaluate(()=>{
      const h=__hc.app.s.generals[0], [x,y]=__hc.project(h.x,h.y);
      const r=document.querySelector('#c').getBoundingClientRect();
      return document.elementFromPoint(x+r.left,y+r.top)?.id;
    });
    assert.equal(centered,'c','General must be in the open field at '+w);
    assert.equal(await page.$eval('#nav',e=>e.offsetHeight),0);
    await measure('leader');
    await tap('.pocket-tabs');await visible('#nav-army');
    await checkPhoneHud(page,'tabs','#field-close','#nav-army');
    await tap('.pocket-tabs');
    await tap('#field-explore');
    await visible('#field-explore[aria-pressed="true"]');
    await tap('#field-hold');
    await tap('#field-close');await visible('#nav-army');
  }
  // Give the same general a new destination after the march has begun.
  // The game clock is paused so a slow software renderer cannot change
  // the destination before we inspect it.
  if(!baseline){
    await resize(390,844);
    await tap('#pocket-general');
    await tap('#field-explore');
    const read=()=>page.evaluate(()=>__hc.app.s.generals[0]);
    const before=await read();
    await ff(1);await wait(280);
    const moving=await read();
    assert.ok(Math.hypot(moving.x-before.x,moving.y-before.y)>.01);
    const point=await page.evaluate(()=>{
      const {app:{s},project}=__hc, h=s.generals[0], rect=document.getElementById('c').getBoundingClientRect();
      for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){
        const i=y*s.w+x;
        if(!s.explored[i]||s.bAt[i]||s.terrain[i]>1||Math.hypot(x-h.x,y-h.y)<3)continue;
        const [px,py]=project(x+.5,y+.5),a=rect.left+px,b=rect.top+py;
        if(a>32&&a<innerWidth-32&&b>240&&b<innerHeight-240&&document.elementFromPoint(a,b)?.id==='c')return [a,b];
      }
    });
    assert(point,'explored destination in view');
    await page.touchscreen.tap(...point);
    await page.waitForFunction(()=>__hc.app.s.generals[0].field?.kind==='move',{timeout:5000});
    const redirected=await read();
    assert.notDeepEqual([redirected.field.x,redirected.field.y],[moving.field.x,moving.field.y]);
    await tap('#field-hold');
    assert.equal((await read()).field,undefined);
    await tap('#field-close');
    console.log('Off-screen selection, march, touch redirection and hold passed');
  }
  await resize(390,844);
  await tap('#nav-army');await tap('#train-militia');await ff(16);await wait(650);
  await tap('#sheet h2 .x');
  for(const [w,h] of sizes){
    await resize(w,h);
    await visible('#armyall');
    await checkPhoneHud(page,'recruited','#armyall');
    if(w<900)assert.ok(await page.evaluate(()=>{
      const toast=document.querySelector('#toasts'), map=document.querySelector('#minimap');
      return map.hidden || toast.getBoundingClientRect().right<=map.getBoundingClientRect().left;
    }),'Room for notifications beside the minimap at '+w);
    await measure('muster');
    await tap('#armyall');
    await visible('#cmd-x');
    assert.ok(await page.$eval('#cmd-info b',t=>t.textContent.includes('General +')));
    await measure('army');
    if(!baseline && w<900){
      await checkPhoneHud(page,'mixed','#cmd-x','.pocket-tabs','#cmd-pause');
      assert.equal(await page.$eval('#nav',e=>e.offsetHeight),0);
      await tap('.pocket-tabs');
      await visible('#nav-learn');
      await tap('.pocket-tabs');await tap('#cmd-more');await tap('#cmd-more');
    }else await visible('#nav-army');
    await tap('#cmd-x');await visible('#nav-army');
  }
}
