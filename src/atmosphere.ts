import type { Sky } from './sky';
import { project, view } from './world/view';
import { miniature } from './world/sprites';

type Pen = CanvasRenderingContext2D;
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)');
const fract = (n: number) => n - Math.floor(n);
const smooth = (t: number) => t * t * (3 - 2 * t);
function hash(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Draw clouds from a small, seamlessly repeatable density map. No per-frame
// pixel buffers or blur filters, regardless of the display resolution.
function cloudTexture() {
  const size = 192, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!, pixels = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let value = 0;
    for (let f = 3; f <= 48; f *= 2) {
      const u = x * f / size, v = y * f / size, i = Math.floor(u), j = Math.floor(v);
      const l = i + j * f, r = (i + 1) % f + j * f, down = j === f - 1 ? f - f * f : f;
      const a = smooth(fract(u)), b = smooth(fract(v));
      value += ((1 - b) * ((1 - a) * hash(l) + a * hash(r)) +
        b * ((1 - a) * hash(l + down) + a * hash(r + down))) * (1.5 / f);
    }
    const index = (y * size + x) * 4;
    pixels.data.set([218, 228, 233, Math.max(0, value - .24) * 425], index);
  }
  g.putImageData(pixels, 0, 0);
  return canvas;
}
let clouds: HTMLCanvasElement;
function haze(g: Pen, sky: Sky, time: number) {
  const { width, height } = view;
  const light = .36 + .64 * sky.daylight;
  const veil = sky.mist * light * (1 - .43 * sky.rain);
  if (veil < .003) return;
  const distance = g.createLinearGradient(0, 0, 0, height);
  distance.addColorStop(0, '#dde6eb');
  distance.addColorStop(.7, '#b5c5d545');
  distance.addColorStop(1, '#bdd2e170');
  g.globalAlpha = veil * .34;
  g.fillStyle = distance;
  g.fillRect(0, 0, width, height);
  const [x, y] = project(0, 0);
  const w = Math.max(760, width), h = w * .48;
  const left = fract((x * .24 + time * 13) / w) * w - w;
  const top = fract((y * .19 - time * 2) / h) * h - h;
  g.globalAlpha = veil * .45;
  for (let dy = top; dy < height; dy += h) for (let dx = left; dx < width; dx += w) {
    g.drawImage(clouds ??= cloudTexture(), dx, dy, w + .5, h + .5);
  }
}

// The sprite map has a baked light source. Preserve texture contrast when
// tinting it for moonlight and let the last sunlight fall from the west.
export function flatLighting(g: Pen, sky: Sky) {
  g.save();
  const { width, height } = view;
  const warm = sky.warmth * (1 - sky.cloud * .72);
  const dark = (1 - sky.daylight) * (1 - warm * .58);
  g.globalCompositeOperation = 'multiply';
  if (dark > .002) {
    g.globalAlpha = dark;
    g.fillStyle = '#617fb7';
    g.fillRect(0, 0, width, height);
  }
  if (warm > .002) {
    const dawn = sky.hour < 12;
    const gold = g.createLinearGradient(dawn ? width : 0, 0, dawn ? 0 : width, height);
    gold.addColorStop(0, dawn ? '#ffe1b0' : '#ffaf63');
    gold.addColorStop(1, dawn ? '#b5aeda' : '#be848e');
    g.globalAlpha = warm;
    g.fillStyle = gold;
    g.fillRect(0, 0, width, height);
  }
  if (sky.cloud > .07) {
    g.globalAlpha = (sky.cloud - .07) * (.43 + sky.daylight * .44);
    g.fillStyle = '#889fc0';
    g.fillRect(0, 0, width, height);
  }
  g.globalCompositeOperation = 'source-over';
  if (dark > .002) {
    g.globalAlpha = dark * .18;
    g.fillStyle = '#294578';
    g.fillRect(0, 0, width, height);
  }
  if (warm > .002) {
    g.globalAlpha = warm * .085;
    g.fillStyle = '#ffc479';
    g.fillRect(0, 0, width, height);
  }
  g.restore();
}

// The sprite camera is baked at an angle. Extract the small gold panes from
// each visible facade once, so warm light follows its particular windows.
const windows = new Map<string, HTMLCanvasElement>();
let readable = true;
export function glow(g: Pen, id: string, cx: number, by: number, width: number, brightness: number) {
  if (!readable || !/^(keep|cottage|monastery|cathedral|university|infirmary|granary)/.test(id)) return;
  const sprite = miniature(id, cx, by);
  if (!sprite) return;
  let lamp = windows.get(sprite.key);
  if (!lamp) {
    const n = 80;
    lamp = document.createElement('canvas');
    lamp.width = lamp.height = n;
    const p = lamp.getContext('2d', {willReadFrequently: true})!;
    const [x, y, w, h] = sprite.rect;
    p.drawImage(sprite.img, x, y, w, h, 0, 0, n, n);
    // Privacy controls may disable canvas readback. Keep the moonlit scene.
    let image: ImageData;
    try { image = p.getImageData(0, 0, n, n); }
    catch { readable = false; return; }
    const a = image.data;
    for (let i = 0; i < a.length; i += 4) {
      const u = (i / 4) % n, v = Math.floor(i / 4 / n);
      const pane = u > 13 && u < 65 && v > 31 && v < 62 && a[i + 3] > 180
        && a[i] > 151 && a[i + 1] > a[i] * .64 && a[i + 2] < a[i] * .54;
      a[i + 3] = pane ? (a[i] - 140) * 3.8 : 0;
      a[i] = 255; a[i + 1] = 163; a[i + 2] = 48;
    }
    p.putImageData(image, 0, 0);
    // Downsampling is a cheap one-off blur for older WebKit.
    p.drawImage(lamp, 0, 0, n, n, 0, 0, 10, 10);
    p.globalAlpha = .78;
    p.drawImage(lamp, 0, 0, 10, 10, 0, 0, n, n);
    p.clearRect(0, 0, 10, 10);
    windows.set(sprite.key, lamp);
  }
  g.globalAlpha = brightness;
  g.drawImage(lamp, cx - width / 2, by - width, width, width);
}

// Derive each streak from its own travel time. A gust curves the path in
// screen space without accumulating any particle state on pause or resume.
function rainfall(g: Pen, sky: Sky, time: number, sparse: boolean) {
  const { width, height } = view;
  const wind = .07 + sky.wind * .47;
  const area = Math.min(1.9e6, width * height);
  const [x, y] = project(0, 0);
  const drift = 18 * Math.sin(time * 1.37) + 7 * Math.sin(time * 2.2);
  g.strokeStyle = '#e0f2ff';
  g.lineCap = 'round';
  for (let layer = sparse ? 1 : 0; layer < (sparse ? 2 : 3); layer++) {
    const speed = 374 + layer * 193, length = 8 + layer * 7;
    const count = Math.ceil(area / (1950 * (1 + layer * .68)));
    const offset = .08 + layer * .11;
    g.globalAlpha = (.124 + layer * .079) * Math.sqrt(sky.rain) * (.74 + .26 * sky.daylight);
    g.lineWidth = .78 + layer * .18;
    g.beginPath();
    for (let i = 0; i < count; i++) {
      const k = (i + 1700 * layer) * 3 + 311;
      const q = hash(k), span = length * (.58 + q * .8);
      const fall = time * speed * (.74 + q * .52);
      const cy = fract(hash(k + 1) + (fall + y * offset) / (height + length * 2)) * (height + length * 2) - length;
      const gust = wind + Math.sin(time * 1.4 + cy * .005) * .06;
      const cx = fract(hash(k + 2) + (x * offset + fall * .23 + drift + cy * (gust - .23)) / (width + length * 2)) * (width + length * 2) - length;
      g.moveTo(cx, cy);
      g.lineTo(cx + span * gust, cy + span);
    }
    g.stroke();
  }
}

export function atmosphere(g: Pen, sky: Sky, t: number, snow = false, sparse = false) {
  const still = !!reduced && reduced.matches;
  g.save();
  haze(g, sky, still ? 0 : t);
  if (!still && !snow && sky.rain > .01) rainfall(g, sky, t, sparse);
  g.restore();
}
