// What a build looks like, checked as it's drawn and not only as it's read: no rubble in a thin wall; one roof, one
// colour, whatever its plan; a roof over a room bears one dome and not a crop of them; each demo holds what its name
// says; and what's remembered of a build after any edit, and what's drawn of it after a reload, is what a fresh look at
// it would give. (node cells/lab/devtools/blocks-reading.test.mjs)
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const lab = new URL('../client/blocks/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './world'; export * from './rules'; export * from './shape'; export * from './voxels'; export * from './demos'; export * from './tops'; export * from './reach';`, resolveDir: lab, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const g = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const { World, key, unkey, Reads, patch, cubesOf, DEMOS, M, MAT, drawnOf, around } = g;
let bad = 0;
const ok = (what, f) => { try { const s = f(); console.log('ok  ', what, s ?? ''); } catch (e) { bad++; console.log('FAIL', what, '·', String(e.message).split('\n')[0]); } };
const worldOf = (cells) => { const w = new World(); for (const c of cells) w.cells.add(key(...c)); return w; };
const readsOf = (w) => new Reads((x, y, z) => w.has(x, y, z));
const box = (x0, x1, y0, y1, z0, z1) => { const o = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) o.push([x, y, z]); return o; };
const hollow = (w, d, h) => box(0, w - 1, 0, h - 1, 0, d - 1).filter(([x, y, z]) => y === h - 1 || !x || !z || x === w - 1 || z === d - 1);
const ring = (n, h) => box(0, n - 1, 0, h - 1, 0, n - 1).filter(([x, , z]) => !x || !z || x === n - 1 || z === n - 1);
const cubes = (R, x, y, z) => cubesOf(patch((i, j, l) => R.at(i, j, l), x, y, z));
const count = (G, ...stuff) => { let n = 0; for (const m of G) if (stuff.includes(m)) n++; return n; };
const WASH = [0, 1, 2, 3, 4].map((i) => MAT.wash + i);
/** the stuffs a build's blocks are made of, block by block: its rock, each wash, plain stone */
const bodies = (cells) => { const R = readsOf(worldOf(cells)), by = {}; for (const c of cells) { const G = cubes(R, ...c), n = [MAT.rock, MAT.stone, ...WASH].map((m) => [count(G, m), m]).sort((a, b) => b[0] - a[0])[0][1]; by[n] = (by[n] ?? 0) + 1; } return by; };

// ─── rock ───
for (const [n, c] of [['a ring of wall two high', ring(7, 2)], ['a ring of wall four high', ring(9, 4)], ['the castle', DEMOS.castle()], ['the courtyard', DEMOS.courtyard()], ['a hollow hall', hollow(6, 5, 4)], ['a hall with a turret on it', [...hollow(7, 7, 3), ...box(0, 1, 3, 5, 0, 1)]]]) ok(`no rubble in ${n}`, () => { assert.equal(bodies(c)[MAT.rock] ?? 0, 0, `${bodies(c)[MAT.rock]} blocks of rubble`); });
ok('a mass thick every way is rock still', () => { const n = bodies(box(0, 6, 0, 3, 0, 6))[MAT.rock]; assert.ok(n >= 49 * 3, `${n}`); });

// ─── one roof, one colour ───
const plans = { 'a house 2 x 3': box(0, 1, 0, 1, 0, 2), 'a terrace 2 x 9': box(0, 1, 0, 1, 0, 8), 'a terrace 3 x 14': box(0, 2, 0, 2, 0, 13), 'an L': [...box(0, 1, 0, 1, 0, 5), ...box(2, 6, 0, 1, 0, 1)], 'a T, three thick': [...box(0, 8, 0, 1, 0, 2), ...box(3, 5, 0, 1, 3, 7)], 'a tower six high': box(0, 1, 0, 5, 0, 1), 'a cloister': box(0, 8, 0, 1, 0, 8).filter(([x, , z]) => x < 2 || z < 2 || x > 6 || z > 6) };
for (const [n, c] of Object.entries(plans)) ok(`${n} is one colour from its foot to its roof, and roofed all over`, () => {
  const by = bodies(c); assert.deepEqual(Object.keys(by).length, 1, `made of ${JSON.stringify(by)}`); assert.ok(WASH.includes(+Object.keys(by)[0]), 'washed');
  const R = readsOf(worldOf(c)), h = Math.max(...c.map((p) => p[1])); for (const [x, y, z] of c) if (y === h) assert.ok(count(cubes(R, x, y + 1, z), MAT.roof) >= M * M, `tiles over ${x},${z}`);
});
ok('the pitch runs on from block to block: no step of more than a cube or two anywhere over an L', () => {
  const c = plans['an L'], R = readsOf(worldOf(c)), H = new Map(); for (const [x, y, z] of c) if (y === 1) { const G = cubes(R, x, 2, z); for (let i = 0; i < M; i++) for (let k = 0; k < M; k++) { let h = 0; for (let j = 0; j < M; j++) if ([MAT.roof, ...WASH].includes(G[(i * M + j) * M + k])) h = j + 1; if (!((i > 2 && i < 5) && (k > 2 && k < 5))) H.set(`${x * M + i},${z * M + k}`, h); } }
  let worst = 0; for (const [p, h] of H) { const [a, b] = p.split(',').map(Number); for (const q of [`${a + 1},${b}`, `${a},${b + 1}`]) if (H.has(q)) worst = Math.max(worst, Math.abs(H.get(q) - h)); } assert.ok(worst <= 2, `a step of ${worst} cubes`);
});

// ─── one building, one colour, and doors you could use ───
/** the buildings of a build: its house blocks, those that touch along a side or stand on one another counted together */
const buildings = (c) => { const w = worldOf(c), R = readsOf(w), left = new Set([...w.cells].filter((k) => R.at(...unkey(k)).house)), out = []; while (left.size) { const b = [left.values().next().value]; left.delete(b[0]); for (let n = 0; n < b.length; n++) { const [x, y, z] = unkey(b[n]); for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const k = key(x + d[0], y + d[1], z + d[2]); if (left.delete(k)) b.push(k); } } out.push(b); } return [out, R, w]; };
const stepped = [...box(0, 2, 0, 1, 0, 2), ...box(0, 1, 2, 3, 0, 1)], joined = [...box(0, 1, 0, 4, 0, 1), ...box(2, 6, 0, 1, 0, 1), ...box(0, 1, 0, 2, 2, 5)];
for (const [n, c, many] of [['the courtyard', DEMOS.courtyard(), 1], ['a tower with two wings, each its own height', joined, 1], ['a house with its top storey set back', stepped, 1], ['a house with one block set on it', [...box(0, 1, 0, 1, 0, 1), [0, 2, 0]], 1], ['a long house with a block set on its middle', [...plans['a terrace 3 x 14'], [1, 3, 7]], 1], ['the castle', DEMOS.castle(), 4], ['the cliff', DEMOS.cliff(), 10]]) ok(`${n}: ${many === 1 ? 'one building, one colour' : `${many} buildings, one colour each`}`, () => {
  const [bs, R] = buildings(c); assert.equal(bs.length, many, `${bs.length} buildings`); for (const b of bs) assert.equal(new Set(b.map((k) => R.at(...unkey(k)).house)).size, 1, 'more than one colour');
  if (many === 1 && n !== 'the courtyard') assert.equal(bs[0].length, c.length, `${c.length - bs[0].length} blocks left plain`);
});
ok('built up a block at a time, a house keeps its colour and every block of it', () => {
  for (const [W, D] of [[2, 2], [2, 3], [3, 3], [2, 6]]) { const w = worldOf(box(0, W - 1, 0, 1, 0, D - 1)), first = readsOf(w).at(0, 0, 0).house; assert.ok(first); for (const c of box(0, W - 1, 2, 3, 0, D - 1)) { w.cells.add(key(...c)); const R = readsOf(w); for (const k of w.cells) assert.equal(R.at(...unkey(k)).house, first, `${W} x ${D}, after ${c}: the block ${unkey(k)}`); } }
});
ok('made longer, it seldom changes colour', () => { let n = 0, all = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const w = worldOf(box(0, 1, 0, 1, 0, 1)); let was = readsOf(w).at(0, 0, 0).house; for (let i = 1; i <= 12; i++) { for (const c of box(0, 1, 0, 1, 0, 1)) w.cells.add(key(c[0] + dx * i, c[1], c[2] + dz * i)); const now = readsOf(w).at(0, 0, 0).house; all++; if (now !== was) n++; was = now; } } assert.ok(n <= 12, `${n} of ${all}`); return `${n} of ${all}`; });
const S4 = [[1, 0], [-1, 0], [0, 1], [0, -1]], face = (s, u, j, d) => (s === 0 ? [M - 1 - d, j, u] : s === 1 ? [d, j, M - 1 - u] : s === 2 ? [M - 1 - u, j, M - 1 - d] : [u, j, d]);
/** is there a door, as drawn: wood low down in the face s of a block's cubes */
const doorIn = (G, s) => { let n = 0; for (let u = 4; u < 8; u++) for (let j = 1; j < 5; j++) for (let d = 1; d < 4; d++) { const [i, jj, k] = face(s, u, j, d); if (G[(i * M + jj) * M + k] === MAT.wood) n++; } return n >= 12; };
const doorsOf = (c) => { const [bs, R, w] = buildings(c); return bs.map((b) => { const out = []; for (const k of b) { const [x, y, z] = unkey(k), G = cubes(R, x, y, z); S4.forEach(([dx, dz], s) => { if (!w.has(x + dx, y, z + dz) && doorIn(G, s)) out.push({ at: [x, y, z], s, front: [x + dx, y, z + dz] }); }); } return out; }); };
for (const [n, c] of [...Object.entries(plans), ['a tower with two wings', joined], ['a house set back', stepped], ...['courtyard', 'castle', 'house', 'harbour', 'cliff'].map((d) => [`the ${d}`, DEMOS[d]()])]) ok(`${n}: a door to each building, one or two on a level, each with floor before it and a clear way`, () => {
  const w = worldOf(c), R = readsOf(w), all = doorsOf(c); let many = 0; for (const ds of all) { assert.ok(ds.length >= 1, 'no door'); for (const d of ds) { const level = ds.filter((e) => e.at[1] === d.at[1]); assert.ok(level.length <= 2, `${level.length} doors on a level`); } many += ds.length; for (const d of ds) { const [x, y, z] = d.front, v = R.at(x, y, z); assert.ok(y === 0 || w.has(x, y - 1, z), 'a door over nothing'); assert.ok(y === 0 || !R.at(x, y, z).roof, 'a door onto a pitched roof'); assert.ok(!v.bed && !v.tree && !v.pool, `a door onto ${v.bed ? 'a bed' : v.tree ? 'a tree' : 'water'}`); } } return `${many} in ${all.length}`;
});
ok('the door of a plain long house is in the middle of a long side', () => { const [[d]] = doorsOf(plans['a terrace 2 x 9']); assert.ok(d.s < 2 && Math.abs(d.at[2] - 4) < 1, JSON.stringify(d)); });
ok('the courtyard: one door at the middle of the back of its porch, and one to the street', () => { const [ds] = doorsOf(DEMOS.courtyard()); assert.deepEqual(ds.filter((d) => d.front[0] > 1 && d.front[0] < 9 && d.front[2] > 0 && d.front[2] < 8).map((d) => d.at), [[5, 0, 8]]); assert.equal(ds.length, 2); });
ok('the harbour: every house has a door onto the quay', () => { for (const ds of doorsOf(DEMOS.harbour())) assert.ok(ds.some((d) => d.at[1] === 1 && d.front[2] === 8), JSON.stringify(ds)); });
ok('a small tower has one door, and another onto the wall it stands in; a house set back, one onto its terrace; a garden wall, none', () => { assert.equal(doorsOf(plans['a tower six high'])[0].length, 1); for (const ds of doorsOf(DEMOS.castle())) assert.deepEqual(ds.map((d) => d.at[1]).sort(), [0, 3], 'a tower: one on the ground, one onto the top of the wall'); assert.ok(doorsOf(stepped)[0].some((d) => d.at[1] === 2)); assert.ok(doorsOf(DEMOS.house())[0].every((d) => d.at[1] === 0)); });
ok('a ledge is paved, a turret stands straight, and nothing is drawn through its roof', () => { const R = readsOf(worldOf([...stepped, ...box(0, 0, 4, 5, 0, 0)])); assert.ok(count(cubes(R, 2, 1, 2), MAT.paving) >= M * M, 'paved'); const G = cubes(R, 0, 5, 0), T = cubes(R, 0, 6, 0); assert.ok(R.at(0, 5, 0).house && G[6 * M] && G[((M - 1) * M + 6) * M + M - 1], 'as wide as its cell'); assert.ok(count(T, MAT.roof) > 0 && count(T, MAT.trim) === 0); });
ok('no wall of any demo has a door behind a bed or over water', () => { let n = 0; for (const [name, f] of Object.entries(DEMOS)) { const c = f(), w = worldOf(c), R = readsOf(w); for (const [x, y, z] of c) { const G = cubes(R, x, y, z); S4.forEach(([dx, dz], s) => { if (w.has(x + dx, y, z + dz)) return; const v = R.at(x + dx, y, z + dz); if (v.bed || v.pool || v.tree) { n++; assert.ok(!doorIn(G, s), `${name}: a door at ${x},${y},${z} opens onto ${v.bed ? 'a bed' : 'water'}`); } }); } } return `${n} walls looked at`; });

// ─── domes ───
/** how many separate domes stand on a build: cells over its roofs holding a good deal of dome, those that touch counted once */
const domes = (c) => {
  const w = worldOf(c), R = readsOf(w), on = new Set(); for (const [x, y, z] of c) for (let up = 1; up <= 4; up++) if (!w.has(x, y + up, z)) { const G = cubes(R, x, y + up, z); if (up === 1 ? count(G, MAT.plaster, MAT.tile) > 60 : count(G, MAT.plaster, MAT.tile, MAT.trim) > 60) on.add([x, y + up, z].join()); } else break;
  let n = 0; const left = new Set(on); while (left.size) { n++; const q = [left.values().next().value]; left.delete(q[0]); while (q.length) { const [x, y, z] = q.pop().split(',').map(Number); for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 1], [1, 0, -1], [-1, 0, 1], [-1, 0, -1]]) { const k = [x + d[0], y + d[1], z + d[2]].join(); if (left.delete(k)) q.push(k); } } } return [n, on.size];
};
/** where cubes of dome stand over a roof, as an outline in cubes: its width each way, and whether it's the same seen from each side */
const outline = (c, h) => { const R = readsOf(worldOf(c)), xs = [], zs = []; const s = new Set(); for (const [x, y, z] of c) if (y === h) { const G = cubes(R, x, y + 1, z); for (let i = 0; i < M; i++) for (let k = 0; k < M; k++) if ([MAT.plaster, MAT.tile, MAT.trim, MAT.glass].includes(G[(i * M + 5) * M + k])) { xs.push(x * M + i); zs.push(z * M + k); s.add(`${x * M + i},${z * M + k}`); } } const [a, b, e, f] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; let even = true; for (const p of s) { const [x, z] = p.split(',').map(Number); even &&= s.has(`${a + b - x},${z}`) && s.has(`${x},${e + f - z}`); } return { wide: b - a + 1, deep: f - e + 1, even }; };
for (const [w, d] of [[4, 4], [5, 5], [6, 5], [8, 8], [12, 6]]) ok(`a roof of ${w} x ${d} over a room bears one dome, round and even`, () => { const c = hollow(w, d, 3), [n] = domes(c); assert.equal(n, 1, `${n} domes`); const o = outline(c, 2); assert.ok(o.even && o.wide === o.deep && o.wide >= M, JSON.stringify(o)); return `${(o.wide / M).toFixed(1)} blocks across`; });
ok('no dome on rock, nor on a floor laid on the ground', () => { assert.equal(domes(box(0, 7, 0, 3, 0, 7))[0], 0, 'rock'); assert.equal(domes(box(0, 7, 0, 0, 0, 7))[0], 0, 'floor'); });
ok('a dome makes way for a block set on the roof where it stood', () => { const c = [...hollow(6, 6, 3), [2, 3, 2], [3, 3, 3]]; assert.equal(domes(c)[0], 0); });

// ─── the demos hold what they say ───
const holds = (name, f) => { const c = DEMOS[name](), R = readsOf(worldOf(c)), by = {}; const see = (r) => { for (const k of ['house', 'rock', 'pool', 'harbour', 'bed', 'tree', 'roof']) if (r[k]) by[k] = (by[k] ?? 0) + 1; }; for (const k of drawnOf ? drawnOf(worldOf(c), R) : around(c)) see(R.at(...unkey(k))); f(by); return JSON.stringify(by); };
ok('the house is a house, with a garden', () => holds('house', (b) => assert.ok(b.house > 10 && b.roof > 5 && b.bed > 0, JSON.stringify(b))));
ok('boats in about one space in three along a quay, never side by side, and only against a wall', () => {
  let boats = 0, spaces = 0; const kinds = new Set();
  for (const c of [DEMOS.harbour(), DEMOS.cliff(), [...box(0, 0, 0, 0, 0, 16), ...box(16, 16, 0, 0, 0, 16), ...box(0, 16, 0, 0, 16, 16)]]) {
    const has = worldOf(c), R = readsOf(has), at = (x, z) => R.at(x, 0, z), wall = (x, z) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => at(x + a, z + b).solid).length;
    for (let x = -4; x < 24; x++) for (let z = -4; z < 24; z++) { const r = at(x, z); if (!r.harbour) { assert.equal(r.boat, 0); continue; } if (wall(x, z) === 1) spaces++; if (!r.boat) continue; boats++; kinds.add(r.boat); assert.equal(wall(x, z), 1); for (const [a, b] of [[1, 0], [0, 1]]) assert.equal(at(x + a, z + b).boat, 0, `two together at ${x},${z}`); }
  }
  assert.ok(boats > spaces * 0.2 && boats < spaces * 0.45, `${boats} in ${spaces}`); assert.equal(kinds.size, 4); return `${boats} boats in ${spaces} spaces`;
});
ok('the harbour is a harbour, with houses', () => holds('harbour', (b) => assert.ok(b.harbour > 20 && b.house > 10, JSON.stringify(b))));
ok('the hall has its dome', () => assert.equal(domes(DEMOS.hall())[0], 1));
ok('the cliff is rock with houses over a harbour, and no roof on its paths', () => holds('cliff', (b) => { assert.ok(b.rock > 400 && b.harbour > 20, JSON.stringify(b)); const c = DEMOS.cliff(), R = readsOf(worldOf(c)); for (const [x, y, z] of [[0, 5, 11], [4, 6, 11], [7, 5, 11], [11, 8, 11], [1, 7, 15], [5, 8, 15], [8, 7, 15], [4, 8, 19], [9, 9, 19], [12, 8, 19]]) { assert.ok(R.at(x, y, z).house, `a house at ${x},${z}`); assert.ok(R.at(x, y + 1, z).roof); } assert.equal(R.at(5, 3, 9).roof, 0, 'the path before the houses is open'); }));

// ─── remembered, and drawn again ───
let seed = 11; const rnd = (n) => Math.floor(((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
const starts = [stepped, joined, hollow(6, 5, 3), box(0, 4, 0, 5, 0, 3), plans['an L'], DEMOS.courtyard(), [...box(0, 6, 0, 2, 0, 5), ...box(1, 2, 3, 8, 1, 2)], ring(8, 2)];
/** every cell that could hold anything, well past a build */
const wide = (w) => { const s = new Set(); for (const k of w.cells) { const [x, y, z] = unkey(k); for (let a = -3; a <= 3; a++) for (let b = -3; b <= 5; b++) for (let c = -3; c <= 3; c++) if (y + b >= 0) s.add(key(x + a, y + b, z + c)); if (!y) for (let a = -12; a <= 12; a++) for (let c = -12; c <= 12; c += a ? 1 : 1) if (!a || !c || Math.abs(a) < 7 && Math.abs(c) < 7) s.add(key(x + a, 0, z + c)); } return s; };
ok('after any edit, what is remembered is what a fresh look gives', () => {
  let n = 0; for (let t = 0; t < starts.length; t++) { const w = worldOf(starts[t]), R = readsOf(w); for (const k of wide(w)) R.at(...unkey(k));
    for (let e = 0; e < 30; e++) { const base = [...w.cells], near = unkey(base[rnd(base.length)]), p = [near[0] + rnd(3) - 1, Math.max(0, near[1] + rnd(4) - 1), near[2] + rnd(3) - 1], k = key(...p); w.cells.has(k) ? w.apply([], [k]) : w.apply([k]); R.changed([k]); n++; const F = readsOf(w); for (const q of wide(w)) { const c = unkey(q); assert.equal(R.at(...c).name, F.at(...c).name, `edit ${n} at ${p}: the cell ${c} is out of date`); } } } return `${n} edits`;
});
ok('and every shape an edit changes is one the page is told to make again', () => {
  let n = 0, told = 0, real = 0; for (let t = 0; t < starts.length; t++) { const w = worldOf(starts[t]); let R = readsOf(w); const name = (k) => patch((i, j, l) => R.at(i, j, l), ...unkey(k)).name;
    for (let e = 0; e < 8; e++) { const base = [...w.cells], near = unkey(base[rnd(base.length)]), k = key(near[0] + rnd(3) - 1, Math.max(0, near[1] + rnd(4) - 1), near[2] + rnd(3) - 1), see = wide(w), before = new Map([...see].map((q) => [q, name(q)])); w.cells.has(k) ? w.apply([], [k]) : w.apply([k]); const list = around(R.changed([k])); n++; told += list.size; for (const q of see) if (name(q) !== before.get(q)) { real++; assert.ok(list.has(q), `${unkey(q)} changed when ${unkey(k)} did, and nobody was told`); } } } return `${n} edits: ${Math.round(told / n)} looked at, ${Math.round(real / n)} made again, each`;
});
for (const [n, c] of [['the courtyard', DEMOS.courtyard()], ['the harbour', DEMOS.harbour()], ['the hall', DEMOS.hall?.() ?? []], ['a basin 17 across', [...box(0, 0, 0, 0, 0, 18), ...box(18, 18, 0, 0, 0, 18), ...box(0, 18, 0, 0, 0, 0)]], ['the castle', DEMOS.castle()]]) ok(`a reload draws all there is of ${n}`, () => { const w = worldOf(c), R = readsOf(w), d = drawnOf(w, R); let all = 0; for (const k of wide(w)) if (patch((i, j, l) => R.at(i, j, l), ...unkey(k)).name) { all++; if (!d.has(k)) { const G = cubes(R, ...unkey(k)); assert.ok(!G.some(Boolean), `${unkey(k)} holds something and isn't drawn`); } } return `${d.size} cells looked at, ${all} shaped`; });
console.log(bad ? `${bad} FAILED` : 'blocks read right'); process.exit(bad ? 1 : 0);
