// QA harness: drives the BUILT game (dist/) in headless Chrome at phone size with real touch input.
// DIST=/path/to/build serves a build other than ./dist (so several people can test their own builds at once).
// Usage: PORT=4301 VW=390 VH=844 DPR=2 OUT=/tmp/qa/x node scripts/qa.mjs path/to/script.mjs
// VIEW=2d (default), 3d (WebGL 2 via SwiftShader), or fallback (request 3D without WebGL).
// The script default-exports async (api) => {...}. See QA.md for the api.
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
import fs from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const viewMode = process.env.VIEW || '2d';
if (!['2d', '3d', 'fallback'].includes(viewMode)) throw new Error('Set VIEW to 2d, 3d, or fallback');
const webgl = viewMode === '3d' || (viewMode === '2d' && process.env.HERO_GL === '1');
const graphics = webgl ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : ['--disable-gpu', '--disable-webgl'];
const MOUSE = process.env.INPUT === 'mouse'; // INPUT=mouse: a desktop browser (no touch, real mouse and keyboard)
const PORT = +(process.env.PORT || 4173), VW = +(process.env.VW || 390), VH = +(process.env.VH || 844), DPR = +(process.env.DPR || 2), OUT = process.env.OUT || '/tmp/qa/out';
fs.mkdirSync(OUT, { recursive: true });
const executablePath = process.env.CHROME_PATH || process.env.CHROME || process.env.PUPPETEER_EXECUTABLE_PATH ||
  ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => fs.existsSync(p));
if (!executablePath) throw new Error('Set CHROME_PATH to your Chrome or Chromium executable.');
if (!process.argv[2]) throw new Error('Pass the path to a QA script, e.g. scripts/e2e.mjs');
const mod = await import(pathToFileURL(resolve(process.argv[2])).href);
const server = await preview({ build: { outDir: process.env.DIST || 'dist' }, preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
const browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox', ...graphics, '--mute-audio', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: VW, height: VH, deviceScaleFactor: DPR, hasTouch: !MOUSE, isMobile: !MOUSE });
if (process.env.THROTTLE) { const c = await page.createCDPSession(); await c.send('Emulation.setCPUThrottlingRate', { rate: +process.env.THROTTLE }); }
const errors = []; page.on('pageerror', e => errors.push('PAGEERR ' + e.message)); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
// The score cancels a track it no longer needs, as when the season turns mid-download. Any other failure counts.
const dropped = r => r.failure()?.errorText === 'net::ERR_ABORTED' && r.url().includes('/assets/music/');
page.on('requestfailed', r => { if (dropped(r)) console.log('Music download cancelled'); else errors.push('REQFAIL ' + r.url()); }); page.on('response', r => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
await page.goto(`http://localhost:${PORT}/?view=${viewMode === '2d' ? '2d' : '3d'}`, { waitUntil: mod.waitUntil || 'networkidle0', timeout: webgl ? 90000 : 30000 });
const wait = ms => new Promise(r => setTimeout(r, ms));
// The game projects to the local map. Pointer events use viewport coordinates.
const tilePoint = (tx, ty) => page.evaluate((tx, ty) => {
  const [x, y] = window.__hc.project(tx + 0.5, ty + 0.5);
  const { left, top } = document.getElementById('c').getBoundingClientRect();
  return [left + x, top + y];
}, tx, ty);
// Dispatch at finger speed, independent of the frame rate. Waiting on each move's
// render acknowledgement can turn a swipe into a long press under SwiftShader.
const swipe = async (steps, points) => {
  const client = await page.createCDPSession();
  const send = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
  try {
    await Promise.all(Array.from({ length: steps + 1 }, async (_, i) => {
      if (i) await wait(i * 16);
      await send(i ? 'touchMove' : 'touchStart', points(i / steps));
    }));
    await send('touchEnd', []);
  } finally { await client.detach(); }
  await wait(250);
};
// Layout tests resize within a journey. Always compare with the current viewport.
const offscreen = ({x, y}) => {
  const { width, height } = page.viewport();
  return x < 0 || x >= width || y < 0 || y >= height;
};
const api = {
  page, wait, errors, VW, VH, viewMode,
  shot: async n => { await page.screenshot({ path: `${OUT}/${n}.png` }); return `${OUT}/${n}.png`; },
  // centre of an element, or null if missing / zero-size
  rect: sel => page.evaluate(sel => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, left: r.left } : null; }, sel),
  // real tap at the element's current position WITHOUT scrolling it into view (like a user: if it is off-screen, the tap misses)
  tapSel: async (sel, opts = {}) => { const b = await api.rect(sel); if (!b) { errors.push('MISSING ' + sel); return false; } if (!opts.allowOffscreen && offscreen(b)) { errors.push('OFFSCREEN ' + sel + ' at ' + Math.round(b.x) + ',' + Math.round(b.y)); return false; } await (MOUSE ? page.mouse.click(b.x, b.y) : page.touchscreen.tap(b.x, b.y)); await wait(opts.wait ?? 150); return true; },
  tapXY: async (x, y) => { await (MOUSE ? page.mouse.click(x, y) : page.touchscreen.tap(x, y)); await wait(150); },
  tapTile: async (tx, ty) => { const p = await tilePoint(tx, ty); await (MOUSE ? page.mouse.click(p[0], p[1]) : page.touchscreen.tap(p[0], p[1])); await wait(150); return p; },
  // one-finger drag with real touch events (use this to scroll lists and pan the map)
  drag: async (x1, y1, x2, y2, steps = 12) => {
    if (!MOUSE) return swipe(steps, f => [{ id: 1, x: x1 + (x2 - x1) * f, y: y1 + (y2 - y1) * f }]);
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x2, y2, { steps });
    await page.mouse.up();
    await wait(250);
  },
  // two-finger pinch via CDP (scale>1 zooms in)
  pinch: async (cx, cy, scale) => {
    if (MOUSE) return api.wheel(cx, cy, scale > 1 ? -240 : 240);
    return swipe(10, f => {
      const d = 60 * (1 + (scale - 1) * f);
      return [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }];
    });
  },
  // fast-forward the simulation by N game seconds (not a user action: say so when you use it)
  ff: secs => page.evaluate(secs => { const s = window.__hc.app.s; for (let i = 0; i < secs * 5 && s && !s.over; i++) window.__hc.step(s); }, secs),
  state: () => page.evaluate(() => { const a = window.__hc.app, s = a.s; if (!s) return { screen: document.getElementById('screen').className, noGame: true }; const k = s.kingdoms[0]; return { t: Math.round(s.time), tut: s.tut, tab: a.tab, place: a.place, selB: a.selB, selC: a.selC, order: a.order, speed: a.speed, cam: a.cam, res: Object.fromEntries(Object.entries(k.res).map(([r, v]) => [r, Math.round(v)])), pop: k.pop, cap: k.rates.popCap, loyalty: Math.round(k.loyalty), era: k.era, techs: k.techs, researching: k.researching, buildings: s.buildings.filter(b => b.owner === 0).map(b => b.type + '@' + b.x + ',' + b.y), companies: s.companies.filter(c => c.owner === 0).map(c => ({ id: c.id, type: c.type, order: c.order.kind, hp: Math.round(c.hp) })), event: s.event && s.event.id, amb: s.amb, over: s.over, war: s.war[0], hx: k.hx, hy: k.hy, w: s.w, h: s.h }; }),
  evalJs: (fn, ...args) => page.evaluate(fn, ...args),
  // layout audit of everything tappable that is currently rendered: too small, off-screen, or covered by something else
  audit: () => page.evaluate(() => { const out = []; const vw = innerWidth, vh = innerHeight;
    const pageOn = document.getElementById('screen').classList.contains('on'); // a full-screen page hides the HUD beneath it
    for (const el of document.querySelectorAll('[data-a],[data-s],[data-orbit],input')) { if (pageOn && !el.closest('#screen')) continue; const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const id = (el.dataset.a || el.dataset.s || el.id || el.tagName) + ' "' + (el.textContent || '').trim().slice(0, 24) + '"'; const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const scroller = el.closest('#sheet,.cards,#screen,.timeline,.pinfo,.kchips'); const inView = cx >= 0 && cx <= vw && cy >= 0 && cy <= vh; let clipped = false; for (let a = el.parentElement; a; a = a.parentElement) if (a.matches('#sheet,.cards,#screen,.timeline,.pinfo,.kchips')) { const sr = a.getBoundingClientRect(); if (cy < sr.top || cy > sr.bottom || cx < sr.left || cx > sr.right) clipped = true; } if (clipped) continue; // scrolled out of its panel: not on screen, not covered
      if (r.width < 44 || r.height < 44) out.push({ id, issue: 'small', w: Math.round(r.width), h: Math.round(r.height) });
      if (!inView) { if (!scroller) out.push({ id, issue: 'offscreen-not-scrollable', x: Math.round(cx), y: Math.round(cy) }); continue; }
      const top = document.elementFromPoint(cx, cy); if (top && top !== el && !el.contains(top) && !top.contains(el)) out.push({ id, issue: 'covered-by', by: (top.id || top.className || top.tagName).toString().slice(0, 30) }); }
    for (const el of document.querySelectorAll('#app *')) { const cs = getComputedStyle(el); const fs = parseFloat(cs.fontSize); if (el.children.length === 0 && (el.textContent || '').trim() && fs < 11.5 && el.getBoundingClientRect().width) out.push({ id: (el.textContent || '').trim().slice(0, 24), issue: 'tiny-text', px: fs }); }
    return out; }),
  // does a real finger drag scroll this element? returns scroll delta in px
  scrollTest: async (sel, axis = 'y') => { const b = await api.rect(sel); if (!b) return { missing: true }; const before = await page.evaluate((sel) => { const e = document.querySelector(sel); return [e.scrollTop, e.scrollLeft, e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth]; }, sel); const y = Math.min(VH - 80, Math.max(60, b.y)); if (axis === 'y') await api.drag(b.x, y + 60, b.x, y - 120); else await api.drag(Math.min(VW - 30, b.x + 120), b.y, Math.max(30, b.x - 120), b.y); const after = await page.evaluate((sel) => { const e = document.querySelector(sel); return [e.scrollTop, e.scrollLeft]; }, sel); return { scrollableBy: axis === 'y' ? before[2] : before[3], moved: axis === 'y' ? after[0] - before[0] : after[1] - before[1] }; },
  // mouse and keyboard (work in both modes; INPUT=mouse launches without touch so the page sees a desktop browser)
  click: async (sel, opts = {}) => { const b = await api.rect(sel); if (!b) { errors.push('MISSING ' + sel); return false; } if (!opts.allowOffscreen && offscreen(b)) { errors.push('OFFSCREEN ' + sel + ' at ' + Math.round(b.x) + ',' + Math.round(b.y)); return false; } await page.mouse.move(b.x, b.y); await page.mouse.click(b.x, b.y, { button: opts.button || 'left' }); await wait(opts.wait ?? 150); return true; },
  clickXY: async (x, y, opts = {}) => { await page.mouse.move(x, y); await page.mouse.click(x, y, { button: opts.button || 'left' }); await wait(opts.wait ?? 150); },
  rclick: async (x, y) => api.clickXY(x, y, { button: 'right' }),
  clickTile: async (tx, ty, opts = {}) => { const p = await tilePoint(tx, ty); await api.clickXY(p[0], p[1], opts); return p; },
  hover: async (x, y) => { await page.mouse.move(x, y, { steps: 3 }); await wait(120); },
  wheel: async (x, y, dy) => { await page.mouse.move(x, y); await page.mouse.wheel({ deltaY: dy }); await wait(150); },
  key: async (k, opts = {}) => { if (opts.hold) { await page.keyboard.down(k); await wait(opts.hold); await page.keyboard.up(k); } else await page.keyboard.press(k); await wait(opts.wait ?? 150); },
  // mouse drag with a button (button 'left' | 'middle' | 'right') and an optional held key (Shift for a drag-box)
  mdrag: async (x1, y1, x2, y2, opts = {}) => { if (opts.key) await page.keyboard.down(opts.key); await page.mouse.move(x1, y1); await page.mouse.down({ button: opts.button || 'left' }); for (let i = 1; i <= 12; i++) { await page.mouse.move(x1 + (x2 - x1) * i / 12, y1 + (y2 - y1) * i / 12); await wait(16); } await page.mouse.up({ button: opts.button || 'left' }); if (opts.key) await page.keyboard.up(opts.key); await wait(250); },
  fps: async (ms = 3000) => page.evaluate(ms => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(Math.round(n / (performance.now() - t0) * 1000)); }; requestAnimationFrame(f); }), ms),
};
try { await mod.default(api); } catch (e) { errors.push('SCRIPT ' + e.stack); }
if (errors.length) {
  console.error('Failed test screenshot:', await api.shot('failure').catch(() => 'unavailable'));
  process.exitCode = 1;
}
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no page errors');
await browser.close(); await server.close();
