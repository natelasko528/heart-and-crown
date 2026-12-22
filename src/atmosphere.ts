import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { app } from './app';
import { hash, type Sky } from './sky';
import { active, project, view } from './world/view';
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
// A backlit curtain below the storm clouds. Long vertical filaments break
// up into spray close to the ground. Crossfade both ends of the texture so
// even a wide valley can use the same small, repeating strip.
const stripWidth = 384, stripHeight = 96;
function rainCurtain(pen: Pen) {
  const strip = document.createElement('canvas');
  strip.width = stripWidth; strip.height = stripHeight;
  const g = strip.getContext('2d')!;
  const pixels = g.createImageData(strip.width, strip.height);
  let seed = 6301;
  const noise = new SimplexNoise({random: () => hash(seed++)});
  for (let y = 0; y < strip.height; y++) for (let x = 0; x < strip.width; x++) {
    const u = x / strip.width, v = y / strip.height;
    const sample = (scale: number, depth: number) =>
      (1 - u) * noise.noise(u * scale, v * depth) + u * noise.noise((u - 1) * scale, v * depth);
    const bank = .51 + .46 * sample(4, 1.2) + .24 * sample(11, 3.1);
    const shafts = clamp(bank + .2 * sample(46, 1.4) + .1 * sample(120, 2.8));
    const spray = clamp(bank + .31 * sample(14, 12));
    const opacity = .18 + (.67 * shafts + .15 * spray) * (1 - .61 * v);
    pixels.data.set([74 + 66 * shafts, 106 + 70 * shafts, 161 + 58 * shafts, 255 * opacity], (y * strip.width + x) * 4);
  }
  g.putImageData(pixels, 0, 0);
  return pen.createPattern(strip, 'repeat-x');
}
let curtain: CanvasPattern | null;
function squall(g: Pen, sky: Sky, time: number, slant: number) {
  const {width, height} = view;
  curtain ??= rainCurtain(g);
  if (!curtain) return;
  const span = Math.min(1330, Math.max(650, width * .88));
  const [x] = project(0, 0);
  const drift = time * 86 + 39 * Math.sin(.72 * time) + x * .13;
  const shift = span * fract(hash(sky.seed) + drift / span);
  const tilt = Math.max(.3, slant * .8), overhang = tilt * height;
  g.save();
  g.globalAlpha = sky.storm * (.21 + sky.daylight * .065) * (app.settings.clarity ? .62 : 1);
  g.fillStyle = curtain;
  g.transform(1, 0, tilt, 1, shift - overhang / 2, 0);
  g.scale(span / stripWidth, height / stripHeight);
  g.fillRect((-shift - overhang / 2) * stripWidth / span, 0, (width + overhang) * stripWidth / span, stripHeight);
  g.restore();
}

const banks: ReturnType<typeof cloudTexture>[] = [];
function haze(g: Pen, sky: Sky, time: number, sparse: boolean) {
  const { width, height } = view;
  // The flat map already has cloud shadows and a cool, overcast tint.
  // Let the storm curtain carry the colour without veiling the sprites twice.
  // Mist belongs on the horizon. The shared camera can put a whole army
  // under two banks, so cap each contribution before layering the clouds.
  const opacity = (active() ? 1 : 1 - .36 * sky.storm) * (1 - .48 * sky.mist);
  const veil = sky.mist * (.25 + .75 * sky.daylight) * (1 - .66 * sky.rain);
  if (veil > .003) {
    const distance = g.createLinearGradient(0, 0, 0, height);
    distance.addColorStop(0, '#dde6eb');
    distance.addColorStop(.26, '#cad9e271');
    distance.addColorStop(.54, '#aec8db1c');
    distance.addColorStop(1, '#bdd2e170');
    g.globalAlpha = opacity * veil * .31;
    g.fillStyle = distance;
    g.fillRect(0, 0, width, height);
  }
  const coverage = Math.max(veil, sky.cloud);
  if (coverage < .08) return;
  const [x, y] = project(0, 0);
  const span = Math.max(width, Math.min(860, 1.15 * height));
  // Different depths pass at different rates. Fade each bank entirely off
  // screen before giving it a new latitude, size and shape on the next pass.
  for (let i = 0; i < (sparse ? 2 : 3); i++) {
    const k = sky.seed + i * 914;
    // Bounded offsets let a passing gust push cloud banks ahead without
    // discontinuities as the automatic weather changes after a long game.
    const surge = sky.storm * (29 + 7 * i) * Math.sin(.39 * time + i * .6);
    const phase = (time * (14 + 4.8 * i) + surge + x * (.12 + i * .032)) / (width + 1.3 * span) + hash(k);
    const pass = Math.floor(phase), rand = hash(k + pass * 379 + 65);
    const variant = (i + pass) & 1;
    const w = span * (.61 + .46 * rand), h = w * (.35 + .14 * hash(k + 27));
    const left = fract(phase) * (width + 1.3 * span) - .65 * span - w / 2;
    const drift = Math.sin(time * .1 + i * 18.3) * height * .05;
    const top = ((i + .5) / (sparse ? 2 : 3) + (rand - .5) * .42) * height - h / 2 + drift + y * .006;
    if(left+w*1.045<0||left>width||top+h*1.26<0||top>height)continue;
    const layer = banks[variant] ??= cloudTexture(variant);
    const distance = clamp(Math.abs((top+h*.5)/height-.51)*2);
    const bankOpacity = opacity * (1 - .36*sky.mist*(1-distance));
    g.globalAlpha = bankOpacity * coverage * (.05 + .09 * sky.daylight + .09 * sky.storm);
    g.drawImage(layer.shadow, left + w * .045, top + h * .26, w, h);
    g.globalAlpha = (bankOpacity * (.05 * sky.cloud + .15 * veil) + (reduced && reduced.matches ? 0 : .22 * sky.flash)) * (.44 + .56 * sky.daylight);
    g.drawImage(layer.clouds, left, top, w, h);
  }
}

// The sprite map has a baked light source. Preserve texture contrast when
// tinting it for moonlight and let the last sunlight fall from the west.
export function flatLighting(g: Pen, sky: Sky) {
  g.save();
  const { width, height } = view;
  const warm = sky.warmth * (1 - sky.cloud * .72);
  const dark = (1 - sky.daylight) * (1 - warm * .58) * (app.settings.clarity ? .64 : 1);
  g.globalCompositeOperation = 'multiply';
  if (dark > .002) {
    g.globalAlpha = dark * .74;
    g.fillStyle = '#779fd3';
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
    g.globalAlpha = (sky.cloud - .07) * (.2 + sky.daylight * .2) * (app.settings.clarity ? .65 : 1);
    g.fillStyle = '#93a9cc';
    g.fillRect(0, 0, width, height);
  }
  g.globalCompositeOperation = 'source-over';
  if (dark > .002) {
    g.globalAlpha = dark * .125;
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

// The sprite camera is baked at an angle. Cache its lit panes and the keep's
// moonlit ridgeline together so the night pass still costs one blit per house.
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
    const a = image.data, keep = id.startsWith('keep');
    const glow = p.createImageData(n, n);
    for (let i = 0; i < a.length; i += 4) {
      const u = (i / 4) % n, v = Math.floor(i / 4 / n);
      const pane = u > 13 && u < 65 && v > 31 && v < 62 && a[i + 3] > 180
        && a[i] > 151 && a[i + 1] > a[i] * .64 && a[i + 2] < a[i] * .54;
      if (pane) glow.data.set([255, 168, 61, (a[i] - 139) * 6], i);
    }
    p.putImageData(glow, 0, 0);
    // Downsampling is a cheap one-off blur for older WebKit.
    p.drawImage(lamp, 0, 0, n, n, 0, 0, 10, 10);
    p.globalAlpha = .78;
    p.drawImage(lamp, 0, 0, 10, 10, 0, 0, n, n);
    p.clearRect(0, 0, 10, 10);
    if (keep) {
      // Retain the pigment of the elevated banners. The slope of the
      // silhouette supplies a narrow silver edge along the roof and staff.
      for (let i = a.length - 4; i >= 0; i -= 4) {
        const v = Math.floor(i / 4 / n);
        const rim = clamp((a[i + 3] - (a[i + 3 - 4 * n] || 0)) / 255);
        const cloth = v < 18 && a[i + 2] > a[i] * 1.4;
        const shine = v < 18 ? (cloth ? 1.86 : .88) : .43 * clamp((68 - v) / 32);
        a[i] = .86 * shine * a[i] + rim * 37;
        a[i + 1] = shine * a[i + 1] + rim * 62;
        a[i + 2] = shine * a[i + 2] + rim * 89;
      }
      const outline = document.createElement('canvas');
      outline.width = outline.height = n;
      outline.getContext('2d')!.putImageData(image, 0, 0);
      p.globalCompositeOperation = 'lighter';
      p.globalAlpha = 1;
      p.drawImage(outline, 0, 0);
    }
    windows.set(sprite.key, lamp);
  }
  g.globalAlpha = brightness;
  g.drawImage(lamp, cx - width / 2, by - width, width, width);
}

// Each fall has its own seed and its own end point. Squalls travel across
// the camera, leaving gaps and spray where individual drops meet the ground.
function rainfall(g: Pen, sky: Sky, time: number, sparse: boolean, gust: number, still: boolean) {
  const { width, height } = view;
  const [x, y] = project(0, 0);
  const area = Math.min(app.settings.clarity ? 7.2e5 : 1.8e6, width * height);
  const density = sparse ? (1 + .76 * sky.storm) / 2600 : (1 + .35 * sky.storm) / 1960;
  // On narrow 3D views keep the nearer, more legible streaks against
  // detailed terrain. The gale already stretches and brightens the drops.
  const foreground = sparse && !still && active() ? 1 - sky.storm : 0;
  g.strokeStyle = '#e1f1ff';
  g.lineCap = 'round';
  for (let layer = 0; layer < (sparse ? 2 : 3); layer++) {
    // Keep the fall distance independent of the changing streak length.
    // A late storm should never rescale hours of elapsed drop travel.
    const speed = 435 + layer * 198, margin = 16 + layer * 12;
    const depth = layer + foreground;
    const length = (8 + depth * 6) * (1 + sky.storm * .42);
    const count = Math.ceil(area * density * (still ? .86 - .21 * sky.storm : 1) / (1 + layer * .94));
    const parallax = .08 + layer * .105;
    const alpha = (.128 + depth * .054 + .064 * foreground + .038 * sky.storm) * (.86 + .14 * sky.daylight);
    g.globalAlpha = alpha * (.58 + sky.rain * .72) * (still ? 1.46 : 1);
    g.lineWidth = .71 + depth * .21;
    g.beginPath();
    for (let i = 0; i < count; i++) {
      const k = (i + 1700 * layer) * 11 + sky.seed;
      const rate = .75 + .61 * hash(k);
      const fall = hash(k + 1) + (time * speed * rate + y * parallax) / (height + 2 * margin);
      const key = k + Math.imul(Math.floor(fall), 31417);
      const t = fract(fall), cy = t * (height + 2 * margin) - margin;
      const slant = gust + .095 * Math.sin(time * 1.67 + cy * .005) + .09 * (hash(key + 2) - .5);
      const cx = fract(hash(key + 3) + (x * parallax + cy * slant) / (width + 2 * margin)) * (width + 2 * margin) - margin;
      const band = .68 + .24 * Math.sin(cx * .011 - time * 2.1 + cy * .003) + .08 * Math.cos(.025 * cx + time * 1.2);
      if (hash(key + 4) > band * (sky.rain * 1.14 + .25)) continue;
      const end = .2 + hash(key + 5) * 1.41, remaining = end - t;
      if (remaining <= 0) {
        if ((!sparse || sky.storm > .5) && remaining > -.048 && layer < 2) {
          const dy = remaining * (height + 2 * margin), r = 1 - 60 * remaining;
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

function rainSlant(sky: Sky) {
  const breeze = sky.wind * (.34 + .49 * sky.direction);
  const gale = .42 + .44 * sky.wind + .2 * sky.direction;
  return breeze + (gale - breeze) * sky.storm;
}

// One softly decaying stroke with fine tributaries. Keep the light local to
// the landscape. Labels and controls are painted after the weather layer.
function lightning(g: Pen, sky: Sky) {
  const strike = sky.strike;
  if (!strike || strike.age > .84) return;
  const {width, height} = view;
  const x = strike.x * width, y = strike.y * height;
  const scale = Math.min(1.55, Math.max(.8, height / 760));
  const light = sky.flash * (app.settings.clarity ? .46 : 1);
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
// Wind carries three depths of flakes at different speeds. Use smooth
// displacement, never time multiplied by a changing wind sample. Wrapping
// outside the viewport keeps a gust from teleporting flakes across the field.
function flurries(g:Pen,sky:Sky,t:number,still:boolean,sparse:boolean){
  const {width,height}=view;
  const w=width+48,h=height+48;
  const front=sky.snow;
  const gust=still?0:sky.wind*sky.direction;
  const total=Math.min(sparse?200:530,Math.max(80,width*height/(sparse?1950:2250)));
  g.fillStyle='#f1f7ff';
  for(let layer=0;layer<3;layer++){
    const n=Math.ceil(total*[.57,.32,.11][layer]);
    const size=[.68,1.13,1.87][layer],drop=23+layer*24;
    const drift=13+layer*13,tilt=-(.32+.51*gust);
    g.beginPath();
    for(let i=0;i<n;i++){
      const key=sky.seed+layer*9877+i*23;
      const r=hash(key+1),u=hash(key+2),wave=hash(key+3);
      const dx=t*drift*(.6+.53*r)+Math.sin(t*(.4+wave*.4)+u*14)*drift*.84+gust*drift*(.46+r*.67);
      const dy=t*drop*(.71+.56*u)+Math.sin(.82*t+r*21)*6;
      const x=w*fract(hash(key+4)+dx/w)-24,y=h*fract(hash(key)+dy/h)-24;
      const radius=size*(.68+.66*wave);
      g.moveTo(x+radius,y);
      g.ellipse(x,y,radius*.84,radius*(1.07+gust*.28),tilt,0,2*Math.PI);
    }
    g.globalAlpha=front*(.36+.2*layer)*(.76+.24*sky.daylight);
    g.fill();
  }
}

export function atmosphere(g: Pen, sky: Sky, t: number, snow = false, sparse = false) {
  const still = !!reduced && reduced.matches;
  // Preserve each weather cue while capping foreground particles on wide
  // screens. The local option never changes snow cover or troop speed.
  const clarity=app.settings.clarity;
  sparse ||= clarity;
  // Freeze the drops and the gusts, including their opacity. A few crisp
  // streaks show rain even when lightning, movement and sound are all off.
  if (still) { t = 0; sky = {...sky, rain:sky.precipitation}; }
  g.save();
  // A local presentation choice. Rain, snow and lightning remain legible,
  // while the overlay needs no extra cloud textures or full-screen passes.
  if(!clarity)haze(g, sky, t, sparse);
  if (!snow && sky.rain > .01) {
    const slant = still ? .8 : rainSlant(sky);
    if (sky.storm > .001) squall(g, sky, t, slant);
    rainfall(g, sky, t, still || sparse, slant, still);
  }
  if (!still && !snow) lightning(g, sky);
  if(sky.snow>.005)flurries(g,sky,t,still,sparse);
  g.restore();
}
