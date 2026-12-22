// The last resort when a part of the game keeps failing: stop, keep a copy of the realm, and say so plainly.
import { HALT_AFTER } from './sim/data';

export type Part = keyof typeof HALT_AFTER;
const fails: Record<Part, number> = { sim: 0, draw: 0, ui: 0, frame: 0 };
let halted = false, onHalt = () => false, onTitle = () => { };
export const stalled = () => halted;
/** A realm whose clock just failed may be half updated: it is not written over the last good checkpoint. */
export const unsound = () => halted || fails.sim > 0;
export function onProblem(halt: () => boolean, title: () => void) { onHalt = halt; onTitle = title; }
export function passed(part: Part) { fails[part] = 0; }
export function failed(part: Part, e: unknown) {
  if (fails[part]++ < 3) console.error(e);
  if (fails[part] >= HALT_AFTER[part]) show();
}
function show() {
  if (halted) return;
  halted = true;
  let kept = false;
  try { kept = onHalt(); } catch (e) { console.error(e); }
  const card = document.createElement('div');
  card.id = 'problem';
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'problem-title');
  card.style.cssText = 'position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;background:#1a120bf2;overflow:auto';
  card.innerHTML = `<div class="panel parch" style="max-width:420px;width:100%;padding:18px;border-radius:14px;text-align:center">
    <h2 id="problem-title" style="margin:0 0 8px">The game hit a problem</h2>
    <p style="font-size:15px">Your last autosave is safe on this device.${kept ? ' A recovery copy was kept too.' : ''}</p>
    <div style="display:flex;flex-direction:column;gap:10px"><button class="btn go" id="problem-reload">Reload</button><button class="btn" id="problem-title-back">Back to title</button></div></div>`;
  document.body.append(card);
  card.querySelector<HTMLButtonElement>('#problem-reload')!.onclick = () => location.reload();
  card.querySelector<HTMLButtonElement>('#problem-title-back')!.onclick = () => {
    card.remove();
    try { onTitle(); halted = false; for (const part of Object.keys(fails) as Part[]) fails[part] = 0; }
    catch { location.reload(); }
  };
  card.querySelector<HTMLButtonElement>('#problem-reload')!.focus();
}
