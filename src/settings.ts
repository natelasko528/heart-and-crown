// Settings, the About page and "delete all save data". Everything the game keeps lives in localStorage under hc_*
// keys on this device (see public/privacy.html); nothing is sent anywhere.
import { view } from './world/view';
import { app } from './app';
import { offlineStatus } from './platform';

declare const __HC_APP_VERSION__: string | undefined;
export const APP_VERSION = typeof __HC_APP_VERSION__ !== 'undefined' ? __HC_APP_VERSION__ : 'dev';

export const KEYS = { save: 'hc_save_v1', unreadable: 'hc_save_v1_unreadable', settings: 'hc_settings', tutorial: 'hc_tut_done' };
const DEFAULTS = () => ({ three:true, sound: true, music: 0.75, sfxVol: 0.75, haptics: true, shake: !reducedMotion() });
function reducedMotion() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } }

/** Read hc_settings over the defaults. A damaged or odd value falls back to its default, never throws. */
export function loadSettings() {
  const d = DEFAULTS(); let saved: Record<string, unknown> = {};
  try { const j = JSON.parse(localStorage.getItem(KEYS.settings) || '{}'); if (j && typeof j === 'object') saved = j; } catch { /* default */ }
  const st = app.settings as typeof app.settings & { musicWas?: number };
  const vol = (v: unknown, dv: number) => typeof v === 'number' && v >= 0 && v <= 1 ? v : dv;
  const bool = (v: unknown, dv: boolean) => typeof v === 'boolean' ? v : dv;
  st.three = bool(saved.three,d.three);
  st.sound = bool(saved.sound, d.sound); st.music = vol(saved.music, d.music); st.sfxVol = vol(saved.sfxVol, d.sfxVol);
  st.haptics = bool(saved.haptics, d.haptics); st.shake = bool(saved.shake, d.shake);
  if (typeof saved.musicWas === 'number') st.musicWas = vol(saved.musicWas, d.music);
}
export function saveSettings() { try { localStorage.setItem(KEYS.settings, JSON.stringify(app.settings)); } catch { /* private mode / full */ } }

/** Remove all local game data, including the Hall of Reigns and recovery copy. */
export function deleteAllData() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('hc_')) localStorage.removeItem(k); } catch { return false; }
  const st = app.settings as typeof app.settings & { musicWas?: number }; delete st.musicWas; Object.assign(st, DEFAULTS());
  return true;
}

const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const toggle = (id: string, label: string, hint: string, on: boolean) => `<button class="item" data-s="set:${id}" id="set-${id}" role="switch" aria-checked="${on}"><span class="t"><b>${label}: ${on ? 'on' : 'off'}</b>${hint}</span></button>`;
const vol = (id: string, label: string, cur: number, dim: boolean) => `<div class="item" style="flex-wrap:wrap;opacity:${dim ? 0.5 : 1}"><span class="t" style="flex:1 1 100%"><b>${label}</b></span><div class="seg" style="flex:1 1 100%">${[0, 0.25, 0.5, 0.75, 1].map(v => `<button aria-label="${label} ${v * 100}%" aria-pressed="${Math.abs(cur - v) < 0.13}" data-s="vol:${id}:${v}" id="vol-${id}-${v * 100}" class="${Math.abs(cur - v) < 0.13 ? 'on' : ''}" style="min-height:48px;font-size:14px">${v ? v * 100 + '%' : 'Off'}</button>`).join('')}</div></div>`;

/** The settings page. `confirming`: the delete button has been tapped once and asks again. */
export function settingsHtml(o: { confirming: boolean; inGame: boolean; note?: string }) {
  const st = app.settings, hasVib = 'vibrate' in navigator || isNativeShell();
  return `<div class="mbar"><button class="btn sm skipb" data-s="set-close">Close ›</button></div><h1 style="font-size:30px">Settings</h1>
    ${o.note ? `<div class="panel parch"><p style="margin:0">${esc(o.note)}</p></div>` : ''}
    <div class="panel parch"><div class="list">
      <button class="item" data-s="about" id="set-about"><span class="t"><b>About and privacy ›</b>Credits, version and the privacy policy.</span></button>
      ${view.failed ? '<p class="note">3D could not start on this device. Playing in 2D.</p>' : toggle('three', '3D valley', 'Rotate with Q and E or the camera buttons. Switch off to play in 2D.', st.three)}
      ${toggle('sound', 'Sound', 'Music and effects. Off silences everything.', st.sound)}
      ${vol('music', 'Music volume', st.music, !st.sound)}${vol('sfx', 'Sound effects volume', st.sfxVol, !st.sound)}
      ${hasVib ? toggle('haptics', 'Vibration', 'A short buzz when you select a company, give an order or start a selection box.', st.haptics !== false) : ''}
      ${toggle('shake', 'Screen shake', 'The map shakes when your keep is struck. Turn off for reduced motion.', st.shake !== false)}
    </div>
    <label class="f">Saved data</label>
    ${o.confirming
      ? `<p style="margin:0 0 8px"><b>Delete everything?</b> ${o.inGame ? 'The realm you are playing, ' : 'Your saved realm, '}your Hall of Reigns, settings and tutorial progress will be erased from this device. This cannot be undone.</p>
         <div class="row"><button class="btn grow" data-s="del-no" id="del-no">Cancel</button><button class="btn grow" data-s="del-yes" id="del-yes" style="background:linear-gradient(#e2685c,#b3312a);color:#fff3d3;border-color:#6d1a14">Delete all</button></div>`
      : `<p class="note" style="margin:0 0 8px">Your realm, Hall of Reigns and settings are kept only on this device.</p><button class="btn" data-s="del-ask" id="del-ask" style="width:100%">Delete all save data</button>`}
    </div>
    <div class="stack"><button class="btn go" data-s="set-close">${o.inGame ? 'Back to the realm' : 'Done'}</button></div>`;
}

export function aboutHtml(inGame: boolean) {
  return `<div class="mbar"><button class="btn sm skipb" data-s="about-close">Close ›</button></div><h1 style="font-size:30px">Hearth &amp; Crown<small>Version ${esc(APP_VERSION)}</small></h1>
    <div class="panel parch">
      <p style="margin-top:0">A medieval strategy game: raise a hamlet into a kingdom, and outbuild, outthink or outfight the rival courts of the valley.</p>
      <label class="f">Privacy</label>
      <p style="margin:0 0 8px">No account, no ads, no analytics, no tracking. Your realm, Hall of Reigns and settings are stored only on this device.</p>
      <p id="offline-status" role="status" style="margin:0 0 8px"><b>${esc(offlineStatus())}</b></p>
      <button class="btn" data-s="privacy" id="about-privacy" style="width:100%">Read the privacy policy</button>
      <label class="f">Credits</label>
      <p style="margin:0">Design and code: the Hearth &amp; Crown developer.<br>Illustrations: generated with an AI image model (GPT Image) from prompts written for this game, then curated.<br>Music: synthesised live in the game. Sound effects: recordings released as CC0 (public domain) by Kenney (kenney.nl), StarNinjas, rubberduck, themightyglider, Thimras, MedicineStorm, StumpyStrust, fvcalderan, 0new4y, PWL, qubodup, Vehicle and other OpenGameArt contributors, listed in full in assets/sfx/LICENSES.md.<br>Cinzel by the Cinzel Project Authors (SIL Open Font License 1.1).<br>World models created in Blender. Built with TypeScript, Three.js, Vite and Capacitor. Licensed under the MIT License.</p>
    </div>
    <div class="stack"><button class="btn go" data-s="about-close">${inGame ? 'Back' : 'Done'}</button></div>`;
}

/** The privacy policy (public/privacy.html) shown inside the app, so it also works offline and in the native shell. */
export function privacyHtml() {
  return `<div class="docv"><div class="mbar"><button class="btn sm skipb" data-s="privacy-close">Close ›</button></div><iframe src="privacy.html" title="Privacy policy"></iframe></div>`;
}

function isNativeShell() { try { return !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(); } catch { return false; } }
