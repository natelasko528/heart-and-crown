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
  const action = async s => {
    const sel='[data-s="' + s + '"]';
    if(s==='realm-erase'||s==='replace-yes'){
      await visible(sel+':enabled');
    }
    await tap(sel);
  };
  const speed = () => run(() => window.__hc.app.speed);
  const snapshot = () => run(() => JSON.parse(localStorage.getItem('hc_save_v1')));
  const map = () => page.waitForFunction(() => window.__hc.app.s && !document.querySelector('#screen.on'));
  const title = () => visible('[data-s="new"]');
  const quit = async () => { await tap('#nav-menu'); await tap('[data-a="quit"]'); };
  const begin = async () => { await action('new'); await action('tut:0'); await action('start'); };
  const holdCheckpoint = () => run(() => new Promise(held => {
    navigator.locks.request('hc_save_v1', () => new Promise(release => {
      window.releaseCheckpoint = release;
      held();
    }));
  }));
  const releaseCheckpoint = () => run(() => {
    window.releaseCheckpoint();
    return navigator.locks.request('hc_save_v1', () => {});
  });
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
  await page.waitForFunction(() => !!localStorage.hc_save_v1);
  const first = await snapshot();
  assert.equal(first.seed, await run(() => window.__hc.app.s.seed));
  await page.keyboard.press('3');
  await tap('#clock');
  assert.equal(await speed(), 0);
  // A pending departure must not return a player to the title after they
  // cancel it, resume, and advance the simulation while the lock is busy.
  const startingTick = await run(() => window.__hc.app.s.tick);
  await holdCheckpoint();
  await quit();
  await visible('[data-s="save-back"]');
  await page.keyboard.press('Escape');
  await map();
  await page.keyboard.press('3');
  await page.waitForFunction(t => window.__hc.app.s.tick > t + 3, {}, startingTick);
  await tap('#clock');
  const resumedTick = await run(() => window.__hc.app.s.tick);
  await releaseCheckpoint();
  await wait(200);
  assert.equal(await run(() => window.__hc.app.s?.tick), resumedTick);
  assert.equal(await speed(), 0);
  console.log('PASS  Cancelling a delayed departure keeps resumed play active', startingTick, resumedTick);
  await page.keyboard.press('+');
  const cam = await run(() => window.__hc.app.cam);
  await quit();
  await title();
  const saved = await snapshot();
  assert.equal(saved.tick, resumedTick);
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
  await page.waitForFunction(t => !document.querySelector('#rotate').offsetHeight && window.__hc.app.s.tick > t, {}, saved.tick);
  await page.setViewport({ width: 500, height: 277, hasTouch: true, isMobile: true });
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

  const prior = await snapshot();
  const secondSlot = () => run(() => JSON.parse(localStorage.getItem('hc_save_v1_2')));
  await begin();
  await action('brief-back');
  const secondSeed = prior.seed % 999999 + 1;
  await run(seed => { document.querySelector('#seed').value = String(seed); }, secondSeed);
  await action('start');
  await action('brief-go');
  await map();
  await page.waitForFunction(() => !!localStorage.hc_save_v1_2);
  assert.equal((await secondSlot()).seed, secondSeed);
  assert.deepEqual(await snapshot(), prior);
  await holdCheckpoint();
  const liveSecond = await run(() => {
    const {app, step} = window.__hc;
    app.speed = 0;
    for (let i = 0; i < 8; i++) step(app.s);
    return app.s.tick;
  });
  await page.reload();
  await title();
  assert.equal((await secondSlot()).tick, liveSecond);
  await action('continue');
  await map();
  assert.equal(await run(() => window.__hc.app.s.seed), secondSeed);
  assert.equal(await run(() => window.__hc.app.s.tick), liveSecond);
  await quit();
  await title();
  assert.deepEqual(await snapshot(), prior);
  const secondBefore = await secondSlot();
  await action('realms');
  await action('realm-resume:1');
  await map();
  assert.equal(await run(() => window.__hc.app.s.seed), prior.seed);
  await quit();
  await title();
  assert.deepEqual(await secondSlot(), secondBefore);
  console.log('PASS  Independent offline realms, interrupted exit, most recent Continue and explicit resume');

  // Open two different slots before writing either of them. A single global
  // revision would make the second write fail even though its slot is unchanged.
  const independent = await browser.newPage();
  await independent.goto(url);
  await independent.waitForSelector('[data-s="realms"]');
  // Refresh a tab already on the title screen when a sibling save overtakes it.
  await independent.evaluate(() => {
    const second=JSON.parse(localStorage.hc_save_v1_2);
    second.resume.sequence=second.resume.savedAt=Date.now();
    localStorage.hc_save_v1_2=JSON.stringify(second);
  });
  await page.waitForFunction(seed => document.querySelector('[data-s="continue"]')?.innerText.includes('#'+seed),{},secondSeed);
  console.log('PASS  Continue on an idle title follows the newest sibling slot');
  const players = [page, independent];
  const ticks = await Promise.all(players.map(async (tab, index) => {
    await tab.evaluate(id => {
      document.querySelector('[data-s="realms"]').click();
      document.querySelector('[data-s="realm-resume:' + id + '"]').click();
    }, index + 1);
    await tab.waitForFunction(() => !!window.__hc.app.s, {polling:50});
    return tab.evaluate(() => {
      const {app, step} = window.__hc;
      app.speed = 0;
      for (let i = 0; i < 5; i++) step(app.s);
      document.querySelector('#nav-menu').click();
      return app.s.tick;
    });
  }));
  for (const tab of players) {
    await tab.evaluate(() => document.querySelector('[data-a="quit"]').click());
    await tab.waitForSelector('[data-s="new"]');
  }
  await independent.close();
  await page.bringToFront();
  await page.waitForFunction(tick => JSON.parse(localStorage.hc_save_v1_2).tick === tick, {}, ticks[1]);
  assert.equal((await snapshot()).tick, ticks[0]);
  const otherSave = await secondSlot();
  assert.equal(otherSave.seed, secondSeed);
  console.log('PASS  Separate tabs can independently advance separate save slots');

  await action('realms');
  await action('realm-delete:2');
  await page.keyboard.press('Escape');
  await action('realm-delete:2');
  await action('realm-cancel');
  assert.deepEqual(await secondSlot(), otherSave);
  await action('realm-delete:2');
  const changed = {...otherSave, tick:otherSave.tick + 1};
  await run(s => { localStorage.hc_save_v1_2 = JSON.stringify(s); }, changed);
  await action('realm-erase');
  await page.waitForFunction(() => document.body.innerText.includes('Nothing was deleted'));
  assert.deepEqual(await secondSlot(), changed);
  await action('realm-delete:2');
  await action('realm-erase');
  await visible('[data-s="history-close"]');
  assert.equal(await secondSlot(), null);
  assert.equal((await snapshot()).seed, prior.seed);
  await action('history-close');
  console.log('PASS  Per-slot delete requires confirmation and rejects a changed target');

  // Keep three additional occupied slots while reviewing a full list. Even
  // unknown versions count as occupied and cannot be overwritten implicitly.
  const beforeFull = await snapshot();
  const filler = [JSON.stringify(changed), JSON.stringify({...changed,seed:40002}), '{"v":2}'];
  const others = () => run(() => [localStorage.hc_save_v1_2,localStorage.hc_save_v1_3,localStorage.hc_save_v1_4]);
  await run(values => values.forEach((v, i) => localStorage.setItem('hc_save_v1_' + (i + 2), v)), filler);
  await begin();
  await action('realm-replace:1');
  await action('replace-cancel');
  await action('start');
  await action('realm-replace:1');
  await action('replace-yes');
  await action('brief-back');
  assert.deepEqual(await snapshot(), beforeFull);
  await action('start');
  await action('realm-replace:2');
  await action('replace-yes');
  await run(s => { localStorage.hc_save_v1_2 = JSON.stringify(s); }, otherSave);
  await action('brief-go');
  await title();
  await visible('#save-note');
  assert.deepEqual(await secondSlot(), otherSave);
  assert.deepEqual(await snapshot(), beforeFull);
  console.log('PASS  Replacement permission does not carry over to a changed slot');
  await run(v => { localStorage.hc_save_v1_2 = v; }, filler[0]);
  await begin();
  await action('realm-replace:1');
  await action('replace-cancel');
  const seed = await run(() => Number(document.querySelector('#seed').value));
  await action('start');
  await action('realm-replace:1');
  await action('replace-yes');
  assert.deepEqual(await snapshot(), beforeFull);
  await action('brief-go');
  await map();
  await page.waitForFunction(seed => JSON.parse(localStorage.hc_save_v1)?.seed === seed, {}, seed);
  assert.deepEqual(await others(), filler);
  await run(() => [2,3,4].forEach(i => localStorage.removeItem('hc_save_v1_' + i)));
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

  // A revision request can succeed synchronously and still roll back when
  // its transaction aborts. Retry and discard must agree on the last save.
  for (const retry of [false,true]) {
    await action('continue');
    await map();
    await tap('#nav-menu');
    await visible('[data-a="quit"]');
    const {before,tick}=await run(async()=>{
      await navigator.locks.request('hc_save_v1',()=>{});
      const {app,step}=window.__hc;
      app.speed=0;
      for(let i=0;i<11;i++) step(app.s);
      const put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args) {
        const request=put.apply(this,args);
        if (this.name==='gate' && args[1]==='hc_save_v1') {
          IDBObjectStore.prototype.put=put;
          this.transaction.abort();
        }
        return request;
      };
      const before=localStorage.hc_save_v1;
      document.querySelector('[data-a="quit"]').click();
      return {before,tick:app.s.tick};
    });
    await visible('[data-s="save-retry"]');
    assert.equal(await run(()=>localStorage.hc_save_v1),before);
    await action(retry?'save-retry':'save-discard');
    await title();
    await page.reload();
    await title();
    if (retry) assert.equal((await snapshot()).tick,tick);
    else assert.equal(await run(()=>localStorage.hc_save_v1),before);
  }
  console.log('PASS  Aborted revision preserves the prior checkpoint, discard and retry');

  const retained = await run(() => localStorage.hc_save_v1);
  await action('continue');
  await map();
  await run(() => {
    const {app,step} = window.__hc;
    for (let i=0;i<5;i++) step(app.s);
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k,v) {
      if (k === 'hc_save_v1') throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return write.call(this,k,v);
    };
  });
  const away = await browser.newPage();
  await page.waitForFunction(() => document.hidden, {polling:50});
  await page.bringToFront();
  await away.close();
  await quit();
  await visible('[data-s="save-discard"]');
  await action('save-discard');
  await title();
  await page.reload();
  await title();
  assert.equal(await run(() => localStorage.hc_save_v1),retained);
  assert.deepEqual(await run(() => Object.keys(localStorage).filter(k => k.startsWith('hc_exit_'))),[]);
  console.log('PASS  Discard after a failed background write stays discarded on reload');

  await action('continue');
  await map();
  await run(() => Object.defineProperty(window, 'localStorage', {
    configurable:true, get() { throw new DOMException('Storage unavailable', 'SecurityError'); }
  }));
  await quit();
  await visible('[data-s="save-retry"]');
  await action('save-discard');
  await title();
  assert.equal(await run(() => !!window.__hc.app.s), false);
  await page.reload();
  await title();
  assert.equal(await run(() => localStorage.hc_save_v1), retained);
  console.log('PASS  Complete storage denial allows leaving without disturbing the last save');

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

  const races = Number(process.env.SAVE_RACES ?? 1);
  assert.ok(Number.isSafeInteger(races) && races > 0);
  for (const fallback of [false, true]) {
    await saveRaw(JSON.stringify(saved));
    const peer = await browser.newPage();
    await peer.goto(url);
    await peer.waitForSelector('[data-s="continue"]');
    await page.bringToFront();
    const players = [page, peer];
    if (fallback) await Promise.all(players.map(p => p.evaluate(() => {
      Object.defineProperty(navigator, 'locks', {configurable:true, value:undefined});
    })));
    // Reuse the sessions so each round starts from the previous winner.
    // A browser may deliver a storage event after a writer releases its lock.
    for (let pair = 1; pair <= races; pair++) {
      await Promise.all(players.map(async p => {
        await p.evaluate(() => document.querySelector('[data-s="continue"]').click());
        await p.waitForFunction(() => !!window.__hc.app.s, {polling:50});
        await p.evaluate(() => document.querySelector('#nav-menu').click());
      }));
      if (!fallback) await holdCheckpoint();
      const ticks = await Promise.all(players.map((p, j) => p.evaluate(j => {
        const {app, step} = window.__hc;
        for (let i = 0; i <= j; i++) step(app.s);
        document.querySelector('[data-a="quit"]').click();
        return app.s.tick;
      }, j)));
      assert.notEqual(ticks[0], ticks[1]);
      if (!fallback) await releaseCheckpoint();
      const results = await Promise.all(players.map(async p => {
        await p.waitForFunction(() => document.querySelector('[data-s="new"],[data-s="save-discard"]'), {polling:50});
        return p.evaluate(() => !!document.querySelector('[data-s="new"]'));
      }));
      assert.equal(results.filter(Boolean).length, 1, 'Expected one successful save in pair ' + pair);
      const winner = results.indexOf(true);
      const other = players[1-winner];
      await other.waitForFunction(() => document.body.innerText.includes('The save changed in another window'));
      for (const p of players) {
        await p.waitForFunction(t => JSON.parse(localStorage.hc_save_v1)?.tick === t, {polling:40}, ticks[winner]);
      }
      await other.evaluate(() => document.querySelector('[data-s="save-discard"]').click());
    }
    await peer.close();
    await title();
    console.log('PASS  Only one save succeeded per pair', fallback ? 'without Web Locks' : 'with Web Locks', races);
  }

  const base = JSON.stringify(saved);
  // Hold the final write across both ways to leave the results. The still
  // playable checkpoint must never reappear as a new Continue option.
  for (const reload of [false, true]) {
    await saveRaw(base);
    await action('continue');
    await map();
    await holdCheckpoint();
    await run(() => {
      const s = window.__hc.app.s;
      s.over = {winner: 0, type:'prestige', time:s.time, why:'End of the reign'};
    });
    await visible('[data-s="rematch"]');
    if (!reload) {
      await action('title');
      await title();
      assert.equal(await page.$('[data-s="continue"]'), null);
      await releaseCheckpoint();
    }
    await page.reload();
    await title();
    assert.equal(await snapshot(), null, 'a finished reign cannot be resumed');
    assert.equal(await page.$('[data-s="continue"]'), null);
  }
  console.log('PASS  End of reign clears the right save across Title and interrupted reload');
  const damage = [
    ['online state', s => { s.multiplayer = true; }],
    ...['camps', 'sites', 'proj', 'cev', 'fights'].map(field => [field, s => { (s[field] ??= [])[0] = null; }]),
    ['missing loyalty', s => { delete s.kingdoms[0].loyalty; }],
    ['rival population', s => { s.kingdoms[1].pop = '6'; }],
    ['research queue', s => { s.kingdoms[0].rq = ['bad-study']; }],
    ['loyalty breakdown', s => { s.kingdoms[0].rates.parts.loyalty = [null]; }],
    ['diplomacy', s => { s.rel[0][1] = null; }],
    ['construction progress', s => { delete s.buildings[0].prog; }],
    ['attack target', s => { s.buildings[0].swing = {started: 0, impact: 10, ready: 20}; }],
    ['unknown envoy', s => { s.event = {id:'tribute', until:100, data:{from:99}}; }],
    ['counter collision', s => { s.nextId = s.buildings[0].id; }],
    // Both inputs are finite. Only a trial turn reveals the overflowing sum.
    ['income overflow', s => {
      s.tick = 1;
      s.kingdoms[0].res.gold = s.kingdoms[0].rates.net.gold = Number.MAX_VALUE;
    }],
  ];
  for (const [field, corrupt] of damage) {
    const next = JSON.parse(base);
    next.tick++;
    corrupt(next);
    await run((base, next) => {
      localStorage.hc_save_v1 = base;
      localStorage.hc_exit_test = JSON.stringify({base, next});
    }, base, JSON.stringify(next));
    await page.reload();
    await title();
    assert.equal(await run(() => localStorage.hc_save_v1), base, 'Damaged recovery field ' + field);
    assert.equal(await run(() => localStorage.getItem('hc_exit_test')), null);
  }
  await action('continue');
  await map();
  assert.equal(await run(() => window.__hc.app.s.tick), saved.tick);
  assert.equal(await run(() => window.__hc.app.s.kingdoms[0].loyalty), saved.kingdoms[0].loyalty);
  assert.ok(await run(() => {
    const { app, step } = window.__hc;
    for (let i = 0; i < 10; i++) step(app.s);
    return app.s.kingdoms.every(k => Number.isFinite(k.loyalty) && Number.isFinite(k.res.gold));
  }));
  await quit();
  await title();
  console.log('PASS  Corrupt exit data cannot displace a playable checkpoint');
  const missingLoyalty = JSON.parse(base);
  delete missingLoyalty.kingdoms[0].loyalty;
  const bad = ['{','null', JSON.stringify(missingLoyalty), ...[{v:2}, {terrain:[]}, {kingdoms:[null]}, {camps:[null]}, {sites:[null]}, {rubble:[null]}, {log:[null]}, {toasts:[null]}]
    .map(change => JSON.stringify({...saved,...change}))];
  for (const raw of bad) {
    await saveRaw(raw);
    await visible('#save-note');
    assert.equal(await page.$('[data-s="continue"]'), null);
    await page.waitForFunction(() => localStorage.hc_save_v1_unreadable === '{');
    assert.equal(await run(() => localStorage.getItem('hc_save_v1')), raw === '{' ? null : raw);
  }
  console.log('PASS  Damaged and newer saves preserved with an occupied recovery slot');
  // Reload while a save-and-leave request is still waiting for storage.
  // Navigation destroys this document's lock holder and the pending callback.
  await saveRaw(base);
  await action('continue');
  await map();
  await holdCheckpoint();
  const interrupted = await run(() => {
    const {step, app} = window.__hc;
    for (let i = 0; i < 13; i++) step(app.s);
    return app.s.tick;
  });
  await quit();
  await visible('[data-s="save-back"]');
  await page.reload();
  await title();
  assert.equal((await snapshot()).tick, interrupted);
  await action('continue');
  await map();
  assert.equal(await run(() => window.__hc.app.s.tick), interrupted);
  assert.equal(await speed(), 0);
  console.log('PASS  Reload during a delayed departure restores the pending checkpoint');

  // Cancel and re-open before the lock clears. The first erase request must
  // never attach itself to a new confirmation, even for the exact same save.
  await tap('#nav-menu');
  await tap('#menu-settings');
  for (const cancel of ['button', 'escape', 'close']) {
    await holdCheckpoint();
    await tap('#del-ask');
    await wait(400);
    await tap('#del-yes');
    await page.waitForFunction(() => document.querySelector('#del-yes')?.disabled);
    if (cancel === 'close') {
      await action('set-close');
      await map();
    } else {
      if (cancel === 'button') await tap('#del-no');
      else await page.keyboard.press('Escape');
      await tap('#del-ask');
    }
    await releaseCheckpoint();
    assert.equal((await snapshot()).tick, interrupted);
    assert.equal(await run(() => window.__hc.app.s?.tick), interrupted);
    if (cancel !== 'close') {
      assert.equal(await run(() => document.querySelector('#del-yes')?.disabled), false);
      await tap('#del-no');
    } else await map();
  }
  console.log('PASS  Cancel, Back and leaving Settings invalidate queued deletions');
  if (!await run(() => window.__hc.app.tab === 'menu')) await tap('#nav-menu');
  await tap('[data-a="quit"]');
  await title();
  // A reload before the five-second autosave must retain the unsaved tick.
  await saveRaw(JSON.stringify(saved));
  await action('continue');
  await map();
  const live = await run(() => {
    const {step, app} = window.__hc;
    for (let i = 0; i < 5; i++) step(app.s);
    return app.s.tick;
  });
  await page.reload();
  await title();
  assert.equal((await snapshot()).tick, live);
  await action('continue');
  await map();
  assert.equal(await run(() => window.__hc.app.s.tick), live);
  const replacement = JSON.stringify({...saved, seed: saved.seed + 1});
  await run(raw => localStorage.setItem('hc_save_v1', raw), replacement);
  await tap('#nav-menu');
  await tap('#menu-settings');
  await tap('#del-ask');
  await page.waitForFunction(() => document.body.innerText.includes('Nothing was deleted'));
  assert.equal(await page.$('#del-yes'), null);
  assert.equal(await run(() => localStorage.hc_save_v1), replacement);
  console.log('PASS  Reload before autosave and changed save before the erase prompt');
  delete saved.resume;
  await saveRaw(process.env.OLD_SAVE ? fs.readFileSync(process.env.OLD_SAVE, 'utf8') : JSON.stringify(saved));
  await action('continue');
  await map();
  await quit();
  await title();
  await run(() => {
    localStorage.setItem('hc_reigns_v1', '[]');
    localStorage.hc_save_v1_2 = localStorage.hc_save_v1;
  });
  await page.reload();
  await title();
  await tap('#title-settings');
  await tap('#del-ask');
  await tap('#del-no');
  assert.ok(await snapshot());
  await tap('#del-ask');
  await wait(400);
  const updated = JSON.stringify(saved);
  await run(raw => localStorage.setItem('hc_save_v1_2', raw), updated);
  await tap('#del-yes');
  await page.waitForFunction(() => document.body.innerText.includes('Nothing was deleted'));
  assert.equal(await run(() => localStorage.hc_save_v1_2), updated);
  await action('set-close');
  await title();
  await visible('[data-s="continue"]');
  await tap('#title-settings');
  await tap('#del-ask');
  await wait(400);
  await tap('#del-yes');
  await page.waitForFunction(() => !localStorage.getItem('hc_save_v1'));
  assert.deepEqual(await run(() => Object.keys(localStorage).filter(k => k.startsWith('hc_'))), []);
  const revisionCount = await run(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('hc_coordination');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const count = db.transaction('gate').objectStore('gate').count();
      count.onsuccess = () => resolve(count.result);
      count.onerror = () => reject(count.error);
      db.close();
    };
  }));
  assert.equal(revisionCount, 0, 'Erase must clear the shared revision');
  assert.deepEqual(uncached, []);
  assert.deepEqual(errors, []);
  console.log('PASS  v1 resume, stale erase protection, delete cancellation and erasure, zero runtime errors');
} finally {
  await browser?.close();
  await server.close();
}
