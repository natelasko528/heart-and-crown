import { T } from './data';

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(x: number, y: number, s: number) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function noise(x: number, y: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function genMap(seed: number, w: number, h: number, nK: number) {
  const r = mulberry(seed * 7919 + 13);
  const ter = new Array<number>(w * h).fill(T.GRASS);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const e = noise(x / 6.5, y / 6.5, seed) * 0.7 + noise(x / 3, y / 3, seed + 5) * 0.3;
    const m = noise(x / 5.5 + 50, y / 5.5 + 50, seed + 9) * 0.75 + noise(x / 2.5, y / 2.5, seed + 11) * 0.25;
    ter[y * w + x] = e > 0.63 ? T.HILL : m > 0.6 ? T.FOREST : (m > 0.46 && e < 0.47) ? T.FERTILE : T.GRASS;
  }
  // smooth the land into broad regions: a lone tile takes on whatever surrounds it
  for (let pass = 0; pass < 2; pass++) { const src = ter.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const cnt = [0, 0, 0, 0]; let same = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const t = src[ny * w + nx]; cnt[t]++; if (t === src[y * w + x]) same++; }
      if (same <= 2) { let best = 0; for (let t = 1; t < 4; t++) if (cnt[t] > cnt[best]) best = t; ter[y * w + x] = best; } } }
  // rivers: a meandering walk across the map with a ford every few tiles
  const rivers = w >= 40 ? 2 : 1;
  for (let i = 0; i < rivers; i++) {
    const vertical = (i === 0) === (r() < 0.5);
    let p = Math.floor((vertical ? w : h) * (0.35 + r() * 0.3)), sinceFord = 2;
    const len = vertical ? h : w, lim = vertical ? w : h;
    for (let q = 0; q < len; q++) {
      const drift = r() < 0.38 ? (r() < 0.5 ? -1 : 1) : 0;
      const np = Math.max(3, Math.min(lim - 4, p + drift));
      const cells = np !== p ? [p, np] : [p];
      p = np; sinceFord++;
      const ford = sinceFord >= 5 + Math.floor(r() * 3);
      if (ford) sinceFord = 0;
      for (const c of cells) { const x = vertical ? c : q, y = vertical ? q : c; ter[y * w + x] = ford ? T.FORD : T.WATER; }
    }
  }
  // starts in the corners, each given the same guaranteed larder nearby
  const m = 5;
  const corners: [number, number][] = [[m, m], [w - 1 - m, h - 1 - m], [w - 1 - m, m], [m, h - 1 - m]];
  const rot = Math.floor(r() * 4);
  const starts: [number, number][] = [];
  if (nK === 2) starts.push(corners[rot], corners[rot ^ 1]);
  else for (let i = 0; i < nK; i++) starts.push(corners[(i + rot) % 4]);
  const set = (x: number, y: number, t: number) => { if (x >= 1 && y >= 1 && x < w - 1 && y < h - 1) ter[y * w + x] = t; };
  for (const [sx, sy] of starts) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(sx + dx, sy + dy, T.GRASS);
    const a0 = r() * Math.PI * 2;
    const stamp = (ang: number, dist: number, t: number, n: number) => {
      const cx = Math.round(sx + Math.cos(ang) * dist), cy = Math.round(sy + Math.sin(ang) * dist);
      const offs = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1]];
      for (let j = 0; j < n; j++) { const x = cx + offs[j][0], y = cy + offs[j][1]; if (Math.max(Math.abs(x - sx), Math.abs(y - sy)) >= 2) set(x, y, t); }
    };
    stamp(a0, 3.4, T.FERTILE, 6); stamp(a0 + 2.1, 3.8, T.FOREST, 7); stamp(a0 + 4.2, 3.8, T.HILL, 5); stamp(a0 + 3.1, 5.2, T.FOREST, 4);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) set(sx + dx, sy + dy, T.GRASS);
    // round 7: every start has a hill inside its first lands (the ring two tiles from the keep, which is as far as a lone keep claims): a quarry can be built from the first minute.
    // Where the stamps left none, two hill tiles are raised on the side the hill stamp leaned to
    { const ring: [number, number][] = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) { const x = sx + dx, y = sy + dy; if (x >= 1 && y >= 1 && x < w - 1 && y < h - 1 && ter[y * w + x] !== T.WATER) ring.push([x, y]); }
      if (ring.length && !ring.some(([x, y]) => ter[y * w + x] === T.HILL)) { const want = a0 + 4.2; ring.sort((p, q) => Math.abs(Math.atan2(Math.sin(Math.atan2(p[1] - sy, p[0] - sx) - want), Math.cos(Math.atan2(p[1] - sy, p[0] - sx) - want))) - Math.abs(Math.atan2(Math.sin(Math.atan2(q[1] - sy, q[0] - sx) - want), Math.cos(Math.atan2(q[1] - sy, q[0] - sx) - want))));
        for (const [x, y] of ring.slice(0, 2)) ter[y * w + x] = T.HILL; } }
  }
  // make sure every keep can be reached on foot
  const reach = () => {
    const seen = new Uint8Array(w * h); const q = [starts[0][1] * w + starts[0][0]]; seen[q[0]] = 1;
    while (q.length) { const i = q.pop()!; const x = i % w, y = (i / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const j = ny * w + nx; if (!seen[j] && ter[j] !== T.WATER) { seen[j] = 1; q.push(j); } } }
    return seen;
  };
  for (let k = 1; k < starts.length; k++) {
    if (reach()[starts[k][1] * w + starts[k][0]]) continue;
    let [x, y] = starts[k]; const [tx, ty] = starts[0];
    while (x !== tx || y !== ty) { if (x !== tx) x += Math.sign(tx - x); else y += Math.sign(ty - y); if (ter[y * w + x] === T.WATER) ter[y * w + x] = T.FORD; }
  }
  return { terrain: ter, starts };
}
