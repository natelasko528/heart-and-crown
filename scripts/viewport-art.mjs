// A single live match crosses the same layout breakpoints as a phone rotation,
// a tablet in split view, and a browser window resized on a large monitor.
import assert from 'node:assert/strict';
import {checkPhoneHud} from './hud-check.mjs';
export const waitUntil='load';
export default async function exercise({page,tapSel,shot,wait,viewMode}){
  async function tap(sel){
    await page.waitForSelector(sel,{visible:true});
    await page.$eval(sel,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert.ok(await tapSel(sel),sel);
  }
  for(const id of ['new','more','pace:short','tut:0','start','brief-go'])await tap('[data-s="'+id+'"]');
  await page.waitForSelector('#chip-food',{visible:true});
  await tap('#clock');
  const results=[];
  const media=async (sel)=>{
    await page.evaluate(async sel=>{
      await Promise.all([...document.querySelectorAll(sel)].map(img=>img.decode().catch(()=>{})));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    },sel);
    return await page.evaluate(sel=>{
      const issues=[],sizes={};
      for(const image of document.querySelectorAll(sel)){
        const r=image.getBoundingClientRect(),btn=image.closest('button'),b=btn?.getBoundingClientRect();
        if(!b||!r.height||!r.width||getComputedStyle(image).visibility==='hidden')continue;
        const name=btn.id||image.getAttribute('src');
        if(!image.naturalWidth || Math.abs(r.width-r.height)>1 ||
           r.top < b.top-1 || r.left < b.left-1 || r.bottom>b.bottom+1 || r.right>b.right+1)
          issues.push([name,r.toJSON(),b.toJSON()]);
        if(image.matches('.stock-art,#nav img')){
          if(Math.min(b.height,b.width)<43.99||b.left<-.5||b.right>innerWidth+.5||
            !btn.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))issues.push([name,'inaccessible']);
        }
        sizes[name]=Math.round(r.width);
      }
      return {issues,sizes};
    },sel);
  };
  for(const [width,height] of [[320,568],[390,844],[568,320],[844,390],[600,820],[768,1024],[1024,768],[1280,830],[1920,1080]]){
    await page.setViewport({...page.viewport(),width,height});
    await wait(290);
    const hud=await media('#chips img,#nav img,#home img');
    if(process.env.ART_PROOFS)await shot('map-'+width);
    assert.deepEqual(hud.issues,[],'Map controls at '+width+'×'+height);
    assert.ok(hud.sizes['nav-build']>20&&hud.sizes['chip-food']>=19,'Visible art at '+width);
    await checkPhoneHud(page,'map','#chip-food','#nav-menu');
    if(viewMode==='3d'&&width>=600){
      const covered=await page.evaluate(()=>{
        const orbit=document.getElementById('orbit');
        if(!orbit.getBoundingClientRect().width)return ['missing camera'];
        return [...document.querySelectorAll('#orbit button,#speed button,#mis .mhead')].flatMap(button=>{
          const r=button.getBoundingClientRect();
          if(!r.width||!r.height)return [];
          const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          return button.contains(hit)?[]:[button.id||button.textContent];
        });
      });
      assert.deepEqual(covered,[],'Camera, time and goals at '+width+'×'+height);
    }
    await tap('#nav-build');
    await page.waitForSelector('#cards img.sp',{visible:true});
    await wait(270);
    const cards=await media('#cards img.sp');
    if(process.env.ART_PROOFS)await shot('build-'+width);
    assert.deepEqual(cards.issues,[],'Build artwork at '+width);
    if (width===844) {
      const checkPage=async expected=>{
        await page.waitForFunction(expected=>document.getElementById('shelf-page')?.textContent===expected,{timeout:5000},expected);
        await wait(440);
        const onScreen=await page.$eval('#cards',shelf=>{
          const {left,right}=shelf.getBoundingClientRect();
          return [...shelf.children].flatMap(card=>{
            const b=card.getBoundingClientRect();
            return b.left>=right-1||b.right<=left+1?[]:[b.left>=left-1&&b.right<=right+1];
          });
        });
        assert.deepEqual(onScreen,Array(7).fill(true),'Seven complete landscape cards on '+expected);
      };
      await checkPage('1 / 3');
      for (const [direction,n] of [[1,2],[1,3],[-1,2],[-1,1]]) {
        await tap('[data-a="shelf:'+direction+'"]');
        await checkPage(n+' / 3');
      }
    }
    const result=[width,hud.sizes['chip-food'],hud.sizes['nav-build'],Math.max(0,...Object.values(cards.sizes))];
    results.push(result);console.log('Viewport, food, Build and largest building (CSS px)',result);
    await tap('#sheet h2 .x');await wait(230);
  }
  for(const i of [1,2,3])assert.ok(results.at(-1)[i]>results[0][i],'Artwork grows within its available space');
}
