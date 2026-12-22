// npm run art:webp — the game ships WebP copies of the two painted material sheets; the PNGs in art/ stay the masters.
import sharp from 'sharp';
for (const name of ['valley', 'buildings']) {
  const out = await sharp(`art/${name}.png`).webp({ quality: 90, effort: 6, smartSubsample: true }).toFile(`art/${name}.webp`);
  const a = await sharp(`art/${name}.png`).removeAlpha().raw().toBuffer(), b = await sharp(`art/${name}.webp`).removeAlpha().raw().toBuffer();
  let sum = 0; for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  console.log(name, out.size, 'bytes, PSNR', (10 * Math.log10(255 * 255 / (sum / a.length))).toFixed(1), 'dB');
}
