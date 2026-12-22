// Run against a build with node scripts/qa.mjs scripts/river-e2e.mjs
// Repeat with VIEW=3d INPUT=mouse VW=1366 VH=768 DPR=1 for desktop.
import assert from 'node:assert/strict';
import { checkPhoneHud } from './hud-check.mjs';

export const waitUntil = 'load';
export default async function river({ page, evalJs, state, tapSel, tapXY, drag, ff, shot, VW, VH, viewMode }) {
  // Under SwiftShader the loaded assets and shader programs compete for CPU.
  const timeout = viewMode === '3d' ? 60000 : 15000;
  const until = (fn, ...args) => page.waitForFunction(fn, {timeout}, ...args);
  const paint = () => evalJs(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  const tap = async selector => {
    await page.waitForSelector(selector, { visible: true });
    await page.$eval(selector, e => e.scrollIntoView({
      block: e.closest('#sheet') && !e.closest('h2') ? 'center' : 'nearest',
      inline: 'nearest', behavior: 'instant',
    }));
    await until(sel => {
      const e = document.querySelector(sel);
      if (!e || e.disabled) return false;
      const {x,y,width,height} = e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }, selector).catch(() => assert.fail('Cannot reach ' + selector));
    assert.ok(await tapSel(selector), selector);
  };
  // Aim at the displayed map even after a camera change. Drag on the canvas
  // if the destination lies beyond the screen or under the command deck.
  const map = async ({x,y}) => {
    const cx = VW * (VW >= 900 ? .32 : .5), cy = VH * .4;
    for (let i = 0; i < 6; i++) {
      const p = await evalJs((x,y) => {
        const [u,v] = window.__hc.project(x,y);
        const r = document.getElementById('c').getBoundingClientRect();
        const px = u + r.left, py = v + r.top;
        return { px, py, hit: document.elementFromPoint(px,py)?.id };
      }, x,y);
      if (p.hit === 'c') return tapXY(p.px,p.py);
      const f = Math.max(1, Math.abs(cx - p.px) / (.26 * VW), Math.abs(cy - p.py) / (.24 * VH));
      await drag(cx, cy, cx + (cx - p.px) / f, cy + (cy - p.py) / f);
    }
    assert.fail('Cannot reach map point ' + JSON.stringify({x,y}));
  };
  const tile = ({x,y}) => map({x:x+.5,y:y+.5});
  const fleet = () => evalJs(() => {
    const {s,ship,sail,sel} = window.__hc.app;
    const dock = s.buildings.find(b => b.type === 'harbor' && !b.owner);
    const own = (s.ships ?? []).filter(v => !v.owner);
    return {
      dock, ship, sail, sel, own, time:s.time, gold:s.kingdoms[0].res.gold,
      cutter: own.find(v => v.type === 'cutter'), barge: own.find(v => v.type === 'barge'),
    };
  });
  const viewReady = async () => {
    await until(() => window.__hc.app.s && !window.__hc.view.pending);
    assert.equal(await evalJs(() => !!document.querySelector('#app.depth') && !!window.__hc.view.world), viewMode === '3d');
  };
  // A mesh can be present yet fail every depth test. Compare the WebGL
  // framebuffer before and after each visible hull or dock draws. Render a
  // single extra frame while paused and restore the normal callbacks.
  const checkModel = async kind => {
    if (viewMode !== '3d') return;
    await paint();
    const result = await evalJs(kind => {
      const {scene,renderer,camera} = window.__hc.view.world;
      const gl = renderer.getContext();
      const pixels = () => {
        const w=gl.drawingBufferWidth, h=gl.drawingBufferHeight;
        const data = new Uint8Array(w*h*4);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
        return data;
      };
      const models = scene.children.filter(m=>m.name.startsWith('yard-'+kind+'-') && m.visible && m.count);
      const restore = [];
      let changed = 0;
      for (const model of models) {
        const {onBeforeRender,onAfterRender} = model;
        let before;
        model.onBeforeRender = function(...args) {
          onBeforeRender.apply(this,args);
          before = pixels();
        };
        model.onAfterRender = function(...args) {
          const after = pixels();
          for (let i=0; i<after.length; i+=4) {
            if (before[i]!==after[i] || before[i+1]!==after[i+1] || before[i+2]!==after[i+2]) changed++;
          }
          onAfterRender.apply(this,args);
        };
        restore.push(()=>Object.assign(model,{onBeforeRender,onAfterRender}));
      }
      try { renderer.render(scene,camera); }
      finally { for(const reset of restore) reset(); }
      return {models:models.map(m=>m.name),changed};
    },kind);
    console.log('3D draw',kind,result);
    assert.ok(result.changed>20,kind+' is missing from the 3D frame');
  };
  const charged = async (selector, cost) => {
    const before = (await state()).res;
    await tap(selector);
    const after = (await state()).res;
    for (const [r,n] of Object.entries(cost)) assert.equal(before[r] - after[r], n, selector + ' ' + r);
  };

  console.log('River journey', {viewMode, VW, VH});
  await tap('[data-s="new"]');
  await tap('[data-s="more"]');await tap('[data-s="pace:short"]');
  await tap('#seed');
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.type('1739');
  await tap('[data-s="tut:0"]');
  await tap('[data-s="start"]');
  await tap('[data-s="brief-go"]');
  await viewReady();
  await tap('#clock');
  assert.equal((await state()).speed, 0);
  assert.equal(await evalJs(() => window.__hc.app.s.seed), 1739);

  // Use a real opening, including a land company to check selection isolation.
  // Only time is accelerated. Never inject ships, money or terrain.
  await tap('#nav-army');
  await tap('#train-militia');
  await tap('#fleet-open');
  await checkPhoneHud(page,'New fleet','#fleet-build');
  await tap('#fleet-build');
  assert.equal((await state()).place?.type,'harbor');
  const site = await evalJs(() => {
    const {app:{s},sim} = window.__hc, k = s.kingdoms[0];
    for (let y=k.hy-2; y<=k.hy+2; y++) for (let x=k.hx-2; x<=k.hx+2; x++) {
      if (!sim.canPlace(s,k,'harbor',x,y)) return {x,y,terrain:s.terrain[y*s.w+x], ordinary:sim.canPlace(s,k,'farm',x,y)};
    }
  });
  assert.equal(site?.terrain,4,'No buildable water in the starting lands');
  assert.ok(site.ordinary,'Land buildings should not occupy a river');
  const {hx,hy} = await state();
  const land = {x:hx+1,y:hy};
  await tile(land);
  const refused = (await state()).place; // a plot is preselected now: a land tap may clear it but never take it
  assert.ok(refused.x!==land.x||refused.y!==land.y,'Harbor accepted land');
  await tile(site);
  assert.equal((await state()).place?.x,site.x);
  assert.equal((await state()).place?.y,site.y);
  await checkPhoneHud(page,'Build a harbor','#confirm');
  assert.equal(await evalJs(() => document.querySelector('#toasts').innerText.includes("Can't build there")), false);
  const point = await page.$eval('#confirm', el => {
    const r = el.getBoundingClientRect();
    return [r.x+r.width/2, r.y+r.height/2];
  });
  if (VW < 600 && viewMode === '2d') {
    const before = (await state()).res;
    await page.touchscreen.tap(...point);
    await page.touchscreen.tap(...point);
    await paint();
    const after = (await state()).res;
    assert.equal(before.timber - after.timber, 50);
    assert.equal(before.stone - after.stone, 15);
    assert.equal(after.gold, before.gold, 'A second tap must not buy instant construction');
    assert.equal(await page.$('#keepit'),null);
  } else await charged('#confirm',{timber:50,stone:15});
  const {dock} = await fleet();
  assert.equal((await state()).selB,dock.id);
  await ff(16);
  assert.ok((await fleet()).dock.prog >= 1);
  const soldiers = (await state()).companies;
  assert.equal(soldiers.length,1);
  assert.equal(soldiers[0].type,'militia');

  console.log('Harbor built', site);
  await page.waitForSelector('#launch-cutter:enabled');
  await checkModel('harbor');
  await shot('shipyard');
  await charged('#launch-cutter',{timber:45,gold:20});
  assert.equal((await fleet()).dock.launch.type,'cutter');
  await ff(13);
  const {cutter} = await fleet();
  assert.equal(cutter.order.kind,'patrol');
  await charged('#launch-barge',{timber:35,gold:10});
  assert.equal((await fleet()).dock.launch.type,'barge');
  await page.waitForSelector('#launch-cutter:disabled');
  await tap('#sheet h2 .x');
  await paint();
  await map(cutter);
  assert.equal((await fleet()).ship,cutter.id,'Map tap should select cutter');
  await checkPhoneHud(page,'Cutter orders','#ship-patrol','#ship-stop','#ship-home','#ship-x');
  await tap('#ship-focus');
  await checkModel('cutter');
  const patrol = {x:cutter.order.tx,y:cutter.order.ty};
  await tap('#ship-move');
  await tile(patrol);
  assert.equal((await fleet()).cutter.order.kind,'move');
  await tap('#ship-stop');
  assert.equal((await fleet()).cutter.order.kind,'hold');
  await tap('#ship-patrol');
  assert.equal((await fleet()).sail,'patrol');
  await tile(land);
  assert.equal((await fleet()).cutter.order.kind,'hold','A ship should reject orders onto land');
  assert.equal((await fleet()).sail,'patrol','Invalid input should let the player try again');
  await tile(patrol);
  assert.equal((await fleet()).cutter.order.kind,'patrol');
  assert.equal(await evalJs(() => document.querySelector('#toasts').innerText.includes('Choose water connected')), false);
  await shot('patrol');
  await tap('#ship-home');
  assert.equal((await fleet()).cutter.order.kind,'return');
  await tap('#ship-x');
  await ff(12);
  const {barge, own} = await fleet();
  assert.equal(own.length,2);
  assert.equal(barge.order.kind,'trade');
  assert.equal((await fleet()).cutter.order.kind,'hold');
  assert.equal((await fleet()).cutter.x,dock.x+.5);
  assert.equal((await fleet()).cutter.y,dock.y+.5);

  console.log('Both ships afloat, retargeting trade');
  await tap('#nav-army');
  await tap('#fleet-open');
  await shot('fleet');
  await tap('#ship-' + barge.id);
  assert.equal((await fleet()).ship,barge.id);
  assert.deepEqual((await fleet()).sel,[]);
  await checkPhoneHud(page,'Barge orders','#ship-trade','#ship-focus','#ship-x');
  await tap('#ship-trade');
  assert.equal((await fleet()).sail,'trade');
  await tile(dock);
  assert.deepEqual((await fleet()).barge,barge,'A zero-length trade run should leave the current route intact');
  const destination = {x:barge.order.tx,y:barge.order.ty};
  await tile(destination);
  assert.equal((await fleet()).sail,'');
  const {kind,tx,ty} = (await fleet()).barge.order;
  assert.deepEqual({kind,x:tx,y:ty},{kind:'trade',...destination});
  assert.ok((await fleet()).barge.order.inbound,'A revised route should start at home');
  for (let i=0; i<12 && !(await fleet()).barge.cargo; i++) await ff(1);
  assert.ok((await fleet()).barge.cargo > 0,'Barge failed to collect cargo');
  await tap('#ship-focus');
  await checkModel('barge');
  assert.equal(await evalJs(() => document.querySelector('#toasts').innerText.includes('Trade at least')), false);
  await shot('trade');
  await tap('#ship-yard');
  assert.equal((await state()).selB,dock.id);
  assert.equal(await page.$('#launch-cutter'),null,'A full harbor should block new ships');
  await tap('#sheet h2 .x');
  assert.deepEqual((await state()).companies,soldiers);

  console.log('Saving paused river traffic and resuming after reload');
  const paused = await fleet();
  await tap('#nav-menu');
  await tap('[data-a="quit"]');
  await page.waitForSelector('[data-s="continue"]',{visible:true});
  await page.reload({waitUntil:'load', timeout:2 * timeout});
  await tap('[data-s="continue"]');
  await viewReady();
  assert.equal((await state()).speed,0);
  assert.equal((await fleet()).time,paused.time);
  assert.deepEqual((await fleet()).own,paused.own);
  await shot('resumed-river');
  // The keep also earns passive income. Verify the ship's ledger alongside
  // the change in gold during the second the vessel docks.
  let loaded = paused;
  for (let i=0; i<10 && loaded.barge.cargo; i++) {
    const previous = loaded;
    await ff(1);
    loaded = await fleet();
    if (!loaded.barge.cargo) assert.ok(loaded.gold - previous.gold >= previous.barge.cargo,'Missing trade income');
  }
  assert.equal(loaded.barge.cargo,0,'Barge did not finish delivery');
  assert.equal(loaded.barge.earned,(paused.barge.earned ?? 0)+paused.barge.cargo);
  await tap('#clock');
  await until(t => window.__hc.app.s.time > t,loaded.time);
  await tap('#clock');
  assert.equal((await state()).speed,0);
  assert.notDeepEqual((await fleet()).barge,loaded.barge);
  assert.deepEqual((await state()).companies,soldiers);
  await tap('#home');
  await paint();
  const unit = await evalJs(() => window.__hc.app.s.companies.find(c => !c.owner));
  await map(unit);
  assert.deepEqual((await fleet()).sel,[unit.id],'An adjacent ship should not capture land input');
  assert.equal((await fleet()).ship,0);
  await tap('#cmd-x');
  console.log('Passed river journey', viewMode);
}
