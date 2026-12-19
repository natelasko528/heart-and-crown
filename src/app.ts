import { fieldDefaults } from './field-preferences';
import type { State } from './sim/sim';
import type { BType } from './sim/data';
import type { LightSetting, WeatherSetting } from './settings';
export type Tab = '' | 'build' | 'army' | 'learn' | 'realm' | 'menu' | 'fleet' | 'banners';
export const app = {
  onlineSeat: 0,
  onlineShortcut: null as {left:number;bottom:number}|null,
  s: null as State | null,
  cam: { x: 0, y: 0, z: 0.9 },
  speed: 1,
  tab: '' as Tab,
  place: null as null | { type: BType; x: number; y: number },
  selB: 0, selC: 0, ship: 0, sail: '' as ''|'trade'|'patrol'|'move'|'land',
  sel: [] as number[], // companies under direct command (selC mirrors the first of them)
  hudBottom: Infinity, // first row covered by a phone order sheet
  hudTop: 0, // css px from the top of the map that the top bars cover (floating numbers stay below it)
  tradePin: null as null | {ship:number; x:number; y:number; radius:number; tx:number; ty:number},
  tradePanels: [] as {left:number; right:number; top:number; bottom:number}[], // floating controls in map coordinates
  boxNext: false, // touch: the next drag on the map draws a selection box at once (the Box chip), no long press needed
  selE: 0, // inspected company or camp id, or negative rival seat in solo play
  ask: null as null | { k: number; what: 'c' | 'b' | 'general'; id: number; at: number; force?: 'army'|'leader'|'selection' }, // an attack that would start a war, waiting for a deliberate yes
  lasso: null as null | { x0: number; y0: number; x1: number; y1: number }, // drag-box after a long press, in canvas pixels
  order: null as null | { kind: 'hold' | 'raid' | 'assault' | 'amove' | 'patrol' | 'rally' | 'volley'; x?: number; y?: number }, // a command waiting for a tap on the map
  hover: null as null | { x: number; y: number; ok: boolean }, // mouse only: the tile under the pointer (outlined on the map)
  goal: null as null | { type: BType; near: [number, number]; within: number; label: string }, // while placing: the tiles that satisfy the objective (within `within` tiles of `near`) are lit gold
  breakdown: '',
  settings: { ...fieldDefaults, boxDelay:350, three:true, clarity:false, light: 'cycle' as LightSetting, weather: 'auto' as WeatherSetting, sound: true, music: 0.75, sfxVol: 0.75, haptics: true, shake: true }, // saved as hc_settings (src/settings.ts)
  flags: { moved: 0, breakdown: false, realm: false } as { moved: number; breakdown: boolean; realm: boolean; marched?: boolean },
  ui: 0, // bump to force a UI refresh
};
/** True with a mouse or trackpad as the main pointer: the words say Click instead of Tap (read each time, a hybrid may change). */
export const isFine = () => typeof matchMedia === 'function' && (matchMedia('(pointer: fine)').matches || (!matchMedia('(pointer: coarse)').matches && !navigator.maxTouchPoints)); // some desktop browsers report no pointer at all: no touch screen then means a mouse
/** UI text for the pointer in use: "Tap to pick" stays on a touch screen, a mouse reads "Click to pick". */
export function inputText(t: string): string { return isFine() ? t.replace(/\bTap\b/g, 'Click').replace(/\btap\b/g, 'click').replace(/\bTapping\b/g, 'Clicking').replace(/\btapping\b/g, 'clicking').replace(/\btapped\b/g, 'clicked').replace(/\btaps\b/g, 'clicks').replace(/\bTaps\b/g, 'Clicks').replace(/\bdouble tap\b/g, 'double-click') : t; }
/** The same for a piece of HTML: only text between tags is changed, never an attribute or an id. */
export const inputHtml = (h: string) => isFine() && /ap/.test(h) ? h.replace(/>([^<]+)</g, (_m, t: string) => '>' + inputText(t) + '<') : h;
// ---- engine: art versioning. The build fills __HC_ART__ with a content hash per file, so every art URL changes when
//      its file changes and /assets can be cached for a year (see vite.config.ts, vercel.json). Dev serves plain paths.
declare const __HC_ART__: Record<string, string> | undefined;
const ART: Record<string, string> = typeof __HC_ART__ !== 'undefined' ? __HC_ART__ : {};
export const assetUrl = (p: string) => ART[p] ? `${p}?v=${ART[p]}` : p;
export const img = (id: string) => assetUrl(`${id === 'harbor' || id === 'cutter' || id === 'barge' ? 'ships' : 'assets/img'}/${id}.webp`);
// ---- end engine
