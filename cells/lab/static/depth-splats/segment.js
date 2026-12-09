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
export async function segment(image) {
  const { T, proc, net } = await (session ??= load().catch((e) => {
    session = null;
    throw e;
  }));
  const inputs = await proc(new T.RawImage(image.data, image.width, image.height, 4));
  const { logits } = await net(inputs),
    [, classes, h, w] = logits.dims,
    ids = new Uint8Array(w * h),
    d = logits.data;
  for (let j = 1; j < classes; j++)
    for (let i = 0; i < ids.length; i++) if (d[j * ids.length + i] > d[ids[i] * ids.length + i]) ids[i] = j;
  return { w, h, ids, names: net.config.id2label };
}
export const movingClass = (s) =>
  /^(person|car|bus|truck|boat|motorcycle|bicycle|animal|airplane|van|ship)$/i.test(s);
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
