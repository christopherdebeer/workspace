// Mote in the headless browser (WebGPU on SwiftShader, so slow: a step a second or so): the creature as it lands, then
// pulled by a finger, on each solver; and whether the page runs clean. node cells/lab/devtools/mote-shot.mjs [query …]
process.env.EXPERIMENT = 'mote'; process.env.READY = '__mote';
process.env.CHROME_ARGS ??= '--enable-unsafe-webgpu --enable-features=Vulkan --use-webgpu-adapter=swiftshader';
const { withWood } = await import('./harness.mjs');
const queries = process.argv.slice(2).length ? process.argv.slice(2) : ['', 'preview', 'jelly', 'jelly&solver=classic'];
await withWood(async (lab) => {
  const shots = [];
  for (const q of queries) {
    const page = await lab.open(q, { width: 390, height: 700 });
    while (!(await lab.state(page)).ready) await page.waitForTimeout(250);
    await page.waitForTimeout(4000);
    const name = 'mote-' + (q.replace(/[^a-z0-9]+/gi, '_').slice(0, 30) || 'default');
    shots.push(await lab.shot(page, name + '-rest'));
    if (!q.includes('preview')) {
      // (a finger on the middle of the screen, where the camera looks, drawn right and a little up, slowly)
      await page.mouse.move(195, 350); await page.mouse.down();
      for (let k = 1; k <= 30; k++) { await page.mouse.move(195 + 4 * k, 350 - 1.5 * k); await page.waitForTimeout(120); }
      await page.waitForTimeout(800);
      shots.push(await lab.shot(page, name + '-pulled'));
      await page.mouse.up();
    }
    const r = await lab.state(page);
    console.log(name, JSON.stringify(r), page.errors);
    await page.close();
  }
  console.log(await lab.montage(shots, 'mote-views', { height: 600 }));
});
