// Mote's liquid bodies as tinyNeDO's trainer takes them (devtools/mote-tiny-train.py): the smooth creature's
// tetrahedra, its skin's triangles, and the clusters the page's own coarsen() makes of it (so the network trains on the
// very graph it runs on). node mote-tiny-meshes.mjs out.json [seed:h ...]   (default: 7:0.016 3:0.016 7:0.02 7:0.013)
import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';
const dir = new URL('../client/mote/', import.meta.url).pathname;
const out = await build({ stdin: { contents: `export * from './creature'; export * from './tiny';`, resolveDir: dir, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const path = process.argv[2] ?? 'mote-meshes.json';
const specs = (process.argv.length > 3 ? process.argv.slice(3) : ['7:0.016', '3:0.016', '7:0.02', '7:0.013']).map((s) => s.split(':').map(Number));
const meshes = specs.map(([seed, h]) => {
  const c = M.makeCreature(seed, h, true), m = c.mesh, g = M.coarsen(m.n, c.nbrStart, c.nbr);
  console.log(`seed ${seed} h ${h}: ${m.n} points, ${m.nt} tetrahedra, ${m.surf.length / 3} skin triangles, ${g.C} clusters, R ${m.R.toFixed(4)}`);
  return { seed, h, R: m.R, rest: Array.from(m.rest, (v) => +v.toFixed(7)), tets: Array.from(m.tets), surf: Array.from(m.surf), cluster: Array.from(g.id) };
});
writeFileSync(path, JSON.stringify(meshes));
console.log('wrote', path);
