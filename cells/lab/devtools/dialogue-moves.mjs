// A Dialogue: the fill-in test's camera moves through the empty carriage. Each is a start and an end camera,
// rendered open gate in the Projected pass (the photographs on the set, nobody in it), for a video model's start and
// end frames; moves.json keeps the cameras, so dialogue-solve.mjs can track the clip that comes back between them.
// The third move, the platform sliding past the window, is shot 26 itself: its stills (st-26a, st-26b) are its frames.
// (node devtools/dialogue-moves.mjs [out])
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { withWood } from './harness.mjs';
import { SIZE_WIDE } from '../client/dialogue/plates.mjs';
process.env.EXPERIMENT = 'dialogue';
process.env.READY = '__dialogue';
const out = process.argv[2] ?? new URL('./out/moves/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

export const MOVES = [
  {
    name: 'round-the-table', what: 'from the aisle a bay forward round to the facing seats: the whole bay at an angle, then low and square across the table',
    start: { eye: [0.55, 1.85, -0.15], target: [-1.2, 0.75, 0.85], mm: 24 },
    end: { eye: [-0.1, 1.15, 0.8], target: [-1.4, 0.85, 0.8], mm: 24 },
    prompt: 'A slow, smooth camera move through an empty night-train carriage: from standing in the aisle a bay forward, looking down across the bay at an angle, the camera lowers and comes round to the facing seat, ending low and square across the table. Nothing in the carriage moves; no people. Real interior, steady exposure.',
  },
  {
    name: 'down-the-aisle', what: 'from C1’s place at the front of the carriage, 2.4 m down the aisle toward the bay, looking the same way',
    start: { eye: [3.6, 1.8, 0], target: [-2.6, 0.95, 0.2], mm: 35 },
    end: { eye: [1.2, 1.7, 0.05], target: [-4.0, 0.95, 0.25], mm: 35 },
    prompt: 'A slow, smooth dolly down the aisle of an empty night-train carriage, at standing eye height, looking down the carriage the whole way. Nothing in the carriage moves; no people. Real interior, steady exposure.',
  },
];

await withWood(async (lab) => {
  for (const m of MOVES) {
    for (const k of ['start', 'end']) {
      const c = m[k], page = await lab.open(`plate&paused&empty&cc=0&pass=projected&t=30&eye=${c.eye.join(',')}&target=${c.target.join(',')}&mm=${c.mm}`, SIZE_WIDE);
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(out, `m-${m.name}-${k}.jpg`), type: 'jpeg', quality: 92 });
      await page.evaluate(() => window.__dialogue.setPass('coverage'));
      await page.waitForTimeout(200);
      await page.screenshot({ path: join(out, `m-${m.name}-${k}-cov.png`) });
      console.log(`m-${m.name}-${k}`, page.errors.length ? page.errors : '');
      await page.close();
    }
  }
});
writeFileSync(join(out, 'moves.json'), `${JSON.stringify({ size: SIZE_WIDE, moves: MOVES.map((m) => ({ ...m, files: { start: `m-${m.name}-start.jpg`, end: `m-${m.name}-end.jpg` } })), platform: { shot: 26, start: 'static/dialogue/st-26a.webp', end: 'static/dialogue/st-26b.webp' } }, null, 1)}\n`);
console.log(`${MOVES.length} moves → ${out}`);
