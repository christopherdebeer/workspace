// A Dialogue: which photograph supplies each surface, and what adding one changes. Renders the Sources pass of the
// same moment twice, with two sets of observations (projections.ts), and compares them pixel by pixel: carriage
// pixels the added photograph supplies that none did before (new), pixels it takes over from another (displaced),
// and pixels unchanged; people, glass and what's outside are left out. Writes both Sources images, a map of the
// change (new green, displaced red, unchanged dimmed), the Projected frames of both, and the counts.
// (node cells/lab/devtools/dialogue-sources.mjs <shot> <u> <a,b> <a,b,c> [outdir] [--own=panel] [--pick=view])
import { join } from 'node:path';
import { mkdirSync, readFileSync } from 'node:fs';
import { withWood } from './harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const pos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const own = (process.argv.includes('--own=panel') ? '&own=panel' : '') + (process.argv.includes('--pick=view') ? '&pick=view' : '');
const [shot, u, setA, setB] = pos, out = pos[4] ?? new URL('./out', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const SIZE = { width: 1600, height: 900 };
const tag = (set) => set.replace(/,/g, '+');
await withWood(async (lab) => {
  const shoot = async (set, pass) => {
    const p = await lab.open(`plate&paused&obs=${set}&pass=${pass}${own}`, SIZE);
    await p.evaluate(([n, u]) => window.__dialogue.at(Number(n), Number(u)), [shot, u]);
    await p.waitForTimeout(1500);
    const f = join(out, `shot${shot}-${tag(set)}-${pass}.png`);
    await p.screenshot({ path: f }); await p.close();
    return f;
  };
  const a = await shoot(setA, 'sources'), b = await shoot(setB, 'sources');
  await shoot(setA, 'projected'); await shoot(setB, 'projected');
  // (the comparison, in a page: both images' pixels classed by colour)
  const cols = await (async () => { const p = await lab.open('plate&paused', SIZE); const c = await p.evaluate(() => 0); await p.close(); return c; })();
  const p = await lab.open('plate&paused', SIZE);
  const res = await p.evaluate(async ([A, B]) => {
    const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
    const px = async (src) => { const im = await load(src), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
    const ia = await px(A), ib = await px(B), W = ia.width, H = ia.height;
    // (a pixel's class: background (black), left out (blue), none saw it (grey), or a photograph (its colour, as a key))
    const cls = (d, i) => { const r = d[i], g = d[i + 1], b = d[i + 2];
      if (r < 12 && g < 12 && b < 12) return 'bg';
      if (b > 200 && r < 40 && g < 40) return 'out';
      if (Math.abs(r - g) < 10 && Math.abs(g - b) < 10 && r < 60) return 'none';
      return `${Math.round(r / 32)},${Math.round(g / 32)},${Math.round(b / 32)}`; };
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); const o = g.createImageData(W, H);
    const n = { carriage: 0, coveredA: 0, coveredB: 0, added: 0, displaced: 0, same: 0, lost: 0 };
    for (let i = 0; i < W * H * 4; i += 4) {
      const x = cls(ia.data, i), y = cls(ib.data, i);
      let col = [0, 0, 0];
      if (x !== 'bg' && x !== 'out') {
        n.carriage++;
        if (x !== 'none') n.coveredA++; if (y !== 'none') n.coveredB++;
        if (x === 'none' && y !== 'none') { n.added++; col = [40, 220, 90]; }
        else if (x !== 'none' && y !== 'none' && x !== y) { n.displaced++; col = [235, 50, 50]; }
        else if (x !== 'none' && y === 'none') { n.lost++; col = [255, 255, 0]; }
        else { n.same++; col = ib.data.slice(i, i + 3).map((v) => v * 0.35); }
      }
      o.data.set([...col, 255], i);
    }
    g.putImageData(o, 0, 0);
    return { n, diff: c.toDataURL('image/png') };
  }, [`data:image/png;base64,${readFileSync(a).toString('base64')}`, `data:image/png;base64,${readFileSync(b).toString('base64')}`]);
  await p.close();
  const { writeFileSync } = await import('node:fs');
  writeFileSync(join(out, `shot${shot}-change.png`), Buffer.from(res.diff.split(',')[1], 'base64'));
  const pc = (k) => `${((100 * res.n[k]) / Math.max(1, res.n.carriage)).toFixed(1)}%`;
  console.log(`shot ${shot} at ${u}: of the carriage in frame, ${pc('coveredA')} covered by ${setA}, ${pc('coveredB')} by ${setB}; the added photograph supplies ${pc('added')} new and displaces ${pc('displaced')} (unchanged ${pc('same')}, lost ${pc('lost')})`);
});
