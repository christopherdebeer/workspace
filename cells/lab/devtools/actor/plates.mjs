// Plates for targeted observations of the canonical head (research.md, 7d): each view in clay (the beauty plate),
// depth, normals, confidence (green: what we have, magenta: what's asked for) and the photographic head as it is
// (unobserved flagged), 1024 × 1024. (node cells/lab/devtools/actor/plates.mjs <out>)
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withWood } from '../harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
// (camera angles in his head frame: +yaw to his left in the lab's terms, so his right side is camera yaw −60)
// (round 7's by default; another round's as JSON in PLATE_VIEWS, e.g. round 8: [["1-right-130",-130,0],["2-left-130",130,0]])
const VIEWS = process.env.PLATE_VIEWS ? JSON.parse(process.env.PLATE_VIEWS) : [['1-right-60', -60, 0], ['2-low-jaw', -15, -30], ['3-left-60', 60, 0], ['4-rear', 180, 5]];
const PASSES = [['beauty-clay', 1], ['depth', 4], ['normal', 5], ['confidence', 2], ['now-photographic', 0]];
const info = {};
await withWood(async (lab) => {
  const page = await lab.open('actor=lab', { width: 1024, height: 1024 });
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__actor?.ready())); i++) await page.waitForTimeout(250);
  for (const [name, cy, cp] of VIEWS) {
    mkdirSync(join(out, name), { recursive: true });
    for (const [pn, mode] of PASSES) {
      await page.evaluate((o) => window.__actor.set(o), { camYaw: cy, camPitch: cp, headYaw: 0, headPitch: 0, dist: 0.62, mm: 50, mode, flag: mode === 0 ? 1 : 0, ref: false, aboutNeck: false });
      await page.waitForTimeout(100);
      await page.screenshot({ path: join(out, name, `${name}-${pn}.png`) });
    }
    info[name] = { cameraYawDeg: cy, cameraPitchDeg: cp, distanceM: 0.62, lensMm: 50, sensor: '36 × 36 mm crop of a 36 × 24 frame, 1024 px', note: 'camera on a sphere round the point between his eyes; yaw + to his left, pitch + above' };
  }
  await page.evaluate((o) => window.__actor.set(o), { ref: true, dist: 0.62, mode: 0, flag: 0 });
  await page.waitForTimeout(100); await page.screenshot({ path: join(out, 'reference-card-view.png') });
});
writeFileSync(join(out, 'plates.json'), JSON.stringify(info, null, 1));
console.log('plates →', out);
