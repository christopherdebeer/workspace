// What the hour, the clouds and the wind do to the meadow's life (client/meadow/day.ts, life.ts): flowers shut toward evening, each kind in
// its own way; the insects thin out; butterflies sit out a cloud with their wings shut, and bask as it passes; gusts carry them; flowers run dry and fill again.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const dir = new URL('../client/meadow/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './life'; export * from './day'; export { later } from './light'; export { growMeadow, ecology } from './meadow';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const { createLife, growMeadow, ecology, shutOf, lateOf, about, later, DAY_GLSL } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));

// ── the flowers ──
const [COSMOS, SCARLET, GOLDEN, FORGET, , PURPLE, CHAMOMILE] = [0, 1, 2, 3, 4, 5, 6], heads = Array.from({ length: 200 }, (_, i) => lateOf(i / 200));
const mean = (sp, h, c = 0) => heads.reduce((s, l) => s + shutOf(sp, l, h, c), 0) / heads.length;
for (let sp = 0; sp < 7; sp++) for (const h of [12, 14, 17.5]) assert.equal(mean(sp, h), 0, 'all open by day');
for (const sp of [SCARLET, GOLDEN, CHAMOMILE]) { assert.ok(mean(sp, 21.2) > .97, 'shut by dark'); for (let h = 17; h < 22; h += .1) assert.ok(mean(sp, h + .1) >= mean(sp, h)); }
assert.ok(mean(COSMOS, 22) === 0 && mean(FORGET, 22) === 0 && mean(PURPLE, 22) > .2 && mean(PURPLE, 22) < .5);
{ const at = heads.map((l) => shutOf(GOLDEN, l, 19.2, 0)); assert.ok(Math.max(...at) - Math.min(...at) > .5, 'not all at once'); }
assert.ok(mean(GOLDEN, 14, 1) > .2 && mean(GOLDEN, 14, .55) === 0, 'part shut under a sky all cloud');
assert.equal((DAY_GLSL.match(/vec4\(/g) ?? []).length, 7);
// (and open in the morning, the scarlet first, the golden last)
for (const sp of [SCARLET, GOLDEN, CHAMOMILE]) { assert.ok(mean(sp, 4) > .99 && mean(sp, 0) > .99 && mean(sp, 9.6) === 0); for (let h = 3; h < 10; h += .1) assert.ok(mean(sp, h + .1) <= mean(sp, h)); }
assert.ok(mean(SCARLET, 7) < mean(CHAMOMILE, 7) && mean(CHAMOMILE, 7) < mean(GOLDEN, 7), 'one kind after another');
assert.ok([0, 1, 2, 3].every((k) => about(k, 3, 0, 1) === 0 && about(k, 10, 0, 1) === 1) && about(1, 6, 0, 1) > about(0, 6.9, 0, 1), 'a bumblebee is first out');
// ── how many are about ──
for (const k of [0, 1, 2, 3]) { assert.equal(about(k, 14, .32, 1), 1, 'an ordinary afternoon'); assert.equal(about(k, 22, 0, 1), 0); assert.ok(about(k, 14, 1, 1) < 1 && about(k, 14, 0, 3) < 1); }
assert.ok(about(3, 19.2, 0, 1) < about(2, 19.2, 0, 1) && about(2, 19.2, 0, 1) < about(0, 19.2, 0, 1) && about(0, 20, 0, 1) < about(1, 20, 0, 1), 'butterflies, hoverflies, honeybees, bumblebees');

// ── a bed of wildflowers, an insect followed over it ──
const T = .25, dt = 1 / 30, e = ecology(1);
let bed = { w: 0 }; for (let x = -12; x <= 12; x += .5) for (let y = -12; y <= 12; y += .5) { const w = e.weights(x, y)[2]; if (w > bed.w) bed = { x, y, w }; }
const grown = new Map(), tileOf = (i, j) => { const k = `${i},${j}`; if (!grown.has(k)) grown.set(k, growMeadow(1, [i * T, j * T, (i + 1) * T, (j + 1) * T], 1, [i, j])); return grown.get(k); };
function world(seed = 1, kind = null) {
  const life = createLife(seed), have = new Set(), cam = [bed.x, bed.y], w = { life, id: -1, time: 0, cam };
  w.step = (s, more = {}, each) => {
    let got;
    for (let n = Math.round(s / dt); n > 0; n--) {
      const rect = [cam[0] - .3, cam[1] - .55, cam[0] + .3, cam[1] + .55];
      for (let i = Math.floor((rect[0] - .3) / T); i <= Math.floor((rect[2] + .3) / T); i++) for (let j = Math.floor((rect[1] - .3) / T); j <= Math.floor((rect[3] + .3) / T); j++) if (!have.has(`${i},${j}`)) { have.add(`${i},${j}`); life.addTile(`${i},${j}`, tileOf(i, j)); }
      got = life.step({ time: w.time, dt, rect, camH: 1, finger: [0, 0, 0, 0], wind: .6, windDir: [1, 0], lean: () => [0, 0], hour: 14, cover: 0, sun: () => 1, ...more }); w.time += dt;
      if (w.id >= 0) { const p = life.where(w.id)?.p; assert.ok(p && p.every(Number.isFinite), 'the one followed is still there'); cam[0] += (p[0] - cam[0]) * .1; cam[1] += (p[1] - cam[1]) * .1; const o = got.followedRow * 20; each?.(got.data.subarray(o, o + 20), w.time); }
    }
    return got;
  };
  w.step(2); if (kind !== null) { w.id = life.welcome(cam[0], cam[1], kind); life.hold(w.id); }
  return w;
}
const insects = (w) => w.life.census().at.filter((a) => a[0] !== 'seed').length;

// ── a cloud comes over a butterfly: it settles, shuts its wings, and stays; the sun comes back, and it spreads them before it is off ──
let sat = 0, opened = 0, flights = [0, 0];
for (const seed of [1, 2, 3, 4, 5, 6]) {
  const w = world(seed, 3 + seed % 3);
  w.step(20, {}, (d) => { if (d[6] < 1) flights[0] += dt; });
  w.step(4, { sun: () => 0 });
  let still = 0, shut = 0; w.step(8, { sun: () => 0 }, (d) => { if (d[6] === 1) { still += dt; if (d[5] > 1.2) shut += dt; } else flights[1] += dt; });
  if (still > 7 && shut > 5.5) sat++;
  const on = w.life.list().find((b) => b.id === w.id).on; let least = 9, stayed = 0; w.step(3, {}, (d) => { if (d[6] === 1) { stayed += dt; least = Math.min(least, d[5]); } });
  if (on && stayed > 2 && least < .75) opened++;
}
assert.ok(sat >= 5, `under a cloud they sit, wings shut (${sat} of 6)`); assert.ok(opened >= 5, `then bask (${opened} of 6)`);
assert.ok(flights[0] / 120 > .2 && flights[1] / 48 < .15, `in the air ${(flights[0] / 1.2).toFixed(0)}% of the time in the sun, ${(flights[1] / .48).toFixed(0)}% under a cloud`);
// (but not for ever)
{ const w = world(1, 3); w.step(4, { sun: () => 0 }); let up = 0; w.step(60, { sun: () => 0 }, (d) => { if (d[6] < 1) up += dt; }); assert.ok(up > 1 && up < 30, `a long cloud: ${up.toFixed(0)} s of 60 in the air`); }

// ── evening: fewer and fewer, and the butterfly goes to sleep on a flower that stays open ──
{
  const w = world(1), day = insects(w); w.step(25, { hour: 19.6 }); const eve = insects(w); w.step(25, { hour: 21.9 }); const night = w.life.census().at.filter((a) => a[0] !== 'seed');
  assert.ok(day >= 5 && eve < day && night.length <= 2 && night.every((a) => a[4] === 'perch'), `${day} by day, ${eve} toward sunset, ${night.length} at night`);
  const s = world(2, 4); s.step(25, { hour: 21.5 }); let still = 0; s.step(60, { hour: 21.5 }, (d) => { if (d[6] === 1 && d[5] > 1.2) still += dt; }); assert.ok(still > 59, `asleep (${still.toFixed(0)} s of 60)`);
  s.step(15); let up = 0; s.step(15, {}, (d) => { if (d[6] < 1) up += dt; }); assert.ok(up > 1, 'and awake by day');
}
// ── a whole day goes by (in four minutes), a butterfly followed all through it: about by day, asleep all night, and up again ──
{
  const w = world(2, 4), h = { v: 14 }, up = {}, all = {}, seen = {}; let t = 0;
  while (t < 252) {
    h.v = later(h.v, .1, 4); t += .1; const k = Math.floor(h.v / 2) * 2;
    w.step(.1, { hour: h.v }, (d) => { all[k] = (all[k] ?? 0) + 1; if (d[6] < 1) up[k] = (up[k] ?? 0) + 1; }); seen[k] = Math.max(seen[k] ?? 0, insects(w));
  }
  const share = (k) => (up[k] ?? 0) / all[k]; assert.ok(share(14) > .1 && share(20) < .4 && (share(4) === 0) && (share(10) + share(12)) > .15, `in the air: ${JSON.stringify(Object.fromEntries(Object.keys(all).map((k) => [k, +share(k).toFixed(2)])))}`);
  assert.ok(seen[4] <= 3 && seen[10] >= 5 && seen[14] >= 5, `insects through the day: ${JSON.stringify(seen)}`);
}
// ── a wind: those in the air are carried, and make for a flower; fewer about ──
{
  // (how much farther upwind it faces than it goes: the wind blows toward +x)
  const upwind = (wind) => { let sum = 0, t = 0; for (const seed of [1, 2, 3, 4]) { const w = world(seed, 0); let last = null; w.step(30, { wind }, (d) => { if (last && d[6] === 0) { const x = d[0] - last[0], y = d[1] - last[1], v = Math.hypot(x, y); if (v > .004) { sum += x / v - Math.cos(d[3]); t++; } } last = [d[0], d[1]]; }); } return sum / t; };
  const calm = upwind(.05), windy = upwind(2.4); assert.ok(windy > calm + .08, `it heads up into it (${calm.toFixed(2)} → ${windy.toFixed(2)})`);
  const c = world(1), b = world(1); c.step(25); b.step(25, { wind: 3 }); assert.ok(insects(b) < insects(c), `a gale: ${insects(b)}, a breeze: ${insects(c)}`);
}
// ── nectar: a visit takes some, it fills again, and a tile let go remembers ──
{
  const w = world(1); w.step(40);
  const all = w.life.nectar(), low = all.filter((h) => h.n < .2).length; assert.ok(low >= 2, `some are nearly dry (${low} of ${all.length})`);
  const dry = all.reduce((a, b) => (b.n < a.n ? b : a)), [i, j] = [Math.floor(dry.x / T), Math.floor(dry.y / T)];
  const key = [...grown.keys()].find((k) => w.life.nectar(k).some((h) => h.x === dry.x && h.y === dry.y)); assert.ok(key, `${i},${j}`);
  w.life.dropTile(key); w.life.addTile(key, grown.get(key)); assert.ok(Math.abs(w.life.nectar(key).find((h) => h.x === dry.x && h.y === dry.y).n - dry.n) < 1e-6, 'remembered');
}
console.log(`meadow day ok: butterflies in the air ${(flights[0] / 1.2).toFixed(0)}% in the sun, ${(flights[1] / .48).toFixed(0)}% under a cloud`);
