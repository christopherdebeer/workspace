/**
 * Village's folk, without a page: does everybody stay where there's floor, and get about as people do?
 *   node devtools/folk.test.mjs
 * Everyone is followed, moment by moment, and where they are is checked against the blocks and the steps, not by their own paths.
 */
import { createRequire } from 'node:module'; import { bundleNode, checks } from './harness.mjs'; import { writeFileSync, mkdtempSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { tmpdir } from 'node:os'; import { fileURLToPath } from 'node:url';
const need = createRequire(import.meta.url), lab = join(dirname(fileURLToPath(import.meta.url)), '..'), entry = join(mkdtempSync(join(tmpdir(), 'folk-')), 'e.ts'), from = (p) => JSON.stringify(join(lab, 'client', p));
writeFileSync(entry, `export * from ${from('blocks/world')}; export { DEMOS } from ${from('blocks/demos')}; export { SIDES } from ${from('blocks/courts')}; export { Mason, make } from ${from('village/mason')}; export { Folk } from ${from('village/folk')};`);
const { key, DEMOS, SIDES, Mason, make, Folk } = need(await bundleNode(entry)), { ok, done } = checks();
const box = (x0, x1, y0, y1, z0, z1) => { const o = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) o.push([x, y, z]); return o; }, seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
/** a place, its doors kept up as it's changed */
const place = (cells) => { const m = new Mason(), doors = new Map(), at = { m, edit(add, del = []) { m.edit(add.map((c) => key(...c)), del.map((c) => key(...c))); const { todo, gone } = m.due(); for (const id of gone) doors.delete(id); for (const { id, plan } of todo) if (/^[hts]/.test(id) && id !== 'slab') doors.set(id, (make(plan)?.live ?? []).filter((l) => l.kind === 'door').map((l) => ({ o: l.o.map((v) => v - 0.5), d: l.d, w: l.w, h: l.h }))); return at; }, get doors() { return [...doors.values()].flat(); } }; return at.edit(cells); };
/** what's wrong with where someone is */
function wrong({ m, doors }, q) {
  const [x, y, z] = q.p, a = Math.round(x), c = Math.round(z), { ways } = m.site, has = (p, b, r) => m.world.has(p, b, r);
  const door = doors.find((d) => Math.hypot(x - d.o[0], z - d.o[2]) < 0.42 && Math.abs(y - d.o[1]) < 0.12); if (door) return '';
  let floor = Infinity; for (const f of ways.flights) for (const s of f.cells) if (s.x === a && s.z === c) { const [dx, dz] = s.up < 0 ? [0, 0] : SIDES[s.up], h = s.y - 0.5 + (s.up < 0 ? 0 : 0.5 + (x - a) * dx + (z - c) * dz); if (Math.abs(h - y) < Math.abs(floor - y)) floor = h; }
  for (const b of [Math.floor(y + 0.5), Math.ceil(y + 0.5)]) if (ways.stand(a, b, c) && !ways.taken.has(key(a, b, c)) && Math.abs(b - 0.5 - y) < Math.abs(floor - y)) floor = b - 0.5;
  if (Math.abs(floor - y) > 0.1) return `${q.doing} at ${q.p.map((v) => v.toFixed(2))}, where the floor is ${floor.toFixed(2)}`;
  for (const [dx, dz] of [[0.07, 0], [-0.07, 0], [0, 0.07], [0, -0.07]]) if (has(Math.round(x + dx), Math.round(y + 0.55), Math.round(z + dz))) return `${q.doing} into a wall at ${q.p.map((v) => v.toFixed(2))}`;
  return '';
}
/** watch a place for so many seconds */
function watch(pl, folk, secs, dt = 1 / 30) {
  const bad = new Map(), was = new Map(), seen = { walked: 0, stood: 0, visits: 0, touch: 0, out: 0, most: 0, climbed: 0 }, doors = pl.doors, see = { m: pl.m, doors };
  for (let t = 0; t < secs; t += dt) {
    folk.step(dt); const out = folk.out; seen.out += out.length * dt; seen.most = Math.max(seen.most, out.length);
    for (const q of folk.people) {
      const w = was.get(q); if (q.doing === 'in') { if (w) seen.visits++; was.delete(q); continue; }
      const b = wrong(see, q); if (b) bad.set(b.slice(0, 12), b); if (q.p.some(Number.isNaN)) bad.set('NaN', 'nowhere at all');
      if (w) { const d = Math.hypot(q.p[0] - w.p[0], q.p[2] - w.p[2]); seen.walked += d; seen.climbed += Math.abs(q.p[1] - w.p[1]); if (d > 0.6 * dt + 1e-6) bad.set('jump', `jumped ${d.toFixed(3)}`); if (Math.abs(q.p[1] - w.p[1]) > 0.05) bad.set('hop', `hopped ${(q.p[1] - w.p[1]).toFixed(3)} at ${q.p.map((v) => v.toFixed(2))}`); const turn = Math.abs(Math.atan2(Math.sin(q.yaw - w.yaw), Math.cos(q.yaw - w.yaw))); if (turn > 9 * dt) bad.set('spin', `spun ${turn.toFixed(2)}`); } else if (!doors.some((d) => Math.hypot(d.o[0] - q.p[0], d.o[2] - q.p[2]) < 0.3)) bad.set('from', 'came from nowhere');
      if (q.doing === 'stand') seen.stood += dt; was.set(q, { p: [...q.p], yaw: q.yaw });
    }
    for (let i = 0; i < out.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(...out[i].p.map((v, k) => v - out[j].p[k])) < 0.1) seen.touch += dt;
  }
  return { bad: [...bad.values()], ...seen };
}
const doorsOf = (pl) => pl.doors, start = (pl, seed = 7) => { const f = new Folk(seed); f.set(pl.m.walk, doorsOf(pl)); return f; };
let total = { touch: 0, out: 0 };
for (const [name, cells] of Object.entries(DEMOS)) { const pl = place(cells()), f = start(pl), w = watch(pl, f, 240); total.touch += w.touch; total.out += w.out; ok(`${name}: ${f.people.length} live here, ${w.most} out at most; ${w.walked.toFixed(0)} cells walked, ${w.climbed.toFixed(0)} climbed, ${w.visits} times home, ${w.stood.toFixed(0)} s stood`, !w.bad.length && (!f.people.length || (w.walked > 10 && w.visits > 0)), w.bad); }
{ const R = seeded(5); let worst = '', walked = 0, lived = 0;
  for (let t = 0; t < 40; t++) { const cells = [], n = 2 + Math.floor(R() * 5); for (let i = 0; i < n; i++) { const x = Math.floor(R() * 12), z = Math.floor(R() * 12); cells.push(...box(x, x + 2 + Math.floor(R() * 6), 0, Math.floor(R() * 5), z, z + 2 + Math.floor(R() * 6))); } const top = new Map(); for (const [x, y, z] of cells) top.set(`${x},${z}`, Math.max(top.get(`${x},${z}`) ?? 0, y)); for (let i = 0; i < 5; i++) { const x = Math.floor(R() * 14), z = Math.floor(R() * 14), y = (top.get(`${x},${z}`) ?? -1) + 1, w = 1 + Math.floor(R() * 2); cells.push(...box(x, x + w, y, y + 1 + Math.floor(R() * 2), z, z + 1)); }
    const pl = place(cells), f = start(pl, t), w = watch(pl, f, 90); total.touch += w.touch; total.out += w.out; walked += w.walked; lived += f.people.length; if (w.bad.length) worst ||= `${t}: ${w.bad.join('; ')}`; }
  ok(`40 places thrown together: ${lived} people walk ${walked.toFixed(0)} cells, never off a floor or into a wall`, !worst && walked > 500, worst); }
ok(`they keep out of each other's way (${((100 * total.touch) / total.out).toFixed(2)}% of the time touching)`, total.touch / total.out < 0.01, total);
{ // (built on, and taken from, as they go about: from several beginnings, for what goes wrong here is rare)
  let bad = '', left = 0, few = 99;
  for (const t of [3, 4, 5, 6, 8]) { const pl = place(DEMOS[t === 8 ? 'harbour' : 'cliff']()), f = start(pl, t), R = seeded(t), put = [];
  for (let n = 0; n < 40 && !bad; n++) { watch(pl, f, 4); const q = f.out[Math.floor(R() * f.out.length)]; if (q && n % 3) { const c = [Math.round(q.p[0]), Math.round(q.p[1] + 0.5), Math.round(q.p[2])]; if (!pl.m.world.has(...c)) { put.push(c); pl.edit([c]); } } else if (put.length) pl.edit([], [put.pop()]); f.set(pl.m.walk, doorsOf(pl)); for (const p of f.out) { const w = wrong({ m: pl.m, doors: pl.doors }, p); if (w) bad ||= `after edit ${n}: ${w}`; } const w = watch(pl, f, 1); const real = w.bad.filter((b) => !/nowhere/.test(b)); if (real.length) bad ||= `after edit ${n}: ${real.join('; ')}`; }
  left += put.length; few = Math.min(few, f.people.length); }
  ok(`200 changes where people stand, ${left} blocks left there: they go round`, !bad && few > 2, bad); }
{ const pl = place(DEMOS.cliff()), a = start(pl), b = start(pl); watch(pl, a, 30); watch(pl, b, 30); ok('the same beginning, the same comings and goings', JSON.stringify(a.people.map((q) => q.p)) === JSON.stringify(b.people.map((q) => q.p))); const f = start(pl); f.busy = 0.3; const w = watch(pl, f, 120); ok(`after dark, few are out (${w.most} at most)`, w.most > 0 && w.most <= Math.ceil(f.people.length * 0.3)); const none = new Folk(); none.set(null, []); none.step(1); ok('nowhere built, nobody there', !none.people.length); }
done();
