// The meadow's touch field (client/meadow/brush.ts): a stroke parts the plants to either side of it, the push spreads
// to the plants beyond the finger's reach, it all springs back and goes to sleep, brushing again and again flattens the
// plants for a while, and the grid moving with the camera keeps the plants' state with their ground.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './brush';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { createField } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

const dt = 1 / 60, R = .035;
const stroke = (f, x0, y0, x1, y1, n = 30) => { for (let k = 1; k <= n; k++) { f.brush({ from: [x0 + (x1 - x0) * (k - 1) / n, y0 + (y1 - y0) * (k - 1) / n], to: [x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n], radius: R, strength: 1 }, dt); f.step(dt); } };
const run = (f, s) => { for (let t = 0; t < s; t += dt) f.step(dt); };

// a stroke left to right along y = 0 parts the plants: those above lean up, those below lean down
const f = createField(); f.follow(0, 0);
stroke(f, -.2, 0, .2, 0);
const above = f.leanAt(.14, .015), below = f.leanAt(.14, -.015);
assert.ok(above[1] > .2 && below[1] < -.2, `parted: above ${above[1].toFixed(2)}, below ${below[1].toFixed(2)}`);
assert.ok(f.awake && f.energy > 0, 'moving');
// the push spreads beyond the finger's reach (plants touching plants)
run(f, .6);
const beyond = Math.hypot(...f.leanAt(.14, .07));
assert.ok(beyond > .005, `spread beyond its reach (${beyond.toFixed(4)})`);
// it all springs back, overshooting on the way, and goes to sleep
let crossed = false; const y0 = f.leanAt(-.1, .015)[1];
for (let t = 0; t < 1.5; t += dt) { f.step(dt); if (Math.sign(f.leanAt(-.1, .015)[1]) !== Math.sign(y0) && Math.abs(f.leanAt(-.1, .015)[1]) > .002) crossed = true; }
run(f, 20);
assert.ok(!f.awake && f.energy === 0, `settled (${f.energy})`);
assert.deepEqual(f.leanAt(-.05, .015), [0, 0], 'at rest');

// A stroke at the far edge of a wide view still leaves a wake at its world position.
const edge = createField();
stroke(edge, 3.8, -2, 4.2, -2);
assert.ok(edge.leanAt(4.14, -1.985)[1] > .2);

// brushed again and again, it stays flattened longer than brushed once
// (measured once the swing has settled, along the stroke on both sides)
const settled = (f) => { let s = 0, k = 0; for (let x = -.15; x <= .15; x += .01) for (const y of [-.015, .015]) { s += Math.hypot(...f.leanAt(x, y)); k++; } return s / k; };
const once = createField(); once.follow(0, 0); stroke(once, -.2, 0, .2, 0); run(once, 3.5);
const many = createField(); many.follow(0, 0); for (let k = 0; k < 6; k++) stroke(many, k % 2 ? .2 : -.2, 0, k % 2 ? -.2 : .2, 0); run(many, 3.5);
const l1 = settled(once), l6 = settled(many);
assert.ok(l6 > l1 * 1.5, `flattened by brushing again and again (${l6.toFixed(3)} vs ${l1.toFixed(3)})`);

// the grid follows the camera by whole cells, the plants' state with their ground
const g = createField(); g.follow(0, 0); stroke(g, -.2, 0, .2, 0, 10);
const before = g.leanAt(.1, .015), o0 = g.origin;
g.follow(.9, -.7);
assert.notDeepEqual(g.origin, o0, 'moved');
assert.deepEqual(g.leanAt(.1, .015), before, 'kept with its ground');

// same strokes, same field
const a = createField(), b = createField(); a.follow(0, 0); b.follow(0, 0); stroke(a, 0, -.1, .05, .1); stroke(b, 0, -.1, .05, .1);
assert.deepEqual([...a.texels()], [...b.texels()], 'deterministic');
console.log(`meadow brush ok: parted ±${above[1].toFixed(2)} rad, spread ${beyond.toFixed(3)}, overshoot ${crossed}, flattened ${l6.toFixed(3)} vs ${l1.toFixed(3)} rad 3.5 s after`);
