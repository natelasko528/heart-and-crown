// Sync a disposable copy of the committed ios/ and android/ projects and check what would ship. See docs/STORE.md.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { keep: { type: 'boolean' }, smoke: { type: 'boolean' } } });
assert(Number(process.versions.node.split('.')[0]) >= 24, 'Capacitor 9 requires Node 24 or later');
const root = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'hc-mobile-'));
const read = name => readFileSync(join(work, name), 'utf8');
const json = name => JSON.parse(read(name));
const env = { ...process.env, HOME: work, CI: '1', CAP_TELEMETRY_DISABLED: '1', npm_config_offline: 'true', npm_config_update_notifier: 'false' };
const options = { cwd: work, env, stdio: 'inherit' };
const cap = (...args) => execFileSync(process.execPath, ['node_modules/@capacitor/cli/bin/capacitor', ...args], options);
const ios = 'ios/App/App';
const android = 'android/app/src/main/assets';
const xcode = 'ios/App/App.xcodeproj/project.pbxproj';
const gradle = 'android/app/build.gradle';

function stage() {
  // Capacitor rewrites the plugins' Package.swift files during sync. Copy the
  // dependency tree with independent files, preserving relative npm bin links.
  // node_modules may itself be a link to a shared install (git worktrees): copy what it points at.
  const modules = realpathSync(join(root, 'node_modules'));
  const skip = new Set([join(root, 'art/raw'), ...['.vite', '.vite-temp', '.cache'].map(p => join(modules, p)),
    ...['android/.gradle', 'android/build', 'android/app/build', 'android/keystore.properties', 'ios/DerivedData', 'ios/App/build'].map(p => join(root, p))]);
  const within = (file, base) => file.startsWith(base + sep);
  const filter = file => {
    if (skip.has(file)) return false;
    if (lstatSync(file).isSymbolicLink()) {
      const link = readlinkSync(file), target = resolve(file, '..', link);
      // ios/App/CapApp-SPM/symlinks points into node_modules; `cap sync` below recreates it in the copy.
      if (within(file, join(root, 'ios'))) return false;
      assert(!isAbsolute(link) && (within(target, root) || within(target, modules)), 'External link in build inputs: ' + file);
    }
    return true;
  };
  for (const name of ['package.json', 'package-lock.json', 'vite.config.ts', 'capacitor.config.ts', 'tsconfig.json',
    'index.html', 'src', 'public', 'art', 'api', 'scripts', 'ios', 'android', 'node_modules']) {
    const from = name === 'node_modules' ? modules : join(root, name);
    assert(existsSync(from), 'Missing build input ' + name);
    cpSync(from, join(work, name), { recursive: true, verbatimSymlinks: true, filter });
  }
  // Keep the service worker closeBundle hook from masking any initial Vite errors.
  mkdirSync(join(work, 'dist'));
}

function checkProjects(config, version) {
  for (const path of [ios, android]) {
    const built = json(path + '/capacitor.config.json');
    for (const key of ['appId', 'appName', 'webDir']) assert.equal(built[key], config[key], path + ' ' + key);
    assert(!built.server?.url && !built.server?.allowNavigation?.length, 'Remote origin or navigation enabled');
    assert.equal(built.android.allowMixedContent, false);
    assert.equal(built.android.webContentsDebuggingEnabled, false);
  }
  const project = read(xcode);
  assert(project.includes('TARGETED_DEVICE_FAMILY = "1,2";'), 'Expected iPhone and iPad support');
  assert(project.includes(`PRODUCT_BUNDLE_IDENTIFIER = ${config.appId};`));
  assert(project.includes(`MARKETING_VERSION = ${version};`));
  assert.match(read(ios + '/Info.plist'), /UISupportedInterfaceOrientations~ipad/);
  assert.deepEqual(json(ios + '/capacitor.config.json').packageClassList.sort(), ['AppPlugin', 'HapticsPlugin']);
  assert.deepEqual(json(android + '/capacitor.plugins.json').map(p => p.pkg).sort(), ['@capacitor/app', '@capacitor/haptics']);
  assert(read(gradle).includes(`applicationId "${config.appId}"`));
  assert.match(read(gradle), /versionName gameVersion\b/, 'Android must take its version from package.json');
  assert.match(read(ios + '/PrivacyInfo.xcprivacy'), /NSPrivacyTracking<\/key>\s*<false\/>/);
  assert(project.includes('PrivacyInfo.xcprivacy in Resources'), 'The privacy manifest is not part of the app target');
  const sdk = key => Number(read('android/variables.gradle').match(new RegExp(key + 'SdkVersion = (\\d+)'))?.[1]);
  assert(sdk('compile') >= sdk('target') && sdk('target') >= 36, 'Review the Play target API requirement');
  const deployment = project.match(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+)/)?.[1];
  assert(Number(deployment) >= 16, 'Review iOS deployment target');
  console.log(`${config.appName} ${version} · ${config.appId} · iPhone/iPad ${deployment}+ · Android min ${sdk('min')}, target ${sdk('target')}, compile ${sdk('compile')}`);
  assert.match(read('android/app/src/main/AndroidManifest.xml'), /android:dataExtractionRules=/, 'Android backup needs explicit rules');
}

function checkPayload() {
  const files = readdirSync(join(work, 'dist'), { recursive: true })
    .filter(f => lstatSync(join(work, 'dist', f)).isFile()).sort();
  for (const name of ['index.html', 'privacy.html', 'manifest.webmanifest', 'assets/preload.json',
    'assets/img/screen_title.webp', 'assets/img/ui_wood.webp', 'assets/img/ui_parchment.webp']) {
    assert(files.includes(join(name)), 'Missing web asset ' + name);
  }
  for (const suffix of ['.js', '.css', '.glb', '.woff2', '.mp3']) {
    assert(files.some(f => f.endsWith(suffix)), 'No bundled ' + suffix + ' files');
  }
  let size = 0;
  const hash = createHash('sha256');
  for (const file of files) {
    const data = readFileSync(join(work, 'dist', file));
    size += data.length;
    hash.update(file.split(sep).join('/')).update('\0').update(String(data.length)).update('\0').update(data);
    for (const path of [ios, android]) {
      const copy = readFileSync(join(work, path, 'public', file));
      assert(data.equals(copy), 'Changed web payload in ' + path + '/' + file);
    }
  }
  console.log(`Both shells match all ${files.length} web files (${size} bytes). Payload SHA-256 ${hash.digest('hex')}`);
}

try {
  stage();
  // The committed Xcode project must already carry the game's version (npm run native:sync writes it).
  const committed = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  assert(read(xcode).includes(`MARKETING_VERSION = ${committed};`), 'Run npm run native:sync and commit the version change');
  const config = (await import(pathToFileURL(join(work, 'capacitor.config.ts')))).default;
  assert.equal(config.webDir, 'dist');
  assert(!config.server?.url, 'Remove the remote server URL before packaging');
  const { version } = json('package.json');
  execFileSync('npm', ['run', 'build'], options);
  cap('sync');
  checkProjects(config, version);
  checkPayload();
  if (values.smoke) {
    const { smoke } = await import('./mobile-smoke.mjs');
    await smoke(work, { ios, android });
  }
  console.log('Mobile packaging passed. Native compilation, signing and physical device tests remain open.');
} finally {
  if (values.keep) console.log('Temporary project retained at ' + work);
  else rmSync(work, { recursive: true, force: true });
}
