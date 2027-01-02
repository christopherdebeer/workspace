/**
 * Pictures of Village, as a phone shows it (or `wide`): EXPERIMENT=village node devtools/village-shot.mjs OUTDIR demo [demo …]
 * `PASSES=12` stops gathering light early (software drawing is slow); `SIZE=wide`; `QUERY=hour=20.5`; `EYE=yaw,pitch,dist,x,y,z`.
 */
process.env.EXPERIMENT = 'village'; process.env.READY = '__village';
const { withWood } = await import('./harness.mjs'), [dir, ...demos] = process.argv.slice(2), passes = Number(process.env.PASSES ?? 12), wide = process.env.SIZE === 'wide';
await withWood(async (wood) => {
  await Promise.all(demos.map(async (d) => {
    const t = Date.now(), page = await wood.open(`demo=${d}&${process.env.QUERY ?? ''}`);
    await page.waitForFunction(() => window.__village?.settled, null, { timeout: 60000 }); const made = Date.now() - t;
    if (process.env.EYE) { const [a, b, c, ...f] = process.env.EYE.split(',').map(Number); await page.evaluate(([a, b, c, f]) => window.__village.view(a, b, c, f.length ? f : undefined), [a, b, c, f]); }
    await page.waitForFunction((n) => window.__village.gathered >= n, passes, { timeout: 80000 });
    await page.screenshot({ path: `${dir}/${d}.png` });
    console.log(d, 'made in', made, 'ms (with loading);', await page.evaluate(() => { const v = window.__village; return `${v.triangles | 0} triangles, ${(v.bytes / 1e6).toFixed(1)} MB, ${v.workers} workers`; }));
  }));
}, wide ? { width: 1100, height: 720 } : { width: 390, height: 780 });
