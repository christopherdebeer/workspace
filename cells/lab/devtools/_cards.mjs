import { withWood } from './harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const out = process.argv[2];
await withWood(async (lab) => {
  for (const [n, s, u, size] of [['s7', 7, 0.5, { width: 1600, height: 900 }], ['s13', 13, 0.5, { width: 1600, height: 900 }], ['s7-phone', 7, 0.5, { width: 390, height: 844 }], ['s13-phone', 13, 0.5, { width: 390, height: 844 }], ['s9', 9, 0.5, { width: 1600, height: 900 }]]) {
    const plate = n.includes('phone') ? '' : 'plate&';
    const p = await lab.open(`${plate}paused&pass=projected&cc=0`, size);
    await p.evaluate(([s, u]) => window.__dialogue.at(s, u), [s, u]); await p.waitForTimeout(2000);
    await p.screenshot({ path: `${out}/card-${n}.jpg`, type: 'jpeg', quality: 88 }); console.log(n, p.errors); await p.close();
  }
});
