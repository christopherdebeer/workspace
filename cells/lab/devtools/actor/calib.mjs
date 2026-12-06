// The solver's round trip (research.md, 7j): the head rendered at exactly known cameras (calib.json's configs: yaw,
// pitch, distance, lens, size), photographic, for calibrate9.py to run the whole detection and camera pipeline on.
// (node cells/lab/devtools/actor/calib.mjs <configs.json> <out>)
import { join } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { withWood } from '../harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const C = JSON.parse(readFileSync(process.argv[2], 'utf8')), out = process.argv[3]; mkdirSync(out, { recursive: true });
await withWood(async (lab) => {
  const page = await lab.open('actor=lab', { width: 600, height: 600 });
  for (let i = 0; i < 80 && !(await page.evaluate(() => window.__actor?.ready())); i++) await page.waitForTimeout(250);
  await page.waitForTimeout(600);
  for (const c of C) {
    await page.evaluate((o) => window.__actor.set(o), { camYaw: c.yaw, camPitch: c.pitch, dist: c.dist, mm: c.mm, mode: 0, flag: 0, ref: false, aboutNeck: false, headYaw: 0, headPitch: 0, gaze: 0, gazeYaw: 0, t: -1, obs: true });
    await page.waitForTimeout(100); await page.screenshot({ path: join(out, `${c.id}.png`) });
  }
});
console.log('→', out);
