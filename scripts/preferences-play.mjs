import {press} from './box-play.mjs';
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function run({page,wait,shot,ff}){
  for(const step of ['new','more','pace:short','tut:0','start','brief-go']){
    if(step==='tut:0')await page.$eval('#seed',el=>el.value='1739');
    await press(page,'[data-s="'+step+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'));
  for(const id of ['clock','nav-army','train-militia'])await press(page,'#'+id);
  await ff(16);await wait(550);await press(page,'#sheet .x');
  for(const id of ['nav-menu','menu-settings'])await press(page,'#'+id);
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k==='hc_settings'){
        Storage.prototype.setItem=original;
        throw new DOMException('Full','QuotaExceededError');
      }
      return original.call(this,k,v);
    };
  });
  await page.select('#set-rendering','quality');
  assert(await page.$eval('#settings-unsaved',e=>!e.hidden));
  const options={rendering:'battery',hud:'largest',palette:'accessible',diagnostics:'on',weatherMix:'mute',spatial:'center',turnSpeed:'fast',panSpeed:'slow',zoomSpeed:'slow',boxDelay:650};
  for(const [k,v] of Object.entries(options)){
    const key=k==='boxDelay'?'box-delay':k,sel='#set-'+key;
    await page.select(sel,String(v));
    const result=await page.$eval(sel,(el,key)=>{
      const r=el.getBoundingClientRect();
      return {fits:r.width>=44&&r.height>=44&&r.left>=0&&r.right<=innerWidth+1,current:__hc.app.settings[key],saved:JSON.parse(localStorage.hc_settings)[key]};
    },k);
    assert.deepEqual(result,{fits:true,current:v,saved:v},k);
  }
  assert(await page.$eval('#settings-unsaved',e=>e.hidden));
  console.log('Storage write failure was shown and cleared on a successful retry.');
  await page.$eval('#set-hud',el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await wait(400);await shot('preferences');
  await press(page,'[data-s="set-close"]');
  if(await page.$('#sheet .x'))await press(page,'#sheet .x');
  await page.waitForFunction(()=>document.getElementById('frame-meter')?.innerText.includes('FPS'));
  const check=async()=>{
    await wait(450);
    const errors=await page.evaluate(()=>[...document.querySelectorAll('#nav button,#cmd button')].filter(b=>{
      const r=b.getBoundingClientRect();
      return r.height>0&&r.width>0&&getComputedStyle(b).visibility!=='hidden'&&(r.left< -1||r.right>innerWidth+1||r.bottom>innerHeight+1||r.width<43.9||r.height<43.9);
    }).map(b=>[b.id,b.innerText,b.getBoundingClientRect().toJSON()]));
    assert.deepEqual(errors,[]);
  };
  await check();await shot('commands');
  await press(page,'#armyall');await check();await shot('group');
  await page.reload({waitUntil:'load'});
  await page.waitForFunction(()=>!!window.__hc?.app.settings);
  const read=await page.evaluate(()=>__hc.app.settings);
  for(const [k,v] of Object.entries(options))assert.equal(read[k],v,k+' after reload');
  console.log('PASS presentation settings, saved camera, independent weather mix, live frame display and enlarged controls');
}
