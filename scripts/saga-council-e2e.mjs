// Two independent browser profiles. No relay, shared game storage or clipboard.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function council({page,shot,wait,errors}) {
  const tap = async (p,sel) => {
    await p.waitForSelector(sel,{visible:true,timeout:45000});
    await p.$eval(sel,b=>b.scrollIntoView({behavior:'instant',block:'center'}));
    const [x,y] = await p.$eval(sel,b=>{
      const r=b.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
      if(!b.contains(document.elementFromPoint(x,y)))throw Error('Covered control '+b.outerHTML.slice(0,120));
      if(b.tagName==='BUTTON' && r.height<43)throw Error('Small control '+b.outerHTML.slice(0,120));
      return [x,y];
    });
    if(p.viewport().hasTouch)await p.touchscreen.tap(x,y);
    else await p.mouse.click(x,y);
    await wait(115);
  };
  for(const id of ['new','tut:0','start','brief-saga'])await tap(page,'[data-s="'+id+'"]');
  for(const id of ['coop','court-1','supper'])await tap(page,'[data-s="saga-act"][data-id="'+id+'"]');
  await tap(page,'[data-s="saga-send"]');
  const link = () => page.$eval('.letter-copy input',b=>b.value);
  const first = await link();
  assert.equal(new URL(first).search,'');
  assert.match(new URL(first).hash,/^#council=1\./);
  await tap(page,'.letter-renew button');
  const actual = await link();
  assert.notEqual(first,actual);
  await page.waitForFunction(()=>JSON.parse(localStorage.hc_save_v1).saga.challenge===window.__hc.app.s.saga.challenge);
  await shot('courier-host');
  const context=await page.browser().createBrowserContext();
  try {
    const guest=await context.newPage();
    await guest.setViewport(page.viewport());
    guest.on('pageerror',e=>errors.push('GUEST '+e.message));
    guest.on('response',r=>{if(r.status()>=400)errors.push('GUEST '+r.url())});
    await guest.goto(actual,{waitUntil:'load'});
    await guest.waitForSelector('.letter-options button',{visible:true});
    await guest.waitForFunction(()=>document.querySelector('#saga-letter img').naturalWidth>0);
    assert.equal(await guest.evaluate(()=>!!localStorage.hc_save_v1 || !!window.__hc.app.s),false);
    const snap = name => guest.screenshot({path:(process.env.OUT||'/tmp/qa/out')+'/'+name+'.png'});
    await snap('courier-guest');
    await tap(guest,'.letter-options button');
    await tap(guest,'.letter-back');
    await tap(guest,'.letter-options button:last-child');
    await snap('courier-response');
    const code=await guest.$eval('.letter-copy input',b=>b.value);
    assert.match(code,/^HC-S-/);
    assert.equal(await guest.evaluate(()=>!!localStorage.hc_save_v1 || !!window.__hc.app.s),false);
    await page.bringToFront();
    await tap(page,'#letter-input');
    await page.keyboard.sendCharacter(code.replace('HC-S','HC-W'));
    const blocked=()=>page.$eval('.letter-bind',b=>b.disabled);
    assert(await blocked());
    await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');
    await page.keyboard.sendCharacter(code);
    assert(!(await blocked()));
    assert.equal(await page.evaluate(()=>window.__hc.app.s.saga.pledge.decision),undefined);
    await shot('courier-accept');
    await tap(page,'.letter-bind');
    await page.waitForSelector('#saga-letter',{hidden:true});
    assert.equal(await page.evaluate(()=>window.__hc.app.s.saga.pledge.decision),'stores');
    assert.equal(await page.evaluate(()=>window.__hc.app.s.saga.challenge),undefined);
    await page.waitForFunction(()=>JSON.parse(localStorage.hc_save_v1).saga.pledge.decision==='stores');
    for (const id of ['claim','table'])await tap(page,'[data-s="saga-act"][data-id="'+id+'"]');
    await tap(page,'[data-s="saga-send"]');
    const following = await link();
    await tap(page,'#letter-input');
    await page.keyboard.sendCharacter(code);
    assert(await blocked(),'the same reply cannot be used for the next act');
    await guest.bringToFront();
    await guest.goto(following,{waitUntil:'load'});
    await guest.waitForFunction(()=>document.querySelector('.letter-brief')?.textContent.includes('ferrywrights'));
    await guest.waitForFunction(()=>document.querySelector('#saga-letter img').naturalWidth>0);
    assert.equal(await guest.evaluate(()=>!!localStorage.hc_save_v1 || !!window.__hc.app.s),false);
    await snap('courier-next');
    console.log('Council passed across independent profiles. Host confirmed once, guest saw the consequence on the next turn, no guest realm created.');
  } finally { await context.close(); }
}
