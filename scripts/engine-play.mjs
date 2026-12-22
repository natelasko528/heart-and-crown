// VIEW=2d DPR=1 node scripts/qa.mjs scripts/engine-play.mjs — a newer save keeps its slot; a clock that keeps failing stops with a plain card.
import assert from 'node:assert/strict';
import fs from 'node:fs';
export default async ({ page, wait, shot, evalJs, tapSel, errors }) => {
  const newRealm = async () => {
    for (const s of ['new', 'tut:0', 'start', 'brief-go']) { await page.waitForSelector(`[data-s="${s}"]`, { visible: true }); await evalJs(s => document.querySelector(`[data-s="${s}"]`).click(), s); await wait(250); }
    await page.waitForFunction(() => window.__hc.app.s && !document.querySelector('#screen.on') && localStorage.hc_save_v1, { timeout: 60000 });
  };
  // Offline extras: what the first visit fetched before the worker took over is kept, the rest comes from Settings.
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, { timeout: 90000 });
  await newRealm(); await wait(4000);
  const saved = () => evalJs(async () => { const names = (await caches.keys()).filter(k => k.startsWith('hc-')); const out = []; for (const k of names) for (const r of await (await caches.open(k)).keys()) out.push([k, r.url]); return out; });
  const used = await evalJs(() => performance.getEntriesByType('resource').map(e => e.name).filter(n => /miniatures\/|\/music\//.test(n)));
  const cached = new Set((await saved()).map(x => x[1]));
  assert.deepEqual(used.filter(u => !cached.has(u)), [], 'extras used on the first visit are saved');
  await page.reload(); await page.waitForSelector('[data-s="new"]');
  await evalJs(() => document.querySelector('[data-s="settings"]').click());
  await page.waitForFunction(() => /offline play \(\d+ MB\)/.test(document.querySelector('#offline-all')?.textContent ?? ''), { timeout: 30000 });
  await evalJs(() => document.querySelector('#offline-all').scrollIntoView({ block: 'center' })); await shot('offline-row');
  await evalJs(() => document.querySelector('#offline-all').click());
  await page.waitForFunction(() => /Everything is saved/.test(document.querySelector('#offline-extras').textContent), { timeout: 90000 });
  await shot('offline-done');
  // A newer build installs: everything saved before is carried into its cache, so it stays playable offline.
  const worker = (process.env.DIST || 'dist') + '/sw.js', original = fs.readFileSync(worker, 'utf8');
  try {
    const count = (await saved()).length;
    fs.writeFileSync(worker, original.replace(/const VERSION = "?'?\w{4}/, m => m.slice(0, -4) + 'next'));
    await evalJs(async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg.update(); });
    await page.waitForFunction(async () => { const r = await navigator.serviceWorker.getRegistration(); return !r.installing && (await caches.keys()).some(k => k.includes('|next')); }, { timeout: 90000, polling: 500 });
    await wait(1500);
    const next = (await saved()).filter(x => x[0].includes('|next'));
    assert.ok(next.length >= count, 'the update kept ' + next.length + ' of ' + count);
  } finally { fs.writeFileSync(worker, original); }
  await evalJs(() => localStorage.clear()); await page.reload(); await page.waitForSelector('[data-s="new"]');
  await newRealm();
  // A save written by a later build.
  const raw = await evalJs(() => JSON.stringify({ ...JSON.parse(localStorage.hc_save_v1), content: 999 }));
  assert.ok(await evalJs(() => JSON.parse(localStorage.hc_save_v1).content >= 1), 'saves are stamped');
  await evalJs(raw => localStorage.setItem('hc_save_v1', raw), raw);
  await page.reload(); await page.waitForSelector('[data-s="new"]'); await wait(600);
  assert.match(await evalJs(() => document.body.innerText), /Update the game to continue this reign/);
  assert.equal(await evalJs(() => localStorage.hc_save_v1), raw, 'the newer save is left as it was');
  assert.equal(await evalJs(() => localStorage.hc_save_v1_unreadable ?? null), null);
  await shot('newer-save');
  await evalJs(() => localStorage.clear()); await page.reload();
  // The clock throws on every step: the game stops, keeps a copy and leaves the last checkpoint alone.
  await newRealm(); await wait(800);
  const good = await evalJs(() => localStorage.hc_save_v1);
  await evalJs(() => { const s = window.__hc.app.s; window.__keep = s.kingdoms; Object.defineProperty(s, 'time', { get() { return 0; }, set() { throw new Error('qa: broken clock'); }, enumerable: true, configurable: true }); window.__hc.app.speed = 3; });
  await page.waitForSelector('#problem', { timeout: 30000 });
  assert.equal(await evalJs(() => localStorage.hc_save_v1), good, 'no autosave after the clock failed');
  assert.ok(await evalJs(() => !!localStorage.hc_save_v1_recovery), 'recovery copy');
  await shot('problem-card');
  await tapSel('#problem-title-back', { wait: 600 });
  await page.waitForSelector('[data-s="continue"]');
  assert.equal(await evalJs(() => !!document.querySelector('#problem')), false);
  for (let i = errors.length - 1; i >= 0; i--) if (errors[i].includes('qa: broken clock')) errors.splice(i, 1); // the failure this test causes
  console.log('PASS  newer saves are kept and named; a failing clock shows the problem card');
};
