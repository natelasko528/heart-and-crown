import { createHash } from 'node:crypto'
import { copyFileSync, lstatSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build } from 'vite'

const desktop = import.meta.dirname
const app = join(desktop, 'build/app')
const game = join(app, 'game')
process.chdir(resolve(desktop, '..')) // Root Vite plugins resolve the art relative to cwd.
const { name, version } = JSON.parse(readFileSync('package.json'))
rmSync(app, { recursive: true, force: true })
await build({
  build: { outDir: game },
  resolve: { alias: [{ find: /^\.\/platform$/, replacement: join(desktop, 'platform.ts').replaceAll('\\', '/') }] }
})
rmSync(join(game, 'sw.js'))

// Only these build products may be served to the renderer. Keep the main
// process, package metadata and QA scripts outside the origin.
const files = readdirSync(game, { recursive: true })
  .filter(file => lstatSync(join(game, file)).isFile())
  .map(file => file.replaceAll('\\', '/')).sort()
const hashes = files.filter(file => file.endsWith('.html')).flatMap(file => {
  const html = readFileSync(join(game, file), 'utf8').replace(/\r\n?/g, '\n')
  return Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/gi), ([, script]) =>
    "'sha256-" + createHash('sha256').update(script).digest('base64') + "'")
})
const productName = 'Hearth & Crown'
writeFileSync(join(app, 'package.json'), JSON.stringify({ name, productName, version, main: 'main.cjs' }))
writeFileSync(join(app, 'resources.json'), JSON.stringify({ files, hashes }))
for (const script of ['main.cjs', 'offline.cjs']) copyFileSync(join(desktop, script), join(app, script))
copyFileSync('LICENSE', join(app, 'LICENSE'))
console.log('Desktop game staged', version, files.length, 'local files')
