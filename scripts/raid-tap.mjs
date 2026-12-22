// Aim at Select army while a raid approaches. Combat must not move the control.
import assert from 'node:assert/strict';
export const waitUntil = 'load';
export default async function raid({page, tapSel, evalJs, rect, shot}) {
  for (const name of ['new', 'tut:0', 'start', 'brief-go']) {
    const sel = '[data-s="' + name + '"]';
    await page.waitForSelector(sel, { visible: true });
    await page.$eval(sel, b => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
    assert(await tapSel(sel));
  }
  await tapSel('#clock');
  const id = await evalJs(() => {
    const { app } = __hc, s = app.s, k = s.kingdoms[0];
    app.speed = 0;
    s.time = 20;
    s.tick = 100;
    const mine = { id: s.nextId++, type: 'militia', owner: 0, x: k.hx+.5, y: k.hy-1.5,
      hp: 110, maxHp: 110, order: { kind: 'hold', tx: k.hx, ty: k.hy-2, k: -1 }, fight: 0, path: [], repath: 0 };
    s.companies = [mine, { ...mine, path: [], id: s.nextId++, owner: -1, x: mine.x+1,
      order: { kind: 'raid', tx: k.hx, ty: k.hy, k: 0, id: k.keepId } }];
    app.ui++;
    return mine.id;
  });
  await page.waitForSelector('#raid-send', { visible: true });
  const aim = await rect('#raid-send');
  await evalJs(() => {
    const { app } = __hc, s = app.s;
    for (const c of s.companies) c.fight = s.time;
    s.tick++;
    app.ui++;
  });
  // Phones show one alert at a time: the fight queues behind the raid warning, counted on the lane button.
  await page.waitForSelector('#lane-more', { visible: true });
  assert.equal(await rect('#battle'), null);
  await shot('raid-start');
  const target = await rect('#raid-send');
  assert(Math.hypot(target.x-aim.x, target.y-aim.y) < 2, 'The raid control moved at first contact');
  await page.touchscreen.tap(aim.x,aim.y);
  await page.waitForFunction(id => __hc.app.sel.includes(id), {}, id);
  assert(await tapSel('#lane-more', { wait: 400 }));
  await page.waitForSelector('#battle', { visible: true });
  console.log('A single tap on the original raid target selected the company at first contact.');
}
