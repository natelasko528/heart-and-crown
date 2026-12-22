// Copy the game's version (package.json) into the Xcode project. Android reads package.json itself at build time.
// Runs as part of `npm run native:sync`. HC_BUILD_NUMBER sets the build number, which must rise for every upload
// of the same version; without it the build number already in the project is kept.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
assert.match(version, /^\d+\.\d+\.\d+$/, 'The app stores need a three-part version in package.json');
const file = resolve(root, 'ios/App/App.xcodeproj/project.pbxproj');
let project = readFileSync(file, 'utf8').replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`);
const build = process.env.HC_BUILD_NUMBER;
if (build) {
  assert.match(build, /^\d+$/, 'HC_BUILD_NUMBER must be a whole number');
  project = project.replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`);
}
writeFileSync(file, project);
console.log(`Native version ${version}${build ? ', build ' + build : ''}.`);
