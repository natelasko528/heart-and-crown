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
  order: null as null | { kind: 'hold' | 'raid' | 'assault' },
  breakdown: '',
  settings: { sound: true, music: 0.75, sfxVol: 0.75 },
  flags: { moved: 0, breakdown: false, realm: false },
  ui: 0, // bump to force a UI refresh
};
export const img = (id: string) => `assets/img/${id}.webp`;
