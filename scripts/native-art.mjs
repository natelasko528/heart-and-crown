// App icons, launch screens and store graphics, all cut from the game's own painted art. Rerunnable:
//   node scripts/native-art.mjs
// Writes into ios/, android/ and docs/store/graphics/. Sources: public/assets/img/app_icon.webp (1254x1254),
// public/assets/img/screen_title.webp and the Cinzel font the game already ships.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '..');
const src = join(root, 'public/assets/img/app_icon.webp');
const BROWN = '#1a120b';   // the boot screen (index.html, capacitor.config.ts)
const NAVY = '#08103a';    // the icon painting's own backdrop
const res = join(root, 'android/app/src/main/res');
const assets = join(root, 'ios/App/App/Assets.xcassets');
const out = file => { mkdirSync(dirname(file), { recursive: true }); return file; };
const png = image => image.png({ compressionLevel: 9 });
const solid = (width, height, background, channels = 4) => sharp({ create: { width, height, channels, background } });
const SIZE = 1254;

/** The painting with its navy backdrop removed: flood fill from the edges, so dark windows and shadows stay. */
async function cutout() {
  const { data } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const sky = i => { const r = data[i], g = data[i + 1], b = data[i + 2]; return b > r + 10 && b > g + 6 && r < 75 && g < 85; };
  const seen = new Uint8Array(SIZE * SIZE), queue = [];
  const visit = (x, y) => {
    const p = y * SIZE + x;
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || seen[p] || !sky(p * 4)) return;
    seen[p] = 1; queue.push(p);
  };
  for (let i = 0; i < SIZE; i++) { visit(i, 0); visit(i, SIZE - 1); visit(0, i); visit(SIZE - 1, i); }
  while (queue.length) { const p = queue.pop(), x = p % SIZE, y = (p / SIZE) | 0; visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1); }
  const mask = Buffer.alloc(SIZE * SIZE);
  for (let p = 0; p < mask.length; p++) mask[p] = seen[p] ? 0 : 255;
  const soft = await sharp(mask, { raw: { width: SIZE, height: SIZE, channels: 1 } }).blur(1.4).extractChannel(0).raw().toBuffer();
  // the blur may only take away (it would otherwise pull navy back in around the edge)
  for (let p = 0; p < mask.length; p++) {
    // the glow around the crown blends gold into navy: fade what is still bluer than it is red
    const r = data[p * 4], b = data[p * 4 + 2], haze = r < 120 ? Math.min(1, Math.max(0, (b - r + 4) / 22)) : 0;
    data[p * 4 + 3] = mask[p] ? Math.round(soft[p] * (1 - haze)) : 0;
  }
  return data;
}
const fromRaw = data => sharp(data, { raw: { width: SIZE, height: SIZE, channels: 4 } });

/** Themed (monochrome) icon: the system uses alpha only, so brightness becomes opacity and the picture survives. */
function monochrome(cut) {
  const data = Buffer.from(cut);
  for (let i = 0; i < data.length; i += 4) {
    const light = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
    data[i + 3] = Math.round(data[i + 3] * Math.min(1, Math.max(0.22, (light - 0.08) * 2.1)));
    data[i] = data[i + 1] = data[i + 2] = 255;
  }
  return data;
}

/** `art` (square) resized to `size` and centred on a width x height canvas. */
async function centred(art, size, width, height, background) {
  const layer = await art.clone().resize(size, size).png().toBuffer();
  return solid(width, height, background).composite([{ input: layer, left: Math.round((width - size) / 2), top: Math.round((height - size) / 2) }]);
}

/** The game's name in the font the game ships. librsvg cannot load woff2, so a local Chrome sets the type. */
async function gameTitle() {
  const executablePath = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
  if (!executablePath) throw new Error('Set CHROME_PATH to a local Chrome or Chromium (used only to set the feature graphic title).');
  const font = readFileSync(join(root, 'public/fonts/cinzel.woff2')).toString('base64');
  const browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 900, height: 160 });
    await page.setContent(`<style>@font-face{font-family:Cinzel;src:url(data:font/woff2;base64,${font});font-weight:400 900}
      html,body{margin:0;background:transparent}span{display:inline-block;padding:4px 6px;font:700 66px/1.2 Cinzel;color:#f6e7c3;white-space:nowrap}</style><span>Hearth &amp; Crown</span>`);
    await page.evaluate(async () => { await document.fonts.load('700 66px Cinzel'); await document.fonts.ready; });
    const box = await (await page.$('span')).screenshot({ omitBackground: true });
    return await sharp(box).resize({ width: 620 }).png().toBuffer();
  } finally { await browser.close(); }
}

const cut = await cutout();
const art = () => fromRaw(cut);
const clear = { r: 0, g: 0, b: 0, alpha: 0 };

// ---- iOS ----------------------------------------------------------------------------------------------------
// App Store icons must be opaque and square; the system rounds the corners.
await png(sharp(src).resize(1024, 1024).flatten({ background: NAVY }).removeAlpha()).toFile(out(join(assets, 'AppIcon.appiconset/AppIcon-512@2x.png')));
// One 2732px square, aspect-filled by the storyboard: a phone held upright sees only the middle 1260px.
const splash = await (await centred(art(), 900, 2732, 2732, BROWN)).png().toBuffer();
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await sharp(splash).removeAlpha().png({ palette: true, quality: 90, compressionLevel: 9 }).toFile(join(assets, 'Splash.imageset', name));
}

// ---- Android launcher ---------------------------------------------------------------------------------------
// Adaptive layers are 108dp; masks keep at most the middle 72dp and only a 66dp circle is safe on every device.
// The painting's furthest detail is about 660px from its centre: at 64dp wide that is 34dp, inside the mask.
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const backdrop = size => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="g" cx="50%" cy="46%" r="65%"><stop offset="0" stop-color="#14225c"/><stop offset="1" stop-color="${NAVY}"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
const circle = size => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);
const rounded = size => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.18}"/></svg>`);
const mono = () => fromRaw(monochrome(cut));
for (const [density, scale] of Object.entries(densities)) {
  const dir = join(res, 'mipmap-' + density), layer = Math.round(108 * scale), inner = Math.round(64 * scale), legacy = Math.round(48 * scale);
  await png(await centred(art(), inner, layer, layer, clear)).toFile(out(join(dir, 'ic_launcher_foreground.png')));
  await png(await centred(mono(), inner, layer, layer, clear)).toFile(join(dir, 'ic_launcher_monochrome.png'));
  await png(sharp(backdrop(layer)).removeAlpha()).toFile(join(dir, 'ic_launcher_background.png'));
  const square = await sharp(src).resize(legacy, legacy).png().toBuffer();
  await png(sharp(square).composite([{ input: rounded(legacy), blend: 'dest-in' }])).toFile(join(dir, 'ic_launcher.png'));
  const small = await (await centred(art(), Math.round(legacy * 0.9), legacy, legacy, clear)).png().toBuffer();
  const disc = await sharp(backdrop(legacy)).composite([{ input: small }]).png().toBuffer();
  await png(sharp(disc).composite([{ input: circle(legacy), blend: 'dest-in' }])).toFile(join(dir, 'ic_launcher_round.png'));
}
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
`;
for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) writeFileSync(out(join(res, 'mipmap-anydpi-v26', name)), adaptive);
// Capacitor's placeholder vector art and colour are replaced by the layers above.
for (const file of ['drawable-v24/ic_launcher_foreground.xml', 'drawable/ic_launcher_background.xml', 'values/ic_launcher_background.xml']) rmSync(join(res, file), { force: true });

// ---- Android launch screens ---------------------------------------------------------------------------------
const screens = { 'drawable': [480, 320], 'drawable-land-mdpi': [480, 320], 'drawable-land-hdpi': [800, 480], 'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960], 'drawable-land-xxxhdpi': [1920, 1280], 'drawable-port-mdpi': [320, 480], 'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280], 'drawable-port-xxhdpi': [960, 1600], 'drawable-port-xxxhdpi': [1280, 1920] };
for (const [folder, [w, h]] of Object.entries(screens)) {
  const image = await (await centred(art(), Math.round(Math.min(w, h) * 0.66), w, h, BROWN)).png().toBuffer();
  await sharp(image).removeAlpha().png({ palette: true, quality: 90, compressionLevel: 9 }).toFile(out(join(res, folder, 'splash.png')));
}
// Android 12+ system splash: a 288dp canvas of which the middle 192dp circle shows.
await (await centred(art(), 730, 1152, 1152, clear)).png({ compressionLevel: 9 }).toFile(out(join(res, 'drawable-nodpi/splash_icon.png')));

// ---- store graphics -----------------------------------------------------------------------------------------
const store = join(root, 'docs/store/graphics');
// Play: 512x512, 32-bit PNG (Play applies its own corner mask).
await png(sharp(src).resize(512, 512).flatten({ background: NAVY }).ensureAlpha()).toFile(out(join(store, 'play-icon-512.png')));
// Play feature graphic, 1024x500 with no alpha: the title painting's village band, the crest and the game's name.
const title = await sharp(join(root, 'public/assets/img/screen_title.webp')).extract({ left: 0, top: 150, width: 720, height: 352 })
  .resize(1024, 500, { kernel: 'lanczos3' }).sharpen({ sigma: 0.6 }).toBuffer();
const shade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500"><defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset=".45" stop-color="${BROWN}" stop-opacity="0"/><stop offset="1" stop-color="${BROWN}" stop-opacity=".92"/></linearGradient></defs><rect width="1024" height="500" fill="url(#g)"/></svg>`);
const words = await gameTitle();
const shadow = await sharp(words).extend({ top: 12, bottom: 12, left: 12, right: 12, background: clear }).linear([0, 0, 0, 0.9], [0, 0, 0, 0]).blur(5).png().toBuffer();
const { height: wordsHigh } = await sharp(words).metadata();
const crest = await art().resize(230, 230).png().toBuffer();
const wordsTop = 500 - 42 - wordsHigh;
await sharp(title).composite([{ input: shade }, { input: crest, left: 62, top: 246 },
  { input: shadow, left: 326 - 12, top: wordsTop - 9 }, { input: words, left: 326, top: wordsTop }])
  .flatten({ background: BROWN }).removeAlpha().png({ compressionLevel: 9 }).toFile(join(store, 'feature-graphic-1024x500.png'));
console.log('Wrote iOS and Android icons and launch screens, and docs/store/graphics/.');
