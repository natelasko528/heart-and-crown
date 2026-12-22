// VIEW=2d DPR=1 VW=320 VH=568 node scripts/qa.mjs scripts/solo-selection-play.mjs
import assert from 'node:assert/strict';
import {press,orders} from './box-play.mjs';
export const waitUntil='load';
export default async function qa({page,ff,wait,shot,viewMode,audit}){
  for(const step of ['new','more','pace:short','tut:0','start','brief-go']){
    if(step==='tut:0')await page.$eval('#seed',el=>el.value='1739');
    await press(page,'[data-s="'+step+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'),{timeout:70000});
  await press(page,'#clock');await press(page,'#nav-army');await press(page,'#train-militia');
  await ff(16);await wait(520);await press(page,'#sheet h2 .x');
  // Fixture: clone the trained company on its own tile while paused. Use
  // the real tap path for every change to the selection, roster and orders.
  const ids=await page.evaluate(()=>{
    const {app,center}=__hc,s=app.s,c=s.companies.find(c=>!c.owner);
    for(let i=1;i<5;i++)s.companies.push({...structuredClone(c),id:s.nextId++});
    app.cam.z=.85;
    center(c.x-.5,c.y-.5,.42);app.ui++;
    return s.companies.filter(c=>!c.owner).map(c=>c.id);
  });
  await wait(720);
  assert.equal(ids.length,5);
  const baseline=await orders(page,0);
  const cdp=await page.createCDPSession();
  const tapField=async([x,y])=>{
    // Dispatch down and up together so rendering a frame between CDP replies
    // doesn't turn a short tap into a hold on software graphics.
    const now=Date.now()/1000;
    await Promise.all([
      cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}],timestamp:now}),
      cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[],timestamp:now+.072})]);
    await wait(500);
  };
  const clickTroop=async()=>{
    const xy=await page.evaluate(()=>{
      const c=__hc.app.s.companies.find(c=>!c.owner),[x,y]=__hc.project(c.x,c.y),r=document.querySelector('#c').getBoundingClientRect();
      return [Math.round(x+r.left),Math.round(y+r.top)];
    });
    await tapField(xy);
    await page.waitForSelector('#nearby-units',{visible:true,timeout:4500});
  };
  const checkControls=async(name)=>{
    await shot(name);
    const issues=(await audit()).filter(x=>/^(nearby|unselect|selbox|select-only|sel-previous|field:select)/.test(x.id));
    assert.deepEqual(issues,[],name+' selection controls');
  };
  const selected=()=>page.evaluate(()=>__hc.app.sel);
  for(const id of ids){
    await clickTroop();
    if(id===ids[0])await checkControls('overlap');
    await press(page,'#nearby-'+id);assert.deepEqual(await selected(),[id]);
  }
  await clickTroop();await press(page,'#nearby-all');
  assert.deepEqual(await selected(),ids);await press(page,'#cmd-info');
  await checkControls('roster');
  // The entire numbered portrait must remove the company. The small cross
  // is a visual hint, not a separate touch target.
  const tiles=await page.evaluate(()=>[...document.querySelectorAll('.solo-roster button')].map(b=>{
    const r=b.getBoundingClientRect();
    return r.width>=44&&r.height>=44&&[.22,.5,.78].every(a=>
      b.contains(document.elementFromPoint(r.x+r.width*a,r.y+r.height*.64)));
  }));
  assert.deepEqual(tiles,Array(ids.length).fill(true));
  await press(page,'#unselect-'+ids[3]);
  assert.deepEqual(await selected(),ids.filter(id=>id!==ids[3]));
  await press(page,'#sel-previous');assert.deepEqual(await selected(),ids);
  await press(page,'#cmd-x');await press(page,'#nav-army');
  // On short screens this button is below the training cards. Wait for
  // scroll snap to settle, then hit-test its centre just before the tap.
  await page.waitForSelector('#army-previous',{visible:true});
  await page.$eval('#army-previous',b=>b.scrollIntoView({block:'center',behavior:'instant'}));
  await wait(720);
  const previous=await page.$eval('#army-previous',b=>{
    const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
    if(!b.contains(document.elementFromPoint(x,y)))throw Error('Army selection recall obscured');
    return [x,y];
  });
  await tapField(previous);assert.deepEqual(await selected(),ids);
  // Simulate assignment during a selection. Recall must filter out
  // unavailable companies before any subsequent order can reach them.
  await page.evaluate(id=>{
    const {app}=__hc;app.s.companies.find(c=>c.id===id).proj=1;app.ui++;
  },ids[1]);
  await page.waitForFunction(id=>!__hc.app.sel.includes(id),{},ids[1]);
  assert.deepEqual(await selected(),ids.filter(id=>id!==ids[1]));
  await page.evaluate(id=>{
    const {app}=__hc;delete app.s.companies.find(c=>c.id===id).proj;app.ui++;
  },ids[1]);
  assert.deepEqual(await selected(),ids.filter(id=>id!==ids[1]));
  assert.deepEqual(await orders(page,0),baseline);
  console.log('PASS choosing 5 piled units, individual removal and one-touch recall without orders',viewMode);
  await press(page,'#cmd-x');
  const leader=await page.evaluate(()=>{
    const h=__hc.app.s.generals[0],r=document.querySelector('#c').getBoundingClientRect();
    const [x,y]=__hc.project(h.x,h.y);return [x+r.left,y+r.top-6];
  });
  await tapField(leader);
  await press(page,'#field-select');await checkControls('leadertools');
  await press(page,'#selbox-add');assert(await page.evaluate(()=>__hc.app.boxNext));
  await page.keyboard.press('Escape');await wait(350);
  assert(!await page.evaluate(()=>__hc.app.boxNext));assert(await page.$('#field-select'));
  assert.deepEqual(await orders(page,0),baseline);
  await cdp.detach();
  console.log('PASS general selection tools, Escape cancels without deselection');
}
