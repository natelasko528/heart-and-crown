// Drive the built game with real touch or mouse + keyboard input. Use a fresh browser profile.
// Run with: node scripts/qa.mjs scripts/e2e.mjs
import assert from 'node:assert/strict';
import { checkPhoneHud } from './hud-check.mjs';

// Interact from the title screen before background preloading has finished, like a player.
export const waitUntil = 'load';
export default async function play({ page, evalJs, state, shot, rect, wait, tapSel, tapXY, drag, key, pinch, rclick, ff, VW, VH, viewMode }) {
  const mouse = process.env.INPUT === 'mouse';
  const depth = viewMode === '3d';
  const phone = VW < 600;
  const log = (...args) => console.log(mouse ? '[desktop]' : '[phone]', ...args);
  const seed = '1739';
  const screen = name => '[data-s="' + name + '"]';
  // The engine caps simulation time per frame. Allow for software rendering in the 3D run.
  const until = (fn, ...args) => page.waitForFunction(fn, { timeout: depth ? 60000 : 15000 }, ...args);
  const nextPaint = () => evalJs(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const tap = async sel => {
    await page.waitForSelector(sel, { visible: true, timeout: 10000 });
    // Scroll as needed inside the panel, then check that the target is actually hittable.
    const moved = await page.$eval(sel, el => {
      const before = el.getBoundingClientRect();
      // Reserve room for the sheet's sticky heading and for rows which expand
      // as the panel finishes opening on a short phone.
      const block = el.closest('#sheet') && !el.closest('h2') ? 'center' : 'nearest';
      el.scrollIntoView({ block, inline: 'nearest', behavior: 'instant' });
      const after = el.getBoundingClientRect();
      return before.x !== after.x || before.y !== after.y;
    });
    if (moved) await nextPaint();
    await until(selector => {
      const el = document.querySelector(selector);
      if (!el || el.disabled) return false;
      const { x, y, width, height } = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(x + width/2, y + height/2));
    }, sel).catch(async err => {
      const details = await page.$eval(sel, el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        const hit = document.elementFromPoint(x + width/2, y + height/2);
        return { x, y, disabled: el.disabled, inert: el.closest('[inert]')?.id, coveredBy: hit?.id || hit?.tagName };
      }).catch(() => null);
      throw new Error('Cannot reach ' + sel + ' ' + JSON.stringify(details) + ': ' + err.message);
    });
    assert.ok(await tapSel(sel), sel);
  };
  const tab = async (name, shortcut) => {
    if (mouse) await key(shortcut);
    else await tap('#nav-' + name);
    assert.equal((await state()).tab, name);
  };
  const step = async n => {
    await page.waitForFunction(n => window.__hc.app.s.tut === n, { timeout: depth ? 15000 : 4000 }, n)
      .catch(async () => assert.equal((await state()).tut, n, 'Unexpected tutorial step, expected ' + n));
  };
  const next = async () => mouse ? key('Enter') : tap('#tut [data-a="tutnext"]');
  const pause = async () => mouse ? key(' ') : tap('#clock');
  const speed = async n => {
    if (mouse) await key(String(n));
    else {
      if (!await rect('[data-a="speed:' + n + '"]')) {
        await tap('#speed .on');
        await checkPhoneHud(page, 'Game speed', '[data-a="speed:' + n + '"]');
      }
      await tap('[data-a="speed:' + n + '"]');
    }
    assert.equal((await state()).speed, n);
  };
  const titleReady = async () => {
    if (depth) {
      await until(() => window.__hc?.view && !window.__hc.view.pending);
      assert.ok(await evalJs(() => !!window.__hc.view.world), 'The 3D engine must load');
    }
  };
  const checkView = async () => {
    await until(() => window.__hc?.app.s && !window.__hc.view.pending);
    const status = await evalJs(() => ({
      gpu: !!window.__hc.view.world && !!document.querySelector('#app.depth'),
      failed: window.__hc.view.failed,
      visible: document.getElementById('valley').clientWidth > 0,
    }));
    assert.deepEqual(status, {gpu: depth, failed: viewMode === 'fallback', visible: depth}, 'Expected view ' + viewMode);
  };
  const angles = () => evalJs(() => {
    const { yaw, pitch } = window.__hc.view;
    return { yaw, pitch };
  });
  // Check actual camera motion and wait until interpolation finishes before aiming the next input.
  const orbit = async (control, axis, direction) => {
    const before = (await angles())[axis];
    if (control.startsWith('#')) await tap(control);
    else await key(control);
    await until(() => {
      const v = window.__hc.view;
      return Math.abs(v.yaw - v.target) < .0002 && Math.abs(v.pitch - v.tilt) < .0002;
    });
    const delta = (await angles())[axis] - before;
    assert.ok(direction ? delta * direction > .01 : Math.abs(delta) > .01, control + ' did not change ' + axis);
  };
  log('Settings, privacy and new realm', { mouse, VW, VH, viewMode });
  await titleReady();
  await tap('#title-settings');
  if (viewMode === 'fallback') {
    assert.equal(await rect('#set-three'), null);
    assert.match(await page.$eval('#screen', el => el.innerText), /Playing in 2D/i);
  } else {
    const checked = () => page.$eval('#set-three', el => el.getAttribute('aria-checked'));
    assert.equal(await checked(), String(depth));
    if (depth) {
      for (const enabled of [false, true]) {
        await tap('#set-three');
        assert.equal(await checked(), String(enabled));
        assert.equal(await evalJs(() => !!document.querySelector('#app.depth')), enabled);
      }
    }
  }
  await tap('#set-shake');
  assert.equal(await page.$eval('#set-shake', el => el.getAttribute('aria-checked')), 'false');
  await tap('#set-about');
  await tap('#about-privacy');
  await until(() => !!document.querySelector('iframe')?.contentDocument?.querySelector('h1'));
  for (const pageName of ['privacy','about','set']) await tap(screen(pageName + '-close'));
  assert.ok(await rect('#play-now'), 'The title offers one tap to the map');
  await tap(screen('new'));
  assert.ok(await rect('.on' + screen('tut:1')), 'A first-timer is offered the tutorial');
  await tap('#setup-more');
  await tap(screen('pace:short'));
  await tap('#seed');
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.type(seed);
  await tap(screen('tut:1'));
  assert.equal(await page.$eval('#seed', e => e.value), seed);
  await tap(screen('start'));
  await tap(screen('brief-go'));
  await checkView();
  await step(0);
  assert.equal(await evalJs(() => window.__hc.app.s.seed), Number(seed));
  const company = foe => evalJs(foe => {
    const { app: { s }, project } = window.__hc;
    const c = s.companies.find(c => foe ? c.tut : c.owner === 0);
    if (!c) return null;
    const map = document.getElementById('c').getBoundingClientRect();
    const [u, v] = project(c.x, c.y);
    const x = u + map.left, y = v + map.top;
    return { id: c.id, x, y, hit: document.elementFromPoint(x,y)?.id };
  }, foe);
  await until(() => window.__hc.app.s.companies.some(c => c.tut));
  await wait(600); // the steward frames both sides of the first fight
  await checkPhoneHud(page, 'First order', '#tut [data-a="tutskip"]');
  await shot('welcome');
  log('The first fight comes first');
  const troops = await company(false), bandit = await company(true);
  assert.equal(troops.hit, 'c', JSON.stringify(troops));
  assert.equal(bandit.hit, 'c', 'The scout must be in view ' + JSON.stringify(bandit));
  await tapXY(troops.x, troops.y);
  await step(1);
  await checkPhoneHud(page, 'Attack', '#cmd-more', '#cmd-x', '#cmd-pause');
  if (phone) assert.equal(await rect('#orbit-right'), null, 'Camera controls must not cover orders');
  // Waiting does not finish the step: the player gives the order.
  assert.equal(await evalJs(id => window.__hc.app.s.companies.find(c => c.id === id)?.order?.kind, troops.id) === 'attack', false);
  const foeNow = await company(true);
  await tapXY(foeNow.x, foeNow.y);
  const battle = await evalJs((troops, foe) => {
    const { s, sel } = window.__hc.app;
    const order = s.companies.find(c => c.id === troops)?.order;
    const enemy = s.companies.find(c => c.id === foe);
    return { sel, order, enemyHealth: enemy?.hp };
  }, troops.id, bandit.id);
  assert.ok(!battle.enemyHealth || (battle.order?.kind === 'attack' && battle.order.id === bandit.id),
    'Bandit click did not issue an attack ' + JSON.stringify({ bandit, battle }));
  const goldBefore = await evalJs(() => window.__hc.app.s.kingdoms[0].res.gold);
  await page.waitForFunction(() => window.__hc.app.s.tut === 3, { timeout: depth ? 90000 : 35000 });
  assert.ok(await evalJs(g => window.__hc.app.s.kingdoms[0].res.gold >= g + 25, goldBefore), 'The first fight pays');
  log('Pan and zoom');
  const cam = (await state()).cam, defaultAngles = await angles();
  await drag(VW * 0.8, VH * 0.55, VW * 0.18, VH * 0.55);
  if (VW < 600) assert.notEqual((await state()).cam.x, cam.x); // wide screens clamp to known land
  await pinch(VW / 2, VH / 2, 0.65);
  assert.ok((await state()).cam.z < cam.z);
  if (depth) {
    log('Rotate, tilt, zoom and reset with camera buttons and keyboard');
    const reset = async control => {
      if (control === '0') await key('0');
      else await tap('#orbit-reset');
      assert.deepEqual(await angles(), defaultAngles, 'Camera reset must restore both angles');
      const cur = (await state()).cam;
      for (const axis of ['x','y','z']) assert.ok(Math.abs(cur[axis] - cam[axis]) < .001, 'Reset camera ' + axis);
    };
    if (mouse) {
      await orbit('q', 'yaw', -1);
      await orbit('e', 'yaw', 1);
      await orbit('v', 'pitch');
      await reset('0');
    }
    if (phone) {
      await tap('#camera-toggle');
      assert.equal(await page.$eval('#camera-toggle', el => el.getAttribute('aria-expanded')), 'true');
      const buttons = ['left', 'angle', 'right', 'out', 'in', 'reset'].map(id => '#orbit-' + id);
      await checkPhoneHud(page, 'Camera open', '#camera-toggle', '#hide-hud', ...buttons);
      await shot('camera');
    }
    await orbit('#orbit-left', 'yaw', -1);
    await orbit('#orbit-angle', 'pitch');
    const zoom = (await state()).cam.z;
    await tap('#orbit-in');
    assert.ok((await state()).cam.z > zoom);
    await tap('#orbit-out');
    assert.ok(Math.abs((await state()).cam.z - zoom) < .001);
    await shot('tilt');
    await reset('#orbit-reset');
    // Place buildings and select troops at a different orientation from the default.
    await orbit('#orbit-right', 'yaw', 1);
    await orbit('#orbit-angle', 'pitch');
    if (phone) {
      await tap('#camera-toggle');
      assert.equal(await page.$eval('#camera-toggle', el => el.getAttribute('aria-expanded')), 'false');
      assert.equal(await rect('#orbit-angle'), null);
      await checkPhoneHud(page, 'Camera closed', '#camera-toggle', '#home');
    }
  } else {
    assert.equal(await rect('#orbit-right'), null, '2D must hide camera rotation');
    assert.equal(await rect('#camera-toggle'), null, '2D must hide the camera toolbox');
  }
  if (phone) {
    if (depth) await tap('#camera-toggle');
    await tap(depth ? '#hide-hud' : '#hud');
    await checkPhoneHud(page, 'Hidden interface', '#hud');
    assert.equal(await rect('#nav-build'), null);
    assert.equal(await rect('#orbit-right'), null);
    await tap('#hud');
    await checkPhoneHud(page, 'Restored interface', '#home', '#nav-build');
  }
  const homeAngles = await angles();
  if (mouse) await key('h');
  else await tap('#home');
  if (depth) {
    const current = await angles();
    for (const axis of ['yaw', 'pitch']) assert.ok(Math.abs(current[axis] - homeAngles[axis]) < .001, 'Home must preserve ' + axis);
    assert.ok(await evalJs(() => {
      const { app, project, view } = window.__hc;
      const k = app.s.kingdoms[0];
      const [x, y] = project(k.hx + .5, k.hy + .5);
      return Math.abs(x - view.width/2) < 1 && y > 0 && y < view.height;
    }), 'Home must bring the keep to the center of the map');
  }
  await shot('home');

  // Read only: choose a visible tile the game highlights and hit the actual map.
  const openTile = type => evalJs(type => {
    const { app: { s }, sim, project } = window.__hc, k = s.kingdoms[0], opts = [];
    const map = document.getElementById('c').getBoundingClientRect();
    for (let y = k.hy - 2; y <= k.hy + 2; y++) for (let x = k.hx - 2; x <= k.hx + 2; x++) {
      if (sim.canPlace(s, k, type || 'farm', x, y)) continue;
      const [u, v] = project(x + .5, y + .5);
      const px = u + map.left, py = v + map.top;
      if (document.elementFromPoint(px, py)?.id !== 'c') continue;
      if (type && x === k.hx && y === k.hy + 1) continue; // reserve the rally point
      if (!type && s.companies.some(c => Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) < 1.5)) continue;
      opts.push({ x, y, px, py, yield: type ? sim.yieldAt(s, 0, type, x, y).v : 0 });
    }
    return opts.sort((a,b) => b.yield - a.yield)[0];
  }, type);
  for (const [i, type] of ['farm', 'lumber', 'cottage'].entries()) {
    log('Build', type);
    await tab('build', 'b');
    await tap('#card-' + type);
    assert.equal((await state()).place?.type, type);
    const tile = await openTile(type);
    assert.ok(tile, 'No visible tile for ' + type);
    await tapXY(tile.px, tile.py);
    assert.equal((await state()).place?.x, tile.x);
    await checkPhoneHud(page, 'Place ' + type, '#confirm');
    if (mouse) await key('Enter');
    else await tap('#confirm');
    assert.ok((await state()).buildings.includes(type + '@' + tile.x + ',' + tile.y));
    await step(Math.min(4 + i, 5));
  }
  log('Resources, study and army');
  await checkPhoneHud(page, 'Resources', '#chip-food', '#nav-learn', '#nav-army');
  await speed(3);
  await tab('army', 't');
  if (await rect('#train-archers[aria-disabled="true"]')) {
    await tap('#train-archers');
    assert.equal((await state()).tab, 'army', 'a locked unit should not leave the tutorial');
  }
  if (phone) await tap('#sheet h2 .x');
  await tab('learn', 'l');
  await tap('[id^="tech-"]:not([aria-disabled="true"])');
  await step(6);
  assert.ok((await state()).researching);
  if (mouse) await key('Escape');
  await tab('army', 't');
  await tap('#train-militia');
  await until(() => window.__hc.app.s.companies.filter(c => c.owner === 0).length > 1 || window.__hc.app.s.kingdoms[0].training.length > 0);
  if (mouse) await key('Escape');
  else await tap('#sheet h2 .x');
  if (mouse) await pause(); // 0 is the camera reset key on a keyboard
  else await speed(0);
  assert.equal((await state()).speed, 0);
  log('Select troops and march');
  if (mouse) await key('h');
  else await tap('#home');
  await wait(600);
  const own = await company(false);
  assert.equal(own.hit, 'c', JSON.stringify(own));
  await tapXY(own.x, own.y);
  await checkPhoneHud(page, 'March', '#cmd-more', '#cmd-x', '#cmd-pause');
  const target = await openTile(null);
  assert.ok(target, 'No open ground for march');
  if (mouse) await rclick(target.px, target.py);
  else await tapXY(target.px, target.py);
  assert.equal(await evalJs(id => window.__hc.app.s.companies.find(c => c.id === id).order.kind, own.id), 'move');
  if (!await rect('#cmd-more')) { const c = await company(false); await tapXY(c.x, c.y); }
  await tap('#cmd-more');
  await checkPhoneHud(page, 'More orders', '#cmd-scout', '#cmd-x');
  await tap('#cmd-x');
  await checkPhoneHud(page, 'Last tutorial card', '#tut [data-a="tutnext"]', '#tut [data-a="tuttimber"]');
  await shot('gift');
  const goods=()=>page.evaluate(()=>window.__hc.app.s.kingdoms[0].res);
  const beforeLoot=await goods();
  await tap(mouse?'#tut [data-a="tuttimber"]':'#tut [data-a="tutnext"]');
  const afterLoot=await goods();
  // Match the credited balance directly. Subtracting two fractional
  // stocks can make an exact 20-timber grant read as 20.000000000000014.
  assert.equal(afterLoot.stone,beforeLoot.stone+(mouse?0:15));
  assert.equal(afterLoot.timber,beforeLoot.timber+(mouse?20:0));
  await step(-1);
  log('Completed all 7 tutorial steps');
  await checkPhoneHud(page, 'After tutorial', '#clock', '#mis-head', '#nav-menu', '#nav-realm');
  await tap('#mis-head');
  if (phone) {
    await checkPhoneHud(page, 'Next goal', '#sheet h2 .x');
    await shot('goal');
    await tap('#goal-more');
  }
  await shot('mission');
  await tap(screen('mis-close'));
  await speed(1);
  await pause();
  assert.equal((await state()).speed, 0);
  const stoppedAt = await evalJs(() => window.__hc.app.s.time);
  await tab('realm', 'r');
  log('Survey the explored valley and return to the realm');
  await tap('#realm-atlas');
  assert.ok(await rect('#survey'));
  await shot('survey');
  const extent = () => page.$eval('#survey', el => el.getAttribute('viewBox'));
  const initial = await extent();
  if (await rect('#atlas-zoom')) {
    await tap('#atlas-zoom'); assert.notEqual(await extent(), initial);
    await tap('#atlas-zoom'); assert.equal(await extent(), initial);
  }
  if (mouse) await key('Escape');
  else await tap(screen('atlas-close'));
  assert.equal((await state()).tab, 'realm');
  if (mouse) await key('g');
  else await tap('#realm-atlas');
  await tap('[data-s^="locate:"]');
  assert.equal((await state()).tab, '');
  assert.equal((await state()).speed, 0);
  await tab('realm', 'r');
  const edict = await page.$eval('[data-a^="edict:"]:not(.sel)', el => el.id);
  await tap('#' + edict);
  assert.equal(await evalJs(() => window.__hc.app.s.kingdoms[0].edict), edict.slice(3));
  assert.equal(await evalJs(() => window.__hc.app.s.time), stoppedAt);
  if (mouse) await key('Escape');
  else await tap('#sheet h2 .x');
  await pause();
  assert.equal((await state()).speed, 1);
  await until(t => window.__hc.app.s.time > t, stoppedAt);
  log('Save, return to title, reload and continue');
  const before = await state(), orientation = await angles();
  await tab('menu', 'm');
  await tap('[data-a="quit"]');
  await page.waitForSelector(screen('continue'), { visible: true });
  await page.reload({ waitUntil: 'load' });
  await titleReady();
  await tap(screen('continue'));
  await checkView();
  const resumed = await state();
  if (depth) {
    const current = await angles();
    for (const k of ['yaw', 'pitch']) assert.ok(Math.abs(current[k] - orientation[k]) < .001, 'Resume must preserve ' + k);
    for (const k of ['x','y','z']) assert.ok(Math.abs(resumed.cam[k] - before.cam[k]) < .001, 'Resume must preserve camera ' + k);
  }
  assert.deepEqual(resumed.buildings, before.buildings);
  assert.ok(resumed.t >= before.t);
  assert.equal(await evalJs(() => window.__hc.app.settings.shake), false);
  assert.equal(await evalJs(() => window.__hc.app.s.kingdoms[0].edict), edict.slice(3));
  await step(-1);
  await shot('resumed');
  log('Accelerated end-of-reign regression (uses simulation steps after resume)');
  await ff(2401);
  const { over } = await state();
  assert.ok(over);
  await page.waitForSelector(screen('again'), { visible: true });
  assert.equal(await page.$eval('#screen h1', el => el.firstChild.textContent), over.winner === 0 ? 'Victory' : 'Defeat');
  if (over.winner !== 0) {
    const tip = await rect('.next-reign');
    assert.ok(tip && tip.top < (await rect('.stack.pin')).top, 'Defeat advice is visible above replay actions');
  }
  await shot('report');
  await tap(screen('rematch'));
  assert.equal(await page.$eval('#seed', e => e.value), seed);
  await tap(screen('title'));
  assert.equal(await rect(screen('continue')), null, 'A finished game must no longer be resumable');
  await tap(screen('history'));
  await tap(screen('replay:0'));
  assert.equal(await page.$eval('#seed', e => e.value), seed);
  assert.ok(await rect('.on' + screen('pace:short')));
  await tap(screen('tut:0'));
  await tap(screen('start'));
  await tap(screen('brief-go'));
  await checkView();
  await step(-1);
  assert.equal(await evalJs(() => window.__hc.app.s.seed), Number(seed));
  assert.equal((await state()).buildings.length, 1);
  log('Passed through report, history and replay', over.type);
  await tab('build', 'b');
  const prior = (await state()).researching;
  await tap('#card-wall');
  assert.equal((await state()).tab, 'learn');
  assert.equal((await state()).researching, prior, 'Unlock guidance cannot change your study');
  await until(() => {
    const study = document.querySelector('#tech-masonry.pulse');
    if (!study) return false;
    const { x, y, width, height } = study.getBoundingClientRect();
    return study.contains(document.elementFromPoint(x + width/2, y + height/2));
  });
  await shot('masonry');
}
