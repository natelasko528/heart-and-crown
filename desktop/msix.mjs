import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import game from './build/app/package.json' with { type: 'json' }

// Partner Center controls identity. No local fallback can identify a listing.
export function manifest(env) {
  const { HC_MS_NAME: name, HC_MS_PUBLISHER: publisher, HC_MS_DISPLAY: display,
    HC_MS_MIN: min, HC_MS_MAX: max } = env
  assert(/^[A-Za-z0-9.-]{3,50}$/.test(name || ''), 'Set HC_MS_NAME from Product identity')
  assert(/^CN=.+$/.test(publisher || ''), 'Set HC_MS_PUBLISHER from Product identity')
  assert(display?.trim(), 'Set HC_MS_DISPLAY from Product identity')
  const build = value => {
    const match = /^10\.0\.(\d{5})\.0$/.exec(value)
    assert(match && +match[1] >= 19041 && +match[1] <= 65535, 'Set HC_MS_MIN and HC_MS_MAX to tested 10.0.xxxxx.0 releases')
    return +match[1]
  }
  assert(build(min) <= build(max), 'HC_MS_MAX precedes HC_MS_MIN')
  const { version, productName } = game
  assert(/^[1-9]\d*\.\d+\.\d+$/.test(version) && version.split('.').every(n => +n <= 65535),
    'Use a three-part root version with each component at most 65535')
  const xml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
  return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
 xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
 xmlns:uap10="http://schemas.microsoft.com/appx/manifest/uap/windows10/10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 IgnorableNamespaces="uap uap10 rescap">
  <Identity Name="${name}" Publisher="${xml(publisher)}" Version="${version}.0" ProcessorArchitecture="x64"/>
  <Properties>
    <DisplayName>${xml(productName)}</DisplayName>
    <PublisherDisplayName>${xml(display)}</PublisherDisplayName>
    <Logo>Assets\\Logo50.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="${min}" MaxVersionTested="${max}"/>
  </Dependencies>
  <Resources><Resource Language="en-US"/></Resources>
  <Applications>
    <Application Id="Game" Executable="HearthAndCrown.exe" uap10:RuntimeBehavior="packagedClassicApp" uap10:TrustLevel="mediumIL">
      <uap:VisualElements DisplayName="${xml(productName)}" Description="Build and defend a medieval kingdom."
        Square150x150Logo="Assets\\Logo150.png" Square44x44Logo="Assets\\Logo44.png" BackgroundColor="#1a120b"/>
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust"/></Capabilities>
</Package>
`
}

if (import.meta.main) {
  const xml = manifest(process.env)
  assert.equal(process.platform, 'win32', 'Use a Windows SDK developer shell with MakeAppx.exe')
  const folder = join('out', game.productName + '-win32-x64')
  writeFileSync(join(folder, 'AppxManifest.xml'), xml)
  execFileSync('MakeAppx.exe', ['pack', '/d', folder, '/p', 'out/HearthAndCrown-x64.msix', '/o'], { stdio: 'inherit' })
}
