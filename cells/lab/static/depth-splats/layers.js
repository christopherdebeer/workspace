// Optional channels belong to one source camera. Only registered video observations vote.
import { median, calibrate } from './pose.js';
import { sampleGrid } from './segment.js';

const resources = new Map();
async function read(url) {
  const r = await fetch(url);
  if (!r.ok) throw Error(`Could not load observation layers (${r.status})`);
  return r;
}
function imageGrid(image, w, h, nearest = false) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = !nearest;
  ctx.drawImage(image, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}
async function loadChannels(url) {
  const spec = await (await read(url)).json();
  if (spec.version !== 1) throw Error('Unsupported observation layer version');
  const { channels } = spec;
  const image = async (entry) =>
    createImageBitmap(await (await read(new URL(entry.file, url))).blob(), { colorSpaceConversion: 'none' });
  const distance = async (entry) => {
    const bytes = await (await read(new URL(entry.file, url))).arrayBuffer();
    if (entry.encoding !== 'uint16le-mm' || bytes.byteLength !== entry.w * entry.h * 2)
      throw Error('Invalid observation distance channel');
    const data = new DataView(bytes);
    return {
      w: entry.w,
      h: entry.h,
      values: Uint16Array.from({ length: bytes.byteLength / 2 }, (_, i) => data.getUint16(i * 2, true)),
    };
  };
  const [mask, plate, visible, empty] = await Promise.all([
    image(channels.actors),
    image(channels.emptyImage),
    distance(channels.visibleDistance),
    distance(channels.emptyDistance),
  ]);
  const rgba = imageGrid(mask, mask.width, mask.height, true);
  const ids = Uint8Array.from({ length: mask.width * mask.height }, (_, i) => rgba[i * 4]);
  const actors = { w: mask.width, h: mask.height, ids };
  mask.close();
  return { spec, actors, plate, visible, empty };
}
export function loadLayers(file) {
  const url = new URL(file, import.meta.url).href;
  if (!resources.has(url))
    resources.set(
      url,
      loadChannels(url).catch((e) => {
        resources.delete(url);
        throw e;
      }),
    );
  return resources.get(url);
}
function fitDistance(map, frame, fitPixels, checkPixels) {
  const { w, h, aspect, pose } = frame;
  const lens = 2 * Math.tan((pose.f * Math.PI) / 360);
  const values = Float32Array.from({ length: w * h }, (_, i) => {
    const u = ((i % w) + 0.5) / w,
      v = (Math.floor(i / w) + 0.5) / h;
    return map.values[Math.floor(v * map.h) * map.w + Math.floor(u * map.w)] * 0.001;
  });
  const regions = new Uint8Array(w * h);
  for (const i of fitPixels) regions[i] = 1;
  for (const i of checkPixels) regions[i] = 2;
  // Deduplicate feature matches which land in the same mesh cell. Separate fit and check by spatial block.
  const landmarks = new Map();
  for (const [u, v, z] of frame.layerLandmarks || []) {
    const i = Math.floor(v * h) * w + Math.floor(u * w);
    if (regions[i] && values[i] && z > 0) landmarks.set(i, z);
  }
  const sparse = [...landmarks];
  let fit = sparse.filter(([i]) => regions[i] === 1),
    check = sparse.filter(([i]) => regions[i] === 2);
  const sparseFit = fit.length >= 48 && check.length >= 24;
  if (!sparseFit) {
    const pairs = (indices) => indices.filter((i) => values[i] > 0).map((i) => [i, frame.z[i]]);
    fit = pairs(fitPixels);
    check = pairs(checkPixels);
  }
  if (fit.length < 48 || check.length < 24)
    throw Error('Too little shared static geometry to register the empty layer');
  const candidates = [];
  for (const convention of ['axial', 'radial']) {
    const axial =
      convention === 'axial'
        ? values
        : values.map(
            (d, i) =>
              d /
              Math.hypot(
                1,
                (((i % w) + 0.5) / w - 0.5) * lens,
                (((Math.floor(i / w) + 0.5) / h - 0.5) * lens) / aspect,
              ),
          );
    const training = fit.filter((_, i) => i % Math.max(1, Math.ceil(fit.length / 1600)) === 0);
    const scale = median(training.map(([i, z]) => z / axial[i]));
    const affine = calibrate(training.map(([i, z]) => [1 / axial[i], 1 / z]));
    for (const model of [{ a: 1 / scale, b: 0 }, affine].filter(Boolean)) {
      const maxZ = 10 * median(training.map(([, z]) => z));
      const convert = (d) => {
        const q = model.a / d + model.b;
        return d > 0 && q > 1 / maxZ ? 1 / q : 0;
      };
      const errors = (points) =>
        points.map(([i, z]) => Math.abs(convert(axial[i]) / z - 1)).sort((a, b) => a - b);
      const residuals = errors(training);
      const score = residuals[residuals.length >> 1] + 0.25 * residuals[Math.floor(residuals.length * 0.8)];
      candidates.push({ model, convention, score, axial, convert, errors });
    }
  }
  const best = candidates.sort((a, b) => a.score - b.score)[0],
    held = best.errors(check);
  return {
    z: best.axial.map(best.convert),
    stats: {
      convention: best.convention,
      a: best.model.a,
      b: best.model.b,
      reference: sparseFit ? 'landmarks' : 'dense pixels',
      fit: fit.length,
      check: check.length,
      median: held[held.length >> 1],
      p90: held[Math.floor(0.9 * held.length)],
    },
  };
}
export function registerLayers(frame, data, binding) {
  if (
    data.spec.source.sha256 !== binding.sha256 ||
    Math.abs(frame.sourceTime - data.spec.source.time) > 0.0001
  )
    throw Error('Layer channels do not match this observation');
  const { w, h, aspect, pose } = frame;
  if (Math.abs(aspect / (data.spec.source.width / data.spec.source.height) - 1) > 0.005)
    throw Error('Layer crop mismatch');
  const ids = sampleGrid(data.actors.ids, data.actors, w, h),
    source = imageGrid(frame.im, w, h),
    clean = imageGrid(data.plate, w, h);
  const fit = [],
    check = [];
  for (let y = 2; y < h - 2; y++)
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (!frame.valid[i] || !(frame.z[i] > 0) || ids[i] || frame.actorZ?.[i] > 0) continue;
      if ([i - 2 * w, i + 2 * w, i - 2, i + 2].some((j) => ids[j] || !frame.valid[j])) continue;
      if ([0, 1, 2].some((k) => Math.abs(source[i * 4 + k] - clean[i * 4 + k]) > 22)) continue;
      ((Math.floor(x / 12) + Math.floor(y / 12)) % 4 === 0 ? check : fit).push(i);
    }
  const visible = fitDistance(data.visible, frame, fit, check),
    empty = fitDistance(data.empty, frame, fit, check);
  const mapping = new Uint8Array(256);
  for (const { value, label } of binding.actors) mapping[value] = label;
  const z = visible.z.map((d, i) => d || frame.photoZ?.[i] || (frame.valid[i] ? frame.z[i] : 0));
  const shared = { w, h, aspect, pose };
  const opening = {
    ...shared,
    im: frame.im,
    z,
    valid: Uint8Array.from(z, (v) => (v > 0 ? 255 : 0)),
    m: ids.map((k, i) => (k ? mapping[k] : frame.m[i])),
    id: frame.id,
  };
  // Preserve sub-grid silhouettes when orbiting and when restoring the opening photograph.
  const fine = sampleGrid(frame.m, frame, data.actors.w, data.actors.h);
  for (let i = 0; i < fine.length; i++) {
    const actor = data.actors.ids[i];
    if (actor) fine[i] = mapping[actor];
    else if (frame.personIds?.includes(fine[i])) fine[i] = 0;
  }
  opening.maskTexture = { ids: fine, w: data.actors.w, h: data.actors.h };
  // Only put an inferred surface behind an actor if the two registered maps resolve their depth order.
  const valid = Uint8Array.from(empty.z, (d, i) => (d > 0 && (!ids[i] || d > z[i] * 1.01) ? 255 : 0));
  const predicted = {
    ...shared,
    im: data.plate,
    z: empty.z.map((d) => d || 1),
    valid,
    m: new Uint8Array(w * h),
  };
  opening.occluderZ = Float32Array.from(z, (d, i) => (ids[i] ? d : 0));
  return { opening, predicted, visibleFit: visible.stats, emptyFit: empty.stats };
}
