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
