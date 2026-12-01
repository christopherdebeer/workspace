// Experiment A's sweeps (research.md, 7c): the canonical head in the lab view (?actor=lab), rendered
//  - camera round a still head: yaw −60…60 in the photographic, clay and confidence passes;
//  - head turning before a still camera, the same angles the other way;
//  - the identity card's own camera (the reference view), for the regression check;
//  - pitch, both ways.
// Writes <out>/*.png and sweeps.json. (node cells/lab/devtools/actor/evaluate.mjs <out>)
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withWood } from '../harness.mjs';
process.env.EXPERIMENT = 'dialogue';
process.env.READY = '__dialogue';
const out = process.argv[2] ?? new URL('../out/actor/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const shots = [];
await withWood(async (lab) => {
  const page = await lab.open('actor=lab', { width: 900, height: 900 });
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__actor?.ready())); i++) await page.waitForTimeout(250);
  const shot = async (name, o) => {
    await page.evaluate((o) => window.__actor.set(o), { camYaw: 0, camPitch: 0, headYaw: 0, headPitch: 0, ref: false, flag: 0, dist: 0.9, aboutNeck: false, obs: true, ...o });
    await page.waitForTimeout(80); await page.screenshot({ path: join(out, `${name}.png`) }); shots.push({ name, ...o });
  };
  for (const mode of [0, 1, 2]) for (const y of [-60, -45, -30, -15, 0, 15, 30, 45, 60]) await shot(`cam-${['photo', 'clay', 'conf'][mode]}-${y}`, { mode, camYaw: y });
  for (const mode of [0, 1]) for (const y of [-60, -30, 0, 30, 60]) await shot(`head-${['photo', 'clay'][mode]}-${y}`, { mode, headYaw: (y * Math.PI) / 180 });
  for (const mode of [0, 1]) for (const p of [-30, -15, 15, 30]) await shot(`pitch-${['photo', 'clay'][mode]}-${p}`, { mode, camPitch: p });
  await shot('wire-30', { mode: 3, camYaw: 30 }); await shot('wire-0', { mode: 3 });
  await shot('ref-photo', { mode: 0, ref: true, dist: 1.3 }); await shot('ref-close', { mode: 0, ref: true, dist: 0.42 });
  for (const y of [-40, -30, -20, 20, 30, 40]) await shot(`close-cam-${y}`, { mode: 0, camYaw: y, dist: 0.42 });
  await shot('close-cam-0', { mode: 0, dist: 0.42 });
  for (const y of [-30, 30]) await shot(`close-head-${y}`, { mode: 0, headYaw: (y * Math.PI) / 180, dist: 0.42 });
  for (const y of [-30, 30]) await shot(`close-neck-${y}`, { mode: 0, camYaw: y, dist: 0.42, aboutNeck: true }); await shot('ref-flag', { mode: 0, ref: true, dist: 1.3, flag: 1 });
  for (const y of [90, 135, 180]) await shot(`cam-clay-${y}`, { mode: 1, camYaw: y });
  // (with and without round 7's observations, the card alone)
  for (const y of [-90, -60, -30, 0, 30, 60, 90, 135, 180]) { await shot(`obs-on-${y}`, { mode: 0, camYaw: y }); await shot(`obs-off-${y}`, { mode: 0, camYaw: y, obs: false }); }
  for (const p of [-35, 35]) await shot(`obs-on-p${p}`, { mode: 0, camPitch: p });
  for (const y of [-60, 0, 60, 180]) await shot(`obs-conf-${y}`, { mode: 2, camYaw: y });
  if (page.errors.length) console.log(page.errors.slice(0, 3));
  console.log('meta', JSON.stringify((await page.evaluate(() => window.__actor.get())).meta.measures));
});
writeFileSync(join(out, 'sweeps.json'), JSON.stringify(shots, null, 1));
console.log(shots.length, 'renders →', out);
