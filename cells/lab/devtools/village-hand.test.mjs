// The hand on Village, with real touches on a phone's screen: what Blocks' test asks of it (setting, resting, runs, two
// fingers, taking, the sky, builds kept apart), and what's new here: a block shows plain at once and becomes the real
// thing; your own build in Blocks is where yours begins, and neither changes the other; the light goes round the clock;
// once its picture's gathered, only what's alive is drawn, and nothing once that rests; and the light keeps as the view turns.
// (node cells/lab/devtools/village-hand.test.mjs [a|b|c|d|e|f|g]: a part of it; each takes half a minute or so)
import assert from 'node:assert/strict';
import { withWood } from './harness.mjs';
process.env.EXPERIMENT = 'village'; process.env.READY = '__village';
const part = process.argv[2], W = 390, H = 844;
await withWood(async (wood) => {
  const settle = async (p) => { await p.waitForFunction(() => window.__village.settled, null, { timeout: 60000 }); await frames(p, 2); };
  const frames = async (p, n) => { const a = await p.evaluate(() => __village.frames); await p.waitForFunction((b) => { window.__village.wake(40); return window.__village.frames > b; }, a + n, { timeout: 60000 }); };
  const cells = (p) => p.evaluate(() => __village.cells), list = (p) => p.evaluate(() => __village.list), eye = (p) => p.evaluate(() => __village.eye), ground = (p, x, y) => p.evaluate(([x, y]) => __village.ground(x, y), [x, y]);
  const open = async (q, passes = 6) => { const p = await wood.open(`${q}${q ? '&' : ''}passes=${passes}`, { hasTouch: true }), c = await p.context().newCDPSession(p); p.touch = (type, ...pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); p.tapAt = async (x, y) => { await p.touch('touchStart', [x, y]); await frames(p, 1); await p.touch('touchEnd'); await settle(p); }; await settle(p); return p; };
  const near = (a, b, d, what) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < d), `${what}: ${a.map((v) => v.toFixed(2))} and ${b.map((v) => v.toFixed(2))}`);
  /** where a block's top shows on the screen: the ground under that point is where the block hides it, so found by trying */
  const same = (a, b) => near([a.yaw, a.pitch, a.dist, ...a.focus], [b.yaw, b.pitch, b.dist, ...b.focus], 0.001, 'the view kept still');

  if (!part || part === 'a') {
    const p = await open('');
    // (on the slab: a tap sets one, a finger resting on it takes nothing, and lifting sets the next)
    await p.tapAt(W / 2, H / 2 + 40); assert.equal(await cells(p), 1, 'a tap sets one block');
    const was = await eye(p);
    await p.touch('touchStart', [W / 2, H / 2 + 30]); await p.waitForTimeout(1300); assert.equal(await cells(p), 1, 'a finger resting takes nothing'); await p.touch('touchEnd'); await settle(p);
    assert.equal(await cells(p), 2, 'and sets the next where it lifts');
    same(was, await eye(p));
    // (a second finger: a change of mind)
    await p.touch('touchStart', [W / 2, H / 2 + 30]); await p.touch('touchStart', [W / 2, H / 2 + 30], [W / 2 + 90, H / 2 + 60]); await p.touch('touchEnd'); await settle(p); assert.equal(await cells(p), 2, 'a second finger down, and nothing is set');
    // (two fingers that land apart in time: the run the first began is taken back)
    await Promise.all([p.touch('touchStart', [120, 470]), ...[135, 150, 170].map((x) => p.touch('touchMove', [x, 470])), p.touch('touchStart', [170, 470], [290, 470])]); await p.touch('touchEnd'); await settle(p); assert.equal(await cells(p), 2, 'nor a run begun as the fingers landed'); await p.evaluate((e) => __village.view(e.yaw, e.pitch, e.dist, e.focus), was); await frames(p, 1);
    // (the sky, all round: nothing set)
    for (const at of [[W / 2, 90], [20, 130], [W - 12, 200], [30, 720], [W - 20, 730]]) await p.tapAt(...at);
    assert.equal(await cells(p), 2, 'the sky sets nothing'); same(was, await eye(p));
    await p.touch('touchStart', [40, 150]); for (let i = 1; i <= 6; i++) await p.touch('touchMove', [40 + i * 15, 150 + i * 5]); await p.touch('touchEnd'); await frames(p, 1);
    const t = await eye(p); assert.ok(Math.abs(t.yaw - was.yaw) > 0.4 && t.pitch > was.pitch + 0.1 && (await cells(p)) === 2, 'a finger dragged on it turns the view');
    // (off at once, from a block: that turns the view, and lays nothing)
    await p.evaluate(() => __village.view(-2.356, 0.6, 9)); await frames(p, 1); const n = await cells(p), e0 = await eye(p), list0 = await list(p);
    const drag = async (from, pts, { rest = 0, lift = true } = {}) => { if (rest) { await p.touch('touchStart', from); await p.waitForTimeout(rest); for (const q of pts) await p.touch('touchMove', q); } else await Promise.all([p.touch('touchStart', from), ...pts.map((q) => p.touch('touchMove', q))]); await frames(p, 1); if (lift) { await p.touch('touchEnd'); await settle(p); } }, laying = () => p.evaluate(() => __village.laying?.cells ?? null);
    const way = (dx, dy, n = 8) => Array.from({ length: n }, (_, i) => [110 + (dx * (i + 1)) / n, 440 + (dy * (i + 1)) / n]);
    await drag([110, 440], way(56, 20)); assert.equal(await cells(p), n, 'a quick drag from the build lays nothing'); assert.ok(Math.abs((await eye(p)).yaw - e0.yaw) > 0.3, 'it turns the view'); assert.match(await p.textContent('#hint'), /rest your finger/); await p.evaluate(() => __village.view(-2.356, 0.6, 9)); await frames(p, 1);
    // (rested first: shown as it goes, and nothing set till the finger lifts; then all of it, as one step)
    await drag([110, 440], way(60, 76), { rest: 400, lift: false }); const shown = await laying(); assert.ok(shown.length > 2, `a run is shown (${shown?.length})`); assert.equal(await cells(p), n, 'before any of it is set'); same(await eye(p), { ...e0, yaw: -2.356, pitch: 0.6, dist: 9 });
    await p.touch('touchEnd'); await settle(p); assert.equal(await laying(), null); const now = await list(p), fresh = now.filter((c) => !list0.some((d) => d.join() === c.join())); assert.ok(fresh.length >= shown.length - n && fresh.every((c) => shown.some((d) => d.join() === c.join())), 'just what was shown'); await p.tap('#undo'); await settle(p); assert.equal(await cells(p), n, 'undone as one');
    // (a finger that wobbles, along one way: straight)
    const g = await p.evaluate(() => { const r = (x, y) => __village.ground(x, y), a = r(110, 440), b = r(170, 474); return [a, b]; }); await drag([110, 440], Array.from({ length: 16 }, (_, i) => [110 + i * 6, 440 + i * 3.4 + (i % 2 ? 5 : -5)]), { rest: 400, lift: false }); const wob = await laying(); assert.ok(wob.length > 3 && (new Set(wob.map((c) => c[0])).size === 1 || new Set(wob.map((c) => c[2])).size === 1), `straight (${JSON.stringify(wob)}; ${JSON.stringify(g)})`);
    // (a second finger: a change of mind; and drawn back to where it began: one block)
    await p.touch('touchStart', [200, 490], [290, 560]); await p.touch('touchEnd'); await settle(p); assert.equal(await cells(p), n, 'a second finger, and none of it is laid'); assert.equal(await laying(), null);
    await p.evaluate(() => __village.view(-2.356, 0.6, 9)); await frames(p, 1); await drag([110, 440], [...way(60, 34), ...way(60, 34).reverse(), [110, 440]], { rest: 400 }); assert.equal(await cells(p), n + 1, 'drawn back, it is one block');
    // (taking: the same; a quick drag takes nothing, a rested one all it passes over, as one step)
    await p.evaluate(() => { for (let x = 0; x < 7; x++) for (let z = 0; z < 7; z++) __village.place(x, 0, z); __village.view(-2.356, 0.9, 9, [3, 0, 3]); }); await settle(p); const full = await cells(p); await p.tap('#take');
    await drag([W / 2 - 30, H / 2], [[W / 2, H / 2], [W / 2 + 40, H / 2]]); assert.equal(await cells(p), full, 'a quick drag takes nothing'); await p.evaluate(() => __village.view(-2.356, 0.9, 9, [3, 0, 3])); await frames(p, 1);
    await drag([W / 2 - 40, H / 2], [[W / 2 + 40, H / 2]], { rest: 400, lift: false }); const marked = (await laying()).length; assert.ok(marked > 2, `marked, all along it (${marked})`); assert.equal(await cells(p), full); await p.touch('touchEnd'); await settle(p); assert.equal(await cells(p), full - marked, 'and taken'); await p.tap('#undo'); await settle(p); assert.equal(await cells(p), full, 'as one step');
    // (a button hears every tap, however quick; not a finger that slides off it; and a mouse, or a key, once)
    { const m = await cells(p); await p.evaluate(() => { for (let i = 0; i < 9; i++) __village.place(-3 + i, 0, -3); }); await settle(p); const b = await p.locator('#undo').boundingBox(), at = [b.x + b.width / 2, b.y + b.height / 2], put = await cells(p); assert.ok(put > m);
    for (let i = 0; i < 6; i++) { await p.touch('touchStart', at); await p.touch('touchEnd'); await p.waitForTimeout(90); } await settle(p); assert.equal(await cells(p), put - 6, 'six quick taps, six steps back');
    await p.touch('touchStart', at); await p.touch('touchMove', [at[0], at[1] - 120]); await p.touch('touchEnd'); await settle(p); assert.equal(await cells(p), put - 6, 'slid off, and nothing');
    await p.mouse.click(...at); await settle(p); assert.equal(await cells(p), put - 7, 'a mouse, once'); await p.focus('#undo'); await p.keyboard.press('Enter'); await settle(p); assert.equal(await cells(p), put - 8, 'a key, once'); }
    assert.deepEqual(p.errors, []); console.log('a: setting, resting, sky, runs ok'); await p.close();
  }
  if (!part || part === 'b') {
    const p = await open('demo=house'), n = await cells(p); await frames(p, 3);
    const two = async (from, to) => { await p.touch('touchStart', from[0]); await p.touch('touchStart', ...from); for (let i = 1; i <= 8; i++) await p.touch('touchMove', ...from.map((f, k) => [f[0] + ((to[k][0] - f[0]) * i) / 8, f[1] + ((to[k][1] - f[1]) * i) / 8])); await frames(p, 1); };
    // (moved: the ground goes with them; the view neither turns nor nears)
    let e = await eye(p), g = await ground(p, 195, 440);
    await two([[135, 440], [255, 440]], [[195, 520], [315, 520]]); near(await ground(p, 255, 520), g, 0.05, 'moved: the same ground under the fingers'); let f = await eye(p); near([f.yaw, f.dist, f.pitch], [e.yaw, e.dist, e.pitch], 0.001, 'neither turned nor nearer'); await p.touch('touchEnd'); await settle(p);
    // (spread: nearer, about the ground between them)
    e = await eye(p); g = await ground(p, 195, 440); await two([[165, 440], [225, 440]], [[105, 440], [285, 440]]); f = await eye(p); assert.ok(Math.abs(e.dist / f.dist - 3) < 0.05, `three times nearer (${(e.dist / f.dist).toFixed(2)})`); near(await ground(p, 195, 440), g, 0.05, 'spread: about the ground between them'); await p.touch('touchEnd'); await settle(p);
    // (twisted, seen from high up: the ground turns with the fingers)
    await p.evaluate(() => __village.view(-2.356, 1.29, 12)); await frames(p, 1); const ga = await ground(p, 135, 440), gb = await ground(p, 255, 440);
    await two([[135, 440], [255, 440]], [[195 - 42.4, 440 - 42.4], [195 + 42.4, 440 + 42.4]]); near(await ground(p, 195 - 42.4, 440 - 42.4), ga, 0.35, 'twisted: under the first finger still'); near(await ground(p, 195 + 42.4, 440 + 42.4), gb, 0.35, 'and the second'); await p.touch('touchEnd'); await settle(p);
    assert.equal(await cells(p), n, 'and nothing set by any of it');
    // (never lost: flung far off, it comes only so far; and see all takes it all in again)
    for (let i = 0; i < 4; i++) { await two([[40, 200], [80, 200]], [[300, 800], [340, 800]]); await p.touch('touchEnd'); } e = await eye(p); assert.ok(Math.abs(e.focus[0]) < 20 && Math.abs(e.focus[2]) < 20, `the build is in reach (${e.focus.map((v) => v.toFixed(1))})`);
    await p.tap('#all'); await p.waitForFunction(() => { const e = __village.eye; return Math.abs(e.focus[0] - 3.5) < 0.1 && Math.abs(e.focus[2] - 3) < 0.1; }, null, { timeout: 60000 });
    // (take: a tap takes one, and only that; off again, a tap sets)
    await p.evaluate(() => __village.view(-2.356, 0.6, 9, [3.5, 1, 3])); await frames(p, 1); await p.tap('#take'); await p.tapAt(195, 400); assert.equal(await cells(p), n - 1, 'take takes one'); await p.tap('#take'); await p.tapAt(195, 400); assert.equal(await cells(p), n, 'and off again, a tap sets');
    const sizes = await p.evaluate(() => [...document.querySelectorAll('nav button, nav a, #hands button')].map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, Math.round(r.width), Math.round(r.height), Math.round(r.left), Math.round(r.right)]; }));
    { const top = sizes.slice(0, 4), wide = Math.max(...top.map((s) => s[4])); assert.ok(wide <= W - 50, `room at the top for a wider face (${wide} of ${W})`); }
    for (const [t, w, h, l, r] of sizes) assert.ok(w >= 44 && h >= 44 && l >= 0 && r <= W, `${t}: ${w} x ${h}, from ${l} to ${r}`);
    assert.deepEqual(p.errors, []); console.log('b: two fingers, take, buttons ok', JSON.stringify(sizes)); await p.close();
  }
  if (!part || part === 'c') {
    const p = await open(''), go = async (q) => { await p.goto(wood.base + (q ? `${q}&` : '?') + 'passes=6'); await p.waitForFunction(() => !!window.__village); await settle(p); };
    await p.evaluate(() => { for (let x = 0; x < 6; x++) __village.place(x, 0, 0); }); const mine = await list(p);
    // (straight on to a demo, changed there: your own as it was, and the demo as you left it)
    await go('?demo=stones'); const n = await cells(p); await p.evaluate(() => __village.place(6, 0, 6)); await go(''); assert.deepEqual(await list(p), mine, 'your own build is as it was after a demo is changed');
    await go('?demo=stones'); assert.equal(await cells(p), n + 1, 'the demo is as you left it'); await p.tap('#again'); await settle(p); assert.equal(await cells(p), n, 'begun again, as it came'); await p.tap('#undo'); await settle(p); assert.equal(await cells(p), n + 1, 'and undone');
    await p.tap('#mine'); await p.waitForFunction(() => !!window.__village && !location.search.includes('demo')); await settle(p); assert.deepEqual(await list(p), mine, 'my build goes back to it');
    // (begin again, at once a reload, undo)
    await p.tap('#again'); await frames(p, 1); assert.equal(await cells(p), 0); assert.match(await p.textContent('#hint'), /undo brings back/); await p.reload(); await p.waitForFunction(() => !!window.__village); await p.tap('#undo'); await settle(p); assert.deepEqual((await list(p)).sort(), mine.sort(), 'begun again, reloaded, and brought back');
    assert.deepEqual(p.errors, []); console.log('c: kept builds ok'); await p.close();
  }
  if (!part || part === 'd') {
    const still = (p) => p.waitForFunction(() => window.__village.still, null, { timeout: 60000 }), drawn = async (p, ms) => { const a = await p.evaluate(() => __village.frames); await p.waitForTimeout(ms); return (await p.evaluate(() => __village.frames)) - a; };
    const p = await open('demo=house&life=0'); await settle(p); await still(p); assert.equal(await drawn(p, 2000), 0, 'gathered, and nothing more is drawn');
    await p.touch('touchStart', [40, 150]); for (let i = 1; i <= 6; i++) await p.touch('touchMove', [40 + i * 15, 150]); const turning = await drawn(p, 300); await p.touch('touchEnd'); assert.ok(turning > 0, 'drawn as it turns'); await still(p); assert.equal(await drawn(p, 1500), 0, 'and still again');
    // (a block: plain at once, and then what it is)
    const n = await p.evaluate(() => { const v = __village, n = v.triangles; v.place(3, 2, 5); return [n, v.triangles, v.plain, v.settled]; }); assert.ok(n[1] === n[0] + 12 && n[2] === 1 && !n[3], `shown at once, plain (${n})`);
    await settle(p); const m = await p.evaluate(() => [__village.plain, __village.triangles, __village.madeMs, __village.workers]); assert.ok(m[0] === 0 && m[1] !== n[0] && m[3] > 0, `then made (${m})`);
    await still(p); assert.equal(await drawn(p, 1500), 0, 'and settles');
    // (the light)
    const said = []; for (let i = 0; i < 4; i++) { const was = await p.textContent('#light'); await p.tap('#light'); await p.waitForFunction((w) => document.getElementById('light').textContent !== w, was, { timeout: 8000 }); said.push(await p.textContent('#light')); } assert.deepEqual(said, ['noon', 'evening', 'night', 'morning']); await still(p);
    const o = await open('demo=house&hour=20.5'); assert.equal(await o.textContent('#light'), 'night', 'opened at night, it says so'); await o.tap('#light'); await frames(o, 1); assert.equal(await o.textContent('#light'), 'morning'); await o.close();
    await p.setViewportSize({ width: 420, height: 800 }); assert.ok((await drawn(p, 500)) > 0, 'drawn again at another size'); assert.deepEqual(p.errors, []); await p.close();
    // (yours begins as it stands in Blocks, and is its own from then on)
    const q = await open(''); await q.evaluate(() => { localStorage.clear(); localStorage.setItem('blocks:v2', JSON.stringify({ cells: [0, 0, 0, 1, 0, 0, 2, 0, 0], steps: [] })); }); await q.goto(wood.base + '?passes=6'); await q.waitForFunction(() => !!window.__village); await settle(q);
    assert.equal(await cells(q), 3, 'begun with what is in Blocks'); await q.evaluate(() => __village.place(3, 0, 0)); await q.waitForTimeout(700); const kept = await q.evaluate(() => [JSON.parse(localStorage.getItem('blocks:v2')).cells.length, JSON.parse(localStorage.getItem('village:v2')).cells.length]); assert.deepEqual(kept, [9, 12], 'each keeps its own');
    // (and without workers)
    await q.goto(wood.base + '?passes=4&demo=stones&noworkers'); await q.waitForFunction(() => !!window.__village); await settle(q); assert.ok((await q.evaluate(() => [__village.workers, __village.triangles]))[1] > 5e4, 'made on the page where there are no workers'); await q.evaluate(() => __village.place(0, 3, 0)); await settle(q);
    assert.deepEqual(q.errors, []); await q.close(); console.log(`d: still, blocks made, light, Blocks' build ok (made again in ${m[2].toFixed(0)} ms)`);
  }
  if (!part || part === 'g') {
    // (what's alive: it goes on over the picture, and leaves it alone; and it rests)
    const still = (p) => p.waitForFunction(() => window.__village.still, null, { timeout: 60000 }), now = (p) => p.evaluate(() => ({ n: __village.frames, clock: __village.clock, t: performance.now(), folk: JSON.stringify(__village.folk), pace: __village.pace })), over = async (p, ms) => { const a = await now(p); await p.waitForTimeout(ms); const b = await now(p); return { n: b.n - a.n, each: ((b.n - a.n) * 1000) / (b.t - a.t), ran: b.clock - a.clock, moved: a.folk !== b.folk, pace: b.pace }; };
    const p = await open('demo=stones&rest=6'); await p.tap('#all'); await still(p); assert.ok((await p.evaluate(() => __village.folk.length)) > 1, 'there are people about');
    const s0 = await p.evaluate(() => __village.see()), a = await over(p, 2000), s1 = await p.evaluate(() => __village.see()); assert.ok(a.each > 5 && a.each < 34 && a.ran > 1 && a.moved, `it goes on, no more than thirty times a second (${JSON.stringify(a)})`); assert.deepEqual(s1, s0, 'and the picture under it is the same one');
    // (out of sight: nothing)
    const hide = (v) => p.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v); await hide(true); await p.waitForTimeout(150); assert.equal((await over(p, 1000)).n, 0, 'nothing out of sight'); await hide(false); await p.touch('touchStart', [40, 150]); await p.touch('touchEnd'); await still(p); assert.ok((await over(p, 700)).n > 2, 'on again when it is back');
    // (left alone: it comes to rest; touched, it wakes)
    await p.waitForFunction(() => __village.pace === 0, null, { timeout: 30000 }); await p.waitForTimeout(200); const r = await over(p, 1500); assert.ok(!r.n && !r.moved, `left alone, it rests, and nothing is drawn (${JSON.stringify(r)})`); await p.touch('touchStart', [40, 150]); await p.touch('touchEnd'); await p.waitForTimeout(900); assert.ok((await over(p, 700)).ran > 0.1, 'and wakes at a touch');
    // (somebody building goes on as ever)
    const n = await cells(p); await p.evaluate(() => __village.place(1, 0, 9)); await settle(p); assert.equal(await cells(p), n + 1); assert.deepEqual(p.errors, []); await p.close();
    // (asked for less motion: they're there, and nothing moves)
    const q = await open('demo=stones'); await q.emulateMedia({ reducedMotion: 'reduce' }); await q.reload(); await q.waitForFunction(() => !!window.__village); await settle(q); await still(q); const m = await over(q, 1000); assert.ok(!m.n && (await q.evaluate(() => __village.folk.length)) > 1, `no motion, where that is asked for (${JSON.stringify(m)})`); assert.deepEqual(q.errors, []); await q.close(); console.log(`g: alive, out of the picture's way, and at rest when left, ok (${a.each.toFixed(0)} a second)`);
  }
  // (e: the view turned; f: a block set, and night come on)
  for (const which of ['e', 'f'].filter((k) => !part || part === k)) {
    // (the light keeps: every frame looked at, small and soft, from before a finger's down till the picture's gathered again)
    const still = (p) => p.waitForFunction(() => window.__village.still, null, { timeout: 90000 }), watched = async (q, passes) => { const p = await open(q, passes); await p.evaluate(() => {
      // (each frame in 26 by 56 patches: how much light comes off each, as an eye would add it up, not the numbers the screen's sent)
      const from = document.querySelector('canvas'), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), W = 26, H = 56, lin = Float32Array.from({ length: 256 }, (_, v) => Math.pow(v / 255, 2.2));
      window.look = () => { const w = (c.width = from.width), h = (c.height = from.height); g.drawImage(from, 0, 0); const d = g.getImageData(0, 0, w, h).data, o = new Float64Array(W * H), n = new Float64Array(W * H); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const k = Math.floor((y * H) / h) * W + Math.floor((x * W) / w); o[k] += lin[d[i]] + lin[d[i + 1]] + lin[d[i + 2]]; n[k] += 3; } return [...o].map((v, k) => Math.pow(v / n[k], 1 / 2.2) * 255); };
      window.roll = (light) => { window.film = []; let n = 0; __village.after = () => { if (!__village.gathered || __village.still || n++ % 4 === 0) if (!light || Math.abs(__village.eye.yaw - window.from) < 1e-3) window.film.push(light ? __village.see() : look()); }; window.from = __village.eye.yaw; }; window.cut = () => { __village.after = null; return window.film; };
    }); await settle(p); await still(p); return p; };
    const apart = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length, mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
    const film = async (p, what, light = false) => { await p.evaluate((l) => roll(l), light); await what(); await frames(p, 2); await still(p); const f = await p.evaluate(() => cut()); assert.ok(f.length > 8 && f.every((x) => mean(x) > 20), 'every frame seen'); return f; };
    if (which === 'e') {
    // (a walled court, where the light differs most from an even sky)
    const o = await watched('demo=courtyard&less=2', 96);
    // (a hair's breadth of a turn and back, and only what's seen from the very same place; and the light itself, before it's made into colours)
    const a = await film(o, async () => { await o.touch('touchStart', [40, 150]); for (const x of [41, 40, 41, 40, 41, 40]) { await o.touch('touchMove', [x, 150]); await frames(o, 1); } await o.touch('touchEnd'); }, true); assert.deepEqual(o.errors, []); await o.close();
    // (the build, not the paper round it)
    const mid = (f) => f.slice(26 * 21, 26 * 38); a.forEach((f, i) => { a[i] = mid(f); });
    const end = a[a.length - 1], worst = Math.max(...a.map((f) => apart(f, end))), swing = Math.max(...a.map((f) => Math.abs(mean(f) - mean(end))));
    assert.ok(a.length > 8 && worst < 3.5 && swing < 1, `a drag leaves the light as it was (${a.length} frames; at most ${worst.toFixed(2)} of 255 apart, ${swing.toFixed(2)} lighter or darker)`); console.log(`e: the light keeps as it turns ok (${worst.toFixed(2)} apart, ${swing.toFixed(2)} lighter or darker)`); continue;
    }
    const p = await watched('demo=house&less=2', 24);
    // (a block set at the front of the slab: what's far from it stays as it was)
    const b = await film(p, () => p.evaluate(() => __village.place(-1, 0, -1))), top = (f) => f.slice(0, 26 * 24), w2 = Math.max(...b.map((f) => apart(top(f), top(b[b.length - 1]))));
    assert.ok(w2 < 3, `nor does a block set change what's away from it (${w2.toFixed(2)})`);
    // (another hour: from the one to the other, and never past either, nor back)
    const c = (await film(p, () => p.evaluate(() => { for (let i = 0; i < 3; i++) document.getElementById('light').click(); }))), m = c.map(mean), lo = Math.min(m[0], m[m.length - 1]), hi = Math.max(m[0], m[m.length - 1]);
    assert.ok(hi - lo > 20 && m.every((v) => v > lo - 3 && v < hi + 3) && m.every((v, i) => !i || v < m[i - 1] + 3), `night comes on without a flash (${m.map((v) => v.toFixed(0)).join(' ')})`);
    assert.deepEqual(p.errors, []); console.log(`f: and as it's built, and night comes, ok (block ${w2.toFixed(2)}; ${m[0].toFixed(0)} to ${m[m.length - 1].toFixed(0)} at night)`); await p.close();
  }
});
console.log('hand ok');
