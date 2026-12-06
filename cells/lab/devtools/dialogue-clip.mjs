// A Dialogue: measure a generated clip against what it was asked for. For each take:
//
// - first and last frame against the start and end images it was given (SSIM, and the share of the image's edges
//   the frame keeps, within 3 px at 480 wide): did it start where it was put, and land where it was sent?
// - the camera: frame-to-frame image motion (phase correlation on the whole frame), summed into a drift track: a
//   locked shot should stay within a few pixels; `jitter` is the frame-to-frame wobble, `drift` the most it wanders.
// - flicker: the frame-to-frame change in mean brightness, the worst of it.
// - a contact sheet of eight frames at phone width (390 px), for looking at the performance, which no number here
//   measures (eyeline, identity, lips: by eye, from the sheet).
//
//   node devtools/dialogue-clip.mjs <clip.mp4> [--start=img] [--end=img] [--shot=N --keys=dir] [--out=dir] [--json]
//
// With --shot and --keys (dialogue-keys.mjs and dialogue-trial.mjs's directory), the start and end images are the
// ones that shot's request used. Writes <out>/<clip>-sheet.jpg and <out>/<clip>.json.
import { join, basename } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const args = process.argv.slice(2), opt = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => [a.slice(2).split('=')[0], a.split(/=(.*)/s)[1] ?? true]));
const clip = args.find((a) => !a.startsWith('--'));
const cell = new URL('..', import.meta.url).pathname;
let start = opt.start, end = opt.end;
if (opt.shot && opt.keys) {
  const p = JSON.parse(readFileSync(join(opt.keys, 'trial.json'), 'utf8')).shots.find((s) => s.n === Number(opt.shot));
  const at = (f) => (f.startsWith('static/') ? join(cell, f) : join(opt.keys, f));
  start ??= p.medias.start_image && at(p.medias.start_image);
  end ??= p.medias.end_image && at(p.medias.end_image);
}
const out = opt.out ?? new URL('./out/clips/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const name = basename(clip).replace(/\.\w+$/, '');

const res = JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys, json, cv2, numpy as np
clip, start, end, sheet = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
cap = cv2.VideoCapture(clip); fps = cap.get(cv2.CAP_PROP_FPS) or 24; frames = []
while True:
  ok, f = cap.read()
  if not ok: break
  frames.append(f)
n = len(frames)
if n < 2: print(json.dumps({'error': 'fewer than two frames'})); sys.exit()
g = lambda f: cv2.cvtColor(cv2.resize(f, (480, 270), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
def ssim(a, b):
  C1, C2 = 6.5025, 58.5225; mu1, mu2 = cv2.GaussianBlur(a, (11, 11), 1.5), cv2.GaussianBlur(b, (11, 11), 1.5)
  s1 = cv2.GaussianBlur(a * a, (11, 11), 1.5) - mu1 ** 2; s2 = cv2.GaussianBlur(b * b, (11, 11), 1.5) - mu2 ** 2; s12 = cv2.GaussianBlur(a * b, (11, 11), 1.5) - mu1 * mu2
  return float((((2 * mu1 * mu2 + C1) * (2 * s12 + C2)) / ((mu1 ** 2 + mu2 ** 2 + C1) * (s1 + s2 + C2))).mean())
def edges(a): m = float(np.median(a)); return cv2.Canny(a.astype(np.uint8), max(10, 0.5 * m), max(30, 1.2 * m)) > 0
def kept(ref, f):
  e, d = edges(ref), cv2.distanceTransform((~edges(f)).astype(np.uint8) * 255, cv2.DIST_L2, 3)
  return float((d[e] <= 3).mean()) if e.any() else None
def against(img, f):
  if img == '-': return None
  r = g(cv2.imread(img)); return {'ssim': round(ssim(r, g(f)), 3), 'edgesKept': round(kept(r, g(f)), 3)}
G = [g(f) for f in frames]; win = cv2.createHanningWindow((480, 270), cv2.CV_32F)
steps = [cv2.phaseCorrelate(G[i - 1], G[i], win)[0] for i in range(1, n)]
path = np.cumsum(np.array(steps), axis=0); mag = np.hypot(path[:, 0], path[:, 1]); jit = np.hypot(*np.array(steps).T)
lum = np.array([f.mean() for f in G]); flick = np.abs(np.diff(lum))
# (the sheet: eight frames, phone width)
idx = [round(k * (n - 1) / 7) for k in range(8)]; th = [cv2.resize(frames[i], (390, 219)) for i in idx]
for i, t in zip(idx, th): cv2.putText(t, f'{i / fps:.1f}s', (8, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 1, cv2.LINE_AA)
cv2.imwrite(sheet, np.vstack([np.hstack(th[:4]), np.hstack(th[4:])]), [cv2.IMWRITE_JPEG_QUALITY, 86])
print(json.dumps({'frames': n, 'fps': fps, 'secs': round(n / fps, 2),
  'first': against(start, frames[0]), 'last': against(end, frames[-1]),
  'camera': {'driftPx': round(float(mag.max()), 1), 'endPx': round(float(mag[-1]), 1), 'jitterPx': round(float(jit.mean()), 2)},
  'flicker': {'worst': round(float(flick.max()), 2), 'mean': round(float(flick.mean()), 3)}}))
`, clip, start ?? '-', end ?? '-', join(out, `${name}-sheet.jpg`)], { encoding: 'utf8', maxBuffer: 64 << 20 }));
const report = { clip, shot: opt.shot ? Number(opt.shot) : undefined, start, end, ...res, sheet: join(out, `${name}-sheet.jpg`) };
writeFileSync(join(out, `${name}.json`), `${JSON.stringify(report, null, 1)}\n`);
if (opt.json) console.log(JSON.stringify(report));
else {
  console.log(`${clip}: ${res.frames} frames, ${res.secs} s`);
  if (res.first) console.log(`  first frame vs start: SSIM ${res.first.ssim}, edges kept ${res.first.edgesKept}`);
  if (res.last) console.log(`  last frame vs end:    SSIM ${res.last.ssim}, edges kept ${res.last.edgesKept}`);
  console.log(`  camera: wanders up to ${res.camera.driftPx} px (ends ${res.camera.endPx} px off), jitter ${res.camera.jitterPx} px a frame`);
  console.log(`  flicker: worst ${res.flicker.worst} grey levels between frames`);
  console.log(`  sheet: ${report.sheet}`);
}
