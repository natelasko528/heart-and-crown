import assert from 'node:assert/strict';

// A visible center alone can hide clipping at the screen edge or an overlapping
// overlay. Check five touch points on each fixed control in the phone HUD.
export async function checkPhoneHud(page, phase, ...required) {
  const { width, height } = page.viewport();
  if (width >= 600) return;
  const issues = await page.evaluate(async required => {
    const panels = '#top,#tut,#cmd,#sheet,#event,#float,#orbit,#nav';
    const elements = [...document.querySelectorAll(panels)];
    // Wait out entrance motion, without waiting for repeating highlights.
    const motion = elements.flatMap(el => el.getAnimations()).filter(anim =>
      anim.playState === 'running' && anim.effect.getComputedTiming().endTime < 1000);
    await Promise.allSettled(motion.map(anim => anim.finished));
    const errors = [];
    const visible = el => el && el.getBoundingClientRect().width && el.getBoundingClientRect().height &&
      getComputedStyle(el).visibility === 'visible' && !el.closest('[inert]');
    const name = el => el && (el.id || el.dataset.a || el.className || el.tagName);
    const onPage = document.querySelector('#screen.on');
    const controls = new Set();
    for (const selector of required) {
      const el = document.querySelector(selector);
      if (!visible(el)) errors.push([selector, 'missing or hidden']);
      else controls.add(el);
    }
    for (const panel of elements) {
      if (!visible(panel) || (onPage && !panel.matches('#tut.over'))) continue;
      const bounds = panel.getBoundingClientRect();
      if (bounds.left < -1 || bounds.right > innerWidth + 1 || bounds.bottom > innerHeight + 1 || bounds.top < -1) {
        errors.push([panel.id, 'panel outside screen']);
      }
      for (const el of panel.querySelectorAll('button,[role="button"],[data-orbit]')) {
        if (!visible(el)) continue;
        // Cards are deliberately scrollable. Their actual tap path is tested
        // after scrolling in the journey, along with each panel's close button.
        if (el.closest('#sheet,.kchips,.cards') && !el.matches('h2 .x')) continue;
        controls.add(el);
      }
    }
    for (const el of controls) {
      const r = el.getBoundingClientRect();
      const min = el.matches('#cmd button,#nav button,#orbit button,#camera-toggle') ? 44 : 24;
      if (Math.min(r.width,r.height) < min - .01) errors.push([name(el), 'small', r.width, r.height]);
      if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) {
        errors.push([name(el), 'outside screen']);
      }
      for (const [u,v] of [[.5,.5],[.25,.25],[.75,.25],[.25,.75],[.75,.75]]) {
        const x = r.x + u*r.width, y = r.y + v*r.height;
        const hit = document.elementFromPoint(x,y);
        if (!el.contains(hit)) {
          errors.push([name(el), 'covered at', Math.round(x), Math.round(y), 'by', name(hit)]);
          break;
        }
      }
    }
    if (!onPage) {
      const blocks = elements.filter(el => visible(el) && el.matches('#top,#tut,#cmd,#sheet,#event,#nav'));
      for (const [i,a] of blocks.entries()) for (const b of blocks.slice(i+1)) {
        const r = a.getBoundingClientRect(), t = b.getBoundingClientRect();
        if (Math.min(r.right,t.right) > Math.max(r.left,t.left) + 1 &&
            Math.min(r.bottom,t.bottom) > Math.max(r.top,t.top) + 1) {
          errors.push([a.id, 'overlaps', b.id]);
        }
      }
    }
    return errors;
  }, required);
  assert.deepEqual(issues, [], `${phase} at ${width}×${height}`);
}
