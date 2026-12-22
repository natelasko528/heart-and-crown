import assert from 'node:assert/strict';
import { checkPhoneHud } from './hud-check.mjs';

export const waitUntil='load';
export default async function lesson({page,wait,tapSel,shot}){
  const tap=async sel=>{
    await page.waitForSelector(sel,{visible:true,timeout:9000});
    if(sel.startsWith('[data-s='))await page.$eval(sel,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    const hit=await page.$eval(sel,e=>{
      const r=e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    });
    assert(hit,'Tap blocked '+sel);assert(await tapSel(sel,{wait:350}));
  };
  for(const id of ['new','more','pace:short','tut:1','start','brief-go']){
    if(id==='tut:1')await page.$eval('#seed',e=>e.value='1739');
    await tap('[data-s="'+id+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'),{timeout:60000});
  const size=async(width,height)=>{await page.setViewport({...page.viewport(),width,height});await wait(510)};
  await size(844,390);
  await shot('lesson');
  await tap('#mis-head');await tap('#goal-more');await tap('[data-s="mis-close"]');
  await size(390,844);
  // The first lesson is the fight: select your men, then give the order yourself.
  for(const foe of [false,true]){
    await wait(400);
    const at=await page.evaluate(foe=>{
      const {app:{s},project}=__hc,c=s.companies.find(c=>foe?c.tut:!c.owner),map=document.getElementById('c').getBoundingClientRect();
      const [x,y]=project(c.x,c.y);return {x:x+map.left,y:y+map.top,hit:document.elementFromPoint(x+map.left,y+map.top)?.id};
    },foe);
    assert.equal(at.hit,'c',JSON.stringify(at));
    await page.touchscreen.tap(at.x,at.y);
    await page.waitForFunction(n=>window.__hc.app.s.tut===n,{timeout:4500},foe?2:1);
  }
  await size(568,320);
  await tap('#nav-army');
  await shot('recruit');
  assert(await page.evaluate(()=>{
    const top=document.querySelector('#sheet h2').getBoundingClientRect().bottom;
    const bottom=document.querySelector('#nav').getBoundingClientRect().top;
    return [...document.querySelectorAll('#traincards .card')].every(c=>{
      const r=c.getBoundingClientRect();
      return r.top>=top-1&&r.bottom<=bottom+1;
    });
  }),'Training options and their costs must fit above the tabs');
  await checkPhoneHud(page,'Recruitment','#train-militia','.army-info');
  await tap('.army-info');
  await page.waitForSelector('#sheet.scrolled',{timeout:3500});
  await wait(430);await shot('training');
  await checkPhoneHud(page,'Army details','.army-info','#sheet h2 .x');
  await tap('.army-info');
  await page.waitForFunction(()=>document.getElementById('sheet').scrollTop<2,{timeout:3500});
  await tap('#sheet h2 .x');
  await page.waitForSelector('#sheet',{hidden:true,timeout:3500});
  console.log('Tutorial, objectives, Army details, return to training and close passed.');
}
