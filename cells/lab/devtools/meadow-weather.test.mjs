// The weather over the meadow (client/meadow/weather.ts): the clouds cover about as much of the ground as the weather
// says, a clear sky none and an overcast one all, their shadows drift on, a visit opens in the sun, and the GPU's
// clouds are the page's (the same numbers in the GLSL).
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './weather';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { WEATHER, cloudsAt, sunlitAt, CLOUDS_GLSL } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

// how much of the ground is in shade, over a big stretch of it
const shade = (cover, t = 0) => {
  const o = cloudsAt(t); let s = 0, n = 0;
  for (let x = -60; x < 60; x += .7) for (let y = -60; y < 60; y += .7) { s += 1 - sunlitAt(x, y, o, cover); n++; }
  return s / n;
};
for (const name of ['fair', 'cloudy']) {
  const got = shade(WEATHER[name]);
  assert.ok(Math.abs(got - WEATHER[name]) < .08, `${name}: about ${WEATHER[name]} in shade (${got.toFixed(3)})`);
}
assert.equal(shade(WEATHER.clear), 0, 'a clear sky: no shade');
assert.equal(shade(WEATHER.overcast), 1, 'overcast: all shade');

// the shadows move: a point's light changes over time, and the field at t + dt is the field at t moved downwind
const at = (t) => [0, 1, 2, 3, 4, 5].map((i) => sunlitAt(i * 1.3, i * .7, cloudsAt(t), .5));
assert.notDeepEqual(at(0), at(20), 'the clouds drift on');
const d = [cloudsAt(1)[0] - cloudsAt(0)[0], cloudsAt(1)[1] - cloudsAt(0)[1]], speed = Math.hypot(...d) / .14;
assert.ok(speed > .3 && speed < 3, `at the pace of clouds' shadows over a meadow (${speed.toFixed(2)} m/s)`);

// a visit (seed 1's start) opens in the sun
let sun = 0;
for (let i = 0; i < 25; i++) sun += sunlitAt(1.81 - .5 + (i % 5) * .25, 4.66 - .8 + Math.floor(i / 5) * .4, cloudsAt(0), WEATHER.fair) / 25;
assert.ok(sun > .9, `the first moments are sunny (${sun.toFixed(2)})`);

// the GLSL is the same field: the same scale, octaves and threshold
for (const k of ['* .55', '* .3', '* .15', 'q * 2.1 + 3.7', 'q * 4.3 + 9.1', '.5 - (cover - .5) * .45', 'thr - .025, thr + .025'])
  assert.ok(CLOUDS_GLSL.includes(k), `the GPU's clouds have ${k}`);
console.log(`weather ok (fair ${shade(WEATHER.fair).toFixed(2)} in shade, cloudy ${shade(WEATHER.cloudy).toFixed(2)}, ${speed.toFixed(2)} m/s, opening sun ${sun.toFixed(2)})`);
