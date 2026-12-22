// Run via scripts/qa.mjs, INPUT=mouse with a desktop viewport.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function mixed({page,tapSel,clickTile,evalJs,key,ff,wait,shot}){
  const click=async s=>{
    await page.waitForSelector(s,{visible:true});
    await page.$eval(s,e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    assert.ok(await tapSel(s),s);
  };
  const read=()=>evalJs(()=>{
    const {s,speed,place,tab}=__hc.app;
    return {speed,place,tab,orders:s.kingdoms[0].training.length,focus:document.activeElement.id,
      farm:s.buildings.some(b=>!b.owner&&b.type==='farm')};
  });
  for(const id of ['new','more','pace:short','tut:0'])await click('[data-s="'+id+'"]');
  await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}))});
  for(const id of ['start','brief-go'])await click('[data-s="'+id+'"]');
  await page.waitForSelector('#clock',{visible:true});
  await ff(22);
  await click('#nav-learn');
  await key(' ');
  assert.equal((await read()).speed,0);
  assert.equal((await read()).tab,'learn');
  await page.keyboard.down('Shift');
  await page.keyboard.down('a');
  await page.keyboard.down('a');
  await page.keyboard.up('a');
  await page.keyboard.up('Shift');
  assert.equal((await read()).tab,'army','Shift+A is a single toggle until released');
  await click('#train-militia');
  await key(' ');
  assert.equal((await read()).orders,1,'Pause cannot enlist a second company');
  assert.equal((await read()).speed,1);
  await key('b');
  await click('#card-farm');
  await click('#suggest');
  const {place}=await read();
  await key('Enter');
  assert.equal((await read()).farm,true);
  await ff(24);
  await wait(400);
  await clickTile(place.x,place.y);
  await click('#demolish');
  await wait(650);
  assert.equal((await read()).focus,'keepit','Offer cancellation first');
  await key(' ');
  assert.equal((await read()).speed,0);
  assert.equal((await read()).farm,true,'Space after a mouse click must not demolish');
  await shot('farm-paused');
  await page.waitForSelector('#demolish',{visible:true});
  for(let i=0;i<70&&(await read()).focus!=='demolish';i++)await page.keyboard.press('Tab');
  assert.equal((await read()).focus,'demolish');
  await page.keyboard.down('Enter');
  await wait(720);
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await wait(140);
  assert.equal((await read()).farm,true,'Holding Enter cannot confirm a destructive action');
  assert.equal((await read()).focus,'keepit');
  await key('Enter');
  assert.equal((await read()).farm,true);
  await click('#demolish');
  await page.waitForSelector('#keepit',{visible:true});
  await key('Escape');
  await clickTile(place.x,place.y);
  await page.waitForSelector('#demolish',{visible:true});
  assert.equal(await page.$('#keepit'),null,'Escape must discard the pending confirmation');
  await click('#demolish');
  await wait(600);
  assert((await read()).farm);
  await click('#keepit');
  // Tab to a sibling button and activate it. Keyboard players still need
  // native button activation even when their last action used the mouse.
  await click('#nav-army');
  await key('Tab');
  assert.equal((await read()).focus,'nav-learn');
  await key(' ');
  assert.equal((await read()).tab,'learn');
  assert.equal((await read()).speed,0);
  console.log('PASS mouse to Space, training, Enter placement, demolition safety and Tab activation');
}
