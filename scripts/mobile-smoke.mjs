// Invoked by mobile-preflight.mjs --smoke. Chromium runs the shipped JS
// bridge. Only the native endpoints and their callbacks are simulated.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import puppeteer from 'puppeteer-core';

const mime = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

function simulateNative(platform) {
  window.WEBVIEW_SERVER_URL = location.origin;
  window.Capacitor = { PluginHeaders: [
    { name: 'App', methods: [{ name: 'addListener' }, { name: 'minimizeApp', rtype: 'promise' }] },
    { name: 'Haptics', methods: [{ name: 'impact', rtype: 'promise' }] },
  ] };
  const listeners = new Map();
  window.calls = [];
  function postMessage(message) {
    const { pluginId, methodName, options, callbackId } = typeof message === 'string' ? JSON.parse(message) : message;
    if (pluginId === 'App' && methodName === 'addListener') listeners.set(options.eventName, callbackId);
    else {
      window.calls.push(pluginId + '.' + methodName);
      window.Capacitor.fromNative({ callbackId, success: true, data: {} });
    }
  }
  if (platform === 'ios') window.webkit = { messageHandlers: { bridge: { postMessage } } };
  else window.androidBridge = { postMessage };
  window.fireApp = name => {
    if (!listeners.has(name)) throw Error('Missing App listener for ' + name);
    window.Capacitor.fromNative({ callbackId: listeners.get(name), success: true, data: {} });
  };
  navigator.serviceWorker.register = () => {
    window.calls.push('serviceWorker.register');
    throw Error('Native launch attempted to register a service worker');
  };
}

async function exercise(page, assets, platform, bridge, view, width, height) {
  // Software WebGL startup can exceed the default navigation budget on shared CI.
  page.setDefaultNavigationTimeout(120000);
  const issues = [];
  page.on('pageerror', error => issues.push(error.message));
  await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.setCacheEnabled(false);
  await page.setOfflineMode(true);
  await page.setRequestInterception(true);
  page.on('request', async req => {
    try {
      const url = new URL(req.url());
      if (['blob:', 'data:'].includes(url.protocol)) return await req.continue();
      const file = resolve(assets, decodeURIComponent(url.pathname.slice(1)) || 'index.html');
      if (url.origin !== 'https://localhost' || !file.startsWith(assets + sep) || !existsSync(file)) {
        issues.push('Unbundled request ' + url);
        return await req.abort();
      }
      await req.respond({ contentType: mime[extname(file)] || 'application/octet-stream', body: readFileSync(file) });
    } catch (error) { issues.push(error.message); }
  });
  await page.evaluateOnNewDocument(simulateNative, platform);
  await page.evaluateOnNewDocument(bridge);
  const tap = async selector => {
    const button = await page.waitForSelector(selector, { visible: true });
    await button.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await button.tap();
  };
  const press = name => tap('[data-s="' + name + '"]');
  try {
    await page.goto('https://localhost/?view=' + view, { waitUntil: 'load' });
    await press('about');
    assert.equal(await page.evaluate(() => window.Capacitor.getPlatform()), platform);
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    assert.match(await page.$eval('#offline-status', el => el.textContent), /Ready for offline play/);
    await press('privacy');
    await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('h1')?.textContent.includes('Privacy'));
    if (platform === 'android') {
      await page.evaluate(() => { window.fireApp('backButton'); window.fireApp('backButton'); window.fireApp('backButton'); });
      await page.waitForFunction(() => window.calls.includes('App.minimizeApp'));
    } else {
      await press('privacy-close');
      await press('about-close');
    }
    await press('settings');
    await tap('#set-haptics');
    await tap('#set-haptics');
    await page.waitForFunction(() => window.calls.includes('Haptics.impact'));
    await press('set-close');
    await press('new');
    await page.$eval('#seed', input => { input.value = '1739'; });
    for (const name of ['tut:0', 'start', 'brief-go']) await press(name);
    await page.waitForFunction(() => window.__hc.app.s?.seed === 1739 && window.__hc.app.s.time > 0);
    if (view === '3d') await page.waitForFunction(() => !!window.__hc.view.world, { timeout: 60000 });
    assert.equal(await page.evaluate(() => window.__hc.app.settings.three), view === '3d');
    await page.evaluate(() => window.fireApp('pause'));
    await page.waitForFunction(() => window.__hc.app.speed === 0 && JSON.parse(localStorage.getItem('hc_save_v1'))?.time === window.__hc.app.s.time);
    await page.evaluate(() => window.fireApp('resume'));
    await page.waitForFunction(() => window.__hc.app.speed > 0);
    assert.equal(await page.evaluate(() => window.calls.includes('serviceWorker.register')), false);
    await page.reload({ waitUntil: 'load' });
    await press('continue');
    await page.waitForFunction(() => window.__hc.app.s?.seed === 1739 && !document.querySelector('#screen.on'));
    assert.deepEqual(issues, []);
    console.log(`Offline Chromium · ${platform} bridge simulation · ${width}×${height} ${view} · privacy, haptics request, start, pause, resume and reload passed`);
  } catch (error) {
    console.error(platform, width, height, view, issues);
    throw error;
  }
}

export async function smoke(work, projects) {
  const executablePath = process.env.CHROME_PATH || process.env.CHROME || process.env.PUPPETEER_EXECUTABLE_PATH ||
    ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
  assert(executablePath, 'Set CHROME_PATH to a local Chrome or Chromium executable');
  const browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox', '--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  try {
    for (const [platform, view, w, h] of [['ios', '2d', 390, 844], ['ios', '3d', 1024, 768],
      ['android', '3d', 412, 915], ['android', '2d', 960, 600]]) {
      const context = await browser.createBrowserContext();
      const path = platform === 'ios' ? 'ios/Sources/Capacitor' : 'android/capacitor/src/main';
      const bridge = readFileSync(join(work, 'node_modules/@capacitor', path, 'assets/native-bridge.js'), 'utf8');
      await exercise(await context.newPage(), join(work, projects[platform], 'public'), platform, bridge, view, w, h);
      await context.close();
    }
  } finally { await browser.close(); }
}
