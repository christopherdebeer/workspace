// A Dialogue: where was the camera? Fit the carriage's line art to a picture's edges and solve for the camera that
// took it: the eye, which way it looks, and (with --free-mm) the lens. The lines pass of the empty set is drawn
// through a candidate camera, and scored by chamfer distance both ways against the picture's edges (each line
// pixel's distance to the nearest edge, each edge pixel's to the nearest line, truncated so that what the boxes
// don't have, the moquette, the text on a page, costs a fixed amount and no more); Nelder–Mead walks the camera
// downhill from where it's told to start.
//
//   node devtools/dialogue-solve.mjs <image> --init=<eye>;<target>;<mm> [--free-mm] [--out=overlay.jpg] [--json]
//   node devtools/dialogue-solve.mjs --video=clip.mp4 --start=<eye>;<target>;<mm> --end=<eye>;<target>;<mm>
//       [--every=4] [--out=dir] [--json]
//
// A camera is `x,y,z;x,y,z;mm` (eye; target; lens), or a camera's name (C2, bay-end: the plan's or the survey's).
// For a clip, each sampled frame starts from the camera solved for the one before it (the first from --start); the
// track is written as JSON with each frame's residual (mean truncated distance, px at 480 wide) and how far the
// camera moved from the straight line between --start and --end. Overlays draw the solved lines over the frame.
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { withWood } from './harness.mjs';
import { SURVEY } from '../client/dialogue/plates.mjs';
import { build } from 'esbuild';
process.env.EXPERIMENT = 'dialogue';
process.env.READY = '__dialogue';
const args = process.argv.slice(2), opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => [a.slice(2).split('=')[0], a.split(/=(.*)/s)[1] ?? true]));
const files = args.filter((a) => !a.startsWith('--'));
const W = 480, H = 270, TRUNC = 24;

// (the cameras by name: the plan's, read from the page; the survey's, from plates.mjs)
globalThis.__dialogueRev = true;
const bundle = await build({ stdin: { contents: `export { CAMS } from './world'; export { SHOTS } from './shots';`, resolveDir: new URL('../client/dialogue/', import.meta.url).pathname, loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'node' });
const M = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
// (a plan camera's lens: the one its first revised shot uses)
const CAMS = Object.fromEntries(Object.entries(M.CAMS).map(([k, c]) => [k, { ...c, mm: c.mm ?? M.SHOTS.find((s) => s.cam === k)?.mm ?? 35 }]));
const parseCam = (s) => {
  const named = CAMS[s] ?? SURVEY.find((v) => v.name === s);
  if (named) return { eye: named.eye, target: named.target, mm: named.mm };
  const [e, t, mm] = s.split(';');
  return { eye: e.split(',').map(Number), target: t.split(',').map(Number), mm: Number(mm) };
};

/** the picture's edges and their distance transform at the solving size (Python, OpenCV) */
function edgesOf(image) {
  const out = execFileSync('python3', ['-I', '-c', `
import sys, json, base64, cv2, numpy as np
im = cv2.imread(sys.argv[1], cv2.IMREAD_GRAYSCALE)
im = cv2.resize(im, (${W}, ${H}), interpolation=cv2.INTER_AREA)
im = cv2.GaussianBlur(im, (3, 3), 0)
m = float(np.median(im)); e = cv2.Canny(im, max(10, 0.5 * m), max(30, 1.2 * m))
dt = cv2.distanceTransform(255 - e, cv2.DIST_L2, 3)
dt = np.minimum(dt, ${TRUNC}).astype(np.float32)
print(json.dumps({'dt': base64.b64encode(dt.tobytes()).decode(), 'edges': base64.b64encode((e > 0).astype(np.uint8).tobytes()).decode()}))
`, image], { encoding: 'utf8', maxBuffer: 64 << 20 });
  return JSON.parse(out);
}

/** solve in the page: Nelder–Mead over eye (3), yaw, pitch and, if free, log lens */
async function solve(page, edges, init, freeMm, iters = 260) {
  return page.evaluate(async ({ edges, init, freeMm, iters, W, H, TRUNC }) => {
    const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const dtImg = new Float32Array(b64(edges.dt).buffer), edge = b64(edges.edges);
    const edgeIdx = []; for (let i = 0; i < edge.length; i++) if (edge[i]) edgeIdx.push(i);
    const cv = document.getElementById('view'), c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
    const ctx = c2.getContext('2d', { willReadFrequently: true });
    const d0 = [init.target[0] - init.eye[0], init.target[1] - init.eye[1], init.target[2] - init.eye[2]], dist = Math.hypot(...d0);
    const yaw0 = Math.atan2(d0[2], d0[0]), pitch0 = Math.asin(d0[1] / dist);
    const camOf = (p) => {
      const [x, y, z, yaw, pitch, lmm] = p, mm = freeMm ? init.mm * Math.exp(lmm) : init.mm;
      const dir = [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
      return { eye: [x, y, z], target: [x + dir[0] * dist, y + dir[1] * dist, z + dir[2] * dist], mm };
    };
    // (the model's lines: dark pixels of the lines pass; their own distance transform by two-pass chamfer)
    const dtModel = new Float32Array(W * H);
    const cost = (p) => {
      const c = camOf(p); window.__dialogue.setCam(c.eye, c.target, c.mm);
      ctx.drawImage(cv, 0, 0, W, H);
      const px = ctx.getImageData(0, 0, W, H).data;
      let a = 0, n = 0;
      for (let i = 0; i < W * H; i++) {
        const on = px[i * 4] < 128;
        dtModel[i] = on ? 0 : 1e9;
        if (on) { a += dtImg[i]; n++; }
      }
      if (n < 200) return 1e6;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = dtModel[i]; if (x) v = Math.min(v, dtModel[i - 1] + 1); if (y) v = Math.min(v, dtModel[i - W] + 1); if (x && y) v = Math.min(v, dtModel[i - W - 1] + 1.414); if (y && x < W - 1) v = Math.min(v, dtModel[i - W + 1] + 1.414); dtModel[i] = v; }
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = dtModel[i]; if (x < W - 1) v = Math.min(v, dtModel[i + 1] + 1); if (y < H - 1) v = Math.min(v, dtModel[i + W] + 1); if (x < W - 1 && y < H - 1) v = Math.min(v, dtModel[i + W + 1] + 1.414); if (y < H - 1 && x) v = Math.min(v, dtModel[i + W - 1] + 1.414); dtModel[i] = v; }
      let b = 0; for (const i of edgeIdx) b += Math.min(dtModel[i], TRUNC);
      return 0.65 * (a / n) + 0.35 * (b / Math.max(1, edgeIdx.length));
    };
    // (Nelder–Mead, steps of 6 cm and 2.5°, the lens 6%)
    const x00 = [...init.eye, yaw0, pitch0, 0], dims = freeMm ? 6 : 5, start = cost(x00);
    // (restarted from the best so far with a fresh simplex, twice: one walk settles in the first dip it finds)
    let best0 = x00, fbest = start;
    for (const scale of [2, 1, 0.5]) {
    const x0 = best0, step = [0.06, 0.06, 0.06, 0.044, 0.044, 0.06].map((v) => v * scale), P = [x0.slice()];
    for (let k = 0; k < dims; k++) { const p = x0.slice(); p[k] += step[k]; P.push(p); }
    let F = P.map(cost);
    for (let it = 0; it < iters; it++) {
      const o = P.map((_, i) => i).sort((i, j) => F[i] - F[j]); const Ps = o.map((i) => P[i]), Fs = o.map((i) => F[i]);
      P.splice(0, P.length, ...Ps); F = Fs;
      const cen = x0.map((_, k) => P.slice(0, dims).reduce((s, p) => s + p[k], 0) / dims);
      const along = (t) => cen.map((v, k) => v + t * (P[dims][k] - v));
      const r = along(-1), fr = cost(r);
      if (fr < F[0]) { const e = along(-2), fe = cost(e); if (fe < fr) { P[dims] = e; F[dims] = fe; } else { P[dims] = r; F[dims] = fr; } }
      else if (fr < F[dims - 1]) { P[dims] = r; F[dims] = fr; }
      else { const cc = along(0.5), fc = cost(cc); if (fc < F[dims]) { P[dims] = cc; F[dims] = fc; } else { for (let i = 1; i <= dims; i++) { P[i] = P[i].map((v, k) => P[0][k] + 0.5 * (v - P[0][k])); F[i] = cost(P[i]); } } }
      if (Math.abs(F[dims] - F[0]) < 1e-3 && it > 40) break;
    }
    const fb = Math.min(...F); if (fb < fbest) { fbest = fb; best0 = P[F.indexOf(fb)]; }
    }
    const best = best0, c = camOf(best);
    window.__dialogue.setCam(c.eye, c.target, c.mm);
    return { ...c, residual: fbest, start };
  }, { edges, init, freeMm, iters, W, H, TRUNC });
}

/** the solved lines over the picture, for looking at */
async function overlay(page, image, out) {
  const lines = join(mkdtempSync(join(tmpdir(), 'solve-')), 'lines.png');
  await page.screenshot({ path: lines });
  execFileSync('python3', ['-I', '-c', `
import sys, cv2, numpy as np
im = cv2.resize(cv2.imread(sys.argv[1]), (960, 540)); ln = cv2.resize(cv2.imread(sys.argv[2], cv2.IMREAD_GRAYSCALE), (960, 540))
im[ln < 128] = (40, 110, 255); cv2.imwrite(sys.argv[3], im, [cv2.IMWRITE_JPEG_QUALITY, 88])`, image, lines, out]);
}

const r4 = (v) => Math.round(v * 1e4) / 1e4, fmt = (c) => `${c.eye.map(r4).join(',')};${c.target.map(r4).join(',')};${Math.round(c.mm * 10) / 10}`;
await withWood(async (lab) => {
  const open = async (c) => {
    const p = await lab.open(`plate&paused&empty&pass=lines&t=30&eye=${c.eye.join(',')}&target=${c.target.join(',')}&mm=${c.mm}`, { width: W, height: H });
    await p.waitForTimeout(200);
    return p;
  };
  if (!opt.video) {
    const init = parseCam(opt.init), page = await open(init);
    for (const image of files) {
      const r = await solve(page, edgesOf(image), init, !!opt['free-mm']);
      if (opt.out) await overlay(page, image, files.length > 1 ? opt.out.replace(/(\.\w+)$/, `-${files.indexOf(image)}$1`) : opt.out);
      console.log(opt.json ? JSON.stringify({ image, ...r }) : `${image}\n  camera ${fmt(r)}\n  residual ${r.residual.toFixed(2)} px (from ${r.start.toFixed(2)} at the start)`);
    }
    if (page.errors.length) console.log(page.errors);
    return;
  }
  // a clip: sample every n-th frame, solve each from the last
  const a = parseCam(opt.start), b = parseCam(opt.end), every = Number(opt.every ?? 4);
  const dir = opt.out ?? mkdtempSync(join(tmpdir(), 'track-')); mkdirSync(join(dir, 'frames'), { recursive: true });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-i', opt.video, '-vf', `select=not(mod(n\\,${every}))`, '-vsync', 'vfr', join(dir, 'frames', 'f%04d.png')]);
  const frames = readdirSync(join(dir, 'frames')).filter((f) => f.endsWith('.png')).sort();
  const page = await open(a), track = [];
  let cur = a;
  for (let i = 0; i < frames.length; i++) {
    const f = join(dir, 'frames', frames[i]), r = await solve(page, edgesOf(f), cur, !!opt['free-mm'], i ? 160 : 300);
    // (how far off the straight move from start to end, at this point of it)
    const k = frames.length > 1 ? i / (frames.length - 1) : 0, line = a.eye.map((v, j) => v + k * (b.eye[j] - v));
    track.push({ frame: i * every, ...r, offLine: Math.hypot(...r.eye.map((v, j) => v - line[j])) });
    cur = r;
    if (opt.out) await overlay(page, f, join(dir, `o${String(i).padStart(4, '0')}.jpg`));
    console.log(`frame ${i * every}: ${fmt(r)}  residual ${r.residual.toFixed(2)}  off the line ${(track.at(-1).offLine * 100).toFixed(1)} cm`);
  }
  const endMiss = Math.hypot(...track.at(-1).eye.map((v, j) => v - b.eye[j]));
  writeFileSync(join(dir, 'track.json'), `${JSON.stringify({ video: opt.video, every, start: a, end: b, endMiss, track }, null, 1)}\n`);
  console.log(`${frames.length} frames → ${join(dir, 'track.json')}; the last solved ${(endMiss * 100).toFixed(1)} cm from --end`);
});
