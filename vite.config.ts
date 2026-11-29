import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// ---- art versioning --------------------------------------------------------------------------------------------
// Everything under public/assets keeps its plain name, but every reference carries ?v=<content hash>:
//  - in code through assetUrl()/img() (src/app.ts), fed by the __HC_ART__ table defined here;
//  - in index.html (CSS url()s, preload and icon links) and the web manifest, rewritten at build time.
// A changed file gets a new URL, so /assets?v=... is cached for a year (vercel.json) and a returning player can never
// pair new code with old art, without revalidating 250 files on every visit.
const PUB = path.resolve('public');
function walk(dir: string): string[] { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]); }
const hash = (buf: Buffer | string) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10);
function artTable() {
  const t: Record<string, string> = {};
  for (const f of walk(path.join(PUB, 'assets'))) if (/\.(webp|png|json)$/.test(f)) t[path.relative(PUB, f).split(path.sep).join('/')] = hash(fs.readFileSync(f));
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
// Hashed build output goes to /static (cached for ever, see vercel.json).
export default defineConfig({ base: './', build: { target: 'es2020', assetsInlineLimit: 0, assetsDir: 'static' }, plugins: [artVersions()] });
