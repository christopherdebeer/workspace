// The temple and the ear at the angle where William stops looking photographic (research.md, 7l; Astra: about 3.05 s
// into the comparison turn, camera azimuth −79°): the final texture, flat materials (no photograph), the source of each
// point, and clay, for the head as it is and the hair candidate; close, and wide.
// (node cells/lab/devtools/actor/temple.mjs <out>)
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { withWood } from '../harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
await withWood(async (lab) => {
  for (const [tag, q] of [['A', ''], ['H', '&hair=9a']]) {
    const page = await lab.open('actor=lab' + q, { width: 800, height: 800 });
    for (let i = 0; i < 80 && !(await page.evaluate(() => window.__actor?.ready())); i++) await page.waitForTimeout(250);
    await page.waitForTimeout(600);
    for (const [fr, dist, yaw] of [['close', 0.32, -79], ['wide', 0.62, -79]]) for (const [pn, mode] of [['final', 0], ['flat', 6], ['sources', 7], ['clay', 1]]) {
      await page.evaluate((o) => window.__actor.set(o), { camYaw: yaw, camPitch: 8, dist, mm: 50, mode, flag: 0, ref: false, aboutNeck: false, headYaw: 0, headPitch: 0, gaze: 0, gazeYaw: 0, t: -1, obs: true });
      await page.waitForTimeout(120); await page.screenshot({ path: join(out, `${tag}-${fr}-${pn}.png`) });
    }
    await page.close();
  }
});
console.log('→', out);
