// A Dialogue's keyframes: every shot's first and last frame through its camera, open gate (16:9), in the Projected
// pass (the generated photographs on the carriage, the actor cards in place), for a video model's start and end
// images; and the Coverage pass of each, to say how much of the carriage the photographs hold there (white: seen,
// grey: never photographed, blue: people, outside, glass). Writes <out>/k-<shot>-<start|end>.jpg, -cov.png beside
// them and <out>/keys.json: per shot its camera, lens, length, lines, the cards that stood in and the subjects.
// Nothing here goes to the cell: the keyframes are working files for a generation run.
// (node cells/lab/devtools/dialogue-keys.mjs [out] [--only=7,9] [--at=0.06,0.94])
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withWood } from './harness.mjs';
import { SIZE_WIDE } from '../client/dialogue/plates.mjs';
process.env.EXPERIMENT = 'dialogue';
process.env.READY = '__dialogue';
const args = process.argv.slice(2), opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => [a.slice(2).split('=')[0], a.split('=')[1] ?? true]));
const out = args.find((a) => !a.startsWith('--')) ?? new URL('./out/keys/', import.meta.url).pathname;
const only = opt.only ? String(opt.only).split(',').map(Number) : null;
const [u0, u1] = opt.at ? String(opt.at).split(',').map(Number) : [0.06, 0.94];
const pad = (n) => String(n).padStart(2, '0');
// (shots whose ends are no use as frames: 22 ends with William at the lens as he passes it, so its end is taken
// mid-stride, out of his seat and past the Stranger)
const AT = { 22: [u0, 0.65] };
mkdirSync(out, { recursive: true });

const shots = [];
await withWood(async (lab) => {
  const probe = await lab.open('plate&paused&cc=0', SIZE_WIDE);
  const list = await probe.evaluate(() => window.__dialogue.shots);
  await probe.close();
  for (const s of list) {
    if (s.cam === 'BLACK' || (only && !only.includes(s.n))) continue;
    const row = { n: s.n, cam: s.cam, mm: s.mm, secs: s.secs, setup: s.setup, size: s.size, says: s.says, keys: {} };
    for (const [name, u] of [['start', (AT[s.n] ?? [u0])[0]], ['end', (AT[s.n] ?? [u0, u1])[1]]]) {
      const page = await lab.open('plate&paused&cc=0&pass=projected', SIZE_WIDE);
      await page.evaluate(([n, u]) => window.__dialogue.at(n, u), [s.n, u]);
      await page.waitForTimeout(400);
      const base = `k-${pad(s.n)}-${name}`;
      await page.screenshot({ path: join(out, `${base}.jpg`), type: 'jpeg', quality: 92 });
      const cards = await page.evaluate(() => window.__dialogue.cards);
      const info = await page.evaluate(() => window.__dialogue.plate());
      await page.evaluate(() => window.__dialogue.setPass('coverage'));
      await page.waitForTimeout(200);
      await page.screenshot({ path: join(out, `${base}-cov.png`) });
      row.keys[name] = { u, file: `${base}.jpg`, coverage: `${base}-cov.png`, cards: cards.map((c) => c.id), subjects: info.subjects.map((x) => ({ who: x.who, inFrame: x.inFrame, framing: x.framing, facing: x.facing })) };
      console.log(base, s.cam, `${s.mm}mm`, cards.map((c) => c.id).join(',') || '(no cards)', page.errors.length ? page.errors : '');
      await page.close();
    }
    shots.push(row);
  }
});
writeFileSync(join(out, 'keys.json'), `${JSON.stringify({ size: SIZE_WIDE, at: [u0, u1], shots }, null, 1)}\n`);
console.log(`${shots.length} shots → ${out}`);
