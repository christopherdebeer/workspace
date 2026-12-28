// The mouse, and the camera that goes with it down among the plants: their plain parts, without a screen.
import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from 'esbuild'; import { fileURLToPath, pathToFileURL } from 'node:url'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const at = (p) => fileURLToPath(new URL(`../client/meadow/${p}`, import.meta.url));
const b = await build({ stdin: { contents: ['mouse/shape', 'mouse/rig', 'mouse/run', 'level', 'camera'].map((m) => `export * from ${JSON.stringify(at(m + '.ts'))};`).join('\n'), resolveDir: at('.'), loader: 'ts' }, bundle: true, format: 'esm', write: false, logLevel: 'error' });
const file = join(mkdtempSync(join(tmpdir(), 'mouse-')), 'm.mjs'); writeFileSync(file, b.outputFiles[0].text); const M = await import(pathToFileURL(file).href);
const near = (a, b2, e, m) => assert.ok(Math.abs(a - b2) <= e, `${m}: ${a}, not ${b2}`);

test('its skin is closed: every edge between two triangles', () => {
  const s = M.skinMesh(), tri = s.index ?? s.indices ?? s.tris, edges = new Map(); assert.ok(tri?.length > 3000);
  for (let i = 0; i < tri.length; i += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const a = tri[i + p], c = tri[i + q], k = a < c ? `${a},${c}` : `${c},${a}`; edges.set(k, (edges.get(k) ?? 0) + 1); }
  assert.equal([...edges.values()].filter((n) => n !== 2).length, 0);
});
test('its eyes are set in its skin, not under it or off it', () => near(M.skinAt(...M.EYE), -.06, .03, 'how deep'));
test('it runs about a long while and stays whole, its feet above the ground and its tail in one piece', () => {
  for (const seed of [1, 2, 3]) { const r = M.createRunner(seed, 0, 0, 0); let way = 0;
    for (let i = 0; i < 3600; i++) { const { x, y } = r.pose; r.step(1 / 60); way += Math.hypot(r.pose.x - x, r.pose.y - y);
      for (const f of r.pose.feet) assert.ok(f.z >= 0 && Number.isFinite(f.x));
      for (let k = 1; k < r.pose.tail.length; k++) assert.ok(Math.hypot(...r.pose.tail[k].map((v, j) => v - r.pose.tail[k - 1][j])) < .012); }
    assert.ok(way > 1.5, `went ${way} m`); assert.ok(M.rig(r.pose).bones.every(Number.isFinite)); }
});
test('sent somewhere, it gets there; it never stands in a rock', () => {
  const r = M.createRunner(4, 0, 0, 2, { blocked: (x, y) => Math.hypot(x - .3, y) < .08 }); r.go([.1, -.5]); let best = 9;
  for (let i = 0; i < 480; i++) { r.step(1 / 60); best = Math.min(best, Math.hypot(r.pose.x - .1, r.pose.y + .5)); assert.ok(Math.hypot(r.pose.x - .3, r.pose.y) >= .08); }
  assert.ok(best < .03, `came within ${best} m`);
});
test('the camera keeps the creature in sight, off the ground, and above a rock behind it', () => {
  for (const [w, h] of [[390, 844], [1280, 720]]) for (const size of [.006, .03]) for (const heading of [0, 2, -2.5]) for (const rock of [0, .12]) {
    const l = M.createLevel(), s = { p: [1, 2, .015], heading, speed: .2, size }; for (let i = 0; i < 90; i++) l.step(1 / 60, s);
    const v = l.view({ width: w, height: h, centre: [0, 0], camH: 1, fovy: 1, tilt: 0, pivot: 0 }, () => rock), eye = M.cameraOf(v).eye, [x, y, d] = M.onScreen(v, [1, 2, .015]);
    assert.ok(eye[2] > .006 && (eye[2] > rock || v.reach < rock), `eye at ${eye[2]} m`); near(x, 0, .05, 'across'); assert.ok(y > -.6 && y < 0 && d > 0, `at ${y} up the screen`); near(Math.hypot(eye[0] - 1, eye[1] - 2, eye[2] - .015), v.reach, v.reach * .1 + 1e-3, 'how far off');
  }
});
test('looking down from above, nothing is different', () => {
  const v = { width: 390, height: 844, centre: [1, 2], camH: 1.6, fovy: 1.08, tilt: 0, pivot: .12 }; assert.deepEqual(M.cameraOf(v).eye, [1, 2, 1.6]); assert.deepEqual(M.cameraOf({ ...v, yaw: 1 }).eye, [1, 2, 1.6]);
});
