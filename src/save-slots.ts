import { img } from './app';
import { escapeText } from './court';
import { KEYS } from './settings';
import { isNewer, looksLikeSave } from './sim/checkpoint';
import { ERA_NAMES } from './sim/data';
import { fmtTime, type State } from './sim/sim';
import './save-slots.css';

// Slot 1 remains the original plain v1 save. The slot list is rebuilt from
// snapshots so a failed write cannot leave a separate index out of sync.
export const slotKeys = [KEYS.save, ...[2, 3, 4].map(n => KEYS.save + '_' + n)];
export type Save = State & {
  resume?: { x: number; y: number; z: number; yaw?: number; tilt?: number; paused: boolean; speed: number; savedAt?: number; sequence?: number };
};
export type Slot = {
  id: number; key: string; replacing?: boolean; raw: string | null; state?: Save; issue?: 'damaged' | 'newer' | 'finished';
};
export function readSlot(key: string, index: number, failed: string | null): Slot {
  const raw = localStorage.getItem(key);
  const slot: Slot = { id: index + 1, key, raw };
  if (raw === null) return slot;
  try {
    const s: Save = JSON.parse(raw);
    if (isNewer(s)) slot.issue = 'newer';
    else if (s?.v === 1 && s.over) slot.issue = 'finished';
    else if (s?.v === 1 && raw !== failed && looksLikeSave(s)) slot.state = s;
    else slot.issue = 'damaged';
  } catch { slot.issue = 'damaged'; }
  return slot;
}

export function timestamp(s: Save, display = false) {
  const t = display ? s.resume?.savedAt : s.resume?.sequence ?? s.resume?.savedAt;
  return t && Number.isSafeInteger(t) && t > 0 && t < 8.64e15 ? t : 0;
}
export function latestSlot(slots: Slot[]) {
  return slots.filter(s => s.state).sort((a, b) => timestamp(b.state!) - timestamp(a.state!))[0];
}

function description(slot: Slot) {
  const s = slot.state;
  const label = 'Slot ' + slot.id + ' · ';
  if (!s) return label + (slot.issue === 'newer' ? 'Update the game to continue this reign' : slot.issue === 'finished' ? 'Finished' : 'Unreadable save');
  const date = timestamp(s,true);
  const when = date ? new Date(date).toLocaleString(undefined, { dateStyle:'medium', timeStyle:'short' }) : '';
  return `<b>${label}Map #${s.seed}</b>
    <span>${s.layout === 'straits' ? 'Straits' : 'Classic'} · ${escapeText(s.size)} · ${['Squire','Knight','King'][s.difficulty]}</span>
    <span>${ERA_NAMES[s.kingdoms[0].era]} · ${fmtTime(s.time)} played${s.resume?.paused ? ' · Paused' : ''}</span>
    ${when ? `<time>${escapeText(when)}</time>` : ''}`;
}

export function realmsHtml(slots: Slot[], replacing: boolean, notice = '') {
  const occupied = slots.filter(s => s.raw !== null);
  const free = slotKeys.length - occupied.length;
  const hint = replacing ? 'All slots are full. Choose a realm to replace or return to setup.'
    : free ? `${free} of ${slotKeys.length} slots free. New realms use the first free slot.` : 'All slots are full.';
  return `<div class="mbar"><button class="btn sm skipb" data-s="${replacing ? 'replace-cancel' : 'history-close'}">Back to ${replacing ? 'setup' : 'title'}</button></div>
    <h1>Saved realms<small>${hint}</small></h1>
    ${notice ? `<div class="panel parch" role="status">${escapeText(notice)}</div>` : ''}
    <div class="realm-list">${occupied.map(slot => `
      <section class="panel parch">
        <div class="realm-info">${slot.state ? `<img src="${img('diff_' + slot.state.difficulty)}" alt="">` : ''}
          <div>${description(slot)}</div></div>
        <div class="row">${replacing ? `<button class="btn grow" aria-label="Replace slot ${slot.id}" data-s="realm-replace:${slot.id}">Replace…</button>` : `
          ${slot.state ? `<button class="btn grow go" aria-label="Resume slot ${slot.id}" data-s="realm-resume:${slot.id}">Resume</button>` : ''}
          <button class="btn" aria-label="Delete slot ${slot.id}" data-s="realm-delete:${slot.id}">Delete…</button>`}</div>
      </section>`).join('')}</div>`;
}

export function confirmSlotHtml(slot: Slot, replacing: boolean) {
  return `<h1>${replacing ? 'Replace' : 'Delete'} slot ${slot.id}?</h1>
    <div class="panel parch"><div class="realm-info"><div>${description(slot)}</div></div>
    <p>${replacing ? 'Entering the new map will permanently replace this save.' : 'This permanently deletes this save from this device.'} Other realms will stay saved.</p></div>
    <div class="stack">${replacing ? `
      <button class="btn go" data-s="replace-cancel">Back to setup</button>
      <button class="btn" data-s="replace-yes">Replace and continue</button>` : `
      <button class="btn go" data-s="realm-cancel">Cancel</button>
      <button class="btn war" data-s="realm-erase">Delete slot ${slot.id}</button>`}</div>`;
}
