// The butterflies' wing maps (client/meadow/wings.ts): the distances are distances (they change no faster than you
// move), each wing is one sound shape of a sensible size, its spots lie on it, and its forewing lies over the front of
// its hindwing with no gap to see the flower through.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export { bakeWings } from './wings';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { bakeWings } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const N = 128, t0 = performance.now(), { data, box, marks } = bakeWings(N), ms = performance.now() - t0;
const names = ['white', 'blue', 'copper'].flatMap((k) => [`${k} fore`, `${k} hind`]), said = [];
const at = (m, x, y) => {   // (the map's nearest texel; past the map, outside)
  const i = Math.floor((x - box[m * 4]) / box[m * 4 + 2] * N), j = Math.floor((y - box[m * 4 + 1]) / box[m * 4 + 2] * N);
  return i < 0 || j < 0 || i >= N || j >= N ? [9, 9, 0, 9] : data.subarray(((m * N + j) * N + i) * 4, ((m * N + j) * N + i) * 4 + 4);
};
for (let m = 0; m < 6; m++) {
  const h = box[m * 4 + 2] / N, len = box[m * 4 + 3], T = (i, j, c) => data[((m * N + j) * N + i) * 4 + c];
  let area = 0, far = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    for (let c = 0; c < 4; c++) assert.ok(Number.isFinite(T(i, j, c)), `${names[m]}: a number everywhere`);
    if (i) assert.ok(Math.abs(T(i, j, 0) - T(i - 1, j, 0)) <= h * 1.001 && Math.abs(T(i, j, 1) - T(i - 1, j, 1)) <= h * 1.001, `${names[m]}: a true distance`);
    assert.ok(T(i, j, 2) >= 0 && T(i, j, 2) <= len + 1e-4);
    if (!i || !j || i === N - 1 || j === N - 1) assert.ok(T(i, j, 0) > 0, `${names[m]}: whole inside its map`);
    if (T(i, j, 0) < 0) { area += h * h; const x = box[m * 4] + (i + .5) * h, y = box[m * 4 + 1] + (j + .5) * h; far = Math.max(far, Math.hypot(x, y)); assert.ok(y > -.03, `${names[m]}: on its own side of the body`); assert.ok(Math.max(Math.abs(x), y) < 1.25, `${names[m]}: on its card (LIFE_VS)`); }
    if (T(i, j, 3) < 0) assert.ok(T(i, j, 0) < .08, `${names[m]}: its spots on the wing`);   // (one may run off the edge, which trims it: the white's dark tip)
  }
  assert.ok(area > .25 && area < .95 && marks[m * 4] < marks[m * 4 + 1], `${names[m]}: area ${area.toFixed(2)}`);
  said.push(`${names[m]} ${area.toFixed(2)}`);
}
// (going round from the forewing back to the hindwing, a third to two thirds of the way out, no gap between them)
for (let s = 0; s < 3; s++) for (let r = .3; r < .56; r += .02) {
  let was = false, gap = 0, seen = false;
  for (let a = .7; a < 2.6; a += .01) {
    const x = .15 + r * Math.cos(a), y = r * Math.sin(a), on = Math.min(at(s * 2, x, y)[0], at(s * 2 + 1, x, y)[0]) < 0;
    if (on) { if (seen && !was) assert.ok(gap < 2, `${names[s * 2]}: a gap behind it, ${r.toFixed(2)} out`); seen = true; gap = 0; } else gap++;
    was = on;
  }
  assert.ok(seen);
}
console.log(`meadow wings ok: ${said.join(', ')} (card units²); baked at ${N} in ${ms.toFixed(0)} ms`);
