// The head at each round 9A panel's solved camera (turnaround.py → turnaround-cams.json), photographic and clay, a long
// lens (nearly the weak perspective the cameras were solved in), for the overlays (turnaround-compose.py).
// (node cells/lab/devtools/actor/turnaround.mjs <out>)
import { join, dirname } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withWood } from '../harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const C = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'turnaround-cams.json'), 'utf8'));
await withWood(async (lab) => {
  const page = await lab.open('actor=lab', { width: 800, height: 800 });
  for (let i = 0; i < 80 && !(await page.evaluate(() => window.__actor?.ready())); i++) await page.waitForTimeout(250);
  await page.waitForTimeout(600);
  for (const [name, c] of Object.entries(C)) for (const [pn, mode] of [['photo', 0], ['clay', 1]]) {
    await page.evaluate((o) => window.__actor.set(o), { camYaw: c.yaw, camPitch: c.pitch, dist: 4, mm: 300, mode, flag: 0, ref: false, aboutNeck: false, headYaw: 0, headPitch: 0, gaze: 0, gazeYaw: 0, t: -1, obs: true });
    await page.waitForTimeout(120); await page.screenshot({ path: join(out, `${name}-${pn}.png`) });
  }
});
console.log('→', out);
