import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { manifest } from './msix.mjs'
import { serve, origin } from './build/app/offline.cjs'
import resources from './build/app/resources.json' with { type: 'json' }

const request = (path, method = 'GET') => serve({ url: origin + '/' + path, method })
test('only the game origin can read known game assets', async () => {
  for (const url of [
    'https://game/', 'file:///index.html', 'hearth://game.example/', 'hearth://game@remote/',
    'hearth://game:80/', 'hearth://game/main.cjs', 'hearth://game/%2f..%2fpackage.json',
    'hearth://game/..%5cresources.json', 'hearth://game/sw.js'
  ]) assert.equal((await serve({ url, method: 'GET' })).status, 404, url)
  assert.equal((await request('', 'POST')).status, 404)
})

test('local HTML has script hashes, privacy is embedded and the bundle omits the web worker', async () => {
  const page = await request('?view=3d')
  const policy = page.headers.get('content-security-policy')
  assert.match(policy, /script-src 'self' 'sha256-/)
  assert.doesNotMatch(policy, /unsafe-eval|script-src [^;]*unsafe-inline/)
  const html = await page.text()
  const script = html.match(/<script [^>]*src="\.\/([^"]+)"/)[1]
  const js = await (await request(script)).text()
  assert.doesNotMatch(js, /serviceWorker\.register\(/)
  assert.match(js, /https:\/\/heart-and-crown\.vercel\.app\//)
  assert.match(await (await request('privacy.html')).text(), /Privacy policy/)
})

test('the local origin serves every staged file including 3D, audio and versioned art', async () => {
  for (const suffix of ['.glb', '.mp3', '.webp', '.woff2', 'assets/preload.json']) {
    assert(resources.files.some(file => file.endsWith(suffix)), suffix)
  }
  for (const file of resources.files) {
    assert.match(file, /^(?!.*\.\.)[\w./-]+$/)
    const reply = await request(file + '?v=123')
    assert.equal(reply.status, 200, file)
    assert.notEqual(reply.headers.get('content-type'), 'application/octet-stream', file)
    assert.deepEqual(Buffer.from(await reply.arrayBuffer()), readFileSync('build/app/game/' + file))
  }
})

test('packaging stops without a Partner Center identity', () => {
  assert.throws(() => manifest({}), /HC_MS_NAME/)
})
