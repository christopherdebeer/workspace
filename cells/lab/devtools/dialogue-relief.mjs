// A Dialogue's relief cards in the player itself: chosen moments in the Projected pass, flat (`relief=0`) and as
// relief, through the shot's camera and from moved ones (15 cm right, a 10° orbit round the nearer man's head, a
// 30 cm dolly in; for 18, the end of its push). Writes <out>/<case>-<flat|relief>-<view>.jpg and relief.json.
// (node cells/lab/devtools/dialogue-relief.mjs [out])
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withWood } from './harness.mjs';
process.env.EXPERIMENT = 'dialogue';
process.env.READY = '__dialogue';
const out = process.argv[2] ?? new URL('./out/relief/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const CASES = [['two7', 7, 0.5], ['glass13', 13, 0.5], ['glass1', 1, 0.6], ['push18', 18, 0.03], ['turn9', 9, 0.5], ['leave22', 22, 0.4], ['walk6', 6, 0.3]].filter((c) => !process.env.ONLY || process.env.ONLY.split(',').includes(c[0]));
const sub = (a, b) => a.map((x, i) => x - b[i]), add = (a, b) => a.map((x, i) => x + b[i]), mulS = (a, s) => a.map((x) => x * s);
const norm = (a) => mulS(a, 1 / Math.hypot(...a));
const report = {};
await withWood(async (lab) => {
  for (const [name, n, u] of CASES) {
    for (const mode of ['0', '1']) {
      const page = await lab.open(`plate&paused&cc=0&pass=projected&stills=0&relief=${mode}`, { width: 1600, height: 900 });
      await page.evaluate(([n, u]) => window.__dialogue.at(n, u), [n, u]);
      await page.waitForTimeout(1500);
      const info = await page.evaluate(() => window.__dialogue.plate());
      const cam = info.camera, eye = cam.eye, target = cam.target, mm = cam.mm;
      const fw = norm(sub(target, eye));
      const right = norm([-fw[2], 0, fw[0]]);
      const near = info.subjects.filter((s) => s.inFrame).sort((a, b) => a.distanceM - b.distanceM)[0];
      const views = { base: null, ...(name === 'push18' ? { end: 'end' } : {}), right15: [add(eye, mulS(right, 0.15)), add(target, mulS(right, 0.15)), mm], dolly30: [add(eye, mulS(fw, 0.3)), target, mm] };
      if (near) {
        const h = near.head, a = (10 * Math.PI) / 180, d = sub(eye, h), c = Math.cos(a), s = Math.sin(a);
        views.orbit10 = [add(h, [d[0] * c + d[2] * s, d[1], -d[0] * s + d[2] * c]), h, mm];
      }
      for (const [v, c] of Object.entries(views)) {
        if (c === 'end') { await page.evaluate(([n]) => window.__dialogue.at(n, 0.97), [n]); }
        else if (c) await page.evaluate(([e, t, m]) => window.__dialogue.setCam(e, t, m), c);
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(out, `${name}-${mode === '0' ? 'flat' : 'relief'}-${v}.jpg`), type: 'jpeg', quality: 88 });
      }
      report[name] = { n, u, camera: cam.name, mm, near: near?.who, cards: await page.evaluate(() => window.__dialogue.cards.map((c) => c.id)) };
      if (page.errors.length) console.log(name, mode, page.errors);
      await page.close();
    }
    console.log(name, JSON.stringify(report[name]));
  }
});
writeFileSync(join(out, 'relief.json'), `${JSON.stringify(report, null, 1)}\n`);
