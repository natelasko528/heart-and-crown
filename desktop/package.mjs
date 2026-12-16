import assert from 'node:assert/strict'
import { existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { packager } from '@electron/packager'
import { flipFuses, FuseVersion, FuseV1Options as Fuse } from '@electron/fuses'
import sharp from 'sharp'
import checksums from 'electron/checksums.json' with { type: 'json' }
import project from './package.json' with { type: 'json' }
import game from './build/app/package.json' with { type: 'json' }

const { productName, version } = game
const platform = process.argv[2]
assert(['win32', 'mas'].includes(platform))
const mac = platform === 'mas'
const options = mac ? macOptions() : await windowsOptions()
const [folder] = await packager({
  dir: 'build/app', out: 'out', name: productName, appVersion: version,
  platform, arch: mac ? 'universal' : 'x64', asar: true, prune: false, overwrite: true,
  electronVersion: project.devDependencies.electron, download: { checksums }, ...options
})
const target = join(folder, mac ? productName + '.app' : 'HearthAndCrown.exe')
const slices = await flipFuses(target, {
  version: FuseVersion.V1,
  [Fuse.RunAsNode]: false,
  [Fuse.EnableNodeOptionsEnvironmentVariable]: false,
  [Fuse.EnableNodeCliInspectArguments]: false,
  [Fuse.EnableEmbeddedAsarIntegrityValidation]: true,
  [Fuse.OnlyLoadAppFromAsar]: true,
  [Fuse.GrantFileProtocolExtraPrivileges]: false
})
assert.equal(slices, mac ? 2 : 1)

if (!mac) {
  const assets = join(folder, 'Assets')
  mkdirSync(assets)
  for (const n of [44, 50, 150]) await logo(n).toFile(join(assets, 'Logo' + n + '.png'))
}
console.log('Unsigned staging output', target)

function logo(size) {
  return sharp('build/app/game/assets/icons/icon-512.png').resize(size, size).png()
}

async function windowsOptions() {
  // One 256px PNG in an ICO container. Zero encodes 256 in both size fields.
  const image = await logo(256).toBuffer()
  const header = Buffer.from([0,0, 1,0, 1,0, 0,0,0,0, 1,0, 32,0, 0,0,0,0, 22,0,0,0])
  header.writeUInt32LE(image.length, 14)
  const icon = resolve('build/game.ico')
  writeFileSync(icon, Buffer.concat([header, image]))
  // The loose preview uses the author in LICENSE. MSIX requires Partner Center values.
  return {
    icon, executableName: 'HearthAndCrown',
    win32metadata: { CompanyName: process.env.HC_MS_DISPLAY || 'natelasko528' }
  }
}

function macOptions() {
  assert.equal(process.platform, 'darwin', 'Universal MAS builds need macOS and Xcode')
  const { HC_MAC_ID: id, HC_MAC_TEAM: team, HC_MAC_BUILD: build, HC_MAC_ICON: icon } = process.env
  assert(/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(id || ''), 'Set HC_MAC_ID to the registered bundle ID')
  assert(/^[A-Z0-9]{10}$/.test(team || ''), 'Set HC_MAC_TEAM to the Apple team ID')
  assert(/^[1-9]\d*$/.test(build || ''), 'Set HC_MAC_BUILD to a new integer build number')
  assert(icon?.endsWith('.icns') && existsSync(icon), 'Set HC_MAC_ICON to the approved .icns path')
  // Pass these files explicitly when signing. The default entitlement set
  // in some signers also grants network, file and capture permissions.
  const plist = extra => `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>com.apple.security.app-sandbox</key><true/>
  ${extra}
</dict></plist>
`
  writeFileSync('build/parent.plist', plist(`<key>com.apple.security.application-groups</key><array><string>${team}.${id}</string></array>`))
  writeFileSync('build/child.plist', plist('<key>com.apple.security.inherit</key><true/>'))
  return {
    appBundleId: id, buildVersion: build, icon: resolve(icon),
    appCategoryType: 'public.app-category.strategy-games', extendInfo: { ElectronTeamID: team }
  }
}
