// npm run build && node scripts/e2e-matrix.mjs
// By default cover both an explicit 2D run and fallback after WebGL refusal.
// VIEW=3d runs both journeys using the 3D camera. VIEW=2d or fallback isolates one renderer.
// CHROME_PATH, DIST, PORT (first of two), and OUT can override the defaults.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = process.env.OUT || mkdtempSync(join(tmpdir(), 'hearth-e2e-'));
const port = Number(process.env.PORT || 4370);
console.log('E2E screenshots', out);
const cases = [
  { INPUT: 'touch', VW: 390, VH: 844, DPR: 2 },
  { INPUT: 'mouse', VW: 1366, VH: 768, DPR: 1 },
];
const run = (device, i) => new Promise((resolve, reject) => {
  const VIEW = process.env.VIEW || (device.INPUT === 'mouse' ? 'fallback' : '2d');
  console.log(device.INPUT, 'view', VIEW);
  const child = spawn(process.execPath, ['scripts/qa.mjs', 'scripts/e2e.mjs'], {
    env: { ...process.env, ...device, VIEW, PORT: port + i, OUT: join(out, device.INPUT) },
    stdio: 'inherit',
  });
  child.on('error', reject);
  child.on('exit', (code, signal) => {
    if (code !== 0) {
      console.error(device.INPUT, 'journey failed', signal || code);
      process.exitCode = 1;
    } else console.log(device.INPUT, 'journey passed');
    resolve();
  });
});
// SwiftShader uses the CPU for rasterization. Give each 3D journey its own turn.
if (process.env.VIEW === '3d') {
  for (const [i, device] of cases.entries()) await run(device, i);
} else await Promise.all(cases.map(run));
