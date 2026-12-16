// A clock tick can replace a row while a player is tabbing through it.
export function replaceContents(root: HTMLElement, html: string) {
  const active = document.activeElement as HTMLElement | null;
  const selector = active && root.contains(active)
    ? active.id ? '#' + CSS.escape(active.id)
      : active.dataset.a ? '[data-a="' + CSS.escape(active.dataset.a) + '"]'
      : active.dataset.s ? '[data-s="' + CSS.escape(active.dataset.s) + '"]' : ''
    : '';
  root.innerHTML = html;
  if (selector) root.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
}

let returnTo = '';
export function coverHud(covered: boolean) {
  const active = document.activeElement as HTMLElement | null;
  const ids = ['top', 'bottom', 'tut', 'toasts', 'keepar', 'orbit'];
  if (covered && !document.getElementById('top')!.inert) {
    returnTo = active?.matches('#app button:focus-visible') ? active.id : '';
  }
  for (const id of ids) document.getElementById(id)!.inert = covered;
  if (!covered && returnTo) {
    document.getElementById(returnTo)?.focus({ preventScroll: true });
    returnTo = '';
  }
}

// Keep the actual control under the pointer through the browser's native click.
// Pen, mouse and touch can all span a HUD refresh.
let press: {id:number; control:Element} | undefined;
const deliberate = new WeakSet<Event>();
export const pressed = (root:Element) => !!press && root.contains(press.control);
export const directClick = (event:MouseEvent) => !event.detail || deliberate.has(event);
// Activating a key can itself flip :focus-visible to true on a button that
// was clicked. Remember how the player arrived there, even if a HUD refresh
// has replaced that node, without removing focus or disrupting the tab order.
let usingTab = true;
export function keyboardButton(el:EventTarget|null) {
  return usingTab && el instanceof Element && el.matches('button,[role="button"]');
}
export function trackPresses() {
  window.addEventListener('keydown', e => { if (e.key === 'Tab') usingTab = true; }, true);
  const control = (e:Event) => (e.target as Element)?.closest?.('[data-a], [data-s], button');
  const clear = () => { press = undefined; };
  window.addEventListener('pointerdown', e => {
    if (!e.isPrimary) return;
    usingTab = false;
    const el = control(e);
    press = el && !e.button ? {id:e.pointerId, control:el} : undefined;
  }, true);
  window.addEventListener('pointerup', e => {
    const p = press;
    if (p?.id === e.pointerId) window.setTimeout(() => { if (press === p) clear(); }, 450);
  }, true);
  window.addEventListener('pointercancel', e => { if (press?.id === e.pointerId) clear(); }, true);
  window.addEventListener('blur', clear);
  window.addEventListener('click', e => {
    if (press && press.control === control(e)) deliberate.add(e);
    clear();
  }, true);
}

// On a touch screen the browser may consume the first tap after a flick to
// stop momentum, even after the sheet has settled. Only take over that tap
// if the same button stayed under the finger. Allow the final few pixels of
// inertial settling, never a pan or a tap to stop a fast-moving list.
export function trackSettledTap(sheet: HTMLElement, lastScroll: () => number) {
  let tap: { button: HTMLButtonElement; id: number; x: number; y: number; time: number; top: number; left: number } | undefined;
  const cancel = () => { tap = undefined; };
  const hit = (button: HTMLButtonElement, t: Touch) =>
    button.matches('button[data-a]:enabled') && button.contains(document.elementFromPoint(t.clientX, t.clientY));
  const still = (t: Touch) => tap && t.identifier === tap.id && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) <= 8;
  const settled = () => {
    if (!tap) return false;
    const {top, left} = tap.button.getBoundingClientRect();
    return Math.hypot(top - tap.top, left - tap.left) <= 3;
  };
  let movingUntil = 0, lastY = sheet.scrollTop;
  sheet.addEventListener('scroll', e => {
    if (e.target === sheet) {
      const y = sheet.scrollTop;
      movingUntil = Math.abs(lastY - y) > 5 ? performance.now() + 40 : 0;
      lastY = y;
    }
    if (!settled()) cancel();
  }, {capture:true, passive:true});
  sheet.addEventListener('touchstart', e => {
    cancel();
    const button = press?.control, t = e.touches[0], time = performance.now();
    if (!e.isTrusted || e.touches.length !== 1 || time < movingUntil || time - lastScroll() > 350 ||
        !(button instanceof HTMLButtonElement) || !sheet.contains(button) || !hit(button, t)) return;
    const {top, left} = button.getBoundingClientRect();
    // Use the actual touch interval. Rendering or a busy main thread can delay
    // delivery of touchend long after a short tap has physically finished.
    tap = {button, id:t.identifier, x:t.clientX, y:t.clientY, time:e.timeStamp, top, left};
  }, {passive:true});
  sheet.addEventListener('touchmove', e => {
    if (e.touches.length !== 1 || !still(e.touches[0])) cancel();
  }, {passive:true});
  window.addEventListener('pointerdown', cancel, true);
  window.addEventListener('pointercancel', cancel, true);
  window.addEventListener('blur', cancel);
  sheet.addEventListener('touchcancel', cancel, {passive:true});
  sheet.addEventListener('touchend', e => {
    const start = tap, t = e.changedTouches[0], same = t && still(t) && settled();
    cancel();
    if (!start || !same || e.touches.length || !e.cancelable || e.defaultPrevented ||
        e.timeStamp - start.time > 450 || press?.control !== start.button || !hit(start.button, t)) return;
    e.preventDefault(); // suppress the browser's compatibility click
    start.button.click();
  }, {passive:false});
}
