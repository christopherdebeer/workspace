/**
 * Village's ways, without a page: can you walk from the edge of the ground to every door, by what's planned?
 *   node devtools/ways.test.mjs
 * It's walked here afresh, from the blocks and the steps alone, not by how the plan was come to.
 */
import { createRequire } from 'node:module'; import { bundleNode, checks } from './harness.mjs'; import { writeFileSync, mkdtempSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { tmpdir } from 'node:os'; import { fileURLToPath } from 'node:url';
const need = createRequire(import.meta.url), lab = join(dirname(fileURLToPath(import.meta.url)), '..'), entry = join(mkdtempSync(join(tmpdir(), 'ways-')), 'e.ts'), from = (p) => JSON.stringify(join(lab, 'client', p));
writeFileSync(entry, `export * from ${from('blocks/world')}; export { DEMOS } from ${from('blocks/demos')}; export { SIDES } from ${from('blocks/courts')}; export { Mason } from ${from('village/mason')};`);
const { key, unkey, DEMOS, SIDES, Mason } = need(await bundleNode(entry)), { ok, done } = checks();
const box = (x0, x1, y0, y1, z0, z1) => { const o = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) o.push([x, y, z]); return o; }, seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const plan = (cells) => { const m = new Mason(); m.edit(cells.map((c) => key(...c)), []); const { todo } = m.due(); return { m, site: m.site, ways: m.site.ways, parts: todo.flatMap((t) => t.plan.parts ?? []) }; };

/** what's wrong with a build's ways: nothing, if it's empty */
function wrong({ m, ways, parts }) {
  const has = (x, y, z) => m.world.has(x, y, z), bad = [], filled = new Map();
  // (each flight, step by step: in the clear, on something, each cell leading on to the next, and nobody else's)
  for (const f of ways.flights) {
    let [x, y, z] = unkey(f.from), i = 0; if (!ways.stand(x, y, z)) bad.push('begins nowhere');
    for (const c of f.cells) {
      const d = SIDES.findIndex(([dx, dz]) => c.x - x === dx && c.z - z === dz); if (d < 0) bad.push(`breaks off at its cell ${i}`);
      if (c.up >= 0 ? c.up !== (d ^ 1) || c.y !== y - 1 : c.y !== y) bad.push(`its cell ${i} doesn't follow on`);
      for (let b = c.base; b <= c.y + 1; b++) { const k = key(c.x, b, c.z); if (has(c.x, b, c.z)) bad.push('goes through a block'); if (filled.has(k)) bad.push('goes through a flight'); filled.set(k, f); }
      if (!ways.stand(c.x, c.base, c.z)) bad.push('stands on nothing'); [x, y, z] = [c.x, c.y, c.z]; i++;
    }
    const [tx, ty, tz] = unkey(f.to); if (ty !== y || Math.abs(tx - x) + Math.abs(tz - z) !== 1 || !ways.stand(tx, ty, tz)) bad.push('comes down to nowhere');
  }
  const drawn = parts.filter((p) => p[0] === 'steps' || p[0] === 'landing').length, cells = ways.flights.reduce((n, f) => n + f.cells.length, 0); if (drawn !== cells) bad.push(`${drawn} of its ${cells} cells drawn`);
  // (the walk: over floors and by flights, from wherever a lane leaves the ground)
  const from = [...ways.lanes].filter(([k, v]) => { const [x, y, z] = unkey(k); return !y && SIDES.some(([dx, dz], s) => v & (1 << s) && !ways.stand(x + dx, 0, z + dz) && !has(x + dx, 0, z + dz)); }).map(([k]) => k), seen = new Set(from), list = [...from], hop = new Map();
  for (const f of ways.flights) for (const [a, b] of [[f.from, f.to], [f.to, f.from]]) hop.set(a, [...(hop.get(a) ?? []), b]);
  for (let n = 0; n < list.length; n++) { const [x, y, z] = unkey(list[n]); for (const k of [...SIDES.filter(([dx, dz]) => ways.stand(x + dx, y, z + dz)).map(([dx, dz]) => key(x + dx, y, z + dz)), ...(hop.get(list[n]) ?? [])]) if (!seen.has(k) && !filled.has(k)) { seen.add(k); list.push(k); } }
  const doors = [...ways.lanes].filter(([, v]) => v & 16).map(([k]) => k), lost = doors.filter((k) => !seen.has(k)); if (lost.length) bad.push(`${lost.length} doors with a lane can't be walked to`);
  for (const k of ways.shut) if (seen.has(k)) bad.push('a door given up could be walked to'); if (doors.length + ways.shut.length !== ways.doors) bad.push('doors lost count of');
  for (const k of ways.lanes.keys()) if (!seen.has(k)) bad.push('a lane nobody can get to');
  // (and where a flight leaves an edge, nothing's across it)
  for (const f of ways.flights) { const [x, y, z] = unkey(f.from); if (parts.some((p) => p[0] === 'edge' && p[1] === x && p[2] === y && p[3] === z && p[4] === f.side)) bad.push('a parapet across the top of it'); }
  return [...new Set(bad)];
}

for (const [name, cells] of Object.entries(DEMOS)) { const p = plan(cells()), w = wrong(p); ok(`${name}: ${p.ways.doors} doors, all reached; ${p.ways.flights.length} flights`, !w.length && !p.ways.shut.length, [w, p.ways.shut.length]); }
const hill = (h) => [...box(0, 7, 0, h - 1, 0, 7), ...box(5, 6, h, h + 1, 5, 6)];
for (const h of [1, 2, 4]) { const p = plan(hill(h)), w = wrong(p); ok(`a house on a hill ${h} high has a flight of ${h} cells of steps up to it`, !w.length && !p.ways.shut.length && p.ways.flights.length === 1 && p.ways.flights[0].cells.filter((c) => c.up >= 0).length === h, [w, p.ways.flights.map((f) => f.cells)]); }
{ const p = plan(box(0, 5, 0, 1, 0, 5)); ok('a bare hill of some size has one too', p.ways.flights.length === 1 && !wrong(p).length, p.ways.flights.length); const q = plan(box(0, 1, 0, 3, 0, 1)); ok('a tower has none', !q.ways.flights.length, q.ways.flights.length); }
{ const R = seeded(11); let worst = '', doors = 0, shut = 0, flights = 0, slow = 0;
  for (let t = 0; t < 120; t++) {
    const cells = [], n = 2 + Math.floor(R() * 5); for (let i = 0; i < n; i++) { const x = Math.floor(R() * 12), z = Math.floor(R() * 12); cells.push(...box(x, x + 2 + Math.floor(R() * 6), 0, Math.floor(R() * 5), z, z + 2 + Math.floor(R() * 6))); }
    const top = new Map(); for (const [x, y, z] of cells) top.set(`${x},${z}`, Math.max(top.get(`${x},${z}`) ?? 0, y)); for (let i = 0; i < 5; i++) { const x = Math.floor(R() * 14), z = Math.floor(R() * 14), y = (top.get(`${x},${z}`) ?? -1) + 1, w = 1 + Math.floor(R() * 2); cells.push(...box(x, x + w, y, y + 1 + Math.floor(R() * 2), z, z + 1)); }
    const p = plan(cells), a = performance.now(), w = wrong(p); slow = Math.max(slow, performance.now() - a); doors += p.ways.doors; shut += p.ways.shut.length; flights += p.ways.flights.length; if (w.length) worst ||= `${t}: ${w.join('; ')}`;
  }
  ok(`120 places thrown together: ${flights} flights, all sound; ${doors - shut} of ${doors} doors reached; no way found to the rest`, !worst && flights > 150 && shut < doors * 0.12, [worst, doors, shut, flights]); }
done();
