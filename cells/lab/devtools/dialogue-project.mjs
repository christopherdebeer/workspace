// A Dialogue: a generated photograph projected back onto the carriage through its own camera, then seen from
// further and further away from that camera (client/dialogue/projections.ts). Writes the frames, and how far the
// source view departs from the photograph itself (a check that the projection lands where it came from).
// (node cells/lab/devtools/dialogue-project.mjs [observation] [outdir])
import { join } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { withWood } from './harness.mjs';
process.env.EXPERIMENT = 'dialogue';
process.env.READY = '__dialogue';
const id = process.argv[2] ?? 'bay-end-a';
// (onto the geometry it was generated over, unless --geo= says otherwise)
const geoArg = process.argv.find((a) => a.startsWith('--geo='));
const geoQ = geoArg ? `&geo=${geoArg.slice(6)}` : id === 'bay-end-a' ? '&geo=1' : '';
const out = process.argv.filter((a) => !a.startsWith('--'))[3] ?? new URL('./out', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
export const MOVES = [
  ['source', ''], ['right-15cm', '&move=0.15,0,0'], ['right-40cm', '&move=0.4,0,0'], ['down-40cm', '&move=0,-0.4,0'],
  ['in-50cm', '&move=0,0,-0.5'], ['around-15', '&around=15'], ['around-35', '&around=35'], ['around-60', '&around=-60'],
  ['from-c2', '&cam=C2'], ['orbit', '&view=orbit'],
];
await withWood(async (lab) => {
  for (const [name, m] of MOVES) {
    const plate = m.includes('orbit') ? '' : 'plate&';
    const page = await lab.open(`${plate}paused&empty&t=30&project=${id}${m}${geoQ}`, { width: 1600, height: 900 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, `project-${id}-${name}.jpg`), type: 'jpeg', quality: 88 });
    let line = name;
    if (plate) {
      // (coverage: of the carriage the camera sees here, how much the photograph covers)
      const c = await lab.open(`plate&paused&empty&t=30&project=${id}${m}&coverage${geoQ}`, { width: 1600, height: 900 });
      await c.waitForTimeout(900);
      await c.screenshot({ path: join(out, `project-${id}-${name}-coverage.png`) });
      const png = readFileSync(join(out, `project-${id}-${name}-coverage.png`)).toString('base64');
      const share = await c.evaluate(async (src) => {
        const im = new Image(); await new Promise((ok) => { im.onload = ok; im.src = src; });
        const g = document.createElement('canvas'); g.width = im.width; g.height = im.height;
        const x = g.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, g.width, g.height).data;
        let seen = 0, not = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i]; if (v > 200) seen++; else if (v > 15) not++; }
        return seen / Math.max(1, seen + not);
      }, `data:image/png;base64,${png}`);
      line += `  covered ${(share * 100).toFixed(1)}%`;
      await c.close();
    }
    console.log(line, page.errors.length ? page.errors : '');
    await page.close();
  }
});
