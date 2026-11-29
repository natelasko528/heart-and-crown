import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// Lists the art in public/assets/img with sizes, so the game can warm the HUD icons in the background (src/boot.ts).
function artList(): Plugin {
  const list = () => { const dir = path.resolve('public/assets/img'); return JSON.stringify(fs.readdirSync(dir).filter(f => f.endsWith('.webp')).map(f => [f, fs.statSync(path.join(dir, f)).size])); };
  return {
    name: 'hc-art-list',
    generateBundle() { this.emitFile({ type: 'asset', fileName: 'assets/preload.json', source: list() }); },
    configureServer(server) { server.middlewares.use((req, res, next) => { if (req.url && req.url.split('?')[0].endsWith('/assets/preload.json')) { res.setHeader('Content-Type', 'application/json'); res.end(list()); } else next(); }); },
  };
}
// Hashed build output goes to /static (cached for ever, see vercel.json). /assets holds the unhashed art from public/,
// which is always revalidated, so a returning player can never run new code against old art.
export default defineConfig({ base: './', build: { target: 'es2020', assetsInlineLimit: 0, assetsDir: 'static' }, plugins: [artList()] });
