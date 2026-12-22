// The weather over the meadow (client/meadow/weather.ts): the clouds cover about as much of the ground as the weather
// says, a clear sky none and an overcast one all, their shadows drift on, a visit opens in the sun, and the GPU's
// clouds are the page's (the same numbers in the GLSL). Gust fronts sweep through downwind at their pace, now and then,
// and a gust sent crosses the screen soon after.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './weather';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { WEATHER, cloudsAt, sunlitAt, CLOUDS_GLSL, frontsAt, frontWarp, swayAt, FRONT_C, FRONT_P, FRONTS_GLSL } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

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
assert.ok(speed > .08 && speed < .3, `slow across a view a metre or two wide (${speed.toFixed(2)} m/s)`);

// a visit (seed 1's start) opens in the sun
let sun = 0;
for (let i = 0; i < 25; i++) sun += sunlitAt(1.81 - .5 + (i % 5) * .25, 4.66 - .8 + Math.floor(i / 5) * .4, cloudsAt(0), WEATHER.fair) / 25;
assert.ok(sun > .9, `the first moments are sunny (${sun.toFixed(2)})`);

// the GLSL is the same field: the same scale, octaves and threshold
for (const k of ['* .55', '* .3', '* .15', 'q * 2.1 + 3.7', 'q * 4.3 + 9.1', '.5 - (cover - .5) * .45', 'thr - .025, thr + .025'])
  assert.ok(CLOUDS_GLSL.includes(k), `the GPU's clouds have ${k}`);

// gust fronts: at a point a front arrives quickly and eases off; most come, some don't
const up = [0, 1], none = [0, 0, 0];
const at0 = (t) => frontsAt(0, 0, t, up, 1, none)[0];
let peaks = 0, quiet = 0;
for (let t = 0; t < 140; t += .05) { const f = at0(t); if (f > .4 && at0(t - .05) <= .4) peaks++; if (f < .05) quiet += .05; }
assert.ok(peaks >= 8 && peaks <= 20, `fronts every 7 to 18 s (${peaks} in 140 s)`);
assert.ok(quiet > 30, `and quiet between them (${quiet.toFixed(0)} s of 140)`);
// they travel downwind at FRONT_C: the push at (0, 0) at t is at (0, 2) at t + 2 / C
let same = 0, n = 0;
for (let t = 0; t < 60; t += .37) { const a = frontsAt(0, 0, t, up, 1, none)[0], b = frontsAt(0, 2, t + 2 / FRONT_C, up, 1, none)[0]; same += Math.abs(a - b); n++; }
assert.ok(same / n < .01, `fronts travel downwind at ${FRONT_C} m/s (${(same / n).toFixed(4)})`);
// no wind, no fronts
assert.equal(frontsAt(0, 0, 7.3, up, 0, none)[0], 0, 'no wind: no fronts');
// a gust sent from 1.5 m upwind of a point (its line held there) reaches it about 1.5 / C later, strongly, and is gone
const g = [10, -1.5 + frontWarp(0, 10), 1.6], sent = (t) => frontsAt(0, 0, t, up, 0, g)[0];
assert.ok(sent(10 + 1.5 / FRONT_C - .05) < .01, 'a gust sent: not there before its front');
const peak = Math.max(...Array.from({ length: 16 }, (_, i) => sent(10 + 1.5 / FRONT_C + i * .03)));
assert.ok(peak > 1, `then strong (${peak.toFixed(2)})`);
assert.ok(sent(10 + 1.5 / FRONT_C + 8) < .05, 'and eased off after a few seconds');
for (const k of [`/ ${FRONT_C.toFixed(1)}`, `/ ${FRONT_P.toFixed(1)}`, 'hash11(n * 7.31 + 2.)', 'smoothstep(.1, .5', '(.35 + .65 * smoothstep(-.5, .5', '.4 * exp(-t * 1.6) + .6 * exp(-t * .5)', 'sin(c * .29 + uTime * .043)'])
  assert.ok(FRONTS_GLSL.includes(k), `the GPU's fronts have ${k}`);

// where the wind has a head (the lens focuses on it there): some centimetres downwind; calm, it hardly moves; its foot, not at all
const pl = [6.5, -.3, 1.2, 1.1], wd = [Math.cos(2.3), Math.sin(2.3)], len = (v) => Math.hypot(...v);
let far = 0, down = 0, calm = 0;
for (let t = 0; t < 60; t += .5) { const s = swayAt(pl, .45, t, wd, 1, none); far = Math.max(far, len(s)); down += (s[0] * wd[0] + s[1] * wd[1]) / 120; calm = Math.max(calm, len(swayAt(pl, .45, t, wd, 0, none))); }
assert.ok(far > .03 && far < .16, `a tall head moves some centimetres: ${far}`);
assert.ok(down > .01, `downwind: ${down}`);
assert.ok(calm < .006, `calm: ${calm}`);
assert.equal(len(swayAt(pl, 0, 6, wd, 1, none)), 0);

console.log(`weather ok (fronts: ${peaks} in 140 s, a sent gust ${peak.toFixed(2)}; fair ${shade(WEATHER.fair).toFixed(2)} in shade, cloudy ${shade(WEATHER.cloudy).toFixed(2)}, ${speed.toFixed(2)} m/s, opening sun ${sun.toFixed(2)})`);
