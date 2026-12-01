// Renders the head at each turnaround panel's solved camera (sheet.py → sheet.json), photographic and clay, for the
// comparison (sheet-compose.py). (node cells/lab/devtools/actor/sheet.mjs <out>)
import { join, dirname } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withWood } from '../harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const S = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'sheet.json'), 'utf8'));
await withWood(async (lab) => {
  const page = await lab.open('actor=lab', { width: S.canvas, height: S.canvas });
  for (let i = 0; i < 80 && !(await page.evaluate(() => window.__actor?.ready())); i++) await page.waitForTimeout(250);
  await page.waitForTimeout(500);
  for (const [name, p] of Object.entries(S.panels)) for (const [pn, mode] of [['photo', 0], ['clay', 1]]) {
    await page.evaluate((o) => window.__actor.set(o), { camYaw: p.yaw, camPitch: p.pitch, dist: S.dist, mm: S.mm, mode, flag: 0, ref: false, aboutNeck: false, headYaw: 0, headPitch: 0, gaze: 0, gazeYaw: 0, t: -1, obs: true });
    await page.waitForTimeout(120);
    await page.screenshot({ path: join(out, `${name}-${pn}.png`) });
  }
});
console.log('→', out);
