// Dev helper: drive the built game at phone size with real touch events and take screenshots.
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
const server = await preview({ preview: { port: 4173, strictPort: true }, logLevel: 'silent' });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu', '--mute-audio', '--no-proxy-server'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const errors = []; page.on('pageerror', e => errors.push('PAGEERR ' + e.message)); page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text()); });
await page.goto('http://localhost:4173/', { waitUntil: 'networkidle0' });
const wait = ms => new Promise(r => setTimeout(r, ms));
const shot = async n => { await page.screenshot({ path: `/tmp/shots/${n}.png` }); };
const tapSel = async sel => { const b = await page.evaluate(sel => { const el = document.querySelector(sel); if (!el) return null; el.scrollIntoView({ block: 'nearest', inline: 'center' }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; }, sel); if (!b) { errors.push('MISSING ' + sel); return false; } await page.touchscreen.tap(b.x, b.y); await wait(120); return true; };
const tapTile = async (tx, ty) => { const p = await page.evaluate((tx, ty) => { const a = window.__hc.app; return [((tx + 0.5) * 64 - a.cam.x) * a.cam.z, ((ty + 0.5) * 64 - a.cam.y) * a.cam.z]; }, tx, ty); await page.touchscreen.tap(p[0], p[1]); await wait(150); };
const ff = async secs => page.evaluate(secs => { const s = window.__hc.app.s; for (let i = 0; i < secs * 5 && !s.over; i++) window.__hc.step(s); }, secs);
const mod = await import(process.argv[2]);
try { await mod.default({ page, wait, shot, tapSel, tapTile, ff, errors }); } catch (e) { errors.push('SCRIPT ' + e.stack); }
console.log(errors.length ? errors.join('\n') : 'no errors');
await browser.close(); await server.close(); process.exit(0);
