// Title, Daily Realm, a fast-forwarded victory, the deeds it earns, the Annals page and a weekly decree.
//   VIEW=2d VW=390 VH=844 DPR=1 node scripts/qa.mjs scripts/replay-play.mjs
import assert from 'node:assert/strict';
export const waitUntil = 'domcontentloaded';

export default async function replay({ page, evalJs, ff, tapSel, shot, wait, audit }) {
  const tap = async sel => {
    await page.waitForSelector(sel, { visible: true });
    await page.$eval(sel, e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await wait(450);
    assert.ok(await tapSel(sel), sel);
  };
  const look = async name => { await wait(400); await shot(name); const bad = (await audit()).filter(a => a.issue === 'small' || a.issue === 'tiny-text'); console.log(name, bad.length ? JSON.stringify(bad) : 'ok'); };
  await page.waitForSelector('#title-daily');
  await look('title');
  await tap('#title-daily');
  await look('daily');
  await tap('#play-daily');
  await page.waitForSelector('[data-s="brief-go"]');
  assert.match(await page.$eval('#screen', e => e.innerText), /Daily Realm/i);
  await look('daily-brief');
  await tap('[data-s="brief-go"]');
  await page.waitForFunction(() => window.__hc.app.s && !window.__hc.view.pending);
  assert.ok(await evalJs(() => window.__hc.app.s.daily.first));
  await ff(30);
  await look('daily-play');
  await tap('#clock');
  await tap('#mis-head');
  await look('daily-mission');
  await tap('[data-s="mis-close"]');
  // Fixture: grant the last study so the game itself judges the victory.
  await evalJs(() => window.__hc.app.s.kingdoms[0].techs.push('the_flowering'));
  await ff(1);
  await page.waitForSelector('#annals-end', { visible: true });
  await page.$eval('#annals-end', e => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
  const end = await page.$eval('#annals-end', e => e.innerText);
  assert.match(end, /Deed earned · First crown/); assert.match(end, /Scored first try/); assert.match(end, /Next deed/);
  await look('end-deeds');
  await tap('[data-s="title"]');
  await tap('#title-annals');
  assert.match(await page.$eval('#screen', e => e.innerText), /Royal Annals[\s\S]*Lifetime/i);
  await look('annals');
  await tap('[data-s="banner:sky"]');
  await page.$eval('.deeds', e => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await look('annals-deeds');
  await tap('[data-s="title"]');
  await tap('#title-daily');
  await page.waitForSelector('#share-line');
  console.log(await page.$eval('#share-line', e => e.textContent));
  await look('daily-after');
  await tap('#play-decree');
  // A saved reign may already hold a slot; choose the empty one if asked.
  await page.waitForSelector('[data-s="brief-go"]');
  await look('decree-brief');
  await tap('[data-s="brief-go"]');
  await page.waitForFunction(() => window.__hc.app.s && window.__hc.app.s.decree && !window.__hc.view.pending);
  await ff(5);
  await look('decree-play');
}
