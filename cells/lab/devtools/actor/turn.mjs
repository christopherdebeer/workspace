// Astra's slow-turn test (research.md, 7g): the head large, the light fixed (the lab's), the camera going round to his
// right from the card's side through the temple's handover, past the ear, to behind it; frames for a video.
// (node cells/lab/devtools/actor/turn.mjs <out> [from° to° seconds [pass: 0 photographic, 1 clay, 2 sources]])
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { withWood } from '../harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const [a, b, secs, pass] = [Number(process.argv[3] ?? -5), Number(process.argv[4] ?? -150), Number(process.argv[5] ?? 6), Number(process.argv[6] ?? 0)];
await withWood(async (lab) => {
  const page = await lab.open('actor=lab' + (process.env.LABQ ?? ''), { width: 720, height: 720 });
  for (let i = 0; i < 80 && !(await page.evaluate(() => window.__actor?.ready())); i++) await page.waitForTimeout(250);
  await page.waitForTimeout(800);
  const n = Math.round(secs * 24);
  for (let k = 0; k < n; k++) {
    const u = k / (n - 1), e = u * u * (3 - 2 * u);
    await page.evaluate((o) => window.__actor.set(o), { camYaw: a + (b - a) * e, camPitch: 8, dist: Number(process.env.DIST ?? 0.62), mm: 50, mode: pass, flag: 0, ref: false, aboutNeck: false, headYaw: 0, headPitch: 0, gaze: 0, gazeYaw: 0, t: -1, obs: true });
    await page.screenshot({ path: join(out, `f${String(k).padStart(4, '0')}.png`) });
  }
});
console.log('→', out);
