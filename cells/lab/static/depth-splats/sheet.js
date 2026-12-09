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
  const z = new Float32Array(w * h).fill(2),
    m = new Uint8Array(w * h),
    valid = new Uint8Array(w * h),
    normalEdits = new Uint8Array(w * h),
    needsDepth = new Uint8Array(w * h);
  const key = (r, g, b) => (r << 16) | (g << 8) | b;
  const table = new Map(s.labels.map((label, i) => [key(...(label.rgb || palette(i))), i]));
  const fillConfidence = new Uint8Array(w * h);
  let depthUsable = false;
  for (let i = 0; i < depth.length; i += 4) {
    if (depth[i + 3] && depth[i] > 0 && depth[i] < 255) {
      depthUsable = true;
      break;
    }
  }
  for (let j = 0; j < z.length; j++) {
    const i = 4 * j;
    fillConfidence[j] = confidence[i + 3] ? confidence[i] : 0;
    valid[j] = alpha[i + 3] >= 128 ? 255 : 0;
    const known = guide[i + 3] > 0,
      original = guide[i] * 256 + guide[i + 1];
    if (known) z[j] = zFromCode(original);
    const v = depth[i],
      grey = Math.max(v, depth[i + 1], depth[i + 2]) - Math.min(v, depth[i + 1], depth[i + 2]) <= 1;
    if (depthUsable && depth[i + 3] >= 128 && grey && (!known || v !== shade(original)))
      z[j] = zFromCode(Math.max(1, Math.min(65533, Math.round(((255 - v) * 65534) / 255))));
    else if (!known && valid[j]) needsDepth[j] = 1;
    const label = seg[i + 3] >= 128 ? table.get(key(seg[i], seg[i + 1], seg[i + 2])) : undefined;
    m[j] = remap(label ?? (known ? guide[i + 2] : 0));
    const length = Math.hypot(...[0, 1, 2].map((k) => norm[i + k] / 127.5 - 1));
    if (
      norm[i + 3] >= 128 &&
      norm[i + 2] > 127 &&
      Math.abs(length - 1) < 0.12 &&
      [0, 1, 2].some((k) => Math.abs(norm[i + k] - reference[i + k]) > 2)
    ) {
      normalEdits[j] = 1;
      reference.set(norm.subarray(i, i + 4), i);
    }
  }
  return { photo, z, m, valid, fillConfidence, normals: reference, normalEdits, needsDepth };
}
