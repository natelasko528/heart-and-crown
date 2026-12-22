import './field-preferences.css';
import { applyFieldSettings, fieldDefaults, preference, readFieldSettings } from './field-preferences';
import { holdChoices, holdDelay } from './box-model';
import { setSoloSnow } from './sim/snow';
// Settings, the About page and "delete all save data". Player data lives in localStorage under hc_*
// keys on this device (see public/privacy.html); nothing is sent anywhere.
import { clearPadConfig } from './pad-state';
import { view } from './world/view';
import { app } from './app';
import { offlineRow, offlineStatus } from './platform';

declare const __HC_APP_VERSION__: string | undefined;
export const APP_VERSION = typeof __HC_APP_VERSION__ !== 'undefined' ? __HC_APP_VERSION__ : 'dev';

export const KEYS = { save: 'hc_save_v1', settings: 'hc_settings', tutorial: 'hc_tut_done' };
const LIGHT = { cycle: 'Day cycle', dawn: 'Dawn', day: 'Day', dusk: 'Dusk', night: 'Night' };
const WEATHER = { auto: 'Automatic', clear: 'Clear', cloudy: 'Cloudy', mist: 'Mist', rain: 'Rain', storm: 'Storm', snow: 'Snow' };
export type LightSetting = keyof typeof LIGHT;
export type WeatherSetting = keyof typeof WEATHER;

function choice<T extends string>(labels: Record<T, string>, value: unknown, fallback: T): T {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(labels, value) ? value as T : fallback;
}

export function changeSky(select: HTMLSelectElement) {
  const st = app.settings;
  if(select.dataset.field){
    Object.assign(st,readFieldSettings({...st,[select.dataset.field]:select.value}));
    applyFieldSettings(st);
    saveSettings();
    app.ui++;
    return;
  }
  if (select.id === 'set-box-delay') {
    st.boxDelay = holdDelay(Number(select.value));
    saveSettings();
    return;
  }
  if (select.id === 'set-light') st.light = choice(LIGHT, select.value, st.light);
  else if (select.id === 'set-weather') st.weather = choice(WEATHER, select.value, st.weather);
  else return;
  if(app.s)setSoloSnow(app.s,st.weather);
  saveSettings();
  app.ui++;
}

function skyPicker(key: 'weather' | 'light') {
  const light = key === 'light';
  const lines = light
    ? 'M2 17h20M6 21h12M6 17a6 6 0 1 1 12 0M12 7V3M3 7l3 3M21 7l-3 3'
    : 'M6 17a4.5 4.5 0 0 1-.4-9A6.6 6.6 0 0 1 18 10a3.5 3.5 0 1 1 0 7zM7 20h10';
  const options = Object.entries(light ? LIGHT : WEATHER).map(([id, label]) =>
    `<option value="${id}"${app.settings[key] === id ? ' selected' : ''}>${label}</option>`).join('');
  return `<label class="sky-picker">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="${lines}"/></svg>
    ${light ? 'Time of day' : 'Weather'}
    <select id="set-${key}">${options}</select>
  </label>`;
}

const DEFAULTS = () => ({ ...fieldDefaults, boxDelay:350, three:true, clarity:false, light: 'cycle' as const, weather: 'auto' as const, sound: true, music: 0.75, sfxVol: 0.75, haptics: true, shake: !reducedMotion() });
function reducedMotion() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } }

/** Read hc_settings over the defaults. A damaged or odd value falls back to its default, never throws. */
export function loadSettings() {
  const d = DEFAULTS(); let saved: Record<string, unknown> = {};
  try { const j = JSON.parse(localStorage.getItem(KEYS.settings) || '{}'); if (j && typeof j === 'object') saved = j; } catch { /* default */ }
  const st = app.settings as typeof app.settings & { musicWas?: number };
  const vol = (v: unknown, dv: number) => typeof v === 'number' && v >= 0 && v <= 1 ? v : dv;
  const bool = (v: unknown, dv: boolean) => typeof v === 'boolean' ? v : dv;
  Object.assign(st,readFieldSettings(saved));
  applyFieldSettings(st);
  st.boxDelay = holdDelay(saved.boxDelay);
  st.three = bool(saved.three,d.three);
  st.clarity = bool(saved.clarity,d.clarity);
  st.light = choice(LIGHT, saved.light, d.light);
  st.weather = choice(WEATHER, saved.weather, d.weather);
  st.sound = bool(saved.sound, d.sound); st.music = vol(saved.music, d.music); st.sfxVol = vol(saved.sfxVol, d.sfxVol);
  st.haptics = bool(saved.haptics, d.haptics); st.shake = bool(saved.shake, d.shake);
  if (typeof saved.musicWas === 'number') st.musicWas = vol(saved.musicWas, d.music);
  return { hasViewPreference: typeof saved.three === 'boolean' };
}
let settingsUnsaved=false;
export function saveSettings() {
  try {
    localStorage.setItem(KEYS.settings, JSON.stringify(app.settings));
    settingsUnsaved=false;
  } catch { settingsUnsaved=true; }
  const notice=typeof document==='undefined'?null:document.getElementById('settings-unsaved');
  if(notice)notice.hidden=!settingsUnsaved;
}

/** Clear local game data. The enclosing transaction also clears the save revision. */
export function deleteAllData() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('hc_')) localStorage.removeItem(k); } catch { return false; }
  return true;
}
export function resetPreferences() {
  const st = app.settings as typeof app.settings & { musicWas?: number }; delete st.musicWas; Object.assign(st, DEFAULTS());applyFieldSettings(st);
  clearPadConfig();
}

const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const switchMark = (on: boolean) => `<span class="switch-mark" aria-hidden="true">${on ? 'On' : 'Off'}</span>`;

function toggle(id: string, label: string, hint: string, on: boolean) {
  return `<button class="pref-toggle" data-s="set:${id}" id="set-${id}" role="switch" aria-checked="${on}">
    <span><b>${label}</b>${hint}</span>${switchMark(on)}</button>`;
}

// The quick controls and the settings screen dispatch to separate input handlers.
export function volumeRow(channel: 'music' | 'sfx', where: 'menu' | 'settings') {
  const music = channel === 'music', cur = music ? app.settings.music : app.settings.sfxVol;
  const label = music ? 'Music' : 'Effects', action = music ? 'mus' : 'sfxv';
  const levels = [0, 0.25, 0.5, 0.75, 1].map(v => {
    const value = v * 100, active = Math.abs(cur - v) < 0.13;
    const input = where === 'menu'
      ? `data-a="${action}:${v}" id="${action}-${value}"`
      : `data-s="vol:${channel}:${v}" id="vol-${channel}-${value}"`;
    return `<button ${input} aria-pressed="${active}" class="${active ? 'on' : ''}">${v ? value + '%' : 'Off'}</button>`;
  }).join('');
  return `<div class="volume-row"><b>${label}</b><div class="seg" role="group" aria-label="${label} volume">${levels}</div></div>`;
}

/** The settings page. `confirming`: the delete button has been tapped once and asks again. */
export function settingsHtml(o: { confirming: boolean; inGame: boolean; note?: string }) {
  const st = app.settings, hasVib = 'vibrate' in navigator || isNativeShell();
  return `<div class="mbar prefs-head"><h1>Settings</h1><button data-s="set-close" aria-label="Close settings">×</button></div>
    <div class="preferences parch">
      ${o.note ? `<p role="status">${esc(o.note)}</p>` : ''}
      <p id="settings-unsaved" role="status" ${settingsUnsaved?'':'hidden'}>Settings apply to this session only. Free up storage or allow site data, then change a setting to try again.</p>
      <div class="sky-pickers">${skyPicker('light')}${skyPicker('weather')}</div>
      <small>Snow slows marches, especially on hills. Private matches share automatic weather.</small>
      <section>
        <h2>View &amp; controls</h2>
        <label class="box-delay">Hold to select
          <select id="set-box-delay">${holdChoices.map(ms=>`<option value="${ms}"${st.boxDelay===ms?' selected':''}>${ms} ms${ms===350?' · Default':''}</option>`).join('')}</select>
          <small>Hold on the battlefield, then drag around your troops. Use Box for an immediate selection.</small>
        </label>
        <div class="field-preferences">
          ${preference('hud',st)}${preference('palette',st)}${preference('rendering',st)}${preference('diagnostics',st)}
          ${preference('panSpeed',st)}${preference('turnSpeed',st)}${preference('zoomSpeed',st)}
        </div>
        <small>Command size adapts to the available space. Battery reduces detail. Quality keeps adaptive scaling on.</small>
        <button class="pref-toggle" data-s="controller" id="set-controller"><span><b>Controller</b>Connect, remap buttons and adjust sticks.</span><span aria-hidden="true">›</span></button>
        ${view.failed ? '<p>3D could not start on this device. Playing in 2D.</p>' : toggle('three', '3D valley', 'Rotate with the camera controls or Q and E. Switch off for 2D.', st.three)}
        ${toggle('clarity', 'Clearer battlefield', 'Reduce haze and brighten nights. Scouting range stays the same.', st.clarity)}
        ${toggle('shake', 'Screen shake', 'Shake the view when your keep takes a hit.', st.shake !== false)}
        ${hasVib ? toggle('haptics', 'Vibration', 'Feel a pulse when selecting troops or giving orders.', st.haptics !== false) : ''}
      </section>
      <section>
        <h2>Audio</h2>
        ${toggle('sound', 'Sound', st.sound ? 'Mute all audio with one switch.' : 'Muted. Your volume settings are saved.', st.sound)}
        ${volumeRow('music', 'settings')}${volumeRow('sfx', 'settings')}
        <div class="field-preferences">${preference('weatherMix',st)}${preference('spatial',st)}</div>
      </section>
      <section class="pref-offline">${offlineRow()}</section>
      <section class="pref-data">
        <h2>Saved data</h2>
        ${o.confirming
          ? `<p><b>Delete everything?</b> All saved realms, ${o.inGame ? 'including the realm you are playing, ' : ''}your Hall of Reigns, settings and tutorial progress will be erased from this device. This cannot be undone.</p>
             <div class="row"><button class="btn grow" data-s="del-no" id="del-no">Cancel</button><button class="btn grow" data-s="del-yes" id="del-yes">Delete all</button></div>`
          : `<p>Your realms, Hall of Reigns and settings are saved locally. Device backups may include them.</p>
             <button data-s="del-ask" id="del-ask">Delete all save data</button>`}
      </section>
      <div class="pref-links">
        <button data-s="about" id="set-about">About &amp; privacy <span aria-hidden="true">›</span></button>
        <button data-s="set-close">${o.inGame ? 'Back to the realm' : 'Done'}</button>
      </div>
    </div>`;
}

export function aboutHtml(inGame: boolean) {
  return `<div class="mbar"><button class="btn sm skipb" data-s="about-close">Close ›</button></div><h1 style="font-size:30px">Hearth &amp; Crown<small>Version ${esc(APP_VERSION)}</small></h1>
    <div class="panel parch">
      <p style="margin-top:0">A medieval strategy game: raise a hamlet into a kingdom, and outbuild, outthink or outfight the rival courts of the valley.</p>
      <label class="f">Privacy</label>
      <p style="margin:0 0 8px">No account, no ads, no analytics, no tracking. Your realms, Hall of Reigns and settings are saved locally. Device backups may include them.</p>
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
