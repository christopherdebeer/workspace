// Blocks, headless: each demo build drawn when its shaping has settled (the hand is tried in blocks-hand.test.mjs).
// (node cells/lab/devtools/blocks-shot.mjs [outdir] [view,view…])
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { withWood } from './harness.mjs';
process.env.EXPERIMENT = 'blocks';
process.env.READY = '__blocks';
const out = process.argv[2] ?? new URL('./out', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const only = process.argv[3]?.split(',');
const settle = (page) => page.waitForFunction(() => window.__blocks.settled() && window.__blocks.frames > 3, null, { timeout: 300000 });
await withWood(async (wood) => {
  const views = [['courtyard', 'demo=courtyard', [-2.356, 0.6, 8]], ['court', 'demo=courtyard', [-2.6, 0.55, 4.2, [5, 0.8, 3.5]]], ['porch', 'demo=courtyard', [-3.0, 0.42, 3.4, [5, 0.9, 6.5]]], ['castle', 'demo=castle', [-2.3, 0.6, 13]], ['hall', 'demo=hall', [-2.4, 0.5, 9, [3, 2, 3]]], ['arcade', 'demo=arcade', [-2.5, 0.5, 10]], ['aqueduct', 'demo=aqueduct', [-2.6, 0.45, 11]], ['stones', 'demo=stones', [-2.4, 0.55, 7]], ['pier', 'demo=pier', [-2.7, 0.5, 10]], ['house', 'demo=house', [-2.5, 0.6, 9]], ['harbour', 'demo=harbour', [-2.7, 0.55, 12]], ['cliff', 'demo=cliff', [-2.75, 0.55, 17, [7, 2.5, 10]]], ['cliff-near', 'demo=cliff', [-2.6, 0.5, 8, [5, 4, 13]]]];
  for (const [name, q, v] of views) {
    if (only && !only.includes(name)) continue;
    const page = await wood.open(q);
    await page.evaluate((v) => window.__blocks.view(...v), v);
    await settle(page);
    await page.waitForTimeout(800);
    const s = await page.evaluate(() => ({ workers: __blocks.workers, cells: __blocks.cells, drawn: __blocks.drawn, cache: { ...__blocks.cache } }));
    console.log(name, JSON.stringify(s), page.errors.length ? page.errors : '');
    await page.screenshot({ path: join(out, `blocks-${name}.png`), timeout: 300000 });
    await page.close();
  }
});
