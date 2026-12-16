const { readFile } = require('node:fs/promises')
const { extname, join } = require('node:path')
const { files, hashes } = require('./resources.json')
const assets = new Set(files)
const origin = 'hearth://game'
const mime = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.txt': 'text/plain', '.md': 'text/plain'
}
const policy = [
  "default-src 'none'", "script-src 'self' " + hashes.join(' '), "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self'", "media-src 'self' blob:", "connect-src 'self' blob:",
  "manifest-src 'self'", "frame-src 'self'", "frame-ancestors 'self'", "base-uri 'none'", "form-action 'none'"
].join('; ')

function resource(url) {
  if (!url.startsWith(origin + '/')) return
  const file = new URL(url).pathname.slice(1) || 'index.html'
  if (assets.has(file)) return file
}

async function serve({ method, url }) {
  const file = resource(url)
  if (method !== 'GET' || !file) return new Response(null, { status: 404 })
  const data = await readFile(join(__dirname, 'game', file))
  return new Response(data, { headers: {
    'Content-Type': mime[extname(file)] || 'application/octet-stream',
    'Content-Security-Policy': policy,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  } })
}

module.exports = { origin, resource, serve }
