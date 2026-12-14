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
// Pen, mouse and touch can all span a HUD refresh. Never synthesize an action
// on release: scroll, cancelled contact and long-press must not spend anything.
let press: {id:number; control:Element} | undefined;
const deliberate = new WeakSet<Event>();
export const pressed = (root:Element) => !!press && root.contains(press.control);
export const directClick = (event:MouseEvent) => !event.detail || deliberate.has(event);
export function trackPresses() {
  const control = (e:Event) => (e.target as Element)?.closest?.('[data-a], [data-s], button');
  const clear = () => { press = undefined; };
  window.addEventListener('pointerdown', e => {
    if (!e.isPrimary) return;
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
