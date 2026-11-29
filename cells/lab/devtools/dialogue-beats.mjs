// A Dialogue: one man's two beats through the same camera at the same instant, to see whether he keeps his seat.
// Renders the frame with ?beat=reading and ?beat=turned, under each registration (?reg=eyes, and by the body), and
// reports for each pair the card's scale, and how far its collar, shoulders and book spine move between the beats;
// writes each frame and a half-and-half overlay of the two. (node cells/lab/devtools/dialogue-beats.mjs [shot] [u] [outdir])
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { withWood } from './harness.mjs';
process.env.EXPERIMENT = 'dialogue'; process.env.READY = '__dialogue';
const [shot = '15', u = '0.5', out = new URL('./out', import.meta.url).pathname] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const NAMES = ['collar', 'shoulder (right)', 'shoulder (left)', 'spine top', 'spine bottom'];
await withWood(async (lab) => {
  for (const reg of ['eyes', 'body']) {
    const got = {};
    for (const beat of ['reading', 'turned']) {
      const p = await lab.open(`plate&paused&pass=projected&cc=0&beat=${beat}${reg === 'eyes' ? '&reg=eyes' : ''}`, { width: 1600, height: 900 });
      await p.evaluate(([s, u]) => window.__dialogue.at(Number(s), Number(u)), [shot, u]); await p.waitForTimeout(2200);
      const f = join(out, `shot${shot}-${reg}-${beat}.png`);
      await p.screenshot({ path: f });
      got[beat] = { file: f, card: (await p.evaluate(() => window.__dialogue.cards)).find((c) => c.id.startsWith('william')) };
      await p.close();
    }
    const a = got.reading.card, b = got.turned.card;
    if (!a || !b) { console.log(reg, 'no William card in one of the beats', a?.id, b?.id); continue; }
    const d = a.body.map((pa, i) => Math.hypot(pa[0] - b.body[i][0], pa[1] - b.body[i][1]));
    console.log(`shot ${shot}, registered by ${reg}: ${a.id} ×${a.k.toFixed(3)} · ${b.id} ×${b.k.toFixed(3)} (turned/reading ${(b.k / a.k).toFixed(3)}); between the beats the body moves ${NAMES.map((n, i) => `${n} ${d[i].toFixed(1)} px`).join(', ')}`);
    // (the overlay: both frames, half each)
    const p = await lab.open('plate&paused', { width: 1600, height: 900 });
    const { readFileSync, writeFileSync } = await import('node:fs');
    const data = await p.evaluate(async ([A, B]) => {
      const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
      const [ia, ib] = await Promise.all([load(A), load(B)]);
      const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height; const g = c.getContext('2d');
      g.drawImage(ia, 0, 0); g.globalAlpha = 0.5; g.drawImage(ib, 0, 0);
      return c.toDataURL('image/jpeg', 0.88);
    }, [got.reading.file, got.turned.file].map((f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`));
    writeFileSync(join(out, `shot${shot}-${reg}-overlay.jpg`), Buffer.from(data.split(',')[1], 'base64'));
    await p.close();
  }
});
