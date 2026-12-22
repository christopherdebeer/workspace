// A near head's own petals (client/meadow/shaders.ts PETAL_GLSL, PETAL_VS): each petal's mesh, a strip 5 cells along
// and 4 across shaped to its outline's half-width, must hold all of its outline (petalD, the same the card cuts), for
// every kind, length and width a petal can have, or a petal would be clipped straight. (A port of the GLSL here: the
// shader source is checked to still say the same.)
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export { PETAL_GLSL, PETAL_VS } from './shaders';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { PETAL_GLSL, PETAL_VS } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
for (const s of ['hw = max(hw, petalHalf(clamp(s + j * ds, s0, s1), L, w, shape));', 'hw = hw * 1.05 + .03;', 'float s0 = .02, s1 = petalReach(L, w, shape) + .02']) assert.ok(PETAL_VS.includes(s), `PETAL_VS: ${s}`);
for (const s of ['return shape > .5 && shape < 1.5 ? .56 * L + W : L * 1.06;', 'float w = W * pow(max(sin(3.14159 * t), 0.), .65) * (1. - .25 * t);', 'd = length(vec2(along - .56 * L, across)) - W;']) assert.ok(PETAL_GLSL.includes(s), `PETAL_GLSL: ${s}`);

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function petalD(along, across, L, W, shape, tv) {
  const t = clamp(along / L, 0, 1); let d;
  if (shape < .5) {
    const w = (W * t ** .85 * Math.sqrt(Math.max(1 - t ** 9, 0)) + .015) * (1 + .035 * Math.sin(t * 19 + tv * 40)), x = across / W;
    d = Math.max(Math.abs(across) - w, along - (L - (.05 + .05 * tv) * (.5 - .5 * Math.cos(x * 9.4 + .3 * Math.sin(tv * 17))) - .012 * (.5 - .5 * Math.cos(x * 18.8))));
  } else if (shape < 1.5) d = Math.hypot(along - .56 * L, across) - W;
  else if (shape < 2.5) { const w = W * smooth(-.02, .3, t) * Math.sqrt(Math.max(1 - t ** 10, 0)); d = Math.max(Math.abs(across) - w, along - (L - .05 * (.5 - .5 * Math.cos(across / W * 9.4)))); }
  else { const w = W * Math.max(Math.sin(Math.PI * t), 0) ** .65 * (1 - .25 * t); d = Math.max(Math.abs(across) - w, along - L); }
  return Math.max(d, -along + .02);
}
function petalHalf(s, L, W, shape) {
  const t = s / L, c = clamp(t, 0, 1);
  if (shape < .5) return W * c ** .85 * Math.sqrt(Math.max(1 - c ** 9, 0)) + .015;
  if (shape < 1.5) { const u = s - .56 * L; return u < 0 ? W : Math.sqrt(Math.max(W * W - u * u, 0)); }
  if (shape < 2.5) return W * smooth(-.02, .3, t) * Math.sqrt(Math.max(1 - c ** 10, 0));
  return W * Math.max(Math.sin(Math.PI * c), 0) ** .65 * (1 - .25 * t);
}
const reach = (L, W, shape) => (shape > .5 && shape < 1.5 ? .56 * L + W : L * 1.06);
// species: [name, shape, W]
const KINDS = [['cosmos', 0, .33], ['scarlet', 1, .36], ['golden', 2, .135], ['purple', 3, .34], ['chamomile', 2, .12]];
let worst = Infinity, n = 0;
for (const [name, shape, W] of KINDS) for (const L of [.36, .6, .8, 1.1]) for (const wk of [.82, 1.18]) for (const tv of [0, .3, .7, 1]) {
  const w = W * wk, s0 = .02, s1 = reach(L, w, shape) + .02;
  // the mesh's edge across, between its 6 rows (the strip is straight between them)
  const ds = (s1 - s0) / 5, rows = [0, 1, 2, 3, 4, 5].map((i) => { const s = s0 + ds * i; return [s, Math.max(...[-1, -.5, 0, .5, 1].map((j) => petalHalf(clamp(s + j * ds, s0, s1), L, w, shape))) * 1.05 + .03]; });
  const edge = (s) => { const i = Math.min(4, Math.floor((s - s0) / (s1 - s0) * 5)), f = (s - rows[i][0]) / (rows[i + 1][0] - rows[i][0]); return rows[i][1] + (rows[i + 1][1] - rows[i][1]) * f; };
  for (let a = 0; a <= 1.3; a += .004) for (let c = -.6; c <= .6; c += .004) {
    if (petalD(a, c, L, w, shape, tv) >= 0) continue;
    n++;
    assert.ok(a >= s0 && a <= s1, `${name}: inside its reach (${a.toFixed(3)} of ${s0}…${s1.toFixed(3)})`);
    const room = edge(a) - Math.abs(c); worst = Math.min(worst, room);
    assert.ok(room > 0, `${name} L ${L} w ${w.toFixed(3)}: the mesh holds its outline (${a.toFixed(3)}, ${c.toFixed(3)} by ${room.toFixed(4)})`);
  }
}
console.log(`meadow petals ok: ${n} points inside petals, all within their meshes (the closest ${worst.toFixed(3)} head radii inside the edge)`);
