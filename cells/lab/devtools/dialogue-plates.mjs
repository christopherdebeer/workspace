// A Dialogue's plates: the film as conditioning images, and the manifest that says what each one shows.
// Renders every plate listed in client/dialogue/plates.mjs (each shot at its keys, every camera's view of the empty
// set) in each pass, at one pixel per pixel, and writes static/dialogue/p-<shot>-<key>-<pass>.{png,jpg},
// static/dialogue/s-<cam>-<pass>.{png,jpg} and static/dialogue/plates.json.
// --wide: the open-gate plates instead (16:9, the same lens across, taller than the film), each name with `-169`
// (p-07-a-169-depth.png), their manifest plates-169.json, and guide-169.png, the 2.39:1 frame on a transparent
// ground, apart from the plates. Each run owns only its own files: the 2.39:1 set stays as it is (the control).
// (node cells/lab/devtools/dialogue-plates.mjs [--wide] [--geo=1] [--only=7,13] [--no-set])
import { join } from 'node:path';
import { writeFileSync, readdirSync, unlinkSync, statSync } from 'node:fs';
import { withWood } from './harness.mjs';
import { SIZE as SIZE_FILM, SIZE_WIDE, PASSES, KEYS, SET, SURVEY } from '../client/dialogue/plates.mjs';
process.env.EXPERIMENT = 'dialogue';
process.env.READY = '__dialogue';
const dir = new URL('../static/dialogue/', import.meta.url).pathname;
const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => [a.slice(2).split('=')[0], a.split('=')[1] ?? true]));
const only = opt.only ? String(opt.only).split(',').map(Number) : null;
const pad = (n) => String(n).padStart(2, '0');
// (--geo=1: the first geometry, all boxes, as the first plates were rendered; the default is the second, real forms,
// whose files carry -g2)
const geo = Number(opt.geo) === 1 ? 1 : 2, geoQ = geo === 1 ? '&geo=1' : '';
const wide = !!opt.wide, SIZE = wide ? SIZE_WIDE : SIZE_FILM, tag = `${wide ? '-169' : ''}${geo === 2 ? '-g2' : ''}`, manifest = `plates${tag}.json`;
const tagOf = (f) => f.replace(/-(beauty|depth|normal|lines|ids|pose)\.(png|jpg)$/, '').match(/(-169)?(-g2)?$/)[0];
const mine = (f) => /^[ps]-.*-(beauty|depth|normal|lines|ids|pose)\.(png|jpg)$/.test(f) && tagOf(f) === tag;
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
  const probe = await lab.open(`plate&paused${geoQ}`, SIZE);
  const list = await probe.evaluate(() => window.__dialogue.shots);
  await probe.close();
  // (plates already made but no longer listed would linger: the run owns every p-* and s-* file)
  if (!only) for (const f of readdirSync(dir)) if (mine(f) && (!opt['no-set'] || f.startsWith('p-'))) unlinkSync(join(dir, f));
  for (const s of list) {
    if (s.cam === 'BLACK' || (only && !only.includes(s.n))) continue;
    const keys = KEYS[s.n] ?? [0.5];
    for (let k = 0; k < keys.length; k++) {
      const page = await lab.open(`plate&paused${geoQ}`, SIZE);
      await page.evaluate(([n, u]) => window.__dialogue.at(n, u), [s.n, keys[k]]);
      await page.waitForTimeout(200);
      const base = `p-${pad(s.n)}-${'abcdefgh'[k]}${tag}`;
      const files = await shoot(page, base, PASSES);
      const info = await page.evaluate(() => window.__dialogue.plate());
      shots.push({ id: base.slice(2).replace(tag, ''), ...info, files });
      console.log(base, info.camera.name, `${info.camera.mm}mm`, info.subjects.map((x) => `${x.who}:${x.framing}`).join(' '), page.errors.length ? page.errors : '');
      await page.close();
    }
  }
  if (!opt['no-set'] && !only) {
    for (const cam of SET.cams) {
      const page = await lab.open(`plate&paused${geoQ}&empty&cam=${cam}&t=${SET.t}`, SIZE);
      await page.waitForTimeout(200);
      const base = `s-${cam.toLowerCase()}${tag}`;
      const files = await shoot(page, base, SET.passes);
      const info = await page.evaluate(() => window.__dialogue.plate());
      set.push({ id: cam, ...info, files });
      console.log(base, `${info.camera.mm}mm`, page.errors.length ? page.errors : '');
      await page.close();
    }
    for (const v of SURVEY) {
      const page = await lab.open(`plate&paused${geoQ}&empty&cam=${v.name}&eye=${v.eye}&target=${v.target}&mm=${v.mm}&t=${SET.t}`, SIZE);
      await page.waitForTimeout(200);
      const base = `s-${v.name}${tag}`;
      const files = await shoot(page, base, SET.passes);
      const info = await page.evaluate(() => window.__dialogue.plate());
      set.push({ id: v.name, what: v.what, ...info, files });
      console.log(base, `${info.camera.mm}mm`, page.errors.length ? page.errors : '');
      await page.close();
    }
  }
  conventions = await (await lab.open(`plate&paused${geoQ}`, SIZE)).evaluate(() => window.__dialogue.conventions);
  if (wide) {
    // (the guide: the film's frame and its centre, on a transparent ground, for checking a result against, never
    // for giving a generator)
    const g = await lab.open(`plate&paused${geoQ}`, SIZE), fh = Math.round(SIZE.width / 2.39), y = Math.round((SIZE.height - fh) / 2);
    await g.setContent(`<html><body style="margin:0;background:transparent"><canvas id="c" width="${SIZE.width}" height="${SIZE.height}"></canvas></body></html>`);
    await g.evaluate(([w, h, y, fh]) => {
      const x = document.getElementById('c').getContext('2d');
      x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(0, 0, w, y); x.fillRect(0, y + fh, w, h - y - fh);
      x.strokeStyle = '#ff6b1f'; x.lineWidth = 2; x.strokeRect(1, y, w - 2, fh);
      x.beginPath(); x.moveTo(w / 2 - 14, h / 2); x.lineTo(w / 2 + 14, h / 2); x.moveTo(w / 2, h / 2 - 14); x.lineTo(w / 2, h / 2 + 14); x.stroke();
      x.fillStyle = '#ff6b1f'; x.font = '600 16px system-ui'; x.fillText('2.39:1', 10, y + 22);
    }, [SIZE.width, SIZE.height, y, fh]);
    await g.screenshot({ path: join(dir, 'guide-169.png'), omitBackground: true });
  }
});

if (only) { console.log(`(--only: ${manifest} left as it was)`); process.exit(0); }
const bytes = readdirSync(dir).filter(mine).reduce((a, f) => a + statSync(join(dir, f)).size, 0);
writeFileSync(join(dir, manifest), `${JSON.stringify({
  film: 'A Dialogue',
  about: 'The blockout rendered as conditioning images for generating the film’s pictures. Each plate is one moment through one camera, in several passes of the same pixels. `shots` follows the shot list (revised: see the sheet’s Revisions); `set` is every camera of the plan looking through the empty carriage, and three survey cameras round the bay the two men sit in (facing seats, a table between them). Files sit beside this manifest: fetch /dialogue/a/<file> from the lab.',
  generated: new Date().toISOString(),
  size: SIZE,
  geometry: geo === 2 ? 'the second: the furniture as real forms (contoured seats, the table’s edge and bracket, window surrounds and seals, the cove, rack rails), materials kept plain' : 'the first: all boxes',
  ...(wide ? {
    openGate: 'Open-gate plates: 16:9, the film’s lens, camera and centre, the same horizontal field of view, the vertical extended. The 2.39:1 frame is each plate’s `film.extraction`, and guide-169.png marks it on a transparent ground (for checking, not for the generator). The plates themselves carry no marks.',
    guide: 'guide-169.png',
    control: geo === 2 ? 'plates-169.json: the same plates over the first geometry (all boxes), the one the first generations were made over; plates.json, the first plates of all (2.39:1, no faces). Both kept unchanged as controls.' : 'plates.json: the first plates (2.39:1, before the faces), kept unchanged as the control.',
  } : {}),
  conventions,
  shots,
  set,
}, null, 1)}\n`);
console.log(`${manifest}: ${shots.length} shot plates, ${set.length} set plates, ${(bytes / 1e6).toFixed(1)} MB of images`);
