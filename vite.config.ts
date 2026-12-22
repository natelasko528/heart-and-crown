import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import room from './api/room.js';

// Use the same endpoint during local multiplayer tests and Vite previews.
const rendezvous: Plugin = {
  name:'hc-room',
  configureServer(server){ server.middlewares.use('/api/room',room); },
  configurePreviewServer(server){ server.middlewares.use('/api/room',room); }
};

// ---- art versioning --------------------------------------------------------------------------------------------
// Assets and miniature sheets keep their plain names, but every reference carries ?v=<content hash>:
//  - in code through assetUrl()/img() (src/app.ts), fed by the __HC_ART__ table defined here;
//  - in index.html (CSS url()s, preload and icon links) and the web manifest, rewritten at build time.
// A changed file gets a new URL, so /assets?v=... is cached for a year (vercel.json) and a returning player can never
// pair new code with old art, without revalidating 250 files on every visit.
const PUB = path.resolve('public');
function walk(dir: string): string[] { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]); }
const hash = (buf: Buffer | string) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10);
const optionalMusic = /^assets\/music\/[^/]+\.mp3$/;
// Saved on first use instead of at install: music, the big story plates, the detailed miniature sheets and everything only the 3D view needs.
const onDemand = /^(assets\/music\/[^/]+\.mp3|assets\/img\/saga_[\w-]+\.webp|miniatures\/.+|static\/(scene-[\w-]+\.js|buildings-[\w-]+\.(png|webp)|[^/]+\.glb))$/;
function artTable() {
  const t: Record<string, string> = {};
  for (const folder of ['assets', 'miniatures', 'ships']) {
    const dir = path.join(PUB, folder);
    if (!fs.existsSync(dir)) continue; // a first run of the sprite baker
    for (const f of walk(dir)) {
      const key = path.relative(PUB, f).split(path.sep).join('/');
      if (/\.(webp|png|json)$/.test(key) || optionalMusic.test(key)) t[key] = hash(fs.readFileSync(f));
    }
  }
  t['assets/preload.json'] = hash(preloadList());
  return t;
}
// the art in public/assets/img with byte sizes, so src/boot.ts can warm the HUD icons in the background
function preloadList() { const dir = path.join(PUB, 'assets/img'); return JSON.stringify(fs.readdirSync(dir).filter(f => f.endsWith('.webp')).sort().map(f => [f, fs.statSync(path.join(dir, f)).size])); }
const versionRefs = (text: string, t: Record<string, string>) => text.replace(/(["'(])((?:\.\/)?assets\/[\w./-]+\.(?:webp|png|json))(?=["')])/g, (m, q, p) => { const k = p.replace(/^\.\//, ''); return t[k] ? `${q}${p}?v=${t[k]}` : m; });

function artVersions(): Plugin {
  let table: Record<string, string> = {};
  return {
    name: 'hc-art-versions',
    config(_c, env) { table = env.command === 'build' ? artTable() : {}; return { define: { __HC_ART__: JSON.stringify(table) } }; },
    transformIndexHtml(html) { return versionRefs(html, table); },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'assets/preload.json', source: preloadList() });
    },
    writeBundle(opts) { // the manifest is copied from public/ as is; give its icons versions too
      const f = path.join(opts.dir!, 'manifest.webmanifest'); if (fs.existsSync(f)) fs.writeFileSync(f, versionRefs(fs.readFileSync(f, 'utf8'), table));
    },
    configureServer(server) { server.middlewares.use((req, res, next) => { if (req.url && req.url.split('?')[0].endsWith('/assets/preload.json')) { res.setHeader('Content-Type', 'application/json'); res.end(preloadList()); } else next(); }); },
  };
}
// ---- offline play: dist/sw.js, written from src/sw.js once the whole build (and public/) is on disk ----------------
// It lists every file the game can ask for, under the exact URL the game uses (art with its ?v=<hash>), and takes its
// version from the files' contents, so any change to any file makes a new worker. Dev builds get no worker at all.
function serviceWorker(): Plugin {
  let outDir = 'dist', table: Record<string, string> = {};
  return {
    name: 'hc-service-worker', apply: 'build',
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    buildStart() { table = artTable(); },
    closeBundle() {
      const skip = /(^|\/)(sw\.js|.*\.map|\.DS_Store)$|^assets\/screens\//; // screens: install-prompt pictures, not needed to play
      const all = walk(outDir).map(f => path.relative(outDir, f).split(path.sep).join('/')).filter(f => !skip.test(f)).sort();
      const files = all.filter(f => !onDemand.test(f));
      const template = fs.readFileSync(path.resolve('src/sw.js'), 'utf8');
      const h = crypto.createHash('sha1').update(template);
      for (const f of all) { h.update(f); h.update(fs.readFileSync(path.join(outDir, f))); }
      const url = (f: string) => table[f] ? `${f}?v=${table[f]}` : f, urls = files.map(url);
      // Never install into the live worker's cache, even if only its URL table changed.
      const lazy = all.filter(f => onDemand.test(f)).map(f => [url(f), fs.statSync(path.join(outDir, f)).size]);
      const src = template.replace("'__HC_VERSION__'", JSON.stringify(h.update(JSON.stringify([urls, lazy])).digest('hex').slice(0, 12))).replace('__HC_FILES__', JSON.stringify(urls)).replace('__HC_LAZY__', JSON.stringify(lazy));
      fs.writeFileSync(path.join(outDir, 'sw.js'), src);
    },
  };
}
// Hashed build output goes to /static (cached for ever, see vercel.json).
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
export default defineConfig({ base: './', define: { __HC_APP_VERSION__: JSON.stringify(pkg.version) }, build: { target: 'es2020', assetsInlineLimit: 0, assetsDir: 'static' }, plugins: [artVersions(), serviceWorker(), rendezvous] });
