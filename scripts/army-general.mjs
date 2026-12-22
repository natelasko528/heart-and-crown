// VIEW=2d or VIEW=3d, VW=390 VH=844 DPR=1 node scripts/qa.mjs scripts/army-general.mjs
import assert from 'node:assert/strict';

export const waitUntil='domcontentloaded';
export default async function army({page,tapSel,ff,shot,evalJs,viewMode,wait}){
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:45000});
    // Fast-forward can resize the Army sheet. Wait for the actual target
    // under the finger after scrolling, including on slow software WebGL.
    await page.waitForFunction(async sel=>{
      const hit=()=>{
        const e=document.querySelector(sel);
        if(!e)return '';
        const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
        if(e.contains(document.elementFromPoint(x,y)))return x+','+y;
        e.scrollIntoView({block:'center',behavior:'instant'});
        return '';
      };
      const pos=hit();
      if(!pos)return false;
      await new Promise(done=>requestAnimationFrame(done));
      return hit()===pos;
    },{timeout:45000},selector);
    assert(await tapSel(selector),selector);
  };
  const mixed=()=>evalJs(()=>document.querySelector('#cmd-info .unit-title b')?.textContent.startsWith('General + '));
  const general=()=>evalJs(()=>__hc.app.s.generals[0]);
  const company=()=>evalJs(()=>__hc.app.s.companies.find(c=>c.owner===0));
  await tap('[data-s="new"]');
  await tap('[data-s="more"]');await tap('[data-s="pace:short"]');
  await tap('#seed');
  await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');
  await page.keyboard.type('1739');
  for(const step of ['tut:0','start','brief-go'])await tap('[data-s="'+step+'"]');
  await page.waitForFunction(()=>window.__hc.app.s&&!window.__hc.view.pending,{timeout:70000});
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  await tap('#clock');await tap('#nav-army');await tap('#train-militia');
  await ff(16);await wait(550);
  await tap('#selall-sheet');await page.waitForSelector('#army-leader');await shot('army-sheet');
  assert.equal(await page.$eval('#army-leader',e=>e.getAttribute('aria-pressed')),'true');
  await tap('#army-leader');assert.equal(await mixed(),false);
  await tap('#selall-sheet');await tap('#sheet .x');
  assert(await mixed());
  // The phone rail hides "In view" in portrait. Also run a tablet
  // viewport to cover this narrower selection without altering the HUD.
  if(await page.evaluate(()=>innerWidth>=600)){
    await tap('#cmd-x');await tap('#selall');assert(await mixed());
  }
  await tap('#cmd-x');await tap('#armyall');
  assert(await mixed());await shot('army-field');
  await tap('#cmd-amove');
  const point=await page.evaluate(()=>{
    const {app:{s},project}=__hc;
    const g=s.generals[0],r=document.getElementById('c').getBoundingClientRect();
    for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){
      const [u,v]=project(x+.5,y+.5),a=u+r.left,b=v+r.top;
      if(Math.hypot(x+.5-g.x,y+.5-g.y)<1.5||s.terrain[y*s.w+x]>1||!s.explored[y*s.w+x]||s.bAt[y*s.w+x])continue;
      if(a>12&&b>200&&a<innerWidth-12&&b<innerHeight-220&&document.elementFromPoint(a,b)?.id==='c')return [a,b];
    }
  });
  assert(point,'visible grass tile');
  await page.touchscreen.tap(...point);await wait(400);
  assert.equal((await company()).order.kind,'amove');
  assert.equal((await general()).field.kind,'attack');
  await tap('#cmd-stop');assert.equal((await general()).field,undefined);
  assert.equal((await company()).order.kind,'hold');
  await tap('#cmd-x');
  await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');
  await wait(250);assert(await mixed());
  await tap('#cmd-recall');
  assert.equal((await general()).order,'recall');
  assert.equal((await company()).order.kind,'recall');
  await tap('#cmd-info');await tap('#cmd-leader');await tap('#cmd-stop');
  assert.equal((await general()).order,'recall');
  assert.equal((await company()).order.kind,'hold');
  console.log('Army sheet, general toggle, field selection, advance, stop, keyboard, recall and company-only orders passed',viewMode);
}
