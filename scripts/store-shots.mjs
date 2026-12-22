// Store and manifest screenshots, taken from the real build with the QA harness (see QA.md). Real game UI only: no
// captions are added. Build once, then run once per device (each run takes about a minute in software WebGL):
//   npx vite build --outDir /tmp/qa/shots/dist --emptyOutDir
//   DIST=/tmp/qa/shots/dist PORT=4331 VIEW=3d DEVICE=iphone69 OUT=/tmp/qa/shots node scripts/qa.mjs scripts/store-shots.mjs
// PNGs (no alpha) go to OUT/<device>/. ONLY=title,town limits a run to those shots.
// To fill the realm, the AI plays your seat for some game minutes (not a user action), then hands it back, and
// notification pop-ups are hidden so they do not cover the town. Nothing else is changed.
// Without DEVICE it uses the harness viewport; with SCREENS=public/assets/screens it then also writes the web
// manifest's WebP pictures (use VW=390 VH=844 DPR=2).
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

// CSS size x pixel ratio = the store's pixel size.
const DEVICES = {
  iphone69: [440, 956, 3],          // 1320x2868, iPhone large display
  iphone63: [402, 874, 3],          // 1206x2622, iPhone medium display (the size App Store Connect requires)
  ipad13: [1032, 1376, 2],          // 2064x2752, iPad 13-inch
  'android-phone': [432, 768, 2.5], // 1080x1920, Play phone 9:16
  'android-tablet': [720, 1280, 2], // 1440x2560, Play 7-inch and 10-inch tablet 9:16
};
export const waitUntil = 'domcontentloaded';

export default async ({ page, wait, shot, tapSel, evalJs, errors }) => {
  const device = process.env.DEVICE, only = process.env.ONLY?.split(',');
  if (device && !DEVICES[device]) throw new Error('DEVICE must be one of ' + Object.keys(DEVICES).join(', '));
  if (device) {
    const [width, height, deviceScaleFactor] = DEVICES[device];
    await page.setViewport({ width, height, deviceScaleFactor, hasTouch: true, isMobile: true });
    // Without a graphics chip the game drops to a coarse 3D picture. `ultra` draws what a real phone or tablet draws.
    const url = new URL(page.url()); url.searchParams.set('quality', 'ultra');
    await page.goto(url.href, { waitUntil: 'load', timeout: 120000 });
    mkdirSync(path.join(process.env.OUT || '/tmp/qa/out', device), { recursive: true });
  }
  const out = [];
  const take = async name => {
    if (only && !only.includes(name.slice(2))) return;
    await wait(700);
    const file = await shot(device ? device + '/' + name : name);
    const flat = await sharp(file).removeAlpha().png({ compressionLevel: 9 }).toBuffer();
    await sharp(flat).toFile(file); out.push([name, file]);
  };
  const tap = async selector => {
    await page.waitForSelector(selector, { visible: true, timeout: 60000 });
    await page.$eval(selector, el => el.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
    await tapSel(selector, { wait: 300 });
  };
  const ready = () => page.waitForFunction(() => window.__hc?.app.s && !window.__hc.view.pending, { timeout: 90000 });

  await page.waitForSelector('[data-s="new"]', { visible: true, timeout: 90000 });
  await wait(2500);
  // the iOS and Android apps say this on the button (src/court.ts): the pictures for the stores must too
  if (device) await evalJs(() => { const label = document.querySelector('#multiplayer small'); if (label) label.textContent = 'In the web version'; });
  await take('7-title');
  await tap('[data-s="new"]');
  await page.$eval('#seed', el => { el.value = '1739'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await tap('[data-s="tut:0"]'); await tap('[data-s="start"]'); await tap('[data-s="brief-go"]');
  await ready(); await wait(1500);
  await evalJs(() => {
    const { app, step, center } = window.__hc, s = app.s, k = s.kingdoms[0];
    app.settings.weather = 'clear'; app.settings.light = 'day';
    k.human = false; for (let i = 0; i < 10 * 60 * 5 && !s.over; i++) step(s); k.human = true;
    s.event = null; s.nextEventAt = s.time + 600; center(k.hx, k.hy);
    const style = document.createElement('style'); style.textContent = '#toasts{display:none!important}'; document.head.append(style);
  });
  // let the harvest icons and chapter banners finish before the town is photographed
  await wait(9000); await evalJs(() => { window.__hc.app.s.event = null; }); await wait(1500);
  // a wide screen shows a calamity notice over the map, sometimes a few seconds late: acknowledge it as a player would
  for (let i = 0; i < 6; i++) {
    await evalJs(() => [...document.querySelectorAll('button')].find(b => /So be it/.test(b.textContent) && b.offsetParent)?.click());
    await wait(1500);
  }
  await take('1-town');
  await tap('#nav-build'); await take('3-build'); await tap('#nav-build');
  await tap('#nav-learn'); await take('4-studies'); await tap('#nav-learn');
  await tap('#nav-realm'); await take('5-realm'); await tap('#nav-realm');
  if (!only || only.includes('general') || only.includes('first-person')) {
    // a general struck down while the AI played is back within a minute
    await evalJs(() => { const { app, step } = window.__hc, s = app.s; for (let i = 0; i < 90 * 5 && !(s.generals[0].hp > 0); i++) step(s); s.event = null; });
    await wait(5000);
    await tap('#nav-army'); await tap('#general-open'); await take('6-general');
    if (await page.$('#hero-enter')) {
      await tap('#hero-enter');
      await page.waitForSelector('#hero-layer.field', { visible: true, timeout: 90000 });
      await wait(6000); await take('2-first-person');
    } else errors.push('No first-person button');
  }

  if (process.env.SCREENS && !device) {
    const names = { '7-title': 'title', '1-town': 'town', '3-build': 'build', '5-realm': 'realm' };
    for (const [name, file] of out) if (names[name]) {
      await sharp(file).resize(780, 1688).webp({ quality: 84, effort: 6 }).toFile(path.join(process.env.SCREENS, names[name] + '.webp'));
    }
  }
};
