import { smoothStep, type Animal } from './company-frames';
import { poseSheet, drawPose } from './pose-atlas';
import { stamp } from './stamp';

// Drawing functions use world pixels. These layers only run on the visible map.
type Pen = CanvasRenderingContext2D;

// Reuse the same small falloff across the valley. Canvas filters and shadowBlur
// would have to rasterize every moving footprint again on every frame.
function gradient(color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fill.addColorStop(0, color + 'fa');
  fill.addColorStop(.5, color + '89');
  fill.addColorStop(1, color + '00');
  g.fillStyle = fill;
  g.fillRect(0, 0, 64, 64);
  return c;
}
let shade: HTMLCanvasElement, flame: HTMLCanvasElement;
export function shadow(g: Pen, x: number, y: number, w: number, h: number, strength: number) {
  const alpha = g.globalAlpha;
  g.globalAlpha = alpha * strength;
  const art = shade ??= gradient('#211826');
  if (!stamp(g, art, x - w * .5, y - h * .5, w, h, (p, pw, ph) => p.drawImage(art, 0, 0, pw, ph))) g.drawImage(art, x - w * .5, y - h * .5, w, h);
  g.globalAlpha = alpha;
}

export function firelight(g: Pen, x: number, y: number, size: number, t: number) {
  const intensity = .76 + .15 * Math.sin(t * 10) + .09 * Math.sin(t * 23 + 1);
  const alpha = g.globalAlpha;
  g.globalAlpha = alpha * intensity * .65;
  g.drawImage(flame ??= gradient('#ff941c'), x - size / 2, y - size * .59, size, size * .85);
  g.globalAlpha = alpha;
  return intensity;
}

// Atlas sprites are bottom-centred. Compare their silhouettes in tile space,
// using the same interpolated position as the unit art. Nearby actors share
// the strongest fade so a column of soldiers never erases the canopy.
type UnitRows = { x: number; y: number }[][];
export function coverOpacity(rows: UnitRows, x: number, y: number, size: number) {
  if (!rows.length) return 1;
  const cx = x + .5, cy = y + .98 - size * .47;
  const radius = size * .5 + .49;
  let nearest = radius * radius;
  for (let row = y - 2; row <= y + 1; row++) {
    const units = rows[row];
    if (!units) continue;
    for (const u of units) {
      const dx = u.x - cx, dy = u.y - .23 - cy;
      nearest = Math.min(nearest, dx * dx + dy * dy);
    }
  }
  if (nearest >= radius * radius) return 1;
  const t = Math.max(0, Math.sqrt(nearest) / radius * 2 - 1);
  return .25 + .75 * t * t * (3 - 2 * t);
}

// A shared wind field makes a gust travel from one tree to the next.
export function wind(x: number, y: number, t: number) {
  const phase = t * 1.24 - .58 * x + .27 * y;
  const gust = Math.sin(phase * .41 + y * .2);
  return (.58 + .32 * gust) * Math.sin(phase) + .17 * Math.sin(phase * 2.3 + x);
}

// Each bank is three overlapping puffs, composed once. Alphas are painted five times too strong and drawn at a
// fifth, so the faint edges keep their steps.
const bankArt: { c: HTMLCanvasElement; x: number; y: number; w: number; h: number }[] = [];
function bankShape(size: number) {
  const puffs = [[0, 0, size, size * .48, .094], [size * .24, size * .1, size * .69, size * .45, .073], [-size * .26, -size * .09, size * .85, size * .47, .055]];
  const x = Math.min(...puffs.map(p => p[0] - p[2] / 2)), y = Math.min(...puffs.map(p => p[1] - p[3] / 2));
  const w = Math.max(...puffs.map(p => p[0] + p[2] / 2)) - x, h = Math.max(...puffs.map(p => p[1] + p[3] / 2)) - y;
  const c = document.createElement('canvas'), k = 256 / w; c.width = 256; c.height = Math.round(h * k);
  const g = c.getContext('2d')!;
  for (const [px, py, pw, ph, a] of puffs) { g.globalAlpha = a * 5; g.drawImage(shade ??= gradient('#211826'), (px - pw / 2 - x) * k, (py - ph / 2 - y) * k, pw * k, ph * k); }
  return { c, x, y, w, h };
}
export function cloudBanks(g: Pen, width: number, height: number, t: number) {
  // Very soft and very large: nearest sampling looks the same and costs a fifth.
  const alpha = g.globalAlpha, smooth = g.imageSmoothingEnabled; g.globalAlpha = alpha / 5; g.imageSmoothingEnabled = false;
  for (let i = 0; i < 6; i++) {
    const size = 370 + i * 49;
    const x = (t * (7 + i) + i * 1279) % (width + size * 2) - size;
    const y = height * ((i * .618 + .32) % 1) + Math.sin(t * .04 + i) * 88;
    const b = bankArt[i] ??= bankShape(size);
    g.drawImage(b.c, x + b.x, y + b.y, b.w, b.h);
  }
  g.globalAlpha = alpha; g.imageSmoothingEnabled = smooth;
}

// Surface highlights travel down the current. The two arcs round a duck or
// hull spread at different rates, with the waterline fixed to the sprite.
export function glints(g: Pen, x: number, y: number, t: number, seed: number) {
  const p = (t * .53 + seed * 8) % 1;
  const glint = 4 * p * (1 - p);
  const cx = x + 33 * (seed - .5) + p * 8 - 4;
  const cy = y + 14 * Math.sin(32 * seed) - p * 3;
  g.strokeStyle = '#eeffff';
  g.lineWidth = .91;
  g.globalAlpha = glint * (.26 + .12 * Math.sin(t * 7.2 + seed));
  g.beginPath();
  g.moveTo(cx - 9 * glint, cy);
  g.quadraticCurveTo(cx, cy - glint * 2, cx + 7 * glint, cy);
  g.moveTo(cx - 7 * glint, cy + 3);
  g.lineTo(cx, cy + 3.5);
  g.stroke();
  g.globalAlpha = 1;
}
export function wake(g: Pen, x: number, y: number, width: number, t: number) {
  g.lineWidth = .95;
  g.strokeStyle = '#d9f4ee';
  for (let i = 0; i < 2; i++) {
    const p = (t * .46 + i * .5) % 1;
    g.globalAlpha = .36 * (1 - p);
    const r = width * (.22 + p * .39);
    g.beginPath();
    g.ellipse(x - p * 4, y, r, r * .33, -.06, .2, 2.97);
    g.stroke();
  }
  g.globalAlpha = 1;
}

// Preserve position, direction, stride and cargo while the village page
// loads or retries. The same frame index drives both versions of the porter.
export function drawPorterPose(g: Pen, sheet: HTMLImageElement|undefined, frame: number) {
  if(sheet){drawPose(g,sheet,'porter',frame,0,0);return}
  const loaded=frame>=16 && frame<32 || frame>=40 && frame<48;
  const stride=frame<32?Math.sin(frame*Math.PI/8):0;
  const bend=frame>=32 && frame<48?(frame%8)/7:0;
  const hip=-6+1.9*bend, shoulder=hip-4.5+1.1*bend;
  const lean=.7+2*bend;
  g.lineCap='round';g.lineWidth=1.9;g.strokeStyle='#402d22';
  for(const side of [-1,1]){
    const foot=side*(.74+2.65*stride);
    g.beginPath();g.moveTo(0,hip);g.lineTo(foot*.46+bend,-3.1);g.lineTo(foot,-.6);g.stroke();
  }
  g.lineWidth=4.6;g.strokeStyle='#64523c';
  g.beginPath();g.moveTo(0,hip);g.lineTo(lean,shoulder);g.stroke();
  g.fillStyle='#bc8a5c';g.fillRect(lean-1.25,shoulder-3.4,3,3);
  g.fillStyle='#483522';g.fillRect(lean-1.75,shoulder-3.8,3.6,1.5);
  if(loaded){
    g.fillStyle='#764327';g.fillRect(1.6,shoulder,5.2,4.8);
    g.fillStyle='#c49057';g.fillRect(1.6,shoulder,5.2,1);
  }
  g.lineWidth=1.6;g.strokeStyle='#946845';
  g.beginPath();g.moveTo(lean-1,shoulder);g.lineTo(-.6,hip-1);
  g.lineTo(loaded?3.6:-1.7*stride,hip+.3);g.stroke();
}

// Stop, set the load down, turn through the camera-facing pose, and return
// empty-handed. The porter covers less ground per second on the loaded trip.
export function porter(g: Pen, cx: number, by: number, width: number, t: number) {
  const sheet=poseSheet('village-motion');
  const p=t*.104%1, returning=p>=.56;
  const progress=returning ? (p-.59)/.31 : (p-.08)/.38;
  const along=smoothStep(progress), distance=width*along;
  const direction=1-2*smoothStep((p-.54)/.05)+2*smoothStep((p-.9)/.05);
  const bend=1-smoothStep(p/.08)+smoothStep((p-.46)/.062)-smoothStep((p-.522)/.022)+smoothStep((p-.95)/.05);
  const x=cx+(distance-width/2)*(returning?-1:1);
  const y=by-Math.sin(along*Math.PI)*3;
  const frame=progress>0 && progress<1 ? (returning?0:16)+(Math.round(distance*16/11)&15)
    : Math.abs(direction)<1 ? 48+Math.round(7*(1-Math.abs(direction)))
    : (p<.522?40:32)+Math.round(7*bend);
  shadow(g,x+1.5,y,15,5,.52);
  g.save();g.translate(x,y);g.scale(direction<0?-1:1,1);
  drawPorterPose(g,sheet,frame);
  g.restore();
}

// Keep feet planted while grazing. The youngsters move their heads at a
// different pace. Swimming families leave a wake behind the last duckling.
export function wildlifeGroup(g:Pen,key:Animal,x:number,y:number,seed:number,t:number,moonlight:number){
  const sheet=poseSheet('village-motion');
  if(!sheet)return false;
  const swimming=key==='duck', phase=t*.37+seed*6;
  const side=swimming ? 1 : seed<.5?-1:1;
  g.save();g.translate(x,y);g.scale(side,1);
  const stamp=(kind:Animal,dx:number,dy:number,k:number,age:number)=>{
    const pace=swimming?.98:kind==='hare'?1.28:.81;
    const frame=Math.floor((age*pace+seed*35)*8/Math.PI)&15;
    if(!swimming)shadow(g,dx+2,dy,29*k,11*k,.47);
    drawPose(g,sheet,kind,frame,dx,dy,k);
    if(moonlight>.01){
      g.save();g.globalCompositeOperation='lighter';g.globalAlpha*=moonlight*.64;
      drawPose(g,sheet,kind,frame,dx,dy,k);
      g.restore();
    }
  };
  if(swimming){
    const count=1+Math.floor(seed*3);
    for(let j=count;j>=0;j--){
      // Each duckling reaches the bend a moment later than its leader.
      const angle=phase-j*.66;
      g.save();
      g.translate((Math.sin(angle)-Math.sin(phase))*10,(Math.cos(angle)-Math.cos(phase))*3+j*1.35);
      g.scale(Math.cos(angle)<0?-1:1,1);
      stamp(key,0,0,j===0?1:.39+.03*j,t-j*1.3);
      g.restore();
    }
  }else{
    stamp(key,0,0,1,t);
    stamp(key,-14,6,.52+seed*.19,t+2.4);
    if(seed>.63)stamp('hare',14,8,.79,t+4.2);
  }
  g.restore();
  return true;
}

// A timber hoist lifts masonry to the level being built. The empty sling
// drops more quickly than the loaded sling rises.
export function hoist(g: Pen, cx: number, by: number, height: number, time: number) {
  const p = time % 3.4 / 3.4;
  const f = Math.min(1, p < .7 ? p / .61 : (1 - p) / .3);
  const rise = f * f * (3 - f * 2);
  const rope = -height + 1, load = -4 - (height - 14) * rise;
  g.save(); g.translate(cx, by);
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(0, rope); g.lineTo(15, rope);
  g.moveTo(0, rope + 11); g.lineTo(10, rope + 1);
  g.strokeStyle = '#523019'; g.lineWidth = 3.2; g.stroke();
  g.strokeStyle = '#c6955d'; g.lineWidth = 1.25; g.stroke();
  g.strokeStyle = '#593c25'; g.lineWidth = .9;
  g.beginPath(); g.moveTo(13, rope); g.lineTo(13, load - 5);
  g.lineTo(9, load); g.lineTo(17, load); g.lineTo(13, load - 5); g.stroke();
  if (p < .69) {
    g.fillStyle = '#695642'; g.fillRect(9.3, load - 3, 7.4, 3.2);
    g.fillStyle = '#ded3b5'; g.fillRect(9.3, load - 3, 7.4, 1.4);
  }
  g.restore();
}
