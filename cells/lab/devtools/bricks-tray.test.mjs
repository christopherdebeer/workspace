// Bricks' tray of loose bricks: the heap on its own (it comes to rest, nothing's in anything else, one can be dug out), and
// then with real touches on a phone's screen: it slides up, you rummage, you pull one out and it slides away; let go over
// nowhere and it drops back in.
// (node cells/lab/devtools/bricks-tray.test.mjs [heap|a|b|c]: a part of it; each takes up to a minute or so)
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { withWood } from './harness.mjs';
process.env.EXPERIMENT = 'bricks'; process.env.READY = '__bricks';
const part = process.argv[2], W = 390, H = 844, run = (k) => !part || part === k;

if (run('heap')) {
  const out = await build({ entryPoints: [new URL('../client/bricks/heap.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'node' }), { Heap, meet } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
  const SIZES = [[2, 4], [1, 2], [2, 2], [1, 4], [2, 3], [1, 1], [1, 6], [2, 6]], make = (seed, n = 60) => { const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, h = new Heap(6.9, 7); for (let k = 0; k < n; k++) { const [w, d] = SIZES[Math.floor(R() * 8)], q = [R() - 0.5, R() - 0.5, R() - 0.5, R() - 0.5], l = Math.hypot(...q); h.put([w, (R() < 0.2 ? 0.4 : 1.2) + 0.21, d], [(R() - 0.5) * 8, 3 + k * 0.45, (R() - 0.5) * 8], q.map((v) => v / l), k); } return h; };
  const rest = (h, most = 1200) => { let k = 0; while (!h.still && k < most) { h.step(); k++; } return k / 60; }, deepest = (h) => { let worst = 0; for (let i = 0; i < h.bricks.length; i++) for (let j = 0; j < i; j++) { const m = meet(h.bricks[i], h.bricks[j]); if (m) worst = Math.min(worst, ...m.pts.map((p) => p.gap)); } return -worst; }, where = (h) => JSON.stringify(h.bricks.map((b) => [b.tag, b.p, b.q]));
  const times = [], deeps = [];
  for (const seed of [3, 14, 15, 92, 65]) {
    const h = make(seed); times.push(rest(h)); deeps.push(deepest(h)); assert.ok(h.still, `heap ${seed} comes to rest`);
    for (const b of h.bricks) assert.ok(Math.abs(b.p[0]) < h.wide && Math.abs(b.p[2]) < h.deep && b.p[1] > 0.2 && b.p[1] < 14, `in the tray: ${b.p}`);
    const was = where(h); for (let k = 0; k < 30; k++) h.step(); assert.equal(where(h), was, 'and stays so');
    // the lowest one there is, got hold of and drawn up out of it: the rest give way, and come to rest again without it
    const low = h.bricks.reduce((a, b) => (b.p[1] < a.p[1] ? b : a)); h.grab(low, [...low.p]); for (let k = 0; k < 150; k++) { h.hold.to = [low.p[0] * 0.98, Math.min(13, 0.6 + k * 0.1), low.p[2] * 0.98]; h.step(); } assert.ok(low.p[1] > 9, `it comes out: ${low.p[1].toFixed(1)}`); h.take(low); times.push(rest(h)); assert.ok(h.still && h.bricks.length === 59); deeps.push(deepest(h));
    // tapped: it comes up through the others and lies on top
    { const b = h.bricks.reduce((a, b) => (b.p[1] < a.p[1] ? b : a)), y = b.p[1]; let high = 0; h.pop(b, [6, 0, 1]); for (let k = 0; k < 60; k++) { h.step(); high = Math.max(high, b.p[1]); } times.push(rest(h)); deeps.push(deepest(h)); assert.ok(high > y + 2 && b.p[1] > y + 1, `up it comes: from ${y.toFixed(1)} to ${b.p[1].toFixed(1)}`); }
    // stirred with a finger, and left
    for (let k = 0; k < 120; k++) { h.finger = { p: [Math.sin(k / 9) * 5, 1.5, Math.cos(k / 13) * 5], r: 0.85, v: [5, 0, 0] }; h.step(); } h.finger = null; assert.notEqual(where(h), was); times.push(rest(h)); assert.ok(h.still, 'stirred, it comes to rest again'); deeps.push(deepest(h));
  }
  assert.ok(Math.max(...times) < 12 && deeps.sort((a, b) => a - b)[7] < 0.1 && Math.max(...deeps) < 0.35, `rest within ${Math.max(...times).toFixed(1)} s, never deeper than ${Math.max(...deeps).toFixed(2)} in another`);
  const [x, y] = [make(9), make(9)]; for (let k = 0; k < 300; k++) { x.step(); y.step(); } assert.equal(where(x), where(y), 'the same beginning, the same heap');
  // what's on top of one comes down when it's gone
  const t = new Heap(6, 6), a = t.put([2, 1.41, 4], [0, 0.71, 0], [0, 0, 0, 1], 0), b = t.put([2, 1.41, 4], [0, 2.13, 0], [0, 0, 0, 1], 1); rest(t); assert.ok(Math.abs(b.p[1] - 2.11) < 0.06); t.take(a); rest(t); assert.ok(Math.abs(b.p[1] - 0.7) < 0.06, `${b.p[1]}`);
  console.log(`heap ok: at rest in ${Math.min(...times).toFixed(1)} to ${Math.max(...times).toFixed(1)} s; at most ${Math.max(...deeps).toFixed(2)} of a stud into another`);
}

if (!part || 'abc'.includes(part)) await withWood(async (wood) => {
  const tray = (p) => p.evaluate(() => __bricks.tray), get = (p, k) => p.evaluate((k) => __bricks[k], k), json = async (p, k) => JSON.stringify(await get(p, k)), mid = (a, b, n) => Array.from({ length: n }, (_, i) => a.map((v, k) => v + ((b[k] - v) * (i + 1)) / n)), frames = async (p, n = 2) => { const a = (await tray(p)).frames; await p.waitForFunction((b) => __bricks.tray.frames >= b || __bricks.tray.still || !__bricks.tray.up, a + n, { timeout: 20000 }); };
  const B = (x, y, z, w = 2, d = 4, h = 3, colour = 4) => ({ w, d, h, colour, at: [x, y, z] }), kept = (bricks) => ({ bricks, seed: 31, drawn: 1, offer: { w: 2, d: 4, h: 3, colour: 7 }, queue: [], turned: false });
  const open = async () => { const p = await wood.open('', { hasTouch: true }); await p.evaluate((s) => localStorage.setItem('bricks:v1', JSON.stringify(s)), kept([B(11, 0, 10)])); await p.reload(); await p.waitForFunction(() => !!window.__bricks); await p.evaluate(() => __bricks.enter()); const c = await p.context().newCDPSession(p); p.touch = (type, ...pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); await p.waitForTimeout(1800); return p; };
  const up = async (p) => { await p.tap('#dig'); await p.waitForFunction(() => __bricks.tray.up); await p.waitForTimeout(450); };
  /** a brick that can be got hold of: the top one under somewhere about the middle */
  const one = async (p) => p.evaluate(([W]) => { for (const y of [600, 620, 580, 640, 560, 660]) for (const x of [W / 2, W / 2 - 40, W / 2 + 40, 110, 280]) { const t = __bricks.under(x, y); if (t >= 0) return { x, y, ...__bricks.tray.list.find((b) => b.tag === t) }; } return null; }, [W]);
  const pull = async (p, to = [200, 430]) => { const b = await one(p); await p.touch('touchStart', [b.x, b.y]); await frames(p); for (const q of mid([b.x, b.y], to, 8)) { await p.touch('touchMove', q); await frames(p, 1); } return b; };

  if (run('a')) {
    const p = await open(), was = await json(p, 'list'), y0 = (await p.evaluate(() => __bricks.at([12, 0, 12])))[1]; assert.equal((await tray(p)).up, false); assert.ok(await p.isHidden('#tray')); await up(p);
    const t = await tray(p), box = await p.locator('#tray').boundingBox(); assert.ok(t.count >= 45 && t.count === t.want, `plenty of them: ${t.count}`); assert.ok(box.y > H * 0.4 && box.y + box.height <= H + 1 && box.width === W, JSON.stringify(box)); assert.equal(await p.getAttribute('#dig', 'aria-expanded'), 'true');
    for (const s of ['#undo', '#turn', '#colour', '#dig']) assert.ok(await p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).closest(s); }, s), `${s} can still be reached`);
    await p.waitForFunction(() => __bricks.still); const y1 = (await p.evaluate(() => __bricks.at([12, 0, 12])))[1]; assert.ok(y1 < y0 - 80 && y1 < box.y - 40, `the build has moved up out of its way: ${y0.toFixed(0)} to ${y1.toFixed(0)}`);
    // rummaging: they move, none's lost, and the build's as it was
    const b = await one(p), at0 = (await tray(p)).list; await p.touch('touchStart', [b.x, b.y]); await frames(p); assert.equal((await tray(p)).holding?.colour, b.colour); for (const q of [...mid([b.x, b.y], [90, 650], 6), ...mid([90, 650], [300, 560], 8)]) { await p.touch('touchMove', q); await frames(p, 1); } const far = (await tray(p)).list.find((o) => o.tag === b.tag).at; assert.ok(Math.hypot(far[0] - 300, far[1] - 560) < 75, `it goes with the finger: ${far.map(Math.round)}`); await p.touch('touchEnd'); await frames(p);
    const at1 = (await tray(p)).list, moved = at1.filter((o) => { const w = at0.find((q) => q.tag === o.tag); return Math.hypot(...o.p.map((v, k) => v - w.p[k])) > 0.3; }); assert.ok(moved.length > 2, `others are shoved aside: ${moved.length}`); assert.equal(at1.length, at0.length); assert.equal(await json(p, 'list'), was);
    // a tap: it comes up, and turns over
    const c = await one(p); await p.touch('touchStart', [c.x, c.y]); await p.touch('touchEnd'); let high = 0; for (let k = 0; k < 8; k++) { await frames(p, 1); high = Math.max(high, (await tray(p)).list.find((o) => o.tag === c.tag).p[1]); } assert.ok(high > c.p[1] + 0.5, `it jumps: ${c.p[1].toFixed(1)} to ${high.toFixed(1)}`); assert.equal((await tray(p)).count, t.count);
    // put away: by its button, or drawn down by its edge
    await p.tap('#dig'); await p.waitForTimeout(450); assert.equal((await tray(p)).up, false); assert.ok(await p.isHidden('#tray')); await p.waitForFunction(() => __bricks.still); assert.ok(Math.abs((await p.evaluate(() => __bricks.at([12, 0, 12])))[1] - y0) < 1, 'and the build is back where it was'); await up(p); const g = (await tray(p)).top + 12; await p.touch('touchStart', [W / 2, g]); for (const k of [30, 60, 120]) await p.touch('touchMove', [W / 2, g + k]); await p.touch('touchEnd'); await p.waitForTimeout(400); assert.equal((await tray(p)).up, false);
    assert.deepEqual(p.errors, []); await p.close(); console.log('a: up, rummaging, and away ok');
  }
  if (run('b')) {
    // pulled out, and built with
    const p = await open(), was = await json(p, 'list'), offer = await json(p, 'offer'); await up(p); const n = (await tray(p)).count; const b = await pull(p, [200, 380]), c = await get(p, 'carrying'); assert.ok(c && c.from === -2, 'it is in hand, over the build'); assert.equal((await tray(p)).up, false, 'and the tray slides away'); assert.deepEqual([c.w, c.d].sort(), [b.w, b.d].sort()); assert.equal((await tray(p)).count, n - 1);
    await p.waitForFunction(() => { const y = __bricks.at([12, 0, 12])[1]; return __bricks.still && y > 300; }); const to = await p.evaluate(() => __bricks.at([15.5, 0, 6.5])); for (const q of mid([200, 380], [to[0], to[1] + 58], 4)) await p.touch('touchMove', q); await p.waitForTimeout(300); const g = await get(p, 'ghost'); assert.ok(g && Math.abs(g[0] - 15) < 7 && Math.abs(g[2] - 6) < 7, `over the base: ${g}`); await p.touch('touchEnd'); await p.waitForTimeout(300);
    const l = await get(p, 'list'); assert.equal(l.length, 2); assert.deepEqual([l[1].h, l[1].colour, ...[l[1].w, l[1].d].sort()], [b.h, b.colour, ...[b.w, b.d].sort()], 'the very one'); assert.equal(await json(p, 'offer'), offer, 'the one in the corner is let be'); assert.equal((await tray(p)).up, false, 'and the tray stays away till you want it');
    await p.tap('#undo'); await p.waitForTimeout(200); assert.equal(await json(p, 'list'), was); assert.equal(await json(p, 'offer'), offer); assert.equal((await tray(p)).count, n, 'undo, and it is in the tray again');
    // again, and over the sky: it drops back in, and the tray's there
    await up(p); const d = await pull(p, [200, 380]); assert.ok(await get(p, 'carrying')); await p.waitForFunction(() => __bricks.still); for (const q of mid([200, 380], [200, 190], 3)) await p.touch('touchMove', q); await p.waitForTimeout(250); assert.equal(await get(p, 'ghost'), null); await p.touch('touchEnd'); await p.waitForTimeout(500); let t = await tray(p); assert.equal(await json(p, 'list'), was); assert.equal(t.up, true, 'let go over nowhere: the tray comes back for it'); assert.equal(t.count, n); assert.ok(t.list.some((o) => o.colour === d.colour && o.w * o.d === d.w * d.d && o.h === d.h)); assert.equal(await get(p, 'carrying'), null);
    // and Escape, with a finger still down
    await pull(p, [200, 380]); await p.keyboard.press('Escape'); await p.touch('touchMove', [210, 300]); await p.touch('touchEnd'); await p.waitForTimeout(200); t = await tray(p); assert.equal(t.count, n); assert.equal(await json(p, 'list'), was); assert.equal(await get(p, 'carrying'), null);
    // used up, it's filled again by the next time
    if (!(await tray(p)).up) await up(p); await pull(p, [200, 380]); await p.waitForFunction(() => __bricks.still); const q = await p.evaluate(() => __bricks.at([15.5, 0, 6.5])); await p.touch('touchMove', [q[0], q[1] + 58]); await p.waitForTimeout(250); await p.touch('touchEnd'); await p.waitForTimeout(200); assert.equal((await get(p, 'list')).length, 2); assert.equal((await tray(p)).count, n - 1); await up(p); assert.equal((await tray(p)).count, n);
    assert.deepEqual(p.errors, []); await p.close(); console.log('b: pulled out, put back ok');
  }
  if (run('c')) {
    // the colours and the tray make way for each other; a brick chosen in the build puts it away; and once it's all still, nothing's drawn
    const p = await open(); await up(p); await p.tap('#colour'); await p.waitForTimeout(400); assert.equal((await tray(p)).up, false); assert.ok(await p.isVisible('#paints')); await up(p); assert.ok(await p.isHidden('#paints'));
    await p.waitForFunction(() => __bricks.still); const q = await p.evaluate(() => __bricks.at([12, 1.5, 12])); await p.touch('touchStart', q); await p.touch('touchEnd'); await p.waitForTimeout(300); assert.equal(await get(p, 'selected'), 0); assert.equal((await tray(p)).up, false); await p.keyboard.press('Escape'); await p.keyboard.press('t'); assert.equal((await tray(p)).up, true);
    // (the view can be turned with it up)
    const e = await get(p, 'eye'); await Promise.all([p.touch('touchStart', [60, 300]), ...[90, 120, 150].map((x) => p.touch('touchMove', [x, 300]))]); await p.touch('touchEnd'); await p.waitForTimeout(200); assert.ok(Math.abs((await get(p, 'eye')).yaw - e.yaw) > 0.3); assert.equal((await tray(p)).up, true);
    const look = () => p.evaluate(() => { const v = __bricks.trayPixels(); let s = 0; for (let i = 0; i < v.length; i += 4) s += v[i] + v[i + 1] + v[i + 2]; return s / (v.length / 4) / 3; }); await p.waitForFunction(() => __bricks.tray.resting, null, { timeout: 50000 }); await frames(p, 1); const a = await look(); await p.waitForFunction(() => __bricks.tray.still && __bricks.still, null, { timeout: 30000 }); const b = await look(), n = [(await tray(p)).frames, await get(p, 'frames')]; assert.ok(Math.abs(a - b) < 1.5, `as light when it is still as when it moves: ${a.toFixed(1)}, ${b.toFixed(1)}`); await p.waitForTimeout(1200); assert.deepEqual([(await tray(p)).frames, await get(p, 'frames')], n, 'nothing drawn once it is still');
    assert.deepEqual(p.errors, []); await p.close(); console.log('c: making way, and resting ok');
  }
}, { width: W, height: H });
