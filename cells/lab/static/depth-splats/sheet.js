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
export function channelSheet(W, H, render, palette) {
  const c = canvas(W * 2, H * 2),
    g = context(c);
  g.drawImage(render(0), 0, 0);
  const guide = canvas(W, H);
  context(guide).drawImage(render(5), 0, 0);
  const data = read(guide),
    d = new ImageData(W, H),
    s = new ImageData(W, H);
  for (let i = 0; i < data.data.length; i += 4) {
    if (!data.data[i + 3]) continue;
    const v = shade(data.data[i] * 256 + data.data[i + 1]);
    d.data.set([v, v, v, 255], i);
    s.data.set([...palette(data.data[i + 2]), 255], i);
  }
  g.putImageData(d, W, 0);
  g.putImageData(s, W, H);
  const normals = canvas(W, H);
  context(normals).drawImage(render(7), 0, 0);
  g.drawImage(normals, 0, H);
  const confidence = canvas(W, H);
  context(confidence).drawImage(render(6), 0, 0);
  return {
    canvas: c,
    maps: { guide: guide.toDataURL(), normals: normals.toDataURL(), confidence: confidence.toDataURL() },
  };
}
// A returned sheet that lost its metadata (a JPEG out of an image model): the depth tile is grey and the normals
// tile is mostly blue. A plain photo of the same proportions is neither.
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
export async function readChannels(im, s, w, h, remap, palette) {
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
    grey[j] = depth[i + 3] >= 128 && v > 0 && v < 255 && Math.max(v, depth[i + 1], depth[i + 2]) - Math.min(v, depth[i + 1], depth[i + 2]) <= 8 ? 1 : 0;
  }
  // ─── depth. Either the tile is still in the export's own code (unchanged, or painted over in places: take the
  // painted pixels), or an editor or image model has redrawn it in its own range (most generative models return
  // relative depth, whiter nearer). Then its greys mean nothing absolute: fit them to the depth we know, as
  // disparity a + b·grey, and take the whole tile through that fit.
  const codeZ = (v) => zFromCode(Math.max(1, Math.min(65533, Math.round(((255 - v) * 65534) / 255))));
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
  const lo = Math.min(...[...z0].filter((v, j) => known[j])) * 0.5 || 0.1, hi = Math.max(...[...z0].filter((v, j) => known[j])) * 2 || 50;
  const clampZ = (d) => Math.min(hi, Math.max(lo, 1 / Math.max(1e-6, d)));
  const lineZ = fit && fit.b > 0 ? (v) => clampZ(fit.a + fit.b * v) : null,
    curveZ = fit2 ? (v) => clampZ(fit2.a + (fit2.b + fit2.c * (v / 255)) * (v / 255)) : null;
  const eLine = lineZ ? err(lineZ) : Infinity, eCurve = curveZ ? err(curveZ) : Infinity;
  const fitZ = eCurve < eLine ? curveZ : lineZ;
  const asCode = err(codeZ), asFit = Math.min(eLine, eCurve);
  const redrawn = asCode > 0.05 && asFit < Math.min(asCode, 0.5);
  for (let j = 0; j < N; j++) {
    const v = depth[4 * j];
    if (redrawn && grey[j]) z[j] = fitZ(v);
    else if (!redrawn && grey[j] && asCode <= 0.05 && (!known[j] || v !== shade(guide[4 * j] * 256 + guide[4 * j + 1]))) z[j] = codeZ(v);
    else if (!known[j] && valid[j]) needsDepth[j] = 1;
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
    const top = [...o.votes.entries()].sort((p, q) => q[1] - p[1])[0], base = (top && s.labels[top[0]]?.name) || 'Part';
    named.set(base, (named.get(base) || 0) + 1);
    o.label = s.labels.length + centres.indexOf(o);
    o.name = `${base} · ${named.get(base)}`;
  });
  // ─── normals: an edited normal refines the depth only where the depth tile itself wasn't redrawn
  for (let j = 0; j < N; j++) {
    const i = 4 * j, o = which[j] >= 0 ? centres[which[j]] : null;
    m[j] = exact[j] >= 0 ? remap(exact[j]) : o ? remap(o.label, o.name) : remap(known[j] ? guide[i + 2] : 0);
    const length = Math.hypot(...[0, 1, 2].map((k) => norm[i + k] / 127.5 - 1));
    if (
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
  return { photo, z, m, valid, fillConfidence, normals: reference, normalEdits, needsDepth, redrawn, depthFit: { asCode, line: eLine, curve: eCurve }, newLabels: centres.filter((o) => o.label >= s.labels.length).map((o) => o.name) };
}
