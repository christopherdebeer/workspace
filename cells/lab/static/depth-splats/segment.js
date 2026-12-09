const library = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';
let session;
async function load() {
  const T = await import(library);
  T.env.allowLocalModels = false;
  const name = 'Xenova/segformer-b0-finetuned-ade-512-512';
  const [proc, net] = await Promise.all([
    T.AutoProcessor.from_pretrained(name),
    T.AutoModelForSemanticSegmentation.from_pretrained(name, { dtype: 'q8', device: 'wasm' }),
  ]);
  return { T, proc, net };
}
export const movingClass = (s) =>
  /^(person|car|bus|truck|boat|motorcycle|bicycle|animal|airplane|van|ship)$/i.test(s);
// On square tiles, not the whole frame squashed into the model's square: squashed, a wide frame's people come out
// half as wide and are missed or taken for statues. Tiles overlap; where they disagree, one that sees a moving thing
// wins, since a missed person costs the tracker more than a masked wall. (The page's depth worker does the same.)
export async function segment(image) {
  const { T, proc, net } = await (session ??= load().catch((e) => {
    session = null;
    throw e;
  }));
  const names = net.config.id2label,
    moving = new Set(
      Object.entries(names)
        .filter(([, s]) => movingClass(s))
        .map(([k]) => +k),
    );
  const W = image.width,
    H = image.height,
    side = Math.min(W, H),
    n = Math.max(1, Math.ceil((Math.max(W, H) / side - 1) * 1.5) + 1);
  const gh = Math.round((128 * H) / side),
    gw = Math.round((128 * W) / side),
    ids = new Uint8Array(gw * gh),
    seen = new Uint8Array(gw * gh);
  const src = new OffscreenCanvas(W, H);
  src.getContext('2d').putImageData(image, 0, 0);
  const tile = new OffscreenCanvas(side, side),
    tx = tile.getContext('2d', { willReadFrequently: true });
  for (let k = 0; k < n; k++) {
    const o = n === 1 ? 0 : Math.round((k * (Math.max(W, H) - side)) / (n - 1)),
      x0 = W >= H ? o : 0,
      y0 = W >= H ? 0 : o;
    tx.drawImage(src, x0, y0, side, side, 0, 0, side, side);
    const { logits } = await net(await proc(new T.RawImage(tx.getImageData(0, 0, side, side).data, side, side, 4)));
    const [, C, th, tw] = logits.dims,
      L = logits.data,
      N = tw * th,
      t = new Uint8Array(N);
    for (let j = 1; j < C; j++) for (let i = 0; i < N; i++) if (L[j * N + i] > L[t[i] * N + i]) t[i] = j;
    const gx0 = Math.round((x0 / side) * 128),
      gy0 = Math.round((y0 / side) * 128);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const gx = gx0 + x,
          gy = gy0 + y;
        if (gx >= gw || gy >= gh) continue;
        const g = gy * gw + gx,
          v = t[Math.min(th - 1, Math.floor(((y + 0.5) * th) / 128)) * tw + Math.min(tw - 1, Math.floor(((x + 0.5) * tw) / 128))];
        if (!seen[g] || (moving.has(v) && !moving.has(ids[g]))) ids[g] = v;
        seen[g] = 1;
      }
  }
  return { w: gw, h: gh, ids, names };
}
export function staticMask(seg, w, h) {
  const result = new Uint8Array(w * h),
    margin = 1;
  const moving = new Set(
    Object.entries(seg.names)
      .filter(([, s]) => movingClass(s))
      .map(([k]) => +k),
  );
  const keep = seg.ids.map((_, i) => {
    const x = i % seg.w,
      y = Math.floor(i / seg.w);
    for (let v = Math.max(0, y - margin); v <= Math.min(seg.h - 1, y + margin); v++)
      for (let u = Math.max(0, x - margin); u <= Math.min(seg.w - 1, x + margin); u++)
        if (moving.has(seg.ids[v * seg.w + u])) return 0;
    return 255;
  });
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      result[y * w + x] =
        keep[
          Math.min(seg.h - 1, Math.floor(((y + 0.5) * seg.h) / h)) * seg.w +
            Math.min(seg.w - 1, Math.floor(((x + 0.5) * seg.w) / w))
        ];
  return result;
}
