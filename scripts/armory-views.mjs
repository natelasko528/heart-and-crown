// Run from scripts/qa.mjs with HERO_GL=1 and VIEW=2d or VIEW=3d.
// Rotate through the campaign and field breakpoints without resetting the match.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function review({page,viewMode,evalJs,tapSel,shot}){
  const desktop=process.env.INPUT==='mouse';
  const sizes=desktop?[[1280,830],[1920,1080]]:
    [[320,568],[568,320],[390,844],[844,390],[600,820],[768,1024],[1024,768]];
  const frame=()=>evalJs(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:45000});
    await page.$eval(selector,el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    assert(await tapSel(selector),selector);
  };
  const checks=async phase=>{
    for(const [width,height] of sizes){
      await page.setViewport({...page.viewport(),width,height,deviceScaleFactor:width===390?2:1});
      await frame();
      const problems=await evalJs(phase=>{
        const problems=[];
        const sel=phase==='armory'?'#armory button':'#arm-open,#hero-head button,#hero-tools button,#hero-finesse button';
        const buttons=Array.from(document.querySelectorAll(sel));
        if(buttons.length<9)problems.push('missing controls');
        for(const button of buttons){
          button.scrollIntoView({block:'nearest',behavior:'instant'});
          const b=button.getBoundingClientRect();
          const x=b.left+b.width/2,y=b.top+b.height/2;
          if(b.width<43.95||b.height<43.95||b.left<-.1||b.right>innerWidth+.1||
              !button.contains(document.elementFromPoint(x,y)))problems.push(button.dataset.hero);
        }
        if(phase==='field'){
          const a=document.getElementById('arm-open').getBoundingClientRect();
          const f=document.getElementById('hero-finesse').getBoundingClientRect();
          if(a.right>f.left&&a.top<f.bottom&&a.bottom>f.top)problems.push('armory overlaps lock');
          const active=document.querySelector('#arm-open i'),icon=document.querySelector('[data-hero="strike"] i');
          if(getComputedStyle(active).backgroundPosition!==getComputedStyle(icon).backgroundPosition)problems.push('wrong medallion');
        }
        return problems;
      },phase);
      console.log(viewMode,phase,width,height,problems);
      if(problems.length||[390,568,844,768,1280].includes(width))await shot(viewMode+'-'+phase+'-'+width);
      assert.deepEqual(problems,[]);
    }
  };
  for(const key of ['new','tut:0','start','brief-go'])await tap('[data-s="'+key+'"]');
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&document.querySelector('#clock'),{timeout:60000});
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  await tap('#clock');
  await shot(viewMode+'-map');
  for(const id of ['nav-army','general-open','arm-open'])await tap('#'+id);
  for(const op of ['inspect','equip'])await tap('[data-hero="'+op+':crossbow"]');
  await checks('armory');
  await tap('[data-hero="close-kit"]');
  await tap('#hero-enter');
  await page.waitForSelector('#hero-layer.field',{visible:true,timeout:60000});
  await checks('field');
  await page.keyboard.down('Space');
  await page.waitForFunction(()=>document.querySelector('#hero-strike')?.textContent==='Release');
  await shot(viewMode+'-loaded');
  await page.keyboard.up('Space');
  await tap('#hero-map');
  await page.waitForFunction(()=>!__hc.view.pending);
  await frame();
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  console.log('Verified first-person return to',viewMode);
}
