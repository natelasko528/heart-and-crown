// Use scripts/qa.mjs to run this in touch and mouse mode. No game state injection.
// PHONES=1 DPR=1 node scripts/qa.mjs scripts/layout.mjs exercises the narrow layouts.
import assert from 'node:assert/strict';
import { checkPhoneHud } from './hud-check.mjs';
export const waitUntil = 'load';
export default async function layout({ page, tapSel, wait, audit, ff, drag, state, viewMode, VW, VH, shot }) {
  const desktop = process.env.INPUT === 'mouse';
  const phones = [[320,568], [360,640], [390,844], [430,932]];
  const sizes = desktop
    ? [[900,600], [1024,768], [1180,820], [1440,900], [1920,1080]]
    : process.env.PHONES === '1' ? phones : [...phones, [600,760], [768,1024], [900,600], [1024,768]];
  async function press(selector) {
    await page.waitForSelector(selector, {visible:true,timeout:10000});
    await page.$eval(selector, el => el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'}));
    await page.waitForFunction(selector => {
      const el = document.querySelector(selector);
      if (!el || el.disabled) return false;
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }, { timeout: 6000 }, selector);
    assert.ok(await tapSel(selector, {wait:350}), selector);
  }
  async function resize(width, height) {
    await page.setViewport({...page.viewport(), width, height});
    await wait(300);
  }
  async function inspect(label, expected, fixed = [], viewports = sizes, exercise) {
    await page.waitForSelector(expected, {visible:true,timeout:10000});
    for (const [width, height] of viewports) {
      await resize(width, height);
      const at = label + ' ' + width + '×' + height;
      await checkPhoneHud(page, label, ...fixed);
      let issues = (await audit()).filter(i => i.issue !== 'tiny-text' && i.issue !== 'small');
      // The details tray scrolls when a larger army needs more rows. A chip below its fold must
      // come fully into reach by scrolling the tray; anything else covered is still a failure.
      const reachable = await page.evaluate(() => [...document.querySelectorAll('#order-extra button')].filter(b => {
        const tray = b.closest('#order-extra'), top = tray.scrollTop, box = tray.getBoundingClientRect(), r = b.getBoundingClientRect();
        if (tray.scrollHeight <= tray.clientHeight || r.y + r.height / 2 <= box.bottom) return false;
        b.scrollIntoView({block:'nearest', behavior:'instant'});
        const q = b.getBoundingClientRect(), ok = b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2));
        tray.scrollTop = top; return ok;
      }).map(b => b.textContent.trim()));
      issues = issues.filter(i => !(i.issue === 'covered-by' && reachable.some(label => i.id.endsWith('"' + label + '"'))));
      assert.deepEqual(issues, [], at + ' hit testing');
      const clipped = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('#app *')) {
          if (!el.clientWidth || !el.offsetWidth || el.matches('img,.cards,.kchips')) continue;
          const id = el.id || el.className || el.tagName;
          if (el.scrollWidth > el.clientWidth + 1) out.push(id + ' overflow');
          if (el.matches('#cmd .bts button,#speed button,#float .fl button,#top button') && innerWidth >= 600) {
            const r = el.getBoundingClientRect();
            if (Math.min(r.width,r.height) < 43.99) out.push(id + ' small target');
          }
        }
        return out;
      });
      assert.deepEqual(clipped, [], at);
      if (exercise && width < 600) await exercise(width);
    }
    console.log(label, viewports.length, 'sizes passed');
    await resize(VW, VH);
  }
  if (viewMode === '3d') await page.waitForFunction(() => !!window.__hc?.view.world, { timeout:60000 });
  await press('[data-s="new"]');
  await press('[data-s="tut:1"]');
  await press('[data-s="start"]');
  await press('[data-s="brief-go"]');
  await page.waitForFunction(() => !!window.__hc?.app.s);
  const next = '#tut [data-a="tutskip"]';
  await inspect('Welcome', next, [next, '#tut .tpic'], sizes, async () => {
    await press('#tut .tpic');
    assert.ok(await page.$('#tut.fold'), 'Fold the tutorial');
    await checkPhoneHud(page, 'Folded tutorial', '#tut .tpic');
    await press('#tut .tpic');
    assert.ok(await page.$('#tut:not(.fold) [data-a="tutskip"]'), 'Restore the tutorial');
  });
  await inspect('Map tutorial', '#nav-build', ['#home','#nav-build','#nav-army','#nav-menu']);
  if (!desktop && viewMode === '3d' && VW < 600) {
    await press('#camera-toggle');
    const camera = ['left','angle','right','out','in','reset'].map(k => '#orbit-' + k);
    await inspect('Camera', '#orbit-left', ['#camera-toggle', ...camera], phones);
    await press('#camera-toggle');
  }
  await drag(VW * .8, VH * .55, VW * .18, VH * .55);
  await press('#nav-army');
  await inspect('Army', '#train-militia', ['.army-info'], sizes, async width => {
    await shot('recruit-'+width);
    await press('.army-info');
    await page.waitForSelector('#sheet.scrolled',{timeout:3500});
    await checkPhoneHud(page, 'Army details', '.army-info');
    await press('.army-info');
    await page.waitForFunction(()=>document.getElementById('sheet').scrollTop<2,{timeout:3500});
    await checkPhoneHud(page, 'Army training', '#train-militia');
  });
  await press('#train-militia');
  await ff(19); // complete training
  await wait(500);
  await press('#nav-army');
  await inspect('Trained', '#armyall', ['#armyall', '#home']);
  await press('#armyall');
  await press('#cmd-pause');
  assert.equal((await state()).speed, 0);
  const orders = ['#cmd-info','#cmd-pause','#cmd-x','#cmd-amove','#cmd-stop','#cmd-ability','#cmd-recall','#cmd-more'];
  await inspect('Selected company', '#cmd-more', orders);
  await press('#cmd-info');
  assert.equal(await page.$eval('#cmd-info', el => el.getAttribute('aria-expanded')), 'true');
  await inspect('Company details', '#cmd-info', ['#cmd-info','#cmd-x','#selbox']);
  await press('#cmd-info');
  await press('#cmd-more');
  const more = ['#cmd-scout','#cmd-patrol','#cmd-autoab','#cmd-defend','#cmd-attack','#cmd-holdfire','#cmd-brace','#cmd-x'];
  const stance = async (button, expected) => {
    await press(button);
    assert.equal(await page.$eval(button, el => el.getAttribute('aria-pressed')), 'true');
    assert.equal(await page.evaluate(() => window.__hc.app.s.companies.find(c => c.owner === 0).stance), expected);
  };
  await inspect('Orders', '#cmd-scout', more, sizes, async () => {
    await stance('#cmd-defend', 1);
    await stance('#cmd-holdfire', 2);
    await stance('#cmd-attack', 0);
  });
  if (desktop) await stance('#cmd-defend', 1);
  await press('#cmd-scout');
  assert.equal((await state()).companies[0].order, 'scout');
  await press('#cmd-x');
  await press('#nav-build');
  const previous = '[data-a="shelf:-1"]', forward = '[data-a="shelf:1"]';
  const visibleBuildings = () => page.$eval('#cards', row => {
    const bounds = row.getBoundingClientRect();
    return [...row.querySelectorAll('button')].filter(button => {
      const r = button.getBoundingClientRect();
      return r.left >= bounds.left - 1 && r.right <= bounds.right + 1;
    }).map(button => button.id);
  });
  await inspect('Build', '#card-farm', [previous, forward], sizes, async width => {
    const initial = await visibleBuildings();
    assert.ok(initial.includes('card-farm'), 'The first shelf should include the farm');
    assert.ok(await page.$eval(previous, el => el.disabled), 'Previous is inactive on the first shelf');
    if (width === 320) {
      const all = await page.$$eval('#cards button', buttons => buttons.map(el => el.id));
      const pages = Math.ceil(all.length / initial.length);
      const readPage = () => page.$eval('#shelf-page', el => el.textContent);
      const seen = new Set(initial);
      for (let i = 2; i <= pages; i++) {
        await press(forward);
        assert.equal(await readPage(), i + ' / ' + pages);
        for (const card of await visibleBuildings()) seen.add(card);
      }
      assert.deepEqual([...seen], all, 'All buildings can be brought fully into view');
      assert.ok(await page.$eval(forward, el => el.disabled), 'Next is inactive on the last shelf');
      for (let i = pages - 1; i > 0; i--) {
        await press(previous);
        assert.equal(await readPage(), i + ' / ' + pages);
      }
      assert.deepEqual(await visibleBuildings(), initial);
      return;
    }
    await press(forward);
    const advanced = await visibleBuildings();
    assert.ok(advanced.some(id => !initial.includes(id)), 'Next must reveal new buildings');
    await press(previous);
    assert.deepEqual(await visibleBuildings(), initial, 'Previous must restore the original buildings');
  });
  await press('#nav-learn');
  await inspect('Learn', '#sheet h2');
  await press('#nav-menu');
  await inspect('Menu', '#menu-settings', ['#menu-mission','#menu-news','#menu-settings','[data-a="quit"]'], sizes, async width => {
    await shot('menu-'+width);
    const buttons = await page.$$eval('#sheet .menu-grid button.item', els =>
      els.filter(el => el.clientWidth && (el.clientHeight<44 || el.clientWidth<44)).map(el => el.id));
    assert.deepEqual(buttons, [], 'Menu button smaller than 44px');
    const overflows = await page.$eval('#sheet', el => el.scrollHeight > el.clientHeight + 3 &&
      el.lastElementChild.getBoundingClientRect().bottom + el.scrollTop > el.getBoundingClientRect().bottom + 1);
    const more = '#sheet-scroll';
    assert.equal(await page.$eval(more, el => !el.hidden), overflows, 'Only long menus need a scroll cue');
    if (overflows) {
      // This button stays pinned. scrollIntoView would move the panel away
      // from the bottom and change Top back to More before the tap.
      for (let i = 0; i < 4 && await page.$eval(more, el => el.textContent.includes('More')); i++) {
        assert.ok(await tapSel(more, {wait:400}));
      }
      await page.waitForFunction(() => document.getElementById('sheet-scroll').textContent.includes('Top'), {timeout:3500});
      assert.ok(await tapSel(more, {wait:400}));
      await page.waitForFunction(() => document.getElementById('sheet').scrollTop <= 1, {timeout:3500});
    }
  });
  if (!desktop) {
    await press('#menu-skip');
    await page.waitForFunction(()=>window.__hc.app.s.tut<0);
    await inspect('Free map', '#clock', ['#clock','#mis-peek',viewMode === '3d' ? '#camera-toggle' : '#hud'], phones, async width => {
      await shot('map-'+width);
      await press('#mis-peek');
      await page.waitForSelector('#mis.peek',{timeout:3500});
      await shot('objectives-'+width);
      await press('#mis-peek');
      await page.waitForSelector('#mis:not(.peek)',{timeout:3500});
    });
  }
}
