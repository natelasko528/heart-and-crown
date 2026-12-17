import { T } from './data';
import type { Layout } from './sim';
import { N8 } from './terrain';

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

export function genMap(seed: number, w: number, h: number, nK: number, layout: Layout = 'classic', coop = false) {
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
  if (layout === 'straits') return straits(ter, w, h, seed, nK);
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
  if (coop || nK > 4) {
    // Allied keeps share a bank. Rotate both lines together and leave
    // enough space between neighbours for the full opening resource ring.
    const vertical = rot < 2, length = vertical ? h : w, depth = vertical ? w : h;
    for (const [side, count] of [Math.ceil(nK / 2), Math.floor(nK / 2)].entries()) {
      const across = (side ^ (rot & 1)) ? depth - 1 - m : m;
      for (let i = 0; i < count; i++) {
        const along = Math.round(m + (length - 1 - 2 * m) * (count === 1 ? .5 : i / (count - 1)));
        starts.push(vertical ? [across, along] : [along, across]);
      }
    }
  } else if (nK === 2) starts.push(corners[rot], corners[rot ^ 1]);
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
  for (const [x, y] of starts) {
    ensureTimber(ter, w, x, y, seed);
    ensureQuarries(ter, w, x, y, seed);
  }
  balanceDeposits(ter, w, starts, seed, T.HILL);
  balanceDeposits(ter, w, starts, seed, T.FOREST);
  balanceFields(ter, w, starts, seed);

  openWaters(ter, w, h, starts, seed);
  connectLand(ter, w, inlets);
  return { terrain: ter, starts };
}

// Each court faces the same inland sea. The waterways between neighbouring
// courts pinch at the crossings and open out again towards the coast.
function straits(terrain: number[], w: number, h: number, seed: number, nK: number) {
  const r = mulberry(seed ^ 0x53454153), size = Math.min(w, h);
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const first = r() * 2 * Math.PI, sector = 2 * Math.PI / nK;
  const radius = size * (.32 + .035 * r());
  // Broaden the mouths when the map has more room or fewer channels.
  const room = Math.min(1, Math.max(0, (size - 34) / 22));
  const mouth = size * ((nK === 2 ? .075 : .044) + .068 * room);
  const starts: [number, number][] = [];
  const necks = [];
  for (let i = 0; i < nK; i++) {
    const angle = first + sector * i, distance = radius + r() - .5;
    starts.push([Math.round(cx + distance * Math.cos(angle)), Math.round(cy + distance * Math.sin(angle))]);
    const a = angle + sector / 2;
    necks.push({ dx: Math.cos(a), dy: Math.sin(a), reach: size * (.28 + .035 * r()), bend: r() - .5 });
  }

  const wet = new Uint8Array(terrain.length);
  for (let i = 0; i < terrain.length; i++) {
    const x = i % w - cx, y = Math.floor(i / w) - cy;
    const edge = Math.max(Math.abs(x) / cx, Math.abs(y) / cy);
    const shore = noise(x / 4, y / 4, seed + 17) - .5;
    if (Math.hypot(x, y) < size * (.19 + .038 * room + .068 * shore)) { wet[i] = 1; continue; }
    const flare = Math.max(0, (edge - .64) / .36) ** 2;
    const width = 1.13 + mouth * flare + .7 * shore;
    for (const { dx, dy, reach, bend } of necks) {
      const along = x * dx + y * dy;
      if (along <= 0) continue;
      const across = y * dx - x * dy - (along - reach) * bend * .65;
      if (Math.abs(across) <= width) { wet[i] = 1; break; }
    }
  }

  const ports = new Set<number>();
  for (const [x, y] of starts) {
    // Work in the keep's frame, with the two adjacent piers facing inwards.
    // A widening cove curves towards the centre even on an oblique coast.
    const horizontal = Math.abs(cx - x) > Math.abs(cy - y);
    const dx = x > cx ? -1 : 1, dy = y > cy ? -1 : 1;
    const at = (u: number, v: number) => (y + dy * (horizontal ? v : u)) * w + x + dx * (horizontal ? u : v);
    const depth = Math.abs(horizontal ? cx - x : cy - y), side = Math.abs(horizontal ? cy - y : cx - x);
    for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) {
      wet[at(u, v)] = 0;
      terrain[at(u, v)] = T.GRASS;
    }
    for (let u = 2; u <= depth; u++) {
      const mid = .5 + (u - 2) * (side - .5) / (depth - 2);
      const half = .5 + (u - 2) * (.4 + .25 * r());
      for (let v = Math.round(mid - half); v <= Math.round(mid + half); v++) wet[at(u, v)] = 1;
    }
    ports.add(at(2, 0));
    ports.add(at(2, 1));
    // The alluvial banks, ridge and wood each support both a local and
    // a frontier worksite. The winding ridge can run along either hillside.
    for (const v of [-1, 2]) {
      terrain[at(2, v)] = terrain[at(3, v)] = T.FERTILE;
      terrain[at(2, v < 0 ? -2 : 3)] = T.FERTILE;
    }
    const ridge = r() < .5 ? -1 : 1;
    for (const flank of [-1, 1]) {
      const hill = flank === ridge, turn = r() < .5;
      const deposit = (a: number, b: number) => {
        const i = turn ? at(-a, b * flank) : at(-b, a * flank);
        wet[i] = 0;
        terrain[i] = hill ? T.HILL : T.FOREST;
      };
      for (let b = 1; b <= 3; b++) deposit(3, b);
      if (hill) { deposit(2, 2); deposit(2, 1); }
      else { deposit(2, 3); deposit(1, 2); }
    }
  }

  // Keep the land attached to each court. Drown stray rocks and leave
  // isolated pools dry so a fleet can reach any future harbor.
  const seats = starts.map(([x, y]) => y * w + x), dry = seats.slice();
  const bank = new Uint8Array(terrain.length);
  for (const i of dry) bank[i] = 1;
  for (const i of dry) for (const j of neighbors(i, w, terrain.length)) {
    if (wet[j] || bank[j]) continue;
    bank[j] = 1;
    dry.push(j);
  }
  const sea = [Math.floor(cy) * w + Math.floor(cx)];
  terrain[sea[0]] = T.WATER;
  for (const i of sea) for (const j of neighbors(i, w, terrain.length)) {
    if (bank[j] || terrain[j] === T.WATER) continue;
    terrain[j] = T.WATER;
    sea.push(j);
  }
  // On small islands leave meadows along the outer shores for villages
  // and camps. These sites need flat ground well away from every keep.
  if (size <= 34) for (const i of dry) {
    if (terrain[i] !== T.FOREST && terrain[i] !== T.HILL) continue;
    const x = i % w, y = Math.floor(i / w);
    if (starts.every(([sx, sy]) => (x - sx) ** 2 + (y - sy) ** 2 >= 49)
      && noise(x / 3, y / 3, seed + 37) < .7) terrain[i] = T.GRASS;
  }
  const crossings = necks.map(({ dx, dy, reach }, i) => ({
    x: cx + dx * reach, y: cy + dy * reach, from: seats[i], to: seats[(i + 1) % nK],
  }));
  connectLand(terrain, w, ports, crossings);
  return { terrain, starts };
}

// Extend the existing navigable network after placing opening resources. The
// first scouting circle of every keep (including its trade run) stays intact.
function openWaters(land: number[], w: number, h: number, starts: [number, number][], seed: number) {
  const n = land.length, random = mulberry(seed ^ 0x57544552);
  const wet = (i: number) => land[i] === T.WATER || land[i] === T.FORD;
  const reserve = new Uint8Array(n);
  const mouths: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = i % w, y = Math.floor(i / w);
    if (starts.some(([sx, sy]) => (sx - x) ** 2 + (sy - y) ** 2 <= 26)) reserve[i] = 1;
    if (!wet(i)) continue;
    if (x === 0 || x === w-1) mouths.push([x, y, x ? -1 : 1, 0]);
    if (y === 0 || y === h-1) mouths.push([x, y, 0, y ? -1 : 1]);
  }
  if (!mouths.length) return;

  // Excavate just the contiguous part of each inlet. If a headland keeps the
  // basin short of its river, join the closest banks with a narrow passage.
  const flood = (cx: number, cy: number, inside: (x: number, y: number) => boolean) => {
    const start = Math.round(cy) * w + Math.round(cx);
    if (reserve[start]) return;
    const from = new Int32Array(n).fill(-1), basin = [start];
    from[start] = start;
    let joined = false;
    for (const i of basin) {
      if (wet(i)) joined = true;
      for (const j of neighbors(i, w, n)) {
        if (wet(j)) joined = true;
        if (from[j] !== -1 || reserve[j] || !inside(j % w, Math.floor(j / w))) continue;
        from[j] = j;
        basin.push(j);
      }
    }
    if (!joined) {
      const queue = basin.slice();
      search: for (const i of queue) for (const j of neighbors(i, w, n)) {
        if (from[j] !== -1) continue;
        if (wet(j)) {
          for (let k = i; from[k] !== k; k = from[k]) basin.push(k);
          joined = true;
          break search;
        }
        if (!reserve[j]) { from[j] = i; queue.push(j); }
      }
    }
    if (joined) for (const i of basin) land[i] = T.WATER;
  };

  // Work in the mouth's local frame. The coast flares towards the map edge
  // with a split bay on either side of a projecting tongue of land.
  const [mx, my, dx, dy] = mouths[Math.floor(random() * mouths.length)];
  const breadth = dx ? h : w, length = dx ? w : h;
  const side = (dx ? my : mx) * .25 + (breadth - 1) * .375;
  const span = breadth * (.29 + random() * .07), depth = length * (.21 + random() * .055);
  const bend = random() - .5, cape = (random() < .5 ? -1 : 1) * (.19 + .16 * random());
  const shore = (x: number, y: number) => .31 * (noise(x / 3.6, y / 3.6, seed + 67) - .5)
    + .13 * (noise(x / 1.9, y / 1.9, seed + 79) - .5);
  flood(dx ? mx : side, dy ? my : side, (x, y) => {
    const v = ((x - mx) * dx + (y - my) * dy) / depth;
    const u = ((dx ? y : x) - side) / span - bend * v * .42;
    const headland = .56 * Math.max(0, 1 - Math.abs(u - cape) * 4);
    return u * u + v * v + headland < 1 + shore(x, y);
  });

  // A longer freshwater basin inland, with a sheltered arm behind a spit.
  // Vary the angle independently so the lake needn't follow the tile axes.
  const offset = (random() - .5) * breadth * .14;
  const inland = length * (.47 + random() * .12);
  const lx = dx ? mx + dx * inland : (w - 1) / 2 + offset;
  const ly = dy ? my + dy * inland : (h - 1) / 2 + offset;
  const angle = random() * Math.PI, c = Math.cos(angle), s = Math.sin(angle);
  const major = breadth * (.174 + random() * .038), minor = length * (.115 + random() * .03);
  flood(lx, ly, (x, y) => {
    const u = ((x - lx) * c + (y - ly) * s) / major;
    const v = ((y - ly) * c - (x - lx) * s) / minor;
    const arm = ((u - .64) / .6) ** 2 + ((v + .69) / .74) ** 2;
    const lake = u * u + v * v + .76 * Math.max(0, 1 - Math.abs(u - .29) * 3) * Math.max(0, v);
    return Math.min(lake, arm) < 1 + shore(x, y);
  });

  // Grand maps have room for a second, more deeply cut coast. The crooked
  // headland between its two bays offers a shorter crossing by barge.
  if (Math.min(w, h) >= 50) {
    const far = (random() * .22 + .39) * breadth, inlet = .175 * breadth;
    flood(dx ? w - 1 - mx : far, dy ? h - 1 - my : far, (x, y) => {
      const u = ((dx ? y : x) - far) / inlet;
      const v = (length - 1 - (x - mx) * dx - (y - my) * dy) / (.19 * length);
      const spit = Math.max(0, 1 - 3.8 * Math.abs(u + v * .38 - .18));
      return u * u + v * v + 1.85 * v * spit < 1 + shore(x, y);
    });
  }
}

// Find straight bank-to-bank runs after flooding. A ford that lost a bank
// must not leave a bridge floating offshore. Reuse intact crossings, then
// connect remaining land masses across the narrowest available straits.
function connectLand(land: number[], w: number, inlets: Set<number>,
    crossings: { x: number; y: number; from: number; to: number }[] = []) {
  const n = land.length, parent = Int32Array.from({ length: n }, (_, i) => i);
  const root = (i: number) => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  const spans: { a: number; b: number; step: number; length: number; intact: boolean }[] = [];
  for (let a = 0; a < n; a++) {
    if (land[a] === T.WATER || land[a] === T.FORD) continue;
    for (const step of [1, w]) {
      const end = step === 1 ? a - a % w + w : n;
      let b = a + step, intact = true;
      while (b < end && (land[b] === T.WATER || land[b] === T.FORD)) {
        if (inlets.has(b)) { b = end; break; }
        if (land[b] === T.WATER) intact = false;
        b += step;
      }
      if (b >= end) continue;
      if (b === a + step) parent[root(a)] = root(b);
      else spans.push({ a, b, step, length: (b - a) / step - 1, intact });
    }
  }
  // A cove may widen one bank, so look a few tiles either way for a
  // short span. Each pair of neighbours gets a direct crossing.
  for (const { x, y, from, to } of crossings) {
    const left = root(from), right = root(to);
    let best = Infinity, bridge;
    for (const span of spans) {
      const { a, b, length } = span;
      if (span.intact || !((root(a) === left && root(b) === right) || (root(b) === left && root(a) === right))) continue;
      const dx = (a % w + b % w) / 2 - x;
      const dy = (Math.floor(a / w) + Math.floor(b / w)) / 2 - y;
      const cost = length + Math.hypot(dx, dy);
      if (cost < best) { best = cost; bridge = span; }
    }
    if (bridge) bridge.intact = true;
  }
  for (let i = 0; i < n; i++) if (land[i] === T.FORD) land[i] = T.WATER;
  spans.sort((p, q) => Number(q.intact) - Number(p.intact) || p.length - q.length);
  for (const { a, b, step, intact } of spans) {
    const left = root(a), right = root(b);
    if (left === right && !intact) continue;
    parent[left] = right;
    for (let i = a + step; i < b; i += step) land[i] = T.FORD;
  }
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

// Recount the actual building sites after each terrain change. As in yieldAt,
// neighbours outside the claim count towards production.
function openingPlots(land: number[], w: number, sx: number, sy: number) {
  const plots = [];
  for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
    if (!dx && !dy) continue;
    const x = sx + dx, y = sy + dy, i = y * w + x;
    if (land[i] !== T.GRASS && land[i] !== T.FERTILE && land[i] !== T.HILL) continue;
    let hills = 0, trees = 0, wet = false;
    for (const [a, b] of N8) {
      const tile = land[i + a + b * w];
      if (tile === T.HILL) hills++;
      if (tile === T.FOREST) trees++;
      if (tile === T.WATER || tile === T.FORD) wet = true;
    }
    plots.push({ x, y, i, hills, trees, wet, quarry: land[i] === T.HILL,
      ring: Math.max(Math.abs(dx), Math.abs(dy)), frontier: Math.abs(dx) + Math.abs(dy) > 3 });
  }
  return plots;
}

// Inside the starting claim only the four corners count as frontier plots.
// Extend a ridge into the missing district, favouring bare ground over
// fertile soil and lumber clearings. Leave the inner ring open.
function ensureQuarries(land: number[], w: number, sx: number, sy: number, seed: number) {
  const ring = openingPlots(land, w, sx, sy).filter(p => p.ring === 2);
  for (const frontier of [true, false]) {
    const district = ring.filter(p => p.frontier === frontier);
    if (!district.length || district.some(p => p.quarry)) continue;
    const score = (p: typeof ring[number]) =>
      p.hills - p.trees - (land[p.i] === T.FERTILE ? 5 : 0) + hash(p.x, p.y, seed);
    land[district.sort((a, b) => score(b) - score(a))[0].i] = T.HILL;
  }
}

// Match the eight neighbours used by production. Two adjoining hills put a
// quarry within one hill of the cap. Three trees support a sawmill, or four
// when another kingdom can already reach the five-tree cap.
function balanceDeposits(land: number[], w: number, starts: [number, number][], seed: number, resource: typeof T.HILL | typeof T.FOREST) {
  const quarry = resource === T.HILL;
  const count = quarry ? 'hills' : 'trees';
  const claims = starts.map(([sx, sy]) => {
    const sites = openingPlots(land, w, sx, sy).filter(p => p.quarry === quarry);
    const best = Math.max(...sites.map(p => p[count]));
    return { sx, sy, best, sites };
  });
  const target = quarry ? 2 : claims.some(c => c.best >= 5) ? 4 : 3;
  for (const { sx, sy, best, sites } of claims) {
    if (best >= target) continue;
    let cost = Infinity, additions: { i: number; cost: number }[] = [];
    for (const site of sites) {
      const { x, y } = site;
      const need = target - site[count];
      const plots: typeof additions = [];
      for (const [a, b] of N8) {
        const i = (y + b) * w + x + a;
        const ring = Math.max(Math.abs(x + a - sx), Math.abs(y + b - sy));
        if (land[i] !== T.GRASS || ring < 2) continue;
        // Even four additions beyond the claim cost less than one building plot.
        // On a crowded bank spare existing lumber and waterside farm sites first.
        if (ring === 3) plots.push({ i, cost: 1 });
        else {
          const valuable = N8.some(([u, v]) => {
            const t = land[i + u + v * w];
            return t === T.FOREST || t === T.WATER || t === T.FORD;
          });
          plots.push({ i, cost: valuable ? 8 : 5 });
        }
      }
      if (plots.length < need) continue;
      const plan = plots.sort((a, b) => a.cost - b.cost).slice(0, need);
      const score = plan.reduce((sum, p) => sum + p.cost, hash(x, y, seed));
      if (score < cost) { cost = score; additions = plan; }
    }
    for (const { i } of additions) land[i] = resource;
  }
}

// Preserve dry valleys. When one claim has fertile riverbank, give every
// other claim a matching choice. A change of soil never removes a building
// site or changes navigation.
function balanceFields(land: number[], w: number, starts: [number, number][], seed: number) {
  const claims = starts.map(([sx, sy]) => openingPlots(land, w, sx, sy).filter(p => !p.quarry));
  const irrigated = claims.some(fields => fields.some(p => p.wet && land[p.i] === T.FERTILE));
  for (const fields of claims) {
    const sites = fields.filter(p => p.wet === irrigated);
    if (!sites.length || sites.some(p => land[p.i] === T.FERTILE)) continue;
    const score = (p: typeof sites[number]) => p.ring - p.trees + hash(p.x, p.y, seed);
    land[sites.sort((a, b) => score(b) - score(a))[0].i] = T.FERTILE;
  }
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
