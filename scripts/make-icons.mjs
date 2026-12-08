// Home-screen icons as PNG (iOS ignores WebP for apple-touch-icon; Android wants 192 and 512, plus a maskable one).
// node scripts/make-icons.mjs   (reads public/assets/img/app_icon.webp, writes public/assets/icons/*.png)
import sharp from 'sharp';
import fs from 'node:fs';
const src = 'public/assets/img/app_icon.webp', out = 'public/assets/icons';
fs.mkdirSync(out, { recursive: true });
const bg = { r: 0x2a, g: 0x1c, b: 0x12, alpha: 1 };
for (const n of [180, 192, 512]) await sharp(src).resize(n, n).flatten({ background: bg }).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 }).toFile(`${out}/icon-${n}.png`);
// maskable: launchers crop to a circle, squircle or rounded square, and only the central circle (80% across) is
// safe. The art is scaled so crown and cottage sit inside that circle, over a heavily blurred copy of itself that
// fills the corners in the same blue, with a feathered seam, so whatever shape the launcher cuts there is no frame.
const inner = 404, pad = (512 - inner) / 2;
const back = await sharp(src).resize(512, 512).blur(48).modulate({ brightness: 0.9 }).toBuffer();
const feather = Buffer.from(`<svg width="${inner}" height="${inner}"><filter id="f"><feGaussianBlur stdDeviation="10"/></filter><rect x="14" y="14" width="${inner - 28}" height="${inner - 28}" rx="30" fill="#fff" filter="url(#f)"/></svg>`);
const front = await sharp(src).resize(inner, inner).ensureAlpha().composite([{ input: feather, blend: 'dest-in' }]).png().toBuffer();
await sharp(back).composite([{ input: front, left: pad, top: pad }]).flatten({ background: bg }).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 }).toFile(`${out}/icon-maskable-512.png`);
for (const f of fs.readdirSync(out)) console.log(f, fs.statSync(`${out}/${f}`).size);
