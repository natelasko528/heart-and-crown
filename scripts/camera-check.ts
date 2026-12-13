// npx tsx scripts/camera-check.ts
import assert from 'node:assert/strict';
import { OrthographicCamera, Vector3 } from 'three';
import { app } from '../src/app';
import { active, anchor, centre, density, dragAngles, homeZoom, orbit, pan, pick, project, setAngles, unproject, updateCamera, view, zoom } from '../src/world/view';

type Point = [number, number];
let scenario = '';
function near(actual: number, expected: number, label: string) {
  assert(Math.abs(actual - expected) < 1e-8, `${scenario} ${label} expected ${expected}, got ${actual}`);
}
function same(actual: Point, expected: Point, label: string) {
  near(actual[0], expected[0], label + ' x');
  near(actual[1], expected[1], label + ' y');
}

// Cross-check the HUD against Three's actual matrix math, including points
// above the ground. A forward and inverse pair could agree but both be wrong.
function checkMatrix() {
  const { width, height, yaw, pitch } = view;
  const [x, z] = centre();
  const focus = new Vector3(x, 0, z);
  const w = width / (2 * density()), h = height / (2 * density());
  const camera = new OrthographicCamera(-w, w, h, -h, .05, 160);
  camera.position.setFromSphericalCoords(48, Math.PI / 2 - pitch, yaw).add(focus);
  camera.lookAt(focus);
  camera.updateMatrixWorld();
  for (const heightAboveGround of [0, 1.35]) {
    const point = new Vector3(x - 1.25, heightAboveGround, z + 2.75);
    const screen = project(point.x, point.z, point.y);
    point.project(camera);
    same(screen, [(point.x + 1) * width / 2, (1 - point.y) * height / 2], 'Three projection');
  }
}

// Only the model hit is stubbed. No canvas or WebGL context is needed.
const hit: Point = [9.5, 7.5];
const world: Pick<NonNullable<typeof view.world>, 'pick'> = { pick: () => hit };
Object.assign(view, { world });
let cases = 0;
for (const [width, height, defaultZoom] of [[390, 844, 1.21], [768, 1024, 1.56], [1366, 768, 2.22]]) {
  Object.assign(globalThis, { innerWidth: width });
  Object.assign(view, { width, height });
  assert.equal(homeZoom(), defaultZoom);
  for (const three of [false, true]) {
    app.settings.three = three;
    assert.equal(active(), three);
    for (const [yaw, tilt] of [[0, .59], [.5, .835], [-Math.PI / 2, 1.2], [Math.PI + .3, .94]]) {
      scenario = `${three ? '3D' : '2D'} ${width}×${height} yaw=${yaw} tilt=${tilt}`;
      setAngles(yaw, tilt);
      app.cam.z = 1.1;
      const px = width * .27, py = height * .63;
      const tile: Point = [15.75, 12.25];
      anchor(...tile, px, py);
      same(project(...tile), [px, py], 'off-centre anchor');
      same(unproject(px, py), tile, 'ground inverse');
      same(project(...centre()), [width / 2, height / 2], 'centre');
      same(unproject(...project(4, 19.5)), [4, 19.5], 'world round trip');
      same(project(...unproject(width, 0)), [width, 0], 'screen round trip');
      if (three) checkMatrix();
      same(pick(px, py), three ? hit : tile, 'model selection');
      app.place = { type: 'farm', x: -1, y: -1 };
      same(pick(px, py), tile, 'build on ground');
      app.place = null;
      app.order = { kind: 'hold' };
      same(pick(px, py), tile, 'order on ground');
      app.order = null;

      zoom(px, py, 1.2);
      near(app.cam.z, 1.32, 'wheel scale');
      same(project(...tile), [px, py], 'wheel focus');
      zoom(px + 23, py - 11, .75, -.38, 23, -11);
      near(app.cam.z, .99, 'pinch scale');
      near(view.yaw, three ? yaw - .38 : yaw, 'twist');
      near(view.target, view.yaw, 'twist target');
      same(project(...tile), [px + 23, py - 11], 'moving pinch focus');
      pan(23, -11);
      same(project(...tile), [px, py], 'screen-relative pan');
      for (const [factor, limit] of [[.001, three ? .55 : .34], [1000, three ? 5 : width < 600 ? 1.5 : 2]]) {
        zoom(px, py, factor);
        near(app.cam.z, limit, 'zoom limit');
        same(unproject(px, py), tile, 'clamped zoom focus');
      }
      cases++;
    }
  }
}

scenario = '3D orbit and reset';
app.settings.three = true;
setAngles();
orbit(1);
orbit(0);
near(view.target, .5 + Math.PI / 4, 'keyboard orbit');
near(view.tilt, 1.19, 'tilt preset');
updateCamera(1 / 60);
assert(view.yaw > .5 && view.yaw < view.target && view.pitch > .835 && view.pitch < view.tilt);
dragAngles(-150, 1000);
near(view.target, .5 + Math.PI / 4 - 1.125, 'drag orbit');
near(view.tilt, 1.2, 'upper tilt limit');
dragAngles(0, -1000);
near(view.tilt, .59, 'lower tilt limit');
setAngles();
updateCamera(1);
same([view.yaw, view.pitch], [.5, .835], 'reset cancels motion');
setAngles(2 * Math.PI + .25, .98);
same([view.yaw, view.pitch], [.25, .98], 'saved angles');
setAngles(NaN, -1);
same([view.target, view.tilt], [.5, .835], 'invalid saved angles');
console.log(`Camera checks passed across ${cases} projections, including pinch, pan, picking and reset.`);
