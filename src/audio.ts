// Hearth & Crown mixes bundled recordings and instruments synthesised at runtime with Web Audio.
//
//   Engine   one audio graph on any BaseAudioContext (live or offline): buses, reverb, compressor, limiter
//   score    recorded stereo cues through the music bus, with synthesized fallback and offline rendering
//   voices   lute and harp (Karplus-Strong, rendered once per pitch), recorder, viol, hurdy-gurdy drone, horn,
//            frame drum / tabor / war drum, small bells and a tolling church bell
//   pieces   written in scale degrees, arranged per pass; a look-ahead scheduler plays them and crossfades
//   sfx      layered one-shots, rate-limited so a battle does not turn into noise
//   ambience wind, precipitation, thunder, birdsong and fire crackle on the effects bus
//
// The live wrapper at the bottom owns the single AudioContext, unlocks it on the first gesture and reads
// app.settings ({ sound, music, sfxVol }) on every pump, so callers only flip settings.
import { OrchestralScore } from './orchestral';
import { weatherGain } from './field-preferences';
import { project, view } from './world/view';
import { app } from './app';
import { T } from './sim/data';
import type { State } from './sim/sim';
import { strokes } from './sim/duel';
import { weapons, type AttackForm, type Weapon } from './sim/armory';
import { skyAt, type Sky } from './sky';
import { WeatherAudio } from './weather-audio';
import { battleTime } from './world/time';

import { REPERTOIRE } from './music-repertoire';

type Ctx = BaseAudioContext;
export interface MusicState {
  screen: 'title' | 'game' | 'end'; era?: number; war?: boolean; danger?: boolean; calamity?: boolean; won?: boolean;
  night?: boolean; sailing?: boolean; exploring?: boolean; prosperous?: boolean; studying?: boolean;
}

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
function mulberry(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------------------------------------
// The score. Melodies are written in scale degrees of the section's mode: "5" is the fifth degree,
// "'" raises and "," lowers an octave, "#"/"b" bend a note (musica ficta at cadences), ":n" is the
// length in eighth notes, "-" is a rest. Chords are one diatonic triad per bar; "o" leaves the third out.
// ------------------------------------------------------------------------------------------------
const MODES = { ionian: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10] };
type Mode = keyof typeof MODES;
type Ins = 'lute' | 'harp' | 'rec' | 'viol' | 'horn' | 'bells' | 'organ';
interface Sec { root: number; mode: Mode; chords: string; mel: string; ctr?: string }
interface Arr { mel?: Ins; oct?: number; var?: 1; dbl?: Ins; ctr?: Ins; lute?: 'arp' | 'strum' | 'bass' | 'ost'; harp?: 1; drone?: 1 | 2; drum?: string; bells?: 'sparse' | 'peal' | 'toll'; open?: 1; bars?: number }
type Pass = [string, Arr];
export interface Piece { unit: number; bar: number; meter: '6/8' | '3/4' | '4/4'; gain: number; delay?: number; secs: Record<string, Sec>; forms: Pass[][] }

const D4 = 62, G4 = 67;
const PIECES: Record<string, Piece> = {
  ...REPERTOIRE,
  // "Hearth": the peaceful theme. A lilting 6/8 dance in D Dorian with a brighter G Mixolydian strain.
  // One form per age: the tune stays, the band around it grows.
  peace: {
    unit: 60 / 72 / 3, bar: 6, meter: '6/8', gain: 1,
    secs: {
      A: { root: D4, mode: 'dorian', chords: '1 1 7 5 1 3 5o 1',
        mel: "1:2 2 3:2 4 | 5:3 3:2 1 | 7,:2 1 2:2 3 | 2:3 5,:3 | 1:2 2 3:2 4 | 5:2 6 7:2 5 | 4:2 3 2:2 7,# | 1:6",
        ctr: "5,:2 4, 3,:2 2, | 1,:2 2, 3,:2 5, | 4,:3 2,:3 | 7,,:2 1, 2,:3 | 5,:2 4, 3,:2 2, | 3,:3 5,:2 3, | 5,:3 5,:2 2, | 1,:6" },
      B: { root: D4, mode: 'dorian', chords: '3 7 1 5 4 7 5o 1',
        mel: "5:2 5 7:2 5 | 4:2 3 4:3 | 3:2 3 5:2 3 | 2:3 - 5, 7, | 1':2 7 6:2 5 | 6:2 5 4:2 3 | 2:2 3 2:2 7,# | 1:6",
        ctr: "3,:3 5,:3 | 2,:3 4,:3 | 1,:3 3,:3 | 5,:3 2,:3 | 4,:3 6,:3 | 4,:3 2,:3 | 5,:3 5,:2 2, | 1,:6" },
      C: { root: G4, mode: 'mixolydian', chords: '1 7 1 5 4 1 7 1',
        mel: "1 2 3 5:2 3 | 4:2 3 2:3 | 1 2 3 5:2 6 | 5:3 2:3 | 6:2 5 4:2 3 | 5:2 3 1:3 | 2:2 3 2 1 7, | 1:6",
        ctr: "1,:3 3,:3 | 2,:2 3, 4,:3 | 3,:3 1,:3 | 5,:3 7,,:3 | 4,:3 1,:3 | 3,:3 1,:2 3, | 7,,:3 2,:3 | 1,:6" },
    },
    forms: [
      [ // Dark Age: a lute alone over a drone, open fifths
        ['A', { lute: 'bass', drone: 2, open: 1, bars: 4 }], ['A', { mel: 'lute', drone: 2, open: 1 }], ['A', { mel: 'lute', var: 1, lute: 'bass', drone: 2, open: 1 }],
        ['B', { mel: 'lute', lute: 'bass', drone: 2, open: 1 }], ['A', { mel: 'harp', oct: 1, lute: 'bass', drone: 2, open: 1 }], ['B', { mel: 'lute', var: 1, lute: 'bass', drone: 2, open: 1 }], ['A', { lute: 'arp', drone: 2, open: 1 }],
      ],
      [ // Feudal Age: recorder takes the tune, a frame drum joins
        ['A', { mel: 'rec', oct: 1, lute: 'arp', drone: 1 }], ['A', { mel: 'rec', oct: 1, var: 1, lute: 'arp', drone: 1, drum: 'soft' }], ['B', { mel: 'rec', oct: 1, lute: 'arp', drone: 1, drum: 'dance' }],
        ['A', { mel: 'lute', lute: 'bass', harp: 1, drum: 'soft' }], ['C', { mel: 'rec', lute: 'strum', drone: 1, drum: 'dance' }], ['B', { mel: 'rec', oct: 1, var: 1, lute: 'arp', drone: 1, drum: 'dance' }], ['A', { lute: 'arp', harp: 1, drone: 1, drum: 'soft' }],
      ],
      [ // High Middle Ages: full band with harp, viol and bells
        ['A', { mel: 'rec', oct: 1, lute: 'arp', harp: 1, drone: 2, drum: 'dance' }], ['A', { mel: 'rec', oct: 1, var: 1, ctr: 'viol', lute: 'arp', drone: 2, drum: 'dance', bells: 'sparse' }], ['B', { mel: 'viol', lute: 'arp', harp: 1, drone: 2, drum: 'soft' }],
        ['C', { mel: 'rec', dbl: 'bells', lute: 'strum', harp: 1, drone: 1, drum: 'dance' }], ['C', { mel: 'rec', var: 1, ctr: 'viol', lute: 'arp', drone: 1, drum: 'dance', bells: 'peal' }], ['B', { mel: 'rec', oct: 1, lute: 'strum', harp: 1, drone: 2, drum: 'dance', bells: 'sparse' }],
        ['A', { harp: 1, lute: 'bass', drone: 2, bells: 'peal' }], ['A', { mel: 'lute', ctr: 'viol', harp: 1, drone: 2, drum: 'soft' }],
      ],
      [ // Renaissance: the drone is gone, the bright strain leads and a second voice answers the tune
        ['C', { mel: 'rec', oct: 1, ctr: 'lute', harp: 1, lute: 'bass', drum: 'soft' }], ['C', { mel: 'rec', oct: 1, var: 1, ctr: 'viol', lute: 'arp', drum: 'dance', bells: 'sparse' }], ['A', { mel: 'rec', oct: 1, ctr: 'viol', lute: 'arp', harp: 1, drum: 'dance' }],
        ['B', { mel: 'lute', var: 1, ctr: 'viol', harp: 1, drum: 'soft', bells: 'sparse' }], ['C', { mel: 'viol', dbl: 'rec', ctr: 'lute', lute: 'strum', drum: 'dance' }], ['A', { mel: 'rec', oct: 1, var: 1, ctr: 'viol', lute: 'strum', harp: 1, drum: 'dance', bells: 'peal' }],
        ['C', { ctr: 'viol', harp: 1, lute: 'arp', bells: 'peal' }],
      ],
    ],
  },
  // "Hearth & Crown": the title theme, a stately 3/4 in D Dorian.
  title: {
    unit: 60 / 84 / 2, bar: 6, meter: '3/4', gain: 1,
    secs: {
      T1: { root: D4, mode: 'dorian', chords: '1 7 1 5 3 7 5o 1', mel: "1:4 5:2 | 4:2 3:2 2:2 | 3:4 1:2 | 2:6 | 3:4 5:2 | 7:2 6:2 5:2 | 4:2 2:2 7,#:2 | 1:6" },
      T2: { root: D4, mode: 'dorian', chords: '3 3 4 1 4 7 4 5', mel: "5:2 7:2 1':2 | 7:4 5:2 | 6:2 5:2 4:2 | 5:6 | 4:2 5:2 6:2 | 7:4 2':2 | 1':2 7:2 6:2 | 5:4 -:2" },
    },
    forms: [[
      ['T1', { harp: 1, drone: 2, bars: 4 }], ['T1', { mel: 'lute', harp: 1, drone: 2 }], ['T1', { mel: 'rec', oct: 1, lute: 'arp', drone: 2, drum: 'soft' }],
      ['T2', { mel: 'rec', oct: 1, lute: 'arp', harp: 1, drone: 1, drum: 'soft', bells: 'sparse' }], ['T1', { mel: 'viol', dbl: 'rec', var: 1, lute: 'strum', drone: 2, drum: 'dance', bells: 'peal' }], ['T2', { mel: 'lute', harp: 1, drone: 2 }],
    ]],
  },
  // "Banners": war. D Aeolian march. Level 0 is the realm on a war footing (drums, drone, a low viol);
  // level 1 is battle (horns, war drum, driving lute).
  war: {
    unit: 60 / 104 / 2, bar: 8, meter: '4/4', gain: 1,
    secs: {
      W1: { root: D4, mode: 'aeolian', chords: '1 6 4 5o', mel: "1:3 1 5:4 | 6:2 5:2 4:2 3:2 | 4:3 4 5:2 3:2 | 2:4 5,:2 7,#:2" },
      W2: { root: D4, mode: 'aeolian', chords: '1 3 4 1', mel: "1:3 1 5:4 | 7:2 6:2 5:4 | 6:2 5:2 4:2 2:2 | 1:6 -:2" },
      W3: { root: D4, mode: 'aeolian', chords: '3 6 7 5o', mel: "3:2 5:2 7:4 | 1':3 7 6:2 5:2 | 7:2 6:2 5:2 4:2 | 5:8" },
      W4: { root: D4, mode: 'aeolian', chords: '3 7 1 1', mel: "3:2 5:2 7:4 | 2':3 1' 7:2 6:2 | 5:2 4:2 3:2 2:2 | 1:2 7,#:2 1:4" },
    },
    forms: [
      [['W1', { lute: 'ost', drone: 2, drum: 'march', open: 1 }], ['W1', { mel: 'viol', oct: -1, lute: 'ost', drone: 2, drum: 'march', open: 1 }], ['W2', { mel: 'viol', oct: -1, lute: 'ost', drone: 2, drum: 'march', open: 1 }],
       ['W3', { mel: 'horn', oct: -1, drone: 2, drum: 'march', open: 1 }], ['W4', { mel: 'viol', oct: -1, lute: 'ost', drone: 2, drum: 'march', open: 1 }], ['W2', { mel: 'lute', oct: -1, drone: 2, drum: 'march', open: 1 }]],
      [['W1', { mel: 'horn', lute: 'ost', drone: 2, drum: 'battle' }], ['W2', { mel: 'horn', lute: 'ost', drone: 2, drum: 'battle' }], ['W3', { mel: 'horn', dbl: 'viol', lute: 'strum', drone: 2, drum: 'battle' }], ['W4', { mel: 'horn', lute: 'strum', drone: 2, drum: 'battle' }],
       ['W1', { mel: 'viol', var: 1, lute: 'ost', drone: 2, drum: 'battle' }], ['W2', { mel: 'viol', lute: 'ost', drone: 2, drum: 'march' }], ['W3', { mel: 'horn', lute: 'ost', drone: 2, drum: 'battle', bells: 'toll' }], ['W4', { mel: 'horn', dbl: 'viol', lute: 'strum', drone: 2, drum: 'battle' }]],
    ],
  },
  // "Lean Winter": famine, plague, revolt. Slow D Phrygian over a bare drone, with a tolling bell.
  calamity: {
    unit: 60 / 60 / 2, bar: 8, meter: '4/4', gain: 1,
    secs: {
      C1: { root: D4, mode: 'phrygian', chords: '1o 1o 1o 2', mel: "1:4 2:2 1:2 | 3:4 2:2 1:2 | 5:4 6:2 5:2 | 4:2 3:2 2:4" },
      C2: { root: D4, mode: 'phrygian', chords: '1o 4 7 1o', mel: "1:4 5:4 | 6:3 5 4:4 | 3:2 4:2 3:2 2:2 | 1:8" },
      C3: { root: D4, mode: 'phrygian', chords: '1o 7 4 1o', mel: "5:2 7:2 1':4 | 2':2 1':2 7:4 | 6:2 5:2 4:2 3:2 | 2:4 1:4" },
    },
    forms: [[
      ['C1', { drone: 2, bells: 'toll', bars: 2 }], ['C1', { mel: 'viol', oct: -1, drone: 2, drum: 'toll' }], ['C2', { mel: 'viol', oct: -1, lute: 'bass', drone: 2, drum: 'toll' }],
      ['C3', { mel: 'rec', drone: 2, drum: 'toll', bells: 'toll' }], ['C2', { mel: 'lute', oct: -1, drone: 2, bells: 'toll' }],
    ]],
  },
  // "Crown": victory, D Mixolydian, with horns and a peal of bells.
  victory: {
    unit: 60 / 100 / 2, bar: 8, meter: '4/4', gain: 1, delay: 3.4,
    secs: {
      V1: { root: D4, mode: 'mixolydian', chords: '1 1 4 7 4 1 7 1', mel: "1:2 3:2 5:4 | 6:2 5:2 3:4 | 4:2 6:2 1':4 | 7:2 6:2 5:4 | 1':3 7 6:2 5:2 | 6:2 5:2 4:2 3:2 | 2:2 3:2 4:2 2:2 | 1:8" },
      V2: { root: D4, mode: 'mixolydian', chords: '5 1 4 1 7 4 1 1', mel: "5:3 5 6:2 7:2 | 1':4 5:4 | 4:3 4 5:2 6:2 | 5:6 -:2 | 7:2 1':2 2':4 | 1':2 7:2 6:4 | 5:2 4:2 3:2 2:2 | 1:8" },
    },
    forms: [[
      ['V1', { mel: 'horn', lute: 'strum', drum: 'dance', bells: 'peal' }], ['V1', { mel: 'rec', oct: 1, var: 1, lute: 'arp', harp: 1, drum: 'soft' }],
      ['V2', { mel: 'horn', dbl: 'rec', lute: 'strum', drum: 'dance', bells: 'sparse' }], ['V1', { mel: 'rec', oct: 1, dbl: 'bells', lute: 'strum', harp: 1, drum: 'dance' }], ['V2', { mel: 'lute', harp: 1, drum: 'soft' }],
    ]],
  },
  // "Ashes": defeat, a slow 3/4 lament in D Aeolian.
  defeat: {
    unit: 60 / 66 / 2, bar: 6, meter: '3/4', gain: 1, delay: 4.6,
    secs: {
      F1: { root: D4, mode: 'aeolian', chords: '1 1 6 5o 4 7 5o 1', mel: "5:4 4:2 | 3:4 1:2 | 6:4 5:2 | 5:6 | 4:4 3:2 | 2:4 3:2 | 2:2 1:2 7,#:2 | 1:6" },
      F2: { root: D4, mode: 'aeolian', chords: '3 6 4 1 6 4 5o 1', mel: "3:2 5:2 7:2 | 1':4 7:2 | 6:2 5:2 4:2 | 5:6 | 6:4 5:2 | 4:4 3:2 | 2:4 7,#:2 | 1:6" },
    },
    forms: [[
      ['F1', { mel: 'lute', oct: -1, drone: 1 }], ['F1', { mel: 'viol', oct: -1, lute: 'arp', drone: 2 }], ['F2', { mel: 'viol', lute: 'bass', drone: 2, drum: 'toll', bells: 'toll' }], ['F1', { mel: 'rec', lute: 'arp', drone: 2 }], ['F2', { mel: 'lute', harp: 1, drone: 2 }],
    ]],
  },
};

interface Note { u: number; d: number; s: number | null; acc: number }   // s = scale step (0 = degree 1 in the base octave)
function parseLine(src: string): Note[] {
  const out: Note[] = []; let u = 0;
  for (const tok of src.split(/\s+/)) {
    if (!tok || tok === '|') continue; const m = /^(-|[1-7])([',]*)([#b]?)(?::([\d.]+))?$/.exec(tok); if (!m) throw new Error('bad note "' + tok + '"');
    const d = m[4] ? +m[4] : 1; let s: number | null = null;
    if (m[1] !== '-') { s = +m[1] - 1; for (const c of m[2]) s += c === "'" ? 7 : -7; }
    out.push({ u, d, s, acc: m[3] === '#' ? 1 : m[3] === 'b' ? -1 : 0 }); u += d;
  }
  return out;
}
const stepMidi = (sec: Sec, s: number, acc = 0) => { const sc = MODES[sec.mode], o = Math.floor(s / 7); return sec.root + sc[s - o * 7] + 12 * o + acc; };
// "Divisions": the old way of varying a tune on its repeat. Thirds are filled with passing notes,
// dotted notes lean toward what follows, long notes end with an upper neighbour.
function divisions(ns: Note[]): Note[] {
  const out: Note[] = [];
  ns.forEach((n, i) => {
    const nx = ns[i + 1]; if (n.s === null || !nx || nx.s === null || n.acc || nx.acc) { out.push(n); return; }
    const dl = nx.s - n.s, sg = Math.sign(dl);
    if (n.d === 2 && Math.abs(dl) === 2) out.push({ ...n, d: 1 }, { u: n.u + 1, d: 1, s: n.s + sg, acc: 0 });
    else if (n.d === 3 && Math.abs(dl) >= 2) out.push({ ...n, d: 2 }, { u: n.u + 2, d: 1, s: n.s + sg, acc: 0 });
    else if (n.d >= 4 && n.d <= 6 && dl !== 0) out.push({ ...n, d: n.d - 2 }, { u: n.u + n.d - 2, d: 1, s: n.s + 1, acc: 0 }, { u: n.u + n.d - 1, d: 1, s: n.s, acc: 0 });
    else out.push(n);
  });
  return out;
}
function chordTones(sec: Sec, tok: string, open: boolean): number[] {
  const deg = +tok[0] - 1, r0 = stepMidi(sec, deg), third = stepMidi(sec, deg + 2) - r0, fifth = stepMidi(sec, deg + 4) - r0;
  let r = r0; while (r > 54) r -= 12; while (r < 43) r += 12;
  return open || tok.includes('o') ? [r, r + fifth, r + 12, r + 24, r + 12 + fifth, r + 24] : [r, r + fifth, r + 12, r + 12 + third, r + 12 + fifth, r + 24];
}
const BEATS = { '6/8': [0, 3], '3/4': [0, 2, 4], '4/4': [0, 2, 4, 6] };
const ARP = { '6/8': [[0, 2, 3, 1, 2, 3], [0, 1, 2, 3, 2, 1], [0, 2, 4, 1, 3, 2]], '3/4': [[0, 2, 3, 2, 4, 2], [0, 1, 2, 3, 4, 3], [0, 2, 3, 4, 3, 2]], '4/4': [[0, 2, 1, 3, 0, 2, 4, 3], [0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 3, 2, 1, 2, 3, 4]] };
const HARP = { '6/8': [2, 3, 4, 5, 4, 3], '3/4': [2, 3, 4, 5, 4, 3], '4/4': [2, 3, 4, 5, 4, 3, 4, 3] };
const STRUM = { '6/8': [0, 3, 5], '3/4': [0, 2, 4], '4/4': [0, 3, 4, 6] };
const OST = [0, 0, 1, 0, 0, 0, 2, 1];
// D/d = frame drum low stroke, t = rim stroke, k = tabor, B = war drum. [main bar, alternate bar, fill]
const DRUMS: Record<string, Record<string, string[]>> = {
  '6/8': { oars: ['d...t.', 'd..dt.', 'd.t.t.'], soft: ['D..t..', 'D..t.t', 'D..ttt'], dance: ['D.tD.t', 'D.tDtt', 'DttDtt'] },
  '3/4': { fair: ['D..tt.', 'd.t..k', 'D.tktt'], soft: ['D...t.', 'D...t.', 'D.t.t.'], dance: ['D.t.t.', 'D.ttt.', 'D.tttt'], toll: ['D.....', '......', 'D.....'] },
  '4/4': { stride: ['d..t..d.', 'd..t..t.', 'd..t.t.t'], soft: ['D...t...', 'D...t.t.', 'D..tt.tt'], dance: ['D.tkD.tk', 'D.tkDktk', 'DktkDkkk'], march: ['D..tD.t.', 'D..tD.tt', 'D.ttDttt'], battle: ['B.tkD.tk', 'BtkkD.tk', 'BkkkDkkk'], toll: ['D.......', 'D...d...', 'D.......'] },
};
interface Ev { u: number; d: number; ins: string; m: number; v: number; o: number }
function buildPass(p: Piece, pass: Pass, rand: () => number): { ev: Ev[]; len: number } {
  const [sn, a] = pass, sec = p.secs[sn], ch = sec.chords.split(/\s+/), bars = Math.min(a.bars ?? ch.length, ch.length), len = bars * p.bar, ev: Ev[] = [];
  const add = (ins: string, u: number, d: number, m: number, v: number, o = 0) => { if (u < len) ev.push({ u, d: Math.min(d, len - u + 1), ins, m, v, o }); };
  const beats = BEATS[p.meter]; const acc = (u: number) => u % 1 ? 0.74 : u % p.bar === 0 ? 1 : beats.includes(u % p.bar) ? 0.9 : 0.78;
  if (a.mel) {
    let ns = parseLine(sec.mel); if (a.var) ns = divisions(ns);
    for (const n of ns) if (n.s !== null) { const m = stepMidi(sec, n.s, n.acc) + 12 * (a.oct ?? 0); add(a.mel, n.u, n.d, m, 0.86 * acc(n.u) + (n.s - 3) * 0.008); if (a.dbl) add(a.dbl, n.u, n.d, m + 12, 0.5 * acc(n.u)); }
  }
  if (a.ctr && sec.ctr) for (const n of parseLine(sec.ctr)) if (n.s !== null) add(a.ctr, n.u, n.d, stepMidi(sec, n.s, n.acc), (a.mel ? 0.6 : 0.8) * acc(n.u));
  for (let b = 0; b < bars; b++) {
    const u0 = b * p.bar, t = chordTones(sec, ch[b], !!a.open), last = b === bars - 1;
    if (a.lute === 'arp') ARP[p.meter][(b + (b >> 2)) % 3].forEach((ix, i) => { if (!(last && i > p.bar / 2)) add('lute', u0 + i, 2.5, t[ix], (i === 0 ? 0.62 : 0.4) * acc(u0 + i)); });
    else if (a.lute === 'strum') STRUM[p.meter].forEach((u, i) => [0, 2, 3, 4].forEach((ix, k) => add('lute', u0 + u, 2, t[ix], (i === 0 ? 0.46 : 0.3) * (k === 0 ? 1.15 : 1), k * 0.016 + (i % 2 ? 0.01 : 0))));
    else if (a.lute === 'bass') { add('lute', u0, p.bar, t[0], 0.66); if (b % 2 === 1) add('lute', u0 + p.bar / 2, p.bar / 2, t[1], 0.44); else if (b % 4 === 2) add('lute', u0 + p.bar / 2, p.bar / 2, t[2], 0.4); }
    else if (a.lute === 'ost') OST.forEach((ix, i) => add('lute', u0 + i, 1.2, t[ix], (i % 4 === 0 ? 0.7 : 0.46)));
    if (a.harp) HARP[p.meter].forEach((ix, i) => { if (!(last && i > p.bar / 2)) add('harp', u0 + i, 3, t[ix] + 12, 0.34 * acc(u0 + i)); });
    if (a.drum) { const pat = DRUMS[p.meter][a.drum] ?? DRUMS[p.meter].soft; const row = pat[last && (bars >= 8 || rand() < 0.5) ? 2 : b % 2];
      for (let i = 0; i < row.length; i++) { const c = row[i]; if (c === '.') continue; add('drum', u0 + i, 1, c === 't' ? 1 : c === 'k' ? 2 : c === 'B' ? 3 : 0, (c === 'd' ? 0.55 : c === 'k' ? 0.6 : 0.8) * (0.9 + rand() * 0.2)); } }
    if (a.bells === 'sparse') { if (b % 4 === 0) add('bells', u0, 4, t[4] + 24, 0.5); }
    else if (a.bells === 'peal') beats.forEach((u, i) => add('bells', u0 + u, 3, t[5 - (i + b) % 4] + 12, 0.42 - i * 0.04));
    else if (a.bells === 'toll') { if (b % 2 === 0) add('toll', u0, p.bar, t[2], 0.7); }
  }
  if (a.drone) { let r = sec.root; while (r > 53) r -= 12; add('drone', 0, len, r, 0.8); if (a.drone === 2) add('drone', 0, len, r + 7, 0.5); }
  ev.sort((x, y) => x.u - y.u);
  return { ev, len };
}
// Every melodic line must fill its bars exactly. Returns a list of problems (empty when the score is sound).
export function validateScore(): string[] {
  const bad: string[] = [];
  for (const [pn, p] of Object.entries(PIECES)) {
    for (const [sn, sec] of Object.entries(p.secs)) {
      const bars = sec.chords.split(/\s+/).length;
      for (const [ln, src] of [['mel', sec.mel], ['ctr', sec.ctr]] as const) { if (!src) continue; try { const ns = parseLine(src); const tot = ns.reduce((s, n) => s + n.d, 0); if (tot !== bars * p.bar) bad.push(`${pn}.${sn}.${ln}: ${tot} units, want ${bars * p.bar}`);
        src.split('|').forEach((bar, i) => { const t = parseLine(bar).reduce((s, n) => s + n.d, 0); if (t !== p.bar) bad.push(`${pn}.${sn}.${ln} bar ${i + 1}: ${t} units`); }); } catch (e) { bad.push(`${pn}.${sn}.${ln}: ${(e as Error).message}`); } }
    }
    for (const f of p.forms) for (const [sn, a] of f) { if (!p.secs[sn]) bad.push(`${pn}: form names missing section ${sn}`); if (a.drum && !DRUMS[p.meter][a.drum]) bad.push(`${pn}: no ${a.drum} drum pattern in ${p.meter}`); }
  }
  return bad;
}
export function scoreSeconds(): Record<string, number[]> { const out: Record<string, number[]> = {}; for (const [pn, p] of Object.entries(PIECES)) out[pn] = p.forms.map(f => +f.reduce((s, [sn, a]) => s + Math.min(a.bars ?? 99, p.secs[sn].chords.split(/\s+/).length) * p.bar * p.unit, 0).toFixed(1)); return out; }

// ------------------------------------------------------------------------------------------------
// Instruments
// ------------------------------------------------------------------------------------------------
interface StripDef { g: number; pan: number; wet: number; fx?: [BiquadFilterType, number, number, number][] }   // fx: [type, Hz, Q, dB]
const STRIPS: Record<string, StripDef> = {
  organ: { g: 0.18, pan: 0.22, wet: 0.52 },
  lute: { g: 0.62, pan: -0.25, wet: 0.2, fx: [['peaking', 230, 1, 2], ['peaking', 2600, 0.8, 2.5]] },
  harp: { g: 0.5, pan: 0.38, wet: 0.34 },
  rec: { g: 0.25, pan: 0.12, wet: 0.4, fx: [['lowpass', 5200, 0.5, 0]] },
  viol: { g: 0.2, pan: -0.12, wet: 0.36, fx: [['lowpass', 3000, 0.6, 0], ['peaking', 1150, 1.4, 4]] },
  drone: { g: 0.085, pan: 0, wet: 0.3, fx: [['lowpass', 1900, 0.6, 0], ['peaking', 680, 1.8, 5]] },
  horn: { g: 0.2, pan: 0.18, wet: 0.45 },
  drum: { g: 0.6, pan: 0.05, wet: 0.14 },
  bells: { g: 0.2, pan: -0.38, wet: 0.5 },
  toll: { g: 0.3, pan: 0.1, wet: 0.5 },
  fx: { g: 1, pan: 0, wet: 0.16 },
  hero: { g: 1, pan: 0, wet: 0.075 },
  ui: { g: 1, pan: 0, wet: 0.05 },
};
class Rack {
  private strips = new Map<string, GainNode>();
  constructor(private e: Engine, private dry: AudioNode, private wet: AudioNode) { }
  strip(name: string): GainNode {
    let s = this.strips.get(name); if (s) return s;
    const c = this.e.ctx, d = STRIPS[name] ?? STRIPS.fx; s = c.createGain(); s.gain.value = d.g; let n: AudioNode = s;
    for (const [type, f, q, db] of d.fx ?? []) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; n.connect(b); n = b; }
    if (d.pan && c.createStereoPanner) { const pn = c.createStereoPanner(); pn.pan.value = d.pan; n.connect(pn); n = pn; }
    n.connect(this.dry); const w = c.createGain(); w.gain.value = d.wet; n.connect(w); w.connect(this.wet);
    this.strips.set(name, s); return s;
  }
}
type Voice = (e: Engine, out: AudioNode, t: number, m: number, dur: number, v: number) => void;
const pluck = (kind: 'lute' | 'harp'): Voice => (e, out, t, m, dur, v) => {
  const c = e.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = e.pluckBuf(kind, m);
  const ring = Math.max(dur * 1.25, kind === 'harp' ? 1.1 : 0.5);
  g.gain.setValueAtTime(v, t); g.gain.setTargetAtTime(0, t + ring, 0.07); s.connect(g).connect(out); s.start(t); s.stop(t + ring + 0.45);
};
function noiseSrc(e: Engine, t: number, dur: number) { const s = e.ctx.createBufferSource(); s.buffer = e.noise; s.loop = true; s.start(t, e.rand() * 1.5); s.stop(t + dur); return s; }
const VOICES: Record<string, Voice> = {
  lute: pluck('lute'), harp: pluck('harp'),
  // Portative organ with a quiet octave rank. Each pipe settles into tune as the bellows fill.
  organ(e, out, t, m, dur, v) {
    const c = e.ctx, end = t + dur * 0.96, g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.setTargetAtTime(v, t, 0.055);
    g.gain.setTargetAtTime(0, end, 0.09);
    g.connect(out);
    for (const [ratio, level] of [[1, 0.78], [2.002, 0.24], [3, 0.11]]) {
      const pipe = c.createOscillator(), rank = c.createGain();
      pipe.frequency.value = mtof(m) * ratio;
      pipe.detune.setValueAtTime(-12, t);
      pipe.detune.setTargetAtTime(0, t, 0.046);
      rank.gain.value = level;
      pipe.connect(rank).connect(g);
      pipe.start(t); pipe.stop(end + 0.72);
    }
  },
  // Recorder: a soft-edged wave with few overtones, a breath of noise that is strongest at the lip, a slight
  // scoop into each note and vibrato that only arrives on notes long enough to want it.
  rec(e, out, t, m, dur, v) {
    const c = e.ctx, f = mtof(m), o = c.createOscillator(), g = c.createGain(), end = t + Math.max(0.09, dur * 0.94);
    o.setPeriodicWave(e.waves.rec); o.frequency.value = f; o.detune.setValueAtTime(-30, t); o.detune.linearRampToValueAtTime(0, t + 0.055);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.04); g.gain.setTargetAtTime(v * 0.8, t + 0.04, 0.14); g.gain.setTargetAtTime(0, end, 0.035);
    o.connect(g).connect(out); o.start(t); o.stop(end + 0.3);
    if (dur > 0.5) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5 + e.rand() * 0.6; lg.gain.setValueAtTime(0, t + 0.2); lg.gain.linearRampToValueAtTime(10, t + 0.55); l.connect(lg).connect(o.detune); l.start(t); l.stop(end + 0.3); }
    const n = noiseSrc(e, t, end - t + 0.2), bp = c.createBiquadFilter(), ng = c.createGain(); bp.type = 'bandpass'; bp.frequency.value = Math.min(9000, f * 2.1); bp.Q.value = 0.9;
    ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(v * 0.55, t + 0.022); ng.gain.setTargetAtTime(v * 0.07, t + 0.03, 0.05); ng.gain.setTargetAtTime(0, end, 0.03); n.connect(bp).connect(ng).connect(out);
  },
  // Viol / rebec: two bowed strings a few cents apart, slow bow attack, vibrato on held notes.
  viol(e, out, t, m, dur, v) {
    const c = e.ctx, f = mtof(m), g = c.createGain(), end = t + Math.max(0.12, dur * 0.97);
    g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(v, t, 0.045); g.gain.setTargetAtTime(v * 0.85, t + 0.2, 0.3); g.gain.setTargetAtTime(0, end, 0.07); g.connect(out);
    const os = [0, 6].map((ct, i) => { const o = c.createOscillator(); o.setPeriodicWave(e.waves.viol); o.frequency.value = f; o.detune.value = ct; const og = c.createGain(); og.gain.value = i ? 0.45 : 0.7; o.connect(og).connect(g); o.start(t); o.stop(end + 0.5); return o; });
    if (dur > 0.6) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5.3 + e.rand() * 0.5; lg.gain.setValueAtTime(0, t + 0.22); lg.gain.linearRampToValueAtTime(13, t + 0.6); l.connect(lg); for (const o of os) lg.connect(o.detune); l.start(t); l.stop(end + 0.5); }
  },
  // Hurdy-gurdy drone: two buzzing strings beating slowly against each other.
  drone(e, out, t, m, dur, v) {
    const c = e.ctx, f = mtof(m), g = c.createGain(), end = t + dur; g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(v, t, 0.5); g.gain.setTargetAtTime(0, end, 0.6); g.connect(out);
    for (const ct of [-4, 5]) { const o = c.createOscillator(); o.setPeriodicWave(e.waves.gurdy); o.frequency.value = f; o.detune.value = ct; o.connect(g); o.start(t); o.stop(end + 3.5); }
  },
  // Horn: sawtooth pair through a filter that opens with the note, the way brass brightens as it swells.
  horn(e, out, t, m, dur, v) {
    const c = e.ctx, f = mtof(m), lp = c.createBiquadFilter(), g = c.createGain(), end = t + Math.max(0.1, dur * 0.92);
    lp.type = 'lowpass'; lp.Q.value = 0.9; lp.frequency.setValueAtTime(f * 1.3, t); lp.frequency.linearRampToValueAtTime(Math.min(7000, f * (2.6 + 3.2 * v)), t + 0.09); lp.frequency.setTargetAtTime(Math.min(6000, f * (2.2 + 1.6 * v)), t + 0.1, 0.25);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.045); g.gain.setTargetAtTime(v * 0.8, t + 0.05, 0.2); g.gain.setTargetAtTime(0, end, 0.05); lp.connect(g).connect(out);
    for (const [ct, lv] of [[-3, 0.8], [4, 0.42]]) { const o = c.createOscillator(), og = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; og.gain.value = lv; o.detune.setValueAtTime(ct - 18, t); o.detune.linearRampToValueAtTime(ct, t + 0.05); o.connect(og).connect(lp); o.start(t); o.stop(end + 0.35); }
  },
  bells(e, out, t, m, _dur, v) { const c = e.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = e.bellBuf('small', m); g.gain.value = v; s.connect(g).connect(out); s.start(t); },
  toll(e, out, t, m, _dur, v) { const c = e.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = e.bellBuf('church', m); g.gain.value = v; s.connect(g).connect(out); s.start(t); },
  // m: 0 frame drum low stroke, 1 rim stroke, 2 tabor, 3 war drum
  drum(e, out, t, m, _dur, v) {
    if (m === 1) { nz(e, out, t, { f: 3300, q: 1.6, dur: 0.05, v: v * 0.5 }); tone(e, out, t, { f: 540, to: 400, dur: 0.045, v: v * 0.3, type: 'triangle' }); return; }
    if (m === 2) { nz(e, out, t, { f: 1600, q: 0.8, dur: 0.13, v: v * 0.6 }); tone(e, out, t, { f: 200, to: 160, dur: 0.1, v: v * 0.4 }); return; }
    const big = m === 3, f = big ? 88 : 118;
    tone(e, out, t, { f, to: f * 0.5, glide: big ? 0.22 : 0.12, dur: big ? 0.7 : 0.34, v: v * (big ? 1 : 0.9) }); tone(e, out, t, { f: f * 1.59, to: f * 1.3, dur: big ? 0.3 : 0.16, v: v * 0.4 });   // second membrane mode keeps it audible on a phone speaker
    nz(e, out, t, { type: 'lowpass', f: big ? 700 : 900, dur: big ? 0.1 : 0.05, v: v * 0.6 });
  },
};
interface ToneOpt { f: number; to?: number; glide?: number; dur: number; v: number; type?: OscillatorType; a?: number; sus?: number }
function tone(e: Engine, out: AudioNode, t: number, o: ToneOpt) {
  const c = e.ctx, os = c.createOscillator(), g = c.createGain(), a = o.a ?? 0.004, hold = o.sus ?? 0; os.type = o.type ?? 'sine';
  os.frequency.setValueAtTime(o.f, t); if (o.to) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + (o.glide ?? o.dur));
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v, t + a); g.gain.setTargetAtTime(0, t + a + hold, o.dur / 5);
  os.connect(g).connect(out); os.start(t); os.stop(t + a + hold + o.dur * 1.6);
}
interface NzOpt { f: number; to?: number; q?: number; dur: number; v: number; type?: BiquadFilterType; a?: number; sus?: number }
function nz(e: Engine, out: AudioNode, t: number, o: NzOpt) {
  const c = e.ctx, a = o.a ?? 0.003, hold = o.sus ?? 0, s = noiseSrc(e, t, a + hold + o.dur * 1.6), f = c.createBiquadFilter(), g = c.createGain();
  f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1; f.frequency.setValueAtTime(o.f, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + a + hold + o.dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.v, t + a); g.gain.setTargetAtTime(0, t + a + hold, o.dur / 5);
  s.connect(f).connect(g).connect(out);
}

// ------------------------------------------------------------------------------------------------
// Engine
// ------------------------------------------------------------------------------------------------
const LOOK = 0.45;   // seconds scheduled ahead of the clock

// Measure persistence on the audio clock. A fast-forwarded day or a paused
// AudioContext must never race through several musical transitions.
class Sustained {
  private since = Infinity;
  private until = -1;
  constructor(private attack: number, private release: number) {}
  update(signal: boolean | undefined, now: number) {
    if (signal) {
      this.since = Math.min(now, this.since);
      if (now - this.since >= this.attack || now < this.until) this.until = now + this.release;
    } else this.since = Infinity;
    return now < this.until;
  }
}

class ScorePlan {
  readonly battle = new Sustained(1.6, 10);
  readonly campaign = new Sustained(4, 12);
  readonly hardship = new Sustained(4, 9);
  private focus = '';
  private since = 0;
  private heard = '';
  private rotation = 0;

  // A new activity can take over after the phrase. While it continues, let a
  // whole piece play, then alternate it with another tune that fits the realm.
  calm(s: MusicState, night: boolean, now: number, player: Pick<Player,'key'|'lastPhrase'|'phraseEnd'> | null, age: number) {
    const focus = night ? 'vigil' : s.sailing ? 'river' : s.exploring ? 'road'
      : s.prosperous ? 'market' : s.studying ? 'cloister' : 'peace';
    if (focus !== this.focus) { this.focus = focus; this.since = now; }
    if (!player || player.key === 'war' || player.key === 'calamity') {
      this.heard = focus;
      return focus;
    }
    if (age < 24 || player.phraseEnd >= now + LOOK || now - this.since < 7) return player.key;
    if (this.heard !== focus) { this.heard = focus; return focus; }
    if (!player.lastPhrase) return player.key;
    if (player.key !== focus) return focus;
    const other = night ? ['cloister'] : [
      'peace', 'road', 'cloister', ...(s.prosperous ? ['market'] : []), ...(s.sailing ? ['river'] : []),
    ].filter(key => key !== focus);
    return other[this.rotation++ % other.length];
  }
}

class Player {
  rack: Rack; fader: GainNode; faderWet: GainNode; active = false; level = 0; pass = 0; t0 = 0; ev: Ev[] = []; i = 0; len = 0; stopAt = Infinity; on = 0;
  constructor(private e: Engine, public key: string, private p: Piece) {
    const c = e.ctx; this.fader = c.createGain(); this.faderWet = c.createGain(); this.fader.gain.setValueAtTime(0, 0); this.faderWet.gain.setValueAtTime(0, 0);
    this.fader.connect(e.musicIn); this.faderWet.connect(e.musicWet); this.rack = new Rack(e, this.fader, this.faderWet); if (e.probe) e.probe.connect(this.fader);
  }
  fade(to: number, t: number, tau: number) { this.on = to; this.fader.gain.setTargetAtTime(to * this.p.gain, t, tau); this.faderWet.gain.setTargetAtTime(to * this.p.gain, t, tau); }
  private get form() { return this.p.forms[Math.min(this.level, this.p.forms.length - 1)]; }
  get lastPhrase() { return (this.pass + 1) % this.form.length === 0; }
  get phraseEnd() { return this.t0 + this.len * this.p.unit; }
  barAt(until: number) {
    const seconds = this.p.bar * this.p.unit;
    return this.t0 + Math.floor((until - this.t0) / seconds) * seconds;
  }
  private build() {
    const b = buildPass(this.p, this.form[this.pass % this.form.length], this.e.rand);
    this.ev = b.ev; this.len = b.len; this.i = 0;
  }
  start(t: number, resume: boolean) {
    this.active = true;
    if (resume) this.t0 += Math.max(0, t - this.stopAt);
    else { this.pass = 0; this.t0 = t + (this.p.delay ?? 0); this.build(); }
    this.stopAt = Infinity;
  }
  // Both versions of Banners share the same four strains. Change orchestration
  // on a downbeat within the current strain, keeping the drone and the melody in time.
  orchestrate(level: number, now: number, until: number) {
    if (this.level === level) return;
    if (this.key !== 'war') { this.level = level; return; }
    const at = this.barAt(until);
    if (at <= now) return;
    const strain = this.form[this.pass % this.form.length][0];
    this.level = level;
    const index = this.form.findIndex(([name]) => name === strain);
    if (index < 0) return;
    this.pass = index;
    const bar = Math.round((at - this.t0) / this.p.unit);
    const before = this.ev.filter(ev => ev.u < bar);
    const after = buildPass(this.p, this.form[index], this.e.rand).ev.filter(ev => ev.u >= bar);
    this.ev = before.concat(after);
  }
  advance(now: number, until: number) {
    if (!this.active) return; if (now > this.stopAt) { this.active = false; return; }
    until = Math.min(until, this.stopAt);
    const u = this.p.unit, next = this.t0 + (this.i < this.ev.length ? this.ev[this.i].u : this.len) * u;
    if (next < now - 0.02) this.t0 += now + 0.04 - next;   // the timer was starved (tab asleep, long frame): pick up from here instead of firing a burst of late notes
    for (;;) {
      while (this.i < this.ev.length) { const ev = this.ev[this.i], t = this.t0 + ev.u * u; if (t >= until) return; this.i++;
        if (!this.e.probe) VOICES[ev.ins](this.e, this.rack.strip(ev.ins), t + ev.o + this.e.rand() * (ev.ins === 'drum' ? 0.004 : 0.011), ev.m, ev.d * u, ev.v); this.e.count++; }
      if (this.t0 + this.len * u >= until) return; this.t0 += this.len * u; this.pass++; this.build();
    }
  }
}
// Birds and hearths share the Effects controls with the outdoor sounds.
class Ambience {
  readonly weather: WeatherAudio;
  readonly weatherBus: GainNode;
  private weatherLevel = weatherGain[app.settings.weatherMix] ?? 1;
  private fire: GainNode; private out: GainNode; private birds = 0; private pops = 0; private nextBird = 0; private nextPop = 0;
  constructor(private e: Engine) {
    const c = e.ctx; this.out = c.createGain(); this.out.connect(e.ambIn);
    this.weatherBus=c.createGain();
    // Start at the saved level so muted weather cannot leak during the
    // first fade. Subsequent changes still ramp to avoid clicks.
    this.weatherBus.gain.value=this.weatherLevel;
    this.weatherBus.connect(this.out);
    this.weather = new WeatherAudio(c, e.noise, this.weatherBus, mulberry(8149));
    const src = c.createBufferSource(), filter = c.createBiquadFilter();
    src.buffer = e.noise; src.loop = true;
    filter.type = 'lowpass'; filter.frequency.value = 480; filter.Q.value = .5;
    this.fire = c.createGain(); this.fire.gain.value = 0;
    src.connect(filter).connect(this.fire).connect(this.out); src.start(0);
  }
  set(birds: number, fire: number, t: number) {
    const level = weatherGain[app.settings.weatherMix] ?? 1;
    if(level!==this.weatherLevel) {
      this.weatherLevel=level;
      this.weatherBus.gain.setTargetAtTime(level,t,.06);
    }
    this.fire.gain.setTargetAtTime(fire * 0.3, t, 1.2);
    this.birds = birds; this.pops = fire;
  }
  private chirp(t: number, f0: number, f1: number, dur: number, v: number, out: AudioNode) { const c = this.e.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.25); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02); }
  private bird(t: number) {
    const e = this.e, c = e.ctx, r = e.rand, v = 0.05 + r() * 0.05, kind = r(); let out: AudioNode = this.out;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = r() * 1.6 - 0.8; p.connect(this.out); out = p; }
    if (kind < 0.35) { const hi = 3900 + r() * 700, lo = hi * 0.78, n = 2 + Math.floor(r() * 3); for (let i = 0; i < n; i++) { this.chirp(t + i * 0.26, hi, hi * 0.97, 0.09, v, out); this.chirp(t + i * 0.26 + 0.12, lo, lo * 0.98, 0.1, v * 0.9, out); } }   // two-note call
    else if (kind < 0.65) { const f = 2700 + r() * 900, n = 6 + Math.floor(r() * 6); for (let i = 0; i < n; i++) this.chirp(t + i * 0.068, f * (1 + i * 0.012), f * 1.22 * (1 + i * 0.012), 0.045, v * 0.8, out); }   // rising trill
    else if (kind < 0.93) { const n = 3 + Math.floor(r() * 3); let tt = t; for (let i = 0; i < n; i++) { const f = 1700 + r() * 1300, d = 0.11 + r() * 0.1; this.chirp(tt, f, f * (0.82 + r() * 0.4), d, v, out); tt += d + 0.04 + r() * 0.08; } }   // mellow whistled phrase
    else { this.chirp(t, 700, 690, 0.22, v * 1.2, out); this.chirp(t + 0.34, 560, 552, 0.3, v * 1.2, out); }   // a far cuckoo
  }
  advance(now: number, until: number) {
    const e = this.e, r = e.rand;
    if (this.birds > 0) { if (this.nextBird < now) this.nextBird = now + 0.3 + r() * 3; while (this.nextBird < until) { this.bird(this.nextBird); this.nextBird += (1.2 + r() * 6.5) / this.birds; } }
    if (this.pops > 0) { if (this.nextPop < now) this.nextPop = now + r() * 0.3; while (this.nextPop < until) { nz(e, this.out, this.nextPop, { type: 'highpass', f: 1400 + r() * 3000, dur: 0.01 + r() * 0.025, v: (0.04 + r() * r() * 0.22) * this.pops }); this.nextPop += -Math.log(1 - r() * 0.98) * 0.16; } }
  }
}
export class Engine {
  eventBus?:GainNode;
  // Give each event its own pan so overlapping releases stay independent.
  // Sample the current map camera once, when the event is scheduled.
  playEffect(name:string, t:number, point?:{x:number;y:number}) {
    if(!point || !this.ctx.createStereoPanner)return effect(this,name,t);
    const stereo=this.ctx.createStereoPanner();
    stereo.pan.value=app.settings.spatial==='center'||view.field||!view.width?0:
      clamp((project(point.x,point.y)[0]/view.width-.5)*1.7,-.85,.85);
    const bus=this.ctx.createGain();
    bus.connect(stereo).connect(this.sfxRack.strip('fx'));
    this.eventBus=bus;
    try{effect(this,name,t)}
    finally{this.eventBus=undefined}
  }
  rand = mulberry(20260711); noise: AudioBuffer; waves: { rec: PeriodicWave; viol: PeriodicWave; gurdy: PeriodicWave };
  musicIn: GainNode; musicWet: GainNode; sfxIn: GainNode; sfxWet: GainNode; ambIn: GainNode; master: GainNode; sfxRack: Rack;
  private musicVol: GainNode[]; private sfxVolN: GainNode[]; private bufs = new Map<string, AudioBuffer>(); private players = new Map<string, Player>(); private amb: Ambience;
  cur: string | null = null; count = 0; probe: AudioNode | null = null;   // QA: a steady signal fed through every piece's fader instead of notes, to measure crossfades on their own
  private st: MusicState | null = null; private curSince = -99; private urgent = false;
  private score = new ScorePlan();
  private recording?:OrchestralScore;
  pauseLoad(){this.recording?.pauseLoad()}
  retryMusic(){this.recording?.retry()}
  private muted: Player | null = null;
  private vol = { on: true, music: 0.75, sfx: 0.75 }; private duckUntil = 0;
  constructor(public ctx: Ctx, recordings=false) {
    const c = ctx, g = (v = 1) => { const n = c.createGain(); n.gain.value = v; return n; };
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const nd = this.noise.getChannelData(0), nr = mulberry(7); for (let i = 0; i < nd.length; i++) nd[i] = nr() * 2 - 1;
    const wave = (h: number[]) => c.createPeriodicWave(new Float32Array(h.length + 1), Float32Array.from([0, ...h]));
    this.waves = { rec: wave([1, 0.3, 0.15, 0.05, 0.035, 0.012]), viol: wave(Array.from({ length: 22 }, (_, i) => (i % 2 ? 0.7 : 1) / (i + 1))), gurdy: wave(Array.from({ length: 26 }, (_, i) => (i === 0 ? 0.45 : i === 2 || i === 4 ? 1.5 : 1) / Math.pow(i + 1, 0.9))) };
    // buses: [music | sfx | ambience] (+ shared hall) -> compressor -> trim -> soft limiter -> out
    const mix = g(), comp = c.createDynamicsCompressor(), trim = g(0.85), lim = c.createWaveShaper(); this.master = g();
    comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 3.5; comp.attack.value = 0.006; comp.release.value = 0.22;
    const curve = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, ax = Math.abs(x); curve[i] = Math.sign(x) * (ax < 0.6 ? ax : 0.6 + 0.24 * Math.tanh((ax - 0.6) / 0.24)); }   // linear below -4.4 dBFS, ceiling at -1.5 dBFS
    lim.curve = curve; mix.connect(comp).connect(trim).connect(lim).connect(this.master).connect(c.destination);
    const hall = c.createConvolver(); hall.normalize = false; hall.buffer = this.impulse(); const hallOut = g(0.9); hall.connect(hallOut).connect(mix);
    const mv = g(), mw = g(), sv = g(), sw = g(); this.musicIn = g(); this.musicWet = g(); this.sfxIn = g(); this.sfxWet = g(); this.ambIn = g(0.5);
    const air = c.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 3200; air.gain.value = 3.5; this.musicIn.connect(mv).connect(air).connect(mix); this.musicWet.connect(mw).connect(hall); this.sfxIn.connect(sv).connect(mix); this.sfxWet.connect(sw).connect(hall);
    this.ambIn.connect(sv); const ambWet = g(0.12); this.ambIn.connect(ambWet).connect(sw);
    this.musicVol = [mv, mw]; this.sfxVolN = [sv, sw]; this.sfxRack = new Rack(this, this.sfxIn, this.sfxWet); this.amb = new Ambience(this); this.setVol(true, 0.75, 0.75, 0);
    if(recordings)this.recording=new OrchestralScore(ctx,this.musicIn);
  }
  // A stone hall: a handful of early reflections, then a diffuse tail that darkens as it decays.
  private impulse(): AudioBuffer {
    const c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * 1.9), buf = c.createBuffer(2, n, sr), r = mulberry(99);
    for (let chn = 0; chn < 2; chn++) {
      const d = buf.getChannelData(chn); let lp = 0, e2 = 0; const pre = Math.floor(sr * 0.012);
      for (let i = pre; i < n; i++) { const t = (i - pre) / sr, k = 0.75 * Math.exp(-t * 2.4) + 0.1; lp += (r() * 2 - 1 - lp) * k; d[i] = lp * Math.exp(-t / 0.27) * Math.min(1, t / 0.006); }
      for (let k = 0; k < 7; k++) { const i = Math.floor(sr * (0.007 + r() * 0.07)); d[i] += (r() < 0.5 ? -1 : 1) * (0.5 - k * 0.05); }
      for (let i = 0; i < n; i++) e2 += d[i] * d[i]; const s = 1 / Math.sqrt(e2); for (let i = 0; i < n; i++) d[i] *= s;
    }
    return buf;
  }
  // Karplus-Strong plucked string, rendered once per pitch and replayed as a buffer (one source node per note).
  // The lute is a pair of gut strings plucked near the bridge; the harp a single brighter string plucked nearer the middle.
  pluckBuf(kind: 'lute' | 'harp', m: number): AudioBuffer {
    const key = kind + m; let b = this.bufs.get(key); if (b) return b;
    const sr = this.ctx.sampleRate, lute = kind === 'lute', f0 = mtof(m), t60 = clamp((lute ? 1.5 : 2.3) * Math.pow(0.5, (m - 52) / 30), 0.5, 3), n = Math.floor(sr * Math.min(lute ? 1.5 : 2.1, t60 * 1.15)), out = new Float32Array(n), r = mulberry(m * 31 + (lute ? 1 : 2));
    for (const cents of lute ? [-2, 2.5] : [0]) {
      const f = f0 * Math.pow(2, cents / 1200), bright = clamp((lute ? 0.5 : 0.66) + (m - 50) * 0.009, 0.25, 0.97), D = sr / f - (1 - bright) * 0.5, Di = Math.floor(D), fr = D - Di, loss = Math.pow(10, -3 / (f * t60)), L = Di + 1, x = new Float32Array(L), y = new Float32Array(n);
      let lp = 0, mean = 0; const k = lute ? 0.56 : 0.36; for (let i = 0; i < L; i++) { lp += (r() * 2 - 1 - lp) * k; x[i] = lp; mean += lp; } mean /= L;
      const pp = Math.max(1, Math.round(L * (lute ? 0.17 : 0.3))), xc = new Float32Array(L), x2 = new Float32Array(L); for (let i = 0; i < L; i++) xc[i] = (x[i] - mean) - (x[(i + L - pp) % L] - mean) * 0.8;
      for (let i = 0; i < L; i++) x2[i] = 0.25 * xc[(i + L - 1) % L] + 0.5 * xc[i] + 0.25 * xc[(i + 1) % L];   // take the fizz at the very top off the pluck
      for (let i = 0; i < n; i++) { let v = i < L ? x2[i] * Math.min(1, i / 12) : 0; const a = i - Di; if (a >= 2) { const d0 = y[a], d1 = y[a - 1], d2 = y[a - 2], v0 = d0 + (d1 - d0) * fr, v1 = d1 + (d2 - d1) * fr; v += loss * (bright * v0 + (1 - bright) * 0.5 * (v0 + v1)); } y[i] = v; }
      for (let i = 0; i < n; i++) out[i] += y[i];
    }
    return this.store(key, out, 0.03);
  }
  // Bells are sums of decaying partials. 'small' is a hand bell; 'church' has the hum, tierce and quint of a cast bell.
  bellBuf(kind: 'small' | 'church', m: number): AudioBuffer {
    const key = kind + m; let b = this.bufs.get(key); if (b) return b;
    const sr = this.ctx.sampleRate, f0 = mtof(m), church = kind === 'church', n = Math.floor(sr * (church ? 3.6 : 1.5)), out = new Float32Array(n), r = mulberry(m * 17 + 5);
    const parts = church ? [[0.5, 0.55, 4.5], [1, 1, 3.4], [1.19, 0.7, 2.6], [1.5, 0.3, 1.9], [2, 0.6, 2.2], [2.51, 0.25, 1.3], [3.01, 0.2, 1], [4.1, 0.14, 0.7]] : [[1, 1, 1.25], [2.01, 0.42, 0.85], [2.76, 0.3, 0.55], [5.4, 0.16, 0.3], [8.93, 0.07, 0.18]];
    for (const [ratio, amp, t60] of parts) { const f = f0 * ratio; if (f > sr * 0.45) continue; const w = 2 * Math.PI * f / sr, k = 2 * Math.cos(w), dec = Math.pow(10, -3 / (t60 * sr)); const ph = r() * 6.283; let y1 = Math.sin(ph - w), y2 = Math.sin(ph - 2 * w), a = amp;
      for (let i = 0; i < n; i++) { const y = k * y1 - y2; y2 = y1; y1 = y; out[i] += y * a; a *= dec; } }
    let lp = 0; const strike = Math.floor(sr * (church ? 0.012 : 0.004)); for (let i = 0; i < strike; i++) { lp += (r() * 2 - 1 - lp) * (church ? 0.2 : 0.6); out[i] += lp * 0.8 * (1 - i / strike); }
    for (let i = 0; i < 40; i++) out[i] *= i / 40;
    return this.store(key, out, 0.08);
  }
  private store(key: string, d: Float32Array, fade: number): AudioBuffer {
    let pk = 1e-9; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); const sr = this.ctx.sampleRate, fl = Math.floor(sr * fade), n = d.length, b = this.ctx.createBuffer(1, n, sr), o = b.getChannelData(0);
    for (let i = 0; i < n; i++) o[i] = d[i] / pk * 0.9 * (i > n - fl ? (n - i) / fl : 1);
    if (this.bufs.size > 96) this.bufs.delete(this.bufs.keys().next().value as string);
    this.bufs.set(key, b); return b;
  }
  setVol(on: boolean, music: number, sfxv: number, t = (this.ctx as AudioContext).currentTime) {
    const v = this.vol; if (v.on === on && v.music === music && v.sfx === sfxv && t > 0) return; this.vol = { on, music, sfx: sfxv };
    const cv = (x: number) => Math.pow(clamp(x, 0, 1) / 0.75, 1.7);   // 0.75 on the dial is the reference loudness
    this.master.gain.setTargetAtTime(on ? 1 : 0, t, 0.05); for (const n of this.musicVol) n.gain.setTargetAtTime(cv(music), t, 0.08); for (const n of this.sfxVolN) n.gain.setTargetAtTime(cv(sfxv), t, 0.03);
  }
  // Lower the music under a big moment (a fanfare) and let it come back.
  duck(t: number, depth: number, hold: number) { if (t < this.duckUntil) return; this.duckUntil = t + hold; this.musicIn.gain.setTargetAtTime(depth, t, 0.12); this.musicWet.gain.setTargetAtTime(depth, t, 0.12); this.musicIn.gain.setTargetAtTime(1, t + hold, 0.7); this.musicWet.gain.setTargetAtTime(1, t + hold, 0.7); }
  setState(s: MusicState) {
    if (!this.st || this.st.screen !== s.screen || (s.screen === 'end' && this.st.won !== s.won)) {
      this.urgent = true;
      this.score = new ScorePlan();
      this.recording?.pauseLoad();
      this.muted = null;
    }
    this.st = { ...s };
  }
  private player(key: string) { let p = this.players.get(key); if (!p) { p = new Player(this, key, PIECES[key]); this.players.set(key, p); } return p; }
  // Called every ~80 ms live (or stepped by hand offline): decide what should be playing, crossfade if that
  // changed, and schedule everything that falls due in the next LOOK seconds.
  tick(now: number) {
    const s = this.st, until = now + LOOK; let key: string | null = null, level = 0, wind = 0, birds = 0, fire = 0, rain = 0;
    const current=this.recording?.key??this.cur;
    let night = s?.night;
    let strike: Sky['strike'] = null, direction = 0, snow = false;
    if (s && this.vol.on) {
      if (s.screen === 'title') { key = 'title'; wind = 0.5; birds = 0.5; }
      else if (s.screen === 'end') { key = s.won ? 'victory' : 'defeat'; wind = s.won ? 0.3 : 0.9; birds = s.won ? 0.6 : 0; }
      else {
        const battle = this.score.battle.update(s.danger, now);
        // A release extends its own tune. It must never revive a superseded
        // campaign for a single bar when war and famine end together.
        const campaign = this.score.campaign.update(s.war, now) && (s.war || current === 'war');
        const hardship = this.score.hardship.update(s.calamity, now) && (s.calamity || current === 'calamity');
        if (battle || (campaign && !hardship)) { key = 'war'; level = battle ? 1 : 0; wind = 0.45; fire = level ? 1 : 0.4; }
        else if (hardship) { key = 'calamity'; wind = 1; }
        else { key = 'peace'; level = clamp(Math.floor(s.era ?? 0), 0, 3); wind = 0.5; birds = 1; }
        if (app.s) {
          const sky = skyAt(battleTime(app.s), app.s.seed, app.s.multiplayer?{}:app.settings,app.s.time<(app.s.kingdoms?.[app.onlineSeat]?.famineUntil??0));
          night ??= sky.label === 'Night';
          snow = sky.snow>.12;
          direction = sky.direction;
          strike = sky.strike;
          rain = snow ? 0 : sky.rain;
          birds *= snow ? 0 : sky.daylight * (1 - sky.rain);
          wind = Math.min(1, wind * .4 + sky.wind * .9 + (snow ? .22 : 0));
        }
      }
    }
    const old = this.cur ? this.player(this.cur) : null;
    if (s && key === 'peace' && this.vol.music > 0.001) {
      const phrase=this.recording?.phrase(now)??old??this.muted;
      const age=this.recording ? now-this.recording.since : old ? now-this.curSince : 0;
      key = this.score.calm(s, !!night, now, this.urgent ? null : phrase, age);
      if (key !== 'peace') level = 0;
    }
    let want = this.vol.music > 0.001 ? key : null;
    if(this.recording&&!this.recording.update(want,level,now)){
      // A muted or loading recording never starts the procedural score.
      want=null;
      this.urgent=false;
    }
    if (want !== this.cur) {
      // Wait for the chosen downbeat to enter the schedule window. If the
      // situation changes in the meantime, there is no queued switch to undo.
      const at = !old || !want || this.urgent ? now + 0.08 : old.barAt(until);
      if (at > now) {
        const tau = !want ? 0.14 : want === 'war' ? 0.34 : 0.58;
        if (old) { old.fade(0, now, tau); old.stopAt = want ? at : until; }
        if (want) {
          const p = this.player(want);
          p.level = level;
          p.start(at, p === this.muted && !this.urgent);
          p.fade(1, now, tau);
        }
        this.muted = want || this.urgent ? null : old;
        this.cur = want; this.curSince = at; this.urgent = false;
      }
    } else if (old) {
      old.orchestrate(level, now, until);
      this.urgent = false;
    }
    for (const p of this.players.values()) p.advance(now, until);
    const audible = !!key && this.vol.sfx > 0;
    this.amb.weather.advance(now, until, wind, rain, direction, snow, strike, audible);
    this.amb.set(audible ? birds : 0, audible ? fire : 0, now); this.amb.advance(now, until);
  }
  info() {
    const p = this.cur ? this.player(this.cur) : null;
    const recording=this.recording?.info();
    return { piece: this.recording?.key??this.cur, since: this.recording?.since??this.curSince, level: recording?.level??p?.level??0,
      recording, pass: recording?.loops??p?.pass??0, phraseEnd: p?.phraseEnd,
      scheduled: this.count, players: [...this.players.values()].map(p => ({ key: p.key, active: p.active, on: p.on })), buffers: this.bufs.size };
  }
}

// ------------------------------------------------------------------------------------------------
// Sound effects. Each is a recipe of layers placed on the effects rack at time t.
// ------------------------------------------------------------------------------------------------
type Fx = (e: Engine, t: number) => void;
const S = (e: Engine, n = 'fx') => n==='fx'&&e.eventBus?e.eventBus:e.sfxRack.strip(n);
const play = (e: Engine, ins: string, t: number, m: number, dur: number, v: number) =>
  VOICES[ins](e, S(e, ins), t + e.rand() * .009, m, dur * (.96 + .08 * e.rand()), v * (.86 + .14 * e.rand()));

// Draw every take once before refilling. Keep the last ID across refills and
// while the sounds are decoding out of order. Each offline engine starts fresh.
const decks = new WeakMap<Engine, Map<string, { last: number; left: number[] }>>();
function take(e: Engine, key: string, choices: number[]) {
  let bank = decks.get(e);
  if (!bank) decks.set(e, bank = new Map());
  let deck = bank.get(key);
  if (!deck) bank.set(key, deck = { last: -1, left: [] });
  if (!deck.left.length) deck.left = choices.slice();
  const pool = deck.left;
  let i = Math.floor(e.rand() * pool.length);
  if (pool.length > 1 && pool[i] === deck.last) i = (i + 1) % pool.length;
  return deck.last = pool.splice(i, 1)[0];
}

// Short physical gestures sit under a recording. With no recording the same
// gesture is the foreground and the recipe supplies the missing body as well.
function gesture(e: Engine, name: string, t: number, recorded: boolean) {
  const r = e.rand, kind = take(e, 'gesture/' + name, [0, 1, 2, 3]);
  const out = S(e, SAMPLES[name]?.strip ?? 'ui');
  const pitch = [.88, 1.06, .97, 1.15][kind] * (.96 + r() * .08);
  const weight = (.83 + r() * .17) * (recorded ? .48 : 1);
  const at = (dt: number) => t + dt * (.89 + r() * .22);
  // Damped body and a much shorter off-centre resonance. A harder contact
  // raises the cutoff of the attack and leaves a sharper edge.
  function wood(time: number, hz: number, level: number, length = .11) {
    const v = weight * level, f = hz * pitch, dur = length * (.82 + r() * .32);
    tone(e, out, time, { f, to: f * .86, v: .56 * v, a: .001, dur });
    tone(e, out, time, { f: f * (2.6 + r() * .65), v: .24 * v, dur: dur * .44, a: .001 });
    nz(e, out, time, { f: 1700 + f * 2, q: .72, v: v * (.45 + r() * .35), dur: dur * .41, a: .001 });
  }
  function brush(time: number, f: number, to: number, dur: number, v: number, q = .8) {
    nz(e, out, time, { f: f * pitch, to: to * pitch, dur, v: v * weight, q, a: dur * (.12 + r() * .22) });
  }
  function metal(time: number, hz: number, level: number) {
    const f = hz * pitch, v = level * weight;
    tone(e, out, time, { f, v, a: .001, dur: .13 + r() * .11 });
    tone(e, out, time, { f: f * (1.53 + r() * .08), v: v * .58, a: .001, dur: .09 });
    nz(e, out, time, { f: 4300, v: v * 2.3, dur: .021, a: .001 });
  }
  // Low displacement, surface wash and brief rising bubble resonances.
  function splash(time: number, scale: number) {
    brush(time, 320, 125, .47, scale * .88);
    brush(time + .026, 1150, 3400, .34, scale * .32);
    for (let i = 0; i < 3 + kind; i++) {
      const f = (410 + r() * 1270) * pitch;
      tone(e, out, time + .022 + i * .034 + r() * .048, { f, to: f * 1.22, a: .002, dur: .032 + r() * .045, v: scale * (.03 + r() * .07) });
    }
  }
  switch (name) {
    case 'tap':
      wood(t, 540, .31, .052);
      if (kind === 1 || kind === 3) brush(at(.013), 3300, 1450, .045, .09);
      break;
    case 'deny':
      wood(t, 320, .48);
      wood(at(.108), 224, .42);
      brush(at(.02), 870, 430, .18, .2);
      break;
    case 'place':
      if (!recorded) wood(t, 172, .68, .18);
      brush(at(.012), 1580, 480, .14, .2);
      wood(at([.076, .106, .155, .128][kind]), 246, .33, .085);
      break;
    case 'done': case 'good': case 'ambition': {
      const notes = name === 'done' ? [69, 74] : name === 'good' ? [67, 71, 74, 79] : [62, 69, 74, 78, 81];
      // Recorded chimes have their own keys. Add a seal and parchment
      // instead of sounding a potentially clashing chord over the top.
      wood(t, 357, .22, .078);
      brush(at(.018), 1870, 750, name === 'done' ? .09 : .24, .16);
      if (!recorded) {
        const gap = .064 + r() * .024;
        notes.forEach((m, i) => play(e, i === 0 || kind === 2 ? 'lute' : 'harp', t + gap * i, m, .68, .54));
        play(e, 'bells', t + gap * (notes.length - 1), notes[notes.length - 1] + 12, 1, .44);
      }
      break;
    }
    case 'built':
      wood(t, 156, .54, .17);
      wood(at(.141), 254, .38);
      if (!recorded) {
        metal(at(.155), 1450, .1);
        play(e, 'bells', at(.29), 81, 1, .55);
        play(e, 'bells', at(.48), 86, 1, .46);
      }
      break;
    case 'study': case 'card': {
      const book = name === 'study';
      for (let i = 0; i < (recorded ? 2 : 4) + (kind % 2); i++)
        brush(at(i * .048), 1800 + r() * 2100, 900 + r() * 900, .09 + r() * .09, .24);
      wood(at(book ? .32 : .15), book ? 168 : 333, book ? .38 : .21, .078);
      if (book) {
        play(e, 'harp', at(.32), kind < 2 ? 69 : 67, .6, .34);
        play(e, 'harp', at(.46), 74, .7, .42);
      }
      break;
    }
    case 'coins': case 'trade': {
      const barge = name === 'trade';
      if (barge) splash(t, .56);
      wood(at(barge ? .13 : .026), barge ? 163 : 264, .28);
      const n = (recorded ? 1 : 3) + kind % 3;
      for (let i = 0; i < n; i++) metal(at((barge ? .16 : .01) + i * .049 + r() * .025), 2250 + r() * 950, .13 / (1 + i * .22));
      break;
    }
    case 'ship':
      wood(t, 230, .5, .13);
      brush(at(.03), 440, 790, .17, .34, 3);
      metal(at(.047), 1640, .045);
      break;
    case 'sail':
      brush(t, 350, 680, .3, .38, 4);
      brush(at(.033), 2200, 530, .35, .14);
      splash(at(.072), .58);
      break;
    case 'embark':
      wood(t, 191, .52, .15);
      wood(at(.146), 226, .38, .12);
      if (kind < 2) wood(at(.24), 255, .23);
      splash(at(.11), .41);
      break;
    case 'land':
      splash(t, .72);
      brush(at(.14), 1850, 650, .21, .21);
      wood(at(.22), 124, .5, .17);
      break;
    case 'warn': case 'bad': case 'muster': case 'horn': case 'age': case 'fanfare': case 'dirge': {
      const solemn = name === 'bad' || name === 'dirge';
      const roll = name === 'muster' || name === 'age' || name === 'fanfare';
      if (roll) {
        const count = 2 + kind, beat = .052 + r() * .035;
        for (let i = 0; i < count; i++) wood(t + i * beat, 155 + r() * 55, .25 + i * .038);
      } else {
        brush(t, solemn ? 440 : 860, 220, solemn ? .8 : .34, .28);
        wood(t, solemn ? 95 : 173, .35, solemn ? .36 : .15);
      }
      if (!recorded) HERALDS[name](e, t);
      break;
    }
    case 'clash':
      wood(t, 357, .4, .068);
      if (!recorded) {
        metal(t, 1840 + r() * 420, .15);
        brush(t, 4700, 2600, .066, .55);
      }
      if (kind < 2) metal(at(.086), 2380, .072);
      else brush(at(.036), 2700, 770, .19, .27);
      break;
    case 'arrows':
      wood(t, 395, .31, .067);
      for (let i = 0; i < (recorded ? 1 : 2) + kind % 2; i++)
        brush(at(.024 + i * .072), 2750 + r() * 900, 750 + r() * 620, .26 + r() * .14, .32, 2.2);
      break;
    case 'trebuchet': {
      const release = at(.46);
      brush(t, 285, 680, .55, .82, 4);
      wood(release, 118, .62, .25);
      if (!recorded) brush(release, 490, 1580, .46, .41);
      break;
    }
    case 'impact': case 'collapse': {
      const fall = name === 'collapse';
      if (!recorded) {
        nz(e, out, t, { type: 'lowpass', f: 1650 * pitch, to: 135, a: fall ? .06 : .003, dur: fall ? 1.2 : .44, v: .69 });
        tone(e, out, t, { f: 117 * pitch, to: 41, dur: .51, v: .3 });
      }
      wood(at(fall ? .21 : .01), 133, .62, .24);
      const count = (fall ? 5 : 2) + kind;
      for (let i = 0; i < count; i++)
        brush(at(.075 + i * (fall ? .12 : .083)), 880 + r() * 2400, 640, .052 + r() * .073, .38 / (1 + i * .18));
      break;
    }
    case 'hit':
      wood(t, 146, .61, .18);
      brush(at(.011), 1380, 570, .11, .46);
      break;
    case 'burn':
      brush(t, 340, 160, .88, .38);
      for (let i = 0; i < (recorded ? 3 : 7) + kind; i++)
        nz(e, out, t + r() * .86, { f: 1200 + r() * 2900, a: .001, q: .6, dur: .014 + r() * .029, v: weight * (.085 + r() * .21) });
      break;
  }
}

const HERALDS: Record<string, Fx> = {
  warn(e, t) { for (const dt of [0, 0.17]) { play(e, 'bells', t + dt, 78, 1, 0.9); play(e, 'bells', t + dt, 84, 1, 0.7); nz(e, S(e), t + dt, { f: 2600, q: 2, dur: 0.03, v: 0.1 }); } play(e, 'drum', t, 2, 0, 0.35); },
  bad(e, t) { play(e, 'toll', t, 62, 1, 0.62); play(e, 'drum', t, 0, 0, 0.45); tone(e, S(e), t, { f: 294, to: 277, dur: 1.2, v: 0.07, type: 'triangle', a: 0.05 }); },
  horn(e, t) { play(e, 'horn', t, 50, 0.55, 0.7); play(e, 'horn', t + 0.5, 57, 1.15, 0.85); play(e, 'horn', t + 0.5, 45, 1.15, 0.4); nz(e, S(e), t, { f: 900, q: 0.5, dur: 0.5, sus: 1.1, v: 0.03, a: 0.1 }); },
  muster(e, t) { for (const [dt, v] of [[0, 0.3], [0.06, 0.4], [0.12, 0.6]]) play(e, 'drum', t + dt, 2, 0, v); play(e, 'horn', t + 0.14, 57, 0.12, 0.45); play(e, 'horn', t + 0.28, 62, 0.34, 0.55); },
  age(e, t) {
    e.duck(t, 0.3, 3); for (let i = 0; i < 9; i++) play(e, 'drum', t + 0.5 * (1 - Math.pow(1 - i / 9, 1.6)), 2, 0, 0.25 + i * 0.05);
    for (const [dt, m, d, v] of [[0.5, 62, 0.2, 0.7], [0.74, 62, 0.1, 0.6], [0.87, 69, 0.3, 0.75], [1.2, 74, 1.5, 0.85], [0.5, 57, 0.2, 0.45], [0.87, 62, 0.3, 0.45], [1.2, 66, 1.5, 0.5], [1.2, 69, 1.5, 0.5]]) play(e, 'horn', t + dt, m, d, v);
    play(e, 'drum', t + 0.5, 3, 0, 0.7); play(e, 'drum', t + 1.2, 3, 0, 0.9); [86, 81, 78, 74, 81, 86].forEach((m, i) => play(e, 'bells', t + 1.2 + i * 0.13, m, 1, 0.34)); [62, 66, 69, 74, 78, 81].forEach((m, i) => play(e, 'harp', t + 1.2 + i * 0.045, m, 1.5, 0.4));
  },
  fanfare(e, t) {
    e.duck(t, 0.25, 3.6); const q = 0.17;
    for (const [dt, m, d, v] of [[0, 62, 0.13, 0.7], [q, 62, 0.13, 0.65], [2 * q, 62, 0.13, 0.7], [3 * q, 67, 0.55, 0.8], [0, 57, 0.13, 0.4], [q, 57, 0.13, 0.4], [2 * q, 57, 0.13, 0.4], [3 * q, 59, 0.55, 0.5], [3 * q, 62, 0.55, 0.45],
      [1.25, 69, 0.13, 0.7], [1.25 + q, 69, 0.13, 0.7], [1.25 + 2 * q, 69, 0.13, 0.75], [1.25 + 3 * q, 74, 1.7, 0.9], [1.25, 62, 0.4, 0.45], [1.25 + 3 * q, 66, 1.7, 0.5], [1.25 + 3 * q, 69, 1.7, 0.5], [1.25 + 3 * q, 50, 1.7, 0.45]]) play(e, 'horn', t + dt, m, d, v);
    play(e, 'drum', t, 3, 0, 0.8); play(e, 'drum', t + 3 * q, 3, 0, 0.7); for (let i = 0; i < 6; i++) play(e, 'drum', t + 1.25 + i * 0.085, 2, 0, 0.3 + i * 0.06); play(e, 'drum', t + 1.25 + 3 * q, 3, 0, 1);
    [86, 81, 78, 74, 78, 81, 86, 90].forEach((m, i) => play(e, 'bells', t + 1.76 + i * 0.14, m, 1, 0.36)); [62, 66, 69, 74, 78, 81, 86].forEach((m, i) => play(e, 'harp', t + 1.76 + i * 0.04, m, 1.6, 0.4));
  },
  dirge(e, t) {
    e.duck(t, 0.25, 4.6); play(e, 'drone', t, 50, 4.4, 0.9); for (const [dt, m, d] of [[0, 62, 0.95], [1, 60, 0.95], [2, 58, 0.95], [3, 57, 1.9]]) play(e, 'viol', t + dt, m, d, 0.8);
    play(e, 'toll', t, 57, 1, 0.5); play(e, 'toll', t + 3, 50, 1, 0.55); play(e, 'drum', t, 3, 0, 0.6); play(e, 'drum', t + 3, 3, 0, 0.7);
  },
};

// ------------------------------------------------------------------------------------------------
// Recorded effects (CC0 audio in public/assets/sfx, origins in LICENSES.md there). Decoded lazily after the first
// user gesture; an event plays one of its samples (random pick, a little pitch and level variation, a voice cap per
// event so a big battle cannot clip). Anything not decoded (yet, or at all) falls back to the synthesised recipe.
// ------------------------------------------------------------------------------------------------
interface SampleDef { n: number; strip: 'ui' | 'fx'; g: number; rate: number; vary: number; pan: number; max: number; duck?: [number, number] }
const SD = (n: number, strip: 'ui' | 'fx', g: number, max: number, rate = 0.05, vary = 0.15, pan = 0, duck?: [number, number]): SampleDef => ({ n, strip, g, rate, vary, pan, max, duck });
const SAMPLES: Record<string, SampleDef> = {
  tap: SD(3, 'ui', 0.49, 2, 0.06, 0.2), deny: SD(2, 'ui', 0.66, 2, 0.03), place: SD(4, 'ui', 0.72, 3, 0.06, 0.2), done: SD(2, 'ui', 0.8, 2, 0.03), good: SD(2, 'ui', 0.85, 2, 0.03),
  study: SD(3, 'ui', 0.9, 2), coins: SD(4, 'ui', 0.85, 2, 0.05, 0.2), card: SD(3, 'ui', 0.9, 2), ambition: SD(1, 'ui', 0.85, 1, 0),
  warn: SD(2, 'ui', 0.95, 2, 0.02, 0.05, 0, [0.6, 1.2]), bad: SD(2, 'ui', 1, 2, 0.02, 0.05, 0, [0.5, 1.6]), muster: SD(2, 'ui', .64, 1, 0.03, 0.1, 0, [0.6, 1.4]),
  built: SD(3, 'fx', 0.9, 2, 0.03, 0.1, 0.1),
  // the big moments: one at a time, and the score ducks under them
  horn: SD(3, 'ui', .74, 1, 0.02, 0.05, 0, [0.5, 2.2]), age: SD(3, 'ui', 1, 1, 0.02, 0.05, 0, [0.5, 2.4]), fanfare: SD(3, 'ui', 1, 1, 0.02, 0.05, 0, [0.4, 2.8]), dirge: SD(3, 'ui', 1, 1, 0.02, 0.05, 0, [0.4, 3.6]),
  clash: SD(8, 'fx', .74, 3, 0.1, 0.3, 0.35), hit: SD(3, 'fx', 0.9, 3, 0.08, 0.2, 0.2), arrows: SD(4, 'fx', 0.9, 3, 0.08, 0.25, 0.35), trebuchet: SD(2, 'fx', 1, 2, 0.04, 0.1, 0.15),
  impact: SD(3, 'fx', 1, 2, 0.08, 0.15, 0.2), burn: SD(4, 'fx', 0.7, 2, 0.05, 0.3, 0.3), collapse: SD(4, 'fx', 1, 2, 0.06, 0.1, 0.2),
};
const sampleBuf = new Map<string, AudioBuffer>(), sampleVoices: Record<string, number> = {}; let samplesAsked = false, sampleFails = 0, samplePlays = 0;
const decodeBuf = (c: AudioContext, data: ArrayBuffer) => new Promise<AudioBuffer>((res, rej) => { try { const p = c.decodeAudioData(data, res, rej); if (p && p.catch) p.catch(rej); } catch (err) { rej(err); } });
// Align the hollow knocks with contact once, for both map and first-person
// playback. Fade in the cut edge over 2 ms to prevent a click.
function alignImpact(c: AudioContext, id: string, sample: AudioBuffer) {
  const offset = id === 'clash_7' ? .100 : id === 'clash_8' ? .213 : 0;
  if (!offset) return sample;
  const start = Math.round(offset * sample.sampleRate);
  const out = c.createBuffer(sample.numberOfChannels, sample.length - start, sample.sampleRate);
  const fade = Math.round(.002 * sample.sampleRate);
  for (let ch = 0; ch < out.numberOfChannels; ch++) {
    const data = out.getChannelData(ch);
    data.set(sample.getChannelData(ch).subarray(start));
    for (let i = 0; i < fade; i++) data[i] *= i / fade;
  }
  return out;
}
function loadSamples(c: AudioContext) {
  if (samplesAsked) return; samplesAsked = true;
  const ids: string[] = []; for (const [k, d] of Object.entries(SAMPLES)) for (let i = 1; i <= d.n; i++) ids.push(k + '_' + i);
  const lane = async () => {
    for (let id; (id = ids.shift()) !== undefined;) {
      try {
        const r = await fetch('assets/sfx/' + id + '.mp3');
        if (!r.ok) throw new Error(String(r.status));
        sampleBuf.set(id, alignImpact(c, id, await decodeBuf(c, await r.arrayBuffer())));
      } catch { sampleFails++; }
    }
  };
  void Promise.all([lane(), lane(), lane()]);
}
// Fleet sounds borrow the existing wood, cloth and coin recordings. The
// order, rhythm, water movement and weight of the contacts identify each cue.
const FLEET: Record<string, { source: string; rate: number; gain: number; delay: number }> = {
  ship: { source: 'place', rate: 1.26, gain: .26, delay: .003 },
  sail: { source: 'card', rate: .72, gain: .32, delay: .03 },
  embark: { source: 'place', rate: .88, gain: .39, delay: .014 },
  land: { source: 'hit', rate: .83, gain: .34, delay: .21 },
  trade: { source: 'coins', rate: .96, gain: .59, delay: .15 },
};
export const SFX: Record<string, Fx> = {};
for (const key of [...Object.keys(SAMPLES), ...Object.keys(FLEET)]) SFX[key] = (e, t) => gesture(e, key, t, false);
SFX.victory = SFX.fanfare; SFX.defeat = SFX.dirge;

// The ferryman's signal is heard only as the relevant page turns. Choking
// the first two strokes makes the answer audible even under the score.
function ferryBell(e: Engine, at: number, strength: number, held: boolean) {
  const c=e.ctx, src=c.createBufferSource(), decay=c.createGain();
  src.buffer=e.bellBuf('church',57);
  const length=held?3.52:.36;
  decay.gain.setValueAtTime(strength,at);
  decay.gain.setValueAtTime(strength,at+(held?1.8:.14));
  decay.gain.exponentialRampToValueAtTime(.0001,at+length);
  src.connect(decay).connect(S(e,'fx'));
  src.start(at);src.stop(at+length);
}
SFX.sagaTwice=(e,t)=>{ferryBell(e,t,.36,false);ferryBell(e,t+.48,.31,false)};
SFX.sagaSignal=(e,t)=>{SFX.sagaTwice(e,t);ferryBell(e,t+1.47,.5,true)};
SFX.sagaLast=(e,t)=>ferryBell(e,t,.49,true);

// Compensate the largest differences in decoded loudness within a family.
const TRIM: Record<string, number> = {
  tap_2: 3.5, tap_3: .82, deny_1: .64, done_2: .64, card_2: 1.37,
  place_2: .76, place_3: .79, built_1: .8, built_2: .8, study_1: 1.28,
  arrows_2: .77, arrows_3: 1.18, collapse_1: .74, collapse_4: .84, age_3: .76,
};
function effect(e: Engine, name: string, t: number) {
  if (name==='sagaSignal'||name==='sagaTwice'||name==='sagaLast') return SFX[name](e,t);
  const fleet = FLEET[name], source = fleet?.source ?? name, d = SAMPLES[source];
  if ((sampleVoices[name] ?? 0) >= (fleet ? 2 : d.max)) return;
  const ids: number[] = [];
  for (let i = 1; i <= d.n; i++) if (sampleBuf.has(source + '_' + i)) ids.push(i);
  // If only one take is available, alternate it with the acoustic arrangement.
  if (!ids.length || (ids.length === 1 && take(e, 'arrangement/' + source, [0, 1]) === 1)) {
    SFX[name](e, t);
    return;
  }
  const id = source + '_' + take(e, source, ids);
  const c = e.ctx, src = c.createBufferSource(), g = c.createGain(), colour = c.createBiquadFilter();
  src.buffer = sampleBuf.get(id)!;
  src.playbackRate.value = (fleet?.rate ?? 1) * (1 + (e.rand() * 2 - 1) * d.rate);
  // Softer strikes lose treble as well as level.
  const soft = e.rand();
  colour.type = 'highshelf';
  colour.frequency.value = 2100 + e.rand() * 1700;
  colour.gain.value = -.4 - soft * 4.5;
  g.gain.value = (fleet?.gain ?? d.g) * (TRIM[id] ?? 1) * (1 - d.vary * soft);
  src.connect(colour).connect(g);
  let n: AudioNode = g;
  if (!fleet && !e.eventBus && d.pan > 0 && c.createStereoPanner) {
    const pn = c.createStereoPanner();
    pn.pan.value = (e.rand() * 2 - 1) * d.pan;
    n.connect(pn); n = pn;
  }
  n.connect(S(e, fleet ? 'ui' : d.strip));
  if (d.duck) e.duck(t, d.duck[0], d.duck[1]);
  sampleVoices[name] = (sampleVoices[name] ?? 0) + 1;
  src.onended = () => { sampleVoices[name]--; n.disconnect(); };
  src.start(t + (fleet?.delay ?? 0));
  samplePlays++;
  gesture(e, name, t, true);
}

// ------------------------------------------------------------------------------------------------
// Live wrapper: one AudioContext, created and resumed on the first user gesture, suspended while hidden.
// ------------------------------------------------------------------------------------------------
let actx: AudioContext | null = null, live: Engine | null = null, unlocked = false, wanted: MusicState | null = null, dead = false;
const hasWin = typeof window !== 'undefined';
const settings = () => { const s = app.settings as { sound: boolean; music?: number; sfxVol?: number }; return { on: !!s.sound, music: typeof s.music === 'number' ? s.music : 0.75, sfx: typeof s.sfxVol === 'number' ? s.sfxVol : 0.75 }; };
let offAt = 0, away = false; // away: the app is in the background (native pause, or the tab hidden)
const hidden = () => away || (hasWin && document.hidden);
function pump() {
  if (!live || !actx) return;
  try {
    const s = settings();
    // master switch off: fade out, then put the context to sleep so a silent game costs nothing
    if (!s.on) { if (actx.state === 'running') { live.setVol(false, s.music, s.sfx); live.tick(actx.currentTime); if (!offAt) offAt = actx.currentTime; else if (actx.currentTime - offAt > 0.4) actx.suspend(); } return; }
    offAt = 0; if (actx.state !== 'running') { if (unlocked && !hidden()) actx.resume().catch(() => { /* iOS refuses until the next tap; unlock() retries then */ }); return; }
    if (hidden()) { live.pauseLoad(); actx.suspend(); return; }
    live.setVol(true, s.music, s.sfx); live.tick(actx.currentTime);
  } catch { /* never let audio break the game */ }
}
function unlock() {
  if (dead) return; unlocked = true;
  try {
    if (!actx) { const AC: typeof AudioContext | undefined = window.AudioContext || (window as any).webkitAudioContext; if (!AC) { dead = true; return; } actx = new AC({ latencyHint: 'interactive' }); live = new Engine(actx,true); if (wanted) live.setState(wanted); setInterval(pump, 80); loadSamples(actx); }
    if (actx.state !== 'running' && !hidden() && settings().on) { const p = actx.resume(); if (p && p.then) p.then(pump, () => { }); }
  } catch { dead = true; actx = null; live = null; }
}
if (hasWin) {
  for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(ev, unlock, { capture: true, passive: true });
  window.addEventListener('online',()=>live?.retryMusic());
  document.addEventListener('visibilitychange', () => { if (!actx || !unlocked) return; try { if (hidden()) { live?.pauseLoad(); actx.suspend(); } else if (settings().on) actx.resume(); } catch { } });
}
// Effects that can fire many times a second share budgets: a minimum gap per effect (with some scatter so
// repeats do not tick like a clock) and a ceiling on battle sounds per second.
const GAP: Record<string, number> = { ship: .25, sail: .47, embark: .56, land: .56, trade: 1.8, tap: .085, deny: .34, place: .16, done: .36, good: 0.5, built: 0.45, study: 0.8, coins: 0.5, card: 1, warn: 1.2, bad: 1.6, ambition: 1, horn: 1.1, muster: 1, age: 3, fanfare: 4, dirge: 4, clash: 0.24, arrows: 0.3, trebuchet: 0.55, impact: 0.4, hit: 0.32, burn: 1.5, collapse: 0.55 };
const WORLD = new Set(['clash', 'arrows', 'trebuchet', 'impact', 'hit', 'burn', 'collapse', 'built']);
const nextOk: Record<string, number> = {}; let battleBudget = 0, battleT = 0, rareBudget = 0, rareT = 0, lastCard = '';
let pendingTap = false;
// trebuchet, impact, collapse and burn are rare and tell the story of a siege: they draw on their own budget so clash and hit cannot starve them
const RARE = new Set(['trebuchet', 'impact', 'collapse', 'burn']);
function fire(name: string, delay = 0, point?:{x:number;y:number}) {
  const st = settings(); if (!st.on || st.sfx <= 0 || !unlocked || hidden() || !live || !actx || actx.state === 'closed') return;
  try {
    const now = actx.currentTime, world = WORLD.has(name);
    if (world) { const s = app.s; if (!s || s.over || app.speed <= 0) return; }   // the field falls silent while the game is paused or over
    if (now < (nextOk[name] ?? 0)) return;
    if (RARE.has(name)) { rareBudget = Math.min(3, rareBudget + (now - rareT) * 1.5); rareT = now; if (rareBudget < 1) return; rareBudget -= 1; }
    else if (world && name !== 'built') { battleBudget = Math.min(3, battleBudget + (now - battleT) * 4); battleT = now; if (battleBudget < 1) return; battleBudget -= 1; }
    nextOk[name] = now + (GAP[name] ?? 0.1) * (world ? 1 + Math.random() * 1.2 : 1);
    const strip = live.sfxRack.strip('fx'); if (world) strip.gain.setTargetAtTime(0.45 + 0.55 * clamp((app.cam.z - 0.34) / 0.8, 0, 1), now, 0.05);   // the field is quieter from high above
    if (!world) pendingTap = false;
    live.playEffect(name,now + .008 + delay,point);
  } catch { /* ignore */ }
}
// First-person effects stay at ear distance even if the map camera was
// zoomed out. Only a confirmed contact plays the impact layer.
const heroGap = { draw: .16, loose: .16, hurt: .32, attack: .12, hit: .08, blocked: .12, lift: .21, parry: .12, step: .13 };
type HeroCue = keyof typeof heroGap;
const feet = new WeakMap<Engine, number>();

function heroFoley(e: Engine, t: number, cue: HeroCue, index = 0, kind: Weapon = 'sword', form?: AttackForm) {
  const c = e.ctx, random = e.rand;
  const out = S(e, 'hero');
  const pitch = [.96, 1.04, .89, 1.1][take(e, 'close/' + cue, [0, 1, 2, 3])] * (.96 + .08 * random());
  const weight = .89 + .11 * random();
  // Pan the air and clothing past the listener, leaving the actual impact
  // near the centre. Each source stops on the audio clock.
  function pan(start: number, end = start, span = 0): AudioNode {
    if (!c.createStereoPanner) return out;
    const p = c.createStereoPanner();
    p.pan.setValueAtTime(start, t);
    if (span) p.pan.linearRampToValueAtTime(end, t + span);
    p.connect(out);
    return p;
  }
  function rustle(to: AudioNode, at: number, level: number) {
    nz(e, to, at, { f: 1720 * pitch, to: 640, a: .021, dur: .115, v: level * .65, q: .66 });
    nz(e, to, at + .022, { f: 3730 * pitch, to: 2200, a: .012, dur: .07, v: level * .21 });
    tone(e, to, at + .026 + random() * .022, { f: 2240 * pitch, a: .001, dur: .038, v: level * .074 });
  }
  if (cue === 'draw') {
    const windlass=!!index;
    rustle(out,t,.32);
    // Bow stave tension, or the short scrape and pawl clicks of a spanning lever.
    nz(e,out,t,{f:460*pitch,to:1250,a:.11,dur:.36,v:.14,q:2});
    for(let i=0;i<(windlass?4:1);i++){
      const at=t+.035+i*.085;
      nz(e,out,at,{f:windlass?2800:1790,to:720,a:.001,dur:.036,v:.26});
      tone(e,out,at,{f:(windlass?780:355)*pitch,to:280,a:.002,dur:.048,v:.052});
    }
    return;
  }
  if (cue === 'loose') {
    const snap=pan(-.14,.18,.27);
    for(const partial of [1,2.04,3.1]){
      const f=(index?116:194)*pitch*partial;
      tone(e,out,t,{f,to:f*.69,glide:.09,a:.001,dur:.23/Math.sqrt(partial),v:.16/partial});
    }
    nz(e,snap,t,{f:index?3200:2100,to:430,a:.001,dur:.083,v:index?.65:.37});
    nz(e,snap,t+.021,{f:3800*pitch,to:670,a:.04,dur:.26,v:.21,q:1.7});
    return;
  }
  if (cue === 'hurt') {
    // A short, low thump in the centre of the mix. Keep it separate
    // from the brighter, directional metal sounds of a successful hit.
    tone(e, out, t, { f: 159*pitch, to: 48, a: .003, dur: .215, v: .19*weight });
    nz(e, out, t, { f: 780*pitch, to: 140, a: .003, dur: .16, v: .32*weight, q: 1.1 });
    rustle(out, t+.041, .22);
    return;
  }
  if (cue === 'step') {
    const side = -(feet.get(e) ?? 1);
    feet.set(e, side);
    const foot = pan(.16 * side);
    const wet = index === T.FORD || index === T.WATER;
    const stone = index === T.HILL, forest = index === T.FOREST;
    const surface = stone ? 1380 : forest ? 2210 : wet ? 860 : 680;
    const toe = t + .045 + random() * .019;
    // Heel, a softer roll onto the toe, then the movement of the coat.
    tone(e, foot, t, { f: (stone ? 184 : 133) * pitch, to: 72, a: .006, dur: .108, v: weight * (wet ? .045 : .087) });
    nz(e, foot, t, { f: surface * pitch, to: 240, a: .006, dur: .092, v: weight * (stone ? .29 : .19), q: .62 });
    nz(e, foot, toe, { f: surface * 1.34, to: 760, a: .014, dur: .113, v: weight * (forest ? .17 : .115) });
    if (wet) {
      nz(e, foot, t + .011, { f: 600, to: 3080, a: .041, dur: .23, v: .3, q: .67 });
      for (let j = 0; j < 3; j++) {
        const f = 440 + random() * 1110;
        tone(e, foot, toe + j * .035 + random() * .022, { f, to: f * 1.33, a: .002, dur: .047, v: .028 });
      }
    } else if (forest || stone) {
      for (let j = 0; j < 3; j++) nz(e, foot, t + .011 + j * .024 + random() * .025,
        { f: (forest ? 3200 : 2050) * (.8 + random() * .6), v: weight * .145, dur: .024, a: .001, q: stone ? 2 : .75 });
    }
    rustle(foot, toe + .01, .092);
    return;
  }

  const finish = index === 2 || kind === 'axe';
  if (cue === 'attack') {
    const contact = kind === 'sword' ? (strokes[index] ?? strokes[0]).impact : weapons[kind].impact;
    const thrust = kind === 'spear' || form === 'point';
    const reverse = form ? form === 'risingCut' || form === 'backhand' : index === 1;
    const side = reverse ? -1 : 1;
    const vertical = finish && form !== 'hewingCut' && form !== 'risingHook';
    const arc = thrust ? pan(form === 'lowLunge' ? .14 : .32,.015,contact)
      : pan(vertical ? .17 : side * .56, vertical ? -.07 : -side * .43, contact + .08);
    rustle(arc, t, .31);
    // Two broad bands give an unvoiced exhale, then the passing air
    // brightens as the hand accelerates into the centre of the view.
    nz(e, out, t + .013, { f: 580 * pitch, to: 304, a: .038, dur: contact, v: weight * .36, q: 1.6 });
    nz(e, out, t + .017, { f: 1570 * pitch, to: 840, a: .052, dur: contact, v: weight * .13, q: 2.1 });
    const rush = finish ? .155 : thrust ? .084 : .109;
    if (thrust) nz(e, arc, t + .068, { f: 1360 * pitch, to: 418, a: .033, dur: .119, v: .17, q: 1.7 });
    nz(e, arc, t + contact - rush - .02, { type: 'lowpass', f: 420 * pitch, to: 125,
      a: rush, dur: .16, v: weight * (finish ? 1.22 : .96) });
    nz(e, arc, t + contact - rush, { f: (thrust ? 2950 : kind === 'axe' ? 1320 : 2120) * pitch, to: 310, a: rush * .69, dur: .122, v: weight * .39, q: .68 });
    return;
  }
  if (cue === 'lift') {
    const left = pan(-.58, -.24, .16);
    rustle(left, t, .46);
    nz(e, left, t + .022, { f: 610 * pitch, to: 205, a: .057, dur: .135, v: .39 });
    tone(e, left, t + .078, { f: 285 * pitch, to: 182, a: .002, dur: .105, v: .091 });
    return;
  }
  // Reuse the same takes as map battles. The synthetic body works before
  // decoding finishes and keeps the cue audible on phone speakers.
  const hit = cue === 'hit', timed = cue === 'parry';
  const bus = pan(timed ? -.24 : hit ? 0 : -.12);
  const source = hit ? 'hit' : 'clash';
  const takeId = take(e, 'impact/' + cue, hit ? [1, 2, 3] : timed ? [1, 2, 3, 4] : [7, 8]);
  const sample = sampleBuf.get(source + '_' + takeId);
  if (sample) {
    const src = c.createBufferSource(), trim = c.createGain(), lp = c.createBiquadFilter();
    src.buffer = sample;
    src.playbackRate.value = pitch * (timed ? .89 : finish ? .8 : .98);
    lp.type = 'lowpass'; lp.frequency.value = timed ? 7600 : 4400;
    trim.gain.setValueAtTime(0, t);
    trim.gain.linearRampToValueAtTime(weight * (timed ? .52 : hit ? .66 : .47), t + .002);
    src.connect(lp).connect(trim).connect(bus);
    src.start(t);
    if (e === live) samplePlays++;
  }
  const body = weight * (hit ? (finish ? 1.52 : 1.18) : 1);
  tone(e, bus, t, { f: (hit ? 155 : 296) * pitch, to: hit ? 59 : 176, glide: .091, a: .002, dur: finish ? .25 : .17, v: body * .21 });
  tone(e, bus, t + .003, { f: (hit ? 329 : 604) * pitch, to: hit ? 186 : 509, dur: .093, v: body * .124 });
  nz(e, bus, t, { f: hit ? 1630 : 3060, to: 660, a: .001, dur: .091, v: body * .56, q: .66 });
  if (timed) {
    for (const [f, v, dur] of [[1110, .127, .53], [1862, .095, .32], [3220, .052, .19]])
      tone(e, bus, t, { f: f * pitch, v: v * weight, dur, a: .001 });
  } else rustle(bus, t + .018, body * .27);
}

function heroSound(cue: HeroCue, index = 0, kind: Weapon = 'sword', form?: AttackForm) {
  const st = settings();
  if (!app.s || app.s.over || app.speed <= 0 || !st.on || st.sfx <= 0 || !unlocked ||
      hidden() || !live || !actx || actx.state !== 'running') return;
  try {
    const now = actx.currentTime, key = 'hero/' + cue;
    if (now < (nextOk[key] ?? 0)) return;
    nextOk[key] = now + heroGap[cue];
    if (cue !== 'step') pendingTap = false;
    heroFoley(live, now + .005, cue, index, kind, form);
  } catch { /* Audio availability must not affect combat. */ }
}

const fx = (name: string) => () => fire(name);
// One listener per realm, independent of renderer and camera. Consume new
// rubble even in silence or fog so a reveal or resume never replays it.
const buildingsHeard = new WeakMap<State, { time: number; last?: State['rubble'][number] }>();
export function buildingAudio(s: State, enabled: boolean, hears: (s: State, x: number, y: number) => boolean) {
  const last = s.rubble[s.rubble.length - 1], cursor = buildingsHeard.get(s);
  if (!cursor || cursor.time > s.time) {
    buildingsHeard.set(s, { time: s.time, last });
    return;
  }
  const previous = cursor.last, advanced = cursor.time !== s.time;
  cursor.last = last;
  cursor.time = s.time;
  if (!enabled) return;
  // Several structures can fall in one tick. A demolition can also append
  // rubble between ticks. Only the newest audible collapse needs a voice.
  if (last !== previous) {
    for (let i = s.rubble.length - 1; i >= 0 && s.rubble[i] !== previous; i--) {
      const r = s.rubble[i];
      if (s.time - r.t > .45 || s.bAt[r.y * s.w + r.x] || !hears(s, r.x + .5, r.y + .5)) continue;
      sfx.collapse();
      break;
    }
  }
  // Check once per tick. The mixer controls crackle spacing on the audio clock.
  if (advanced && s.buildings.some(b => b.hp < .6 * b.maxHp && (b.type === 'cathedral' || b.prog >= 1)
    && hears(s, b.x + .5, b.y + .5))) sfx.burn();
}
export const sfx = {
  positional(cue:string,x:number,y:number){
    fire(cue,0,{x,y});
  },
  petition: fx('sagaTwice'), ferry: fx('sagaSignal'), verdict: fx('sagaLast'),
  drawString: (crossbow:boolean) => heroSound('draw', Number(crossbow)),
  looseString: (crossbow:boolean) => heroSound('loose', Number(crossbow)),
  heroHurt: () => heroSound('hurt'),
  heroAttack: (index: number, kind: Weapon, form: AttackForm) => heroSound('attack', index, kind, form),
  heroContact: (index: number, blocked: boolean, kind?: Weapon) => heroSound(blocked ? 'blocked' : 'hit', index, kind),
  heroDefend: (parry: boolean) => heroSound(parry ? 'parry' : 'lift'),
  heroStep: (terrain: number) => heroSound('step', terrain),
  ship: fx('ship'), sail: fx('sail'), embark: fx('embark'), land: fx('land'), trade: fx('trade'),
  // Most input handlers request a tap before they know the outcome. Let a
  // more specific cue in that handler replace the tap, without a frame of lag.
  tap() {
    if (pendingTap) return;
    pendingTap = true;
    queueMicrotask(() => {
      if (!pendingTap) return;
      pendingTap = false;
      fire('tap');
    });
  },
  place: fx('place'), done: fx('done'), good: fx('good'), bad: fx('bad'), warn: fx('warn'), horn: fx('horn'), clash: fx('clash'), deny: fx('deny'), fanfare: fx('fanfare'), dirge: fx('dirge'),
  built: fx('built'), study: fx('study'), coins: fx('coins'), ambition: fx('ambition'), muster: fx('muster'), age: fx('age'), victory: fx('fanfare'), defeat: fx('dirge'),
  arrows: fx('arrows'), trebuchet: fx('trebuchet'), hit: fx('hit'), burn: fx('burn'), collapse: fx('collapse'),
  /** Stone landing; pass the flight time in seconds so it lands with the picture. */
  impact: (delay = 0) => fire('impact', Math.max(0, delay)),
  /** A decision card arriving. Give it something that identifies the card so a redraw of the same card stays quiet. */
  card: (key = '') => { if (key && key === lastCard) return; lastCard = key; fire('card'); },
  /** Pick the sound for a toast from its kind, picture and wording. */
  toast: (ts: { kind: string; pic?: string; text: string }) => {
    const p = ts.pic || '', t = ts.text;
    if (p.startsWith('era_')) return fire('age'); if (p === 'ev_laststand') return fire('horn'); if (p) return fire(ts.kind === 'bad' ? 'bad' : ts.kind === 'warn' ? 'warn' : 'good');
    // A command can take time or fail on arrival. Sound the result only
    // when the simulator confirms it. Repeat trade runs are silent.
    if (ts.kind === 'good') {
      if (/ aboard\./.test(t)) return fire('embark');
      if (/ ashore\.$/.test(t)) return fire('land');
      if (/^Trade barge delivered /.test(t)) return fire('trade');
      if (/^(Trade barge|River cutter) launched\./.test(t)) return fire('sail');
    }
    if (/^Ambition fulfilled/.test(t)) return fire('ambition'); if (/mastered/.test(t)) return fire('study'); if (/plunder|gold/i.test(t) && ts.kind !== 'bad') return fire('coins');
    if (/ready for orders/.test(t)) return fire('muster'); if (/declared war on you/.test(t)) return fire('horn'); if (/under attack/.test(t)) return fire('warn');
    if (ts.kind === 'bad') fire('bad'); else if (ts.kind === 'warn') fire('warn'); else if (ts.kind === 'good') fire('done');   // plain news stays silent: a stray click sounded like a misfire
  },
};
/** The app went to the background (true) or came back (false): silence everything at once, resume on return. */
export function audioAway(on: boolean) { away = on; try { if (!actx || !unlocked) return; if (on) {live?.pauseLoad(); actx.suspend();} else if (settings().on && !hidden()) actx.resume(); } catch { /* ignore */ } }
export const music = {
  /** Tell the score what is happening. Cheap; call it as often as you like, the engine debounces and crossfades. */
  setState(s: MusicState) { wanted = { ...s }; try { live?.setState(s); } catch { /* ignore */ } },
  /** For QA: what the live engine is doing. */
  info() { return { unlocked, ctx: actx ? actx.state : 'none', time: actx ? actx.currentTime : 0, samples: sampleBuf.size, sampleFails, samplePlays, ...(live ? live.info() : {}) }; },
};
export const __test = { PIECES, buildPass };
if (hasWin) (window as any).__hcAudio = { Engine, SFX, heroFoley, buildingAudio, VOICES, PIECES, validateScore, scoreSeconds, music, sfx, ctx: () => actx };
