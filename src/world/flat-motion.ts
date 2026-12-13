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
  g.drawImage(shade ??= gradient('#211826'), x - w * .5, y - h * .5, w, h);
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

export function cloudBanks(g: Pen, width: number, height: number, t: number) {
  for (let i = 0; i < 6; i++) {
    const size = 370 + i * 49;
    const x = (t * (7 + i) + i * 1279) % (width + size * 2) - size;
    const y = height * ((i * .618 + .32) % 1) + Math.sin(t * .04 + i) * 88;
    shadow(g, x, y, size, size * .48, .094);
    shadow(g, x + size * .24, y + size * .1, size * .69, size * .45, .073);
    shadow(g, x - size * .26, y - size * .09, size * .85, size * .47, .055);
  }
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

// A porter walks between the store and the yard, carrying a load on the
// outward trip. Footfall follows distance travelled, so it stops at each end.
export function porter(g: Pen, cx: number, by: number, width: number, t: number, cloth: string) {
  const p = (t * .104) % 1;
  const along = Math.min(1, (p % .5) * 2.48);
  const distance = width * along * along * (3 - 2 * along);
  const direction = p < .5 ? 1 : -1;
  const stride = Math.sin(distance * .86);
  const bob = Math.abs(stride) * .58;
  g.save();
  g.translate(cx + (distance - width / 2) * direction, by - Math.sin(along * Math.PI) * 3);
  g.scale(direction, 1);
  shadow(g, 1.5, 0, 12, 4.8, .52);
  g.lineCap = 'round';
  g.lineWidth = 1.3;
  g.strokeStyle = '#3a281c';
  g.beginPath();
  g.moveTo(-2.1 * stride, -bob);
  g.lineTo(0, -4 - bob);
  g.lineTo(2.1 * stride, 0);
  g.stroke();
  g.translate(0, -bob);
  g.lineWidth = 3.5;
  g.strokeStyle = '#41291a';
  g.beginPath(); g.moveTo(0, -4); g.lineTo(.45, -7); g.stroke();
  g.lineWidth = 2.65;
  g.strokeStyle = cloth; g.stroke();
  g.fillStyle = '#925e39'; g.fillRect(-.25, -10, 2.5, 2.5);
  g.fillStyle = '#efd5ac'; g.fillRect(-.9, -10.6, 3.1, 1.5);
  g.fillStyle = '#ffcd94'; g.fillRect(1.2, -9.1, 1, 1.3);
  if (p < .5) {
    g.fillStyle = '#744327'; g.fillRect(.8, -7.1, 3.9, 3.2);
    g.fillStyle = '#dfaa67'; g.fillRect(.8, -7.1, 3.9, .9);
    g.fillStyle = '#dab38a'; g.fillRect(1.4, -5.8, 1.8, 1);
  } else {
    g.lineWidth = 1.2; g.strokeStyle = '#d0ae85';
    g.beginPath(); g.moveTo(.5, -7); g.lineTo(-1.45 * stride, -4.5); g.stroke();
  }
  g.restore();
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
