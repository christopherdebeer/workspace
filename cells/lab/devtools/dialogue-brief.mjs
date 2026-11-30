// A Dialogue: plates for a brief. Chosen moments, through their own cameras, in every pass (beauty, depth, normal,
// lines, ids, pose), open gate (16:9), plus the film as it is now there (projected, cards in) and each plate's camera
// and subjects (plate-info.json). Writes <out>/<folder>/p-<shot>-<key>-169-g2-<pass>.{jpg,png} and now-<...>.jpg.
// (node cells/lab/devtools/dialogue-brief.mjs <out>)
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withWood } from './harness.mjs';
import { SIZE_WIDE } from '../client/dialogue/plates.mjs';
process.env.EXPERIMENT = 'dialogue';
process.env.READY = '__dialogue';
const out = process.argv[2] ?? new URL('./out/brief/', import.meta.url).pathname;
const PASSES = ['beauty', 'depth', 'normal', 'lines', 'ids', 'pose'];
// folder, shot, key, u, empty set?
const CASES = [
  ['1-shot03-book', 3, 'a', 0.5, false], ['1-shot03-book', 14, 'a', 0.5, false],
  ['2-shot05-far-end', 5, 'empty', 0.5, true], ['2-shot05-far-end', 5, 'a', 0.5, false],
  ['3-shot13-glass', 13, 'a', 0.3, false], ['3-shot13-glass', 13, 'b', 0.75, false],
  ['4-shot26-platform', 26, 'empty', 0.5, true], ['4-shot26-platform', 26, 'a', 0.06, false], ['4-shot26-platform', 26, 'b', 0.94, false],
];
// (`CASES='[["folder", 5, "a", 0.85, false], ...]'` in the environment: these instead)
if (process.env.CASES) CASES.splice(0, CASES.length, ...JSON.parse(process.env.CASES));
const info = {};
await withWood(async (lab) => {
  for (const [folder, n, key, u, empty, view] of CASES) {
    const dir = join(out, folder); mkdirSync(dir, { recursive: true });
    const pad = String(n).padStart(2, '0'), base = `p-${pad}-${key}-169-g2`;
    const page = await lab.open(`plate&paused&cc=0&stills=0${empty ? '&empty' : ''}`, SIZE_WIDE);
    await page.evaluate(([n, u]) => window.__dialogue.at(n, u), [n, u]);
    // (a camera of the brief's own, [eye, target, mm], where no shot's camera stands: cut C's travelling views)
    if (view) await page.evaluate((v) => window.__dialogue.setCam(...v), view);
    await page.waitForTimeout(400);
    for (const p of PASSES) {
      await page.evaluate((p) => window.__dialogue.setPass(p), p); await page.waitForTimeout(150);
      const jpg = p === 'beauty';
      await page.screenshot({ path: join(dir, `${base}-${p}.${jpg ? 'jpg' : 'png'}`), type: jpg ? 'jpeg' : 'png', ...(jpg ? { quality: 90 } : {}) });
    }
    info[folder] ??= {};
    info[folder][`${pad}-${key}`] = { ...(await page.evaluate(() => window.__dialogue.plate())), empty };
    await page.close();
    if (!empty) {
      const now = await lab.open('plate&paused&cc=0&stills=0&pass=projected', SIZE_WIDE);
      await now.evaluate(([n, u]) => window.__dialogue.at(n, u), [n, u]);
      if (view) await now.evaluate((v) => window.__dialogue.setCam(...v), view);
      await now.waitForTimeout(1500);
      await now.screenshot({ path: join(dir, `now-${pad}-${key}-projected.jpg`), type: 'jpeg', quality: 88 });
      await now.close();
    }
    console.log(folder, base);
  }
});
for (const [folder, v] of Object.entries(info)) writeFileSync(join(out, folder, 'plate-info.json'), `${JSON.stringify(v, null, 1)}\n`);
