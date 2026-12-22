// The fungi of the open ground (client/meadow/turf-fungi.ts): seeded, clear of rocks, feet and each other, and nothing else moved for them.
import { build } from 'esbuild';
import assert from 'node:assert/strict';

const dir = new URL('../client/meadow/', import.meta.url).pathname;
const b = await build({ stdin: { contents: "export * from './turf-fungi'; export * from './rocks'; export { ecology, growMeadow, HEAD } from './meadow'; export * from './trails';", resolveDir: dir, loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'esm' });
const M = await import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].text).toString('base64'));
const world = (seed) => { const eco = M.ecology(seed), rocks = M.createRocks(seed, M.createGeology(seed)), trails = M.createWorldTrails(seed, rocks, eco); return { rocks, trails, fungi: M.createTurfFungi(seed, eco, rocks, trails) }; };

let said = '';
for (const seed of [1, 2, 7]) {
  const { fungi, rocks, trails } = world(seed), all = fungi.caps(-15, -15, 15, 15), wax = all.filter((c) => c.shape < 3), rest = all.filter((c) => c.shape >= 3);
  assert.ok(all.every((c) => Object.values(c).flat().every(Number.isFinite) && c.r > .004 && c.r < .04));
  assert.ok(wax.length > 200 && wax.length < 1100, `waxcaps in 900 m²: ${wax.length}`);
  assert.ok(rest.length > 40 && rest.length < 900, `champignons in 900 m²: ${rest.length}`);
  // the same ones, whichever way it is asked
  const again = world(seed).fungi, halves = [...again.caps(-15, -15, -.001, 15), ...again.caps(0, -15, 15, 15)], key = (c) => `${c.x},${c.y},${c.r}`;
  assert.deepEqual(halves.map(key).sort(), all.map(key).sort());
  // clear of rocks, of where feet go, and of each other
  const track = trails(-15, -15, 15, 15);
  for (const c of all) {
    assert.ok(!rocks.near(c.x, c.y, c.x, c.y).some((k) => M.under(k, c.x, c.y, 0)), 'none in a rock');
    assert.ok((track?.(c.x, c.y)?.wear ?? 0) < .42, 'none on the tread');
  }
  for (const c of wax) assert.ok(!rest.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < (o.r + c.r) * .9), 'no ring runs through a troop');
  // a ring is a ring: its caps at about one distance from its middle
  const ring = fungi.nearest('ring', 0, 0); assert.ok(ring, 'a ring within 40 m');
  const R = ring.wide / 2 - .1, on = fungi.caps(ring.x - 2, ring.y - 2, ring.x + 2, ring.y + 2).filter((c) => c.shape >= 3 && Math.abs(Math.hypot(c.x - ring.x, c.y - ring.y) - R) < .05);
  assert.ok(on.length >= 12, `${on.length} caps on the ring`);
  said += ` ${wax.length}+${rest.length}`;
}

// where a troop stands, taller things are left out, and every flower that is kept is just where it was
{
  const { fungi } = world(1), t = fungi.nearest('waxcaps', 6.5, .6), TILE = .25, i = Math.floor(t.x / TILE), j = Math.floor(t.y / TILE), r = [i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE];
  const plain = M.growMeadow(1, r, 1, [i, j]), turf = M.growMeadow(1, r, 1, [i, j], fungi.turf(...r));
  assert.ok(turf.nLeaves < plain.nLeaves * .6, `leaves ${plain.nLeaves} → ${turf.nLeaves}`);
  assert.ok(turf.nBlades > plain.nBlades, 'short grass in their place');
  const at = (m) => Array.from({ length: m.nHeads }, (_, k) => m.heads.slice(k * M.HEAD, k * M.HEAD + 3).join());
  const was = new Set(at(plain)); assert.ok(at(turf).every((h) => was.has(h)));
  const none = fungi.turf(200.1, 200.1, 200.11, 200.11); if (!none.thin) assert.deepEqual(M.growMeadow(1, r, 1, [i, j], none), plain);
}
const meshes = M.capMeshes(); assert.equal(meshes.length, M.CAPS);
for (const m of meshes) { assert.ok(m.vertices.every(Number.isFinite)); assert.ok(m.indices.every((k) => k < m.vertices.length / 9)); }
console.log(`meadow fungi ok: waxcaps + champignons in 900 m²:${said}`);
