// Build-time art pipeline. Generates every asset in art/manifest.json with the
// OpenAI image API, then trims, resizes, compresses to WebP and packs an atlas.
// The key is read from OPENAI_API_KEY only. The game never calls OpenAI at runtime.
//   node scripts/generate-assets.mjs            generate missing + process
//   node scripts/generate-assets.mjs --process  process only (no API calls)
//   node scripts/generate-assets.mjs --force id1,id2   regenerate specific ids
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const RAW = path.join(root, 'art/raw');
const OUT = path.join(root, 'public/assets');
const manifest = JSON.parse(await fs.readFile(path.join(root, 'art/manifest.json'), 'utf8'));
const args = process.argv.slice(2);
const processOnly = args.includes('--process');
const fi = args.indexOf('--force');
const force = new Set(fi >= 0 ? (args[fi + 1] || '').split(',') : []);
const key = process.env.OPENAI_API_KEY;
await fs.mkdir(RAW, { recursive: true });
await fs.mkdir(path.join(OUT, 'img'), { recursive: true });

async function generate(a) {
  const file = path.join(RAW, a.id + (a.kind === 'anim' ? '.gif' : '.png'));
  if (existsSync(file) && !force.has(a.id)) return 'cached';
  const opaque = ['texture', 'screen', 'illus', 'portrait', 'ui'].includes(a.kind);
  const body = {
    model: manifest.model[a.model], prompt: manifest.styles[a.kind] + a.subject + '.',
    size: a.size, quality: a.quality, n: 1, output_format: 'png',
    background: opaque ? 'opaque' : 'transparent',
  };
  if (a.kind === 'anim') { body.output_format = 'gif'; body.frame_count = a.frames; body.frame_duration_ms = 120; }
  let lastErr;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(240000),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(`${r.status} ${j?.error?.message || ''}`.slice(0, 200));
      await fs.writeFile(file, Buffer.from(j.data[0].b64_json, 'base64'));
      return 'generated';
    } catch (e) { lastErr = e; await new Promise(r => setTimeout(r, 2000 * attempt * attempt)); }
  }
  throw new Error(a.id + ': ' + lastErr.message);
}

if (!processOnly) {
  if (!key) { console.error('Set OPENAI_API_KEY in the environment.'); process.exit(1); }
  const queue = [...manifest.assets]; let done = 0; const failed = [];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let a; (a = queue.shift());) {
      try { const s = await generate(a); done++; console.log(`[${done}/${manifest.assets.length}] ${a.id} ${s}`); }
      catch (e) { failed.push(a.id); console.log('FAILED ' + e.message); }
    }
  }));
  if (failed.length) console.log('Failed ids (re-run to retry): ' + failed.join(','));
}

// ---- post-process ----
async function cutout(file, size) {
  // Drop faint halo pixels, trim to the object, fit into a square cell anchored bottom-centre.
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) if (data[i] < 48) data[i] = 0;
  const cleaned = sharp(data, { raw: info }).png();
  const trimmed = await sharp(await cleaned.toBuffer()).trim({ threshold: 1 }).toBuffer();
  const inner = Math.round(size * 0.96);
  const fit = await sharp(trimmed).resize(inner, inner, { fit: 'inside' }).toBuffer();
  const m = await sharp(fit).metadata();
  return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: fit, left: Math.round((size - m.width) / 2), top: size - m.height - Math.round(size * 0.02) }])
    .png().toBuffer();
}
const cells = []; let missing = 0; const anims = {};
for (const a of manifest.assets) {
  const file = path.join(RAW, a.id + (a.kind === 'anim' ? '.gif' : '.png'));
  if (!existsSync(file)) { missing++; continue; }
  const dest = path.join(OUT, 'img', a.id + '.webp');
  if (a.kind === 'anim') {
    // Animated troop: split the GIF into frames and lay them out as one horizontal strip.
    // Frames are not trimmed individually, so the figures do not jitter.
    const meta = await sharp(file, { animated: true }).metadata();
    const n = meta.pages || 1, fh = meta.pageHeight || meta.height, strip = [];
    for (let i = 0; i < n; i++) {
      const { data, info } = await sharp(file, { page: i }).ensureAlpha().resize(a.out, a.out).raw().toBuffer({ resolveWithObject: true });
      for (let p = 3; p < data.length; p += 4) if (data[p] < 48) data[p] = 0;
      strip.push({ input: await sharp(data, { raw: info }).png().toBuffer(), left: i * a.out, top: 0 });
    }
    await sharp({ create: { width: n * a.out, height: a.out, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(strip).webp({ quality: 88, alphaQuality: 92 }).toFile(dest);
    anims[a.id] = n; void fh; continue;
  }
  if (a.kind === 'texture' || a.kind === 'ui' || a.kind === 'portrait') await sharp(file).resize(a.out, a.out).webp({ quality: 82 }).toFile(dest);
  else if (a.kind === 'screen') await sharp(file).resize(720, 1080).webp({ quality: 80 }).toFile(dest);
  else if (a.kind === 'illus') await sharp(file).resize(a.outw, a.outh, { fit: 'cover' }).webp({ quality: 80 }).toFile(dest);
  else {
    const buf = await cutout(file, a.out);
    await sharp(buf).webp({ quality: 86, alphaQuality: 90 }).toFile(dest);
    if (a.kind !== 'icon') cells.push({ id: a.id, buf: await sharp(buf).resize(192, 192, { fit: 'contain', position: 'south', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer() });
  }
}
const cols = Math.ceil(Math.sqrt(cells.length)) || 1, rows = Math.ceil(cells.length / cols) || 1, C = 192;
const frames = {};
cells.forEach((c, i) => { frames[c.id] = [(i % cols) * C, Math.floor(i / cols) * C, C, C]; });
await sharp({ create: { width: cols * C, height: rows * C, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(cells.map((c, i) => ({ input: c.buf, left: (i % cols) * C, top: Math.floor(i / cols) * C })))
  .webp({ quality: 80, alphaQuality: 80, effort: 6 }).toFile(path.join(OUT, 'atlas.webp')); // a third smaller than 88/92, indistinguishable at 3x zoom
await fs.writeFile(path.join(OUT, 'atlas.json'), JSON.stringify({ frames, anims }));
console.log(`Processed. atlas ${cols}x${rows} (${cells.length} sprites). Missing raw: ${missing}`);
