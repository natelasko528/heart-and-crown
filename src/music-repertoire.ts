import type { Piece } from './audio';

// The modes share most of their pitches with Hearth's D Dorian. Each tune has
// its own gait, and a low answering part that can carry the tune on its own.
export const REPERTOIRE: Record<string, Piece> = {
  // Ferry at the Narrows. A boatman's call leaves room for the answer on the
  // second pull. The two groups of three give way to three pairs at the turn.
  river: {
    unit: 60 / 64 / 3, bar: 6, meter: '6/8', gain: 0.93,
    secs: {
      Pull: { root: 57, mode: 'dorian', chords: '1o 4 7 1 3 4 5o 1',
        mel: "- 5, 1 3:3 | 4:2 3 1:2 - | - 7, 2 4:2 3 | 1:3 -:3 | - 3 5 7:3 | 6:2 5 4:2 3 | 2:2 5,:2 7,#:2 | 1:5 -",
        ctr: "1,:3 5,:3 | -:3 4, 5, 6, | 7,:3 4,:3 | - 1, 3, 5,:2 3, | 3,:3 7,:3 | 4,:2 6, 1:3 | 5,:4 2,:2 | 1,:3 -:3" },
      Reach: { root: 57, mode: 'dorian', chords: '7 4 1 5 4 7 1o 1',
        mel: "7:2 6 5 4 2 | 4:4 5 6 | 5:2 3 1 2 3 | 2:4 -:2 | 4 5 6 1':2 6 | 7:2 5 4:2 2 | 5:2 3:2 2:2 | 1:6",
        ctr: "7,:3 2:3 | 6,:3 4,:3 | 1,:3 5,:3 | 5,:2 6, 7, 6, 5, | 4,:3 6,:3 | 7,:3 4,:3 | 1,:2 5,:2 7,#:2 | 1:6" },
    },
    forms: [[
      ['Pull', { mel: 'viol', lute: 'bass', drum: 'oars' }],
      ['Pull', { mel: 'rec', oct: 1, ctr: 'viol', drum: 'oars' }],
      ['Reach', { mel: 'lute', harp: 1, drum: 'soft' }],
      ['Reach', { mel: 'rec', var: 1, lute: 'arp', drum: 'oars' }],
      ['Pull', { mel: 'harp', oct: 1, ctr: 'viol', drone: 1 }],
    ]],
  },
  // Across the Downs. A 3+3+2 walking rhythm. The high call echoes from the other hill.
  road: {
    unit: 60 / 96 / 2, bar: 8, meter: '4/4', gain: 0.93,
    secs: {
      Hill: { root: 67, mode: 'mixolydian', chords: '1 4 1 7 4 1 5o 1',
        mel: "5,:3 1:3 3:2 | 4:3 3 2 1 -:2 | 1:3 3:3 5:2 | 4:4 -:2 2 3 | 4:3 6:3 5 4 | 3:3 2 1:2 3:2 | 2:3 5,:3 7,:2 | 1:5 -:3",
        ctr: "1,:6 5,:2 | 4,:4 6,:2 5,:2 | 3,:4 1,:4 | 7,,:3 2,:3 4,:2 | 6,:4 4,:4 | 5,:4 3,:4 | 5,:4 2,:4 | 1,:8" },
      Vale: { root: 67, mode: 'mixolydian', chords: '6 4 7 5 6 4 7 1',
        mel: "3:2 1 2 3:4 | 1:3 6,:3 1:2 | 2:3 4:3 2:2 | 5,:4 -:4 | 6,:2 1 2 3:2 5:2 | 4:3 3 1:4 | 2:2 1 7, 4:2 2:2 | 1:8" },
    },
    forms: [[
      ['Hill', { mel: 'lute', ctr: 'viol' }],
      ['Vale', { mel: 'rec', lute: 'bass', drum: 'stride' }],
      ['Hill', { mel: 'rec', ctr: 'lute', drum: 'stride', var: 1 }],
      ['Vale', { mel: 'viol', oct: -1, harp: 1 }],
      ['Hill', { mel: 'harp', ctr: 'lute' }],
    ]],
  },
  // The Wool Fair. An upbeat round dance with a skipping tabor and a peal at the return.
  market: {
    unit: 60 / 116 / 2, bar: 6, meter: '3/4', gain: 0.87,
    secs: {
      Reel: { root: 60, mode: 'ionian', chords: '1 5 6 4 1 2 5 1',
        mel: "3 5 5:2 3 1 | 2:2 5, - 5, 7, | 1 3 3:2 1 6, | 4:2 3 2 1:2 | 3 5 1':2 5 3 | 4 6 4 2 1 2 | 5:2 2:2 7,:2 | 1:4 -:2",
        ctr: "1,:2 3,:2 5,:2 | 5,:3 4, 2,:2 | 6,:2 3,:2 6,:2 | 4,:3 5, 6,:2 | 1,:2 5,:2 3,:2 | 2,:4 4,:2 | 5,:2 4,:2 2,:2 | 1,:6" },
      Ring: { root: 60, mode: 'ionian', chords: '4 1 5 6 4 1 5 1',
        mel: "6:3 5 4 6 | 5 4 3:2 - 1 | 2:3 3 5 7 | 6 5 3:2 -:2 | 1':3 6 4 6 | 5:2 3 1 5 3 | 2 3 4 2 7, 5, | 1:6" },
    },
    forms: [[
      ['Reel', { mel: 'lute', drum: 'fair', bells: 'sparse' }],
      ['Reel', { mel: 'rec', oct: 1, ctr: 'viol', drum: 'fair' }],
      ['Ring', { mel: 'viol', harp: 1, drum: 'soft' }],
      ['Ring', { mel: 'rec', var: 1, lute: 'strum', drum: 'fair' }],
      ['Reel', { mel: 'harp', oct: 1, ctr: 'lute', bells: 'sparse' }],
      ['Reel', { mel: 'rec', var: 1, lute: 'arp', drum: 'fair' }],
    ]],
  },
  // Watchfire. The moon rises in the harp. A small portative takes over the watch.
  vigil: {
    unit: 60 / 62 / 2, bar: 6, meter: '3/4', gain: 0.92,
    secs: {
      Moon: { root: 57, mode: 'aeolian', chords: '1 3 6 5o 4 1 7 1',
        mel: "1:4 - 5, | 3:4 5:2 | 6:3 5 3:2 | 2:4 -:2 | -:2 4:2 6:2 | 5:4 3:2 | 2:3 1 7,:2 | 1:6",
        ctr: "1,:6 | 3,:4 5,:2 | 6,:6 | 5,:6 | 4,:6 | 1,:4 3,:2 | 7,,:4 4,:2 | 1,:6" },
      Watch: { root: 57, mode: 'aeolian', chords: '3 7 4 1 6 4 5o 1',
        mel: "-:2 5:4 | 7:4 2':2 | 1':3 7 6:2 | 5:6 | 3:4 -:2 | 4:3 3 1:2 | 2:4 7,#:2 | 1:4 -:2" },
    },
    forms: [[
      ['Moon', { mel: 'harp', oct: 1, ctr: 'viol' }],
      ['Watch', { mel: 'organ', lute: 'bass' }],
      ['Moon', { mel: 'lute', ctr: 'organ', var: 1 }],
      ['Watch', { mel: 'viol', lute: 'bass', bells: 'sparse' }],
    ]],
  },
  // Ink and Gold. Two measured lines in contrary motion for the scriptorium.
  cloister: {
    unit: 60 / 78 / 2, bar: 8, meter: '4/4', gain: 0.93,
    secs: {
      Ink: { root: 62, mode: 'dorian', chords: '1 3 7 5o 4 7 5o 1',
        mel: "1:4 2:2 3:2 | 5:6 3:2 | 4:2 3 2 1:2 2:2 | 5,:6 -:2 | 6,:4 1:2 4:2 | 2:4 4:4 | 5:2 4:2 2:2 7,#:2 | 1:8",
        ctr: "5,:4 4,:2 3,:2 | 3,:2 4,:2 5,:4 | 7,,:4 2,:2 4,:2 | 5,:4 2,:4 | 4,:4 6,:2 4,:2 | 7,,:4 2,:4 | 5,:4 2,:4 | 1,:8" },
      Gold: { root: 62, mode: 'dorian', chords: '3 4 1 7 3 4 5o 1',
        mel: "5:6 7:2 | 6:4 4:4 | 3:2 5:2 1':4 | 7:6 -:2 | 5:2 3:2 7:2 5:2 | 4:3 3 1:4 | 2:4 5,:2 7,#:2 | 1:8" },
    },
    forms: [[
      ['Ink', { mel: 'organ', ctr: 'lute' }],
      ['Gold', { mel: 'rec', lute: 'arp', open: 1 }],
      ['Ink', { mel: 'harp', oct: 1, ctr: 'organ', var: 1 }],
      ['Gold', { mel: 'lute', drone: 1, bells: 'sparse' }],
    ]],
  },
};
