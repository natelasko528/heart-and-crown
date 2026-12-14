import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { hash, type Sky } from './sky';
import { project, view } from './world/view';
import { miniature } from './world/sprites';

type Pen = CanvasRenderingContext2D;
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)');
const fract = (n: number) => n - Math.floor(n);
const clamp = (n: number) => Math.max(0, Math.min(1, n));

// Two cloud silhouettes shared by both renderers. Build once at low resolution
// and light the ragged upper edge from the local slope of the density field.
function cloudTexture(variant: number) {
  const w = 320, h = 152;
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    return canvas;
  };
  const clouds = make(), shadow = make();
  const a = clouds.getContext('2d')!, b = shadow.getContext('2d')!;
  const light = a.createImageData(w, h), shade = b.createImageData(w, h);
  let seed = 841 * variant + 67;
  const noise = new SimplexNoise({random: () => hash(seed++)});
  const density = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w - .5, v = y / h - .5;
    let r = 1 - (4.4 * u * u + 4.6 * v * v);
    for (let f = 3; f <= 96; f *= 2) {
      r += noise.noise(u * f + 32, v * f * .78 + 59) * .53 * Math.pow(3 / f, .78);
    }
    const edge = clamp(10 * Math.min(.5 - Math.abs(u), .5 - Math.abs(v)));
    density[y * w + x] = clamp(r - .14) * edge;
  }
  for (let i = 0; i < density.length; i++) {
    const value = density[i];
    if (!value) continue;
    const slope = value - (density[i - 2 * w - 2] || 0);
    const tone = 138 + 72 * value + 198 * slope;
    light.data.set([tone - 10, tone + 3, tone + 18, 255 * Math.sqrt(value)], i * 4);
    shade.data.set([18, 32, 56, 255 * value], i * 4);
  }
  a.putImageData(light, 0, 0); b.putImageData(shade, 0, 0);
  return { clouds, shadow };
}
const banks: ReturnType<typeof cloudTexture>[] = [];
function haze(g: Pen, sky: Sky, time: number, sparse: boolean) {
  const { width, height } = view;
  const veil = sky.mist * (.25 + .75 * sky.daylight) * (1 - .66 * sky.rain);
  if (veil > .003) {
    const distance = g.createLinearGradient(0, 0, 0, height);
    distance.addColorStop(0, '#dde6eb');
    distance.addColorStop(.7, '#b5c5d545');
    distance.addColorStop(1, '#bdd2e170');
    g.globalAlpha = veil * .36;
    g.fillStyle = distance;
    g.fillRect(0, 0, width, height);
  }
  const coverage = Math.max(veil, sky.cloud);
  if (coverage < .08) return;
  const [x, y] = project(0, 0);
  const span = Math.max(width, Math.min(860, 1.15 * height));
  // Different depths pass at different rates. Fade each bank entirely off
  // screen before giving it a new latitude, size and shape on the next pass.
  for (let i = 0; i < (sparse ? 3 : 5); i++) {
    const k = sky.seed + i * 914;
    const phase = (time * (14 + 4.8 * i) + x * (.12 + i * .032)) / (width + 1.3 * span) + hash(k);
    const pass = Math.floor(phase), rand = hash(k + pass * 379 + 65);
    const variant = (i + pass) & 1;
    const layer = banks[variant] ??= cloudTexture(variant);
    const w = span * (.61 + .46 * rand), h = w * (.35 + .14 * hash(k + 27));
    const left = fract(phase) * (width + 1.3 * span) - .65 * span - w / 2;
    const drift = Math.sin(time * .1 + i * 18.3) * height * .05;
    const top = ((i + .5) / 5 + (rand - .5) * .42) * height - h / 2 + drift + y * .006;
    g.globalAlpha = coverage * (.11 + .21 * sky.daylight);
    g.drawImage(layer.shadow, left + w * .045, top + h * .26, w, h);
    g.globalAlpha = (.122 * sky.cloud + .28 * veil + (reduced && reduced.matches ? 0 : .22 * sky.flash)) * (.44 + .56 * sky.daylight);
    g.drawImage(layer.clouds, left, top, w, h);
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

// Each fall has its own seed and its own end point. Squalls travel across
// the camera, leaving gaps and spray where individual drops meet the ground.
function rainfall(g: Pen, sky: Sky, time: number, sparse: boolean) {
  const { width, height } = view;
  const [x, y] = project(0, 0);
  const area = Math.min(1.8e6, width * height), gust = sky.wind * (.34 + .49 * sky.direction);
  g.strokeStyle = '#e1f1ff';
  g.lineCap = 'round';
  for (let layer = 0; layer < (sparse ? 2 : 3); layer++) {
    const speed = 435 + layer * 198, length = 7 + layer * 6;
    const count = Math.ceil(area / ((sparse ? 3100 : 1960) * (1 + layer * .94)));
    const parallax = .08 + layer * .105;
    const alpha = (.105 + layer * .054) * (.68 + .32 * sky.daylight);
    g.globalAlpha = alpha * (.58 + sky.rain * .72);
    g.lineWidth = .71 + layer * .21;
    g.beginPath();
    for (let i = 0; i < count; i++) {
      const k = (i + 1700 * layer) * 11 + sky.seed;
      const rate = .75 + .61 * hash(k);
      const fall = hash(k + 1) + (time * speed * rate + y * parallax) / (height + 2 * length);
      const key = k + Math.imul(Math.floor(fall), 31417);
      const t = fract(fall), cy = t * (height + 2 * length) - length;
      const slant = gust + .095 * Math.sin(time * 1.67 + cy * .005) + .09 * (hash(key + 2) - .5);
      const cx = fract(hash(key + 3) + (x * parallax + cy * slant) / (width + 2 * length)) * (width + 2 * length) - length;
      const band = .68 + .24 * Math.sin(cx * .011 - time * 2.1 + cy * .003) + .08 * Math.cos(.025 * cx + time * 1.2);
      if (hash(key + 4) > band * (sky.rain * 1.14 + .25)) continue;
      const end = .2 + hash(key + 5) * 1.41, remaining = end - t;
      if (remaining <= 0) {
        if (!sparse && remaining > -.048 && layer < 2) {
          const dy = remaining * (height + 2 * length), r = 1 - 60 * remaining;
          const px = cx + dy * slant, py = cy + dy;
          g.moveTo(px - r, py); g.quadraticCurveTo(px, py + r * .87, px + r, py);
        }
        continue;
      }
      const span = length * rate * (.52 + hash(key + 6) * .87);
      g.moveTo(cx, cy);
      g.lineTo(cx + span * slant, cy + span);
    }
    g.stroke();
  }
}

// One softly decaying stroke with fine tributaries. Keep the light local to
// the landscape. Labels and controls are painted after the weather layer.
function lightning(g: Pen, sky: Sky) {
  const strike = sky.strike;
  if (!strike || strike.age > .84) return;
  const {width, height} = view;
  const x = strike.x * width, y = strike.y * height;
  const scale = Math.min(1.55, Math.max(.8, height / 760));
  const light = sky.flash;
  const glow = (px: number, py: number, r: number, alpha: number) => {
    const halo = g.createRadialGradient(px, py, 0, px, py, r);
    halo.addColorStop(0, '#f4faff'); halo.addColorStop(.23, '#b5ccff99'); halo.addColorStop(1, '#8194ef00');
    g.globalAlpha = alpha; g.fillStyle = halo;
    g.fillRect(px - r, py - r, r * 2, r * 2);
  };
  glow(x, y * .56, height * .79, light * .53);
  glow(x, y, height * .14, light * .88);
  if (strike.age > .5) return;
  const trunk = new Path2D(), forks = new Path2D();
  let k = Math.imul(strike.id, 613);
  const rand = () => hash(k++);
  function bolt(path: Path2D, x0: number, y0: number, x1: number, y1: number, depth: number, main: boolean) {
    if (!depth) { path.lineTo(x1, y1); return; }
    const span = Math.hypot(x1 - x0, y1 - y0);
    const mx = (x0 + x1) / 2 + (rand() - .5) * span * .43;
    const my = (y0 + y1) / 2 + (rand() - .5) * span * .25;
    bolt(path, x0, y0, mx, my, depth - 1, main);
    if (main && depth >= 3 && depth <= 5 && rand() > .47) {
      const side = (rand() > .5 ? -1 : 1) * span;
      forks.moveTo(mx, my);
      bolt(forks, mx, my, mx + side * (.4 + rand()), my + span * (.18 + .88 * rand()), 4, false);
    }
    bolt(path, mx, my, x1, y1, depth - 1, main);
  }
  const start = x + (.5 - rand()) * height * .45;
  trunk.moveTo(start, -1);
  bolt(trunk, start, -1, x, y, 6, true);
  const stroke = (path: Path2D, color: string, size: number, alpha: number) => {
    g.globalAlpha = Math.min(1, alpha); g.strokeStyle = color; g.lineWidth = size * scale; g.stroke(path);
  };
  g.lineCap = g.lineJoin = 'round';
  stroke(trunk,'#7c96ff', 12, light * .13);
  stroke(trunk,'#a4bcff', 5.5, light * .47);
  stroke(forks,'#d8e9ff', .92, light * .9);
  stroke(trunk,'#f9fdff', 1.57, light * 1.68);
}
export function atmosphere(g: Pen, sky: Sky, t: number, snow = false, sparse = false) {
  const still = !!reduced && reduced.matches;
  g.save();
  haze(g, sky, still ? 0 : t, sparse);
  if (!still && !snow && sky.rain > .01) rainfall(g, sky, t, sparse);
  if (!still && !snow) lightning(g, sky);
  if (!still && snow && view.world) {
    // The flat renderer has its own world-space snowfall.
    const {width, height} = view;
    g.fillStyle = '#e3efff'; g.globalAlpha = .21; g.fillRect(0,0,width,height);
    g.globalAlpha = .83;
    for(let i=0;i<Math.min(226,width*height/3800);i++) {
      const x=fract(hash(i+3)+(Math.sin(i+.74*t)*21+t*8)/width)*width;
      const y=fract(hash(i+81)+t*(18+22*hash(i))/height)*height;
      g.beginPath(); g.arc(x,y,.6+1.2*hash(7*i),0,Math.PI*2); g.fill();
    }
  }
  g.restore();
}
