// A generic editor sees four ordinary RGBA tiles. The nonlinear camera-depth code and validity
// stay lossless in a PNG embedded in the sheet record. Never interpolate its two byte channels.
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const context = (c) => c.getContext('2d', { willReadFrequently: true });
const read = (c) => context(c).getImageData(0, 0, c.width, c.height);
const shade = (q) => 255 - Math.round((255 * q) / 65534);
const zFromCode = (q) => (2 * q) / (65534 - q);
function tile(image, x, y, w, h) {
  const c = canvas(w, h),
    g = context(c);
  g.imageSmoothingEnabled = false;
  g.drawImage(
    image,
    (x * image.width) / 2,
    (y * image.height) / 2,
    image.width / 2,
    image.height / 2,
    0,
    0,
    w,
    h,
  );
  return c;
}
function resized(im, w, h) {
  const c = canvas(w, h);
  context(c).imageSmoothingEnabled = false;
  context(c).drawImage(im, 0, 0, w, h);
  return read(c).data;
}
async function image(url) {
  if (typeof url !== 'string' || !url.startsWith('data:image/png;base64,'))
    throw Error('Missing saved sheet guide');
  const im = new Image();
  im.src = url;
  await im.decode();
  return im;
}
// The depth, normals and segment tiles, from the rendered guide (camera depth code and label per pixel). Depth is
// smoothed within each label and across no depth edge, and a silhouette snaps to the picture's own edge. The
// normals come from that depth (the rendered splats' screen derivatives are flat quads: streaks and grain). The
// depth tile spans this frame's own near to far, as disparity, so an image model sees the scene's full range.
function surfaces(W, H, data, rgb, fov) {
  const N = W * H,
    z = new Float32Array(N),
    lab = new Uint8Array(N),
    ok = new Uint8Array(N);
  for (let j = 0; j < N; j++) {
    const i = 4 * j;
    if (!data[i + 3]) continue;
    ok[j] = 1;
    z[j] = Math.log(zFromCode(data[i] * 256 + data[i + 1]));
    lab[j] = data[i + 2];
  }
  const jump = 0.06,
    near = (a, b) => ok[a] && ok[b] && lab[a] === lab[b] && Math.abs(z[a] - z[b]) < jump;
  // silhouettes: a pixel by a depth edge takes the depth and label of the nearby settled pixel it looks most like
  const edge = new Uint8Array(N);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const j = y * W + x;
      if (ok[j] && [1, -1, W, -W].some((r) => ok[j + r] && Math.abs(z[j] - z[j + r]) > 2 * jump)) edge[j] = 1;
    }
  const band = new Uint8Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (edge[y * W + x])
        for (let v = Math.max(0, y - 2); v <= Math.min(H - 1, y + 2); v++)
          for (let u = Math.max(0, x - 2); u <= Math.min(W - 1, x + 2); u++) band[v * W + u] = 1;
  const z1 = z.slice(),
    l1 = lab.slice();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const j = y * W + x;
      if (!band[j] || !ok[j]) continue;
      let best = -1,
        bs = Infinity;
      for (let v = Math.max(0, y - 4); v <= Math.min(H - 1, y + 4); v++)
        for (let u = Math.max(0, x - 4); u <= Math.min(W - 1, x + 4); u++) {
          const q = v * W + u;
          if (band[q] || !ok[q]) continue;
          const c = Math.abs(rgb[4 * j] - rgb[4 * q]) + Math.abs(rgb[4 * j + 1] - rgb[4 * q + 1]) + Math.abs(rgb[4 * j + 2] - rgb[4 * q + 2]) + 3 * Math.hypot(u - x, v - y);
          if (c < bs) { bs = c; best = q; }
        }
      if (best >= 0) { z1[j] = z[best]; l1[j] = lab[best]; }
    }
  z.set(z1); lab.set(l1);
  // smoothing: the splat raster's steps and the depth model's grain averaged out within a surface, out to 8 pixels
  // each way, walking out from each pixel and stopping at another label or a depth edge (rows, then columns)
  let a = z.slice();
  const R = 8;
  for (let it = 0; it < 3; it++)
    for (const [step, len, lines, at] of [[1, W, H, (l, t) => l * W + t], [W, H, W, (l, t) => t * W + l]]) {
      const b = a.slice();
      for (let l = 0; l < lines; l++)
        for (let t = 0; t < len; t++) {
          const j = at(l, t);
          if (!ok[j]) continue;
          let s = a[j], n = 1;
          for (const dir of [1, -1]) {
            let prev = j;
            for (let k = 1; k <= R; k++) {
              const tt = t + dir * k;
              if (tt < 0 || tt >= len) break;
              const q = at(l, tt);
              if (!near(prev, q) || Math.abs(a[q] - a[j]) >= jump) break;
              s += a[q]; n++; prev = q;
            }
          }
          b[j] = s / n;
        }
      a = b;
    }
  for (let j = 0; j < N; j++) z[j] = Math.exp(a[j]);
  // normals: from the points of that depth, central differences within the surface, one-sided at its edge
  const k = (2 * Math.tan(((fov || 50) * Math.PI) / 360)) / W,
    P = (j) => { const x = j % W, y = (j / W) | 0, d = z[j]; return [d * (x + 0.5 - W / 2) * k, -d * (y + 0.5 - H / 2) * k, -d]; },
    n = new Uint8ClampedArray(4 * N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const j = y * W + x;
      if (!ok[j]) continue;
      const side = (r, inRow) => (inRow && near(j, j + r) ? j + r : j);
      const xr = side(1, x < W - 1), xl = side(-1, x > 0), yd = side(W, y < H - 1), yu = side(-W, y > 0);
      let nx = 0, ny = 0, nz = 1;
      if (xr !== xl && yd !== yu) {
        const A = P(xr), B = P(xl), C = P(yu), D = P(yd), u = [A[0] - B[0], A[1] - B[1], A[2] - B[2]], v = [C[0] - D[0], C[1] - D[1], C[2] - D[2]];
        nx = u[1] * v[2] - u[2] * v[1]; ny = u[2] * v[0] - u[0] * v[2]; nz = u[0] * v[1] - u[1] * v[0];
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      }
      n.set([Math.round(127.5 * (nx + 1)), Math.round(127.5 * (ny + 1)), Math.round(127.5 * (nz + 1)), 255], 4 * j);
    }
  // the depth tile's range: this frame's near and far (2nd and 98th percentile)
  const zs = [];
  for (let j = 0; j < N; j += 7) if (ok[j]) zs.push(z[j]);
  zs.sort((p, q) => p - q);
  const range = zs.length ? [zs[Math.floor(0.02 * (zs.length - 1))], zs[Math.floor(0.98 * (zs.length - 1))]] : [1, 4];
  if (range[1] <= range[0] * 1.01) range[1] = range[0] * 1.5;
  return { z, lab, ok, normals: new ImageData(n, W, H), range };
}
// disparity, white near: the tile's grey for a camera depth, and back
export const tileGrey = (z, [zn, zf]) => Math.max(0, Math.min(255, Math.round((255 * (1 / z - 1 / zf)) / (1 / zn - 1 / zf))));
export const greyDepth = (v, [zn, zf]) => 1 / ((v / 255) * (1 / zn - 1 / zf) + 1 / zf);
function visibleTiles(guide, pic, palette, fov) {
  const W = guide.width, H = guide.height;
  const surf = surfaces(W, H, read(guide).data, read(pic).data, fov);
  const d = new ImageData(W, H), sg = new ImageData(W, H);
  for (let j = 0; j < W * H; j++) {
    if (!surf.ok[j]) continue;
    const v = tileGrey(surf.z[j], surf.range);
    d.data.set([v, v, v, 255], 4 * j);
    sg.data.set([...palette(surf.lab[j]), 255], 4 * j);
  }
  const depth = canvas(W, H), segments = canvas(W, H);
  context(depth).putImageData(d, 0, 0);
  context(segments).putImageData(sg, 0, 0);
  return { depth, segments, normals: surf.normals, range: surf.range };
}
export function channelSheet(W, H, render, palette, fov) {
  const c = canvas(W * 2, H * 2), g = context(c);
  const pic = canvas(W, H), guide = canvas(W, H);
  context(pic).drawImage(render(0), 0, 0);
  g.drawImage(pic, 0, 0);
  context(guide).drawImage(render(5), 0, 0);
  const tiles = visibleTiles(guide, pic, palette, fov);
  g.drawImage(tiles.depth, W, 0);
  g.drawImage(tiles.segments, W, H);
  const normals = canvas(W, H);
  context(normals).putImageData(tiles.normals, 0, 0);
  g.drawImage(normals, 0, H);
  const confidence = canvas(W, H);
  context(confidence).drawImage(render(6), 0, 0);
  return {
    canvas: c,
    maps: {
      guide: guide.toDataURL(), normals: normals.toDataURL(), confidence: confidence.toDataURL(),
      depthTile: tiles.depth.toDataURL(), segmentTile: tiles.segments.toDataURL(),
      depthTileRange: tiles.range,
    },
  };
}
// A returned sheet that lost its metadata (a JPEG out of an image model): the depth tile is grey and the normals
// tile is mostly blue. A plain photo of the same proportions is neither.
// A photograph's fingerprint: 64×32 luma, mean removed, unit length. Two pictures of the same framing score near
// 1 against each other; a recomposed room scores near 0.
export function thumb(src) {
  const c = canvas(64, 32), x = context(c);
  x.drawImage(src, 0, 0, 64, 32);
  const d = x.getImageData(0, 0, 64, 32).data, v = new Float32Array(2048);
  let mean = 0;
  for (let j = 0; j < 2048; j++) mean += v[j] = 0.3 * d[4 * j] + 0.59 * d[4 * j + 1] + 0.11 * d[4 * j + 2];
  mean /= 2048;
  let n = 0;
  for (let j = 0; j < 2048; j++) n += (v[j] -= mean) ** 2;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}
export const thumbURL = (src) => { const c = canvas(64, 32); context(c).drawImage(src, 0, 0, 64, 32); return c.toDataURL('image/png'); };
const likeness = (a, b) => a.reduce((t, x, j) => t + x * b[j], 0);
export async function matchSheet(im, candidates) {
  if (candidates.length === 1) return candidates[0];
  if (!candidates.length || candidates.some((s) => !s.thumb)) return;
  const preview = canvas(64, 32);
  context(preview).drawImage(im, 0, 0, im.width / 2, im.height / 2, 0, 0, 64, 32);
  const photo = thumb(preview);
  const ranked = await Promise.all(candidates.map(async (sheet) => ({
    sheet, score: likeness(photo, thumb(await image(sheet.thumb))),
  })));
  ranked.sort((a, b) => b.score - a.score);
  const [first, second] = ranked;
  if (first.score > 0.75 && first.score - second.score > 0.05) return first.sheet;
  if (first.score > 0.9999 && second.score < 0.998) return first.sheet;
}
export function looksLikeSheet(im) {
  const q = (x, y) => read(tile(im, x, y, 32, 16)).data;
  const d = q(1, 0),
    n = q(0, 1);
  let chroma = 0,
    blue = 0;
  for (let i = 0; i < d.length; i += 4) {
    chroma += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    blue += n[i + 2];
  }
  return chroma / (d.length / 4) < 8 && blue / (n.length / 4) > 140;
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export async function readChannels(im, s, w, h, remap, palette, opts = {}) {
  if (!(s.W > 0 && s.H > 0 && s.W * s.H <= 8e6) || Math.abs(im.width / im.height / (s.W / s.H) - 1) > 0.015)
    throw Error('Restore the four tiles to their original framing');
  const photo = tile(im, 0, 0, Math.round(im.width / 2), Math.round(im.height / 2));
  const depth = read(tile(im, 1, 0, w, h)).data,
    norm = read(tile(im, 0, 1, w, h)).data,
    seg = read(tile(im, 1, 1, w, h)).data,
    alpha = resized(photo, w, h);
  const [guide, reference, confidence] = await Promise.all(
    [image(s.guide), image(s.normals), image(s.confidence)].map(async (p) => resized(await p, w, h)),
  );
  let [depthTile, segmentTile] = await Promise.all([s.depthTile, s.segmentTile].map(async (url) =>
    url && resized(await image(url), w, h)));
  if (!depthTile && s.depthTileRange && !opts.free) {
    // Earlier exports saved the guide and range, but omitted the smoothed tiles.
    const original = canvas(s.W, s.H);
    context(original).drawImage(await image(s.guide), 0, 0);
    const tiles = visibleTiles(original, tile(im, 0, 0, s.W, s.H), (k) => s.labels[k]?.rgb || palette(k), s.pose?.f);
    depthTile = resized(tiles.depth, w, h);
    segmentTile = resized(tiles.segments, w, h);
  }
  const N = w * h,
    z = new Float32Array(N).fill(2),
    m = new Uint8Array(N),
    valid = new Uint8Array(N),
    normalEdits = new Uint8Array(N),
    needsDepth = new Uint8Array(N),
    fillConfidence = new Uint8Array(N),
    known = new Uint8Array(N),
    z0 = new Float32Array(N),
    grey = new Uint8Array(N);
  for (let j = 0; j < N; j++) {
    const i = 4 * j;
    fillConfidence[j] = confidence[i + 3] ? confidence[i] : 0;
    valid[j] = alpha[i + 3] >= 128 ? 255 : 0;
    if (guide[i + 3] > 0) {
      known[j] = 1;
      z0[j] = z[j] = zFromCode(guide[i] * 256 + guide[i + 1]);
    }
    // (grey within a JPEG's colour noise)
    const v = depth[i];
    grey[j] = depth[i + 3] >= 128 && (s.depthTileRange || (v > 0 && v < 255)) && Math.max(v, depth[i + 1], depth[i + 2]) - Math.min(v, depth[i + 1], depth[i + 2]) <= 8 ? 1 : 0;
  }
  // ─── is this still the exported view? An image model asked to refine a sheet sometimes moves the camera or
  // recomposes the room. Then its depth no longer lines up with ours: correlate its greys with our disparity.
  let match = 0;
  {
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    for (let j = 0; j < N; j += 2) if (known[j] && grey[j]) { const x = depth[4 * j], y = 1 / z0[j]; n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; }
    const d = Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
    match = n > 50 && d > 0 ? (n * sxy - sx * sy) / d : 0;
  }
  // (and, where the photograph it came from is known, compare the photographs: that settles it)
  const ref = opts.thumb || (s.thumb ? thumb(await image(s.thumb)) : null);
  const photoMatch = ref ? likeness(thumb(photo), ref) : null;
  // (a new view: nothing of ours lines up, so its greys are read as disparity across our depth range)
  let freeRange = null;
  if (opts.free) {
    const zs = [...z0].filter((v, j) => known[j]).sort((a, b) => a - b);
    freeRange = s.depthTileRange || (zs.length ? [zs[Math.floor(0.02 * (zs.length - 1))], zs[Math.floor(0.98 * (zs.length - 1))]] : [1, 6]);
    known.fill(0);
    z.fill(2);
  }
  // ─── depth. Either the tile is still in the export's own code (unchanged, or painted over in places: take the
  // painted pixels), or an editor or image model has redrawn it in its own range (most generative models return
  // relative depth, whiter nearer). Then its greys mean nothing absolute: fit them to the depth we know, as
  // disparity a + b·grey, and take the whole tile through that fit.
  const codeZ = s.depthTileRange
    ? (v) => greyDepth(v, s.depthTileRange)
    : (v) => zFromCode(Math.max(1, Math.min(65533, Math.round(((255 - v) * 65534) / 255))));
  const tileOf = (q) => (s.depthTileRange ? tileGrey(zFromCode(q), s.depthTileRange) : shade(q));
  const err = (f) => {
    const e = [];
    for (let j = 0; j < N; j += 3) if (known[j] && grey[j]) e.push(Math.abs(Math.log(f(depth[4 * j]) / z0[j])));
    e.sort((a, b) => a - b);
    return e.length ? e[e.length >> 1] : Infinity;
  };
  let fit = null;
  {
    let pts = [];
    for (let j = 0; j < N; j += 2) if (known[j] && grey[j]) pts.push([depth[4 * j], 1 / z0[j]]);
    for (let pass = 0; pass < 3 && pts.length > 50; pass++) {
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (const [x, y] of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
      const n = pts.length, b = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1), a = (sy - b * sx) / n;
      fit = { a, b };
      // (drop the worst fifth and fit again: edges and the places the model redrew on purpose)
      const r = pts.map(([x, y]) => Math.abs(a + b * x - y)).sort((p, q) => p - q), cut = r[Math.floor(0.8 * (r.length - 1))];
      pts = pts.filter(([x, y]) => Math.abs(a + b * x - y) <= cut);
    }
  }
  // (and a curve, disparity a + b·grey + c·grey², for an editor whose greys aren't linear in disparity; kept only
  // where it rises the whole way)
  let fit2 = null;
  {
    const pts = [];
    for (let j = 0; j < N; j += 2) if (known[j] && grey[j]) pts.push([depth[4 * j] / 255, 1 / z0[j]]);
    if (pts.length > 50) {
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0];
      for (const [x, y] of pts) { const r = [1, x, x * x]; for (let a = 0; a < 3; a++) { B[a] += r[a] * y; for (let b = 0; b < 3; b++) A[a][b] += r[a] * r[b]; } }
      const det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
      const D = det(A);
      if (Math.abs(D) > 1e-12) {
        const col = (k) => det(A.map((row, r) => row.map((v, c) => (c === k ? B[r] : v))));
        const [a, b, c] = [col(0) / D, col(1) / D, col(2) / D];
        if (b > 0 && b + 2 * c > 0) fit2 = { a, b, c };
      }
    }
  }
  const zk = [...z0].filter((v, j) => known[j]);
  const lo = zk.length ? Math.min(...zk) * 0.5 : 0.1, hi = zk.length ? Math.max(...zk) * 2 : 50;
  const clampZ = (d) => Math.min(hi, Math.max(lo, 1 / Math.max(1e-6, d)));
  const lineZ = fit && fit.b > 0 ? (v) => clampZ(fit.a + fit.b * v) : null,
    curveZ = fit2 ? (v) => clampZ(fit2.a + (fit2.b + fit2.c * (v / 255)) * (v / 255)) : null;
  const eLine = lineZ ? err(lineZ) : Infinity, eCurve = curveZ ? err(curveZ) : Infinity;
  const fitZ = eCurve < eLine ? curveZ : lineZ;
  const asCode = err(codeZ), asFit = Math.min(eLine, eCurve);
  const intact = (j) => depthTile && known[j] && grey[j] && depthTile[4 * j + 3] && depthTile[4 * j] === depth[4 * j];
  let unchanged = 0, comparable = 0;
  for (let j = 0; depthTile && j < N; j++) if (known[j] && grey[j]) {
    comparable++;
    if (intact(j)) unchanged++;
  }
  const native = comparable > 0 && unchanged > comparable / 2;
  const sameView = native || (photoMatch != null ? photoMatch > 0.6 : match >= 0.8 && Math.min(asCode, asFit) <= 0.18);
  const redrawn = !native && asCode > 0.05 && asFit < Math.min(asCode, 0.5);
  for (let j = 0; j < N; j++) {
    const v = depth[4 * j];
    if (freeRange) {
      const i = 4 * j, flat = depth[i + 3] >= 128 && Math.max(v, depth[i + 1], depth[i + 2]) - Math.min(v, depth[i + 1], depth[i + 2]) <= 8;
      if (flat) z[j] = greyDepth(Math.max(1, Math.min(254, v)), freeRange);
      else if (valid[j]) needsDepth[j] = 1;
    } else if (intact(j)) continue;
    else if (redrawn && grey[j]) z[j] = fitZ(v);
    else if (depthTile && grey[j] && (native || asCode <= 0.05)) z[j] = codeZ(v);
    else if (!redrawn && grey[j] && asCode <= 0.05 && (!known[j] || Math.abs(v - tileOf(guide[4 * j] * 256 + guide[4 * j + 1])) > (s.depthTileRange ? 3 : 0))) z[j] = codeZ(v);
    else if (!known[j] && valid[j]) needsDepth[j] = 1;
  }
  // (a redrawn tile is 8-bit and often JPEG: its blocks and steps tear the surface. A 3×3 median in log depth
  // takes them out and keeps the silhouettes)
  if (redrawn || freeRange) {
    const src = z.slice(), win = [];
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const j = y * w + x;
        if (!freeRange && (!grey[j] || intact(j))) continue;
        win.length = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) win.push(src[j + dy * w + dx]);
        win.sort((a, b) => a - b);
        z[j] = win[4];
      }
  }
  // ─── segments. Colours of the saved palette keep their labels; colours an editor introduced (one region per
  // object, say) become new labels, each named after the label it mostly covers.
  const key = (r, g, b) => (r << 16) | (g << 8) | b;
  const table = new Map(s.labels.map((label, i) => [key(...(label.rgb || palette(i))), i]));
  const pal = s.labels.map((l, i) => l.rgb || palette(i));
  const exact = new Int16Array(N).fill(-1);
  const bins = new Map();
  for (let j = 0; j < N; j++) {
    const i = 4 * j;
    if (seg[i + 3] < 128) continue;
    // (a saved colour, exactly or within a JPEG's noise: its label, as before)
    let e = table.get(key(seg[i], seg[i + 1], seg[i + 2]));
    if (e === undefined) for (let k = 0; k < pal.length; k++) if (dist(pal[k], [seg[i], seg[i + 1], seg[i + 2]]) < 7) { e = k; break; }
    if (e !== undefined) { exact[j] = e; continue; }
    const k = ((seg[i] >> 3) << 10) | ((seg[i + 1] >> 3) << 5) | (seg[i + 2] >> 3);
    const b = bins.get(k) || [0, 0, 0, 0];
    b[0]++; b[1] += seg[i]; b[2] += seg[i + 1]; b[3] += seg[i + 2];
    bins.set(k, b);
  }
  const centres = [];
  for (const b of [...bins.values()].sort((p, q) => q[0] - p[0])) {
    if (b[0] < Math.max(8, 0.002 * N)) break;
    const c = [b[1] / b[0], b[2] / b[0], b[3] / b[0]];
    if (!centres.some((o) => dist(o.c, c) < 24)) centres.push({ c, label: -1, votes: new Map() });
  }
  const which = new Int16Array(N).fill(-1);
  for (let j = 0; j < N; j++) {
    const i = 4 * j;
    if (seg[i + 3] < 128 || exact[j] >= 0) continue;
    const c = [seg[i], seg[i + 1], seg[i + 2]];
    let best = -1, bd = 36;
    centres.forEach((o, k) => { const d = dist(o.c, c); if (d < bd) { bd = d; best = k; } });
    which[j] = best;
    if (best >= 0 && known[j]) { const g = guide[4 * j + 2], v = centres[best].votes; v.set(g, (v.get(g) || 0) + 1); }
  }
  const named = new Map();
  centres.forEach((o) => {
    let k = s.labels.findIndex((l, i) => dist(l.rgb || palette(i), o.c) < 10);
    if (k >= 0) { o.label = k; o.name = s.labels[k].name; return; }
    // (a new view has no votes: name it after the nearest saved colour, if any is close)
    let near = -1, nd = freeRange ? 60 : 0;
    s.labels.forEach((l, i) => { const d = dist(l.rgb || palette(i), o.c); if (i && d < nd) { nd = d; near = i; } });
    const top = [...o.votes.entries()].sort((p, q) => q[1] - p[1])[0], base = (top && s.labels[top[0]]?.name) || (near > 0 && s.labels[near].name) || 'Part';
    named.set(base, (named.get(base) || 0) + 1);
    o.label = s.labels.length + centres.indexOf(o);
    o.name = `${base} · ${named.get(base)}`;
  });
  // ─── normals: an edited normal refines the depth only where the depth tile itself wasn't redrawn
  for (let j = 0; j < N; j++) {
    const i = 4 * j, o = which[j] >= 0 ? centres[which[j]] : null;
    const originalLabel = known[j] && segmentTile && [0, 1, 2, 3].every((k) => seg[i + k] === segmentTile[i + k]);
    m[j] = originalLabel ? remap(guide[i + 2]) : exact[j] >= 0 ? remap(exact[j]) : o ? remap(o.label, o.name) : remap(known[j] ? guide[i + 2] : 0);
    const length = Math.hypot(...[0, 1, 2].map((k) => norm[i + k] / 127.5 - 1));
    if (
      !freeRange &&
      !(redrawn && grey[j]) &&
      norm[i + 3] >= 128 &&
      norm[i + 2] > 127 &&
      Math.abs(length - 1) < 0.12 &&
      [0, 1, 2].some((k) => Math.abs(norm[i + k] - reference[i + k]) > 2)
    ) {
      normalEdits[j] = 1;
      reference.set(norm.subarray(i, i + 4), i);
    }
  }
  return { photo, z, m, valid, fillConfidence, normals: reference, normalEdits, needsDepth, redrawn, match, photoMatch, sameView, free: !!freeRange, depthFit: { asCode, line: eLine, curve: eCurve }, newLabels: centres.filter((o) => o.label >= s.labels.length).map((o) => o.name) };
}
