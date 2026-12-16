// A separate Electron entry point exercises the real window with a disposable
// profile. No test switches or script execution hooks ship with the game.
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

if (!process.versions.electron) {
  const profile = mkdtempSync(join(tmpdir(), 'hc-smoke-'))
  try {
    const result = require('node:child_process').spawnSync(require('electron'),
      [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, HC_PROFILE: profile } })
    if (result.error) throw result.error
    process.exitCode = result.status ?? 1
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
  }
} else {
  const { app } = require('electron')
  app.setPath('userData', process.env.HC_PROFILE)
  app.setPath('sessionData', process.env.HC_PROFILE)
  const timeout = setTimeout(() => { console.error('Desktop smoke timeout'); app.exit(1) }, 90000)
  app.once('browser-window-created', (_, win) => {
    run(win).then(() => { clearTimeout(timeout); app.exit(0) }, err => { console.error(err); app.exit(1) })
  })
  require('./build/app/main.cjs')
}

async function run(win) {
  const mode = process.argv.includes('3d') ? '3d' : '2d'
  const wc = win.webContents
  const evaluate = script => wc.executeJavaScript(script)
  const until = async script => {
    for (let n = 0; n < 300; n++) {
      if (await evaluate('!!(' + script + ')')) return
      await delay(100)
    }
    throw new Error('Timed out waiting for ' + script)
  }
  const click = async selector => {
    const element = 'document.querySelector(' + JSON.stringify(selector) + ')'
    await until(element)
    await evaluate(element + '.click()')
  }
  const errors = []
  wc.on('console-message', event => { if (event.level === 'error') errors.push(event.message) })
  wc.on('did-fail-load', (_, code, message, url) => errors.push([code, message, url]))
  await once(wc, 'did-finish-load')
  const url = 'hearth://game/?view=' + mode
  await win.loadURL(url)
  await until("window.__hc?.view && !window.__hc.view.pending && !document.documentElement.classList.contains('booting')")
  assert.equal(await evaluate('!!window.__hc.view.world'), mode === '3d')
  assert.equal(await evaluate("isSecureContext && !window.require && !window.process && Array.isArray(navigator.getGamepads())"), true)
  assert.equal(await evaluate("window.open('https://example.invalid/') === null"), true)
  assert.equal(await evaluate("performance.getEntriesByType('resource').some(r => /^https?:/.test(r.name))"), false)
  await click('#title-about')
  assert.match(await evaluate("document.querySelector('#offline-status').textContent"), /Ready for offline play/)
  await click('#about-privacy')
  await until("document.querySelector('iframe')?.contentDocument?.querySelector('h1')")
  for (const action of ['privacy-close', 'about-close', 'new', 'tut:0', 'start', 'brief-saga']) {
    await click('[data-s="' + action + '"]')
  }
  for (const choice of ['coop', 'court-1', 'supper']) await click('[data-s="saga-act"][data-id="' + choice + '"]')
  await click('[data-s="saga-send"]')
  await until("document.querySelector('.letter-copy input')?.value")
  assert.match(await evaluate("document.querySelector('.letter-copy input').value"), /^https:\/\/heart-and-crown\.vercel\.app\/#council=/)
  await until("JSON.parse(localStorage.getItem('hc_save_v1'))?.saga?.challenge")
  const seed = await evaluate('window.__hc.app.s.seed')
  await win.loadURL(url)
  await click('[data-s="continue"]')
  await until('window.__hc?.app.s && !window.__hc.view.pending')
  assert.equal(await evaluate('window.__hc.app.s.seed'), seed)
  assert.equal(await evaluate('!!window.__hc.view.world'), mode === '3d')
  assert.ok(await evaluate('!!window.__hc.app.s.saga?.challenge'))
  assert.deepEqual(errors, [])
  console.log('Desktop smoke passed', mode, 'local boot, isolation, Gamepad API, privacy, Council invitation, save and continue')
}
