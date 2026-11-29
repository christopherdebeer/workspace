// A Dialogue's plates: the film as conditioning images, and the manifest that says what each one shows.
// Renders every plate listed in client/dialogue/plates.mjs (each shot at its keys, every camera's view of the empty
// set) in each pass, at one pixel per pixel, and writes static/dialogue/p-<shot>-<key>-<pass>.{png,jpg},
// static/dialogue/s-<cam>-<pass>.{png,jpg} and static/dialogue/plates.json.
// (node cells/lab/devtools/dialogue-plates.mjs [--only=7,13] [--no-set])
import { join } from 'node:path';
import { writeFileSync, readdirSync, unlinkSync, statSync } from 'node:fs';
import { withWood } from './harness.mjs';
import { SIZE, PASSES, KEYS, SET, SURVEY } from '../client/dialogue/plates.mjs';
process.env.EXPERIMENT = 'dialogue';
process.env.READY = '__dialogue';
const dir = new URL('../static/dialogue/', import.meta.url).pathname;
const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => [a.slice(2).split('=')[0], a.split('=')[1] ?? true]));
const only = opt.only ? String(opt.only).split(',').map(Number) : null;
const pad = (n) => String(n).padStart(2, '0');
const ext = (p) => (p === 'beauty' ? 'jpg' : 'png');

async function shoot(page, base, passes) {
  const files = {};
  for (const p of passes) {
    await page.evaluate((p) => window.__dialogue.setPass(p), p);
    await page.waitForTimeout(120);
    const file = `${base}-${p}.${ext(p)}`;
    await page.screenshot({ path: join(dir, file), type: ext(p) === 'jpg' ? 'jpeg' : 'png', ...(ext(p) === 'jpg' ? { quality: 88 } : {}) });
    files[p] = file;
  }
  return files;
}

const shots = [], set = [];
let conventions;
await withWood(async (lab) => {
  const probe = await lab.open('plate&paused', SIZE);
  const list = await probe.evaluate(() => window.__dialogue.shots);
  await probe.close();
  // (plates already made but no longer listed would linger: the run owns every p-* and s-* file)
  if (!only) for (const f of readdirSync(dir)) if (/^[ps]-.*\.(png|jpg)$/.test(f) && (!opt['no-set'] || f.startsWith('p-'))) unlinkSync(join(dir, f));
  for (const s of list) {
    if (s.cam === 'BLACK' || (only && !only.includes(s.n))) continue;
    const keys = KEYS[s.n] ?? [0.5];
    for (let k = 0; k < keys.length; k++) {
      const page = await lab.open('plate&paused', SIZE);
      await page.evaluate(([n, u]) => window.__dialogue.at(n, u), [s.n, keys[k]]);
      await page.waitForTimeout(200);
      const base = `p-${pad(s.n)}-${'abcdefgh'[k]}`;
      const files = await shoot(page, base, PASSES);
      const info = await page.evaluate(() => window.__dialogue.plate());
      shots.push({ id: base.slice(2), ...info, files });
      console.log(base, info.camera.name, `${info.camera.mm}mm`, info.subjects.map((x) => `${x.who}:${x.framing}`).join(' '), page.errors.length ? page.errors : '');
      await page.close();
    }
  }
  if (!opt['no-set'] && !only) {
    for (const cam of SET.cams) {
      const page = await lab.open(`plate&paused&empty&cam=${cam}&t=${SET.t}`, SIZE);
      await page.waitForTimeout(200);
      const base = `s-${cam.toLowerCase()}`;
      const files = await shoot(page, base, SET.passes);
      const info = await page.evaluate(() => window.__dialogue.plate());
      set.push({ id: cam, ...info, files });
      console.log(base, `${info.camera.mm}mm`, page.errors.length ? page.errors : '');
      await page.close();
    }
    for (const v of SURVEY) {
      const page = await lab.open(`plate&paused&empty&cam=${v.name}&eye=${v.eye}&target=${v.target}&mm=${v.mm}&t=${SET.t}`, SIZE);
      await page.waitForTimeout(200);
      const base = `s-${v.name}`;
      const files = await shoot(page, base, SET.passes);
      const info = await page.evaluate(() => window.__dialogue.plate());
      set.push({ id: v.name, what: v.what, ...info, files });
      console.log(base, `${info.camera.mm}mm`, page.errors.length ? page.errors : '');
      await page.close();
    }
  }
  conventions = await (await lab.open('plate&paused', SIZE)).evaluate(() => window.__dialogue.conventions);
});

if (only) { console.log('(--only: plates.json left as it was)'); process.exit(0); }
const bytes = readdirSync(dir).filter((f) => /^[ps]-/.test(f)).reduce((a, f) => a + statSync(join(dir, f)).size, 0);
writeFileSync(join(dir, 'plates.json'), `${JSON.stringify({
  film: 'A Dialogue',
  about: 'The blockout rendered as conditioning images for generating the film’s pictures. Each plate is one moment through one camera, in several passes of the same pixels. `shots` follows the shot list (revised: see the sheet’s Revisions); `set` is every camera of the plan looking through the empty carriage, and three survey cameras round the bay the two men sit in (facing seats, a table between them). Files sit beside this manifest: fetch /dialogue/a/<file> from the lab.',
  generated: new Date().toISOString(),
  size: SIZE,
  conventions,
  shots,
  set,
}, null, 1)}\n`);
console.log(`plates.json: ${shots.length} shot plates, ${set.length} set plates, ${(bytes / 1e6).toFixed(1)} MB of images`);
