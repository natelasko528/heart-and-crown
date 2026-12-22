// Check actual production, the chapter payment and the next guided move.
import assert from 'node:assert/strict';
import { startReplay } from './strategy-e2e.mjs';
export { waitUntil } from './strategy-e2e.mjs';

export default async function town(api) {
  const {evalJs, ff}=api;
  const {realm, show, tap, start}=await startReplay(api);
  const status = ()=>evalJs(()=>{
    const {s}=window.__hc.app,k=s.kingdoms[0];
    return {chapter:s.mis?.ch,completed:s.mis?.done, techs:k.techs,researching:k.researching, timber:k.res.timber, stone:k.res.stone, workers:k.rates.need,labour:k.rates.labour,goldSources:k.rates.parts.gold,time:s.time};
  });
  await tap('[data-a="suggest:local"]');
  await show('local');
  const local=await realm();
  assert.deepEqual(local.resources,start.resources);
  await tap('[data-a="suggest:frontier"]');
  await show('frontier');
  assert.deepEqual((await realm()).resources,start.resources);
  assert.notDeepEqual((await realm()).place,local.place);
  await tap('#confirm');
  await ff(12);
  const q=await status();
  assert.ok(q.goldSources.some(([label,v])=>label.toLowerCase()==='frontier quarry' && v===3/60));
  console.log('Stonecutters',q);
  await tap('#nav-learn');
  await tap('#tech-masonry');
  await show('study');
  console.log('Study',await status());
  await tap('#nav-build');
  await tap('#card-lumber');
  await tap('[data-a="suggest:local"]');
  await show('timber-site');
  await tap('#confirm');
  const paid=await status();
  await ff(11);
  assert.ok((await status()).timber>=paid.timber+15);
  console.log('Timber',await status());
  let last=await status();
  for(let i=0; i<150 && last.chapter === 0; i++) {
    await ff(1);
    const now=await status();
    if(now.chapter===1) {
      console.log('Before',last,'after',now);
      assert.ok(now.timber-last.timber>=55 && now.stone-last.stone>=25);
    }
    last=now;
  }
  await show('reward','#mis');
  assert.match(await api.page.$eval('#mis',e=>e.innerText),/Spire Prep 1\/3/);
  assert.equal(last.chapter,1);
  assert.ok(last.techs.includes('masonry'));
  await tap('#mis-head');if(api.page.viewport().width<600)await tap('#goal-more');
  await show('chapter-two','#screen');
  assert.match(await api.page.$eval('.replay-goal',e=>e.innerText),/The stonecutters.*1\/3 opening chapters/);
  await tap('#mission-next');
  await show('next');
  assert.equal((await realm()).place?.type,'market');
  assert.match(await api.page.$eval('#sheet',e=>e.textContent),/Guild quarter needs 3 cottages/);
  const before=await realm();
  await tap('#suggest');
  await show('market-site');
  assert.match(await api.page.$eval('#confirm',e=>e.innerText),/gold.*plots/);
  assert.deepEqual((await realm()).resources,before.resources);
}
