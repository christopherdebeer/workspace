// Scene classes and objects come from the page's model worker (SegFormer for what each pixel is, SAM2 for where
// each thing ends): one ONNX runtime per page. These are the helpers that read its results.
export const movingClass = (s) =>
  /^(person|car|bus|truck|boat|motorcycle|bicycle|animal|airplane|van|ship)$/i.test(s);
// Surfaces of the room rather than things in it: one region each, never cut into objects.
export const stuffClass = (s) =>
  /^(wall|floor|ceiling|sky|road|grass|sidewalk|earth|mountain|water|sea|field|sand|path|stairs|stairway|runway|building|house|fence|railing|rug|carpet)/i.test(s);
// A grid of the worker's (classes or object ids) at a view's resolution.
export function sampleGrid(grid, seg, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      out[y * w + x] = grid[Math.min(seg.h - 1, Math.floor(((y + 0.5) * seg.h) / h)) * seg.w + Math.min(seg.w - 1, Math.floor(((x + 0.5) * seg.w) / w))];
  return out;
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
