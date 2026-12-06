// The eyes and take 4 on the canonical actor (research.md, 7f), with no new pictures:
// 1. the eye test: the card's own view, his gaze raised from the book in steps to the lens card's, the head held
//    (and the lens card itself beside it, the photograph the last step should match);
// 2. take 4 through a two-shot-like camera (his front right, a little above): frames of the take, and the take as
//    frames for a video. (node cells/lab/devtools/actor/take4.mjs <out>)
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withWood } from '../harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const out = process.argv[2]; mkdirSync(join(out, 'frames'), { recursive: true });
await withWood(async (lab) => {
  const page = await lab.open('actor=lab', { width: 800, height: 800 });
  for (let i = 0; i < 80 && !(await page.evaluate(() => window.__actor?.ready())); i++) await page.waitForTimeout(250);
  await page.waitForTimeout(500);
  const meta = await page.evaluate(() => window.__actor.get().meta);
  const lens = meta.gaze.lensDeg - meta.gaze.restDeg;
  const base = { ref: true, dist: 0.55, mm: 50, mode: 0, flag: 0, headYaw: 0, headPitch: 0, gazeYaw: 0, t: -1, obs: true };
  for (const g of [0, lens * 0.33, lens * 0.66, lens]) {
    await page.evaluate((o) => window.__actor.set(o), { ...base, gaze: g });
    await page.waitForTimeout(120);
    await page.screenshot({ path: join(out, `eye-ref-${Math.round(g)}.png`) });
  }
  for (const [n, cy, cp] of [['three-quarter', -35, 5], ['profile', -80, 0]]) for (const g of [0, lens]) {
    await page.evaluate((o) => window.__actor.set(o), { ...base, ref: false, camYaw: cy, camPitch: cp, gaze: g });
    await page.waitForTimeout(120);
    await page.screenshot({ path: join(out, `eye-${n}-${Math.round(g)}.png`) });
  }
  // (take 4: a camera at his front right, a little above, 0.9 m, 50 mm)
  const cam = { ...base, ref: false, camYaw: -28, camPitch: 6, dist: 0.85 };
  let k = 0;
  for (let t = 0; t < 7; t += 1 / 24, k++) {
    await page.evaluate((o) => window.__actor.set(o), { ...cam, t });
    await page.screenshot({ path: join(out, 'frames', `f${String(k).padStart(4, '0')}.png`) });
  }
  writeFileSync(join(out, 'take4.json'), JSON.stringify({ lensGazeDeg: lens, frames: k, fps: 24, camera: cam }, null, 1));
});
console.log('→', out);
