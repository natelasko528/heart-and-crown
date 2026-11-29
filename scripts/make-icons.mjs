// Home-screen icons as PNG (iOS ignores WebP for apple-touch-icon; Android wants 192 and 512, plus a maskable one).
// node scripts/make-icons.mjs   (reads public/assets/img/app_icon.webp, writes public/assets/icons/*.png)
import sharp from 'sharp';
import fs from 'node:fs';
const src = 'public/assets/img/app_icon.webp', out = 'public/assets/icons';
fs.mkdirSync(out, { recursive: true });
const bg = { r: 0x2a, g: 0x1c, b: 0x12, alpha: 1 };
for (const n of [180, 192, 512]) await sharp(src).resize(n, n).flatten({ background: bg }).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 }).toFile(`${out}/icon-${n}.png`);
// maskable: the launcher may crop to a circle, so the art sits inside the central 80% on the theme colour
const inner = Math.round(512 * 0.8);
await sharp({ create: { width: 512, height: 512, channels: 4, background: bg } }).composite([{ input: await sharp(src).resize(inner, inner).png().toBuffer(), gravity: 'center' }]).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 }).toFile(`${out}/icon-maskable-512.png`);
for (const f of fs.readdirSync(out)) console.log(f, fs.statSync(`${out}/${f}`).size);
