// The meadow's sound (client/meadow/song.ts, sound.ts): the birds' songs are notes, so they are tested as notes; then the whole is played into a file, unheard, and measured.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

const dir = new URL('../client/meadow/', import.meta.url).pathname;
const bundle = async (contents, format = 'esm') => (await build({ stdin: { contents, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format, globalName: 'M' })).outputFiles[0].text;
const M = await import('data:text/javascript;base64,' + Buffer.from(await bundle("export * from './song'; export { humOf, windOf } from './sound'; export { seeded } from '../kit/rng'; export * from './life';")).toString('base64'));

// ── ten minutes of birds at an hour, asked for half a second at a time, as the page does ──
const listen = (hour, more = {}, seed = 1, minutes = 10) => {
  const chorus = M.createChorus(M.seeded(seed)), out = [];
  for (let t = 0; t < minutes * 60; t += .5) out.push(...chorus(t, t + .5, { hour, cover: 0, wind: 1, ...more }));
  return out;
};
const rate = (...a) => listen(...a).length / 10;
const day = rate(14), golden = rate(19.5), dusk = rate(21), late = rate(22), cloudy = rate(19.5, { cover: 1 }), blowing = rate(19.5, { wind: 3 });
assert.ok(day > 1 && day < 5, `the afternoon: ${day} songs a minute`);
assert.ok(golden > day * 1.8 && golden < 30, `toward sunset: ${golden}`);
assert.ok(late > 0 && late < dusk && dusk > day, `dusk ${dusk}, then ${late}`);
assert.ok(cloudy < golden && blowing < golden, `under cloud ${cloudy}, in a wind ${blowing}`);
// they leave off one by one, a robin last
assert.ok(new Set(listen(19.5).map((s) => s.bird)).size >= 7);
assert.deepEqual([...new Set(listen(22, {}, 3, 20).map((s) => s.bird))].sort(), ['blackbird', 'robin']);
const last = [...M.BIRD_NAMES].sort((a, b) => M.awake(a, 21.3) - M.awake(b, 21.3)); assert.equal(M.awake(last[0], 21.3), 0); assert.equal(M.awake('robin', 21.9), 1);
// before it is light a blackbird, then a robin; all of them as the sun comes up, more than there ever are again; none by night
assert.deepEqual(listen(23.5), []); assert.deepEqual(listen(2), []); assert.deepEqual(new Set(listen(4.25).map((s) => s.bird)), new Set(['blackbird', 'robin']));
assert.equal(new Set(listen(6).map((s) => s.bird)).size, M.BIRD_NAMES.length); const dawn = rate(5.8); assert.ok(dawn > golden * 1.2 && rate(8) < dawn * .7 && rate(4.4) < dawn * .5, `the dawn chorus: ${dawn}`);
// every note can be heard, and played; songs differ; nothing is repeated on a loop
const all = [4.3, 5.8, 14, 19.5, 21, 22].flatMap((h) => listen(h));
for (const s of all) {
  assert.ok(s.notes.length && Math.abs(s.pan) <= 1 && s.far >= 0 && s.far <= 1 && s.end - s.at < 30, `${s.bird}: ${(s.end - s.at).toFixed(1)} s`);
  for (const n of s.notes) {
    assert.ok(n.at >= s.at - 1e-9 && n.at + n.dur <= s.end + 1e-9 && n.dur > .02 && n.attack < n.dur * n.hold + 1e-9, `${s.bird}'s notes in order`);
    assert.ok(n.pitch.every(([k, f]) => k >= 0 && k <= 1 && f > 1200 && f < 9000), `${s.bird}: a bird's pitch`);
  }
}
for (const h of [14, 19.5, 22]) { const g = listen(h); assert.equal(new Set(g.map((s) => s.notes.map((n) => n.pitch[0][1].toFixed(2)).join())).size, g.length, 'no song twice in a visit'); }
assert.deepEqual(listen(19.5), listen(19.5));
// not on top of one another, mostly
{ const g = listen(19.5); let over = 0; g.forEach((s, i) => { if (g.some((o, j) => j < i && o.end > s.at + .05)) over++; }); assert.ok(over < g.length * .45, `${over} of ${g.length} begin over another`); }

// ── an insect: louder the larger it looks, silent far off; a butterfly silent; the wind louder the harder it blows ──
const hum = (kind, size) => M.humOf({ id: 1, kind, size, pan: 0 });
assert.ok(hum(M.BEE, .15) > hum(M.BEE, .04) * 3 && hum(M.BEE, .04) > 0 && hum(M.BEE, .005) === 0 && hum(M.BLUE, .3) === 0);
for (let w = 0; w < 3; w += .1) { const [a, b] = M.windOf(w), [c, d] = M.windOf(w + .1); assert.ok(c >= a && d >= b && c < .4 && d < .3); }

// ── played into a file, and measured ──
const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });
try {
  const page = await browser.newPage(); await page.goto('about:blank');
  await page.addScriptTag({ content: await bundle("export { createMix } from './sound'; export * from './life';", 'iife') });
  /** seconds of it: how loud at each ear (dB), its peak, and how much is in the birds' band */
  const played = (scene, seconds = 16) => page.evaluate(async ({ scene, seconds }) => {
    const rate = 32000, ctx = new OfflineAudioContext(2, rate * seconds, rate), mix = M.createMix(ctx, 1);
    mix.master.gain.value = 1.5;
    for (let t = .1; t < seconds; t += .25) void ctx.suspend(t).then(() => { mix.update({ hour: 14, cover: 0, wind: 1, sides: [.6, .6], hums: [], ...scene }); return ctx.resume(); });
    mix.update({ hour: 14, cover: 0, wind: 1, sides: [.6, .6], hums: [], ...scene }, 0);
    const b = await ctx.startRendering(), db = (v) => +(20 * Math.log10(v + 1e-9)).toFixed(1);
    const ears = [0, 1].map((c) => { const d = b.getChannelData(c); let s = 0, p = 0, bad = 0; for (let i = rate; i < d.length; i++) { s += d[i] * d[i]; p = Math.max(p, Math.abs(d[i])); if (!Number.isFinite(d[i])) bad++; } return { rms: db(Math.sqrt(s / (d.length - rate))), peak: db(p), bad }; });
    return ears;
  }, { scene, seconds });
  const calm = { hour: 23.9, sides: [0, 0] };   // (no birds, no wind to speak of)
  const [quiet, breezy, oneSide, bee, chorus, early] = await Promise.all([
    played(calm, 6), played({ hour: 23.9, sides: [2.4, 2.4] }, 6), played({ hour: 23.9, sides: [2.4, .1] }, 6),
    played({ ...calm, hums: [{ id: 5, kind: 0, size: .16, pan: -1 }] }, 6), played({ hour: 20 }, 30), played({ hour: 5.8 }, 30),
  ]);
  for (const ears of [quiet, breezy, oneSide, bee, chorus, early]) for (const e of ears) { assert.equal(e.bad, 0); assert.ok(e.peak < -1, `never clips: ${e.peak} dB`); }
  assert.ok(breezy[0].rms > quiet[0].rms + 8, `the wind: ${quiet[0].rms} → ${breezy[0].rms} dB`);
  assert.ok(oneSide[0].rms > oneSide[1].rms + 3, `a gust at the left: ${oneSide[0].rms}, ${oneSide[1].rms}`);
  assert.ok(bee[0].rms > bee[1].rms + 3 && bee[0].rms > quiet[0].rms + 2, `a bee at the left: ${bee[0].rms}, ${bee[1].rms}`);
  console.log(`meadow sound ok: ${day.toFixed(1)}, ${golden.toFixed(1)}, ${dusk.toFixed(1)}, ${late.toFixed(1)} songs a minute (2 pm, golden, dusk, 10 pm); dB: still ${quiet[0].rms}, windy ${breezy[0].rms}, a bee close ${bee[0].rms}, evening ${chorus[0].rms} (peak ${chorus[0].peak}), dawn ${early[0].rms} (${early[0].peak})`);
} finally { await browser.close(); }
