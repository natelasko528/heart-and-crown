// npm run build && node scripts/storage-check.mjs
// Optional OLD_SAVE points to a JSON snapshot from an earlier build for migration coverage.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const port = +(process.env.PORT || 4639);
const url = 'http://localhost:' + port + '/';
const executablePath = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(file => fs.existsSync(file));
if (!executablePath) throw new Error('Set CHROME_PATH to your Chrome or Chromium executable.');
const server = await preview({ build: { outDir: process.env.DIST || 'dist' }, preview: { port, strictPort: true }, logLevel: 'silent' });
let browser;
try {
  browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox', '--disable-gpu', '--mute-audio', '--no-proxy-server'] });
  const page = await browser.newPage();
  const errors = [], uncached = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.setDefaultTimeout(30000);
  const run = (fn, ...args) => page.evaluate(fn, ...args);
  const visible = selector => page.waitForSelector(selector, { visible: true });
  // The clock and sheet rows can refresh between element lookup and touch dispatch.
  const tap = async selector => {
    await visible(selector);
    const [x, y] = await run(sel => {
      const el = document.querySelector(sel);
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    }, selector);
    await page.touchscreen.tap(x, y);
  };
  const action = s => tap('[data-s="' + s + '"]');
  const speed = () => run(() => window.__hc.app.speed);
  const snapshot = () => run(() => JSON.parse(localStorage.getItem('hc_save_v1')));
  const map = () => page.waitForFunction(() => window.__hc.app.s && !document.querySelector('#screen.on'));
  const title = () => visible('[data-s="new"]');
  const quit = async () => { await tap('#nav-menu'); await tap('[data-a="quit"]'); };
  const begin = async () => { await action('new'); await action('tut:0'); await action('start'); };
  const saveRaw = async raw => {
    await run(raw => localStorage.setItem('hc_save_v1', raw), raw);
    await page.reload();
    await title();
  };
  await page.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
  await page.goto(url);
  await title();
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, { timeout: 60000 });
  await tap('#title-about');
  await page.waitForFunction(() => document.getElementById('offline-status')?.textContent.includes('Ready for offline'));
  await action('about-close');
  await begin();
  await action('brief-go');
  await map();
  const first = await snapshot();
  assert.equal(first.seed, await run(() => window.__hc.app.s.seed));
  await page.keyboard.press('3');
  await tap('#clock');
  assert.equal(await speed(), 0);
  await page.keyboard.press('+');
  const cam = await run(() => window.__hc.app.cam);
  await quit();
  await title();
  const saved = await snapshot();
  assert.equal(saved.resume.speed, 3);
  assert.equal(saved.resume.paused, true);
  console.log('PASS  New realm, immediate checkpoint, speed and pause, save and leave');

  // Leave the initial document before measuring. Its optional event-art preload can
  // otherwise finish while we navigate and be mistaken for an offline request.
  await page.goto('about:blank');
  page.on('response', response => {
    if (response.url().startsWith(url) && !response.fromServiceWorker() && !response.fromCache()) uncached.push(response.url());
  });
  await page.setOfflineMode(true);
  const reopened = await page.goto(url + '?reopen=1');
  assert.ok(reopened.fromServiceWorker(), 'offline launch must use the installed worker');
  await title();
  await tap('#title-about');
  await tap('#about-privacy');
  await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('h1')?.textContent === 'Privacy policy');
  await action('privacy-close');
  await action('about-close');
  await action('continue');
  await map();
  assert.equal(await speed(), 0);
  assert.equal(saved.tick, await run(() => window.__hc.app.s.tick));
  const restored = await run(() => window.__hc.app.cam);
  for (const key of ['x','y','z']) assert.ok(Math.abs(restored[key] - cam[key]) < 0.01, 'camera ' + key);
  await tap('#clock');
  assert.equal(await speed(), 3);
  await page.waitForFunction(t => window.__hc.app.s.tick > t, {}, saved.tick);
  await page.setViewport({ width: 844, height: 390, hasTouch: true, isMobile: true });
  await visible('#rotate');
  await wait(180);
  const before = await run(() => window.__hc.app.s.tick);
  await wait(600);
  assert.equal(await run(() => window.__hc.app.s.tick), before);
  await page.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
  await page.waitForFunction(t => window.__hc.app.s.tick > t, {}, before);
  const other = await browser.newPage();
  await page.waitForFunction(() => document.hidden && !window.__hc.app.speed, { polling: 100 });
  assert.equal((await snapshot()).resume.speed, 3);
  const backgroundTick = (await snapshot()).tick;
  await wait(5100);
  await page.bringToFront();
  await other.close();
  await wait(300);
  assert.equal(await speed(), 0);
  assert.equal(await run(() => window.__hc.app.s.tick), backgroundTick);
  await tap('#clock');
  assert.equal(await speed(), 3);
  await quit();
  await title();
  assert.deepEqual(uncached, []);
  console.log('PASS  Offline relaunch, restored view and exact paused tick, rotation, background pause and resume');

  await begin();
  const prior = await snapshot();
  await action('replace-cancel');
  await action('start');
  await action('replace-yes');
  assert.deepEqual(await snapshot(), prior);
  await action('brief-go');
  await map();
  const next = await snapshot();
  assert.equal(next.seed, await run(() => window.__hc.app.s.seed));
  // Simulate quota failure from the browser after a valid checkpoint was saved.
  await run(() => {
    const write = Storage.prototype.setItem;
    window.restoreStorage = () => { Storage.prototype.setItem = write; };
    Storage.prototype.setItem = function (key, value) {
      if (key === 'hc_save_v1') throw new DOMException('Quota exceeded', 'QuotaExceededError');
      write.call(this, key, value);
    };
  });
  await quit();
  await visible('[data-s="save-retry"]');
  assert.deepEqual(await snapshot(), next);
  assert.ok(await run(() => !!window.__hc.app.s));
  await run(() => window.restoreStorage());
  await action('save-retry');
  await title();
  console.log('PASS  Replace confirmation, cancellation, offline new game, failed save and retry');

  await action('continue');
  await map();
  const second = await browser.newPage();
  await second.goto(url);
  await second.evaluate(() => localStorage.removeItem('hc_save_v1'));
  await second.close();
  await page.bringToFront();
  await quit();
  await visible('[data-s="save-discard"]');
  assert.equal(await snapshot(), null);
  await action('save-discard');
  await title();
  console.log('PASS  A stale tab cannot silently undo a deletion in a second tab');

  for (const damaged of ['{', 'null', JSON.stringify({ ...saved, v: 2 }), JSON.stringify({ ...saved, terrain: [] }), JSON.stringify({ ...saved, kingdoms: [null] })]) {
    await saveRaw(damaged);
    await visible('#save-note');
    assert.equal(await snapshot(), null);
    assert.equal(await run(() => localStorage.hc_save_v1_unreadable), '{');
  }
  delete saved.resume;
  await saveRaw(process.env.OLD_SAVE ? fs.readFileSync(process.env.OLD_SAVE, 'utf8') : JSON.stringify(saved));
  await action('continue');
  await map();
  await quit();
  await title();
  await run(() => localStorage.setItem('hc_reigns_v1', '[]'));
  await tap('#title-settings');
  await tap('#del-ask');
  await tap('#del-no');
  assert.ok(await snapshot());
  await tap('#del-ask');
  await wait(400);
  await tap('#del-yes');
  assert.deepEqual(await run(() => Object.keys(localStorage).filter(k => k.startsWith('hc_'))), []);
  assert.deepEqual(uncached, []);
  assert.deepEqual(errors, []);
  console.log('PASS  Five malformed/incompatible saves, v1 resume, delete cancellation and erasure, zero runtime errors');
} finally {
  await browser?.close();
  await server.close();
}
