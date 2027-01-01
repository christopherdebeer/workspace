/**
 * Village, without a page: what's planned for a build, and what's made of it.
 *   node devtools/village.test.mjs [plans|edits|parts|rock]   (all of them, without a name)
 */
import { createRequire } from 'node:module'; import { bundleNode, checks } from './harness.mjs'; import { writeFileSync, mkdtempSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { tmpdir } from 'node:os'; import { fileURLToPath } from 'node:url';
const need = createRequire(import.meta.url), lab = join(dirname(fileURLToPath(import.meta.url)), '..'), entry = join(mkdtempSync(join(tmpdir(), 'village-')), 'e.ts'), from = (p) => JSON.stringify(join(lab, 'client', p));
writeFileSync(entry, `export * from ${from('blocks/world')}; export { DEMOS } from ${from('blocks/demos')}; export { Mason, make } from ${from('village/mason')}; export { Work } from ${from('village/yard')}; export { cover } from ${from('village/house')};`);
const V = need(await bundleNode(entry)), { key, unkey, DEMOS, Mason, make, Work, cover } = V, { ok, done } = checks(), only = process.argv[2], run = (n, f) => { if (!only || only === n) f(); };
const build = (cells) => { const m = new Mason(); m.edit(cells.map((c) => key(...c)), []); return m; }, box = (x0, x1, y0, y1, z0, z1) => { const o = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) o.push([x, y, z]); return o; };
const plansOf = (m) => { const { todo } = m.due(); return new Map(todo.map((t) => [t.id, t.plan])); }, parts = (p) => [...p.values()].flatMap((v) => v.parts ?? []), count = (p) => { const n = {}; for (const [k] of parts(p)) n[k] = (n[k] ?? 0) + 1; return n; }, houses = (p) => [...p.entries()].filter(([k]) => k[0] === 'h').map(([, v]) => v.house), towers = (p) => [...p.keys()].filter((k) => k[0] === 't').length;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

run('plans', () => {
  ok('an L is covered by two rectangles', cover([[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]]).length === 2, cover([[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]]));
  const L = plansOf(build([...box(0, 5, 0, 1, 0, 1), ...box(0, 1, 0, 1, 2, 5)])), h = houses(L);
  ok('an L is one house, with two roofs crossing', h.length === 1 && h[0].roofs.length === 2, h.map((q) => q.roofs.length));
  ok('… and a front door', h[0].walls.flatMap((w) => w.holes).filter((o) => o.kind === 'door').length >= 1, 0);
  ok('… every opening inside its wall, none over another', h[0].walls.every((w) => w.holes.every((o, i) => o.x >= w.a0 - 1e-6 && o.x + o.w <= w.a1 + 1e-6 && o.y >= w.y0 - 1e-6 && o.y + o.h <= w.y1 + 1e-6 && w.holes.every((q, j) => j <= i || q.x >= o.x + o.w - 1e-6 || q.x + q.w <= o.x + 1e-6 || q.y >= o.y + o.h - 1e-6 || q.y + q.h <= o.y + 1e-6))), h[0].walls.flatMap((w) => w.holes).slice(0, 4));
  const court = plansOf(build(DEMOS.courtyard())), c = count(court); ok('the courtyard: one house, its court paved and planted, water in it, a gate under an arch', houses(court).length === 1 && c.court > 4 && c.bed > 4 && c.pool > 0 && c.arch === 1 && c.teeth === 1, c);
  const castle = plansOf(build(DEMOS.castle())), q = count(castle); ok('the castle: four towers, walls between them with teeth, an arch for its gate', houses(castle).filter((t) => t.tower).length === 4 && q.wall > 30 && q.arch === 1, [houses(castle).length, q]);
  const hall = plansOf(build(DEMOS.hall())), d = count(hall); ok('the hall: a dome, windows all round, its roof with a balustrade, a tower at each side', d.dome === 1 && d.bay >= 16 && d.edge === 28 && towers(hall) === 2, [d, towers(hall)]);
  const arc = count(plansOf(build(DEMOS.aqueduct()))); ok('the aqueduct: eight arches on ten piers', arc.arch === 8 && arc.pier === 10, arc);
  const cliff = plansOf(build(DEMOS.cliff())), k = count(cliff); ok('the cliff: rock, terraces with parapets, ten houses, water and boats', [...cliff.keys()].filter((i) => i[0] === 'r').length > 20 && k.turf > 100 && k.edge > 60 && houses(cliff).length === 10 && k.water > 50 && k.boat > 2, [k, houses(cliff).length]);
  const gate = count(plansOf(build([[0, 0, 0], [1, 0, 0], [3, 0, 0], [4, 0, 0]]))); ok('a gap in a garden wall has a gate', gate.gate === 1, gate);
  ok('one block by itself is a hut with a door', towers(plansOf(build([[0, 0, 0]]))) === 1, 0);
  ok('nothing built: only ground', same([...plansOf(build([])).keys()], ['slab']), 0);
});

run('edits', () => {
  // (however a build came to be, it's the same place: every plan after edits is what it would be from nothing)
  let edits = 0, made = 0, wrong = null; const t0 = Date.now();
  for (const [s, name] of ['cliff', 'courtyard', 'castle', 'hall', 'harbour', 'aqueduct', 'house', null].entries()) {
    const R = seeded(s + 5), m = build(name ? DEMOS[name]() : []); m.due();
    for (let n = 0; n < 24 && !wrong; n++) {
      const all = [...m.world.cells], add = [], del = [];
      for (let i = 0; i < 1 + R() * 4; i++) {
        if (all.length && R() < 0.4) { del.push(all[Math.floor(R() * all.length)]); continue; }
        const b = all.length ? unkey(all[Math.floor(R() * all.length)]) : [0, 0, 0], a = Math.floor(R() * 3), c = [...b]; c[a] += R() < 0.5 && !(a === 1 && !c[1]) ? -1 : 1; if (!m.world.cells.has(key(...c))) add.push(key(...c));
      }
      m.edit([...new Set(add)], [...new Set(del)].filter((k) => !add.includes(k))); made += m.due().todo.length; edits++;
      const f = new Mason(); f.edit([...m.world.cells], []); f.due();
      for (const [id, p] of f.plans) if (m.plans.get(id) !== p) { wrong = { name, n, id, was: m.plans.get(id)?.slice(0, 200), is: p.slice(0, 200), add: add.map(unkey), del: del.map(unkey) }; break; }
      if (!wrong && m.plans.size !== f.plans.size) wrong = { name, n, extra: [...m.plans.keys()].filter((k) => !f.plans.has(k)) };
    }
  }
  ok(`after any edit, the place is what it would be from nothing (${edits} edits, ${(made / edits).toFixed(1)} pieces made again each, ${Date.now() - t0} ms)`, !wrong, wrong);
  // (several sharing the work make what one would; and what's sent is all that's needed)
  const cells = DEMOS.cliff().map((c) => key(...c)), page = [new Map(), new Map()];
  [1, 3].forEach((n, i) => { const w = Array.from({ length: n }, () => new Work((t) => { if ('id' in t) { if (t.mesh) page[i].set(t.id, t.mesh.i.length); else page[i].delete(t.id); } })); w.forEach((q, j) => { q.ask({ v: 0, add: cells, del: [], share: [j, n] }); q.step(); q.step(); q.ask({ v: 1, add: [key(5, 9, 10)], del: [key(4, 6, 11), key(12, 8, 11)] }); while (q.step()); }); });
  ok('three sharing the work make what one does, changed while they work', same([...page[0]].sort(), [...page[1]].sort()) && page[0].size > 50, [page[0].size, page[1].size]);
});

run('parts', () => {
  let worst = 0; const total = {};
  for (const name of Object.keys(DEMOS)) {
    const p = plansOf(build(DEMOS[name]())); let tris = 0, coarse = 0, bad = null;
    for (const [id, plan] of p) {
      const t = performance.now(), m = make(plan); worst = Math.max(worst, performance.now() - t); if (!m) continue;
      tris += m.i.length / 3; coarse += m.coarse / 3;
      if (!(m.s > 0 && m.s < 60) || m.o.some((v) => !Number.isFinite(v)) || m.spots.some((v) => !Number.isFinite(v)) || m.i.some((i) => i * 16 >= m.v.length)) bad ??= id;
      const again = make(plan); if (again.i.length !== m.i.length || !again.v.every((v, i) => v === m.v[i])) bad ??= `${id} (not the same made twice)`;
    }
    total[name] = [Math.round(tris / 1000), Math.round(coarse / 1000)]; if (bad) ok(`${name} is sound`, false, bad);
  }
  ok(`every piece is sound, and made the same twice; thousands of triangles, and without the fine work: ${Object.entries(total).map(([k, v]) => `${k} ${v.join('/')}`).join(', ')}; the slowest piece ${worst.toFixed(0)} ms`, Object.values(total).every(([a, b]) => a < 700 && b < 300), total);
});
run('rock', () => {
  const R = seeded(3), cells = DEMOS.cliff(); for (let i = 0; i < 60; i++) { const x = Math.floor(R() * 14), z = 9 + Math.floor(R() * 12), y = Math.floor(R() * 7); cells.push(...box(x, x + 1, y, y, z, z + 1)); }
  const m = build(cells), rocks = [...plansOf(m)].filter(([k]) => k[0] === 'r'), { site } = m, edges = new Map(), spot = new Map(), P = [], gone = []; let faces = 0;
  // (a corner is the same corner in every piece it's in)
  const name = (p) => { const c = p.map((v) => Math.round(v * 200)); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) for (const i of spot.get(`${c[0] + a},${c[1] + b},${c[2] + d}`) ?? []) if (P[i].every((v, k) => Math.abs(v - p[k]) < 0.0015)) return i; const k = c.join(); spot.set(k, [...(spot.get(k) ?? []), P.length]); P.push(p); return P.length - 1; };
  for (const [, plan] of rocks) {
    const g = make(plan); if (!g) continue; const Q = new Int16Array(g.v.buffer), id = []; for (let i = 0; i < g.v.length / 16; i++) { if (g.v[i * 16 + 11] !== 3) continue; id[i] = name([0, 1, 2].map((k) => g.o[k] + (Q[i * 8 + k] / 32767) * g.s)); if (!g.v[i * 16 + 15]) gone[id[i]] = true; }
    for (let t = 0; t < g.i.length; t += 3) { const v = [0, 1, 2].map((k) => id[g.i[t + k]]); if (v.some((n) => n === undefined)) continue; faces++; for (let k = 0; k < 3; k++) { const a = v[k], b = v[(k + 1) % 3], e = a < b ? `${a},${b}` : `${b},${a}`; edges.set(e, (edges.get(e) ?? 0) + 1); } }
  }
  // (an edge with one face only is a tear, unless it's out of sight: under the ground, or gone in under what's built)
  let torn = 0, first = null; for (const [e, n] of edges) if (n === 1) { const v = e.split(',').map(Number); if (v.every((i) => gone[i] || P[i][1] < -0.03)) continue; torn++; first ??= v.map((i) => P[i]); }
  ok(`rock has no tears in it, in a piece or between them (${rocks.length} pieces, ${faces} faces)`, faces > 30000 && !torn, { torn, first, faces });
  // (it keeps near its own blocks, and off the lanes and the steps)
  let far = null, block = null; for (const [i, p] of P.entries()) { if (gone[i]) continue; const [x, y, z] = p.map(Math.floor); let near = false; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (site.rocky(x + a, Math.max(0, y + b), z + c)) { const d = Math.hypot(...[[p[0], x + a], [p[1], y + b], [p[2], z + c]].map(([v, n]) => Math.max(0, n - v, v - n - 1))); if (d < 0.8) near = true; } if (!near) far ??= p; const k = key(x, y, z), u = p[1] - y; // (over a lane, and over the treads of a flight: the rest of its cell is its own stonework)
    if ((site.ways.lanes.has(k) || site.ways.built.has(key(x, y - 1, z))) && Math.max(Math.abs(p[0] - x - 0.5), Math.abs(p[2] - z - 0.5)) < 0.15 && u > 0.1) block ??= p; }
  ok('it keeps near its own blocks', !far, far); ok('and stands in nobody’s way', !block, block);
});
done();
