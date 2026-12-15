// The regular briefing, a shared chapter, a solo chapter and a real saved
// continuation. Actions are physical taps or mouse clicks via scripts/qa.mjs.
import assert from 'node:assert/strict';

export const waitUntil='domcontentloaded';

export default async function saga({page, tapSel, shot, evalJs, wait, state, viewMode, ff}) {
  const complete=process.env.SAGA_COMPLETE==='1';
  const timeout=viewMode==='3d'?60000:15000;
  const visible=sel=>page.waitForSelector(sel,{visible:true,timeout});
  const tap=async sel=>{
    await visible(sel);
    await page.$eval(sel,el=>el.scrollIntoView({block:el.closest('.saga-bar')?'nearest':'center',behavior:'instant'}));
    await page.waitForFunction(sel=>{
      const el=document.querySelector(sel);
      if(!el||el.disabled)return false;
      const r=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5));
    },{timeout},sel);
    assert.ok(await tapSel(sel),sel);
  };
  const pageButton=id=>tap('[data-s="'+id+'"]');
  const choice=id=>tap('[data-s="saga-act"][data-id="'+id+'"]');
  const record=()=>evalJs(()=>window.__hc.app.s.saga);
  const show=async name=>{
    await visible('.saga-book');
    await evalJs(async()=>Promise.all(Array.from(document.querySelectorAll('.saga-book img:not([loading=lazy])'),im=>im.decode())));
    const issues=await evalJs(()=>{
      const problems=[];
      const root=document.querySelector('.saga-book');
      for(const el of [root,...root.querySelectorAll('*')]){
        if(!el.clientWidth)continue;
        if(el.scrollWidth>el.clientWidth+1)problems.push(el.className+' overflow');
        if(el.matches('button')&&Math.min(el.offsetHeight,el.offsetWidth)<44)problems.push(el.innerText+' small');
      }
      return problems;
    });
    assert.deepEqual(issues,[],name);
    await shot(name);
    console.log(name,await page.$eval('.saga-book h1',el=>el.textContent));
  };

  for(const command of ['new','tut:0'])await pageButton(command);
  if(complete)await page.$eval('#seed',e=>{
    e.value='1739';
    e.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await pageButton('start');
  await visible('#brief-saga');
  await shot('briefing');
  await tap('#brief-saga');
  await show('offer');
  assert.equal(await record(),undefined,'opening the folio leaves the campaign optional');
  const before=await state();
  await choice('coop');
  await show('court');
  await choice('court-1');
  await show('act1');
  await choice('supper');
  await show('council');
  await visible('[data-s="saga-send"]');
  await choice('witness');
  await show('delivery');
  await choice('claim');
  await show('act2');
  const after=await state(), saga=await record();
  assert.equal(after.t,before.t,'time changed while story paused');
  assert.equal(after.res.food,before.res.food-28,'exactly one delivery');
  assert.deepEqual(saga.choices,['supper']);
  assert.deepEqual(saga.decisions,['witness']);
  await pageButton('saga:journal');
  await show('journal');
  assert.match(await page.$eval('.saga-entries',e=>e.innerText),/thirteenth bowl/);
  await pageButton('saga:allies');
  await show('allies');
  // The full desktop route uses the harness clock to finish construction and
  // wait out two vigils. No units, stockpiles, treaties or story state are set.
  // INPUT=mouse VW=1280 VH=830 VIEW=2d DPR=1 SAGA_COMPLETE=1 node scripts/qa.mjs scripts/saga-e2e.mjs
  if(complete){
    await pageButton('saga:story');
    const leave=async()=>{await pageButton('saga-close');await wait(250)};
    const reopen=async()=>{await page.keyboard.press('k');await visible('.saga-book');await wait(180)};
    const build=async type=>{
      if((await state()).tab!=='build')await tap('#nav-build');
      await tap('#card-'+type);
      await tap('[data-a="suggest:local"],#suggest');
      await tap('#confirm');
    };
    for(const [i,id] of ['silence','broker','exile','signal','bread','jury','charter'].entries()){
      const act=i+2;
      await show('chapter-'+act);
      await choice(id);
      await choice('witness');
      if(act===2||act===7){
        await leave();
        const type=act===2?'farm':'cottage';
        await build(type);
        await build(type);
        await ff(act===2?65:90);
        await reopen();
      }
      if(act===5||act===8){
        assert.match(await page.$eval('#saga-side',e=>e.innerText),/also required/i);
        await leave();await ff(31);await reopen();
        await choice('vigil');
        await leave();await ff(31);await reopen();
      }
      if(!await page.$('[data-id=claim]:not(:disabled)')){
        await leave();await ff(65);await reopen();
      }
      await choice('claim');
    }
    await show('epilogue');
    assert.equal((await record()).choices.length,8);
    assert.match(await page.$eval('.saga-reading',e=>e.innerText),/unanswered petition/i);
    await pageButton('saga-send');
    await visible('#saga-letter');
    console.log('Eight acts, four buildings, two vigils and letter to the council passed with accelerated waits.');
    return;
  }
  await choice('mode');
  assert.equal((await record()).cooperative,false);
  await choice('table');
  await show('errand');
  await pageButton('saga-go:task');
  await visible('#card-cottage');
  assert.equal((await state()).tab,'build');
  await tap('#nav-menu');
  await tap('#menu-saga');
  await show('reopen');
  await pageButton('saga-close');
  await page.keyboard.press('Escape');
  await wait(450);
  if((await state()).tab==='menu')await tap('#nav-menu');
  await visible('#saga-pin');
  await shot('map');
  await tap('#saga-pin');
  await visible('#saga-task');
  const expected=await record();
  await page.waitForFunction(rev=>JSON.parse(localStorage.getItem('hc_save_v1'))?.saga?.rev===rev,{timeout},expected.rev);
  await page.reload({waitUntil:'domcontentloaded'});
  await pageButton('continue');
  await visible('#saga-pin');
  await page.keyboard.press('k');
  await show('resume');
  const resumed=await record();
  assert.deepEqual(resumed.choices,expected.choices);
  assert.deepEqual(resumed.decisions,expected.decisions);
  assert.equal(resumed.pledge.id,'table');
  assert.equal(resumed.trust,expected.trust);
  assert.equal(resumed.cooperative,false);
  await page.keyboard.press('Escape');
  assert.ok(!await page.$('.saga-book'),'Escape did not leave the campaign');
  console.log('Shared and solo choices, side quest, deep links, autosave and continuation passed.');
}
