import { T } from './sim/data';
import type { State } from './sim/sim';
import type { Sky } from './sky';

// Only explored cells contribute to the channel, including in neighbouring chunks.
function water(s: State, x: number, y: number) {
  if (x < 0 || y < 0 || x >= s.w || y >= s.h) return 0;
  const i = y * s.w + x;
  return s.explored[i] && (s.terrain[i] === T.WATER || s.terrain[i] === T.FORD) ? 1 : 0;
}

const mix = (a: number, b: number, v: number) => a + (b - a) * v;
function smooth(t: number) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

// A paired ford is one continuous deck. At single fords, cross the local current.
export function verticalCrossing(s: State, x: number, y: number) {
  const ford = (a: number, b: number) => water(s, a, b) && s.terrain[b * s.w + a] === T.FORD;
  if (ford(x, y-1) || ford(x, y+1)) return true;
  if (ford(x-1, y) || ford(x+1, y)) return false;
  return water(s, x-1, y) + water(s, x+1, y) >= Math.max(1, water(s, x, y-1) + water(s, x, y+1));
}

// Layers of noise at different scales share one small deterministic lattice.
const field = new Float32Array(256 * 256);
let seed = 7919;
for (let i = 0; i < field.length; i++) {
  seed = Math.imul(seed, 1664525) + 1013904223 | 0;
  field[i] = seed / 2147483648;
}
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y);
  const l = i & 255, r = (i + 1) & 255, t = (j & 255) << 8, b = ((j + 1) & 255) << 8;
  const dx = x - i, dy = y - j, u = dx * dx * (3 - 2 * dx), v = dy * dy * (3 - 2 * dy);
  return mix(mix(field[l + t], field[r + t], u), mix(field[l + b], field[r + b], u), v);
}

let scratch: CanvasRenderingContext2D, pixels: ImageData, weights: Float32Array;
// Rasterise directly into the normal ground cache. Reuse a single tile of working
// memory regardless of map size. No texture generation in the animation loop.
export function riverBed(g: CanvasRenderingContext2D, s: State, tx: number, ty: number, size: number, res: number) {
  const nw = water(s, tx-1, ty-1), n = water(s, tx, ty-1), ne = water(s, tx+1, ty-1);
  const w = water(s, tx-1, ty), c = water(s, tx, ty), e = water(s, tx+1, ty);
  const sw = water(s, tx-1, ty+1), south = water(s, tx, ty+1), se = water(s, tx+1, ty+1);
  if (!(nw || n || ne || w || c || e || sw || south || se)) return;
  // Keep chunk rebuilds bounded on Retina displays. The finest ripples are
  // drawn at native resolution in the reflection pass below.
  const scale = Math.min(1.5, res), side = size * scale;
  if (!scratch || pixels.width !== side) {
    scratch ??= document.createElement('canvas').getContext('2d')!;
    scratch.canvas.width = scratch.canvas.height = side;
    pixels = scratch.createImageData(side, side);
    // Integrate a smooth kernel over the three nearest tiles on each axis.
    // Its support fits the ground cache's one-cell margin for invalidation.
    weights = Float32Array.from({ length: side }, (_, i) => smooth(.5 - (i + .5) / (side * 1.4)));
  }
  const out = pixels.data;
  out.fill(0);
  let painted = false;
  for (let j = 0; j < side; j++) {
    const top = weights[j], bottom = weights[side-1-j], mid = 1 - top - bottom;
    const l = nw * top + w * mid + sw * bottom, m = n * top + c * mid + south * bottom, r = ne * top + e * mid + se * bottom;
    if (Math.max(l, m, r) < .18) continue;
    const y = ty * size + (j + .5) / scale;
    for (let i = 0; i < side; i++) {
      const coverage = m + (l - m) * weights[i] + (r - m) * weights[side-1-i];
      if (coverage < .18) continue;
      const x = tx * size + (i + .5) / scale;
      const bend = noise(x / 42, y / 42), pool = noise(x / 17, y / 18), drift = noise(x / 6, y / 7);
      const shelf = coverage - .518 + .117 * bend + .062 * pool + .027 * drift;
      if (shelf < -.15) continue;
      // Gravel continues under the shallows. A lit lip and dark contact shadow
      // break up the waterline without drawing a stroke along the bank.
      const grain = shelf < .29 ? noise(x * 1.43, y * 1.43) : 0;
      const pebble = noise(x / 1.72, y / 1.62);
      const depth = shelf + .015 * pebble + .009 * grain;
      const wet = smooth((depth + .01) / .046), deep = smooth((depth + .012) / .27);
      const sand = 20 * grain + 31 * pebble + 13 * drift + 10 * pool;
      const lip = smooth(1 - Math.abs(depth - .017) / .03);
      const bank = (sand - 30 * lip) * (1 - deep);
      // A warped, fine silver sky reflection over broader green-blue pools.
      const wave = y + 1.25 * drift + 2.4 * pool + .35 * pebble;
      const ripple = noise(x / 5.7, wave / 1.4), fleck = noise(x / 2.55, wave / .85);
      const sparkle = smooth((ripple + .46 * fleck - .61) * 1.8);
      const sky = noise(x / 28 - 37, y / 31);
      const reflected = 14 * ripple + 9 * fleck + 10 * pool + 19 * sky + (63 + 46 * sky) * sparkle;
      const light = bank + reflected * wet * (.44 + .56 * deep);
      const k = (j * side + i) * 4;
      out[k]   = mix(110 - 30 * wet, 28, deep) + light;
      out[k+1] = mix(100 + 11 * wet, 92, deep) + light;
      out[k+2] = mix( 60 + 23 * wet, 94, deep) + light;
      out[k+3] = smooth((depth + .138) / .153) * 255;
      painted = true;
    }
  }
  if (!painted) return;
  scratch.putImageData(pixels, 0, 0);
  g.drawImage(scratch.canvas, tx * size, ty * size, size, size);
}

// Short broken highlights drift in the local flow. Keep the animated strokes
// inside the channel so they don't need a full-screen mask.
export function riverLight(g: CanvasRenderingContext2D, s: State, x: number, y: number, size: number, time: number, sky: Sky) {
  const n = water(s, x, y-1), south = water(s, x, y+1), w = water(s, x-1, y), e = water(s, x+1, y);
  const vertical = n + south > w + e;
  const base = (x * 173 + y * 127) * 41;
  // Wind changes the wave shape and contrast, never the clock. A gust or
  // a weather setting change won't cause a time jump in the animation.
  const strength = (.32 + .2 * sky.wind) * (1 - .46 * sky.cloud);
  g.save();
  g.strokeStyle = '#def5f4';
  g.lineCap = 'round';
  for (let p = 0; p < 8; p++) {
    const id = (base + p * 7) & 65535;
    const f = (time * (.37 + .13 * field[id]) + 1 + field[(id+1) & 65535]) % 1;
    const along = .54 * (f - .5) + .18 * field[(id+2) & 65535], across = .23 * field[(id+3) & 65535];
    if ((along < -.26 && !(vertical ? n : w)) || (along > .26 && !(vertical ? south : e))) continue;
    const u = (x + .5 + (vertical ? across : along)) * size;
    const v = (y + .5 + (vertical ? along : across)) * size;
    const dx = (3.4 + 2 * field[(id+4) & 65535]) * (1 + .5 * sky.wind), dy = (.62 + sky.wind) * field[(id+5) & 65535];
    g.globalAlpha = strength * Math.sin(Math.PI * f) ** 2;
    g.lineWidth = .63 + .27 * field[(id+6) & 65535];
    g.beginPath();
    g.moveTo(u - dx, v); g.quadraticCurveTo(u, v - .45, u + dx * .35, v + dy);
    g.moveTo(u + dx * .61, v + dy); g.lineTo(u + dx, v + dy * .75);
    g.stroke();
  }
  // Broken expanding rings mark individual drops. Sample a new world-space
  // position each time, including when play resumes from a saved game.
  for (let j = 0; j < 5 * sky.rain; j++) {
    const id = (base + j * 227) & 65535;
    const cycle = time * (1.8 + .45 * field[id]) + 1 + field[(id+1) & 65535];
    const step = Math.floor(cycle), f = cycle - step, index = (id + 53 * step) & 65535;
    const radius = 1 + f * (4 + field[(index+4) & 65535] * 1.8);
    const u = (x + .5 + .275 * field[(index+2) & 65535]) * size + f * sky.wind * 2;
    const v = (y + .5 + .275 * field[(index+3) & 65535]) * size;
    g.globalAlpha = .57 * (1 - f) ** 2 * Math.min(1, sky.rain * 5 - j);
    g.lineWidth = .8;
    g.beginPath();
    g.ellipse(u, v, radius, radius * .56, 0, .2, 2.9);
    g.moveTo(u - radius * .9, v - radius * .25);
    g.ellipse(u, v, radius, radius * .56, 0, 3.6, 5.7);
    g.stroke();
  }
  g.restore();
}
