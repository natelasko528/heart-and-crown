import type { State } from './sim/sim';
import type { BType } from './sim/data';
export type Tab = '' | 'build' | 'army' | 'learn' | 'realm' | 'menu';
export const app = {
  s: null as State | null,
  cam: { x: 0, y: 0, z: 0.9 },
  speed: 1,
  tab: '' as Tab,
  place: null as null | { type: BType; x: number; y: number },
  selB: 0, selC: 0,
  sel: [] as number[], // companies under direct command (selC mirrors the first of them)
  selE: 0, // a foreign company or an outlaw lair being looked at
  ask: null as null | { k: number; what: 'c' | 'b'; id: number; at: number }, // an attack that would start a war, waiting for a deliberate yes
  lasso: null as null | { x0: number; y0: number; x1: number; y1: number }, // drag-box after a long press, in canvas pixels
  order: null as null | { kind: 'hold' | 'raid' | 'assault' | 'amove' | 'patrol' | 'rally' | 'volley'; x?: number; y?: number }, // a command waiting for a tap on the map
  breakdown: '',
  settings: { sound: true, music: 0.75, sfxVol: 0.75, haptics: true, shake: true }, // saved as hc_settings (src/settings.ts)
  flags: { moved: 0, breakdown: false, realm: false } as { moved: number; breakdown: boolean; realm: boolean; marched?: boolean },
  ui: 0, // bump to force a UI refresh
};
// ---- engine: art versioning. The build fills __HC_ART__ with a content hash per file, so every art URL changes when
//      its file changes and /assets can be cached for a year (see vite.config.ts, vercel.json). Dev serves plain paths.
declare const __HC_ART__: Record<string, string> | undefined;
const ART: Record<string, string> = typeof __HC_ART__ !== 'undefined' ? __HC_ART__ : {};
export const assetUrl = (p: string) => ART[p] ? `${p}?v=${ART[p]}` : p;
export const img = (id: string) => assetUrl(`assets/img/${id}.webp`);
// ---- end engine
