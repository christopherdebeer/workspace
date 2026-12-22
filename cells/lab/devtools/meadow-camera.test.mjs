// The meadow's camera (client/meadow/camera.ts) and light (light.ts). Straight down the camera is the plain one it always
// was; tilted, what it looks at stays in the middle and as far off, a screen point and the ground under it go there and
// back, and no tile with anything in view is left out. The light: day unless asked, the same all day, over smoothly to
// golden hour and dusk, the sun lower and yellower, then gone.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './camera'; export * from './light';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { maxCameraHeight, cameraOf, onPlane, onScreen, farOf, runsOn, groundBox, boxSeen, nearestOf, dot3, lightAt, hourOf, exposureOf, TIMES, later, DAWN, DARK } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const D = Math.PI / 180, view = (tilt, o = {}) => ({ width: 390, height: 844, centre: [3, -2], camH: 1.6, fovy: 38 * D, tilt: tilt * D, pivot: .25, ...o });
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m} (${a} for ${b})`);

// straight down: over the centre at its height, whatever the pivot; the screen's edges where they always were
{ const c = cameraOf(view(0, { pivot: .5 })); assert.deepEqual(c.eye, [3, -2, 1.6]); assert.deepEqual(c.fwd.map((x) => x + 0), [0, 0, -1]);
  const t = Math.tan(19 * D) * (1.6 - .3), p = onPlane(view(0), 1, 1, .3); near(p[0], 3 + t * 390 / 844, 1e-9, 'the right edge'); near(p[1], -2 + t, 1e-9, 'the top edge'); }

// At the widest setting, both the normal view and the study constrain the work across screen shapes and angles.
for (const study of [false, true]) for (const width of [390, 960, 1800]) for (const tilt of [0, 15, 48, 80]) {
  const v = view(tilt, { width, height: 844 }), budget = study ? 48 : 12, roof = study ? 8 : 6;
  v.camH = maxCameraHeight(v, study);
  assert.ok(v.camH > .74 && v.camH <= roof);
  const overhead = (2 * Math.tan(v.fovy / 2) * v.camH) ** 2 * v.width / v.height;
  if (!tilt) near(v.camH, Math.min(roof, Math.sqrt(budget / overhead) * v.camH), 1e-6, 'full overhead range');
  else {
    const b = groundBox(v, farOf(v));
    assert.ok((b[2] - b[0]) * (b[3] - b[1]) <= budget + 1e-6);
    const p = onPlane(v, 0, 0, v.pivot);
    near(p[1], v.centre[1], 1e-9, 'a distant tilted pivot stays under the pointer');
  }
}

let tiles = 0;
for (const tilt of [0, 20, 45, 65, 80]) for (const o of [{}, { camH: .74, fovy: 9 * D, pivot: .5 }, { width: 1280, height: 800, camH: 1.1 }]) {
  const v = view(tilt, o), c = cameraOf(v), at = [v.centre[0], v.centre[1], v.pivot], name = `tilt ${tilt}, ${v.width} wide, ${v.camH} m`;
  const [mx, my, md] = onScreen(v, at); near(mx, 0, 1e-9, `${name}: in the middle`); near(my, 0, 1e-9, `${name}: in the middle`); near(md, v.camH - v.pivot, 1e-9, `${name}: as far off`);
  assert.ok(c.eye[2] > 0, `${name}: above the ground`);
  for (const [nx, ny] of [[0, 0], [.7, -.8], [-1, -.3]]) { const p = onPlane(v, nx, ny, .15), q = onScreen(v, [...p, .15]); near(q[0], nx, 1e-6, `${name}: there and back`); near(q[1], ny, 1e-6, `${name}: there and back`); }
  if (!tilt) continue;
  // (no tile with a visible point is left out, nor out of the box of ground looked through)
  const far = farOf(v), box = groundBox(v, far), T = .25;
  for (let i = 0; i < 4000; i++) {
    const r = (k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    const p = [box[0] - 1 + r(1) * (box[2] - box[0] + 2), box[1] - 1 + r(2) * (box[3] - box[1] + 2), r(3) * .75], [x, y, d] = onScreen(v, p);
    if (Math.abs(x) > 1 || Math.abs(y) > 1 || d < .05 || d > far) continue;
    tiles++;
    assert.ok(p[0] > box[0] - .01 && p[0] < box[2] + .01 && p[1] > box[1] - .01 && p[1] < box[3] + .01, `${name}: in the box`);
    const t = [Math.floor(p[0] / T) * T, Math.floor(p[1] / T) * T], b = [t[0], t[1], t[0] + T, t[1] + T];
    assert.ok(boxSeen(c, b, far, 0), `${name}: its tile is drawn`); assert.ok(nearestOf(c, b) <= d + 1e-9, `${name}: and no nearer than its nearest`);
  }
  // (a bound on what is drawn)
  let n = 0; for (let x = Math.floor(box[0] / T); x <= box[2] / T; x++) for (let y = Math.floor(box[1] / T); y <= box[3] / T; y++) if (boxSeen(c, [x * T, y * T, (x + 1) * T, (y + 1) * T], far, .16)) n++;
  assert.ok(n < 230, `${name}: not too many tiles (${n})`);
}
assert.ok(!runsOn(view(30), farOf(view(30))) && runsOn(view(75), farOf(view(75))), 'the view runs on past the meadow only when tilted far');

// the light
assert.equal(hourOf(null), TIMES.day); assert.equal(hourOf('dusk'), 21); assert.equal(hourOf('18.5'), 18.5); assert.equal(hourOf('nonsense'), TIMES.day);
assert.deepEqual(exposureOf(null), [null, 0]); assert.deepEqual(exposureOf('flowers'), [1, 0]); assert.deepEqual(exposureOf('eye'), [0, 0]); assert.deepEqual(exposureOf('-1.5'), [null, -1.5]);
const day = lightAt(TIMES.day), golden = lightAt(TIMES.golden), dusk = lightAt(TIMES.dusk), high = (l) => Math.asin(l.dir[2]) / D, bright = (l) => l.sun[0] + l.sun[1] + l.sun[2];
assert.deepEqual(lightAt(14.6), day); assert.equal(day.key, 0); near(high(day), 56.9, .5, 'the day’s sun is where it was');
assert.ok(high(golden) < 35 && golden.sun[2] / golden.sun[0] < .3, 'golden hour: a low, yellow sun'); assert.ok(bright(dusk) < bright(day) * .15 && dusk.key > .5, 'dusk: hardly any, exposed for the flowers');
const dawn = lightAt(TIMES.dawn), up = lightAt(6.2), night = lightAt(1);
assert.ok(up.dir[0] > .3 && golden.dir[0] < -.3 && high(lightAt(11.8)) > high(day) && high(up) < 40, 'the sun comes up on the right, goes over, and down on the left');
assert.ok(bright(dawn) < bright(up) * .6 && bright(night) < bright(dusk), 'dawn before the sun, and the night darker than dusk');
// a day by itself: ten minutes from first light to dark, the night a few seconds, slowest at the ends of the day
{ const go = (from, to, m = 10) => { let h = from, t = 0; while (((to - h) % 24 + 24) % 24 > .1 && t < 9999) { h = later(h, 1 / 60, m); t += 1 / 60; } return t; };
  near(go(DAWN, DARK), 600, 15, 'ten minutes'); near(go(DAWN, DARK, 4), 240, 8, 'or four'); assert.ok(go(DARK, DAWN) < 25 && go(5, 6) > 40 && go(12, 13) < 25); assert.equal(later(14, 1, 0), 14); }
for (let h = 0; h < 24; h += .05) {
  const a = lightAt(h), b = lightAt((h + .05) % 24); near(dot3(a.dir, a.dir), 1, 1e-9, 'a direction');
  for (const k of ['sun', 'sky', 'leafy']) for (let i = 0; i < 3; i++) near(a[k][i], b[k][i], .25, `no jump in ${k} at ${h.toFixed(2)}`);
}
console.log(`meadow camera and light ok: ${tiles} points in view, all in tiles drawn`);
