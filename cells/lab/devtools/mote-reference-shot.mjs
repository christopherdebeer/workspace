// Mote framed like the reference frames in mote/reference (1080x600): resting, pulled by a finger, released, and
// wheeled in close, with the current look and the first study (?study=1). node cells/lab/devtools/mote-reference-shot.mjs [out dir]
process.env.EXPERIMENT = 'mote'; process.env.READY = '__mote';
process.env.CHROME_ARGS ??= '--enable-unsafe-webgpu --enable-features=Vulkan --use-webgpu-adapter=swiftshader';
const { withWood } = await import('./harness.mjs');
const fs = await import('fs');
const OUT = process.argv[2] || 'out/mote-reference';
fs.mkdirSync(OUT, { recursive: true });
await withWood(async (lab) => {
  // (QS=a,b: other queries; WAIT=ms: longer to settle first)
  for (const q of process.env.QS ? process.env.QS.split(',') : ['play', 'play&study=1']) {
    const page = await lab.open(q, { width: 1080, height: 600 });
    while (!(await lab.state(page)).ready) await page.waitForTimeout(250);
    await page.waitForTimeout(3000);
    await page.waitForTimeout(Number(process.env.WAIT ?? 6000));
    const tag = process.env.QS ? q.replace(/[^a-z0-9=]+/gi, '-') : q.includes('study') ? 'study1' : 'current';
    await page.screenshot({ path: `${OUT}/mote-${tag}-rest.png` });
    await page.mouse.move(540, 300); await page.mouse.down();
    for (let k = 1; k <= 30; k++) { await page.mouse.move(540 + 8 * k, 300 - 2 * k); await page.waitForTimeout(120); }
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/mote-${tag}-pulled.png` });
    await page.mouse.up(); await page.waitForTimeout(3000);
    await page.screenshot({ path: `${OUT}/mote-${tag}-released.png` });
    await page.mouse.move(540, 300);
    for (let k = 0; k < 8; k++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(200); }
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${OUT}/mote-${tag}-close.png` });
    console.log(tag, JSON.stringify(await lab.state(page)), page.errors);
    await page.close();
  }
});
