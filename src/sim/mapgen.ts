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
  const inlets = tributaries(ter, w, h, starts, seed);
  for (const [x, y] of starts) ensureTimber(ter, w, x, y, seed);

  // Connect every keep on foot. If a river cuts a realm off, trace a short
  // crossing that leaves the one water tile in each opening claim navigable.
  const home = starts[0][1] * w + starts[0][0];
  const reach = (addFords: boolean) => {
    const prev = new Int32Array(ter.length).fill(-1);
    prev[home] = home;
    const queue = [home];
    for (const i of queue) for (const j of neighbors(i, w, ter.length)) {
      if (prev[j] !== -1 || (ter[j] === T.WATER && (!addFords || inlets.has(j)))) continue;
      prev[j] = i; queue.push(j);
    }
    return prev;
  };
  const linked = reach(false);
  let crossings: Int32Array | undefined;
  for (const [x, y] of starts) {
    const i = y * w + x;
    if (linked[i] !== -1) continue;
    crossings ??= reach(true);
    for (let j = i; j !== home && j !== -1; j = crossings[j]) if (ter[j] === T.WATER) ter[j] = T.FORD;
  }
  return { terrain: ter, starts };
}

function neighbors(i: number, w: number, n: number) {
  const x = i % w, cells: number[] = [];
  if (i + w < n) cells.push(i + w);
  if (i >= w) cells.push(i - w);
  if (x) cells.push(i - 1);
  if (x < w - 1) cells.push(i + 1);
  return cells;
}

// A grove beyond a claim can lose its only accessible clearing to a river.
// In that case extend the nearest trees onto the second ring. Every such
// square borders unoccupied grass on the inner ring, ready for a lumber camp.
function ensureTimber(land: number[], w: number, sx: number, sy: number, seed: number) {
  let grove = -1, best = -1;
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
    if (!dx && !dy) continue;
    const x = sx + dx, y = sy + dy, i = y * w + x;
    if (land[i] !== T.GRASS && land[i] !== T.FERTILE) continue;
    let trees = 0;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      if (land[i + b * w + a] !== T.FOREST) continue;
      if (Math.abs(a) <= 1 && Math.abs(b) <= 1) return;
      trees++;
    }
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
    const score = trees + (land[i] === T.GRASS ? 1 : 0) + hash(x, y, seed);
    if (score > best) { best = score; grove = i; }
  }
  if (grove >= 0) land[grove] = T.FOREST;
}

// Follow the valley from each starting claim into the same river system.
// Keep crossings and the guaranteed deposits in the inner two rings intact.
// This uses no game RNG. Loading a save never regenerates its terrain.
function tributaries(land: number[], w: number, h: number, starts: [number, number][], seed: number) {
  const n = land.length, inlets = new Set<number>();
  const wet = (i: number) => land[i] === T.WATER || land[i] === T.FORD;
  const seen = new Uint8Array(n), protectedLand = new Uint8Array(n);
  for (const [x, y] of starts) for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
    protectedLand[(y + dy) * w + x + dx] = 1;
  }
  const trace = (i: number) => {
    const channel = [i]; seen[i] = 1;
    for (const cell of channel) for (const j of neighbors(cell, w, n)) {
      if (wet(j) && !seen[j]) { seen[j] = 1; channel.push(j); }
    }
    return channel;
  };
  let river: number[] = [];
  const channels: number[][] = [];
  for (let i = 0; i < n; i++) if (wet(i) && !seen[i]) {
    const channel = trace(i);
    channels.push(channel);
    if (channel.length > river.length) river = channel;
  }
  if (!river.length) return inlets;

  // Multi-source flood with uphill and forest penalties. Each predecessor
  // leads downstream. Cheap wet tiles let existing branches reconnect.
  const cost = new Float64Array(n).fill(Infinity), downstream = new Int32Array(n).fill(-1);
  const queue = river.slice();
  for (const i of river) cost[i] = 0;
  for (const i of queue) for (const j of neighbors(i, w, n)) {
    if (protectedLand[j]) continue;
    const x = j % w, y = Math.floor(j / w), edge = x === 0 || y === 0 || x === w - 1 || y === h - 1;
    const dryCost = 1 + hash(x, y, seed) * .72 + (land[j] === T.HILL ? 3 : land[j] === T.FOREST ? 1.6 : 0) + (edge ? 4 : 0);
    const d = cost[i] + (wet(j) ? .25 : dryCost);
    if (d < cost[j]) { cost[j] = d; downstream[j] = i; queue.push(j); }
  }
  const connect = (start: number) => {
    let step = 1;
    for (let i = start; i !== -1; i = downstream[i], step++) {
      if (!wet(i)) land[i] = step % 5 === 3 ? T.FORD : T.WATER;
    }
  };
  for (const [x, y] of starts) {
    let first = -1, next = -1, score = Infinity;
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
      // Exclude corners. Three channel steps from any other bank tile
      // stay within the keep's starting sight, even on a straight run.
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2 || (Math.abs(dx) === 2 && Math.abs(dy) === 2)) continue;
      const i = (y + dy) * w + x + dx;
      if (land[i] === T.HILL || land[i] === T.FOREST) continue;
      for (const j of neighbors(i, w, n)) {
        const d = cost[j] + (land[i] === T.FERTILE ? 2 : 0) + (dx && dy ? .65 : 0);
        if (d < score) { score = d; first = i; next = j; }
      }
    }
    if (first < 0) continue;
    inlets.add(first);
    land[first] = T.WATER;
    connect(next);
  }
  // Stamping the initial resources can sever bends of the original river.
  // Rejoin only branches still cut off, so a later dock cannot trap a fleet.
  if (channels.length > 1) {
    seen.fill(0);
    trace(river[0]);
    for (const channel of channels) if (!seen[channel[0]]) {
      const outlet = channel.reduce((a, b) => cost[a] <= cost[b] ? a : b);
      connect(downstream[outlet]);
      trace(outlet);
    }
  }
  return inlets;
}
