const { app, BrowserWindow, Menu, protocol, session } = require('electron')
const { origin, resource, serve } = require('./offline.cjs')

app.enableSandbox()
protocol.registerSchemesAsPrivileged([{
  scheme: 'hearth', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
}])

const mac = process.platform === 'darwin'
let game
function openGame() {
  if (game) {
    if (game.isMinimized()) game.restore()
    game.focus()
    return
  }
  game = new BrowserWindow({
    title: 'Hearth & Crown', width: 1280, height: 820, minWidth: 800, minHeight: 600,
    backgroundColor: '#1a120b', autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
      devTools: false, spellcheck: false, webviewTag: false, navigateOnDragDrop: false
    }
  })
  game.on('closed', () => { game = null })
  game.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  game.webContents.on('will-frame-navigate', event => {
    const allowed = event.isMainFrame ? 'index.html' : 'privacy.html'
    if (resource(event.url) !== allowed) event.preventDefault()
  })
  game.loadURL(origin + '/')
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => { if (app.isReady()) openGame() })
  app.on('window-all-closed', () => { if (!mac) app.quit() })
  app.whenReady().then(() => {
    const ses = session.defaultSession
    ses.protocol.handle('hearth', serve)
    ses.webRequest.onBeforeRequest(({ url }, done) => {
      done({ cancel: !resource(url) && !url.startsWith('blob:') && !url.startsWith('data:') })
    })
    ses.on('will-download', event => event.preventDefault())
    // Only the Council letter UI needs a clipboard write. No clipboard reads.
    const canCopy = (wc, permission) => wc === game?.webContents &&
      permission === 'clipboard-sanitized-write' && resource(wc.getURL()) === 'index.html'
    ses.setPermissionCheckHandler((wc, permission, source) =>
      canCopy(wc, permission) && (source === origin || source === origin + '/'))
    ses.setPermissionRequestHandler((wc, permission, done, details) =>
      done(canCopy(wc, permission) && details.isMainFrame && resource(details.requestingUrl) === 'index.html'))
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(mac ? [{ role: 'appMenu' }] : []),
      { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
      { label: 'Window', submenu: [{ role: 'togglefullscreen' }, { role: 'minimize' }, { role: 'close' }] }
    ]))
    openGame()
    app.on('activate', openGame)
  })
}
