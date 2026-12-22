// Exercise an actual replay timer on a saved map, through the goal cutoff.
import assert from 'node:assert/strict';
export const waitUntil='domcontentloaded';

export default async function record({page,evalJs,ff,tapSel,shot,wait}) {
  const past={seed:1739,size:'small',difficulty:1,tutorial:false,pace:'short',
    road:'conquest',score:121,time:410,won:true};
  await evalJs(r=>localStorage.setItem('hc_reigns_v1',JSON.stringify([r,{...r,time:891.8,road:"cathedral"}])),past);
  await page.reload({waitUntil:'domcontentloaded'});
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true});
    await page.$eval(selector,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert.ok(await tapSel(selector),selector);
  };
  const show=async (name,selector)=>{
    await wait(260);
    const label=await page.$eval(selector,e=>e.innerText.replace(/\s+/g,' '));
    console.log(name,label);
    await shot(name);
    return label;
  };
  for(const action of ['history','replay:0','goal:1','start','brief-go']) {
    await tap('[data-s="'+action+'"]');
  }
  await page.waitForFunction(()=>window.__hc.app.s && !window.__hc.view.pending);
  await tap('#clock');
  assert.match(await show('timer','#mis'),/\d+:\d+ left/);
  await tap('#mis-head');if(page.viewport().width<600)await tap('#goal-more');
  assert.match(await show('record','.replay-goal'),/Win before 6:50.*left/);
  await tap('#mission-next');
  assert.match(await show('timer-open','#mis'),/\d+:\d+ left/);
  await tap('#pback');
  await ff(415);
  assert.match(await show('expired','#mis'),/Record missed/);
  await tap('#mis-head');if(page.viewport().width<600)await tap('#goal-more');
  assert.match(await show('time-end','.replay-goal'),/Record missed.*still win/);
  await tap('[data-s="mis-close"]');
  const time=await evalJs(()=>window.__hc.app.s.time);
  await ff(2);
  assert.ok(await evalJs(t=>window.__hc.app.s.time>t && !window.__hc.app.s.over,time));
  // Isolate the finish-screen transition from balancing. These two endgame
  // fixtures grant the last technology. The game checks the win, saves a
  // legitimate result format locally, and computes the next replay goal.
  const finishBook=async()=>{
    console.log('Ending fixture, grant The Flowering');
    await evalJs(()=>window.__hc.app.s.kingdoms[0].techs.push('the_flowering'));
    await ff(1);
    await page.waitForSelector('#screen .crowns.complete',{visible:true});
    return evalJs(()=>JSON.parse(localStorage.getItem('hc_reigns_v1'))[0]);
  };
  const late=await finishBook();
  assert.ok(late.won && late.road==='learning' && late.time>410);
  assert.match(await show('three-crowns','.crowns'),/Three crowns earned.*6:50.*14:51.8/);
  assert.match(await page.$eval('.replay-goal',e=>e.innerText),/Goal missed/);
  await tap('[data-s="rematch"]');
  assert.match(await show('old-best','.replay-pick'),/Win before 6:50/);
  for(const a of ['goal:1','start','brief-go'])await tap('[data-s="'+a+'"]');
  await page.waitForFunction(()=>window.__hc.app.s && !window.__hc.app.s.over);
  await tap('#clock');
  await ff(397);
  const early=await finishBook();
  assert.ok(early.won && early.time<410 && early.bestTimes.learning===early.time);
  assert.equal(early.opening,'hearth');
  assert.equal(early.bestTimes.cathedral,891.8);
  assert.equal(early.bestTimes.conquest,410);
  assert.match(await show('beat-record','.replay-goal'),/Goal met/);
  await page.reload({waitUntil:'domcontentloaded'});
  await tap('[data-s="history"]');
  assert.match(await show('updated-hall','.crowns'),/Three crowns earned/);
  assert.match(await page.$eval('[data-s="replay:0"]',e=>e.innerText),/Hearth opening/);
  assert.doesNotMatch(await page.$eval('[data-s="replay:2"]',e=>e.innerText),/opening/);
  await tap('[data-s="replay:0"]');
  const clock=await show('new-best','.replay-pick');
  assert.doesNotMatch(clock,/Win before 6:50/);
  const tenths=Math.round(early.time*10);
  const expected=Math.floor(tenths/600)+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+(tenths%10?'.'+tenths%10:'');
  assert.ok(clock.includes('Win before '+expected));
  // The overall target and individual path targets are separately playable.
  await tap('[data-s="goal:1"]');
  await tap('[data-s="race:cathedral"]');
  assert.match(await show('spire-race','.racing'),/Spire before 14:51.8/);
  await tap('[data-s="race:any"]');
  assert.ok((await page.$eval('.racing',e=>e.innerText)).includes('Win before '+expected));
  await tap('[data-s="goal:1"]');
  await tap('[data-s="title"]');
  await tap('[data-s="history"]');
  await tap('[data-s="crown:cathedral"]');
  assert.equal(await page.$eval('[data-s="race:cathedral"]',e=>e.getAttribute('aria-pressed')),'true');
  await tap('[data-s="start"]');
  assert.equal(await page.$eval('[aria-pressed=true][data-s^="opening:"]',e=>e.dataset.s),'opening:cathedral');
  await tap('[data-s="brief-go"]');
  await page.waitForFunction(()=>window.__hc.app.s && !window.__hc.app.s.over);
  await tap('#clock');
  assert.deepEqual(await evalJs(()=>__hc.app.s.challenge),{kind:'time',road:'cathedral',before:8918});
  await tap('#mis-head');if(page.viewport().width<600)await tap('#goal-more');
  assert.match(await show('path-timer','.replay-goal'),/Spire before 14:51.8.*left/);
}
