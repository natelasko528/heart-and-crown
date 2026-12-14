// Run with DPR=1 VIEW=3d node scripts/qa.mjs scripts/storm-e2e.mjs
// Repeat with VIEW=2d for the sprite map.
import assert from 'node:assert/strict';
import sharp from 'sharp';

export const waitUntil = 'load';
export default async function storm({page, evalJs, tapSel, shot, wait, viewMode}) {
  const tap = async selector => {
    await page.waitForSelector(selector, {visible:true, timeout:60000});
    assert.ok(await tapSel(selector));
  };
  await page.waitForFunction(() => window.__hc && !window.__hc.view.pending, {timeout:90000});
  await tap('[data-s="new"]');
  await tap('[data-s="tut:0"]');
  await page.$eval('#seed', el => {
    el.value = '1739';
    el.dispatchEvent(new Event('input', {bubbles:true}));
  });
  await tap('[data-s="start"]');
  await tap('[data-s="brief-go"]');
  await page.waitForFunction(() => !!window.__hc.app.s);
  // At seven seconds the first strike has faded. Hold the same clock,
  // camera and terrain while switching the weather, with sound off.
  const seed = await evalJs(() => {
    const {app} = window.__hc;
    app.settings.sound = false;
    app.speed = 0;
    app.s.time = 7;
    app.ui++;
    return app.s.seed;
  });
  assert.equal(seed, 1739);
  await wait(650);
  const frame = async (light, weather, name = light + '-' + weather) => {
    await evalJs((light, weather) => {
      const {app} = window.__hc;
      Object.assign(app.settings, {light, weather});
      app.ui++;
      return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    }, light, weather);
    assert.equal(await evalJs(() => !!window.__hc.view.world), viewMode === '3d');
    const img = sharp(await shot(name)).removeAlpha();
    const {width, height} = await img.metadata();
    // Leave out the HUD, animated buttons and the desktop sidebar.
    return img.extract({left:0, top:Math.round(.2*height),
      width:Math.round(.72*width), height:Math.round(.6*height)}).raw().toBuffer();
  };
  const delta = (label, a, b) => {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
    const mean = sum / a.length;
    console.log(label, 'mean absolute difference per RGB channel', mean.toFixed(2));
    return mean;
  };
  for (const light of ['day','night']) {
    const rain = await frame(light, 'rain');
    const gale = await frame(light, 'storm');
    assert.ok(delta(light, rain, gale) > 6, 'Indistinct storm between flashes');
    if (light === 'night') {
      await wait(500);
      const paused = await frame(light, 'storm', 'paused');
      assert.ok(delta('paused storm', gale, paused) < .2, 'Weather moved while paused');
    }
  }
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'reduce'}]);
  const rain = await frame('night', 'rain', 'still-rain');
  const gale = await frame('night', 'storm', 'still-storm');
  assert.ok(delta('reduced motion', rain, gale) > 5, 'Missing static storm cue');
  // Move the clock back into the strike and force a fresh render.
  await evalJs(() => { window.__hc.app.s.time = 3.6; });
  await frame('night', 'rain', 'still-rain-earlier');
  const still = await frame('night', 'storm', 'still-strike');
  assert.ok(delta('reduced motion during lightning', gale, still) < .5, 'Flash or motion with reduced motion enabled');
}
