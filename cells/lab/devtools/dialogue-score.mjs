// A Dialogue: score generated pictures against the plate they were made over (how much of its geometry they kept).
//
//   node cells/lab/devtools/dialogue-score.mjs <plate> <image> [<image> …] [--landmarks=marks.json] [--mask=<class>:<png> …] [--json]
//
// <plate> is a plate's base name in static/dialogue (s-bay-end-169-g2, p-07-a-169-g2; -169 alone the first
// geometry's open-gate plates, no tag the 2.39:1 control set), its manifest found beside it. Each image is brought to the plate's size; if its aspect differs, it is scored
// both centre-cropped and stretched, and the better is reported with which it was.
//
// - lines: the share of the plate's line art within a few pixels of an edge in the image (r = 8 px at 1280 wide),
//   against chance: the same, with the plate's lines shifted a quarter of the way across and down (four ways,
//   averaged): the same lines in an unrelated place. A flip won't do: a symmetrical view survives one, and a view
//   of upright seat backs survives the other. `lift` = lines − chance; near 0, the picture ignored the geometry.
// - landmarks (--landmarks): a JSON of { "<landmark name>": [x, y] } in the image's own pixels, marked by hand or
//   by a detector, for the plate's landmarks (its manifest's `landmarks`): displacement per landmark, mean and
//   worst, in plate pixels and as a share of its width.
// - silhouettes (--mask=table:table.png): a mask of where the image has an object (white), from any segmenter; its
//   IoU against that class's pixels in the plate's ids pass (the pieces of it the mask overlaps: this table, not
//   every table in view).
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { chromium } from 'playwright';

const dir = new URL('../static/dialogue/', import.meta.url).pathname;
const args = process.argv.slice(2), opt = {}, files = [];
for (const a of args) {
  if (!a.startsWith('--')) { files.push(a); continue; }
  const [k, v = true] = a.slice(2).split(/=(.*)/s);
  (opt[k] ??= []).push(v);
}
const [plate, ...images] = files;
if (!plate || !images.length) { console.log('usage: dialogue-score.mjs <plate> <image> […] [--landmarks=marks.json] [--mask=<class>:<png>] [--json]'); process.exit(1); }
// (a plate's name ends in its set's tag: -169 the open-gate plates, -g2 the second geometry's)
const tag = plate.match(/(-169)?(-g2)?$/)[0];
const man = JSON.parse(readFileSync(join(dir, `plates${tag}.json`), 'utf8'));
const id = plate.replace(/^[ps]-/, '').slice(0, plate.length - 2 - tag.length);
const entry = [...man.shots, ...man.set].find((p) => p.id.toLowerCase() === id.toLowerCase());
if (!entry) { console.log(`no plate ${plate} in the manifest`); process.exit(1); }
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const url = (f) => `data:${MIME[extname(f).toLowerCase()] ?? 'image/png'};base64,${readFileSync(f).toString('base64')}`;
const platePath = (pass) => join(dir, entry.files[pass]);
const marks = opt.landmarks ? JSON.parse(readFileSync(opt.landmarks[0], 'utf8')) : null;
const masks = (opt.mask ?? []).map((m) => { const [cls, f] = m.split(/:(.*)/s); return { cls, rgb: man.conventions.classes[cls]?.rgb, src: url(f) }; });
for (const m of masks) if (!m.rgb) { console.log(`no class ${m.cls}`); process.exit(1); }

const browser = await chromium.launch({ executablePath: existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined });
const page = await browser.newPage();
const out = [];
for (const img of images) {
  if (!existsSync(img)) { console.log(`no file ${img}`); continue; }
  const r = await page.evaluate(async ({ lines, ids, img, size, marks, landmarks, masks }) => {
    const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const W = size.width, H = size.height;
    const pixels = (im, mode = 'stretch') => {
      const c = new OffscreenCanvas(W, H), g = c.getContext('2d');
      if (mode === 'crop') {
        const a = W / H, ia = im.width / im.height;
        let sx = 0, sy = 0, sw = im.width, sh = im.height;
        if (ia > a) { sw = im.height * a; sx = (im.width - sw) / 2; } else { sh = im.width / a; sy = (im.height - sh) / 2; }
        g.drawImage(im, sx, sy, sw, sh, 0, 0, W, H);
      } else g.drawImage(im, 0, 0, W, H);
      return g.getImageData(0, 0, W, H).data;
    };
    // (edges of a photograph: grey, smoothed, Sobel, then the strongest eighth, kept only where they peak across)
    const edgesOf = (d) => {
      const N = W * H, gr = new Float32Array(N), sm = new Float32Array(N), mag = new Float32Array(N), dir = new Uint8Array(N);
      for (let i = 0; i < N; i++) gr[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      const k = [1, 4, 6, 4, 1], tmp = new Float32Array(N);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = -2; j <= 2; j++) s += k[j + 2] * gr[y * W + Math.min(W - 1, Math.max(0, x + j))]; tmp[y * W + x] = s / 16; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = -2; j <= 2; j++) s += k[j + 2] * tmp[Math.min(H - 1, Math.max(0, y + j)) * W + x]; sm[y * W + x] = s / 16; }
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const p = (dx, dy) => sm[(y + dy) * W + x + dx];
        const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1);
        const gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
        mag[y * W + x] = Math.hypot(gx, gy);
        const a = ((Math.atan2(gy, gx) * 180) / Math.PI + 180) % 180;
        dir[y * W + x] = a < 22.5 || a >= 157.5 ? 0 : a < 67.5 ? 1 : a < 112.5 ? 2 : 3;
      }
      const sorted = Array.from(mag).filter((v) => v > 0).sort((a, b) => a - b), th = sorted[Math.floor(sorted.length * 0.875)] ?? 1e9;
      const e = new Uint8Array(N), off = [[1, 0], [1, 1], [0, 1], [-1, 1]];
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x, m = mag[i]; if (m < th) continue;
        const [dx, dy] = off[dir[i]];
        if (m >= mag[i + dy * W + dx] && m >= mag[i - dy * W - dx]) e[i] = 1;
      }
      return e;
    };
    // (distance to the nearest edge: a two-pass chamfer, 3-4, in pixels)
    const distTo = (e) => {
      const N = W * H, D = new Float32Array(N);
      for (let i = 0; i < N; i++) D[i] = e[i] ? 0 : 1e9;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = D[i];
        if (x > 0) v = Math.min(v, D[i - 1] + 3); if (y > 0) { v = Math.min(v, D[i - W] + 3); if (x > 0) v = Math.min(v, D[i - W - 1] + 4); if (x < W - 1) v = Math.min(v, D[i - W + 1] + 4); } D[i] = v; }
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = D[i];
        if (x < W - 1) v = Math.min(v, D[i + 1] + 3); if (y < H - 1) { v = Math.min(v, D[i + W] + 3); if (x < W - 1) v = Math.min(v, D[i + W + 1] + 4); if (x > 0) v = Math.min(v, D[i + W - 1] + 4); } D[i] = v; }
      for (let i = 0; i < N; i++) D[i] /= 3;
      return D;
    };
    const L = pixels(await load(lines)), line = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) if (L[i * 4] < 128) line[i] = 1;
    // (chance: the plate's lines moved a quarter of the way across and down, four ways, wrapping round)
    const shifted = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => {
      const m = new Uint8Array(W * H), dx = Math.round(sx * W / 4), dy = Math.round(sy * H / 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (line[y * W + x]) m[((y + dy + H) % H) * W + ((x + dx + W) % W)] = 1;
      return m;
    });
    const radius = 8 * (W / 1280);
    const share = (D, m) => { let n = 0, k = 0; for (let i = 0; i < m.length; i++) if (m[i]) { n++; if (D[i] <= radius) k++; } return n ? k / n : 0; };
    const im = await load(img), ratio = (im.width / im.height) / (W / H);
    const modes = Math.abs(ratio - 1) > 0.01 ? ['crop', 'stretch'] : ['stretch'];
    let best = null;
    for (const mode of modes) {
      const D = distTo(edgesOf(pixels(im, mode)));
      const got = share(D, line), chance = shifted.reduce((a, m) => a + share(D, m), 0) / shifted.length;
      if (!best || got - chance > best.lift) best = { mode, lines: got, chance, lift: got - chance };
    }
    const res = { size: [im.width, im.height], aspectMatches: modes.length === 1, fitted: best.mode, lines: +best.lines.toFixed(3), chance: +best.chance.toFixed(3), lift: +best.lift.toFixed(3) };
    if (marks) {
      // (marks are in the image's own pixels: brought to the plate's by the same fit)
      const fit = (p) => {
        if (best.mode === 'stretch') return [(p[0] * W) / im.width, (p[1] * H) / im.height];
        const a = W / H, ia = im.width / im.height;
        if (ia > a) { const sw = im.height * a, sx = (im.width - sw) / 2; return [((p[0] - sx) * W) / sw, (p[1] * H) / im.height]; }
        const sh = im.width / a, sy = (im.height - sh) / 2; return [(p[0] * W) / im.width, ((p[1] - sy) * H) / sh];
      };
      const per = landmarks.filter((l) => marks[l.name]).map((l) => { const q = fit(marks[l.name]); return { name: l.name, px: +Math.hypot(q[0] - l.px[0], q[1] - l.px[1]).toFixed(1) }; });
      const ds = per.map((p) => p.px);
      res.landmarks = { marked: per.length, of: landmarks.length, meanPx: ds.length ? +(ds.reduce((a, b) => a + b, 0) / ds.length).toFixed(1) : null, worstPx: ds.length ? Math.max(...ds) : null, meanShareOfWidth: ds.length ? +(ds.reduce((a, b) => a + b, 0) / ds.length / W).toFixed(4) : null, per };
    }
    if (masks.length) {
      const I = pixels(await load(ids));
      res.silhouettes = {};
      for (const m of masks) {
        const M = pixels(await load(m.src), best.mode);
        // (only the plate's objects of that class the mask is about: the pieces of it the mask overlaps, not every
        // table in the carriage)
        const cls = new Uint8Array(W * H), mk = new Uint8Array(W * H);
        for (let i = 0; i < W * H; i++) {
          cls[i] = Math.abs(I[i * 4] - m.rgb[0]) + Math.abs(I[i * 4 + 1] - m.rgb[1]) + Math.abs(I[i * 4 + 2] - m.rgb[2]) < 6 ? 1 : 0;
          mk[i] = M[i * 4] > 127 ? 1 : 0;
        }
        const comp = new Int32Array(W * H).fill(-1), keep = new Set();
        for (let s0 = 0, c = 0; s0 < W * H; s0++) {
          if (!cls[s0] || comp[s0] >= 0) continue;
          const st = [s0]; comp[s0] = c; let hit = false;
          while (st.length) {
            const i = st.pop(); if (mk[i]) hit = true;
            const x = i % W, y = (i / W) | 0;
            for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && cls[j] && comp[j] < 0) { comp[j] = c; st.push(j); }
          }
          if (hit) keep.add(c); c++;
        }
        let inter = 0, uni = 0;
        for (let i = 0; i < W * H; i++) {
          const a = cls[i] && keep.has(comp[i]), b = mk[i];
          if (a && b) inter++; if (a || b) uni++;
        }
        res.silhouettes[m.cls] = uni ? +(inter / uni).toFixed(3) : null;
      }
    }
    return res;
  }, { lines: url(platePath('lines')), ids: url(platePath('ids')), img: url(img), size: man.size, marks, landmarks: entry.landmarks ?? [], masks });
  out.push({ image: img, ...r });
}
await browser.close();
if (opt.json) console.log(JSON.stringify({ plate, out }, null, 1));
else for (const r of out) {
  console.log(`${r.image}\n  lines ${r.lines}  chance ${r.chance}  lift ${r.lift}${r.aspectMatches ? '' : `  (aspect ${r.size[0]}×${r.size[1]} differs from the plate's: ${r.fitted})`}`);
  if (r.landmarks) console.log(`  landmarks ${r.landmarks.marked}/${r.landmarks.of}: mean ${r.landmarks.meanPx} px (${(r.landmarks.meanShareOfWidth * 100).toFixed(1)}% of width), worst ${r.landmarks.worstPx} px`);
  if (r.silhouettes) console.log(`  silhouettes ${Object.entries(r.silhouettes).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
}
