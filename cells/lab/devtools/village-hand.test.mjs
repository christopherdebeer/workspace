// The hand on Village, with real touches on a phone's screen: what Blocks' test asks of it (setting, resting, runs, two
// fingers, taking, the sky, builds kept apart), and what's new here: a block shows plain at once and becomes the real
// thing; your own build in Blocks is where yours begins, and neither changes the other; the light goes round the clock;
// and once its picture's gathered, nothing's drawn.
// (node cells/lab/devtools/village-hand.test.mjs [a|b|c|d]: a part of it; each takes half a minute or so)
import assert from 'node:assert/strict';
import { withWood } from './harness.mjs';
process.env.EXPERIMENT = 'village'; process.env.READY = '__village';
const part = process.argv[2], W = 390, H = 844;
await withWood(async (wood) => {
  const settle = async (p) => { await p.waitForFunction(() => window.__village.settled, null, { timeout: 60000 }); await frames(p, 2); };
  const frames = async (p, n) => { const a = await p.evaluate(() => __village.frames); await p.waitForFunction((b) => { window.__village.wake(40); return window.__village.frames > b; }, a + n, { timeout: 60000 }); };
  const cells = (p) => p.evaluate(() => __village.cells), list = (p) => p.evaluate(() => __village.list), eye = (p) => p.evaluate(() => __village.eye), ground = (p, x, y) => p.evaluate(([x, y]) => __village.ground(x, y), [x, y]);
  const open = async (q) => { const p = await wood.open(`${q}${q ? '&' : ''}passes=6`, { hasTouch: true }), c = await p.context().newCDPSession(p); p.touch = (type, ...pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); p.tapAt = async (x, y) => { await p.touch('touchStart', [x, y]); await frames(p, 1); await p.touch('touchEnd'); await settle(p); }; await settle(p); return p; };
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
    await Promise.all([p.touch('touchStart', [120, 470]), ...[135, 150, 170].map((x) => p.touch('touchMove', [x, 470])), p.touch('touchStart', [170, 470], [290, 470])]); await p.touch('touchEnd'); await settle(p); assert.equal(await cells(p), 2, 'nor a run begun as the fingers landed');
    // (the sky, all round: nothing set)
    for (const at of [[W / 2, 90], [20, 130], [W - 12, 200], [30, 720], [W - 20, 730]]) await p.tapAt(...at);
    assert.equal(await cells(p), 2, 'the sky sets nothing'); same(was, await eye(p));
    await p.touch('touchStart', [40, 150]); for (let i = 1; i <= 6; i++) await p.touch('touchMove', [40 + i * 15, 150 + i * 5]); await p.touch('touchEnd'); await frames(p, 1);
    const t = await eye(p); assert.ok(Math.abs(t.yaw - was.yaw) > 0.4 && t.pitch > was.pitch + 0.1 && (await cells(p)) === 2, 'a finger dragged on it turns the view');
    // (a run, and it undone as one)
    await p.evaluate(() => __village.view(-2.356, 0.6, 9)); await frames(p, 1); const n = await cells(p);
    await p.touch('touchStart', [110, 440]); for (let i = 1; i <= 8; i++) await p.touch('touchMove', [110 + i * 7, 440 + i * 9]); await p.touch('touchEnd'); await settle(p);
    const run = await cells(p); assert.ok(run > n + 1, `a drag lays a run (${n} to ${run})`); await p.tap('#undo'); await settle(p); assert.equal(await cells(p), n, 'undone as one');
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
    const p = await open('demo=house'); await settle(p); await still(p); assert.equal(await drawn(p, 2000), 0, 'gathered, and nothing more is drawn');
    await p.touch('touchStart', [40, 150]); for (let i = 1; i <= 6; i++) await p.touch('touchMove', [40 + i * 15, 150]); const turning = await drawn(p, 300); await p.touch('touchEnd'); assert.ok(turning > 0, 'drawn as it turns'); await still(p); assert.equal(await drawn(p, 1500), 0, 'and still again');
    // (a block: plain at once, and then what it is)
    const n = await p.evaluate(() => { const v = __village, n = v.triangles; v.place(3, 2, 5); return [n, v.triangles, v.plain, v.settled]; }); assert.ok(n[1] === n[0] + 12 && n[2] === 1 && !n[3], `shown at once, plain (${n})`);
    await settle(p); const m = await p.evaluate(() => [__village.plain, __village.triangles, __village.madeMs, __village.workers]); assert.ok(m[0] === 0 && m[1] !== n[0] && m[3] > 0, `then made (${m})`);
    await still(p); assert.equal(await drawn(p, 1500), 0, 'and settles');
    // (the light)
    const said = []; for (let i = 0; i < 4; i++) { await p.tap('#light'); await frames(p, 2); said.push(await p.textContent('#light')); } assert.deepEqual(said, ['noon', 'evening', 'night', 'morning']); await still(p);
    const o = await open('demo=house&hour=20.5'); assert.equal(await o.textContent('#light'), 'night', 'opened at night, it says so'); await o.tap('#light'); await frames(o, 1); assert.equal(await o.textContent('#light'), 'morning'); await o.close();
    await p.setViewportSize({ width: 420, height: 800 }); assert.ok((await drawn(p, 500)) > 0, 'drawn again at another size'); assert.deepEqual(p.errors, []); await p.close();
    // (yours begins as it stands in Blocks, and is its own from then on)
    const q = await open(''); await q.evaluate(() => { localStorage.clear(); localStorage.setItem('blocks:v2', JSON.stringify({ cells: [0, 0, 0, 1, 0, 0, 2, 0, 0], steps: [] })); }); await q.goto(wood.base + '?passes=6'); await q.waitForFunction(() => !!window.__village); await settle(q);
    assert.equal(await cells(q), 3, 'begun with what is in Blocks'); await q.evaluate(() => __village.place(3, 0, 0)); await q.waitForTimeout(700); const kept = await q.evaluate(() => [JSON.parse(localStorage.getItem('blocks:v2')).cells.length, JSON.parse(localStorage.getItem('village:v2')).cells.length]); assert.deepEqual(kept, [9, 12], 'each keeps its own');
    // (and without workers)
    await q.goto(wood.base + '?passes=4&demo=stones&noworkers'); await q.waitForFunction(() => !!window.__village); await settle(q); assert.ok((await q.evaluate(() => [__village.workers, __village.triangles]))[1] > 5e4, 'made on the page where there are no workers'); await q.evaluate(() => __village.place(0, 3, 0)); await settle(q);
    assert.deepEqual(q.errors, []); await q.close(); console.log(`d: still, blocks made, light, Blocks' build ok (made again in ${m[2].toFixed(0)} ms)`);
  }
});
console.log('hand ok');
