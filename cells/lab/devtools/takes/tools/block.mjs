import { withWood } from '../../harness.mjs';
import { SIZE_WIDE } from '../../../client/dialogue/plates.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const out = process.argv[2]; const jobs = JSON.parse(process.argv[3]);
await withWood(async (lab) => {
  // (each job: shot, point of it, name, cards on, and optionally more of the page's settings, e.g. 'cut=p&study=passenger')
  for (const [n, u, name, cards, extra] of jobs) {
    const page = await lab.browser.newPage({ viewport: { width: SIZE_WIDE.width, height: SIZE_WIDE.height } });
    if (!cards) await page.route(/\/assets\/(a-|r-|rd-|r3-|actor\/)/, (r) => r.abort());
    await page.goto(lab.base + '?plate&paused&cc=0&pass=projected' + (extra ? `&${extra}` : ''));
    for (let i = 0; i < 400 && !(await page.evaluate(() => !!window.__dialogue)); i++) await page.waitForTimeout(250);
    await page.waitForTimeout(3000);
    await page.evaluate(([n, u]) => window.__dialogue.at(n, u), [n, u]);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 92 });
    console.log(name); await page.close();
  }
});
