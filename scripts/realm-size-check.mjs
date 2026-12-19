// PORT=7823 OUT=/tmp/realms node scripts/realm-size-check.mjs
// Set DIST to test another build and BASELINE=1 to compare the previous single-list layout.
// Use four private profiles. Only read game state, never inject orders.
import {readyRoom} from './ready-room.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const port = Number(process.env.PORT || 7823);
const baseline = process.env.BASELINE === '1';
const out = process.env.OUT || fs.mkdtempSync(join(tmpdir(), 'hc-realms-'));
fs.mkdirSync(out, { recursive: true });
const players = [
  [320, 568, 'WyntergreenWhitewood'],
  [844, 390, 'Isolde'],
  [1024, 768, 'Ronan'],
  [1280, 830, 'Edmund']
];
const pages = [], errors = [];
const match = key => `[data-match="${key}"]`;
const room = key => `[data-room="${key}"]`;
const scroll = '.mh-scores .mh-scroll';
const shot = (p, label) => p.screenshot({ path: join(out, `${p.viewport().width}-${label}.png`) });
const all = fn => Promise.all(pages.map(fn));

// Tap the actual center. Do not implicitly scroll gameplay controls into view.
async function tap(p, selector, reveal = false) {
  await p.waitForSelector(selector, { visible: true });
  const [x, y, hit] = await p.$eval(selector, (el, reveal) => {
    if (reveal) el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    return [x, y, !el.disabled && el.contains(document.elementFromPoint(x, y))];
  }, reveal);
  assert(hit, `${p.viewport().width} ${selector} unreachable at ${x},${y}`);
  if (p.viewport().hasTouch) await p.touchscreen.tap(x, y);
  else await p.mouse.click(x, y);
}

async function enter(browser, seat, invite) {
  const [width, height, name] = players[seat];
  const context = await browser.createBrowserContext();
  const p = await context.newPage();
  pages.push(p);
  p.on('pageerror', e => errors.push([width, e.message]));
  p.on('response', r => { if (r.status() >= 400) errors.push([width, r.status(), new URL(r.url()).pathname]); });
  await p.setViewport({ width, height, isMobile: seat !== 3, hasTouch: seat !== 3 });
  const url = new URL(`http://localhost:${port}/?view=2d`);
  if (invite) {
    url.pathname = '/multiplayer';
    url.hash = 'join=' + invite;
  }
  await p.goto(url.href);
  await p.waitForSelector('#boot', { hidden: true });
  if (!invite) await tap(p, '#multiplayer', true);
  await p.waitForSelector('#seat-name', { visible: true });
  await p.type('#seat-name', name);
  await tap(p, room(invite ? 'join' : 'host'), true);
  return p;
}

async function checkSheet(p, label) {
  const { width } = p.viewport();
  if (!baseline) {
    // ResizeObserver updates the shortcut state after a rules disclosure or rotation.
    await p.waitForFunction(() => {
      const list = document.querySelector('.mh-scores .mh-scroll');
      const cue = document.querySelector('.mh-legend .mh-cue');
      const limit = list.scrollHeight - list.clientHeight;
      return cue?.hidden === (limit <= 2) &&
        document.querySelector('[data-match="side:enemy"]')?.disabled === (cue.hidden && !list.classList.contains('mh-paged')) &&
        (cue.hidden || cue.textContent.includes(list.scrollTop >= limit - 2 ? '↑' : '↓'));
    }, { timeout: 4000 });
  }
  const metrics = await p.$eval(scroll, list => {
    const panel = list.closest('.mh-sheet');
    const r = panel.getBoundingClientRect();
    const clips = [...panel.querySelectorAll('button,.mh-entry,.mh-rules,.mh-scroll,.mh-legend')]
      .filter(el => el.scrollWidth > el.clientWidth + 1 || (el.tagName === 'BUTTON' && el.scrollHeight > el.clientHeight + 1))
      .map(el => el.dataset.match || el.className);
    const jumps = [...list.querySelectorAll('[data-match^="jump:"]')];
    return {
      inside: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
      clips, rows: jumps.length, name: jumps[0]?.innerText,
      offset: list.scrollTop, overflow: list.scrollHeight - list.clientHeight,
      pings: list.querySelectorAll('[data-match^="ping:"]').length,
      allies: list.querySelectorAll('[data-match^="treaty:"]').length
    };
  });
  console.log(width, label, metrics.offset, 'of', metrics.overflow, 'px');
  assert(metrics.inside, `${width} sheet outside viewport`);
  assert.deepEqual(metrics.clips, [], `${width} clipped controls`);
  assert.equal(metrics.rows, 8);
  assert.equal(metrics.pings, 8);
  assert.equal(metrics.allies, 3);
  assert(metrics.name.includes(players[0][2]), 'Long commander name');
  await shot(p, label);
  return metrics;
}

async function scrollToEnd(p) {
  const { x, y, dy } = await p.$eval(scroll, list => {
    const r = list.getBoundingClientRect();
    return { x: r.x + r.width / 3, y: r.bottom - 16, dy: r.height - 32 };
  });
  for (let n = 0; n < 8; n++) {
    if (await p.$eval(scroll, el => el.scrollHeight - el.clientHeight - el.scrollTop <= 2)) return;
    if (p.viewport().hasTouch) {
      await p.touchscreen.touchStart(x, y);
      for (let step = 1; step <= 5; step++) await p.touchscreen.touchMove(x, y - dy * step / 5);
      await p.touchscreen.touchEnd();
    } else {
      await p.mouse.move(x, y);
      await p.mouse.wheel({ deltaY: dy });
    }
    await wait(250);
  }
  assert.fail(`${p.viewport().width} could not scroll to last realm`);
}

async function realms(p, seat) {
  await p.waitForFunction(() => window.__hc?.app.s?.tick >= 3);
  assert.deepEqual(await p.evaluate(() => {
    const { s, onlineSeat } = __hc.app;
    return [onlineSeat, s.coop, s.kingdoms.filter(k => k.human).length, s.kingdoms.length];
  }), [seat, true, 4, 8]);
  await tap(p, '.mh-dock ' + match('scores'));
  await p.waitForSelector(scroll, { visible: true });
  const { overflow } = await checkSheet(p, 'realms');
  if (!baseline && seat >= 1) assert.equal(overflow, 0, 'All eight realms should fit at tablet and desktop sizes');
  await tap(p, match('prestige'));
  await p.waitForSelector('[data-match="prestige"][aria-expanded="true"]');
  await p.waitForSelector('.mh-rules', { visible: true });
  await checkSheet(p, 'prestige');
  if (seat === 1) {
    const original = p.viewport();
    await p.setViewport({ ...original, width: original.height, height: original.width });
    await wait(200);
    await checkSheet(p, 'rotated');
    await p.setViewport(original);
    await wait(200);
  }
  await tap(p, match('prestige'));
  await p.waitForSelector('[data-match="prestige"][aria-expanded="false"]');
  await p.waitForSelector('.mh-rules', { hidden: true });
  if (seat === 0 && !baseline) {
    await tap(p, match('side:enemy'));
    await p.waitForFunction(() => {
      const list = document.querySelector('.mh-scores .mh-scroll');
      const row = document.querySelector('[data-match="jump:4"]').getBoundingClientRect();
      return document.querySelector('[data-match="side:enemy"]').getAttribute('aria-pressed')==='true' &&
        row.width>0 && row.top >= list.getBoundingClientRect().top && row.bottom <= list.getBoundingClientRect().bottom;
    });
  }
  if(!baseline && seat===0){
    const visible=()=>p.$$eval('.mh-sides .mh-realm',buttons=>buttons.filter(b=>b.offsetWidth>0).length);
    assert.equal(await visible(),4);
    await tap(p,match('side:friendly'));
    assert.equal(await visible(),4);
    await tap(p,match('side:enemy'));
    await p.waitForFunction(()=>document.querySelector('[data-match="ping:7"]').offsetWidth>0);
  }
  await scrollToEnd(p);
  await checkSheet(p, 'enemies');
}

const server = await preview({ build: { outDir: process.env.DIST || 'dist' }, preview: { port, strictPort: true }, logLevel: 'error' });
let browser;
try {
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-gpu', '--mute-audio', '--no-proxy-server',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']
  });
  console.log('Private co-op screenshots in', out);
  const host = await enter(browser, 0);
  await tap(host, room('coop'), true);
  for (let i = 1; i < players.length; i++) {
    await host.waitForSelector('#invite');
    const key = await host.$eval('#invite', el => el.value.replaceAll('-', ''));
    await enter(browser, i, key);
    await host.waitForFunction(n => document.querySelectorAll('#room-list li').length === n, {}, i + 1);
  }
  await all(p => p.waitForFunction(() => document.querySelector('#seat-count')?.textContent.includes('4 AI kingdoms')));
  await readyRoom(pages);
  await tap(host, room('start'), true);
  await all(realms);

  // Mark the last AI keep, then follow the received call from a different device.
  const attack = match('ping:7'), follow = match('follow-call:0');
  assert.match(await host.$eval(attack, b => b.textContent), /attack/i);
  await tap(host, attack);
  await host.waitForSelector(attack + ':disabled');
  await all(async (p, seat) => {
    await p.waitForFunction(() => {
      const s = __hc.app.s, sig = s.signals?.[0], target = s.kingdoms[7];
      return sig?.call === 'attack' && sig.x === target.hx && sig.y === target.hy;
    });
    if (seat) await p.waitForSelector(follow, { visible: true });
    await shot(p, 'attack');
  });
  const calls = await all(p => p.evaluate(() => __hc.app.s.signals[0]));
  assert.deepEqual(calls[0].recipients, [1, 2, 3]);
  for (const call of calls.slice(1)) assert.deepEqual(call, calls[0]);
  const guest = pages[1];
  if (!baseline && await guest.$(match('side:friendly')+':enabled')) await tap(guest, match('side:friendly'));
  await tap(guest, follow, baseline);
  await guest.waitForSelector('.mh-pin-attack', { visible: true });
  await guest.waitForSelector(scroll, { hidden: true });
  await shot(guest, 'followed');
  await host.waitForSelector(attack + ':enabled');
  assert(await host.evaluate(() => __hc.app.s.tick - __hc.app.s.signals[0].tick >= 25));

  await tap(guest, match('menu'));
  await tap(guest, match('exit'), true);
  await tap(guest, match('surrender') + ':enabled', true);
  await all(p => p.waitForFunction(() => !__hc.app.s.kingdoms[1].alive && !__hc.app.s.over));
  await guest.waitForSelector('.mh-result', { visible: true });
  assert.equal(await guest.$$eval('.mh-result [data-match^="jump:"]', els => els.length), 8);
  assert.equal(await guest.$('.mh-result [data-match^="ping:"]'), null);
  await host.waitForSelector(match('ping:1'), { hidden: true });
  await host.waitForFunction(()=>!document.querySelector('[data-match="treaty:1"]'));
  if(!baseline){
    assert.equal(await host.$eval(match('side:enemy'),b=>b.getAttribute('aria-pressed')),'true');
    assert(await host.$eval(attack,b=>b.offsetHeight>0),'The selected side stays visible after defeat');
  }
  await shot(guest, 'fallen');
  if (!baseline) {
    // Losing a keep clears its war flags. The spectator still belongs to the human side.
    const statuses = await guest.$$eval('.mh-result .mh-enemy [data-stat^="status"]',
      els => els.map(el => el.textContent));
    assert.equal(statuses.length, 4);
    for (const status of statuses) assert.match(status, /^Enemy\b/, 'AI side after local defeat');
  }
  assert.deepEqual(errors, []);
  console.log('Four human profiles, four AI kingdoms, attack, cooldown and local defeat passed.');
} finally {
  await browser?.close();
  await server.close();
}
